// One-time import of the orders that exist only in Middleware (api.middleware.bg): orders made by hand
// there, phone orders, abandoned carts and shop orders that ConvertBuilder no longer gives us.
// Read-only towards Middleware. Each call reads one page (100 orders, oldest first) and adds what is
// missing; running it again adds nothing twice (same shop + cb_id).
// Env: MW_TOKEN (secret, without "Bearer"). The tenant id and the store → shop map come with the request.
import { one, q } from "./db.mts";
import { addEvent } from "./edit.mts";
import { courierOf, parseOffice } from "./cb.mts";
import { sofiaDay } from "./dates.mts";
import { getRates, rateFor } from "./fx.mts";
import { companyId } from "./tenant.mts";
import { env } from "./http.mts";

const BASE = "https://api.middleware.bg/v1";
const INCLUDE = "store,addresses,items,items.product,meta,totals,statusHistory,fulfillment,fulfillment.shipping";
export const MW_PER_PAGE = 100;
/** Orders made in Middleware itself have no shop id: cb_id = -(MW_BASE + Middleware's number). */
export const MW_BASE = 2_000_000_000;

type Fetch = typeof fetch;
let fetchImpl: Fetch = (...a) => fetch(...a);
export function setMwImportFetch(f: Fetch | null) {
  fetchImpl = f || ((...a) => fetch(...a));
}

const STATUS_BG: Record<string, string> = {
  pending: "Чакаща",
  shipped: "Изпратена",
  redirected: "Пренасочена",
  completed: "Завършена",
  returned: "Върната",
  cancelled: "Отказана",
  abounded: "Изоставена",
  abandoned: "Изоставена",
};

const str = (v: unknown, max: number) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, max);
const cents = (v: unknown) => Math.round(Number(v) || 0) / 100;
const round2 = (x: number) => Math.round(x * 100) / 100;

function mwCourier(text: unknown): string {
  const t = String(text || "").toLowerCase();
  if (/dpd|speedy|спиди/.test(t)) return "speedy";
  return courierOf(t);
}

const titleCase = (t: string) =>
  t
    .split(" ")
    .map((w) => (w.length > 1 && w === w.toUpperCase() && /\p{L}/u.test(w) ? w.charAt(0) + w.slice(1).toLowerCase() : w))
    .join(" ");

/** "Плевен - ПЛЕВЕН - ХАДЖИ ДИМИТЪР (УЛ.) - ул. …" → "Плевен – Хаджи Димитър (ул.)" (city, then the office). */
function mwOfficeName(line: string): string {
  const rest = line.replace(/^[^:]*:\s*/, "").replace(/\s+/g, " ").trim();
  const parts = rest.split(" - ").map((x) => x.trim()).filter(Boolean);
  if (parts.length < 2) return "";
  const city = parts[0];
  const name = (parts[1].toLowerCase() === city.toLowerCase() ? parts[2] : parts[1]) || "";
  const clean = name.replace(/\(?автомат\)?/i, "").trim();
  return [titleCase(city), titleCase(clean)].filter(Boolean).join(" – ");
}

/** Middleware writes the office like ConvertBuilder, but Speedy is "dpd" and a locker is "До автомат". */
function mwDelivery(ad: any, carrier: string) {
  const line = String(ad?.address1 || "")
    .replace(/^\s*До (?:офис|автомат) (?:dpd|speedy)\[/i, "До офис speedy[")
    .replace(/^\s*До автомат econt\[/i, "До офис econt[");
  const office = parseOffice(line);
  const courier = mwCourier(ad?.courier) || carrier;
  if (office) return { ...office, courier: office.courier || courier, officeName: mwOfficeName(line) || office.officeName, ...(ad?.for === "locker" ? { type: "automat" } : {}) };
  const kind = String(ad?.for || "");
  const type = kind === "locker" ? "automat" : kind === "office" ? "office" : kind === "address" ? "address" : "unknown";
  return { type, courier, ...(ad?.for_id && type !== "address" ? { officeId: String(ad.for_id) } : {}) };
}

function shippingName(d: { type: string; courier: string }) {
  const where = d.type === "address" ? "До адрес" : d.type === "automat" ? "До автомат" : "До офис";
  const c = d.courier === "speedy" ? " Спиди" : d.courier === "econt" ? " Еконт" : "";
  return `${where}${c}`;
}

/** When Middleware last put the order in this status (its history), else its last change. */
function statusAt(o: any, key: string): string {
  const h = (Array.isArray(o?.status_history) ? o.status_history : []).filter((x: any) => x?.key === key && x?.changed_at);
  const at = h.length ? h[h.length - 1].changed_at : o?.updated_at || o?.ordered_at;
  return new Date(Date.parse(at) || Date.now()).toISOString();
}

export type MwRow = ReturnType<typeof fromMw>;

/** One Middleware order as an OrderDesk row (pure – no database). */
export function fromMw(o: any, shop: string, now = Date.now()) {
  const sn = Number(o?.sn) || 0;
  const ext = Number(o?.external_id) || 0;
  const label = str(o?.label, 40);
  const fromShop = ext > 0 && label && label !== "0";
  const status = String(o?.status_key || "").toLowerCase();
  const ad = (Array.isArray(o?.addresses) ? o.addresses : []).find((a: any) => a?.type === "shipping") || o?.addresses?.[0] || {};
  const f = o?.fulfillment || {};
  const carrier = mwCourier(f.carrier || f.shipping?.name);
  const delivery = mwDelivery(ad, carrier);
  const totals: Record<string, number> = {};
  for (const t of Array.isArray(o?.totals) ? o.totals : []) totals[String(t.key)] = cents(t.value);
  const items = (Array.isArray(o?.items) ? o.items : []).map((it: any) => {
    const qty = Number(it?.quantity) || 1;
    return {
      name: str(it?.name || it?.product?.name, 200),
      qty,
      total: round2(cents(it?.price) * qty),
      ...(it?.sku ? { sku: str(it.sku, 60) } : {}),
      ...(it?.is_virtual || it?.product?.is_virtual ? { digital: true } : {}),
    };
  });
  const subTotal = totals.subtotal ?? round2(items.reduce((a: number, i: any) => a + i.total, 0));
  const shipping = totals.shipping ?? 0;
  const total = totals.total ?? round2(subTotal + shipping);
  const discount = Math.max(0, round2(subTotal + shipping - total));
  const trackingNo = str(o?.tracking_number || f.waybill_number, 60) || null;
  const orderedAt = new Date(Date.parse(o?.ordered_at || o?.created_at) || now).toISOString();
  const abandoned = status === "abounded" || status === "abandoned";
  const final = ["completed", "returned", "cancelled"].includes(status);
  const finalAt = final ? statusAt(o, status) : null;
  const sentAt = trackingNo ? new Date(Date.parse(String(o?.meta?.local_shipping || "").replace(" ", "T") + "Z") || Date.parse(orderedAt)).toISOString() : null;
  const old = now - Date.parse(orderedAt) > 3 * 86400000;
  // Kept out of „Активни“ what Middleware itself has put away: old carts, and archived orders that would
  // otherwise look new or on the way for ever (no waybill to follow).
  const archive = (abandoned && (o?.is_archived || old)) || (o?.is_archived && (status === "pending" || ((status === "shipped" || status === "redirected") && !trackingNo)));
  return {
    shop,
    cb_id: fromShop ? ext : -(MW_BASE + sn),
    order_no: fromShop ? label : `MW${sn}`,
    from_shop: Boolean(fromShop),
    mw_sn: sn,
    ordered_at: orderedAt,
    cb_status: abandoned ? "abandoned" : "pending",
    mw_status: abandoned ? null : status || null,
    customer_name: str(ad?.name || o?.customer?.name || o?.name, 200),
    phone: str(ad?.phone || o?.customer?.phone, 40),
    email: str(ad?.email || o?.customer?.email, 200),
    country: str(ad?.country_iso2 || "BG", 40),
    city: str(ad?.city, 120),
    zip: str(ad?.postal_code, 20),
    address: str(ad?.address1 || [ad?.street, ad?.street_number].filter(Boolean).join(" "), 400),
    address2: str(ad?.address2, 400),
    shipping_name: shippingName(delivery),
    delivery,
    items,
    currency: str(o?.currency || "EUR", 3).toUpperCase(),
    sub_total: subTotal,
    shipping,
    discount,
    total,
    paid: String(o?.paid || "") === "yes" || o?.paid === true,
    payment_method: str(o?.payment_name || "cod", 60),
    courier: trackingNo ? carrier || delivery.courier || null : null,
    tracking_no: trackingNo,
    tracking_url: str(f.tracking_url, 400) || null,
    sent_at: sentAt,
    // A finished parcel is not followed again; one still on the way is left to the courier tracking.
    parcel_final: Boolean(trackingNo && final),
    parcel_status: trackingNo && status === "completed" ? "delivered" : trackingNo && status === "returned" ? "returned" : null,
    parcel_text: final ? `Middleware: ${STATUS_BG[status] || status}` : null,
    parcel_at: finalAt,
    delivered_at: status === "completed" ? finalAt : null,
    confirmed: String(o?.is_confirmed || "") === "yes" || o?.is_confirmed === true,
    archive: Boolean(archive),
    note: str(o?.notes || o?.description, 1000) || null,
    status_bg: STATUS_BG[status] || status,
    raw: { middleware: { id: o?.id, sn, label: label || null, external_id: ext || null, status: status || null, store: o?.store?.name || null } },
  };
}

async function readPage(token: string, tenant: string, page: number, per: number, sort = "ordered_at") {
  const qs = new URLSearchParams({ include: INCLUDE, sort, per_page: String(per), page: String(page) });
  const res = await fetchImpl(`${env("MW_API_URL") || BASE}/orders?${qs}`, {
    headers: { Authorization: `Bearer ${token}`, "X-Tenant-Id": tenant, Accept: "application/json" },
    signal: AbortSignal.timeout(20000),
  });
  if (res.status === 401) throw new Error("Middleware не прие ключа (401) – провери MW_TOKEN в Netlify.");
  if (!res.ok) throw new Error(`Middleware: HTTP ${res.status}`);
  return res.json();
}

const INSERT = `
INSERT INTO orders (shop, cb_id, order_no, ordered_at, day, cb_status, mw_status, customer_name, phone, email, country, city, zip, address, address2,
                    shipping_name, delivery, items, currency, sub_total, shipping, discount, total, fx, total_eur, paid, payment_method,
                    courier, tracking_no, tracking_url, tracking_source, sent_at, parcel_status, parcel_text, parcel_at, parcel_final, delivered_at,
                    cb_shipped, raw, cb_items, cb_sub_total, cb_shipping, cb_discount, cb_total, source, confirmed_at, confirmed_by, note, archived_at)
VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15,
        $16, $17, $18, $19, $20, $21, $22, $23, $24, round($23::numeric / $24::numeric, 2), $25, $26,
        $27, $28, $29, CASE WHEN $28::text IS NULL THEN NULL ELSE 'middleware' END, $30, $31, $32, $33, $34, $35,
        false, $36, $18, $20, $21, $22, $23, 'middleware', $37, $38, $39, $40)
ON CONFLICT (shop, cb_id) DO NOTHING
RETURNING id`;

export type ImportResult = {
  page: number;
  lastPage: number;
  total: number;
  seen: number;
  added: number;
  skipped: Record<string, number>;
  addedByStatus: Record<string, number>;
  sample: string[];
};

/**
 * One page of Middleware orders. `stores` = { "<Middleware store id>": "<our shop id>" }.
 * dry = only count what would be added.
 */
export async function importMwPage(opts: { page: number; per?: number; tenant: string; stores: Record<string, string>; dry: boolean; by: string; userId: number }): Promise<ImportResult> {
  const token = env("MW_TOKEN") || "";
  if (!token) throw new Error("Липсва MW_TOKEN в настройките на Netlify.");
  if (!opts.tenant) throw new Error("Липсва X-Tenant-Id на Middleware.");
  const shops = await q<any>("SELECT id FROM shops WHERE company_id = $1", [companyId()]);
  const own = new Set(shops.map((s) => String(s.id)));
  for (const shop of Object.values(opts.stores)) if (!own.has(shop)) throw new Error(`Няма магазин „${shop}“ в тази фирма.`);

  const per = Math.max(10, Math.min(MW_PER_PAGE, Number(opts.per) || MW_PER_PAGE));
  const d = await readPage(token, opts.tenant, opts.page, per);
  const rows: any[] = Array.isArray(d?.data) ? d.data : [];
  const out: ImportResult = { page: opts.page, lastPage: Number(d?.meta?.last_page) || opts.page, total: Number(d?.meta?.total) || 0, seen: rows.length, added: 0, skipped: {}, addedByStatus: {}, sample: [] };
  const now = Date.now();
  const list: (MwRow | null)[] = rows.map((o) => {
    const shop = opts.stores[String(o?.store_id || "")];
    return shop ? fromMw(o, shop, now) : null;
  });
  await addRows(list, out, opts, "Внесена от Middleware");
  return out;
}

/** The rows that are not here yet are added (dry = only counted); `null` = a store we were not asked for. */
async function addRows(list: (MwRow | null)[], out: { added: number; skipped: Record<string, number>; addedByStatus: Record<string, number>; sample: string[] }, opts: { dry: boolean; by: string; userId: number }, how: string) {
  const skip = (why: string) => (out.skipped[why] = (out.skipped[why] || 0) + 1);
  const rates = await getRates();
  const now = Date.now();

  for (const r of list) {
    if (!r) {
      skip("друг магазин");
      continue;
    }
    const shop = r.shop;
    // Already here: the shop's order (by its id or number), or this Middleware order from an earlier run.
    const here = await one<any>(
      r.from_shop
        ? "SELECT id FROM orders WHERE shop = $1 AND (cb_id = $2 OR order_no = $3) LIMIT 1"
        : "SELECT id FROM orders WHERE shop = $1 AND cb_id = $2 LIMIT 1",
      r.from_shop ? [shop, r.cb_id, r.order_no] : [shop, r.cb_id],
    );
    if (here) {
      skip("вече е в OrderDesk");
      continue;
    }
    // A Middleware order for a parcel we already have (e.g. a second order on the same waybill).
    if (r.tracking_no) {
      const same = await one<any>(`SELECT id FROM orders WHERE tracking_no = $1 AND shop IN (SELECT id FROM shops WHERE company_id = $2) LIMIT 1`, [r.tracking_no, companyId()]);
      if (same) {
        skip("същата товарителница вече е тук");
        continue;
      }
    }
    if (opts.dry) {
      out.added++;
      out.addedByStatus[r.status_bg] = (out.addedByStatus[r.status_bg] || 0) + 1;
      if (out.sample.length < 5) out.sample.push(`${r.order_no} ${r.customer_name} ${r.total} ${r.currency} ${r.status_bg}`);
      continue;
    }
    const fx = rateFor(r.currency, rates);
    const ins = await one<any>(INSERT, [
      r.shop, r.cb_id, r.order_no, r.ordered_at, sofiaDay(new Date(r.ordered_at)), r.cb_status, r.mw_status, r.customer_name, r.phone, r.email, r.country, r.city, r.zip, r.address, r.address2,
      r.shipping_name, JSON.stringify(r.delivery), JSON.stringify(r.items), r.currency, r.sub_total, r.shipping, r.discount, r.total, fx, r.paid, r.payment_method,
      r.courier, r.tracking_no, r.tracking_url, r.sent_at, r.parcel_status, r.parcel_text, r.parcel_at, r.parcel_final, r.delivered_at,
      JSON.stringify(r.raw), r.confirmed ? r.ordered_at : null, r.confirmed ? "Middleware" : null, r.note, r.archive ? new Date(now).toISOString() : null,
    ]);
    if (!ins) {
      skip("вече е в OrderDesk");
      continue;
    }
    out.added++;
    out.addedByStatus[r.status_bg] = (out.addedByStatus[r.status_bg] || 0) + 1;
    if (out.sample.length < 5) out.sample.push(`${r.order_no} ${r.customer_name} ${r.total} ${r.currency} ${r.status_bg}`);
    await addEvent(Number(ins.id), "create", `${how} (№ ${r.mw_sn}, статус „${r.status_bg}“) – ${opts.by}`, { middleware: r.raw.middleware }, opts.userId);
  }
}

// ---- The same from Middleware's export file (CSV/Excel), now that its API is closed ----

const CSV_STATUS: Record<string, string> = {
  Чакаща: "pending",
  Изпратена: "shipped",
  Пренасочена: "redirected",
  Завършена: "completed",
  Върната: "returned",
  Отказана: "cancelled",
  Изоставена: "abandoned",
};

const SOFIA_PARTS = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Sofia", hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" });

/** Sofia's offset from UTC (ms) at that moment. */
function sofiaOffset(t: number): number {
  const p: Record<string, number> = {};
  for (const x of SOFIA_PARTS.formatToParts(new Date(t))) if (x.type !== "literal") p[x.type] = Number(x.value);
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - Math.floor(t / 1000) * 1000;
}

/** "2026-10-30 00:45:58" written in Sofia time (as the export has it) → ISO in UTC; null if empty or not a date. */
export function sofiaTime(text: unknown): string | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?/.exec(String(text || "").trim());
  if (!m) return null;
  const local = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +(m[6] || 0));
  let t = local - 2 * 3600e3;
  for (let i = 0; i < 2; i++) t = local - sofiaOffset(t);
  return Number.isFinite(t) ? new Date(t).toISOString() : null;
}

const num = (v: unknown) => {
  const n = Number(String(v ?? "").replace(",", ".").trim());
  return Number.isFinite(n) ? n : 0;
};

/**
 * One order from Middleware's export (the column names as in the file; `items` = its product rows:
 * {name, var, qty, price, disc} – price is per piece) as an OrderDesk row. Pure – no database.
 * The file has no ConvertBuilder id, so every order is keyed by its Middleware number (cb_id < 0);
 * a shop order keeps the shop's number, so the „already here“ check finds it by that number.
 */
export function fromMwCsv(o: any, shop: string, now = Date.now()) {
  const col = (k: string) => String(o?.[k] ?? "").trim();
  const sn = Number(col("Поръчка #(Middleware)")) || 0;
  const label = str(col("Поръчка #(Магазин)"), 40);
  const fromShop = Boolean(label) && label !== "0";
  const status = CSV_STATUS[col("Статус")] || "";
  const abandoned = status === "abandoned";
  const final = ["completed", "returned", "cancelled"].includes(status);
  const courierText = `${col("Куриер")} ${col("Име на куриера")}`;
  const carrier = mwCourier(courierText);
  const addr = col("Адрес");
  const kind = /^\s*До автомат/i.test(addr) ? "locker" : /^\s*До офис/i.test(addr) ? "office" : "address";
  const delivery = mwDelivery({ address1: addr, for: kind, courier: courierText }, carrier);
  const items = (Array.isArray(o?.items) ? o.items : [])
    .filter((it: any) => str(it?.name, 200))
    .map((it: any) => {
      const qty = num(it?.qty) || 1;
      const variant = str(it?.var, 100);
      const name = str(it.name, 200) + (variant && !/^Title:\s*Default Title$/i.test(variant) ? ` – ${variant}` : "");
      return { name: str(name, 200), qty, total: Math.max(0, round2(num(it?.price) * qty - num(it?.disc))) };
    });
  const subTotal = round2(items.reduce((a: number, i: any) => a + i.total, 0)) || round2(num(col("Цена")));
  const shipping = round2(num(col("Цена на доставката")));
  const total = round2(subTotal + shipping);
  const trackingNo = str(col("Товарителница"), 60) || null;
  const orderedAt = sofiaTime(col("Създаденa")) || new Date(now).toISOString();
  const changedAt = sofiaTime(col("Обновенa")) || orderedAt;
  const finalAt = final ? sofiaTime(col("Завършена")) || changedAt : null;
  const sentAt = trackingNo ? sofiaTime(col("Изпратена")) || orderedAt : null;
  const old = now - Date.parse(orderedAt) > 14 * 86400000;
  const followed = Boolean(trackingNo) && (carrier === "speedy" || carrier === "econt");
  // Put away what would otherwise look new or on the way for ever: old carts, and old orders still
  // „waiting“ / „sent“ in Middleware that no courier here can follow.
  const archive = (abandoned && (old || col("Архивирани поръчки") === "1")) || (!final && !abandoned && !followed && (old || col("Архивирани поръчки") === "1"));
  return {
    shop,
    cb_id: -(MW_BASE + sn),
    order_no: fromShop ? label : `MW${sn}`,
    from_shop: fromShop,
    mw_sn: sn,
    ordered_at: orderedAt,
    cb_status: abandoned ? "abandoned" : "pending",
    mw_status: abandoned ? null : status || null,
    customer_name: str(col("Име"), 200),
    phone: str(col("Телефон"), 40),
    email: str(col("Имейл"), 200),
    country: str(col("Държава") || "BG", 40),
    city: str(col("Град"), 120),
    zip: str(col("Пощенски код"), 20),
    address: str(addr, 400),
    address2: str(col("Адрес 2"), 400),
    shipping_name: shippingName(delivery),
    delivery,
    items,
    currency: str(col("Валута") || "EUR", 3).toUpperCase(),
    sub_total: subTotal,
    shipping,
    discount: 0,
    total,
    paid: /^(да|yes|1|true)$/i.test(col("Платена")),
    payment_method: str(col("Начин на плащане") || "cod", 60),
    courier: trackingNo ? carrier || delivery.courier || null : null,
    tracking_no: trackingNo,
    tracking_url: null as string | null,
    sent_at: sentAt,
    parcel_final: Boolean(trackingNo && final),
    parcel_status: trackingNo && status === "completed" ? "delivered" : trackingNo && status === "returned" ? "returned" : null,
    parcel_text: final ? `Middleware: ${STATUS_BG[status] || status}` : null,
    parcel_at: finalAt,
    delivered_at: status === "completed" ? finalAt : null,
    confirmed: col("Портвърдени поръчки") === "Потвърдена" || col("Потвърдени поръчки") === "Потвърдена",
    archive: Boolean(archive),
    note: str(col("Бележка"), 1000) || null,
    status_bg: STATUS_BG[status] || status,
    raw: { middleware: { id: null, sn, label: label || null, external_id: null, status: status || null, store: col("Магазин") || null, file: true } },
  };
}

/**
 * Orders from Middleware's export file (parsed by the browser, up to 100 per call).
 * `stores` = { "<store name in the file (column Магазин)>": "<our shop id>" }. dry = only count.
 */
export async function importMwRows(opts: { orders: any[]; stores: Record<string, string>; dry: boolean; by: string; userId: number }): Promise<ImportResult> {
  const shops = await q<any>("SELECT id FROM shops WHERE company_id = $1", [companyId()]);
  const own = new Set(shops.map((s) => String(s.id)));
  for (const shop of Object.values(opts.stores)) if (!own.has(shop)) throw new Error(`Няма магазин „${shop}“ в тази фирма.`);
  const orders = (Array.isArray(opts.orders) ? opts.orders : []).slice(0, MW_PER_PAGE);
  const out: ImportResult = { page: 1, lastPage: 1, total: orders.length, seen: orders.length, added: 0, skipped: {}, addedByStatus: {}, sample: [] };
  const now = Date.now();
  const list = orders.map((o) => {
    const shop = opts.stores[String(o?.["Магазин"] ?? "").trim()];
    if (!shop) return null;
    const r = fromMwCsv(o, shop, now);
    return r.mw_sn > 0 ? r : null;
  });
  await addRows(list, out, opts, "Внесена от файла на Middleware");
  return out;
}

export type UpdateResult = { page: number; lastPage: number; total: number; seen: number; first: string | null; last: string | null; updated: number; changes: Record<string, number>; skipped: Record<string, number>; sample: string[]; otherStores: Record<string, string> };

/**
 * The orders that are already here but still look open (new / prepared / shipped without a courier status):
 * what Middleware knows about them now – its status, its waybill, and whether it has put them away.
 * `newest` reads the newest orders first. dry = only count.
 */
export async function updateMwPage(opts: { page: number; per?: number; tenant: string; stores: Record<string, string>; dry: boolean; by: string; userId: number; newest?: boolean }): Promise<UpdateResult> {
  const token = env("MW_TOKEN") || "";
  if (!token) throw new Error("Липсва MW_TOKEN в настройките на Netlify.");
  if (!opts.tenant) throw new Error("Липсва X-Tenant-Id на Middleware.");
  const shops = await q<any>("SELECT id FROM shops WHERE company_id = $1", [companyId()]);
  const own = new Set(shops.map((s) => String(s.id)));
  for (const shop of Object.values(opts.stores)) if (!own.has(shop)) throw new Error(`Няма магазин „${shop}“ в тази фирма.`);

  const per = Math.max(10, Math.min(MW_PER_PAGE, Number(opts.per) || MW_PER_PAGE));
  const d = await readPage(token, opts.tenant, opts.page, per, opts.newest ? "-ordered_at" : "ordered_at");
  const rows: any[] = Array.isArray(d?.data) ? d.data : [];
  const dates = rows.map((o) => String(o?.ordered_at || o?.created_at || "")).filter(Boolean).sort();
  const out: UpdateResult = {
    page: opts.page,
    lastPage: Number(d?.meta?.last_page) || opts.page,
    total: Number(d?.meta?.total) || 0,
    seen: rows.length,
    first: dates[0] || null,
    last: dates[dates.length - 1] || null,
    updated: 0,
    changes: {},
    skipped: {},
    sample: [],
    // The Middleware stores not in `stores` – their ids and names, to make the map.
    otherStores: {},
  };
  const skip = (why: string) => (out.skipped[why] = (out.skipped[why] || 0) + 1);
  const change = (what: string) => (out.changes[what] = (out.changes[what] || 0) + 1);
  const now = Date.now();

  for (const o of rows) {
    const shop = opts.stores[String(o?.store_id || "")];
    if (!shop) {
      skip("друг магазин");
      const id = String(o?.store_id || "");
      if (id && !(id in out.otherStores)) out.otherStores[id] = str([o?.store?.name, o?.store?.url || o?.store?.domain || o?.store?.website].filter(Boolean).join(" · "), 120);
      continue;
    }
    const r = fromMw(o, shop, now);
    const cur = await one<any>(
      `SELECT id, order_no, stage, mw_status, tracking_no, tracking_source, parcel_status, parcel_final, archived_at, manual_stage, canceled_at, cb_status
         FROM orders WHERE shop = $1 AND ${r.from_shop ? "(cb_id = $2 OR order_no = $3)" : "cb_id = $2"} ORDER BY (cb_id = $2) DESC LIMIT 1`,
      r.from_shop ? [shop, r.cb_id, r.order_no] : [shop, r.cb_id],
    );
    if (!cur) {
      skip("няма я в OrderDesk");
      continue;
    }
    if (!["new", "prepared", "shipped"].includes(cur.stage) || cur.parcel_status || cur.parcel_final || cur.manual_stage || cur.canceled_at || cur.cb_status === "abandoned") {
      skip("вече има статус");
      continue;
    }
    const mw = r.mw_status;
    const setStatus = Boolean(mw && mw !== cur.mw_status && mw !== "pending");
    const setNo = Boolean(r.tracking_no && !cur.tracking_no);
    const setArchive = Boolean(r.archive && !cur.archived_at && !cur.tracking_no && !r.tracking_no);
    if (!setStatus && !setNo && !setArchive) {
      skip(mw === "pending" || !mw ? "чака и в Middleware" : "без промяна");
      continue;
    }
    const what = [setStatus ? `статус „${r.status_bg}“` : "", setNo ? `товарителница ${r.tracking_no}` : "", setArchive ? "архивирана в Middleware" : ""].filter(Boolean).join(", ");
    if (setStatus) change(r.status_bg);
    if (setNo) change("товарителница");
    if (setArchive) change("архивирана");
    out.updated++;
    if (out.sample.length < 8) out.sample.push(`${cur.order_no}: ${what}`);
    if (opts.dry) continue;

    if (setStatus) await q("UPDATE orders SET mw_status = $2 WHERE id = $1", [cur.id, mw]);
    if (setNo) {
      const done = await one<any>(
        `UPDATE orders SET tracking_no = $2, courier = coalesce($3, courier), tracking_url = coalesce($4, tracking_url), tracking_source = 'middleware',
                parcel_status = $5, parcel_text = $6, parcel_at = $7, parcel_final = $8, delivered_at = coalesce($9, delivered_at)
          WHERE id = $1 AND tracking_no IS NULL RETURNING id`,
        [cur.id, r.tracking_no, r.courier, r.tracking_url, r.parcel_status, r.parcel_text, r.parcel_at, r.parcel_final, r.delivered_at],
      );
      // The trigger writes "now"; Middleware knows when it was really sent.
      if (done && r.sent_at) await q("UPDATE orders SET sent_at = $2 WHERE id = $1", [cur.id, r.sent_at]);
    }
    if (setArchive) await q("UPDATE orders SET archived_at = now() WHERE id = $1 AND archived_at IS NULL", [cur.id]);
    await addEvent(Number(cur.id), "middleware", `От Middleware: ${what} – ${opts.by}`, { middleware: r.raw.middleware }, opts.userId);
  }
  return out;
}
