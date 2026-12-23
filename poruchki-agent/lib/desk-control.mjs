// The OrderDesk server authenticates the company and its owner. No raw
// Telegram text, credentials, phone numbers or generic settings cross here.
import {createHash,timingSafeEqual} from "node:crypto";
import {deskStatus} from "./desk-status.mjs";
import {deskInbox} from "./desk-inbox.mjs";
import {deskLearning} from "./desk-learning.mjs";
import {deskDemo,ownerPhone} from "./desk-demo.mjs";
import {ALEKSANDRA_VOICES} from "./persona.mjs";
import {singleEnabled,singleOrder,singleOrderNo} from "./single-confirmation.mjs";
import {bookpeekStatus,bookpeekControl} from "./bookpeek-batch.mjs";

const fields={
  singlePreview:["revision"],singleConfirm:["revision","permit","confirmed"],
  bookpeekPreview:["revision"],bookpeekConfirm:["revision","permit","confirmed","dispatchConfirmed"],bookpeekStop:["revision","confirmed"],
  status:[],inbox:[],inboxCopy:["enabled"],inboxRead:["id"],learning:[],
  learningChange:["kind","id","version"],voicePreview:["scenario","voice"],
  voiceDial:["scenario","voice","permit"],change:["control","value","revision","confirmed"]
};
const options={
  pause:[true,false],orders:["off","test","live"],voice:["off",...ALEKSANDRA_VOICES.map(v=>v.key)],
  pickup:[false,5,6,7],pickupDay:[5,6,7],feedback:[false,true]
};
const fail=(message,status=400)=>{throw Object.assign(new Error(message),{status,desk:true})};
const conflict=()=>fail("Настройките се промениха. Обнови таблото и провери отново.",409);
const read=store=>store.getWithMetadata("meta/settings",{type:"json"});
const rev=(entry,config)=>createHash("sha256").update(JSON.stringify([entry?.etag||"empty",config.mode,!!config.pausedByEnv,!!config.ready])).digest("hex");
async function change(deps,b,now) {
  const {store,config,platform}=deps;
  const {control:k,value:v}=b;
  if (b.confirmed!==true || !Object.hasOwn(options,k) || !options[k].includes(v) || typeof k!=="string" ||
      !/^[0-9a-f]{64}$/.test(b.revision) || typeof b.revision!=="string") fail("Липсва потвърден избор.");
  // A stop can always be requested on a fresh snapshot, even outside hours.
  const before=await read(store);
  if (b.revision!==rev(before,config)) conflict();
  const s={...(before?.data||{})};
  if(s.datedOnly){
    if(!((k==="pause"&&v===true)||(k==="feedback"&&v===false)))fail("Спри насрочената кампания преди промяна на режима.",409);
    delete s.datedOnly;
    s.paused=true;
  } else if (k==="pause") {
    s.paused=v;
  } else if (k==="orders") {
    if(v!=="off" && (s.paused||config.pausedByEnv||!config.ready||!platform?.enabled))
      fail("Автоматичните потвърждения са спрени или линията не е готова.",409);
    if(v==="test" && !ownerPhone(config.testPhone)) fail("Липсва тестов номер.",409);
    if((s.mode||config.mode)!==v){s.mode=v;s.modeSince=now.toISOString()}
  } else if(k==="voice"){
    s.aleksandraVoiceId=ALEKSANDRA_VOICES.find(x=>x.key===v)?.id||null;
  } else if(k==="pickupDay"){
    // Edit the existing paused schedule, never enable a queue in this action.
    if(!s.paused||!s.pickupOn)conflict();
    s.pickupDay=v;
    s.pickupRefreshedAt=null;
  } else if(k==="pickup"){
    if(v!==false && (s.paused||!config.ready||!platform?.enabled||config.callRoute!=="zadarma"))
      fail("Провери връзката с куриера, телефонната линия и общата пауза.",409);
    s.pickupOn=v!==false;
    if(s.pickupOn){s.pickupDay=v;s.pickupRefreshedAt=null}
  } else if(k==="feedback"){
    if(v && (s.paused||!config.ready||config.callRoute!=="zadarma"))
      fail("Провери общата пауза и линията за обратна връзка.",409);
    if (v && s.feedbackPaused!==true) conflict();
    // Resume only work already released. Do not promote prepared or held rows.
    s.feedbackPaused=!v;
    s.feedbackOn=v;
    if(v)s.feedbackReported=false;
  }
  const r=await store.setJSON("meta/settings",s,before?{onlyIfMatch:before.etag}:{onlyIfNew:true});
  if(!r.modified)conflict();
  return {changed:true};
}
export async function deskControl(deps,b,clock=()=>new Date()) {
  if(!b||typeof b.action!=="string"||!Object.hasOwn(fields,b.action)||
      Object.keys(b).sort().join(",")!==["action",...fields[b.action]].sort().join(",")) fail("Непозната команда.");
  switch(b.action){
    case "status":{
      const entry=await read(deps.store);
      const data=await deskStatus(deps,clock());
      if((await read(deps.store))?.etag!==entry?.etag)conflict();
      const singleRelease=singleEnabled(deps.config,entry?.data,clock()) && !!deps.platform?.enabled;
      const bookpeek=await bookpeekStatus(deps,entry?.data,clock());
      return {...data,singleRelease,...(singleRelease?{singleOrderNo:singleOrderNo(deps.config)}:{}),...(bookpeek?{bookpeek}:{}),revision:rev(entry,deps.config),linked:!!deps.platform?.enabled};
    }
    case "singlePreview":case "singleConfirm":{
      const settings=await read(deps.store);
      if (!settings?.data || b.revision!==rev(settings,deps.config)) conflict();
      return singleOrder(deps,b,clock,settings);
    }
    case "bookpeekPreview":case "bookpeekConfirm":case "bookpeekStop":{
      const settings=await read(deps.store);
      if(!settings?.data||b.revision!==rev(settings,deps.config))conflict();
      return bookpeekControl(deps,b,clock,settings);
    }
    case "change":return change(deps,b,clock());
    case "learning":case "learningChange":return deskLearning(deps,b);
    case "inbox":case "inboxRead":case "inboxCopy":return deskInbox(deps,b);
    case "voicePreview":case "voiceDial":return deskDemo(deps,b,clock);
  }
}
const send=(d,status=200)=>Response.json(d,{status,headers:{"cache-control":"private,no-store"}});
export async function deskRequest(req,{env,realDeps,clock}) {
  const token=env("PLATFORM_TOKEN")||"";
  const expected=Buffer.from("Bearer "+token),actual=Buffer.from(req.headers.get("authorization")||"");
  if(token.length<32||actual.length!==expected.length||!timingSafeEqual(expected,actual))
    return send({message:"Няма достъп."},403);
  if(req.method!=="POST")return send({},405);
  if(!/^application\/json(?:;|$)/i.test(req.headers.get("content-type")||"") || Number(req.headers.get("content-length"))>2048)return send({},400);
  const raw=await req.text().catch(()=>"");
  if(!raw||raw.length>2048)return send({},400);
  let b;
  try{b=JSON.parse(raw)}catch{return send({},400)}
  try{return send({result:await deskControl(realDeps(),b,clock)})}catch(e){
    if([400,409].includes(e?.status)&&/^[А-Яа-я]/u.test(e.message)&&!/(?:\d{7}|https?:|@|[A-Za-z0-9_-]{20})/.test(e.message))
      return send({message:e.message.slice(0,240)},e.status);
    return send({message:"Няма потвърден резултат. Обнови състоянието преди следващо действие."},503);
  }
}
