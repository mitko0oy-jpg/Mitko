import type {Action} from "./ads-engine.mts";
export const dueReview=(last:string|undefined,hours:number,now:number)=>!last||!Number.isFinite(Date.parse(last))||now-Date.parse(last)>=hours*3600000;
export type BlockedAction={name:string;kind:string;reason:string};
// Explain the very same checks that limit the proposal queue. A blocked
// recommendation has no action key or approval endpoint.
export function reviewActions(actions:Action[],ads:any[],finance:any,stale:boolean,minimum:number,blocked:BlockedAction[]=[]){
  const money=new Map<string,any>((finance?.details||[]).map((x:any)=>[x.id,x]));
  return actions.filter(a=>{
    const stop=(reason:string)=>{blocked.push({name:a.name,kind:a.kind,reason});return false};
    if(stale)return stop("Изчаква се синхронизация на данните.");
    if(a.kind==="need_creatives")return true;
    const rows=ads.filter(x=>x.on&&(a.level==="campaign"?x.campaign_id===a.id:a.level==="adset"?x.adset_id===a.id:x.id===a.id));
    if(!rows.length)return stop("Няма активна реклама в тази група.");
    if(rows.some(x=>x.entry?.hold))return stop("Има защитена реклама. Провери ролята ѝ в пътя на клиента.");
    if(rows.some(x=>x.entry?.review))return stop("Номерът на рекламата изисква проверка.");
    if(rows.some(x=>x.ageH<72))return stop("Има реклама, която още няма 72 часа.");
    if(a.kind==="launch_draft")return stop("Прегледай черновата ръчно.");
    if(a.kind==="budget"&&Number(a.to)>Number(a.from)){
      const active=rows.filter(x=>x.spend>0||x.orders>0);
      if(!active.length)return stop("Липсват разход и поръчки за оценка.");
      if(active.some(x=>x.landingWeak))return stop("Провери какво се случва на страницата след клика.");
      if(active.some(x=>x.estimated))return stop("Част от поръчките са прогнозни.");
      const stats=active.map(x=>money.get(x.id));
      if(stats.some((v,i)=>!v||v.partial||v.orders!==active[i].orders))return stop("Провери връзката с поръчките в магазина.");
      if(stats.some(v=>v.stress==null||v.unknown||v.estimated))return stop("Липсват точни разходи за стока или доставка.");
      if(stats.reduce((s,v)=>s+v.orders,0)<minimum)return stop("За увеличение са нужни поне "+minimum+" поръчки.");
      if(stats.reduce((s,v)=>s+v.taken+v.returned,0)<20)return stop("Изчакват се поне 20 приключили поръчки.");
      return stats.reduce((s,v)=>s+v.stress,0)>0||stop("Прогнозата е на нула или загуба при повече връщания.");
    }
    if(a.kind==="budget"&&a.reason.includes("над тавана"))return stop("Свери дневния таван със зададените бюджети в Meta.");
    return rows.every(x=>!x.estimated&&x.entry?.tag&&(!x.orders||money.get(x.id)?.orders===x.orders))
      ||stop("Не са потвърдени всички номера или поръчки.");
  });
}
