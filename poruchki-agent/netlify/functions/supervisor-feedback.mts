// Only OrderDesk can submit a reviewed batch. Never resume a paused queue or start unrelated ready rows.
import {timingSafeEqual} from "node:crypto";
import {env,realDeps} from "../../lib/config.mjs";
import {alreadyCalled} from "../../lib/feedback-callbacks.mjs";
import {lineBusy} from "../../lib/line.mjs";
import {orderCallInProgress} from "../../lib/engine.mjs";
import {feedbackVariables} from "../../lib/feedback.mjs";
import {loadFeedbackOrder,feedbackHoursOpen} from "../../lib/feedback-queue.mjs";
import {gelTubes,FEEDBACK_OFFER} from "../../lib/feedback.mjs";
import {getSettings} from "../../lib/store.mjs";

export default async function supervisorFeedback(req:Request){
  const key=Buffer.from(env("PLATFORM_TOKEN")||"");
  const token=Buffer.from((req.headers.get("authorization")||"").replace(/^Bearer /i,""));
  if(req.method!=="POST"||key.length<32||key.length!==token.length||!timingSafeEqual(key,token))return new Response(null,{status:404});
  const b=await req.json().catch(()=>null);
  if(!b||!["check","launch","status","stop"].includes(b.op)||!Array.isArray(b.rows)||!b.rows.length||b.rows.length>20||
    !/^[a-f0-9-]{36}$/.test(b.batch)||b.rows.some((r:any)=>!/^\d{1,12}$/.test(r?.label)||!/^\d{9}$/.test(r?.phone))||
    new Set(b.rows.map((r:any)=>r.phone)).size!==b.rows.length||new Set(b.rows.map((r:any)=>r.label)).size!==b.rows.length)
    return Response.json({error:"input"},{status:400});
  const deps=realDeps(),store=deps.store,site=deps.config.sites[0];
  const launch=b.op==="launch";
  const pilot=b.pilot===true;
  if(launch&&pilot&&(b.rows.length!==1||b.offer!=="gel3"||!feedbackHoursOpen()))return Response.json({error:"pilot"},{status:409});
  const single=b.offer==="gel3";
  const singleReady=deps.config.callRoute==="zadarma" && FEEDBACK_OFFER.packs[3].price===15.9 && FEEDBACK_OFFER.delivery.office===4.9 && FEEDBACK_OFFER.delivery.address===5.9;
  if(launch&&single&&!singleReady)return Response.json({error:"unavailable"},{status:409});
  const manual=pilot&&b.manual===true&&single&&b.approved===true&&b.rows.length===1;
  const before=await store.getWithMetadata("meta/settings",{type:"json"});
  // One owner-authorised manual attempt only. The existing conditional insert on fb-1041 prevents repeats.
  const exception=pilot&&single&&b.rows.length===1&&b.rows[0].label==="1041"&&
    new Intl.DateTimeFormat("sv-SE",{timeZone:"Europe/Sofia"}).format(new Date(b.rows[0].at))==="2026-08-10"&&
    Date.now()<Date.parse("2026-12-16T11:30:00Z")&&feedbackHoursOpen();
  const paused=async()=>{
    const s=await store.getWithMetadata("meta/settings",{type:"json"});
    return (s?.data?.paused&&!(manual&&exception))||(!manual&&s?.data?.feedbackPaused)||(manual&&s?.etag!==before?.etag);
  };
  if(launch&&pilot&&!manual)return Response.json({error:"refresh"},{status:409});
  if(launch&&(await paused()||b.approved!==true||FEEDBACK_OFFER.packs[3].price!==15.9||FEEDBACK_OFFER.extras.patches.price!==4||
    FEEDBACK_OFFER.delivery.office!==4.9||FEEDBACK_OFFER.delivery.address!==5.9))return Response.json({error:"paused_or_offer"},{status:409});
  const results=[];
  async function processRow(r:any){
    const path="fb-"+r.label;
    const existing=await store.getWithMetadata(path,{type:"json"});
    const old=existing?.data;
    if(old?.deskBatch===b.batch){
      if(b.op==="stop"&&old.status==="waiting"&&!old.callback){
        const changed=await store.setJSON(path,{...old,status:"skipped",blocked:true},{onlyIfMatch:existing.etag});
        return changed.modified?"stopped":"changed";
      }
      return old.status;
    }
    if(["stop","status"].includes(b.op))return "missing";
    const phone="+359"+r.phone;
    if(old||await alreadyCalled(store,r.label,phone)||await store.get("feedback/"+path,{type:"json"}))return "excluded";
    if(!launch&&!(pilot&&b.op==="check"))return "clear";
    let order=await loadFeedbackOrder(deps,site,r.label);
    // OrderDesk is the authenticated source of the fulfilled order for this one approved case.
    if(order.error&&exception&&r.verified?.stage==="delivered"&&r.verified.shop===site&&
       Array.isArray(r.verified.items)&&r.verified.items.some((x:any)=>/пчелна отрова/i.test(x.name)&&/3\s*\+\s*2/.test(x.name))&&
       !/не е доставена|Учебен продукт|валиден телефон/i.test(order.error)){
      order={label:r.label,site,name:r.verified.name,phone,items:r.verified.items,orderedAt:r.at,city:"",address:""};
    }
    if(order.error)return "source";
    if(String(order.phone).replace(/\D/g,"").slice(-9)!==r.phone||!gelTubes(order.items)||
      !order.orderedAt||Math.abs(Date.parse(order.orderedAt)-Date.parse(r.at))>86400000||!Number.isFinite(Date.parse(r.at))||
      !Number.isFinite(Date.parse(order.orderedAt))||Date.now()-Date.parse(order.orderedAt)<14*86400000||
      await alreadyCalled(store,r.label,order.phone))return "excluded";
    if(!launch)return "clear";
    if(await paused())return "paused";
    const at=new Date().toISOString();
    if(manual){
      if(await lineBusy(store)||await orderCallInProgress(store,new Date()))return "busy";
      if(await paused()||!feedbackHoursOpen())return "paused";
      if(await alreadyCalled(store,r.label,order.phone)||await store.get("feedback/"+path,{type:"json"}))return "excluded";
      const vars={...feedbackVariables(order,new Date(),null,"gel3"),desk_pilot:"yes"};
      const rec={order,deskOffer:"gel3",deskPilot:true,label:r.label,deskBatch:b.batch,status:"calling",tries:1,startedAt:at,queuedAt:at};
      const saved=await store.setJSON(path,rec,{onlyIfNew:true});
      if(!saved.modified)return "changed";
      try{
        if(await paused()||!feedbackHoursOpen())throw new Error("stopped");
        await deps.call({to:order.phone,variables:vars,script:"feedback"});
        return "calling";
      }catch{
        const entry=await store.getWithMetadata(path,{type:"json"});
        if(entry?.data?.status==="calling"&&!entry.data.answeredAt)await store.setJSON(path,{...rec,status:"failed"},{onlyIfMatch:entry.etag});
        return "failed";
      }
    }
    const res=await store.setJSON(path,{order,...(single?{deskOffer:"gel3"}:{}),...(pilot?{deskPilot:true}:{}),label:r.label,deskBatch:b.batch,status:"waiting",tries:0,queuedAt:at,notBefore:at},{onlyIfNew:true});
    return res.modified?"waiting":"changed";
  }
  for(let i=0;i<b.rows.length;i+=4){
    results.push(...await Promise.all(b.rows.slice(i,i+4).map(async(r:any)=>({label:r.label,status:await processRow(r).catch(()=>"error")}))));
  }
  if(launch&&!pilot&&results.some(x=>x.status==="waiting")){
    const entry=await store.getWithMetadata("meta/settings",{type:"json"});
    if(!entry?.data?.paused&&!entry?.data?.feedbackPaused){
      const settings={...(entry?.data||{}),feedbackOn:true,feedbackReported:false};
      await store.setJSON("meta/settings",settings,entry?{onlyIfMatch:entry.etag}:{onlyIfNew:true});
    }
  }

  const settings=await getSettings(store);
  return Response.json({results,exception,manualReady:singleReady,paused:!!settings.paused,feedbackPaused:!!settings.feedbackPaused,hours:feedbackHoursOpen(),pilotReady:singleReady,singleReady,enabled:!!settings.feedbackOn&&!settings.paused&&!settings.feedbackPaused},{headers:{"cache-control":"no-store"}});
}
export const config={path:"/api/supervisor-feedback",method:"POST"};
