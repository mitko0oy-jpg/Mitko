// Отзивите: линкът, страницата без вход, един отговор на поръчка, списъкът в OrderDesk.
import test, { after, before, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { NetlifyDB } from "@netlify/database-dev";
import { closeDatabase, one, q } from "../netlify/lib/db.mts";
import { withCompany } from "../netlify/lib/tenant.mts";
import * as R from "../netlify/lib/reviews.mts";
import page from "../netlify/functions/review-page.mts";

let db;
let n = 0;
const inFirm = (fn) => withCompany(1, fn);
const ctx = { ip: "127.0.0.1" };
const get = (t, ip = ctx) => page(new Request(`https://od.test/r/${t}`), ip);
const post = (t, body) => page(new Request(`https://od.test/r/${t}`, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body }), ctx);
const row = (o) => one("SELECT rating, text, publish, first_name, answered_at FROM order_reviews WHERE order_id = $1", [o.id]);

async function order(shop, extra = {}) {
  n++;
  const o = { shop, cb_id: n, order_no: String(700 + n), cb_status: "completed", customer_name: "Мария <b>Петрова</b>", phone: "0888000111", email: `r${n}@example.test`, items: JSON.stringify([{ name: "Гел <script>", qty: 1, total: 20 }]), currency: "EUR", sub_total: 20, shipping: 4.9, discount: 0, total: 24.9, fx: 1, total_eur: 24.9, ...extra };
  const keys = Object.keys(o);
  const r = await one(`INSERT INTO orders (${keys.join(",")}, ordered_at, day) VALUES (${keys.map((_, i) => `$${i + 1}`).join(",")}, now() - interval '9 days', current_date) RETURNING id`, Object.values(o));
  return { id: Number(r.id), ...o };
}
const tokenOf = async (o) => (await inFirm(() => R.reviewLink(o.id))).split("/r/")[1];

before(async () => {
  db = new NetlifyDB({ logger: () => {} });
  process.env.NETLIFY_DB_URL = await db.start();
  process.env.SECRET_KEY = "a local test key which is long enough for encryption";
  process.env.URL = "https://od.test";
  globalThis.Netlify = { env: { get: (k) => process.env[k] } };
  await db.applyMigrations("netlify/database/migrations");
  await q(`INSERT INTO companies (id, name) VALUES (2, 'Друга') ON CONFLICT DO NOTHING`);
  await q(`INSERT INTO shops (id, label, domain, region, currency, company_id) VALUES ('bg','Гел BG','shop.test','bg','EUR',1), ('sk','Vcelijed SK','vcelijed.test','abroad','EUR',1), ('other','Чужд','other.test','bg','EUR',2)
           ON CONFLICT (id) DO UPDATE SET label = EXCLUDED.label, domain = EXCLUDED.domain, region = EXCLUDED.region, currency = EXCLUDED.currency, company_id = EXCLUDED.company_id`);
});
beforeEach(async () => {
  await q("DELETE FROM orders");
  await q("DELETE FROM rate_hits");
});
after(async () => {
  await closeDatabase();
  await db.stop();
});

test("the review link is personal, stays the same while it is valid, and is only for the firm's own order", async () => {
  const o = await order("bg");
  const foreign = await order("other");
  const a = await inFirm(() => R.reviewLink(o.id));
  const b = await inFirm(() => R.reviewLink(o.id));
  assert.match(a, /^https:\/\/od\.test\/r\/[A-Za-z0-9]{16}$/);
  assert.equal(a, b);
  await assert.rejects(() => inFirm(() => R.reviewLink(foreign.id)));
});

test("opening the page shows the order without contacts and changes nothing", async () => {
  const o = await order("bg");
  const t = await tokenOf(o);
  const res = await get(t);
  const html = await res.text();
  assert.equal(res.status, 200);
  assert.match(res.headers.get("content-security-policy"), /default-src 'none'/);
  assert.match(res.headers.get("cache-control"), /no-store/);
  assert.ok(html.includes("Мария") && html.includes("Гел &lt;script&gt;") && html.includes("shop.test"));
  assert.ok(!html.includes("<script") && !html.includes("Петрова") && !html.includes("0888000111") && !html.includes("example.test"));
  assert.ok(html.includes('name="rating"') && html.includes('name="publish"') && html.includes('name="text"'));
  assert.equal((await row(o)).answered_at, null);
});

test("a wrong, short or expired link is not a page", async () => {
  const o = await order("bg");
  const t = await tokenOf(o);
  assert.equal((await get("x".repeat(16))).status, 404);
  assert.equal((await get("short")).status, 404);
  await q("UPDATE order_reviews SET expires_at = now() - interval '1 minute' WHERE order_id = $1", [o.id]);
  assert.equal((await get(t)).status, 404);
  assert.equal((await post(t, "rating=5")).status, 404);
  assert.equal((await row(o)).rating, null);
});

test("a review needs a rating from 1 to 5", async () => {
  const o = await order("bg");
  const t = await tokenOf(o);
  for (const body of ["text=%D0%B4%D0%BE%D0%B1%D1%80%D0%BE", "rating=0", "rating=6", "rating=abc"]) {
    const res = await post(t, body);
    assert.equal(res.status, 400, body);
    assert.match(await res.text(), /Моля, изберете оценка/);
  }
  assert.equal((await row(o)).answered_at, null);
});

test("the review is kept once: rating, text, consent and the first name; a second answer changes nothing", async () => {
  const o = await order("bg");
  const t = await tokenOf(o);
  const long = "я".repeat(1500);
  const first = await post(t, `rating=4&publish=on&text=${encodeURIComponent("<b>Помогна</b> ми. " + long)}`);
  const html = await first.text();
  assert.equal(first.status, 200);
  assert.match(html, /Благодарим Ви!/);
  assert.ok(!html.includes("<b>Помогна"), "the customer's text is never echoed as HTML");
  const saved = await row(o);
  assert.deepEqual([saved.rating, saved.publish, saved.first_name, saved.text.length, saved.text.startsWith("<b>Помогна</b> ми.")], [4, true, "Мария", 1000, true]);

  const again = await post(t, "rating=1&text=%D0%B4%D1%80%D1%83%D0%B3%D0%BE");
  assert.equal(again.status, 200);
  assert.match(await again.text(), /Вече получихме отзива Ви/);
  assert.deepEqual([(await row(o)).rating, (await row(o)).publish], [4, true]);
  assert.match(await (await get(t)).text(), /Вече получихме отзива Ви/);
});

test("without the tick the review is not for publishing", async () => {
  const o = await order("bg");
  await post(await tokenOf(o), "rating=5&text=ok");
  assert.equal((await row(o)).publish, false);
});

test("a shop abroad gets the page in its language", async () => {
  const o = await order("sk", { customer_name: "Jana Nováková" });
  const html = await (await get(await tokenOf(o))).text();
  assert.match(html, /<html lang="sk">/);
  assert.match(html, /Ako ste spokojní s objednávkou\?/);
  assert.match(html, /Odoslať recenziu/);
  assert.ok(html.includes("Jana") && !html.includes("Nováková"));
});

test("every language has the words of the page", () => {
  const keys = Object.keys(R.REVIEW_UI.bg);
  for (const lang of ["bg", "sk", "sl", "hu", "cs", "pl", "ro", "el", "hr"])
    for (const k of keys) assert.ok(String(R.REVIEW_UI[lang][k] || "").trim(), `${lang}.${k}`);
});

test("too many requests from one address in a minute are slowed down", async () => {
  const o = await order("bg");
  const t = await tokenOf(o);
  const busy = { ip: "10.9.8.7" };
  let last;
  for (let i = 0; i < 61; i++) last = await get(t, busy);
  assert.equal(last.status, 429);
  assert.equal((await get(t)).status, 200, "another address is not affected");
});
