import { getRates, rateFor } from "./fx.mts";
// Service messages are manual and tied to the current order, independent of
// the optional marketing, cart and automatic SMSAPI settings.
import { createHash } from "node:crypto";
import { bad, env, forbidden, HttpError, tooMany } from "./http.mts";
import { getSetting, setSetting, hit, one } from "./db.mts";
import { cKey, companyId, ENV_COMPANY } from "./tenant.mts";
import { MARKETS } from "./countries.mts";
import { serviceTexts, orderMarket, smsDestination } from "./sms-markets.mts";
import { smsParts } from "./sms.mts";
import { addEvent } from "./edit.mts";

type Actor = { id:number; role:string; owner:boolean };
const pref = () => cKey("service_sms");
const owner = (user:Actor) => user.role === "admin" && user.owner;
const digest=(s:string)=>createHash("sha256").update(s).digest("hex");
// EUR per part from https://zadarma.com/en/tariffs/sms/ . Sender-dependent
// prices are shown as ranges. Only provider receipts go into actual costs.
const tariffs: Record<string,number[]> = { BG:[.15], SK:[.06], SI:[.12], HU:[.08], CZ:[.06,.10], HR:[.09], RO:[.05,.10], GR:[.05] };
// Prefix samples only for sender lookup. Never routed to the send operation.
const samples:Record<string,string> = {BG:"359888000000",SK:"421905000000",SI:"38641000000",HU:"36300000000",
  CZ:"420777000000",HR:"385910000000",RO:"40722000000",GR:"306940000000"};
const routes=Object.keys(tariffs);
const active=async()=>companyId()===ENV_COMPANY && (await getSetting(pref()))?.enabled===true;
const why:Record<string,string>={
  input:"Провери мобилния номер и текста.",
  sender:"Няма разрешен подател за този номер в Zadarma.",
  template:"Zadarma изисква одобрен шаблон за този текст.",
  funds:"Недостатъчен баланс в Zadarma.",
  rejected:"Zadarma отказа SMS-а. Провери дневника на доставчика.",
  duplicate:"Вече има заявка за този SMS. Провери хронологията преди нов опит.",
  unknown:"Няма потвърден отговор. Провери дневника на Zadarma. Не изпращай повторно.",
  busy:"Линията е заета. Изчакай една минута.",
  unavailable:"Няма връзка с услугата за SMS на Zadarma.",
};
async function remote(input:Record<string,unknown>) {
  const token=env("AGENT_TOKEN")||"";
  if(companyId()!==ENV_COMPANY||token.length<32)throw bad("unavailable",why.unavailable);
  const url=(env("AGENT_URL")||"https://mitko-obazhdania.netlify.app").replace(/\/$/,"");
  const sending=input.op==="send"||input.op==="ownerTest";
  const res=await fetch(url+"/api/desk-sms",{method:"POST",redirect:"error",headers:{authorization:"Bearer "+token,"content-type":"application/json"},
    body:JSON.stringify(input),signal:AbortSignal.timeout(sending?20000:10000)}).catch(()=>null);
  const d=await res?.json().catch(()=>null);
  if(res?.ok && d?.ok===true && (!sending || (d.status==="accepted" && Number.isFinite(d.cost) && d.cost>=0 && /^[A-Z]{3}$/.test(d.currency)))) return d;
  const code=d?.ok===false && Object.hasOwn(why,d.error) ? d.error : sending?"unknown":"unavailable";
  throw new HttpError(code==="unknown"||code==="unavailable"?503:400,code,why[code]);
}

export async function serviceSettings(user:Actor) {
  if(companyId()!==ENV_COMPANY)return null;
  return {enabled:await active(),canManage:owner(user),markets:routes.map(cc=>MARKETS[cc].name)};
}
async function account(){
  const d=await remote({op:"status"});
  if(!Number.isFinite(d.balance)||! /^[A-Z]{3}$/.test(d.currency))throw bad("unavailable",why.unavailable);
  const last4=/^\d{4}$/.test(d.last4)?d.last4:"";
  const available=last4 ? await remote({op:"ownerCheck"}).then(r=>r.available===true).catch(()=>null):null;
  return {balance:d.balance,currency:d.currency,last4,templateCount:d.templateCount??null,available};
}
export async function serviceAdmin(user:Actor, action:string, b:any) {
  if(companyId()!==ENV_COMPANY||!owner(user))throw forbidden();
  if(action==="service-enable"&&b?.enabled===false){
    await setSetting(pref(),{enabled:false,at:new Date(),by:user.id});
    return {enabled:false};
  }
  if(!(await hit("sms:admin:"+companyId(),12,60)))throw tooMany();
  if(action==="service-status")return account();
  if(action==="service-routes"){
    if(!(await hit("sms:routes:"+companyId(),2,60)))throw tooMany();
    const results=[];
    for(let i=0;i<routes.length;i+=4)results.push(...await Promise.all(routes.slice(i,i+4).map(async cc=>({
      name:MARKETS[cc].name,available:await remote({op:"check",number:samples[cc]}).then(r=>r.available===true).catch(()=>null)
    }))));
    return {routes:results};
  }
  if(action==="service-enable"&&b?.enabled===true){
    const a=await account();
    if(a.balance<=0)throw bad("funds",why.funds);
    if(a.templateCount===null && a.available!==true)throw bad("unavailable",why.unavailable);
    await setSetting(pref(),{enabled:true,at:new Date(),by:user.id});
    return {enabled:true};
  }
  if(action==="service-test"&&b?.confirm===true&&await active()){
    const s=await account();
    if(!s.last4 || b.last4!==s.last4)throw bad("input","Тестовият номер е променен. Обнови настройките.");
    if(s.available!==true)throw bad("sender",why.sender);
    if(!(await hit("sms:test:"+companyId(),1,60)))throw tooMany();
    const requestId=digest("sms-test:"+companyId()+":"+s.last4+":"+Math.floor(Date.now()/300000));
    return remote({op:"ownerTest",requestId});
  }
  throw bad("input","Провери настройките за SMS.");
}

export function serviceHours(cc:string, now=new Date()){
  const inHours=(timeZone:string)=>{
    const h=Number(new Intl.DateTimeFormat("en-GB",{timeZone,hour:"2-digit",hourCycle:"h23"}).format(now));
    return h>=9&&h<21;
  };
  return inHours("Europe/Sofia") && (["BG","GR","RO"].includes(cc)||inHours("Europe/Prague"));
}

export async function serviceDraft(o:any,now=new Date()){
  if(!await active())return null;
  const cc=orderMarket(o);
  const number=smsDestination(o.phone,cc);
  if(!cc||!tariffs[cc])throw bad("market","Провери държавата на магазина и поръчката. Няма еднозначен пазар за SMS.");
  if(!number)throw bad("phone","Провери мобилния номер за "+MARKETS[cc].name+". При нужда го поправи в поръчката.");
  const key=o.stage==="at_office"?"office":o.stage==="shipped"?"shipped":
    ["new","prepared"].includes(o.stage)?"confirm":"";
  if(!key||o.archived_at||o.shop_active===false||["canceled","cancelled","returned","completed","archived"].includes(o.cb_status)||
    ["canceled","cancelled","returned","completed"].includes(o.mw_status)||["returned","refused","delivered"].includes(o.parcel_status))
    throw bad("stage","Служебен SMS се изпраща само за активна поръчка.");
  if(key==="shipped" && o.parcel_status!=="in_transit" && !o.cb_shipped && o.cb_status!=="shipped" && o.mw_status!=="shipped")
    throw bad("stage","Изчакай потвърждение, че пратката е изпратена.");
  if(key==="office"&&o.parcel_status!=="at_office")throw bad("stage","Изчакай потвърждение от куриера.");
  const text=serviceTexts(o,cc)[key];
  if(!text||text.length>280)throw bad("template","Провери името на магазина и номера на поръчката.");
  const parts=smsParts(text).parts;
  const id=digest(JSON.stringify([companyId(),o.id,key,o.tracking_no||"",key==="office"?o.office_since:null]));
  const revision=digest(JSON.stringify([id,number,text,cc,o.stage]));
  if(await one("SELECT 1 FROM optouts WHERE company_id=$1 AND contact=ANY($2::text[]) LIMIT 1",[companyId(),[number.slice(-9),number,String(o.phone||"").replace(/\D/g,"").slice(-9)]]))
    throw bad("optout","Клиентът е отказал контакт.");
  if(await one("SELECT 1 FROM order_events WHERE order_id=$1 AND kind='sms' AND info->>'requestId'=$2 AND (info->>'status') IN ('accepted','unknown') LIMIT 1",[o.id,id]))
    throw bad("duplicate",why.duplicate);
  return {provider:"zadarma",name:o.customer_name,phone:"+"+number,cc,market:MARKETS[cc].name,lang:MARKETS[cc].langName,
    label:({confirm:"Приета поръчка",shipped:"Изпратена пратка",office:"Чака за получаване"} as Record<string,string>)[key],
    text,parts,prices:tariffs[cc].map(n=>Math.round(n*parts*100)/100),revision,requestId:id,key,open:serviceHours(cc,now)};
}

export async function serviceSend(user:Actor,o:any,b:any,now=new Date()){
  const draft=await serviceDraft(o,now);
  if(!draft||b.confirm!==true||draft.revision!==b.revision)throw bad("stale","Данните са променени. Отвори поръчката отново.");
  if(!draft.open)throw bad("hours","SMS до клиент се изпраща от 9 до 21 ч. в България и в страната на получателя.");
  const {requestId,phone,text,key,parts,cc}=draft;
  const info={provider:"zadarma",requestId,parts,cc,template:key};
  const rates=await getRates();
  let r;
  try {
    r=await remote({op:"send",requestId,number:phone.slice(1),text});
  }catch(e:any){
    if(e.code!=="duplicate"){
      const status=e.code==="unknown"?"unknown":"rejected";
      const err=why[e.code]||why.unknown;
      await addEvent(o.id,"sms",status==="unknown"?"SMS с неясен статус. "+err:"SMS не е изпратен. "+err,
        {...info,ok:false,status,error:err},user.id);
    }
    throw e;
  }
  await addEvent(o.id,"sms","SMS до "+phone+": "+text,{...info,ok:true,cost:r.cost,currency:r.currency,costEur:r.cost/rateFor(r.currency,rates),status:"accepted"},user.id)
    .catch(()=>{throw new HttpError(503,"unknown","Zadarma прие SMS-а, но записът в хронологията не успя. Не изпращай повторно.")});
  return {status:"accepted",cost:r.cost,currency:r.currency,parts};
}
