import {q} from "./db.mts";
import {companyId} from "./tenant.mts";
import {addDays,sofiaDay} from "./dates.mts";
import {pathOf} from "./clarity.mts";

type Counts={visits:number; checkout:number; filling:number; ordered:number};
type Page= {shop:string;path:string};
const fields=["visits","checkout","filling","ordered"] as const;
const names=["До формата","Начало на попълване","Завършена поръчка"];
const checks=[
  "Свери обещанието в рекламата с първия екран, ползите и бутона за поръчка.",
  "Провери как се виждат цената, доставката и първото поле на телефон.",
  "Провери задължителните полета, избора на доставка, бутона и потвърждението.",
];
const empty=():Counts=>({visits:0,checkout:0,filling:0,ordered:0});
const rate=(a:number,b:number)=>b?Math.round(a/b*1000)/10:null;
export function diagnose(current:Counts,previous:Counts){
  const valid=(c:Counts)=>fields.every((k,i)=>Number.isInteger(c[k]) && c[k]>=0 && (!i||c[k]<=c[fields[i-1]]));
  if(!valid(current)||!valid(previous)) return {current,previous,rates:[],check:"Провери отчитането. По-късен етап има повече посещения от предходния."};
  const rates=names.map((name,i)=>{
    const from=fields[i],to=fields[i+1];
    const now=rate(current[to],current[from]),before=rate(previous[to],previous[from]);
    const delta=current[from]>=20 && previous[from]>=20 && now!=null && before!=null ? Math.round((now-before)*10)/10:null;
    return {name,now,before,delta,i};
  });
  const loss=rates.filter(x=>x.delta!=null&&x.delta<0).sort((a,b)=>a.delta!-b.delta!)[0];
  const check=loss ? checks[loss.i] : rates.some(x=>x.delta==null) ?
    "Недостатъчно посещения за част от сравненията. Провери събирането на данни." :
    "Не се вижда спад по тези етапи. Провери цената на трафика, взетите пратки и маржа.";
  return {current,previous,rates,check};
}

// Count sessions throughout. Stage events are counts of visits, not distinct
// customers. Each site/path appears once, regardless of the number of ads.
export async function paths(pages:Page[]){
  const today=sofiaDay(Date.now()),from=addDays(today,-7),prior=addDays(today,-14);
  const shops=[...new Set(pages.map(p=>p.shop))];
  const byPage=new Map(pages.map(p=>[p.shop+"|"+p.path,{current:empty(),previous:empty()}]));
  if(shops.length){
    const rows=await q<any>(`SELECT shop,landing,day>=$3::date AS recent,sum(visits)::int AS visits,
      sum(checkout)::int AS checkout,sum(filling)::int AS filling,sum(ordered)::int AS ordered
      FROM visit_days WHERE shop IN (SELECT id FROM shops WHERE company_id=$1 AND id=ANY($2::text[]))
        AND channel='meta' AND day>=$4::date AND day<$5::date GROUP BY 1,2,3`,[companyId(),shops,from,prior,today]);
    for(const r of rows){
      const v=byPage.get(r.shop+"|"+pathOf(r.landing));
      if(!v) continue;
      const arm=r.recent?v.current:v.previous;
      for(const field of fields)arm[field]+=r[field];
    }
  }
  return new Map([...byPage].map(([key,v])=>[key,{from,to:addDays(today,-1),prior,priorTo:addDays(from,-1),...diagnose(v.current,v.previous)}]));
}
