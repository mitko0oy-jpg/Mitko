// BigArena (фулфилмънт за чужбина: Словакия, Словения, Унгария, от 04.12.2026 и Чехия, Полша, Румъния, Гърция, Хърватия; склад BGWH01). Поръчките влизат в BigArena
// от ConvertBuilder. Изключение са одобрените от собственика поръчки ODR от Gmail (recovery.mts).
// BigArena дава по един API токен за всеки магазин (като „Токени“ при BigArena в Middleware). Тук се пазят
// криптирани в `settings` `bigarena@<фирма>` → { tokens: { <магазин>: { sealed, last4, at } } } и никога не се
// връщат към браузъра. API: https://my.bigarena.net/api/v1 (документация my.bigarena.net/docs, OpenAPI
// /docs.openapi), `Authorization: Bearer <токен>`. Тегленето е в `runTracking` (всеки час), както Next Level.
import type { ParcelState, ParcelStatus } from "./couriers.mts";
import { getSetting, one, q, setSetting } from "./db.mts";
import { env, HttpError } from "./http.mts";
import { seal, unseal } from "./secret.mts";
import { cKey, companyId } from "./tenant.mts";

type Token = { sealed: string; last4: string; at: string };
type Stored = { tokens: Record<string, Token>; ok?: boolean | null; error?: string | null; last?: Record<string, unknown> | null };

const KEY = () => cKey("bigarena");

async function stored(): Promise<Stored> {
  const s = await getSetting<Stored>(KEY());
  return { ...(s || {}), tokens: { ...(s?.tokens || {}) } };
}

/** The company's shops with whether each has a token (only the last 4 characters are shown). */
export async function baInfo() {
  const s = await stored();
  const shops = await q<any>(
    `SELECT id, label, domain, region FROM shops WHERE company_id = $1 AND coalesce(active, true) ORDER BY (region = 'abroad') DESC, position, id`,
    [companyId()],
  );
  const list = shops.map((x: any) => ({
    shop: x.id,
    label: x.label,
    domain: x.domain,
    abroad: x.region === "abroad",
    token: s.tokens[x.id] ? { last4: s.tokens[x.id].last4, at: s.tokens[x.id].at } : null,
  }));
  return { configured: list.some((x) => x.token), shops: list, ok: s.ok ?? null, error: s.error ?? null, last: s.last || null };
}

async function ownShop(shop: string) {
  const s = await one<any>("SELECT id FROM shops WHERE id = $1 AND company_id = $2", [shop, companyId()]);
  if (!s) throw new HttpError(400, "bigarena", "Няма такъв магазин.");
}

/** Saves the token BigArena gave for one shop. */
export async function saveBaToken(shop: string, token: string) {
  const t = String(token || "").replace(/\s+/g, "");
  await ownShop(shop);
  if (t.length < 16 || t.length > 2000) throw new HttpError(400, "bigarena", "Това не прилича на токен от BigArena – копирай го целия.");
  // Saved only after BigArena has accepted it.
  await ba(t, "orders", { per_page: 1 });
  const s = await stored();
  s.tokens[shop] = { sealed: seal(t), last4: t.slice(-4), at: new Date().toISOString() };
  await setSetting(KEY(), s);
}

export async function removeBaToken(shop: string) {
  await ownShop(shop);
  const s = await stored();
  delete s.tokens[shop];
  await setSetting(KEY(), s);
}

/** For the sync (when the API is known): the shop's token, or null. */
export async function baToken(shop: string): Promise<string | null> {
  const t = (await stored()).tokens[shop];
  if (!t) return null;
  try {
    return unseal<string>(t.sealed);
  } catch {
    return null;
  }
}

// ---------- API ----------

export const BASE = () => `${(env("BIGARENA_API_URL") || "https://my.bigarena.net").replace(/\/$/, "")}/api/v1`;

export async function ba<T = any>(token: string, path: string, params: Record<string, string | number> = {}, timeoutMs = 25_000): Promise<T> {
  const u = new URL(`${BASE()}/${path.replace(/^\//, "")}`);
  for (const [k, v] of Object.entries(params)) u.searchParams.set(k, String(v));
  let res: Response;
  try {
    res = await fetch(u, { headers: { authorization: `Bearer ${token}`, accept: "application/json" }, signal: AbortSignal.timeout(timeoutMs) });
  } catch (e: any) {
    throw new HttpError(502, "bigarena", `BigArena не отговаря (${e?.name === "TimeoutError" ? "изтече времето" : e?.message || "мрежа"}).`);
  }
  const data: any = await res.json().catch(() => null);
  if (res.status === 401 || res.status === 403) throw new HttpError(400, "bigarena", "BigArena не прие токена – провери дали е копиран целият.");
  if (!res.ok) throw new HttpError(502, "bigarena", `BigArena: ${data?.message || `HTTP ${res.status}`}`);
  return data as T;
}

/** The shop's orders created between two days (all pages), with the loadings and their statuses. */
export async function listBaOrders(token: string, from: string, to: string, deadline = Date.now() + 60_000) {
  const out: any[] = [];
  for (let page = 1; page <= 100; page++) {
    const r: any = await ba(token, "orders", { "filters[date_from]": from, "filters[date_to]": to, show_fulfillment: 1, per_page: 300, page });
    const rows: any[] = Array.isArray(r?.data) ? r.data : Array.isArray(r) ? r : [];
    out.push(...rows);
    const last = Number(r?.meta?.last_page) || 0;
    if (rows.length < 300 || (last && page >= last) || Date.now() > deadline) break;
  }
  return out;
}

// ---------- statuses ----------

// BigArena gives words, not codes (seen in their docs: pending, processing, process, processed, fulfillment_validation,
// sent, delivered, collected, failed_delivery; live on 30.11.2026: not-sent = label made, still in the warehouse;
// requires_correction = waits for the merchant). Unknown words are kept in `last.unknown`, to be added here.
const has = (s: string, ...w: string[]) => w.some((x) => s.includes(x));
export function statusOf(word: unknown): ParcelStatus | "canceled" | "before" | null {
  const s = String(word || "").toLowerCase().replace(/[\s-]+/g, "_");
  if (!s) return null;
  // Negations first: BigArena writes „not-sent“ for a parcel with a label that is still in the warehouse.
  if (/(^|_)(not_?|un)(sent|shipped|handed|dispatched)/.test(s)) return "before";
  if (/(^|_)(not_?|un)deliver/.test(s)) return "in_transit";
  if (has(s, "cancel")) return "canceled";
  if (has(s, "refus", "reject")) return "refused";
  if (has(s, "return")) return "returned";
  if (has(s, "deliver", "collected", "received_by_customer")) return s.includes("failed") ? "in_transit" : "delivered";
  if (has(s, "office", "locker", "parcelshop", "parcel_shop", "pickup_point", "awaiting_pickup", "ready_for_pickup")) return "at_office";
  if (has(s, "sent", "shipped", "transit", "handed", "courier", "on_the_way", "out_for")) return "in_transit";
  if (has(s, "pending", "process", "validation", "correction", "new", "packed", "packing", "ready", "picking", "waiting", "hold", "stock")) return "before";
  return null;
}

const SAY: Record<string, string> = {
  in_transit: "Предадена на куриера",
  at_office: "Чака в офис / автомат",
  delivered: "Доставена",
  returned: "Върната",
  refused: "Отказана от клиента",
  prepared: "Подготвена в склада",
};

/** One BigArena order → the parcel state (null = nothing sent yet, or cancelled). */
export function baState(o: any): { state: ParcelState | null; number: string; word: string; canceled: boolean } {
  const ful: any[] = Array.isArray(o?.fulfillment) ? o.fulfillment : [];
  const loads: string[] = Array.isArray(o?.shipping_details?.loadings) ? o.shipping_details.loadings : [];
  const number = String(ful.find((f) => f?.loading_num)?.loading_num || loads.find(Boolean) || "").trim();
  // The parcel's own status first, then the order's.
  const parcelWord = String([...ful].reverse().find((f) => f?.shipment_status)?.shipment_status || "");
  const orderWord = String(o?.status || "");
  const word = parcelWord || orderWord;
  const st = statusOf(parcelWord) ?? statusOf(orderWord);
  const canceled = st === "canceled" || statusOf(orderWord) === "canceled";
  if (canceled || !st) return { state: null, number, word, canceled };
  const status: ParcelStatus | null = st === "before" ? (number ? "prepared" : null) : st;
  if (!status) return { state: null, number, word, canceled };
  const at = String(o?.updated_at || o?.created_at || "") || null;
  const courier = String(o?.shipping_details?.courier_service || "").replace(/_/g, " ").trim();
  return {
    number,
    word,
    canceled,
    state: {
      status,
      text: `BigArena${courier ? ` (${courier})` : ""}: ${SAY[status]}${word ? ` · ${word}` : ""}`.slice(0, 300),
      at,
      final: status === "delivered" || status === "returned" || status === "refused",
      deliveredAt: status === "delivered" ? at : null,
      events: [],
      officeAt: status === "at_office" ? at : null,
    },
  };
}

const digits = (v: unknown) => String(v ?? "").replace(/\D/g, "");
const key9 = (p: unknown) => digits(p).slice(-9);

/**
 * Every BigArena order of the last 60 days, shop by shop (each shop has its own token) → the order in OrderDesk
 * with the same number (BigArena „Ref“ = client_order_id / api_order_id), else the same phone and sum.
 * The order gets the waybill number (`tracking_source = 'bigarena'`) and the parcel status.
 */
export async function runBigArena(deadline: number, apply: (id: number, trackingNo: string, st: ParcelState, orderedAt: string) => Promise<boolean>) {
  const s = await stored();
  const shops = Object.keys(s.tokens);
  if (!shops.length) return { skipped: "not connected" };
  const to = new Date(Date.now() + 86400e3).toISOString().slice(0, 10);
  const from = new Date(Date.now() - 60 * 86400e3).toISOString().slice(0, 10);
  const out = { orders: 0, matched: 0, numbered: 0, changed: 0, unmatched: 0, canceled: 0, waiting: 0, unknown: [] as string[], errors: [] as string[] };
  for (const shop of shops) {
    if (Date.now() > deadline) break;
    const token = await baToken(shop);
    if (!token) continue;
    let list: any[];
    try {
      list = await listBaOrders(token, from, to, deadline - 3000);
    } catch (e: any) {
      out.errors.push(`${shop}: ${e.message}`);
      continue;
    }
    out.orders += list.length;
    const mine = await q<any>(
      `SELECT o.id, o.order_no, o.phone, o.total::float AS total, o.ordered_at, o.tracking_no, o.tracking_source, o.parcel_final
         FROM orders o JOIN shops s ON s.id = o.shop
        WHERE o.shop = $1 AND s.company_id = $2 AND o.ordered_at > now() - interval '75 days' AND o.stage <> 'abandoned'`,
      [shop, companyId()],
    );
    const recovered = new Map(mine.filter(o=>/^ODR-/.test(o.order_no)).map(o=>[o.order_no,o]));
    const byNo = new Map<string, any>();
    const byPhone = new Map<string, any[]>();
    for (const o of mine) {
      if(recovered.has(o.order_no))continue;
      byNo.set(digits(o.order_no), o);
      const k = key9(o.phone);
      if (k.length === 9) (byPhone.get(k) || byPhone.set(k, []).get(k)!).push(o);
    }
    for (const b of list) {
      if (Date.now() > deadline) break;
      const refs = [b?.client_order_id, b?.api_order_id].map(digits).filter(Boolean);
      const recoveryRef=[b?.client_order_id,b?.api_order_id].find(x=>/^ODR-/.test(String(x||"")));
      let o = recoveryRef ? recovered.get(recoveryRef) : refs.map((r) => byNo.get(r)).find(Boolean);
      if(recoveryRef&&!o){out.unmatched++;continue;}
      if (!o) {
        const sum = Number(b?.original_order_payment_amount ?? b?.payment_amount);
        const near = (byPhone.get(key9(b?.customer_telephone)) || []).filter((x) => !Number.isFinite(sum) || Math.abs(x.total - sum) <= 1);
        o = near.length === 1 ? near[0] : undefined;
      }
      if (!o) {
        out.unmatched++;
        continue;
      }
      out.matched++;
      const { state, number, word, canceled } = baState(b);
      if (canceled) {
        out.canceled++;
        continue;
      }
      if (word && statusOf(word) === null && !out.unknown.includes(word)) out.unknown.push(word);
      if (!number) {
        out.waiting++;
        continue;
      }
      let no = o.tracking_no ? String(o.tracking_no) : "";
      if (!no) {
        const courier = String(b?.shipping_details?.courier_service || "bigarena").toLowerCase().replace(/[^a-z0-9]+/g, "").slice(0, 30) || "bigarena";
        const r = await one<any>(
          `UPDATE orders SET tracking_no = $2, courier = $3, tracking_source = 'bigarena', tracking_url = coalesce(tracking_url, $4)
            WHERE id = $1 AND tracking_no IS NULL RETURNING id`,
          [o.id, number, courier, String(b?.shipping_details?.tracking_url || "") || null],
        );
        if (!r) continue;
        out.numbered++;
        no = number;
      } else if (o.tracking_source !== "bigarena" && no !== number) {
        continue; // another waybill (Next Level, the shop) – not ours to change
      }
      if (o.parcel_final || !state) continue;
      if (await apply(Number(o.id), no, state, o.ordered_at)) out.changed++;
      // „Изпратена“ only when the courier has it: a label still in the warehouse has no sent date (the trigger writes „now“).
      await q(
        `UPDATE orders SET sent_at = CASE WHEN $2 THEN coalesce(sent_at, $3::timestamptz, now()) ELSE NULL END
          WHERE id = $1 AND tracking_source = 'bigarena' AND sent_at IS DISTINCT FROM CASE WHEN $2 THEN coalesce(sent_at, $3::timestamptz, now()) ELSE NULL END`,
        [o.id, state.status !== "prepared", state.at],
      );
    }
  }
  const ok = out.errors.length === 0;
  await setSetting(KEY(), { ...(await stored()), ok, error: ok ? null : out.errors.join(" · ").slice(0, 400), last: { ...out, at: new Date().toISOString() } });
  return out;
}
