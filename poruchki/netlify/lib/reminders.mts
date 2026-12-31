// Reminders to unfinished orders: the cart stream (Поток от колички), SMS and e-mail by hand,
// and the automatic ones (step 1 soon after leaving, step 2 the next day, step 3 as the last word), each at most once –
// with the numbers of every step: sent, e-mails opened, orders that followed (the model of velik.ai).
import { createHmac, randomBytes } from "node:crypto";
import { getSetting, one, q, setSetting } from "./db.mts";
import { emailSettings, sendEmail } from "./email.mts";
import { getRates, rateFor } from "./fx.mts";
import { env, HttpError } from "./http.mts";
import { MATCH, ORDERED } from "./leads.mts";
import { cardLabels } from "./mail-card.mts";
import { gsmSafe, sendSms, shopName, smsSettings, toLatin } from "./sms.mts";
import { cKey, companyId, inCompany } from "./tenant.mts";
import { shopLangOf } from "./countries.mts";

const fail = (m: string) => new HttpError(400, "remind", m);
export const WINDOW_H = 72; // a cart older than this is gone

export type Lang = "bg" | "sk" | "sl" | "hu" | "cs" | "pl" | "ro" | "el" | "hr";
export type ForeignLang = Exclude<Lang, "bg">;
// lastSubject / lastText – the e-mail of the third reminder: it says it is the last one instead of repeating the first.
export type Texts = { sms: string; emailSubject: string; emailText: string; lastSubject: string; lastText: string };
export type Step = "manual" | "auto1" | "auto2" | "auto3";
export type ReminderSettings = {
  auto: boolean;
  step1: { after: number; sms: boolean; email: boolean }; // minutes after they left the form
  step2: { on: boolean; after: number; sms: boolean; email: boolean }; // hours after they left the form
  step3: { on: boolean; after: number; sms: boolean; email: boolean }; // hours; the last reminder, off until switched on
  // The Bulgarian texts (the shops in Bulgaria); the shops abroad get theirs from `langs`.
  sms: string;
  emailSubject: string;
  emailText: string;
  lastSubject: string;
  lastText: string;
  langs: Record<ForeignLang, Texts>;
  // Per shop: may it get the SMS / the e-mail? A shop that is not here gets both.
  shops: Record<string, { sms: boolean; email: boolean }>;
};
export const LANGS: Lang[] = ["bg", "sk", "sl", "hu", "cs", "pl", "ro", "el", "hr"];
export const LANG_NAMES: Record<Lang, string> = {
  bg: "български", sk: "словашки", sl: "словенски", hu: "унгарски", cs: "чешки", pl: "полски", ro: "румънски", el: "гръцки", hr: "хърватски",
};
// Ready texts in the language of each shop abroad. Hungarian names often start with the family name,
// so the Hungarian texts greet without {име}.
export const LANG_TEXTS: Record<ForeignLang, Texts> = {
  sk: {
    sms: "Dobrý deň, {име}! Vaša objednávka v {магазин} nie je dokončená. Dokončiť ju môžete tu: {линк}",
    emailSubject: "{име}, vaša objednávka v {магазин} nie je dokončená",
    emailText:
      "Dobrý deň, {име}!\n\nVšimli sme si, že ste nedokončili objednávku v {магазин}:\n{количка}\nSpolu: {сума}\n\nDokončiť ju môžete tu: {линк}\n\nAk máte otázku, stačí odpovedať na tento e-mail.",
    lastSubject: "{име}, váš košík v {магазин} na vás stále čaká",
    lastText:
      "Dobrý deň, {име}!\n\nToto je naša posledná pripomienka: vaša objednávka v {магазин} ešte nie je dokončená:\n{количка}\nSpolu: {сума}\n\nAk o ňu máte stále záujem, dokončíte ju tu: {линк}\n\nAk máte otázku, stačí odpovedať na tento e-mail.",
  },
  sl: {
    sms: "Pozdravljeni, {име}! Vaše naročilo v {магазин} ni dokončano. Dokončate ga lahko tukaj: {линк}",
    emailSubject: "{име}, vaše naročilo v {магазин} ni dokončano",
    emailText:
      "Pozdravljeni, {име}!\n\nOpazili smo, da niste dokončali naročila v {магазин}:\n{количка}\nSkupaj: {сума}\n\nNaročilo lahko dokončate tukaj: {линк}\n\nČe imate vprašanje, preprosto odgovorite na to sporočilo.",
    lastSubject: "{име}, vaša košarica v {магазин} vas še čaka",
    lastText:
      "Pozdravljeni, {име}!\n\nTo je naš zadnji opomnik: vaše naročilo v {магазин} še ni dokončano:\n{количка}\nSkupaj: {сума}\n\nČe ga še želite, ga lahko dokončate tukaj: {линк}\n\nČe imate vprašanje, preprosto odgovorite na to sporočilo.",
  },
  hu: {
    sms: "Jó napot! A(z) {магазин} oldalon megkezdett rendelése nem fejeződött be. Itt befejezheti: {линк}",
    emailSubject: "Befejezetlen rendelés – {магазин}",
    emailText:
      "Jó napot!\n\nÉszrevettük, hogy a(z) {магазин} oldalon megkezdett rendelése nem fejeződött be:\n{количка}\nÖsszesen: {сума}\n\nItt befejezheti: {линк}\n\nHa kérdése van, egyszerűen válaszoljon erre az e-mailre.",
    lastSubject: "Utolsó emlékeztető – {магазин}",
    lastText:
      "Jó napot!\n\nEz az utolsó emlékeztetőnk: a(z) {магазин} oldalon megkezdett rendelése még nincs befejezve:\n{количка}\nÖsszesen: {сума}\n\nHa még szeretné, itt befejezheti: {линк}\n\nHa kérdése van, egyszerűen válaszoljon erre az e-mailre.",
  },
  // From 04.12.2026: Czechia, Poland, Romania, Greece, Croatia.
  cs: {
    sms: "Dobrý den, {име}! Vaše objednávka v obchodě {магазин} není dokončená. Dokončit ji můžete zde: {линк}",
    emailSubject: "{име}, vaše objednávka v obchodě {магазин} není dokončená",
    emailText:
      "Dobrý den, {име}!\n\nVšimli jsme si, že jste nedokončili objednávku v obchodě {магазин}:\n{количка}\nCelkem: {сума}\n\nDokončit ji můžete zde: {линк}\n\nPokud máte dotaz, stačí odpovědět na tento e-mail.",
    lastSubject: "{име}, váš košík v obchodě {магазин} na vás stále čeká",
    lastText:
      "Dobrý den, {име}!\n\nToto je naše poslední připomínka: vaše objednávka v obchodě {магазин} ještě není dokončená:\n{количка}\nCelkem: {сума}\n\nPokud o ni stále máte zájem, dokončíte ji zde: {линк}\n\nPokud máte dotaz, stačí odpovědět na tento e-mail.",
  },
  pl: {
    sms: "Dzień dobry, {име}! Zamówienie w sklepie {магазин} nie zostało dokończone. Można je dokończyć tutaj: {линк}",
    emailSubject: "{име}, zamówienie w sklepie {магазин} nie zostało dokończone",
    emailText:
      "Dzień dobry, {име}!\n\nZauważyliśmy, że zamówienie w sklepie {магазин} nie zostało dokończone:\n{количка}\nRazem: {сума}\n\nMożna je dokończyć tutaj: {линк}\n\nW razie pytań wystarczy odpowiedzieć na tę wiadomość.",
    lastSubject: "{име}, koszyk w sklepie {магазин} nadal czeka",
    lastText:
      "Dzień dobry, {име}!\n\nTo nasze ostatnie przypomnienie: zamówienie w sklepie {магазин} nadal nie zostało dokończone:\n{количка}\nRazem: {сума}\n\nJeśli nadal chcesz je złożyć, można je dokończyć tutaj: {линк}\n\nW razie pytań wystarczy odpowiedzieć na tę wiadomość.",
  },
  ro: {
    sms: "Bună ziua, {име}! Comanda dumneavoastră din magazinul {магазин} nu este finalizată. O puteți finaliza aici: {линк}",
    emailSubject: "{име}, comanda dumneavoastră din magazinul {магазин} nu este finalizată",
    emailText:
      "Bună ziua, {име}!\n\nAm observat că nu ați finalizat comanda din magazinul {магазин}:\n{количка}\nTotal: {сума}\n\nO puteți finaliza aici: {линк}\n\nDacă aveți întrebări, răspundeți simplu la acest e-mail.",
    lastSubject: "{име}, coșul dumneavoastră din magazinul {магазин} vă așteaptă încă",
    lastText:
      "Bună ziua, {име}!\n\nAcesta este ultimul nostru memento: comanda dumneavoastră din magazinul {магазин} nu este încă finalizată:\n{количка}\nTotal: {сума}\n\nDacă o mai doriți, o puteți finaliza aici: {линк}\n\nDacă aveți întrebări, răspundeți simplu la acest e-mail.",
  },
  el: {
    sms: "Γεια σας, {име}! Η παραγγελία σας στο κατάστημα {магазин} δεν ολοκληρώθηκε. Μπορείτε να την ολοκληρώσετε εδώ: {линк}",
    emailSubject: "{име}, η παραγγελία σας στο κατάστημα {магазин} δεν ολοκληρώθηκε",
    emailText:
      "Γεια σας, {име}!\n\nΠαρατηρήσαμε ότι δεν ολοκληρώσατε την παραγγελία σας στο κατάστημα {магазин}:\n{количка}\nΣύνολο: {сума}\n\nΜπορείτε να την ολοκληρώσετε εδώ: {линк}\n\nΑν έχετε κάποια ερώτηση, απλώς απαντήστε σε αυτό το e-mail.",
    lastSubject: "{име}, το καλάθι σας στο κατάστημα {магазин} σας περιμένει ακόμα",
    lastText:
      "Γεια σας, {име}!\n\nΑυτή είναι η τελευταία μας υπενθύμιση: η παραγγελία σας στο κατάστημα {магазин} δεν έχει ολοκληρωθεί ακόμα:\n{количка}\nΣύνολο: {сума}\n\nΑν τη θέλετε ακόμα, μπορείτε να την ολοκληρώσετε εδώ: {линк}\n\nΑν έχετε κάποια ερώτηση, απλώς απαντήστε σε αυτό το e-mail.",
  },
  hr: {
    sms: "Dobar dan, {име}! Vaša narudžba u trgovini {магазин} nije dovršena. Možete je dovršiti ovdje: {линк}",
    emailSubject: "{име}, vaša narudžba u trgovini {магазин} nije dovršena",
    emailText:
      "Dobar dan, {име}!\n\nPrimijetili smo da niste dovršili narudžbu u trgovini {магазин}:\n{количка}\nUkupno: {сума}\n\nNarudžbu možete dovršiti ovdje: {линк}\n\nAko imate pitanje, samo odgovorite na ovaj e-mail.",
    lastSubject: "{име}, vaša košarica u trgovini {магазин} još vas čeka",
    lastText:
      "Dobar dan, {име}!\n\nOvo je naš zadnji podsjetnik: vaša narudžba u trgovini {магазин} još nije dovršena:\n{количка}\nUkupno: {сума}\n\nAko je još želite, možete je dovršiti ovdje: {линк}\n\nAko imate pitanje, samo odgovorite na ovaj e-mail.",
  },
};
/** The opt-out line under every reminder e-mail, in the customer's language. */
export const UNSUB_LINE: Record<Lang, string> = {
  bg: "Не искате напомняния? Отпишете се:",
  sk: "Nechcete dostávať pripomienky? Odhláste sa:",
  sl: "Ne želite opomnikov? Odjavite se:",
  hu: "Nem kér több emlékeztetőt? Itt leiratkozhat:",
  cs: "Nechcete dostávat připomínky? Odhlaste se:",
  pl: "Nie chcesz otrzymywać przypomnień? Wypisz się:",
  ro: "Nu mai doriți mementouri? Dezabonați-vă:",
  el: "Δεν θέλετε υπενθυμίσεις; Διαγραφείτε εδώ:",
  hr: "Ne želite podsjetnike? Odjavite se:",
};

/** The language of a shop's customers: by its market in the name („Vcelijed SK“, „BeeVenom CZ“), its address
 *  (….hu, beevenom-pl.convertbuilder.com), its id or its currency (countries.mts); otherwise Bulgarian. */
export function shopLang(s: { id?: string; label?: string; domain?: string; currency?: string }): Lang {
  const l = shopLangOf(s);
  return (LANGS as string[]).includes(l) ? (l as Lang) : "bg";
}
export const textsFor = (cfg: ReminderSettings, lang: Lang): Texts =>
  lang === "bg" ? { sms: cfg.sms, emailSubject: cfg.emailSubject, emailText: cfg.emailText, lastSubject: cfg.lastSubject, lastText: cfg.lastText } : cfg.langs[lang];
export const shopAllows = (cfg: ReminderSettings, shop: string, ch: "sms" | "email") => cfg.shops[shop]?.[ch] ?? true;

export const DEFAULT_REMINDERS: ReminderSettings = {
  auto: false,
  step1: { after: 30, sms: true, email: true },
  step2: { on: true, after: 24, sms: false, email: true },
  step3: { on: false, after: 48, sms: false, email: true },
  sms: "Здравейте, {име}! Поръчката Ви в {магазин} не е завършена. Може да я завършите тук: {линк}",
  emailSubject: "{име}, поръчката Ви в {магазин} не е завършена",
  emailText:
    "Здравейте, {име}!\n\nВидяхме, че не завършихте поръчката си в {магазин}:\n{количка}\nОбщо: {сума}\n\nМожете да я завършите тук: {линк}\n\nАко имате въпрос, просто отговорете на този имейл.",
  lastSubject: "{име}, количката Ви в {магазин} още Ви чака",
  lastText:
    "Здравейте, {име}!\n\nТова е последното ни напомняне: поръчката Ви в {магазин} още не е завършена:\n{количка}\nОбщо: {сума}\n\nАко още я искате, завършете я тук: {линк}\n\nАко имате въпрос, просто отговорете на този имейл.",
  langs: LANG_TEXTS,
  shops: {},
};

export async function reminderSettings(): Promise<ReminderSettings> {
  const s: any = (await getSetting(cKey("cart_reminders"))) || {};
  const langs = Object.fromEntries(
    (Object.keys(LANG_TEXTS) as ForeignLang[]).map((k) => [k, { ...LANG_TEXTS[k], ...(s.langs?.[k] || {}) }]),
  ) as Record<ForeignLang, Texts>;
  return {
    ...DEFAULT_REMINDERS,
    ...s,
    step1: { ...DEFAULT_REMINDERS.step1, ...s.step1 },
    step2: { ...DEFAULT_REMINDERS.step2, ...s.step2 },
    step3: { ...DEFAULT_REMINDERS.step3, ...s.step3 },
    langs,
    shops: s.shops && typeof s.shops === "object" ? s.shops : {},
  };
}

/** The company's active shops with the language their reminders go in. */
export async function reminderShops() {
  const rows = await q<any>(`SELECT id, label, domain, currency FROM shops WHERE ${inCompany("id")} AND active ORDER BY position, label`);
  return rows.map((r) => ({ id: r.id, label: r.label, lang: shopLang(r) }));
}

export async function saveReminderSettings(input: any) {
  const cur = await reminderSettings();
  const int = (v: unknown, min: number, max: number, d: number) => (Number.isFinite(Number(v)) ? Math.max(min, Math.min(max, Math.round(Number(v)))) : d);
  const bool = (v: unknown, d: boolean) => (typeof v === "boolean" ? v : d);
  const text = (v: unknown, max: number, d: string) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : d);
  const next: ReminderSettings = {
    auto: bool(input?.auto, cur.auto),
    step1: {
      after: int(input?.step1?.after, 10, 24 * 60, cur.step1.after),
      sms: bool(input?.step1?.sms, cur.step1.sms),
      email: bool(input?.step1?.email, cur.step1.email),
    },
    step2: {
      on: bool(input?.step2?.on, cur.step2.on),
      after: int(input?.step2?.after, 2, WINDOW_H - 1, cur.step2.after),
      sms: bool(input?.step2?.sms, cur.step2.sms),
      email: bool(input?.step2?.email, cur.step2.email),
    },
    step3: {
      on: bool(input?.step3?.on, cur.step3.on),
      after: int(input?.step3?.after, 2, WINDOW_H - 1, cur.step3.after),
      sms: bool(input?.step3?.sms, cur.step3.sms),
      email: bool(input?.step3?.email, cur.step3.email),
    },
    sms: text(input?.sms, 600, cur.sms),
    emailSubject: text(input?.emailSubject, 200, cur.emailSubject),
    emailText: text(input?.emailText, 4000, cur.emailText),
    lastSubject: text(input?.lastSubject, 200, cur.lastSubject),
    lastText: text(input?.lastText, 4000, cur.lastText),
    langs: Object.fromEntries(
      (Object.keys(LANG_TEXTS) as ForeignLang[]).map((k) => {
        const i = input?.langs?.[k] || {};
        const c = cur.langs[k];
        return [k, { sms: text(i.sms, 600, c.sms), emailSubject: text(i.emailSubject, 200, c.emailSubject), emailText: text(i.emailText, 4000, c.emailText), lastSubject: text(i.lastSubject, 200, c.lastSubject), lastText: text(i.lastText, 4000, c.lastText) }];
      }),
    ) as Record<ForeignLang, Texts>,
    shops: { ...cur.shops },
  };
  if (input?.shops && typeof input.shops === "object")
    for (const [id, v] of Object.entries<any>(input.shops)) {
      if (!/^[A-Za-z0-9_-]{1,40}$/.test(id) || !v || typeof v !== "object") continue;
      next.shops[id] = { sms: bool(v.sms, cur.shops[id]?.sms ?? true), email: bool(v.email, cur.shops[id]?.email ?? true) };
    }
  if (next.step3.on && next.step2.on && next.step3.after <= next.step2.after) throw fail("Третото напомняне трябва да е по-късно от второто.");
  if (next.step3.on && next.step3.after * 60 <= next.step1.after) throw fail("Третото напомняне трябва да е по-късно от първото.");
  if (next.step3.on && !next.step3.sms && !next.step3.email) throw fail("Избери SMS или имейл за третото напомняне.");
  if (!next.lastText.includes("{линк}")) throw fail("Последното напомняне трябва да съдържа {линк}, за да може клиентът да завърши поръчката.");
  if (!next.sms.includes("{линк}")) throw fail("SMS-ът трябва да съдържа {линк}, за да може клиентът да завърши поръчката.");
  for (const k of Object.keys(LANG_TEXTS) as ForeignLang[])
    if (!next.langs[k].sms.includes("{линк}")) throw fail(`SMS-ът на ${LANG_NAMES[k]} трябва да съдържа {линк}.`);
  for (const k of Object.keys(LANG_TEXTS) as ForeignLang[])
    if (!next.langs[k].lastText.includes("{линк}")) throw fail(`Последното напомняне на ${LANG_NAMES[k]} трябва да съдържа {линк}.`);
  await setSetting(cKey("cart_reminders"), next);
  return next;
}

// ---- the cart's value in EUR (the shop shows "24,50 €" or "12 780 Ft") ----
// The shops often show the old (crossed-out) price before the real one: "€39.90 €27.90", "Ft32,990Ft10,990",
// "Ft40,640 12,660 Ft" – the real price is always the last one.
const CUR = "€|EUR|Ft|HUF|Kč|CZK|lei|RON|zł|PLN";
const NUM = "\\d{1,3}(?:[ .,]\\d{3})+(?:[.,]\\d{1,2})?|\\d+(?:[.,]\\d{1,2})?";
const PRICE_BEFORE = new RegExp(`(?<!\\p{L})(${CUR})\\s?(${NUM})\\s*$`, "iu"); // "€27.90", "Ft10,990"
const PRICE_AFTER = new RegExp(`(?<![\\d.,])(${NUM})\\s?(${CUR})\\s*$`, "iu"); // "27,90 €", "12 660 Ft"
const currencyOf = (sym: string) => {
  const s = sym.toLowerCase();
  return s === "ft" || s === "huf" ? "HUF" : s === "kč" || s === "czk" ? "CZK" : s === "lei" || s === "ron" ? "RON" : s === "zł" || s === "pln" ? "PLN" : "EUR";
};
/** "10,990" → 10990, "29,90" → 29.9, "1.234,56" → 1234.56, "12 660" → 12660 */
const toNumber = (s: string) => {
  const t = s.replace(/\s/g, "");
  const m = /^(.*)[.,](\d{1,2})$/.exec(t);
  const n = Number(m ? `${m[1].replace(/[.,]/g, "")}.${m[2]}` : t.replace(/[.,]/g, ""));
  return Number.isFinite(n) ? n : 0;
};

/** The prices at the end of a text ("Карти €39.90 €27.90" → rest "Карти", prices [39.9, 27.9]); at most `max`, all written the same way. */
export function trailingPrices(text: string, max = 2) {
  let rest = String(text || "").replace(/\s+/g, " ").trim();
  const prices: { amount: number; currency: string }[] = [];
  let style = "";
  while (prices.length < max) {
    const before = /\d$/.test(rest);
    const m = (before ? PRICE_BEFORE : PRICE_AFTER).exec(rest);
    // "Гел – ½ цена над 34,90 € €7.95": a price written the other way round is part of the name.
    if (!m || (style && style !== (before ? "b" : "a"))) break;
    style = before ? "b" : "a";
    const [num, sym] = before ? [m[2], m[1]] : [m[1], m[2]];
    prices.unshift({ amount: toNumber(num), currency: currencyOf(sym) });
    rest = rest.slice(0, m.index).trim();
  }
  return { rest, prices };
}

export function cartValue(total: string, rates: { rates: Record<string, number>; date: string | null }) {
  const t = String(total || "");
  const last = trailingPrices(t, 1).prices[0];
  const n = last ? last.amount : Number(t.replace(/[^\d,.]/g, "").replace(/[.,](?=\d{3}\b)/g, "").replace(",", "."));
  if (!Number.isFinite(n) || n <= 0) return { amount: 0, currency: "", eur: 0 };
  const currency = last ? last.currency : /huf|ft/i.test(t) ? "HUF" : /czk|kč/i.test(t) ? "CZK" : /ron|lei/i.test(t) ? "RON" : /pln|zł/i.test(t) ? "PLN" : "EUR";
  return { amount: n, currency, eur: Math.round((n / rateFor(currency, rates)) * 100) / 100 };
}

const first = (name: string) => String(name || "").trim().split(/\s+/)[0] || "";
/** {име} {магазин} {линк} {количка} {сума} for a cart. */
export function fillLead(text: string, l: any) {
  const values: Record<string, string> = {
    "{име}": first(l.name),
    "{магазин}": shopName(l.shop_label, l.shop_domain),
    "{линк}": l.shop_domain ? `https://${l.shop_domain}${l.page && l.page.startsWith("/") ? l.page : "/"}` : "",
    "{количка}": (l.cart || []).map((c: string) => `• ${c}`).join("\n"),
    "{сума}": String(l.total || ""),
    "{отписване}": String(l.unsub || ""),
  };
  return Object.entries(values)
    .reduce((t, [k, v]) => t.split(k).join(v), text)
    // Without a name: „Здравейте, !“ → „Здравейте!“, „Dobrý deň, !“ → „Dobrý deň!“, a subject „, vaša …“ → „Vaša …“.
    .replace(/^([^\n,!?]{1,30}), ([!?.])/, "$1$2")
    .replace(/^,\s*(\p{L})/u, (_m, c: string) => c.toUpperCase())
    .replace(/[ \t]+([,.!])/g, "$1")
    .trim();
}

// ---- opting out (the link in every e-mail) ----
const contactKey = (c: string) => (c.includes("@") ? c.trim().toLowerCase() : c.replace(/\D/g, "").slice(-9));
const sign = (company: number, contact: string) =>
  createHmac("sha256", env("SECRET_KEY") || "dev").update(`unsub:${company}:${contact}`).digest("base64url").slice(0, 22);
export function unsubLink(contact: string) {
  const k = contactKey(contact);
  const site = env("URL") || "https://mitko-poruchki.netlify.app";
  return `${site}/api/unsub?c=${companyId()}&k=${encodeURIComponent(k)}&s=${sign(companyId(), k)}`;
}
/** A short link for an SMS (every character costs): /u/<company>-<last 9 digits>-<8 signature characters>. */
export function shortUnsubLink(phone: string) {
  const k = contactKey(phone);
  const site = env("URL") || "https://mitko-poruchki.netlify.app";
  return `${site}/u/${companyId()}-${k}-${sign(companyId(), k).slice(0, 8)}`;
}
export async function optOut(company: number, contact: string, sig: string) {
  const k = contactKey(contact);
  // The full signature (e-mail links) or its first 8 characters (the short SMS link).
  if (!k || !sig || (sig !== sign(company, k) && !(sig.length === 8 && sign(company, k).startsWith(sig)))) return false;
  await q("INSERT INTO optouts (company_id, contact) VALUES ($1, $2) ON CONFLICT DO NOTHING", [company, k]);
  return true;
}
export async function optedOut(contact: string) {
  return Boolean(await one("SELECT 1 FROM optouts WHERE company_id = $1 AND contact = $2", [companyId(), contactKey(contact)]));
}

// ---- was the e-mail opened (a 1×1 picture in the letter; only the first moment is kept) ----
export const openPixel = (key: string) => `${env("URL") || "https://mitko-poruchki.netlify.app"}/e/${key}.gif`;
/** Public (the picture in the letter): the first opening is written down; a wrong key changes nothing. */
export async function markOpened(key: string) {
  if (!/^[A-Za-z0-9_-]{16}$/.test(key)) return;
  await q("UPDATE lead_messages SET opened_at = now() WHERE open_key = $1 AND opened_at IS NULL", [key]);
  // The same picture is in the letters to customers („Поръчката е изпратена“, the invitation to review).
  await q("UPDATE order_mails SET opened_at = now() WHERE open_key = $1 AND opened_at IS NULL", [key]);
}

async function loadLead(id: number) {
  const l = await one<any>(
    `SELECT l.*, s.label AS shop_label, s.domain AS shop_domain, s.currency AS shop_currency FROM leads l JOIN shops s ON s.id = l.shop
      WHERE l.id = $1 AND s.company_id = $2`,
    [id, companyId()],
  );
  if (!l) throw new HttpError(404, "not_found", "Няма такава незавършена поръчка.");
  return l;
}

/** One SMS or e-mail to the customer of a cart; written to its history either way. */
export async function remind(id: number, channel: "sms" | "email", input: { text?: string; subject?: string }, step: Step, userId: number | null) {
  const l = await loadLead(id);
  const cfg = await reminderSettings();
  // The texts in the language of the shop (Slovak for Vcelijed SK, Czech for BeeVenom CZ…).
  const lang = shopLang({ id: l.shop, label: l.shop_label, domain: l.shop_domain, currency: l.shop_currency });
  const t = textsFor(cfg, lang);
  const to = channel === "sms" ? l.phone : l.email;
  if (!to) throw fail(channel === "sms" ? "Няма телефон." : "Няма имейл – клиентът не го е написал.");
  if (await optedOut(to)) throw fail("Клиентът се е отписал от напомнянията.");
  if (channel === "sms") l.unsub = shortUnsubLink(to);
  // The third reminder is the last one, and its e-mail says so.
  const last = step === "auto3";
  let text = fillLead(typeof input.text === "string" && input.text.trim() ? input.text.trim() : channel === "sms" ? t.sms : last ? t.lastText : t.emailText, l);
  // An e-mail carries a 1×1 picture with this key: when it is loaded, the letter was opened.
  const openKey = channel === "email" ? randomBytes(12).toString("base64url") : null;
  try {
    if (channel === "sms") {
      if ((await smsSettings()).latin) text = toLatin(text);
      // Abroad: the letters with marks that are not in the SMS alphabet lose them (č → c, ő → o) –
      // one SMS holds 160 such letters instead of 70.
      if (lang !== "bg") text = gsmSafe(text);
      await sendSms(to, text);
    } else {
      const subject = fillLead(typeof input.subject === "string" && input.subject.trim() ? input.subject.trim() : last ? t.lastSubject : t.emailSubject, l);
      // As velik.ai's letters: the customer sees the shop as the sender and its name on the card; the link back is the button.
      const brand = shopName(l.shop_label, l.shop_domain);
      const back = l.shop_domain ? `https://${l.shop_domain}${l.page && l.page.startsWith("/") ? l.page : "/"}` : "";
      await sendEmail({
        to, name: l.name, subject, text, footer: `${UNSUB_LINE[lang] || UNSUB_LINE.bg} ${unsubLink(to)}`, pixel: openPixel(openKey!),
        ...(brand ? { fromName: brand } : {}),
        card: {
          brand: brand || "", lang, titleIfNone: subject,
          // The cart in the same grey box as an order: „Име · бр. · цена“ → the product, × N and its price; an older line stays as it is.
          ...(Array.isArray(l.cart) && l.cart.length
            ? {
                order: {
                  items: l.cart.slice(0, 12).map((c: unknown) => {
                    const p = String(c || "").split(" · ").map((x) => x.trim());
                    return p.length >= 3 ? { name: p[0], qty: Math.max(1, parseInt(p[1], 10) || 1), sum: p.slice(2).join(" · ") } : { name: String(c || "").trim() };
                  }),
                  ...(String(l.total || "").trim() ? { total: String(l.total).trim() } : {}),
                },
              }
            : {}),
          ...(back && text.includes(back) ? { button: { label: cardLabels(lang).cart, url: back } } : {}),
        },
      });
    }
    await q("INSERT INTO lead_messages (lead_id, channel, step, text, ok, user_id, open_key) VALUES ($1, $2, $3, $4, true, $5, $6)", [id, channel, step, text, userId, openKey]);
    return { ok: true, channel, text };
  } catch (e: any) {
    await q("INSERT INTO lead_messages (lead_id, channel, step, text, ok, error, user_id) VALUES ($1, $2, $3, $4, false, $5, $6)", [id, channel, step, text, String(e.message).slice(0, 300), userId]);
    throw e;
  }
}

/** The automatic reminders of the company (from the sync, every 30 minutes). Quiet at night. */
export async function runCartReminders(deadline: number) {
  const cfg = await reminderSettings();
  if (!cfg.auto) return { skipped: "off" };
  // Quiet hours in Sofia (REMINDER_HOURS, default 9-21).
  const [from, to] = (env("REMINDER_HOURS") || "9-21").split("-").map(Number);
  const hour = Number(new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Sofia", hour: "2-digit", hour12: false }).format(new Date())) % 24;
  if (hour < (from || 0) || hour >= (to || 24)) return { skipped: "night" };
  const sms = Boolean((await smsSettings()).token);
  const mail = (await emailSettings()).configured;
  const recovery=new Set((await getSetting<any>(cKey("recovery_live")))?.shops||[]);
  const sent = { auto1: 0, auto2: 0, auto3: 0, failed: 0 };
  const steps: ["auto1" | "auto2" | "auto3", string, { sms: boolean; email: boolean }][] = [["auto1", `${cfg.step1.after} minutes`, cfg.step1]];
  if (cfg.step2.on) steps.push(["auto2", `${cfg.step2.after} hours`, cfg.step2]);
  if (cfg.step3.on) steps.push(["auto3", `${cfg.step3.after} hours`, cfg.step3]);
  for (const [step, after, how] of steps) {
    const rows = await q<any>(
      `SELECT l.id, l.shop, l.phone, l.email FROM leads l ${MATCH}
        WHERE ${inCompany("l.shop")} AND l.status = 'open' AND NOT ${ORDERED}
          AND l.last_at < now() - $1::interval AND l.last_at > now() - interval '${WINDOW_H} hours'
          AND NOT EXISTS (SELECT 1 FROM email_recovery er WHERE er.lead_id=l.id)
          AND NOT EXISTS (SELECT 1 FROM lead_messages x WHERE x.lead_id = l.id AND x.step = $2)
        ORDER BY l.last_at DESC LIMIT 15`,
      [after, step],
    );
    for (const r of rows) {
      if (Date.now() > deadline) return sent;
      const channels: ("sms" | "email")[] = [];
      if (how.sms && sms && r.phone && shopAllows(cfg, r.shop, "sms")) channels.push("sms");
      if (how.email && mail && r.email && !recovery.has(r.shop) && shopAllows(cfg, r.shop, "email")) channels.push("email");
      if (!channels.length) {
        // Nothing to send it with: marked, so it is not looked at again.
        await q("INSERT INTO lead_messages (lead_id, channel, step, ok, error) VALUES ($1, 'sms', $2, false, 'няма как да се прати')", [r.id, step]);
        continue;
      }
      for (const ch of channels) {
        try {
          await remind(Number(r.id), ch, {}, step, null);
          sent[step]++;
        } catch {
          sent.failed++;
        }
      }
    }
  }
  return sent;
}

/** The cart stream: open carts of the last 72 hours with their value and reminders, and today's recovered ones. */
export async function cartStream(shop = "") {
  const rates = await getRates();
  const params: unknown[] = [];
  let shopSql = "";
  if (shop) {
    params.push(shop);
    shopSql = ` AND l.shop = $${params.length}`;
  }
  const rows = await q<any>(
    `SELECT l.id, l.shop, s.label AS shop_label, s.domain AS shop_domain, l.page, l.city, l.address, l.name, l.phone, l.email, l.total, l.cart, l.first_at, l.last_at, l.known,
            (SELECT count(*) FROM lead_messages x WHERE x.lead_id = l.id AND x.ok)::int AS reminders,
            (SELECT max(x.at) FROM lead_messages x WHERE x.lead_id = l.id AND x.ok) AS last_reminder
       FROM leads l JOIN shops s ON s.id = l.shop ${MATCH}
      WHERE ${inCompany("l.shop")} AND l.status = 'open' AND NOT ${ORDERED}
        AND l.last_at > now() - interval '${WINDOW_H} hours'${shopSql}
      ORDER BY l.last_at DESC LIMIT 400`,
    params,
  );
  const carts = rows.map((r: any) => ({ ...r, id: Number(r.id), value: cartValue(r.total, rates), hours: (Date.now() - Date.parse(r.last_at)) / 3600e3 }));
  // A phone and an email can match the same purchase. Count the order only once.
  const rec = await one<any>(
    `SELECT count(*)::int AS n, coalesce(sum(total_eur),0)::float AS sum,
            count(*) FILTER (WHERE reminded)::int AS after_reminder
       FROM (
         SELECT m.id, m.total_eur, bool_or(EXISTS (SELECT 1 FROM lead_messages x
           WHERE x.lead_id = l.id AND x.ok AND x.at < m.ordered_at)) AS reminded
         FROM leads l ${MATCH}
         WHERE ${inCompany("l.shop")} AND m.stage NOT IN ('canceled','duplicate','abandoned')
           AND (m.ordered_at AT TIME ZONE 'Europe/Sofia')::date = (now() AT TIME ZONE 'Europe/Sofia')::date${shopSql}
         GROUP BY m.id, m.total_eur
       ) converted`,
    params,
  );
  return { window: WINDOW_H, carts, recovered: { n: rec?.n || 0, sum: Math.round((rec?.sum || 0) * 100) / 100, afterReminder: rec?.after_reminder || 0 } };
}

/** What every reminder brings (the last `days` days; carts are kept 30): sent, e-mails opened, and the orders that
 *  followed – an order goes to the last reminder before it (up to 7 days back) and is counted once. */
export async function reminderStats(days = 30) {
  const d = Math.max(1, Math.min(30, Math.round(days)));
  const sent = await q<any>(
    `SELECT x.step,
            count(*) FILTER (WHERE x.ok)::int AS sent,
            count(*) FILTER (WHERE x.ok AND x.channel = 'sms')::int AS sms,
            count(*) FILTER (WHERE x.ok AND x.channel = 'email')::int AS email,
            count(*) FILTER (WHERE x.ok AND x.open_key IS NOT NULL)::int AS tracked,
            count(*) FILTER (WHERE x.ok AND x.opened_at IS NOT NULL)::int AS opened,
            count(*) FILTER (WHERE NOT x.ok AND x.error IS DISTINCT FROM 'няма как да се прати')::int AS failed
       FROM lead_messages x JOIN leads l ON l.id = x.lead_id
      WHERE ${inCompany("l.shop")} AND x.at > now() - make_interval(days => $1)
      GROUP BY x.step`,
    [d],
  );
  const orders = await q<any>(
    `SELECT step, count(*)::int AS orders, coalesce(sum(total_eur), 0)::float AS sum FROM (
       SELECT DISTINCT ON (m.id) m.id, m.total_eur, x.step
         FROM (SELECT DISTINCT lead_id FROM lead_messages WHERE ok AND at > now() - make_interval(days => $1)) r
         JOIN leads l ON l.id = r.lead_id ${MATCH}
         JOIN lead_messages x ON x.lead_id = l.id AND x.ok AND x.at < m.ordered_at AND x.at > m.ordered_at - interval '7 days'
        WHERE ${inCompany("l.shop")} AND m.stage NOT IN ('canceled', 'duplicate', 'abandoned')
        ORDER BY m.id, x.at DESC
     ) t GROUP BY step`,
    [d],
  );
  const steps = (["auto1", "auto2", "auto3", "manual"] as Step[]).map((step) => {
    const a = sent.find((r) => r.step === step) || {};
    const o = orders.find((r) => r.step === step) || {};
    return {
      step, sent: a.sent || 0, sms: a.sms || 0, email: a.email || 0, tracked: a.tracked || 0, opened: a.opened || 0, failed: a.failed || 0,
      orders: o.orders || 0, sum: Math.round((o.sum || 0) * 100) / 100,
    };
  });
  return { days: d, steps };
}
