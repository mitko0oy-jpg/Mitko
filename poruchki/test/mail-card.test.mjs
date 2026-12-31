// Видът на писмата до клиента – структурата на писмото на velik.ai („това да бъде структурата“, Митко, 31.12.2026):
// черна лента с името на магазина, заглавие и дата, сиво каре с поръчката, второ каре с получателя, един бутон,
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
  brand: "edubel.bg", lang: "bg", title: "Поръчката Ви от edubel.bg е изпратена", sub: "31.12.2026 г.",
  order: {
    items: [{ name: "Карти", qty: 1, sum: "9,90 €", img: "https://edubel.bg/img/karti.jpg" }, { name: "Тетрадка", qty: 2, sum: "10,00 €", img: "http://not-secure.test/a.jpg" }],
    shipping: { name: "Еконт", sum: "5,00 €" }, total: "24,90 €", method: "Наложен платеж", no: "#1001", pay: "При получаване плащате 24,90 €.",
  },
  box: { title: "Доставка до", name: "Мария Иванова", phone: "0888 123 456", place: "Еконт офис Център, София" },
  button: { label: "Проследи пратката", url: TRACK },
};
const order = (a, b) => a >= 0 && b >= 0 && a < b;

test("the card has velik's structure: band, title and date, the order box, the person's box, one button", () => {
  const h = cardHtml(SHIPPED, card, { contact: "pomosht@example.test" });
  assert.match(h, /^<!DOCTYPE html>/);
  assert.match(h, /<td align="center"[^>]*>edubel\.bg<\/td>/, "the shop's name is in the band");
  assert.match(h, /<h1[^>]*>Поръчката Ви от edubel\.bg е изпратена<\/h1><p[^>]*>31\.12\.2026 г\.<\/p>/, "the title and the small line under it");
  assert.match(h, /<p[^>]*>Здравейте, Мария!<\/p>/, "with a title the greeting is a line of the letter");
  // the order box, in velik's order
  const at = (x) => h.indexOf(x);
  assert.match(h, />Продукт<\/td><td[^>]*>Сума<\/td>/);
  assert.match(h, /<img src="https:\/\/edubel\.bg\/img\/karti\.jpg" width="48" height="48" align="left"[^>]*>Карти<\/td>/);
  assert.ok(!h.includes("not-secure.test"), "a picture that is not https is left out");
  assert.match(h, />Тетрадка <span[^>]*>× 2<\/span><\/td><td[^>]*>10,00 €<\/td>/);
  assert.match(h, />Доставка <span[^>]*>— Еконт<\/span><\/td><td[^>]*>5,00 €<\/td>/);
  assert.match(h, />Общо<\/td><td[^>]*>24,90 €<\/td>/);
  assert.match(h, />Метод на плащане<\/td><td[^>]*>Наложен платеж<\/td>/);
  assert.match(h, />Поръчка №<\/td><td[^>]*>#1001<\/td>/);
  assert.ok(order(at(">Продукт<"), at(">Карти")) && order(at(">Карти"), at(">Доставка <")) && order(at(">Доставка <"), at(">Общо<")) && order(at(">Общо<"), at(">Метод на плащане<")) && order(at(">Метод на плащане<"), at(">Поръчка №<")));
  // the second box
  assert.match(h, />Доставка до<\/p>\s*<p[^>]*>Мария Иванова<\/p>\s*<p[^>]*>📞 0888 123 456<\/p><p[^>]*>📍 Еконт офис Център, София<\/p>/);
  assert.ok(order(at(">Поръчка №<"), at(">Доставка до<")), "the person's box is after the order box");
  assert.equal((h.match(/При получаване плащате 24,90(&nbsp;| )€\./g) || []).length, 1, "what is paid stands once – in its strip");
  assert.match(h, /💳 <strong>При получаване плащате 24,90&nbsp;€\.<\/strong>/, "the sum does not break from its currency");
  assert.ok(!h.includes("• Карти"), "the product lines gave way to the box");
  assert.equal((h.match(new RegExp(`href="${TRACK.replace(/[.?]/g, "\\$&")}"`, "g")) || []).length, 1, "one button");
  assert.match(h, />Проследи пратката<\/a>/);
  assert.ok(!h.includes("Проследете пратката тук"), "the lead-in of the link is not repeated");
  assert.match(h, /Товарителница: 1051234567890/);
  assert.ok(order(at(">Доставка до<"), at(">Проследи пратката<")), "the button is after the boxes");
  assert.match(h, /Имате въпроси\? Пишете ни на <a href="mailto:pomosht@example\.test"/);
});

test("the card: nothing from the letter becomes HTML; a letter without an order keeps its list and its own first line as the title", () => {
  const h = cardHtml(`Здравейте!\n\n<script>alert(1)</script> & "кавички"\n• първо\n• второ\n\nЛинк: https://shop.test/a?b=1&c=2`, { brand: `Маг<b>"`, lang: "xx" }, { footer: "Отпишете се: https://od.test/api/unsub?c=1&k=a%40b.test&s=x" });
  assert.ok(!h.includes("<script>") && !h.includes("<b>"), "tags are text");
  assert.match(h, /<h1[^>]*>Здравейте!<\/h1>/);
  assert.match(h, /&lt;script&gt;alert\(1\)&lt;\/script&gt; &amp; &quot;кавички&quot;/);
  assert.match(h, /<li[^>]*>първо<\/li><li[^>]*>второ<\/li>/);
  assert.match(h, /<a href="https:\/\/shop\.test\/a\?b=1&amp;c=2"/, "other links stay links");
  assert.match(h, /<a href="https:\/\/od\.test\/api\/unsub\?c=1&amp;k=a%40b\.test&amp;s=x"[^>]*>Отпишете се<\/a>/, "the unsubscribe words are the link");
  assert.ok(!h.includes("Имате въпроси"), "no contact address – no such line");
  assert.ok(!h.includes(">Продукт<") && !h.includes("📞"), "no order – no boxes");
});

test("the card says a thing once: the greeting is the title, the lead-in of a bare link and the total under the list are not repeated", () => {
  const link = "https://shop.test/gel";
  const text = `Здравейте, Мария!\n\nВидяхме, че не завършихте поръчката си в shop.test:\n• Гел · 2 · 19,80 €\n• Крем 12,90 €\nОбщо: 32,70 €\n\nМоля, довършете я тук:\n${link}\n\nАко имате въпрос, отговорете на този имейл.`;
  const h = cardHtml(text, {
    brand: "shop.test", lang: "bg", titleIfNone: "Мария, поръчката Ви в shop.test не е завършена",
    order: { items: [{ name: "Гел", qty: 2, sum: "19,80 €" }, { name: "Крем 12,90 €" }], total: "32,70 €" },
    button: { label: "Завърши поръчката", url: link },
  });
  assert.match(h, /<h1[^>]*>Здравейте, Мария!<\/h1>/);
  assert.ok(!h.includes("поръчката Ви в shop.test не е завършена"), "the subject is not a second title");
  // (the hidden first line that mail programs show beside the subject repeats the lead on purpose – it is not on the page)
  const seen = h.replace(/<div style="display:none[\s\S]*?<\/div>/, "");
  assert.equal((seen.match(/не завършихте поръчката си/g) || []).length, 1);
  assert.match(h, />Гел <span[^>]*>× 2<\/span><\/td><td[^>]*>19,80 €<\/td>/);
  assert.match(h, />Крем 12,90 €<\/td><td[^>]*><\/td>/, "a line of the old kind stays whole, with nothing made up beside it");
  assert.equal((h.match(/32,70 €/g) || []).length, 1, "the total stands once – in the box");
  assert.ok(!h.includes("довършете я тук"), "the lead-in before the bare link is the button now");
  assert.match(h, />Завърши поръчката<\/a>/);
  // „…отговорете на този имейл“ stays while there is no contact address, and gives way to „Имате въпроси? Пишете ни на …“
  assert.match(h, /Ако имате въпрос, отговорете на този имейл\./);
  const withContact = cardHtml(text, { brand: "shop.test", lang: "bg" }, { contact: "pomosht@example.test" });
  assert.ok(!withContact.includes("отговорете на този имейл"), "the question line is not said twice");
  assert.match(withContact, /Имате въпроси\? Пишете ни на/);
  for (const line of ["Ak máte otázku, stačí odpovedať na tento e-mail.", "Če imate vprašanje, preprosto odgovorite na to sporočilo.", "Ha kérdése van, egyszerűen válaszoljon erre az e-mailre.", "Pokud máte dotaz, stačí odpovědět na tento e-mail.", "W razie pytań wystarczy odpowiedzieć na tę wiadomość.", "Dacă aveți întrebări, răspundeți simplu la acest e-mail.", "Αν έχετε κάποια ερώτηση, απλώς απαντήστε σε αυτό το e-mail.", "Ako imate pitanje, samo odgovorite na ovaj e-mail.", "Ak niečo nie je v poriadku, odpovedzte na tento e-mail a pomôžeme vám.", "Pokud něco není v pořádku, odpovězte na tento e-mail a pomůžeme vám."])
    assert.ok(!cardHtml(`Dobrý deň!\n\nText.\n\n${line}`, { brand: "x" }, { contact: "a@b.test" }).includes(line.slice(0, 20)), line);
  assert.match(cardHtml("Здравейте!\n\nПоздрави,\nЕкипът", { brand: "x" }, { contact: "a@b.test" }), /Поздрави,<br>Екипът/, "other closing lines stay");
  // a letter that does not begin with a short line takes the subject as its title
  const long = cardHtml("Jó napot! Észrevettük, hogy a megkezdett rendelését nem fejezte be, ezért küldjük ezt az emlékeztetőt.", { brand: "x", lang: "hu", titleIfNone: "Befejezetlen rendelés" });
  assert.match(long, /<h1[^>]*>Befejezetlen rendelés<\/h1>/);
});

test("the card: the boxes and the button stand even if the letter has no product lines; labels for every language", () => {
  const h = cardHtml("Dobrý deň!\n\nVaša objednávka je na ceste.", { brand: "vcelijed.eu", lang: "sk", title: "Vaša objednávka je na ceste", order: { items: [{ name: "Gél", qty: 3 }], total: "39,90 €", method: cardLabels("sk").cod }, button: { label: cardLabels("sk").track, url: "https://t.test/1" } });
  assert.match(h, /href="https:\/\/t\.test\/1"[^>]*>Sledovať zásielku<\/a>/);
  assert.match(h, />Gél<\/td><td[^>]*>× 3<\/td>/, "without a sum the count stands in its place");
  assert.match(h, />Spolu<\/td><td[^>]*>39,90 €<\/td>/);
  assert.match(h, />Spôsob platby<\/td><td[^>]*>Dobierka<\/td>/);
  assert.ok(h.indexOf("Gél") < h.indexOf("Sledovať zásielku"), "the order is before the button");
  for (const l of ["bg", "sk", "sl", "hu", "cs", "pl", "ro", "el", "hr"]) {
    const x = cardLabels(l);
    for (const k of ["product", "sum", "shipping", "total", "method", "cod", "paid", "orderNo", "shipTo", "questions", "track", "review", "cart", "confirm"]) assert.ok(x[k] && x[k].length > 2, `${l}.${k}`);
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
