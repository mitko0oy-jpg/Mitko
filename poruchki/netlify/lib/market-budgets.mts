// Recommendations only. A country is an ad set's current, explicit targeting,
// not a Meta delivery breakdown. Do not divide a CBO by spend, language or sales.
import {q} from "./db.mts";
import {companyId} from "./tenant.mts";
import {HttpError} from "./http.mts";
import {accountsList,accountReport} from "./ads.mts";
import {getRates,rateFor} from "./fx.mts";
import {sofiaDay,addDays} from "./dates.mts";
import {MARKETS,shopCountry} from "./countries.mts";
import {currentScopes,matchScopes} from "./adset-scope.mts";
import {budgetPaths} from "./budget-paths.mts";
import {allocateMarkets} from "./market-allocation.mts";
import {exactAd} from "./ad-source.mts";
import {incompleteCosts} from "./ad-reliability.mts";
import {econOrders,profitIfTaken,lossIfReturned,type EconOrder} from "./profit.mts";

type Stat={ad_id:string;adset_id:string;campaign_id:string;spend:number;meta:number;recent:number};
const r=(n:number)=>Math.round(n*100)/100;
const sum=(values:number[])=>r(values.reduce((a,b)=>a+b,0));
const label=(code:string)=>MARKETS[code]?.name||code||"Неуточнена държава";
export function marketPeriods(now=Date.now()){
  const today=sofiaDay(now);
  return {from:addDays(today,-28),to:addDays(today,-8),recentFrom:addDays(today,-3),recentTo:addDays(today,-1)};
}
function identify(s:any){
  const geo:string[]=[...new Set<string>(s.geo||[])];
  if(geo.length===1 && !s.geoMixed && /^[A-Z]{2}$/.test(geo[0]))return {code:geo[0],confirmed:true};
  if(geo.length || s.geoOther)return {code:"",confirmed:false};
  // Legacy stores have no targeting until a successful sync. A hint can
  // explain the likely destination, but can never participate in a transfer.
  const hints=new Set<string>();
  const named=shopCountry({label:s.name});
  if(named)hints.add(named);
  for(const a of s.ads||[]){
    const key=String(a.offerKey||"").split(" · ")[0];
    if(/^[A-Z]{2}$/.test(key))hints.add(key);
  }
  return {code:hints.size===1?[...hints][0]:"",confirmed:false};
}
function group(code:string){
  return {code,daily:0,floor:0,ceiling:0,spend:0,orders:0,taken:0,returned:0,open:0,margin:0,confirmed:true,
    target:Infinity,locks:new Set<string>(),partial:false,badMoney:false,sets:new Set<string>()};
}

export function countryEvidence(rep:any,acc:any,stats:Stat[],orders:EconOrder[],known:Set<string>,rate:number,rateValid:boolean,now=Date.now()){
  const windows=marketPeriods(now), meta=budgetPaths(rep,now), g=rep.goals;
  const issues=new Set<string>(meta.issues);
  const missingHistory=!!acc.last_error||!Number.isFinite(Date.parse(acc.synced_at))||now-Date.parse(acc.synced_at)>3*3600000||
    !Number.isFinite(Date.parse(acc.full_at))||now-Date.parse(acc.full_at)>36*3600000;
  const stale=rep.stale||missingHistory;
  const spendReady=rateValid&&!missingHistory;
  if(stale)issues.add("Изчакай актуални данни за рекламите, магазините и пълния период.");
  if(acc.timezone!=="Europe/Sofia")issues.add("Провери разликата между часовата зона на Meta и поръчките по София.");
  if(!rateValid)issues.add("Непотвърден валутен курс. Сумите в евро са ориентировъчни.");
  if(!acc.managed)issues.add("Профилът е извън периодичното управление.");
  if(!rep.finance || rep.finance.partial)issues.add("Има непълно проследяване в профила. Провери диагностиката.");
  if(g.profitGoals&&!rep.profit?.on)issues.add("Целта по печалба още не е потвърдена.");
  if(meta.configured>g.dailyCap)issues.add("Зададените дневни бюджети надхвърлят тавана на профила.");
  const sets=new Map<string,any>(),ads=new Map<string,any>();
  for(const c of rep.tree)for(const s of c.adsets){
    sets.set(s.id,{...s,...identify(s)});
    for(const a of s.ads)ads.set(a.id,{...a,set:s.id,campaign:c.id});
  }
  const countries=new Map<string,ReturnType<typeof group>>();
  const get=(code:string)=>{
    if(!countries.has(code))countries.set(code,group(code));
    return countries.get(code)!;
  };
  const perSet=new Map<string,number>(), perCampaign=new Map<string,number>();
  for(const st of stats){
    for(const [map,k] of [[perSet,st.adset_id],[perCampaign,st.campaign_id]] as const)
      map.set(k,(map.get(k)||0)+st.recent/rate);
  }
  const boxes=meta.boxes.map(b=>{
    const members=b.sets.map(id=>sets.get(id)), codes=new Set(members.map(s=>s?.code||""));
    const code=codes.size===1?members[0]?.code:"";
    const confirmed=!!code&&members.every(s=>s?.confirmed);
    const recentSpend=r((b.level==="campaign"?perCampaign:perSet).get(b.id)||0);
    if(b.state==="active"&&code){
      const x=get(code);x.daily=r(x.daily+b.daily); x.confirmed&&=confirmed;
      x.floor=r(x.floor+Math.min(b.daily,g.minBudget)); x.ceiling=r(x.ceiling+Math.max(g.maxBudget,b.daily));
      if(!confirmed)x.locks.add("Държавата е ориентировъчна. Изчакай еднозначно насочване от Meta.");
      if(spendReady&&!recentSpend)x.locks.add("Има бюджет без разход през трите завършени дни.");
      if(b.daily<g.minBudget||b.daily>g.maxBudget)x.locks.add("Провери индивидуалните граници на бюджетите.");
      for(const s of members){
        x.sets.add(s.id);
        if(s.geoChanged>=windows.from)x.locks.add("Насочването е променено през разглеждания период.");
        if(Number.isFinite(Date.parse(s.scopeUpdated))&&sofiaDay(Date.parse(s.scopeUpdated))>=windows.from)
          x.locks.add("Групата е редактирана през периода. Провери дали насочването е останало същото.");
        if(s.learning==="LEARNING")x.locks.add("Има група в период на обучение.");
        for(const a of s.ads.filter((a:any)=>a.on)){
          if(a.entry?.hold)x.locks.add("Има защитена реклама.");
          if(!a.entry||a.entry.review||a.estimated){x.partial=true;x.locks.add("Провери номерата на рекламите.");}
          if(!Number.isFinite(a.ageH)||a.ageH<Math.max(72,g.learningHours)||a.verdict?.v==="learn")x.locks.add("Има нова реклама или реклама в обучение.");
          if(a.landingWeak)x.locks.add("Провери страницата и формата.");
          if(a.offerLimit?.targetCpa>0)x.target=Math.min(x.target,a.offerLimit.targetCpa);
        }
      }
    }
    const market=code?label(code)+(confirmed?"":" · ориентир"):codes.size>1?"Общ бюджет за няколко пазара":"Неуточнен или смесен пазар";
    return {name:b.name,level:b.level,state:b.state,reason:b.reason,market,daily:b.daily,recentSpend:spendReady?recentSpend:null};
  });
  const forAd=(id:string)=>countries.get(sets.get(ads.get(id)?.set)?.code);
  const hits=new Map<string,number>();
  for(const o of orders){
    if(o.day<windows.from||o.day>windows.to||o.src?.channel!=="meta"||["archived","canceled","duplicate","abandoned"].includes(o.stage))continue;
    const id=exactAd(o.src,known),m=forAd(id);
    if(!m)continue;
    const destination=o.destination||(!o.physical?o.country:"");
    if(destination!==m.code){
      m.locks.add("Държавата за доставка липсва или се различава от насочването.");m.partial=true;continue;
    }
    hits.set(id,(hits.get(id)||0)+1);m.orders++;
    const delivered=o.stage==="delivered",returned=o.stage==="returned";
    if(delivered)m.taken++;else if(returned)m.returned++;else m.open++;
    if(incompleteCosts(o)||((delivered||returned)&&o.courierGuess)||o.country!==m.code){
      m.badMoney=true;m.locks.add("Провери себестойността, държавата и реалната доставка.");
    } else if(delivered||returned)m.margin+=delivered?profitIfTaken(o):-lossIfReturned(o);
    if(!m.sets.has(ads.get(id).set)){m.partial=true;m.locks.add("Има поръчки от група извън текущия бюджет.");}
  }
  let unassigned=0;
  for(const s of stats){
    if(!s.spend&&!s.meta)continue;
    const a=ads.get(s.ad_id), m=forAd(s.ad_id);
    if(!a||!m||a.set!==s.adset_id||a.campaign!==s.campaign_id){unassigned+=s.spend/rate;continue;}
    m.spend+=s.spend/rate;
    if(!m.sets.has(a.set)||sets.get(a.set)?.geoChanged>=windows.from){
      m.partial=true;m.locks.add("Има разход от група извън текущото разпределение.");
    }
    if(s.meta>(hits.get(s.ad_id)||0)){m.partial=true;m.locks.add("Покупките в Meta не са подкрепени с достатъчно точни поръчки.");}
  }
  if(unassigned>0)issues.add("Част от историческия разход не е свързан еднозначно с текущите бюджети.");
  const rows=[...countries.values()].map(m=>{
    const trustworthy=!m.partial&&!m.badMoney&&m.confirmed&&rateValid&&!stale&&rep.finance&&!rep.finance.partial&&acc.timezone==="Europe/Sofia";
    const done=m.taken+m.returned;
    const target=trustworthy&&done?r(Math.min(g.targetCpa,m.target,Math.max(0,m.margin/done*(1-g.profitKeep/100)))):null;
    return {accountName:acc.name,accountId:acc.id,code:m.code,label:label(m.code),confirmed:m.confirmed,daily:m.daily,
      spend:r(m.spend),orders:m.orders,taken:m.taken,returned:m.returned,open:m.open,netBeforeAds:trustworthy?r(m.margin):null,
      target,locks:[...m.locks],floor:g.allowBudgetDown?m.floor:m.daily,ceiling:g.allowBudgetUp?m.ceiling:m.daily,
      showCpa:!!(trustworthy&&m.orders)};
  });
  const fixed=r(meta.configured-sum(rows.map(x=>x.daily)));
  if(fixed<0)issues.add("Има дублиран дневен бюджет. Свери структурата в Meta.");
  const account={id:acc.id,name:acc.name,syncedAt:acc.synced_at,fullAt:acc.full_at,configured:meta.configured,cap:g.dailyCap,active:meta.active,dormant:meta.dormant,unknown:meta.unknown,
    fixed:Math.max(0,fixed),recentSpend:spendReady?r(stats.reduce((n,x)=>n+x.recent,0)/rate):null,issues:[...issues],boxes};
  return {account,rows,scaleStep:g.scaleStep,cutStep:g.cutStep,spendReady};
}

type Evidence=ReturnType<typeof countryEvidence>;
// A peer is always explicitly selected. Keep both caps and every reserved cent.
// Each receiving country gets at most its own account's share of available room.
export function compareMarkets(data:Evidence[]){
  const accounts=data.map(d=>d.account);
  const issues=[...new Set(accounts.flatMap(a=>a.issues.map(x=>a.name+" · "+x)))];
  const rows=data.flatMap(d=>{
    const room=Math.max(0,Math.floor((d.account.cap-d.account.configured)*100+1e-7));
    const share=data.length>1?Math.floor(room/Math.max(1,d.rows.length))/100:Infinity;
    return d.rows.map(row=>({...row,ceiling:Math.min(row.ceiling,r(row.daily+share))}));
  });
  const result=allocateMarkets(rows,{dailyCap:sum(accounts.map(a=>a.cap)),fixed:sum(accounts.map(a=>a.fixed)),
    scaleStep:Math.min(...data.map(x=>x.scaleStep)),cutStep:Math.min(...data.map(x=>x.cutStep)),issues});
  const resultRows=result.rows.map(row=>{
    const {floor,ceiling,netBeforeAds,showCpa,accountId,...publicRow}=row;
    const valid=data.find(d=>d.account.id===accountId)?.spendReady;
    return {...publicRow,cpa:showCpa?row.cpa:null,margin:showCpa?row.margin:null,spend:valid?row.spend:null};
  });
  return {...result,rows:resultRows,accounts};
}

// Confirm membership before reading current targeting. No Meta writes.
export async function marketReport(account:string,peer:string,isAdmin:boolean){
  const co=companyId(),now=Date.now(),period=marketPeriods(now);
  const accounts=await accountsList();
  const current=accounts.find(a=>a.id===account);
  if(!current)throw new HttpError(404,"account","Профилът не е намерен.");
  const others=isAdmin&&current.managed?accounts.filter(a=>a.id!==account&&a.managed):[];
  const other=peer&&others.find(a=>a.id===peer);
  if(peer&&!other)throw new HttpError(400,"peer","Избери друг управляван профил на фирмата.");
  const selected=other?[current,other]:[current];
  const [book,fx,allAds,profiles]=await Promise.all([
    econOrders({days:35}),getRates(),
    q<{id:string}>("SELECT id FROM meta_objects WHERE company_id=$1 AND level='ad'",[co]),
    Promise.all(selected.map(async a=>{
      const [rep,scopes,stats]=await Promise.all([accountReport(a.id,14,new Date(now)),
        isAdmin?currentScopes(a.id).catch(()=>null):null,q<Stat>(`
        SELECT ad_id,adset_id,campaign_id,
          sum(CASE WHEN day <= $4::date THEN spend ELSE 0 END)::float AS spend,
          sum(CASE WHEN day <= $4::date THEN purchases ELSE 0 END)::float AS meta,
          sum(CASE WHEN day >= $5::date THEN spend ELSE 0 END)::float AS recent
        FROM meta_stats WHERE company_id=$1 AND account_id=$2 AND day BETWEEN $3::date AND $6::date
         GROUP BY ad_id,adset_id,campaign_id`,[co,a.id,period.from,period.to,period.recentFrom,period.recentTo])]);
      return {a,rep,stats,scopeIssue:isAdmin?matchScopes(rep,scopes):"За потвърждение на насочването отвори справката като собственик."};
    })),
  ]);
  const known=new Set(allAds.map(x=>x.id));
  const evidence=profiles.map(({a,rep,stats,scopeIssue})=>{
    const currency=String(a.currency||"").toUpperCase(),rate=rateFor(currency,fx);
    const valid=currency==="EUR"||(Number.isFinite(rate)&&rate>0&&Number(fx.rates[currency])===rate&&
      !!fx.date&&fx.date>=addDays(sofiaDay(now),-7)&&fx.date<=sofiaDay(now));
    const result=countryEvidence(rep,a,stats,book.list,known,valid?rate:(rate>0&&Number.isFinite(rate)?rate:1),valid,now);
    if(scopeIssue)result.account.issues.push(scopeIssue);
    return result;
  });
  return {...period,...compareMarkets(evidence),peers:others.map(a=>({id:a.id,name:a.name}))};
}
