import { exactAd } from "./ad-source.mts";
import { incompleteCosts } from "./ad-reliability.mts";
import { adsetLang, LANG_COUNTRY } from "./countries.mts";
import { offerPage } from "./banner-memory.mts";
import { addDays } from "./dates.mts";
import { profitIfTaken, lossIfReturned, type EconOrder } from "./profit.mts";

type Ad = { id:string; link?:string; set_name?:string; campaign?:string; changed?:string };
export const keyFor = (market:string, page:string) => market && page ? market+" · "+page : "";
const euros = (n:number) => Math.round(n*100)/100;
export function offerGoals(ads:Ad[], orders:EconOrder[], today:string, keep:number, lang:string) {
  const to=addDays(today,-12), from=addDays(to,-29);
  const known=new Map(ads.map(a=>[a.id,a]));
  const ids=new Set(known.keys());
  const pages=new Map<string,EconOrder[]>(), products=new Map<string,EconOrder[]>();
  const append=(m:Map<string,EconOrder[]>,k:string,o:EconOrder)=>{
    if (!m.has(k)) m.set(k,[]);
    m.get(k)!.push(o);
  };
  for (const o of orders) {
    if (o.day<from || o.day>to || o.src?.channel!=="meta" || o.src?.later || ["archived","duplicate","abandoned","canceled"].includes(o.stage)) continue;
    const a=known.get(exactAd(o.src,ids));
    if (!a || (a.changed && o.day<=a.changed)) continue;
    const market=LANG_COUNTRY[adsetLang(lang,{link:a.link,name:a.set_name,campaign:a.campaign})];
    const page=keyFor(market,offerPage(a.link||""));
    if(page) append(pages,page,o);
    if(o.country && o.country!=="??" && o.product && o.product!=="Без артикули") append(products,keyFor(o.country,o.product),o);
  }
  function estimate(name:string,rows:EconOrder[]) {
    const done=rows.filter(o=>["delivered","returned"].includes(o.stage));
    const taken=done.filter(o=>o.stage==="delivered").length;
    const estimated=done.filter(o=>o.courierGuess).length;
    const missing=rows.some(incompleteCosts);
    const margin=done.reduce((sum,o)=>sum+(o.stage==="delivered"?profitIfTaken(o):-lossIfReturned(o)),0);
    const be=missing || !done.length ? null : euros(margin/done.length);
    const target=be!=null && be>0 && keep>=0 && keep<=100 ? Math.floor(margin*(100-keep)/done.length+1e-8)/100 : null;
    const reason=rows.some(o=>!name.startsWith(o.country+" · "))?"Провери пазара на магазина":
      missing?"Провери разходите, стойността и продукта":done.length<20?"Изчаквам 20 приключили поръчки":
      done.length<0.85*rows.length?"Под 85% приключили поръчки":
      estimated>0.2*done.length?"Над 20% прогнозни доставки":
      !target || target<0.50?"Недостатъчен марж за реклама":"";
    return {name,orders:rows.length,done:done.length,taken,returned:done.length-taken,estimated,be,target,reason,ready:!reason};
  }
  const summarize=(m:Map<string,EconOrder[]>)=>[...m].map(([n,rows])=>estimate(n,rows)).sort((a,b)=>b.done-a.done);
  return {from,to,keep,pages:summarize(pages),products:summarize(products)};
}
export type GoalsByOffer=ReturnType<typeof offerGoals>;
export function localLimit(goals:GoalsByOffer|undefined, key:string, global:{targetCpa:number;maxCpa:number}) {
  const row=goals?.pages.find(p=>p.name===key);
  if (!row?.ready || !row.target || !row.be) return null;
  return {targetCpa:Math.min(global.targetCpa,row.target),maxCpa:Math.min(global.maxCpa,row.be)};
}
export function budgetLimit(goals:GoalsByOffer|undefined, keys:string[], global:{targetCpa:number;maxCpa:number}) {
  if(!goals) return {};
  const unique=new Set(keys);
  const limit=unique.size===1 && localLimit(goals,keys[0],global);
  return limit || {holdIncrease:true};
}
