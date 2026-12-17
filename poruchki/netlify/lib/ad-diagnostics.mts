import { inHours, type Goals } from "./ads-engine.mts";
import type { Entry } from "./entry-ads.mts";
import type { Econ } from "./profit.mts";

// The cron runs after synchronization. This is eligibility, not a promise of execution.
export function reviewTime(last:string | undefined, goals:Goals, now=Date.now()) {
  const started=Date.parse(last || "");
  const eligible=Number.isFinite(started) ? started + goals.checkEveryHours*3600000 : now;
  let at=Math.max(now,eligible);
  for(let i=0;i<26 && !inHours(goals,new Date(at));i++)
    at=Math.floor(at/3600000+1)*3600000;
  return {last:Number.isFinite(started)?last:null, next:new Date(at).toISOString(), due:at<=now};
}

export function goalBlock(e:Econ|null) {
  if(!e)return "Липсват поръчки или данни за разходите на профила.";
  if(e.invalidValues)return "Провери сумите, валутните курсове и ставките на ДДС.";
  if(e.incompleteOrders || e.missing?.length)return "Провери продуктите и себестойността в склада.";
  if(e.few || e.finished<20)return "За цел по печалба са нужни поне 20 приключили поръчки.";
  if(!(e.be>=0.5 && e.target>=0.5))return "Маржът след резерва е под 0,50 € на поръчка.";
  return "";
}

type Check = {id:string;name:string;page:string;spend:number;meta:number;clicks:number;orders:number;delivered:number;returned:number;open:number};
type State = {id:string;name:string;on:boolean;entry?:Entry;link?:string;changed?:string;reserved?:boolean};
const round=(x:number)=>Math.round(x*100)/100;

// The last 24 hours of site activity and the 30-day order cohort are independent.
// Never infer that a click was lost by subtracting totals from different sources.
export function trackingAudit(ads: State[], results:{diagnosticAds:Check[];pages:any[];all:{spend:number}}) {
  const current=new Map(ads.map(a=>[a.id,a]));
  const rows=new Map(results.diagnosticAds.map(r=>[r.id,r]));
  const totals={active:0,tagged:0,seen:0,review:0,protected:0,visits:0,checkout:0,filling:0,forms:0};
  const items=[];
  for(const id of new Set([...current.keys(),...rows.keys()])){
    const ad=current.get(id),r=rows.get(id),e=ad?.entry;
    if(!r&&!ad?.on)continue;
    const active=!!ad?.on;
    const visits=e?.visits||0, checkout=e?.checkout||0, filling=e?.filling||0, forms=e?.forms||0;
    for(const k of ["visits","checkout","filling","forms"] as const) totals[k]+=e?.[k]||0;
    if(active) {
      totals.active++;
      if(e?.tag)totals.tagged++;
      if(visits)totals.seen++;
      if(e?.hold)totals.protected++;
      else if(e?.review)totals.review++;
    }
    const gap=!!r && r.meta>r.orders;
    const issue=!ad?"history":active&&!e?.tag&&!visits?"tag":
      filling>forms?"form":gap?"orders":active&&!e?.tag?"verify":e?.review?"check":
      active&&!visits?"wait":"";
    items.push({id,name:ad?.name||r?.name,active,tag:e?.tag||"",protected:!!e?.hold,
      review:!!e?.review,reserved:!!ad?.reserved,visits,checkout,filling,forms,issue,
      page:r?.page||"Без разход или поръчки",spend:r?.spend||0,meta:r?.meta||0,orders:r?.orders||0,
      clicks:r?.clicks||0,delivered:r?.delivered||0,returned:r?.returned||0,open:r?.open||0});
  }
  const pages=results.pages.filter(p=>p.spend>0&&!p.orders);
  const spend=round(pages.reduce((s,p)=>s+p.spend,0));
  return {totals,unlinked:{spend,pages:pages.length,meta:round(pages.reduce((s,p)=>s+p.meta,0)),
    pct:results.all.spend?round(100*spend/results.all.spend):null},
    items:items.sort((a,b)=>b.spend-a.spend||b.visits-a.visits)};
}
