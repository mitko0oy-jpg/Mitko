// Продаващите текстове на двете страници с берберин на zdravets.eu: „Лепенки за контрол на апетита“ (apetit)
// и „Лепенки с берберин за апетит и метаболизъм“ (berberin).
// Правилото: силно, директно копи – но без обещания за отслабване, без медицински твърдения и без измислени числа.
// Пуска се самостоятелно: node --test test/zdravets-plastiri.test.mjs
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
    location: { pathname: "/plastiri-berberin", search: "", hash: "" },
  });
  ctx.window = ctx;
  vm.runInContext(`${src}\n;globalThis.__zn = { PRODUCTS, CONFIG, SMILE };`, ctx);
  return ctx.__zn;
}

const zn = loadZdravets();
const IDS = ["apetit", "berberin"];
const P = (id) => zn.PRODUCTS.find((p) => p.id === id);
const S = (id) => zn.SMILE[id];

function strings(v, out = []) {
  if (typeof v === "string") out.push(v);
  else if (Array.isArray(v)) v.forEach((x) => strings(x, out));
  else if (v && typeof v === "object") Object.values(v).forEach((x) => strings(x, out));
  return out;
}

// Продаващите полета – всичко, което сме писали като реклама. Предупрежденията (caution, who.no) и честните
// отговори във въпросите са отделно: там думи като „лекарства за кръвна захар“ и „отслабване“ са нужни.
const selling = (id) => {
  const p = P(id), s = S(id);
  return strings([p.short, p.bullets, p.ingredients, s.title, s.hook, s.over, s.checks, s.plus, s.ings, s.gains, s.ticker, s.ba, s.story, s.mech, s.expect, s.who && s.who.yes]);
};

// не обещаваме отслабване, не говорим за болести и лекарства, не твърдим „доказано“
const BANNED = /отслаб|килограм|\bкг\b|изгаря|топи|стопя|кръвна(та)? захар|диабет|инсулин|оземпик|ozempic|glp|лекува|лечени|изцел|клинично|доказан|гарантиран|100\s?%|чудо/i;

for (const id of IDS) {
  test(`${id}: price, store number and label facts are untouched`, () => {
    const p = P(id);
    assert.equal(p.price, 12.9); // от 12.12.2026 (преди 14,90 €)
    assert.equal(p.store, id === "apetit" ? 13 : 14);
    assert.equal(p.size, "30 пластира · за 1 месец");
    assert.deepEqual(Array.from(p.ingredients, (x) => x[0]), id === "apetit"
      ? ["Берберин", "Екстракт от нар", "Екстракт от канела", "L-глутамин", "Витамини от група B"]
      : ["Берберин", "Екстракт от нар", "Екстракт от канела", "Витамини от група B"]);
    assert.match(p.caution, /попитай лекаря/); // предупреждението остава
  });

  test(`${id}: selling copy makes no weight-loss, medical or „proven“ claims`, () => {
    const bad = selling(id).filter((t) => BANNED.test(t));
    assert.deepEqual(bad, []);
  });

  test(`${id}: the big promise is up front and leans on the 30-day guarantee`, () => {
    const s = S(id);
    assert.equal(zn.CONFIG.guaranteeDays, 30);
    assert.match(s.hook, /30 дни/);
    assert.match(s.hook, /връщаме/);
    assert.match(s.hook, /\?/); // започва от проблема на човека
    assert.ok(s.checks.length >= 4 && s.checks.length <= 5);
    assert.match(s.checks[0], /^За /); // първата отметка е полза, не характеристика
  });

  test(`${id}: every ingredient says what it is, its role and why it is in the patch`, () => {
    const p = P(id), s = S(id);
    assert.equal(s.ings.length, p.ingredients.length);
    s.ings.forEach(([name, text, more], i) => {
      assert.ok(name && text.length >= 60, `${id} ingredient ${i} short text too thin: ${text}`);
      assert.ok(more && more.role && more.role.length <= 28, `${id} ingredient ${i} has no role label`);
      assert.ok(more.deep && more.deep.length >= 120, `${id} ingredient ${i} has no detailed text`);
      assert.ok(Array.isArray(more.facts) && more.facts.length === 3, `${id} ingredient ${i} needs three facts`);
    });
    assert.match(s.ings[0][2].role, /Основна/);
    // описанията в магазина също казват какво прави съставката, не само какво е
    p.ingredients.forEach(([n, d]) => assert.ok(d.length >= 40, `${n}: ${d}`));
  });

  test(`${id}: B vitamins carry the metabolism wording that is allowed for them`, () => {
    const b = S(id).ings.find(([n]) => /Витамини B/.test(n));
    assert.match(b[1], /допринасят за нормалния енергиен метаболизъм/);
  });

  test(`${id}: benefits and features are separate lists`, () => {
    const g = S(id).gains;
    assert.ok(g && g.h2);
    assert.ok(g.bens.length >= 4 && g.bens.length <= 5);
    g.bens.forEach(([h, t]) => assert.ok(h && t && t.length >= 40));
    assert.ok(g.feats.length >= 5);
    assert.ok(g.feats.some((t) => /30 пластира/.test(t)));
    assert.ok(g.feats.some((t) => /8 часа/.test(t)));
    assert.ok(g.feats.some((t) => /гаранция/.test(t)));
  });

  test(`${id}: how the patch works is told for this product, in four steps`, () => {
    const m = S(id).mech;
    assert.equal(m.steps.length, 4);
    assert.match(strings(m.steps).join(" "), /берберин/i);
    assert.match(strings(m.steps).join(" "), /през кожата/);
    assert.match(strings(m.steps).join(" "), /8 часа/);
    assert.ok(m.layers && m.layers.length === 3); // трите слоя остават
  });

  test(`${id}: who it is for, what to expect and the honest answers are on the page`, () => {
    const s = S(id);
    assert.ok(s.who.yes.length >= 4 && s.who.no.length >= 3);
    assert.match(s.who.no.join(" "), /бременн/);
    assert.match(s.who.no.join(" "), /лекар/);
    assert.equal(s.expect.items.length, 3);
    const faq = s.faq.map((x) => x[1] + " " + x[2]).join(" ");
    assert.match(faq, /Ще отслабна ли/); // казваме го честно
    assert.match(faq, /не са средство за отслабване/);
    assert.match(faq, /през устата/); // проучванията за берберина са с прием през устата
    for (const k of ["gains", "who", "expect", "mech", "deep"]) assert.ok(s.order.includes(k), `order lacks ${k}`);
    assert.ok(s.order.indexOf("gains") < s.order.indexOf("mech")); // първо ползите, после как става
  });
}

test("the other patch pages keep the shared order and texts", () => {
  const e = zn.SMILE.energy;
  assert.equal(e.gains, undefined);
  assert.equal(e.mech.h2, "Как действа пластирът?");
});

test("built produkt block renders the benefits block and the ingredient roles", () => {
  execFileSync("node", ["scripts/build-zdravets.mjs"], { cwd: root, stdio: "pipe" });
  const html = fs.readFileSync(path.join(root, "landing/zdravets/produkt.html"), "utf8");
  assert.ok(html.includes('class="sm-sec sm-gains"'), "no benefits section");
  assert.ok(html.includes("data-sm-ing-r"), "the ingredient box has no role line");
  assert.ok(html.includes("sm-gains__feats"));
});
