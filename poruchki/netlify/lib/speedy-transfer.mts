// MySpeedy is the only writer on the courier side. No carrier mutation, even on retry.
// Holding the two orders is durable: a lost browser tab is NOT a failed redirect.
import { createHash, randomUUID } from "node:crypto";
import { q, tx, type Q } from "./db.mts";
import { bad, HttpError } from "./http.mts";
import { currentRows, phase } from "./pickup-watch.mts";
import { pickupAvailable, pickupCandidate } from "./pickup-match.mts";
import { pickupBasket } from "./redirect-match.mts";
import { readSpeedyProof, readSpeedyUnchanged } from "./speedy-proof.mts";
import { companyId, inCompany } from "./tenant.mts";
import { loadCreds } from "./track.mts";

const changed = (message = "Данните са променени. Провери двете поръчки и статуса в MySpeedy.") =>
  new HttpError(409,"speedy_changed",message);
const isId = (id:unknown) => Number.isSafeInteger(id) && Number(id)>0;
const validNo = (n:unknown) => typeof n==="string" && /^[1-9]\d{5,19}$/.test(n);
const credentials = async () => {
  const creds=(await loadCreds()).speedy;
  if(!creds)throw changed("Провери връзката със Спиди в настройките на OrderDesk.");
  return creds;
};
const live = {
  unchanged:async(a:any)=>readSpeedyUnchanged(await credentials(),a.tracking_no,a),
  proof:async(a:any,number:string,b:any)=>readSpeedyProof(await credentials(),a.tracking_no,number,b,undefined,a.waybill?.shipmentId)
};

type Task = {kind:"myspeedy",token:string,from:number,to:number,number:string,stay:string,at:string,
  version:string,sourceVersion:string,by:number|null};
function present(a:any,b:any,t:Task) {
  return {id:t.from,target:t.to,orderNo:a.order_no,targetNo:b.order_no,token:t.token,
    trackingNo:t.number,city:b.city,cod:Number(b.total),at:t.at};
}
const pending="o.waybill->'transferPending'";
export async function listHolds() {
  // Do not filter by the office status here. After forwarding the old waybill leaves that queue.
  const rows=await q(`SELECT o.id,o.order_no,o.city,o.total,${pending} AS task FROM orders o
    WHERE ${inCompany("o.shop")} AND ${pending}->>'kind'='myspeedy' ORDER BY ${pending}->>'at',o.id`);
  const byId=new Map(rows.map(r=>[Number(r.id),r]));
  const holds=[];
  for(const a of rows){
    const t:Task=a.task, b=byId.get(t.to);
    if(Number(a.id)===t.from && b?.task.token===t.token) holds.push(present(a,b,t));
  }
  return {holds};
}

// Hash only order data, never volatile tracking timestamps. Re-check the actual
// rows after every remote read, inside a short, deterministic row lock.
const fingerprint = (...rows:any[]) => createHash("sha256").update(JSON.stringify(rows.map(o=>[
  o.id,o.shop,o.order_no,o.customer_name,o.phone,o.email,o.city,o.zip,o.address,o.address2,
  o.country,o.delivery,o.shipping_name,o.total,o.payment_method,o.currency,o.items,o.waybill?.cod,o.waybill?.shipmentId,
  o.confirmed_at,o.tracking_no
]))).digest("hex");
function withoutHold(o:any) {
  return {...o,waybill:{...o.waybill,transferPending:null}};
}

async function pair(input:any,run:Q,lock:boolean) {
  const create=input.action==="reserve";
  const values=create ? [[input.id,input.target]] : [input.token];
  const where=create ? "o.id=ANY($1)" : `${pending}->>'token'=$1 AND ${pending}->>'kind'='myspeedy'`;
  const rows=await run(`SELECT o.id,o.shop,o.order_no,o.stage,o.courier,o.tracking_no,o.office_since,
      o.parcel_status,o.parcel_final,o.delivered_at,o.track_error,o.sent_at,o.tracking_source,
      o.waybill-'pdf' AS waybill, o.confirmed_at,o.cb_status,o.cb_shipped,o.mw_status,o.paid,
      o.payment_method,o.currency,o.total,o.items,o.delivery,o.shipping_name,o.customer_name,
      o.email,o.phone,o.city,o.country,o.zip,o.address,o.address2,o.archived_at,o.canceled_at,
      o.dup_state,o.call,s.active,s.region
    FROM orders o JOIN shops s ON s.id=o.shop WHERE ${inCompany("o.shop")} AND ${where}
    ORDER BY o.id ${lock?"FOR UPDATE OF o":""}`,values);
  if(rows.length!==2)throw changed("Няма активна резервация за тези две поръчки или нямаш достъп. Обнови списъка.");
  const task:Task = create ? {from:input.id,to:input.target,number:input.trackingNo,stay:input.stay} as Task :
    rows[0].waybill.transferPending;
  const a=rows.find(o=>Number(o.id)===task.from), b=rows.find(o=>Number(o.id)===task.to);
  if(!a||!b||a===b||a.courier!=="speedy"||a.tracking_no!==task.number||!validNo(task.number)||
    rows.some(o=>{
      const t=o.waybill?.transferPending;
      return create ? !!t : !t||t.token!==input.token||t.from!==task.from||t.to!==task.to||
        t.version!==task.version||t.number!==task.number||t.stay!==task.stay||t.sourceVersion!==task.sourceVersion;
    }))throw changed();
  const version=fingerprint(a,b),sourceVersion=fingerprint(a);
  const conflicts=rows.flatMap(o=>o.waybill?.transferPending?.conflict ? [o.waybill.transferPending.conflict] : []);
  const reconciling=input.action==="verify"||input.action==="link";
  if(!reconciling && conflicts.length)throw changed("Има и друга товарителница. Провери в Спиди преди ново действие.");
  if(!create && (task.sourceVersion!==sourceVersion || (task.version!==version && input.action!=="release")))throw changed();
  if(input.action==="release") {
    if(b.tracking_no || b.waybill?.number || b.cb_shipped || b.parcel_status || b.waybill?.pending ||
        a.parcel_status!=="at_office" || a.parcel_final || a.delivered_at || !a.office_since ||
        String(Math.floor(new Date(a.office_since).getTime()/1000))!==task.stay)throw changed();
  } else {
    const source=withoutHold(a),target=withoutHold(b);
    const basket=pickupBasket(source.items);
    if(!pickupAvailable(source)||!pickupCandidate(source,target,"speedy")||!basket.valid||!basket.names.size||
        !String(b.city||"").trim()||
        !["at_office","in_transit"].includes(a.parcel_status)||a.waybill?.redirectedTo||
        (a.waybill?.number && String(a.waybill.number)!==task.number)||
        (a.waybill?.courier && a.waybill.courier!=="speedy")||
        Number(a.waybill?.cod??a.total)!==Number(a.total)||
        rows.some(o=>o.delivery?.country && !/^(bg|bgr|bulgaria|българия)$/iu.test(String(o.delivery.country).trim())))
      throw changed();
    if(!reconciling) {
      const row=(await currentRows(task.from,run))[0];
      if(!row||row.since!==task.stay||row.tracking_no!==task.number||row.track_error||
          phase({...row,pending:false}).group!=="match")throw changed("Пратката не е за преизпращане в момента.");
    }
  }
  return {a,b,task,version,sourceVersion,conflicts};
}
type Pair=Awaited<ReturnType<typeof pair>>;
function draft({a,b}:Pair) {
  const d=b.delivery;
  return {job:{trackingNo:a.tracking_no,name:String(b.customer_name).trim(),phone:String(b.phone).trim(),
    city:b.city||"", type:d.type,officeId:String(d.officeId||""),officeName:d.officeName||"",
    address:d.type==="address"?[b.address,b.address2].filter(Boolean).join(", "):"",cod:Number(b.total),currency:"EUR"}};
}
async function record(run:Q,task:Task,user:number|null,message:string,extra:object={}) {
  await run(`INSERT INTO order_events (order_id,kind,text,info,user_id)
    SELECT id,'redirect',$2,$3::jsonb,$4 FROM orders WHERE id=ANY($1)`,
    [[task.from,task.to],message,JSON.stringify({courier:"speedy",from:task.from,to:task.to,number:task.number,...extra}),user]);
}

export async function transfer(input:any,userId:number|null,services=live) {
  const action=input?.action;
  if(!["reserve","draft","verify","link","release"].includes(action))throw bad("action","Избери действие.");
  if(action==="reserve") {
    if(!isId(input.id)||!isId(input.target)||input.id===input.target||input.clear!==true||
       !validNo(input.trackingNo)||typeof input.stay!=="string"||!/^\d{6,12}$/.test(input.stay))
      throw bad("pair","Провери поръчките и потвърди, че пакетът няма лични данни.");
  } else if(typeof input.token!=="string"||!/^[a-f0-9-]{36}$/.test(input.token))throw bad("token","Липсва резервация.");
  if((action==="link"||action==="release") && input.confirm!==true)throw bad("confirm","Потвърди избраното действие.");
  const number=input.number??"";
  if((action==="link"||number!=="")&&!validNo(number))throw bad("tracking","Провери новия номер.");
  const before=await pair(input,q,false);
  const proof=action==="verify"||action==="link" ? await services.proof(before.a,number,before.b) : null;
  if(action==="verify"||action==="link") {
    if(!proof||!validNo(proof.number)||proof.number===before.a.tracking_no||
        (number && number!==proof.number && number!==proof.shipmentId))throw changed();
    if(action==="link" && (number!==proof.number || (["number","shipmentId","cost","currency","payer","status"] as const)
      .some(k=>proof[k]!==input.expected?.[k])))throw changed("Цената или данните са променени. Провери отново в Спиди.");
  } else if(!await services.unchanged(before.a)) throw changed();
  return tx(async run=>{
    const locked=await pair(input,run,true);
    const {a,b,version,sourceVersion,conflicts}=locked;
    const t=locked.task;
    const ids=[t.from,t.to];
    if(version!==before.version)throw changed();
    if(action==="reserve"){
      const task={...t,kind:"myspeedy" as const,version,sourceVersion,token:randomUUID(),at:new Date().toISOString(),by:userId};
      const claimed=await run(`UPDATE orders SET waybill=coalesce(waybill,'{}'::jsonb)||jsonb_build_object('transferPending',$2::jsonb)
        WHERE id=ANY($1) AND waybill->'transferPending' IS NULL AND waybill->>'pending' IS NULL RETURNING id`,
        [ids,JSON.stringify(task)]);
      if(claimed.length!==2)throw changed("Друга операция вече е запазила една от поръчките.");
      await record(run,task,userId,"Запазени за преизпращане в MySpeedy. Не издавай втора товарителница.");
      return {hold:present(a,b,task)};
    }
    if(action==="release"){
      const cleared=await run("UPDATE orders SET waybill=waybill-'transferPending' WHERE id=ANY($1) AND waybill->'transferPending'->>'token'=$2 RETURNING id",[ids,t.token]);
      if(cleared.length!==2)throw changed();
      await record(run,t,userId,"Освободена резервация след проверка в Спиди.");
      return {ok:true};
    }
    if(action==="draft")return draft(locked);
    if(!proof||conflicts.some(c=>![proof.number,proof.shipmentId].includes(c.number)))throw changed();
    if(action==="verify")return {proof};
    if(action!=="link")throw changed();
    // Serialize number assignment per company. The original and the replacement
    // are never attached to two active orders in OrderDesk.
    await run("SELECT id FROM companies WHERE id=$1 FOR UPDATE",[companyId()]);
    const duplicates=await run(`SELECT 1 FROM orders o JOIN shops s ON s.id=o.shop WHERE s.company_id=$1
      AND o.id<>$2 AND (o.tracking_no=ANY($3) OR o.waybill->>'shipmentId'=ANY($3)) LIMIT 1`,
      [companyId(),t.from,[proof.number,proof.shipmentId,t.number]]);
    if(duplicates.length)throw changed("Товарителницата вече е свързана с друга поръчка.");
    const now=new Date().toISOString();
    const confirmed=await run("SELECT id FROM orders WHERE id=ANY($1) AND waybill->'transferPending'->>'token'=$2 FOR UPDATE",[ids,t.token]);
    if(confirmed.length!==2)throw changed();
    const previous={speedyTransfer:true,redirectedTo:t.to,canceledNumber:t.number,canceledAt:now,
      previousShipmentId:a.waybill?.shipmentId,forwardedNumber:proof.number};
    const next={speedyTransfer:true,number:proof.number,shipmentId:proof.shipmentId,at:now,printedAt:now,
      by:userId,courier:"speedy",cod:Number(b.total),type:b.delivery.type,officeId:b.delivery.officeId||null,
      price:proof.cost,currency:"EUR",payer:proof.payer,redirectedFrom:t.from,previousNumber:t.number};
    // Keep the original billed expense on its order. Existing sync picks up
    // cb_push_due after commit, never send an API request inside a transaction.
    await run(`UPDATE orders SET tracking_no=NULL,tracking_source=NULL,tracking_url=NULL,courier=NULL,cb_shipped=false,
      parcel_status=NULL,parcel_at=NULL,parcel_text=NULL,parcel_final=false,office_since=NULL,parcel_events='[]'::jsonb,
      waybill=$2::jsonb,manual_stage=NULL,manual_stage_at=NULL,canceled_at=now(),cancel_reason=$3,
      tracked_at=NULL,track_error=NULL,lookup_at=now(),cb_push_due=now() WHERE id=$1`,
      [t.from,JSON.stringify(previous),"Спиди преизпрати пратката към поръчка № "+b.order_no]);
    await run(`UPDATE orders SET tracking_no=$2,courier='speedy',tracking_source='own',tracking_url=NULL,
      waybill=$3::jsonb,parcel_status=$4,parcel_text='Преизпратена от Спиди',parcel_at=now(),parcel_final=$5,
      parcel_events='[]'::jsonb,tracked_at=NULL,track_error=NULL,delivered_at=$6,office_since=$7,manual_stage=NULL,
      manual_stage_at=NULL,courier_cost=$8,courier_cost_at=CASE WHEN $8::numeric IS NULL THEN NULL ELSE now() END,
      cb_push_due=now() WHERE id=$1`,[t.to,proof.number,JSON.stringify(next),proof.status,proof.status==="delivered",
        proof.deliveredAt,proof.officeAt,proof.cost]);
    // The trigger assigns now() on changing tracking_no, but the original package left stock only once.
    if(a.sent_at)await run("UPDATE orders SET sent_at=$2 WHERE id=$1",[t.to,a.sent_at]);
    await record(run,t,userId,"Спиди · преизпратена от № "+a.order_no+" към № "+b.order_no,{proof,conflicts});
    return {ok:true,number:proof.number};
  });
}
