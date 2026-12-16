// BigArena (фулфилмънт за чужбина: Словакия, Словения, Унгария, от 04.12.2026 и Чехия, Полша, Румъния, Гърция, Хърватия; склад BGWH01). Поръчките влизат в BigArena
// от ConvertBuilder. Изключение са одобрените от собственика поръчки ODR от Gmail (recovery.mts).
// BigArena дава по един API токен за всеки магазин (като „Токени“ при BigArena в Middleware). Тук се пазят
// криптирани в `settings` `bigarena@<фирма>` → { tokens: { <магазин>: { sealed, last4, at } } } и никога не се
// връщат към браузъра. API: https://my.bigarena.net/api/v1 (документация my.bigarena.net/docs, OpenAPI
// /docs.openapi), `Authorization: Bearer <токен>`. Тегленето е в `runTracking` (всеки час), както Next Level.
import { reviveAbandoned } from "./abandoned.mts";
import type { ParcelEvent, ParcelState, ParcelStatus } from "./couriers.mts";
import { getSetting, one, q, setSetting } from "./db.mts";
import { addEvent } from "./edit.mts";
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
// failed_delivery: on 16.12.2026 all 11 such parcels were refused or on their way back (the courier's tracking), and
// BigArena's own panel counts them as „Върнати“ – so it is a return, but not a final one (see `baState`).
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
  if (has(s, "out_for", "in_delivery", "delivery_attempt")) return "in_transit";
  if (has(s, "deliver", "collected", "received_by_customer")) return s.includes("failed") ? "returned" : "delivered";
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
  failed: "Неуспешна доставка – връща се",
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
  // A failed delivery is a return for BigArena, but it can still change (the courier tries again) – not final.
  const failed = status === "returned" && /fail/i.test(word);
  return {
    number,
    word,
    canceled,
    state: {
      status,
      text: `BigArena${courier ? ` (${courier})` : ""}: ${SAY[failed ? "failed" : status]}${word ? ` · ${word}` : ""}`.slice(0, 300),
      at,
      final: !failed && (status === "delivered" || status === "returned" || status === "refused"),
      deliveredAt: status === "delivered" ? at : null,
      events: [],
      officeAt: status === "at_office" ? at : null,
    },
  };
}

const digits = (v: unknown) => String(v ?? "").replace(/\D/g, "");
const key9 = (p: unknown) => digits(p).slice(-9);

// ---------- the courier's own tracking (GET /orders/{id}/track) ----------
// BigArena's status of a parcel can stay „sent“ / „Предадена на куриер“ for days after the courier has it in a
// pick-up point, has delivered it or is sending it back (16.12.2026: 88 parcels „sent“, some since 30.11, while the
// courier's events said „Ready for pickup“, „Returned to the sender“…). So for the parcels still „sent“ (or failed)
// after a day, the courier's events decide – read in order, the last meaningful one wins:
//   a refusal / back to the sender → returned, and a later „delivered“ is the parcel reaching the sender (still returned);
//   „delivered“, „final delivery“, „the parcel is with you“ → delivered; „ready for pickup“ / „arrived at the final
//   destination“ → in a pick-up point (until delivered or returned). Anything else says nothing new.
// The texts seen live: Packeta (EN), Express One HU („Recipient refuses the package (V13)“, „Back to the sender (VV)“,
// „Successfully delivered (D00)“), Pošta Slovenije („Item prepared for pick-up at the post office. (PVI)“,
// „Final delivery. (VR)“, „Returned to the sender. (VRP)“). Unknown texts change nothing.
const RETURN_RE = /refus|to (the )?sender|will return it|^return\b|odmietnut|odmítnut|zavrnjen|visszak[uü]ld/i;
const NOT_DELIVERED_RE = /\b(not|un|cannot|could ?n[o']?t|can'?t|failed|attempt\w*)\b[^.]{0,20}deliver|\b(be|being|will)\b[^.]{0,15}delivered|undeliver|nedoru|nevro|nedostav|nem k[eé]zbes|sikertelen/i;
const TO_POINT_RE = /delivered to (the )?(pick ?-?up|branch|depot|z-?point|z-?box|parcel ?shop|post office|locker|box)/i;
const DELIVERED_RE = /\bdelivered\b|final delivery|parcel is with you|(picked up|collected) by (the )?(recipient|customer|addressee)|doru[čc]en|k[eé]zbes[ií]tve|vro[čc]en|dostavljen|p[řr]evzat|[aá]tvette/i;
const OFFICE_RE = /ready for (pick ?-?up|collection)|prepared for pick ?-?up|awaiting (pick ?-?up|collection)|available for (pick ?-?up|collection)|arrived at the final destination|in the (parcel )?locker/i;
/** The part of the text that marks a status read from the courier's events (see `mergeState`). */
export const TRACK_MARK = "· куриерът:";

const iso = (t: unknown) => {
  const s = String(t ?? "").trim();
  if (!s) return null;
  // „2026-01-23 14:01:58“ without a zone is UTC (it matches the „…Z“ times of the same order in BigArena's docs).
  const x = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}(:\d{2})?$/.test(s) ? `${s.replace(" ", "T")}Z` : s;
  const ms = Date.parse(x);
  return Number.isFinite(ms) ? new Date(ms).toISOString() : null;
};

// The parts of `GET /orders/{id}/track`: {"0": {loading_num, status: {events: [{time, message, depot}], order_status_history:
// [{old_status, new_status, timestamp}], shipment_key_events: [{type, timestamp}], is_sent, is_delivered, …}}}.
function trackItems(r: any): any[] {
  const items: any[] = Array.isArray(r) ? r : Array.isArray(r?.data) ? r.data : r?.data && typeof r.data === "object" ? Object.values(r.data) : r && typeof r === "object" ? Object.values(r) : [];
  return items.filter((it) => it && typeof it === "object");
}
const part = (it: any, key: string): any[] => (Array.isArray(it?.status?.[key]) ? it.status[key] : Array.isArray(it?.[key]) ? it[key] : []);

/** The courier's events, oldest first. */
export function trackEvents(r: any): { at: string | null; text: string }[] {
  const out: { at: string | null; text: string; i: number }[] = [];
  for (const it of trackItems(r)) {
    const evs: any[] = part(it, "events").length ? part(it, "events") : it.message || it.description ? [it] : [];
    for (const e of evs) {
      const text = String(e?.message ?? e?.description ?? e?.status_id ?? e?.text ?? "").replace(/\s+/g, " ").trim();
      if (text) out.push({ at: iso(e?.time ?? e?.timestamp ?? e?.date ?? e?.created_at), text, i: out.length });
    }
  }
  // By time; events without one keep their place after the timed ones before them.
  return out.sort((a, b) => (a.at && b.at ? Date.parse(a.at) - Date.parse(b.at) : 0) || a.i - b.i).map(({ at, text }) => ({ at, text }));
}

export type TrackInfo = {
  state: ParcelState | null; // what the courier's events say (null = nothing beyond „on the way“)
  sentAt: string | null; // when BigArena handed the parcel to the courier
  keyDelivered: string | null; // BigArena's own „delivered“ time
  events: ParcelEvent[]; // the courier's events, for the order's history and the delivery times
  raw: { event: string; history: string; key: string } | null; // the times as BigArena wrote them (to check the time zone)
};

/** Everything a `/track` answer says: the courier's status, the handover and delivery times and the events. */
export function trackInfo(r: any, courier = ""): TrackInfo {
  const items = trackItems(r);
  const history = items.flatMap((it) => part(it, "order_status_history"));
  const keys = items.flatMap((it) => part(it, "shipment_key_events"));
  const sentHist = history.find((h) => /^sent$/i.test(String(h?.new_status || "")));
  const sentKey = keys.find((k) => /^sent$/i.test(String(k?.type || "")));
  const deliveredKey = keys.find((k) => /^delivered$/i.test(String(k?.type || "")));
  let status: ParcelStatus | null = null;
  let at: string | null = null;
  let officeAt: string | null = null;
  let msg = "";
  let back = false;
  const events: ParcelEvent[] = [];
  for (const e of trackEvents(r)) {
    const t = e.text;
    const ev: ParcelEvent = { at: e.at, text: t.slice(0, 200) };
    events.push(ev);
    if (RETURN_RE.test(t)) {
      back = true;
      status = "returned";
    } else if (TO_POINT_RE.test(t) || (OFFICE_RE.test(t) && !NOT_DELIVERED_RE.test(t))) {
      if (back || status === "delivered") continue;
      ev.officeArrival = true;
      if (status !== "at_office") officeAt = e.at;
      status = "at_office";
    } else if (DELIVERED_RE.test(t) && !NOT_DELIVERED_RE.test(t)) {
      status = back ? "returned" : "delivered";
      if (!back) ev.delivered = true;
    } else continue;
    at = e.at;
    msg = t;
  }
  const kept = events.slice(-40);
  const sentAt = iso(sentHist?.timestamp) || iso(sentKey?.timestamp);
  const keyDelivered = iso(deliveredKey?.timestamp);
  const who = courier.replace(/_/g, " ").trim();
  const firstEvent = items.flatMap((it) => part(it, "events"))[0];
  const raw = firstEvent || sentHist || sentKey ? { event: String(firstEvent?.time ?? "").slice(0, 40), history: String(sentHist?.timestamp ?? "").slice(0, 40), key: String(sentKey?.timestamp ?? "").slice(0, 40) } : null;
  const state: ParcelState | null = status
    ? {
        status,
        text: `BigArena${who ? ` (${who})` : ""}: ${SAY[status]} ${TRACK_MARK} ${msg}`.slice(0, 300),
        at,
        final: status === "delivered" || status === "returned",
        deliveredAt: status === "delivered" ? at || keyDelivered : null,
        events: kept,
        dispatchedAt: sentAt,
        officeAt: status === "at_office" ? officeAt || at : null,
      }
    : null;
  return { state, sentAt, keyDelivered, events: kept, raw };
}

/** The parcel's state from the courier's events, or null when they say nothing beyond „on the way“. */
export function trackState(r: any, courier = ""): ParcelState | null {
  return trackInfo(r, courier).state;
}

/** BigArena's own status (`list`) with the times and events from `/track`, when it was read. */
export function withTimes(st: ParcelState, info: TrackInfo | null): ParcelState {
  if (!info || st === info.state) return st;
  const delivered = st.status === "delivered" ? info.keyDelivered || st.deliveredAt : null;
  return { ...st, events: info.events.length ? info.events : st.events, dispatchedAt: info.sentAt ?? st.dispatchedAt ?? null, deliveredAt: delivered, at: delivered || st.at };
}

const RANK: Record<string, number> = { prepared: 0, in_transit: 1, at_office: 2, returned: 3, refused: 3, delivered: 3 };

/**
 * BigArena's status (`list`) and the courier's (`track`, when read in this run) → the one to keep; null = keep what the
 * order has. The courier wins when it knows more (a pick-up point, a final status over a not-final one). Without a
 * fresh reading, a status the courier gave earlier is not taken back by BigArena's older „sent“.
 */
export function mergeState(list: ParcelState, track: ParcelState | null, tracked: boolean, now: { status?: string | null; text?: string | null }): ParcelState | null {
  // The same status from the courier is preferred too: it comes with the real times (delivered, at the pick-up point).
  if (track && (track.status === list.status || RANK[track.status] > RANK[list.status] || (track.final && !list.final))) return track;
  if (!tracked && String(now.text || "").includes(TRACK_MARK) && (RANK[String(now.status)] ?? -1) > RANK[list.status]) return null;
  return list;
}

/**
 * A closed order (delivered / returned) gets the times from `/track`: the courier's events, the handover to the courier
 * (`sent_at`) and the delivery. The delivery date moves only inside a month not yet reported to the accountant (the
 * current one) – an earlier month keeps its date, and the dashboard reads the delivery from the events instead.
 */
async function fixTimes(o: any, no: string, info: TrackInfo) {
  const delivered = info.state?.status === "delivered" ? info.state.deliveredAt : info.keyDelivered;
  const open = (col: string) => `date_trunc('month', (${col}) AT TIME ZONE 'Europe/Sofia') >= date_trunc('month', now() AT TIME ZONE 'Europe/Sofia')`;
  const move = `$4::timestamptz IS NOT NULL AND $4::timestamptz <= now() AND stage = 'delivered' AND manual_stage IS NULL AND ${open("coalesce(delivered_at, parcel_at, now())")} AND ${open("$4::timestamptz")}`;
  const r = await one<any>(
    `UPDATE orders SET parcel_events = $2::jsonb,
            sent_at = CASE WHEN $3::timestamptz IS NOT NULL AND $3::timestamptz >= ordered_at AND $3::timestamptz <= now() THEN $3::timestamptz ELSE sent_at END,
            delivered_at = CASE WHEN ${move} THEN $4::timestamptz ELSE delivered_at END,
            parcel_at = CASE WHEN ${move} THEN $4::timestamptz ELSE parcel_at END
      WHERE id = $1 AND tracking_no = $5 RETURNING id`,
    [o.id, JSON.stringify(info.events), info.sentAt, delivered, no],
  );
  return Boolean(r);
}

const TRACK_KEY = () => cKey("bigarena_track");
const TRACK_AFTER = 20 * 3600e3; // a parcel sent less than ~a day ago is surely still on the way
const TRACK_PACE = 550; // BigArena: 2 requests a second per shop

/**
 * Every BigArena order of the last 60 days, shop by shop (each shop has its own token) → the order in OrderDesk
 * with the same number (BigArena „Ref“ = client_order_id / api_order_id), else the same phone and sum.
 * The order gets the waybill number (`tracking_source = 'bigarena'`) and the parcel status. A cart made into an order
 * by hand and sent through BigArena (Ref „И<номер>“, like „ODR-…“ from Gmail) is matched only by that exact Ref and
 * stops being „Изоставена“. Parcels still „sent“ (or failed) after a day: the courier's events (`trackState`).
 */
export async function runBigArena(deadline: number, apply: (id: number, trackingNo: string, st: ParcelState, orderedAt: string) => Promise<boolean>) {
  const s = await stored();
  const shops = Object.keys(s.tokens);
  if (!shops.length) return { skipped: "not connected" };
  const to = new Date(Date.now() + 86400e3).toISOString().slice(0, 10);
  const from = new Date(Date.now() - 60 * 86400e3).toISOString().slice(0, 10);
  const out = {
    orders: 0, matched: 0, numbered: 0, changed: 0, unmatched: 0, canceled: 0, waiting: 0, revived: 0,
    tracked: 0, byTrack: 0, timed: 0, trackError: null as string | null, sample: null as TrackInfo["raw"],
    unknown: [] as string[], errors: [] as string[],
  };
  // fix = an order BigArena already closed (delivered / returned) whose real times were never read: only the times change.
  type Later = { shop: string; token: string; b: any; o: any; no: string; list: ParcelState | null; fix?: boolean };
  const later: Later[] = [];
  const save = async (o: any, no: string, st: ParcelState) => {
    if (await apply(Number(o.id), no, st, o.ordered_at)) out.changed++;
    // „Изпратена“ only when the courier has it: a label still in the warehouse has no sent date (the trigger writes „now“).
    await q(
      `UPDATE orders SET sent_at = CASE WHEN $2 THEN coalesce(sent_at, $3::timestamptz, now()) ELSE NULL END
        WHERE id = $1 AND tracking_source = 'bigarena' AND sent_at IS DISTINCT FROM CASE WHEN $2 THEN coalesce(sent_at, $3::timestamptz, now()) ELSE NULL END`,
      [o.id, st.status !== "prepared", st.at],
    );
  };
  // Exact Refs: Gmail orders (recovery.mts) and carts made into orders by hand („И<номер>“ – the number in OrderDesk).
  const EXACT = /^(ODR-|И)/;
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
      `SELECT o.id, o.order_no, o.phone, o.total::float AS total, o.ordered_at, o.tracking_no, o.tracking_source, o.parcel_final,
              o.parcel_status, o.parcel_text, o.stage,
              CASE WHEN jsonb_typeof(o.parcel_events) = 'array' THEN jsonb_array_length(o.parcel_events) ELSE 0 END AS ev_n
         FROM orders o JOIN shops s ON s.id = o.shop
        WHERE o.shop = $1 AND s.company_id = $2 AND o.ordered_at > now() - interval '75 days'
          AND (o.stage <> 'abandoned' OR o.order_no LIKE 'И%')`,
      [shop, companyId()],
    );
    const exact = new Map(mine.filter((o) => EXACT.test(String(o.order_no))).map((o) => [String(o.order_no), o]));
    const byNo = new Map<string, any>();
    const byPhone = new Map<string, any[]>();
    for (const o of mine) {
      if (EXACT.test(String(o.order_no)) || o.stage === "abandoned") continue;
      byNo.set(digits(o.order_no), o);
      const k = key9(o.phone);
      if (k.length === 9) (byPhone.get(k) || byPhone.set(k, []).get(k)!).push(o);
    }
    for (const b of list) {
      if (Date.now() > deadline) break;
      const refs = [b?.client_order_id, b?.api_order_id].map(digits).filter(Boolean);
      const exactRef = [b?.client_order_id, b?.api_order_id].map((x) => String(x ?? "").trim()).find((x) => EXACT.test(x));
      let o = exactRef ? exact.get(exactRef) : refs.map((r) => byNo.get(r)).find(Boolean);
      if (exactRef && !o) {
        out.unmatched++;
        continue;
      }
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
      // A cart sent through BigArena by hand is an order now.
      if (o.stage === "abandoned" && (await reviveAbandoned(Number(o.id)))) {
        out.revived++;
        await addEvent(Number(o.id), "create", "Изоставената количка е пратена през BigArena – вече е поръчка", { bigarena: b?.id ?? null });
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
      const ours = o.tracking_source === "bigarena" || /^BigArena/.test(String(o.parcel_text || ""));
      if (o.parcel_final) {
        if (ours && !o.ev_n && b?.id) later.push({ shop, token, b, o, no, list: null, fix: true });
        continue;
      }
      if (!state) continue;
      // Still „sent“ (or failed) a day later, or delivered / returned without the courier's times yet: `/track` first (below).
      const stuck = state.status === "in_transit" || (state.status === "returned" && !state.final);
      const untimed = state.final && !o.ev_n;
      if (b?.id && ((stuck && Date.now() - Date.parse(o.ordered_at) > TRACK_AFTER) || untimed)) later.push({ shop, token, b, o, no, list: state });
      else await save(o, no, state);
    }
  }
  if (later.length) {
    // The ones not read for the longest time first, so every parcel gets its turn when the time is short.
    // The ones not read for the longest time first (never read = first), live parcels before closed ones on a tie. A live
    // parcel is read at most every 2 h and a closed one without events every 12 h, so ~90 parcels „sent“ for days do
    // not take every run's time from the closed ones still missing their times (16.12.2026: 76 reads a run, all live).
    const seen: Record<string, string> = (await getSetting<{ o?: Record<string, string> }>(TRACK_KEY()))?.o || {};
    const recent = (id: unknown, h: number) => Date.now() - Date.parse(seen[String(id)] || "") < h * 3600e3;
    const order = later
      .filter((x) => !recent(x.o.id, x.fix ? 12 : 2))
      .sort((a, b) => String(seen[a.o.id] || "").localeCompare(String(seen[b.o.id] || "")) || Number(Boolean(a.fix)) - Number(Boolean(b.fix)) || Date.parse(a.o.ordered_at) - Date.parse(b.o.ordered_at));
    const read = new Map<number, TrackInfo>();
    const lastCall = new Map<string, number>();
    const broken = new Set<string>();
    for (const x of order) {
      if (Date.now() > deadline - 1500) break;
      if (broken.has(x.shop)) continue;
      const wait = (lastCall.get(x.shop) || 0) + TRACK_PACE - Date.now();
      if (wait > 0) await new Promise((ok) => setTimeout(ok, wait));
      lastCall.set(x.shop, Date.now());
      try {
        const r = await ba(x.token, `orders/${encodeURIComponent(String(x.b.id))}/track`, {}, Math.max(2000, Math.min(15_000, deadline - Date.now() - 1000)));
        const info = trackInfo(r, String(x.b?.shipping_details?.courier_service || ""));
        read.set(Number(x.o.id), info);
        // One with both the handover in the history („…Z“) and in the key events (no zone) shows the zone of the latter.
        if (info.raw && (!out.sample || (!(out.sample.key && out.sample.history) && info.raw.key && info.raw.history))) out.sample = info.raw;
        seen[x.o.id] = new Date().toISOString();
        out.tracked++;
      } catch (e: any) {
        // An order BigArena has no tracking for is skipped; anything else (limit, token, timeout) stops this shop for now.
        if (/\b404\b|not found|no query results/i.test(String(e?.message))) seen[x.o.id] = new Date().toISOString();
        else {
          broken.add(x.shop);
          out.trackError = `${x.shop}: ${e.message}`.slice(0, 200);
        }
      }
    }
    for (const x of later) {
      const tracked = read.has(Number(x.o.id));
      const info = read.get(Number(x.o.id)) || null;
      if (x.fix) {
        if (info?.events.length && (await fixTimes(x.o, x.no, info))) out.timed++;
        continue;
      }
      if (!x.list) continue;
      const st = mergeState(x.list, info?.state ?? null, tracked, { status: x.o.parcel_status, text: x.o.parcel_text });
      if (!st) continue;
      if (info && st === info.state) out.byTrack++;
      await save(x.o, x.no, withTimes(st, info));
    }
    const keep = new Set(later.map((x) => String(x.o.id)));
    await setSetting(TRACK_KEY(), { o: Object.fromEntries(Object.entries(seen).filter(([k]) => keep.has(k))) });
  }
  const ok = out.errors.length === 0;
  await setSetting(KEY(), { ...(await stored()), ok, error: ok ? null : out.errors.join(" · ").slice(0, 400), last: { ...out, at: new Date().toISOString() } });
  return out;
}
