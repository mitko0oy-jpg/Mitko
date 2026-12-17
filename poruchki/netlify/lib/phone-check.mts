import {createHmac,randomInt,randomUUID,timingSafeEqual} from "node:crypto";
import {getSetting,one,q,setSetting,hit} from "./db.mts";
import {cKey,companyId,ENV_COMPANY,shopScopeSql} from "./tenant.mts";
import {bad,env,forbidden,notFound,tooMany} from "./http.mts";
import {smsDestination} from "./sms-markets.mts";
import {mobicaLookup} from "./mobica.mts";

type Status="missing"|"unchecked"|"invalid_format"|"landline"|"pending"|"valid"|"invalid"|"absent"|"unknown"|"unavailable";
type Actor={role:string;owner:boolean;id:number};
type Local={status:Status;number?:string};
type Check={status:Status;at?:string;canCheck?:boolean;price?:number;revision?:string};
type Policy={enabled:boolean;auto:boolean;price:number;dailyLimit:number;linkId:string;version:string};
type Cached={status:Status;at:string;reference:string;version:string};
const policyKey=()=>cKey("mobica_hlr");
const owner=(u?:Actor)=>u?.owner===true && u.role==="admin" && companyId()===ENV_COMPANY;
const linkedId=async()=> (await one("SELECT value->>'id' AS id FROM settings WHERE key=$1",[cKey("mobica_link")]))?.id;
const sign=(s:string)=>createHmac("sha256",env("SECRET_KEY")||"").update("orderdesk-hlr:"+companyId()+":"+s).digest("hex");
const keyOf=(number:string)=>cKey("hlr:"+sign(number));
const local=(o:any):Local|null=>{
  if((o.region??o.shop_region)!=="bg")return null;
  for(const field of [o.country,o.delivery?.country]){
    const country=String(field||"").trim().toUpperCase();
    if(country && !["BG","BGR","БЪЛГАРИЯ","BULGARIA"].includes(country))return null;
  }
  return classifyPhone(o.phone);
};

export function classifyPhone(input:unknown):Local {
  const raw=String(input??"").trim();
  if(!raw)return {status:"missing"};
  const compact=raw.replace(/[\s\-()./]/g,"");
  if(!/^\+?\d+$/.test(compact))return {status:"invalid_format"};
  if(/^(?:\+|00)(?!359)/.test(compact) && /^(?:\+|00)[1-9]\d{6,14}$/.test(compact))
    return {status:"unknown"};
  const number=smsDestination(compact,"BG");
  if(number)return {status:"unchecked",number};
  const national=compact.replace(/^(?:(?:\+|00)?359(?=\d{8,}$)|0)/,"");
  if(/^[2-7]\d{7}$/.test(national))return {status:"landline"};
  // Avoid treating an unfamiliar prefix or service number as proof of fraud.
  if(/^[2-9]\d{7,8}$/.test(national) && !/^(?:8[789]|98|99[69])/.test(national))return {status:"unknown"};
  return {status:"invalid_format"};
}

export function decodeHLR(status:string,reason:string):Status {
  if(status==="1000")return "valid";
  if(["55","56"].includes(reason))return "unavailable";
  if(status!=="1205")return "unknown";
  if(["1","28","43","97"].includes(reason))return "absent";
  if(!reason||reason==="9")return "invalid";
  return "unknown";
}

const disabled={enabled:false,auto:false,price:null,dailyLimit:null};
async function policy():Promise<Policy|null>{
  if(companyId()!==ENV_COMPANY)return null;
  const p=await getSetting<Policy>(policyKey());
  if(!p?.enabled||!p.linkId||!p.version||!Number.isInteger(p.dailyLimit)||p.dailyLimit<1||
      p.dailyLimit>10000||!Number.isFinite(p.price)||p.price<0||p.price>10||
      (env("SECRET_KEY")||"").length<32 || p.linkId!==await linkedId())return null;
  return p;
}
export async function hlrSettings(user:Actor,b?:any){
  if(!owner(user))throw forbidden();
  if(b!==undefined){
    if(b?.confirm!==true||typeof b.enabled!=="boolean")throw bad("confirm","Потвърди промяната.");
    if(!b.enabled)await setSetting(policyKey(),disabled);
    else{
      const {price,dailyLimit,auto}=b;
      if(typeof auto!=="boolean"||!Number.isFinite(price)||price<0||price>10||
        Math.abs(price*100000-Math.round(price*100000))>1e-8||!Number.isInteger(dailyLimit)||dailyLimit<1||dailyLimit>10000)
        throw bad("policy","Въведи потвърдена цена и дневен лимит за проверките.");
      const linkId=await linkedId();
      if(!linkId || (env("SECRET_KEY")||"").length<32)throw bad("link","Свържи профила в Mobica.");
      await setSetting(policyKey(),{enabled:true,auto,price,dailyLimit,linkId,version:randomUUID(),by:user.id,at:new Date()});
    }
  }
  const p=await policy();
  return p?{enabled:true,auto:p.auto,price:p.price,dailyLimit:p.dailyLimit}:disabled;
}

const ttl=(s:Status)=>({valid:86400,invalid:86400,absent:1800,pending:180,unavailable:3600,unknown:3600,invalid_format:86400} as Record<string,number>)[s]||0;
function fresh(v:Cached|undefined):Check|null {
  if(!v)return null;
  const age=(Date.now()-Date.parse(v.at))/1000;
  if(age>=0 && age<ttl(v.status))return {status:v.status,at:v.at};
  if(v.status==="pending" && age>=180 && age<3600)return {status:"unknown",at:v.at};
  return null;
}
async function inspect(rows:any[],p:Policy|null,manage=false):Promise<(Check|null)[]>{
  const base=rows.map(local);
  const keys=base.map(x=>x?.number && (env("SECRET_KEY")||"").length>=32 ? keyOf(x.number):"");
  const unique=[...new Set(keys.filter(Boolean))];
  const cache=new Map<string,Cached>();
  if(unique.length)for(const r of await q("SELECT key,value FROM settings WHERE key=ANY($1::text[])",[unique]))
    cache.set(r.key,r.value);
  return base.map((x,i)=>{
    if(!x)return null;
    const known=fresh(cache.get(keys[i]));
    if(known)return known;
    if(manage&&p&&x.number&&keys[i])return {status:x.status,canCheck:true,price:p.price,
      revision:sign(rows[i].id+":"+x.number+":"+p.version)};
    return {status:x.status};
  });
}
export async function phoneChecks(rows:any[],user?:Actor){
  if(companyId()!==ENV_COMPANY)return rows.map(()=>null);
  return inspect(rows,owner(user)?await policy():null,owner(user));
}

function origin(){
  const url=new URL(env("URL")||"https://mitko-poruchki.netlify.app");
  if(url.protocol!=="https:"||url.hostname!=="mitko-poruchki.netlify.app")throw bad("origin","HLR е достъпен само от основната платформа.");
  return url.origin;
}
const refSignature=(number:string,reference:string)=>sign("callback:"+reference+":"+number);
async function queue(rows:any[],p:Policy,manual:boolean){
  const host=origin();
  const list=new Map<string,string>();
  for(const row of rows){
    const number=local(row)?.number;
    if(!number || list.has(number))continue;
    if(list.size>=12)break;
    list.set(number,String(randomInt(100000000,1000000000)));
  }
  const hlr:{number:string;reference:string;url:string}[]=[];
  const day=new Intl.DateTimeFormat("sv-SE",{timeZone:"Europe/Sofia"}).format(new Date());
  for(const [number,reference] of list){
    const key=keyOf(number);
    if(!await hit(cKey("hlr-lock:"+sign(number)),1,60))continue;
    if(fresh(await getSetting<Cached>(key)??undefined))continue;
    const current=await policy();
    if(current?.version!==p.version||(!manual&&!current.auto))break;
    const quota=await one(`INSERT INTO rate_hits (key,window_start,count) VALUES ($1,now(),1)
      ON CONFLICT(key) DO UPDATE SET count=rate_hits.count+1 WHERE rate_hits.count<$2 RETURNING count`,
      [cKey("hlr-count:"+day),p.dailyLimit]);
    if(!quota){if(manual)throw tooMany("Достигнат е дневният лимит за HLR.");break}
    await setSetting(key,{reference,status:"pending",at:new Date(),version:p.version});
    const signature=refSignature(number,reference);
    hlr.push({number,reference,url:host+"/api/phone-check/result/"+signature});
  }
  if(!hlr.length)return;
  // No automatic retry on an ambiguous response. Only signed callbacks change validity.
  const code=await mobicaLookup(p.linkId,hlr).catch(()=>null);
  if(!code||code==="1004")return;
  for(const {number,reference} of hlr)await one(`UPDATE settings SET value=value || $3::jsonb,updated_at=now()
    WHERE key=$1 AND value->>'reference'=$2 AND value->>'status'='pending' RETURNING key`,
    [keyOf(number),reference,JSON.stringify({status:code==="1006"&&hlr.length===1?"invalid_format":"unavailable"})]);
}

export async function manualCheck(user:Actor,b:any){
  if(!owner(user))throw forbidden();
  const p=await policy();
  if(!p||b?.confirm!==true||!Number.isSafeInteger(Number(b.orderId)))throw bad("off","HLR не е активиран или липсва потвърждение.");
  const o=await one(`SELECT o.id,o.phone,o.country,o.delivery,s.region FROM orders o JOIN shops s ON s.id=o.shop
    WHERE o.id=$1 AND s.company_id=$2${shopScopeSql("o.shop")}`,[Number(b.orderId),companyId()]);
  if(!o)throw notFound();
  const [check]=await inspect([o],p,true);
  if(!check?.canCheck||check.revision!==b.revision)throw bad("stale","Обнови поръчката и провери номера и цената.");
  await queue([o],p,true);
  return {ok:true};
}

export async function hlrResult(signature:string,params:URLSearchParams){
  if(companyId()!==ENV_COMPANY || (env("SECRET_KEY")||"").length<32||!/^[a-f0-9]{64}$/.test(signature))throw notFound();
  const get=(k:string)=>String(params.get(k)??params.get(k.toLowerCase())??"").trim();
  const number=smsDestination(get("NUMBER"),"BG"),reference=get("REFERENCE");
  if(!number||!/^\d{9}$/.test(reference)||
    !timingSafeEqual(Buffer.from(signature),Buffer.from(refSignature(number,reference))))throw notFound();
  const status=decodeHLR(get("STATUS"),get("REASON"));
  // Never retain IMSI, serving network, location or the incoming callback payload.
  await one(`UPDATE settings SET value=value || $3::jsonb,updated_at=now()
    WHERE key=$1 AND value->>'reference'=$2 AND value->>'status'='pending'
    AND updated_at>=now()-interval '1 hour' RETURNING key`,
    [keyOf(number),reference,JSON.stringify({status,at:new Date()})]);
  return {ok:true};
}

export async function screenForDial(rows:any[],preflight=false){
  if(!rows.length||companyId()!==ENV_COMPANY)return rows.map(()=>({status:"unchecked",hold:false}));
  const p=preflight?await policy():null;
  let checks=await inspect(rows,p);
  if(preflight&&p?.auto){
    const targets=rows.filter((o,i)=>checks[i]?.status==="unchecked" && local(o)?.number);
    if(targets.length){await queue(targets,p,false); checks=await inspect(rows,p)}
  }
  return checks.map(c=>{
    const status=c?.status??"unchecked";
    return {status,hold:["missing","invalid","invalid_format","absent","pending"].includes(status)
      || (p?.auto===true && c?.status==="unchecked")};
  });
}
