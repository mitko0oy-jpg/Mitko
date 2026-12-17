// Memory is rebuilt from the stored daily spend and the latest parcel outcomes.
// No external requests or permanent "winner" flag: a return must change the verdict.
import { observedLabels, visualMemory } from "./visual-memory.mts";
import { visualKey } from "./visual-identity.mts";
import { q } from "./db.mts";
import { companyId } from "./tenant.mts";
import { addDays, sofiaDay } from "./dates.mts";
import { adsetLang, LANG_COUNTRY } from "./countries.mts";
import { getRates, rateFor } from "./fx.mts";

const round = (n: number) => Math.round(n * 100) / 100;
export const MEMORY_DAYS = 90;

export function offerPage(link: string) {
  try {
    const u = new URL(link);
    if (!/^https?:$/.test(u.protocol)) return "";
    return u.host.toLowerCase() + u.pathname.replace(/\/+$/, "");
  } catch { return ""; }
}

type Sample = {
  id: string; name: string; adset: string; set_name: string; campaign: string;
  info: Record<string, any>; angle: string; pattern?: string; first_day: string; last_day: string;
  spend: number; purchases: number; orders: number; delivered: number; returned: number;
};

const priority = { proven: 0, promising: 1, watch: 2, unlinked: 3, costly: 4, returns: 5 };
function verdict(orders: number, delivered: number, returned: number, spend: number, target: number): keyof typeof priority {
  if (!orders) return "unlinked";
  if (returned >= 2 && returned >= delivered) return "returns";
  if (spend > target * orders) return "costly";
  if (orders >= 3 && delivered >= 2 && delivered > returned && delivered * 2 >= orders) return "proven";
  return returned ? "watch" : "promising";
}

// Only merge identical image hashes (or the same Meta creative), with the same market
// and destination. Expiring image URLs, ad names and similar text are not identifiers.
export function rankBanners(rows: Sample[], lang: string, rate: number, target: number, limits?:import("./offer-goals.mts").GoalsByOffer) {
  const groups = new Map<string, { samples: Sample[]; market: string; page: string }>();
  for (const row of rows) {
    const i = row.info;
    if (i.video || i.cards || i.variants > 1 || !(i.image || i.thumb || i.image_hash) || !(row.spend > 0)) continue;
    const language = adsetLang(lang, { link: i.link, name: row.set_name, campaign: row.campaign });
    const market = LANG_COUNTRY[language] || language.toUpperCase();
    const page = offerPage(i.link);
    const identity = i.image_hash ? "img:" + i.image_hash : i.creative_id ? "cr:" + i.creative_id : "ad:" + row.id;
    const key = JSON.stringify([identity, market, page || "set:" + row.adset]);
    if (!groups.has(key)) groups.set(key, { samples: [], market, page });
    groups.get(key)!.samples.push(row);
  }
  return [...groups.values()].map(({ samples, market, page }) => {
    const sum = (k: "orders" | "delivered" | "returned" | "spend" | "purchases") =>
      samples.reduce((s, a) => s + Number(a[k]), 0);
    const orders = sum("orders"), delivered = sum("delivered"), returned = sum("returned");
    const spend = sum("spend") / rate;
    const a = samples.sort((x, y) => y.delivered - x.delivered || y.orders - x.orders || y.spend - x.spend || x.id.localeCompare(y.id))[0];
    const local=limits?.pages.find(p=>p.name===market+" · "+page && p.ready);
    const targetCpa=Math.min(target,local?.target ?? target);
    const image = String(a.info.image || a.info.thumb || "");
    return {
      pattern: samples.every(r => r.pattern === a.pattern) ? a.pattern || "" : "",
      id: a.id, name: a.name, angle: samples.every(r => r.angle === a.angle) ? a.angle || "" : "",
      title: samples.every(r => r.info.title === a.info.title) ? a.info.title || "" : "",
      image: /^https:\/\//i.test(image) ? image : "", full: !!a.info.image, market, page,
      adsets: [...new Set(samples.map(x => x.adset).filter(Boolean))], ads: samples.length,
      first: samples.map(x => x.first_day).sort()[0], last: samples.map(x => x.last_day).sort().at(-1),
      orders, delivered, returned, meta: round(sum("purchases")), spend: round(spend),
      cpa: orders ? round(spend / orders) : null, costDelivered: delivered ? round(spend / delivered) : null,
      targetCpa, signal: verdict(orders, delivered, returned, spend, targetCpa),
    };
  }).sort((a, b) => priority[a.signal] - priority[b.signal] || b.delivered - a.delivered ||
    b.orders - a.orders || (a.cpa ?? Infinity) - (b.cpa ?? Infinity) || b.spend - a.spend || a.id.localeCompare(b.id));
}

export type Banner = ReturnType<typeof rankBanners>[number];

// Attribution here is deliberately stricter than the account report. Only a Meta
// ad ID is sufficient, never a similar name, a campaign or an estimated purchase.
// Aggregate spend BEFORE joining orders. Do not mix days before a creative swap.
export async function bannerMemory(account: string, currency: string, lang: string, target: number, limits?:import("./offer-goals.mts").GoalsByOffer) {
  const to = sofiaDay(Date.now()), from = addDays(to, 1 - MEMORY_DAYS);
  const rows = await q<Sample>(
    `WITH swaps AS (
       SELECT object_id, max((coalesce(decided_at, created_at) AT TIME ZONE 'Europe/Sofia')::date) AS changed
       FROM ads_actions WHERE company_id = $1 AND account_id = $2 AND kind = 'replace'
         AND after->>'mode' = 'same' AND status = 'done' GROUP BY object_id
     ), labels AS (
       SELECT DISTINCT ON (ad_id) ad_id, texts->>'pattern' AS pattern, texts, visual, prompt, overlay, image_hash
       FROM ads_ideas WHERE company_id = $1 AND account_id = $2 AND status = 'launched' AND ad_id IS NOT NULL
       ORDER BY ad_id, id DESC
     ), spend AS (
       SELECT s.ad_id, min(s.day) AS first_day, max(s.day) AS last_day,
              sum(s.spend)::float AS spend, sum(s.purchases)::float AS purchases
       FROM meta_stats s JOIN meta_objects a ON a.company_id = s.company_id AND a.account_id = s.account_id AND a.id = s.ad_id
       LEFT JOIN swaps w ON w.object_id = a.id
       WHERE s.company_id = $1 AND s.account_id = $2 AND a.level = 'ad' AND s.day BETWEEN $3::date AND $4::date
         AND s.day > greatest(w.changed, (a.info->>'banner_changed_on')::date, $3::date - 1)
       GROUP BY s.ad_id HAVING sum(s.spend) > 0
     ), resolved AS MATERIALIZED (
       SELECT o.id, o.stage, o.ordered_at, min(a.id) AS ad_id
       FROM orders o JOIN shops sh ON sh.id = o.shop
       CROSS JOIN LATERAL unnest(ARRAY[trim(o.src->>'extra_id'),trim(o.src->>'ad_id'), trim(o.src->>'ad'),
                                      trim(o.src->>'adset'), trim(o.src->>'campaign')]) AS candidate(id)
       JOIN meta_objects a ON a.id=candidate.id AND a.company_id=$1 AND a.level='ad'
       WHERE sh.company_id=$1 AND o.src->>'channel'='meta' AND o.archived_at IS NULL
         AND coalesce(o.src->>'fine','meta_ads')='meta_ads'
         AND coalesce(o.src->>'ad_conflict','false')<>'true'
         AND coalesce(o.src->>'later','false')<>'true'
         AND candidate.id ~ '^[0-9]{3,30}$'
         AND o.stage NOT IN ('canceled','abandoned','duplicate','archived')
         AND o.ordered_at >= ($3::date::timestamp AT TIME ZONE 'Europe/Sofia')
         AND o.ordered_at < (($4::date + 1)::timestamp AT TIME ZONE 'Europe/Sofia')
       GROUP BY o.id,o.stage,o.ordered_at HAVING min(a.id)=max(a.id)
     ), linked AS (
       SELECT s.ad_id, count(*)::int AS orders, count(*) FILTER (WHERE o.stage = 'delivered')::int AS delivered,
              count(*) FILTER (WHERE o.stage = 'returned')::int AS returned
       FROM resolved o JOIN spend s ON s.ad_id=o.ad_id
       WHERE o.ordered_at >= (s.first_day::timestamp AT TIME ZONE 'Europe/Sofia')
       GROUP BY s.ad_id
     )
     SELECT a.id, a.name, a.adset_id AS adset, t.name AS set_name, c.name AS campaign, a.info,
            CASE WHEN w.changed IS NULL AND NOT (a.info ? 'banner_changed_on') THEN g.angle END AS angle,
            CASE WHEN w.changed IS NULL AND NOT (a.info ? 'banner_changed_on') THEN labels.pattern END AS pattern,
            t.info->'geo' AS geo, t.info->'geoMixed' AS geo_mixed, t.info->>'geoChanged' AS geo_changed,
            CASE WHEN w.changed IS NULL AND NOT (a.info ? 'banner_changed_on') AND nullif(a.info->>'image_hash','') = labels.image_hash
              THEN jsonb_build_object('texts',labels.texts,'visual',labels.visual,'prompt',labels.prompt,
                   'overlay',labels.overlay,'image_hash',labels.image_hash) END AS brief,
            s.first_day::text, s.last_day::text, s.spend, s.purchases, coalesce(l.orders,0) AS orders,
            coalesce(l.delivered,0) AS delivered, coalesce(l.returned,0) AS returned
       FROM spend s JOIN meta_objects a ON a.company_id = $1 AND a.account_id = $2 AND a.id = s.ad_id
       LEFT JOIN linked l ON l.ad_id = a.id
       LEFT JOIN swaps w ON w.object_id = a.id
       LEFT JOIN labels ON labels.ad_id = a.id
       LEFT JOIN meta_objects t ON t.company_id = $1 AND t.account_id = $2 AND t.id = a.adset_id
       LEFT JOIN meta_objects c ON c.company_id = $1 AND c.account_id = $2 AND c.id = a.campaign_id
       LEFT JOIN ads_angles g ON g.company_id = $1 AND g.account_id = $2 AND g.ad_id = a.id`,
    [companyId(), account, from, to],
  );
  const ranked = rankBanners(rows, lang, rateFor(currency, await getRates()), target, limits);
  const visual = visualMemory(rows,lang);
  // One bounded local read. Never request media, AI or older versions here.
  const infoById = new Map(rows.map(row=>[row.id,row.info]));
  const matches = new Map<string,typeof visual.items[number]>();
  for(const item of visual.items){
    const info=infoById.get(item.id);
    if(info && !item.mixed && /^\d{3,30}$/.test(info.creative_id||""))
      matches.set(visualKey(account,item.id,info),item);
  }
  if(matches.size){
    const cached=await q<{key:string,value:unknown}>("SELECT key,value FROM settings WHERE key=ANY($1::text[])",[[...matches.keys()]]);
    for(const entry of cached){
      const item=matches.get(entry.key);
      if(item)item.observed=observedLabels(entry.value,item.format==="Видео");
    }
  }
  return { from, to, target, days: MEMORY_DAYS, visual, rows: ranked, messages: repeatedMessages(ranked).slice(0, 30) };
}

export function relevantBanners(rows: Banner[], set?: string, link?: string) {
  const page = offerPage(link || "");
  return rows.filter(r => (!set || r.adsets.includes(set)) && (!page || r.page === page));
}

// Historical ads may have no planner label. Count matching headlines separately
// from visual patterns, including the cost of the unsuccessful executions.
export function repeatedMessages(rows: Banner[]) {
  const groups = new Map<string, Banner[]>();
  for (const b of rows) {
    const headline = String(b.title || "").normalize("NFKC").toLowerCase().replace(/\s+/gu, " ").trim();
    if (headline.length < 6 || !b.page) continue;
    const k = JSON.stringify([b.market,b.page,headline]);
    if (!groups.has(k)) groups.set(k,[]);
    groups.get(k)!.push(b);
  }
  return [...groups.values()].filter(g => g.length >= 2).map(g => {
    const sum = (k: "orders" | "delivered" | "returned" | "spend") => g.reduce((s,b)=>s+b[k],0);
    const spend = round(sum("spend")), delivered = sum("delivered");
    return { market:g[0].market, page:g[0].page, headline:g[0].title, banners:g.length,
      proven:g.filter(b => b.signal === "proven").length, orders:sum("orders"), delivered, returned:sum("returned"),
      spend, costDelivered:delivered ? round(spend/delivered) : null };
  }).sort((a,b) => b.proven-a.proven || b.delivered-a.delivered || b.spend-a.spend);
}

// The model sees concise, traceable evidence, not signed image URLs or individual orders.
export function planEvidence(rows: Banner[]) {
  const take = (a: Banner) => ({
    ad_id: a.id, ad_sets: a.adsets.slice(0, 8), market: a.market, page: a.page, signal: a.signal, target_cpa_eur:a.targetCpa,
    name: a.name.slice(0, 110), pattern: a.pattern || undefined, angle: a.angle, headline: String(a.title).slice(0, 110),
    ads: a.ads, first: a.first, last: a.last, spend_eur: a.spend, linked_orders: a.orders,
    delivered: a.delivered, returned: a.returned, cpa_eur: a.cpa, cost_per_delivery_eur: a.costDelivered,
  });
  return {
    repeated_headlines: repeatedMessages(rows).slice(0,8),
    examples: rows.filter(a => a.signal === "proven" || a.signal === "promising").slice(0, 10).map(take),
    caution: rows.filter(a => a.signal === "costly" || a.signal === "returns").sort((a,b) => b.spend - a.spend).slice(0, 5).map(take),
  };
}

type Concept = { adset_id?: string; hook?: string; visual?: string; image_prompt?: string; angle?: string; overlay?: string };
const clean = (x: unknown) => String(x || "").slice(0, 4000).normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

function alike(a: unknown, b: unknown) {
  const x = clean(a), y = clean(b);
  if (!x || !y) return false;
  if (x === y) return true;
  const left = new Set(x.split(" ")), right = new Set(y.split(" "));
  if (Math.min(left.size, right.size) < 5) return false;
  const shared = [...left].filter(word => right.has(word)).length;
  return shared / (left.size + right.size - shared) >= 0.8;
}

// Deliberately compare the scene, not just the angle. A successful message can
// inspire a genuinely different demonstration. No paid retries to fill a batch.
export function distinctIdeas<T extends Concept>(proposals: T[], recent: Concept[], n: number) {
  const accepted: T[] = [];
  let skipped = 0;
  for (const idea of proposals.slice(0, 20)) {
    if (!idea || !clean(idea.angle) || !clean(idea.image_prompt || idea.visual)) continue;
    const duplicate = [...accepted, ...recent].some(prev =>
      prev.adset_id === idea.adset_id && (alike(prev.visual, idea.visual) ||
      alike(prev.image_prompt, idea.image_prompt) || (alike(prev.hook, idea.hook) &&
        (alike(prev.angle, idea.angle) || alike(prev.overlay, idea.overlay)))));
    if (duplicate) { skipped++; continue; }
    accepted.push(idea);
    if (accepted.length === n) break;
  }
  return { accepted, skipped };
}
