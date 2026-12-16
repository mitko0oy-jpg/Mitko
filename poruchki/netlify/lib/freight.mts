import {validDay} from "./profit-model.mts";
const num=(n:any,max=10000)=>Number.isFinite(n)&&n>=0&&n<=max;
const tiers=(t:any,size:number)=>Array.isArray(t)&&t.length>0&&t.length<=30&&t.every((a:any,i:number)=>Array.isArray(a)&&a.length>=size&&a.length<=3&&a.every((n:any)=>num(n,1000000))&&a[0]>(t[i-1]?.[0]||0));
export function validBook(b:any){
  if(!b||typeof b.name!=="string"||!["BG","SK"].includes(b.origin)||typeof b.start!=="string"||!validDay(b.start)||!/^[-A-Za-z0-9. ]{1,32}$/.test(b.name)||!tiers(b.tiers,3)||!Number.isInteger(b.included)||b.included<1||![b.extra,b.back,b.backExtra,b.kg].every(v=>num(v)))return false;
  const keys=Object.keys(b.routes||{});
  return keys.length>0&&keys.every(k=>{
    const r=b.routes[k];
    return /^[A-Z]{2}$/.test(k)&&k!=="PL"&&r&&typeof r.name==="string"&&r.name.length<80&&
      [r.address,r.point].every(a=>Array.isArray(a)&&a.length<=30&&a.every(v=>v===null||num(v)))&&r.address.length&&
      tiers(r.cod,2)&&(!r.pointCod||tiers(r.pointCod,2))&&typeof r.fuel==="boolean"&&num(r.ret,2)&&num(r.toll)&&num(r.pointToll??0)&&num(r.sms)&&num(r.card,1);
  });
}
export function lookup(conf:any,country:string,date:string){
  const rule=conf.rules.filter((r:any)=>r.country===country&&r.from<=date).sort((a:any,b:any)=>b.from.localeCompare(a.from))[0];
  return conf.books.find((b:any)=>b.name===rule?.book);
}
const round=(v:number)=>Math.round((v+1e-9)*100)/100;
export function quote(b:any,p:any){
  const r=b?.routes[p.country],kg=Math.ceil(p.kg);
  if(!r||p.country==="PL")return {error:"Няма тарифа за маршрута"};
  const base=(p.point?r.point:r.address)[kg-1];
  if(!num(p.kg,30)||!kg||base==null)return {error:"Липсва тарифа за теглото или услугата"};
  if(!Number.isInteger(p.qty)||p.qty<1||p.qty>10||!Number.isInteger(p.volume)||p.volume<1||!num(p.amount,100000))return {error:"Провери обема, сумата и броя артикули (1–10)"};
  const tier=b.tiers.find((t:number[])=>t[0]>=p.volume);
  if(!tier)return {error:"Няма ценови диапазон"};
  const band=(p.point&&r.pointCod||r.cod).find((t:number[])=>t[0]>=p.amount);
  if(p.cod&&!band)return {error:"Наложеният платеж е извън тарифата"};
  const fuel=r.fuel?p.fuel:0;
  if(fuel!=null&&!num(fuel,100))return {error:"Провери горивната добавка"};
  const fee=p.cod?round(band[1]+p.amount*((band[2]||0)+(p.card?r.card:0))):0;
  const toll=round(kg*(p.point?r.pointToll??r.toll:r.toll));
  const shipping=round(base*(1+(fuel||0)/100)+toll+(p.sms?r.sms:0));
  const extra=Math.max(0,p.qty-b.included);
  const packing=round(tier[1]+extra*b.extra+Math.max(0,kg-5)*b.kg);
  const reverse=round(base*r.ret+b.back+extra*b.backExtra+Math.max(0,kg-5)*b.kg);
  return {base,shipping,fee,packing,reverse,monthly:tier[2],missingFuel:fuel==null,
    delivered:round(shipping+packing+fee),returned:round(shipping+packing+reverse)};
}

export function cancelSchedule(conf:any,book:string,from:string,countries:string[],today:string,audit:any){
  if(typeof from!=="string"||!validDay(from)||from<=today||!Array.isArray(countries)||!countries.length)return false;
  const chosen=conf.rules.filter((r:any)=>r.book===book&&r.from===from&&countries.includes(r.country));
  if(chosen.length!==countries.length||new Set(countries).size!==countries.length)return false;
  conf.canceled=[...(conf.canceled||[]),...chosen.map((r:any)=>({...r,scheduledBy:r.who,scheduledAt:r.at,...audit,canceled:true}))];
  conf.rules=conf.rules.filter((r:any)=>!chosen.includes(r));
  return true;
}
