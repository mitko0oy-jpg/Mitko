// Making waybills with Speedy and Econt, set up the way Middleware made them:
// Speedy – sender's contract client, drop-off at the sender's office, service 505, cash on delivery with
//          fiscal receipt lines, "test before paying", the sender pays the courier, ref1 = order number.
// Econt  – sender's profile, sender's office, cash on delivery under the COD agreement, SMS to the receiver,
//          the sender pays.
import { EDU_SHOP, eduPack } from "./edu-access.mts";
import { createHash } from "node:crypto";
import { recipientMatch, suggestRecipients, clean, phoneKey } from "./redirect-match.mts";
import { econtState } from "./couriers.mts";
import { tx } from "./db.mts";
import { syncShopNow } from "./shop-push.mts";
import { cleanBefore, courierOf } from "./cb.mts";
import type { Creds } from "./couriers.mts";
import { getSetting, one, q, setSetting } from "./db.mts";
import { cKey, companyId, ENV_COMPANY, inCompany } from "./tenant.mts";
import { env, HttpError } from "./http.mts";
import { loadCreds } from "./track.mts";
import { addEvent } from "./edit.mts";
import { mergeLabels } from "./label-pdf.mts";
import { completeSpeedyLabels, type LabelInfo, type PackLine } from "./speedy-label.mts";

type Fetch = typeof fetch;
let fetchImpl: Fetch = (...a) => fetch(...a);
export function setWaybillFetch(f: Fetch | null) {
  fetchImpl = f || ((...a) => fetch(...a));
}

const round2 = (x: number) => Math.round((Number(x) || 0) * 100) / 100;
const fail = (message: string) => new HttpError(400, "courier", message);

// ---------------- sender defaults ----------------

export type Defaults = {
  speedy: { clientId: number | null; dropoffOfficeId: number | null; serviceId: number; obpd: "TEST" | "OPEN" | ""; package: string; weight: number; vatGroup: string; paper: "A6" | "A4" };
  // agentName/agentPhone: „упълномощено лице“ – Econt requires one when the sender is a company (юридическо лице).
  // clientNumber (e.g. „СФ9793“) + payMethod: how the sender pays the delivery – as in Middleware: cash, with the client number.
  econt: { senderOfficeCode: string; sms: boolean; weight: number; agreement: boolean; payAfterTest: boolean; payAfterAccept: boolean; agentName: string; agentPhone: string; clientNumber: string; payMethod: "cash" | "credit" };
};

const BUILT_IN: Defaults = {
  speedy: { clientId: null, dropoffOfficeId: null, serviceId: 505, obpd: "TEST", package: "ENVELOPE", weight: 1, vatGroup: "А", paper: "A6" },
  econt: { senderOfficeCode: "", sms: true, weight: 0.5, agreement: true, payAfterTest: false, payAfterAccept: false, agentName: "", agentPhone: "", clientNumber: "", payMethod: "cash" },
};

/** Built-in values, then SHIPPING_DEFAULTS from the Netlify env, then what was saved in Настройки. */
export async function getDefaults(): Promise<Defaults> {
  let fromEnv: any = {};
  try {
    fromEnv = companyId() === ENV_COMPANY ? JSON.parse(env("SHIPPING_DEFAULTS") || "{}") : {};
  } catch {
    fromEnv = {};
  }
  const saved: any = (await getSetting(cKey("shipping"))) || {};
  return {
    speedy: { ...BUILT_IN.speedy, ...fromEnv.speedy, ...saved.speedy },
    econt: { ...BUILT_IN.econt, ...fromEnv.econt, ...saved.econt },
  };
}

export async function saveDefaults(input: any): Promise<Defaults> {
  const cur = await getDefaults();
  const sp = input?.speedy || {};
  const ec = input?.econt || {};
  const int = (v: unknown, d: number | null) => (v === "" || v === null ? null : Number.isFinite(Number(v)) ? Math.trunc(Number(v)) : d);
  const num = (v: unknown, d: number) => (Number(v) > 0 && Number(v) <= 50 ? round2(Number(v)) : d);
  const next: Defaults = {
    speedy: {
      clientId: sp.clientId !== undefined ? int(sp.clientId, cur.speedy.clientId) : cur.speedy.clientId,
      dropoffOfficeId: sp.dropoffOfficeId !== undefined ? int(sp.dropoffOfficeId, cur.speedy.dropoffOfficeId) : cur.speedy.dropoffOfficeId,
      serviceId: int(sp.serviceId, cur.speedy.serviceId) || cur.speedy.serviceId,
      obpd: ["TEST", "OPEN", ""].includes(sp.obpd) ? sp.obpd : cur.speedy.obpd,
      package: typeof sp.package === "string" && /^[A-Z_]{2,20}$/.test(sp.package) ? sp.package : cur.speedy.package,
      weight: num(sp.weight, cur.speedy.weight),
      vatGroup: ["А", "Б", "В", "Г"].includes(sp.vatGroup) ? sp.vatGroup : cur.speedy.vatGroup,
      paper: sp.paper === "A4" ? "A4" : sp.paper === "A6" ? "A6" : cur.speedy.paper,
    },
    econt: {
      senderOfficeCode: typeof ec.senderOfficeCode === "string" ? ec.senderOfficeCode.trim().slice(0, 10) : cur.econt.senderOfficeCode,
      sms: typeof ec.sms === "boolean" ? ec.sms : cur.econt.sms,
      weight: num(ec.weight, cur.econt.weight),
      agreement: typeof ec.agreement === "boolean" ? ec.agreement : cur.econt.agreement,
      payAfterTest: typeof ec.payAfterTest === "boolean" ? ec.payAfterTest : cur.econt.payAfterTest,
      payAfterAccept: typeof ec.payAfterAccept === "boolean" ? ec.payAfterAccept : cur.econt.payAfterAccept,
      agentName: typeof ec.agentName === "string" ? ec.agentName.replace(/\s+/g, " ").trim().slice(0, 80) : cur.econt.agentName,
      agentPhone: typeof ec.agentPhone === "string" ? ec.agentPhone.replace(/[^\d+]/g, "").slice(0, 20) : cur.econt.agentPhone,
      clientNumber: typeof ec.clientNumber === "string" ? ec.clientNumber.replace(/\s+/g, "").toUpperCase().slice(0, 20) : cur.econt.clientNumber,
      payMethod: ec.payMethod === "credit" ? "credit" : ec.payMethod === "cash" ? "cash" : cur.econt.payMethod,
    },
  };
  await setSetting(cKey("shipping"), next);
  return next;
}

// ---------------- the draft shown in the waybill window ----------------

export type Draft = {
  courier: "speedy" | "econt";
  type: "office" | "automat" | "address";
  officeId: string; // Speedy office id or Econt office code
  guessed?: boolean; // office found by its name, the person checks it
  officeName: string;
  city: string;
  zip: string;
  address: string;
  name: string;
  phone: string;
  cod: number; // 0 = no cash on delivery
  weight: number;
  contents: string;
  obpd: "TEST" | "OPEN" | ""; // Speedy: open / test before paying
  before: string; // to an address before this time on a working day („12:00“), Econt only; "" = any time
};

export type OrderRow = Record<string, any>;

export function draftFor(o: OrderRow, def: Defaults): Draft {
  const d = o.delivery || {};
  const courier: "speedy" | "econt" = d.courier === "econt" || d.courier === "speedy" ? d.courier : courierOf(o.shipping_name) === "econt" ? "econt" : "speedy";
  // Office stays office even without its code: the dialog asks for the office (sending it to an address instead would be wrong).
  const type: Draft["type"] = d.type === "office" || d.type === "automat" ? d.type : "address";
  const isOfficeText = (s: string) => /^\s*До офис/i.test(s || "");
  const address = [o.address, o.address2].filter((s) => s && !isOfficeText(s)).join(", ");
  return {
    courier,
    type,
    officeId: d.officeId ? String(d.officeId) : "",
    officeName: d.officeName || "",
    city: o.city || "",
    zip: o.zip || "",
    address,
    name: o.customer_name || "",
    phone: o.phone || "",
    cod: o.paid ? 0 : round2(Number(o.total)),
    weight: def[courier].weight,
    contents: parcelContents(o.items || [], contentsMax(courier), contentsLine(courier)) || `Поръчка ${o.order_no}`,
    obpd: def.speedy.obpd,
    before: type === "address" ? cleanBefore(d.before) : "",
  };
}

/** Speedy takes up to 100 characters for the contents; Econt's description is longer. */
const contentsMax = (courier: string) => (courier === "econt" ? 200 : 100);
/**
 * Speedy's A6 label prints only the first line of the contents: 41 and 47 characters were printed whole on real labels
 * (11.12.2026), the next word was not – „Литература + Български език + Математика,“ and nothing about the book in the same parcel.
 * Econt prints the whole description on several lines (0 = no such line).
 */
const contentsLine = (courier: string) => (courier === "econt" ? 0 : 45);

// Short names for the waybill, so every product fits (Speedy: 100 characters). Cyrillic needs its own word edges.
const W = (s: string) => new RegExp(`(?<![\\p{L}\\d])${s}(?![\\p{L}])`, "giu");
const SHORT: [RegExp, string][] = [
  [/\s*bee\s?venom\s*/giu, " "],
  [W("за стави и мускули"), "стави"],
  [W("с пчелна отрова"), "пч.отрова"],
  [W("пластир(?:а|и)?"), "пласт."],
  [W("лепенк(?:и|а)"), "леп."],
  [W("хиалуронов(?:а|о)?"), "Хиалур."],
  [W("за"), ""],
];
// Shorter still, only when the text does not fit the one line Speedy prints: the school subjects and the book of Еду Бел.
// The black-and-white spiral book is the usual one (the colour one keeps its „цветно“).
const COMPACT: [RegExp, string][] = [
  [/\s*\((?:ъпсел|добавка|в комплект|с картите|към поръчката)\)/giu, ""],
  [/\s+[–—-]\s+печатно издание/giu, ""],
  [/\s+[–—-]\s+черно-бял[аои],?\s*\(?спирала\)?/giu, ""],
  [W("книга-игра"), "Книга"],
  [/[„“”"]/gu, ""],
  [W("литературни"), "Лит."],
  [W("литература"), "Лит."],
  [W("български език"), "Бълг. език"],
  [W("математика"), "Мат."],
];
// Words that say nothing to whoever packs.
const NOISE: [RegExp, string][] = [
  [/\s*\((?:ъпсел|добавка|в комплект|с картите|към поръчката|ултра силна формула)\)/giu, ""],
  [/\s+[–—-]\s+печатно издание/giu, ""],
  [/\s+[–—-]\s+черно-бял[аои],?\s*\(?спирала\)?/giu, ""],
];
export function shortName(name: string, compact = false) {
  let s = String(name || "");
  for (const [re, to] of compact ? [...COMPACT, ...SHORT] : SHORT) s = s.replace(re, to);
  return s.replace(/\s+/g, " ").trim();
}

// Offer words of the shop after a dash: „… – −50% към поръчка над 34,90 €“, „… – специална цена към поръчката“.
const OFFER = /\s+[–—-]\s+[^–—]*(%|цена|поръчка|отстъпка|промо|намален)[^–—]*$/iu;

/** A file, not a thing for the box – also when an edited or recovered order has lost the shop's „digital“ mark. */
const isDigital = (i: any) => {
  const name = String(i?.name || "").replace(/^Подарък\s*:?\s*/iu, "");
  return !!i?.digital || /^(pdf|дигитал)/iu.test(name) || (!(Number(i?.total) > 0) && /(?<!\p{L})pdf(?!\p{L})|дигитал/iu.test(name));
};

/** The products to pack (without the digital ones, unless the order has nothing else). */
function physicalItems(items: any[]) {
  const all = (items || []).filter((i: any) => String(i?.name || "").trim());
  return all.some((i: any) => !isDigital(i)) ? all.filter((i: any) => !isDigital(i)) : all;
}

/** The products for the label: the name without the shop's offer words, and a short one for when there is little room. */
export function packLines(items: any[]): PackLine[] {
  return physicalItems(items).flatMap((i: any) => {
    const bare = String(i.name).replace(OFFER, "").replace(/^(?:Подарък\s*:?|Черен петък:|Добави)\s+/iu, "");
    let name = bare;
    for (const [re, to] of NOISE) name = name.replace(re, to);
    name = name.replace(/\s+/g, " ").trim();
    const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
    return name ? [{ qty: Number(i.qty) || 1, name: cap(name), short: cap(shortName(name, true) || name) }] : [];
  });
}

/**
 * What is in the parcel, as Middleware writes it („Всички продукти от поръчката“), but short so it fits:
 * every product with „x2“ when more than one, gifts marked „подар.“, no digital products (PDFs are not sent),
 * no shop offer words after a dash („… – −50% към поръчка над 34,90 €“), short words („пласт.“, „пч.отрова“).
 * Too long: whole products only, then „и още N“.
 * `line` = how many characters of it the courier's label really prints (Speedy: one line); see `contentsLine`.
 */
export function parcelContents(items: any[], max = 100, line = 0) {
  const physical = physicalItems(items);
  const write = (compact: boolean, gifts: boolean) =>
    physical
      .map((i: any) => {
        let name = String(i.name).replace(OFFER, "").trim();
        const gift = /^Подарък(?![\p{L}])/iu.test(name) || !(Number(i.total) > 0);
        name = shortName(name.replace(/^Подарък\s*:?\s*/i, ""), compact);
        const qty = Number(i.qty) || 1;
        // A line called only „Подарък“ says nothing about what is in the box.
        return name ? `${name}${qty > 1 ? ` x${qty}` : ""}${gift && gifts ? " подар." : ""}` : "";
      })
      .filter(Boolean);
  let parts = write(false, true);
  // Only one line is printed (`line`): shorter words when the text does not fit it, and without „подар.“ when that is what
  // makes every product fit – whoever packs reads the label.
  if (line > 0 && parts.join(", ").length > line) {
    parts = write(true, true);
    const bare = write(true, false);
    if (parts.join(", ").length > line && bare.join(", ").length <= line) parts = bare;
  }
  // Short words also when that is what saves the last product from „и още N“ (Econt's 200 characters).
  if (parts.join(", ").length > max && write(true, false).join(", ").length <= max) parts = write(true, false);
  let text = parts.join(", ");
  if (text.length <= max) return text;
  for (let n = parts.length - 1; n > 0; n--) {
    text = `${parts.slice(0, n).join(", ")} и още ${parts.length - n}`;
    if (text.length <= max) return text;
  }
  return parts[0].slice(0, max);
}

/** Was the text written by hand in the waybill window (not one of ours, whole or cut when the courier was changed)? */
export function typedContents(text: string, o: OrderRow) {
  const ours = ["speedy", "econt"].map((c) => parcelContents(o.items || [], contentsMax(c), contentsLine(c)) || `Поръчка ${o.order_no}`);
  return !!text && !ours.some((t) => t.replace(/\s+/g, " ").startsWith(text));
}

/** What came from the browser, checked and cleaned. */
export function cleanDraft(input: any, fallback: Draft): Draft {
  const s = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");
  const d = { ...fallback, ...(input && typeof input === "object" ? input : {}) };
  const out: Draft = {
    courier: d.courier === "econt" ? "econt" : "speedy",
    type: d.type === "address" ? "address" : d.type === "automat" ? "automat" : "office",
    officeId: s(d.officeId, 12),
    officeName: s(d.officeName, 120),
    city: s(d.city, 80),
    zip: s(d.zip, 10),
    address: s(d.address, 200),
    name: s(d.name, 100),
    phone: s(d.phone, 30),
    cod: Math.max(0, round2(Number(d.cod))),
    weight: Math.min(50, Math.max(0.05, round2(Number(d.weight) || fallback.weight))),
    contents: s(d.contents, contentsMax(d.courier === "econt" ? "econt" : "speedy")) || fallback.contents,
    obpd: d.obpd === "OPEN" || d.obpd === "TEST" ? d.obpd : "",
    before: d.type === "address" ? cleanBefore(d.before) : "",
  };
  if (!out.name) throw fail("Липсва името на получателя.");
  // Econt delivers to an address by 13:00 anyway and takes ~3,94 € for „Приоритетен час“; Speedy has only a fixed hour, for ~13,51 €.
  if (out.before && out.courier !== "econt") throw fail(`Доставка до ${out.before} ч. правим само с Еконт (приоритетен час). Избери Еконт или махни часа.`);
  if (out.phone.replace(/\D/g, "").length < 9) throw fail("Провери телефона на получателя.");
  if (out.type !== "address" && !/^\d{1,8}$/.test(out.officeId)) throw fail("Избери офис или автомат.");
  if (out.type === "address" && (!out.city || out.address.length < 3)) throw fail("За доставка до адрес попълни град и адрес.");
  if (out.cod > 5000) throw fail("Наложеният платеж е твърде голям.");
  return out;
}

// ---------------- Speedy ----------------

// SPEEDY_API_URL / ECONT_API_URL only for the local tests (a fake courier).
const speedyBase = () => env("SPEEDY_API_URL") || "https://api.speedy.bg/v1";

async function speedy(path: string, creds: Creds, body: Record<string, unknown>, binary = false): Promise<any> {
  const res = await fetchImpl(speedyBase() + path, {
    method: "POST",
    headers: { "Content-Type": "application/json; charset=utf-8", Accept: binary ? "application/pdf, application/json" : "application/json" },
    body: JSON.stringify({ userName: creds.user, password: creds.pass, language: "BG", ...body }),
    signal: AbortSignal.timeout(25000),
  });
  const ct = res.headers.get("content-type") || "";
  if (binary && ct.includes("pdf")) return new Uint8Array(await res.arrayBuffer());
  const data: any = await res.json().catch(() => null);
  if (!res.ok || data?.error) throw fail(`Спиди: ${data?.error?.message || `грешка ${res.status}`}`);
  return data;
}

/** Fiscal receipt lines must add up to the cash-on-delivery amount; otherwise one line for the whole order. */
export function fiscalItems(o: OrderRow, cod: number, vatGroup: string) {
  const line = (description: string, amount: number) => ({ description: description.slice(0, 50), vatGroup, amount: round2(amount), amountWithVat: round2(amount) });
  const items = (o.items || []).filter((i: any) => Number(i.total) > 0).map((i: any) => line(String(i.name), Number(i.total)));
  if (Number(o.shipping) > 0) items.push(line("Доставка", Number(o.shipping)));
  const sum = round2(items.reduce((a: number, b: any) => a + b.amount, 0));
  if (!items.length || Math.abs(sum - cod) > 0.009) return [line(`Поръчка ${o.order_no}`, cod)];
  return items;
}

async function speedySite(creds: Creds, city: string, zip: string): Promise<number | null> {
  const name = city.replace(/^(гр\.|с\.|град|село)\s*/i, "").trim().toUpperCase();
  if (!name) return null;
  const d = await speedy("/location/site", creds, { countryId: 100, name, ...(zip ? { postCode: zip } : {}) }).catch(() => null);
  const sites: any[] = d?.sites || [];
  const exact = sites.find((s) => String(s.name).toUpperCase() === name && (!zip || String(s.postCode) === zip)) || sites.find((s) => String(s.name).toUpperCase() === name);
  return exact ? Number(exact.id) : sites.length === 1 ? Number(sites[0].id) : null;
}

function speedyServices(d: Draft, o: OrderRow, def: Defaults["speedy"]) {
  const add: Record<string, unknown> = {};
  if (d.cod > 0) add.cod = { amount: d.cod, processingType: "CASH", currencyCode: "EUR", fiscalReceiptItems: fiscalItems(o, d.cod, def.vatGroup) };
  if (d.obpd && d.type !== "automat") add.obpd = { option: d.obpd, returnShipmentServiceId: def.serviceId, returnShipmentPayer: "SENDER" };
  return add;
}

function speedySender(def: Defaults["speedy"]) {
  if (!def.clientId) throw fail("Спиди: липсва подател. Избери го в Куриери → Спиди.");
  return { clientId: def.clientId, ...(def.dropoffOfficeId ? { dropoffOfficeId: def.dropoffOfficeId } : {}) };
}

export async function speedyPrice(creds: Creds, d: Draft, o: OrderRow, def: Defaults["speedy"]) {
  const siteId = d.type === "address" ? await speedySite(creds, d.city, d.zip) : null;
  const data = await speedy("/calculate", creds, {
    sender: speedySender(def),
    recipient: {
      privatePerson: true,
      ...(d.type !== "address" ? { pickupOfficeId: Number(d.officeId) } : { addressLocation: { countryId: 100, ...(siteId ? { siteId } : { siteName: d.city.toUpperCase(), postCode: d.zip }) } }),
    },
    service: { serviceIds: [def.serviceId], autoAdjustPickupDate: true, additionalServices: speedyServices(d, o, def) },
    content: { parcelsCount: 1, totalWeight: d.weight },
    payment: { courierServicePayer: "SENDER" },
  });
  const c = data?.calculations?.[0];
  if (!c || c.error) throw fail(`Спиди: ${c?.error?.message || "няма цена за тази пратка"}`);
  return { price: round2(c.price?.total), currency: c.price?.currency || "EUR", deadline: c.deliveryDeadline || null };
}

export async function speedyCreate(creds: Creds, d: Draft, o: OrderRow, def: Defaults["speedy"]) {
  const siteId = d.type === "address" ? await speedySite(creds, d.city, d.zip) : null;
  const data = await speedy("/shipment", creds, {
    sender: speedySender(def),
    recipient: {
      privatePerson: true,
      clientName: d.name,
      phone1: { number: d.phone },
      ...(d.type !== "address"
        ? { pickupOfficeId: Number(d.officeId) }
        : { address: { countryId: 100, ...(siteId ? { siteId } : { siteName: d.city.toUpperCase(), postCode: d.zip }), addressNote: d.address } }),
    },
    service: { serviceId: def.serviceId, autoAdjustPickupDate: true, additionalServices: speedyServices(d, o, def) },
    content: { parcelsCount: 1, totalWeight: d.weight, contents: d.contents, package: def.package },
    payment: { courierServicePayer: "SENDER" },
    ref1: String(o.order_no).slice(0, 30),
    ref2: String(o.shop).slice(0, 30),
  });
  const parcelId = String(data?.parcels?.[0]?.id || data?.id || "");
  if (!parcelId) throw fail("Спиди не върна номер на товарителница.");
  return { number: parcelId, shipmentId: String(data.id || parcelId), price: round2(data.price?.total), currency: data.price?.currency || "EUR", pdf: null as string | null };
}

export async function speedyLabels(creds: Creds, parcelIds: string[], paper: "A6" | "A4"): Promise<Uint8Array> {
  const pdf = await speedy("/print", creds, { paperSize: paper, parcels: parcelIds.map((id) => ({ parcel: { id } })) }, true);
  if (!(pdf instanceof Uint8Array)) throw fail("Спиди не върна етикет.");
  return pdf;
}

export async function speedyCancel(creds: Creds, shipmentId: string) {
  await speedy("/shipment/cancel", creds, { shipmentId, comment: "Анулирана от платформата Поръчки" });
}

/** The sender objects (clients) of the Speedy account, for the "Подател" dropdown. */
export async function speedyClients(creds: Creds) {
  const d = await speedy("/client/contract", creds, {});
  return (d?.clients || []).map((c: any) => ({
    id: String(c.clientId),
    name: [c.clientName, c.objectName].filter(Boolean).join(" – "),
    address: c.address?.fullAddressString || "",
  }));
}

export async function speedyOffices(creds: Creds, query: string, limit = 30) {
  const name = query.trim().toUpperCase();
  if (/^\d+$/.test(name)) {
    const d = await speedy(`/location/office/${name}`, creds, {}).catch(() => null);
    return d?.office ? [{ id: String(d.office.id), name: d.office.name, address: d.office.address?.fullAddressString || "", automat: d.office.type === "APT" }] : [];
  }
  const d = await speedy("/location/office", creds, { countryId: 100, name, limit });
  return (d?.offices || []).map((o: any) => ({ id: String(o.id), name: o.name, address: o.address?.fullAddressString || "", city: String(o.address?.siteName || ""), automat: o.type === "APT" }));
}

// ---------------- Econt ----------------

const econtBase = () => env("ECONT_API_URL") || (env("ECONT_DEMO") === "1" ? "https://demo.econt.com/ee/services" : "https://ee.econt.com/services");

function econtMessage(e: any): string {
  const all = (x: any): string[] => (x ? [String(x.message || "").trim(), ...(x.innerErrors || []).flatMap(all)].filter(Boolean) : []);
  return all(e).filter((m) => m.length > 1).join(" ") || "непозната грешка";
}

async function econt(path: string, creds: Creds, body: Record<string, unknown>) {
  const res = await fetchImpl(econtBase() + path, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json", Authorization: "Basic " + Buffer.from(`${creds.user}:${creds.pass}`).toString("base64") },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(25000),
  });
  const data: any = await res.json().catch(() => null);
  if (!res.ok) throw fail(`Еконт: ${econtMessage(data) || `грешка ${res.status}`}`);
  return data;
}

async function econtProfile(creds: Creds) {
  const cached = await getSetting<{ at: number; user: string; profile: any }>(cKey("econt_profile"));
  if (cached && cached.user === creds.user && Date.now() - cached.at < 12 * 3600000 && cached.profile && "cd" in cached.profile) return cached.profile;
  const d = await econt("/Profile/ProfileService.getClientProfiles.json", creds, {});
  const p = d?.profiles?.[0];
  if (!p?.client) throw fail("Еконт: не намерихме профила на подателя.");
  const cd = p.cdPayOptions?.[0] || null;
  const profile = { client: p.client, agreement: cd?.num || null, cd };
  await setSetting(cKey("econt_profile"), { at: Date.now(), user: creds.user, profile });
  return profile;
}

/** „Упълномощено лице“ of the sender: the one set in Куриери → Еконт, else the МОЛ from the Econt profile. */
export function econtAgent(def: Defaults["econt"], client: any) {
  const name = String(def.agentName || client?.mol || "").trim();
  const phone = String(def.agentPhone || (Array.isArray(client?.phones) ? client.phones[0] : "") || "").trim();
  if (!name) {
    if (client?.juridicalEntity) throw fail("Еконт: за фирма трябва упълномощено лице. Попълни го в Куриери → Еконт.");
    return null;
  }
  return { name, phones: phone ? [phone] : [] };
}

/**
 * Where the „наложен платеж“ money goes. A plain agreement: its template (cheaper). An agreement „по департамент“
 * (departamentNum) wants an invoice or a packing list with every parcel („данни за фактура или опис за споразумение
 * по департамент“) – then, as Middleware does, the money goes to the same bank account without the agreement.
 */
export function econtPayout(def: Defaults["econt"], profile: { client?: any; agreement: string | null; cd?: any }) {
  if (!def.agreement || !profile.agreement) return {};
  const cd = profile.cd || {};
  if (!cd.departamentNum) return { cdPayOptionsTemplate: profile.agreement };
  const { num, departamentNum, ...rest } = cd;
  const options: Record<string, unknown> = Object.fromEntries(Object.entries(rest).filter(([, v]) => v !== null && v !== "" && typeof v !== "object"));
  if (!options.method) return {};
  // Who gets the money: the company with its phone (Econt: „Името на клиента…“, „Необходим е телефон на клиента“).
  const c = profile.client || {};
  const phones = (Array.isArray(c.phones) && c.phones.length ? c.phones : [def.agentPhone]).filter(Boolean);
  options.client = { name: c.name || "", phones, ...(c.email ? { email: c.email } : {}) };
  return { cdPayOptions: options };
}

export function econtLabel(d: Draft, o: OrderRow, def: Defaults["econt"], profile: { client: any; agreement: string | null; cd?: any }) {
  if (!def.senderOfficeCode) throw fail("Еконт: липсва офис на подателя. Избери го в Куриери → Еконт.");
  const agent = econtAgent(def, profile.client);
  return {
    // The sender pays the delivery (cash by default, as in Middleware). A company sender is known to Econt by its
    // client number (Куриери → Еконт, e.g. „СФ9793“) – without it Econt asks for „данни за фактура…“.
    senderClient: def.clientNumber ? { ...profile.client, clientNumber: def.clientNumber } : profile.client,
    ...(agent ? { senderAgent: agent } : {}),
    paymentSenderMethod: def.payMethod === "credit" ? "credit" : "cash",
    senderOfficeCode: def.senderOfficeCode,
    receiverClient: { name: d.name, phones: [d.phone] },
    ...(d.type !== "address"
      ? { receiverOfficeCode: d.officeId }
      : { receiverAddress: { city: { country: { code3: "BGR" }, name: d.city, ...(d.zip ? { postCode: d.zip } : {}) }, other: d.address } }),
    packCount: 1,
    shipmentType: "pack",
    weight: d.weight,
    shipmentDescription: d.contents,
    orderNumber: String(o.order_no),
    services: {
      ...(d.cod > 0 ? { cdAmount: d.cod, cdType: "get", cdCurrency: "EUR", ...econtPayout(def, profile) } : {}),
      smsNotification: def.sms,
      // „Приоритетен час“ – before this time (as „BEFORE 12:00“ in Econt's XML): only the latest time is given.
      ...(d.before && d.type === "address" ? { priorityTimeTo: d.before } : {}),
    },
    ...(def.payAfterTest ? { payAfterTest: true } : {}),
    ...(def.payAfterAccept ? { payAfterAccept: true } : {}),
  };
}

export async function econtPrice(creds: Creds, d: Draft, o: OrderRow, def: Defaults["econt"]) {
  const label = econtLabel(d, o, def, await econtProfile(creds));
  const data = await econt("/Shipments/LabelService.createLabel.json", creds, { label, mode: "calculate" });
  // „validate“ checks the whole label as „create“ would, without making it: a problem shows before the button is pressed.
  const warning = await econt("/Shipments/LabelService.createLabel.json", creds, { label, mode: "validate" }).then(
    () => "",
    (e: any) => String(e?.message || e),
  );
  return { price: round2(data?.label?.totalPrice), currency: data?.label?.currency || "EUR", deadline: data?.label?.expectedDeliveryDate || null, ...(warning ? { warning } : {}) };
}

export async function econtCreate(creds: Creds, d: Draft, o: OrderRow, def: Defaults["econt"]) {
  const data = await econt("/Shipments/LabelService.createLabel.json", creds, { label: econtLabel(d, o, def, await econtProfile(creds)), mode: "create" });
  const number = String(data?.label?.shipmentNumber || "");
  if (!number) throw fail("Еконт не върна номер на товарителница.");
  return { number, shipmentId: number, price: round2(data.label.totalPrice), currency: data.label.currency || "EUR", pdf: String(data.label.pdfURL || "") || null };
}

export async function econtCancel(creds: Creds, number: string) {
  const d = await econt("/Shipments/LabelService.deleteLabels.json", creds, { shipmentNumbers: [number] });
  const err = d?.results?.[0]?.error;
  if (err) throw fail(`Еконт: ${econtMessage(err)}`);
}

/** The label PDF link of any Econt waybill of ours (also ones made by Middleware). */
export async function econtPdfUrl(creds: Creds, number: string): Promise<string | null> {
  const d = await econt("/Shipments/ShipmentService.getShipmentStatuses.json", creds, { shipmentNumbers: [number] });
  return d?.shipmentStatuses?.[0]?.status?.pdfURL || null;
}

async function econtAll(creds: Creds) {
  let cached = await getSetting<{ at: number; list: any[]; v?: number }>("econt_offices");
  if (!cached || cached.v !== 2 || Date.now() - cached.at > 24 * 3600000) {
    const d = await econt("/Nomenclatures/NomenclaturesService.getOffices.json", creds, { countryCode: "BGR" });
    const list = (d?.offices || []).map((o: any) => ({
      id: String(o.code),
      name: String(o.name || ""),
      address: String(o.address?.fullAddress || [o.address?.city?.name, o.address?.street, o.address?.num].filter(Boolean).join(" ") || ""),
      automat: Boolean(o.isAPS),
      city: String(o.address?.city?.name || ""),
    }));
    cached = { at: Date.now(), list, v: 2 };
    await setSetting("econt_offices", cached);
  }
  return cached.list;
}

/** Every Speedy office in Bulgaria, kept a day (the shops' office picker loads them all at once). */
async function speedyAll(creds: Creds) {
  let cached = await getSetting<{ at: number; list: any[]; v?: number }>("speedy_offices");
  if (!cached || cached.v !== 1 || Date.now() - cached.at > 24 * 3600000) {
    const d = await speedy("/location/office", creds, { countryId: 100 });
    const list = (d?.offices || []).map((o: any) => ({
      id: String(o.id),
      name: String(o.name || ""),
      address: String(o.address?.fullAddressString || ""),
      city: String(o.address?.siteName || ""),
      automat: o.type === "APT",
    }));
    if (!list.length && cached) return cached.list; // keep yesterday's list rather than an empty one
    cached = { at: Date.now(), list, v: 1 };
    await setSetting("speedy_offices", cached);
  }
  return cached.list;
}

/**
 * The offices for the office picker on the shops' order forms (/k.js): [id, city, name, address],
 * automats only when asked, as [id, city, name, address, "a"].
 * The form writes the choice as "До офис econt[код]: …" / "До офис speedy[id]: …" – what parseOffice reads.
 */
export async function publicOffices(courier: "speedy" | "econt", automats = false): Promise<string[][]> {
  const creds = await credsFor(courier);
  const list = courier === "econt" ? await econtAll(creds) : await speedyAll(creds);
  return list
    .filter((o: any) => o.id && (automats || !o.automat))
    .map((o: any) => (o.automat ? [o.id, o.city, o.name, o.address, "a"] : [o.id, o.city, o.name, o.address]));
}

/** A CSV answer of Speedy (the full lists come as CSV), as rows of cells; the first row is the header. */
async function speedyCsv(path: string, creds: Creds): Promise<string[][]> {
  const res = await fetchImpl(speedyBase() + path, {
    method: "POST",
    headers: { "Content-Type": "application/json; charset=utf-8", Accept: "text/csv, application/json" },
    body: JSON.stringify({ userName: creds.user, password: creds.pass, language: "BG" }),
    signal: AbortSignal.timeout(25000),
  });
  const text = await res.text();
  if (!res.ok || /^\s*\{/.test(text)) {
    let msg = `грешка ${res.status}`;
    try {
      msg = JSON.parse(text)?.error?.message || msg;
    } catch {}
    throw fail(`Спиди: ${msg}`);
  }
  const rows: string[][] = [];
  let row: string[] = [], cell = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) {
      if (ch === '"' && text[i + 1] === '"') (cell += '"'), i++;
      else if (ch === '"') q = false;
      else cell += ch;
    } else if (ch === '"') q = true;
    else if (ch === ",") row.push(cell), (cell = "");
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(cell), (cell = "");
      if (row.some((c) => c !== "")) rows.push(row);
      row = [];
    } else cell += ch;
  }
  if (cell || row.length) (row.push(cell), rows.push(row));
  return rows;
}

const niceCase = (s: string) =>
  s === s.toUpperCase() ? s.toLowerCase().replace(/(^|[\s-])(\p{L})/gu, (_m, a, b) => a + b.toUpperCase()) : s;

/**
 * The towns and villages of Bulgaria with their post code, for the address fields of the shops' order forms (/k.js):
 * [name, post code, region, type ("гр." / "с.")]. All of Speedy's places (CSV), the names written as Econt writes
 * them where Econt knows the place; Econt's list alone if Speedy does not answer. Kept a week – it rarely changes.
 * Speedy finds the same place by name + post code (speedySite), so the waybill goes through without an error.
 */
export async function publicPlaces(): Promise<string[][]> {
  let cached = await getSetting<{ at: number; list: string[][]; v?: number }>("bg_places");
  if (cached && cached.v === 2 && Date.now() - cached.at < 7 * 24 * 3600000) return cached.list;
  const fromEcont = new Map<string, [string, string]>(); // ИМЕ|код → [име, област]
  const econtList: string[][] = [];
  try {
    const d = await econt("/Nomenclatures/NomenclaturesService.getCities.json", await credsFor("econt"), { countryCode: "BGR" });
    for (const c of d?.cities || []) {
      const name = String(c?.name || "").trim();
      const code = String(c?.postCode || "").trim();
      if (!name || !/^\d{4}$/.test(code)) continue;
      const region = String(c?.regionName || "").trim();
      fromEcont.set(`${name.toUpperCase()}|${code}`, [name, region]);
      econtList.push([name, code, region, ""]);
    }
  } catch (e) {
    console.error("econt cities", e);
  }
  const list: string[][] = [];
  try {
    const rows = await speedyCsv("/location/site/csv/100", await credsFor("speedy"));
    const head = (rows[0] || []).map((h) => h.trim().toLowerCase());
    const col = (n: string) => head.indexOf(n);
    const [iName, iCode, iRegion, iType] = [col("name"), col("postcode"), col("region"), col("type")];
    if (iName >= 0 && iCode >= 0)
      for (const r of rows.slice(1)) {
        const name = String(r[iName] || "").trim();
        const code = String(r[iCode] || "").trim();
        if (!name || !/^\d{4}$/.test(code)) continue;
        const known = fromEcont.get(`${name.toUpperCase()}|${code}`);
        list.push([known ? known[0] : niceCase(name), code, known?.[1] || niceCase(String(r[iRegion] || "").trim()), String(iType >= 0 ? r[iType] || "" : "").trim()]);
      }
  } catch (e) {
    console.error("speedy sites", e);
  }
  const seen = new Set<string>();
  const out = (list.length ? list : econtList).filter((p) => {
    const k = `${p[0].toUpperCase()}|${p[1]}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
  if (!out.length) return cached?.list || []; // keep the last list rather than an empty one
  cached = { at: Date.now(), list: out, v: 2 };
  await setSetting("bg_places", cached);
  return out;
}

export async function econtOffices(creds: Creds, query: string, limit = 30) {
  const list = await econtAll(creds);
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  return list.filter((o) => (/^\d+$/.test(query.trim()) ? o.id === query.trim() : words.every((w) => `${o.name} ${o.address}`.toLowerCase().includes(w)))).slice(0, limit);
}

/** Every office of one town (the courier's own town field, not just the word anywhere in the address). */
async function cityOffices(courier: "speedy" | "econt", creds: Creds, city: string) {
  const same = (x: string) => norm(x).replace(/^(гр|с)\s+/, "") === city;
  if (courier === "econt") return (await econtAll(creds)).filter((o) => same(o.city || ""));
  const list = await speedyOffices(creds, city, 500);
  const inTown = list.filter((o: any) => same(o.city || "") || norm(o.name).startsWith(`${city} `) || norm(o.name) === city);
  return inTown.length ? inTown : list;
}

// ---------------- what the API calls ----------------

export async function loadOrder(id: number): Promise<OrderRow> {
  const o = await one<OrderRow>("SELECT o.*, s.region, s.label AS shop_label FROM orders o JOIN shops s ON s.id = o.shop WHERE o.id = $1 AND s.company_id = $2", [id, companyId()]);
  if (!o) throw new HttpError(404, "not_found", "Няма такава поръчка.");
  for (const k of ["total", "sub_total", "shipping", "discount", "total_eur"]) o[k] = Number(o[k]);
  return o;
}

async function credsFor(courier: "speedy" | "econt"): Promise<Creds> {
  const c = (await loadCreds())[courier];
  if (!c) throw fail(`Няма достъп до ${courier === "speedy" ? "Спиди" : "Еконт"}. Свържи го в Куриери.`);
  return c;
}

export async function draftForOrder(id: number) {
  const o = await loadOrder(id);
  const def = await getDefaults();
  const draft = draftFor(o, def);
  // Only the office's name is known (an order taken by phone, an old shop form): try to find it, the person confirms.
  if (draft.type !== "address" && !draft.officeId && (draft.officeName || o.address)) {
    const m = await matchOffice(draft.courier, draft.city, draft.officeName || String(o.address || "")).catch(() => null);
    if (m) Object.assign(draft, { officeId: m.id, officeName: m.name, guessed: true });
  }
  return { order: o, draft, defaults: def };
}

export async function priceFor(id: number, input: any) {
  const o = await loadOrder(id);
  const def = await getDefaults();
  const d = cleanDraft(input, draftFor(o, def));
  const creds = await credsFor(d.courier);
  return d.courier === "speedy" ? speedyPrice(creds, d, o, def.speedy) : econtPrice(creds, d, o, def.econt);
}

async function log(orderId: number, courier: string, action: "create" | "cancel" | "redirect", ok: boolean, number: string | null, info: Record<string, unknown>, userId: number | null) {
  await q("INSERT INTO waybill_log (order_id, courier, action, ok, number, info, user_id) VALUES ($1, $2, $3, $4, $5, $6, $7)", [orderId, courier, action, ok, number, JSON.stringify(info), userId]);
}

export async function createFor(id: number, input: any, userId: number | null) {
  const o = await loadOrder(id);
  if (o.waybill?.transferPending?.kind === "myspeedy" || o.waybill?.speedyTransfer)
    throw fail("Поръчката участва в преизпращане през MySpeedy. Провери я в „Невзети пратки“.");
  if (o.tracking_no) throw fail(`Поръчката вече има товарителница № ${o.tracking_no}${o.tracking_source === "own" ? "" : " (от Middleware или магазина)"}.`);
  if ((o.currency || "EUR") !== "EUR") throw fail("Товарителници правим само за поръчки в евро.");
  if (o.cb_status === "abandoned") throw fail("Това е изоставена количка: първо я потвърди (след разговор с клиента), после товарителница.");
  if (o.dup_state === "held") throw fail("Поръчката е задържана като дублирана: първо провери и натисни „Не е дубликат“ (или я потвърди), после товарителница.");
  const def = await getDefaults();
  const d = cleanDraft(input, draftFor(o, def));
  const creds = await credsFor(d.courier);
  // One waybill at a time per order, even with two clicks or two people.
  const lock = await q(
    `UPDATE orders SET waybill = coalesce(waybill, '{}'::jsonb) || jsonb_build_object('pending', now())
      WHERE id = $1 AND tracking_no IS NULL AND waybill->'transferPending' IS NULL
        AND waybill->>'speedyTransfer' IS DISTINCT FROM 'true'
        AND (waybill IS NULL OR waybill->>'pending' IS NULL OR (waybill->>'pending')::timestamptz < now() - interval '2 minutes')
      RETURNING id`,
    [id],
  );
  if (!lock.length) throw fail("Товарителницата за тази поръчка вече се създава.");
  let made: Awaited<ReturnType<typeof speedyCreate>>;
  try {
    made = d.courier === "speedy" ? await speedyCreate(creds, d, o, def.speedy) : await econtCreate(creds, d, o, def.econt);
  } catch (e: any) {
    await q("UPDATE orders SET waybill = waybill - 'pending' WHERE id = $1", [id]);
    await log(id, d.courier, "create", false, null, { error: e.message, draft: { ...d, name: undefined, phone: undefined } }, userId);
    throw e;
  }
  // Only a freshly issued label for the purchaser can start account preparation.
  const eduSheet = companyId()===ENV_COMPANY && o.shop===EDU_SHOP && !o.paid && d.cod>0 &&
    Array.isArray(o.items) && o.items.some((i:any)=>eduPack.pack(i,true)) &&
    clean(d.name)===clean(o.customer_name) && phoneKey(d.phone)===phoneKey(o.phone);
  const waybill = { ...(eduSheet ? {eduRecipient:true} : {}), courier: d.courier, number: made.number, shipmentId: made.shipmentId, price: made.price, currency: made.currency, cod: d.cod, pdf: made.pdf, ...(typedContents(d.contents, o) ? { contents: d.contents } : {}), type: d.type, officeId: d.officeId || null, ...(d.before ? { before: d.before } : {}), at: new Date().toISOString(), by: userId };
  await q(
    `UPDATE orders SET tracking_no = $2, courier = $3, tracking_source = 'own', tracking_url = NULL, waybill = $4,
            parcel_status = 'prepared', parcel_text = 'Товарителницата е създадена', parcel_at = now(), parcel_final = false,
            parcel_events = $5, tracked_at = NULL, track_error = NULL, delivered_at = NULL, office_since = NULL,
            courier_cost = $6, courier_cost_at = CASE WHEN $6::numeric IS NULL THEN NULL ELSE now() END
      WHERE id = $1`,
    [id, made.number, d.courier, JSON.stringify(waybill), JSON.stringify([{ at: waybill.at, text: "Товарителницата е създадена" }]), Number.isFinite(made.price) ? made.price : null],
  );
  await log(id, d.courier, "create", true, made.number, { price: made.price, cod: d.cod, type: d.type, officeId: d.officeId, ...(d.before ? { before: d.before } : {}) }, userId);
  const where = d.type === "address" ? `до адрес ${d.city}${d.before ? ` (до ${d.before} ч. в работен ден)` : ""}` : `до ${d.type === "automat" ? "автомат" : "офис"} № ${d.officeId}${d.officeName ? ` ${d.officeName}` : ""}`;
  await addEvent(id, "waybill", `Създадена товарителница ${d.courier === "speedy" ? "Спиди" : "Еконт"} № ${made.number} ${where}, наложен платеж ${d.cod.toFixed(2).replace(".", ",")} €`, {}, userId);
  // The shop's order shows it too: „изпратена“ with the courier and the number.
  await syncShopNow(id);
  return { number: made.number, courier: d.courier, price: made.price, currency: made.currency, ...(eduSheet ? {eduSheet:true} : {}) };
}

export async function cancelFor(id: number, userId: number | null) {
  const o = await loadOrder(id);
  if(o.waybill?.transferPending)throw fail("Първо провери смяната на получател.");
  const w = o.waybill || {};
  if (w.speedyTransfer) throw fail("Пратката е преизпратена през MySpeedy. Провери я при куриера.");
  if (o.tracking_source !== "own" || !w.number || w.number !== o.tracking_no) throw fail("Можем да анулираме само товарителници, създадени от платформата.");
  const creds = await credsFor(w.courier);
  // Claim the same pending flag checked by reservation before contacting
  // Speedy. A hold may have started since loadOrder.
  if (w.courier === "speedy") {
    const claim = await q(`UPDATE orders SET waybill = waybill || jsonb_build_object('pending', now())
      WHERE id=$1 AND tracking_no=$2 AND waybill->'transferPending' IS NULL
        AND waybill->>'speedyTransfer' IS DISTINCT FROM 'true'
        AND (waybill->>'pending' IS NULL OR (waybill->>'pending')::timestamptz < now() - interval '2 minutes')
      RETURNING id`, [id, w.number]);
    if (!claim.length) throw fail("Пратката е променена или се обработва. Обнови поръчката.");
  }
  try {
    if (w.courier === "speedy") await speedyCancel(creds, String(w.shipmentId || w.number));
    else await econtCancel(creds, String(w.number));
  } catch (e: any) {
    if (w.courier === "speedy") await q("UPDATE orders SET waybill = waybill - 'pending' WHERE id=$1 AND tracking_no=$2", [id, w.number]);
    await log(id, w.courier, "cancel", false, w.number, { error: e.message }, userId);
    throw e;
  }
  await q(
    `UPDATE orders SET tracking_no = NULL, courier = NULL, tracking_source = NULL, tracking_url = NULL,
            waybill = (waybill - 'pending') || jsonb_build_object('canceledAt', now(), 'canceledNumber', tracking_no),
            parcel_status = NULL, parcel_text = NULL, parcel_at = NULL, parcel_final = false, parcel_events = '[]'::jsonb,
            tracked_at = NULL, track_error = NULL, delivered_at = NULL, office_since = NULL, lookup_at = now()
      WHERE id = $1 AND tracking_no = $2 AND waybill #>> '{transferPending,kind}' IS DISTINCT FROM 'myspeedy'
        AND waybill->>'speedyTransfer' IS DISTINCT FROM 'true'`,
    [id, w.number],
  );
  await log(id, w.courier, "cancel", true, w.number, {}, userId);
  await addEvent(id, "waybill_cancel", `Анулирана товарителница № ${w.number}`, {}, userId);
  // Back to „чакаща“ in the shop, without the number.
  await syncShopNow(id);
  return { canceled: w.number };
}

const printable = `waybill #>> '{transferPending,kind}' IS DISTINCT FROM 'myspeedy' AND waybill->>'speedyTransfer' IS DISTINCT FROM 'true'`;

async function markPrinted(ids: number[]) {
  await q(`UPDATE orders SET waybill = waybill || jsonb_build_object('printedAt', now()) WHERE id = ANY($1) AND ${inCompany()} AND waybill IS NOT NULL AND waybill->>'number' = tracking_no AND ${printable}`, [ids]);
}

/** Waybills made here that were not printed yet (the print page prints them). */
export async function printQueue() {
  const rows = await q<any>(
    `SELECT o.id, o.order_no, o.courier, o.tracking_no, o.customer_name, o.waybill->>'at' AS at, s.label AS shop_label
       FROM orders o JOIN shops s ON s.id = o.shop
      WHERE ${inCompany("o.shop")} AND o.tracking_source = 'own' AND o.waybill->>'number' = o.tracking_no AND o.waybill->>'printedAt' IS NULL
        AND ${printable}
        AND (o.waybill->>'at')::timestamptz > now() - interval '3 days'
      ORDER BY (o.waybill->>'at')`,
  );
  return rows.map((r) => ({ ...r, id: Number(r.id) }));
}

export async function markPrintedPublic(ids: number[]) {
  await markPrinted(ids);
}

/** The label PDF of one Econt waybill, as Econt gives it. */
async function econtLabelPdf(r: { tracking_no: string; waybill: any }): Promise<Uint8Array> {
  const url = r.waybill?.number === r.tracking_no && r.waybill?.pdf ? r.waybill.pdf : await econtPdfUrl(await credsFor("econt"), String(r.tracking_no));
  if (!url) throw fail("Еконт не даде етикет за тази пратка.");
  // Econt gives http links; ask over https (except the local test courier).
  const safe = /^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(url) ? url : url.replace(/^http:/, "https:");
  const res = await fetchImpl(safe, { signal: AbortSignal.timeout(25000) });
  if (!res.ok) throw fail(`Еконт: етикетът не се отвори (грешка ${res.status}).`);
  return new Uint8Array(await res.arrayBuffer());
}

/** What Speedy's label leaves out (see speedy-label.mts). A text written by hand in the waybill window goes as it is. */
function labelInfo(r: { tracking_no: string; waybill: any; items: any[] }): LabelInfo {
  const own = r.waybill?.number === r.tracking_no;
  const typed = own ? String(r.waybill.contents || "") : "";
  return {
    cod: own && r.waybill.cod != null ? round2(Number(r.waybill.cod)) : null,
    items: typed ? [{ qty: 1, name: typed, short: typed }] : packLines(r.items || []),
  };
}

/** One PDF with every label: Speedy's first, then Econt's. All or nothing – a label that fails says of which order it is. */
export async function labelsFor(ids: number[]): Promise<Uint8Array> {
  const rows = await q<any>(`SELECT id, order_no, courier, tracking_no, waybill, items FROM orders WHERE id = ANY($1) AND ${inCompany()} AND tracking_no IS NOT NULL`, [ids]);
  if (!rows.length) throw fail("Няма товарителници за печат.");
  if (rows.some(o => o.waybill?.transferPending?.kind === "myspeedy" || o.waybill?.speedyTransfer))
    throw fail("Не печатай втори етикет за преизпращане през MySpeedy. Провери „Невзети пратки“.");
  if (rows.some((r) => r.courier !== "speedy" && r.courier !== "econt")) throw fail("Етикет можем да отпечатаме само за Спиди и Еконт.");
  const at = (r: any) => ids.indexOf(Number(r.id));
  rows.sort((a, b) => at(a) - at(b));
  const speedyRows = rows.filter((r) => r.courier === "speedy");
  const econtRows = rows.filter((r) => r.courier === "econt");
  const { paper } = (await getDefaults()).speedy;
  const fromSpeedy = async () => {
    if (!speedyRows.length) return [];
    const pdf = await speedyLabels(await credsFor("speedy"), speedyRows.map((r) => String(r.tracking_no)), paper);
    return [paper === "A6" ? await completeSpeedyLabels(pdf, new Map(speedyRows.map((r) => [String(r.tracking_no), labelInfo(r)]))) : pdf];
  };
  const fromEcont = async () => {
    const out: Uint8Array[] = [];
    // Econt gives them one by one; 8 at a time, so that 40 are ready within the function's time.
    for (let i = 0; i < econtRows.length; i += 8)
      out.push(...(await Promise.all(econtRows.slice(i, i + 8).map((r) =>
        econtLabelPdf(r).catch((e) => {
          throw rows.length > 1 ? fail(`№ ${r.order_no}: ${e instanceof HttpError ? e.message : "Еконт не отговори. Опитай пак."}`) : e;
        })))));
    return out;
  };
  const [speedyPdfs, econtPdfs] = await Promise.all([fromSpeedy(), fromEcont()]);
  const pdf = await mergeLabels([...speedyPdfs, ...econtPdfs], paper);
  await markPrinted(rows.map((r) => Number(r.id)));
  return pdf;
}

const STOP = new Set(["офис", "офиса", "на", "до", "еконт", "econt", "спиди", "speedy", "ул", "бул", "гр", "град", "кв", "жк", "№", "и", "в", "с", "автомат", "офисът"]);
const norm = (t: string) => String(t || "").toLowerCase().replace(/[„“"'.,()]/g, " ").replace(/\s+/g, " ").trim();

/** Offices of a city, best match for the words first (score = how many of the words they contain). */
export async function searchOffices(courier: string, city: string, text: string) {
  if (courier !== "speedy" && courier !== "econt") throw fail("Непознат куриер.");
  const c = norm(city).replace(/^(гр|с)\s+/, "");
  if (c.length < 2) return { list: [], words: [] as string[] };
  const creds = await credsFor(courier);
  const list: any[] = await cityOffices(courier, creds, c);
  const words = norm(text).split(" ").filter((w) => w.length >= 3 && !STOP.has(w) && !c.split(" ").includes(w));
  const scored = list
    .map((o) => {
      const hay = norm(`${o.name} ${o.address}`);
      return { ...o, score: words.filter((w) => hay.includes(w) || (w.length > 5 && hay.includes(w.slice(0, -2)))).length };
    })
    .sort((a, b) => b.score - a.score);
  return { list: scored, words };
}

/**
 * The courier office a customer named in words ("София, офис на Еконт на ул. Осогово"): the offices of the city,
 * scored by the other words. Only a clear winner is returned – otherwise a person picks it.
 */
export async function matchOffice(courier: string, city: string, text: string): Promise<{ id: string; name: string; address: string } | null> {
  if (courier !== "speedy" && courier !== "econt") return null;
  if (/^\d{1,6}$/.test(String(text || "").trim())) {
    const creds = await credsFor(courier);
    const byId = courier === "speedy" ? await speedyOffices(creds, String(text).trim()) : await econtOffices(creds, String(text).trim());
    if (byId.length === 1) return byId[0];
  }
  const { list, words } = await searchOffices(courier, city, text);
  if (!list.length) return null;
  if (list[0].score > 0 && (list.length === 1 || list[0].score > list[1].score)) return list[0];
  return list.length === 1 && !words.length ? list[0] : null;
}

export async function clientsFor(courier: string) {
  if (courier === "econt") return econtProfiles(await credsFor("econt"));
  if (courier !== "speedy") return [];
  return speedyClients(await credsFor("speedy"));
}

/** The Econt account's profiles and their „наложен платеж“ agreements, for Куриери → Еконт (IBANs shortened). */
export async function econtProfiles(creds: Creds): Promise<any[]> {
  const d = await econt("/Profile/ProfileService.getClientProfiles.json", creds, {});
  const short = (v: unknown) => (typeof v === "string" && v.length > 6 ? `…${v.slice(-4)}` : v);
  return (d?.profiles || []).map((p: any, i: number) => ({
    index: i,
    name: p.client?.name || "",
    juridicalEntity: Boolean(p.client?.juridicalEntity),
    clientNumber: p.client?.clientNumber || "",
    agreements: (p.cdPayOptions || []).map((c: any) => {
      const out: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(c || {})) if (v !== null && v !== "" && typeof v !== "object") out[k] = /iban|bic|account/i.test(k) ? short(v) : v;
      return out;
    }),
  }));
}

/**
 * The courier's own full name and address of one office/automat, for the order panel and the order page
 * („№ 829 Бургас – Славейков (жк)“ + „гр. Бургас жк Славейков бл. 113 ДО БИЛЛА“). From the daily office lists
 * (the same ones the shops' office picker uses), remembered in the function for a few hours.
 * Never throws: no access to the courier, an unknown office or a slow answer → null, and the page shows what the order has.
 */
const officeMemo = new Map<string, { at: number; v: { id: string; name: string; address: string; automat: boolean } | null }>();
export async function officeDetails(courier: unknown, id: unknown) {
  const c = String(courier || "");
  const code = String(id || "").trim();
  if ((c !== "speedy" && c !== "econt") || !/^\d{1,8}$/.test(code)) return null;
  const key = `${c}:${code}`;
  const memo = officeMemo.get(key);
  if (memo && Date.now() - memo.at < 6 * 3600000) return memo.v;
  try {
    const find = (async () => {
      const creds = await credsFor(c);
      const list: any[] = c === "econt" ? await econtAll(creds) : await speedyAll(creds);
      return list.find((o) => String(o.id) === code) || null;
    })();
    const o = await Promise.race([find, new Promise<null>((r) => setTimeout(() => r(null), 6000))]);
    const v = o ? { id: code, name: niceCase(String(o.name || "").trim()), address: String(o.address || "").replace(/\s+/g, " ").trim(), automat: Boolean(o.automat) } : null;
    officeMemo.set(key, { at: o ? Date.now() : Date.now() - 5.5 * 3600000, v }); // a miss is asked again in half an hour
    return v;
  } catch {
    return null;
  }
}

export async function officesFor(courier: string, query: string) {
  if (courier !== "speedy" && courier !== "econt") throw fail("Непознат куриер.");
  if (query.trim().length < 2) return [];
  const creds = await credsFor(courier);
  return courier === "speedy" ? speedyOffices(creds, query) : econtOffices(creds, query);
}

// ---------------- Пренасочване (redirect to another office or address) – only Econt ----------------
// Econt: LabelService.updateLabel on a sent parcel becomes a paid instruction ("разпореждане", paid by the sender);
// checkPossibleShipmentEditions says first whether the parcel can still be changed.
// Speedy has no redirect: its API changes a shipment only before the courier has taken it (/shipment/update).

const REDIRECTABLE = ["shipped", "at_office"];

function redirectable(o: OrderRow) {
  if (!o.tracking_no) throw fail("Поръчката няма товарителница.");
  if (o.courier !== "econt") throw fail("Пренасочване има само за Еконт.");
  if (!REDIRECTABLE.includes(o.stage) || o.parcel_final) throw fail("Пратката вече не е на път – взета, върната или още не е предадена на куриера.");
  return "econt" as const;
}

async function econtStatus(creds: Creds, number: string): Promise<any> {
  const d = await econt("/Shipments/ShipmentService.getShipmentStatuses.json", creds, { shipmentNumbers: [number] });
  const r = d?.shipmentStatuses?.[0];
  if (!r?.status) throw fail(`Еконт не намери пратка № ${number}${r?.error ? `: ${econtMessage(r.error)}` : ""}.`);
  return r.status;
}

/** What the redirect window needs: where it goes now, and (Econt) which changes Econt still allows. */
export async function redirectInfo(id: number) {
  const o = await loadOrder(id);
  const courier = redirectable(o);
  const d = o.delivery || {};
  const out: Record<string, unknown> = {
    courier,
    number: o.tracking_no,
    stage: o.stage,
    office_since: o.office_since || null,
    now: { type: d.type || null, officeId: d.officeId || null, officeName: d.officeName || null, city: o.city || "", address: o.address || "" },
    order: { id: Number(o.id), order_no: o.order_no, name: o.customer_name, phone: o.phone, shop: o.shop_label },
  };
  try {
    const creds = await credsFor("econt");
    const r = await econt("/Shipments/LabelService.checkPossibleShipmentEditions.json", creds, { shipmentNums: [Number(o.tracking_no)] });
    const list: any[] = Array.isArray(r?.possibleShipmentEditions) ? r.possibleShipmentEditions : [];
    const mine = list.find((x) => String(x?.shipmentNum) === String(o.tracking_no)) ;
    out.editions = Array.isArray(mine?.possibleShipmentEditions) ? mine.possibleShipmentEditions.map(String) : [];
  } catch (e: any) {
    out.checkError = e.message;
  }
  return out;
}

const digits = (v: unknown, max: number) => String(v ?? "").replace(/\D/g, "").slice(0, max);
const text = (v: unknown, max: number) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, max);

/** Sends the change to Econt (paid by us, the sender) and checks the parcel again afterwards. */
export async function redirectFor(id: number, input: any, userId: number | null) {
  const o = await loadOrder(id);
  const courier = redirectable(o);
  if(o.waybill?.transferPending)throw fail("Има неприключена смяна на получател.");
  const type = input?.type === "address" ? "address" : input?.type === "automat" ? "automat" : "office";
  const to =
    type === "address"
      ? { type, city: text(input?.city, 80), zip: digits(input?.zip, 4), address: text(input?.address, 200) }
      : { type, officeId: digits(input?.officeId, 12), officeName: text(input?.officeName, 160) };
  if (type === "address" && (!("city" in to) || !to.city || !to.address)) throw fail("Напиши града и адреса.");
  if (type !== "address" && !("officeId" in to && to.officeId)) throw fail(`Избери ${type === "automat" ? "автомат" : "офис"}.`);
  const where = "officeId" in to ? `${type === "automat" ? "автомат" : "офис"} № ${to.officeId}${to.officeName ? ` ${to.officeName}` : ""}` : `адрес ${[to.zip, to.city].filter(Boolean).join(" ")}, ${to.address}`;

  if (input?.confirm !== true) throw fail("Потвърди пренасочването – Еконт го таксува на подателя.");
  const creds = await credsFor("econt");
  const number = String(o.tracking_no);
  const before = await econtStatus(creds, number);
  const label: Record<string, unknown> = {
    shipmentNumber: Number(number),
    // The same receiver as on the waybill (only the place changes).
    receiverClient: before.receiverClient?.name ? { name: before.receiverClient.name, phones: before.receiverClient.phones || [o.phone] } : { name: o.customer_name, phones: [o.phone] },
    ...("officeId" in to
      ? { receiverOfficeCode: to.officeId }
      : { receiverAddress: { city: { country: { code3: "BGR" }, name: to.city, ...(to.zip ? { postCode: to.zip } : {}) }, other: to.address } }),
  };
  let data: any;
  try {
    data = await econt("/Shipments/LabelService.updateLabel.json", creds, { label, paymentAdditionPrice: { side: "sender", method: "credit" } });
    const err = data?.label?.shipmentEdition?.editionError;
    if (err) throw fail(`Еконт: ${err}`);
  } catch (e: any) {
    await log(id, "econt", "redirect", false, number, { error: e.message, to }, userId);
    throw e;
  }
  const ed = data?.label?.shipmentEdition || {};
  // Read the parcel again: the new place must be there, and the cash on delivery must not have dropped.
  const after = await econtStatus(creds, number).catch(() => data?.label || {});
  const due = (s: any) => (Number.isFinite(Number(s?.receiverDueAmount)) ? Number(s.receiverDueAmount) : null);
  const warnings: string[] = [];
  const [d0, d1] = [due(before), due(after)];
  if (d0 !== null && d1 !== null && d1 < d0 - 0.01) warnings.push(`Сумата, която клиентът плаща, падна от ${d0.toFixed(2)} на ${d1.toFixed(2)} – провери наложения платеж в Еконт веднага.`);
  // The cash-on-delivery service itself (Econt names it "CD") must still be there.
  const hasCod = (st: any) => (Array.isArray(st?.services) ? st.services.some((x: any) => /^cd$|наложен/i.test(String(x?.type || x?.description || ""))) : null);
  if (hasCod(before) === true && hasCod(after) === false) warnings.push("Еконт вече не показва наложен платеж по пратката – провери в Еконт веднага.");
  if ("officeId" in to && after?.receiverOfficeCode && String(after.receiverOfficeCode) !== to.officeId) warnings.push(`Еконт още показва офис ${after.receiverOfficeCode} – провери пратката в Еконт.`);
  const price = Number.isFinite(Number(ed.price)) ? Number(ed.price) : null;
  await log(id, "econt", "redirect", true, number, { to, edition: ed.editionType || null, price, currency: ed.currency || null, due: [d0, d1], warnings }, userId);
  await addEvent(
    id,
    "redirect",
    `Пренасочена пратка Еконт № ${number} към ${where}${price !== null ? ` · такса ${price.toFixed(2).replace(".", ",")} ${ed.currency || "€"}` : ""}${warnings.length ? ` · ВНИМАНИЕ: ${warnings.join(" ")}` : ""}`,
    { to, edition: ed.editionType || null, price },
    userId,
  );
  // Ask Econt about it again at the next round (status and office).
  await q("UPDATE orders SET tracked_at = NULL WHERE id = $1", [id]);
  return { ok: true, courier, where, price, currency: ed.currency || null, edition: ed.editionType || null, warnings };
}

function forMatch(row:any){
  return {...row,shipVia:row.delivery?.courier || row.courier || courierOf(row.shipping_name)};
}
function proposal(a:any,b:any){
  const match=recipientMatch(a,forMatch({...b,waybill:{...b.waybill,transferPending:null}}));
  if(!match?.eligible||b.active===false)throw fail("Поръчката вече не е подходяща. Отвори предложенията отново.");
  const version=createHash("sha256").update(JSON.stringify([String(a.id),String(a.tracking_no),a.items,Number(a.total),a.waybill?.cod,a.phone,match,b.phone,b.delivery,b.address,b.address2,b.zip])).digest("hex");
  return {...match,phone:b.phone,version};
}
const recipientChange=(ed:any)=>Array.isArray(ed)&&ed.some(x=>/промяна на получател(?:я)?$|change (?:of )?receiver$/i.test(String(x).trim()));
const currentPair=async(id:number,target:number)=>{
  const [a,b]=await Promise.all([loadOrder(id),loadOrder(target)]);
  const x=a.waybill?.transferPending;
  if(x && (Number(x.to)!==target||b.waybill?.transferPending?.token!==x.token))throw fail("По пратката вече има друга заявка.");
  if(!x && b.waybill?.transferPending)throw fail("За тази поръчка вече се проверява пренасочване.");
  if(!x)redirectable(a);
  return {a,b,match:proposal(a,b),pending:x};
};
export async function alternatives(id:number,target=0){
  if(target){
    const {a,match,pending}=await currentPair(id,target);
    const info=await redirectInfo(id);
    return {match,number:a.tracking_no,pending:!!pending,allowed:recipientChange(info.editions),checkError:info.checkError};
  }
  const a=await loadOrder(id);
  redirectable(a);
  const pending=a.waybill?.transferPending;
  const rows=pending?[]:await q(`SELECT o.id,o.order_no,o.shop,o.customer_name,o.phone,o.email,o.city,o.zip,o.address,o.address2,
    o.delivery,o.courier,o.shipping_name,o.stage,o.confirmed_at,o.payment_method,o.paid,o.items,o.total,o.currency,o.call,
    s.label AS shop_label,s.region FROM orders o JOIN shops s ON s.id=o.shop
    WHERE s.company_id=$1 AND s.active AND s.region='bg' AND o.stage='new' AND o.id<>$2
      AND o.tracking_no IS NULL AND NOT coalesce(o.cb_shipped,false) AND o.archived_at IS NULL AND o.canceled_at IS NULL
      AND o.parcel_status IS NULL AND o.waybill->>'pending' IS NULL AND o.waybill->'transferPending' IS NULL
    ORDER BY o.confirmed_at NULLS LAST,o.ordered_at,o.id`,[companyId(),id]);
  return {number:a.tracking_no,orderNo:a.order_no,pending:pending?.to||null,...suggestRecipients(a,rows.map(forMatch))};
}
function dueMatches(st:any,amount:number){
  return st?.receiverDueAmount!=null&&Math.round(Number(st.receiverDueAmount)*100)===Math.round(amount*100)&&
    (!st.currency||st.currency==="EUR")&&!(Number(st.cdCollectedAmount)>0);
}
function ownsPhone(st:any,phone:string){
  return Array.isArray(st?.receiverClient?.phones)&&st.receiverClient.phones.some((p:string)=>phoneKey(p)===phoneKey(phone));
}
// Reserve both orders before a billable call. A timeout is not a rejection:
// hold the target until a status-only check, never submit the same change twice.
export async function transferRecipient(id:number,target:number,input:any,userId:number|null) {
  if(input.confirm!==true||id===target)throw fail("Потвърди смяната на получателя и таксата.");
  const {a,b,match,pending}=await currentPair(id,target);
  if(match.version!==input.version||!!pending!==(input.verify===true)||pending&&pending.version!==match.version)
    throw fail("Има промяна. Зареди отново двете поръчки.");
  const number=String(a.tracking_no), creds=await credsFor("econt");
  const dest=b.delivery, office=dest.type!=="address",amount=Number(b.total);
  const token=pending?.token||crypto.randomUUID();
  const task={token,from:id,to:target,number,version:match.version,at:new Date().toISOString()};
  const locked=async(run:any,held:boolean)=>{
    const rows=await run(`SELECT o.*,s.active,s.region,s.label AS shop_label FROM orders o JOIN shops s ON s.id=o.shop
      WHERE s.company_id=$1 AND o.id=ANY($2) ORDER BY o.id FOR UPDATE OF o`,[companyId(),[id,target]]);
    const source=rows.find((x:any)=>Number(x.id)===id),dest=rows.find((x:any)=>Number(x.id)===target);
    if(rows.length!==2||!source?.active||!dest?.active||source.archived_at||source.parcel_final||source.courier!=="econt"||
        !REDIRECTABLE.includes(source.stage)||rows.some((r:any)=>held?r.waybill?.transferPending?.token!==token:!!r.waybill?.transferPending)||
        proposal(source,dest).version!==match.version)throw fail("Данните са променени. Провери пратката в Еконт и двете поръчки.");
  };
  if(!pending){
    const [info,st]=await Promise.all([redirectInfo(id),econtStatus(creds,number)]);
    if(String(info.number)!==number||!recipientChange(info.editions)||!info.editions.some((v:string)=>office?/офис/i.test(v):/адрес/i.test(v)))throw fail("Еконт не потвърди двете промени за тази пратка.");
    if(econtState(st).final||!ownsPhone(st,a.phone)||!dueMatches(st,amount)||st.nextShipments?.length)
      throw fail("Провери текущия получател, статуса и сумата в Еконт. Няма изпратена заявка.");
    const label={shipmentNumber:Number(number),receiverClient:{name:b.customer_name,phones:[b.phone]},
      ...(office?{receiverOfficeCode:String(dest.officeId)}:{receiverAddress:{city:{country:{code3:"BGR"},name:b.city,...(b.zip?{postCode:b.zip}:{})},other:[b.address,b.address2].filter(Boolean).join(", ")}})};
    await tx(async run=>{
      await locked(run,false);
      await run("UPDATE orders SET waybill=coalesce(waybill,'{}'::jsonb)||jsonb_build_object('transferPending',$2::jsonb) WHERE id=ANY($1)",[[id,target],JSON.stringify(task)]);
    });
    let r:any;
    try{r=await econt("/Shipments/LabelService.updateLabel.json",creds,{label,paymentAdditionPrice:{side:"sender",method:"credit"}});}
    catch{throw fail("Няма потвърждение от Еконт. Провери статуса от същото меню. Новата поръчка е запазена.");}
    if(r?.label?.shipmentEdition?.editionError){
      await q("UPDATE orders SET waybill=waybill-'transferPending' WHERE id=ANY($1) AND waybill->'transferPending'->>'token'=$2",[[id,target],token]);
      throw fail("Еконт отказа промяната. "+String(r.label.shipmentEdition.editionError));
    }
  }
  const after=await econtStatus(creds,number).catch(()=>null);
  const placeOk=office?String(after?.receiverOfficeCode||"")===String(dest.officeId):
    clean(after?.receiverAddress?.city?.name)===clean(b.city)&&clean(after?.receiverAddress?.other)===clean([b.address,b.address2].filter(Boolean).join(", "));
  if(!placeOk||!ownsPhone(after,b.phone)||ownsPhone(after,a.phone)||clean(after?.receiverClient?.name)!==clean(b.customer_name)||
     !dueMatches(after,amount)||after?.nextShipments?.length||econtState(after).final)
    throw fail("Изчакай потвърждение за новия получател, мястото и наложения платеж. Провери отново от менюто или се свържи с Еконт. Не пускай втора пратка.");
  const next={number,at:pending?.at||task.at,printedAt:new Date().toISOString(),courier:"econt",cod:amount,by:userId,
    redirectedFrom:id,type:dest.type,officeId:office?dest.officeId:null};
  await tx(async run=>{
    await locked(run,true);
    await run(`UPDATE orders SET tracking_no=NULL,tracking_source=NULL,tracking_url=NULL,courier=NULL,cb_shipped=false,
      parcel_status=NULL,parcel_at=NULL,parcel_text=NULL,parcel_final=false,office_since=NULL,parcel_events='[]'::jsonb,
      waybill=$2::jsonb,manual_stage='canceled',manual_stage_at=now(),canceled_at=now(),cancel_reason=$3,courier_cost=NULL,
      courier_cost_at=NULL,lookup_at=now(),cb_push_due=now() WHERE id=$1`,
      [id,JSON.stringify({redirectedTo:target,canceledNumber:number,canceledAt:next.at}),"Пратката е пренасочена към № "+b.order_no]);
    await run(`UPDATE orders SET tracking_no=$2,courier='econt',tracking_source='own',tracking_url=NULL,waybill=$3::jsonb,
      parcel_status='in_transit',parcel_text='Пренасочена от Еконт',parcel_at=now(),parcel_final=false,
      parcel_events='[]'::jsonb,tracked_at=NULL,track_error=NULL,delivered_at=NULL,office_since=NULL,manual_stage=NULL,
      manual_stage_at=NULL,courier_cost=$4,courier_cost_at=now(),cb_push_due=now() WHERE id=$1`,
      [target,number,JSON.stringify(next),after.totalPrice??a.courier_cost]);
    for(const [oid,description] of [[id,"към № "+b.order_no],[target,"от № "+a.order_no]])
      await run("INSERT INTO order_events (order_id,kind,text,info,user_id) VALUES ($1,'redirect',$2,$3,$4)",[oid,`Еконт № ${number} · пренасочена ${description}`,JSON.stringify({from:id,to:target,number}),userId]);
  });
  await Promise.allSettled([syncShopNow(id),syncShopNow(target)]);
  return {ok:true,number,target};
}
