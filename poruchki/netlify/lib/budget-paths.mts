// Display-only reconciliation. The managed-account cap still applies to every
// configured daily budget, including campaigns currently without a running ad.
type State = "active" | "dormant" | "unknown";
type Path = {state:State; reason:string};
type Box = Path & {id:string; name:string; level:"campaign"|"adset"; daily:number; sets:string[]};
const live:Path={state:"active",reason:"Има активна група и активна реклама."};
const dormant=(reason:string):Path=>({state:"dormant",reason});
const unknown=(reason:string):Path=>({state:"unknown",reason});
const cents=(n:number)=>Math.round(n*100);
const valid=(n:unknown):n is number=>typeof n==="number"&&n>=0&&Number.isSafeInteger(cents(n))&&Math.abs(n*100-cents(n))<0.000001;

// A stored daily limit is not a measure of delivery. In particular, pausing
// the last ad in a group need not change the status of the group itself.
function setPath(c:any,s:any,now:number):Path{
  if(!c.on)return dormant("Кампанията не е активна.");
  if(!s.on)return dormant("Групата не е активна.");
  if(s.campaign_id && s.campaign_id!==c.id)return unknown("Провери връзката на групата с кампанията.");
  const start=s.starts==null?-Infinity:Date.parse(s.starts);
  const end=s.ends==null?Infinity:Date.parse(s.ends);
  if(s.windowInvalid||!Number.isFinite(now)||!(start<end))return unknown("Провери началото и края на групата.");
  if(start>now)return dormant("Групата още не е започнала.");
  if(end<=now)return dormant("Срокът на групата е изтекъл.");
  if(!Array.isArray(s.ads))return unknown("Липсва списъкът с рекламите.");
  if(s.ads.some((a:any)=>a?.on && (!a.adset_id||a.adset_id===s.id) && (!a.campaign_id||a.campaign_id===c.id)))return live;
  if(s.ads.some((a:any)=>a?.on))return unknown("Провери към коя група принадлежат рекламите.");
  return dormant("Няма активна реклама в групата.");
}

export function budgetPaths(rep:any,now=Date.now()){
  const issues=new Set<string>(),boxes:Box[]=[],seen=new Set<string>();
  const totals={active:0,dormant:0,unknown:0};
  const add=(o:any,level:Box["level"],sets:string[],path:Path)=>{
    if(!o.on)return;
    if(!valid(o.budget)){
      issues.add("Липсва точен дневен бюджет в евро. Провери лимитите и валутата.");
      return;
    }
    if(!o.id||seen.has(o.id)){
      issues.add("Липсва или се повтаря номер на бюджет. Провери структурата в Meta.");
      return;
    }
    seen.add(o.id);
    if(!o.budget){
      issues.add("Има активна кампания или група с нулев дневен бюджет.");
      return;
    }
    if(o.lifetime>0)path=unknown("Зададени са едновременно дневен бюджет и бюджет за целия период.");
    if(path.state==="unknown")issues.add(path.reason);
    totals[path.state]+=cents(o.budget);
    boxes.push({id:o.id,name:o.name||o.id,level,daily:o.budget,sets,...path});
  };
  if(!Array.isArray(rep?.tree))issues.add("Липсва структурата на рекламния профил.");
  for(const c of Array.isArray(rep?.tree)?rep.tree:[]){
    if(!c||!Array.isArray(c.adsets)){
      issues.add("Липсват групите в поне една кампания.");
      if(c?.budget!=null)add(c,"campaign",[],unknown("Липсват групите в кампанията."));
      continue;
    }
    const sets=c.adsets.filter(Boolean);
    const cbo=c.budget!=null||c.lifetime!=null;
    if(cbo){
      if(!c.on)continue;
      // Preserve mixed and inactive children in the ID list. The budget of a
      // shared campaign cannot be divided according to today's running ads.
      const ids=sets.map((s:any)=>s.id);
      if(ids.some((id:string)=>!id)||new Set(ids).size!==ids.length)
        issues.add("Провери номерата на групите в споделената кампания.");
      if(sets.some((s:any)=>s.on&&s.budget>0))
        issues.add("Кампанията и нейна група имат отделни бюджети. Провери в Meta на кое ниво е зададен лимитът.");
      if(c.budget==null){
        issues.add("Има активна кампания с бюджет за целия период. Не е включена в дневните суми.");
        continue;
      }
      const paths:Path[]=sets.map((s:any)=>setPath(c,s,now));
      const uncertain=paths.find(p=>p.state==="unknown");
      if(uncertain)issues.add(uncertain.reason);
      const path=paths.find(p=>p.state==="active")||uncertain||
        (paths.length===1?paths[0]:dormant("Няма действаща група с активна реклама."));
      add(c,"campaign",ids,path);
    }else{
      for(const s of sets){
        if(!s.on)continue;
        if(s.budget==null&&s.lifetime!=null){
          issues.add("Има активна група с бюджет за целия период. Не е включена в дневните суми.");
          continue;
        }
        add(s,"adset",[s.id],setPath(c,s,now));
      }
    }
  }
  const known=totals.active+totals.dormant+totals.unknown;
  const reported=valid(rep?.totalBudget)?cents(rep.totalBudget):null;
  if(reported==null)issues.add("Няма потвърден общ дневен бюджет.");
  else if(reported!==known)issues.add("Има разлика между общия бюджет и видимите кампании и групи. Провери синхронизацията.");
  // A positive remainder may belong to orphaned sets. A smaller total must
  // never create fictitious room for an increase. Do not invent a Meta ID.
  const configured=Math.max(known,reported??0);
  totals.unknown+=configured-known;
  return {configured:configured/100,active:totals.active/100,dormant:totals.dormant/100,unknown:totals.unknown/100,
    issues:[...issues],boxes:boxes.sort((a,b)=>b.daily-a.daily||a.id.localeCompare(b.id))};
}
