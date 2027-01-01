// Access for the physical literature pack. Only the scheduled job calls runEduAccess.
// A shop status, manual change, payment flag or delivery to an office is never proof of receipt.
import { cb, cbSite, CbError, courierOf, type Site } from "./cb.mts";
import { econt, econtState, speedy, speedyState, type Creds, type CourierId } from "./couriers.mts";
import { logJob, one, q, tx } from "./db.mts";
import { env } from "./http.mts";
import { phoneKey } from "./match.mts";
import { companyId, ENV_COMPANY, inCompany } from "./tenant.mts";
import { apply, loadCreds } from "./track.mts";

export const EDU_SHOP = "edubelbg";
const HOST = "edubel.bg", SKU = "EDU-LIT27-COD", PRODUCT = 76;
const GROUP = "Литературата оживява · 27 теми";
const TITLE = GROUP + " с наложен платеж";
const JOB = "edu-access";
const mail = (s: unknown) => String(s ?? "").trim().toLowerCase();
const cents = (n: unknown) => /^\d+(\.\d{1,2})?$/.test(String(n)) ? Math.round(Number(n) * 100) : -1;
const id = (v: any) => Number.isSafeInteger(v) && v > 0;
const unwrap = (v: any) => v?.item?.id ? v.item : v;
const COD = /^(?:cod|cash|cash[ _-]?(?:on[ _-]?)?delivery|pay[ _-]?on[ _-]?delivery|наложен платеж|плащане при доставка)$/i;
const isCod = (v: unknown) => COD.test(String(v ?? "").trim());

async function shop() {
  if (companyId() !== ENV_COMPANY) return null;
  const site = cbSite(EDU_SHOP);
  if (!site?.key || site.domain.toLowerCase() !== HOST) return null;
  return await one(`SELECT 1 FROM shops WHERE id=$1 AND active AND lower(domain)=$2 AND ${inCompany("id")}`, [EDU_SHOP, HOST]) ? site : null;
}

function pack(item: any, local = false) {
  if (!item || item.digital || item.shippingRequired === false || (item.type && String(item.type).toLowerCase() !== "physical")) return false;
  if (!id(Number(local ? item.qty : item.quantity))) return false;
  if (item.productId != null && Number(item.productId) !== PRODUCT) return false;
  return item.sku ? item.sku === SKU : (local || Number(item.productId) === PRODUCT) && item.name === TITLE;
}

function matches(o: any, live: any) {
  if (!id(Number(o.cb_id)) || Number(live?.id) !== Number(o.cb_id) || !isCod(live.paymentMethod) ||
      !["pending","shipped","completed"].includes(String(live.status).toLowerCase()) ||
      live.refunded || live.test === true || live.shippingRequired === false ||
      !Array.isArray(live.items) || !live.items.some((i: any) => pack(i)) ||
      mail(live.customerEmail) !== mail(o.email) || cents(live.total) !== cents(o.total) ||
      (live.currency && live.currency !== "EUR")) return false;
  const f = live.fulfillment ?? {};
  const no = f.trackingNo || f.tracking_no || f.trackingNumber;
  const courier = courierOf(f.courier || f.carrier);
  return (!no || String(no) === o.tracking_no) && (!courier || courier === o.courier);
}

function localOrder(o: any) {
  const w = o.waybill;
  const own = o.tracking_source === "own";
  return isCod(o.payment_method) && matches(o,o.raw) && /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(mail(o.email)) &&
    /^\d{9}$/.test(phoneKey(o.phone)) && Array.isArray(o.items) && o.items.some((i: any) => pack(i,true)) &&
    (!own || (String(w?.number) === o.tracking_no && w.courier === o.courier && cents(w.cod) === cents(o.total) &&
      (!w.currency || w.currency === "EUR") && !w.canceledAt));
}

// Resolve the group by its unique name, never by product ID. No customer data in job logs.
async function groupId(site: Site, name = GROUP) {
  const g = await cb(site,"/member-groups",{timeoutMs:5500});
  const found = (Array.isArray(g) ? g : g?.items ?? []).filter((x:any) => x.name === name);
  return found.length === 1 && (id(found[0].id) || (name === "Basic Members" && found[0].id === 0)) ? found[0].id as number : null;
}
const search = async (site: Site, email: string) =>
  unwrap(await cb(site,"/members/search-by-email",{query:{email},timeoutMs:5500}));
function memberOK(m: any, email: string) {
  return id(m?.id) && mail(m.email) === email && m.approved === true && typeof m.name === "string" &&
    m.name.trim() && Array.isArray(m.groups) && m.groups.every((g:any)=>g===0 || id(g));
}

const messages = {
  granted: "ЕДУ БЕЛ отвори 27-те теми след потвърдено получаване на пратката.",
  existing: "Клиентът вече има достъп до 27-те теми в ЕДУ БЕЛ.",
  missing: "Липсва профил в ЕДУ БЕЛ. Провери регистрацията с имейла от поръчката. Ще проверим отново.",
  member: "Провери имейла и дали профилът е одобрен в ЕДУ БЕЛ. Достъпът до 27-те теми не е потвърден.",
  order: "Провери продукта, сумата, имейла и товарителницата на поръчката за 27-те теми.",
  courier: "Провери получателя и наложения платеж при куриера. Достъпът до 27-те теми изчаква потвърждение.",
  group: "В ЕДУ БЕЛ липсва еднозначна група за 27-те теми. Провери името ѝ.",
  retry: "ЕДУ БЕЛ не потвърди достъпа до 27-те теми. OrderDesk ще опита отново.",
};
type Result = keyof typeof messages;
const success = (r:Result) => r === "granted" || r === "existing";

async function activate(site:Site, o:any, group:number):Promise<Result> {
  const order = unwrap(await cb(site,"/orders/"+o.cb_id,{timeoutMs:5500}));
  if (!matches(o,order)) return "order";
  const email = mail(o.email);
  let member;
  try { member = await search(site,email); }
  catch(e) { if(e instanceof CbError && e.status===404) return "missing"; throw e; }
  if (!memberOK(member,email) || (Number(order.memberId)>0 && Number(order.memberId)!==member.id) ||
      (Number(o.raw.memberId)>0 && Number(o.raw.memberId)!==member.id)) return "member";
  if (member.groups.includes(group)) return "existing";
  const groups = [...member.groups,group];
  await cb(site,"/members/"+member.id,{method:"PUT",timeoutMs:6500,body:{name:member.name,email:member.email,groups}});
  const check = await search(site,email);
  return memberOK(check,email) && check.id===member.id && groups.every(g=>check.groups.includes(g)) ? "granted" : "retry";
}

// No positional fallback on a missing waybill. For imported labels also require the recipient's phone.
function recipient(o:any, phones:any[]) {
  const keys = phones.map(p=>phoneKey(p?.number ?? p)).filter(Boolean);
  return keys.length ? keys.includes(phoneKey(o.phone)) : o.tracking_source === "own";
}
async function speedyCod(o:any, creds:Creds) {
  const key=String(o.tracking_source==="own" && o.waybill.shipmentId || o.tracking_no);
  const info=await speedy("/shipment/info",creds,{shipmentIds:[key]});
  const sh=info?.shipments?.[0], pkg=sh?.content?.parcels;
  if (info?.shipments?.length!==1 || !sh || sh.error || sh.returnShipmentId || sh.pendingShipment ||
      (String(sh.id)!==key && key!==o.tracking_no) ||
      (pkg?.length ? pkg.length!==1 || String(pkg[0].id)!==o.tracking_no : String(sh.id)!==o.tracking_no) ||
      ["SEND_BACK","RETURN_SHIPMENT"].includes(sh.primaryShipment?.type)) return false;
  const r=sh.recipient ?? {};
  if (!recipient(o,[...(r.phones||[]),r.phone1,r.phone2,r.phone3])) return false;
  const cod=sh.service?.additionalServices?.cod, amount=cents(o.total);
  if (!cod || cod.currencyCode!=="EUR" || cod.includeShippingPrice || cod.payoutToThirdParty) return false;
  // Speedy uses the fiscal lines instead of the base amount when a receipt is requested.
  if (cod.fiscalReceiptItems!=null) {
    const lines=cod.fiscalReceiptItems;
    return Array.isArray(lines) && lines.every(x=>cents(x?.amountWithVat)>0) &&
      lines.reduce((s:number,x:any)=>s+cents(x.amountWithVat),0)===amount;
  }
  return cents(cod.amount)===amount;
}
async function scan(courier:CourierId, creds:Creds, numbers:string[]) {
  if (courier==="speedy") {
    const d=await speedy("/track",creds,{parcels:numbers.map(id=>({id})),lastOperationOnly:false});
    return (d?.parcels ?? []).filter((p:any)=>p && !p.error).map((p:any)=>({
      no:String(p.parcelId), state:speedyState(p.operations), confirm:(o:any)=>speedyCod(o,creds)
    }));
  }
  if (env("ECONT_DEMO")==="1") throw Error("demo");
  const d=await econt("/Shipments/ShipmentService.getShipmentStatuses.json",creds,{shipmentNumbers:numbers});
  return (d?.shipmentStatuses ?? []).filter((r:any)=>r?.status && !r.error).map(({status:s}:any)=>({
    no:String(s.shipmentNumber), state:econtState(s), confirm:(o:any)=>
      (String(s.shortDeliveryStatusEn).toLowerCase()==="delivered" || /^(доставен[ао]?|получен[ао]?)$/i.test(s.shortDeliveryStatus) ||
        s.trackingEvents?.at(-1)?.destinationType==="client") &&
      !/офис|автомат|office|locker|анули|cancel|отказ|refus|return|връщ|върна/i.test([s.shortDeliveryStatus,s.shortDeliveryStatusEn].join(" ")) &&
      cents(s.cdCollectedAmount)===cents(o.total) && s.cdCollectedCurrency==="EUR" &&
      recipient(o,s.receiverClient?.phones || [])
  }));
}

// Both the scheduler and the worker enforce scope. Do not select by invoice number or generic "delivered" stage.
// The record in order_events is permanent, including after a refund or subsequent manual removal of access.
const SELECT = `SELECT o.id,o.order_no,o.customer_name,o.cb_id,o.email,o.phone,o.total,o.payment_method,o.items,o.raw,o.courier,o.tracking_source,
  o.tracking_no,o.ordered_at,o.parcel_status,o.waybill-'pdf' AS waybill
 FROM orders o JOIN shops s ON s.id=o.shop
 WHERE s.company_id=$1 AND s.id=$2 AND lower(s.domain)=$3 AND s.active AND o.cb_id>0
   AND o.day>=current_date-90 AND o.currency='EUR' AND o.total>0
   AND o.courier IN ('speedy','econt') AND o.tracking_no ~ '^[0-9]{6,24}$'
   AND o.tracking_source IN ('own','cb','middleware','speedy_ref','econt_match')
   AND o.canceled_at IS NULL AND o.archived_at IS NULL AND o.manual_stage IS NULL
   AND o.block_state IS DISTINCT FROM 'blocked' AND o.dup_state IS DISTINCT FROM 'held'
   AND o.cb_status IN ('shipped','pending','completed')
   AND coalesce(o.mw_status,'') NOT IN ('canceled','cancelled','returned','refused')
   AND coalesce(o.parcel_status,'') IN ('','prepared','in_transit','at_office','delivered')
   AND o.waybill->>'canceledNumber' IS DISTINCT FROM o.tracking_no AND o.waybill->'transferPending' IS NULL
   AND o.waybill->>'pending' IS NULL AND o.waybill->>'redirectedTo' IS NULL
   AND (o.raw->'items' @> '[{"sku":"EDU-LIT27-COD"}]' OR o.raw->'items' @> '[{"productId":76}]'
         OR o.raw->'items' @> '[{"productId":"76"}]')
   AND NOT EXISTS (SELECT 1 FROM order_events e WHERE e.order_id=o.id AND e.kind='edu_access' AND e.info->>'done'='true')`;
const params = [ENV_COMPANY,EDU_SHOP,HOST];

// The packing worker shares the same shop, product and order checks, never the paid-group writer.
export const eduPack = { shop, pack, matches, localOrder, mail, unwrap, memberOK, search, GROUP, SELECT, params };

async function record(run:typeof q, orderId:string, result:Result) {
  // Avoid repeating "not registered" or transient issues at every check.
  await run(`INSERT INTO order_events (order_id,kind,text,info)
      SELECT $1,'edu_access',$2,$3::jsonb
      WHERE (SELECT info->>'result' FROM order_events WHERE order_id=$1 AND kind='edu_access'
             ORDER BY id DESC LIMIT 1) IS DISTINCT FROM $4::text`,
      [orderId,messages[result],JSON.stringify({result,done:success(result)}),result]);
}

async function grant(o:any, site:Site, group:number) {
  return tx(async run=>{
    // Re-check the current buyer and parcel after I/O. Lock only this order for the final API round trip.
    const [now]=await run<any>(SELECT+` AND o.id=$4 FOR UPDATE OF o SKIP LOCKED`,[...params,o.id]);
    if (!now || now.tracking_no!==o.tracking_no || now.courier!==o.courier || now.cb_id!==o.cb_id ||
        now.tracking_source!==o.tracking_source || now.total!==o.total || mail(now.email)!==mail(o.email) ||
        now.phone!==o.phone || !localOrder(now)) return false;
    const [dup]=await run(`SELECT 1 FROM orders x JOIN shops s ON s.id=x.shop
      WHERE s.company_id=$1 AND x.courier=$2 AND x.tracking_no=$3 AND x.id<>$4 LIMIT 1`,
      [ENV_COMPANY,o.courier,o.tracking_no,o.id]);
    let result:Result;
    try { result=dup ? "order" : await activate(site,now,group); }
    catch { result="retry"; } // After an ambiguous PUT the next job reads membership before trying any write.
    await record(run,o.id,result);
    return success(result);
  });
}

const statusKey="edu-access:last@1";
const leaseKey="edu-access:worker@1";
export async function dueEduAccess() {
  if (companyId()!==ENV_COMPANY) return false;
  return !!await one(SELECT+" LIMIT 1",params);
}
export async function eduTick() {
  if (companyId()!==ENV_COMPANY) return false;
  const pending=await dueEduAccess();
  await q(`INSERT INTO settings(key,value) VALUES($1,'{}') ON CONFLICT(key) DO UPDATE SET updated_at=now()`,[statusKey]);
  return pending;
}
export async function runEduAccess(deadline:number) {
  const stats={checked:0,confirmed:0,errors:0};
  const site=await shop();
  if (!site || deadline<=Date.now()) return stats;
  // Only one sequential worker for this shop, even on a duplicate invocation. A lost worker expires.
  const token=crypto.randomUUID();
  const lease=await one(`INSERT INTO settings(key,value) VALUES($1,jsonb_build_object('owner',$2::text))
    ON CONFLICT(key) DO UPDATE SET updated_at=now(),value=jsonb_build_object('owner',$2::text,'cursor',settings.value->'cursor')
    WHERE settings.value->>'owner' IS NULL OR settings.updated_at<now()-interval '6 minutes'
    RETURNING value->>'cursor' AS cursor`,[leaseKey,token]);
  if (!lease) return stats;
  let cursor=Number(lease.cursor)||0;
  try {
    const orders=await q(SELECT+` ORDER BY (o.id>$4) DESC,o.id LIMIT 150`,[...params,cursor]);
    const creds=await loadCreds();
    let group:number|null|undefined;
    for(let i=0;i<orders.length && Date.now()<deadline;i+=10) {
      const slice=orders.slice(i,i+10);
      const responses=new Map<CourierId,any[]>();
      for(const courier of ["speedy","econt"] as const) {
        const numbers=slice.filter(o=>o.courier===courier && localOrder(o)).map(o=>o.tracking_no);
        if (!numbers.length) continue;
        try {
          if (!creds[courier]) throw Error("unconfigured");
          responses.set(courier,await scan(courier,creds[courier]!,numbers));
        } catch { stats.errors++; }
      }
      for(const o of slice) {
        if (Date.now()>=deadline) break;
        cursor=Number(o.id);
        stats.checked++;
        try {
          if (!localOrder(o)) { await record(q,o.id,"order"); stats.errors++; continue; }
          const found=responses.get(o.courier)?.filter(r=>r.no===o.tracking_no);
          if (found?.length!==1) { await record(q,o.id,"retry"); stats.errors++; continue; }
          const {state,confirm}=found[0];
          if (state.status!=="delivered" || !state.final) continue;
          const time=Date.parse(state.deliveredAt);
          if (!Number.isFinite(time) || time<new Date(o.ordered_at).getTime() || time>Date.now()+60000 || !await confirm(o)) {
            await record(q,o.id,"courier"); stats.errors++; continue;
          }
          if (group===undefined) group=await groupId(site);
          if (!group) { await record(q,o.id,"group"); stats.errors++; continue; }
          if (await grant(o,site,group)) {
            stats.confirmed++;
            // Use the ordinary tracking update so the next shop sync sees the same receipt.
            await apply(Number(o.id),o.tracking_no,state,String(o.ordered_at));
          } else stats.errors++;
        } catch { stats.errors++; await record(q,o.id,"retry").catch(()=>{}); }
      }
    }
  } finally {
    await q(`UPDATE settings SET value=jsonb_build_object('cursor',$3::bigint),updated_at=now()
      WHERE key=$1 AND value->>'owner'=$2`,[leaseKey,token,cursor]);
    await logJob(JOB,stats.errors===0,stats);
  }
  return stats;
}

// A read-only admin check. Never expose a member identity, an API response or a key in the UI.
export async function eduCheck() {
  const site=await shop();
  if (!site) return {connected:false};
  const [group,basic,product,heartbeat,creds,summary,method]=await Promise.all([
    groupId(site).catch(()=>null),groupId(site,"Basic Members").catch(()=>null),
    cb(site,"/products/"+PRODUCT,{timeoutMs:5500}).then(unwrap).catch(()=>null),
    one("SELECT updated_at FROM settings WHERE key=$1",[statusKey]),loadCreds(),
    one(`SELECT count(*)::int AS opened FROM orders o WHERE o.shop=$1 AND ${inCompany("o.shop")}
       AND EXISTS (SELECT 1 FROM order_events e WHERE e.order_id=o.id AND e.kind='edu_access' AND e.info->>'done'='true')`,[EDU_SHOP]),
    one(`SELECT o.payment_method FROM orders o WHERE o.shop=$1 AND ${inCompany("o.shop")}
       AND o.tracking_source='own' AND o.waybill->>'number'=o.tracking_no
       AND jsonb_typeof(o.waybill->'cod')='number' AND o.waybill->'cod' > '0'::jsonb
       AND o.payment_method<>'' ORDER BY o.ordered_at DESC LIMIT 1`,[EDU_SHOP])
  ]);
  let members=false;
  try {
    // If a member already has access, confirm that the email search used by the job returns that same profile.
    const data=await cb(site,"/members",{query:{limit:1,...(group ? {groupId:group} : {})},timeoutMs:5000});
    const first=data?.items?.[0];
    if (first?.email) {
      const m=await search(site,first.email);
      members=!!memberOK(m,mail(first.email)) && first.id===m.id && (!group || m.groups.includes(group));
    } else members=Array.isArray(data?.items) && data.totalCount===0;
  } catch { /* No remote error text in the response. */ }
  return {
    connected:true,group:!!group,basic:basic!==null && basic!==group && (env("SECRET_KEY") || "").length>=32,members,method:method ? isCod(method.payment_method) : null,product:Number(product?.id)===PRODUCT &&
      product?.type?.toLowerCase()==="physical" && (product?.sku===SKU || !!product?.variants?.some((v:any)=>v.sku===SKU)),
    speedy:!!creds.speedy,econt:!!creds.econt && env("ECONT_DEMO")!=="1",
    last:heartbeat?.updated_at || null,opened:summary?.opened ?? 0,
    pending:(await one(`SELECT count(*)::int AS n FROM (${SELECT}) eligible`,params))?.n || 0
  };
}
