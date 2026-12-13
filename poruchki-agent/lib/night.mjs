import {sofiaDay} from "./coach.mjs";
import {sofiaNow} from "./format.mjs";
import {cases,compare,saveResult} from "./training.mjs";
import {changeNight,readNight,labels,nightText} from "./night-state.mjs";

const prefix="training/bg/runs/";
const json={type:"json"};
const dayAgo=(day,i)=>new Date(Date.parse(day+"T12:00Z")-i*86400000).toISOString().slice(0,10);

// Use only issue codes, once per reviewed call, in the same task.
export async function plan(store,state,day){
  const counts=new Map();
  let total=0;
  const seen=new Set();
  const keys=(await Promise.all(Array.from({length:7},async(_,i)=>
    (await store.list({prefix:"review/"+dayAgo(day,i)+"/"})).blobs.slice(-12)))).flat();
  for(let i=0;i<keys.length;i+=12){
    const records=await Promise.all(keys.slice(i,i+12).map(x=>store.get(x.key,json)));
    for(const r of records){
      const kind=r?.kind==="order"?"confirm":r?.kind;
      if(!Object.hasOwn(labels,kind)||!r?.conversationId||seen.has(r.conversationId)||!Array.isArray(r.review?.issues))continue;
      total++;seen.add(r.conversationId);
      for(const code of new Set(r.review.issues.map(x=>x?.kind))){
        if(cases.some(c=>c.scenario===code&&c.kind===kind))counts.set(code,(counts.get(code)||0)+1);
      }
    }
  }
  const eligible=cases.filter(c=>!state.active?.[c.scenario]);
  const last=c=>state.tried?.[c.scenario]||"";
  const recent=c=>last(c)>=dayAgo(day,2);
  const hits=c=>counts.get(c.scenario)||0;
  const c=eligible.sort((a,b)=>Number(recent(a))-Number(recent(b))||hits(b)-hits(a)||last(a).localeCompare(last(b)))[0];
  return c?{scenario:c.scenario,hits:hits(c),total}:{total};
}

// One slot per phase. Each attempt is claimed before any paid work.
// A missed or failed comparison is never treated as evidence for deployment.
export async function nightTick({store,env,notify,ask,flip},now=new Date()){
  const {hour,minute}=sofiaNow(now);
  if(hour!==21||minute<30)return "outside";
  const day=sofiaDay(now),at=now.getTime(),base=prefix+day+"/";
  const state=await readNight(store);
  if(state.paused||state.last?.day===day)return "idle";
  const claim=async name=>(await store.setJSON(base+name,{at},{onlyIfNew:true})).modified;
  if(minute<35){
    if(!await claim("planning"))return "duplicate";
    const p=await plan(store,state,day);
    await store.setJSON(base+"plan",p);
    return "planned";
  }
  const p=await store.get(base+"plan",json);
  const c=cases.find(x=>x.scenario===p?.scenario);
  if(minute<50){
    const v=Math.floor((minute-35)/5);
    if(!c||state.active?.[c.scenario]||!await claim("attempt"+v))return "skip";
    const result=await compare({store,env,ask,flip,c,v,at});
    result.source="night";
    await store.setJSON(base+"score"+v,{passA:result.passA,passB:result.passB,fingerprint:result.fingerprint});
    await saveResult(store,result);
    return "tested";
  }
  if(!await claim("report"))return "duplicate";
  const scores=(await Promise.all([0,1,2].map(v=>store.get(base+"score"+v,json)))).filter(Boolean);
  const complete=scores.length===3&&new Set(scores.map(x=>x.fingerprint)).size===1;
  const a=scores.filter(x=>x.passA).length,b=scores.filter(x=>x.passB).length;
  const text=await changeNight(store,s=>{
    if(s.paused||s.last?.day>=day)return "";
    const pending=!!c&&complete&&b===3&&a<b&&!s.active?.[c.scenario];
    const reason=p?.hits?("Сигнали по темата · "+p.hits):"Профилактична проверка";
    const summary=day+" · "+(!p?"Липсва план. Няма промяна.":!c?"Всички налични уроци са активни. Няма ново предложение.":
      labels[c.kind]+" · "+c.title+"\n"+reason+" · извадка от "+p.total+" оценки за 7 дни.\n"+
      (!complete?"Непълен тест или променен сценарий. Няма предложение.":
        "Текстови проверки · текущ сценарий "+a+"/3 · с урок "+b+"/3. "+(pending?"":"Няма убедително подобрение.")));
    if(c&&complete){s.tried||={};s.tried[c.scenario]=day}
    s.last={at,day,id:day.replaceAll("-",""),summary,status:pending?"pending":"report",
      ...(pending?{kind:c.kind,scenario:c.scenario,lesson:c.lesson}:{})};
    return nightText(s)+"\n/tren · статус и активни уроци";
  });
  if(text && !(await notify(text)))return "unsent";
  return "finished";
}
