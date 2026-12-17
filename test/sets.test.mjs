// The rule for more than three decks in one order: whole sets of the three kinds at the trio price,
// every other deck at the extra-deck price. Run: node --test test/sets.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { setsOf, extrasOf, setsPrice, setsQuery, orderOf, MAX_SETS } from "../public/assets/sets.js";

const TRIO = 4980; // 49,80 €
const c = (lit, ezik, mat) => ({ lit, ezik, mat });
const q = (s) => new URLSearchParams(s);

test("every whole set of the three kinds costs the trio price", () => {
  assert.equal(setsPrice(c(1, 1, 1), TRIO), 4980);
  assert.equal(setsPrice(c(2, 2, 2), TRIO), 9960, "two sets are 2 × 49,80 €, not a set and three extra decks");
  assert.equal(setsPrice(c(3, 3, 3), TRIO), 14940);
});

test("a deck past the whole sets costs the extra-deck price", () => {
  assert.equal(setsPrice(c(2, 1, 1), TRIO), 6470);
  assert.equal(setsPrice(c(2, 2, 1), TRIO), 7960);
  assert.equal(setsPrice(c(3, 2, 1), TRIO), 9450, "six decks that are not two whole sets: one set and three extras");
  assert.equal(setsPrice(c(4, 3, 3), TRIO), 16430);
});

test("whole sets and the decks left over", () => {
  assert.equal(setsOf(c(3, 3, 2)), 2);
  assert.deepEqual(extrasOf(c(3, 3, 2)), c(1, 1, 0));
  assert.equal(setsOf(c(2, 0, 1)), 0);
  assert.equal(MAX_SETS, 3, "ten decks in one order hold three whole sets");
});

test("the cart checkout's address names the sets and the extra decks", () => {
  assert.equal(setsQuery(c(1, 1, 1)), "p=trio");
  assert.equal(setsQuery(c(2, 2, 2)), "p=trio&n=2");
  assert.equal(setsQuery(c(2, 1, 1)), "p=trio&d=lit");
  assert.equal(setsQuery(c(3, 3, 2)), "p=trio&n=2&d=lit,ezik");
});

test("the cart checkout orders what the address says", () => {
  assert.deepEqual(orderOf(q("p=trio&n=2")), { pkg: "trio", sets: 2, more: c(0, 0, 0) });
  assert.deepEqual(orderOf(q("p=trio&d=lit,lit,ezik")), { pkg: "trio", sets: 1, more: c(2, 1, 0) });
  assert.deepEqual(orderOf(q("p=trio&n=2&d=lit,ezik")), { pkg: "trio", sets: 2, more: c(1, 1, 0) });
});

test("three extra decks of the three kinds are a whole set, so an old address cannot get it cheaper", () => {
  assert.deepEqual(orderOf(q("p=trio&d=lit,ezik,mat")), { pkg: "trio", sets: 2, more: c(0, 0, 0) });
  assert.deepEqual(orderOf(q("p=trio&d=lit,ezik,mat,lit")), { pkg: "trio", sets: 2, more: c(1, 0, 0) });
});

test("the number of sets in the address is kept within one to three", () => {
  for (const [n, want] of [["abc", 1], ["0", 1], ["-2", 1], ["2.7", 2], ["9", 3], ["", 1]])
    assert.equal(orderOf(q(`p=trio&n=${n}`)).sets, want, `n=${n}`);
});

test("an order never holds more than ten decks", () => {
  assert.deepEqual(orderOf(q("p=trio&n=3&d=lit,ezik")), { pkg: "trio", sets: 3, more: c(1, 0, 0) });
  const o = orderOf(q("p=trio&d=" + Array(20).fill("mat").join(",")));
  assert.equal(o.sets * 3 + o.more.lit + o.more.ezik + o.more.mat, 10);
});

test("sets and extra decks go only with the three kinds", () => {
  assert.deepEqual(orderOf(q("p=lit-mat&n=2&d=lit")), { pkg: "lit-mat", sets: 1, more: c(0, 0, 0) });
});

test("kinds that do not exist are ignored", () => {
  assert.deepEqual(orderOf(q("p=trio&d=xyz,lit,__proto__")), { pkg: "trio", sets: 1, more: c(1, 0, 0) });
});

test("what the address says is what the cart held", () => {
  const cart = c(3, 3, 2);
  const o = orderOf(q(setsQuery(cart)));
  assert.equal(o.sets, 2);
  assert.deepEqual(o.more, c(1, 1, 0));
});

// the picker's tick for the book-game: the order goes to the cart checkout, which adds the extra
import { kasaLink, setsQuery as setsQueryOf } from "../public/assets/sets.js";

test("the cart checkout's address says the package, the sets and the extras", () => {
  assert.equal(kasaLink("/komplekt/poruchka", "lit-1"), "/komplekt/poruchka?p=lit-1");
  assert.equal(kasaLink("/komplekt/poruchka", "lit-1", 1, ["dos"]), "/komplekt/poruchka?p=lit-1&x=dos");
  assert.equal(kasaLink("/komplekt/poruchka", "ezik-mat", 1, ["dos"]), "/komplekt/poruchka?p=ezik-mat&x=dos");
  assert.equal(kasaLink("/komplekt/poruchka", "trio", 2, ["dos"]), "/komplekt/poruchka?p=trio&n=2&x=dos");
  assert.equal(kasaLink("/komplekt/poruchka", "trio", 3), "/komplekt/poruchka?p=trio&n=3");
  // the same address the picker already made for two sets
  assert.equal(kasaLink("/k", "trio", 2), `/k?${setsQueryOf({ lit: 2, ezik: 2, mat: 2 })}`);
});
