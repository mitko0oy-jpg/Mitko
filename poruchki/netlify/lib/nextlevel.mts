// Next Level (фулфилмънт и куриер за чужбина: GLS, PostaSi, …). OrderDesk пита API-то им за пратките
// (https://api.nextlevel.delivery/v1, хедъри app-id и app-secret – виж nextlevel-delivery.readme.io) и връзва всяка
// с поръчката в чужбина: по номера на товарителницата (на Next Level или на подизпълнителя), иначе по телефона,
// наложения платеж и датата. Така поръчките в чужбина получават истински статус (взета, в офис, върната).
// Достъпът е в Куриери → Next Level (криптиран, `settings` `nextlevel@<фирма>`) или NEXTLEVEL_APP_ID / NEXTLEVEL_APP_SECRET за фирма 1.
import type { ParcelState, ParcelStatus } from "./couriers.mts";
import { getSetting, one, q, setSetting } from "./db.mts";
import { env, HttpError } from "./http.mts";
import { seal, unseal } from "./secret.mts";
import { cKey, companyId, ENV_COMPANY } from "./tenant.mts";

const BASE = () => `${(env("NEXTLEVEL_API_URL") || "https://api.nextlevel.delivery").replace(/\/$/, "")}/v1`;

export type NlCreds = { appId: string; secret: string };
type Stored = { appId: string; sealed: string; at: string; ok?: boolean; error?: string | null; last?: Record<string, unknown> };

export async function nlCreds(): Promise<NlCreds | null> {
  const s = await getSetting<Stored>(cKey("nextlevel"));
  if (s?.sealed) {
    try {
      return { appId: s.appId, secret: unseal<string>(s.sealed) };
    } catch {
      return null;
    }
  }
  if (companyId() === ENV_COMPANY && env("NEXTLEVEL_APP_ID") && env("NEXTLEVEL_APP_SECRET")) return { appId: env("NEXTLEVEL_APP_ID")!, secret: env("NEXTLEVEL_APP_SECRET")! };
  return null;
}

export async function nlInfo() {
  const s = await getSetting<Stored>(cKey("nextlevel"));
  const fromEnv = !s && companyId() === ENV_COMPANY && Boolean(env("NEXTLEVEL_APP_ID") && env("NEXTLEVEL_APP_SECRET"));
  const state = s || (fromEnv ? await getSetting<any>(cKey("nextlevel_state")) : null);
  return {
    configured: Boolean(s?.sealed) || fromEnv,
    source: s ? "app" : fromEnv ? "env" : null,
    appId: s?.appId || (fromEnv ? env("NEXTLEVEL_APP_ID") : "") || "",
    at: s?.at || null,
    ok: state?.ok ?? null,
    error: state?.error ?? null,
    last: state?.last || null,
  };
}

async function nl<T = any>(c: NlCreds, path: string, params: Record<string, string | number> = {}, timeoutMs = 25_000): Promise<T> {
  const u = new URL(`${BASE()}/${path.replace(/^\//, "")}`);
  for (const [k, v] of Object.entries(params)) u.searchParams.set(k, String(v));
  let res: Response;
  try {
    res = await fetch(u, { headers: { "app-id": c.appId, "app-secret": c.secret, accept: "application/json" }, signal: AbortSignal.timeout(timeoutMs) });
  } catch (e: any) {
    throw new HttpError(502, "nextlevel", `Next Level не отговаря (${e?.name === "TimeoutError" ? "изтече времето" : e?.message || "мрежа"}).`);
  }
  const data: any = await res.json().catch(() => null);
  if (!res.ok || data?.error) {
    const msg = data?.error?.message || data?.message || `HTTP ${res.status}`;
    const auth = res.status === 401 || res.status === 403 || /unauth|forbidden|credential|app.?id|secret/i.test(String(msg));
    throw new HttpError(auth ? 400 : 502, "nextlevel", auth ? `Next Level не прие App ID / Secret (${msg}).` : `Next Level: ${msg}`);
  }
  return data as T;
}

/** The shipments created between two days (all pages). */
export async function listShipments(c: NlCreds, from: string, to: string, deadline = Date.now() + 60_000) {
  const out: any[] = [];
  for (let page = 1; page <= 200; page++) {
    const r: any = await nl(c, "shipments/", { from, to, page, per_page: 100 });
    const rows: any[] = Array.isArray(r) ? r : Array.isArray(r?.data) ? r.data : [];
    out.push(...rows);
    const last = Number(r?.meta?.last_page || r?.last_page) || 0;
    if (rows.length < 100 || (last && page >= last) || Date.now() > deadline) break;
  }
  return out;
}

/** Saves App ID + Secret only after Next Level has accepted them. */
export async function saveNl(appId: string, secret: string) {
  const c = { appId: appId.trim(), secret: secret.trim() };
  if (c.appId.length < 6 || c.secret.length < 10) throw new HttpError(400, "nextlevel", "Попълни App ID и Secret от Next Level.");
  const today = new Date().toISOString().slice(0, 10);
  await nl(c, "shipments/", { from: today, to: today, page: 1, per_page: 1 });
  await setSetting(cKey("nextlevel"), { appId: c.appId, sealed: seal(c.secret), at: new Date().toISOString(), ok: true, error: null } satisfies Stored);
}

export async function forgetNl() {
  await setSetting(cKey("nextlevel"), null);
}

// ---------- statuses ----------

// Next Level's status_id (readme: Track → statuses) → ours.
const DELIVERED = new Set([11, 38]); // delivered, collected
const AT_OFFICE = new Set([6, 21, 31]); // in_office, in_locker, in_parcelshop
const RETURNED = new Set([10, 13, 14, 16, 17, 19, 26]); // returned, lost, delivered_to_sender, returned_to_hub, … return_created, in_carrier
const REFUSED = new Set([30]);
const PREPARED = new Set([1, 22]); // in_sender, confirmed
const CANCELLED = 12;

/** "2026-11-27 17:15:00" (Sofia time) → ISO. */
export function sofiaIso(s: unknown): string | null {
  const t = String(s || "").trim();
  if (!t) return null;
  if (/[zZ]|[+-]\d\d:?\d\d$/.test(t)) return new Date(t).toISOString();
  const m = /^(\d{4})-(\d\d)-(\d\d)[ T](\d\d):(\d\d)(?::(\d\d))?/.exec(t);
  if (!m) return Number.isFinite(Date.parse(t)) ? new Date(t).toISOString() : null;
  const asUtc = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +(m[6] || 0));
  // Sofia's offset on that day (summer +3, winter +2).
  const local = new Date(asUtc).toLocaleString("en-US", { timeZone: "Europe/Sofia" });
  const off = Date.parse(`${local} UTC`) - asUtc;
  return new Date(asUtc - off).toISOString();
}

export function stateOf(sh: any): ParcelState | null {
  const id = Number(sh?.status_id);
  if (!id || id === CANCELLED) return null;
  const moves: any[] = Array.isArray(sh?.movements) ? sh.movements : [];
  const events = moves
    .map((m) => ({ ...(AT_OFFICE.has(Number(m?.status_id))?{officeArrival:true}:{}),at: sofiaIso(m?.date), text: String(m?.description || m?.status || m?.comment || "").slice(0, 200), place: String(m?.place || "").slice(0, 120) || undefined }))
    .filter((e) => e.text||e.officeArrival);
  const lastMove = moves.length ? moves[moves.length - 1] : null;
  const status: ParcelStatus = DELIVERED.has(id) ? "delivered" : REFUSED.has(id) ? "refused" : RETURNED.has(id) ? "returned" : AT_OFFICE.has(id) ? "at_office" : PREPARED.has(id) ? "prepared" : "in_transit";
  const at = sofiaIso(sh?.last_movement) || sofiaIso(lastMove?.date) || sofiaIso(sh?.updated_at) || null;
  const final = status === "delivered" || status === "returned" || status === "refused";
  const doneMove = [...moves].reverse().find((m) => DELIVERED.has(Number(m?.status_id)));
  const officeMove = moves.find((m) => AT_OFFICE.has(Number(m?.status_id)));
  const sub = String(sh?.subcontractor || "").trim();
  const text = String(lastMove?.description || sh?.status || "").trim();
  return {
    status,
    text: `${sub && sub !== "NextLevel" ? `${sub}: ` : "Next Level: "}${text || status}`.slice(0, 300),
    at,
    final,
    deliveredAt: status === "delivered" ? sofiaIso(doneMove?.date) || at : null,
    events,
    officeAt: status === "at_office" ? sofiaIso(officeMove?.date) || at : null,
  };
}

const key9 = (p: unknown) => String(p || "").replace(/\D/g, "").slice(-9);
const nums = (sh: any) =>
  [sh?.courier_awb, sh?.awb, ...(Array.isArray(sh?.parcels) ? sh.parcels.flatMap((p: any) => [p?.courier_awb, p?.awb]) : [])]
    .map((x) => String(x || "").trim())
    .filter((x) => x.length >= 5);
const codOf = (sh: any) => [sh?.price?.native_cod, sh?.price?.cod, sh?.cod].map((x) => Number(x)).filter((x) => Number.isFinite(x) && x > 0);

/** Every shipment of the last 60 days → its order abroad; the order gets the waybill number and the status. */
export async function runNextLevel(deadline: number, apply: (id: number, trackingNo: string, st: ParcelState, orderedAt: string) => Promise<boolean>) {
  const c = await nlCreds();
  if (!c) return { skipped: "not connected" };
  const co = companyId();
  const to = new Date().toISOString().slice(0, 10);
  const from = new Date(Date.now() - 60 * 86400e3).toISOString().slice(0, 10);
  const out = { shipments: 0, matched: 0, numbered: 0, changed: 0, unmatched: 0, cancelled: 0 };
  let ships: any[];
  try {
    ships = await listShipments(c, from, to, deadline - 5000);
  } catch (e: any) {
    await noteNl(false, e.message);
    throw e;
  }
  out.shipments = ships.length;
  const orders = await q<any>(
    `SELECT o.id, o.phone, o.total::float AS total, o.total_eur::float AS total_eur, o.ordered_at, o.tracking_no, o.parcel_final, o.stage
       FROM orders o JOIN shops s ON s.id = o.shop
      WHERE s.company_id = $1 AND s.region = 'abroad' AND o.ordered_at > now() - interval '75 days'
        AND o.stage NOT IN ('abandoned', 'duplicate')`,
    [co],
  );
  const byNo = new Map<string, any>();
  const byPhone = new Map<string, any[]>();
  for (const o of orders) {
    if (o.tracking_no) byNo.set(String(o.tracking_no).trim(), o);
    const k = key9(o.phone);
    if (k.length === 9) (byPhone.get(k) || byPhone.set(k, []).get(k)!).push(o);
  }
  const used = new Set<number>();
  // The oldest shipments first: a client with two orders gets them in order.
  ships.sort((a, b) => String(a?.created_at || "").localeCompare(String(b?.created_at || "")));
  for (const sh of ships) {
    if (Date.now() > deadline) break;
    if (Number(sh?.status_id) === CANCELLED) {
      out.cancelled++;
      continue;
    }
    const ids = nums(sh);
    let o = ids.map((n) => byNo.get(n)).find(Boolean);
    if (!o) {
      const created = Date.parse(sofiaIso(sh?.created_at) || "") || Date.now();
      const cods = codOf(sh);
      const near = (byPhone.get(key9(sh?.receiver?.phone)) || []).filter((x) => {
        if (used.has(Number(x.id)) || x.tracking_no || x.stage === "canceled" || x.stage === "archived") return false;
        const t = Date.parse(x.ordered_at);
        return t <= created + 86400e3 && t >= created - 20 * 86400e3;
      });
      // Same phone and the same cash on delivery; if the sum differs (a changed order), only when there is a single order.
      const sameSum = near.filter((x) => !cods.length || cods.some((v) => Math.abs(v - x.total) <= 1 || Math.abs(v - x.total_eur) <= 0.5));
      const cands = sameSum.length ? sameSum : near.length === 1 ? near : [];
      // The order closest before the shipment.
      o = cands.sort((a, b) => Math.abs(created - Date.parse(a.ordered_at)) - Math.abs(created - Date.parse(b.ordered_at)))[0];
    }
    if (!o) {
      out.unmatched++;
      continue;
    }
    used.add(Number(o.id));
    out.matched++;
    let no = o.tracking_no ? String(o.tracking_no) : "";
    if (!no) {
      no = String(sh?.courier_awb || sh?.awb || ids[0] || "");
      if (!no) continue;
      const sub = String(sh?.subcontractor || "").trim().toLowerCase().replace(/\s+/g, "") || "nextlevel";
      const r = await one<any>(
        `UPDATE orders SET tracking_no = $2, courier = $3, tracking_source = 'nextlevel', tracking_url = coalesce(tracking_url, $4)
          WHERE id = $1 AND tracking_no IS NULL RETURNING id`,
        [o.id, no, sub.slice(0, 30), String(sh?.tracking_link || sh?.parcels?.[0]?.tracking_link || "") || null],
      );
      if (!r) continue;
      out.numbered++;
    }
    const taken=(Array.isArray(sh?.movements)?sh.movements:[]).find((m:any)=>[2,3,4].includes(Number(m?.status_id)));
    const sent=sofiaIso(taken?.date)||sofiaIso(sh?.pickup_date);
    if(sent&&Date.parse(sent)>=Date.parse(o.ordered_at)&&Date.parse(sent)<=Date.now())
      await q("UPDATE orders SET sent_at=$2::timestamptz WHERE id=$1 AND tracking_no=$3 AND tracking_source IN ('bigarena','nextlevel','cb') AND sent_at IS DISTINCT FROM $2::timestamptz AND (delivered_at IS NULL OR delivered_at>$2::timestamptz)",[o.id,sent,no]);
    if (o.parcel_final) continue;
    const st = stateOf(sh);
    if (st && (await apply(Number(o.id), no, st, o.ordered_at))) out.changed++;
  }
  await noteNl(true, null, { ...out, at: new Date().toISOString() });
  return out;
}

async function noteNl(ok: boolean, error: string | null, last?: Record<string, unknown>) {
  const s = await getSetting<Stored>(cKey("nextlevel"));
  if (s) await setSetting(cKey("nextlevel"), { ...s, ok, error, ...(last ? { last } : {}) });
  else {
    const prev = (await getSetting<any>(cKey("nextlevel_state"))) || {};
    await setSetting(cKey("nextlevel_state"), { ...prev, ok, error, ...(last ? { last } : {}) });
  }
}

export async function abroadNotFound() {
  // Orders abroad, at least 3 days old, still without a waybill: Next Level has no shipment for them.
  return one<any>(
    `SELECT count(*)::int AS n FROM orders o JOIN shops s ON s.id = o.shop
      WHERE s.company_id = $1 AND s.region = 'abroad' AND o.stage = 'new' AND o.tracking_no IS NULL AND o.archived_at IS NULL
        AND o.ordered_at < now() - interval '3 days' AND o.ordered_at > now() - interval '75 days'`,
    [companyId()],
  );
}
