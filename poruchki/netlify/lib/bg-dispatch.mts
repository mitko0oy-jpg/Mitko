// Runs on the existing order sync. No historical catch-up, no foreign or
// fulfilment route, and no contact from a label or manual stage change alone.
import { q, one } from "./db.mts";
import { companyId, ENV_COMPANY } from "./tenant.mts";
import { serviceHours, dispatchConfig, sendDispatch } from "./service-sms.mts";
import { orderMarket, smsDestination } from "./sms-markets.mts";

const pool = ` FROM orders o JOIN shops s ON s.id=o.shop
 WHERE s.company_id=$1 AND s.active AND s.region='bg'
 AND upper(trim(coalesce(o.country,''))) IN ('','BG','BGR','BULGARIA','БЪЛГАРИЯ')
 AND upper(trim(coalesce(o.delivery->>'country',''))) IN ('','BG','BGR','BULGARIA','БЪЛГАРИЯ')
 AND o.courier IN ('speedy','econt') AND o.stage='shipped' AND o.parcel_status='in_transit'
 AND o.source NOT IN ('middleware','bigarena','nextlevel')
 AND o.tracking_source IN ('own','cb','middleware','speedy_ref','econt_match')
 AND o.tracking_no ~ '^[0-9]{6,24}$' AND coalesce(o.phone,'') <> ''
 AND o.canceled_at IS NULL AND o.delivered_at IS NULL AND o.archived_at IS NULL
 AND NOT o.parcel_final AND o.dup_state IS DISTINCT FROM 'held'
 AND o.manual_stage IS NULL AND o.cb_status NOT IN ('canceled','abandoned','archived','completed')
 AND coalesce(o.mw_status,'') NOT IN ('returned','cancelled','completed','redirected')
 AND o.waybill->>'pending' IS NULL AND o.waybill->>'transferPending' IS NULL
 AND o.waybill->>'redirectedFrom' IS NULL AND o.waybill->>'speedyTransfer' IS DISTINCT FROM 'true'
 AND o.track_error IS NULL AND o.tracked_at BETWEEN greatest($2::timestamptz, $3::timestamptz-interval '3 hours') AND $3::timestamptz
 AND o.parcel_at BETWEEN greatest($2::timestamptz, $3::timestamptz-interval '24 hours') AND $3::timestamptz
 AND o.parcel_events #>> '{0,dispatchAt}' IS NOT NULL
 AND NOT EXISTS (SELECT 1 FROM order_events e WHERE e.order_id=o.id AND e.kind='sms'
   AND (e.info->>'auto'='shipped' OR e.info->>'template'='shipped')
   AND (e.info->>'tracking'=o.tracking_no OR (e.info->>'tracking' IS NULL AND e.at>=coalesce(o.sent_at,o.ordered_at))))`;

export function isDispatch(o:any, since:string, now:Date){
  const at=Date.parse(o.parcel_events?.[0]?.dispatchAt);
  return Number.isFinite(at) && at>=Date.parse(since) && at>=+now-86400000 && at<=+now &&
    at>=new Date(o.ordered_at).getTime() && orderMarket(o)==="BG" && !!smsDestination(o.phone,"BG");
}

export async function runBgDispatch(deadline:number, clock=()=>new Date()) {
  if(companyId()!==ENV_COMPANY)return {skipped:"account"};
  const cfg=await dispatchConfig();
  if(!cfg.shippedBG||!cfg.since)return {skipped:"off"};
  const start=clock();
  if(!serviceHours("BG",start))return {skipped:"night"};
  const sent={shipped:0,failed:0,skipped:0};
  const rows=await q<any>("SELECT o.id, o.tracking_no"+pool+" ORDER BY o.parcel_at, o.id LIMIT 250",[companyId(),cfg.since,start]);
  for(const row of rows){
    if(Date.now()+22000>=deadline||sent.shipped+sent.failed>=20)break;
    const now=clock();
    if(!serviceHours("BG",now))break;
    // Re-read the order, contact, courier and dispatch after each previous send.
    const o=await one<any>(`SELECT o.id,o.ordered_at,o.shop,o.order_no,o.currency,o.stage,o.phone,o.country,o.courier,o.tracking_no,
       o.items,o.parcel_events,o.parcel_status,o.paid,o.total,o.tracking_source,o.waybill->>'cod' AS waybill_cod,o.waybill->>'number' AS waybill_no,
       s.label AS shop_label,s.domain AS shop_domain,s.region AS shop_region,s.active AS shop_active`+pool+" AND o.id=$4 AND o.tracking_no=$5",
       [companyId(),cfg.since,now,row.id,row.tracking_no]);
    if(!o || !isDispatch(o,cfg.since,now)){sent.skipped++;continue}
    try {
      await sendDispatch(o,cfg.since,clock);
      sent.shipped++;
    }catch(e:any){
      if(["optout","duplicate","phone","stage","market","template_size"].includes(e.code)){sent.skipped++;continue}
      if(e.code==="off"||e.code==="hours")break;
      sent.failed++;
      if(["unavailable","funds","busy","unknown","template"].includes(e.code))break;
    }
  }
  return sent;
}
