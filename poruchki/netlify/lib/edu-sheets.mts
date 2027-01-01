// Packing a physical EDU BEL order. The only shop write here is a new BASIC member.
// A print request can finish the job immediately, without waiting for the scheduled worker.
import { randomInt } from "node:crypto";
import { cb, CbError, type Site } from "./cb.mts";
import { q, tx, type Q } from "./db.mts";
import { eduPack as pack } from "./edu-access.mts";
import { bad, env } from "./http.mts";
import { clean, phoneKey } from "./redirect-match.mts";
import { seal, unseal } from "./secret.mts";
import { companyId, ENV_COMPANY } from "./tenant.mts";

const pending = pack.SELECT + `
 AND o.tracking_source='own' AND o.waybill->>'eduRecipient'='true'
 AND o.waybill->>'number'=o.tracking_no AND o.parcel_status='prepared'
 AND NOT o.paid AND NOT o.parcel_final AND o.delivered_at IS NULL
 AND o.cb_status IN ('pending','shipped') AND o.waybill->>'speedyTransfer' IS DISTINCT FROM 'true'
 AND NOT EXISTS (SELECT 1 FROM orders x JOIN shops xs ON xs.id=x.shop
    WHERE xs.company_id=$1 AND x.courier=o.courier AND x.tracking_no=o.tracking_no AND x.id<>o.id)`;
const unavailable = () => bad("edu_sheet","Листът не е готов. Провери получателя, имейла, товарителницата и историята на поръчката.");
const eligible = (o:any) => o && pack.localOrder(o) && clean(o.customer_name) && pack.mail(o.email).length<=254 &&
  !(o.courier==="econt" && env("ECONT_DEMO")==="1");

function generatePassword() {
  const pools=["ABCDEFGHJKLMNPQRSTUVWXYZ","abcdefghijkmnpqrstuvwxyz","23456789"];
  const pick=(chars:string)=>chars[randomInt(chars.length)];
  const chars=pools.map(pick);
  while(chars.length<16) chars.push(pick(pools.join("")));
  for(let i=chars.length-1;i>0;i--) {
    const j=randomInt(i+1);
    [chars[i],chars[j]]=[chars[j],chars[i]];
  }
  return chars.join("");
}

// A changed order, member or waybill cannot reuse the original password.
function binding(o:any,member:number) {
  return JSON.stringify([String(o.id),String(o.cb_id),o.courier,o.tracking_no,pack.mail(o.email),
    phoneKey(o.phone),clean(o.customer_name),member]);
}
async function event(run:Q,id:number,text:string,user:number|null=null) {
  await run("INSERT INTO order_events(order_id,kind,text,user_id) VALUES ($1,'edu_sheet',$2,$3)",[id,text,user]);
}

async function baseGroup(site:Site) {
  const data=await cb(site,"/member-groups",{timeoutMs:4500});
  const all=Array.isArray(data) ? data : data?.items;
  const basic=all?.filter((g:any)=>g.name==="Basic Members");
  const paid=all?.filter((g:any)=>g.name===pack.GROUP);
  if (basic?.length!==1 || paid?.length!==1 || !Number.isSafeInteger(basic[0].id) || basic[0].id<0 ||
      !Number.isSafeInteger(paid[0].id) || paid[0].id<=0 || basic[0].id===paid[0].id) throw unavailable();
  return basic[0].id as number;
}

type Sheet = {email:string; tracking:string; mode:"new"|"existing"; password?:string};
async function resolveMember(site:Site,o:any,row:any):Promise<{member:number; sealed:string|null}> {
  const email=pack.mail(o.email);
  const order=pack.unwrap(await cb(site,"/orders/"+o.cb_id,{timeoutMs:4500}));
  if (!pack.matches(o,order) || order.paid===true || String(order.status).toLowerCase()==="completed" ||
      clean(order.customerName || order.shippingAddress?.name || order.billingAddress?.name)!==clean(o.customer_name) ||
      phoneKey(order.shippingAddress?.phone || order.billingAddress?.phone)!==phoneKey(o.phone)) throw unavailable();
  const expected=[o.raw.memberId,order.memberId,row.member_id].map(Number).filter(x=>x>0);
  let member;
  try { member=await pack.search(site,email); }
  catch(e) {
    if (!(e instanceof CbError) || e.status!==404 || expected.length || row.attempted) throw unavailable();
    const basic=await baseGroup(site);
    const password=generatePassword();
    // Check encryption configuration before making an irreversible request.
    seal(null);
    row.attempted=true;
    const created=pack.unwrap(await cb(site,"/members",{method:"POST",timeoutMs:5500,
      body:{name:o.customer_name,email,password,groups:[basic],approved:true}}));
    if (!Number.isSafeInteger(created?.id) || created.id<=0 || pack.mail(created.email)!==email) throw unavailable();
    member=await pack.search(site,email);
    if (!pack.memberOK(member,email) || member.id!==created.id || !member.groups.includes(basic) ||
        member.groups.some((g:number)=>g!==basic && g!==0)) throw unavailable();
    return {member:member.id,sealed:seal({binding:binding(o,member.id),password})};
  }
  if (!pack.memberOK(member,email) || expected.some(id=>id!==member.id)) throw unavailable();
  return {member:member.id,sealed:null};
}

// Do not exhaust the connection pool on repeated clicks. Only a completion signal is
// shared in this process. The row and advisory locks cover different instances.
const inProgress=new Map<number,Promise<void>>();
async function prepare(site:Site,id:number,user:number|null):Promise<Sheet|null> {
  const prior=inProgress.get(id);
  let release!:()=>void;
  const signal=new Promise<void>(resolve=>{release=resolve;});
  inProgress.set(id,signal);
  try {
    if (prior) await prior;
    return await prepareLocked(site,id,user);
  } finally {
    release();
    if (inProgress.get(id)===signal) inProgress.delete(id);
  }
}

export async function prepareAfterLabel(id:number) {
  const site=await pack.shop();
  if (site) await prepare(site,id,null);
}

async function prepareLocked(site:Site,id:number,user:number|null):Promise<Sheet|null> {
  return tx(async run=>{
    const [o]=await run(pending+" AND o.id=$4 FOR UPDATE OF o",[...pack.params,id]);
    if (!eligible(o)) return null;
    // Serialise separate orders for the same email, including two packing stations.
    await run("SELECT pg_advisory_xact_lock(27076,hashtext($1))",[pack.mail(o.email)]);
    const [prior]=await run("SELECT *,expires_at>clock_timestamp() AS fresh FROM edu_sheets WHERE order_id=$1 FOR UPDATE",[id]);
    const same=prior?.tracking_no===o.tracking_no;
    if (user===null && same && !prior.needs_review && prior.member_id) return null;
    const row=same ? prior : {attempted:!!prior?.attempted, member_id:prior?.member_id};
    let member:number, sealed:string|null;
    try {
      ({member,sealed}=await resolveMember(site,o,row));
    } catch {
      // Never log a remote exception. A failed POST may have succeeded at the shop.
      await run(`INSERT INTO edu_sheets(order_id,tracking_no,attempted,needs_review) VALUES($1,$2,$3,true)
        ON CONFLICT(order_id) DO UPDATE SET needs_review=true,attempted=$3,checked_at=now(),
        password_sealed=CASE WHEN edu_sheets.tracking_no=$2 THEN edu_sheets.password_sealed END,
        printed_at=CASE WHEN edu_sheets.tracking_no=$2 THEN edu_sheets.printed_at END,
        opened_at=NULL,tracking_no=$2`,[id,o.tracking_no,!!row.attempted]);
      if (!prior?.needs_review) await event(run,id,row.attempted ?
        "ЕДУ БЕЛ не потвърди профила. Провери го по имейл. Няма да изпращаме повторна заявка за регистрация." :
        "Провери данните за получателя и профила в ЕДУ БЕЛ. Листът за достъп изчаква проверка.");
      return null;
    }

    if (!same || !prior.member_id) {
      await run(`INSERT INTO edu_sheets(order_id,tracking_no,member_id,attempted,password_sealed,expires_at)
        VALUES($1,$2,$3,$4,$5,CASE WHEN $5::text IS NOT NULL THEN now()+interval '48 hours' END)
        ON CONFLICT(order_id) DO UPDATE SET tracking_no=$2,member_id=$3,attempted=$4,needs_review=false,
        password_sealed=$5,expires_at=excluded.expires_at,checked_at=now(),opened_at=NULL,printed_at=NULL`,
        [id,o.tracking_no,member,!!row.attempted,sealed]);
      await event(run,id,sealed ?
        "Създаден е базов профил в ЕДУ БЕЛ. Листът с началната парола е готов за печат." :
        "Клиентът има профил в ЕДУ БЕЛ. Листът е готов за печат без промяна на паролата.");
    } else {
      if (prior.needs_review) await run("UPDATE edu_sheets SET needs_review=false,checked_at=now() WHERE order_id=$1",[id]);
      if (prior.fresh && !prior.printed_at && Date.parse(prior.expires_at)>Date.now()) sealed=prior.password_sealed;
    }
    if (user===null) return null;
    let password;
    if (sealed) {
      const value=unseal(sealed);
      if (value.binding!==binding(o,member) || !value.password) return null;
      password=value.password;
    }
    await run("UPDATE edu_sheets SET opened_at=now() WHERE order_id=$1",[id]);
    await event(run,id,"Отворен е листът за достъп до ЕДУ БЕЛ за печат.",user);
    return {email:pack.mail(o.email),tracking:o.tracking_no,...(password ? {mode:"new" as const,password} : {mode:"existing" as const})};
  });
}

export async function listEduSheets() {
  if (companyId()!==ENV_COMPANY || !await pack.shop()) return null;
  return q(`SELECT p.id,p.order_no,p.tracking_no,
    CASE WHEN s.needs_review THEN 'review' WHEN s.printed_at IS NOT NULL THEN 'printed'
         WHEN s.member_id IS NULL THEN 'pending'
         WHEN s.password_sealed IS NOT NULL AND s.expires_at>now() THEN 'new' ELSE 'existing' END AS status
    FROM (${pending}) p LEFT JOIN edu_sheets s ON s.order_id=p.id AND s.tracking_no=p.tracking_no
    ORDER BY s.printed_at NULLS FIRST,p.id`,pack.params);
}

export async function openEduSheet(id:number,user:number) {
  try {
    const site=await pack.shop();
    if (site && Number.isSafeInteger(user) && user>0) {
      const data=await prepare(site,id,user);
      if (data) return data;
    }
  } catch { /* No upstream messages in logs or in the browser. */ }
  throw unavailable();
}

export async function confirmEduSheet(id:number,tracking:string,user:number) {
  if (companyId()!==ENV_COMPANY || !Number.isSafeInteger(user) || user<=0) throw unavailable();
  await tx(async run=>{
    const [o]=await run(pending+" AND o.id=$4 FOR UPDATE OF o",[...pack.params,id]);
    if (!eligible(o) || o.tracking_no!==tracking) throw unavailable();
    const [done]=await run(`UPDATE edu_sheets SET password_sealed=NULL,printed_at=now()
      WHERE order_id=$1 AND tracking_no=$2 AND opened_at IS NOT NULL AND NOT needs_review
      AND printed_at IS NULL RETURNING order_id`,[id,tracking]);
    if (!done) throw unavailable();
    await event(run,id,"Потвърден е печатът на листа за достъп до ЕДУ БЕЛ.",user);
  });
}

// Also runs when the last eligible order was dispatched or cancelled.
export async function clearOldSheets() {
  if (companyId()!==ENV_COMPANY) return;
  await q(`UPDATE edu_sheets s SET password_sealed=NULL WHERE s.password_sealed IS NOT NULL
    AND (s.expires_at<=now() OR NOT EXISTS (SELECT 1 FROM (${pending}) p
           WHERE p.id=s.order_id AND p.tracking_no=s.tracking_no))`,pack.params);
}
export async function prepareEduSheets(deadline:number) {
  if (companyId()!==ENV_COMPANY) return;
  await clearOldSheets();
  const site=await pack.shop();
  if (!site) return;
  const ids=await q(`SELECT p.id FROM (${pending}) p
    LEFT JOIN edu_sheets s ON s.order_id=p.id AND s.tracking_no=p.tracking_no
    WHERE s.order_id IS NULL OR (s.needs_review AND s.checked_at<now()-interval '10 minutes')
    ORDER BY s.checked_at NULLS FIRST,p.id LIMIT 100`,pack.params);
  for (const o of ids) {
    if (Date.now()>=deadline) break;
    try { await prepare(site,Number(o.id),null); }
    catch { console.error("Неуспешна подготовка на лист за ЕДУ БЕЛ."); }
  }
}
