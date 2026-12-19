import { randomInt } from "node:crypto";
import { one, type Q } from "./db.mts";
import { bad, forbidden } from "./http.mts";
import { companyId, ENV_COMPANY, shopScopeSql } from "./tenant.mts";
import { isCourier, trackingUrl } from "./couriers.mts";

// Only storefronts with the tracking handler installed. Never construct a
// public URL from an unverified Host, CRM field or third-party shortener.
export function trackingHost(domain:string) {
  const host=String(domain||"").trim().toLowerCase().replace(/^https?:\/\//,"").replace(/^www\./,"").replace(/\/$/,"");
  if(host==="edubel.site")return "edubel.bg";
  return ["edubel.bg","beevenombg.eu","zdravets.eu"].includes(host) ? host : "";
}

// Use the deployed site, never a request Host, shop field or third-party URL shortener.
const prefix = "https://mitko-poruchki.netlify.app/t/";
const chars = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
const newToken = () => Array.from({length:12}, () => chars[randomInt(chars.length)]).join("");
export const demoLink = prefix + "Example12345";

// Query the live order on issue, on send and on click. An old link can never
// follow the order to a replacement waybill or to a different tenant.
const current = ` FROM parcel_sms_links l
  JOIN orders o ON o.id=l.order_id AND o.tracking_no=l.waybill AND o.courier=l.courier
  JOIN shops s ON s.id=o.shop
  WHERE s.company_id=$1 AND s.region='bg' AND l.token=$2 AND l.expires_at>now()
    AND o.cb_status NOT IN ('canceled','cancelled') AND o.stage NOT IN ('canceled','returned')`;

export async function parcelLink(o:{id:number|string;courier:string;tracking_no:string}) {
  if(companyId()!==ENV_COMPANY)throw forbidden();
  if(!isCourier(o.courier)||!/^\d{6,24}$/.test(o.tracking_no||""))
    throw bad("stage","Липсва валидна товарителница за проследяване.");
  // Concurrent previews return the same URL. Keep the token stable while it is
  // valid, so the reviewed draft and submission have the same revision.
  const row=await one<{token:string}>(`
    INSERT INTO parcel_sms_links AS l (order_id,token,courier,waybill)
    SELECT o.id,$1,o.courier,o.tracking_no FROM orders o JOIN shops s ON s.id=o.shop
      WHERE o.id=$2 AND o.courier=$3 AND o.tracking_no=$4 AND s.company_id=$5 AND s.region='bg'
        AND s.active AND o.stage='shipped' AND o.cb_status NOT IN ('canceled','cancelled')${shopScopeSql("o.shop")}
    ON CONFLICT (order_id) DO UPDATE SET
      (token,courier,waybill,expires_at) = (
        CASE WHEN l.waybill=excluded.waybill AND l.courier=excluded.courier AND l.expires_at>now()
             THEN l.token ELSE excluded.token END,
        excluded.courier,excluded.waybill,excluded.expires_at)
    RETURNING token`,[newToken(),o.id,o.courier,o.tracking_no,companyId()]);
  if(!row)throw bad("stage","Провери актуалната товарителница и статуса на пратката.");
  return prefix+row.token;
}

export async function checkParcelMessage(query:Q, m:{message:string;orderId:number;tracking?:string;parts:number}) {
  const token=m.message.slice(-12);
  if(m.parts!==1 || m.message.length>67 || !/^[a-zA-Z0-9]{12}$/.test(token) ||
      !m.message.endsWith(" "+prefix+token))
    throw bad("template_size","Линкът и текстът трябва да се поберат в един SMS.");
  const [ok]=await query("SELECT 1"+current+`
    AND l.order_id=$3 AND l.waybill=$4 AND o.stage='shipped' AND s.active
    FOR SHARE OF l,o`,[companyId(),token,m.orderId,m.tracking]);
  if(!ok)throw bad("stage","Товарителницата е променена или линкът е изтекъл.");
}

export async function parcelDestination(token:string,store?:string) {
  if(!/^[A-Za-z0-9]{12}$/.test(token))return null;
  const row=await one<{courier:string;waybill:string;domain:string}>("SELECT l.courier,l.waybill,s.domain"+current,[ENV_COMPANY,token]);
  if(!row || (store!==undefined && (!store || trackingHost(row.domain)!==store)))return null;
  return trackingUrl(row.courier,row.waybill);
}
