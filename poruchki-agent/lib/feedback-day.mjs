// One explicitly approved, isolated working day. Only the authenticated desk
// may reserve it. A draft and the status endpoint never cause a call.
import {createHash} from "node:crypto";
import {getSettings} from "./store.mjs";
import {inCallingHours, BG_HOURS, sofiaNow} from "./format.mjs";
import {alreadyCalled} from "./feedback-callbacks.mjs";
import {deskInbox} from "./desk-inbox.mjs";
import {lineBusy} from "./line.mjs";
import {feedbackVariables, gelTubes, FEEDBACK_OFFER} from "./feedback.mjs";
import {orderCallInProgress} from "./engine.mjs";
import {loadFeedbackOrder} from "./feedback-queue.mjs";
import {noAnswerRecord,pushCalls} from "./calls-push.mjs";

const json={type:"json"};
const format=new Intl.DateTimeFormat("sv-SE",{timeZone:"Europe/Sofia"});
const dayOf=now=>format.format(now);
const tomorrow=now=>new Date(Date.parse(dayOf(now)+"T12:00Z")+86400000).toISOString().slice(0,10);
const key=day=>"desk/feedback-day/"+day;
const digest=phone=>createHash("sha256").update("feedback-day:"+phone).digest("hex");
const current=(s,b)=>s?.datedOnly?.batch===b.batch && s.datedOnly.day===b.day;
const permitted=(s,b)=>current(s,b)&&!s.paused&&!s.feedbackPaused;
const ended=(day,now)=>day<dayOf(now)||(day===dayOf(now)&&sofiaNow(now).hour>=19);
const problem=()=>{throw Object.assign(new Error("day unavailable"),{status:409})};
const ready=deps=>deps.platform?.enabled && deps.config?.ready && deps.config.callRoute==="zadarma" &&
  deps.config.sites?.includes("bg") && FEEDBACK_OFFER.packs[3].price===15.9 &&
  FEEDBACK_OFFER.delivery.office===4.9 && FEEDBACK_OFFER.delivery.address===5.9;
const getMeta=store=>store.getWithMetadata("meta/settings",json);
const exclusive=async store=>!(await deskInbox({store},{action:"inbox"})).copy;
const validLabel=r=>typeof r?.label==="string"&&/^\d{1,12}$/.test(r.label);
const distinct=(rows,field)=>new Set(rows.map(r=>r[field])).size===rows.length;
const same=(day,b)=>day.batch===b.batch && day.day===b.day && day.rows.length===b.rows.length &&
  day.rows.every((row,i)=>row.label===b.rows[i].label);

async function finish(store,b) {
  for(let i=0;i<5;i++){
    const entry=await getMeta(store);
    if(!current(entry?.data,b))return;
    const next={...entry.data,paused:true};
    delete next.datedOnly;
    if((await store.setJSON("meta/settings",next,{onlyIfMatch:entry.etag})).modified)return;
  }
  problem();
}

export async function dayRequest(deps,b,now=new Date()){
  const {store}=deps;
  if(!["schedule","dayStatus","dayStop"].includes(b?.op)||!Array.isArray(b.rows)||!b.rows.length||b.rows.length>100||
     !b.rows.every(validLabel)||!distinct(b.rows,"label")||!/^\d{4}-\d{2}-\d{2}$/.test(b.day)||
     typeof b.batch!=="string"||!/^[a-f0-9-]{36}$/.test(b.batch))problem();
  const path=key(b.day);
  let roster=await store.get(path,json);
  if(b.op==="schedule"){
    if(b.day!==tomorrow(now)||b.approved!==true||b.offer!=="gel3"||!ready(deps)||
       !distinct(b.rows,"phone")||!distinct(b.rows,"orderId")||!b.rows.every(r=>
         typeof r.phone==="string"&&/^8\d{8}$/.test(r.phone)&&Number.isSafeInteger(r.orderId)&&r.orderId>0&&
         typeof r.at==="string"&&Number.isFinite(Date.parse(r.at))&&now-Date.parse(r.at)>14*86400000))problem();
    const meta=await getMeta(store),s=meta?.data;
    if(!s||s.feedbackPaused||!(await exclusive(store)))problem();
    if(roster){
      if(!same(roster,b)||!permitted(s,b)||roster.rows.some((r,i)=>r.phoneHash!==digest(b.rows[i].phone)||r.orderId!==b.rows[i].orderId))problem();
    }else{
      // This action changes a fully paused line to feedback-only. Other
      // queues remain held and closing the window re-establishes the pause.
      if(s.paused!==true||s.datedOnly||await lineBusy(store,now)||await orderCallInProgress(store,now))problem();
      roster={batch:b.batch,day:b.day,approvedAt:now.toISOString(),rows:b.rows.map(({orderId,label,phone,at})=>
        ({orderId,label,phoneHash:digest(phone),at,status:"waiting"}))};
      if(!(await store.setJSON(path,roster,{onlyIfNew:true})).modified)problem();
      const datedOnly={batch:b.batch,day:b.day,count:b.rows.length};
      if(!(await store.setJSON("meta/settings",{...s,paused:false,datedOnly},{onlyIfMatch:meta.etag})).modified)problem();
    }
  }else if(!roster||!same(roster,b))problem();
  if(b.op==="dayStop")await finish(store,b);
  const active=permitted(await getSettings(store),b)&&!ended(b.day,now);
  const results=[];
  for(let i=0;i<roster.rows.length;i+=12){
    results.push(...await Promise.all(roster.rows.slice(i,i+12).map(async r=>{
      let status=r.status;
      if(status==="claimed"){
        const rec=await store.get("fb-"+r.label,json);
        status=rec?.deskBatch===b.batch?rec.status:(active?"changed":"stopped");
      }
      if(!active&&status==="waiting")status="stopped";
      return {label:r.label,status};
    })));
  }
  return {results,enabled:active,day:b.day};
}

async function clear(store,order){
  return !await alreadyCalled(store,order.label,order.phone)&&!await store.get("feedback/fb-"+order.label,json);
}

// The roster's compare-and-swap is the one-line gate shared by tick and
// webhooks. All contenders select the same first available row. A claimed
// row is never retried, including after a lost response from the carrier.
export async function runDay(deps,s,now=new Date()){
  const {store}=deps,b=s.datedOnly;
  const clock=deps.clock||(()=>new Date());
  if(!b)return {feedback:"no day"};
  if(!permitted(s,b)||ended(b.day,now)){
    await finish(store,b);
    return {feedback:"window ended"};
  }
  if(b.day!==dayOf(now)||!inCallingHours(BG_HOURS,now))return {feedback:"scheduled"};
  if(!ready(deps)||!permitted(await getSettings(store),b)||!(await exclusive(store)))return {feedback:"day not ready"};
  const path=key(b.day),entry=await store.getWithMetadata(path,json),today=entry?.data;
  if(!today||today.batch!==b.batch||today.day!==b.day||today.rows.length!==b.count||b.count>100)return {feedback:"day mismatch"};
  if(today.lockUntil>+now)return {feedback:"busy"};
  // An older tick may have looked at the line just before another invocation
  // claimed the previous customer. Verify the last claim after reading the lock.
  const prev=today.rows.findLast(r=>r.status==="claimed");
  if(prev){
    const active=await store.get("fb-"+prev.label,json);
    if(active?.status==="calling")return {feedback:"busy"};
  }
  const row=today.rows.find(r=>r.status==="waiting");
  if(!row){
    await finish(store,b);
    return {feedback:"complete"};
  }
  if(await lineBusy(store,now,"fb-")||await orderCallInProgress(store,now))return {feedback:"busy"};
  const save=async(status)=>{
    row.status=status;
    today.lockUntil=status==="claimed"?+clock()+90000:0;
    return (await store.setJSON(path,today,{onlyIfMatch:entry.etag})).modified;
  };
  const id="fb-"+row.label;
  const order=await loadFeedbackOrder(deps,"bg",row.label);
  const phone=String(order.phone||"").replace(/\D/g,"").slice(-9);
  if(order.error||digest(phone)!==row.phoneHash||!gelTubes(order.items)||
     !Number.isFinite(Date.parse(order.orderedAt))||Math.abs(Date.parse(order.orderedAt)-Date.parse(row.at))>86400000||
     await store.get(id,json)||!(await clear(store,order))){
    await save("excluded");return {feedback:"source or block"};
  }
  const eligible=await deps.platform.feedbackEligible({orderId:row.orderId,label:row.label,phone,at:row.at});
  if(eligible?.eligible!==true){await save("excluded");return {feedback:"ineligible"}}
  if(!permitted(await getSettings(store),b))return {feedback:"stopped"};
  if(!await save("claimed"))return {feedback:"busy"};
  const unlock=async()=>{
    const locked=await store.getWithMetadata(path,json);
    if(locked?.data?.batch===b.batch&&locked.data.lockUntil===today.lockUntil)
      await store.setJSON(path,{...locked.data,lockUntil:0},{onlyIfMatch:locked.etag});
  };
  try{
    const live=clock();
    if(!permitted(await getSettings(store),b)||b.day!==dayOf(live)||!inCallingHours(BG_HOURS,live))return {feedback:"stopped"};
    order.platformId=row.orderId;
    const vars={...feedbackVariables(order,live,null,"gel3"),desk_pilot:"yes"};
    const at=live.toISOString(),rec={order,deskOffer:"gel3",deskPilot:true,label:row.label,persona:vars.persona,
      deskBatch:b.batch,status:"calling",tries:1,startedAt:at,queuedAt:at};
    if(!(await store.setJSON(id,rec,{onlyIfNew:true})).modified)return {feedback:"claimed before"};
    const mark=async status=>{
      const cur=await store.getWithMetadata(id,json);
      if(cur?.data?.deskBatch===b.batch&&cur.data.status==="calling"&&!cur.data.answeredAt)
        return (await store.setJSON(id,{...cur.data,status,finishedAt:clock().toISOString()},{onlyIfMatch:cur.etag})).modified;
    };
    if(!(await clear(store,order))||!permitted(await getSettings(store),b)||!(await exclusive(store))||
        dayOf(clock())!==b.day||!inCallingHours(BG_HOURS,clock())){
      await mark("skipped");return {feedback:"held"};
    }
    try{
      await deps.call({to:order.phone,variables:vars,script:"feedback",scheduled:b});
      return {feedback:"day calling"};
    }catch(err){
      if(await mark(err?.held?"skipped":"failed")&&!err?.held)
        await pushCalls(deps,[noAnswerRecord({key:id,kind:"feedback",order,attempt:1,startedAt:at,persona:vars.persona,outcome:"dial_error"})]);
      return {feedback:"no retry"};
    }
  }finally{await unlock()}
}
