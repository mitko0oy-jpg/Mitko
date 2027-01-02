// Касата с избор на пакет (ConvertBuilder „Изберете опция“): всички пакети са редове в .cart-table, а избраният е с
// клас „checked“. В незавършената поръчка влиза само избраният, с името от магазина (за снимката и артикула).
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { cartLine } from "../netlify/lib/abandoned.mts";

const script = readFileSync(new URL("../public/c.js", import.meta.url), "utf8");
const el = (o) => ({ innerText: "", textContent: "", querySelector: () => null, querySelectorAll: () => [], children: [], ...o });

/** A row as the checkout draws it: <h4><strong>пакет</strong><small>продукт</small></h4> or a plain <h4>. */
function row({ pack, product, price, cls = "", qty = "1" }) {
  const strong = pack ? el({ tagName: "STRONG", textContent: pack, innerText: pack }) : null;
  const small = pack ? el({ tagName: "SMALL", textContent: product, innerText: product }) : null;
  const label = pack ? `${pack}\n${product}` : product;
  const h4 = el({ textContent: label, innerText: label, children: pack ? [strong, small] : [] });
  const sum = el({ textContent: price, innerText: price, cloneNode: () => el({ textContent: price }) });
  const classes = ("cart-row " + cls).split(/\s+/);
  return el({
    className: classes.join(" "), classList: { contains: (c) => classes.includes(c) }, innerText: `${label} ${price}`, textContent: `${label} ${price}`,
    querySelector: (s) => (s === ".row-total" ? sum : s.includes("h4") ? h4 : s.includes("cart-row-quantity") ? { value: qty } : null),
  });
}

/** Runs c.js on a checkout with these rows, types a phone and returns what it sends. */
async function lead(rows, total) {
  const sent = [], timers = [], on = {};
  const fields = { shippingPhone: "+385910000000", name: "Test Kupac" };
  const grand = el({ textContent: total, innerText: total, cloneNode: () => el({ textContent: total }) });
  const document = {
    currentScript: { src: "https://desk.test/c.js" }, readyState: "complete", referrer: "", visibilityState: "visible", cookie: "",
    body: el({}), head: el({}), documentElement: el({}), hidden: false,
    addEventListener: (k, fn) => ((on[k] ||= []).push(fn)),
    getElementsByName: (n) => (fields[n] ? [{ name: n, value: fields[n], getBoundingClientRect: () => ({}) }] : []),
    getElementsByTagName: () => [], getElementById: () => null,
    querySelector: (s) => (s.includes("grand-total") ? grand : null),
    querySelectorAll: (s) => (s === ".cart-table" ? [el({ children: rows })] : []),
    createElement: () => el({ setAttribute() {}, style: {} }),
  };
  const store = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) }; };
  const fetch = async (u, o) => { if (o?.body) sent.push(JSON.parse(o.body)); return { ok: true, json: async () => ({}) }; };
  const window = { JSON, fetch, addEventListener: (k, fn) => ((on[k] ||= []).push(fn)) };
  runInNewContext(script, {
    window, document, location: new URL("https://shop.test/koza-narudzba?p=2"), navigator: { globalPrivacyControl: true }, screen: { width: 400, height: 800 },
    sessionStorage: store(), localStorage: store(), URL, URLSearchParams, fetch, history: {}, getComputedStyle: () => ({}),
    setTimeout: (fn, ms) => timers.push([fn, ms]), clearTimeout() {}, setInterval() {},
  });
  await new Promise((r) => setImmediate(r));
  for (const k of ["input", "change", "keyup"]) for (const fn of on[k] || []) fn({ target: { name: "shippingPhone" } });
  for (const [fn, ms] of timers) if (ms === 2000) fn();
  return sent.find((d) => d.phone);
}

const P = "Krema s pčelinjim otrovom za problematičnu kožu";
const packs = [["1 tuba (30 g)", "€15.90"], ["2 tube (2 x 30 g)", "€19.90"], ["3 tube + poklon 12 flastera za zglobove", "€27.90"], ["4 tube + poklon 12 flastera za zglobove", "€35.90"]];

test("от четирите пакета в касата се записва само избраният", async () => {
  for (let chosen = 0; chosen < 4; chosen++) {
    const d = await lead(packs.map(([pack, price], i) => row({ pack, product: P, price, cls: "fake-checkbox checkout-item-cbx" + (i === chosen ? " checked" : "") })), "€24.40");
    assert.equal(d.cart.length, 1);
    const l = cartLine(d.cart[0], "EUR");
    assert.equal(l.name, `${P} – ${packs[chosen][0]}`, "името е като в магазина");
    assert.equal(l.total, Number(packs[chosen][1].slice(1)));
  }
});

test("обикновената количка (без избор) се записва цялата, както досега", async () => {
  const d = await lead([row({ product: "Včelí jed 2+1", price: "€23.90" }), row({ product: "Návod na použitie", price: "€0.00" })], "€28.40");
  assert.deepEqual([...d.cart], ["Včelí jed 2+1 · 1 · €23.90", "Návod na použitie · 1 · €0.00"]);
});

test("нищо не е избрано: количката е празна, а не целият списък", async () => {
  const d = await lead(packs.map(([pack, price]) => row({ pack, product: P, price, cls: "checkout-item-cbx" })), "");
  assert.deepEqual([...d.cart], []);
});
