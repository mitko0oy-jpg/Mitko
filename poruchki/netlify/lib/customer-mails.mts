// Имейли до клиента (по модела на velik.ai, от 31.12.2026): „Поръчката е изпратена“ – веднъж на пратка, когато
// куриерът я поеме; покана за отзив – N дни след получаване.
//  - Всичко е изключено по подразбиране и се включва по магазини; иска свързан имейл (Brevo).
//  - Без залп при включване: само пратки, поети след включването (`onAt`), и поръчки, получени след него.
//  - Не нощем. Никога до внесени от Middleware, блокирани или адрес „…@no.email“.
//  - Клиентът вижда името на магазина като подател; текстовете са на езика на магазина.
import { randomBytes } from "node:crypto";
import { quietNow } from "./auto-sms.mts";
import { notBlocked } from "./blocked.mts";
import { trackingUrl } from "./couriers.mts";
import { getSetting, hit, one, q, setSetting } from "./db.mts";
import { addEvent } from "./edit.mts";
import { emailSettings, sendEmail, validEmail } from "./email.mts";
import { env, HttpError, tooMany } from "./http.mts";
import { cardLabels, type MailCard } from "./mail-card.mts";
import { LANG_NAMES, openPixel, optedOut, shopLang, UNSUB_LINE, unsubLink, type Lang } from "./reminders.mts";
import { reviewLink } from "./reviews.mts";
import { DELIVERED_AT, payKind } from "./sales.mts";
import { shopName } from "./sms.mts";
import { cKey, companyId, inCompany } from "./tenant.mts";

const fail = (m: string) => new HttpError(400, "customer_mails", m);

export type MailTexts = { shippedSubject: string; shippedText: string; reviewSubject: string; reviewText: string };
export type MailSettings = {
  shipped: { on: boolean; onAt: string | null; shops: string[] };
  review: { on: boolean; onAt: string | null; shops: string[]; days: number };
  usage: Record<string, string>; // per shop: a few lines on how to use the product, for the invitation
  texts: Partial<Record<Lang, Partial<MailTexts>>>; // the owner's own wording; what is missing is the ready text
};
const LANGS: Lang[] = ["bg", "sk", "sl", "hu", "cs", "pl", "ro", "el", "hr"];
const KEYS: (keyof MailTexts)[] = ["shippedSubject", "shippedText", "reviewSubject", "reviewText"];

// Ready letters. Fields: {име} {магазин} {продукти} {плащане} {куриер} {товарителница} {проследяване} – the parcel;
// {име} {магазин} {продукти} {указания} {отзив} – the invitation. A line whose field is empty is left out.
// Hungarian names start with the family name, so the Hungarian letters greet without {име}.
export const MAIL_TEXTS: Record<Lang, MailTexts> = {
  bg: {
    shippedSubject: "Поръчката Ви от {магазин} е изпратена",
    shippedText:
      "Здравейте, {име}!\n\nПоръчката Ви от {магазин} пътува към Вас с {куриер}.\n\n{продукти}\n\n{плащане}\n\nТоварителница: {товарителница}\nПроследете пратката тук: {проследяване}\n\nАко имате въпрос, просто отговорете на този имейл.",
    reviewSubject: "{име}, как Ви се стори поръчката от {магазин}?",
    reviewText:
      "Здравейте, {име}!\n\nБлагодарим Ви, че поръчахте от {магазин}:\n{продукти}\n\n{указания}\n\nЩе се радваме да ни кажете как Ви се стори – отнема една минута:\n{отзив}\n\nАко нещо не е наред, отговорете на този имейл и ще помогнем.",
  },
  sk: {
    shippedSubject: "Vaša objednávka z {магазин} je na ceste",
    shippedText:
      "Dobrý deň, {име}!\n\nVaša objednávka z {магазин} je na ceste k vám – doručuje ju {куриер}.\n\n{продукти}\n\n{плащане}\n\nČíslo zásielky: {товарителница}\nZásielku môžete sledovať tu: {проследяване}\n\nAk máte otázku, stačí odpovedať na tento e-mail.",
    reviewSubject: "{име}, ako ste spokojní s objednávkou z {магазин}?",
    reviewText:
      "Dobrý deň, {име}!\n\nĎakujeme, že ste si objednali z {магазин}:\n{продукти}\n\n{указания}\n\nBudeme radi, ak nám napíšete, ako ste spokojní – zaberie to minútu:\n{отзив}\n\nAk niečo nie je v poriadku, odpovedzte na tento e-mail a pomôžeme vám.",
  },
  sl: {
    shippedSubject: "Vaše naročilo iz {магазин} je na poti",
    shippedText:
      "Pozdravljeni, {име}!\n\nVaše naročilo iz {магазин} je na poti k vam – dostavlja ga {куриер}.\n\n{продукти}\n\n{плащане}\n\nŠtevilka pošiljke: {товарителница}\nPošiljko lahko spremljate tukaj: {проследяване}\n\nČe imate vprašanje, preprosto odgovorite na to sporočilo.",
    reviewSubject: "{име}, kako ste zadovoljni z naročilom iz {магазин}?",
    reviewText:
      "Pozdravljeni, {име}!\n\nHvala, ker ste naročili pri {магазин}:\n{продукти}\n\n{указания}\n\nVeseli bomo, če nam poveste, kako ste zadovoljni – vzame vam eno minuto:\n{отзив}\n\nČe kaj ni v redu, odgovorite na to sporočilo in pomagali vam bomo.",
  },
  hu: {
    shippedSubject: "Rendelését feladtuk – {магазин}",
    shippedText:
      "Jó napot!\n\nA(z) {магазин} oldalon leadott rendelése úton van Önhöz – a futárszolgálat: {куриер}.\n\n{продукти}\n\n{плащане}\n\nCsomagszám: {товарителница}\nA csomagot itt követheti: {проследяване}\n\nHa kérdése van, egyszerűen válaszoljon erre az e-mailre.",
    reviewSubject: "Mennyire elégedett a rendelésével? – {магазин}",
    reviewText:
      "Jó napot!\n\nKöszönjük, hogy a(z) {магазин} oldalon rendelt:\n{продукти}\n\n{указания}\n\nÖrülnénk, ha megírná, mennyire elégedett – egy perc az egész:\n{отзив}\n\nHa valami nincs rendben, válaszoljon erre az e-mailre, és segítünk.",
  },
  cs: {
    shippedSubject: "Vaše objednávka z {магазин} je na cestě",
    shippedText:
      "Dobrý den, {име}!\n\nVaše objednávka z {магазин} je na cestě k vám – doručuje ji {куриер}.\n\n{продукти}\n\n{плащане}\n\nČíslo zásilky: {товарителница}\nZásilku můžete sledovat zde: {проследяване}\n\nPokud máte dotaz, stačí odpovědět na tento e-mail.",
    reviewSubject: "{име}, jak jste spokojeni s objednávkou z {магазин}?",
    reviewText:
      "Dobrý den, {име}!\n\nDěkujeme, že jste si objednali z {магазин}:\n{продукти}\n\n{указания}\n\nBudeme rádi, když nám napíšete, jak jste spokojeni – zabere to minutu:\n{отзив}\n\nPokud něco není v pořádku, odpovězte na tento e-mail a pomůžeme vám.",
  },
  pl: {
    shippedSubject: "Twoje zamówienie z {магазин} jest w drodze",
    shippedText:
      "Dzień dobry, {име}!\n\nTwoje zamówienie z {магазин} jest w drodze – dostarcza je {куриер}.\n\n{продукти}\n\n{плащане}\n\nNumer przesyłki: {товарителница}\nPrzesyłkę można śledzić tutaj: {проследяване}\n\nW razie pytań wystarczy odpowiedzieć na tę wiadomość.",
    reviewSubject: "{име}, jak oceniasz zamówienie z {магазин}?",
    reviewText:
      "Dzień dobry, {име}!\n\nDziękujemy za zamówienie w {магазин}:\n{продукти}\n\n{указания}\n\nBędzie nam miło, jeśli napiszesz, jak je oceniasz – zajmie to minutę:\n{отзив}\n\nJeśli coś jest nie tak, odpowiedz na tę wiadomość, a pomożemy.",
  },
  ro: {
    shippedSubject: "Comanda dumneavoastră de la {магазин} este pe drum",
    shippedText:
      "Bună ziua, {име}!\n\nComanda dumneavoastră de la {магазин} este pe drum – o livrează {куриер}.\n\n{продукти}\n\n{плащане}\n\nNumărul coletului: {товарителница}\nPuteți urmări coletul aici: {проследяване}\n\nDacă aveți întrebări, răspundeți simplu la acest e-mail.",
    reviewSubject: "{име}, cât de mulțumit(ă) sunteți de comanda de la {магазин}?",
    reviewText:
      "Bună ziua, {име}!\n\nVă mulțumim că ați comandat de la {магазин}:\n{продукти}\n\n{указания}\n\nNe-am bucura să ne spuneți cât de mulțumit(ă) sunteți – durează un minut:\n{отзив}\n\nDacă ceva nu este în regulă, răspundeți la acest e-mail și vă ajutăm.",
  },
  el: {
    shippedSubject: "Η παραγγελία σας από το {магазин} είναι καθ' οδόν",
    shippedText:
      "Γεια σας, {име}!\n\nΗ παραγγελία σας από το {магазин} είναι καθ' οδόν – την παραδίδει η {куриер}.\n\n{продукти}\n\n{плащане}\n\nΑριθμός αποστολής: {товарителница}\nΜπορείτε να παρακολουθήσετε το δέμα εδώ: {проследяване}\n\nΑν έχετε κάποια ερώτηση, απλώς απαντήστε σε αυτό το e-mail.",
    reviewSubject: "{име}, πόσο ικανοποιημένοι είστε από την παραγγελία σας στο {магазин};",
    reviewText:
      "Γεια σας, {име}!\n\nΣας ευχαριστούμε για την παραγγελία σας στο {магазин}:\n{продукти}\n\n{указания}\n\nΘα χαρούμε να μας πείτε πόσο ικανοποιημένοι είστε – χρειάζεται ένα λεπτό:\n{отзив}\n\nΑν κάτι δεν πάει καλά, απαντήστε σε αυτό το e-mail και θα βοηθήσουμε.",
  },
  hr: {
    shippedSubject: "Vaša narudžba iz {магазин} je na putu",
    shippedText:
      "Dobar dan, {име}!\n\nVaša narudžba iz {магазин} je na putu prema vama – dostavlja je {куриер}.\n\n{продукти}\n\n{плащане}\n\nBroj pošiljke: {товарителница}\nPošiljku možete pratiti ovdje: {проследяване}\n\nAko imate pitanje, samo odgovorite na ovaj e-mail.",
    reviewSubject: "{име}, koliko ste zadovoljni narudžbom iz {магазин}?",
    reviewText:
      "Dobar dan, {име}!\n\nHvala što ste naručili iz {магазин}:\n{продукти}\n\n{указания}\n\nBit će nam drago ako nam kažete koliko ste zadovoljni – traje jednu minutu:\n{отзив}\n\nAko nešto nije u redu, odgovorite na ovaj e-mail i pomoći ćemo.",
  },
};
// The sentence about the money: what is paid on delivery, or that nothing is due.
const PAY: Record<Lang, { due: string; paid: string }> = {
  bg: { due: "При получаване плащате {сума}.", paid: "Поръчката е платена." },
  sk: { due: "Pri prevzatí zaplatíte {сума}.", paid: "Objednávka je zaplatená." },
  sl: { due: "Ob prevzemu plačate {сума}.", paid: "Naročilo je plačano." },
  hu: { due: "Átvételkor fizetendő: {сума}.", paid: "A rendelés ki van fizetve." },
  cs: { due: "Při převzetí zaplatíte {сума}.", paid: "Objednávka je zaplacená." },
  pl: { due: "Przy odbiorze płacisz {сума}.", paid: "Zamówienie jest opłacone." },
  ro: { due: "La primire plătiți {сума}.", paid: "Comanda este plătită." },
  el: { due: "Κατά την παραλαβή πληρώνετε {сума}.", paid: "Η παραγγελία έχει πληρωθεί." },
  hr: { due: "Pri preuzimanju plaćate {сума}.", paid: "Narudžba je plaćena." },
};

const SHIPPED_FIELDS = ["{име}", "{магазин}", "{продукти}", "{плащане}", "{куриер}", "{товарителница}", "{проследяване}"];
const REVIEW_FIELDS = ["{име}", "{магазин}", "{продукти}", "{указания}", "{отзив}"];

export const DEFAULT_MAILS: MailSettings = { shipped: { on: false, onAt: null, shops: [] }, review: { on: false, onAt: null, shops: [], days: 7 }, usage: {}, texts: {} };

export async function mailSettings(): Promise<MailSettings> {
  const s: any = (await getSetting(cKey("customer_mails"))) || {};
  return {
    shipped: { ...DEFAULT_MAILS.shipped, ...s.shipped },
    review: { ...DEFAULT_MAILS.review, ...s.review },
    usage: s.usage && typeof s.usage === "object" ? s.usage : {},
    texts: s.texts && typeof s.texts === "object" ? s.texts : {},
  };
}
export const mailTexts = (cfg: MailSettings, lang: Lang): MailTexts => ({ ...MAIL_TEXTS[lang], ...(cfg.texts[lang] || {}) });

/** The shops that can send them: the company's active ones, with the language of their letters. */
export async function mailShops() {
  const rows = await q<any>(`SELECT id, label, domain, currency FROM shops WHERE ${inCompany("id")} AND active ORDER BY position, label`);
  return rows.map((r) => ({ id: String(r.id), label: String(r.label), lang: shopLang(r) }));
}

export async function saveMailSettings(input: any): Promise<MailSettings> {
  const cur = await mailSettings();
  const allowed = new Set((await mailShops()).map((s) => s.id));
  const shopsOf = (v: unknown, d: string[]) => (Array.isArray(v) ? [...new Set<string>(v.map(String))] : d).filter((s) => allowed.has(s));
  const bool = (v: unknown, d: boolean) => (typeof v === "boolean" ? v : d);
  const days = Number(input?.review?.days);
  const next: MailSettings = {
    shipped: { on: bool(input?.shipped?.on, cur.shipped.on), onAt: cur.shipped.onAt, shops: shopsOf(input?.shipped?.shops, cur.shipped.shops) },
    review: {
      on: bool(input?.review?.on, cur.review.on),
      onAt: cur.review.onAt,
      shops: shopsOf(input?.review?.shops, cur.review.shops),
      days: Number.isFinite(days) && input?.review?.days !== "" && input?.review?.days != null ? Math.max(1, Math.min(30, Math.round(days))) : cur.review.days,
    },
    usage: { ...cur.usage },
    texts: JSON.parse(JSON.stringify(cur.texts)),
  };
  if (input?.usage && typeof input.usage === "object")
    for (const [shop, v] of Object.entries<any>(input.usage)) {
      if (!allowed.has(shop)) continue;
      const t = typeof v === "string" ? v.trim().slice(0, 600) : "";
      if (t) next.usage[shop] = t;
      else delete next.usage[shop];
    }
  if (input?.texts && typeof input.texts === "object")
    for (const lang of LANGS) {
      const i = input.texts[lang];
      if (!i || typeof i !== "object") continue;
      const own: Partial<MailTexts> = { ...(next.texts[lang] || {}) };
      for (const k of KEYS) {
        if (typeof i[k] !== "string") continue;
        const t = i[k].trim().slice(0, k.endsWith("Subject") ? 200 : 4000);
        // Empty, or the same as the ready text: nothing of the owner's to keep.
        if (t && t !== MAIL_TEXTS[lang][k]) own[k] = t;
        else delete own[k];
      }
      if (Object.keys(own).length) next.texts[lang] = own;
      else delete next.texts[lang];
    }
  for (const lang of LANGS) {
    const t = mailTexts(next, lang);
    const where = lang === "bg" ? "" : ` на ${LANG_NAMES[lang]}`;
    // A field the letter does not have would reach the customer as it is written („{сума}“).
    for (const k of KEYS) {
      const allowed = k.startsWith("shipped") ? SHIPPED_FIELDS : REVIEW_FIELDS;
      const unknown = (t[k].match(/\{[^{}\n]{1,30}\}/g) || []).find((x) => !allowed.includes(x));
      if (unknown) throw fail(`${k.startsWith("shipped") ? "Писмото „изпратена“" : "Поканата за отзив"}${where}: няма поле ${unknown}. Може: ${allowed.join(" ")}.`);
    }
    if (!t.shippedText.includes("{проследяване}")) throw fail(`Писмото „изпратена“${where} трябва да съдържа {проследяване} – линка, по който клиентът следи пратката.`);
    if (!t.reviewText.includes("{отзив}")) throw fail(`Поканата за отзив${where} трябва да съдържа {отзив} – линка към страницата за отзив.`);
  }
  for (const [name, part, was] of [["Писмото „изпратена“", next.shipped, cur.shipped], ["Поканата за отзив", next.review, cur.review]] as const) {
    if (!part.on) continue;
    if (!part.shops.length) throw fail(`${name}: избери поне един магазин.`);
    if (!(await emailSettings()).configured) throw fail(`${name} тръгва по имейл, а имейлът още не е свързан. Добави ключ от Brevo в Незавършени → Напомняния.`);
    // Switched on now, or for a new shop: only what happens from here on.
    if (!was.on || !part.onAt || part.shops.some((s) => !was.shops.includes(s))) part.onAt = new Date().toISOString();
  }
  await setSetting(cKey("customer_mails"), next);
  return next;
}

// ---- the letters ----
const firstName = (name: unknown) => String(name || "").trim().split(/\s+/)[0] || "";
const COURIERS: Record<string, string> = { speedy: "Speedy", econt: "Econt", packeta: "Packeta", gls: "GLS", dpd: "DPD", dhl: "DHL", fan: "FAN Courier", sameday: "Sameday", inpost: "InPost" };
const courierName = (courier: unknown, lang: Lang) => {
  const c = String(courier || "").toLowerCase();
  if (lang === "bg" && (c === "speedy" || c === "econt")) return c === "speedy" ? "Спиди" : "Еконт";
  return COURIERS[c] || (c ? c[0].toUpperCase() + c.slice(1) : "");
};
const money = (o: any) => {
  const n = Math.round(Number(o.total) * 100) / 100;
  return o.currency && o.currency !== "EUR" ? `${n} ${o.currency}` : `${n.toFixed(2).replace(".", ",")} €`;
};
const itemLines = (o: any) =>
  (Array.isArray(o.items) ? o.items : [])
    .slice(0, 12)
    .map((i: any) => `• ${String(i?.name || "").trim()} × ${Number(i?.qty) || 1}`)
    .join("\n");

const sumOf = (n: number, o: any) => {
  const v = Math.round(n * 100) / 100;
  return o.currency && o.currency !== "EUR" ? `${v} ${o.currency}` : `${v.toFixed(2).replace(".", ",")} €`;
};
/** „31.12.2026 г.“ (Sofia time) – the small line under the title, as in velik's letter. */
const dateLine = (at: unknown, lang: Lang) => {
  const d = at ? new Date(at as any) : null;
  if (!d || Number.isNaN(d.getTime())) return "";
  const s = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Sofia", day: "2-digit", month: "2-digit", year: "numeric" }).format(d).replace(/\//g, ".");
  return lang === "bg" ? `${s} г.` : s;
};
export type Pic = { title: string; image: string | null };
/** The pictures of a shop's products (by their names) – for the order box. */
export const shopPics = (shop: string) => q<Pic>("SELECT title, image FROM products WHERE shop = $1 AND image LIKE 'https://%'", [shop]);

/**
 * The order as velik.ai's letter shows it: Продукт / Сума (each product with its picture and sum), „Доставка — Еконт“,
 * Общо, Метод на плащане, Поръчка №; and the second box – who gets the parcel and where.
 */
export function orderCard(o: any, lang: Lang, pics: Pic[] = []) {
  const l = cardLabels(lang);
  const items = (Array.isArray(o.items) ? o.items : [])
    .slice(0, 12)
    .map((i: any) => {
      const name = String(i?.name || "").trim();
      const total = Number(i?.total) || 0;
      const p = pics.find((c) => c.image && c.title === name) || pics.find((c) => c.image && c.title && name.startsWith(c.title));
      return { name, qty: Number(i?.qty) || 1, ...(total > 0 ? { sum: sumOf(total, o) } : {}), ...(p?.image ? { img: p.image } : {}) };
    })
    .filter((i: { name: string }) => i.name);
  const d = o.delivery && typeof o.delivery === "object" ? o.delivery : {};
  const office = String(d.officeName || "").trim();
  const city = String(o.city || "").trim();
  const place = office ? (city && !office.toLowerCase().includes(city.toLowerCase()) ? `${office}, ${city}` : office) : [String(o.address || "").trim(), city].filter(Boolean).join(", ");
  return {
    sub: dateLine(o.ordered_at, lang),
    order: {
      items,
      ...(Number(o.shipping) > 0 ? { shipping: { name: courierName(o.courier || d.courier, lang), sum: sumOf(Number(o.shipping), o) } } : {}),
      total: money(o),
      method: o.paid ? l.paid : payKind(o).startsWith("cod") ? l.cod : "",
      no: o.order_no ? `#${o.order_no}` : "",
    },
    box: { title: l.shipTo, name: String(o.customer_name || "").trim(), phone: String(o.phone || "").trim(), place },
  };
}

/** Fills the fields; a line whose field is empty is left out; „Здравейте, !“ → „Здравейте!“. */
function fill(text: string, values: Record<string, string>) {
  return text
    .split("\n")
    .filter((line) => !Object.entries(values).some(([k, v]) => k !== "{име}" && !v && line.includes(k)))
    .join("\n")
    .replace(/\{[^{}\n]{1,20}\}/g, (k) => values[k] ?? k)
    .replace(/^([^\n,!?]{1,30}), ([!?.])/, "$1$2")
    .replace(/^,\s*(\p{L})/u, (_m, c: string) => c.toUpperCase())
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
const langOf = (o: any): Lang => shopLang({ id: o.shop, label: o.shop_label, domain: o.shop_domain, currency: o.shop_currency });

/** „Поръчката е изпратена“ for an order row (with shop_label, shop_domain, shop_currency). */
export function shippedLetter(o: any, cfg: MailSettings, pics: Pic[] = []) {
  const lang = langOf(o);
  const t = mailTexts(cfg, lang);
  const values: Record<string, string> = {
    "{име}": firstName(o.customer_name),
    "{магазин}": shopName(o.shop_label, o.shop_domain),
    "{продукти}": itemLines(o),
    "{плащане}": o.paid ? PAY[lang].paid : PAY[lang].due.replace("{сума}", money(o)),
    "{куриер}": courierName(o.courier, lang),
    "{товарителница}": String(o.tracking_no || ""),
    "{проследяване}": String(o.tracking_url || trackingUrl(o.courier, o.tracking_no) || ""),
  };
  const track = values["{проследяване}"];
  const subject = fill(t.shippedSubject, values);
  // The card in velik's structure: the greeting as the title, the order box, who gets it, what is paid, and one button – the
  // tracking. The subject is not repeated as a title: the letter says once that the parcel is on its way.
  const oc = orderCard(o, lang, pics);
  const card: MailCard = {
    brand: values["{магазин}"], lang, titleIfNone: subject,
    order: { ...oc.order, pay: values["{плащане}"] }, box: oc.box,
    ...(track ? { button: { label: cardLabels(lang).track, url: track } } : {}),
  };
  return { lang, subject, text: fill(t.shippedText, values), card };
}

/** The invitation to leave a review; `link` is the customer's own page. */
export function reviewLetter(o: any, cfg: MailSettings, link: string) {
  const lang = langOf(o);
  const t = mailTexts(cfg, lang);
  const values: Record<string, string> = {
    "{име}": firstName(o.customer_name),
    "{магазин}": shopName(o.shop_label, o.shop_domain),
    "{продукти}": itemLines(o),
    "{указания}": String(cfg.usage[o.shop] || "").trim(),
    "{отзив}": link,
  };
  const subject = fill(t.reviewSubject, values);
  const card: MailCard = { brand: values["{магазин}"], lang, titleIfNone: subject, ...(link ? { button: { label: cardLabels(lang).review, url: link } } : {}) };
  return { lang, subject, text: fill(t.reviewText, values), card };
}

// ---- „Изпрати проба“ (as velik.ai's „Изпрати проба на писмото“): the letter as a customer of the chosen shop would get it,
// with a made-up order – to the person who asks, never to a customer. Nothing is written to any order.
const SAMPLE_NAME: Record<string, string> = { bg: "Мария Иванова", sk: "Mária Kováčová", sl: "Marija Novak", hu: "Kovács Mária", cs: "Marie Nováková", pl: "Maria Kowalska", ro: "Maria Popescu", el: "Μαρία Παπαδοπούλου", hr: "Marija Horvat" };
export async function sendTestMail(kind: unknown, shopId: unknown, to: string) {
  if (kind !== "shipped" && kind !== "review") throw fail("Избери кое писмо да пробваш.");
  if (!validEmail(to)) throw fail("В профила ти няма имейл – пробата няма къде да отиде.");
  if (!(await emailSettings()).configured) throw fail("Имейлът още не е свързан. Добави ключ от Brevo и подател в Незавършени → Напомняния.");
  const s = await one<any>(`SELECT id, label, domain, currency FROM shops WHERE id = $1 AND ${inCompany("id")} AND active`, [String(shopId || "")]);
  if (!s) throw fail("Избери магазин.");
  if (!(await hit(`mailtest:${companyId()}`, 20, 3600))) throw tooMany("Много проби за един час. Опитай по-късно.");
  // What the shop really sells (the names only) makes the sample look like its own letter.
  const last = await one<any>(`SELECT items, total, shipping, currency FROM orders o WHERE o.shop = $1 AND jsonb_typeof(o.items) = 'array' AND jsonb_array_length(o.items) > 0 AND o.total > 0 ORDER BY o.ordered_at DESC LIMIT 1`, [s.id]);
  const lang = shopLang(s);
  const o = {
    shop: s.id, shop_label: s.label, shop_domain: s.domain, shop_currency: s.currency,
    customer_name: SAMPLE_NAME[lang] || SAMPLE_NAME.bg, order_no: "1001",
    items: last?.items?.length ? last.items.slice(0, 3).map((i: any) => ({ name: String(i?.name || ""), qty: Number(i?.qty) || 1, total: Number(i?.total) || 0 })) : [{ name: "Примерен продукт", qty: 1, total: 19.9 }],
    total: Number(last?.total) || 24.9, shipping: last ? Number(last.shipping) || 0 : 5, currency: last?.currency || s.currency || "EUR", paid: false,
    courier: "econt", tracking_no: "1051234567890", tracking_url: "", ordered_at: new Date(),
    phone: "0888 123 456", city: "София", address: "ул. Примерна 1", delivery: {},
  };
  const cfg = await mailSettings();
  const base = (env("URL") || "").replace(/\/$/, "");
  const m = kind === "shipped" ? shippedLetter(o, cfg, await shopPics(s.id)) : reviewLetter(o, cfg, `${base}/r/proba-proba-proba1`);
  await sendEmail({
    to, subject: `[Проба] ${m.subject}`, text: m.text, fromName: shopName(s.label, s.domain), card: m.card,
    ...(kind === "review" ? { footer: `${UNSUB_LINE[m.lang] || UNSUB_LINE.bg} ${base}/` } : {}),
  });
  return { ok: true, to, kind, shop: String(s.id) };
}

export const INVITE_WINDOW_DAYS = 14; // an order received longer ago than `days` + this is not asked any more
export const INVITE_EVERY_DAYS = 60; // one invitation per customer in this many days

const REAL_EMAIL = "coalesce(o.email, '') <> '' AND o.email NOT ILIKE '%@no.email'";
const SHOP_COLS = "o.*, s.label AS shop_label, s.domain AS shop_domain, s.currency AS shop_currency";

/** The periodic sender (from the sync, every 30 minutes). */
export async function runCustomerMails(deadline: number) {
  // The products' pictures, read once per shop in this run.
  const seen = new Map<string, Promise<Pic[]>>();
  const picsOf = (shop: string) => seen.get(shop) || (seen.set(shop, shopPics(shop).catch(() => [])), seen.get(shop)!);
  const cfg = await mailSettings();
  const shippedOn = cfg.shipped.on && cfg.shipped.shops.length > 0 && Boolean(cfg.shipped.onAt);
  const reviewOn = cfg.review.on && cfg.review.shops.length > 0 && Boolean(cfg.review.onAt);
  if (!shippedOn && !reviewOn) return { skipped: "off" };
  if (quietNow()) return { skipped: "night" };
  if (!(await emailSettings()).configured) return { skipped: "no email" };
  const out: { shipped: number; review: number; failed: number; stopped?: string } = { shipped: 0, review: 0, failed: 0 };
  // Only the mail service refusing this very letter (status 400 – a bad address) is final. An outage, the daily limit
  // or a refused key stops the run without marking anything: the same letters are tried on the next one.
  const final = (e: any) => e?.upstream === 400;
  const stop = (e: any) => ({ ...out, stopped: String(e?.message || e).slice(0, 200) });

  if (shippedOn) {
    const rows = await q<any>(
      `SELECT ${SHOP_COLS} FROM orders o JOIN shops s ON s.id = o.shop
        WHERE ${inCompany("o.shop")} AND s.active AND o.shop = ANY($1) AND o.source <> 'middleware' AND ${notBlocked()}
          AND o.parcel_status = 'in_transit' AND o.tracking_no IS NOT NULL AND o.sent_at >= $2 AND o.sent_at > now() - interval '5 days'
          AND ${REAL_EMAIL}
          AND NOT EXISTS (SELECT 1 FROM order_mails m WHERE m.order_id = o.id AND m.kind = 'shipped' AND m.tracking_no = o.tracking_no)
        ORDER BY o.sent_at LIMIT 20`,
      [cfg.shipped.shops, cfg.shipped.onAt],
    );
    for (const o of rows) {
      if (Date.now() > deadline) return out;
      const key = randomBytes(12).toString("base64url");
      const mark = (ok: boolean, error: string | null) =>
        q("INSERT INTO order_mails (order_id, kind, tracking_no, to_email, ok, error, open_key) VALUES ($1, 'shipped', $2, $3, $4, $5, $6) ON CONFLICT DO NOTHING", [o.id, o.tracking_no, o.email, ok, error, ok ? key : null]);
      if (!validEmail(o.email)) {
        await mark(false, "невалиден имейл"); // marked, so it is not looked at again
        continue;
      }
      try {
        const m = shippedLetter(o, cfg, await picsOf(String(o.shop)));
        await sendEmail({ to: o.email, name: o.customer_name || undefined, subject: m.subject, text: m.text, fromName: shopName(o.shop_label, o.shop_domain), pixel: openPixel(key), card: m.card });
        await mark(true, null);
        await addEvent(Number(o.id), "email", `Имейл „Поръчката е изпратена“ до ${o.email}`, { auto: "mail_shipped" }, null, "OrderDesk");
        out.shipped++;
      } catch (e: any) {
        if (!final(e)) return stop(e);
        // Kept, so one bad address is not tried on every run.
        await mark(false, String(e?.message || e).slice(0, 300));
        out.failed++;
      }
    }
  }

  if (reviewOn) {
    const rows = await q<any>(
      `SELECT ${SHOP_COLS} FROM orders o JOIN shops s ON s.id = o.shop
        WHERE ${inCompany("o.shop")} AND s.active AND o.shop = ANY($1) AND o.source <> 'middleware' AND ${notBlocked()} AND o.stage = 'delivered'
          AND ${DELIVERED_AT} >= $2 AND ${DELIVERED_AT} <= now() - make_interval(days => $3) AND ${DELIVERED_AT} > now() - make_interval(days => $3 + ${INVITE_WINDOW_DAYS})
          AND ${REAL_EMAIL}
          AND NOT EXISTS (SELECT 1 FROM order_mails m WHERE m.order_id = o.id AND m.kind = 'review')
          AND NOT EXISTS (SELECT 1 FROM order_reviews r WHERE r.order_id = o.id AND r.answered_at IS NOT NULL)
          AND NOT EXISTS (SELECT 1 FROM order_mails m JOIN orders o2 ON o2.id = m.order_id
                           WHERE m.kind = 'review' AND m.ok AND lower(m.to_email) = lower(o.email) AND m.at > now() - interval '${INVITE_EVERY_DAYS} days' AND ${inCompany("o2.shop")})
        ORDER BY o.id LIMIT 20`,
      [cfg.review.shops, cfg.review.onAt, cfg.review.days],
    );
    const invited = new Set<string>();
    for (const o of rows) {
      if (Date.now() > deadline) return out;
      const to = String(o.email).trim();
      const key = randomBytes(12).toString("base64url");
      const mark = (ok: boolean, error: string | null) =>
        q("INSERT INTO order_mails (order_id, kind, to_email, ok, error, open_key) VALUES ($1, 'review', $2, $3, $4, $5) ON CONFLICT DO NOTHING", [o.id, to, ok, error, ok ? key : null]);
      // Marked, so they are not looked at again: a broken address, someone who opted out, a second order of the same customer.
      const skip = !validEmail(to) ? "невалиден имейл" : invited.has(to.toLowerCase()) ? "вече поканен за друга поръчка" : (await optedOut(to)) ? "отписан" : "";
      if (skip) {
        await mark(false, skip);
        continue;
      }
      try {
        const m = reviewLetter(o, cfg, await reviewLink(Number(o.id)));
        await sendEmail({
          to, name: o.customer_name || undefined, subject: m.subject, text: m.text, fromName: shopName(o.shop_label, o.shop_domain),
          footer: `${UNSUB_LINE[m.lang] || UNSUB_LINE.bg} ${unsubLink(to)}`, pixel: openPixel(key), card: m.card,
        });
        await mark(true, null);
        invited.add(to.toLowerCase());
        await addEvent(Number(o.id), "email", `Имейл „Покана за отзив“ до ${to}`, { auto: "mail_review" }, null, "OrderDesk");
        out.review++;
      } catch (e: any) {
        if (!final(e)) return stop(e);
        await mark(false, String(e?.message || e).slice(0, 300));
        out.failed++;
      }
    }
  }
  return out;
}

// Rows that only say "nothing to send it with / not to this one" – not failures of the mail service.
const SKIPPED = ["невалиден имейл", "отписан", "вече поканен за друга поръчка"];

/** The numbers of each letter for the last `days` days; for the invitation – also the reviews it brought. */
export async function mailStats(days = 30) {
  const d = Math.max(1, Math.min(90, Math.round(days)));
  const rows = await q<any>(
    `SELECT m.kind,
            count(*) FILTER (WHERE m.ok)::int AS sent,
            count(*) FILTER (WHERE m.ok AND m.open_key IS NOT NULL)::int AS tracked,
            count(*) FILTER (WHERE m.ok AND m.opened_at IS NOT NULL)::int AS opened,
            count(*) FILTER (WHERE NOT m.ok AND coalesce(m.error, '') <> ALL($2))::int AS failed,
            count(r.id) FILTER (WHERE m.ok)::int AS answered,
            avg(r.rating) FILTER (WHERE m.ok)::float AS avg
       FROM order_mails m JOIN orders o ON o.id = m.order_id
       LEFT JOIN order_reviews r ON r.order_id = m.order_id AND r.answered_at IS NOT NULL AND m.kind = 'review'
      WHERE ${inCompany("o.shop")} AND m.at > now() - make_interval(days => $1)
      GROUP BY m.kind`,
    [d, SKIPPED],
  );
  const of = (kind: string) => rows.find((r) => r.kind === kind) || {};
  const base = (r: any) => ({ sent: r.sent || 0, tracked: r.tracked || 0, opened: r.opened || 0, failed: r.failed || 0 });
  const rv = of("review");
  return { days: d, shipped: base(of("shipped")), review: { ...base(rv), answered: rv.answered || 0, avg: rv.avg == null ? null : Math.round(rv.avg * 10) / 10 } };
}
