// The offers list of a deck page (offers.js): one deck of the page, two decks (the second one picked) or the
// three kinds (one to MAX_SETS sets), with or without the book-game. This file is the rule only – which
// package a pick is, what it costs and where its order goes – so the list, the bar at the bottom and the
// tests all say the same. No page and no absolute imports here: test/offers.test.mjs runs it in node.
// A pick: { n: 1 | 2 | 3 decks, second: the other deck of two, sets: whole sets of the three, book: the tick }.
import { DECK_KEYS, EXTRAS, comboKey } from "./store-config.js";
import { MAX_SETS } from "./sets.js";

// the choices for the second deck on each page; the first one is picked at the start
export const PAIRS = { lit: ["ezik", "mat"], ezik: ["lit", "mat"], mat: ["lit", "ezik"] };

const whole = (v, min, max) => Math.max(min, Math.min(max, Math.floor(Number(v)) || min));

// always a pick the list can show
export function cleanPick(deck, pick = {}) {
  const n = whole(pick.n, 1, 3);
  const pairs = PAIRS[deck] || PAIRS.lit;
  return {
    n,
    second: pairs.includes(pick.second) ? pick.second : pairs[0],
    sets: n === 3 ? whole(pick.sets, 1, MAX_SETS) : 1,
    book: Boolean(pick.book),
  };
}

// the package of a pick, as the store names it: "lit-1", "duo", "lit-mat", "ezik-mat", "trio"
export function keyOf(deck, pick) {
  const p = cleanPick(deck, pick);
  if (p.n === 1) return `${deck}-1`;
  if (p.n === 3) return "trio";
  return comboKey({ [deck]: 1, [p.second]: 1 });
}

// what a pick costs (euro cents); priceOf gives the price of a package key
export function sumOf(deck, pick, priceOf, bookPrice = EXTRAS.dos.price) {
  const p = cleanPick(deck, pick);
  return priceOf(keyOf(deck, p)) * p.sets + (p.book ? bookPrice : 0);
}

// Where the order of a pick is. Without the book: the package's own checkout, or the cart checkout
// (kasa?p=<package>) when it has none; two or three sets always go to the cart checkout (&n=<sets>).
// With the book every pick goes to the cart checkout, which adds the book after the decks (&x=dos).
export function linkOf(deck, pick, { checkout, kasa }) {
  const p = cleanPick(deck, pick);
  const key = keyOf(deck, p);
  if (!p.book && p.sets === 1) return checkout[key] || `${kasa}?p=${encodeURIComponent(key)}`;
  return `${kasa}?${[`p=${encodeURIComponent(key)}`, p.sets > 1 ? `n=${p.sets}` : "", p.book ? "x=dos" : ""].filter(Boolean).join("&")}`;
}

// A pick made in another part of the page (an "eb-bundle" event: {lit, ezik, mat} counts and the number of
// sets) as a row of the list: the three kinds or three decks – the three; two decks – two; else one.
export function pickFromSet(deck, set = {}, sets = 1) {
  const count = (k) => Math.max(0, Math.floor(Number(set[k])) || 0);
  const total = DECK_KEYS.reduce((s, k) => s + count(k), 0);
  const kinds = DECK_KEYS.filter((k) => count(k) > 0).length;
  const n = kinds === 3 || total >= 3 ? 3 : total === 2 ? 2 : 1;
  const pairs = PAIRS[deck] || PAIRS.lit;
  return { n, second: pairs.find((k) => count(k) > 0) || pairs[0], sets: n === 3 ? whole(sets, 1, MAX_SETS) : 1 };
}
