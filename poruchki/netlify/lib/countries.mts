// The countries the shops sell in: one list for the whole platform (the flag in Поръчки, the language of the
// reminders and the site chat, the currency of a new shop, the VAT in Лаборатория…).
// The same list for the pages is public/assets/countries.js – keep the two the same.
// From 04.12.2026: BeeVenom also in Czechia, Croatia, Poland, Romania and Greece (all through BigArena).

export type Market = {
  name: string; // in Bulgarian
  lang: string; // the customers' language (ISO 639-1)
  langName: string; // the language in Bulgarian
  currency: string; // what the shop sells in by default
  vat: number; // standard VAT, %
  vatBook: number; // VAT on printed books, %
  dial: string; // phone country code
  church: "orthodox" | "catholic"; // which Easter
};

export const MARKETS: Record<string, Market> = {
  BG: { name: "България", lang: "bg", langName: "български", currency: "EUR", vat: 20, vatBook: 9, dial: "359", church: "orthodox" },
  SK: { name: "Словакия", lang: "sk", langName: "словашки", currency: "EUR", vat: 23, vatBook: 5, dial: "421", church: "catholic" },
  SI: { name: "Словения", lang: "sl", langName: "словенски", currency: "EUR", vat: 22, vatBook: 5, dial: "386", church: "catholic" },
  HU: { name: "Унгария", lang: "hu", langName: "унгарски", currency: "HUF", vat: 27, vatBook: 5, dial: "36", church: "catholic" },
  CZ: { name: "Чехия", lang: "cs", langName: "чешки", currency: "CZK", vat: 21, vatBook: 0, dial: "420", church: "catholic" },
  PL: { name: "Полша", lang: "pl", langName: "полски", currency: "PLN", vat: 23, vatBook: 5, dial: "48", church: "catholic" },
  RO: { name: "Румъния", lang: "ro", langName: "румънски", currency: "RON", vat: 21, vatBook: 11, dial: "40", church: "orthodox" },
  GR: { name: "Гърция", lang: "el", langName: "гръцки", currency: "EUR", vat: 24, vatBook: 6, dial: "30", church: "orthodox" },
  HR: { name: "Хърватия", lang: "hr", langName: "хърватски", currency: "EUR", vat: 25, vatBook: 5, dial: "385", church: "catholic" },
};
/** The markets abroad, in the order they are shown. */
export const ABROAD_CODES = ["SK", "SI", "HU", "CZ", "PL", "RO", "GR", "HR"];

/** Language → its name in Bulgarian (also English for the ads). */
export const LANG_NAMES: Record<string, string> = Object.fromEntries([...Object.values(MARKETS).map((m) => [m.lang, m.langName]), ["en", "английски"]]);
export const LANG_EN: Record<string, string> = {
  bg: "Bulgarian, Cyrillic letters", sk: "Slovak", sl: "Slovenian", hu: "Hungarian", cs: "Czech", pl: "Polish", ro: "Romanian", el: "Greek, Greek letters", hr: "Croatian", en: "English",
};
/** Language → the country it is spoken in (for the Meta Ad Library). */
export const LANG_COUNTRY: Record<string, string> = { ...Object.fromEntries(Object.entries(MARKETS).map(([cc, m]) => [m.lang, cc])), en: "GB" };

// The marks a shop's market is written with: „BeeVenom CZ“, „Vcelijed SK“, beevenom-cz.convertbuilder.com,
// …something.ro. „SL“ and „EL“ are the languages of Slovenia and Greece.
const CODE: Record<string, string> = { bg: "BG", sk: "SK", si: "SI", sl: "SI", hu: "HU", cz: "CZ", cs: "CZ", pl: "PL", ro: "RO", gr: "GR", el: "GR", hr: "HR" };
const CODES = "BG|SK|SI|SL|HU|CZ|PL|RO|GR|EL|HR";
const LABEL = new RegExp(`(?:^|[\\s(\\-_/])(${CODES})(?=$|[\\s)\\-_/])`, "i");
const CURRENCY_CC: Record<string, string> = { HUF: "HU", CZK: "CZ", PLN: "PL", RON: "RO" };
/** The country written out in the name („BeeVenom Чехия“, „Vcelijed Slovensko“). Slovak before Slovenian. */
const NAMES: [RegExp, string][] = [
  [/словаки|slovak|slovensk/i, "SK"], [/словени|sloven(?!sk)/i, "SI"], [/унгари|hungar|magyar/i, "HU"], [/чехи|czech|česk|cesk/i, "CZ"],
  [/полша|polsk|poland/i, "PL"], [/румъни|romania|românia/i, "RO"], [/гърци|greece|ελλ|hellas/i, "GR"], [/хървати|croatia|hrvat/i, "HR"], [/българи|bulgaria/i, "BG"],
];
/** Shops whose id says it (the first ones were named after the market). */
const ID_CC: Record<string, string> = { vcelijed: "SK" };

/** The country of a shop from its name, address, id or currency; "" when nothing says it. */
export function shopCountry(s: { id?: string; label?: string; domain?: string; currency?: string } | null | undefined): string {
  if (!s) return "";
  const word = LABEL.exec(String(s.label || ""));
  if (word) return CODE[word[1].toLowerCase()];
  const named = NAMES.find(([re]) => re.test(String(s.label || "")));
  if (named) return named[1];
  const dom = String(s.domain || "").trim().toLowerCase().replace(/^https?:\/\//, "").replace(/[/?#:].*$/, "");
  const tld = /\.([a-z]{2})$/.exec(dom)?.[1];
  if (tld && CODE[tld] && tld !== "el" && tld !== "sl" && tld !== "cs") return CODE[tld];
  // beevenom-cz.convertbuilder.com, beevenom-sl.convertbuilder.com
  const sub = /^[a-z0-9]+(?:-[a-z0-9]+)*-([a-z]{2})\./.exec(dom)?.[1];
  if (sub && CODE[sub]) return CODE[sub];
  const id = String(s.id || "").toLowerCase();
  if (CODE[id]) return CODE[id];
  if (ID_CC[id]) return ID_CC[id];
  // An id made from such an address: beevenomcz, beevenompl…
  const idEnd = /^beevenom-?([a-z]{2})$/.exec(id)?.[1];
  if (idEnd && CODE[idEnd]) return CODE[idEnd];
  return CURRENCY_CC[String(s.currency || "").toUpperCase()] || "";
}

/** The language of a shop's customers: its country's, Bulgarian when nothing says otherwise. */
export function shopLangOf(s: Parameters<typeof shopCountry>[0]): string {
  return MARKETS[shopCountry(s)]?.lang || "bg";
}

/** The market of a shop name/address, for a new shop: region and currency to suggest. */
export function marketDefaults(s: Parameters<typeof shopCountry>[0]): { country: string; region: "bg" | "abroad"; currency: string } | null {
  const cc = shopCountry(s);
  if (!cc) return null;
  return { country: cc, region: cc === "BG" ? "bg" : "abroad", currency: MARKETS[cc].currency };
}

/** The labels that end a shop name and only say the market („BeeVenom CZ“ → „BeeVenom“). */
export const MARKET_SUFFIX = new RegExp(`\\s+(${CODES})$`, "i");

/** The language of an ad set by its page (beevenom-cz… → cs) or name („CZ – гел“), else the account's. */
export function adsetLang(accountLang: string, parts: { link?: string | null; name?: string | null; campaign?: string | null }) {
  let host = "";
  try {
    host = parts.link ? new URL(parts.link).hostname : "";
  } catch {
    host = "";
  }
  const cc = (host && shopCountry({ domain: host })) || shopCountry({ label: parts.name || "" }) || shopCountry({ label: parts.campaign || "" });
  return (cc && MARKETS[cc]?.lang) || accountLang;
}
