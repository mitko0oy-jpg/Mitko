import {createHash} from "node:crypto";
import {getSetting,q,tx} from "./db.mts";
import {cKey,companyId} from "./tenant.mts";
import {bad,HttpError} from "./http.mts";

// Resolve only server-side references. Avoid matching international contacts by suffix.
const digits=(field:string)=>"regexp_replace("+field+", '[^0-9]', '', 'g')";
const normalized=(field:string)=>`(CASE WHEN ${digits(field)} ~ '^0[89][0-9]{8}$' THEN '359'||substr(${digits(field)},2) ELSE regexp_replace(${digits(field)},'^00','') END)`;
const calls="calls c WHERE c.company_id=$1 AND c.kind<>'test'";
const orders="orders o JOIN shops s ON s.id=o.shop WHERE s.company_id=$1 AND o.stage<>'abandoned'";
const fields=`SELECT 'c'||c.id AS ref,c.name AS label,c.phone,c.started_at AS at,c.shop FROM ${calls}`;
const purchases=`SELECT 'o'||o.id AS ref,o.customer_name AS label,o.phone,o.ordered_at AS at,o.shop FROM ${orders}`;
function canonical(phone:string){
  const n=String(phone||"").replace(/\D/g,"").replace(/^00/,"");
  return /^0[89]\d{8}$/.test(n)?"359"+n.slice(1):n;
}
export async function searchContacts(b:any){
  const term=typeof b.term==="string"?b.term.trim().slice(0,80):"";
  const shop=typeof b.shop==="string"?b.shop:"";
  const byId=/^#\d{1,17}$/.test(term);
  const number=/^[+\d ().-]+$/.test(term)?term.replace(/\D/g,""):"";
  if(!byId && (number?number.length<4:!/[\p{L}]{2,}/u.test(term))) throw bad("query","Въведи име, поне 4 цифри или #номер на разговор.");
  const match=(name:string,phone:string)=>number?`strpos(${digits(phone)},$2)>0`:`strpos(lower(${name}),lower($2))>0`;
  const sql=byId?fields+" AND c.id=$2 AND ($3='' OR c.shop=$3)":
    fields+" AND ($3='' OR c.shop=$3) AND "+match("c.name","c.phone")+" UNION ALL "+
    purchases+" AND ($3='' OR o.shop=$3) AND "+match("o.customer_name","o.phone");
  const rows=await q(sql+" ORDER BY at DESC LIMIT 100",[companyId(),byId?term.slice(1):number||term,shop]);
  const seen=new Set();
  return {contacts:rows.filter(r=>{
    const n=canonical(r.phone);
    if(!/^\d{8,15}$/.test(n)||seen.has(n))return false;
    seen.add(n);return true;
  }).slice(0,12).map(({ref,label,phone,shop,at})=>({ref,label,phone,shop,at}))};
}
async function resolve(ref:unknown){
  if(ref==null||ref==="")return "";
  if(typeof ref!=="string"||!/^([co])\d{1,17}$/.test(ref))throw bad("contact","Избери контакт.");
  const [row]=await q(ref[0]==="c"?fields+" AND c.id=$2":purchases+" AND o.id=$2",[companyId(),ref.slice(1)]);
  const n=canonical(row?.phone);
  if(!/^\d{8,15}$/.test(n))throw bad("contact","Контактът не е намерен.");
  return n;
}
const key=(n:string)=>cKey("supervisor:"+ (n?createHash("sha256").update(companyId()+":"+n).digest("hex").slice(0,32):"team"));
const blank={revision:0,text:""};
const read=async(n:string)=>(await getSetting(key(n)))||blank;
export async function supervisorNote(b:any){
  const n=await resolve(b.contact);
  if(b.action==="read")return read(n);
  if(b.action!=="save"||typeof b.text!=="string"||b.text.length>4000)throw bad("memory","Бележката е до 4000 знака.");
  const k=key(n);
  return tx(async db=>{
    await db("INSERT INTO settings (key,value) VALUES ($1,$2) ON CONFLICT DO NOTHING",[k,JSON.stringify(blank)]);
    const [row]=await db("SELECT value FROM settings WHERE key=$1 FOR UPDATE",[k]);
    if(row.value.revision!==b.revision)throw new HttpError(409,"memory","Има по-нова бележка. Отвори паметта отново.");
    const note={text:b.text.trim(),revision:b.revision+1,updated:new Date().toISOString()};
    await db("UPDATE settings SET value=$2,updated_at=now() WHERE key=$1",[k,JSON.stringify(note)]);
    return note;
  });
}
const clean=(v:any)=>String(v||"").replace(/\S+@\S+|\+?\d(?:[ ().-]*\d){7,}/g,"[…] ").slice(0,550);
export async function memoryContext(ref:unknown,shop:string){
  const n=await resolve(ref);
  const team=await read("");
  if(!n){
    const reviews=await q(`SELECT c.id,c.kind,c.started_at,c.review->'issues' AS issues FROM ${calls}
      AND ($2='' OR c.shop=$2) AND c.review->'issues'->0 IS NOT NULL ORDER BY c.started_at DESC LIMIT 12`,[companyId(),shop]);
    return {team,lessons:reviews.map(r=>({...r,issues:r.issues.slice(0,2).map((i:any)=>({kind:i.kind,fix:clean(i.fix)}))}))};
  }
  const args=[companyId(),n];
  const [note,history,ordersByPhone]=await Promise.all([read(n),q(`SELECT c.id,c.started_at,c.shop,c.persona,c.kind,c.direction,c.talked,c.outcome,c.handled_at,
      c.summary,c.review->'issues' AS issues,c.flags->>'callback_due' AS callback_due,
      bool_or(c.outcome='do_not_call' OR coalesce(c.flags->>'do_not_call','')='true') OVER () AS blocked,
      count(*) OVER () AS total FROM ${calls} AND ${normalized("c.phone")}=$2
      ORDER BY c.started_at DESC,c.id DESC LIMIT 20`,args),
    q(`SELECT o.ordered_at,o.shop,o.stage,o.total_eur,count(*) OVER () AS total FROM ${orders}
       AND ${normalized("o.phone")}=$2 ORDER BY o.ordered_at DESC LIMIT 12`,args)]);
  return {team,note,blocked:!!history[0]?.blocked,ordersByPhone,history:history.map(r=>({...r,summary:clean(r.summary),
    issues:r.issues?.slice(0,3).map((i:any)=>({kind:i.kind,fix:clean(i.fix)}))}))};
}

export async function supervisorThread(user:number,b:any,item?:any){
  const n=await resolve(b.contact);
  if(typeof b.shop!=="string"||b.shop.length>40)throw bad("shop","Провери магазина.");
  const scope=n?"phone:"+n:"shop:"+b.shop;
  const k=cKey("svchat:"+user+":"+createHash("sha256").update(companyId()+":"+scope).digest("hex").slice(0,32));
  if(!item && b.action==="thread")return (await getSetting(k))||{items:[],version:0};
  return tx(async db=>{
    await db("INSERT INTO settings (key,value) VALUES ($1,$2) ON CONFLICT DO NOTHING",[k,JSON.stringify({items:[],version:0})]);
    const [row]=await db("SELECT value FROM settings WHERE key=$1 FOR UPDATE",[k]);
    const {items,version}=row.value;
    if(version!==b.version)throw new HttpError(409,"thread","Разговорът е обновен в друг раздел. Затвори и отвори чата.");
    const next={items:item?[...items,{...item,at:new Date().toISOString()}].slice(-30):[],version:version+1};
    await db("UPDATE settings SET value=$2,updated_at=now() WHERE key=$1",[k,JSON.stringify(next)]);
    return next;
  });
}
