import {q} from "./db.mts";
import {companyId} from "./tenant.mts";
import {sofiaDay,addDays} from "./dates.mts";
import {accSettings,deliveredBetween,type SaleOrder} from "./sales.mts";

const key=(s:string)=>s.trim().toLowerCase();
const cents=(n:number)=>Math.round(n*100);
const blank=()=>({orders:0,goods:0,cost:0,gross:0,net:0,missing:0,dates:0,vat:0,fixed:0});
type Bucket=ReturnType<typeof blank>;
export function foreignSummary(orders:SaleOrder[],costs:Map<string,number>,start:string,end:string,metric:"cost"|"goods"="cost"){
  const total=blank(), countries=new Map<string,Bucket>(),unknown=new Set<string>();
  let unlocated=0,first=null as {day:string;goods:boolean;turnover:boolean}|null;
  // deliveredBetween returns delivery time, then order ID. Never round a country's running totals to whole euros.
  for(const o of orders){
    if(o.delivered<start||o.delivered>end||o.country==="BG")continue;
    if(!/^[A-Z]{2}$/.test(o.country)){unlocated++;continue;}
    const items=o.lines.filter(l=>l.kind==="physical");
    let cost=0,goods=0,missing=false;
    for(const l of items){
      goods+=cents(l.gross);
      const price=costs.get(key(l.name));
      if(price==null||!(price>0)){missing=true;unknown.add(l.name);}
      else cost+=price*l.qty;
    }
    const b=countries.get(o.country)||blank();
    countries.set(o.country,b);
    for(const x of [total,b]){
      x.orders++;x.gross+=cents(o.gross);x.net+=cents(o.net);x.goods+=goods;
      x.cost+=cents(cost);x.missing+=Number(missing);x.dates+=Number(o.dateGuess);
      x.vat+=Number(o.vatMissing);x.fixed+=Number(!!o.fixed);
    }
    if(!first&&(total[metric]>=1000000||total.gross>=10000000))
      first={day:o.delivered,goods:total[metric]>=1000000,turnover:total.gross>=10000000};
  }
  return {start,end,metric,total,first,unlocated,unknown:[...unknown].sort(),
    countries:[...countries].map(([country,x])=>({country,...x})).sort((a,b)=>b.gross-a.gross)};
}

export async function foreignReport(){
  const today=sofiaDay(Date.now()),year=today.slice(0,4)+"-01-01";
  // The start of the scheme: Счетоводство → Настройки (the EX number and its day), else 09.12.2026 as Митко said.
  const acc=await accSettings(),from=acc.sme.from||"2026-12-09";
  const start=year>from?year:from;
  const [{orders},rows]=await Promise.all([
    deliveredBetween(year,addDays(today,1)),
    q<any>(`SELECT lower(btrim(l.product)) AS name,
      CASE WHEN bool_and(i.unit_cost>0) THEN sum(i.unit_cost*l.units)::float END AS cost
      FROM stock_links l JOIN stock_items i ON i.id=l.item_id
      WHERE i.company_id=$1 GROUP BY 1`,[companyId()])]);
  const costs=new Map<string,number>(rows.map(r=>[r.name,Number(r.cost)]));
  return {period:foreignSummary(orders,costs,start,today),annual:foreignSummary(orders,costs,year,today),sme:{no:acc.sme.no,from}};
}
