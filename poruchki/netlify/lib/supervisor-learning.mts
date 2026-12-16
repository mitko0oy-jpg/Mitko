import {q,getSetting,tx} from "./db.mts";
import {companyId,cKey} from "./tenant.mts";
import {criticalIssues,issueNames} from "./call-supervisor.mts";

// Rebuild from current reviews so corrected or removed reviews cannot leave stale rules.
export function deriveLessons(rows:any[]){
  const groups=new Map<string,any>();
  for(const row of rows){
    const key=JSON.stringify([row.persona,row.kind]);
    if(!groups.has(key))groups.set(key,{persona:row.persona,kind:row.kind,now:0,before:0,issues:new Map()});
    const group=groups.get(key),period=row.recent?"now":"before";
    group[period]++;
    const seen=new Set();
    for(const i of Array.isArray(row.issues)?row.issues:[]){
      if(!i||!Object.hasOwn(issueNames,i.kind)||seen.has(i.kind))continue;
      seen.add(i.kind);
      if(!group.issues.has(i.kind))group.issues.set(i.kind,{code:i.kind,now:0,before:0});
      const issue=group.issues.get(i.kind);
      issue[period]++;
      if(!issue.fix && i.fix && row.recent){
        issue.fix=String(i.fix).replace(/\S+@\S+|\+?\d(?:[ ().-]*\d){7,}/g,"[…] ").slice(0,250);
        issue.example=Number(row.id);
      }
    }
  }
  const lessons=[];
  for(const g of groups.values())for(const issue of g.issues.values()){
    const reliable=g.now>=30 && g.before>=30;
    const change=reliable?Math.round((issue.now/g.now-issue.before/g.before)*1000)/10:null;
    const priority=issue.now>0&&criticalIssues.includes(issue.code)?3:issue.now>=2?2:issue.now?1:0;
    lessons.push({agent:g.persona,task:g.kind,code:issue.code,problem:issueNames[issue.code],reviewed:g.now,previousReviewed:g.before,
      occurrences:issue.now,previousOccurrences:issue.before,changePercentagePoints:change,priority,
      example:issue.example,proposedCorrection:issue.fix});
  }
  return lessons.sort((a,b)=>b.priority-a.priority||b.occurrences-a.occurrences||b.previousOccurrences-a.previousOccurrences).slice(0,16);
}
export async function learning(shop:string){
  const rows=await q(`SELECT c.id,c.persona,c.kind,c.review->'issues' AS issues,
    c.started_at>=now()-interval '14 days' AS recent
    FROM calls c WHERE c.company_id=$1 AND c.kind<>'test' AND c.talked AND c.review IS NOT NULL
    AND ($2='' OR c.shop=$2) AND c.started_at>=now()-interval '28 days' AND c.started_at<=now()
    ORDER BY c.started_at DESC LIMIT 10001`,[companyId(),shop]);
  if(rows.length>10000)return {limited:true};
  return {reviewed28:rows.length,lessons:deriveLessons(rows)};
}

// Follow each recommendation against calls made after it was first observed.
// Trends are observations only: suggestions are never deployed to the phone agent.
const journalKey=()=>cKey("supervisor-coaching-v1");
const dateKey=(now:Date)=>new Intl.DateTimeFormat("sv-SE",{timeZone:"Europe/Sofia"}).format(now);
const drills:Record<string,string>={
  privacy:"Първо провери дали говориш с правилния човек. Не разкривай данни на трето лице.",
  unconfirmed:"Обобщи условията и изчакай изрично съгласие преди потвърждение.",
  unwanted_callback:"Не предлагай повторен контакт без ясна уговорка.",
  health_claim:"Остани в рамките на проверената продуктова информация, без обещания за лечение.",
  wrong_fact:"Свери факта с актуалната оферта преди да отговориш.",
  pushy:"При отказ приеми решението и приключи учтиво.",
  missed_step:"Упражни пропуснатата стъпка от сценария.",
  misunderstood:"Повтори с твои думи какво разбираш и поискай уточнение.",
  repetition:"Не задавай въпрос, на който клиентът вече е отговорил.",
  robotic:"Използвай кратка реплика, свързана с последните думи на клиента.",
  too_long:"Раздели дългата реплика и изчакай отговор след първия въпрос.",
  english:"Използвай разбираеми думи на езика на клиента."
};
const signature=(x:any)=>JSON.stringify([x.agent,x.task,x.code]);
export function revise(previous:any[],recent:any[],snapshot:any,now:Date){
  const kept=previous.filter(x=>Date.parse(x.start)>now.getTime()-56*86400000);
  for(const x of kept){
    const end=Math.min(now.getTime(),Date.parse(x.start)+14*86400000);
    const sample=recent.filter(r=>r.persona===x.agent&&r.kind===x.task&&
      new Date(r.started_at).getTime()>Date.parse(x.start)&&new Date(r.started_at).getTime()<=end);
    x.after=sample.length;
    x.errors=sample.filter(r=>Array.isArray(r.issues)&&r.issues.some((i:any)=>i?.kind===x.code)).length;
    x.closed=now.getTime()>=Date.parse(x.start)+14*86400000;
    x.delta=x.after>=30&&x.reviewed>=30?Math.round((x.errors/x.after-x.occurrences/x.reviewed)*1000)/10:null;
    x.status=x.delta===null?"Недостатъчно оценки":x.delta<0?"По-рядко":x.delta>0?"По-често":"Без промяна";
  }
  const fresh=[];
  for(const x of snapshot.lessons||[]){
    if(!x.occurrences||x.priority<2||kept.some(y=>!y.closed&&signature(y)===signature(x)))continue;
    const old=kept.find(y=>signature(y)===signature(x));
    const proposed=x.proposedCorrection||drills[x.code]||"Провери оценката и упражни случая с кратък отговор.";
    const correction=old?.delta!=null&&old.delta<0?old.correction:
      old?.delta!=null&&old.delta>=0&&old.correction===proposed?
      "Смени упражнението. Разиграй две възражения и провери реакцията. "+(drills[x.code]||proposed):proposed;
    fresh.push({start:now.toISOString(),agent:x.agent,task:x.task,problem:x.problem,code:x.code,correction,
      reviewed:x.reviewed,occurrences:x.occurrences,example:x.example,after:0,errors:0,delta:null,status:"Очаква нови оценки",closed:false});
    if(fresh.length===5)break;
  }
  return [...fresh,...kept].slice(0,80);
}
export async function journal(nightly=false){
  const now=new Date(),day=dateKey(now),key=journalKey();
  const prior=await getSetting(key);
  if(prior?.day===day&&(!nightly||prior.nightly))return prior;
  const [snapshot,recent]=await Promise.all([learning(""),q(`SELECT persona,kind,started_at,review->'issues' AS issues
    FROM calls WHERE company_id=$1 AND kind<>'test' AND talked AND review IS NOT NULL AND started_at>now()-interval '57 days'
    ORDER BY started_at DESC LIMIT 30001`,[companyId()])]);
  if(snapshot.limited||recent.length>30000)return {...prior,limited:true};
  return tx(async db=>{
    await db("INSERT INTO settings (key,value) VALUES ($1,'{}') ON CONFLICT DO NOTHING",[key]);
    const [row]=await db("SELECT value FROM settings WHERE key=$1 FOR UPDATE",[key]);
    const current=row.value;
    if(current.day===day&&(!nightly||current.nightly))return current;
    const data={day,nightly,at:now.toISOString(),total:snapshot.reviewed28,
      entries:revise(current.entries||[],recent,snapshot,now)};
    await db("UPDATE settings SET value=$2,updated_at=now() WHERE key=$1",[key,JSON.stringify(data)]);
    return data;
  });
}
