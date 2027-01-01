// Parcel tracking with Speedy and Econt.
// Speedy: https://api.speedy.bg/web-api.html (POST JSON, userName/password in the body).
// Econt:  https://ee.econt.com/services/ (POST JSON, HTTP Basic auth).
import { env } from "./http.mts";

export type Creds = { user: string; pass: string };
export type ParcelStatus = "prepared" | "in_transit" | "at_office" | "delivered" | "returned" | "refused";
export type ParcelEvent = { dispatchAt?: string; officeArrival?:boolean; delivered?: boolean; at: string | null; text: string; place?: string };
export type ParcelState = {
  status: ParcelStatus;
  text: string; // what the courier says, in Bulgarian
  at: string | null; // time of the last event
  final: boolean; // nothing more to wait for
  deliveredAt: string | null;
  events: ParcelEvent[];
  cost?: number; // what the courier charged, when it says
  dispatchedAt?:string | null;
  officeAt?: string | null; // when it reached the office/automat where it waits (status at_office)
};

type Fetch = typeof fetch;
let fetchImpl: Fetch = (...a) => fetch(...a);
export function setCourierFetch(f: Fetch | null) {
  fetchImpl = f || ((...a) => fetch(...a));
}

export class CourierError extends Error {
  auth: boolean;
  constructor(message: string, auth = false) {
    super(message);
    this.auth = auth;
  }
}

const toIso = (v: unknown): string | null => {
  if (v == null || v === "") return null;
  const d = typeof v === "number" ? new Date(v) : new Date(String(v));
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
};

const chunks = <T,>(list: T[], size: number) => Array.from({ length: Math.ceil(list.length / size) }, (_, i) => list.slice(i * size, i * size + size));

// ---------------- Speedy ----------------

const speedyBase = () => env("SPEEDY_API_URL") || "https://api.speedy.bg/v1";

export async function speedy(path: string, creds: Creds, body: Record<string, unknown>) {
  const res = await fetchImpl(speedyBase() + path, {
    method: "POST",
    headers: { "Content-Type": "application/json; charset=utf-8", Accept: "application/json" },
    body: JSON.stringify({ userName: creds.user, password: creds.pass, language: "BG", ...body }),
    signal: AbortSignal.timeout(20000),
  });
  const data: any = await res.json().catch(() => null);
  const err = data?.error;
  if (!res.ok || err) {
    const msg = err?.message || `HTTP ${res.status}`;
    // Speedy answers a wrong user/password with an error about the client (code 1 or 100).
    throw new CourierError(`Спиди: ${msg}`, res.status === 401 || res.status === 403 || /парол|password|user|потребител|достъп|access|authent/i.test(msg));
  }
  return data;
}

// Operation codes, Appendix 1 of the Speedy Web API.
const SP_DELIVERED = -14;
const SP_REFUSED = new Set([123]); // Refused by recipient
const SP_RETURNED = new Set([111, 124]); // Return to sender / delivered back to sender
const SP_AT_OFFICE = new Set([134, 1134]); // Prepared for self-collecting / notification for parcel in office or locker
const SP_PREPARED = new Set([148]); // Data about the parcel received (not handed over yet)

export function speedyState(opsIn: any[]): ParcelState {
  const ops = (Array.isArray(opsIn) ? opsIn : [])
    .map((o) => ({ code: Number(o.operationCode), at: toIso(o.dateTime), text: String(o.description || "").trim(), place: String(o.place?.name || o.place || "").trim(), ret: o.returnShipmentId }))
    .sort((a, b) => String(a.at).localeCompare(String(b.at)));
  const events: ParcelEvent[] = ops.map((o) => ({ ...(SP_AT_OFFICE.has(o.code)?{officeArrival:true}:{}), at: o.at, text: o.text, ...(o.place && o.place !== "[object Object]" ? { place: o.place } : {}) }));
  const last = ops[ops.length - 1];
  const base = { text: last?.text || "Приета от куриера", at: last?.at || null, events: events.slice(-30) };
  const delivered = ops.find((o) => o.code === SP_DELIVERED);
  const returned = ops.some((o) => SP_RETURNED.has(o.code) || o.ret);
  if (ops.some((o) => SP_REFUSED.has(o.code))) return { ...base, status: "refused", final: true, deliveredAt: null };
  if (returned) return { ...base, status: "returned", final: true, deliveredAt: null };
  if (delivered) return { ...base, status: "delivered", final: true, deliveredAt: delivered.at };
  if (last && SP_AT_OFFICE.has(last.code)) {
    // The arrival is the first of the office operations at the end (the SMS notices come after it).
    let i = ops.length - 1;
    while (i > 0 && SP_AT_OFFICE.has(ops[i - 1].code)) i--;
    return { ...base, status: "at_office", final: false, deliveredAt: null, officeAt: ops[i].at || last.at };
  }
  // Only "Получена информация за пратка" (148): the waybill exists, the courier has not taken the parcel.
  if (ops.every((o) => SP_PREPARED.has(o.code))) return { ...base, status: "prepared", final: false, deliveredAt: null };
  // Only a physical scan counts for dispatch. A label, forecast, failed
  // pickup or a later redirect must never start a shipment notification.
  const scan = ops.find(o => [1,2,11,21,39].includes(o.code));
  if (scan?.at && base.events.length && !ops.some(o =>
    [38,44,114,115,116,120,121,125,127,128,129,134,176,1134].includes(o.code)))
    base.events[0].dispatchAt = scan.at;
  return { ...base, status: "in_transit", final: false, deliveredAt: null };
}

export async function speedyTrack(creds: Creds, ids: string[]): Promise<Map<string, ParcelState | { error: string }>> {
  const out = new Map<string, ParcelState | { error: string }>();
  for (const part of chunks(ids, 10)) {
    const data = await speedy("/track", creds, { parcels: part.map((id) => ({ id })), lastOperationOnly: false });
    const parcels: any[] = Array.isArray(data?.parcels) ? data.parcels : [];
    part.forEach((id, i) => {
      const p = parcels.find((x) => String(x.parcelId) === id) || parcels[i];
      if (!p || (p.parcelId != null && String(p.parcelId) !== id)) return out.set(id, { error: "Спиди не върна данни" });
      if (p.error) return out.set(id, { error: String(p.error.message || "грешка") });
      out.set(id, speedyState(p.operations));
    });
  }
  return out;
}

const money = (v: unknown) => (v === null || v === undefined || v === "" || !Number.isFinite(Number(v)) ? null : Math.round(Number(v) * 100) / 100);

/** What Speedy charged for each shipment (only the account's own shipments have it). */
export async function speedyCosts(creds: Creds, ids: string[]): Promise<Map<string, number | null>> {
  const out = new Map<string, number | null>();
  const ask = async (part: string[]): Promise<any[]> => {
    try {
      const data = await speedy("/shipment/info", creds, { shipmentIds: part });
      return Array.isArray(data?.shipments) ? data.shipments : [];
    } catch (e) {
      // A shipment of another account can fail the whole request: then one by one.
      if ((e instanceof CourierError && e.auth) || part.length === 1) {
        if (part.length === 1 && !(e instanceof CourierError && e.auth)) return [];
        throw e;
      }
      return (await Promise.all(part.map((id) => ask([id])))).flat();
    }
  };
  for (const part of chunks(ids, 10)) {
    const list = await ask(part);
    for (const id of part) {
      const sh = list.find((x) => String(x?.id) === id || (Array.isArray(x?.parcels) && x.parcels.some((p: any) => String(p?.id) === id)));
      out.set(id, sh && !sh.error ? money(sh.price?.total ?? sh.price?.amount) : null);
    }
  }
  return out;
}

/** What Econt charged for each shipment. */
export async function econtCosts(creds: Creds, numbers: string[]): Promise<Map<string, number | null>> {
  const out = new Map<string, number | null>();
  for (const part of chunks(numbers, 20)) {
    const data = await econt("/Shipments/ShipmentService.getShipmentStatuses.json", creds, { shipmentNumbers: part });
    const list: any[] = Array.isArray(data?.shipmentStatuses) ? data.shipmentStatuses : [];
    part.forEach((num, i) => {
      const r = list.find((x) => String(x?.status?.shipmentNumber) === num) || list[i];
      out.set(num, r?.status ? money(r.status.totalPrice) : null);
    });
  }
  return out;
}

export async function speedyCheck(creds: Creds) {
  await speedy("/location/office", creds, { countryId: 100, name: "СОФИЯ", limit: 1 });
}

// ---------------- Econt ----------------

const econtBase = () => env("ECONT_API_URL") || (env("ECONT_DEMO") === "1" ? "https://demo.econt.com/ee/services" : "https://ee.econt.com/services");

export async function econt(path: string, creds: Creds, body: Record<string, unknown>) {
  const res = await fetchImpl(econtBase() + path, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
      Authorization: "Basic " + Buffer.from(`${creds.user}:${creds.pass}`).toString("base64"),
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(20000),
  });
  const data: any = await res.json().catch(() => null);
  if (!res.ok) {
    const msg = data?.message || `HTTP ${res.status}`;
    throw new CourierError(`Еконт: ${msg}`, res.status === 401 || res.status === 403 || /парол|password|потребител|user|access|достъп/i.test(msg));
  }
  return data;
}

// Seen on real parcels (shortDeliveryStatus / En, last trackingEvents.destinationType):
//   "Очаква предаване към Еконт" / "Awaiting delivery to Econt" / prepared   → not handed over yet
//   "Пристигнала в офис" / "In delivery office" / office                      → waiting at the office
//   "Доставена" / "Delivered" / client                                         → delivered (cdCollectedAmount > 0)
//   "Върната" / "Returned" / return, then client; nextShipments reason "return" → came back to us
// Careful: "Awaiting delivery…" and "In delivery office" both contain "deliver".
export function econtState(st: any): ParcelState {
  const bgRaw = String(st?.shortDeliveryStatus || "").trim();
  const bg = bgRaw.toLowerCase();
  const en = String(st?.shortDeliveryStatusEn || "").toLowerCase().trim();
  const raw: any[] = Array.isArray(st?.trackingEvents) ? st.trackingEvents : [];
  const events: ParcelEvent[] = raw
    .map((e: any) => ({ at: toIso(e.time), text: String(e.destinationDetails || e.destinationType || "").trim(), place: String(e.officeName || e.cityName || "").trim() }))
    .sort((a: ParcelEvent, b: ParcelEvent) => String(a.at).localeCompare(String(b.at)))
    .map((e: ParcelEvent) => (e.place && e.place !== e.text ? e : { at: e.at, text: e.text }));
  const types = raw.map((e) => String(e?.destinationType || ""));
  const lastType = types[types.length - 1] || "";
  const last = events[events.length - 1];
  const base = {
    dispatchedAt: toIso(st?.sendTime),
    text: bgRaw || last?.text || "Приета от куриера",
    at: last?.at || toIso(st?.deliveryTime) || toIso(st?.sendTime),
    events: events.slice(-30),
    ...(money(st?.totalPrice) !== null ? { cost: money(st?.totalPrice)! } : {}),
  };
  const next: any[] = Array.isArray(st?.nextShipments) ? st.nextShipments : [];
  if (/отказ|refus/.test(`${bg} ${en}`)) return { ...base, status: "refused", final: true, deliveredAt: null };
  const returned = en.startsWith("return") || bg.startsWith("върнат") || types.includes("return") || next.some((x) => /^return$|връщ|върн/i.test(String(x?.reason || "")));
  if (returned) return { ...base, status: "returned", final: true, deliveredAt: null };
  if (en === "delivered" || bg.startsWith("доставен") || bg.startsWith("получен") || lastType === "client") {
    return { ...base, status: "delivered", final: true, deliveredAt: toIso(st?.deliveryTime) || toIso(st?.cdCollectedTime) || base.at };
  }
  if (en === "in delivery office" || bg.startsWith("пристигнал") || /в автомат|очаква получаване/.test(bg) || (lastType === "office" && !en.startsWith("awaiting"))) {
    // Nothing happens after the arrival until the customer comes: the last event is the arrival.
    return { ...base, status: "at_office", final: false, deliveredAt: null, officeAt: base.at };
  }
  if (en.startsWith("awaiting") || bg.startsWith("очаква предаване") || lastType === "prepared" || !types.length) return { ...base, status: "prepared", final: false, deliveredAt: null };
  const handover = base.dispatchedAt || raw.filter(e => e?.destinationType && e.destinationType !== "prepared").map(e => toIso(e.time)).filter(Boolean).sort()[0];
  if (handover && base.events.length && !/отмен|анули|пренасоч|cancel|redirect|undeliver|неуспеш/.test(bg+" "+en))
    base.events[0].dispatchAt = handover;
  return { ...base, status: "in_transit", final: false, deliveredAt: null };
}

export async function econtTrack(creds: Creds, numbers: string[]): Promise<Map<string, ParcelState | { error: string }>> {
  const out = new Map<string, ParcelState | { error: string }>();
  for (const part of chunks(numbers, 20)) {
    const data = await econt("/Shipments/ShipmentService.getShipmentStatuses.json", creds, { shipmentNumbers: part });
    const list: any[] = Array.isArray(data?.shipmentStatuses) ? data.shipmentStatuses : [];
    part.forEach((num, i) => {
      const r = list.find((x) => String(x?.status?.shipmentNumber) === num) || list[i];
      if (!r || (r.status?.shipmentNumber != null && String(r.status.shipmentNumber) !== num)) return out.set(num, { error: "Еконт не върна данни" });
      if (r.error || !r.status) return out.set(num, { error: String(r.error?.message || "грешка") });
      out.set(num, econtState(r.status));
    });
  }
  return out;
}

export async function econtCheck(creds: Creds) {
  await econt("/Profile/ProfileService.getClientProfiles.json", creds, {});
}

export const COURIERS = {
  speedy: { label: "Спиди", track: speedyTrack, check: speedyCheck },
  econt: { label: "Еконт", track: econtTrack, check: econtCheck },
} as const;
export type CourierId = keyof typeof COURIERS;
export const isCourier = (c: unknown): c is CourierId => c === "speedy" || c === "econt";

/** Public tracking page for the customer/owner. */
export function trackingUrl(courier: string | null, no: string | null): string | null {
  if (!no) return null;
  if (courier === "speedy") return `https://www.speedy.bg/bg/track-shipment?shipmentNumber=${encodeURIComponent(no)}`;
  if (courier === "econt") return `https://www.econt.com/services/track-shipment/${encodeURIComponent(no)}`;
  return null;
}
