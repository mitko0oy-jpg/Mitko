// More than three decks in one order – only with all three kinds (literature, language, math).
// Every whole set (one deck of each kind) costs the trio price; every deck past the whole sets costs
// EXTRA_DECK.price. One order holds up to CART_MAX decks, so up to MAX_SETS whole sets.
// The cart (store.js), the picker (bundle.js) and the cart checkout (store-kasa.js) all go by this file,
// so the price a parent sees and the order the checkout makes are the same thing.
// No page and no absolute imports here: test/sets.test.mjs runs it in node.
import { DECK_KEYS, CART_MAX, EXTRA_DECK } from "./store-config.js";

const PER_SET = DECK_KEYS.length;
export const MAX_SETS = Math.floor(CART_MAX / PER_SET);

export const decksIn = (c) => DECK_KEYS.reduce((s, k) => s + (c[k] || 0), 0);
// the whole sets in a cart: {lit: 3, ezik: 3, mat: 2} holds two
export const setsOf = (c) => Math.min(...DECK_KEYS.map((k) => c[k] || 0));
// the decks left over after the whole sets, per kind
export const extrasOf = (c) => {
  const s = setsOf(c);
  return Object.fromEntries(DECK_KEYS.map((k) => [k, (c[k] || 0) - s]));
};
// what a cart with all three kinds costs (euro cents); "trio" is the price of one whole set
export const setsPrice = (c, trio, extra = EXTRA_DECK.price) => setsOf(c) * trio + (decksIn(c) - PER_SET * setsOf(c)) * extra;

// The address of such a cart for the cart checkout: "p=trio", "p=trio&n=2", "p=trio&n=2&d=lit,ezik".
export const setsQuery = (c) => {
  const s = setsOf(c);
  const more = extrasOf(c);
  const d = DECK_KEYS.flatMap((k) => Array(more[k]).fill(k));
  return ["p=trio", s > 1 ? `n=${s}` : "", d.length ? `d=${d.join(",")}` : ""].filter(Boolean).join("&");
};

// What the cart checkout puts in the order from its address (q: anything with .get(name), e.g.
// URLSearchParams): the package, how many times, and the extra decks per kind. Sets and extra decks go
// only with the trio. Three extra decks of the three kinds are a whole set – so an address from before
// the sets, or one typed by hand, cannot buy the second set at the extra-deck price.
export function orderOf(q) {
  const pkg = q.get("p") || "";
  const more = Object.fromEntries(DECK_KEYS.map((k) => [k, 0]));
  if (pkg !== "trio") return { pkg, sets: 1, more };
  let sets = Math.max(1, Math.min(MAX_SETS, Math.floor(Number(q.get("n")) || 1)));
  let room = CART_MAX - sets * PER_SET;
  for (const k of (q.get("d") || "").split(",")) if (Object.hasOwn(more, k) && room > 0) (more[k]++, room--);
  const whole = setsOf(more);
  sets += whole;
  for (const k of DECK_KEYS) more[k] -= whole;
  return { pkg, sets, more };
}

// The address of the cart checkout for a package: kasa?p=<package>[&n=<sets>][&x=<extras>]. The picker
// uses it when an extra is ticked (the book-game "dos"): the cart checkout adds the extra after the decks.
export const kasaLink = (kasa, key, sets = 1, extras = []) =>
  `${kasa}?p=${encodeURIComponent(key)}${sets > 1 ? `&n=${sets}` : ""}${extras.length ? `&x=${extras.join(",")}` : ""}`;
