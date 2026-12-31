// Видът на писмата до клиента (по модела на velik.ai): карта с името на магазина, поръчката в каре, един бутон,
// „Имате въпроси? Пишете ни на …“. Навън не излиза нищо – Brevo е заместен.
import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import { NetlifyDB } from "@netlify/database-dev";
import { closeDatabase } from "../netlify/lib/db.mts";
import { cardHtml, cardLabels } from "../netlify/lib/mail-card.mts";
import { saveEmailSettings, sendEmail, setEmailFetch } from "../netlify/lib/email.mts";
import { withCompany } from "../netlify/lib/tenant.mts";

const TRACK = "https://www.econt.com/services/track-shipment/1051234567890";
const SHIPPED = `Здравейте, Мария!\n\nПоръчката Ви от edubel.bg пътува към Вас с Еконт.\n\n• Карти × 1\n• Тетрадка × 2\n\nПри получаване плащате 24,90 €.\n\nТоварителница: 1051234567890\nПроследете пратката тук: ${TRACK}\n\nАко имате въпрос, отговорете на този имейл.`;
const card = {
  brand: "edubel.bg", lang: "bg", step: 2,
  order: { items: [{ name: "Карти", qty: 1 }, { name: "Тетрадка", qty: 2 }], total: "24,90 €", pay: "При получаване плащате 24,90 €.", no: "1001" },
  button: { label: "Проследи пратката", url: TRACK },
};

test("the card: the shop on top, the order in a box, the link as one button", () => {
  const h = cardHtml(SHIPPED, card, { contact: "pomosht@example.test" });
  assert.match(h, /^<!DOCTYPE html>/);
  assert.match(h, />edubel\.bg<\/td>/, "the shop's name is in the band");
  assert.match(h, /<h1[^>]*>Здравейте, Мария!<\/h1>/, "the first short line is the heading");
  assert.match(h, />Тетрадка<\/td><td[^>]*>× 2<\/td>/);
  assert.match(h, />Общо<\/td><td[^>]*>24,90 €<\/td>/);
  assert.match(h, />Поръчка №<\/td><td[^>]*>1001<\/td>/);
  assert.equal((h.match(/При получаване плащате 24,90 €\./g) || []).length, 1, "what is paid stands once – in the strip");
  assert.ok(!h.includes("• Карти"), "the product lines gave way to the box");
  assert.equal((h.match(new RegExp(`href="${TRACK.replace(/[.?]/g, "\\$&")}"`, "g")) || []).length, 1, "one button");
  assert.match(h, />Проследи пратката<\/a>/);
  assert.ok(!h.includes("Проследете пратката тук"), "the lead-in of the link is not repeated");
  assert.match(h, /Товарителница: 1051234567890/);
  for (const s of cardLabels("bg").steps) assert.ok(h.includes(s), `the route has „${s}“`);
  assert.match(h, /Имате въпроси\? Пишете ни на <a href="mailto:pomosht@example\.test"/);
});

test("the card: nothing from the letter becomes HTML; a letter without products keeps its list", () => {
  const h = cardHtml(`Здравейте!\n\n<script>alert(1)</script> & "кавички"\n• първо\n• второ\n\nЛинк: https://shop.test/a?b=1&c=2`, { brand: `Маг<b>"`, lang: "xx" }, { footer: "Отпишете се: https://od.test/api/unsub?c=1&k=a%40b.test&s=x" });
  assert.ok(!h.includes("<script>") && !h.includes("<b>"), "tags are text");
  assert.match(h, /&lt;script&gt;alert\(1\)&lt;\/script&gt; &amp; &quot;кавички&quot;/);
  assert.match(h, /<li[^>]*>първо<\/li><li[^>]*>второ<\/li>/);
  assert.match(h, /<a href="https:\/\/shop\.test\/a\?b=1&amp;c=2"/, "other links stay links");
  assert.match(h, /<a href="https:\/\/od\.test\/api\/unsub\?c=1&amp;k=a%40b\.test&amp;s=x"[^>]*>Отпишете се<\/a>/, "the unsubscribe words are the link");
  assert.ok(!h.includes("Имате въпроси"), "no contact address – no such line");
  assert.ok(!/Получена|Изпратена/.test(h), "no route without a step");
});

test("the card: the button stands even if the letter does not carry its link; labels for every language", () => {
  const h = cardHtml("Dobrý deň!\n\nVaša objednávka je na ceste.", { brand: "vcelijed.eu", lang: "sk", step: 2, order: { items: [{ name: "Gél", qty: 3 }], total: "39,90 €" }, button: { label: cardLabels("sk").track, url: "https://t.test/1" } });
  assert.match(h, /href="https:\/\/t\.test\/1"[^>]*>Sledovať zásielku<\/a>/);
  assert.match(h, />Spolu<\/td><td[^>]*>39,90 €<\/td>/);
  assert.ok(h.indexOf("Gél") < h.indexOf("Sledovať zásielku"), "the order is before the button");
  for (const l of ["bg", "sk", "sl", "hu", "cs", "pl", "ro", "el", "hr"]) {
    const x = cardLabels(l);
    for (const k of ["product", "total", "orderNo", "questions", "track", "review", "cart", "confirm"]) assert.ok(x[k] && x[k].length > 2, `${l}.${k}`);
    assert.equal(x.steps.length, 3);
  }
  assert.equal(cardLabels("zz").total, "Общо", "an unknown language reads Bulgarian");
});

// ---- through sendEmail: the contact address, reply-to and the picture
let db;
const mails = [];
before(async () => {
  db = new NetlifyDB({ logger: () => {} });
  process.env.NETLIFY_DB_URL = await db.start();
  process.env.SECRET_KEY = "a local test key which is long enough for encryption";
  globalThis.Netlify = { env: { get: (k) => process.env[k] } };
  setEmailFetch(async (url, init = {}) => {
    if (String(url).endsWith("/account")) return Response.json({});
    mails.push(JSON.parse(init.body));
    return Response.json({ messageId: "m" });
  });
  await db.applyMigrations("netlify/database/migrations");
});
after(async () => {
  setEmailFetch(null);
  await closeDatabase();
  await db?.stop();
});

test("sendEmail: a customer letter is a card with the contact address and answers go there; other letters are untouched", async () => {
  await withCompany(1, async () => {
    await saveEmailSettings({ key: "xkeysib-test", fromEmail: "shop@example.test", fromName: "Фирма", contact: "Pomosht@Example.test" });
    await assert.rejects(() => saveEmailSettings({ contact: "не е имейл" }), /Провери имейла за въпроси/);

    await sendEmail({ to: "ana@example.test", subject: "Изпратена", text: SHIPPED, fromName: "edubel.bg", card, pixel: "https://od.test/e/abcdefghijklmnop.gif", footer: "Отпишете се: https://od.test/u" });
    const m = mails.at(-1);
    assert.deepEqual(m.sender, { email: "shop@example.test", name: "edubel.bg" });
    assert.deepEqual(m.replyTo, { email: "pomosht@example.test" });
    assert.match(m.textContent, /^Здравейте, Мария!\n/);
    assert.match(m.textContent, /\n\nИмате въпроси\? Пишете ни на pomosht@example\.test\n\n—\nОтпишете се: https:\/\/od\.test\/u$/);
    assert.match(m.htmlContent, /^<!DOCTYPE html>/);
    assert.match(m.htmlContent, /<img src="https:\/\/od\.test\/e\/abcdefghijklmnop\.gif" width="1" height="1"/);
    assert.match(m.htmlContent, /mailto:pomosht@example\.test/);

    await sendEmail({ to: "yana@example.test", subject: "Справка", text: "Здравейте,\nприлагам справката." });
    const a = mails.at(-1);
    assert.equal(a.replyTo, undefined, "a letter that is not to a customer has no reply-to of the shop");
    assert.equal(a.textContent, "Здравейте,\nприлагам справката.");
    assert.ok(!a.htmlContent.includes("<!DOCTYPE"), "and no card");

    await saveEmailSettings({ contact: "" });
    await sendEmail({ to: "ana@example.test", subject: "Изпратена", text: SHIPPED, card });
    assert.equal(mails.at(-1).replyTo, undefined);
    assert.ok(!mails.at(-1).textContent.includes("Имате въпроси"));
  });
});
