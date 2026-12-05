// The countries of the shops – the same list as netlify/lib/countries.mts (keep the two the same).
// From 04.12.2026 also Czechia, Poland, Romania, Greece and Croatia.

export const MARKETS = {
  BG: { name: "България", lang: "bg", currency: "EUR" },
  SK: { name: "Словакия", lang: "sk", currency: "EUR" },
  SI: { name: "Словения", lang: "sl", currency: "EUR" },
  HU: { name: "Унгария", lang: "hu", currency: "HUF" },
  CZ: { name: "Чехия", lang: "cs", currency: "CZK" },
  PL: { name: "Полша", lang: "pl", currency: "PLN" },
  RO: { name: "Румъния", lang: "ro", currency: "RON" },
  GR: { name: "Гърция", lang: "el", currency: "EUR" },
  HR: { name: "Хърватия", lang: "hr", currency: "EUR" },
};
/** Every country name the pages show (also the ones we do not sell in yet). */
export const COUNTRY_NAMES = {
  ...Object.fromEntries(Object.entries(MARKETS).map(([cc, m]) => [cc, m.name])),
  DE: "Германия", AT: "Австрия", RS: "Сърбия", MK: "Сев. Македония", TR: "Турция", IT: "Италия", ES: "Испания",
};
export const LANG_SHORT = { bg: "БГ", sk: "SK", sl: "SI", hu: "HU", cs: "CZ", pl: "PL", ro: "RO", el: "GR", hr: "HR" };

const CODE = { bg: "BG", sk: "SK", si: "SI", sl: "SI", hu: "HU", cz: "CZ", cs: "CZ", pl: "PL", ro: "RO", gr: "GR", el: "GR", hr: "HR" };
const LABEL = /(?:^|[\s(\-_/])(BG|SK|SI|SL|HU|CZ|PL|RO|GR|EL|HR)(?=$|[\s)\-_/])/i;
const CURRENCY_CC = { HUF: "HU", CZK: "CZ", PLN: "PL", RON: "RO" };
const ID_CC = { vcelijed: "SK" };
const NAMES = [
  [/словаки|slovak|slovensk/i, "SK"], [/словени|sloven(?!sk)/i, "SI"], [/унгари|hungar|magyar/i, "HU"], [/чехи|czech|česk|cesk/i, "CZ"],
  [/полша|polsk|poland/i, "PL"], [/румъни|romania|românia/i, "RO"], [/гърци|greece|ελλ|hellas/i, "GR"], [/хървати|croatia|hrvat/i, "HR"], [/българи|bulgaria/i, "BG"],
];


/** The country of a shop from its name, address, id or currency; "" when nothing says it. */
export function shopCountry(s) {
  if (!s) return "";
  const word = LABEL.exec(String(s.label || s.shop_label || ""));
  if (word) return CODE[word[1].toLowerCase()];
  const named = NAMES.find(([re]) => re.test(String(s.label || s.shop_label || "")));
  if (named) return named[1];
  const dom = String(s.domain || s.shop_domain || "").trim().toLowerCase().replace(/^https?:\/\//, "").replace(/[/?#:].*$/, "");
  const tld = /\.([a-z]{2})$/.exec(dom)?.[1];
  if (tld && CODE[tld] && !["el", "sl", "cs"].includes(tld)) return CODE[tld];
  const sub = /^[a-z0-9]+(?:-[a-z0-9]+)*-([a-z]{2})\./.exec(dom)?.[1];
  if (sub && CODE[sub]) return CODE[sub];
  const id = String(s.id || s.shop || "").toLowerCase();
  if (CODE[id]) return CODE[id];
  if (ID_CC[id]) return ID_CC[id];
  const idEnd = /^beevenom-?([a-z]{2})$/.exec(id)?.[1];
  if (idEnd && CODE[idEnd]) return CODE[idEnd];
  return CURRENCY_CC[String(s.currency || "").toUpperCase()] || "";
}

// The colours of the small flags (three stripes; the coats of arms are left out at this size).
const STRIPES = {
  BG: ["h", "#fff", "#00966e", "#d62612"],
  HU: ["h", "#ce2939", "#fff", "#477050"],
  SK: ["h", "#fff", "#0b4ea2", "#ee1c25"],
  SI: ["h", "#fff", "#005da4", "#ed1c24"],
  RO: ["v", "#002b7f", "#fcd116", "#ce1126"],
  HR: ["h", "#ff0000", "#fff", "#171796"],
};

/** A small flag as SVG (viewBox 30 × 20); an unknown country – its code in a grey box. */
export function flagSvg(cc, cls = "dflag") {
  const name = COUNTRY_NAMES[cc] || cc || "?";
  const open = `<svg class="${cls}" viewBox="0 0 30 20" role="img" aria-label="${name}"><title>${name}</title>`;
  const st = STRIPES[cc];
  if (st) {
    const [dir, a, b, c] = st;
    const body =
      dir === "v"
        ? `<rect width="10" height="20" fill="${a}"/><rect x="10" width="10" height="20" fill="${b}"/><rect x="20" width="10" height="20" fill="${c}"/>`
        : `<rect width="30" height="7" fill="${a}"/><rect y="6.67" width="30" height="7" fill="${b}"/><rect y="13.33" width="30" height="6.67" fill="${c}"/>`;
    // Croatia: the red-and-white chequy shield in the middle.
    const hr =
      cc === "HR"
        ? `<rect x="12" y="5" width="6" height="7.5" fill="#fff" stroke="#171796" stroke-width=".5"/><path d="M12 5h1.5v1.5H12zM15 5h1.5v1.5H15zM13.5 6.5H15V8h-1.5zM16.5 6.5H18V8h-1.5zM12 8h1.5v1.5H12zM15 8h1.5v1.5H15zM13.5 9.5H15V11h-1.5zM16.5 9.5H18V11h-1.5zM12 11h1.5v1.5H12zM15 11h1.5v1.5H15z" fill="#ff0000"/>`
        : "";
    return `${open}${body}${hr}</svg>`;
  }
  if (cc === "CZ")
    return `${open}<rect width="30" height="10" fill="#fff"/><rect y="10" width="30" height="10" fill="#d7141a"/><path d="M0 0 15 10 0 20Z" fill="#11457e"/></svg>`;
  if (cc === "PL") return `${open}<rect width="30" height="10" fill="#fff"/><rect y="10" width="30" height="10" fill="#dc143c"/><rect width="30" height="20" fill="none" stroke="#ccc" stroke-width=".6"/></svg>`;
  if (cc === "GR") {
    const stripes = Array.from({ length: 9 }, (_, i) => `<rect y="${(i * 20) / 9}" width="30" height="${20 / 9 + 0.05}" fill="${i % 2 ? "#fff" : "#0d5eaf"}"/>`).join("");
    return `${open}${stripes}<rect width="${(20 / 9) * 5}" height="${(20 / 9) * 5}" fill="#0d5eaf"/><path d="M${(20 / 9) * 2} 0h${20 / 9}v${(20 / 9) * 5}h-${20 / 9}zM0 ${(20 / 9) * 2}h${(20 / 9) * 5}v${20 / 9}H0z" fill="#fff"/></svg>`;
  }
  return `<span class="${cls} code" title="${name}">${cc || "?"}</span>`;
}
