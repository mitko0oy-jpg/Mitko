// Read-only Meta observations. These are attributed purchases, never shop orders.
// Meta stores calendar days in the account timezone. DST can shift UTC boundaries.
import { one, q } from "./db.mts";
import { companyId } from "./tenant.mts";
import { addDays } from "./dates.mts";
import { getRates, rateFor } from "./fx.mts";

type Day = {
  id:string; name:string; day:string; active:boolean; changed:string|null;
  spend:number; impressions:number; clicks:number; meta:number;
};
type Account = {currency:string; timezone:string; synced_at:string|null; full_at:string|null; last_error:string|null};
export type TrendMetrics = {
  days:number; spend:number; impressions:number; clicks:number; meta:number;
  ctr:number|null; cpa:number|null; cpc:number|null;
};
export type AdTrend = {
  id:string; name:string; previous:TrendMetrics; current:TrendMetrics;
  change:Record<Exclude<keyof TrendMetrics,"days">,number|null>;
  signal:"fatigue"|"watch"|"stable"|"insufficient"; reason:string;
};

// Screening thresholds, not a significance test. Daily reach cannot be summed
// into unique reach over three days. Never infer fatigue from frequency alone.
export const trendLimits = {
  impressions:1500, clicks:30, meta:3, ctrDropPct:20, cpaRisePct:25, lowerDays:2,
} as const;
const rounded = (x:number) => Math.round(x*100)/100;
const display = (x:number|null) => x===null ? null : rounded(x);
const pct = (a:number|null,b:number|null) => a===null||b===null||a<=0 ? null : 100*(b-a)/a;

function calendar(timezone:string) {
  if(!timezone)return null;
  try {
    return new Intl.DateTimeFormat("en-CA",{timeZone:timezone,year:"numeric",month:"2-digit",day:"2-digit"});
  } catch {return null}
}
function windows(today:string) {
  return {previous:{from:addDays(today,-6),to:addDays(today,-4)}, current:{from:addDays(today,-3),to:addDays(today,-1)}};
}
function metrics(rows:Day[], rate:number):TrendMetrics {
  const sum=(k:"spend"|"clicks"|"impressions"|"meta")=>rows.reduce((s,d)=>s+d[k],0);
  const spend=sum("spend")/rate, impressions=sum("impressions"), clicks=sum("clicks"), meta=sum("meta");
  const days=new Set(rows.filter(r=>r.spend>0&&r.impressions>0).map(r=>r.day)).size;
  return {days,spend,impressions,clicks,meta,ctr:impressions?100*clicks/impressions:null,
    cpa:meta&&spend?spend/meta:null,cpc:clicks&&spend?spend/clicks:null};
}
function shown(m:TrendMetrics) {
  return {...m,spend:rounded(m.spend),ctr:display(m.ctr),cpa:display(m.cpa),cpc:display(m.cpc)};
}
function evaluate(a:TrendMetrics,b:TrendMetrics, recent:Day[], hold:string):Pick<AdTrend,"signal"|"reason"> {
  const t=trendLimits;
  if(hold)return {signal:"insufficient",reason:hold};
  if(a.days<3 || b.days<3)
    return {signal:"insufficient",reason:"Нужни са по три дни с разход и импресии във всеки период."};
  if([a,b].some(m=>m.impressions<t.impressions||m.clicks<t.clicks))
    return {signal:"insufficient",reason:"За всеки период са нужни поне 1 500 импресии и 30 клика по връзката."};
  if(a.meta<t.meta || b.meta<t.meta)
    return {signal:"insufficient",reason:"За сравнение на цената са нужни поне 3 покупки в Meta във всеки период."};
  // Use unrounded ratios, and reject a one-day drop as evidence of sustained decline.
  const weaker=b.ctr!*100<=a.ctr!*(100-t.ctrDropPct);
  const costlier=b.cpa!*100>=a.cpa!*(100+t.cpaRisePct);
  const lower=recent.filter(d=>100*d.clicks/d.impressions<a.ctr!).length;
  if(weaker && costlier && lower>=t.lowerDays)
    return {signal:"fatigue",reason:"Възможна умора. Кликват по-рядко в поне два от трите дни. CTR спада с поне 20%, а цената за покупка в Meta расте с поне 25%."};
  if(weaker || costlier)
    return {signal:"watch",reason:weaker&&costlier?"Спадът на CTR е концентриран в един ден. Провери отново при следващия преглед.":
      weaker?"CTR спада, но цената за покупка в Meta не се е повишила с 25%.":"Цената за покупка в Meta расте без спад на CTR от поне 20%."};
  return {signal:"stable",reason:"Няма едновременно спад на CTR и ръст на цената за покупка над зададените прагове."};
}

export function compareAdTrends(stats:Day[], today:string, rate:number, hold="", timezone="Europe/Sofia"):AdTrend[] {
  if(!(Number.isFinite(rate)&&rate>0))return [];
  const {previous,current}=windows(today);
  // Swap dates are stored in Sofia. In other zones the preceding Sofia day
  // can overlap the first account day, so conservatively exclude it too.
  const changedFrom=timezone==="Europe/Sofia"?previous.from:addDays(previous.from,-1);
  const byId=new Map<string,Day[]>();
  for(const s of stats){
    if(!s.id||s.day<previous.from||s.day>current.to)continue;
    if(!byId.has(s.id))byId.set(s.id,[]);
    byId.get(s.id)!.push(s);
  }
  const rows:AdTrend[]=[];
  for(const [id,days] of byId) {
    const earlier=days.filter(d=>d.day<=previous.to), recent=days.filter(d=>d.day>=current.from);
    const a=metrics(earlier,rate), b=metrics(recent,rate);
    const delta=(key:Exclude<keyof TrendMetrics,"days">)=>display(pct(a[key],b[key]));
    const reason=hold || (days.some(d=>!d.active)?"Рекламата вече не е активна или липсва в текущия профил.":
      days.some(d=>d.changed && d.changed>=changedFrom)?"Визията е сменена. Изчакай шест пълни дни с един и същ вариант.":"");
    rows.push({id,name:days[0].name||id,previous:shown(a),current:shown(b),
      change:{spend:delta("spend"),impressions:delta("impressions"),clicks:delta("clicks"),meta:delta("meta"),
        ctr:delta("ctr"),cpa:delta("cpa"),cpc:delta("cpc")},...evaluate(a,b,recent,reason)});
  }
  return rows.sort((a,b)=>b.current.spend-a.current.spend||a.id.localeCompare(b.id));
}

export async function adTrends(account:string, now=Date.now()) {
  const co=companyId();
  const acc=await one<Account>(`SELECT currency, timezone, synced_at, full_at, last_error
    FROM meta_accounts WHERE company_id=$1 AND id=$2`,[co,account]);
  const timezone=acc?.timezone?.trim()||"";
  const fmt=calendar(timezone), aligned=!!fmt;
  const today=fmt?.format(now)||"";
  const range=aligned?windows(today):{previous:{from:"",to:""},current:{from:"",to:""}};
  const synced=Date.parse(acc?.synced_at||""), full=Date.parse(acc?.full_at||"");
  // A quick sync refreshes only today and the two previous days. Also check
  // the full sync that covers the other four dates, and the midnight boundary.
  const fresh=!acc?.last_error && synced<=now && now-synced<=3*3600000 && fmt?.format(synced)===today
    && full<=now && now-full<=36*3600000;
  const empty=(reason:string)=>({...range,timezone,fresh,aligned,reason,rows:[] as AdTrend[]});
  if(!acc)return empty("Липсва рекламен профил.");
  // Meta insights have account-local dates. Daily rollups cannot be rebucketed by hour.
  if(!aligned)return empty("Провери часовата зона на рекламния профил в Meta.");
  const currency=acc.currency?.trim().toUpperCase();
  const fx=await getRates();
  const rate=rateFor(currency,fx);
  // rateFor defaults to 1 for an unknown currency. Never label those amounts EUR.
  if(!currency || !Number.isFinite(rate) || rate<=0 || (currency!=="EUR" && rate===1 && Number(fx.rates[currency])!==1))
    return empty("Липсва валутен курс за сравнение в евро.");
  const stats=await q<Day>(`
    SELECT s.ad_id AS id, o.name, s.day::text AS day, o.effective_status='ACTIVE' AS active,
      o.info->>'banner_changed_on' AS changed, s.spend::float AS spend, s.impressions, s.clicks, s.purchases::float AS meta
    FROM meta_stats s LEFT JOIN meta_objects o ON o.company_id=s.company_id AND o.account_id=s.account_id
      AND o.level='ad' AND o.id=s.ad_id
    WHERE s.company_id=$1 AND s.account_id=$2 AND s.day BETWEEN $3::date AND $4::date`,
    [co,account,range.previous.from,range.current.to]);
  const reason=!fresh?"Изчакай актуална синхронизация на статистиката за двата периода.":
    !stats.length?"Няма отчетени данни за шестте пълни дни.":"";
  return {...range,timezone,fresh,aligned,reason,rows:compareAdTrends(stats,today,rate,reason,timezone)};
}
