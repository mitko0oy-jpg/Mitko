// The EU small-enterprise scheme in the accounting: from its start a sale to another EU state has no VAT.
import test from "node:test";
import assert from "node:assert/strict";
import { DEFAULTS, smeCovers, smeNumber, splitOrder } from "../netlify/lib/sales.mts";

const sk = { id: "sk", label: "BeeVenom SK", domain: "vcelijed.eu", region: "abroad", currency: "EUR", active: true };
const cz = { id: "cz", label: "BeeVenom CZ", domain: "beevenom-cz.convertbuilder.com", region: "abroad", currency: "CZK", active: true };
const bg = { id: "bg", label: "BeeVenom BG", domain: "beevenombg.eu", region: "bg", currency: "EUR", active: true };
const set = (sme = { no: "BG208651506-EX", from: "2026-12-09" }) => ({
  ...DEFAULTS,
  vat: { ...DEFAULTS.vat, products: { "gél": 5 } },
  shops: { sk: { vat: 23, vatDigital: 23, vatShipping: 23 } },
  sme,
});
const order = (day, country = "Slovakia", extra = {}) => ({
  id: 1, shop: "sk", order_no: "98940", day, delivered_day: day, delivered_at: day, country,
  items: [{ name: "Gél", qty: 1, total: 30 }, { name: "Návod (PDF)", qty: 1, total: 2, digital: true }], shipping: 5, discount: 0, total: 37, total_eur: 37, ...extra,
});

test("from the start of the scheme every line abroad is 0% – products, the product's own rate, digital and delivery", () => {
  const s = splitOrder(order("2026-12-09"), set(), sk);
  assert.equal(s.sme, true);
  assert.ok(s.lines.every((l) => l.rate === 0));
  assert.deepEqual([s.gross, s.vat, s.net, s.vatMissing], [37, 0, 37, false]);
});

test("before the start, in Bulgaria and without the number – the rates as before", () => {
  const before = splitOrder(order("2026-12-08"), set(), sk);
  assert.equal(before.sme, false);
  assert.deepEqual(before.lines.map((l) => l.rate), [5, 23, 23], "the product's own rate, digital and delivery");
  assert.ok(before.vat > 0);
  const home = splitOrder({ ...order("2026-12-15", "Bulgaria"), shop: "bg" }, set(), bg);
  assert.equal(home.sme, false);
  assert.ok(home.lines.some((l) => l.rate === 20));
  assert.equal(splitOrder(order("2026-12-15"), set({ no: "", from: "" }), sk).sme, false);
});

test("a new market without its own VAT rate is not „missing VAT“ under the scheme; settings without sme still work", () => {
  const c = splitOrder({ ...order("2026-12-10", ""), shop: "cz" }, set(), cz);
  assert.equal(c.country, "CZ");
  assert.equal(c.sme, true);
  assert.equal(c.vatMissing, false);
  assert.equal(splitOrder({ ...order("2026-12-10", ""), shop: "cz" }, set({ no: "", from: "" }), cz).vatMissing, true);
  const { sme, ...old } = set();
  assert.equal(splitOrder(order("2026-12-10"), old, sk).sme, false);
});

test("the scheme covers the other EU states only; the number is cleaned", () => {
  const s = set();
  assert.deepEqual(["SK", "SI", "HU", "CZ", "PL", "RO", "GR", "HR"].map((c) => smeCovers(s, c, "2026-12-09")), Array(8).fill(true));
  assert.deepEqual(["BG", "CH", "GB", "", "??"].map((c) => smeCovers(s, c, "2026-12-20")), Array(5).fill(false));
  assert.equal(smeNumber("bg 208651506 ex"), "BG208651506-EX");
  assert.equal(smeNumber("BG208651506"), null);
});
