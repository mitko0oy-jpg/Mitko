// Owner studio: one row per active ad, never a join of daily spend to order lines.
// Seven complete Sofia days, by order date. Status reflects the latest shop sync.
// All inputs are read from OrderDesk. No live API calls or background actions.
import { addDays, sofiaDay } from "./dates.mts";
import { companyId, ENV_COMPANY, shopScope } from "./tenant.mts";
import { forbidden } from "./http.mts";
import { exactAd, adTag } from "./ad-source.mts";
import { incompleteCosts } from "./ad-reliability.mts";
import type { EconOrder, ProfitSettings } from "./profit.mts";

type Ad = {
  id:string; account_id:string; name:string; account:string; active:boolean;
  creative:string|null; changed:string|null; link:string|null; tags:string|null;
  video:string|null; promo:string|null;
  seen_at:Date|string|null; synced_at:Date|string|null; full_at:Date|string|null;
  failed:boolean; timezone:string; currency:string; days:number;
  spend:number|null; purchases:number|null;
};
type Shop = { id:string; active:boolean; synced_at:Date|string|null; failed:boolean };
type Order = {
  id:string; shop:string; stage:string; src:Record<string,unknown>; valid_lines:boolean;
};
type StudioAd = {
  accountId:string; adId:string; creativeId:string; name:string; account:string;
  video:boolean; promo:string;
  spend:number|null; real:number|null; meta:number|null; delivered:number|null;
  returned:number|null; pending:number|null; contribution:number|null; note:string;
};
const dayRange=(now:Date)=>{
  const today=sofiaDay(now);
  return {from:addDays(today,-7),to:addDays(today,-1),today};
};
const stamp=(time:Date|string|null)=>time ? new Date(time).getTime() : NaN;
const amount=(n:number|null)=>n!=null && Number.isFinite(n) && n>=0 ? Math.round(n*100)/100 : null;
const validId=(id:string)=>/^\d{3,30}$/.test(id);

// Never project open orders, assume a return tariff, or substitute an average
// courier cost. The result is contribution after ads, not cash flow or net profit.
export function studioMargin(o:EconOrder, set:ProfitSettings) {
  const country=set.countries[o.country];
  if(!country || (o.destination && o.destination!==o.country) ||
     o.courierGuess || incompleteCosts(o)) return null;
  if(o.stage==="delivered" && o.net>0) return o.net-o.cogs-o.courier-o.fulfil-o.other;
  if(o.stage==="returned" && o.physical && country.ret!=null)
    return -(o.courier+o.ret+o.fulfil+o.other);
  return null;
}

type Margin = {stage:string; shop:string; ad:string; amount:number|null};
export function buildStudioResults(now:Date, catalog:Ad[], shops:Shop[], orders:Order[], margins:Map<string,Margin>) {
  const {today,from,to}=dayRange(now);
  const recent=(t:Date|string|null,hours=3)=>stamp(t)<=now.getTime() && stamp(t)>=now.getTime()-hours*3600000;
  let oldest=Infinity;
  const observe=(t:Date|string|null)=>{if(recent(t))oldest=Math.min(oldest,stamp(t))};
  const known=new Set(catalog.map(a=>a.id));
  const liveShops=new Set<string>();
  let shopsStale=!shops.some(s=>s.active);
  for(const s of shops.filter(s=>s.active)){
    if(!recent(s.synced_at)||s.failed||sofiaDay(stamp(s.synced_at))!==today)shopsStale=true;
    else {liveShops.add(s.id);observe(s.synced_at)}
  }
  const byAd=new Map<string,Order[]>(),uncertain=new Set<string>();
  for(const o of orders){
    const src=o.src, id=exactAd(src,known);
    if(id){
      const group=byAd.get(id)??[];
      group.push(o);
      byAd.set(id,group);
    }else{
      // A late visit or conflicting attribution cannot be counted for either ad.
      for(const field of ["extra_id","ad_id","ad","adset","campaign"]){
        const candidate=String(src[field]??"").trim();
        if(known.has(candidate))uncertain.add(candidate);
      }
    }
  }
  const ads:StudioAd[]=[];
  let stale=shopsStale;
  for(const a of catalog){
    if(!a.active || !validId(a.id)) continue;
    const fresh=!a.failed && recent(a.seen_at) && recent(a.synced_at) &&
      recent(a.full_at,36) && sofiaDay(stamp(a.synced_at))===today;
    if(fresh)observe(a.synced_at);
    const notes:string[]=[];
    const creativeId=fresh && validId(a.creative||"") && (!a.changed||a.changed<from) ? a.creative! : "";
    if(!fresh)notes.push("Изчакай актуални данни от Meta.");
    else if(!creativeId)notes.push("Липсва или е сменена визията. Данните са за цялата реклама.");
    const aligned=a.timezone==="Europe/Sofia";
    const meta=fresh && aligned && a.days===7 ? amount(a.purchases) : null;
    const spend=fresh && aligned && a.days===7 && a.currency==="EUR" ? amount(a.spend) : null;
    if(fresh && !aligned)notes.push("Часовата зона на профила е различна от София.");
    else if(fresh && a.currency!=="EUR")notes.push("Разходът не е в евро.");
    else if(fresh && (meta===null||spend===null))notes.push("Липсва пълен отчет от Meta.");
    const exact=byAd.get(a.id)??[];
    const current=!shopsStale && exact.every(o=>liveShops.has(o.shop));
    if(!current)notes.push("Провери обновяването на магазините.");
    if(!fresh||!current)stale=true;
    const tagged=!!adTag(a.id,a.link||"",a.tags||"",known);
    const tracked=tagged && !uncertain.has(a.id);
    // Zero means no *directly linked* orders. Without reliable tracking, use
    // null for an unobserved count even if Meta reports zero purchases.
    const real=current && (tracked||exact.length>0) ? exact.length : null;
    const delivered=real===null?null:exact.filter(o=>o.stage==="delivered").length;
    const returned=real===null?null:exact.filter(o=>o.stage==="returned").length;
    const pending=real===null?null:real-delivered!-returned!;
    if(!tracked)notes.push("Непълно проследяване. Броят се само сигурните връзки.");
    if(meta!=null && real!=null && meta!==real)notes.push("Meta и OrderDesk отчитат различен брой покупки.");
    if(pending)notes.push("Изчакват се доставки.");
    let contribution:number|null=null;
    if(creativeId && tracked && real && real===meta && !pending && spend!=null){
      let sum=0, complete=true;
      for(const o of exact){
        const m=margins.get(o.id);
        if(!o.valid_lines || !m || m.stage!==o.stage || m.shop!==o.shop || m.ad!==a.id ||
           m.amount==null || !Number.isFinite(m.amount)){complete=false;break}
        sum+=m.amount;
      }
      if(complete)contribution=Math.round((sum-spend)*100)/100;
      else notes.push("Провери себестойността, доставката, връщанията и ДДС.");
    }else if(real===0 && meta===0)notes.push("Няма отчетени покупки в двете системи.");
    // The local editor can suggest existing creatives. Never expose the source
    // URL, click parameters, media URLs or unbounded creative metadata.
    const video=!/^(?:false|0|null|)$/i.test(String(a.video??"").trim());
    const promo=Array.from(a.promo||"").slice(0,500).join("");
    ads.push({accountId:a.account_id,adId:a.id,creativeId,name:a.name||a.id,account:a.account||a.account_id,
      video,promo,spend,meta,real,delivered,returned,pending,contribution,note:notes.join(" ")});
  }
  ads.sort((a,b)=>(b.spend??-1)-(a.spend??-1)||a.adId.localeCompare(b.adId));
  return {from,to,asOf:Number.isFinite(oldest)&&ads.length?new Date(oldest).toISOString():null,stale,ads};
}

export async function studioResults(now:Date=new Date()){
  if(companyId()!==ENV_COMPANY||shopScope()!==null)throw forbidden();
  const {q}=await import("./db.mts");
  const {econOrders}=await import("./profit.mts");
  const co=companyId(), {from,today}=dayRange(now);
  const [catalog,shops,orders]=await Promise.all([
    q<Ad>(`WITH daily AS (
        SELECT account_id,ad_id,day,spend,purchases FROM meta_stats
        WHERE company_id=$1 AND day>=$2::date AND day<$3::date
      ), coverage AS (
        SELECT account_id,count(DISTINCT day)::int AS days FROM daily GROUP BY account_id
      ), totals AS (
        SELECT account_id,ad_id,
          CASE WHEN bool_and(spend>=0) THEN sum(spend)::float END AS spend,
          CASE WHEN bool_and(purchases>=0) THEN sum(purchases)::float END AS purchases
        FROM daily GROUP BY account_id,ad_id
      )
      SELECT a.id,a.account_id,a.name,a.seen_at,a.info->>'creative_id' AS creative,
        a.info->>'video' AS video,left(a.info->>'body',500) AS promo,
        a.info->>'banner_changed_on' AS changed,a.info->>'link' AS link,a.info->>'url_tags' AS tags,
        m.name AS account,m.currency,m.timezone,m.synced_at,m.full_at,
        nullif(btrim(m.last_error),'') IS NOT NULL AS failed,d.days,t.spend,t.purchases,
        (m.status=1 AND a.status='ACTIVE' AND a.effective_status='ACTIVE'
          AND s.status='ACTIVE' AND s.effective_status='ACTIVE'
          AND c.status='ACTIVE' AND c.effective_status='ACTIVE') AS active
      FROM meta_objects a
      LEFT JOIN meta_accounts m ON m.company_id=a.company_id AND m.id=a.account_id
      LEFT JOIN meta_objects s ON s.company_id=a.company_id AND s.account_id=a.account_id
        AND s.id=a.adset_id AND s.level='adset' AND s.campaign_id=a.campaign_id
      LEFT JOIN meta_objects c ON c.company_id=a.company_id AND c.account_id=a.account_id
        AND c.id=a.campaign_id AND c.level='campaign'
      LEFT JOIN coverage d ON d.account_id=a.account_id
      LEFT JOIN totals t ON t.account_id=a.account_id AND t.ad_id=a.id
      WHERE a.company_id=$1 AND a.level='ad'`,[co,from,today]),
    q<Shop>(`SELECT id,active,synced_at,nullif(btrim(last_error),'') IS NOT NULL AS failed
      FROM shops WHERE company_id=$1`,[co]),
    q<Order>(`SELECT o.id::text AS id,o.shop,o.stage,
        jsonb_build_object('channel','meta','extra_id',o.src->>'extra_id','ad_id',o.src->>'ad_id',
          'ad',o.src->>'ad','adset',o.src->>'adset','campaign',o.src->>'campaign',
          'later',o.src->'later','ad_conflict',o.src->'ad_conflict','fine',o.src->>'fine') AS src,
        CASE WHEN jsonb_typeof(o.items)='array' THEN jsonb_array_length(o.items)>0 AND NOT EXISTS (
          SELECT 1 FROM jsonb_array_elements(o.items) i
          WHERE nullif(btrim(i->>'name'),'') IS NULL OR NOT
            CASE WHEN i->>'qty' ~ '^[0-9]+([.][0-9]+)?$' THEN (i->>'qty')::numeric>0 ELSE false END
            OR coalesce(i->>'total','') !~ '^[0-9]+([.][0-9]+)?$'
        ) ELSE false END AS valid_lines
      FROM orders o JOIN shops s ON s.id=o.shop WHERE s.company_id=$1 AND o.src->>'channel'='meta'
        AND o.ordered_at>=($2::date::timestamp AT TIME ZONE 'Europe/Sofia')
        AND o.ordered_at<($3::date::timestamp AT TIME ZONE 'Europe/Sofia')
        AND o.stage NOT IN ('canceled','abandoned','archived','duplicate')
        AND o.canceled_at IS NULL AND o.archived_at IS NULL
        AND o.dup_state IS DISTINCT FROM 'held' AND o.block_state IS DISTINCT FROM 'blocked'`,[co,from,today]),
  ]);
  const margins=new Map<string,Margin>();
  const known=new Set(catalog.map(a=>a.id));
  const ids=orders.filter(o=>(o.stage==="delivered"||o.stage==="returned")&&exactAd(o.src,known))
    .map(o=>Number(o.id)).filter(Number.isSafeInteger);
  if(ids.length){
    const {list,set}=await econOrders({ids,days:9});
    for(const o of list)margins.set(String(o.id),{stage:o.stage,shop:o.shop,ad:exactAd(o.src,known),amount:studioMargin(o,set)});
  }
  return buildStudioResults(now,catalog,shops,orders,margins);
}
