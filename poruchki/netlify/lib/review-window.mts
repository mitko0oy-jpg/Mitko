import type {Action} from "./ads-engine.mts";
export const dueReview=(last:string|undefined,hours:number,now:number)=>!last||!Number.isFinite(Date.parse(last))||now-Date.parse(last)>=hours*3600000;
export function reviewActions(actions:Action[],ads:any[],finance:any,stale:boolean,minimum:number){
  const money=new Map<string,any>((finance?.details||[]).map((x:any)=>[x.id,x]));
  return actions.filter(a=>{
    if(stale)return false;
    if(a.kind==="need_creatives")return true;
    const rows=ads.filter(x=>x.on&&(a.level==="campaign"?x.campaign_id===a.id:a.level==="adset"?x.adset_id===a.id:x.id===a.id));
    if(!rows.length||rows.some(x=>x.entry?.review||x.entry?.hold||x.ageH<72))return false;
    if(a.kind==="launch_draft")return false;
    if(a.kind==="budget"&&Number(a.to)>Number(a.from)){
      const active=rows.filter(x=>x.spend>0||x.orders>0);
      if(!active.length||active.some(x=>x.estimated||x.landingWeak))return false;
      const stats=active.map(x=>money.get(x.id));
      if(stats.some((v,i)=>!v||v.orders!==active[i].orders||v.stress==null||v.unknown||v.estimated))return false;
      return stats.reduce((s,v)=>s+v.orders,0)>=minimum&&stats.reduce((s,v)=>s+v.taken+v.returned,0)>=20&&stats.reduce((s,v)=>s+v.stress,0)>0;
    }
    // A configured cap can be much lower than the sum of budgets set in Meta.
    if(a.kind==="budget"&&a.reason.includes("над тавана"))return false;
    return rows.every(x=>!x.estimated&&x.entry?.tag&&(!x.orders||money.get(x.id)?.orders===x.orders));
  });
}
