// Имейли до клиента: „Поръчката е изпратена“ и поканата за отзив. Навън не излиза нищо – Brevo е заместен.
import test, { after, before, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { NetlifyDB } from "@netlify/database-dev";
import { closeDatabase, one, q } from "../netlify/lib/db.mts";
import { setEmailFetch, saveEmailSettings } from "../netlify/lib/email.mts";
import { withCompany } from "../netlify/lib/tenant.mts";
import * as M from "../netlify/lib/customer-mails.mts";
import openPicture from "../netlify/functions/email-open.mts";

const far = () => Date.now() + 60000;
const mails = [];
let refuse = "";
let down = ""; // "503" – the mail service answers with that status; "net" – it cannot be reached
let db;
let n = 0;
const inFirm = (fn) => withCompany(1, fn);
const mailTo = (email) => mails.filter((m) => m.to[0].email === email);

/** An order of a shop; `extra` overrides any column. */
async function order(shop, extra = {}) {
  n++;
  const o = { shop, cb_id: n, order_no: String(500 + n), cb_status: "pending", customer_name: "Мария Петрова", phone: `0888${String(100000 + n)}`, email: `c${n}@example.test`, items: JSON.stringify([{ name: "Гел за масаж", qty: 2, total: 20 }, { name: "Крем", qty: 1, total: 9 }]), currency: "EUR", sub_total: 29, shipping: 4.9, discount: 0, total: 33.9, fx: 1, total_eur: 33.9, ...extra };
  const keys = Object.keys(o);
  const r = await one(`INSERT INTO orders (${keys.join(",")}, ordered_at, day) VALUES (${keys.map((_, i) => `$${i + 1}`).join(",")}, now() - interval '3 days', current_date) RETURNING id`, Object.values(o));
  return { id: Number(r.id), ...o };
}
/** The courier took the parcel `hoursAgo`. */
async function ship(o, hoursAgo = 0.5, x = {}) {
  await q("UPDATE orders SET tracking_no = $2, courier = $3, tracking_url = $4, parcel_status = 'in_transit' WHERE id = $1", [o.id, x.no ?? `10516000${o.id}`, x.courier ?? "speedy", x.url ?? null]);
  // The database stamps "sent now" on a new waybill; the test moves it back.
  await q("UPDATE orders SET sent_at = now() - make_interval(mins => $2) WHERE id = $1", [o.id, Math.round(hoursAgo * 60)]);
}
/** The customer received the parcel `daysAgo`. */
const deliver = (o, daysAgo, status = "delivered") =>
  q("UPDATE orders SET parcel_status = $3, delivered_at = now() - make_interval(hours => $2) WHERE id = $1", [o.id, Math.round(daysAgo * 24), status]);
/** Fresh settings of the firm, switched on `ago` (an hour by default). */
async function settings(s, ago = "1 hour") {
  return inFirm(async () => {
    await q("DELETE FROM settings WHERE key = 'customer_mails@1'");
    const out = await M.saveMailSettings(s);
    await q(`UPDATE settings SET value = jsonb_set(jsonb_set(value, '{shipped,onAt}', to_jsonb((now() - $1::interval)::text)), '{review,onAt}', to_jsonb((now() - $1::interval)::text)) WHERE key = 'customer_mails@1'`, [ago]);
    return out;
  });
}
const run = () => inFirm(() => M.runCustomerMails(far()));
const log = async (o) => (await q("SELECT kind, tracking_no, ok FROM order_mails WHERE order_id = $1 ORDER BY id", [o.id])).map((r) => `${r.kind}:${r.tracking_no}:${r.ok}`);

before(async () => {
  db = new NetlifyDB({ logger: () => {} });
  process.env.NETLIFY_DB_URL = await db.start();
  process.env.SECRET_KEY = "a local test key which is long enough for encryption";
  process.env.REMINDER_HOURS = "0-24";
  process.env.URL = "https://od.test";
  globalThis.Netlify = { env: { get: (k) => process.env[k] } };
  setEmailFetch(async (url, init = {}) => {
    if (String(url).endsWith("/account")) return Response.json({});
    if (down === "net") throw new TypeError("fetch failed");
    if (down) return Response.json({ message: "try later" }, { status: Number(down) });
    const b = JSON.parse(init.body);
    if (refuse && b.to[0].email === refuse) return Response.json({ message: "bad address" }, { status: 400 });
    mails.push(b);
    return Response.json({ messageId: "m" });
  });
  await db.applyMigrations("netlify/database/migrations");
  await q(`INSERT INTO companies (id, name) VALUES (2, 'Друга') ON CONFLICT DO NOTHING`);
  await q(`INSERT INTO shops (id, label, domain, region, currency, company_id) VALUES ('bg','Гел BG','shop.test','bg','EUR',1), ('sk','Vcelijed SK','vcelijed.test','abroad','EUR',1), ('hu','Тест HU','hu.test','abroad','HUF',1), ('other','Чужд','other.test','bg','EUR',2)
           ON CONFLICT (id) DO UPDATE SET label = EXCLUDED.label, domain = EXCLUDED.domain, region = EXCLUDED.region, currency = EXCLUDED.currency, company_id = EXCLUDED.company_id`);
});
beforeEach(async () => {
  mails.length = 0;
  refuse = "";
  down = "";
  process.env.REMINDER_HOURS = "0-24";
  await q("DELETE FROM orders");
  await q("DELETE FROM settings WHERE key LIKE 'customer_mails@%' OR key LIKE 'email@%'");
  await inFirm(() => saveEmailSettings({ key: "k", fromEmail: "shop@example.test", fromName: "Фирмата" }));
});
after(async () => {
  setEmailFetch(null);
  await closeDatabase();
  await db.stop();
});

test("nothing goes until the owner switches a letter on for a shop", async () => {
  const s = await inFirm(() => M.mailSettings());
  const o = await order("bg");
  await ship(o);
  assert.deepEqual([s.shipped.on, s.review.on, s.review.days], [false, false, 7]);
  assert.deepEqual(await run(), { skipped: "off" });
  assert.equal(mails.length, 0);
});

test("switching on needs a connected e-mail and a shop of the firm", async () => {
  await assert.rejects(() => settings({ shipped: { on: true, shops: ["other", "няма-такъв"] } }), /магазин/);
  await q("DELETE FROM settings WHERE key LIKE 'email@%'");
  await assert.rejects(() => settings({ shipped: { on: true, shops: ["bg"] } }), /имейл/);
});

test("the courier took the parcel: one letter with the products, the sum on delivery and where to follow it", async () => {
  await settings({ shipped: { on: true, shops: ["bg"] } });
  const o = await order("bg");
  await ship(o, 0.5, { no: "1051600000017", courier: "speedy" });

  assert.deepEqual(await run(), { shipped: 1, review: 0, failed: 0 });
  assert.deepEqual(await run(), { shipped: 0, review: 0, failed: 0 });

  const [m] = mailTo(o.email);
  assert.equal(mailTo(o.email).length, 1);
  assert.equal(m.sender.name, "shop.test", "the customer sees the shop, not the firm");
  // The card: the shop in the band, the order in a box (the money once – in its strip), the tracking as the button.
  assert.match(m.htmlContent, /^<!DOCTYPE html>/);
  assert.match(m.htmlContent, />shop\.test<\/td>/);
  assert.match(m.htmlContent, /<h1[^>]*>Здравейте, Мария!<\/h1>/, "the greeting is the title – the subject is not said again");
  assert.ok(!m.htmlContent.includes(`>${m.subject}<`));
  assert.match(m.htmlContent, />Проследи пратката<\/a>/);
  assert.match(m.htmlContent, />Продукт<\/td><td[^>]*>Сума<\/td>/);
  assert.match(m.htmlContent, />Общо<\/td>/);
  assert.match(m.htmlContent, />Метод на плащане<\/td><td[^>]*>Наложен платеж<\/td>/);
  assert.match(m.htmlContent, />Доставка до<\/p>\s*<p[^>]*>Мария Петрова<\/p>/);
  assert.ok(!m.htmlContent.includes("• "), "the product lines are in the box");
  assert.equal(m.subject, "Поръчката Ви от shop.test е изпратена");
  assert.match(m.textContent, /^Здравейте, Мария!\n/);
  assert.match(m.textContent, /• Гел за масаж × 2\n• Крем × 1\n/);
  assert.match(m.textContent, /При получаване плащате 33,90 €\./);
  assert.match(m.textContent, /Товарителница: 1051600000017\n/);
  assert.ok(m.textContent.includes("https://www.speedy.bg/bg/track-shipment?shipmentNumber=1051600000017"));
  assert.ok(!m.textContent.includes("Петрова") && !m.textContent.includes("{"), "no family name, no unfilled field");
  assert.deepEqual(await log(o), ["shipped:1051600000017:true"]);
  const events = await q("SELECT kind, text FROM order_events WHERE order_id = $1", [o.id]);
  assert.deepEqual(events.map((e) => [e.kind, e.text]), [["email", `Имейл „Поръчката е изпратена“ до ${o.email}`]], "the team sees it in the order's history");
});

test("a paid order is told it is paid, and a parcel abroad gets the fulfilment's own tracking page", async () => {
  await settings({ shipped: { on: true, shops: ["bg", "sk"] } });
  const paid = await order("bg", { paid: true });
  const abroad = await order("sk", { customer_name: "Jana Nováková" });
  await ship(paid);
  await ship(abroad, 0.5, { no: "Z123456", courier: "packeta", url: "https://tracking.packeta.test/Z123456" });
  await run();
  assert.match(mailTo(paid.email)[0].textContent, /Поръчката е платена\./);
  assert.ok(!mailTo(paid.email)[0].textContent.includes("33,90"));
  const sk = mailTo(abroad.email)[0];
  assert.equal(sk.subject, "Vaša objednávka z vcelijed.test je na ceste");
  assert.match(sk.textContent, /^Dobrý deň, Jana!\n/);
  assert.match(sk.textContent, /Packeta/);
  assert.ok(sk.textContent.includes("https://tracking.packeta.test/Z123456"));
});

test("a new waybill for the same order is announced once more; the same one never twice", async () => {
  await settings({ shipped: { on: true, shops: ["bg"] } });
  const o = await order("bg");
  await ship(o, 0.5, { no: "111111111" });
  await run();
  await ship(o, 0.1, { no: "222222222" });
  await run();
  await run();
  assert.deepEqual(await log(o), ["shipped:111111111:true", "shipped:222222222:true"]);
  assert.equal(mailTo(o.email).length, 2);
});

test("who never gets the letter", async () => {
  await settings({ shipped: { on: true, shops: ["bg"] } });
  const cases = {
    "sent before it was switched on": await order("bg"),
    "no real address": await order("bg", { email: "0888@no.email" }),
    "a broken address": await order("bg", { email: "not-an-address" }),
    "imported from Middleware": await order("bg", { source: "middleware" }),
    "a blocked customer": await order("bg", { block_state: "blocked" }),
    "a shop that is not chosen": await order("sk"),
    "not taken by the courier yet": await order("bg"),
  };
  for (const [why, o] of Object.entries(cases)) if (why !== "not taken by the courier yet") await ship(o, why === "sent before it was switched on" ? 3 : 0.5);
  const other = await order("other");
  await ship(other);
  assert.deepEqual(await run(), { shipped: 0, review: 0, failed: 0 });
  assert.equal(mails.length, 0);
});

test("an address Brevo refuses is marked once and does not hold the others back", async () => {
  await settings({ shipped: { on: true, shops: ["bg"] } });
  const bad = await order("bg", { email: "bad@example.test" });
  const good = await order("bg");
  await ship(bad);
  await ship(good);
  refuse = "bad@example.test";
  assert.deepEqual(await run(), { shipped: 1, review: 0, failed: 1 });
  refuse = "";
  assert.deepEqual(await run(), { shipped: 0, review: 0, failed: 0 });
  assert.deepEqual(await log(bad), [`shipped:10516000${bad.id}:false`]);
  assert.equal(mailTo(good.email).length, 1);
});

test("nothing goes at night; it goes in the morning", async () => {
  await settings({ shipped: { on: true, shops: ["bg"] } });
  const o = await order("bg");
  await ship(o);
  // Allowed hours that do not include the present one (Sofia time).
  const hour = Number(new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Sofia", hour: "2-digit", hour12: false }).format(new Date())) % 24;
  process.env.REMINDER_HOURS = `${(hour + 2) % 24}-${((hour + 2) % 24) + 1}`;
  assert.deepEqual(await run(), { skipped: "night" });
  process.env.REMINDER_HOURS = "0-24";
  assert.equal((await run()).shipped, 1);
});

test("the owner's own wording wins over the ready text, per language", async () => {
  await settings({ shipped: { on: true, shops: ["bg", "sk"] }, texts: { bg: { shippedSubject: "Тръгна: {товарителница}" }, sk: { shippedText: "Ide: {проследяване}" } } });
  const bg = await order("bg");
  const sk = await order("sk");
  await ship(bg, 0.5, { no: "777" });
  await ship(sk, 0.5, { no: "Z9", courier: "packeta", url: "https://t.test/Z9" });
  await run();
  assert.equal(mailTo(bg.email)[0].subject, "Тръгна: 777");
  assert.match(mailTo(bg.email)[0].textContent, /^Здравейте, Мария!/, "the rest stays the ready text");
  assert.equal(mailTo(sk.email)[0].textContent, "Ide: https://t.test/Z9");
});

test("wording that loses the tracking or the review link is refused", async () => {
  await assert.rejects(() => settings({ texts: { bg: { shippedText: "Пратката тръгна." } } }), /\{проследяване\}/);
  await assert.rejects(() => settings({ texts: { sk: { reviewText: "Ďakujeme." } } }), /словашки.*\{отзив\}/);
});

test("every language has ready letters with the tracking and the review link", () => {
  for (const lang of ["bg", "sk", "sl", "hu", "cs", "pl", "ro", "el", "hr"]) {
    const t = M.MAIL_TEXTS[lang];
    assert.ok(t.shippedSubject.trim() && t.reviewSubject.trim(), `${lang}: subjects`);
    assert.ok(t.shippedText.includes("{проследяване}") && t.shippedText.includes("{товарителница}") && t.shippedText.includes("{плащане}"), `${lang}: the parcel`);
    assert.ok(t.reviewText.includes("{отзив}") && t.reviewText.includes("{указания}"), `${lang}: the review`);
  }
  assert.ok(!M.MAIL_TEXTS.hu.shippedText.includes("{име}") && !M.MAIL_TEXTS.hu.reviewSubject.includes("{име}"), "Hungarian greets without the name");
});

// ---- the invitation to leave a review ----
const INVITE = { review: { on: true, shops: ["bg"], days: 7 } };

test("a week after the parcel was received the customer is invited once, with the link to the review page", async () => {
  await settings({ ...INVITE, usage: { bg: "Нанасяйте два пъти дневно." } }, "40 days");
  const o = await order("bg");
  await deliver(o, 8);

  assert.deepEqual(await run(), { shipped: 0, review: 1, failed: 0 });
  assert.deepEqual(await run(), { shipped: 0, review: 0, failed: 0 });

  const [m] = mailTo(o.email);
  assert.equal(mailTo(o.email).length, 1);
  assert.equal(m.sender.name, "shop.test");
  assert.equal(m.subject, "Мария, как Ви се стори поръчката от shop.test?");
  assert.match(m.textContent, /• Гел за масаж × 2\n• Крем × 1\n/);
  assert.match(m.textContent, /\nНанасяйте два пъти дневно\.\n/);
  const token = (await one("SELECT token FROM order_reviews WHERE order_id = $1", [o.id])).token;
  assert.ok(m.textContent.includes(`\nhttps://od.test/r/${token}\n`), "the customer's own link");
  assert.match(m.textContent, /Отпишете се: https:\/\/od\.test\/api\/unsub\?/);
  assert.deepEqual(await log(o), ["review::true"]);
  const events = await q("SELECT kind, text FROM order_events WHERE order_id = $1", [o.id]);
  assert.deepEqual(events.map((e) => [e.kind, e.text]), [["email", `Имейл „Покана за отзив“ до ${o.email}`]]);
});

test("without usage notes for the shop their line is simply not there", async () => {
  await settings(INVITE, "40 days");
  const o = await order("bg");
  await deliver(o, 8);
  await run();
  const text = mailTo(o.email)[0].textContent;
  assert.ok(!text.includes("{") && !/\n\n\n/.test(text));
});

test("who is never invited", async () => {
  await settings(INVITE, "40 days");
  const again = await order("bg", { email: "twice@example.test" });
  const earlier = await order("bg", { email: "TWICE@example.test" });
  const answered = await order("bg");
  const out = await order("bg", { email: "out@example.test" });
  const cases = { "too early": [await order("bg"), 3], "too late": [await order("bg"), 30], returned: [await order("bg"), 8, "returned"], refused: [await order("bg"), 8, "refused"],
    "no real address": [await order("bg", { email: "0888@no.email" }), 8], "from Middleware": [await order("bg", { source: "middleware" }), 8], blocked: [await order("bg", { block_state: "blocked" }), 8],
    "shop not chosen": [await order("sk"), 8], "another firm": [await order("other"), 8], "opted out": [out, 8], "invited for another order 10 days ago": [again, 8], "already left a review": [answered, 8] };
  for (const [o, days, status] of Object.values(cases)) await deliver(o, days, status);
  await q("INSERT INTO optouts (company_id, contact) VALUES (1, 'out@example.test')");
  await q("INSERT INTO order_mails (order_id, kind, to_email, ok, at) VALUES ($1, 'review', $2, true, now() - interval '10 days')", [earlier.id, earlier.email]);
  await q("INSERT INTO order_reviews (order_id, token, expires_at, rating, answered_at) VALUES ($1, 'aaaaaaaaaaaaaaaa', now() + interval '9 days', 5, now())", [answered.id]);
  assert.deepEqual(await run(), { shipped: 0, review: 0, failed: 0 });
  assert.equal(mails.length, 0);
});

test("an order received before the invitations were switched on is left alone", async () => {
  await settings(INVITE, "5 days");
  const o = await order("bg");
  await deliver(o, 8);
  assert.equal((await run()).review, 0);
});

test("the same customer is invited again only after 60 days, and once for two orders in one run", async () => {
  await settings(INVITE, "90 days");
  const old = await order("bg", { email: "loyal@example.test" });
  const a = await order("bg", { email: "loyal@example.test" });
  const b = await order("bg", { email: "Loyal@example.test" });
  await q("INSERT INTO order_mails (order_id, kind, to_email, ok, at) VALUES ($1, 'review', $2, true, now() - interval '61 days')", [old.id, old.email]);
  await deliver(a, 9);
  await deliver(b, 8);
  assert.equal((await run()).review, 1);
  assert.equal((await run()).review, 0);
  assert.equal(mails.length, 1);
});

test("both letters carry the tiny picture; loading it marks that letter opened", async () => {
  await settings({ shipped: { on: true, shops: ["bg"] }, ...INVITE }, "40 days");
  const sent = await order("bg");
  const got = await order("bg");
  await ship(sent);
  await deliver(got, 8);
  await run();
  for (const o of [sent, got]) {
    const key = /<img src="https:\/\/od\.test\/e\/([A-Za-z0-9_-]{16})\.gif"/.exec(mailTo(o.email)[0].htmlContent)?.[1];
    assert.ok(key, "the picture is in the letter");
    const opened = () => one("SELECT opened_at FROM order_mails WHERE order_id = $1", [o.id]);
    assert.equal((await opened()).opened_at, null);
    assert.equal((await openPicture(new Request(`https://od.test/e/${key}.gif`))).status, 200);
    assert.ok((await opened()).opened_at);
  }
});

test("the numbers of each letter for 30 days: sent, opened, failed, and the reviews the invitations brought", async () => {
  let k = 0;
  const mail = async (shop, kind, o = {}) => {
    const ord = await order(shop);
    await q("INSERT INTO order_mails (order_id, kind, tracking_no, to_email, ok, error, open_key, opened_at, at) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, now() - make_interval(days => $9))", [
      ord.id, kind, kind === "shipped" ? "1" : "", ord.email, o.ok ?? true, o.error ?? null, (o.ok ?? true) && o.tracked !== false ? `m${String(++k).padStart(15, "0")}` : null, o.opened ? new Date() : null, o.daysAgo ?? 2,
    ]);
    if (o.rating) await q("INSERT INTO order_reviews (order_id, token, expires_at, rating, answered_at) VALUES ($1, $2, now() + interval '9 days', $3, now())", [ord.id, `t${String(ord.id).padStart(15, "0")}`, o.rating]);
    return ord;
  };
  await mail("bg", "shipped", { opened: true });
  await mail("bg", "shipped");
  await mail("sk", "shipped", { tracked: false }); // a letter from before the picture
  await mail("bg", "shipped", { ok: false, error: "bad address" });
  await mail("bg", "shipped", { ok: false, error: "невалиден имейл" }); // a mark, not a failure
  await mail("bg", "shipped", { daysAgo: 40 }); // too old
  await mail("other", "shipped", { opened: true }); // another firm
  await mail("bg", "review", { opened: true, rating: 5 });
  await mail("bg", "review", { opened: true, rating: 2 });
  await mail("bg", "review");
  await mail("bg", "review", { ok: false, error: "отписан" });
  // A review left from a link given by hand – no invitation, so not the invitations' doing.
  const byHand = await order("bg");
  await q("INSERT INTO order_reviews (order_id, token, expires_at, rating, answered_at) VALUES ($1, 'hhhhhhhhhhhhhhhh', now() + interval '9 days', 1, now())", [byHand.id]);

  assert.deepEqual(await inFirm(() => M.mailStats()), {
    days: 30,
    shipped: { sent: 3, tracked: 2, opened: 1, failed: 1 },
    review: { sent: 3, tracked: 3, opened: 2, failed: 0, answered: 2, avg: 3.5 },
  });
  assert.deepEqual((await withCompany(2, () => M.mailStats())).shipped, { sent: 1, tracked: 1, opened: 1, failed: 0 });
});

// ---- found in the final review ----
test("when the mail service is down, over its limit or unreachable, no letter is lost – it goes on the next run", async () => {
  await settings({ shipped: { on: true, shops: ["bg"] }, ...INVITE }, "40 days");
  const sent = await order("bg");
  const got = await order("bg");
  await ship(sent);
  await deliver(got, 8);
  for (const [state, why] of [["503", /грешка 503|try later/], ["429", /429|try later/], ["net", /fetch failed/]]) {
    down = state;
    const r = await run();
    assert.deepEqual([r.shipped, r.review, r.failed], [0, 0, 0], state);
    assert.match(r.stopped, why, state);
  }
  assert.deepEqual([await log(sent), await log(got)], [[], []], "nothing is marked as failed");
  down = "";
  assert.deepEqual(await run(), { shipped: 1, review: 1, failed: 0 });
});

test("own wording with a field the letter does not have is refused, so no customer ever reads „{сума}“", async () => {
  await assert.rejects(() => settings({ texts: { bg: { shippedText: "Тръгна № {номер}: {проследяване}" } } }), /\{номер\}/);
  await assert.rejects(() => settings({ texts: { bg: { shippedSubject: "Оставете отзив: {отзив}" } } }), /\{отзив\}/);
  await assert.rejects(() => settings({ texts: { sk: { reviewText: "{отзив} {плащане}" } } }), /словашки.*\{плащане\}/);
  const ok = await settings({ texts: { bg: { reviewText: "{име}, {магазин}: {продукти}\n{указания}\n{отзив}" } } });
  assert.equal(ok.texts.bg.reviewText.includes("{указания}"), true);
});

test("„Изпрати проба“: the letter with a made-up order goes to the one who asks, in the shop's language; nothing is written", async () => {
  await inFirm(async () => {
    const before = Number((await one("SELECT count(*)::int AS n FROM order_mails")).n);
    const r = await M.sendTestMail("shipped", "sk", "owner@example.test");
    assert.deepEqual(r, { ok: true, to: "owner@example.test", kind: "shipped", shop: "sk" });
    const m = mailTo("owner@example.test")[0];
    assert.match(m.subject, /^\[Проба\] /);
    assert.equal(m.sender.name, "vcelijed.test", "as the customer of this shop would see it");
    assert.match(m.htmlContent, />Sledovať zásielku<\/a>/);
    assert.match(m.htmlContent, />Spolu<\/td>/);
    assert.equal(Number((await one("SELECT count(*)::int AS n FROM order_mails")).n), before, "a sample is not a letter to an order");

    await M.sendTestMail("review", "bg", "owner@example.test");
    const rv = mailTo("owner@example.test")[1];
    assert.match(rv.htmlContent, />Остави отзив<\/a>/);
    assert.match(rv.htmlContent, /<h1[^>]*>Здравейте, Мария!<\/h1>/);

    await assert.rejects(() => M.sendTestMail("other", "bg", "owner@example.test"), /Избери кое писмо/);
    await assert.rejects(() => M.sendTestMail("shipped", "nyama", "owner@example.test"), /Избери магазин/);
    await assert.rejects(() => M.sendTestMail("shipped", "bg", "mitko"), /няма имейл/);
  });
  // Another firm cannot send itself a sample of this firm's shop.
  await withCompany(2, async () => {
    await saveEmailSettings({ key: "k", fromEmail: "other@example.test" });
    await assert.rejects(() => M.sendTestMail("shipped", "bg", "x@example.test"), /Избери магазин/);
  });
});
