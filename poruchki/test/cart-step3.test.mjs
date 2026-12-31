// Количките: третото (последно) напомняне, „отворен ли е имейлът“ и числата по стъпка (изпратени, отворени, поръчки).
// Навън не излиза нищо: SMS и имейл отиват в заместители, които само записват какво е тръгнало.
import test, { after, before, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { NetlifyDB } from "@netlify/database-dev";
import { closeDatabase, one, q } from "../netlify/lib/db.mts";
import { setEmailFetch, saveEmailSettings } from "../netlify/lib/email.mts";
import { setSmsFetch } from "../netlify/lib/sms.mts";
import { withCompany } from "../netlify/lib/tenant.mts";
import { smsLabel } from "../netlify/lib/calls.mts";
import * as R from "../netlify/lib/reminders.mts";

const far = () => Date.now() + 60000;
const mails = [];
const texts = [];
let db;
let n = 0;

/** An unfinished order `hours` old; `done` – the automatic steps it already got. */
async function cart(shop, hours, done = [], extra = {}) {
  n++;
  const l = { shop, sid: `cart${String(n).padStart(6, "0")}`, name: "Иво Петров", phone: `08881${String(n).padStart(5, "0")}`, email: `c${n}@example.test`, cart: JSON.stringify(["Гел · 1 · 19,90 €"]), total: "24,40 €", page: "/gel", ...extra };
  const keys = Object.keys(l);
  const r = await one(
    `INSERT INTO leads (${keys.join(",")}, first_at, last_at) VALUES (${keys.map((_, i) => `$${i + 1}`).join(",")}, now() - make_interval(mins => $${keys.length + 1}), now() - make_interval(mins => $${keys.length + 1})) RETURNING id`,
    [...Object.values(l), Math.round(hours * 60)],
  );
  for (const step of done) await q("INSERT INTO lead_messages (lead_id, channel, step, text, ok, at) VALUES ($1, 'email', $2, 'x', true, now() - interval '1 hour')", [r.id, step]);
  return { id: Number(r.id), ...l };
}
const history = async (id) => (await q("SELECT channel, step, ok FROM lead_messages WHERE lead_id = $1 ORDER BY id", [id])).map((m) => `${m.channel}:${m.step}:${m.ok}`);
const mailTo = (c) => mails.filter((m) => m.to[0].email === c.email);
const inFirm = (fn) => withCompany(1, fn);
/** Back to the starting settings of the firm, then the given ones. */
const settings = (s) =>
  inFirm(async () => {
    await q("DELETE FROM settings WHERE key = 'cart_reminders@1'");
    return R.saveReminderSettings({ auto: true, step1: { after: 30, sms: false, email: true }, step2: { on: true, after: 24, sms: false, email: true }, ...s });
  });

before(async () => {
  db = new NetlifyDB({ logger: () => {} });
  process.env.NETLIFY_DB_URL = await db.start();
  process.env.SECRET_KEY = "a local test key which is long enough for encryption";
  process.env.REMINDER_HOURS = "0-24";
  process.env.SMSAPI_TOKEN = "sms-token";
  process.env.URL = "https://od.test";
  globalThis.Netlify = { env: { get: (k) => process.env[k] } };
  setEmailFetch(async (url, init = {}) => {
    if (String(url).endsWith("/account")) return Response.json({});
    mails.push(JSON.parse(init.body));
    return Response.json({ messageId: "m" });
  });
  setSmsFetch(async (_url, init = {}) => {
    const b = Object.fromEntries(new URLSearchParams(String(init.body)));
    texts.push(b);
    return Response.json({ count: 1, list: [{ id: "s1", points: 0.16, parts: 1, status: "QUEUE" }] });
  });
  await db.applyMigrations("netlify/database/migrations");
  await q(`INSERT INTO companies (id, name) VALUES (2, 'Друга') ON CONFLICT DO NOTHING`);
  await q(`INSERT INTO shops (id, label, domain, region, currency, company_id) VALUES ('bg','Гел BG','shop.test','bg','EUR',1), ('hu','Тест HU','hu.test','abroad','HUF',1), ('other','Чужд','other.test','bg','EUR',2)
           ON CONFLICT (id) DO UPDATE SET label = EXCLUDED.label, domain = EXCLUDED.domain, region = EXCLUDED.region, currency = EXCLUDED.currency, company_id = EXCLUDED.company_id`);
  await inFirm(() => saveEmailSettings({ key: "k", fromEmail: "shop@example.test", fromName: "Магазин" }));
  await withCompany(2, () => saveEmailSettings({ key: "k", fromEmail: "other@example.test", fromName: "Друг" }));
});
beforeEach(async () => {
  mails.length = 0;
  texts.length = 0;
  await q("DELETE FROM leads");
  await q("DELETE FROM orders");
});
after(async () => {
  setEmailFetch(null);
  setSmsFetch(null);
  await closeDatabase();
  await db.stop();
});

test("the third reminder stays off until the owner switches it on", async () => {
  const s = await settings({});
  const old = await cart("bg", 50, ["auto1", "auto2"]);
  const r = await inFirm(() => R.runCartReminders(far()));
  assert.equal(s.step3.on, false);
  assert.equal(mailTo(old).length, 0);
  assert.equal(r.auto3, 0);
});

test("switched on, the third reminder goes once, only after its hours, with the last-reminder letter", async () => {
  await settings({ step3: { on: true, after: 48, sms: false, email: true }, lastSubject: "Последно, {име}", lastText: "Последно: {линк}" });
  const old = await cart("bg", 50, ["auto1", "auto2"]);
  const young = await cart("bg", 30, ["auto1", "auto2"]);

  const first = await inFirm(() => R.runCartReminders(far()));
  const again = await inFirm(() => R.runCartReminders(far()));

  assert.deepEqual(first, { auto1: 0, auto2: 0, auto3: 1, failed: 0 });
  assert.deepEqual(again, { auto1: 0, auto2: 0, auto3: 0, failed: 0 });
  assert.equal(mailTo(old).length, 1);
  assert.equal(mailTo(old)[0].subject, "Последно, Иво");
  assert.match(mailTo(old)[0].textContent, /^Последно: https:\/\/shop\.test\/gel\n/);
  // As velik.ai's letters: the shop is the sender (not the firm), the letter is its card and the way back is one button.
  assert.equal(mailTo(old)[0].sender.name, "shop.test");
  assert.match(mailTo(old)[0].htmlContent, />shop\.test<\/td>/);
  assert.match(mailTo(old)[0].htmlContent, /<a href="https:\/\/shop\.test\/gel"[^>]*>Завърши поръчката<\/a>/);
  assert.equal(mailTo(young).length, 0);
  assert.deepEqual((await history(old.id)).at(-1), "email:auto3:true");
  assert.equal(texts.length, 0, "no SMS when the step is e-mail only");
});

test("the first two reminders keep their own letter", async () => {
  await settings({ step3: { on: true, after: 48, sms: false, email: true }, emailSubject: "Първо, {име}", lastSubject: "Последно, {име}" });
  const fresh = await cart("bg", 1);
  await inFirm(() => R.runCartReminders(far()));
  assert.deepEqual(mailTo(fresh).map((m) => m.subject), ["Първо, Иво"]);
});

test("the third reminder by SMS uses the SMS text and the customer's number", async () => {
  await settings({ step3: { on: true, after: 48, sms: true, email: false }, sms: "Количката чака: {линк}" });
  const old = await cart("bg", 49, ["auto1", "auto2"], { phone: "0888 123 456" });
  await inFirm(() => R.runCartReminders(far()));
  assert.deepEqual(texts.map((t) => [t.to, t.message]), [["359888123456", "Количката чака: https://shop.test/gel"]]);
  assert.equal(mailTo(old).length, 0);
  assert.deepEqual((await history(old.id)).at(-1), "sms:auto3:true");
});

test("a shop abroad gets the last reminder in its own language", async () => {
  await settings({ step3: { on: true, after: 48, sms: false, email: true }, lastSubject: "BG последно", langs: { hu: { lastSubject: "HU utolsó", lastText: "HU: {линк} · {сума}" } } });
  const hu = await cart("hu", 50, ["auto1", "auto2"], { total: "14 980 Ft", page: "/gel" });
  const bg = await cart("bg", 50, ["auto1", "auto2"]);
  await inFirm(() => R.runCartReminders(far()));
  assert.equal(mailTo(hu)[0].subject, "HU utolsó");
  assert.match(mailTo(hu)[0].textContent, /^HU: https:\/\/hu\.test\/gel · 14 980 Ft\n/);
  assert.equal(mailTo(bg)[0].subject, "BG последно");
});

test("every language has a ready last reminder that leads back to the order", () => {
  for (const lang of ["bg", "sk", "sl", "hu", "cs", "pl", "ro", "el", "hr"]) {
    const t = R.textsFor(R.DEFAULT_REMINDERS, lang);
    assert.ok(t.lastSubject && t.lastSubject.trim(), `${lang}: a subject`);
    assert.ok(t.lastText.includes("{линк}"), `${lang}: the link`);
    assert.ok(t.lastText.includes("{количка}") && t.lastText.includes("{сума}"), `${lang}: what was in the cart`);
    assert.notEqual(t.lastText, t.emailText, `${lang}: not a copy of the first letter`);
  }
});

test("settings the third reminder could never work with are refused", async () => {
  const base = { step3: { on: true, after: 48, sms: false, email: true } };
  const refused = [
    [{ step3: { on: true, after: 24, sms: false, email: true } }, /по-късно от второто/],
    [{ step2: { on: false }, step1: { after: 300 }, step3: { on: true, after: 5, sms: false, email: true } }, /по-късно от първото/],
    [{ step3: { on: true, after: 48, sms: false, email: false } }, /SMS или имейл/],
    [{ ...base, lastText: "без връзка към поръчката" }, /\{линк\}/],
    [{ ...base, langs: { sk: { lastText: "bez odkazu" } } }, /словашки.*\{линк\}/],
  ];
  for (const [input, why] of refused) await assert.rejects(() => settings(input), why, JSON.stringify(input));
  // Without the second reminder the third only has to come after the first.
  const s = await settings({ step2: { on: false }, step3: { on: true, after: 12, sms: false, email: true } });
  assert.equal(s.step3.after, 12);
  // A cart is forgotten after 72 hours – a later reminder would never go.
  assert.equal((await settings({ step3: { on: true, after: 500, sms: false, email: true } })).step3.after, 71);
});

test("an e-mail reminder carries a tiny picture; loading it marks the letter opened – once", async () => {
  const { default: openPicture } = await import("../netlify/functions/email-open.mts");
  await settings({});
  const c = await cart("bg", 1);
  await inFirm(() => R.remind(c.id, "email", {}, "manual", null));
  const m = mailTo(c)[0];
  const key = /<img src="https:\/\/od\.test\/e\/([A-Za-z0-9_-]{16})\.gif"/.exec(m.htmlContent)?.[1];
  assert.ok(key, "the picture is in the HTML of the letter");
  assert.ok(!m.textContent.includes("/e/"), "and not in its plain text");
  const row = () => one("SELECT opened_at FROM lead_messages WHERE lead_id = $1", [c.id]);
  assert.equal((await row()).opened_at, null);

  const res = await openPicture(new Request(`https://od.test/e/${key}.gif`));
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("content-type"), "image/gif");
  assert.match(res.headers.get("cache-control"), /no-store/);
  assert.equal(Buffer.from(await res.arrayBuffer()).subarray(0, 6).toString("latin1"), "GIF89a");
  const at = (await row()).opened_at;
  assert.ok(at, "opened");

  await q("UPDATE lead_messages SET opened_at = opened_at - interval '2 hours' WHERE lead_id = $1", [c.id]);
  const early = (await row()).opened_at;
  await openPicture(new Request(`https://od.test/e/${key}.gif`));
  assert.deepEqual((await row()).opened_at, early, "a later opening keeps the first moment");
});

test("the picture never tells whether a key exists, and changes nothing for a wrong one", async () => {
  const { default: openPicture } = await import("../netlify/functions/email-open.mts");
  await settings({});
  const c = await cart("bg", 1);
  await inFirm(() => R.remind(c.id, "email", {}, "manual", null));
  for (const path of ["/e/AAAAAAAAAAAAAAAA.gif", "/e/short.gif", "/e/", "/e/%27%20OR%201=1.gif"]) {
    const res = await openPicture(new Request(`https://od.test${path}`));
    assert.equal(res.status, 200, path);
    assert.equal(res.headers.get("content-type"), "image/gif", path);
  }
  // A mail scanner that only checks the address (HEAD) is not a person reading the letter.
  const key = /\/e\/([A-Za-z0-9_-]{16})\.gif/.exec(mailTo(c)[0].htmlContent)[1];
  assert.equal((await openPicture(new Request(`https://od.test/e/${key}.gif`, { method: "HEAD" }))).status, 200);
  assert.equal((await one("SELECT count(*)::int AS n FROM lead_messages WHERE opened_at IS NOT NULL")).n, 0);
  assert.equal((await openPicture(new Request(`https://od.test/e/AAAAAAAAAAAAAAAA.gif`, { method: "POST" }))).status, 405);
});

test("an SMS has nothing to open", async () => {
  await settings({});
  const c = await cart("bg", 1);
  await inFirm(() => R.remind(c.id, "sms", {}, "manual", null));
  assert.deepEqual(await one("SELECT open_key, opened_at FROM lead_messages WHERE lead_id = $1", [c.id]), { open_key: null, opened_at: null });
});

test("the numbers per reminder: sent, opened and the orders that followed – each order once, to the last reminder before it", async () => {
  await settings({});
  let k = 0;
  /** A reminder `hoursAgo`; e-mails are tracked unless `tracked: false` (sent before opens were counted). */
  const msg = (lead, step, channel, hoursAgo, o = {}) =>
    q("INSERT INTO lead_messages (lead_id, channel, step, text, ok, error, open_key, opened_at, at) VALUES ($1, $2, $3, 'x', $4, $5, $6, $7, now() - make_interval(mins => $8))", [
      lead.id, channel, step, o.ok ?? true, o.error ?? null,
      channel === "email" && o.tracked !== false && (o.ok ?? true) ? `k${String(++k).padStart(15, "0")}` : null,
      o.opened ? new Date() : null, Math.round(hoursAgo * 60),
    ]);
  const order = (lead, hoursAgo, total, extra = {}) => {
    const o = { shop: lead.shop, cb_id: ++n, order_no: String(1000 + n), cb_status: "pending", customer_name: lead.name, phone: lead.phone, email: lead.email, items: "[]", currency: "EUR", sub_total: total, shipping: 0, discount: 0, total, fx: 1, total_eur: total, ...extra };
    const keys = Object.keys(o);
    return q(`INSERT INTO orders (${keys.join(",")}, ordered_at, day) VALUES (${keys.map((_, i) => `$${i + 1}`).join(",")}, now() - make_interval(mins => $${keys.length + 1}), current_date)`, [...Object.values(o), Math.round(hoursAgo * 60)]);
  };

  // A: the first reminder by SMS and e-mail (opened), then an order – one order for step 1, not two.
  const a = await cart("bg", 40);
  await msg(a, "auto1", "sms", 39);
  await msg(a, "auto1", "email", 39, { opened: true });
  await order(a, 38, 20);
  // B: bought after the second reminder – the order goes to step 2 only.
  const b = await cart("bg", 40);
  await msg(b, "auto1", "email", 39);
  await msg(b, "auto2", "email", 16, { opened: true });
  await order(b, 15, 30);
  // C: all three, no order.
  const c = await cart("bg", 60);
  await msg(c, "auto1", "email", 59);
  await msg(c, "auto2", "email", 36);
  await msg(c, "auto3", "email", 12);
  // D: the first one failed; for the second there was no way to send it (a mark, not a failure).
  const d = await cart("bg", 30);
  await msg(d, "auto1", "email", 29, { ok: false, error: "bad address" });
  await msg(d, "auto2", "sms", 5, { ok: false, error: "няма как да се прати" });
  // E: a message by hand after the customer had already ordered – brought nothing.
  const e = await cart("bg", 20);
  await order(e, 10, 50);
  await msg(e, "manual", "sms", 5);
  // F: an old letter without the picture, then an order that was refused – not a sale.
  const f = await cart("bg", 40);
  await msg(f, "auto1", "email", 39, { tracked: false });
  await order(f, 30, 99, { canceled_at: new Date(), cancel_reason: "отказана" });
  // Another firm's numbers stay there.
  const x = await cart("other", 40);
  await msg(x, "auto1", "email", 39, { opened: true });
  await order(x, 38, 70);

  const mine = await inFirm(() => R.reminderStats());
  const theirs = await withCompany(2, () => R.reminderStats());

  assert.equal(mine.days, 30);
  assert.deepEqual(mine.steps, [
    { step: "auto1", sent: 5, sms: 1, email: 4, tracked: 3, opened: 1, failed: 1, orders: 1, sum: 20 },
    { step: "auto2", sent: 2, sms: 0, email: 2, tracked: 2, opened: 1, failed: 0, orders: 1, sum: 30 },
    { step: "auto3", sent: 1, sms: 0, email: 1, tracked: 1, opened: 0, failed: 0, orders: 0, sum: 0 },
    { step: "manual", sent: 1, sms: 1, email: 0, tracked: 0, opened: 0, failed: 0, orders: 0, sum: 0 },
  ]);
  assert.deepEqual(theirs.steps[0], { step: "auto1", sent: 1, sms: 0, email: 1, tracked: 1, opened: 1, failed: 0, orders: 1, sum: 70 });
});

test("the SMS journal names the third reminder", () => {
  assert.equal(smsLabel("cart:auto3"), "Количка – 3-то напомняне");
});
