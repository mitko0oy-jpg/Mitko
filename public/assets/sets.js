// More than three decks in one order, in any mix (20.12.2026; before that only with all three kinds).
// Up to three decks the price goes by their number (store-config.js LADDER). Past three: every whole set
// (one deck of each kind: literature, language, math) costs the trio price, and with no whole set the first
// three decks cost it; every other deck costs EXTRA_DECK.price. One order holds up to CART_MAX decks.
// The cart (store.js), the picker (bundle.js) and the cart checkout (store-kasa.js) all go by this file,
// so the price a parent sees and the order the checkout makes are the same thing.
// No page and no absolute imports here: test/sets.test.mjs runs it in node.
import { DECK_KEYS, CART_MAX, EXTRA_DECK, MAX_DECKS, comboKey } from "./store-config.js";

const PER_SET = DECK_KEYS.length;
export const MAX_SETS = Math.floor(CART_MAX / PER_SET);
const none = () => Object.fromEntries(DECK_KEYS.map((k) => [k, 0]));

export const decksIn = (c) => DECK_KEYS.reduce((s, k) => s + (c[k] || 0), 0);
// the whole sets in a cart: {lit: 3, ezik: 3, mat: 2} holds two
export const setsOf = (c) => Math.min(...DECK_KEYS.map((k) => c[k] || 0));
// the decks left over after the whole sets, per kind
export const extrasOf = (c) => {
  const s = setsOf(c);
  return Object.fromEntries(DECK_KEYS.map((k) => [k, (c[k] || 0) - s]));
};

// every package of up to MAX_DECKS decks (the products in the store) and the decks in it
const PKG = {};
(function walk(c, i) {
  if (i === DECK_KEYS.length) {
    const key = comboKey(c);
    if (key) PKG[key] = c;
    return;
  }
  for (let q = 0; decksIn(c) + q <= MAX_DECKS; q++) walk({ ...c, [DECK_KEYS[i]]: q }, i + 1);
})(none(), 0);

// The package an order starts from. Up to three decks: the package of that mix. Past three: the trio with
// all three kinds; else the three-deck package inside the cart – three of the one kind ("lit-3"), or two of
// the kind there is more of and one of the other ("lit2-mat"; a tie goes by the order of DECK_KEYS).
export function baseOf(c) {
  if (decksIn(c) <= MAX_DECKS) return comboKey(c);
  const kinds = DECK_KEYS.filter((k) => c[k]).sort((a, b) => c[b] - c[a] || DECK_KEYS.indexOf(a) - DECK_KEYS.indexOf(b));
  if (kinds.length === PER_SET) return "trio";
  return kinds.length === 1 ? `${kinds[0]}-${MAX_DECKS}` : `${kinds[0]}2-${kinds[1]}`;
}
// how many times that package goes in the order (the whole sets, only with the trio) and the decks past it
const timesOf = (c) => (baseOf(c) === "trio" ? setsOf(c) : 1);
const pastOf = (c) => {
  const base = PKG[baseOf(c)] || none();
  const times = timesOf(c);
  return Object.fromEntries(DECK_KEYS.map((k) => [k, (c[k] || 0) - times * base[k]]));
};

// what a cart of more than three decks costs (euro cents); "trio" is the price of three decks
export const setsPrice = (c, trio, extra = EXTRA_DECK.price) => {
  const s = Math.max(1, setsOf(c));
  return s * trio + (decksIn(c) - PER_SET * s) * extra;
};

// The address of a cart for the cart checkout: "p=trio&n=2&d=lit,ezik" with all three kinds,
// "p=lit2-mat&d=mat" without them (the package, then the decks past it).
export const setsQuery = (c) => {
  const s = timesOf(c);
  const more = pastOf(c);
  const d = DECK_KEYS.flatMap((k) => Array(more[k]).fill(k));
  return [`p=${baseOf(c)}`, s > 1 ? `n=${s}` : "", d.length ? `d=${d.join(",")}` : ""].filter(Boolean).join("&");
};

// What the cart checkout puts in the order from its address (q: anything with .get(name), e.g.
// URLSearchParams): the package, how many times, and the decks past it per kind. The address is turned back
// into a cart (the package's decks, × n whole sets with the trio, plus the decks in d, up to CART_MAX) and
// the order is made from that cart by the rule above – so an address from before, or one typed by hand,
// cannot buy a whole set at the extra-deck price. A package that is not decks is left as it is.
export function orderOf(q) {
  const p = q.get("p") || "";
  if (!Object.hasOwn(PKG, p)) return { pkg: p, sets: 1, more: none() };
  const n = p === "trio" ? Math.max(1, Math.min(MAX_SETS, Math.floor(Number(q.get("n")) || 1))) : 1;
  const cart = Object.fromEntries(DECK_KEYS.map((k) => [k, PKG[p][k] * n]));
  let room = CART_MAX - decksIn(cart);
  for (const k of (q.get("d") || "").split(",")) if (Object.hasOwn(cart, k) && room > 0) (cart[k]++, room--);
  return { pkg: baseOf(cart), sets: timesOf(cart), more: pastOf(cart) };
}

// The address of the cart checkout for a package: kasa?p=<package>[&n=<sets>][&x=<extras>]. The picker
// uses it when an extra is ticked (the book-game "dos"): the cart checkout adds the extra after the decks.
export const kasaLink = (kasa, key, sets = 1, extras = []) =>
  `${kasa}?p=${encodeURIComponent(key)}${sets > 1 ? `&n=${sets}` : ""}${extras.length ? `&x=${extras.join(",")}` : ""}`;
