// Откъде идват поръчките (like RevOrder's Attribution, but by the parcels really taken – cash on delivery):
//  - attributeOrders(): each new order is tied once to the visit and the ad it came from (through the order form it
//    was typed in: the lead with the same phone, opened up to a day before the order) and the result is written in
//    orders.src, because the visits are deleted after 2 days and the leads after 30.
//  - rollupVisits(): today's and yesterday's visits are counted per landing page, channel and campaign into
//    visit_days, which is kept (the history of the pages).
//  - report(): orders, taken, sent back and money by channel, campaign, ad set, ad and landing page.
import { notBlocked } from "./blocked.mts";
import { q } from "./db.mts";
import { inCompany } from "./tenant.mts";
import { channelOf, CHANNELS } from "./visits.mts";

const P9 = (col: string) => `right(regexp_replace(${col}, '\\D', '', 'g'), 9)`;

/** The channel from what is known: the visit's source, else the utm_source / click id of the ad. */
export function channelFrom(source: string, utm: any): string {
  if (source) return channelOf(source);
  if (!utm || utm.later) return "unknown";
  if (utm.ck === "fbclid") return "meta";
  if (utm.ck === "gclid") return "google_ads";
  if (utm.ck === "ttclid") return "tiktok";
  return utm.s ? channelOf(utm.s) : "unknown";
}

/** An ad of its own: a campaign / ad from the utm parameters, or a paid medium. (Facebook adds fbclid to every
 * link, the posts and the groups too, so fbclid alone does not make an ad; Google's gclid and TikTok's ttclid do.) */
const isAd = (utm: any) => !!utm && !utm.later && (!!(utm.c || utm.id || utm.aid || utm.n || utm.t) || /paid|cpc|ppc|^ads?$|cpm/i.test(utm.m || ""));

/** The finer channel for Път на клиента: Meta and TikTok split into ads and the rest (posts, groups, bio links). */
export function fineChannel(source: string, utm: any): string {
  const ch = channelFrom(source, utm);
  if (ch === "meta") return isAd(utm) ? "meta_ads" : "meta_org";
  if (ch === "tiktok") return isAd(utm) || utm?.ck === "ttclid" ? "tiktok_ads" : "tiktok_org";
  return ch;
}

/** The fine channel of an order attributed before the split (src without `fine`). */
export function fineOfSrc(src: any): string {
  if (!src) return "before";
  if (src.fine) return src.fine;
  const ch = src.channel || "unknown";
  if (ch === "meta") return !src.later && (src.campaign || src.ad || src.ad_id || src.extra_id || /paid|cpc|ppc/i.test(src.medium || "")) ? "meta_ads" : "meta_org";
  if (ch === "tiktok") return src.campaign || src.ad ? "tiktok_ads" : "tiktok_org";
  return ch;
}

export function srcOf(lead: any, orderedAt?: string | Date): Record<string, unknown> {
  // Same shop and session only. A partial checkout payload can omit a tag
  // received on the landing page. Never combine contradictory visits.
  const a = lead.vutm, b = lead.utm;
  const mismatch = a?.conflict || b?.conflict || (a && b && (
    !!a.later !== !!b.later ||
    ["id", "aid", "s", "m", "c", "t", "n", "ck"].some(key => a[key] && b[key] && a[key] !== b[key])));
  const utm = a && b && !a.later && !b.later && !mismatch ? { ...a, ...b } : b || a || null;
  // A Meta referrer with a non-Meta click key or an explicit competing source
  // is not proof of a Meta ad. Neither field may override the other.
  const channels = [lead.vsource && channelOf(lead.vsource),utm?.s && channelOf(utm.s),
    utm?.ck && channelFrom("",{ck:utm.ck})].filter(Boolean);
  const conflict = mismatch || (channels.includes("meta") &&
    channels.some(c=>["google_ads","search","tiktok","email","sms","viber"].includes(c)));
  const src: Record<string, unknown> = { channel: channelFrom(lead.vsource || "", utm), fine: fineChannel(lead.vsource || "", utm) };
  if (lead.vsource) src.source = lead.vsource;
  if (conflict) src.ad_conflict = true;
  if (utm && !conflict && !utm.later) {
    if (utm.c) src.campaign = utm.c;
    if (utm.t) src.adset = utm.t;
    if (utm.n) src.ad = utm.n;
    if (utm.id) src.ad_id = utm.id;
    if (utm.aid) src.extra_id=utm.aid;
  }
  if (utm) {
    if (utm.m) src.medium = utm.m;
    if (utm.s) src.utm_source = utm.s;
    if (utm.later) src.later = true;
  }
  const page = lead.landing || lead.path?.[0] || lead.page;
  if (page) src.page = String(page).slice(0, 200);
  // Път на клиента: the browser's visits up to the order (c.js pr_trail) and the pages of the last one.
  const trail = Array.isArray(lead.trail) ? lead.trail : [];
  if (trail.length) {
    const first = trail[0];
    src.touches = trail.length;
    src.trail = trail.map((x: any) => fineChannel(x.s || "", x.u || null));
    // Only numeric candidates and visit times, without click keys, URLs or
    // customer details. Resolve against known ads when the report is read.
    src.ad_path=trail.slice(0,8).map((x:any,i:number)=>{
      if(src.trail[i]!=="meta_ads" || x.u?.later)return null;
      const ids=[...new Set([x.u?.aid,x.u?.id,x.u?.n,x.u?.t,x.u?.c].filter(v=>typeof v==="string"&&/^\d{3,30}$/.test(v)))];
      return ids.length?{t:x.t,ids}:null;
    });
    src.first = {
      fine: src.trail[0],
      captured:true,
      ...(first.u?.aid ? {extra_id:first.u.aid} : {}),
      ...(/^\d{3,30}$/.test(first.u?.id) ? {ad_id:first.u.id} : {}),
      ...(/^\d{3,30}$/.test(first.u?.n) ? {ad:first.u.n} : {}),
      ...(/^\d{3,30}$/.test(first.u?.t) ? {adset:first.u.t} : {}),
      at: new Date(first.t * 1000).toISOString(),
      ...(first.p ? { page: String(first.p).slice(0, 80) } : {}),
      ...(first.u?.c ? { campaign: String(first.u.c).slice(0, 120) } : {}),
    };
    const end = orderedAt ? new Date(orderedAt).getTime() : Date.now();
    src.days = Math.max(0, Math.round(((end - first.t * 1000) / 86400e3) * 100) / 100);
  }
  if (Array.isArray(lead.path) && lead.path.length) src.path = lead.path.slice(0, 12);
  return src;
}

export async function attributeOrders(deadline: number) {
  const done = { tied: 0, phone: 0, unknown: 0 };
  const orders = await q<any>(
    `SELECT o.id, o.shop, o.phone, o.email, o.source, o.ordered_at, o.lead_id FROM orders o
      WHERE ${inCompany("o.shop")} AND o.src IS NULL AND o.stage <> 'abandoned' AND o.ordered_at > now() - interval '4 days'
      ORDER BY o.ordered_at LIMIT 200`,
  );
  for (const o of orders) {
    if (Date.now() > deadline) break;
    let src: Record<string, unknown> | null = null;
    let mk: unknown = null; // Сигнал към Meta: the click keys of the order form (capi.mts)
    if (o.source === "phone") {
      src = { channel: "calls" };
      done.phone++;
    } else if (o.source === "shop") {
      const [lead] = await q<any>(
        `SELECT l.page, l.utm, l.trail, l.path, l.mk, v.source AS vsource, v.utm AS vutm, v.landing
           FROM leads l LEFT JOIN visits v ON v.shop = l.shop AND v.sid = l.sid
          WHERE ${inCompany("l.shop")} AND l.shop = $4 AND NOT l.known
            AND ((l.phone <> '' AND $1 <> '' AND ${P9("l.phone")} = ${P9("$1")})
              OR ((l.phone = '' OR $1 = '') AND l.email <> '' AND lower($2) = l.email))
            AND l.last_at <= $3::timestamptz + interval '10 minutes'
            AND l.first_at BETWEEN $3::timestamptz - interval '1 day' AND $3::timestamptz + interval '10 minutes'
          ORDER BY (l.phone <> '' AND $1 <> '') DESC, l.last_at DESC, l.id DESC LIMIT 1`,
        [o.phone || "", o.email || "", o.ordered_at, o.shop],
      );
      if (lead) {
        src = srcOf(lead, o.ordered_at);
        mk = lead.mk || null;
        done.tied++;
      } else if (Date.parse(o.ordered_at) < Date.now() - 2 * 3600e3) {
        // The order form never reached us (no c.js on that page, or typed too fast): not known, and not asked again.
        src = { channel: "unknown" };
        done.unknown++;
      }
    } else if (o.source === "abandoned" && o.lead_id) {
      // An abandoned cart confirmed into an order: its own cart knows where it came from.
      const [lead] = await q<any>(
        `SELECT l.page, l.utm, l.trail, l.path, l.mk, v.source AS vsource, v.utm AS vutm, v.landing
           FROM leads l LEFT JOIN visits v ON v.shop = l.shop AND v.sid = l.sid WHERE l.id = $1 AND l.shop = $2 AND ${inCompany("l.shop")}`,
        [o.lead_id, o.shop],
      );
      src = lead ? { ...srcOf(lead, o.ordered_at), recovered: true } : { channel: "unknown", recovered: true };
      mk = lead?.mk || null;
      if (lead) done.tied++;
    } else {
      src = { channel: "manual" };
    }
    if (src) await q("UPDATE orders SET src = $2::jsonb, mk = coalesce(mk, $3::jsonb) WHERE id = $1 AND src IS NULL", [o.id, JSON.stringify(src), mk ? JSON.stringify(mk) : null]);
  }
  return done;
}

/** Today's and yesterday's visits (Sofia days) per shop, landing page, channel and campaign. Earlier days are kept as they are. */
export async function rollupVisits() {
  const rows = await q<any>(
    `SELECT v.shop, (v.first_at AT TIME ZONE 'Europe/Sofia')::date::text AS day, coalesce(nullif(v.landing, ''), v.page) AS landing,
            v.source, coalesce(v.utm->>'c', '') AS campaign, v.utm->>'ck' AS ck, v.utm->>'s' AS us,
            count(*)::int AS visits, array_agg(DISTINCT coalesce(nullif(v.vid, ''), v.sid)) AS people,
            count(*) FILTER (WHERE v.reached IN ('checkout', 'filling', 'ordered'))::int AS checkout,
            count(*) FILTER (WHERE v.reached IN ('filling', 'ordered'))::int AS filling,
            count(*) FILTER (WHERE v.reached = 'ordered')::int AS ordered
       FROM visits v
      WHERE ${inCompany("v.shop")} AND v.first_at >= ((now() AT TIME ZONE 'Europe/Sofia')::date - 1) AT TIME ZONE 'Europe/Sofia'
      GROUP BY 1, 2, 3, 4, 5, 6, 7`,
  );
  // The same landing, channel and campaign from different sources (fbclid / utm_source=fb …) are one row.
  const agg = new Map<string, any>();
  for (const r of rows) {
    const channel = channelFrom(r.source || "", r.ck || r.us ? { ck: r.ck, s: r.us } : null);
    const landing = String(r.landing || "/").slice(0, 200);
    const key = [r.shop, r.day, landing, channel, r.campaign].join("\u0001");
    const a = agg.get(key) || { shop: r.shop, day: r.day, landing, channel, campaign: String(r.campaign).slice(0, 120), visits: 0, people: new Set(), checkout: 0, filling: 0, ordered: 0 };
    a.visits += r.visits;
    for (const p of r.people || []) a.people.add(p);
    a.checkout += r.checkout;
    a.filling += r.filling;
    a.ordered += r.ordered;
    agg.set(key, a);
  }
  await q(
    `DELETE FROM visit_days WHERE ${inCompany("shop")} AND day >= (now() AT TIME ZONE 'Europe/Sofia')::date - 1`,
  );
  const list = [...agg.values()];
  for (let i = 0; i < list.length; i += 200) {
    const part = list.slice(i, i + 200);
    const params: unknown[] = [];
    const values = part.map((a) => {
      params.push(a.shop, a.day, a.landing, a.channel, a.campaign, a.visits, a.people.size, a.checkout, a.filling, a.ordered);
      const n = params.length;
      return `($${n - 9}, $${n - 8}::date, $${n - 7}, $${n - 6}, $${n - 5}, $${n - 4}, $${n - 3}, $${n - 2}, $${n - 1}, $${n})`;
    });
    await q(
      `INSERT INTO visit_days (shop, day, landing, channel, campaign, visits, people, checkout, filling, ordered) VALUES ${values.join(", ")}
       ON CONFLICT (shop, day, landing, channel, campaign) DO UPDATE SET visits = excluded.visits, people = excluded.people,
         checkout = excluded.checkout, filling = excluded.filling, ordered = excluded.ordered`,
      params,
    );
  }
  return { rows: list.length };
}

const LABEL: Record<string, string> = { ...Object.fromEntries(CHANNELS), unknown: "Неизвестно", manual: "Ръчно въведени", pending: "Още се търси", before: "Преди проследяването" };
// Orders without a source: still looked for (the last 4 days) or from before the tracking began (never looked for).
const CH = `coalesce(o.src->>'channel', CASE WHEN o.ordered_at < now() - interval '4 days' THEN 'before' ELSE 'pending' END)`;

/** The report for the days from–to (Sofia), all shops of the company or one. */
export async function report(from: string, to: string, shop = "") {
  const params: unknown[] = [from, to];
  let shopSql = "";
  if (shop) {
    params.push(shop);
    shopSql = ` AND o.shop = $${params.length}`;
  }
  const inRange = `(o.ordered_at AT TIME ZONE 'Europe/Sofia')::date BETWEEN $1::date AND $2::date`;
  const m = `count(*)::int AS orders,
             count(*) FILTER (WHERE o.stage = 'delivered')::int AS delivered,
             count(*) FILTER (WHERE o.stage = 'returned')::int AS returned,
             count(*) FILTER (WHERE o.stage = 'canceled')::int AS canceled,
             count(*) FILTER (WHERE o.stage IN ('new', 'prepared', 'shipped', 'at_office'))::int AS open,
             coalesce(sum(o.total_eur), 0)::float AS sum,
             coalesce(sum(o.total_eur) FILTER (WHERE o.stage = 'delivered'), 0)::float AS taken`;
  const base = `FROM orders o WHERE ${inCompany("o.shop")} AND ${inRange} AND o.stage NOT IN ('abandoned', 'duplicate', 'archived') AND ${notBlocked()}${shopSql}`;
  const [channels, ads, pages, visits] = await Promise.all([
    q<any>(`SELECT ${CH} AS channel, ${m} ${base} GROUP BY 1 ORDER BY orders DESC`, params),
    q<any>(
      `SELECT ${CH} AS channel, coalesce(o.src->>'campaign', '') AS campaign, coalesce(o.src->>'adset', '') AS adset,
              coalesce(o.src->>'ad', '') AS ad, coalesce(o.src->>'extra_id', o.src->>'ad_id') AS ad_id, ${m}
         ${base} AND NOT (o.src ? 'later' OR o.src ? 'ad_conflict')
           AND (o.src ? 'campaign' OR o.src ? 'ad' OR o.src ? 'ad_id' OR o.src ? 'extra_id')
         GROUP BY 1, 2, 3, 4, 5 ORDER BY orders DESC LIMIT 300`,
      params,
    ),
    q<any>(`SELECT o.shop, coalesce(o.src->>'page', '') AS page, ${m} ${base} AND o.src ? 'page' GROUP BY 1, 2 ORDER BY orders DESC LIMIT 200`, params),
    q<any>(
      `SELECT d.shop, d.landing, sum(d.visits)::int AS visits, sum(d.people)::int AS people, sum(d.checkout)::int AS checkout,
              sum(d.filling)::int AS filling, sum(d.ordered)::int AS ordered,
              jsonb_object_agg(d.channel, d.people) FILTER (WHERE d.channel IS NOT NULL) AS by_channel
         FROM (SELECT shop, landing, channel, sum(visits) AS visits, sum(people) AS people, sum(checkout) AS checkout, sum(filling) AS filling, sum(ordered) AS ordered
                 FROM visit_days WHERE ${inCompany("shop")} AND day BETWEEN $1::date AND $2::date${shop ? ` AND shop = $3` : ""}
                GROUP BY 1, 2, 3) d
        GROUP BY 1, 2 ORDER BY people DESC LIMIT 200`,
      params,
    ),
  ]);
  const round = (r: any) => ({ ...r, sum: Math.round(r.sum * 100) / 100, taken: Math.round(r.taken * 100) / 100 });
  const total = channels.reduce((a, r) => a + r.orders, 0);
  const before = channels.filter((r) => r.channel === "before").reduce((a, r) => a + r.orders, 0);
  const tracked = total - before;
  const known = channels.filter((r) => !["unknown", "pending", "manual", "before"].includes(r.channel)).reduce((a, r) => a + r.orders, 0);
  const withAd = ads.reduce((a, r) => a + r.orders, 0);
  // Orders per landing page next to its visits: the page key is the path, the visits know their shop.
  const byPage = new Map(pages.map((p) => [`${p.shop}\u0001${p.page}`, round(p)]));
  return {
    from,
    to,
    labels: LABEL,
    coverage: { total, before, tracked, known, withAd, pct: tracked ? Math.round((known / tracked) * 1000) / 10 : null },
    channels: channels.map(round),
    ads: ads.map(round),
    pages: visits.map((v) => ({ ...v, orders: byPage.get(`${v.shop}\u0001${v.landing}`) || null })),
    pagesNoVisits: pages.filter((p) => !visits.some((v) => v.shop === p.shop && v.landing === p.page)).map(round),
  };
}
