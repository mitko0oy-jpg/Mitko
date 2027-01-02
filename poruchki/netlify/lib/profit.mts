// Печалба (етап 1 от плана за рекламите, от 03.12.2026): колко най-много може да струва една поръчка от реклама,
// за да носи пари – за всеки магазин, оферта и рекламен профил. Смята се от реалните поръчки (взети, върнати,
// отказани), себестойността от склада, цената на куриера и разходите, които API-тата не дават (фулфилмънт,
// връщане, опаковка) – въвеждат се в Рекламен мениджър → таб „Печалба“ (`profit@<фирма>`).
//
//   печалба от взета поръчка   = сума без ДДС − стока − доставка − фулфилмънт − други
//   загуба от върната пратка   = доставка + връщане + фулфилмънт + други (стоката се връща в склада)
//   рентабилна цена за поръчка = % взети × печалба от взета − % върнати × загуба от върната
//
// Над рентабилната цена всяка поръчка от реклама е на загуба. Целевата оставя `profitKeep`% за фирмата (целите).
// Поръчка = както я брои двигателят: без отказаните преди изпращане, дублираните, изоставените и архивираните.
import { incompleteCosts } from "./ad-reliability.mts";
import { getSetting, q, setSetting } from "./db.mts";
import { cKey, companyId } from "./tenant.mts";
import { accSettings, companyShops, shopAcc, splitOrder, countryCode, DELIVERED_AT, type ShopRow, type AccSettings } from "./sales.mts";

export type CountryCost = {
  ship: number | null; // доставка на пратка, когато куриерът не я дава (чужбина през фулфилмънт); null = познава се
  fulfil: number; // фулфилмънт (BigArena / Next Level) на изпратена пратка
  ret: number | null; // допълнително за върната пратка (пътят обратно, обработка); null = колкото доставката
  other: number; // опаковка, SMS, обаждане – на поръчка
};
export type ProfitSettings = { days: number; countries: Record<string, CountryCost> };

export const PROFIT_DAYS = 90;
export const DEFAULT_OTHER = 0.5;
const PRIOR_TAKE = 0.85; // % взети, докато няма данни
const K = 10; // колко „въображаеми“ поръчки с обичайния % взети тежат срещу малко данни
const SETTLE_DAYS = 12; // по-новите поръчки още не са приключили – връщанията идват след 1–2 седмици

const num = (v: unknown, min: number, max: number): number | null => {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(String(v).replace(",", "."));
  return Number.isFinite(n) ? Math.min(max, Math.max(min, Math.round(n * 100) / 100)) : null;
};
const r2 = (n: number) => Math.round(n * 100) / 100;

export async function profitSettings(): Promise<ProfitSettings> {
  const s = (await getSetting<any>(cKey("profit"))) || {};
  const countries: Record<string, CountryCost> = {};
  for (const [k, c] of Object.entries<any>(s.countries || {})) countries[k] = cleanCost(c);
  return { days: num(s.days, 30, 180) ?? PROFIT_DAYS, countries };
}

function cleanCost(c: any): CountryCost {
  return { ship: num(c?.ship, 0, 100), fulfil: num(c?.fulfil, 0, 100) ?? 0, ret: num(c?.ret, 0, 100), other: num(c?.other, 0, 100) ?? DEFAULT_OTHER };
}

export async function saveProfitSettings(raw: any) {
  const cur = await profitSettings();
  const countries = { ...cur.countries };
  for (const [k, c] of Object.entries<any>(raw?.countries || {})) {
    if (!/^[A-Z]{2}$/.test(k)) continue;
    countries[k] = cleanCost(c);
  }
  const s: ProfitSettings = { days: num(raw?.days, 30, 180) ?? cur.days, countries };
  await setSetting(cKey("profit"), s);
  return s;
}

// ---------- the numbers of one order ----------

export type EconOrder = {
  id: number;
  shop: string;
  country: string;
  destination?: string;
  stage: string;
  day: string;
  gross: number; // сумата на поръчката (с ДДС)
  net: number; // без ДДС
  cogs: number;
  courier: number;
  courierGuess: boolean; // куриерът още не е дал цена – взета е от настройките или от средната
  fulfil: number;
  other: number;
  ret: number; // допълнително, ако се върне
  physical: boolean; // има какво да се изпрати
  product: string; // най-скъпият ред – „офертата“
  missing: string[]; // продукти без себестойност в склада
  invalidValue?: boolean; // непълни данни за сумата, валутата или ставката
  src?: any;
};

export const profitIfTaken = (o: EconOrder) => o.net - o.cogs - o.courier - o.fulfil - o.other;
export const lossIfReturned = (o: EconOrder) => (o.physical ? o.courier + o.ret + o.fulfil + o.other : o.other);

/** % взети с малко данни: дърпа се към обичайния (`prior`), докато поръчките не станат достатъчно. */
export const takeOf = (taken: number, returned: number, prior = PRIOR_TAKE) => (taken + K * prior) / (taken + returned + K);

/** Рентабилната цена за поръчка при този % взети. */
export const breakEven = (take: number, perTaken: number, perReturned: number) => take * perTaken - (1 - take) * perReturned;

export type Econ = {
  orders: number; // без отказаните преди изпращане
  canceled: number;
  taken: number;
  returned: number;
  open: number;
  takePct: number; // % взети, който се ползва
  takeRaw: number | null; // само от приключилите поръчки
  finished: number; // от колко приключили е % взети
  gross: number; // средна поръчка с ДДС
  net: number;
  cogs: number;
  courier: number;
  fulfil: number;
  other: number;
  ret: number;
  perTaken: number; // печалба от взета
  perReturned: number; // загуба от върната
  be: number; // рентабилна цена за поръчка
  target: number; // целева (оставя keep%)
  roasBe: number | null; // взети пари / разход, при който е на нула
  courierGuess: number; // поръчки с позната цена на куриера
  missing: string[];
  incompleteOrders: number; // непълни данни за разходите или приходите
  invalidValues: number; // липсващи суми, курсове или ставки
  few: boolean; // под 20 приключили поръчки – числата са ориентир
};

/** Средните числа и рентабилната цена за група поръчки. */
export function summarize(list: EconOrder[], opts: { prior?: number; keep?: number; today?: string } = {}): Econ {
  const prior = opts.prior ?? PRIOR_TAKE;
  const keep = opts.keep ?? 25;
  const real = list.filter((o) => o.stage !== "canceled");
  const n = real.length;
  const avg = (f: (o: EconOrder) => number) => (n ? real.reduce((a, o) => a + f(o), 0) / n : 0);
  // % взети – от поръчките, които вече е трябвало да приключат; ако са малко – от всички приключили.
  const settled = opts.today ? addDays(opts.today, -SETTLE_DAYS) : "9999";
  const count = (arr: EconOrder[]) => ({ t: arr.filter((o) => o.stage === "delivered").length, r: arr.filter((o) => o.stage === "returned").length });
  let c = count(real.filter((o) => o.day <= settled));
  if (c.t + c.r < 20) c = count(real);
  const all = count(real);
  const take = takeOf(c.t, c.r, prior);
  const perTaken = avg(profitIfTaken);
  const perReturned = avg(lossIfReturned);
  const be = breakEven(take, perTaken, perReturned);
  const gross = avg((o) => o.gross);
  const missing = new Set<string>();
  for (const o of real) for (const m of o.missing) missing.add(m);
  return {
    orders: n,
    canceled: list.length - n,
    taken: all.t,
    returned: all.r,
    open: n - all.t - all.r,
    takePct: r2(take * 100),
    takeRaw: c.t + c.r ? r2((c.t / (c.t + c.r)) * 100) : null,
    finished: c.t + c.r,
    gross: r2(gross),
    net: r2(avg((o) => o.net)),
    cogs: r2(avg((o) => o.cogs)),
    courier: r2(avg((o) => o.courier)),
    fulfil: r2(avg((o) => o.fulfil)),
    other: r2(avg((o) => o.other)),
    ret: r2(avg((o) => (o.physical ? o.ret : 0))),
    perTaken: r2(perTaken),
    perReturned: r2(perReturned),
    be: r2(be),
    target: r2(be * (1 - keep / 100)),
    roasBe: be > 0 ? r2((gross * take) / be) : null,
    courierGuess: real.filter((o) => o.courierGuess).length,
    missing: [...missing].slice(0, 30),
    // Account targets project both possible outcomes, even on historical returns.
    incompleteOrders: real.filter(o=>incompleteCosts({...o,stage:"pending"})).length,
    invalidValues: real.filter(o=>o.invalidValue).length,
    few: c.t + c.r < 20,
  };
}

function addDays(day: string, n: number) {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

const sofiaDay = (d = new Date()) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Sofia", year: "numeric", month: "2-digit", day: "2-digit" }).format(d);

// ---------- loading ----------

// Match the accounting breakdown for mixed baskets, product-specific rates,
// shipping and discounts. Keep the existing VAT registration cutoff.
export function orderValue(row: any, shop: ShopRow | undefined, acc: AccSettings, registered: boolean) {
  const gross = Number(row.total_eur) || 0;
  const valid = row.total_eur != null && Number.isFinite(Number(row.total_eur)) &&
    (row.currency === "EUR" || Number(row.fx) > 0);
  const items = Array.isArray(row.items) ? row.items.filter(Boolean) : [];
  const sale = registered && shop ? splitOrder({...row,items}, acc, shop) : null;
  return {gross, net:sale?.net ?? gross, invalidValue:!valid || (registered && (!sale || sale.vatMissing))};
}

/** Поръчките от последните `days` дни с всичко за сметката (само тези магазини, ако са дадени). */
export async function econOrders(opts: { shops?: string[]; ids?: number[]; days?: number; set?: ProfitSettings } = {}) {
  const co = companyId();
  const set = opts.set || (await profitSettings());
  const days = opts.days || set.days;
  const [acc, shopRows] = await Promise.all([accSettings(), companyShops()]);
  const shopOf = new Map<string, ShopRow>(shopRows.map((s) => [s.id, s]));
  const params: unknown[] = [co, days];
  if (opts.shops) params.push(opts.shops);
  const onlyIds = opts.ids ? `AND o.id = ANY($${params.push(opts.ids)}::bigint[])` : "";
  const rows = await q<any>(
    `WITH c AS (SELECT lower(btrim(l.product)) AS p, CASE WHEN bool_and(coalesce(i.unit_cost,0)>0) THEN sum(l.units * i.unit_cost)::float END AS cost
                  FROM stock_links l JOIN stock_items i ON i.id = l.item_id WHERE i.company_id = $1 GROUP BY 1)
     SELECT o.id, o.shop, o.stage, (o.ordered_at AT TIME ZONE 'Europe/Sofia')::date::text AS day, o.total_eur::float AS total_eur,
            o.currency, o.fx, o.total, o.items, o.discount, o.shipping, o.country, o.delivered_at,
            to_char(${DELIVERED_AT} AT TIME ZONE 'Europe/Sofia', 'YYYY-MM-DD') AS delivered_day,
            o.courier_cost::float AS courier, o.src, x.cogs, x.missing, x.product, coalesce(x.physical, false) AS physical
       FROM orders o JOIN shops s ON s.id = o.shop
      CROSS JOIN LATERAL (
        SELECT coalesce(sum(it.qty * c.cost) FILTER (WHERE NOT it.digital), 0)::float AS cogs,
               array_remove(array_agg(DISTINCT CASE WHEN c.cost IS NULL AND NOT it.digital THEN coalesce(nullif(it.name, ''), 'Без име') END), NULL) AS missing,
               (array_agg(it.name ORDER BY it.digital, it.total DESC))[1] AS product,
               bool_or(NOT it.digital) AS physical
          FROM (SELECT btrim(coalesce(e->>'name', '')) AS name, coalesce(e->>'digital', '') = 'true' AS digital,
                       CASE WHEN (e->>'qty') ~ '^[0-9]+([.][0-9]+)?$' THEN (e->>'qty')::numeric ELSE 1 END AS qty,
                       CASE WHEN (e->>'total') ~ '^-?[0-9]+([.][0-9]+)?$' THEN (e->>'total')::numeric ELSE 0 END AS total
                  FROM jsonb_array_elements(CASE WHEN jsonb_typeof(o.items) = 'array' THEN o.items ELSE '[]'::jsonb END) e) it
          LEFT JOIN c ON c.p = lower(it.name)
      ) x
      WHERE s.company_id = $1 AND o.ordered_at >= now() - ($2::int * interval '1 day')
        AND o.stage NOT IN ('abandoned', 'duplicate', 'archived') AND o.archived_at IS NULL
        ${opts.shops ? "AND o.shop = ANY($3::text[])" : ""} ${onlyIds}`,
    params,
  );
  const countryOf = new Map<string, { country: string; vat: number }>();
  for (const s of shopRows) {
    const a = shopAcc(acc, s);
    countryOf.set(s.id, { country: a.country || (s.region === "bg" ? "BG" : "??"), vat: a.physical ?? 0 });
  }
  // Цената на куриера, когато още я няма: от настройките на държавата, иначе средната (медиана) там, иначе общата.
  const known = new Map<string, number[]>();
  for (const r of rows) if (r.courier != null && r.courier > 0) {
    const k = countryOf.get(r.shop)?.country || "??";
    (known.get(k) || known.set(k, []).get(k)!).push(r.courier);
  }
  const median = (a: number[]) => (a.length ? [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)] : null);
  const allKnown = median([...known.values()].flat());
  const vatFrom = /^\d{4}-\d{2}$/.test(acc.vatFrom || "") ? acc.vatFrom : "";
  const list: EconOrder[] = rows.map((r) => {
    const sc = countryOf.get(r.shop) || { country: "??", vat: 0 };
    const cost = set.countries[sc.country] || cleanCost({});
    const registered = vatFrom ? r.day.slice(0, 7) >= vatFrom : false;
    const value = orderValue(r, shopOf.get(r.shop), acc, registered);
    // Без редове (стари поръчки) – приема се, че е изпратено нещо; само с дигитални продукти – нищо за пращане.
    const physical = r.product ? r.physical === true : true;
    const guess = cost.ship ?? median(known.get(sc.country) || []) ?? allKnown ?? 5;
    const courier = !physical ? 0 : r.courier != null && r.courier > 0 ? Number(r.courier) : guess;
    return {
      id: Number(r.id),
      shop: r.shop,
      country: sc.country,
      destination: r.country ? (countryCode(r.country)||"??") : undefined,
      stage: r.stage,
      day: r.day,
      ...value,
      cogs: Number(r.cogs) || 0,
      courier,
      courierGuess: physical && !(r.courier != null && r.courier > 0),
      fulfil: physical ? cost.fulfil : 0,
      other: cost.other,
      ret: physical ? (cost.ret ?? courier) : 0,
      physical,
      product: r.product || "Без артикули",
      missing: Array.isArray(r.missing) ? r.missing.filter(Boolean) : [],
      src: r.src,
    };
  });
  return { list, shops: shopRows, countryOf, vatFrom, set, days };
}

/** % взети за цялата фирма – обичайното, към което се дърпат групите с малко данни. */
export function companyTake(list: EconOrder[], today = sofiaDay()) {
  return summarize(list, { today }).takePct / 100;
}

/** Рентабилната цена за рекламен профил: поръчките на магазините му. */
export async function accountLedger(shops: string[], keep: number) {
  if (!shops.length) return null;
  const { list } = await econOrders();
  const today = sofiaDay();
  const prior = companyTake(list, today);
  const mine = list.filter((o) => shops.includes(o.shop));
  if (!mine.length) return null;
  return {orders:list, econ:summarize(mine, { prior, keep, today })};
}

export async function accountEcon(shops: string[], keep: number): Promise<Econ | null> {
  return (await accountLedger(shops,keep))?.econ ?? null;
}

/** Таб „Печалба“: по магазини и оферти, по държави, и какво липсва. */
export async function profitView(keep: number) {
  const { list, shops, countryOf, set, days, vatFrom } = await econOrders();
  const today = sofiaDay();
  const prior = companyTake(list, today);
  const byShop = new Map<string, EconOrder[]>();
  for (const o of list) (byShop.get(o.shop) || byShop.set(o.shop, []).get(o.shop)!).push(o);
  const shopRows = shops
    .filter((s) => byShop.has(s.id))
    .map((s) => {
      const orders = byShop.get(s.id)!;
      const byProduct = new Map<string, EconOrder[]>();
      for (const o of orders) (byProduct.get(o.product) || byProduct.set(o.product, []).get(o.product)!).push(o);
      const shopEcon = summarize(orders, { prior, keep, today });
      const offers = [...byProduct.entries()]
        .map(([name, arr]) => ({ name, ...summarize(arr, { prior: shopEcon.takePct / 100, keep, today }) }))
        .sort((a, b) => b.orders - a.orders);
      // Малките оферти (под 5 поръчки) – заедно.
      const big = offers.filter((x) => x.orders >= 5);
      const small = offers.filter((x) => x.orders < 5);
      const rest = small.length > 1 ? [{ name: `Други (${small.length})`, ...summarize(small.flatMap((x) => byProduct.get(x.name)!), { prior: shopEcon.takePct / 100, keep, today }) }] : small;
      return { id: s.id, label: s.label, region: s.region, country: countryOf.get(s.id)?.country || "", ...shopEcon, offers: [...big, ...rest] };
    })
    .sort((a, b) => b.orders - a.orders);
  const countries = [...new Set(shops.map((s) => countryOf.get(s.id)?.country || "").filter(Boolean))].sort((a, b) => (a === "BG" ? -1 : b === "BG" ? 1 : a.localeCompare(b)));
  const known = new Map<string, number[]>();
  for (const o of list) if (!o.courierGuess && o.courier > 0) (known.get(o.country) || known.set(o.country, []).get(o.country)!).push(o.courier);
  return {
    days,
    vatFrom,
    keep,
    companyTake: r2(prior * 100),
    countries: countries.map((c) => {
      const arr = known.get(c) || [];
      return {
        country: c,
        cost: set.countries[c] || null,
        courierAvg: arr.length ? r2(arr.reduce((a, b) => a + b, 0) / arr.length) : null,
        courierKnown: arr.length,
        orders: list.filter((o) => o.country === c && o.stage !== "canceled").length,
        guessed: list.filter((o) => o.country === c && o.courierGuess && o.stage !== "canceled").length,
      };
    }),
    shops: shopRows,
    missing: [...new Set(list.flatMap((o) => o.missing))].slice(0, 40),
  };
}
