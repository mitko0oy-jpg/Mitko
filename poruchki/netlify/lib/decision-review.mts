// Retrospective observations only. Never feed an observational difference to a live write.
import { incompleteCosts } from "./ad-reliability.mts";
import { q } from "./db.mts";
import { companyId } from "./tenant.mts";
import { addDays } from "./dates.mts";
import { profitIfTaken, lossIfReturned, type EconOrder } from "./profit.mts";

type Change = { id:string; day:string; kind:string; level:string; name:string; object_id:string; next_id:string;
  campaign:string; adset:string; status:string; undo_of:string|null; automatic:boolean; old:number|null; next:number|null };
type Stat = {day:string; ad_id:string; adset_id:string; campaign_id:string; spend:number; purchases?:number};
const round=(x:number)=>Math.round(x*100)/100;
const supported=["budget","swap","replace"];
const touches=(x:Change,y:Change)=>{
  const left=[x.object_id,x.next_id].filter(Boolean);
  return left.some(id=>id===y.object_id || id===y.next_id) ||
    (x.campaign && x.campaign===y.campaign && (x.level==="campaign" || y.level==="campaign")) ||
    (x.adset && x.adset===y.adset);
};
export function compareDecisions(changes:Change[], stats:Stat[], orders:EconOrder[], today:string, rate:number, fresh:boolean, aligned:boolean) {
  const sources=new Map<string,EconOrder[]>();
  for(const o of orders){
    if(o.src?.channel!=="meta" || o.src?.later || ["archived","duplicate","abandoned","canceled"].includes(o.stage)) continue;
    const id=String(o.src.ad_id||"").trim()||String(o.src.ad||"").trim();
    if(!id) continue;
    if(!sources.has(id)) sources.set(id,[]);
    sources.get(id)!.push(o);
  }
  function windowFor(c:Change,from:string,to:string,after:boolean){
    const rows=stats.filter(s=>s.day>=from && s.day<=to && (c.level==="campaign"?s.campaign_id===c.object_id:
      c.level==="adset"?s.adset_id===c.object_id:s.ad_id===(after?c.next_id:c.object_id)));
    const spend=rows.reduce((sum,s)=>sum+s.spend,0)/rate;
    const counts=new Map<string,number>();
    for(const s of rows)counts.set(s.ad_id,(counts.get(s.ad_id)||0)+(s.purchases||0));
    let partial=false;
    const linked=[...counts].flatMap(([id,meta])=>{
      const found=(sources.get(id)||[]).filter(o=>o.day>=from&&o.day<=to);
      if(found.length<meta)partial=true;
      return found;
    });
    const taken=linked.filter(o=>o.stage==="delivered"), returned=linked.filter(o=>o.stage==="returned");
    const done=taken.length+returned.length;
    const costs=!linked.some(incompleteCosts);
    const value=taken.reduce((sum,o)=>sum+profitIfTaken(o),0)-returned.reduce((sum,o)=>sum+lossIfReturned(o),0);
    const comparable=aligned&&fresh&&!partial&&Number.isFinite(spend)&&spend>0;
    return {from,to,partial,spend:round(spend),orders:linked.length,taken:taken.length,returned:returned.length,
      open:linked.length-done,estimated:linked.some(o=>o.courierGuess),
      perTaken:taken.length && comparable?round(spend/taken.length):null,
      margin:costs && done && comparable?round(value-spend):null};
  }
  const eligible=changes.filter(c=>supported.includes(c.kind) && !c.undo_of && c.status==="done" && c.day>=addDays(today,-28) && c.day<=today);
  return eligible.slice(0,30).map(c=>{
    const checks=[3,7,14].map(days=>{
      const from=addDays(c.day,-days), to=addDays(c.day,days);
      if(to>=today) return {days,reason:"Изчаквам пълни дни",due:addDays(to,1)};
      if(c.kind!=="budget" && !c.next_id) return {days,reason:"Липсва номер на новата реклама"};
      const before=windowFor(c,from,addDays(c.day,-1),false);
      const after=windowFor(c,addDays(c.day,1),to,true);
      const conflict=changes.some(x=>x.id!==c.id && x.day>=from && x.day<=to && touches(c,x));
      const reason=!aligned?"Провери часовата зона":!fresh?"Изчаквам актуална статистика":conflict?"Има и друга промяна":
        !before.spend || !after.spend?"Липсва разход за сравнение":
        before.partial || after.partial?"Непълно проследяване в периода":
        !before.orders || !after.orders?"Липсват свързани поръчки":
        addDays(to,12)>today?"Предварително · изчаквам връщания":
        before.open || after.open?"Има неприключили пратки":
        Math.min(before.orders,after.orders)<5?"Под 5 поръчки в период":
        before.estimated || after.estimated?"Прогнозен куриер":
        before.margin==null || after.margin==null?"Провери себестойността":"";
      const delta=!reason && before.margin!=null && after.margin!=null ? round(after.margin-before.margin):null;
      return {days,before,after,reason,delta};
    });
    return {day:c.day,kind:c.kind,name:c.name,automatic:c.automatic,old:c.old,next:c.next,checks};
  });
}

export async function reviewHistory(account:string,today:string,orders:EconOrder[],rate:number,fresh:boolean){
  const args=[companyId(),account,addDays(today,-42),today];
  const changes=await q<Change & {aligned:boolean}>(`
    SELECT a.id::text, ((coalesce(a.decided_at,a.created_at) AT TIME ZONE 'Europe/Sofia')::date)::text AS day,
      a.kind,a.level,a.object_name AS name,a.object_id,a.after->>'ad_id' AS next_id,
      CASE WHEN a.level='campaign' THEN a.object_id ELSE o.campaign_id END AS campaign,
      CASE WHEN a.level='adset' THEN a.object_id ELSE o.adset_id END AS adset,
      a.status,a.undo_of,a.by='auto' AS automatic,m.timezone='Europe/Sofia' AS aligned,
      CASE WHEN a.kind='budget' THEN (a.before->>'eur')::float END AS old,
      CASE WHEN a.kind='budget' THEN (a.after->>'eur')::float END AS next
    FROM ads_actions a JOIN meta_accounts m ON m.company_id=a.company_id AND m.id=a.account_id
    LEFT JOIN meta_objects o ON o.company_id=a.company_id AND o.account_id=a.account_id AND o.id=a.object_id
    WHERE a.company_id=$1 AND a.account_id=$2 AND a.status IN ('done','undone')
      AND a.kind IN ('pause','activate','budget','swap','replace','launch_draft')
      AND (coalesce(a.decided_at,a.created_at) AT TIME ZONE 'Europe/Sofia')::date BETWEEN $3::date AND $4::date
    ORDER BY coalesce(a.decided_at,a.created_at) DESC,a.id DESC`,args);
  if(!changes.length) return [];
  const stats=await q<Stat>(`SELECT day::text,ad_id,adset_id,campaign_id,spend::float,purchases::float FROM meta_stats
    WHERE company_id=$1 AND account_id=$2 AND day >= $3::date AND day < $4::date AND (spend>0 OR purchases>0)`,args);
  return compareDecisions(changes,stats,orders,today,rate,fresh,changes[0].aligned);
}
