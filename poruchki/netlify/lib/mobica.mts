// Mobica API v2. A linked account and its single owner test are independent
// of order dispatch. No shop, campaign or scheduler is routed here.
import { randomUUID } from "node:crypto";
import { getSetting, hit, one } from "./db.mts";
import { cKey, companyId, ENV_COMPANY } from "./tenant.mts";
import { bad, forbidden, HttpError, tooMany } from "./http.mts";
import { seal, unseal } from "./secret.mts";
import { serviceAdmin } from "./service-sms.mts";
import { smsDestination } from "./sms-markets.mts";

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
const endpoint = {
  balance: "user/account_balance.php",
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
async function saveReceipt(r: Receipt) {
  // A delayed sender response must not overwrite a terminal delivery report.
  await one(`UPDATE settings SET value=$2::jsonb, updated_at=now()
    WHERE key=$1 AND value->>'reference'=$3 AND value->>'status' IN ('sending','unknown','accepted') RETURNING key`,
    [receiptKey(),JSON.stringify(r),r.reference]);
}
async function checkDelivery(a:Account,link:Link) {
  const receipt=await getSetting<Receipt>(receiptKey());
  if (!receipt || receipt.link!==link.id || !["sending","accepted","unknown"].includes(receipt.status) ||
      Date.now()-Date.parse(receipt.at)>86400000) return;
  const ref=receipt.reference;
  const d=await request(a,"dlr",{dlr:[{reference_id:ref}]});
  const rows=Array.isArray(d[ref]) ? d[ref] : [];
  const row=rows.find((x:any)=>x?.channel==="sms" && x.id===ref && String(x.msisdn)===a.phone);
  if (!row) return;
  const code=String(row.code);
  if (code==="1000" || code==="1205")
    await saveReceipt({...receipt,code,status:code==="1000"?"delivered":"undelivered"});
}
async function ownerTest(a:Account,link:Link,b:any) {
  if (b?.confirm!==true || b.id!==link.id || b.last4!==a.phone.slice(-4))
    throw bad("mobica_confirm","Провери тестовия номер и потвърди изпращането.");
  if (link.balance<=0 || (link.currency==="EUR" && link.balance<0.049))
    throw bad("mobica_funds",refusal["1117"]);
  const r:Receipt={link:link.id,reference:randomUUID().replaceAll("-",""),at:new Date().toISOString(),status:"sending"};
  // Commit before network I/O. The provider does not promise idempotency.
  // Never erase this guard on disconnect or on uncertain network outcomes.
  const claimed=await one(`INSERT INTO settings (key,value,updated_at)
    SELECT $1::text,$2::jsonb,now() FROM settings WHERE key=$3 AND value->>'id'=$4
    ON CONFLICT (key) DO NOTHING RETURNING key`,[receiptKey(),JSON.stringify(r),linkKey(),link.id]);
  if (!claimed) throw bad("mobica_duplicate","Обнови статуса. Повторно изпращане не е направено.");
  const answer=await request(a,"sms",{sms:[{idd:r.reference,phone:a.phone,message:text}]}).catch(()=>null);
  const code=String(answer?.code);
  const rejected=Object.hasOwn(refusal,code);
  const status=code==="1004" ? "accepted" : rejected ? "rejected" : "unknown";
  await saveReceipt({...r,status,code:status==="unknown"?undefined:code}).catch(()=>{throw unavailable()});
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
    const owner=await serviceAdmin(user,"service-status",{}) as {last4?:string};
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
    await one("DELETE FROM settings WHERE key=$1 RETURNING key",[linkKey()]);
    return state();
  }
  const link=await getSetting<Link>(linkKey());
  if (!link) throw bad("mobica_missing","Свържи профила в Mobica.");
  const account=readAccount(link);
  if (action==="mobica-test") {
    await ownerTest(account,link,b);
  } else if (action==="mobica-check") {
    const [balance]=await Promise.all([checkBalance(account),checkDelivery(account,link)]);
    await one(`UPDATE settings SET value=value || $2::jsonb, updated_at=now()
      WHERE key=$1 AND value->>'id'=$3 RETURNING key`,[linkKey(),JSON.stringify(balance),link.id]);
  } else throw bad("mobica_action","Непознато действие.");
  return state();
}
