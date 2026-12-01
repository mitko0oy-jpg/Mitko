// Ready-made sentences for the order-confirmation call (the model of the zdravets-voice test page,
// 1 Dec 2026): the server writes what the agent says about the order, the one extra offer and the
// final totals – with the amounts in words – and the agent says them as written. No arithmetic and
// no reading of figures is left to the AI. Pure helpers, no I/O.

const ONES = {
  m: ["", "един", "два", "три", "четири", "пет", "шест", "седем", "осем", "девет"],
  n: ["", "едно", "две", "три", "четири", "пет", "шест", "седем", "осем", "девет"],
  f: ["", "една", "две", "три", "четири", "пет", "шест", "седем", "осем", "девет"],
};
const TEENS = ["десет", "единадесет", "дванадесет", "тринадесет", "четиринадесет", "петнадесет", "шестнадесет", "седемнадесет", "осемнадесет", "деветнадесет"];
const TENS = ["", "", "двадесет", "тридесет", "четиридесет", "петдесет", "шестдесет", "седемдесет", "осемдесет", "деветдесет"];
const HUNDREDS = ["", "сто", "двеста", "триста", "четиристотин", "петстотин", "шестстотин", "седемстотин", "осемстотин", "деветстотин"];

/** 1..999 → its parts, e.g. 124 → ["сто", "двадесет", "четири"]. */
function parts999(n, gender) {
  const out = [];
  const h = Math.floor(n / 100);
  const r = n % 100;
  if (h) out.push(HUNDREDS[h]);
  if (r >= 10 && r < 20) out.push(TEENS[r - 10]);
  else {
    if (r >= 20) out.push(TENS[Math.floor(r / 10)]);
    if (r % 10) out.push(ONES[gender][r % 10]);
  }
  return out;
}

/** Bulgarian puts „и“ before the last part: „сто двадесет и четири“, „сто и пет“. */
const joinI = (p) => (p.length > 1 ? `${p.slice(0, -1).join(" ")} и ${p.at(-1)}` : p.join(""));

/**
 * A whole number in words, 0…999 999. gender: m (един, два – „два цента“),
 * n (едно, две – „две евро“), f (една, две).
 */
export function numberBG(value, gender = "m") {
  const n = Math.round(Number(value));
  if (!Number.isFinite(n) || n < 0 || n > 999_999) return "";
  if (n === 0) return "нула";
  const p = [];
  const th = Math.floor(n / 1000);
  if (th) p.push(th === 1 ? "хиляда" : `${joinI(parts999(th, "f"))} хиляди`);
  if (n % 1000) p.push(...parts999(n % 1000, gender));
  return joinI(p);
}

/** 24.4 → „двадесет и четири евро и четиридесет цента“; 15 → „петнадесет евро“; 0.5 → „петдесет цента“. */
export function moneyWordsBG(amount) {
  const cents = Math.round(Number(amount) * 100);
  if (!Number.isFinite(cents) || cents < 0) return "";
  const eur = Math.floor(cents / 100);
  const c = cents % 100;
  const eurText = `${numberBG(eur, "n")} евро`;
  const centText = c === 1 ? "един цент" : `${numberBG(c, "m")} цента`;
  if (!c) return eurText;
  return eur ? `${eurText} и ${centText}` : centText;
}

/** „Към гела“, „Към крема“ or „Към поръчката“ – what the extra offer goes with. */
function withWhat(itemsText) {
  const t = String(itemsText || "");
  if (/гел|gel/i.test(t)) return "Към гела";
  if (/крем|cream/i.test(t)) return "Към крема";
  return "Към поръчката";
}

/**
 * The sentences for one order (the record made in lib/engine.mjs).
 * Empty object when the record has no computed totals (an old record) – the agent then
 * follows its own script as before.
 * @param {{itemsText?: string, deliveryText?: string, upsell?: {kind: string, box: number, totalBase: number, totalOne: number, totalTwo: number|null, shipping: number}}} rec
 * @returns {{order_line?: string, upsell_line?: string, total_words?: string, total_with_one_box_words?: string, total_with_two_boxes_words?: string}}
 */
export function spokenVariables(rec) {
  const u = rec?.upsell;
  if (!u || !Number.isFinite(Number(u.totalBase)) || !rec.itemsText) return {};
  const total = moneyWordsBG(u.totalBase);
  const shipping = Number(u.shipping) || 0;
  const delivery = String(rec.deliveryText || "").trim();
  const where = !delivery
    ? "Всичко така ли е?"
    : /^до\s/i.test(delivery)
      ? `Пращаме я ${delivery} – така ли е?`
      : `Адресът за доставка е: ${delivery} – така ли е?`;
  // „с доставката“ only when the order has a delivery price; a missing price is never said to be free delivery.
  const order_line = `Обаждам се за поръчката Ви – ${rec.itemsText}, общо ${total}${shipping > 0 ? " с доставката" : ""}, плащате при получаване. ${where}`;
  const box = moneyWordsBG(u.box);
  const to = withWhat(rec.itemsText);
  const upsell_line =
    u.kind === "two_boxes_free"
      ? `${to} много хора взимат и билкови лепенки за стави и мускули – дванадесет в кутия, по ${box}. А ако са две кутии, доставката Ви става безплатна. Да Ви сложа ли?`
      : u.kind === "one_box"
        ? `${to} много хора взимат и кутия билкови лепенки за стави и мускули – дванадесет броя, за ${box}. Да Ви я сложа ли в пратката?`
        : "";
  return {
    order_line,
    upsell_line,
    total_words: total,
    total_with_one_box_words: u.kind === "none" ? "" : moneyWordsBG(u.totalOne),
    total_with_two_boxes_words: u.kind === "two_boxes_free" && u.totalTwo != null ? moneyWordsBG(u.totalTwo) : "",
  };
}

/**
 * The part added to the order-confirmation script on each call (lib/callback.mjs), with this
 * order's sentences written in. "" when the call has no ready-made sentences.
 * @param {Record<string, string>} v the call's dynamic variables
 */
export function orderLinesSection(v = {}) {
  if (!v.order_line) return "";
  const totals = [`  - без добавка: ${v.total_words}`];
  if (v.total_with_one_box_words) totals.push(`  - с една кутия лепенки: ${v.total_with_one_box_words}`);
  if (v.total_with_two_boxes_words) totals.push(`  - с две кутии и безплатна доставка: ${v.total_with_two_boxes_words}`);
  return [
    "# Готови изречения за тази поръчка",
    "",
    "Изреченията и сумите по-долу са написани от системата точно за тази поръчка, сумите – с думи. Те са над примерите в сценария: казваш ги точно така, дума по дума, без да ги преразказваш и без да сменяш числата.",
    "",
    `- Какво е поръчано (стъпка 3, след като знаеш, че говориш с клиента): „${v.order_line}“`,
    v.upsell_line
      ? `- Едното допълнително предложение (стъпка 6 – само след като клиентът е потвърдил, само веднъж; мостът преди него може да е твой): „${v.upsell_line}“`
      : "- Допълнително предложение няма – не предлагаш нищо.",
    "- Крайната сума (стъпка 7) – казваш само една от тези, според това какво е добавил клиентът:",
    ...totals,
    "- Ако клиентът поиска друг брой или друг продукт, не казваш нова сума – колега ще я потвърди и ще се обади.",
  ].join("\n");
}
