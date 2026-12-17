import {randomUUID,createHash} from "node:crypto";
import {getSetting,q,tx} from "./db.mts";
import {cKey,companyId} from "./tenant.mts";
import {agentReady} from "./calls.mts";
import {bad,env,HttpError} from "./http.mts";
import {addDays,sofiaDay} from "./dates.mts";
import {screenForDial} from "./phone-check.mts";
const taskKey=(user:number)=>cKey("supervisor-work:"+user);
const phoneHash=(n:string)=>createHash("sha256").update(companyId()+":"+n).digest("hex");
export const today=()=>new Intl.DateTimeFormat("sv-SE",{timeZone:"Europe/Sofia"}).format(new Date());
function validate(p:any){
  const dated=p.scheduledDay!==undefined;
  if(dated && (p.shop!=="bg" || p.labels!==undefined || p.scheduledDay!==addDays(today(),1)))
    throw bad("day","Планирането е само за утре за BeeVenom BG. Обнови списъка.");
  if(p.labels!==undefined && (!Array.isArray(p.labels)||!p.labels.length||p.labels.length!==p.count||
    p.labels.some((x:any)=>typeof x!=="string"||!/^\d{1,12}$/.test(x))||new Set(p.labels).size!==p.labels.length))
    throw bad("labels","Въведи до 20 различни номера на поръчки.");
  const valid=(v:string)=>typeof v==="string"&&/^20\d\d-\d\d-\d\d$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;
  if(!valid(p.from)||!valid(p.to)||p.from>p.to||Date.parse(p.to)-Date.parse(p.from)>366*86400000||
    !Number.isInteger(p.count)||p.count<1||p.count>(dated?100:20)||typeof p.shop!=="string"||p.shop.length>40)
    throw bad("range",dated?"Посочи до 100 души и период до една година.":"Посочи до 20 души и период до една година.");
}
async function candidates(p:any,preflightPhone?:string){
  validate(p);
  const dated=p.scheduledDay!==undefined || preflightPhone!==undefined;
  return q(`WITH all_orders AS (
    SELECT o.id,o.ordered_at,o.shop,o.order_no::text AS label,o.stage,o.mw_status,o.customer_name,o.note,
      o.country, o.canceled_at, o.cb_status, o.archived_at, s.active,
      regexp_replace(o.phone,'[^0-9]','','g') AS digits,right(regexp_replace(o.phone,'[^0-9]','','g'),9) AS k,
      o.items::text AS products,s.label AS store,s.region,o.delivered_at
    FROM orders o JOIN shops s ON s.id=o.shop WHERE s.company_id=$1 AND o.stage NOT IN ('duplicate','abandoned')
      AND ($6::text IS NULL OR right(regexp_replace(o.phone,'[^0-9]','','g'),9)=$6)
  ), people AS (
    SELECT k,count(DISTINCT lower(trim(customer_name))) AS identities,
      count(*) FILTER(WHERE stage='delivered') AS delivered,
      bool_or(stage IN ('returned','canceled','cancelled','new','sent','office') OR
        ($5 AND (stage IN ('shipped','prepared','at_office') OR coalesce(note,'') ~* '(не (ми )?(звън|звъни|зван|прозвън|се обаж|позвън|обажд|търс)|спри обаж|без обаж|отписан)')) OR
        coalesce(note,'') ~* '(не зв[ъa]н|не търс|отказ|не желае|не иска|не се обаж|алерги|оплакван|реакци|do.not.call)') AS risk,
      max(ordered_at) AS latest FROM all_orders GROUP BY k
  ), contact AS (
    SELECT phone_key AS k,bool_or($5 OR kind='feedback' OR outcome IN ('do_not_call','complaint','side_effect','unhappy','needs_human','later','wrong_number')
       OR flags->>'do_not_call'='true' OR flags->>'complaint'='true' OR flags->>'side_effect'='true' OR flags->>'health'='true'
       OR flags->>'needs_human'='true' OR flags->>'callback_due' IS NOT NULL OR started_at>now()-interval '14 days') AS blocked
    FROM calls WHERE company_id=$1 AND kind<>'test' GROUP BY phone_key
  )
  SELECT a.id,a.label,a.shop,a.region,a.country,a.store,a.ordered_at AS at,a.k AS phone,a.stage,a.products,a.customer_name AS name,
    p.delivered,p.identities,p.risk,p.latest=a.ordered_at AS latest,c.blocked,
    (a.region='bg' AND a.digits ~ '^(00359|359|0)?8[0-9]{8}$' AND a.label ~ '^[0-9]{1,12}$') AS valid,
    (a.stage='delivered' AND coalesce(a.mw_status,'') NOT IN ('returned','cancelled')
       AND coalesce(a.delivered_at,a.ordered_at)<now()-interval '14 days') AS mature
    FROM all_orders a JOIN people p ON p.k=a.k LEFT JOIN contact c ON c.k=a.k
    WHERE a.ordered_at >= $2::date::timestamp AT TIME ZONE 'Europe/Sofia'
      AND a.ordered_at < ($3::date+1)::timestamp AT TIME ZONE 'Europe/Sofia' AND ($4='' OR a.shop=$4)
      AND (NOT $5 OR (a.active AND a.archived_at IS NULL AND a.canceled_at IS NULL
        AND a.cb_status NOT IN ('canceled','abandoned','archived')
        AND upper(trim(a.country)) IN ('','BG','BGR','BULGARIA','БЪЛГАРИЯ')
        AND NOT EXISTS (SELECT 1 FROM optouts x WHERE x.company_id=$1 AND x.contact=a.k)
        AND NOT EXISTS (SELECT 1 FROM calls c WHERE c.company_id=$1 AND c.order_id=a.id AND c.kind<>'test')
        AND NOT EXISTS (SELECT 1 FROM order_events e JOIN all_orders prev ON prev.id=e.order_id
          WHERE prev.k=a.k AND e.kind='call' AND e.info->>'outcome'='do_not_call')))
    ORDER BY p.delivered DESC,a.ordered_at DESC,a.id DESC LIMIT 10001`,[companyId(),p.from,p.to,p.shop,dated,preflightPhone||null]);
}
export function eligible(rows:any[]){
  const seen=new Set(),numbers=new Set();
  return rows.filter(r=>{
    if(!r.valid||!r.mature||!r.latest||r.risk||r.blocked||Number(r.identities)!==1||!r.name?.trim()||
      !/(гел|gel|пчелна отрова|bee.?venom)/i.test(r.products)||/(за вени|веноз|спрей|крем|карт[аи]|учебн)/i.test(r.products)||
      seen.has(r.phone)||numbers.has(r.label))return false;
    seen.add(r.phone);numbers.add(r.label);return true;
  });
}
// Product URLs and bonus items can contain the shop name. Require a real gel item.
function datedPool(rows:any[]){
  return eligible(rows.filter(r=>{
    if(r.shop!=="bg")return false;
    const items=JSON.parse(r.products);
    return Array.isArray(items) && items.some(i=>i && !i.digital &&
      // ConvertBuilder calls the five-tube gel (gel-3p2) by its package title.
      (/^Пчелна отрова Пакет 3\s*\+\s*2 бр\.?$/iu.test(String(i.name||"").trim()) ||
        (/(?:гел|gel)/iu.test(i.name) && /(?:bee.?venom|пчелна отрова|стави)/iu.test(i.name))) &&
      !/(?:за вени|веноз|vein|spray|cream|patch|пластир|лепенк|подарък)/iu.test(i.name));
  }));
}

// Called only by the authenticated agent immediately before a single attempt.
export async function feedbackEligible(b:any){
  if(!Number.isSafeInteger(b?.orderId)||b.orderId<1||typeof b.label!=="string"||!/^\d{1,12}$/.test(b.label)||
     typeof b.phone!=="string"||!/^8\d{8}$/.test(b.phone)||typeof b.at!=="string"||!Number.isFinite(Date.parse(b.at)))
    return false;
  const day=sofiaDay(Date.parse(b.at));
  const rows=await candidates({shop:"bg",from:day,to:day,count:1},b.phone);
  const match=datedPool(rows).find(r=>Number(r.id)===b.orderId && r.label===b.label && r.phone===b.phone &&
    Date.parse(b.at)===new Date(r.at).getTime());
  if(!match)return false;
  const [check]=await screenForDial([match],true);
  return !check.hold;
}

async function remote(op:string,batch:string,rows:any[],offer="standard",pilot=false,day?:string){
  if(!agentReady())throw bad("agent","Липсва връзка с телефонния агент.");
  const url=(env("AGENT_URL")||"https://mitko-obazhdania.netlify.app").replace(/\/$/,"");
  const input=day?{
    op,batch,day,offer:"gel3",approved:op==="schedule",
    rows:rows.map(({label,id,phone,at})=>op==="schedule"?{label,orderId:Number(id),phone,at:new Date(at).toISOString()}:{label})
  }:{op,batch,offer,pilot,manual:pilot,approved:op==="launch",rows:rows.map(({label,phone,at})=>({label,phone,at}))};
  const res=await fetch(url+"/api/supervisor-feedback",{method:"POST",redirect:"error",headers:{authorization:"Bearer "+env("AGENT_TOKEN"),"content-type":"application/json"},
    body:JSON.stringify(input),signal:AbortSignal.timeout(24000)}).catch(()=>null);
  if(res?.status===409)throw bad("paused","Провери паузата и офертата на телефонния агент.");
  const result=await res?.json().catch(()=>null);
  if(!res?.ok||!Array.isArray(result?.results)||result.results.length!==rows.length||
     rows.some(r=>!result.results.some((x:any)=>x?.label===r.label && typeof x.status==="string")))
    throw new HttpError(503,"agent","Няма потвърден отговор от телефонния агент. Провери статуса преди нов опит.");
  return result;
}
const expose=(t:any)=>({...t,rows:t.rows.map(({hash,...r}:any)=>r)});
async function remember(user:number,job:any,claim=false){
  const key=taskKey(user);
  await tx(async db=>{
    await db("INSERT INTO settings (key,value) VALUES ($1,'[]') ON CONFLICT DO NOTHING",[key]);
    const [row]=await db("SELECT value FROM settings WHERE key=$1 FOR UPDATE",[key]);
    if(claim){
      const current=row.value.find((t:any)=>t.id===job.id);
      if(!current || current.sent || !current.verified || current.scheduledDay!==job.scheduledDay)
        throw bad("sent","Не повтаряй заявката. Обнови статуса на списъка.");
    }
    const jobs=[job,...row.value.filter((t:any)=>t.id!==job.id)].slice(0,30);
    await db("UPDATE settings SET value=$2,updated_at=now() WHERE key=$1",[key,JSON.stringify(jobs)]);
  });
}
export function selectFeedback(rows:any[],labels?:string[]){
  if(!labels)return eligible(rows);
  // A number shared by two shops is ambiguous. Never substitute another order.
  const selected=labels.flatMap(label=>{
    const candidates=rows.filter(r=>r.label===label);
    return candidates.length===1 ? candidates : [];
  });
  return eligible(selected);
}
export async function planFeedback(user:number,p:any){
  const rows=await candidates(p);
  if(rows.length>10000)throw bad("volume","Над 10 000 поръчки. Избери по-кратък период.");
  const dated=p.scheduledDay!==undefined;
  const pool=dated?datedPool(rows):selectFeedback(rows,p.labels),id=randomUUID(),selected:any[]=[];
  let verified=true;
  const width=dated?Math.ceil(p.count/20):1;
  for(let i=0;i<Math.min(pool.length,dated?200:60)&&selected.length<p.count;i+=width*20){
    const groups=Array.from({length:width},(_,n)=>pool.slice(i+n*20,i+(n+1)*20)).filter(g=>g.length);
    const checks=await Promise.all(groups.map(group=>remote("check",id,group).catch(()=>null)));
    for(const [index,group] of groups.entries()){
      if(selected.length>=p.count)break;
      const check=checks[index];
      if(!check)verified=false;
      for(const row of group){
        if(selected.length>=p.count)break;
        const status=check?.results.find((r:any)=>r.label===row.label)?.status||"unverified";
        if(dated && status!=="clear")continue;
        if(status!=="clear"&&status!=="unverified")continue;
        selected.push({ref:"o"+row.id,label:row.label,shop:row.shop,at:row.at,store:row.store,
          last:row.phone.slice(-3),hash:phoneHash(row.phone),delivered:Number(row.delivered),status});
      }
    }
    if(!verified)break;
  }
  const task={id,...(p.labels?{labels:p.labels}:{}),...(dated?{scheduledDay:p.scheduledDay,offer:"gel3"}:{}),
    at:new Date().toISOString(),from:p.from,to:p.to,count:p.count,shop:p.shop,rows:selected,verified:verified&&(!dated||selected.length>0),
    examined:rows.length,delivered:rows.filter(r=>r.stage==="delivered").length,eligible:pool.length};
  await remember(user,task);
  return {task:expose(task),answer:"Подбрах "+selected.length+" от поисканите "+p.count+" клиенти за обратна връзка за гела. Период по дата на поръчката "+p.from+" – "+p.to+". Проверих "+rows.length+" поръчки, от които "+task.delivered+" доставени. "+
    (selected.length?"Дадох предимство на хора с повече получени поръчки. Изключих повтарящи се номера, скорошни разговори и отбелязани откази. ":"Няма достатъчно подходящи записи. Не съм сменял периода. ")+
    (verified?"":"Не успях да сверя списъка с телефонния агент. Стартът е блокиран. ")+"Няма започнати обаждания."};
}
async function datedWork(user:number,t:any,b:any){
  const launch=b.action==="launch";
  if(launch){
    if(b.scheduledDay!==t.scheduledDay || b.offer!=="gel3" || b.pilot!==false || t.offer!=="gel3" ||
       t.rows.length>t.count || t.rows.some((r:any)=>r.status!=="clear"||r.shop!=="bg"))
      throw bad("schedule","Провери датата, магазина и офертата. Няма нов старт.");
    const pool=datedPool(await candidates(t));
    const rows=t.rows.map((r:any)=>pool.find((o:any)=>"o"+o.id===r.ref && o.label===r.label &&
      phoneHash(o.phone)===r.hash && new Date(o.at).toISOString()===r.at));
    if(rows.some((r:any)=>!r))throw bad("changed","Данните са променени. Подготви нов списък.");
    // Reserve the one submission before contacting the agent. A transport timeout
    // must leave a stoppable job and must never turn into a second launch.
    t.approvedAt=new Date().toISOString();
    t.sent=true;
    t.uncertain=true;
    for(const r of t.rows)r.status="unknown";
    await remember(user,t,true);
    const result=await remote("schedule",t.id,rows,"gel3",false,t.scheduledDay);
    if(result.results.some((x:any)=>x.status!=="waiting"))
      throw bad("schedule","Непотвърден подбор. Обнови статуса преди следващо действие.");
    for(const r of t.rows)r.status="waiting";
  }else{
    if(!t.sent)return {task:expose(t)};
    const result=await remote(b.action==="stop"?"dayStop":"dayStatus",t.id,t.rows,"gel3",false,t.scheduledDay);
    for(const r of t.rows)r.status=result.results.find((x:any)=>x.label===r.label).status;
  }
  t.uncertain=t.rows.some((r:any)=>["missing","unknown","error"].includes(r.status));
  await remember(user,t);
  return {task:expose(t)};
}
export async function work(user:number,b:any){
  const list:any[]=await getSetting(taskKey(user))||[];
  if(b.action==="jobs")return {jobs:list.map(expose)};
  if(b.action==="prepare")return planFeedback(user,{from:b.from,to:b.to,shop:b.shop,count:b.count,labels:b.labels,scheduledDay:b.scheduledDay});
  const t=list.find(t=>t.id===b.batch);
  if(!t||!t.rows.length)throw bad("job","Липсва списък.");
  const op=b.action;
  if(!["launch","stop","status"].includes(op))throw bad("job","Невалидна задача.");
  if(op==="launch"&&(b.approved!==true||!t.verified||Date.now()-Date.parse(t.at)>86400000||t.sent))throw bad("approve","Подготви актуален списък преди старт.");
  if(t.scheduledDay)return datedWork(user,t,b);
  if(b.scheduledDay!==undefined)throw bad("day","Този списък няма насрочена дата.");
  const records=op==="launch"?await candidates(t):[];
  const pilot=op==="launch"&&b.pilot===true;
  if(pilot&&b.offer!=="gel3")throw bad("offer","Избери само 3 гела за 15,90 €.");
  const pool=op==="launch"?selectFeedback(records,t.labels):[];
  const rows=op!=="launch"?t.rows.map(({label}:any)=>({label})):(pilot?t.rows.slice(0,1):t.rows).map((r:any)=>pool.find((o:any)=>"o"+o.id===r.ref&&o.label===r.label&&phoneHash(o.phone)===r.hash));
  if(rows.some((r:any)=>!r))throw bad("changed","Данните са променени. Подготви нов списък.");
  if(op==="launch"&&b.offer==="gel3"){
    const check=await remote("check",t.id,rows,"gel3",pilot);
    if(pilot&&(!check.manualReady||check.paused||!check.hours))throw bad("not_ready","Провери режима, общата пауза и часовете за обаждания.");
    if(check.results.some((x:any)=>x.status==="source"))throw bad("source","Не е потвърдена доставката в Middleware или липсват данни в ConvertBuilder.");
    if((pilot&&!check.pilotReady)||!check.singleReady||check.results.some((r:any)=>r.status!=="clear"))throw bad("offer","Няма потвърждение за единичната оферта или списъкът се е променил. Няма нов старт.");
    t.offer="gel3";
  }
  if(op==="launch"&&t.labels&&t.rows.some((r:any)=>!t.labels.includes(r.label)))throw bad("job","Обнови избора на поръчки.");
  if(op==="launch"&&(await screenForDial(rows,true)).some(check=>check.hold))
    throw bad("phone_check","Има задържан телефонен номер. Провери статуса на номерата в поръчките преди старт.");
  const result=await remote(op,t.id,rows,t.offer,pilot);
  if(pilot)t.pilot=true;
  t.pilotReady=!!result.pilotReady;
  t.manualReady=!!result.manualReady;t.paused=!!result.paused;t.feedbackPaused=!!result.feedbackPaused;t.hours=result.hours;
  if(pilot&&["busy","paused","source","excluded","changed"].includes(result.results[0]?.status))throw bad("skipped","Няма стартирано обаждане. Статус "+result.results[0].status);
  t.singleReady=!!result.singleReady;
  for(const row of t.rows)row.status=result.results.find((x:any)=>x.label===row.label)?.status||"unknown";
  if(t.pilot)for(const r of t.rows.slice(1))if(r.status==="unknown"||r.status==="missing")r.status="held";
  t.enabled=result.enabled;
  if(op==="launch"||op==="stop"||t.rows.some((r:any)=>["calling","done","waiting","no_answer"].includes(r.status)))t.sent=true;
  if(!t.sent)for(const row of t.rows)if(row.status==="missing")row.status="clear";
  await remember(user,t);
  return {task:expose(t)};
}

export async function priorities(shop:string){
  const [confirm,callbacks,parcels]=await Promise.all([
    q(`SELECT o.id,o.order_no,o.shop,o.ordered_at,o.call->>'state' AS state,count(*) OVER() AS total
       FROM orders o JOIN shops s ON s.id=o.shop WHERE s.company_id=$1 AND s.region='bg' AND ($2='' OR o.shop=$2)
       AND o.confirmed_at IS NULL AND o.archived_at IS NULL AND o.tracking_no IS NULL AND o.stage='new' AND o.phone<>''
       AND o.source NOT IN ('phone','middleware') ORDER BY o.ordered_at DESC LIMIT 20`,[companyId(),shop]),
    q(`SELECT c.id,c.kind,c.persona,c.flags->>'callback_due' AS due,c.outcome FROM calls c
       WHERE c.company_id=$1 AND ($2='' OR c.shop=$2) AND c.kind<>'test' AND c.handled_at IS NULL
       AND c.flags->>'callback_due' IS NOT NULL AND c.outcome IS DISTINCT FROM 'do_not_call'
       AND NOT EXISTS(SELECT 1 FROM calls x WHERE x.company_id=c.company_id AND x.phone_key=c.phone_key AND x.kind<>'test' AND
         (x.started_at>c.started_at OR x.outcome='do_not_call' OR x.flags->>'do_not_call'='true' OR x.flags->>'side_effect'='true'))
       ORDER BY c.flags->>'callback_due' LIMIT 20`,[companyId(),shop]),
    q(`SELECT o.id,o.order_no,o.shop,o.office_since,count(*) OVER() AS total FROM orders o JOIN shops s ON s.id=o.shop
       WHERE s.company_id=$1 AND s.region='bg' AND ($2='' OR o.shop=$2) AND o.parcel_status='at_office' AND o.office_since<now()-interval '5 days'
       AND o.archived_at IS NULL ORDER BY o.office_since LIMIT 20`,[companyId(),shop])]);
  return {confirm,callbacks,parcels};
}
