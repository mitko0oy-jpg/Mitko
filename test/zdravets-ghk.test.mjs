// Страницата на балсама (ghk) на zdravets.eu: фактите от етикета и текстовете на дългата страница.
// Данните са обикновени скриптове за браузър (глобални const), затова се зареждат в node:vm.
// Пуска се самостоятелно: node --test test/zdravets-ghk.test.mjs
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const ASSETS = path.join(root, "zdravets/src/assets");

function loadZdravets() {
  const src = ["data.js", "landing-data.js"].map((f) => fs.readFileSync(path.join(ASSETS, f), "utf8")).join("\n;\n");
  const ctx = vm.createContext({
    document: {}, navigator: {}, console, Date, Math, encodeURIComponent, setTimeout,
    localStorage: { getItem: () => null, setItem() {} },
    location: { pathname: "/ghk-balsam", search: "", hash: "" },
  });
  ctx.window = ctx;
  vm.runInContext(`${src}\n;globalThis.__zn = { PRODUCTS, PACKS, GIFT_HALF, CONFIG, LANDING, ingCard, ingInfo };`, ctx);
  return ctx.__zn;
}

const zn = loadZdravets();
const ghk = zn.PRODUCTS.find((p) => p.id === "ghk");
const L = zn.LANDING.ghk || {};

// всички низове в една стойност (масиви и обекти – в дълбочина)
function strings(v, out = []) {
  if (typeof v === "string") out.push(v);
  else if (Array.isArray(v)) v.forEach((x) => strings(x, out));
  else if (v && typeof v === "object") Object.values(v).forEach((x) => strings(x, out));
  return out;
}

test("ghk has the six label ingredients in label order", () => {
  const names = ghk.ingredients.map(([n]) => n);
  assert.equal(names.length, 6);
  const expected = [/телешка лой/i, /мед от манука/i, /жожоба/i, /витамин е/i, /ghk-cu/i, /метиленово синьо/i];
  expected.forEach((re, i) => assert.match(names[i], re));
});

test("ghk size is 60 г", () => {
  assert.equal(ghk.size, "60 г");
});

test("ghk has 4–5 bullets", () => {
  assert.ok(ghk.bullets.length >= 4 && ghk.bullets.length <= 5, `bullets: ${ghk.bullets.length}`);
});

test("ghk packs, store ids and gift are unchanged", () => {
  assert.equal(ghk.store, 10);
  assert.equal(ghk.price, 19.9);
  assert.equal(ghk.name, "Балсам за суха и зряла кожа с GHK-Cu и метиленово синьо");
  assert.equal(ghk.shortName, "Балсам за суха и зряла кожа");
  // Array.from: масивите от vm са от друг „свят“ и строгото сравнение ги отхвърля
  assert.deepEqual(Array.from(zn.PACKS.ghk, (k) => [k.key, k.store, k.price]), [["ghk1", 10, 19.9], ["ghk2", 57, 29.9], ["ghk3", 58, 39.9]]);
  assert.deepEqual([...zn.GIFT_HALF.ghk], ["skin", "vein", "gel"]);
  assert.equal(zn.CONFIG.guaranteeDays, 30);
});

test("no banned word in any ghk string", () => {
  // здравни обещания, натиск, произход на лойта, увредена кожа – вижте дизайна („Какво би било провал“)
  const banned = /екзем|акне|дерматит|псориаз|лекува|изцел|противовъзпал|шок|количествата са ограничени|ферма|българск|напук/i;
  const { name, shortName, use, size, short, bullets, ingredients, usage } = ghk;
  const all = strings([name, shortName, use, size, short, bullets, ingredients, usage, L]);
  const bad = all.filter((s) => banned.test(s));
  assert.deepEqual(bad, []);
});

test("built produkt block carries the story and fears renderers", () => {
  execFileSync("node", ["scripts/build-zdravets.mjs"], { cwd: root, stdio: "pipe" });
  const html = fs.readFileSync(path.join(root, "landing/zdravets/produkt.html"), "utf8");
  assert.match(html, /<section class="bv-reason/);
  assert.match(html, /class="bv-fears/);
});

/* ---------- дългата страница (LANDING.ghk) ---------- */

test("LANDING.ghk has every section of the design", () => {
  for (const k of ["h1", "sits", "story", "formula", "bens", "ings", "fears", "vs", "how", "tl", "faq"]) assert.ok(L[k], `missing ${k}`);
});

test("tagline is the hook question", () => {
  assert.equal(Array.from(L.h1 || []).join(""), "Мажеш крем, а след час кожата пак се стяга?");
});

test("formula stats are 6 съставки · 60 г · дните гаранция · 0 € предплащане", () => {
  const nums = Array.from((L.formula || {}).stats || [], (x) => x[0]);
  assert.deepEqual(nums, ["6", "60 г", String(zn.CONFIG.guaranteeDays), "0 €"]);
});

const pictureOf = ([n, , , m]) => m || (zn.ingInfo(n) || {}).img || zn.ingCard(n)[2];

test("every showcase card resolves a picture", () => {
  const items = Array.from((L.ings || {}).items || []);
  assert.equal(items.length, 5); // жожобата и витамин Е са в една карта – за витамин Е няма снимка
  items.forEach((it) => assert.ok(pictureOf(it), `no picture: ${it[0]}`));
});

test("the showcase names all six label ingredients", () => {
  const text = strings((L.ings || {}).items || []).join(" ");
  for (const re of [/телешка лой/i, /мед от манука/i, /жожоба/i, /витамин е/i, /ghk-cu/i, /метиленово синьо/i]) assert.match(text, re);
});

test("Мед от манука and Меден пептид resolve different pictures", () => {
  const honey = pictureOf(["Мед от манука"]), peptide = pictureOf(["Меден пептид GHK-Cu"]);
  assert.ok(honey && peptide);
  assert.notEqual(JSON.stringify(honey), JSON.stringify(peptide));
  assert.match(JSON.stringify(honey), /ing-med\b/);
});

test("story has three tried things, the reveal and three steps", () => {
  const s = L.story || {};
  assert.equal((s.tried || []).length, 3);
  assert.ok(s.reveal && s.reveal.h3);
  assert.equal((s.steps || []).length, 3);
});

test("fears answer smell, greasiness and the blue colour, and say who it is not for", () => {
  const f = L.fears || {};
  const qs = Array.from(f.items || [], (x) => x[1]).join(" | ");
  assert.match(qs, /мирише/i);
  assert.match(qs, /мазно/i);
  assert.match(qs, /посинее|син/i);
  assert.ok(f.notFor && f.notFor.items.length >= 2);
  assert.match(String(f.caution), /малък участък/);
});

test("the page says the jar is glass and how the skin feels after", () => {
  const all = strings([ghk.short, ghk.bullets, L]).join(" ");
  assert.match(all, /стъклен буркан/i);
  assert.match(all, /кадифе/i);
  assert.match(all, /не остават мазни/i);
});

test("the story block does not reuse bv-story, the class of the review cards", () => {
  // .bv-story е картата с отзив (с кавички около всеки абзац) – блокът с историята е .bv-reason
  const js = fs.readFileSync(path.join(ASSETS, "landing.js"), "utf8");
  assert.doesNotMatch(js, /<section class="bv-story/);
  const css = fs.readFileSync(path.join(ASSETS, "landing.css"), "utf8");
  assert.doesNotMatch(css, /\.bv-story--tale|\.bv-story\{background:#fff\}/);
});
