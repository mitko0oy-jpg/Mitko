// Офисите и автоматите на куриерите в чужбина за падащото меню в касата (/k.js) – от „Courier Nomenclatures“ на BigArena
// (my.bigarena.net/docs, от 07.12.2026). Поръчките в чужбина отиват от ConvertBuilder направо в BigArena, затова касата
// записва избраната точка в адреса на поръчката („Výdajné miesto packeta[1234]: …“) и BigArena я чете оттам.
//
// Правилата на BigArena: 2 заявки в секунда на магазин (общо за всички списъци, всички куриери), без заявки от касата –
// списъците се свалят, пазят се у нас и се обновяват веднъж на ден (техните копия се обновяват в 01:00 по софийско).
// Затова: услугите (GET /couriers) и точките по куриер и държава се пазят в `settings` (`ba_services`,
// `ba_points:<списък>:<държава>`) до 20 часа, а касата чете само нашия отговор (CDN го пази ден).
import { BASE } from "./bigarena.mts";
import { getSetting, setSetting } from "./db.mts";
import { HttpError } from "./http.mts";

/** One BigArena service with pick-up points (office or automat/locker), e.g. packeta.packeta_sk_zbox. */
export type BaService = {
  courier: string; // "packeta", "gls_sk", "box_now"… (the courier's code in BigArena)
  code: string; // the service's code
  shippingCode: string; // „courier.service“ – what BigArena calls shipping_code
  type: "office" | "aps";
  nomenclature: string; // „couriers/nomenclature/packeta/offices“ – the list of its points
  countries: { country: string; cod: boolean }[];
};

/**
 * One point, as kept: [id, city, name, address, automat 1/0, post code, the services it is valid for (space-separated)].
 * The id is the one in BigArena's list (`id`; `pclshopid` for GLS, `code` where there is no id, `name` for InPost).
 */
export type PointRow = [string, string, string, string, 0 | 1, string, string];

const NOMEN = /^\/?(?:api\/v1\/)?(couriers\/nomenclature\/([a-z0-9_]{1,40})\/[a-z0-9_]{1,40})\/?$/i;
const SHIPPING_CODE = /^[a-z0-9_]{1,40}\.[a-z0-9_]{1,60}$/;
export const isShippingCode = (v: unknown) => typeof v === "string" && SHIPPING_CODE.test(v);

/** GET /couriers → the services with pick-up points (doors are not for the office picker). */
export function pickServices(data: any): BaService[] {
  const couriers: any[] = Array.isArray(data?.data) ? data.data : data?.data && typeof data.data === "object" ? [data.data] : Array.isArray(data) ? data : [];
  const out: BaService[] = [];
  for (const c of couriers) {
    for (const s of Array.isArray(c?.services) ? c.services : []) {
      const type = s?.delivery_type === "aps" ? "aps" : s?.delivery_type === "office" ? "office" : null;
      const m = NOMEN.exec(String(s?.points_nomenclature || "").trim());
      const courier = String(c?.code || m?.[2] || "").toLowerCase();
      const shippingCode = String(s?.shipping_code || `${courier}.${s?.code || ""}`).toLowerCase();
      if (!type || !m || !isShippingCode(shippingCode)) continue;
      const countries = (Array.isArray(s?.countries) ? s.countries : [])
        .map((x: any) => ({ country: String(x?.country || "").toUpperCase(), cod: x?.cod !== false }))
        .filter((x: { country: string }) => /^[A-Z]{2}$/.test(x.country));
      out.push({ courier, code: String(s?.code || shippingCode.split(".")[1]), shippingCode, type, nomenclature: m[1].toLowerCase(), countries });
    }
  }
  return out;
}

// ---------- the API, at most 2 requests a second ----------

let lastCall = 0;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function pace() {
  const wait = lastCall + 550 - Date.now();
  if (wait > 0) await sleep(wait);
  lastCall = Date.now();
}

async function baGet(token: string, path: string, params: Record<string, string | number>, timeoutMs = 40_000): Promise<any> {
  const u = new URL(`${BASE()}/${path.replace(/^\//, "")}`);
  for (const [k, v] of Object.entries(params)) u.searchParams.set(k, String(v));
  for (let attempt = 0; ; attempt++) {
    await pace();
    let res: Response;
    try {
      res = await fetch(u, { headers: { authorization: `Bearer ${token}`, accept: "application/json" }, signal: AbortSignal.timeout(timeoutMs) });
    } catch (e: any) {
      throw new HttpError(502, "bigarena", `BigArena не отговаря (${e?.name === "TimeoutError" ? "изтече времето" : e?.message || "мрежа"}).`);
    }
    if (res.status === 429 && attempt < 2) {
      // Over their 2 a second: wait as long as they say (0–1 s) and ask again.
      const after = Math.min(3, Math.max(0.5, Number(res.headers.get("retry-after")) || 1));
      await sleep(after * 1000);
      continue;
    }
    const data: any = await res.json().catch(() => null);
    if (res.status === 401 || res.status === 403) throw new HttpError(400, "bigarena", "BigArena не прие токена на магазина.");
    if (!res.ok) throw new HttpError(502, "bigarena", `BigArena: ${data?.message || `HTTP ${res.status}`}`);
    return data;
  }
}

// ---------- the services ----------

const DAY = 20 * 3600000; // „once a day“, a little earlier so it is fresh by the morning

/** Every service with pick-up points BigArena has (the same for every shop – what a shop may use is in its BigArena settings). */
export async function baServices(token: string, fresh = false): Promise<BaService[]> {
  const cached = await getSetting<{ at: number; v: number; list: BaService[] }>("ba_services");
  if (!fresh && cached?.v === 1 && Date.now() - cached.at < DAY && cached.list.length) return cached.list;
  try {
    const list = pickServices(await baGet(token, "couriers", {}));
    if (!list.length && cached?.list?.length) return cached.list;
    await setSetting("ba_services", { at: Date.now(), v: 1, list });
    return list;
  } catch (e) {
    if (cached?.list?.length) return cached.list; // yesterday's list rather than none
    throw e;
  }
}

// ---------- the points ----------

const clean = (v: unknown, max = 160) => String(v ?? "").replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, max);
/** The first filled field (some of BigArena's lists have keys with a space at the end: „latitude “). */
function first(o: any, ...keys: string[]) {
  for (const k of keys) {
    const v = o?.[k] ?? o?.[`${k} `];
    if (v != null && typeof v !== "object" && clean(v)) return clean(v);
  }
  return "";
}

/** One point of any courier's list → our row, or null for a point that is closed / hidden. */
export function pointRow(o: any, courier: string): (PointRow & { country?: string }) | null {
  if (!o || typeof o !== "object") return null;
  if ("displayFrontend" in o && Number(o.displayFrontend) === 0) return null;
  const status = o.status ?? o.Status;
  if (status === 0 || status === "0" || (typeof status === "string" && /non.?operat|disabl|closed|inactive|removed|suspend/i.test(status))) return null;
  const c = courier.toLowerCase();
  const id = c === "inpost" ? first(o, "name", "id") : c.startsWith("gls") ? first(o, "pclshopid", "id", "code") : first(o, "pclshopid", "id", "ID", "Id", "code");
  if (!id || id.length > 40) return null;
  let name = c === "inpost" ? `Paczkomat ${first(o, "name")}` : first(o, "name", "station_descr", "description", "Name", "title", "carrier_name");
  const street = [first(o, "street_type"), first(o, "street", "street_name", "Street"), first(o, "streetNumber", "street_num", "houseNumber", "building_number")].filter(Boolean).join(" ");
  const address = first(o, "full_address", "address", "address_1", "Address") || street;
  const city = first(o, "city", "city_name", "Town", "town", "area_descr", "address_2");
  const zip = first(o, "post_code", "zip", "zipcode", "zipCode", "postalCode", "postal_code", "PostalCode").slice(0, 12);
  if (!name) name = [o.carrier_name, city].filter(Boolean).join(" ") || address;
  const kind = String(o.location_type || o.type || "").toLowerCase();
  const aps = kind === "aps" || /locker|apt|parcelbox|parcel_box/.test(kind) ? 1 : 0;
  const codes = (Array.isArray(o.shipping_codes) ? o.shipping_codes : o.shipping_code ? [o.shipping_code] : [])
    .map((x: unknown) => String(x).toLowerCase())
    .filter(isShippingCode)
    .join(" ");
  const country = first(o, "country_code", "countryISO", "country", "countryCode").toUpperCase();
  const row = [id, city, clean(name, 120), clean(address, 200), aps, zip, codes] as PointRow & { country?: string };
  if (/^[A-Z]{2}$/.test(country)) row.country = country;
  return row;
}

/** Downloads one courier's points in one country (BigArena: one request is a full list; still page by page to be safe). */
async function download(token: string, nomenclature: string, country: string, courier: string): Promise<PointRow[]> {
  const out: PointRow[] = [];
  const seen = new Set<string>();
  // GLS' list takes the country in small letters (their docs: „sk, ro, si“).
  const cc = courier.startsWith("gls") ? country.toLowerCase() : country;
  const per = 20000;
  for (let page = 1; page <= 30; page++) {
    const r = await baGet(token, nomenclature, { "filters[country_code]": cc, per_page: per, page });
    const rows: any[] = Array.isArray(r?.data) ? r.data : Array.isArray(r) ? r : [];
    for (const raw of rows) {
      const p = pointRow(raw, courier);
      if (!p) continue;
      // A list that does not filter by country: keep only this country's points.
      if (p.country && p.country !== country) continue;
      delete p.country;
      if (seen.has(p[0])) continue;
      seen.add(p[0]);
      out.push(p);
    }
    const last = Number(r?.meta?.last_page) || 0;
    if (rows.length < per || !last || page >= last) break;
  }
  return out;
}

export const pointsKey = (nomenclature: string, country: string) => `ba_points:${nomenclature.replace(/^couriers\/nomenclature\//, "").replace(/[^a-z0-9_]+/gi, "_")}:${country}`;

/** One courier's points in one country, kept up to 20 hours; yesterday's list when BigArena fails or returns nothing. */
export async function baPoints(token: string, nomenclature: string, country: string): Promise<PointRow[]> {
  const m = NOMEN.exec(nomenclature);
  if (!m || !/^[A-Z]{2}$/.test(country)) throw new HttpError(400, "bigarena", "Непознат списък с офиси.");
  const key = pointsKey(m[1].toLowerCase(), country);
  const cached = await getSetting<{ at: number; v: number; rows: PointRow[] }>(key);
  if (cached?.v === 1 && Date.now() - cached.at < DAY) return cached.rows;
  let rows: PointRow[];
  try {
    rows = await download(token, m[1].toLowerCase(), country, m[2].toLowerCase());
  } catch (e) {
    if (cached?.rows?.length) return cached.rows;
    throw e;
  }
  if (!rows.length && cached?.rows?.length) {
    await setSetting(key, { ...cached, at: Date.now() - DAY + 3600000 }); // ask again in an hour
    return cached.rows;
  }
  await setSetting(key, { at: Date.now(), v: 1, rows });
  return rows;
}

/** The courier part of a service code: „packeta.packeta_sk_zbox“ → „packeta“. */
export const courierOfCode = (shippingCode: string) => shippingCode.split(".")[0];

/**
 * The points for a shop's office picker: the chosen services in the shop's country (automats only if asked),
 * as [id, city, name, address, "a" | "", courier, post code] – what /k.js shows and writes as „<…> courier[id]: …“.
 */
export async function pointsForShop(token: string, country: string, chosen: string[], automats: boolean) {
  const all = await baServices(token);
  const services = all.filter((s) => chosen.includes(s.shippingCode));
  const byList = new Map<string, BaService[]>();
  for (const s of services) (byList.get(s.nomenclature) || byList.set(s.nomenclature, []).get(s.nomenclature)!).push(s);
  const out: string[][] = [];
  const seen = new Set<string>();
  const missing = chosen.filter((c) => !services.some((s) => s.shippingCode === c));
  for (const [list, svc] of byList) {
    const courier = list.split("/")[2];
    const rows = await baPoints(token, list, country);
    const codes = new Set(svc.map((s) => s.shippingCode));
    const types = new Set(svc.map((s) => s.type));
    for (const r of rows) {
      const valid = r[6] ? r[6].split(" ").some((c) => codes.has(c)) : types.has(r[4] ? "aps" : "office");
      if (!valid || (r[4] && !automats)) continue;
      const k = `${courier}:${r[0]}`;
      if (seen.has(k)) continue;
      seen.add(k);
      out.push([r[0], r[1], r[2], r[3], r[4] ? "a" : "", courier, r[5]]);
    }
  }
  out.sort((a, b) => a[1].localeCompare(b[1]) || a[2].localeCompare(b[2]));
  return { offices: out, missing };
}
