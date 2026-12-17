// The offers list of a deck page (offers.js): what a pick costs and where its order goes.
// Run: node --test test/offers.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { PAIRS, cleanPick, keyOf, sumOf, linkOf, pickFromSet } from "../public/assets/offer-rule.js";
import { CHECKOUT, KASA, LADDER, PRICES, EXTRAS } from "../public/assets/store-config.js";

const pick = (n, more = {}) => ({ n, second: "", sets: 1, book: false, ...more });
// the prices as the pages take them: the package's own price, else the price step of its number of decks
const DECKS_IN = { duo: 2, "lit-mat": 2, "ezik-mat": 2, trio: 3 };
const priceOf = (k) => PRICES[k] ?? LADDER[DECKS_IN[k] || 1];
const where = { checkout: CHECKOUT, kasa: KASA };

test("the second deck is one of the other two, the language first for the literature", () => {
  assert.deepEqual(PAIRS, { lit: ["ezik", "mat"], ezik: ["lit", "mat"], mat: ["lit", "ezik"] });
});

test("one deck is the deck of the page", () => {
  assert.equal(keyOf("lit", pick(1)), "lit-1");
  assert.equal(keyOf("ezik", pick(1)), "ezik-1");
  assert.equal(keyOf("mat", pick(1)), "mat-1");
});

test("two decks are the page's deck and the one picked", () => {
  assert.equal(keyOf("lit", pick(2, { second: "ezik" })), "duo");
  assert.equal(keyOf("lit", pick(2, { second: "mat" })), "lit-mat");
  assert.equal(keyOf("ezik", pick(2, { second: "lit" })), "duo");
  assert.equal(keyOf("ezik", pick(2, { second: "mat" })), "ezik-mat");
  assert.equal(keyOf("mat", pick(2, { second: "lit" })), "lit-mat");
  assert.equal(keyOf("mat", pick(2, { second: "ezik" })), "ezik-mat");
});

test("three decks are the three kinds", () => {
  for (const deck of ["lit", "ezik", "mat"]) assert.equal(keyOf(deck, pick(3)), "trio");
});

test("the sum goes by the number of decks", () => {
  assert.equal(sumOf("lit", pick(1), priceOf), 2490);
  assert.equal(sumOf("mat", pick(2, { second: "ezik" }), priceOf), 3990);
  assert.equal(sumOf("ezik", pick(3), priceOf), 4980);
});

test("every set of the three costs the price of the three", () => {
  assert.equal(sumOf("lit", pick(3, { sets: 2 }), priceOf), 9960);
  assert.equal(sumOf("lit", pick(3, { sets: 3 }), priceOf), 14940);
});

test("the book adds its price once, whatever the number of sets", () => {
  assert.equal(EXTRAS.dos.price, 990);
  assert.equal(sumOf("lit", pick(1, { book: true }), priceOf), 3480);
  assert.equal(sumOf("lit", pick(2, { second: "ezik", book: true }), priceOf), 4980);
  assert.equal(sumOf("mat", pick(3, { sets: 2, book: true }), priceOf), 10950);
});

test("sets count only with the three decks", () => {
  assert.equal(sumOf("lit", pick(2, { second: "mat", sets: 3 }), priceOf), 3990);
  assert.equal(sumOf("lit", pick(1, { sets: 2 }), priceOf), 2490);
});

test("without the book a pick goes to its own order, or to the cart order when it has none", () => {
  assert.equal(linkOf("lit", pick(1), where), "/nvo/poruchka-literatura");
  assert.equal(linkOf("ezik", pick(1), where), "/karti-po-b-lgarski/poruchka-ezik");
  assert.equal(linkOf("mat", pick(1), where), "/karti-po-matematika/poruchka-matematika");
  assert.equal(linkOf("lit", pick(2, { second: "ezik" }), where), "/komplekt/poruchka-komplekt");
  assert.equal(linkOf("ezik", pick(2, { second: "mat" }), where), "/komplekt/poruchka?p=ezik-mat");
  assert.equal(linkOf("mat", pick(3), where), "/karti-po-matematika/poruchka-3-testeta");
});

test("two or three sets go to the cart order with their number", () => {
  assert.equal(linkOf("lit", pick(3, { sets: 2 }), where), "/komplekt/poruchka?p=trio&n=2");
  assert.equal(linkOf("lit", pick(3, { sets: 3 }), where), "/komplekt/poruchka?p=trio&n=3");
});

test("with the book every pick goes to the cart order, which adds it", () => {
  assert.equal(linkOf("lit", pick(1, { book: true }), where), "/komplekt/poruchka?p=lit-1&x=dos");
  assert.equal(linkOf("lit", pick(2, { second: "ezik", book: true }), where), "/komplekt/poruchka?p=duo&x=dos");
  assert.equal(linkOf("mat", pick(3, { book: true }), where), "/komplekt/poruchka?p=trio&x=dos");
  assert.equal(linkOf("mat", pick(3, { sets: 2, book: true }), where), "/komplekt/poruchka?p=trio&n=2&x=dos");
});

test("a page's own settings for the orders win", () => {
  const own = { checkout: { ...CHECKOUT, "lit-1": "/moya-poruchka" }, kasa: "/kasa" };
  assert.equal(linkOf("lit", pick(1), own), "/moya-poruchka");
  assert.equal(linkOf("lit", pick(1, { book: true }), own), "/kasa?p=lit-1&x=dos");
});

test("a broken pick becomes a row the list can show", () => {
  assert.deepEqual(cleanPick("lit", { n: 7, second: "lit", sets: 9, book: "yes" }), { n: 3, second: "ezik", sets: 3, book: true });
  assert.deepEqual(cleanPick("lit", { n: 2, second: "lit", sets: 9 }), { n: 2, second: "ezik", sets: 1, book: false });
  assert.deepEqual(cleanPick("mat", { n: 0, second: "ezik", sets: 0 }), { n: 1, second: "ezik", sets: 1, book: false });
  assert.deepEqual(cleanPick("ezik", {}), { n: 1, second: "lit", sets: 1, book: false });
  assert.deepEqual(cleanPick("lit", { n: 3, second: "mat", sets: 2.9 }), { n: 3, second: "mat", sets: 2, book: false });
});

test("leaving the three decks drops the sets back to one", () => {
  const was = cleanPick("lit", { n: 3, second: "ezik", sets: 2, book: true });
  assert.deepEqual(cleanPick("lit", { ...was, n: 2 }), { n: 2, second: "ezik", sets: 1, book: true });
});

test("a pick from another part of the page lands on a row of the list", () => {
  assert.deepEqual(pickFromSet("lit", { lit: 1, ezik: 1, mat: 1 }), { n: 3, second: "ezik", sets: 1 });
  assert.deepEqual(pickFromSet("lit", { lit: 1, ezik: 1, mat: 1 }, 2), { n: 3, second: "ezik", sets: 2 });
  assert.deepEqual(pickFromSet("lit", { lit: 1, mat: 1 }), { n: 2, second: "mat", sets: 1 });
  assert.deepEqual(pickFromSet("mat", { mat: 1, lit: 1 }), { n: 2, second: "lit", sets: 1 });
  assert.deepEqual(pickFromSet("lit", { lit: 1 }), { n: 1, second: "ezik", sets: 1 });
});

test("a mix the list cannot show lands on the nearest row", () => {
  // two of the same deck: the row of two decks, with the usual second one
  assert.deepEqual(pickFromSet("lit", { lit: 2 }), { n: 2, second: "ezik", sets: 1 });
  // two decks without the page's own: still two decks, the second is one of those picked
  assert.deepEqual(pickFromSet("lit", { ezik: 1, mat: 1 }), { n: 2, second: "ezik", sets: 1 });
  // three decks of two kinds: the three kinds
  assert.deepEqual(pickFromSet("lit", { lit: 2, mat: 1 }), { n: 3, second: "mat", sets: 1 });
  // nothing picked: one deck
  assert.deepEqual(pickFromSet("ezik", {}), { n: 1, second: "lit", sets: 1 });
  // sets only with the three
  assert.deepEqual(pickFromSet("lit", { lit: 1, mat: 1 }, 3), { n: 2, second: "mat", sets: 1 });
});
