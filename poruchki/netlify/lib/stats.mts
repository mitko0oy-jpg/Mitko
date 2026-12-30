import {outdated} from "./reliable-read.mts";
// Numbers for the dashboard. All money in EUR, all days in Sofia time.
// Canceled orders remain available in the breakdown, outside order totals.
import { attentionCount, callsCost, smsCost } from "./calls.mts";
import { addDays, daysBetween, sofiaDay } from "./dates.mts";
import { one, q } from "./db.mts";
import { getRates, rateFor } from "./fx.mts";
import { companyId } from "./tenant.mts";
import { STAGES } from "./orders.mts";
import { notBlocked } from "./blocked.mts";
import { countOpenLeads } from "./leads.mts";
import { printQueue } from "./waybills.mts";
import { accSettings, companyShops, DELIVERED_AT, NOT_COD_SQL, shopAcc } from "./sales.mts";

/** `region`: "bg" / "abroad" (the market), or a country code („SK“) = the shops of that country. `courier`: speedy / econt / other. */
export type Filter = { from: string; to: string; region?: string; shop?: string; courier?: string };
type Cell = { n: number; sum: number };

// What the numbers are limited to: a market, the shops of a country, one shop, a courier.
type Scope = { region?: string; shop?: string; shops?: string[] | null; courier?: string };
const COURIERS = ["speedy", "econt", "other"];

/** A country code becomes the list of its shops – the country as in Счетоводство (set there, or BG for the shops in Bulgaria). */
export async function resolveScope(f: { region?: string; shop?: string; courier?: string }): Promise<Scope> {
  const region = String(f.region || "");
  const courier = COURIERS.includes(String(f.courier || "")) ? String(f.courier) : "";
  const shop = String(f.shop || "");
  if (!/^[A-Z]{2}$/.test(region)) return { region: region === "bg" || region === "abroad" ? region : "", shop, shops: null, courier };
  const [set, shops] = await Promise.all([accSettings(), companyShops()]);
  return { region: "", shop, shops: shops.filter((s) => s.active && shopAcc(set, s).country === region).map((s) => s.id), courier };
}

/** The SQL for a scope (the shop is `s`, the order `o`); its values are added to `params`. */
export function scopeParts(f: Scope, params: unknown[]) {
  const parts = ["s.active", `s.company_id = ${companyId()}`];
  const add = (sql: string, v: unknown) => {
    params.push(v);
    parts.push(sql.replace("?", `$${params.length}`));
  };
  if (f.region === "bg" || f.region === "abroad") add("s.region = ?", f.region);
  if (f.shops) add("o.shop = ANY(?::text[])", f.shops);
  if (f.shop) add("o.shop = ?", f.shop);
  // The same as the courier filter in Поръчки.
  if (f.courier === "speedy" || f.courier === "econt") add("coalesce(o.courier, o.delivery->>'courier') = ?", f.courier);
  if (f.courier === "other") parts.push("coalesce(o.courier, o.delivery->>'courier', '') NOT IN ('speedy', 'econt')");
  return parts;
}

// Pieces in an order (a line without a clear number is one piece).
const ITEMS_N = `CROSS JOIN LATERAL (SELECT coalesce(sum(CASE WHEN (it->>'qty') ~ '^[0-9]+([.][0-9]+)?$' THEN (it->>'qty')::numeric ELSE 1 END), 0) AS n
    FROM jsonb_array_elements(CASE WHEN jsonb_typeof(o.items) = 'array' THEN o.items ELSE '[]'::jsonb END) it) qn`;

/**
 * „Без движение“: an order that still looks open but nothing has happened to it for weeks – new without a waybill
 * for 14+ days, or on the way with no news from the courier for 21+ days. Usually it was handled somewhere else
 * (Middleware, by phone, abroad) and never closed here. Not in „Още не са приключили“; filter `stale=1` in Поръчки.
 */
export const STALE_DAYS = { new: 14, shipped: 21 };
export const STALE_SQL = `(o.archived_at IS NULL AND (
    (o.stage = 'new' AND o.tracking_no IS NULL AND o.ordered_at < now() - interval '${STALE_DAYS.new} days')
    OR (o.stage IN ('prepared', 'shipped') AND coalesce(o.parcel_at, o.sent_at, o.ordered_at) < now() - interval '${STALE_DAYS.shipped} days')))`;
const OPEN_SQL = "o.stage IN ('new', 'prepared', 'shipped', 'at_office')";

function where(f: { from: string; to: string } & Scope) {
  const params: unknown[] = [f.from, f.to];
  // Abandoned carts are not orders: never in the numbers.
  const parts = ["o.day BETWEEN $1 AND $2", ...scopeParts(f, params), "o.stage NOT IN ('abandoned', 'duplicate')", notBlocked()];
  return { sql: parts.join(" AND "), params };
}

const emptyStages = () => Object.fromEntries(STAGES.map((s) => [s, { n: 0, sum: 0 }])) as Record<string, Cell>;
const round = (x: number) => Math.round(x * 100) / 100;

function totalsOf(stages: Record<string, Cell>) {
  const all = { n:0, sum:0 };
  for (const [stage, c] of Object.entries(stages)) {
    if (["abandoned","duplicate","canceled"].includes(stage)) continue;
    all.n += c.n;
    all.sum += c.sum;
  }
  const done = stages.delivered.n + stages.returned.n;
  return {
    orders: all.n,
    sum: round(all.sum),
    // Of the parcels that already have an outcome, how many were taken.
    takenRate: done ? Math.round((stages.delivered.n / done) * 1000) / 10 : null,
  };
}


// What happened on the days themselves (not to the orders made on them): parcels the customers took – by the day
// they took them (DELIVERED_AT, as in Счетоводство), sent back – by the courier's last status, and sent – by sent_at.
const RETURNED_AT = "coalesce(CASE WHEN o.manual_stage = 'returned' THEN o.manual_stage_at END, o.parcel_at, o.ordered_at)";
const sofiaDate = (col: string) => `(${col} AT TIME ZONE 'Europe/Sofia')::date`;

async function happened(from: string, to: string, extra: Scope, byDay = false) {
  const params: unknown[] = [from, to];
  const parts = scopeParts(extra, params);
  const base = `FROM orders o JOIN shops s ON s.id = o.shop WHERE ${parts.join(" AND ")}`;
  const between = (col: string) => `${sofiaDate(col)} BETWEEN $1::date AND $2::date`;
  const [got, back, sent] = await Promise.all([
    q<any>(`SELECT ${byDay ? `${sofiaDate(DELIVERED_AT)}::text AS day, ` : ""}count(*)::int AS n, coalesce(sum(o.total_eur), 0)::float AS sum,
       count(*) FILTER(WHERE NOT coalesce(${NOT_COD_SQL},o.paid,false))::int AS cod_n,
       coalesce(sum(o.total_eur) FILTER(WHERE NOT coalesce(${NOT_COD_SQL},o.paid,false)),0)::float AS cod_sum ${base} AND o.stage = 'delivered' AND ${between(DELIVERED_AT)}${byDay ? " GROUP BY 1" : ""}`, params),
    q<any>(`SELECT ${byDay ? `${sofiaDate(RETURNED_AT)}::text AS day, ` : ""}count(*)::int AS n, coalesce(sum(o.total_eur), 0)::float AS sum ${base} AND o.stage = 'returned' AND ${between(RETURNED_AT)}${byDay ? " GROUP BY 1" : ""}`, params),
    q<any>(`SELECT ${byDay ? `${sofiaDate("o.sent_at")}::text AS day, ` : ""}count(*)::int AS n,coalesce(sum(o.total_eur),0)::float AS sum ${base} AND o.sent_at IS NOT NULL AND o.stage IN ('shipped','at_office','delivered','returned') AND ${between("o.sent_at")}${byDay ? " GROUP BY 1" : ""}`, params),
  ]);
  const cell = (r: any) => ({ n: r?.n || 0, sum: round(r?.sum || 0) });
  if (!byDay) return { got: cell(got[0]), back: cell(back[0]), sent: sent[0]?.n || 0, shipped:cell(sent[0]),cod:cell({n:got[0]?.cod_n,sum:got[0]?.cod_sum}) };
  const days: Record<string, { got: Cell; back: Cell; sent: number }> = {};
  const day = (d: string) => (days[d] ||= { got: { n: 0, sum: 0 }, back: { n: 0, sum: 0 }, sent: 0 });
  for (const r of got) day(r.day).got = cell(r);
  for (const r of back) day(r.day).back = cell(r);
  for (const r of sent) day(r.day).sent = r.n;
  return days;
}

const HM = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Sofia", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
/** How much of today (Sofia) has gone: 0…1. */
function sofiaDayShare() {
  const [h, m] = HM.format(new Date()).split(":").map(Number);
  return Math.min(1, Math.max(0, (h * 60 + m) / 1440));
}

/** Meta spend in EUR for the days (all ad accounts; null = Meta not connected). `lastDayShare` – only that part of the last day. */
async function metaSpend(from: string, to: string, lastDayShare = 1): Promise<number | null> {
  const linked = await one<any>("SELECT count(*)::int AS n FROM meta_accounts WHERE company_id = $1", [companyId()]).catch(() => null);
  if (!linked?.n) return null;
  const [rows, rates] = await Promise.all([
    q<any>(
      `SELECT a.currency, coalesce(sum(st.spend) FILTER (WHERE st.day < $3::date), 0)::float AS full, coalesce(sum(st.spend) FILTER (WHERE st.day = $3::date), 0)::float AS last
         FROM meta_stats st JOIN meta_accounts a ON a.company_id = st.company_id AND a.id = st.account_id
        WHERE st.company_id = $1 AND st.day BETWEEN $2::date AND $3::date GROUP BY 1`,
      [companyId(), from, to],
    ),
    getRates(),
  ]);
  if (!rows.length) return null;
  return round(rows.reduce((a, r) => a + (r.full + r.last * lastDayShare) / rateFor(r.currency, rates), 0));
}

/** The shops a scope covers (for what is not tied to an order: SMS to carts, calls). null = all. */
async function shopsOfScope(f: Scope): Promise<string[] | null> {
  if (f.shop) return [f.shop];
  if (f.shops) return f.shops;
  if (f.region) return (await q<any>("SELECT id FROM shops WHERE company_id = $1 AND region = $2", [companyId(), f.region])).map((r) => r.id);
  return null;
}

/**
 * What the orders of the period cost: the courier (its price for the parcels), the goods (the warehouse's cost price, for the taken
 * and the ones still on the way – not the returned or cancelled), and in the days of the period: Meta ads (only for all shops – an ad
 * account is not one shop), SMS (EUR) and the AI calls (ElevenLabs credits – not in the sum). `cutoff` – only orders made before it.
 */
async function costsFor(f: { from: string; to: string } & Scope, cutoff: string | null, lastDayShare = 1) {
  const w = where(f);
  const cut = cutoff ? ` AND o.ordered_at <= ${cutoff}` : "";
  const base = `FROM orders o JOIN shops s ON s.id = o.shop WHERE ${w.sql}${cut}`;
  const cParams = [...w.params, companyId()];
  const smsShops = f.courier ? undefined : await shopsOfScope(f);
  const [courier, cogs, ads, sms, calls] = await Promise.all([
    one<any>(
      `SELECT coalesce(sum(o.courier_cost), 0)::float AS sum, count(*) FILTER (WHERE o.courier_cost IS NOT NULL)::int AS n,
              count(*) FILTER (WHERE o.courier_cost IS NULL AND o.tracking_no IS NOT NULL AND o.stage NOT IN ('canceled', 'new'))::int AS missing
         ${base} AND o.stage <> 'canceled'`,
      w.params,
    ),
    one<any>(
      `WITH c AS (SELECT lower(btrim(l.product)) AS p, sum(l.units * i.unit_cost)::float AS cost
                    FROM stock_links l JOIN stock_items i ON i.id = l.item_id WHERE i.company_id = $${cParams.length} GROUP BY 1)
       SELECT coalesce(sum(x.qty * c.cost) FILTER (WHERE o.stage = 'delivered'), 0)::float AS taken,
              coalesce(sum(x.qty * c.cost) FILTER (WHERE o.stage <> 'delivered'), 0)::float AS open,
              count(DISTINCT x.name) FILTER (WHERE c.cost IS NULL AND NOT x.digital)::int AS missing
         FROM orders o JOIN shops s ON s.id = o.shop
        CROSS JOIN LATERAL (SELECT lower(btrim(it->>'name')) AS name, coalesce(it->>'digital', '') = 'true' AS digital,
                                   CASE WHEN (it->>'qty') ~ '^[0-9]+([.][0-9]+)?$' THEN (it->>'qty')::numeric ELSE 1 END AS qty
                              FROM jsonb_array_elements(CASE WHEN jsonb_typeof(o.items) = 'array' THEN o.items ELSE '[]'::jsonb END) it) x
         LEFT JOIN c ON c.p = x.name
        WHERE ${w.sql}${cut} AND o.stage IN ('delivered', 'new', 'prepared', 'shipped', 'at_office') AND o.archived_at IS NULL AND NOT ${STALE_SQL}`,
      cParams,
    ),
    f.region || f.shop || f.shops || f.courier ? Promise.resolve(undefined) : metaSpend(f.from, f.to, lastDayShare),
    smsShops === undefined ? Promise.resolve(null) : smsCost(f.from, f.to, smsShops).catch(() => null),
    smsShops === undefined ? Promise.resolve(null) : callsCost(f.from, f.to, smsShops).catch(() => null),
  ]);
  const c = {
    courier: { sum: round(courier?.sum || 0), n: courier?.n || 0, missing: courier?.missing || 0 },
    // undefined: not for a part of the shops; null: Meta is not connected.
    ads: ads === undefined ? null : ads,
    adsScoped: ads === undefined,
    sms,
    calls,
    cogs: { taken: round(cogs?.taken || 0), open: round(cogs?.open || 0), missing: cogs?.missing || 0 },
    total: 0,
  };
  c.total = round(c.courier.sum + (c.ads || 0) + (c.sms?.cost || 0) + c.cogs.taken + c.cogs.open);
  return c;
}

async function sourceHealth(f: Scope, includeAds:boolean){
  const [shops,ads]=await Promise.all([
    q<any>("SELECT id,label,region,synced_at,last_error FROM shops WHERE active AND company_id=$1",[companyId()]),
    includeAds?q<any>("SELECT name AS label,synced_at,last_error FROM meta_accounts WHERE company_id=$1 AND (synced_at IS NOT NULL OR last_error IS NOT NULL)",[companyId()]):Promise.resolve([])
  ]);
  const selected=shops.filter(s=>(!f.region||f.region===s.region)&&(!f.shop||f.shop===s.id)&&(!f.shops||f.shops.includes(s.id)));
  const warnings=(rows:any[])=>rows.filter(r=>outdated(r)).map(r=>({label:r.label,at:r.synced_at}));
  return {orders:warnings(selected),meta:warnings(ads),last:selected.map(r=>r.synced_at).filter(Boolean).sort((a,b)=>Date.parse(b)-Date.parse(a))[0]||null};
}

async function monitor(f:Scope & {from:string;to:string},finance:boolean) {
  const values:unknown[]=[];
  const cond=scopeParts(f,values).join(" AND ");
  const age="1 + ((now() AT TIME ZONE 'Europe/Sofia')::date - (o.office_since AT TIME ZONE 'Europe/Sofia')::date)";
  const scoped=!!(f.shop||f.shops||f.region||f.courier);
  const [office,bank]=await Promise.all([
    q(`SELECT ${age} AS day,count(*)::int AS n,sum(o.total_eur)::float AS sum FROM orders o JOIN shops s ON s.id=o.shop
        WHERE ${cond} AND o.stage='at_office' AND o.archived_at IS NULL AND o.office_since IS NOT NULL AND ${age} IN (6,7)
        GROUP BY 1 ORDER BY 1`,values),
    !finance||scoped?null:one(`SELECT sum(amount) FILTER(WHERE day=$4::date)::float AS today,
        sum(amount) FILTER(WHERE day BETWEEN $2::date AND $3::date)::float AS period
        FROM acc_bank WHERE company_id=$1 AND currency='EUR' AND amount>0 AND category IN ('cod_econt','cod_speedy','cod_abroad')
        AND (day BETWEEN $2::date AND $3::date OR day=$4::date)`,[companyId(),f.from,f.to,sofiaDay(new Date())]).catch(()=>null)
  ]);
  return {office,bank,scoped};
}

export async function dashboard(f0: Filter,finance=true) {
  const f = { ...f0, ...(await resolveScope(f0)) };
  const w = where(f);
  const base = `FROM orders o JOIN shops s ON s.id = o.shop WHERE ${w.sql}`;
  // The period before, as long as this one; while this one is not over (it ends today), only up to the same moment.
  const len = daysBetween(f.from, f.to) + 1;
  const todayIs = sofiaDay(new Date());
  const pf = { ...f, from: addDays(f.from, -len), to: addDays(f.to, -len) };
  const cutoff = f.to >= todayIs ? `now() - interval '${len} days'` : null;
  const dayShare = cutoff ? sofiaDayShare() : 1;
  const pw = where(pf);
  const [byStage, byShop, byDay, products, refused, open, money, costs, prevTotals, prevCosts] = await Promise.all([
    q<any>(`SELECT o.stage, count(*)::int AS n, coalesce(sum(o.total_eur), 0)::float AS sum ${base} GROUP BY o.stage`, w.params),
    q<any>(`SELECT o.shop, o.stage, count(*)::int AS n, coalesce(sum(o.total_eur), 0)::float AS sum ${base} GROUP BY o.shop, o.stage`, w.params),
    q<any>(`SELECT o.day::text AS day, o.stage, count(*)::int AS n, coalesce(sum(o.total_eur), 0)::float AS sum ${base} GROUP BY o.day, o.stage ORDER BY o.day`, w.params),
    q<any>(
      `SELECT it->>'name' AS name, sum(coalesce((it->>'qty')::numeric, 1))::float AS qty,
              round(sum(coalesce((it->>'total')::numeric, 0) / o.fx), 2)::float AS sum
         FROM orders o JOIN shops s ON s.id = o.shop CROSS JOIN LATERAL jsonb_array_elements(o.items) it
        WHERE ${w.sql} AND o.stage <> 'canceled'
        GROUP BY 1 ORDER BY 3 DESC, 2 DESC LIMIT 15`,
      w.params,
    ),
    one<any>(`SELECT count(*)::int AS n ${base} AND o.stage = 'returned' AND o.parcel_status = 'refused'`, w.params),
    // Still open: really waiting, without movement for weeks, or put away in the archive.
    one<any>(
      `SELECT count(*) FILTER (WHERE ${STALE_SQL})::int AS stale_n, coalesce(sum(o.total_eur) FILTER (WHERE ${STALE_SQL}), 0)::float AS stale_sum,
              count(*) FILTER (WHERE o.archived_at IS NOT NULL)::int AS arch_n, coalesce(sum(o.total_eur) FILTER (WHERE o.archived_at IS NOT NULL), 0)::float AS arch_sum
         ${base} AND ${OPEN_SQL}`,
      w.params,
    ),
    // The money by where it is, cash on delivery apart from paid in advance (card, bank); pieces for the average basket.
    q<any>(
      `SELECT o.stage, ${NOT_COD_SQL} AS prepaid, count(*)::int AS n, coalesce(sum(o.total_eur), 0)::float AS sum, coalesce(sum(qn.n), 0)::float AS items
         FROM orders o JOIN shops s ON s.id = o.shop ${ITEMS_N} WHERE ${w.sql} GROUP BY 1, 2`,
      w.params,
    ),
    costsFor(f, null),
    one<any>(`SELECT count(*)::int AS n, coalesce(sum(o.total_eur), 0)::float AS sum FROM orders o JOIN shops s ON s.id = o.shop WHERE ${pw.sql} AND o.stage <> 'canceled'${cutoff ? ` AND o.ordered_at <= ${cutoff}` : ""}`, pw.params),
    costsFor(pf, cutoff, dayShare),
  ]);

  const stages = emptyStages();
  for (const r of byStage) stages[r.stage] = { n: r.n, sum: round(r.sum) };

  // „Общ доход“ line by line – the lines add up to the whole sum. Paid in advance is one line whatever the parcel does
  // (except cancelled before sending); the rest is cash on delivery by where the parcel is.
  const cell = () => ({ n: 0, sum: 0 });
  const lines = { taken: cell(), transit: cell(), prepared: cell(), fresh: cell(), returned: cell(), canceled: cell(), prepaid: cell(), archived: cell() };
  const KEY: Record<string, keyof typeof lines> = { delivered: "taken", shipped: "transit", at_office: "transit", prepared: "prepared", new: "fresh", returned: "returned", archived: "archived" };
  let items = 0;
  let noCod = 0;
  for (const r of money) {
    const k = r.stage === "canceled" ? "canceled" : r.prepaid ? "prepaid" : KEY[r.stage] || "archived";
    lines[k].n += r.n;
    lines[k].sum = round(lines[k].sum + r.sum);
    if (r.stage === "canceled") continue; // Only the separate cancellation report uses this line.
    items += r.items;
    if (r.prepaid) noCod += r.n;
  }

  // Still open, without the ones nothing has happened to for weeks and the archived ones (as „Още не са приключили“).
  const openAll = ["new", "prepared", "shipped", "at_office"].reduce((a, k) => ({ n: a.n + stages[k].n, sum: a.sum + stages[k].sum }), { n: 0, sum: 0 });
  const openNow = { n: openAll.n - (open?.stale_n || 0) - (open?.arch_n || 0), sum: round(openAll.sum - (open?.stale_sum || 0) - (open?.arch_sum || 0)) };
  const done = stages.delivered.n + stages.returned.n;
  // If everything still on the way is taken, and – more likely – as many as usually are.
  const rate = done >= 5 ? stages.delivered.n / done : 0.85;
  const profit = {
    all: round(stages.delivered.sum + openNow.sum - costs.total),
    likely: round(stages.delivered.sum + openNow.sum * rate - (costs.total - costs.cogs.open * (1 - rate))),
    rate: Math.round(rate * 100),
    rateGuess: done < 5,
  };

  const shopsMeta = await q<any>("SELECT id, label, region, currency FROM shops WHERE company_id=$1 AND active ORDER BY position, id", [companyId()]);
  const shopMap = new Map<string, any>();
  for (const r of byShop) {
    if (!shopMap.has(r.shop)) shopMap.set(r.shop, emptyStages());
    shopMap.get(r.shop)[r.stage] = { n: r.n, sum: round(r.sum) };
  }
  const shops = shopsMeta
    .filter((s) => shopMap.has(s.id))
    .map((s) => ({ id: s.id, label: s.label, region: s.region, currency: s.currency, stages: shopMap.get(s.id), ...totalsOf(shopMap.get(s.id)) }))
    .sort((a, b) => b.sum - a.sum);

  const dayMap = new Map<string, Record<string, Cell>>();
  for (let d = f.from; d <= f.to; d = addDays(d, 1)) dayMap.set(d, emptyStages());
  for (const r of byDay) {
    if (!dayMap.has(r.day)) dayMap.set(r.day, emptyStages());
    dayMap.get(r.day)![r.stage] = { n: r.n, sum: round(r.sum) };
  }
  const [onDays, period] = await Promise.all([happened(f.from, f.to, f, true) as Promise<Record<string, any>>, happened(f.from, f.to, f)]);
  const days = [...dayMap.entries()].map(([day, st]) => ({ day, stages: st, ...totalsOf(st), happened: onDays[day] || { got: { n: 0, sum: 0 }, back: { n: 0, sum: 0 }, sent: 0 } }));

  const totals = totalsOf(stages);
  return {
    sources: await sourceHealth(f,!costs.adsScoped),
    filter: { from: f.from, to: f.to, region: f0.region || "", shop: f.shop || "", courier: f.courier || "", shops: f.shops },
    // In the period itself: taken by the customers, sent back, sent (whenever the orders were made).
    happened: period, monitor:await monitor(f,finance),
    lines,
    items: round(items),
    cod: { n: totals.orders - noCod, no: noCod },
    openNow,
    costs,
    profit,
    // The period before, as long (only up to the same moment, if this one ends today): for the arrows.
    prev: { from: pf.from, to: pf.to, sameMoment: Boolean(cutoff), orders: prevTotals?.n || 0, sum: round(prevTotals?.sum || 0), costs: prevCosts.total },
    stages,
    refused: refused?.n || 0,
    open: {
      stale: { n: open?.stale_n || 0, sum: round(open?.stale_sum || 0) },
      archived: { n: open?.arch_n || 0, sum: round(open?.arch_sum || 0) },
      staleDays: STALE_DAYS,
    },
    ...totalsOf(stages),
    shops,
    days,
    products,
  };
}

/**
 * Today / yesterday / this week / this month / last month at a glance, each against the one before it – while a period is not over,
 * only up to the same moment (today until now against yesterday until the same hour; this month's first days against the same days
 * of last month), so a morning is not compared with a whole day. Also: the average order, pieces in an order, cash on delivery or not.
 */
export async function summary(opts: { region?: string; shop?: string; courier?: string } = {},finance=true) {
  const scope = await resolveScope(opts);
  const today = sofiaDay(new Date());
  const dow = (new Date(today + "T12:00:00Z").getUTCDay() + 6) % 7; // Monday = 0
  const weekStart = addDays(today, -dow);
  const monthStart = today.slice(0, 8) + "01";
  const lastMonthEnd = addDays(monthStart, -1);
  const lastMonthStart = lastMonthEnd.slice(0, 8) + "01";
  const beforeEnd = addDays(lastMonthStart, -1);
  const beforeStart = beforeEnd.slice(0, 8) + "01";
  const sameDayLastMonth = addDays(lastMonthStart, daysBetween(monthStart, today));
  const periods = {
    today: [today, today],
    yesterday: [addDays(today, -1), addDays(today, -1)],
    week: [weekStart, today],
    month: [monthStart, today],
    lastMonth: [lastMonthStart, lastMonthEnd],
  } as Record<string, [string, string]>;
  // [from, to, only orders made before now minus …]
  const prevOf: Record<string, [string, string, string | null]> = {
    today: [addDays(today, -1), addDays(today, -1), "1 day"],
    yesterday: [addDays(today, -2), addDays(today, -2), null],
    week: [addDays(weekStart, -7), addDays(today, -7), "7 days"],
    month: [lastMonthStart, sameDayLastMonth < lastMonthEnd ? sameDayLastMonth : lastMonthEnd, "1 month"],
    lastMonth: [beforeStart, beforeEnd, null],
  };
  const params: unknown[] = [];
  const cols: string[] = [];
  const range = (a: string, b: string) => {
    params.push(a, b);
    return `o.day BETWEEN $${params.length - 1} AND $${params.length}`;
  };
  for (const [k, [a, b]] of Object.entries(periods)) {
    const span = range(a, b);
    const cond = span + " AND o.stage <> 'canceled'";
    const [pa, pb, cut] = prevOf[k];
    const pc = range(pa, pb) + " AND o.stage <> 'canceled'" + (cut ? ` AND o.ordered_at <= now() - interval '${cut}'` : "");
    cols.push(
      `count(*) FILTER (WHERE ${cond})::int AS "${k}_n"`,
      `coalesce(sum(o.total_eur) FILTER (WHERE ${cond}), 0)::float AS "${k}_sum"`,
      `count(*) FILTER (WHERE ${cond} AND o.stage = 'delivered')::int AS "${k}_dn"`,
      `coalesce(sum(o.total_eur) FILTER (WHERE ${cond} AND o.stage = 'delivered'), 0)::float AS "${k}_dsum"`,
      `coalesce(sum(o.total_eur) FILTER (WHERE ${span} AND o.stage='canceled'),0)::float AS "${k}_csum"`,
      `count(*) FILTER (WHERE ${span} AND o.stage='returned')::int AS "${k}_rn"`,
      `coalesce(sum(o.total_eur) FILTER (WHERE ${span} AND ${OPEN_SQL} AND o.archived_at IS NULL AND NOT ${STALE_SQL}),0)::float AS "${k}_open"`,
      `count(*) FILTER (WHERE ${span} AND o.stage = 'canceled')::int AS "${k}_cn"`,
      `count(*) FILTER (WHERE ${cond} AND ${NOT_COD_SQL})::int AS "${k}_nocod"`,
      `coalesce(sum(qn.n) FILTER (WHERE ${cond}), 0)::float AS "${k}_items"`,
      `count(*) FILTER (WHERE ${pc})::int AS "${k}_pn"`,
      `coalesce(sum(o.total_eur) FILTER (WHERE ${pc}), 0)::float AS "${k}_psum"`,
    );
  }
  const parts = scopeParts(scope, params);
  params.push(beforeStart);
  const row = await one<any>(
    `SELECT ${cols.join(", ")} FROM orders o JOIN shops s ON s.id = o.shop ${ITEMS_N}
      WHERE ${parts.join(" AND ")} AND o.stage NOT IN ('abandoned', 'duplicate') AND ${notBlocked()} AND o.day >= $${params.length}`,
    params,
  );
  const out: Record<string, any> = {};
  const done = await Promise.all(Object.values(periods).map(([a, b]) => happened(a, b, scope)));
  for (const [i, [k, [from, to]]] of Object.entries(periods).entries()) {
    const n = row?.[`${k}_n`] || 0;
    out[k] = {
      from, to, orders: n, sum: round(row?.[`${k}_sum`] || 0), delivered: row?.[`${k}_dn`] || 0, deliveredSum: round(row?.[`${k}_dsum`] || 0),
      canceledSum:round(row?.[`${k}_csum`]||0),canceled: row?.[`${k}_cn`] || 0, happened: done[i],
      noCod: row?.[`${k}_nocod`] || 0, items: round(row?.[`${k}_items`] || 0),
      prev: { from: prevOf[k][0], to: prevOf[k][1], sameMoment: Boolean(prevOf[k][2]), orders: row?.[`${k}_pn`] || 0, sum: round(row?.[`${k}_psum`] || 0) },
    };
  }
  // The shops (for the choice) with their country, and which had orders in the last 30 days (= „N сайта“, „N държави“).
  const [sync, set, shopRows, recent] = await Promise.all([
    sourceHealth(scope,finance&&!scope.region&&!scope.shops&&!scope.shop&&!scope.courier),
    accSettings(),
    companyShops(),
    q<any>(
      `SELECT o.shop, count(*)::int AS n FROM orders o JOIN shops s ON s.id = o.shop
        WHERE s.company_id = $1 AND o.day >= $2 AND o.stage NOT IN ('abandoned', 'duplicate', 'canceled') GROUP BY 1`,
      [companyId(), addDays(today, -29)],
    ),
  ]);
  const n30 = new Map(recent.map((r) => [r.shop, r.n]));
  const shops = shopRows
    .filter((s) => s.active)
    .map((s) => ({ id: s.id, label: s.label, region: s.region, country: shopAcc(set, s).country, orders30: n30.get(s.id) || 0 }));
  if(finance){
    const costs=await costsFor({...scope,from:today,to:today},null).catch(()=>null);
    if(costs){
      const t=out.today,done=t.delivered+(row?.today_rn||0);
      const rate=done>=5?t.delivered/done:0.85;
      t.money={ads:costs.ads,scoped:costs.adsScoped,partial:!!(costs.cogs.missing||costs.courier.missing||costs.ads==null),
        rate:Math.round(rate*100),profit:round(t.deliveredSum+(row?.today_open||0)*rate-costs.total+costs.cogs.open*(1-rate))};
    }else out.today.money={error:true};
  }
  return { today, periods: out, sources:sync,syncedAt:sync.last, shops };
}

/** The bell in the top bar: orders and leads waiting for someone, and labels waiting for the printer.
 *  `today` (the number next to „Поръчки“ in the menu) is not something waiting: it is today's orders, counted as on the dashboard. */
// The start of today in Sofia (the bell counts what came today; it starts from zero every day).
const DAY_START = `((now() AT TIME ZONE 'Europe/Sofia')::date::timestamp AT TIME ZONE 'Europe/Sofia')`;

export async function alerts() {
  const [o, leads, print, soon, dup, chats, calls, today, day, leadsDay, callsDay] = await Promise.all([
    one<any>(
      `SELECT count(*) FILTER (WHERE o.confirmed_at IS NULL AND coalesce(o.call->>'state', '') NOT IN ('requested', 'calling'))::int AS unconfirmed,
              count(*) FILTER (WHERE o.confirmed_at IS NULL AND o.call->>'state' IN ('needs_human', 'change_requested', 'callback_later', 'wrong_person', 'wrong_number', 'canceled', 'gave_up'))::int AS ai,
              count(*) FILTER (WHERE o.confirmed_at IS NOT NULL AND o.tracking_no IS NULL AND s.region = 'bg')::int AS to_ship
         FROM orders o JOIN shops s ON s.id = o.shop
        WHERE s.active AND s.company_id = ${companyId()} AND o.stage = 'new' AND o.archived_at IS NULL AND o.ordered_at > now() - interval '30 days'`,
    ),
    countOpenLeads().catch(() => 0),
    printQueue().then((r) => r.length).catch(() => 0),
    // Waiting at the office since the 5th day: the courier sends them back after about 7 (same rule as "Връщат се скоро" in Поръчки).
    one<any>(
      `SELECT count(*)::int AS n FROM orders o JOIN shops s ON s.id = o.shop
        WHERE s.active AND s.company_id = ${companyId()} AND o.archived_at IS NULL AND o.parcel_status = 'at_office' AND o.office_since IS NOT NULL
          AND (o.office_since AT TIME ZONE 'Europe/Sofia')::date <= (now() AT TIME ZONE 'Europe/Sofia')::date - 4`,
    ),
    // Held as duplicates, waiting for someone to look.
    one<any>(`SELECT count(*)::int AS n FROM orders o JOIN shops s ON s.id = o.shop WHERE s.active AND s.company_id = ${companyId()} AND o.archived_at IS NULL AND o.stage = 'duplicate'`),
    // Разговори в чата на сайта, които асистентът е предал на човек.
    one<any>(`SELECT count(*)::int AS n FROM chats c JOIN shops s ON s.id = c.shop WHERE s.company_id = ${companyId()} AND c.status = 'human'`).catch(() => null),
    // Кол център: calls of the last 14 days that need a person (asked for one, side effect, low score…).
    attentionCount().catch(() => 0),
    // Today's orders (Sofia day), the same as „Днес“ on the dashboard: every shop, no abandoned carts or duplicates.
    one<any>(
      `SELECT count(*)::int AS n FROM orders o JOIN shops s ON s.id = o.shop
        WHERE s.active AND s.company_id = ${companyId()} AND o.stage NOT IN ('abandoned', 'duplicate', 'canceled') AND o.day = $1`,
      [sofiaDay(new Date())],
    ),
    // The same things, only those that came today – the bell's number (it starts from zero every day).
    one<any>(
      `SELECT count(*) FILTER (WHERE o.stage = 'new' AND o.confirmed_at IS NULL AND coalesce(o.call->>'state', '') NOT IN ('requested', 'calling'))::int AS unconfirmed,
              count(*) FILTER (WHERE o.stage = 'new' AND o.confirmed_at IS NULL AND o.call->>'state' IN ('needs_human', 'change_requested', 'callback_later', 'wrong_person', 'wrong_number', 'canceled', 'gave_up'))::int AS ai,
              count(*) FILTER (WHERE o.stage = 'new' AND o.confirmed_at IS NOT NULL AND o.tracking_no IS NULL AND s.region = 'bg')::int AS to_ship,
              count(*) FILTER (WHERE o.stage = 'duplicate')::int AS duplicates
         FROM orders o JOIN shops s ON s.id = o.shop
        WHERE s.active AND s.company_id = ${companyId()} AND o.archived_at IS NULL AND o.ordered_at >= ${DAY_START}`,
    ),
    countOpenLeads("", true).catch(() => 0),
    attentionCount(true).catch(() => 0),
  ]);
  const todayIs = sofiaDay(new Date());
  const [chatsDay, soonDay, printDay] = await Promise.all([
    one<any>(`SELECT count(*)::int AS n FROM chats c JOIN shops s ON s.id = c.shop WHERE s.company_id = ${companyId()} AND c.status = 'human' AND coalesce(c.human_at, c.last_at) >= ${DAY_START}`).catch(() => null),
    // Reached the 5th day at the office today.
    one<any>(
      `SELECT count(*)::int AS n FROM orders o JOIN shops s ON s.id = o.shop
        WHERE s.active AND s.company_id = ${companyId()} AND o.archived_at IS NULL AND o.parcel_status = 'at_office' AND o.office_since IS NOT NULL
          AND (o.office_since AT TIME ZONE 'Europe/Sofia')::date = (now() AT TIME ZONE 'Europe/Sofia')::date - 4`,
    ),
    printQueue()
      .then((r) => r.filter((x: any) => x.at && sofiaDay(new Date(x.at)) === todayIs).length)
      .catch(() => 0),
  ]);
  return {
    unconfirmed: o?.unconfirmed || 0,
    ai: o?.ai || 0,
    toShip: o?.to_ship || 0,
    leads,
    toPrint: print,
    soon: soon?.n || 0,
    duplicates: dup?.n || 0,
    chats: chats?.n || 0,
    calls,
    today: today?.n || 0,
    day: {
      unconfirmed: day?.unconfirmed || 0,
      ai: day?.ai || 0,
      toShip: day?.to_ship || 0,
      leads: leadsDay,
      toPrint: printDay,
      soon: soonDay?.n || 0,
      duplicates: day?.duplicates || 0,
      chats: chatsDay?.n || 0,
      calls: callsDay,
    },
  };
}
