import {seal,unseal} from "./secret.mts";
// A Gmail answer can move a cart into owner review. Only the interactive
// approval endpoint has access to the warehouse write operation.
import {getSetting,setSetting,one,q,tx} from "./db.mts";
import {companyId,cKey} from "./tenant.mts";
import {copy,fail,google,gmailConfig,hash,readReply,redirectUri,sendRequest} from "./recovery-mail.mts";
import {MARKETS,shopCountry} from "./countries.mts";
import {validEmail} from "./email.mts";
import {cartValue,optedOut,shopAllows,reminderSettings,type Lang} from "./reminders.mts";
import {baInfo,baToken,ba,BASE} from "./bigarena.mts";
import {MATCH,ORDERED} from "./leads.mts";
import {HttpError,str} from "./http.mts";
import {sofiaDay} from "./dates.mts";
import {allSites,cb,normalize,PAGE} from "./cb.mts";
import {e164} from "./capi.mts";

type Live={shops:string[],since?:string};
const live=async():Promise<Live>=>await getSetting<Live>(cKey("recovery_live"))||{shops:[]};
async function targets(){
  const cfg=await reminderSettings();
  return (await baInfo()).shops.map(s=>{
    const cc=shopCountry({id:s.shop,domain:s.domain,label:s.label})||(!s.abroad?"BG":"");
    const lang=MARKETS[cc]?.lang as Lang;
    return {id:s.shop,label:s.label,cc,lang,ba:!!s.token,email:shopAllows(cfg,s.shop,"email"),supported:!!copy[lang],
      suggested:/zdrav|bee.?venom|vcel|здравец/i.test(s.label+" "+s.domain)};
  });
}
export async function savePlan(b:any){
  const shops=await targets();
  const ids:string[]=Array.from(new Set<string>(Array.isArray(b.shops)?b.shops:[]));
  const mail=str(b.mail,220).toLowerCase();
  if(!validEmail(mail)||!ids.length||ids.some(id=>!shops.some(s=>s.id===id&&s.supported)))
    throw fail("Попълни имейл и избери поне един магазин.");
  await setSetting(cKey("recovery_plan"),{mail,shops:ids});
}
export async function activate(b:any){
  const cfg=await gmailConfig(),shops=await targets();
  const ids:string[]=Array.from(new Set<string>(Array.isArray(b.shops)?b.shops:[]));
  if(!cfg||!ids.length||b.accept!==true||cfg.mail!==b.mail||ids.some(id=>!shops.some(s=>s.id===id&&s.email&&s.supported)))
    throw fail("Свържи Gmail и избери магазини с разрешени напомняния по имейл и наложен платеж.");
  await setSetting(cKey("recovery_live"),{shops:ids,since:new Date().toISOString()});
}
const joined=`SELECT l.id,l.shop,l.name,l.phone,l.email,l.city,l.address,l.postal,l.cart,l.total AS raw_total,l.known,
  l.first_at,l.last_at,l.status,s.synced_at,s.last_error,s.active,s.domain,s.label,s.currency,
  o.id AS oid,o.items,o.total,o.edit,o.customer_name,o.email AS order_email,o.phone AS order_phone,
  o.city AS order_city,o.address AS order_address,o.cb_status,o.archived_at,o.tracking_no,o.canceled_at,o.paid,
  ${ORDERED} AS purchased,
  EXISTS(SELECT 1 FROM lead_messages lm WHERE lm.lead_id=l.id AND lm.ok AND lm.channel='email' AND (r.created_at IS NULL OR lm.at<r.created_at OR lm.step='manual')) AS contacted,
  r.thread_id,r.message_id,r.mailbox,r.reference,r.answered_id,r.state,r.snapshot,r.reason,r.created_at,r.warehouse_id
  FROM leads l JOIN shops s ON s.id=l.shop JOIN orders o ON o.lead_id=l.id AND o.shop=l.shop
  LEFT JOIN email_recovery r ON r.lead_id=l.id AND r.company_id=s.company_id ${MATCH}
  WHERE s.company_id=$1`;
const load=(id:number)=>one<any>(joined+" AND l.id=$2",[companyId(),id]);
const fingerprint=(o:any)=>hash(JSON.stringify([o.shop,o.id,o.name,o.phone,o.email,o.city,o.address,o.postal,o.items,o.total,o.currency,o.raw_total,o.cart,o.domain,o.cc]));
export function issue(o:any){
  if(!o||o.purchased||o.status!=="open"||o.cb_status!=="abandoned"||o.archived_at||o.tracking_no||o.canceled_at||o.paid)return "Поръчана, скрита или обработена количка.";
  if(o.edit||o.known||o.contacted||!o.active)return "Проверка на историята на количката.";
  if(!o.lang||!copy[o.lang as Lang]||!o.cc||!o.domain||!validEmail(o.email||"")||!/^.+\s+.+$/u.test(o.name||"")||
     !o.city?.trim()||!o.address?.trim()||o.address.length<5||!/^\d{9,15}$/.test(String(o.phone||"").replace(/\D/g,"")))return "Липсват данни за клиента или адреса.";
  if(!/^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(o.email)||
     [o.city,o.address,...(o.items||[]).map((i:any)=>i.name)].some(x=>/(?:https?:|www\.|@|[\r\n]|[\u202a-\u202e])/iu.test(x)))
    return "Провери данните за контакт.";
  if(o.name!==o.customer_name||o.email!==o.order_email||o.city!==o.order_city||o.address!==o.order_address||o.phone!==o.order_phone)
    return "Променени данни в магазина.";
  const price=cartValue(o.raw_total,{rates:{},date:null});
  const cents=(x:any)=>Math.round(Number(x)*100);
  if(!o.items?.length||o.items.length!==o.cart?.length||!o.total||Number(o.total)<=0||cents(o.total)!==cents(price.amount)||
     price.currency!==o.currency||o.currency!==MARKETS[o.cc]?.currency||o.items.some((i:any,k:number)=>!i.name||i.name==="Продукт"||i.digital||
      !Number.isInteger(i.qty)||i.qty<=0||i.total<0||o.cart[k].split(" · ").length!==3||
      String(i.qty)!==o.cart[k].split(" · ")[1].trim()||!o.cart[k].startsWith(i.name)||
      cents(cartValue(o.cart[k].split(" · ")[2],{rates:{},date:null}).amount)!==cents(i.total))||
     o.items.reduce((s:number,i:any)=>s+cents(i.total),0)>cents(o.total))return "Неясни продукти, количества или сума.";
  if(o.snapshot&&o.snapshot!==fingerprint(o))return "Промяна след писмото.";
  return "";
}

async function current(o:any,shop:any){
  if(!o||!shop?.supported||!shop.email)return "Магазинът не е настроен.";
  o.lang=shop.lang;o.cc=shop.cc;
  const why=issue(o);
  if(why)return why;
  if(await optedOut(o.email))return "Отписан получател.";
  if(!o.synced_at||o.last_error||Date.now()-Date.parse(o.synced_at)>3600000)return "Изчакай актуална синхронизация на магазина.";
  return "";
}
const change=async(id:number,from:string,state:string,reason="",reply?:string)=>
  one("UPDATE email_recovery SET state=$4,reason=$5,answered_id=coalesce($6,answered_id),checked_at=now() WHERE company_id=$1 AND lead_id=$2 AND state=$3 RETURNING lead_id",
    [companyId(),id,from,state,reason,reply||null]);
type Gmail=ReturnType<typeof google>;
async function checkThread(o:any,g:Gmail,access:string){
  const thread=await g.api(access,"threads/"+encodeURIComponent(o.thread_id)+"?format=full");
  const answer=readReply(thread,o,o.lang);
  if(o.state==="approval"&&(answer.state!=="approval"||answer.id!==o.answered_id)){
    await change(o.id,"approval","review","Промяна на разговора. Провери Gmail.");
    return false;
  }
  return !!await change(o.id,o.state,answer.state,answer.reason,answer.id);
}
// The owner reviews a fixed set of contacts for this month. No automatic expansion
// of the approved list, phone numbers, addresses or OAuth tokens sent to the UI.
const monthStart=()=>sofiaDay(Date.now()).slice(0,7)+"-01";
const phoneKey=(p:string)=>String(p||"").replace(/\D/g,"").slice(-9);
const mailKey=(e:string)=>{
  const [user,domain]=String(e||"").trim().toLowerCase().split("@");
  return ["gmail.com","googlemail.com"].includes(domain)?user.split("+")[0].replace(/\./g,"")+"@gmail.com":user.split("+")[0]+"@"+domain;
};
export async function gmailContacted(g:Gmail,access:string,email:string){
  const addresses=[...new Set([email.toLowerCase(),mailKey(email)])];
  if(addresses.some(a=>!/^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/.test(a)))throw fail("Провери имейла.");
  const search=addresses.flatMap(a=>["to","cc","bcc"].map(h=>h+':"'+a+'"')).join(" ");
  const params=new URLSearchParams({q:"{"+search+"}",labelIds:"SENT",maxResults:"1",includeSpamTrash:"true",fields:"messages(id),resultSizeEstimate,nextPageToken"});
  const found=await g.api(access,"messages?"+params);
  if(found?.messages?.length||found?.nextPageToken||found?.resultSizeEstimate>0)return true;
  if(found?.resultSizeEstimate!==0||found.messages!==undefined&&!Array.isArray(found.messages))throw fail("Непълна проверка на изпратената поща.");
  return false;
}
type Ticket={co:number;who:string;box:string;shop:string;id:string;month:string;expires:number;stamp:string;stage:"local"|"checked";run:string};
const invalid=()=>fail("Проверката е изтекла или настройките са променени. Направи нова проверка.");
const batchContext=async(session:string)=>{
  const [cfg,shops,s]=await Promise.all([gmailConfig(),targets(),live()]);
  if(!cfg||!s.shops.length||!s.since)throw fail("Нужни са активна поща и включен режим с одобрение.");
  return {cfg,shops:shops.filter(x=>x.ba&&x.email&&x.supported),co:companyId(),month:monthStart(),who:hash(session),box:hash(cfg.mail),run:s.since};
};
const seenSet=()=>({mail:new Set<string>(),phone:new Set<string>()});
function remember(seen:ReturnType<typeof seenSet>,o:any){
  const m=mailKey(o.email),p=phoneKey(o.phone);
  const known=seen.mail.has(m)||seen.phone.has(p);
  if(o.email)seen.mail.add(m);if(p.length>=9)seen.phone.add(p);
  return known;
}
async function contacts(co:number,month:string){
  const seen=seenSet();
  const prior=await q<any>(`SELECT l.email,l.phone FROM leads l JOIN shops s ON s.id=l.shop WHERE s.company_id=$1
    AND (EXISTS(SELECT 1 FROM email_recovery r WHERE r.company_id=$1 AND r.lead_id=l.id)
      OR EXISTS(SELECT 1 FROM lead_messages lm WHERE lm.lead_id=l.id AND lm.channel='email')
      OR l.status='dismissed')
    UNION ALL SELECT o.email,o.phone FROM orders o JOIN shops s ON s.id=o.shop WHERE s.company_id=$1
      AND o.ordered_at>=($2::date::timestamp AT TIME ZONE 'Europe/Sofia') AND (o.cb_status<>'abandoned' OR o.canceled_at IS NOT NULL OR o.paid)
    UNION ALL SELECT contact,'' FROM optouts WHERE company_id=$1 AND contact LIKE '%@%'`,[co,month]);
  for(const x of prior)remember(seen,x);
  return seen;
}
function batchIssue(o:any,shop:any,mail:string){
  if(!shop||o.reference||o.purchased||o.status!=="open"||o.cb_status!=="abandoned"||o.archived_at||o.canceled_at||o.paid||o.tracking_no)return "Обработена поръчка";
  o.cc=shop.cc;o.lang=shop.lang;
  if(Date.now()-Date.parse(o.last_at)<1200000)return "Изчаква 20 минути";
  if(!o.synced_at||o.last_error||Date.now()-Date.parse(o.synced_at)>3600000)return "Неактуална синхронизация";
  if(mailKey(o.email)===mailKey(mail)||/(?:^|\s)(?:test|тест|проба|demo)(?:\s|$)/i.test(o.name)||/@(?:example\.(?:com|org|net)|[^@]+\.test)$/i.test(o.email))return "Тестова количка";
  return issue(o);
}
export async function monthPreview(b:any,session:string){
  const {co,month,cfg,who,shops,box,run}=await batchContext(session);
  const ids:string[]=[...new Set<string>(Array.isArray(b?.shops)?b.shops:[])];
  if(!ids.length||ids.some(x=>!shops.some(s=>s.id===x)))throw fail("Избери свързани магазини.");
  const selected=shops.filter(s=>ids.includes(s.id));
  const [rows,seen]=await Promise.all([q<any>(joined+` AND l.shop=ANY($2::text[]) AND l.first_at>=($3::date::timestamp AT TIME ZONE 'Europe/Sofia')
    AND l.first_at<=now() AND l.status='open' AND o.cb_status='abandoned' AND NOT ${ORDERED}
    AND NOT o.paid AND o.canceled_at IS NULL AND o.archived_at IS NULL ORDER BY l.last_at DESC,l.id DESC`,[co,ids,month]),contacts(co,month)]);
  const reasons:Record<string,number>={},tickets:string[]=[];
  const counts=selected.map(s=>({shop:s.id,label:s.label,open:0}));
  for(const o of rows){
    counts.find(x=>x.shop===o.shop)!.open++;
    const known=remember(seen,o);
    const why=known?"Повторен контакт, отказ или друга поръчка":batchIssue(o,selected.find(x=>x.id===o.shop),cfg.mail);
    if(why){reasons[why]=(reasons[why]||0)+1;continue}
    const ticket:Ticket={co,who,box,run,month,shop:o.shop,id:String(o.id),expires:Date.now()+1800000,stamp:fingerprint(o),stage:"local"};
    tickets.push(seal(ticket));
  }
  return {month,counts,reasons,tickets};
}
export async function processMonth(b:any,session:string,send:boolean,g=google()){
  const {co,month,cfg,who,shops,box,run}=await batchContext(session);
  if(!Array.isArray(b?.tickets)||!b.tickets.length||b.tickets.length>(send?2:6)||send&&b.confirm!==true)throw invalid();
  const items:Ticket[]=b.tickets.map((s:string)=>{
    let x:Ticket;try{x=unseal<Ticket>(s)}catch{throw invalid()}
    if(!x||x.co!==co||x.month!==month||x.box!==box||x.who!==who||x.run!==run||x.expires<Date.now()||
       x.stage!==(send?"checked":"local")||!shops.some(a=>a.id===x.shop))throw invalid();
    return x;
  });
  const [access,seen]=await Promise.all([g.access(cfg),contacts(co,month)]);
  const check=async(x:Ticket)=>{
    const o=await load(Number(x.id)),shop=shops.find(s=>s.id===x.shop);
    const skip=(reason:string)=>({shop:x.shop,reason});
    if(!o||o.shop!==x.shop||batchIssue(o,shop,cfg.mail)||x.stamp!==fingerprint(o)||remember(seen,o)||await current(o,shop))return skip("Промяна или повторен контакт");
    if(await gmailContacted(g,access,o.email))return skip("Вече има писмо в Gmail");
    if(!send)return {shop:x.shop,ticket:seal({...x,stage:"checked"})};
    const outcome=await request(o,cfg,g,access,x);
    return {shop:x.shop,outcome};
  };
  if(!send)return {results:await Promise.all(items.map(check))};
  const results=[];
  for(const x of items){
    try{const item=await check(x);results.push(item);if("outcome" in item&&item.outcome==="review")break}
    catch{results.push({shop:x.shop,outcome:"review"});break}
  }
  return {results};
}

async function request(o:any,cfg:any,g:Gmail,access:string,monthly?:Ticket){
  const co=companyId(),ref=`ODR-${co}-${o.id}`;
  // Serialize email + shop claims. Never retry a send with an unknown outcome.
  const claimed=await tx(async db=>{
    for(const v of ["mail:"+mailKey(o.email),"phone:"+phoneKey(o.phone)])await db("SELECT pg_advisory_xact_lock(hashtext($1))",[co+":"+v]);
    const [existing]=await db(`SELECT 1 FROM email_recovery r JOIN leads l ON l.id=r.lead_id
      WHERE r.company_id=$1 AND ($4::boolean OR r.created_at>now()-interval '72 hours')
      AND (lower(l.email)=lower($2) OR right(regexp_replace(l.phone,'\\D','','g'),9)=$3) LIMIT 1`,[co,o.email,phoneKey(o.phone),!!monthly]);
    if(existing)return false;
    const rows=await db(`INSERT INTO email_recovery(lead_id,company_id,state,snapshot,reference,mailbox)
      VALUES($1,$2,'sending',$3,$4,$5) ON CONFLICT DO NOTHING RETURNING lead_id`,[o.id,co,fingerprint(o),ref,cfg.mail]);
    return rows.length>0;
  });
  if(!claimed)return 'skipped';
  try{
    const again=await load(o.id);
    const setting=await live();
    const outside=monthly?(!setting.shops.length||setting.since!==monthly.run||monthly.month!==monthStart()||
      monthly.expires<Date.now()||!await baToken(o.shop)||!again||sofiaDay(new Date(again.first_at))<monthly.month):
      (!setting.shops.includes(o.shop)||!again||Date.parse(again.first_at)<Date.parse(setting.since!));
    if(outside||!again||
      !shopAllows(await reminderSettings(),o.shop,"email")||await current(again,{lang:o.lang,cc:o.cc,supported:true,email:true})||Date.now()-Date.parse(again.last_at)<1200000||
      (await gmailConfig())?.mail!==cfg.mail){
      await change(o.id,"sending","closed","Данните или настройките се промениха.");return "skipped";
    }
    const result=await sendRequest(g,access,cfg.mail,o,ref);
    await tx(async db=>{
      await db("UPDATE email_recovery SET state='waiting',thread_id=$1,message_id=$2,checked_at=now() WHERE company_id=$3 AND lead_id=$4 AND state='sending'",[result.threadId,result.id,co,o.id]);
      await db("INSERT INTO lead_messages(lead_id,channel,step,text,ok) VALUES($1,'email','auto1',$2,true)",[o.id,"Gmail · "+ref]);
    });
    return "sent";
  }catch{
    await change(o.id,"sending","review","Провери „Изпратени“ в Gmail. Няма повторно изпращане.");return "review";
  }
}
export async function runRecovery(deadline:number,g=google(),clock=new Date(),onlyReplies=false){
  const settings=await live();
  if(!onlyReplies&&(!settings.shops.length||!settings.since))return;
  const cfg=await gmailConfig();if(!cfg)return;
  const co=companyId(),shops=await targets(),target=(o:any)=>shops.find(s=>s.id===o.shop);
  const waiting=await q<any>(joined+` AND r.state IN ('waiting','approval') AND r.mailbox=$2
    ORDER BY r.checked_at ASC NULLS FIRST LIMIT 15`,[co,cfg.mail]);
  const hour=Number(new Intl.DateTimeFormat("en-GB",{timeZone:"Europe/Sofia",hour:"2-digit",hour12:false}).format(clock));
  const fresh=onlyReplies||hour<9||hour>=21?[]:await q<any>(joined+` AND l.shop=ANY($2::text[]) AND l.first_at>=$3
    AND l.last_at BETWEEN now()-interval '24 hours' AND now()-interval '20 minutes'
    AND l.status='open' AND NOT ${ORDERED} AND NOT l.known AND l.email<>'' AND o.cb_status='abandoned'
    AND r.lead_id IS NULL AND o.archived_at IS NULL AND o.canceled_at IS NULL AND s.active
    ORDER BY l.last_at DESC LIMIT 100`,[co,settings.shops,settings.since]);
  if(!waiting.length&&!fresh.length)return;
  let access="";
  try{
    access=await g.access(cfg);
    for(const o of waiting){
      if(Date.now()>deadline-1500)break;
      if(Date.now()-Date.parse(o.created_at)>72*3600000){await change(o.id,o.state,"closed","Изтекли 72 часа.");continue;}
      const why=await current(o,target(o));
      if(why){if(!why.startsWith("Изчакай"))await change(o.id,o.state,"review",why);continue;}
      await checkThread(o,g,access);
    }
    let count=0;
    for(const o of fresh){
      if(Date.now()>deadline-1500||count>=10)break;
      if(await current(o,target(o)))continue;
      await request(o,cfg,g,access);count++;
    }
    await setSetting(cKey("recovery_check"),{at:new Date(),ok:true});
  }catch{
    await setSetting(cKey("recovery_check"),{at:new Date(),ok:false});
  }
}

export async function recoveryDesk(){
  const [settings,cfg,shops,check,rows]=await Promise.all([live(),gmailConfig(),targets(),getSetting<any>(cKey("recovery_check")),
    q<any>(joined+` AND r.lead_id IS NOT NULL AND r.created_at>now()-interval '30 days'
      ORDER BY CASE r.state WHEN 'approval' THEN 0 WHEN 'uncertain' THEN 1 WHEN 'review' THEN 2 WHEN 'waiting' THEN 3 ELSE 4 END,r.created_at DESC LIMIT 120`,[companyId()])]);
  const catalog=rows.some(o=>o.state==="approval")?await q<any>(`SELECT p.shop,p.title,p.price::float AS price,p.sku FROM products p JOIN shops s ON s.id=p.shop
    WHERE s.company_id=$1 AND NOT p.hidden AND p.sku<>'' AND p.shop=ANY($2::text[])`,[companyId(),rows.map(x=>x.shop)]):[];
  const plan=await getSetting<any>(cKey("recovery_plan"));
  return {settings,plan,mail:cfg?.mail||"",check,shops,redirect:redirectUri(),rows:rows.map(o=>{
    const shop=shops.find(x=>x.id===o.shop);
    const {id,shop:shopId,label,reference,state,reason,created_at,warehouse_id,oid}=o;
    const fields=state==="approval"?{name:o.name,phone:o.phone,address:o.address,city:o.city,postal:o.postal,total:o.total,currency:o.currency,snapshot:o.snapshot,reply:o.answered_id,
      items:o.items.map((i:any)=>{
        const exact=catalog.filter(p=>p.shop===o.shop&&p.title===i.name&&Math.round(p.price*i.qty*100)===Math.round(i.total*100));
        return {name:i.name,qty:i.qty,sku:exact.length===1?exact[0].sku:""};
      })}:{};
    return {id,shop:shopId,oid,label,reference,state,reason,created_at,warehouse_id,ba:!!shop?.ba,cc:shop?.cc,thread:o.thread_id,...fields};
  })};
}
export function warehouseOrder(o:any,b:any){
  const zip=str(b.postal,20).replace(/[\s-]/g,""),cc=o.cc;
  const length:Record<string,number>={SK:5,SI:4,HU:4,BG:4,CZ:5,PL:5,RO:6,GR:5,HR:5};
  if(!/^\d+$/.test(zip)||zip.length!==length[cc]||(o.postal&&o.postal.replace(/[\s-]/g,"")!==zip))
    throw fail("Провери пощенския код. При сменен адрес е нужна нова проверка.");
  if(!Array.isArray(b.items)||b.items.length!==o.items.length||b.items.some((i:any)=>!i||!str(i.sku,100)||i.sku.length>100||/[\r\n]/.test(i.sku)))throw fail("Посочи складовия код за всеки артикул.");
  const phone=e164(o.phone,cc);
  if(!phone.startsWith(MARKETS[cc].dial)||!/^\d{9,15}$/.test(phone))throw fail("Провери държавата и телефона.");
  return {api_order_id:o.reference,client_order_id:o.reference,status:"fulfillment_validation",customer_name:o.name,customer_telephone:"+"+phone,
    customer_email:o.email,country_code:cc,shipping_address:{city:o.city,address_text:o.address,post_code:zip},
    products:o.items.map((i:any,k:number)=>({sku:str(b.items[k].sku,100),quantity:i.qty})),payment_method:"cod",payment_amount:Number(o.total).toFixed(2),currency_code:o.currency,strict_stock:true};
}
// Verify the shop too. The local sync may be a few minutes behind.
async function verifyStore(o:any){
  const shop=(await allSites()).find(s=>s.id===o.shop&&s.company===companyId());
  if(!shop)throw fail("Не открих магазина.");
  const start=Math.floor(Date.parse(o.first_at)/1000)-1800,end=Math.floor(Date.now()/1000);
  for(let skip=0;skip<PAGE*20;skip+=PAGE){
    const page=await cb(shop,"/orders",{query:{created_at_min:start,created_at_max:end,limit:PAGE,skip},timeoutMs:5000});
    if(!Array.isArray(page?.items)||page.items.some((x:any)=>!x?.id))throw fail("Магазинът не върна ясен списък с поръчки.");
    if(page.items.some((x:any)=>{
      const a=normalize(x);
      return a.email.toLowerCase()===o.email.toLowerCase()||e164(a.phone,o.cc)===e164(o.phone,o.cc);
    }))throw fail("Клиентът вече има поръчка в магазина.");
    if(page.items.length<PAGE&&Number(page.totalCount)>skip+page.items.length)throw fail("Не са проверени всички поръчки.");
    if(page.items.length<PAGE||page.totalCount&&skip+page.items.length>=page.totalCount)return;
  }
  throw fail("Не може да се провери цялата история на магазина.");
}
export async function dismiss(id:number){
  const row=await one("UPDATE email_recovery SET state='closed',reason='Затворено от собственика.',checked_at=now() WHERE company_id=$1 AND lead_id=$2 AND state IN ('review','approval','waiting') RETURNING lead_id",[companyId(),id]);
  if(!row)throw fail("Състоянието е променено.");
}
export async function approve(b:any,user:any,g=google(),verify=verifyStore,send:typeof fetch=fetch){
  const id=Number(b.id),co=companyId(),o=await load(id);
  if(!o||o.state!=="approval"||b.confirm!==true||b.reply!==o.answered_id||!o.answered_id||b.snapshot!==o.snapshot)
    throw fail("Нужни са актуален отговор от клиента и изрично одобрение.");
  const shop=(await targets()).find(x=>x.id===o.shop);
  const why=await current(o,shop);
  if(why)throw fail(why);
  if(Date.now()-Date.parse(o.created_at)>72*3600000)throw fail("Потвърждението е изтекло.");
  const token=await baToken(o.shop),cfg=await gmailConfig();
  if(!token||!cfg||cfg.mail!==o.mailbox)throw fail("Провери Gmail и връзката с BigArena за магазина.");
  const payload=warehouseOrder(o,b);
  if(!await checkThread(o,g,await g.access(cfg)))throw fail("Промяна в отговора. Провери Gmail.");
  await verify(o);
  const prior=await ba<any>(token,"orders",{"filters[api_order_id]":o.reference},6500);
  if(!Array.isArray(prior?.data)||prior.data.length)throw fail("Провери дали номерът вече съществува в BigArena.");
  const fresh=await load(id);
  if(!fresh||fresh.state!=="approval"||fresh.answered_id!==b.reply||await current(fresh,shop))throw fail("Данните междувременно се промениха.");
  if((await gmailConfig())?.mail!==o.mailbox||(await baToken(o.shop))!==token)throw fail("Настройките на пощата или склада са променени.");
  const claim=await one(`UPDATE email_recovery SET state='dispatch',checked_at=now(),approved_by=$3
    WHERE company_id=$1 AND lead_id=$2 AND state='approval' AND snapshot=$4 AND answered_id=$5 RETURNING lead_id`,[co,id,user.id,o.snapshot,o.answered_id]);
  if(!claim)throw fail("Тази поръчка вече се обработва.");
  try{
    const response=await send(BASE()+"/orders",{method:"POST",headers:{authorization:"Bearer "+token,accept:"application/json","Content-Type":"application/json"},body:JSON.stringify(payload),redirect:"error",signal:AbortSignal.timeout(9000)});
    const stored=(await response.json().catch(()=>null))?.data?.order;
    if(response.status!==201||!stored?.id||stored.api_order_id!==o.reference||["canceled","out_of_stock","requires_correction"].includes(stored.status))throw fail("Провери BigArena.");
    await tx(async db=>{
      const [row]=await db(`UPDATE orders SET cb_status='pending',confirmed_at=now(),confirmed_by=$3,order_no=$4,
          ordered_at=now(),day=$5,zip=$6,country=$7,delivery='{"type":"address","courier":"bigarena"}'::jsonb,
          items=$8::jsonb,shipping_name='BigArena'
        WHERE id=$1 AND lead_id=$2 AND shop=$9 AND cb_status='abandoned' AND archived_at IS NULL AND canceled_at IS NULL AND edit IS NULL RETURNING id`,
        [o.oid,id,user.name||user.email,o.reference,sofiaDay(new Date()),payload.shipping_address.post_code,o.cc,JSON.stringify(o.items.map((i:any,k:number)=>({...i,sku:payload.products[k].sku}))),o.shop]);
      if(!row)throw fail("Промяна в поръчката.");
      await db("UPDATE leads SET order_id=$1 WHERE id=$2",[o.oid,id]);
      await db("UPDATE email_recovery SET state='sent',warehouse_id=$3,checked_at=now() WHERE company_id=$1 AND lead_id=$2",[co,id,String(stored.id)]);
      await db("INSERT INTO order_events(order_id,kind,text,info,user_id) VALUES($1,'confirm',$2,$3,$4)",[o.oid,"Потвърдена в Gmail и приета от BigArena · "+o.reference,JSON.stringify({warehouse:String(stored.id)}),user.id]);
    });
    return {ok:true,warehouse:String(stored.id)};
  }catch{
    await change(id,"dispatch","uncertain","Провери номера в BigArena преди действие. Повторно изпращане е блокирано.");
    throw new HttpError(409,"uncertain","Няма сигурно потвърждение от склада. Провери "+o.reference+" в BigArena.");
  }
}
