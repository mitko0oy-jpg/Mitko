// A simulation for one daily cap, in EUR. This module has no execution path.
// The caller supplies one row per country, all from the same observation period.
// Unassigned/shared budgets are counted exactly once in fixed.
import { MARKETS } from "./countries.mts";

export type MarketBudget = {
  code:string; daily:number; spend:number; orders:number; taken:number; returned:number; open:number;
  netBeforeAds:number|null; target:number|null; locks:readonly string[]; floor:number; ceiling:number;
};
export type MarketLimits = {
  dailyCap:number; fixed:number; scaleStep:number; cutStep:number; issues:readonly string[];
};
const cents=(n:number)=>Math.sign(n)*Math.round((Math.abs(n)+Number.EPSILON)*100);
const euros=(n:number)=>n/100;
const amount=(n:number)=>Number.isFinite(n)&&n>=0&&Number.isSafeInteger(cents(n));
const budget=(n:number)=>amount(n)&&Math.abs(n*100-cents(n))<1e-6;
const positiveStep=(n:number)=>budget(n)&&n>0&&n<=100;
const key=(r:MarketBudget)=>String(r.code||"").trim().toUpperCase();
const validCount=(n:number)=>Number.isSafeInteger(n)&&n>=0;

// Round down to cents so a fractional step never exceeds the configured limit.
function step(dailyCents:number,percent:number){
  const product=dailyCents*cents(percent);
  return Number.isSafeInteger(product)?Math.floor(product/10000):0;
}

export function allocateMarkets<T extends MarketBudget>(rows:readonly T[],extra:MarketLimits) {
  const issues=new Set<string>(Array.isArray(extra.issues)?extra.issues:["Липсва проверка на общите ограничения."]);
  const seen=new Set<string>();
  let total=budget(extra.fixed)?cents(extra.fixed):0;
  if(!budget(extra.fixed)||!budget(extra.dailyCap)||extra.dailyCap<=0)
    issues.add("Провери дневния таван и сумата извън разпределението.");
  if(!positiveStep(extra.scaleStep)||!positiveStep(extra.cutStep))
    issues.add("Провери разрешените проценти за увеличение и намаление.");
  for(const r of rows){
    if(!budget(r.daily))issues.add("Липсва точен дневен бюджет за поне един пазар.");
    else total+=cents(r.daily);
    if(seen.has(key(r)))issues.add("Има повторена държава. Обедини бюджетите ѝ преди сравнение.");
    seen.add(key(r));
  }
  if(!Number.isSafeInteger(total))issues.add("Общият дневен бюджет не може да се изчисли точно.");
  else if(budget(extra.dailyCap)&&total>cents(extra.dailyCap))
    issues.add("Общият дневен бюджет е над тавана. Свери сумите в Meta преди преразпределение.");

  type Candidate={index:number;capacity:number;score:number;code:string};
  const donors:Candidate[]=[],recipients:Candidate[]=[];
  const result=rows.map((r,index)=>{
    const code=key(r),done=r.taken+r.returned;
    const counts=[r.orders,r.taken,r.returned,r.open].every(validCount)&&done+r.open===r.orders;
    const cost=amount(r.spend)&&r.spend>0?cents(r.spend):0;
    const cpa=counts&&cost>0&&r.orders>0?euros(Math.round(cost/r.orders)):null;
    const margin=counts&&done>0&&amount(r.spend)&&r.netBeforeAds!=null&&amount(Math.abs(r.netBeforeAds))
      ?euros(cents(r.netBeforeAds)-cents(r.spend)):null;
    const hold=(reason:string)=>({...r,cpa,margin,proposed:r.daily,delta:0,reason});
    if(code==="PL")return hold("Полша е извън разпределението.");
    if(!Object.hasOwn(MARKETS,code))return hold("Провери държавата на пазара.");
    if(!Array.isArray(r.locks)||r.locks.length)return hold(r.locks?.[0]||"Пазарът е защитен от промени.");
    if(issues.size)return hold("Преди промяна провери общите ограничения.");
    if(!r.daily)return hold("Няма активен дневен бюджет.");
    if(!amount(r.floor)||!amount(r.ceiling)||r.floor>r.daily||r.ceiling<r.daily)
      return hold("Провери минималния и максималния бюджет на пазара.");
    if(!counts)return hold("Броят на поръчките не съвпада със статусите.");
    if(done<20)return hold("Изчакай поне 20 приключили поръчки.");
    if(done*100<r.orders*85)return hold("Изчакай да приключат поне 85% от поръчките.");
    if(!cost||margin==null||r.target==null||!amount(r.target)||cents(r.target)<=0)
      return hold("Провери рекламния разход, разходите по поръчките и целевата цена.");

    // A donor must have a realized loss AND exceed the target. An open order
    // could still cover the loss. A recipient has to pass even if open orders
    // contribute nothing. Never project their outcomes from the delivered share.
    const daily=cents(r.daily);
    const candidate={index,score:margin/r.spend,code};
    if(margin<0 && cost>Math.floor(r.target*100*r.orders+1e-8)){
      if(r.open)return hold("Изчакай всички пратки преди предложение за намаление.");
      const capacity=Math.min(step(daily,extra.cutStep),daily-Math.ceil(r.floor*100-1e-8),daily-1);
      if(capacity<=0)return hold("Няма място за намаление в разрешените граници.");
      donors.push({...candidate,capacity});
      return hold("Няма насрещно увеличение в разрешените граници.");
    }
    if(margin>0 && cost<=Math.floor(r.target*100*done+1e-8)){
      const capacity=Math.min(step(daily,extra.scaleStep),Math.floor(r.ceiling*100+1e-8)-daily);
      if(capacity<=0)return hold("Няма място за увеличение в разрешените граници.");
      recipients.push({...candidate,capacity});
      return hold("Няма насрещно намаление в разрешените граници.");
    }
    return hold("Резултатът и цената за поръчка не дават общ сигнал за промяна.");
  });

  // Rank by closed contribution after advertising per euro of spend. The same
  // cents leave and enter the plan, even when several markets share a transfer.
  donors.sort((a,b)=>a.score-b.score||a.code.localeCompare(b.code));
  recipients.sort((a,b)=>b.score-a.score||a.code.localeCompare(b.code));
  let transfer=0;
  const delta=rows.map(()=>0);
  for(let i=0,j=0;i<donors.length&&j<recipients.length;){
    const from=donors[i],to=recipients[j],move=Math.min(from.capacity,to.capacity);
    delta[from.index]-=move;
    delta[to.index]+=move;
    transfer+=move;
    from.capacity-=move;
    to.capacity-=move;
    if(!from.capacity)i++;
    if(!to.capacity)j++;
  }
  for(const [index,diff] of delta.entries())if(diff){
    const row=result[index];
    row.delta=euros(diff);
    row.proposed=euros(cents(row.daily)+diff);
    row.reason=diff>0?"Положителен резултат след реклама и цена на приключила поръчка в целта.":
      "Всички поръчки са приключили. Резултатът след реклама е отрицателен и цената за поръчка е над целта.";
  }
  return {rows:result,current:euros(total),proposed:euros(total),transfer:euros(transfer),issues:[...issues]};
}
