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
  vm.runInContext(`${src}\n;globalThis.__zn = { PRODUCTS, PACKS, GIFT_HALF, CONFIG, LANDING, ingCard, ingInfo, quizPick: typeof quizPick === 'function' ? quizPick : null, luxStrip: typeof luxStrip === 'function' ? luxStrip : null };`, ctx);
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
  assert.equal(items.length, 6);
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

/* ---------- втора стъпка: интерактивната версия ---------- */

test("the ingredient picker has six cards with six different pictures", () => {
  const ings = L.ings || {};
  assert.equal(ings.mode, "pick");
  const pics = Array.from(ings.items || [], (it) => JSON.stringify(pictureOf(it)));
  assert.equal(pics.length, 6);
  assert.equal(new Set(pics).size, 6);
  assert.ok(ings.hint);
});

const quiz = L.quiz || {};
const pick = (a) => zn.quizPick(quiz, a);

test("quiz has three questions with three big options each", () => {
  assert.equal((quiz.questions || []).length, 3);
  for (const q of quiz.questions) { assert.ok(q.q); assert.equal(q.options.length, 3); }
});

test("quizPick: the pinned cases", () => {
  assert.equal(pick([0, 0, 0]).pack, "ghk1");
  assert.equal(pick([1, 1, 0]).pack, "ghk2");
  assert.equal(pick([2, 2, 0]).pack, "ghk3");
  const a = pick([2, 0, 2]); assert.equal(a.pack, "ghk1"); assert.equal(a.oily, true);
  const b = pick([2, 2, 2]); assert.equal(b.pack, "ghk3"); assert.equal(b.oily, true);
});

test("quizPick: every answer gives a pack the shop sells, with a title and a text", () => {
  const keys = Array.from(zn.PACKS.ghk, (k) => k.key);
  for (let a = 0; a < 3; a++) for (let f = 0; f < 3; f++) for (let s = 0; s < 3; s++) {
    const r = pick([a, f, s]);
    assert.ok(keys.includes(r.pack), `[${a},${f},${s}] → ${r.pack}`);
    assert.ok(r.title && r.text);
    assert.equal(r.oily, s === 2);
  }
});

test("quizPick: oily skin is told the balm is not for the face and is sized as hands, elbows and heels", () => {
  for (let f = 0; f < 3; f++) {
    const r = pick([2, f, 2]);
    assert.equal(r.pack, pick([1, f, 0]).pack);
    assert.match(r.text, /за лицето/i);
    assert.match(r.text, /мазна/i);
  }
  assert.doesNotMatch(pick([2, 2, 0]).text, /мазна/i);
});

test("zones: four tiles with pictures and tips, and the pea-sized dose", () => {
  const z = L.zones || {};
  const items = Array.from(z.items || []);
  assert.equal(items.length, 4);
  for (const [img, title, short, tip] of items) { assert.match(String(img), /^https:\/\/cdn\.jsdelivr\.net\/.+\.webp$/); assert.ok(title && short && tip); }
  assert.match(String((z.dose || {}).img), /ghk-dose\.webp$/);
  assert.match(String((z.dose || {}).t), /грахово зърно/i);
});

test("every tried thing and every step of the formula has a picture", () => {
  const s = L.story || {};
  for (const t of s.tried || []) assert.match(String(t[3]), /\.webp$/);
  for (const t of s.steps || []) assert.match(String(t[3]), /\.webp$/);
  assert.match(String(typeof s.tale.img === "function" ? s.tale.img() : s.tale.img), /ghk-tale\.webp$/);
});

test("new pictures are files that exist in the repository's media folder", () => {
  const all = strings([L.story, L.zones, L.quiz, L.ings]).concat(Array.from((L.ings || {}).items || [], (it) => String(pictureOf(it))));
  const files = new Set(all.map((u) => (/\/landing\/zdravets\/media\/((?:ghk|ing)-[a-z0-9-]+\.webp)/.exec(u) || [])[1]).filter(Boolean));
  assert.ok(files.size >= 10, `only ${files.size} repo pictures referenced`);
  for (const f of files) assert.ok(fs.existsSync(path.join(root, "landing/zdravets/media", f)), `missing ${f}`);
});

test("built produkt block carries the picker, the quiz and the zones", () => {
  execFileSync("node", ["scripts/build-zdravets.mjs"], { cwd: root, stdio: "pipe" });
  const html = fs.readFileSync(path.join(root, "landing/zdravets/produkt.html"), "utf8");
  // bv-zones и bv-dose вече са заети (зоните на пластирите, етикетът за доза) – блокът със снимките е bv-where, дозата е bv-pea
  for (const c of ["bv-pickr", "bv-quiz", "bv-where"]) assert.match(html, new RegExp(`<section class="${c}`));
  assert.doesNotMatch(html, /<section class="bv-zones"><div class="bv-wrap">\s*<div class="bv-center"><span class="bv-eyebrow">\$\{esc\(zo\.eyebrow/);
  assert.doesNotMatch(html, /class="bv-dose bv-rv"/);
  assert.match(html, /data-bv-pickr/);
  assert.match(html, /data-bv-quiz/);
  assert.match(html, /data-bv-where/);
});

/* ---------- трета стъпка: за студена аудитория – всичко се обяснява от нулата ---------- */

test("every ingredient explains what it is, its role in the balm and what it does", () => {
  const items = Array.from((L.ings || {}).items || []);
  for (const it of items) {
    const rows = Array.from(it[4] || [], (r) => Array.from(r));
    assert.deepEqual(rows.map((r) => r[0]), ["Какво е", "Роля в балсама", "Какво прави"], it[0]);
    rows.forEach((r) => assert.ok(r[1] && r[1].length > 20, `${it[0]} / ${r[0]}`));
  }
});

test("methylene blue: role and function are explained, with the label's wording", () => {
  const it = Array.from(L.ings.items).find((x) => /метиленово синьо/i.test(x[0]));
  const text = strings(it[4]).join(" ");
  assert.match(text, /антиоксидант/i);
  assert.match(text, /влиянията на средата/i);
  assert.match(text, /малко количество/i);
  assert.match(text, /не оставя цвят/i);
  const faq = Array.from(L.faq).find((x) => /метиленово синьо/i.test(x[0]));
  assert.match(faq[1], /антиоксидант/i);
  assert.match(faq[1], /малко количество/i);
});

test("the page is ordered for a cold audience and the first lines explain the balm from zero", () => {
  assert.equal(L.flow, "cold");
  assert.match(ghk.short, /едно време/);
  assert.match(ghk.short, /60 г/);
  assert.doesNotMatch(ghk.short, /GHK-Cu/); // непознатото име се обяснява по-надолу, не в първото изречение
});

test("built produkt block can show the ingredient facts and the cold order", () => {
  execFileSync("node", ["scripts/build-zdravets.mjs"], { cwd: root, stdio: "pipe" });
  const html = fs.readFileSync(path.join(root, "landing/zdravets/produkt.html"), "utf8");
  assert.match(html, /class="bv-pickr__facts"/);
  assert.match(html, /d\.flow === 'cold'/);
});

/* ---------- премиум изглед и нова структура (theme: 'lux') ---------- */

test("the balm page uses the premium theme and a short title for people who see it for the first time", () => {
  assert.equal(L.theme, "lux");
  const t = Array.from(L.title || []);
  assert.equal(t.length, 2);
  assert.equal(t[0], "Балсам за суха и зряла кожа");
  assert.doesNotMatch(t[0], /GHK|метиленово/i); // непознатите имена са в реда под заглавието
  for (const w of [/телешка лой/, /мед от манука/, /GHK-Cu/, /метиленово синьо/]) assert.match(t[1], w);
});

test("feel: texture, smell, after-feel, colour and jar, in Mitko's words", () => {
  const f = L.feel || {};
  assert.deepEqual(Array.from(f.specs || [], (x) => x[0]), ["Текстура", "Мирис", "След нанасяне", "Цвят", "Опаковка"]);
  assert.ok(/ghk-texture\.webp$/.test(f.img || ""), "feel shows the balm itself");
  const txt = strings(f).join(" ");
  for (const w of [/почти без мирис/i, /кадиф/i, /не остават мазни/i, /не оставя цвят/i, /стъклен буркан/i, /60 г/]) assert.match(txt, w);
});

test("luxStrip removes emoji and keeps marks, prices and letters", () => {
  assert.equal(typeof zn.luxStrip, "function");
  assert.equal(zn.luxStrip("💶 Наложен платеж"), "Наложен платеж");
  assert.equal(zn.luxStrip("🛡️ 30 дни гаранция"), "30 дни гаранция");
  assert.equal(zn.luxStrip("🎁 + още 1 продукт по избор с −50%"), "+ още 1 продукт по избор с −50%");
  assert.equal(zn.luxStrip("👩‍🔬 тест"), "тест");
  const kept = "✓ ✕ ★ → 39,90 € −38% © ™ „Лой“ – 1–2 дни";
  assert.equal(zn.luxStrip(kept), kept);
});

test("the premium page has no emoji in the texts it writes itself", () => {
  // общите блокове (пакети, горна част) се чистят при показване; тук – само новите раздели и заглавията им
  const own = strings([L.title, L.feel]);
  assert.deepEqual(own.filter((x) => zn.luxStrip(x) !== x), []);
});

test("built produkt block carries the premium sections and switches them on only for theme lux", () => {
  execFileSync("node", ["scripts/build-zdravets.mjs"], { cwd: root, stdio: "pipe" });
  const html = fs.readFileSync(path.join(root, "landing/zdravets/produkt.html"), "utf8");
  for (const c of ["lx-trust", "lx-problem", "lx-truth", "lx-origin", "lx-feel", "lx-ritual", "lx-expect", "lx-honest"]) assert.ok(html.includes(`class="${c}`), `missing ${c}`);
  assert.match(html, /d\.theme === 'lux'/);
  assert.match(html, /classList\.toggle\('lx'/);
  assert.match(html, /luxClean\(root\)/);
  assert.match(html, /\.bvp\.lx /); // стиловете са само под .lx – другите продукти не се променят
});

test("about: what it is, what it is good for and who it is for – as premium brands open their product pages", () => {
  const a = L.about || {};
  assert.deepEqual([a.what && a.what[0], a.good && a.good[0], a.who && a.who[0]], ["Какво е", "За какво е добър", "За кого е"]);
  assert.match(a.what[1], /без вода/); assert.match(a.what[1], /телешка лой/);
  assert.ok(Array.from(a.good[1]).length >= 3 && Array.from(a.good[1]).length <= 4);
  assert.match(a.who[1], /суха/); assert.match(a.who[1], /зряла/); assert.match(a.who[1], /мазна кожа/); // и за кого не е
  assert.deepEqual(strings(a).filter((x) => zn.luxStrip(x) !== x), []);
});

test("built produkt block carries the about block", () => {
  execFileSync("node", ["scripts/build-zdravets.mjs"], { cwd: root, stdio: "pipe" });
  assert.ok(fs.readFileSync(path.join(root, "landing/zdravets/produkt.html"), "utf8").includes('class="lx-about'));
});
