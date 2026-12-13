// SMS to customers through SMSAPI (smsapi.bg): POST https://api.smsapi.com/sms.do, Bearer token.
// The token is typed in Настройки (kept encrypted) or set as SMSAPI_TOKEN in the Netlify env.
// Price ~0.054 € per part; a part is 160 Latin characters or 70 with Cyrillic (153 / 67 when longer).
import { getSetting, setSetting } from "./db.mts";
import { cKey, companyId, ENV_COMPANY } from "./tenant.mts";
import { env, HttpError } from "./http.mts";
import { seal, unseal } from "./secret.mts";
import { MARKET_SUFFIX } from "./countries.mts";

type Fetch = typeof fetch;
let fetchImpl: Fetch = (...a) => fetch(...a);
export function setSmsFetch(f: Fetch | null) {
  fetchImpl = f || ((...a) => fetch(...a));
}
const base = () => env("SMSAPI_URL") || "https://api.smsapi.com";
const fail = (m: string) => new HttpError(400, "sms", m);

export const PRICE_PER_PART = 0.054;

export const DEFAULT_TEMPLATES: Record<string, { label: string; text: string }> = {
  confirm: { label: "Потвърждение", text: "Здравейте, {име}! Поръчка № {номер} от {магазин} за {сума} е приета и ще бъде изпратена до 1 работен ден. Благодарим Ви!" },
  shipped: { label: "Изпратена", text: "{име}, поръчка № {номер} от {магазин} е изпратена. Куриер: {куриер}, товарителница {товарителница}. Сума за плащане при получаване: {сума}." },
  office: { label: "Чака в офис", text: "{име}, пратката Ви № {товарителница} чака в офис {офис} на {куриер}. Моля, вземете я до 7 дни. Сума: {сума}." },
  office1: { label: "Автоматично: чака в офис (1-во)", text: "{име}, пратката Ви от {магазин} чака в офис {офис} на {куриер}. Моля, вземете я в следващите дни, иначе ще бъде върната. Сума: {сума}." },
  office2: { label: "Автоматично: последно напомняне", text: "{име}, последно напомняне: пратката Ви от {магазин} в офис {офис} на {куриер} скоро ще бъде върната. Моля, вземете я днес или утре." },
  reorder: { label: "Автоматично: време за нова поръчка", text: "{име}, минаха {дни} дни от доставката на {продукт}. Ако е към края си, поръчайте отново: {линк} Отказ: {отписване}" },
};

/** Automatic SMS to parcels waiting at the courier's office: on these days of waiting (the arrival day is day 1). */
export type OfficeAuto = { on: boolean; day1: number; day2: number };
export const DEFAULT_OFFICE_AUTO: OfficeAuto = { on: false, day1: 4, day2: 6 };
/** „Нова поръчка“ N days after the delivery: the first rule whose word is in a product line decides the day. */
export type ReorderRule = { match: string; days: number };
export type ReorderAuto = { on: boolean; rules: ReorderRule[] };
export const DEFAULT_REORDER: ReorderAuto = { on: false, rules: [{ match: "", days: 45 }] };

type Stored = {
  disconnected?: boolean;
  sealed?: string;
  sender?: string;
  templates?: Record<string, string>;
  latin?: boolean;
  office?: Partial<OfficeAuto>;
  shippedAuto?: { on: boolean };
  reorder?: Partial<ReorderAuto>;
  at?: string;
};

export function cleanReorder(input: any, cur: ReorderAuto): ReorderAuto {
  const on = typeof input?.on === "boolean" ? input.on : cur.on;
  let rules = cur.rules;
  if (Array.isArray(input?.rules)) {
    rules = input.rules
      .map((r: any) => ({ match: String(r?.match ?? "").replace(/\s+/g, " ").trim().slice(0, 60), days: Math.trunc(Number(r?.days)) }))
      .filter((r: ReorderRule) => r.match || Number.isFinite(r.days));
    if (rules.length > 12) throw fail("Най-много 12 правила.");
    for (const r of rules) if (!(r.days >= 7 && r.days <= 365)) throw fail("Дните след доставката са между 7 и 365.");
  }
  if (on && !rules.length) throw fail("Добави поне едно правило (дни и дума от продукта или празно за всички).");
  return { on, rules };
}

export async function smsSettings() {
  const s = (await getSetting<Stored>(cKey("sms"))) || {};
  let token = !s.disconnected && companyId() === ENV_COMPANY ? env("SMSAPI_TOKEN") || "" : "";
  let source: "app" | "env" | null = token ? "env" : null;
  if (!s.disconnected && s.sealed) {
    try {
      token = unseal<string>(s.sealed);
      source = "app";
    } catch {
      /* fall back to env */
    }
  }
  const templates = Object.fromEntries(Object.entries(DEFAULT_TEMPLATES).map(([k, t]) => [k, { label: t.label, text: s.templates?.[k] || t.text }]));
  const office: OfficeAuto = { ...DEFAULT_OFFICE_AUTO, ...(s.office || {}) };
  const shippedAuto = { on: s.shippedAuto?.on ?? false };
  const reorder: ReorderAuto = { ...DEFAULT_REORDER, ...(s.reorder || {}) };
  return { token, source, disconnected: !!s.disconnected, sender: s.sender || (companyId() === ENV_COMPANY ? env("SMSAPI_SENDER") : "") || "", templates, latin: s.latin ?? false, office, shippedAuto, reorder };
}

export async function saveSmsSettings(input: any) {
  const cur = (await getSetting<Stored>(cKey("sms"))) || {};
  const next: Stored = { ...cur, at: new Date().toISOString() };
  // An explicit disconnect overrides both the saved account and the site's
  // fallback. Saving unrelated preferences cannot reconnect this company.
  if (input?.removeToken === true) {
    delete next.sealed;
    next.disconnected = true;
    next.office = { ...cur.office, on: false };
    next.shippedAuto = { on: false };
    next.reorder = { ...cur.reorder, on: false };
    await setSetting(cKey("sms"), next);
    return smsSettings();
  }
  if (typeof input?.token === "string" && input.token.trim()) {
    next.sealed = seal(input.token.trim());
    next.disconnected = false;
  }
  if (next.disconnected && (input?.office?.on || input?.shippedAuto?.on || input?.reorder?.on))
    throw fail("SMSAPI е изключен. Първо свържи нов токен.");
  if (typeof input?.sender === "string") {
    const sender = input.sender.trim();
    if (sender && !/^[A-Za-z0-9 .-]{1,11}$/.test(sender)) throw fail("Името на подателя е до 11 латински букви, цифри, точка, тире или интервал.");
    next.sender = sender;
  }
  if (input?.templates && typeof input.templates === "object") {
    next.templates = {};
    for (const k of Object.keys(DEFAULT_TEMPLATES)) {
      const t = String(input.templates[k] ?? "").trim().slice(0, 600);
      if (t && t !== DEFAULT_TEMPLATES[k].text) next.templates[k] = t;
    }
  }
  if (typeof input?.latin === "boolean") next.latin = input.latin;
  if (input?.office && typeof input.office === "object") {
    const cur = { ...DEFAULT_OFFICE_AUTO, ...(next.office || {}) };
    const day = (v: unknown, old: number) => (v === undefined || v === null || v === "" ? old : Math.trunc(Number(v)));
    const o: OfficeAuto = {
      on: typeof input.office.on === "boolean" ? input.office.on : cur.on,
      day1: day(input.office.day1, cur.day1),
      day2: day(input.office.day2, cur.day2),
    };
    // Couriers send a parcel back after about a week: both reminders must come before that.
    if (!(o.day1 >= 2 && o.day1 <= 7)) throw fail("Първото напомняне е между 2-рия и 7-ия ден в офиса.");
    if (!(o.day2 > o.day1 && o.day2 <= 9)) throw fail("Второто напомняне е след първото и до 9-ия ден.");
    next.office = o;
  }
  if (input?.shippedAuto && typeof input.shippedAuto.on === "boolean") next.shippedAuto = { on: input.shippedAuto.on };
  if (input?.reorder && typeof input.reorder === "object") next.reorder = cleanReorder(input.reorder, { ...DEFAULT_REORDER, ...(next.reorder || {}) });
  await setSetting(cKey("sms"), next);
  return smsSettings();
}

/** 0888 123 456 → 359888123456; foreign numbers keep their country code. */
export function smsNumber(phone: string): string | null {
  let d = String(phone || "").replace(/\D/g, "");
  if (d.startsWith("00")) d = d.slice(2);
  if (/^0\d{9}$/.test(d)) d = "359" + d.slice(1);
  if (/^8\d{8}$/.test(d)) d = "359" + d;
  return /^\d{10,15}$/.test(d) ? d : null;
}

// Bulgarian Latin transliteration (Закон за транслитерацията), for cheaper 160-character SMS.
const TR: Record<string, string> = {
  а: "a", б: "b", в: "v", г: "g", д: "d", е: "e", ж: "zh", з: "z", и: "i", й: "y", к: "k", л: "l", м: "m", н: "n", о: "o", п: "p", р: "r", с: "s",
  т: "t", у: "u", ф: "f", х: "h", ц: "ts", ч: "ch", ш: "sh", щ: "sht", ъ: "a", ь: "y", ю: "yu", я: "ya", ё: "yo", ы: "y", э: "e",
};
export function toLatin(text: string): string {
  return text
    .replace(/[„“”«»]/g, '"')
    .replace(/[–—]/g, "-")
    .replace(/№/g, "No")
    .replace(/€/g, "EUR")
    .replace(/[Ѐ-ӿ]/g, (ch) => {
      const low = ch.toLowerCase();
      const t = TR[low] ?? ch;
      return ch === low ? t : t.charAt(0).toUpperCase() + t.slice(1);
    });
}

const GSM = /^[A-Za-z0-9 @£$¥èéùìòÇØøÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ!"#¤%&'()*+,\-./:;<=>?¡ÄÖÑÜ§¿äöñüà\n\r^{}\\[~\]|€]*$/;
const GSM_EXTRA = new Set([..."@£$¥èéùìòÇØøÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ¤¡ÄÖÑÜ§¿äöñüà€"]);
// Letters that lose nothing by taking off the marks are done by NFD; these do not come apart.
const PLAIN: Record<string, string> = { ł: "l", Ł: "L", đ: "dj", Đ: "Dj", ı: "i", ŀ: "l", Ŀ: "L", ħ: "h", Ħ: "H" };
// Greek: the SMS alphabet has the capitals ΔΦΓΛΩΠΨΣΘΞ; the others look like Latin capitals (Α = A, Ε = E…).
// So a Greek text goes in capitals without accents – as Greek shops send their SMS – 160 letters a part.
const GREEK_AS_LATIN: Record<string, string> = { Α: "A", Β: "B", Ε: "E", Ζ: "Z", Η: "H", Ι: "I", Κ: "K", Μ: "M", Ν: "N", Ο: "O", Ρ: "P", Τ: "T", Υ: "Y", Χ: "X" };
const greekCap = (ch: string) => {
  const up = ch.normalize("NFD").replace(/\p{M}/gu, "").toUpperCase().replace("ς", "Σ");
  return GREEK_AS_LATIN[up] ?? up;
};
/** Latin letters with marks that the SMS alphabet does not have lose them (č → c, ý → y, ő → o, ł → l, ș → s); é, ä, ö, ü stay;
 *  Greek letters become capitals without accents. So an SMS abroad stays at 160 letters a part instead of 70. */
export function gsmSafe(text: string): string {
  return text
    .replace(/[„“”«»]/g, '"')
    .replace(/[‘’‚]/g, "'")
    .replace(/[–—]/g, "-")
    .replace(/[^\x00-\x7f]/g, (ch) => {
      if (GSM_EXTRA.has(ch)) return ch;
      if (PLAIN[ch]) return PLAIN[ch];
      if (/[\u0370-\u03ff\u1f00-\u1fff]/.test(ch)) return greekCap(ch);
      return ch.normalize("NFD").replace(/\p{M}/gu, "");
    });
}
/** How many SMS a text costs. */
export function smsParts(text: string): { chars: number; parts: number; unicode: boolean } {
  const unicode = !GSM.test(text);
  const chars = unicode ? [...text].length : [...text].reduce((a, c) => a + ("^{}\\[~]|€".includes(c) ? 2 : 1), 0);
  const single = unicode ? 70 : 160;
  const multi = unicode ? 67 : 153;
  return { chars, unicode, parts: chars === 0 ? 0 : chars <= single ? 1 : Math.ceil(chars / multi) };
}

/** {магазин} in an SMS or e-mail: the shop's own domain (beevenombg.eu, edubel.bg) – the customer knows the
 *  site by it (Митко, 03.12.2026). Shops without one of their own (*.convertbuilder.com) keep their name
 *  without the market: „BeeVenom SK“, „BeeVenom CZ“ → „BeeVenom“. */
export function shopName(label: unknown, domain: unknown): string {
  const d = String(domain || "").trim().toLowerCase().replace(/^https?:\/\//, "").replace(/^www\./, "").replace(/[/?#].*$/, "");
  if (/^[a-z0-9.-]+\.[a-z]{2,}$/.test(d) && !/(^|\.)convertbuilder\.com$/.test(d)) return d;
  return String(label || "").replace(MARKET_SUFFIX, "");
}

export function fillTemplate(text: string, o: Record<string, any>): string {
  const euro = (x: number) => `${(Math.round(Number(x) * 100) / 100).toFixed(2).replace(".", ",")} €`;
  const courier = { speedy: "Спиди", econt: "Еконт" }[String(o.courier || o.delivery?.courier || "")] || "куриер";
  const first = String(o.customer_name || "").trim().split(/\s+/)[0] || "";
  const values: Record<string, string> = {
    "{име}": first,
    "{номер}": String(o.order_no ?? ""),
    "{сума}": o.currency && o.currency !== "EUR" ? `${o.total} ${o.currency}` : euro(o.total),
    "{магазин}": shopName(o.shop_label, o.shop_domain),
    "{товарителница}": String(o.tracking_no || ""),
    "{куриер}": courier,
    "{офис}": String(o.delivery?.officeName || o.city || ""),
  };
  return Object.entries(values).reduce((t, [k, v]) => t.split(k).join(v), text).replace(/\s+([,.!])/g, "$1").trim();
}

async function call(token: string, path: string, init: RequestInit) {
  const res = await fetchImpl(base() + path, { ...init, headers: { Authorization: `Bearer ${token}`, ...(init.headers || {}) }, signal: AbortSignal.timeout(15000) });
  const data: any = await res.json().catch(() => null);
  if (!res.ok || data?.error) {
    const code = Number(data?.error);
    const why =
      code === 101 || code === 102 || res.status === 401 ? "токенът не е приет" :
      code === 103 ? "няма достатъчно кредит в SMSAPI" :
      code === 14 ? "името на подателя не е одобрено в SMSAPI" :
      code === 13 ? "невалиден телефонен номер" :
      code === 98 ? "акаунтът в SMSAPI още не е активиран – засега праща само до твоя номер" :
      data?.message || `грешка ${res.status}`;
    throw fail(`SMS: ${why}`);
  }
  return data;
}

/** Checks the token: returns the account's remaining points. */
export async function smsProfile(token: string) {
  const d = await call(token, "/profile", { method: "GET" });
  return { points: Number(d?.points ?? 0), name: String(d?.name || d?.username || "") };
}

export async function sendSms(to: string, text: string, opts: { test?: boolean } = {}) {
  const cfg = await smsSettings();
  if (!cfg.token) throw fail("SMS не е свързан. Добави токена от SMSAPI в Настройки → SMS.");
  const number = smsNumber(to);
  if (!number) throw fail("Невалиден телефонен номер.");
  if (!text.trim()) throw fail("Празно съобщение.");
  if (smsParts(text).parts > 4) throw fail("Съобщението е твърде дълго (над 4 SMS).");
  const body = new URLSearchParams({ to: number, message: text, format: "json", encoding: "utf-8", ...(cfg.sender ? { from: cfg.sender } : {}), ...(opts.test ? { test: "1" } : {}) });
  const d = await call(cfg.token, "/sms.do", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body });
  const m = d?.list?.[0] || {};
  return { id: String(m.id || ""), parts: Number(m.parts || smsParts(text).parts), points: Number(m.points || 0), status: String(m.status || "") };
}
