// „Потвърждение с линк“: the letters, the customer's page, the automatic refusal and what it must never touch.
import test from "node:test";
import assert from "node:assert/strict";
import { NetlifyDB } from "@netlify/database-dev";
import { closeDatabase, one, q } from "../netlify/lib/db.mts";
import { setEmailFetch, saveEmailSettings } from "../netlify/lib/email.mts";
import { answerLink, confirmLink, confirmSettings, letter, publicOrder, refusals, runConfirmLinks, saveConfirmSettings } from "../netlify/lib/confirm-link.mts";
import { withCompany } from "../netlify/lib/tenant.mts";
import page from "../netlify/functions/confirm-page.mts";

const far = () => Date.now() + 60000;
const ctx = { ip: "127.0.0.1" };
const get = (t, qs = "") => page(new Request(`https://od.test/o/${t}${qs}`), ctx);
const post = (t, body) => page(new Request(`https://od.test/o/${t}`, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body }), ctx);
const tokenOf = async (id) => (await one("SELECT token FROM order_confirm_links WHERE order_id = $1", [id]))?.token;

test("confirmation by link: letters, the page, one answer, the automatic refusal and its limits", async () => {
  const db = new NetlifyDB({ logger: () => {} });
  process.env.NETLIFY_DB_URL = await db.start();
  process.env.SECRET_KEY = "a local test key which is long enough for encryption";
  process.env.REMINDER_HOURS = "0-24";
  globalThis.Netlify = { env: { get: (k) => process.env[k] } };
  const mails = [];
  let refuse = "";
  setEmailFetch(async (url, init = {}) => {
    if (String(url).endsWith("/account")) return Response.json({});
    const b = JSON.parse(init.body);
    if (refuse && b.to[0].email === refuse) return Response.json({ message: "bad address" }, { status: 400 });
    mails.push(b);
    return Response.json({ messageId: "m" });
  });
  try {
    await db.applyMigrations("netlify/database/migrations");
    await q(`INSERT INTO companies (id, name) VALUES (2, 'Друга') ON CONFLICT DO NOTHING`);
    await q(`INSERT INTO shops (id, label, domain, region, company_id) VALUES ('bg','Гел BG','shop.test','bg',1), ('bg2','Друг BG','two.test','bg',1), ('sk','Гел SK','sk.test','abroad',1), ('other','Чужд','other.test','bg',2)`);
    let n = 0;
    const add = async (shop, extra = {}) => {
      n++;
      const o = { shop, cb_id: n, order_no: String(100 + n), cb_status: "pending", customer_name: "Мария <b>Петрова</b>", phone: "0888000111", email: `c${n}@example.test`, items: JSON.stringify([{ name: "Гел <script>", qty: 2, total: 20 }]), currency: "EUR", sub_total: 20, shipping: 4.9, discount: 0, total: 24.9, fx: 1, total_eur: 24.9, ...extra };
      const keys = Object.keys(o);
      const r = await one(`INSERT INTO orders (${keys.join(",")}, ordered_at, day) VALUES (${keys.map((_, i) => `$${i + 1}`).join(",")}, now(), current_date) RETURNING id`, Object.values(o));
      return Number(r.id);
    };
    const old = await add("bg");
    await q("UPDATE orders SET ordered_at = now() - interval '1 day' WHERE id = $1", [old]);

    await withCompany(1, async () => {
      assert.equal((await runConfirmLinks(far())).skipped, "off");
      await assert.rejects(() => saveConfirmSettings({ on: true, shops: ["bg"] }), /имейл/);
      await saveEmailSettings({ key: "k", fromEmail: "shop@example.test", fromName: "Магазин" });
      await assert.rejects(() => saveConfirmSettings({ on: true, shops: ["sk", "other"] }), /магазин/); // abroad and another company's
      const s = await saveConfirmSettings({ on: true, shops: ["bg"], after: 0, cancelOn: true, cancelDays: 3 });
      assert.deepEqual(s.shops, ["bg"]);
      await q("UPDATE settings SET value = jsonb_set(value, '{onAt}', to_jsonb((now() - interval '1 minute')::text)) WHERE key = 'confirm_link@1'");
    });
    const yes = await add("bg"), no = await add("bg"), silent = await add("bg"), noted = await add("bg"), failed = await add("bg", { email: "bad@example.test" });
    const paid = await add("bg", { paid: true }), noMail = await add("bg", { email: "0888@no.email" }), elsewhere = await add("bg2"), abroad = await add("sk"), foreign = await add("other");
    const sentOne = await add("bg", { tracking_no: "1051600000009", courier: "econt" });
    await q("UPDATE orders SET note = 'Клиентът се обади' WHERE id = $1", [noted]);
    refuse = "bad@example.test";

    await withCompany(1, async () => {
      const r = await runConfirmLinks(far());
      assert.deepEqual(r, { sent: 4, reminded: 0, canceled: 0, failed: 1 });
      assert.deepEqual((await runConfirmLinks(far())).sent, 0); // once
      for (const id of [old, paid, noMail, elsewhere, abroad, foreign, sentOne]) assert.equal(await tokenOf(id), undefined, `order ${id}`);
      await assert.rejects(() => confirmLink(sentOne));
      await assert.rejects(() => confirmLink(abroad));
      await assert.rejects(() => confirmLink(foreign));
      assert.equal(await confirmLink(yes), await confirmLink(yes)); // the same link while it is valid
    });
    const m = mails.find((x) => x.to[0].email.startsWith("c2@"));
    assert.equal(m.subject, "Потвърдете поръчката си от shop.test");
    assert.match(m.textContent, /24,90 €/);
    assert.match(m.textContent, /отказана автоматично/);
    assert.equal(m.sender.name, "shop.test", "the shop is the sender");
    assert.match(m.htmlContent, /<a href="https?:\/\/[^"]+\/o\/[A-Za-z0-9_-]{16}"[^>]*>Потвърждавам поръчката<\/a>/);
    assert.ok(!/болк|лек/i.test(m.textContent));

    // Opening changes nothing, shows no contacts and escapes the data.
    const t = await tokenOf(yes);
    assert.match(m.textContent, new RegExp(`тук:\\nhttps?://\\S+/o/${t}\\n`));
    const res = await get(t);
    const html = await res.text();
    assert.equal(res.status, 200);
    assert.match(res.headers.get("content-security-policy"), /default-src 'none'/);
    assert.ok(html.includes("Потвърждавам поръчката") && html.includes("Гел &lt;script&gt;"));
    assert.ok(!html.includes("<script") && !html.includes("0888000111") && !html.includes("example.test") && !html.includes("Петрова"));
    assert.equal((await one("SELECT confirmed_at FROM orders WHERE id = $1", [yes])).confirmed_at, null);
    assert.equal((await get("x".repeat(16))).status, 404);
    assert.equal((await get("short")).status, 404);
    assert.equal((await post(t, "answer=maybe")).status, 400);

    // Yes – once; a later „no“ from the same link does nothing.
    assert.match(await (await post(t, "answer=yes")).text(), /Поръчката е потвърдена/);
    const c = await one("SELECT confirmed_by, stage FROM orders WHERE id = $1", [yes]);
    assert.deepEqual([c.confirmed_by, c.stage], ["клиентът", "new"]);
    assert.match(await (await post(t, "answer=no")).text(), /потвърдена/);
    assert.equal((await one("SELECT canceled_at FROM orders WHERE id = $1", [yes])).canceled_at, null);
    // No – with a reason from the list; a made-up one is not kept.
    const tn = await tokenOf(no);
    assert.match(await (await get(tn, "?otkaz=1")).text(), /Поръчах два пъти/);
    assert.match(await (await post(tn, new URLSearchParams({ answer: "no", reason: "Поръчах два пъти" }).toString())).text(), /Поръчката е отказана/);
    const x = await one("SELECT stage, cancel_reason FROM orders WHERE id = $1", [no]);
    assert.deepEqual([x.stage, x.cancel_reason], ["canceled", "Отказана от клиента: Поръчах два пъти"]);

    await withCompany(1, async () => {
      // Two days later: the reminder. Not to the one with a note, nor to the one whose letter failed.
      await q("UPDATE order_confirm_links SET sent_at = now() - interval '2 days 1 hour' WHERE sent_at IS NOT NULL");
      assert.deepEqual(await runConfirmLinks(far()), { sent: 0, reminded: 1, canceled: 0, failed: 0 });
      // Three days, but the reminder is only an hour old: not yet.
      await q("UPDATE order_confirm_links SET sent_at = now() - interval '3 days 1 hour', reminded_at = CASE WHEN reminded_at IS NULL THEN NULL ELSE now() - interval '1 hour' END WHERE sent_at IS NOT NULL");
      assert.equal((await runConfirmLinks(far())).canceled, 0);
      await q("UPDATE order_confirm_links SET reminded_at = now() - interval '25 hours' WHERE reminded_at IS NOT NULL");
      assert.equal((await runConfirmLinks(far())).canceled, 1);
      const stages = async (ids) => (await q("SELECT id, stage FROM orders WHERE id = ANY($1) ORDER BY id", [ids])).map((r) => r.stage);
      assert.deepEqual(await stages([silent]), ["canceled"]);
      assert.deepEqual(await stages([old, noted, failed, paid, noMail, elsewhere, abroad]), Array(7).fill("new"));
      const rep = await refusals();
      assert.deepEqual(rep.reasons.map((r) => r.reason).sort(), ["Непотвърдена от клиента", "Отказана от клиента: Поръчах два пъти"]);
      assert.deepEqual([rep.links.yes, rep.links.no, rep.links.auto], [1, 1, 1]);
      // Switched off: silence.
      await saveConfirmSettings({ on: false });
      assert.equal((await runConfirmLinks(far())).skipped, "off");
      assert.equal((await confirmSettings()).on, false);
    });
    // An expired link is dead.
    const te = await tokenOf(noted);
    await q("UPDATE order_confirm_links SET expires_at = now() - interval '1 minute' WHERE token = $1", [te]);
    assert.equal((await post(te, "answer=yes")).status, 404);
    assert.equal(await publicOrder(te), null);
    assert.equal(await answerLink(te, "no"), null);
    assert.ok(!letter("first", { customer_name: "", order_no: "1", total: 5, currency: "EUR", shop_domain: "a.bg" }, "L", null).text.includes("автоматично"));
    assert.match(letter("first", { customer_name: "", order_no: "1", total: 5, currency: "EUR", shop_domain: "a.bg" }, "L", null).text, /^Здравейте!/);
  } finally {
    setEmailFetch(null);
    await closeDatabase();
    await db.stop();
  }
});
