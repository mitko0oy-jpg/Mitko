// The rule for more than three decks in one order: whole sets of the three kinds at the trio price,
// every other deck at the extra-deck price. Run: node --test test/sets.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { setsOf, extrasOf, setsPrice, setsQuery, orderOf, baseOf, MAX_SETS } from "../public/assets/sets.js";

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

// 20.12.2026: a deck at the extra-deck price goes with any mix, not only with the three kinds
test("past three decks in any mix: three at the trio price, every other deck at the extra-deck price", () => {
  assert.equal(setsPrice(c(2, 0, 2), TRIO), 6470);
  assert.equal(setsPrice(c(4, 0, 0), TRIO), 6470);
  assert.equal(setsPrice(c(3, 0, 3), TRIO), 9450);
  assert.equal(setsPrice(c(0, 0, 10), TRIO), 15410);
});

test("the package an order starts from", () => {
  assert.equal(baseOf(c(2, 0, 2)), "lit2-mat");
  assert.equal(baseOf(c(1, 0, 3)), "mat2-lit");
  assert.equal(baseOf(c(0, 4, 0)), "ezik-3");
  assert.equal(baseOf(c(2, 1, 1)), "trio");
  assert.equal(baseOf(c(1, 1, 0)), "duo");
  assert.equal(baseOf(c(0, 0, 0)), null);
});

test("the address of a mix without the three kinds names its three-deck package and the decks past it", () => {
  assert.equal(setsQuery(c(2, 0, 2)), "p=lit2-mat&d=mat");
  assert.equal(setsQuery(c(0, 5, 0)), "p=ezik-3&d=ezik,ezik");
  assert.equal(setsQuery(c(1, 0, 3)), "p=mat2-lit&d=mat");
});

test("the cart checkout orders a mix without the three kinds", () => {
  assert.deepEqual(orderOf(q("p=lit2-mat&d=mat")), { pkg: "lit2-mat", sets: 1, more: c(0, 0, 1) });
  assert.deepEqual(orderOf(q("p=ezik-3&d=ezik,ezik")), { pkg: "ezik-3", sets: 1, more: c(0, 2, 0) });
});

test("an address is priced by the rule, however it is typed", () => {
  // 2 + 2 + 2 are two whole sets, not a package and three extra decks
  assert.deepEqual(orderOf(q("p=lit2-mat&d=ezik,ezik,mat")), { pkg: "trio", sets: 2, more: c(0, 0, 0) });
  // three decks in all are their package, not a two-deck package and an extra deck
  assert.deepEqual(orderOf(q("p=lit-mat&d=lit")), { pkg: "lit2-mat", sets: 1, more: c(0, 0, 0) });
  // the number of sets counts only with the trio
  assert.deepEqual(orderOf(q("p=lit-mat&n=2&d=lit")), { pkg: "lit2-mat", sets: 1, more: c(0, 0, 0) });
  const o = orderOf(q("p=lit-1&d=" + Array(20).fill("mat").join(",")));
  assert.deepEqual(o, { pkg: "mat2-lit", sets: 1, more: c(0, 0, 7) });
});

test("a package that is not decks is left as it is", () => {
  assert.deepEqual(orderOf(q("p=probna")), { pkg: "probna", sets: 1, more: c(0, 0, 0) });
  assert.deepEqual(orderOf(q("p=__proto__&d=lit")), { pkg: "__proto__", sets: 1, more: c(0, 0, 0) });
});

test("every cart of four to ten decks: the order made from its address holds the same decks at the same price", () => {
  const decksOf = (k) => (k === "trio" ? c(1, 1, 1) : /^(\w+)-3$/.test(k) ? { ...c(0, 0, 0), [k.slice(0, -2)]: 3 } : (() => {
    const [a, b] = k.split("2-");
    return { ...c(0, 0, 0), [a]: 2, [b]: 1 };
  })());
  let seen = 0;
  for (let l = 0; l <= 10; l++) for (let e = 0; l + e <= 10; e++) for (let m = 0; l + e + m <= 10; m++) {
    if (l + e + m < 4) continue;
    const cart = c(l, e, m);
    const o = orderOf(q(setsQuery(cart)));
    const base = decksOf(o.pkg);
    for (const k of ["lit", "ezik", "mat"]) assert.equal(base[k] * o.sets + o.more[k], cart[k], `${setsQuery(cart)} ${k}`);
    const extra = o.more.lit + o.more.ezik + o.more.mat;
    assert.equal(o.sets * TRIO + extra * 1490, setsPrice(cart, TRIO), setsQuery(cart));
    seen++;
  }
  assert.equal(seen, 266);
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
