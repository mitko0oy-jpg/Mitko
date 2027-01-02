// Private trial: read the synced order state. Its only writes are to its own
// company setting. No order update, external call, reminder or queue mutation.
import { createHash } from "node:crypto";
import { getSetting, one, q } from "./db.mts";
import { cKey, companyId, ENV_COMPANY, shopScope } from "./tenant.mts";
import { bad, forbidden, HttpError } from "./http.mts";
import { sofiaDay } from "./dates.mts";
import { pickupEligibilitySql, pickupOfficeDaySql } from "./pickup.mts";
import { econOrders, profitIfTaken, lossIfReturned } from "./profit.mts";
import { incompleteCosts } from "./ad-reliability.mts";
import { canSample, classify, evaluateOffice, present, stage, type CheckRow, type Scope, type Trial } from "./priority-rules.mts";

const stateKey=()=>cKey("owner-pickup-priorities-v1");
const digest=(values:unknown[])=>createHash("sha256").update(JSON.stringify(values)).digest("hex").slice(0,32);
const stayKey=(id:number,courier:string,number:string,since:string)=>digest([id,courier,number,since]);
export async function soleOwner(){
  if(companyId()!==ENV_COMPANY||shopScope()!==null)return null;
  const r=await one<{uid:string}>(`SELECT min(u.id)::text AS uid FROM users u JOIN companies c ON c.id=u.company_id
    WHERE u.company_id=$1 AND c.archived_at IS NULL AND u.is_owner
    HAVING count(*)=1 AND bool_and(u.role='admin' AND u.shops IS NULL)`,[ENV_COMPANY]);
  return r?.uid ? Number(r.uid) : null;
}

// Scope is always selected from the current company's own physical products.
// Recompute the catalog when starting the trial instead of trusting a submitted scope.
const productJoin=`CROSS JOIN LATERAL (
  SELECT btrim(i->>'name') AS product
  FROM jsonb_array_elements(CASE WHEN jsonb_typeof(o.items)='array' THEN o.items ELSE '[]'::jsonb END)
    WITH ORDINALITY AS lines(i,idx)
  WHERE coalesce(i->>'digital','')<>'true' AND nullif(btrim(i->>'name'),'') IS NOT NULL
    AND CASE WHEN i->>'total' ~ '^[0-9]+([.][0-9]+)?$' THEN (i->>'total')::numeric>0 ELSE false END
    AND CASE WHEN i->>'qty' IS NULL THEN true WHEN i->>'qty' ~ '^[0-9]+([.][0-9]+)?$'
      THEN (i->>'qty')::numeric>0 ELSE false END
  ORDER BY (CASE WHEN i->>'total' ~ '^-?[0-9]+([.][0-9]+)?$' THEN (i->>'total')::numeric ELSE 0 END) DESC,idx LIMIT 1
) item`;
const domestic=`s.company_id=$1 AND s.active AND s.region='bg' AND o.courier IN ('econt','speedy')
  AND upper(trim(coalesce(o.country,''))) IN ('','BG','BGR','BULGARIA','БЪЛГАРИЯ')
  AND upper(trim(coalesce(o.delivery->>'country',''))) IN ('','BG','BGR','BULGARIA','БЪЛГАРИЯ')
  AND o.block_state IS DISTINCT FROM 'blocked' AND o.dup_state IS DISTINCT FROM 'held'
  AND o.archived_at IS NULL AND o.canceled_at IS NULL`;
const office=`coalesce(nullif(o.waybill->>'type',''),o.delivery->>'type','')='office'
  AND coalesce(o.delivery->>'type','')<>'automat'
  AND lower(coalesce(o.parcel_text,'')) !~ '(в автомат|в пощенски автомат|locker|апс )'`;
const shippedCod=`o.currency='EUR' AND o.total>0
  AND (coalesce(btrim(o.payment_method),'')='' OR lower(o.payment_method) ~ '(cod|cash|налож|delivery)')
  AND coalesce(lower(o.payment_method),'') !~ '(card|stripe|карт|paypal|mypos|borica|epay|банк|bank|transfer|iban|превод)'
  AND o.waybill->>'number'=o.tracking_no AND nullif(btrim(o.tracking_no),'') IS NOT NULL
  AND coalesce(o.waybill->>'courier',o.courier)=o.courier
  AND coalesce(o.waybill->>'currency','EUR')='EUR'
  AND CASE WHEN o.waybill->>'cod' ~ '^[0-9]+([.][0-9]{1,2})?$'
    THEN (o.waybill->>'cod')::numeric=o.total ELSE false END`;
const cod=`o.paid IS FALSE AND ${shippedCod}`;
async function choices(){
  const rows=await q(`SELECT o.shop AS "shopId",s.label AS shop,item.product,count(*)::int AS volume,
      count(*) FILTER (WHERE o.stage='at_office' AND o.parcel_status='at_office' AND NOT o.parcel_final AND o.paid IS FALSE
        AND ${pickupOfficeDaySql} BETWEEN 5 AND 7)::int AS waiting
    FROM orders o JOIN shops s ON s.id=o.shop ${productJoin}
    WHERE ${domestic} AND ${office} AND ${shippedCod} AND (o.paid IS FALSE OR o.stage='delivered')
    AND o.sent_at BETWEEN now()-interval '30 days' AND now()
    AND o.stage IN ('shipped','at_office','delivered','returned')
    GROUP BY o.shop,s.label,item.product ORDER BY waiting DESC,volume DESC,o.shop,item.product LIMIT 100`,[companyId()]);
  return rows.map(({shopId,shop,product,volume,waiting})=>({key:digest([shopId,product]),shopId,shop,product,volume,waiting}));
}
async function inspect(scope:Scope,now:Date){
  // Group by a transient recipient number within this query only. Neither the
  // telephone nor the shipping label is returned to the browser or persisted.
  const raw=await q(`SELECT o.id, o.courier, o.tracking_no, o.office_since AS arrived,o.ordered_at,
    floor(extract(epoch FROM o.office_since))::bigint::text AS since,
    ${pickupOfficeDaySql} AS day, (${office}) AS office, coalesce((${cod}),false) AS cod,
    dense_rank() OVER (ORDER BY right(regexp_replace(o.phone,'[^0-9]','','g'),9)) AS recipient,
    EXISTS(SELECT 1 FROM orders dup JOIN shops ds ON ds.id=dup.shop
      WHERE ds.company_id=s.company_id AND dup.id<>o.id AND dup.courier=o.courier
        AND dup.tracking_no=o.tracking_no AND dup.archived_at IS NULL) AS duplicate,
    (o.tracked_at BETWEEN now()-interval '3 hours' AND now() AND nullif(btrim(o.track_error),'') IS NULL) AS fresh,
    (${pickupEligibilitySql()} AND o.cb_status NOT IN ('completed','cancelled','returned')
      AND coalesce(o.mw_status,'') NOT IN ('completed','canceled','redirected')
      AND o.manual_stage IS NULL AND NOT EXISTS (SELECT 1 FROM order_events oe WHERE oe.order_id=o.id
        AND oe.kind='redirect' AND oe.at>=coalesce(o.sent_at,o.office_since))) AS allowed,
    (EXISTS (SELECT 1 FROM order_events e WHERE e.order_id=o.id AND e.kind='call'
      AND e.info->>'pickup'=floor(extract(epoch FROM o.office_since))::bigint::text)
      OR EXISTS (SELECT 1 FROM calls c WHERE c.company_id=s.company_id AND c.order_id=o.id
        AND c.kind<>'test' AND c.started_at>=o.office_since)) AS contact
    FROM orders o JOIN shops s ON s.id=o.shop ${productJoin}
    WHERE ${domestic} AND o.shop=$2 AND item.product=$3 AND o.stage='at_office'
      AND o.parcel_status='at_office' AND NOT o.parcel_final AND o.delivered_at IS NULL
      AND o.office_since IS NOT NULL AND ${pickupOfficeDaySql}>=5
    ORDER BY o.office_since,o.id`,[companyId(),scope.shopId,scope.product]);
  const rows:CheckRow[]=raw.map(r=>({
    id:Number(r.id),courier:r.courier,day:Number(r.day),arrived:new Date(r.arrived).toISOString(),
    ordered:r.ordered_at?new Date(r.ordered_at).toISOString():undefined,
    stay:stayKey(Number(r.id),r.courier,r.tracking_no,r.since),
    recipient:String(r.recipient),duplicate:r.duplicate,allowed:r.allowed===true,office:r.office===true,
    contact:r.contact===true,fresh:r.fresh===true,cod:r.cod===true,delta:null
  }));
  const candidates=rows.filter(r=>!classify(r));
  if(candidates.length){
    const {list,set}=await econOrders({shops:[scope.shopId],ids:candidates.map(r=>r.id),days:90});
    const costs=new Map(list.map(o=>[o.id,o]));
    for(const r of candidates){
      const o=costs.get(r.id);
      if(!o || o.shop!==scope.shopId || o.stage!=="at_office" || !o.physical || o.country!=="BG"){
        r.allowed=false;continue;
      }
      if(o.courierGuess || set.countries.BG?.ret==null || incompleteCosts(o))continue;
      const diff=profitIfTaken(o)+lossIfReturned(o);
      if(Number.isFinite(diff)) r.delta=Math.round(diff*100)/100;
    }
  }
  const result=evaluateOffice(rows,now);
  const byId=new Map(raw.map(r=>[Number(r.id),r]));
  for(const entry of result.record.entries){
    const r=byId.get(entry.id);
    entry.since=r.since;
    entry.bill=digest([r.courier,r.tracking_no]);
  }
  return result;
}
const conflict=()=>new HttpError(409,"trial_changed","Тестът е променен. Обнови списъка.");
async function replace(before:Trial,after:Trial) {
  // A concurrent background sample cannot resume a stopped trial or write twice.
  const changed=await one(`UPDATE settings SET value=$3::jsonb, updated_at=now()
    WHERE key=$1 AND value::jsonb=$2::jsonb RETURNING key`,
    [stateKey(),JSON.stringify(before),JSON.stringify(after)]);
  if(!changed)throw conflict();
}

// Count only explicit, successful courier checks by this owner in the existing panel.
// The automatic tracker, opening a page and checking a different stay do not count.
export async function recordOwnerCheck(owner:number,input:{id:number;courier:string;trackingNo:string;stay:string},now=new Date(),retry=true):Promise<void>{
  if(companyId()!==ENV_COMPANY||shopScope()!==null)return;
  const t=await getSetting<Trial>(stateKey());
  if(!t||t.owner!==owner||stage(t,sofiaDay(now))!=="shadow")return;
  const key=stayKey(input.id,input.courier,input.trackingNo,input.stay);
  if(t.reviews?.[key]||!t.records.some(r=>r.stays.includes(key))||owner!==await soleOwner())return;
  try {await replace(t,{...t,reviews:{...t.reviews,[key]:now.toISOString()}})}
  catch(e){
    if(retry && e instanceof HttpError && e.status===409)return recordOwnerCheck(owner,input,now,false);
    throw e;
  }
}

// An order can be reshipped. Count the latest sampled stay per order only,
// and never ascribe a different waybill's outcome to the original sample.
async function outcomes(t:Trial){
  const cases=new Map(t.records.flatMap(r=>r.entries.map(e=>[e.id,e] as const)));
  const result={total:cases.size,delivered:0,returned:0,refused:0,unresolved:cases.size};
  if(!cases.size)return result;
  const rows=await q(`SELECT o.id,o.courier,o.tracking_no,o.stage,o.parcel_status,
    o.manual_stage, o.delivered_at, o.canceled_at, o.archived_at,o.parcel_final
    FROM orders o JOIN shops s ON s.id=o.shop WHERE s.company_id=$1 AND o.shop=$2 AND o.id=ANY($3::bigint[])`,
    [companyId(),t.scope.shopId,[...cases.keys()]]);
  for(const r of rows){
    const e=cases.get(Number(r.id));
    if(!e?.since||e.stay!==stayKey(e.id,r.courier,r.tracking_no,e.since)||
      !r.parcel_final||r.manual_stage||r.canceled_at||r.archived_at)continue;
    if(r.parcel_status==="refused"&&["returned","refused"].includes(r.stage)){result.refused++;continue}
    if(r.stage!==r.parcel_status)continue;
    if(r.stage==="delivered"&&r.delivered_at)result.delivered++;
    else if(r.stage==="returned")result.returned++;
  }
  result.unresolved-=result.delivered+result.returned+result.refused;
  return result;
}

export async function ownerView(owner:number,input?:{action?:string;key?:string},now=new Date()){
  if(companyId()!==ENV_COMPANY || shopScope()!==null || !owner)throw forbidden();
  const t=await getSetting<Trial>(stateKey());
  if(t&&t.owner!==owner)throw forbidden();
  if(input!==undefined){
    if(input?.action==="start"){
      if(t)throw conflict();
      const choice=(await choices()).find(c=>c.key===input.key);
      if(!choice)throw bad("product","Избери наличен продукт от списъка.");
      const {shopId,shop,product}=choice;
      const result=await inspect({shopId,shop,product},now);
      const trial:Trial={owner,scope:{shopId,shop,product},start:sofiaDay(now),records:[result.record]};
      if(!await one("INSERT INTO settings (key,value,updated_at) VALUES ($1,$2::jsonb,now()) ON CONFLICT (key) DO NOTHING RETURNING key",
        [stateKey(),JSON.stringify(trial)]))throw conflict();
      return {...present(trial,now,result),outcomes:await outcomes(trial)};
    }
    if(input?.action!=="stop")throw bad("action","Непозната команда.");
    if(!t)throw conflict();
    if(!t.stopped)await replace(t,{...t,stopped:true});
    return present({...t,stopped:true},now);
  }
  if(!t)return {stage:"ready",scope:null,options:(await choices()).map(({shopId,...option})=>option),
    start:null,end:null,now:now.toISOString(),current:null,days:0,changed:0,cases:0};
  if(t.stopped)return present(t,now);
  return {...present(t,now,await inspect(t.scope,now)),outcomes:await outcomes(t)};
}

export async function dailyPriorities(now=new Date()){
  if(companyId()!==ENV_COMPANY || shopScope()!==null)return;
  const t=await getSetting<Trial>(stateKey());
  if(!t||!canSample(t,now)||t.owner!==await soleOwner())return;
  const hour=Number(new Intl.DateTimeFormat("en-GB",{timeZone:"Europe/Sofia",hour:"2-digit",hourCycle:"h23"}).format(now));
  if(hour<7)return;
  const result=await inspect(t.scope,now);
  await replace(t,{...t,records:[...t.records,result.record]});
}
