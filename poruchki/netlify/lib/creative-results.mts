import { incompleteCosts, partialTracking, type Tracking } from "./ad-reliability.mts";
import { exactAd } from "./ad-source.mts";
import { reviewHistory } from "./decision-review.mts";
import { offerGoals } from "./offer-goals.mts";
import { adsetLang, LANG_COUNTRY } from "./countries.mts";
import { offerPage } from "./banner-memory.mts";
import { q } from "./db.mts";
import { companyId } from "./tenant.mts";
import { getRates, rateFor } from "./fx.mts";
import { addDays, sofiaDay } from "./dates.mts";
import { econOrders, profitIfTaken, lossIfReturned, type EconOrder } from "./profit.mts";

type Ad = { id: string; name: string; kind: string; changed?: string; link?: string; set_name?: string; campaign?: string; spend: number; impressions: number; clicks: number; meta: number };
const r = (x: number) => Math.round(x * 100) / 100;
export function performance(ads: Ad[], orders: EconOrder[], rate: number, keep: number, lang = "") {
  const ids = new Set(ads.map(a => a.id));
  const map = new Map<string,EconOrder[]>();
  for (const o of orders) {
    if (o.src?.channel !== "meta" || o.src?.later || ["archived","duplicate","abandoned","canceled"].includes(o.stage)) continue;
    const id = exactAd(o.src,ids);
    if (!ids.has(id)) continue;
    if (!map.has(id)) map.set(id,[]);
    map.get(id)!.push(o);
  }
  function metrics(rows: Ad[]) {
    const linked = rows.flatMap(a => map.get(a.id) || []);
    const spend = rows.reduce((v,a) => v + a.spend, 0) / rate;
    const delivered = linked.filter(o => o.stage === "delivered");
    const returned = linked.filter(o => o.stage === "returned");
    const done = delivered.length + returned.length;
    const costMissing = linked.some(incompleteCosts);
    const before = delivered.reduce((v,o) => v + profitIfTaken(o),0) - returned.reduce((v,o) => v + lossIfReturned(o),0);
    const valid = !costMissing && done > 0 && spend > 0;
    const clicks = rows.reduce((v,a) => v + a.clicks,0), impressions = rows.reduce((v,a) => v + a.impressions,0);
    return {
      partial: rows.some(a => (map.get(a.id)?.length || 0) < a.meta),
      ads: rows.length, spend: r(spend), meta: r(rows.reduce((v,a) => v + a.meta,0)), orders: linked.length,
      delivered: delivered.length, returned: returned.length, open: linked.length - done, costMissing,
      courierEstimated: linked.filter(o => o.courierGuess).length, ctr: impressions ? r(100 * clicks / impressions) : null,
      cpa: linked.length && spend ? r(spend / linked.length) : null, costDelivered: delivered.length && spend ? r(spend / delivered.length) : null,
      deliveryPct: done ? r(100 * delivered.length / done) : null,
      contribution: valid ? r(before - spend) : null, breakEven: valid ? r(before / done) : null,
      target: valid && before > 0 ? r(before / done * (1 - keep / 100)) : null,
    };
  }
  const visible = ads.filter(a => a.spend > 0 || a.meta > 0 || map.has(a.id));
  const formats = [...new Set(visible.map(a => a.kind))].map(kind => ({ kind, ...metrics(visible.filter(a => a.kind === kind)) }));
  const videos = visible.filter(a => a.kind === "Видео").map(a => ({ name:a.name, id:a.id, ...metrics([a]) }))
    .sort((a,b) => b.delivered - a.delivered || b.spend - a.spend);
  const byPage = new Map<string,Ad[]>();
  for (const a of visible) {
    const page = a.kind !== "Други / сменени" && offerPage(a.link || "");
    const language = adsetLang(lang, {link:a.link,name:a.set_name,campaign:a.campaign});
    const label = page ? (LANG_COUNTRY[language] || "–") + " · " + page : "Без сигурна страница";
    if (!byPage.has(label)) byPage.set(label,[]);
    byPage.get(label)!.push(a);
  }
  const pages = [...byPage].map(([name,group]) => ({ name, ...metrics(group) })).sort((a,b) => b.spend - a.spend);
  const diagnosticAds = [...byPage].flatMap(([page, group]) => group.map(a => {
    const { spend, meta, orders, delivered, returned, open } = metrics([a]);
    return { id:a.id, name:a.name, page, spend, meta, orders, clicks:a.clicks, delivered, returned, open };
  }));
  return { all: metrics(visible), formats, videos, pages, diagnosticAds };
}

// Only this projection leaves the server. Keep raw arithmetic separate for
// reconciliation, but never let a report or AI use it on incomplete tracking.
export function reportedPerformance(result: ReturnType<typeof performance>, tracking?: Tracking) {
  const {all, formats, videos, pages} = result;
  const partial = all.partial || partialTracking(tracking, all.orders, all.meta);
  const protect = <T extends typeof all>(x: T) => partial || x.partial
    ? {...x, partial:true, contribution:null, cpa:null, costDelivered:null}
    : x;
  return {diagnosticAds:result.diagnosticAds,all:protect(all),formats:formats.map(protect),videos:videos.map(protect),pages:pages.map(protect)};
}

// Compare ALL ad spend with traceable delivered and returned orders, never a prorated Meta purchase.
// Current order status is applied to the order-date cohort, so pending parcels stay visible.
export async function accountResults(account: string, currency: string, keep: number, lang: string, reviewFresh?:boolean, tracking?:Tracking) {
  const to = sofiaDay(Date.now()), from = addDays(to,-29);
  const [ads, economics, fx, objects] = await Promise.all([
    q<Ad>(`WITH m AS (
      SELECT ad_id, sum(spend)::float AS spend, sum(clicks)::float AS clicks, sum(impressions)::float AS impressions,
             sum(purchases)::float AS meta FROM meta_stats WHERE company_id=$1 AND account_id=$2 AND day BETWEEN $3 AND $4 GROUP BY ad_id
    ), objects AS (
      SELECT a.id, a.name, a.info, t.name AS set_name, c.name AS campaign FROM meta_objects a
      LEFT JOIN meta_objects t ON t.id=a.adset_id AND t.company_id=$1 AND t.account_id=$2
      LEFT JOIN meta_objects c ON c.id=a.campaign_id AND c.company_id=$1 AND c.account_id=$2
      WHERE a.company_id=$1 AND a.account_id=$2 AND a.level='ad')
    SELECT coalesce(a.id,m.ad_id) AS id, coalesce(a.name,m.ad_id) AS name,
      a.info->>'link' AS link, a.info->>'banner_changed_on' AS changed, a.set_name, a.campaign,
      CASE WHEN a.id IS NULL OR a.info->>'banner_changed_on' >= $3::date::text THEN 'Други / сменени'
           WHEN a.info->>'video' = 'true' THEN 'Видео'
           WHEN (a.info->>'cards')::int > 0 OR (a.info->>'variants')::int > 1 THEN 'Карусел / варианти'
           WHEN coalesce(a.info->>'image','') <> '' OR coalesce(a.info->>'thumb','') <> '' THEN 'Банер'
           ELSE 'Други / сменени' END AS kind,
      coalesce(m.spend,0) AS spend, coalesce(m.impressions,0) AS impressions, coalesce(m.clicks,0) AS clicks, coalesce(m.meta,0) AS meta
    FROM objects a FULL JOIN m ON m.ad_id=a.id`, [companyId(),account,from,to]),
    econOrders({ days: 43 }), getRates(),
    q<{id:string}>(`SELECT id FROM meta_objects WHERE company_id=$1 AND level='ad'`,[companyId()]),
  ]);
  const known = new Set([...objects, ...ads].map(a=>a.id));
  const linked = economics.list.flatMap(o => {
    if(o.src?.channel !== "meta" || o.src?.later) return [];
    const id = exactAd(o.src,known);
    return id ? [{...o,src:{...o.src,ad_id:id}}] : [];
  });
  const reviews=reviewFresh===undefined ? undefined : await reviewHistory(account,to,linked,rateFor(currency,fx),reviewFresh).catch(()=>null);
  const metrics = performance(ads, linked.filter(o => o.day >= from && o.day <= to), rateFor(currency,fx), keep, lang);
  return { from, to, keep, reviews, offers: offerGoals(ads,linked,to,keep,lang), ...reportedPerformance(metrics, tracking) };
}
