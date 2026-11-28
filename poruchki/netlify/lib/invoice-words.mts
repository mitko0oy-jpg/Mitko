// Сума словом за фактурата: „Тридесет и две евро и четиридесет цента“ (както в шаблона на Митко),
// номер с 10 цифри и дата „13.11.2026“.

const UNITS = {
  m: ["", "един", "два", "три", "четири", "пет", "шест", "седем", "осем", "девет"],
  f: ["", "една", "две", "три", "четири", "пет", "шест", "седем", "осем", "девет"],
  n: ["", "едно", "две", "три", "четири", "пет", "шест", "седем", "осем", "девет"],
};
const TEENS = ["десет", "единадесет", "дванадесет", "тринадесет", "четиринадесет", "петнадесет", "шестнадесет", "седемнадесет", "осемнадесет", "деветнадесет"];
const TENS = ["", "", "двадесет", "тридесет", "четиридесет", "петдесет", "шестдесет", "седемдесет", "осемдесет", "деветдесет"];
const HUNDREDS = ["", "сто", "двеста", "триста", "четиристотин", "петстотин", "шестстотин", "седемстотин", "осемстотин", "деветстотин"];

type Gender = keyof typeof UNITS;

/** The words of 1–999: ["сто", "двадесет", "пет"] (without „и“). */
function parts(n: number, g: Gender): string[] {
  const out: string[] = [];
  const h = Math.floor(n / 100);
  const t = n % 100;
  if (h) out.push(HUNDREDS[h]);
  if (t >= 20) {
    out.push(TENS[Math.floor(t / 10)]);
    if (t % 10) out.push(UNITS[g][t % 10]);
  } else if (t >= 10) out.push(TEENS[t - 10]);
  else if (t) out.push(UNITS[g][t]);
  return out;
}

/** „и“ goes before the last word of a group: „сто двадесет и пет“, „двадесет и две“. */
const join = (p: string[]) => (p.length >= 2 ? [...p.slice(0, -1), "и", p[p.length - 1]] : p);

/** A whole number in words (up to 999 999 999), in the gender of the thing counted. */
export function numberWords(n: number, g: Gender = "n"): string {
  n = Math.floor(Math.abs(n));
  if (n === 0) return "нула";
  const mil = Math.floor(n / 1_000_000);
  const th = Math.floor((n % 1_000_000) / 1000);
  const rest = n % 1000;
  const words: string[] = [];
  if (mil) words.push(...(mil === 1 ? ["един", "милион"] : [...join(parts(mil, "m")), "милиона"]));
  if (th) words.push(...(th === 1 ? ["хиляда"] : [...join(parts(th, "f")), "хиляди"]));
  if (rest) {
    const p = parts(rest, g);
    // „хиляда и пет“, „две хиляди и сто“ – a lone last part after a bigger group gets „и“ too.
    words.push(...(p.length === 1 && (mil || th) ? ["и", p[0]] : join(p)));
  }
  return words.join(" ");
}

/** 32.4 → „Тридесет и две евро и четиридесет цента“. Negative sums (credit notes) say „минус“. */
export function amountWords(sum: number, currency = "EUR"): string {
  const cents = Math.round(Math.abs(sum) * 100);
  const whole = Math.floor(cents / 100);
  const c = cents % 100;
  const cur = currency === "EUR" ? "евро" : currency;
  let s = `${numberWords(whole, "n")} ${cur}`;
  if (c) s += c === 1 ? " и един цент" : ` и ${numberWords(c, "m")} цента`;
  if (sum < 0 && cents) s = `минус ${s}`;
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export const invoiceNo = (n: number | string) => String(n).padStart(10, "0");

/** "2026-11-13" → "13.11.2026". */
export const bgDate = (d: string) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(d || ""));
  return m ? `${m[3]}.${m[2]}.${m[1]}` : String(d || "");
};

/** 1234.5 → "1 234,50" (and the minus of a credit note). */
export function money(n: number, decimals = 2): string {
  const neg = n < 0;
  const [i, f] = Math.abs(n).toFixed(decimals).split(".");
  const int = i.replace(/\B(?=(\d{3})+(?!\d))/g, " ");
  return `${neg ? "−" : ""}${int}${f ? `,${f}` : ""}`;
}

/** A price with 2 decimals, or up to 4 when it is not whole cents (12,3333). */
export function price(n: number): string {
  const two = Math.round(n * 100) / 100;
  if (Math.abs(two - n) < 0.00005) return money(n, 2);
  return money(Math.round(n * 10000) / 10000, 4).replace(/0+$/, "");
}

export const qtyText = (q: number) => (Number.isInteger(q) ? String(q) : String(Math.round(q * 1000) / 1000).replace(".", ",")).replace("-", "−");
