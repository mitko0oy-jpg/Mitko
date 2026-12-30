// „Страници“: новата страница по модела на velik.ai (карта на продукта → рамка и тон → секции в препоръчания ред),
// текстовете от Claude (фалшив) – без измислени отзиви и числа, чернова срещу пусната страница, версии,
// публичният адрес и редът за магазина, асистентът с план, потвърждение за триене/цена и „Върни“.
import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const PORT = 12100 + Math.floor(Math.random() * 300);
const FAKE_PORT = PORT + 700;
const B = `http://localhost:${PORT}`;
const FAKE = `http://127.0.0.1:${FAKE_PORT}`;

const claude = [];
const answers = { page_copy: [], page_edit: [] };
const msg = (content, stop = "tool_use") => ({ id: "m", type: "message", role: "assistant", model: "fake", stop_reason: stop, usage: { input_tokens: 1, output_tokens: 1 }, content });
const fake = createServer(async (req, res) => {
  let raw = "";
  for await (const c of req) raw += c;
  const out = (data, status = 200) => {
    res.writeHead(status, { "content-type": "application/json" });
    res.end(JSON.stringify(data));
  };
  if (req.url === "/claude/v1/messages") {
    const b = JSON.parse(raw);
    claude.push(b);
    // Like Claude Sonnet 5.5: a forced tool is a 400.
    if (["tool", "any"].includes(b.tool_choice?.type)) return out({ type: "error", error: { type: "invalid_request_error", message: "tool_choice not supported" } }, 400);
    const name = b.tools?.[0]?.name;
    const next = answers[name]?.shift();
    if (next) return out(msg([{ type: "tool_use", id: "t1", name, input: next }]));
    return out(msg([{ type: "text", text: "ok" }], "end_turn"));
  }
  out({ error: "no" }, 404);
});

let server;
let cookie = "";
async function api(p, body, ck = cookie) {
  const r = await fetch(B + p, { method: body ? "POST" : "GET", headers: { ...(body ? { "content-type": "application/json" } : {}), cookie: ck }, body: body ? JSON.stringify(body) : undefined });
  const set = r.headers.get("set-cookie");
  if (set && ck === cookie) cookie = set.split(";")[0];
  return { status: r.status, data: await r.json().catch(() => null) };
}

test.before(async () => {
  await new Promise((ok) => fake.listen(FAKE_PORT, ok));
  server = spawn(process.execPath, ["scripts/dev-server.mjs", String(PORT)], {
    cwd: root,
    env: { ...process.env, DEMO: "", URL: "", SETUP_CODE: "pages-setup-code-123", ANTHROPIC_API_KEY: "test-key", ANTHROPIC_BASE_URL: `${FAKE}/claude`, CB_SITES: JSON.stringify([{ id: "bg", label: "Магазин BG", domain: "shop.test", key: "k" }]) },
    stdio: ["ignore", "pipe", "inherit"],
  });
  await new Promise((ok, fail) => {
    server.stdout.on("data", (d) => String(d).includes("dev server on") && ok());
    server.on("exit", () => fail(new Error("server exited")));
  });
});
test.after(() => {
  server?.kill();
  fake.close();
});

const REAL = "Мажа го вечер и коленете ми са по-леки сутрин.";
const product = {
  name: "Гел Тест", desc: "Охлаждащ гел за масаж.", ingredients: "Пчелна отрова, куркума", audience: "Хора над 50", guarantee: "", shipping: "Еконт, 1–2 работни дни", image: "https://shop.test/gel.jpg",
  proofs: { clients: "4 200 поръчки", source: "OrderDesk 2026", rating: "", ratings: "", results: [], reviews: [{ text: REAL, name: "Мария, Пловдив" }] },
};
const offers = [
  { name: "1 брой", price: 9.9, url: "https://shop.test/checkout?p=1" },
  { name: "3 броя", price: 24.9, old: 29.7, gift: "Крем за ръце", url: "https://shop.test/checkout?p=3", best: true },
];
const docIn = () => ({ theme: { palette: "forest" }, product, offers, settings: { payLine: "Плащаш при получаване", currency: "EUR" } });

test("Страници: the wizard's model, AI texts without invented proof, draft vs live, versions, the public page, the assistant", async () => {
  assert.equal((await api("/api/pages")).status, 401);
  assert.equal((await api("/api/auth/setup", { email: "m@example.com", name: "Митко", password: "a-long-password", code: "pages-setup-code-123" })).status, 200);
  await api("/api/shops");

  // The model: the page types, the recommended order for a landing page, frameworks and tones.
  const start = (await api("/api/pages")).data;
  assert.deepEqual(start.pages, []);
  assert.equal(start.ai, true);
  assert.deepEqual(start.kit.types.landing.sections.slice(0, 14), ["hero", "problem", "how", "ingredients", "benefits", "stats", "reviews", "steps", "offers", "guarantee", "shipping", "faq", "cta", "footer"]);
  assert.deepEqual(Object.keys(start.kit.frameworks), ["auto", "pas", "bab", "aida", "fab"]);
  assert.equal(Object.keys(start.kit.tones).length, 7);
  assert.equal(Object.keys(start.kit.palettes).length, 12);
  assert.ok(start.shops.some((s) => s.id === "bg"));

  // A page needs a product name; a blank page cannot go live (no texts, the reviews are empty).
  assert.equal((await api("/api/pages", { name: "Без продукт", doc: {} })).status, 400);
  const blank = (await api("/api/pages", { name: "Празна", shop: "bg", doc: docIn(), mode: "blank" })).data;
  assert.ok(blank.id > 0 && blank.job === null);
  const pub0 = await api(`/api/pages/${blank.id}/publish`, {});
  assert.equal(pub0.status, 400);
  assert.match(pub0.data.message, /заглавие с обещание/);

  // AI writes: PAS + a calm tone. Claude tries an invented review, an invented number, an unknown section and HTML.
  answers.page_copy.push({
    framework_used: "PAS",
    title: "Гел Тест – за по-леки колене",
    sections: [
      { type: "hero", eyebrow: "За хора над 50", title: "По-леки колене още тази седмица", text: "Охлаждащ гел <script>alert(1)</script> за масаж.", bullets: ["С пчелна отрова", { text: "Попива бързо" }], button: "Поръчай сега" },
      { type: "problem", title: "Познато ли ти е?", items: ["Сутрин ставаш трудно", "Стълбите са изпитание"] },
      { type: "ingredients", title: "Какво има вътре", items: [{ name: "Пчелна отрова", text: "Основната съставка" }] },
      { type: "stats", title: "В числа", items: [{ value: "4 200", label: "поръчки" }, { value: "97%", label: "доволни клиенти" }] },
      { type: "reviews", title: "Какво казват клиентите", items: [{ text: "Чудо! Излекува ме за 3 дни.", name: "Иван" }] },
      { type: "offers", title: "Избери своя пакет" },
      { type: "faq", title: "Въпроси", items: [{ q: "Как се плаща?", a: "При получаване." }] },
      { type: "cta", title: "Поръчай днес", button: "Поръчай сега" },
      { type: "footer", text: "Козметичен продукт.", company: "Тест ЕООД, ЕИК 123456789" },
      { type: "pixel_stealer", title: "x" },
    ],
  });
  const made = (await api("/api/pages", { name: "Гел – лендинг", shop: "bg", type: "landing", doc: docIn(), mode: "ai", framework: "pas", tone: "calm", extra: "Наблегни на подаръка" })).data;
  assert.ok(made.id > 0 && made.job > 0);
  const sent = claude.at(-1);
  assert.equal(sent.tool_choice.type, "auto");
  assert.match(sent.system, /PAS – Проблем → Изостряне → Решение/);
  assert.match(sent.system, /Спокоен и доверителен/);
  assert.match(sent.system, /- hero – „Hero \(стандартен\)“/);
  assert.match(sent.messages[0].content, /Наблегни на подаръка/);
  assert.match(sent.messages[0].content, /Мажа го вечер/);

  let pg = (await api(`/api/pages/${made.id}`)).data;
  assert.equal(pg.job.state, "done");
  assert.equal(pg.page.version, 2);
  const sec = (t) => pg.page.doc.sections.find((s) => s.type === t);
  assert.deepEqual(pg.page.doc.sections.map((s) => s.type), start.kit.types.landing.sections, "the recommended order stays");
  assert.equal(sec("hero").title, "По-леки колене още тази седмица");
  assert.equal(sec("hero").image, "https://shop.test/gel.jpg", "the product picture goes to the first screen");
  assert.deepEqual(sec("hero").bullets, [{ text: "С пчелна отрова" }, { text: "Попива бързо" }]);
  assert.deepEqual(sec("reviews").items, [{ text: REAL, name: "Мария, Пловдив" }], "only the real review, word for word");
  assert.deepEqual(sec("stats").items, [{ value: "4 200", label: "поръчки" }], "a number that is not in the proofs is dropped");
  assert.equal(pg.page.doc.settings.title, "Гел Тест – за по-леки колене");
  assert.match(pg.versions[0].note, /AI: текстове – PAS/);
  assert.ok(pg.issues.some((i) => /Гаранция/.test(i.text) && i.level === "warn"), "an empty section is a warning");
  assert.ok(pg.issues.every((i) => i.level !== "stop"), JSON.stringify(pg.issues));

  // The preview: text only, never HTML from the texts.
  const pv = (await api("/api/pages/preview", { doc: pg.page.doc })).data;
  assert.ok(pv.html.includes("&lt;script&gt;alert(1)&lt;/script&gt;") && !pv.html.includes("<script"));

  // Saving: a stale editor does not overwrite; a real change is a new version.
  const edited = structuredClone(pg.page.doc);
  edited.sections.find((s) => s.type === "guarantee").title = "30 дни връщане";
  assert.equal((await api(`/api/pages/${made.id}/save`, { doc: edited, version: 1 })).status, 409);
  assert.equal((await api(`/api/pages/${made.id}/save`, { doc: edited, version: 2 })).data.version, 3);
  assert.equal((await api(`/api/pages/${made.id}/save`, { doc: edited, version: 3 })).data.same, true);

  // Live: the public address, the ad labels carried to the checkout, no scripts; the line for the shop.
  const slug = pg.page.slug;
  assert.equal((await fetch(`${B}/s/${slug}`)).status, 404, "a draft is not public");
  assert.equal((await api(`/api/pages/${made.id}/publish`, {})).data.live_version, 3);
  const live = await fetch(`${B}/s/${slug}?utm_source=facebook&utm_id=77&x=1&fbclid=abc`);
  const html = await live.text();
  assert.equal(live.status, 200);
  assert.match(live.headers.get("content-security-policy"), /default-src 'none'/);
  assert.ok(html.includes("По-леки колене още тази седмица") && html.includes("30 дни връщане"));
  assert.ok(html.includes('href="https://shop.test/checkout?p=3&amp;utm_source=facebook&amp;utm_id=77&amp;fbclid=abc"'), "utm and fbclid go to the checkout, other parameters do not");
  assert.ok(html.includes("24,90 €") && html.includes("Пестиш 4,80 €") && html.includes("Най-избиран"));
  assert.ok(!/<script/i.test(html));
  assert.ok(!html.includes('data-t="steps"') && !html.includes("празна секция"), "an empty section is not shown to customers");
  assert.ok(pv.html.includes("Стъпки за употреба – празна секция"), "the editor's preview shows where it is");
  const js = await fetch(`${B}/s/${slug}.js`);
  const code = await js.text();
  assert.match(js.headers.get("content-type"), /javascript/);
  assert.ok(code.includes("od-oferti") && code.includes("document.currentScript") && !code.includes("</"), "safe inside a script");
  assert.equal((await fetch(`${B}/s/nyama-takava.js`)).status, 404);

  // A change after that stays in the draft until „Публикувай“.
  const later = structuredClone(edited);
  later.sections[0].title = "Ново заглавие в черновата";
  assert.equal((await api(`/api/pages/${made.id}/save`, { doc: later, version: 3 })).data.version, 4);
  assert.ok(!(await (await fetch(`${B}/s/${slug}?v=2`)).text()).includes("Ново заглавие в черновата"));
  assert.equal((await api("/api/pages")).data.pages.find((p) => p.id === made.id).dirty, true);

  // The assistant: a plan, the safe changes at once (a version with „Върни“), deleting and a price wait for „да“.
  pg = (await api(`/api/pages/${made.id}`)).data;
  const hero = pg.page.doc.sections[0];
  const problem = pg.page.doc.sections[1];
  const faq = pg.page.doc.sections.find((s) => s.type === "faq");
  const offer = pg.page.doc.offers[0];
  answers.page_edit.push({
    plan: ["Сменям заглавието", "Добавям въпрос за доставката", "Махам втората болка", "Махам „Как работи“", "Вдигам цената на 1 брой"],
    ops: [
      { op: "set", section: hero.id, field: "title", value: "Гел за хората над 50" },
      { op: "add_item", section: problem.id, field: "items", value: "Нова болка най-отпред", index: 0 },
      { op: "add_item", section: faq.id, field: "items", value: { q: "Колко струва доставката?", a: "Пише го при поръчката." } },
      { op: "remove_item", section: problem.id, field: "items", index: 1 },
      { op: "remove_section", section: pg.page.doc.sections[2].id },
      { op: "set_offer", offer: offer.id, field: "price", value: 12.9 },
      { op: "set", section: "s-nyama", field: "title", value: "x" },
    ],
    reply: "Смених заглавието и добавих въпроса. За триенето и цената чакам потвърждение.",
    not_done: ["Снимка не мога да кача – качи я от „Секции“"],
  });
  const asked = (await api(`/api/pages/${made.id}/assist`, { text: "1) смени заглавието 2) добави въпрос 3) махни втората болка 4) махни как работи 5) цена 12,90" })).data;
  assert.ok(asked.job > 0);
  const askSent = claude.at(-1);
  assert.match(askSent.system, /remove_section/);
  assert.match(askSent.messages[0].content, /СТРАНИЦАТА СЕГА/);
  pg = (await api(`/api/pages/${made.id}`)).data;
  assert.equal(pg.page.version, 5);
  assert.equal(pg.page.doc.sections[0].title, "Гел за хората над 50");
  assert.equal(pg.page.doc.sections.find((s) => s.type === "faq").items.length, 2);
  assert.deepEqual(pg.page.doc.sections[1].items.map((i) => i.text), ["Нова болка най-отпред", "Сутрин ставаш трудно", "Стълбите са изпитание"], "nothing is deleted yet");
  assert.equal(pg.page.doc.sections.length, 15);
  assert.equal(pg.page.doc.offers[0].price, 9.9);
  assert.equal(pg.page.pending.ops.length, 3);
  assert.match(pg.page.pending.ops[0].say, /Махам от „Проблем“: „Стълбите са изпитание“/);
  assert.match(pg.page.pending.ops[2].say, /цена: 9.9 → 12.9/);
  const last = pg.page.chat.at(-1);
  assert.equal(last.plan.length, 5);
  assert.equal(last.v, 5);
  assert.equal(last.from, 4);
  assert.ok(last.done.some((d) => !d.ok), "the change to a missing section is reported");
  assert.match(pg.versions[0].note, /^Асистент: 1\) смени заглавието/);

  // „Потвърди“: the row is found by its text (it moved from place 1 to 2), the section goes, the price changes.
  assert.equal((await api(`/api/pages/${made.id}/confirm`, { yes: true })).data.version, 6);
  pg = (await api(`/api/pages/${made.id}`)).data;
  assert.deepEqual(pg.page.doc.sections[1].items.map((i) => i.text), ["Нова болка най-отпред", "Сутрин ставаш трудно"]);
  assert.ok(!pg.page.doc.sections.some((s) => s.type === "how"));
  assert.equal(pg.page.doc.offers[0].price, 12.9);
  assert.equal(pg.page.pending, null);
  assert.equal((await api(`/api/pages/${made.id}/confirm`, { yes: true })).status, 400);

  // „Върни“ = the version before the assistant, as a new version; the public page was never touched.
  assert.equal((await api(`/api/pages/${made.id}/restore`, { n: 4 })).data.version, 7);
  pg = (await api(`/api/pages/${made.id}`)).data;
  assert.equal(pg.page.doc.sections[0].title, "Ново заглавие в черновата");
  assert.equal(pg.page.doc.offers[0].price, 9.9);
  assert.equal(pg.page.live_version, 3);

  // „Откажи“ changes nothing.
  answers.page_edit.push({ plan: ["Махам ЧЗВ"], ops: [{ op: "remove_section", section: pg.page.doc.sections.find((s) => s.type === "faq").id }], reply: "Чакам потвърждение." });
  await api(`/api/pages/${made.id}/assist`, { text: "махни въпросите" });
  assert.equal((await api(`/api/pages/${made.id}`)).data.page.version, 7, "only a deletion → no new version");
  assert.equal((await api(`/api/pages/${made.id}/confirm`, { yes: false })).data.version, null);
  assert.ok((await api(`/api/pages/${made.id}`)).data.page.doc.sections.some((s) => s.type === "faq"));

  // „Мой копирайтинг“: only the owner's sentences, word for word; what Claude adds on its own is dropped.
  const mine = "Гел за масаж с пчелна отрова. Мажеш вечер, сутрин ставаш по-леко. Поръчай сега и плати при получаване.";
  answers.page_copy.push({ sections: [{ type: "hero", title: "Гел за масаж с пчелна отрова", text: "Най-добрият гел в Европа според лекарите." }, { type: "cta", title: "Поръчай сега и плати при получаване", button: "Поръчай" }] });
  const own = (await api("/api/pages", { name: "Мой текст", doc: docIn(), sections: ["hero", "offers", "cta", "footer"], mode: "copy", copy: mine })).data;
  assert.match(claude.at(-1).system, /Не измисляй и не преформулирай/);
  const ownDoc = (await api(`/api/pages/${own.id}`)).data.page.doc;
  assert.equal(ownDoc.sections[0].title, "Гел за масаж с пчелна отрова");
  assert.equal(ownDoc.sections[0].text, "", "a sentence that is not in the owner's text");
  assert.equal(ownDoc.sections[2].button, "Поръчай");
  assert.equal((await api("/api/pages", { name: "Мой текст 2", doc: docIn(), mode: "copy", copy: "кратко" })).status, 400);

  // The check: an invented review and a health claim typed by hand.
  const bad = structuredClone(ownDoc);
  bad.sections.splice(1, 0, { type: "reviews", title: "Отзиви", items: [{ text: "Измислен отзив", name: "Някой" }] });
  bad.sections[0].text = "Лекува артрит за 3 дни.";
  const checked = (await api("/api/pages/preview", { doc: bad })).data.issues;
  assert.ok(checked.some((i) => i.level === "stop" && /го няма в „Доказателства“/.test(i.text)));
  assert.ok(checked.some((i) => i.level === "warn" && /здравно твърдение/.test(i.text)));
  const denial = structuredClone(ownDoc);
  denial.sections[0].text = "Гел за масаж. Не лекува и не замества лекарства.";
  assert.ok(!(await api("/api/pages/preview", { doc: denial })).data.issues.some((i) => /здравно твърдение/.test(i.text)), "a disclaimer is not a claim");

  // Pictures; removing a page takes it off the public address too.
  const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(300, 7)]);
  assert.match((await api("/api/pages/upload", { data: "data:image/png;base64," + png.toString("base64") })).data.url, /^\/m\/[0-9a-f]{20}\.png$/);
  assert.equal((await api("/api/pages/upload", { data: "data:image/png;base64," + Buffer.alloc(300, 7).toString("base64") })).status, 400, "named a picture, but is not one");
  assert.equal((await api("/api/pages/upload", { data: "data:text/html;base64,PGI+" })).status, 400);
  assert.equal((await api(`/api/pages/${made.id}/archive`, {})).status, 200);
  assert.equal((await fetch(`${B}/s/${slug}`)).status, 404);
  assert.equal((await api(`/api/pages/${made.id}`)).status, 404);
});
