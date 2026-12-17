// Read the current office stay, never the age of an order or the time since dispatch.
import { q, type Q } from "./db.mts";
import { inCompany } from "./tenant.mts";
import { bad, HttpError, notFound } from "./http.mts";
import { COURIERS, type CourierId } from "./couriers.mts";
import { apply, loadCreds } from "./track.mts";
import { pickupMatches } from "./pickup-match.mts";
import { pickupEligibilitySql } from "./pickup.mts";

const zoned = new Intl.DateTimeFormat("en-GB",{timeZone:"Europe/Sofia",year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",hourCycle:"h23"});
function local(date:Date) {
  const part = Object.fromEntries(zoned.formatToParts(date).map(p=>[p.type,Number(p.value)]));
  return {day:Date.UTC(part.year,part.month-1,part.day)/86400000,hour:part.hour};
}
const manual = new Set(["already_picked","redirect","needs_human","unknown","wrong_number","wrong_person","do_not_call"]);
export function phase(row:any,now=new Date()) {
  const at=local(now);
  const day=at.day-local(new Date(row.office_since)).day+1;
  const outcome=row.outcome || "";
  const late=day===7 && at.hour>=15;
  const key=(group:string,why:string)=>({day,group,why});
  if(row.manual_only) return key("check","Само ръчна проверка. Свери куриера и статуса в поръчката.");
  if(row.pending) return key("check","Има започната промяна. Провери статуса ѝ.");
  if(row.locker) return key("check","Автомат. Провери индивидуалния срок при куриера.");
  if(day>7) return key("check","Срокът е минал. Провери дали пратката вече се връща.");
  if(manual.has(outcome))return key("check","Нужна е проверка на разговора и статуса при куриера.");
  if(outcome==="refuse" || late) {
    if(row.paid || row.busy) return key("check",row.paid ? "Платена поръчка. Нужна е проверка." : "Има активен разговор.");
    return key("match",outcome==="refuse" ? "Клиентът е отказал по телефона." : "Ден 7 след 15:00. Провери дали пратката още е налична.");
  }
  if(day===5 && !row.done) {
    if(row.callable) return key("call","За обаждане от Елена днес.");
    return key("check","Провери статуса, телефона и ограниченията за обаждания.");
  }
  if(day===7)return key("wait","Провери отново днес в 15:00.");
  return key("wait","Изчакваме получаване до ден 7 в 15:00.");
}

export async function currentRows(id:number|null=null, run:Q=q) {
  return run<any>(`SELECT o.id, o.order_no, o.ordered_at, o.courier, o.tracking_no, o.office_since,
      floor(extract(epoch FROM o.office_since))::bigint::text AS since, s.label AS shop,
      NOT coalesce((s.region='bg' AND o.courier IN ('econt','speedy') AND o.stage='at_office'
        AND upper(trim(o.country)) IN ('','BG','BGR','BULGARIA','БЪЛГАРИЯ')
        AND upper(trim(coalesce(o.delivery->>'country',''))) IN ('','BG','BGR','BULGARIA','БЪЛГАРИЯ')
        AND o.tracking_no IS NOT NULL AND btrim(o.tracking_no)<>'' AND NOT o.parcel_final
        AND o.dup_state IS DISTINCT FROM 'held' AND o.cb_status NOT IN ('canceled','abandoned','archived')
        AND coalesce(o.mw_status,'') NOT IN ('returned','cancelled')
        AND o.delivered_at IS NULL AND o.canceled_at IS NULL AND o.archived_at IS NULL),false) AS manual_only,
      o.tracked_at, o.track_error, o.paid, o.delivery->>'type'='automat' AS locker,
      (o.waybill->>'transferPending' IS NOT NULL OR o.waybill->>'pending' IS NOT NULL) AS pending,
      o.call->>'state' IN ('requested','calling') AS busy, o.city,
      (${pickupEligibilitySql()}) AS callable,
      e.info->>'outcome' AS outcome, e.info->>'done'='true' AS done, e.at AS called_at
    FROM orders o JOIN shops s ON o.shop=s.id
    LEFT JOIN LATERAL (
      SELECT at, info FROM order_events
      WHERE order_id=o.id AND kind='call' AND info->>'pickup'=floor(extract(epoch FROM o.office_since))::bigint::text
        AND (coalesce(info->>'trackingNo','')='' OR info->>'trackingNo'=o.tracking_no)
      ORDER BY (info->>'done'='true') DESC NULLS LAST, at DESC, id DESC LIMIT 1
    ) e ON true
    WHERE ${inCompany("o.shop")} AND s.active
      AND ($1::bigint IS NULL OR o.id=$1) AND o.stage<>'abandoned'
      AND o.parcel_status='at_office' AND o.office_since IS NOT NULL
      AND (o.office_since AT TIME ZONE 'Europe/Sofia')::date <= (now() AT TIME ZONE 'Europe/Sofia')::date
      AND ((o.office_since AT TIME ZONE 'Europe/Sofia')::date <= (now() AT TIME ZONE 'Europe/Sofia')::date-4
        OR e.info->>'outcome'='refuse')
    ORDER BY o.office_since, o.id`,[id]);
}
export async function watchList(now=new Date()) {
  const raw=await currentRows();
  const priority:Record<string,number>={match:0,call:1,check:2,wait:3};
  const rows=raw.map(r=>({
    id:Number(r.id), orderNo:r.order_no, trackingNo:r.tracking_no, stay:r.since, shop:r.shop, city:r.city,
    pilotEligible:!!r.callable && !r.locker && !r.manual_only && !r.pending && !r.done,
    manualOnly:r.manual_only, courier:r.courier, arrived:r.office_since, trackedAt:r.tracked_at, trackingError:!!r.track_error,
    calledAt:r.called_at, outcome:r.outcome || null, ...phase(r,now),
  })).sort((a,b)=>priority[a.group]-priority[b.group] || b.day-a.day);
  return {rows,now:now.toISOString()};
}

const conflict=(message:string)=>new HttpError(409,"changed",message);
async function freshStatus(row:any) {
  const courier:CourierId=row.courier;
  const creds=(await loadCreds())[courier];
  if(!creds)throw conflict("Липсва връзка с куриера. Провери настройките.");
  const states=await COURIERS[courier].track(creds,[row.tracking_no]).catch(()=>null);
  const state=states?.get(row.tracking_no);
  if(!state || "error" in state)throw conflict("Няма потвърден отговор от куриера. Опитай отново.");
  return state;
}
export async function checkParcel(input:any, read=freshStatus) {
  const id=input?.id;
  if(!Number.isSafeInteger(id)||id<1||!["check","match"].includes(input.action))throw bad("order","Избери пратка.");
  const row=(await currentRows(id))[0];
  if(!row)throw notFound("Пратката не е сред чакащите. Обнови списъка.");
  const matches=(r:any)=>r && !r.manual_only && r.since===input.stay && r.tracking_no===input.trackingNo && r.courier===input.courier;
  if(!matches(row))throw conflict("Пратката или престоят са се променили.");
  if(input.action==="match" && phase(row).group!=="match")throw conflict("Пратката не е за пренасочване.");
  const state=await read(row);
  if(!matches((await currentRows(id))[0]))throw conflict("Статусът се промени по време на проверката.");
  if(state.status==="at_office" && (!state.officeAt || Math.floor(Date.parse(state.officeAt)/1000)!==Number(row.since)))
    throw conflict("Куриерът не потвърди началото на този престой. Провери товарителницата.");
  await apply(id,row.tracking_no,state,String(row.ordered_at));
  if(state.status!=="at_office" || state.final)return {status:state.status, available:false};
  const latest=(await currentRows(id))[0];
  if(!matches(latest)||latest.track_error)throw conflict("Куриерът не потвърди този престой.");
  if(input.action==="check")return {status:state.status,available:true};
  if(phase(latest).group!=="match")throw conflict("Има нов резултат за пратката. Обнови списъка.");
  const result=await pickupMatches(id);
  if(result.trackingNo!==input.trackingNo || result.courier!==input.courier)throw conflict("Товарителницата е променена.");
  return {status:state.status, available:true, result};
}


// The regular job starts at :00 and :30 UTC. Use Sofia time through DST.
// Recheck the day-seven cohort once at 15:00. No recipient is changed here.
export async function refreshPickupDeadlines(deadline:number, now=new Date()) {
  if(local(now).hour!==15 || now.getUTCMinutes()>=30 || Date.now()+12000>=deadline) return;
  const rows=await q<any>(`SELECT o.id,o.tracking_no,o.ordered_at,o.courier
    FROM orders o JOIN shops s ON s.id=o.shop
    WHERE ${inCompany("o.shop")} AND s.active AND s.region='bg' AND o.courier IN ('econt','speedy')
      AND o.stage='at_office' AND o.parcel_status='at_office' AND NOT o.parcel_final
      AND o.archived_at IS NULL AND o.canceled_at IS NULL AND o.delivered_at IS NULL
      AND o.tracking_no IS NOT NULL AND btrim(o.tracking_no)<>''
      AND (o.office_since AT TIME ZONE 'Europe/Sofia')::date=($1::timestamptz AT TIME ZONE 'Europe/Sofia')::date-6
      AND (o.tracked_at IS NULL OR (o.tracked_at AT TIME ZONE 'Europe/Sofia')::date < ($1::timestamptz AT TIME ZONE 'Europe/Sofia')::date
         OR (o.tracked_at AT TIME ZONE 'Europe/Sofia')::time < time '15:00')
    ORDER BY o.tracked_at NULLS FIRST, o.id`,[now.toISOString()]);
  if(!rows.length)return;
  const credentials=await loadCreds();
  for(const courier of ["econt","speedy"] as const){
    const c=credentials[courier];
    if(!c)continue;
    const queue=rows.filter(r=>r.courier===courier);
    while(queue.length && Date.now()+10000<deadline){
      const batch=queue.splice(0,10);
      const states=await COURIERS[courier].track(c,batch.map(o=>o.tracking_no)).catch(()=>null);
      if(!states)break;
      for(const row of batch){
        const state=states.get(row.tracking_no);
        if(state && !("error" in state)) await apply(Number(row.id),row.tracking_no,state,String(row.ordered_at));
      }
    }
  }
}
