import { randomInt } from "node:crypto";
import { one, q, type Q } from "./db.mts";
import { bad, forbidden } from "./http.mts";
import { companyId, ENV_COMPANY, shopScopeSql } from "./tenant.mts";
import { isCourier, trackingUrl } from "./couriers.mts";
import { bgLinkText } from "./sms-markets.mts";

// Only storefronts with the tracking handler installed. Never construct a
// public URL from an unverified Host, CRM field or third-party shortener.
export function trackingHost(domain:string) {
  const host=String(domain||"").trim().toLowerCase().replace(/^https?:\/\//,"").replace(/^www\./,"").replace(/\/$/,"");
  if(host==="edubel.site")return "edubel.bg";
  return ["edubel.bg","beevenombg.eu","zdravets.eu"].includes(host) ? host : "";
}

function storeLink(domain:string,token:string) {
  const host=trackingHost(domain);
  return host ? "https://"+host+"/#t"+token : null;
}
const chars = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
const newToken = () => Array.from({length:12}, () => chars[randomInt(chars.length)]).join("");
export const demoLink = (domain:string) => storeLink(domain,"Example12345")!;

// Query the live order on issue, on send and on click. An old link can never
// follow the order to a replacement waybill or to a different tenant.
const current = ` FROM parcel_sms_links l
  JOIN orders o ON o.id=l.order_id AND o.tracking_no=l.waybill AND o.courier=l.courier
  JOIN shops s ON s.id=o.shop
  WHERE s.company_id=$1 AND s.region='bg' AND l.expires_at>now()
    AND o.cb_status NOT IN ('canceled','cancelled') AND o.stage NOT IN ('canceled','returned')`;

export async function parcelLink(o:{id:number|string;courier:string;tracking_no:string}) {
  if(companyId()!==ENV_COMPANY)throw forbidden();
  if(!isCourier(o.courier)||!/^\d{6,24}$/.test(o.tracking_no||""))
    throw bad("stage","Липсва валидна товарителница за проследяване.");
  // Concurrent previews return the same URL. Keep the token stable while it is
  // valid, so the reviewed draft and submission have the same revision.
  const row=await one<{token:string;domain:string}>(`
    WITH issued AS (INSERT INTO parcel_sms_links AS l (order_id,token,courier,waybill)
    SELECT o.id,$1,o.courier,o.tracking_no FROM orders o JOIN shops s ON s.id=o.shop
      WHERE o.id=$2 AND o.courier=$3 AND o.tracking_no=$4 AND s.company_id=$5 AND s.region='bg'
        AND s.active AND o.stage='shipped' AND o.cb_status NOT IN ('canceled','cancelled')${shopScopeSql("o.shop")}
    ON CONFLICT (order_id) DO UPDATE SET
      (token,courier,waybill,expires_at) = (
        CASE WHEN l.waybill=excluded.waybill AND l.courier=excluded.courier AND l.expires_at>now()
             THEN l.token ELSE excluded.token END,
        excluded.courier,excluded.waybill,excluded.expires_at)
    RETURNING token,order_id)
    SELECT issued.token,s.domain FROM issued JOIN orders o ON o.id=issued.order_id JOIN shops s ON s.id=o.shop`,
    [newToken(),o.id,o.courier,o.tracking_no,companyId()]);
  if(!row)throw bad("stage","Провери актуалната товарителница и статуса на пратката.");
  return storeLink(row.domain,row.token);
}

export async function checkParcelMessage(query:Q, m:{message:string;orderId:number;tracking?:string;parts:number}) {
  const token=m.message.match(/ https:\/\/[a-z.]+\/#t([a-zA-Z0-9]{12})$/)?.[1];
  if(m.parts!==1 || m.message.length>67 || token==="Example12345")
    throw bad("template_size","Провери линка и дължината на SMS-а.");
  // Even a store without a tracking handler must pass the same live waybill
  // check. Its message ends with the courier and the exact waybill, never a URL.
  const [ok]=await query("SELECT s.domain,l.courier,l.token"+current+`
    AND ($2::text IS NULL OR l.token=$2) AND l.order_id=$3 AND l.waybill=$4 AND o.stage='shipped' AND s.active
    FOR SHARE OF l,o,s`,[companyId(),token??null,m.orderId,m.tracking]);
  if(!ok)throw bad("stage","Товарителницата е променена или линкът е изтекъл.");
  const target=storeLink(ok.domain,ok.token);
  const suffix=target || (ok.courier==="speedy"?"Спиди":"Еконт")+" №"+m.tracking+".";
  if(!m.message.endsWith(" "+suffix) || /https?:|www\.|[\r\n]/i.test(m.message.slice(0,-suffix.length)))
    throw bad("template_size","Провери магазина и проследяването на пратката.");
}

// Read an existing shipment without issuing a token or changing its expiry.
// Only the interactive owner test may use an at-office shipment as a sample.
export async function cardTestDraft(orderNo:unknown) {
  if(companyId()!==ENV_COMPANY)throw forbidden();
  const invalid=()=>bad("card_sample","Избери пратка с карти от EDU BEL с активен линк и изпратен SMS.");
  if(typeof orderNo!=="string" || !/^\d{1,20}$/.test(orderNo))throw invalid();
  const [row,ambiguous]=await q(`SELECT o.shop,o.items,o.order_no,s.domain AS shop_domain,l.token,l.courier,l.waybill`+current+`
    AND s.active AND lower(s.domain)='edubel.bg' AND o.order_no=$2${shopScopeSql("o.shop")}
    AND o.stage IN ('shipped','at_office') AND o.parcel_status IN ('in_transit','at_office')
    AND EXISTS (SELECT 1 FROM order_events e WHERE e.order_id=o.id AND e.kind='sms'
      AND e.info->>'provider'='mobica' AND e.info->>'tracking'=l.waybill
      AND e.info->>'status' IN ('accepted','delivered'))
    LIMIT 2`,[companyId(),orderNo]);
  if(!row || ambiguous || !isCourier(row.courier) || !/^\d{6,24}$/.test(row.waybill) ||
     !/^[a-zA-Z0-9]{12}$/.test(row.token) || row.token==="Example12345")throw invalid();
  const link=storeLink(row.shop_domain,row.token);
  const message=link && bgLinkText(row,link,"product");
  if(!message || message.length>67 || !message.startsWith("Картите пътуват."))throw invalid();
  return {orderNo,message};
}

export async function parcelDestination(token:string,store?:string) {
  if(!/^[A-Za-z0-9]{12}$/.test(token))return null;
  const row=await one<{courier:string;waybill:string;domain:string}>("SELECT l.courier,l.waybill,s.domain"+current+" AND l.token=$2",[ENV_COMPANY,token]);
  if(!row || (store!==undefined && (!store || trackingHost(row.domain)!==store)))return null;
  return trackingUrl(row.courier,row.waybill);
}
