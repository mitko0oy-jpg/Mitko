import {profitIfTaken,lossIfReturned,type EconOrder} from "./profit.mts";
import {incompleteCosts,partialTracking,type Tracking} from "./ad-reliability.mts";
import {exactAd} from "./ad-source.mts";

type Ad={id:string;name:string;video:boolean;spend:number;orders:number;on:boolean;purchases?:number;
  entry?:{hold:boolean;review:boolean};fate?:{take:number}|null};
const round=(n:number)=>Math.round(n*100)/100;
type Row={order:EconOrder;rate:number};

// Use only direct, unambiguous matches. All values in EUR. Never divide
// spend between offers proportional to sales (it would hide failed tests).
function summary(rows:Row[],spend:number,keep:number){
  let closed=0,pending=0,downside=0,taken=0,returned=0,estimated=0,unknown=0;
  const missing=new Set<string>();
  for(const {order:o,rate} of rows){
    if(o.courierGuess)estimated++;
    if(incompleteCosts(o)){
      unknown++;
      for(const m of o.missing.length?o.missing:[o.product])missing.add(m);
    }
    const gain=profitIfTaken(o),loss=lossIfReturned(o);
    if(o.stage==="delivered"){taken++;closed+=gain;}
    else if(o.stage==="returned"){returned++;closed-=loss;}
    else{
      pending+=rate*gain-(1-rate)*loss;
      const low=Math.max(0,rate-.1);
      downside+=low*gain-(1-low)*loss;
    }
  }
  const n=rows.length,be=(closed+pending)/n;
  const usable=n>0&&!unknown;
  return {orders:n,taken,returned,open:n-taken-returned,estimated,unknown,missing:[...missing].slice(0,5),
    spend:round(spend),cpa:n?round(spend/n):null,closed:usable?round(closed):null,
    pending:usable?round(pending):null,forecast:usable?round(closed+pending-spend):null,
    stress:usable?round(closed+downside-spend):null,be:usable?round(be):null,
    target:usable?round(Math.max(0,be)*(1-keep/100)):null};
}
export function adFinance(list:EconOrder[],ads:Ad[],known:Set<string>,from:string,to:string,keep:number,spend:number,rate:number,tracking?:Tracking){
  const own=new Map(ads.map(a=>[a.id,a]));
  const byAd=new Map<string,Row[]>(),offers=new Map<string,Row[]>(),all:Row[]=[];
  for(const order of list){
    if(order.src?.channel!=="meta"||order.src?.later||["canceled","archived","duplicate","abandoned"].includes(order.stage)||order.day<from||order.day>to)continue;
    const id=exactAd(order.src,known),a=own.get(id);
    if(!a)continue;
    const row={order,rate:(a.fate?.take??rate)/100};
    all.push(row);
    const key=JSON.stringify([order.country,order.shop,order.product]);
    for(const [map,k] of [[byAd,id],[offers,key]] as const){
      if(!map.has(k))map.set(k,[]);
      map.get(k)!.push(row);
    }
  }
  // A weak ad cannot be offset by an excess of orders attributed to another.
  const safe=(f:ReturnType<typeof summary>,partial:boolean)=>({
    ...f,partial,...(partial?{forecast:null,stress:null,cpa:null}:{}),
  });
  const details=ads.filter(a=>a.spend||a.purchases||byAd.has(a.id)||a.on).map(a=>{
    const f=summary(byAd.get(a.id)||[],a.spend,keep);
    const partial=!!tracking?.stale || !!a.entry?.review || a.orders!==f.orders || partialTracking(undefined,f.orders,a.purchases||0);
    const reason=tracking?.stale?"Изчакай актуални данни от Meta и магазините":
      a.entry?.hold?"Пази входящата роля и провери пътя до покупката":
      f.unknown?"Провери разходите, сумата и данните за продукта":
      partial||!f.orders?"Провери проследяването":
      f.taken+f.returned<20?"Изчакай още приключили поръчки":
      f.forecast!<=0?"Провери разходите и отказите":
      f.stress!<=0?"Риск при повече връщания":
      f.cpa!>f.target!?"Подобри офертата или цената за поръчка":
      a.on?"Тествай нов вариант с една промяна":"Проучи за нов тест";
    return {id:a.id,name:a.name,video:a.video,reason,...safe(f,partial)};
  }).sort((a,b)=>b.spend-a.spend);
  const groups=[...offers.values()].map(rows=>{
    const {country,shop,product}=rows[0].order;
    const {orders,taken,returned,open,unknown,be,target}=summary(rows,0,keep);
    return {country,shop,product,orders,taken,returned,open,unknown,be,target};
  }).sort((a,b)=>b.orders-a.orders);
  const partial=partialTracking(tracking,all.length,ads.reduce((n,a)=>n+(a.purchases||0),0)) ||
    details.some(x=>x.partial);
  return {...safe(summary(all,spend,keep),partial),details,groups};
}
