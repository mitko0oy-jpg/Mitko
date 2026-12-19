// Mobica API v2. The single owner test and BG service notifications have
// separate guards. A linked account alone never enables notifications.
import { randomUUID } from "node:crypto";
import { getSetting, hit, one, tx } from "./db.mts";
import { cKey, companyId, ENV_COMPANY } from "./tenant.mts";
import { bad, forbidden, HttpError, tooMany } from "./http.mts";
import { seal, unseal } from "./secret.mts";

import { smsDestination } from "./sms-markets.mts";
import { cardTestDraft, checkParcelMessage } from "./parcel-link.mts";

type Actor = { id: number; owner: boolean; role: string };
type Account = { username: string; password: string; phone: string; tenant: number };
type Link = { id: string; sealed: string; balance: number; currency: string; by: number };
type Receipt = {
  status: "sending" | "accepted" | "rejected" | "unknown" | "delivered" | "undelivered";
  reference: string; at: string; code?: string; link: string;
};
const text = "OrderDesk: тестов SMS през Mobica. Не е нужен отговор.";
const linkKey = () => cKey("mobica_link");
const receiptKey = () => cKey("mobica_owner_test");
const cardReceiptKey = () => cKey("mobica_owner_card_tracking_test");
const endpoint = {
  balance: "user/account_balance.php",
  hlr: "multi/json/hlr.php",
  sms: "multi/json/sms.php",
  dlr: "multi/json/dlr_reference_id.php",
};
const refusal: Record<string,string> = {
  "1005": "Mobica отказа заявката.", "1006": "Mobica не прие номера.", "1007": "Невалидна дата.",
  "1008": "Mobica не прие формата на заявката.", "1115": "Провери потребителя и паролата за Mobica.",
  "1117": "Недостатъчен баланс в Mobica.", "1120": "Mobica изисква допълнителни данни.",
  "1121": "Mobica не допуска IP адреса на сървъра.", "1122": "Профилът в Mobica не е активен.",
};
const unavailable = () => new HttpError(503,"mobica_unavailable","Няма потвърден отговор от Mobica. Провери статуса.");
// Never forward a provider body, a URL with credentials, or raw fetch errors.
// A timeout during the send must not cause another attempt.
async function request(account: Account, op: keyof typeof endpoint, payload: object) {
  const auth = Buffer.from(account.username + ":" + account.password,"utf8").toString("base64");
  try {
    const res = await fetch("https://gate.mobica.bg/v2/" + endpoint[op], {
      method:"POST", redirect:"error", signal:AbortSignal.timeout(8500),
      headers:{ "Accept":"application/json", "Content-Type":"application/json", Authorization:"Basic " + auth },
      body:JSON.stringify(payload),
    });
    if (res.status===401) return {code:"1115"};
    if (res.status>=500 || res.status===429) throw unavailable();
    const data = await res.json();
    if (!data || typeof data!=="object" || (!res.ok && !Object.hasOwn(refusal,String(data.code)))) throw unavailable();
    return data;
  } catch { throw unavailable(); }
}
async function checkBalance(a: Account) {
  const d=await request(a,"balance",{});
  if (Object.hasOwn(refusal,String(d.code))) throw bad("mobica_auth",refusal[String(d.code)]);
  if (typeof d.username!=="string" || d.username.toLowerCase()!==a.username.toLowerCase() ||
      !/^\d+(?:\.\d+)?$/.test(String(d.amount)) || !Number.isFinite(Number(d.amount)) ||
      !/^[A-Z]{3}$/.test(d.currency)) throw unavailable();
  return {balance:Number(d.amount), currency:String(d.currency)};
}
function readAccount(link: Link) {
  try {
    const a=unseal<Account>(link.sealed);
    if (a.tenant===companyId() && a.username && a.password && a.phone && smsDestination(a.phone,"BG")===a.phone) return a;
  } catch { /* do not expose crypto or account data */ }
  throw bad("mobica_key","Въведи отново данните за връзка с Mobica.");
}
async function state() {
  const [link,receipt] = await Promise.all([getSetting<Link>(linkKey()),getSetting<Receipt>(receiptKey())]);
  const a=link ? readAccount(link) : null;
  const details=link && a ? {id:link.id,username:a.username,last4:a.phone.slice(-4),balance:link.balance,currency:link.currency} : {};
  return {configured:!!link,text,...details,receipt:receipt ? {
    status:receipt.status, reference:receipt.reference, at:receipt.at, code:receipt.code,
  } : null};
}
async function saveReceipt(r: Receipt, key:string) {
  // A delayed sender response must not overwrite a terminal delivery report.
  await one(`UPDATE settings SET value=$2::jsonb, updated_at=now()
    WHERE key=$1 AND value->>'reference'=$3 AND value->>'status' IN ('sending','unknown','accepted') RETURNING key`,
    [key,JSON.stringify(r),r.reference]);
}
async function checkDelivery(a:Account,link:Link,key=receiptKey()) {
  const receipt=await getSetting<Receipt>(key);
  if (!receipt || receipt.link!==link.id || !["sending","accepted","unknown"].includes(receipt.status) ||
      Date.now()-Date.parse(receipt.at)>86400000) return;
  const ref=receipt.reference;
  const d=await request(a,"dlr",{dlr:[{reference_id:ref}]});
  const rows=Array.isArray(d[ref]) ? d[ref] : [];
  const row=rows.find((x:any)=>x?.channel==="sms" && x.id===ref && String(x.msisdn)===a.phone);
  if (!row) return;
  const code=String(row.code);
  if (code==="1000" || code==="1205")
    await saveReceipt({...receipt,code,status:code==="1000"?"delivered":"undelivered"},key);
}
async function ownerTest(a:Account,link:Link,b:any,card?:Awaited<ReturnType<typeof cardTestDraft>>) {
  const key=card ? cardReceiptKey() : receiptKey();
  if (b?.confirm!==true || b.id!==link.id || b.last4!==a.phone.slice(-4))
    throw bad("mobica_confirm","Провери тестовия номер и потвърди изпращането.");
  if (link.balance<=0 || (link.currency==="EUR" && link.balance<0.049))
    throw bad("mobica_funds",refusal["1117"]);
  const r:Receipt={link:link.id,reference:randomUUID().replaceAll("-",""),at:new Date().toISOString(),status:"sending"};
  // Commit before network I/O. The provider does not promise idempotency.
  // Never erase this guard on disconnect or on uncertain network outcomes.
  const claimed=await one(`INSERT INTO settings (key,value,updated_at)
    SELECT $1::text,$2::jsonb,now() FROM settings WHERE key=$3 AND value->>'id'=$4
    ON CONFLICT (key) DO NOTHING RETURNING key`,[key,JSON.stringify(r),linkKey(),link.id]);
  if (!claimed) throw bad("mobica_duplicate","Обнови статуса. Повторно изпращане не е направено.");
  const answer=await request(a,"sms",{sms:[{idd:r.reference,phone:a.phone,message:card?.message ?? text}]}).catch(()=>null);
  const code=String(answer?.code);
  const rejected=Object.hasOwn(refusal,code);
  const status=code==="1004" ? "accepted" : rejected ? "rejected" : "unknown";
  await saveReceipt({...r,status,code:status==="unknown"?undefined:code},key).catch(()=>{throw unavailable()});
  if (rejected) throw bad("mobica_rejected",refusal[code]);
}

export async function mobicaAdmin(user:Actor, action:string, b:any) {
  if (companyId()!==ENV_COMPANY || user.role!=="admin" || !user.owner) throw forbidden();
  if (action==="mobica-status") return state();
  if (!(await hit(cKey("mobica_actions"),20,60))) throw tooMany();
  if (action==="mobica-connect") {
    if (!(await hit(cKey("mobica_connect"),5,600))) throw tooMany();
    const username=typeof b?.username==="string" ? b.username.trim() : "";
    const password=typeof b?.password==="string" ? b.password : "";
    const phone=typeof b?.phone==="string" ? smsDestination(b.phone,"BG") : null;
    if (!username || /[\s:]/.test(username) || username.length>254 || !password || password.length>512 || !phone)
      throw bad("mobica_account","Провери данните за вход и българския мобилен номер.");
    // Owner's existing service records expose only the final four digits.
    const selected=await getSetting(cKey("service_sms"));
    const owner=selected?.provider==="mobica" ? {last4:selected.ownerLast4}
      : await (await import("./service-sms.mts")).serviceAdmin(user,"service-status",{}) as {last4?:string};
    if (owner.last4!==phone.slice(-4)) throw bad("mobica_phone","Номерът не съвпада с тестовия номер на собственика.");
    const account:Account={username,password,phone,tenant:companyId()};
    const sealed=seal(account);
    const balance=await checkBalance(account);
    const saved=await one(`INSERT INTO settings (key,value,updated_at) VALUES ($1,$2::jsonb,now())
      ON CONFLICT (key) DO NOTHING RETURNING key`,
      [linkKey(),JSON.stringify({id:randomUUID(),sealed,by:user.id,...balance})]);
    if (!saved) throw bad("mobica_linked","Вече има връзка. Обнови настройките.");
    return state();
  }
  if (action==="mobica-disconnect" && b?.confirm===true) {
    await tx(async query=>{
      await query("SELECT key FROM settings WHERE key=$1 FOR UPDATE",[linkKey()]);
      const [service]=await query("SELECT value FROM settings WHERE key=$1 FOR UPDATE",[cKey("service_sms")]);
      if(service?.value?.enabled && service.value.provider==="mobica")
        throw bad("in_use","Първо спри служебните SMS през Mobica.");
      await query("DELETE FROM settings WHERE key=$1",[linkKey()]);
    });
    return state();
  }
  const link=await getSetting<Link>(linkKey());
  if (!link) throw bad("mobica_missing","Свържи профила в Mobica.");
  const account=readAccount(link);
  if (action==="mobica-card-check" || action==="mobica-card-preview" || action==="mobica-card-test") {
    const key=cardReceiptKey();
    if(action==="mobica-card-check") {
      await checkDelivery(account,link,key);
    } else {
      const cfg=await getSetting(cKey("service_sms"));
      if(!cfg?.enabled || cfg.provider!=="mobica" || cfg.ownerLast4!==account.phone.slice(-4) ||
         cfg.style!=="product" || link.currency!=="EUR")throw forbidden();
      const draft=await cardTestDraft(b?.orderNo);
      if(action==="mobica-card-preview")
        return {...draft,id:link.id,last4:account.phone.slice(-4)};
      if(b.message!==draft.message)throw bad("stale","Прегледай актуалния SMS за картите.");
      await ownerTest(account,link,b,draft);
    }
    const r=await getSetting<Receipt>(key);
    return {status:r?.status??null,at:r?.at,code:r?.code};
  }
  if (action==="mobica-test") {
    await ownerTest(account,link,b);
  } else if (action==="mobica-check") {
    const [balance]=await Promise.all([checkBalance(account),checkDelivery(account,link)]);
    await one(`UPDATE settings SET value=value || $2::jsonb, updated_at=now()
      WHERE key=$1 AND value->>'id'=$3 RETURNING key`,[linkKey(),JSON.stringify(balance),link.id]);
  } else throw bad("mobica_action","Непознато действие.");
  return state();
}

// The Bulgarian account is charged per part. Balance and delivery requests
// are read-only. Only the reserved order event may invoke the sender.
export const MOBICA_EUR = 0.049;
export async function mobicaCredit() {
  if(companyId()!==ENV_COMPANY)throw forbidden();
  const link=await getSetting<Link>(linkKey());
  if(!link)throw bad("unavailable","Свържи профила в Mobica.");
  const account=readAccount(link);
  const {balance,currency}=await checkBalance(account).catch(()=>{
    throw bad("unavailable","Неуспешна проверка на баланса в Mobica.");
  });
  if(currency!=="EUR")throw bad("unavailable","Провери валутата и тарифата в Mobica.");
  return {balance,currency,last4:account.phone.slice(-4),id:link.id,available:balance>=MOBICA_EUR,provider:"mobica"};
}

export async function selectMobica(user:Actor) {
  if(companyId()!==ENV_COMPANY || user.role!=="admin" || !user.owner)throw forbidden();
  const status=await mobicaCredit();
  if(!status.available)throw bad("funds",refusal["1117"]);
  await tx(async query=>{
    const [linked]=await query("SELECT value FROM settings WHERE key=$1 FOR UPDATE",[linkKey()]);
    if(linked?.value?.id!==status.id)throw bad("stale","Връзката е променена. Обнови настройките.");
    // Keep the existing opt-in, cutoff date and message style, even on a repeated click.
    const delta=JSON.stringify({provider:"mobica",ownerLast4:status.last4,providerAt:new Date(),by:user.id});
    await query(`INSERT INTO settings (key,value,updated_at) VALUES ($1,$2::jsonb,now())
      ON CONFLICT(key) DO UPDATE SET value=settings.value || excluded.value,updated_at=now()`,
      [cKey("service_sms"),delta]);
  });
}

type OrderSMS = {orderId:number; userId:number|null; number:string; message:string; requestId:string;
  parts:number; template:string; tracking?:string; since?:string; allowed:()=>boolean};
export async function submitMobicaOrder(m:OrderSMS) {
  if(companyId()!==ENV_COMPANY || smsDestination(m.number,"BG")!==m.number ||
      !m.message || !Number.isInteger(m.parts) || m.parts<1 || !/^[a-f0-9]{64}$/.test(m.requestId))throw forbidden();
  const status=await mobicaCredit();
  const cost=Math.round(m.parts*MOBICA_EUR*1000)/1000;
  if(status.balance<cost)throw bad("funds",refusal["1117"]);
  const reference=randomUUID().replaceAll("-","");
  const info={provider:"mobica",reference,requestId:m.requestId,cc:"BG",template:m.template,
    parts:m.parts,tracking:m.tracking,...(m.since?{auto:"shipped"}:{})};
  const uncertain="Провери статуса в Mobica. Не изпращай повторно.";
  // Reserve the waybill in a single atomic statement across concurrent workers.
  // After this short window, the event below still blocks ambiguous or accepted sends.
  if(!await hit(cKey("mobica_sms:"+m.requestId),1,60))throw bad("duplicate","Вече има заявка за този SMS.");
  // Lock the selection row only while reserving the request. The transaction
  // ends before network I/O; no retry on timeout, crash or failed DB update.
  const {id,account}=await tx(async query=>{
    const [cfg]=await query("SELECT value FROM settings WHERE key=$1 FOR UPDATE",[cKey("service_sms")]);
    if(!cfg?.value?.enabled || cfg.value.provider!=="mobica" ||
        (m.since && (!cfg.value.shippedBG || cfg.value.since!==m.since)))throw bad("off","Изпращането е спряно.");
    const [link]=await query("SELECT value FROM settings WHERE key=$1",[linkKey()]);
    if(link?.value?.id!==status.id)throw bad("unavailable","Връзката с Mobica е променена.");
    const account=readAccount(link.value);
    const [prior]=await query(`SELECT 1 FROM order_events e JOIN orders o ON o.id=e.order_id JOIN shops s ON s.id=o.shop
       WHERE s.company_id=$1 AND e.kind='sms' AND e.info->>'requestId'=$2
       AND e.info->>'status' IN ('accepted','unknown','delivered','undelivered') LIMIT 1`,[companyId(),m.requestId]);
    if(prior)throw bad("duplicate","Вече има заявка за този SMS.");
    if(m.template==="shipped")await checkParcelMessage(query,m);
    if(!m.allowed())throw bad("hours","Извън часовете за SMS.");
    const [event]=await query(`INSERT INTO order_events (order_id,kind,text,info,user_id,who)
      VALUES ($1,'sms',$2,$3::jsonb,$4,$5) RETURNING id`,[m.orderId,uncertain,
      JSON.stringify({...info,ok:false,status:"unknown",error:uncertain}),m.userId,m.since?"OrderDesk":null]);
    return {id:event.id,account};
  });
  const result=await request(account,"sms",{sms:[{idd:reference,phone:m.number,message:m.message}]}).catch(()=>null);
  const code=String(result?.code);
  const ok=code==="1004";
  if(!ok && !Object.hasOwn(refusal,code))throw new HttpError(503,"unknown",uncertain);
  const label=(m.since?"Автоматичен SMS (изпратена пратка) до ":"SMS до ")+"+"+m.number+": "+m.message;
  const receipt=ok ? {status:"accepted",cost,costEur:cost,currency:"EUR",estimated:true} : {status:"rejected",error:refusal[code]};
  const written=await one("UPDATE order_events SET text=$2,info=$3::jsonb WHERE id=$1 AND info->>'reference'=$4 RETURNING id",
    [id,ok?label:"SMS не е изпратен. "+refusal[code],JSON.stringify({...info,ok,code,...receipt}),reference]).catch(()=>null);
  if(!written)throw new HttpError(503,"unknown",uncertain);
  if(!ok)throw bad(code==="1117"?"funds":"rejected",refusal[code]);
  return {status:"accepted",provider:"mobica",reference,parts:m.parts,cost,currency:"EUR",estimated:true};
}

// The caller supplies only already reserved lookups. No location or identity data is requested.
export async function mobicaLookup(linkId:string,hlr:{number:string;reference:string;url:string}[]) {
  if(companyId()!==ENV_COMPANY||!hlr.length||hlr.some(x=>smsDestination(x.number,"BG")!==x.number))throw forbidden();
  const link=await getSetting<Link>(linkKey());
  if(!link||link.id!==linkId)throw bad("unavailable","Връзката с Mobica е променена.");
  const answer=await request(readAccount(link),"hlr",{hlr});
  return String(answer.code);
}
