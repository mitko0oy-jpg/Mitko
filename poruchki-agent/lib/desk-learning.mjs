// Decisions on the same records the agent reads at the start of a call.
// The browser never supplies a lesson, storage key or prompt.
import {createHash} from "node:crypto";
import {MAX_LESSONS} from "./coach.mjs";
import {MAX_FB_RULES} from "./sales-coach.mjs";
import {labels,stateKey} from "./night-state.mjs";

const coach="coach/proposal", orders="coach/lessons", sales="coach/fb-rules", prefix="coach/fb-prop/";
const json={type:"json"};
const version=(...values)=>createHash("sha256").update(JSON.stringify(values)).digest("hex");
const list=x=>Array.isArray(x)?x:[];
const type=kind=>Object.hasOwn(labels,kind)?labels[kind]:"";
const date=x=>typeof x==="string" && /^\d{4}-\d{2}-\d{2}($|T)/.test(x)?x.slice(0,10):"";
const safe=(x,n=450)=>typeof x==="string" && x.trim() && x.length<=n &&
  !/[<>\u0000-\u0008\u000b-\u001f\u202a-\u202e\u2066-\u2069]|\S+@\S+\.\S+|(?:\d[ ().-]*){9,}/u.test(x)?x.trim():"";
class DeskError extends Error {
  constructor(message,status=409){super(message);this.status=status}
}
function invalid(){throw new DeskError("Невалиден избор за обучение.",400)}
function stale(){throw new DeskError("Списъкът се промени. Обнови го и провери избраното правило.")}
async function write(store,key,old,data){
  if(old && !old.etag)stale();
  const result=await store.setJSON(key,data,old?{onlyIfMatch:old.etag}:{onlyIfNew:true});
  if(!result?.modified)stale();
  return result;
}

// Claim the proposal first, so an approval and a refusal of the same lesson
// cannot both succeed. A known conflict on the list restores only our claim.
async function decide(store,key,proposal,next,activeKey,current,rule,limit){
  if(!rule)return write(store,key,proposal,next);
  const items=list(current?.data?.items);
  if(items.some(x=>x.text===rule))stale();
  if(items.length>=limit)throw new DeskError("Достигнат е лимитът от "+limit+" правила. Премахни едно активно правило и опитай отново.");
  const claim=await write(store,key,proposal,next);
  try{
    await write(store,activeKey,current,{...current?.data,items:[...items,{text:rule,at:new Date().toISOString()}]});
  }catch(error){
    if(error instanceof DeskError && claim.etag)
      await store.setJSON(key,proposal.data,{onlyIfMatch:claim.etag});
    throw error;
  }
}

async function learning(store,input){
  const read=input?.action==="learning";
  if(!input || Array.isArray(input) || Object.keys(input).sort().join()!==(read?"action":"action,id,kind,version"))invalid();
  if(!read && (input.action!=="learningChange" || !["approve","reject","remove","resume","pause"].includes(input.kind) ||
    typeof input.id!=="string" || !/^[a-z0-9-]{1,60}$/.test(input.id) ||
    typeof input.version!=="string" || !/^[a-f0-9]{64}$/.test(input.version)))invalid();

  const get=key=>store.getWithMetadata(key,json);
  const [report,lessons,rules,night]=await Promise.all([coach,orders,sales,stateKey].map(get));
  const proposals=[],active=[];
  let change;
  // Only return a projection. The CAS version ties each choice to exactly
  // what the owner saw, including the list before a positional removal.
  function offer(bucket,id,records,display,choices){
    const tag=version(id,...records.map(r=>r?.etag));
    if(!read && id===input.id){
      if(tag!==input.version || !Object.hasOwn(choices,input.kind))stale();
      change=choices[input.kind];
    }
    const row={...display,id,version:tag,choices:Object.keys(choices)};
    if(bucket)bucket.push(row);
    return row;
  }

  for(const [key,record,kind] of [[orders,lessons,"confirm"],[sales,rules,"feedback"]]){
    const items=list(record?.data?.items);
    items.forEach((item,i)=>offer(active,kind+"-active-"+i,[record],{
      label:type(kind),text:safe(item.text),day:date(item.at)
    },{remove:()=>write(store,key,record,{...record.data,items:items.filter((_,index)=>index!==i)})}));
  }

  function propose(id,record,key,activeKey,current,kind,lesson,day,update,limit){
    const text=safe(lesson.text,300);
    const canAccept=!!text && !list(current?.data?.items).some(x=>x.text===text);
    const apply=accept=>decide(store,key,record,update(accept),activeKey,current,accept?text:null,limit);
    offer(proposals,id,[record,current],{label:type(kind),text,why:safe(lesson.why),day},
      {...(canAccept?{approve:()=>apply(true)}:{}),reject:()=>apply(false)});
  }
  const digest=report?.data;
  list(digest?.lessons).forEach((lesson,i)=>{
    const n=i+1,used=list(digest.used);
    if(used.includes(n))return;
    propose("order-"+n,report,coach,orders,lessons,"confirm",lesson,date(digest.day),
      accepted=>({...digest,used:[...used,n],...(!accepted?{rejected:[...list(digest.rejected),n]}:{})}),MAX_LESSONS);
  });

  // Proposal records can include a private conversation id. Never return it.
  // Read only the target on writes, and bound concurrency on the list view.
  const salesId=/^sale-([1-9]\d{0,8})$/.exec(input.id||"");
  const keys=read?(await store.list({prefix})).blobs.map(x=>x.key)
    .filter(x=>/^\d{4,9}$/.test(x.slice(prefix.length))).sort((a,b)=>Number(b.slice(prefix.length))-Number(a.slice(prefix.length))):
    salesId?[prefix+salesId[1].padStart(4,"0")]:[];
  for(let i=0;i<keys.length;i+=12){
    const part=keys.slice(i,i+12);
    const records=await Promise.all(part.map(get));
    records.forEach((record,j)=>{
      const p=record?.data;
      if(p?.status!=="proposed" || !Number.isSafeInteger(p.no) || p.no<=0 ||
         part[j]!==prefix+String(p.no).padStart(4,"0"))return;
      propose("sale-"+p.no,record,part[j],sales,rules,"feedback",p,date(p.at),
        accepted=>({...p,status:accepted?"added":"rejected"}),MAX_FB_RULES);
    });
  }

  const s=night?.data||{},last=s.last;
  const save=data=>write(store,stateKey,night,{...s,...data});
  const valid=()=>Number.isFinite(last?.at) && Date.now()>=last.at && Date.now()-last.at<=48*3600000;
  const summary=offer(null,"schedule",[night],{enabled:!s.paused,summary:safe(last?.summary,850),
    expired:last?.status==="pending" && !valid()},
    s.paused?{resume:()=>save({paused:false})}:{pause:()=>save({paused:true})});
  const exercises=Object.entries(s.active||{});
  exercises.forEach(([scenario,item],i)=>{
    offer(active,"night-active-"+i,[night],{label:type(item.kind),text:safe(item.lesson),exercise:true},{
      remove:()=>{
        const updated={...s.active};
        delete updated[scenario];
        return save({active:updated,...(last && item.id===last.id?{last:{...last,status:"removed"}}:{})});
      }
    });
  });
  if(last?.status==="pending" && valid()){
    const {id,kind,lesson,scenario}=last;
    const accept=safe(lesson) && type(kind) && /^\d{8}$/.test(id) && /^[a-z][a-z0-9_]{0,64}$/.test(scenario) &&
      !Object.hasOwn(s.active||{},scenario);
    const decideNight=approve=>{
      if(!valid())stale();
      const state={last:{...last,status:approve?"approved":"rejected"}};
      if(approve)state.active={...s.active,[scenario]:{id,kind,lesson,scenario}};
      return save(state);
    };
    offer(proposals,"night-proposal",[night],{label:type(kind),text:safe(lesson),day:date(last.day),exercise:true},
      {...(accept?{approve:()=>decideNight(true)}:{}),reject:()=>decideNight(false)});
  }

  if(read)return {night:summary,proposals:proposals.sort((a,b)=>b.day.localeCompare(a.day)),active};
  if(!change)stale();
  await change();
  return {changed:true};
}

export async function deskLearning({store},input){
  try{return await learning(store,input)}
  catch(e){
    if(e instanceof DeskError)throw e;
    throw new DeskError("Не успях да потвърдя състоянието на обучението. Обнови списъка преди ново действие.",503);
  }
}
