// Лаборатория, „🚀 Създай“: идея → Claude пише страницата и рекламите → kie.ai рисува корицата и банерите (Claude
// проверява банерите) → в Meta: нов пиксел, нова кампания, ад сет с бюджет за целия тест, рекламите – на пауза →
// публичната страница и формата за предварителна поръчка (Conversions API само със съгласие) → „Пусни“ → числата,
// ранният стоп, присъдата, „Спри“, „Изтрий“, грешка в Meta и „Опитай пак“ без двойни обекти, месечният таван.
// Всичко с фалшиви Meta, Claude и kie.ai.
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
const TOKEN = "EAAlab" + "x".repeat(80);
const KIE_KEY = "kie-good-key-0123456789abcdef";
const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(600, 7), Buffer.from([0xff, 0xd9])]);
const msg = (content, stop = "tool_use") => ({ id: "m", type: "message", role: "assistant", model: "fake", stop_reason: stop, usage: { input_tokens: 1, output_tokens: 1 }, content });

const claude = [];
const kie = [];
const writes = [];
const deletes = [];
const notes = [];
let checks = 0;
let failAdset = 0; // how many ad set POSTs fail before one works
const SPEND = {}; // ad set → spend (EUR)
let nextId = 900;

const PAGE = (n) => ({
  slug: "Postna Trapeza!",
  page: {
    title: "Постната трапеза: 40 рецепти до Бъдни вечер",
    subtitle: "Постни ястия, които изглеждат като от ресторант.",
    benefits: [
      { title: "Бързо", text: "Повечето са до 30 минути." },
      { title: "Вкусно", text: "Без месо, без скука." },
      { title: "<script>alert(1)</script>", text: "Опасен текст се екранира." },
    ],
    trust: {title:"Кой предлага книгата?",text:"Условията за предварителна поръчка са описани по-долу."},
    obstacle: {title:"Какво пречи?",text:"Случайните рецепти често изискват отделно пазаруване."},
    outcome: {title:"Резултат",text:"Примерно постно меню."},
    delay: {title:"Ако отложиш",text:"Остава търсенето на рецепти всяка вечер."},
    value:"Рецептите са на едно място.",how:"Попълни формата.",now:"Заявяваш бройка предварително.",
    audience_title: "Кога е трудно?",
    audience: ["За тези, които постят", "За заети хора"],
    inside_title: "Какво има вътре",
    inside: ["Супи", "Основни", "Десерти"],
    sample_title: "Една рецепта",
    sample: "Боб чорба\n\nПродукти: 500 г боб\nСтъпки: ...",
    offer_title: "Какво получавате",
    offer: ["Книга 120 стр.", "Мека корица"],
    faq: [{ q: "Кога пристига?", a: "След излизането." }],
    cta: "Поръчай предварително",
    description: "40 постни рецепти",
    hero_alt: "Книгата",
    extra_alt: "Ястие",
  },
  ui: { preorder: "Предварителна поръчка", release: "Излиза на {date}" },
  privacy: "Администратор: ДД Тест ЕООД\n\nПрава: ...",
  hero_prompt: "A cookbook on a wooden table",
  extra_prompt: "Lentil soup in a bowl",
  ads: Array.from({ length: n }, (_, i) => ({
    angle: `Ъгъл ${i + 1}`,
    primary: `Текст ${i + 1}. Предварителна поръчка – излиза скоро.`,
    headline: `Заглавие ${i + 1}`,
    description: "Наложен платеж",
    overlay: `Думи ${i + 1}`,
    visual: "Книгата на масата",
    image_prompt: "The cookbook from the reference on a table",
  })),
});

const fake = createServer(async (req, res) => {
  let raw = "";
  for await (const c of req) raw += c;
  const u = new URL(req.url, "http://x");
  const out = (data, status = 200) => {
    res.writeHead(status, { "content-type": "application/json" });
    res.end(JSON.stringify(data));
  };
  if (u.pathname === "/agent/api/notify") {
    notes.push(JSON.parse(raw).text);
    return out({ ok: true });
  }
  if (u.pathname.startsWith("/img/")) {
    res.writeHead(200, { "content-type": "image/jpeg" });
    return res.end(JPEG);
  }
  if (u.pathname.startsWith("/kie/")) {
    if ((req.headers.authorization || "") !== `Bearer ${KIE_KEY}`) return out({ code: 401, msg: "Unauthorized" });
    const p = u.pathname.slice(4);
    if (p === "/api/v1/chat/credit") return out({ code: 200, data: 100 });
    if (p === "/api/v1/jobs/createTask") {
      kie.push(JSON.parse(raw));
      return out({ code: 200, data: { taskId: `task${kie.length}` } });
    }
    if (p === "/api/v1/jobs/recordInfo") {
      const id = u.searchParams.get("taskId");
      return out({ code: 200, data: { taskId: id, state: "success", resultJson: JSON.stringify({ resultUrls: [`${FAKE}/img/${id}.jpg`] }) } });
    }
    return out({ code: 404 });
  }
  if (u.pathname === "/claude/v1/messages") {
    const b = JSON.parse(raw);
    claude.push(b);
    if (["tool", "any"].includes(b.tool_choice?.type)) return out({ type: "error", error: { type: "invalid_request_error", message: "not supported" } }, 400);
    const tool = b.tools?.[0]?.name;
    if (tool === "lab_page") {
      const n = Number(/Реклами: (\d+)/.exec(JSON.stringify(b.messages))?.[1] || 3);
      return out(msg([{ type: "tool_use", id: "t1", name: "lab_page", input: PAGE(n) }]));
    }
    if (tool === "banner_check") {
      checks++;
      const bad = checks === 1; // the first banner has a wrong letter → drawn again
      return out(
        msg([
          {
            type: "tool_use",
            id: "t2",
            name: "banner_check",
            input: bad ? { score: 4, ratings: { hook: 1, product: 2, value: 1, mobile: 0, distinctive: 1, action: 2 }, text_ok: false, product_ok: true, rules_ok: true, problems: ["грешна буква"], fix: "Spell it right" } : { score: 8, ratings: { hook: 2, product: 2, value: 2, mobile: 2, distinctive: 2, action: 1 }, text_ok: true, product_ok: true, rules_ok: true, problems: [] },
          },
        ]),
      );
    }
    return out(msg([{ type: "text", text: "ok" }], "end_turn"));
  }
  // Graph API
  const p = u.pathname.replace(/^\/v\d+\.\d+\//, "");
  const params = Object.fromEntries(new URLSearchParams(req.method === "POST" ? raw : u.search));
  if (params.access_token !== TOKEN) return out({ error: { message: "Invalid OAuth access token.", code: 190 } }, 400);
  if (req.method === "DELETE") {
    deletes.push(p);
    return out({ success: true });
  }
  if (req.method === "GET") {
    if (p === "me") return out({ id: "61594927709904", name: "Tablo App" });
    if (p === "me/adaccounts") return out({ data: [{ id: "act_111", name: "Тестове", currency: "EUR", timezone_name: "Europe/Sofia", account_status: 1 }] });
    if (p === "act_111/promote_pages") return out({ data: [{ id: "55501", name: "Домашна библиотека" }] });
    if (p === "act_111/adspixels") return out({ data: [{ id: "77701", name: "Стар пиксел", last_fired_time: "2026-12-01T10:00:00+0000" }] });
    if (p === "act_111/campaigns")
      return out({
        data: [
          { id: "10001", name: "CBO кампания", status: "ACTIVE", effective_status: "ACTIVE", daily_budget: "2000", objective: "OUTCOME_SALES" },
          { id: "10002", name: "ABO кампания", status: "PAUSED", effective_status: "PAUSED", objective: "OUTCOME_SALES" },
        ],
      });
    if (p === "10001") return out({ id: "10001", name: "CBO кампания", daily_budget: "2000", account_id: "111" });
    if (p === "10002") return out({ id: "10002", name: "ABO кампания", account_id: "111" });
    if (p === "act_111") return out({ id: "act_111", default_dsa_payor: "ДД Тест ЕООД", default_dsa_beneficiary: "Домашна библиотека" });
    if (p === "act_111/adsets") return out({ data: [] });
    if (p === "act_111/ads") return out({ data: [] });
    if (p === "act_111/insights") return out({ data: [] });
    const ins = /^(\d+)\/insights$/.exec(p);
    if (ins) return out({ data: SPEND[ins[1]] != null ? [{ spend: String(SPEND[ins[1]]), impressions: "5000", reach: "4000", inline_link_clicks: "120" }] : [] });
    return out({ error: { message: "Unknown path " + p, code: 100 } }, 400);
  }
  writes.push({ path: p, params });
  if (p === "act_111/adspixels") return out({ id: String(nextId++) });
  if (p === "act_111/adimages") return out({ images: { [params.name]: { hash: "h" + params.name, url: "https://img.test/" + params.name } } });
  if (p === "act_111/campaigns") return out({ id: String(nextId++) });
  if (p === "act_111/adsets") {
    if (failAdset > 0) {
      failAdset--;
      return out({ error: { message: "Invalid parameter", error_user_msg: "Бюджетът е твърде малък.", code: 100 } }, 400);
    }
    return out({ id: String(nextId++) });
  }
  if (p === "act_111/adcreatives") return out({ id: String(nextId++) });
  if (p === "act_111/ads") return out({ id: String(nextId++) });
  if (/^\d+\/events$/.test(p)) return out({ events_received: 1 });
  if (/^\d+$/.test(p)) return out({ success: true });
  return out({ error: { message: "Unsupported post request.", code: 100 } }, 400);
});

let server;
let dbUrl = "";
let cookie = "";
async function api(p, body) {
  const r = await fetch(B + p, { method: body ? "POST" : "GET", headers: { ...(body ? { "content-type": "application/json" } : {}), cookie }, body: body ? JSON.stringify(body) : undefined });
  const set = r.headers.get("set-cookie");
  if (set) cookie = set.split(";")[0];
  return { status: r.status, data: await r.json().catch(() => null) };
}
/** The public form, as the page sends it (same Origin). */
const order = (body, origin = B) => fetch(B + "/api/labp", { method: "POST", headers: { "content-type": "application/json", ...(origin ? { origin } : {}) }, body: JSON.stringify(body) });

test.before(async () => {
  await new Promise((ok) => fake.listen(FAKE_PORT, ok));
  server = spawn(process.execPath, ["--import","./test/fixtures/local-only.mjs","scripts/dev-server.mjs", String(PORT)], {
    cwd: root,
    env: {
      ...process.env,
      DEMO: "",
      PRINT_DB: "1",
      URL: "",
      SETUP_CODE: "labc-setup-code-123",
      META_API_URL: FAKE,
      KIE_API_URL: `${FAKE}/kie`,
      KIE_API_KEY: "",
      ANTHROPIC_API_KEY: "test-key",
      ANTHROPIC_BASE_URL: `${FAKE}/claude`,
      AGENT_TOKEN: "agent-token-agent-token-agent-token-0000",
      AGENT_URL: `${FAKE}/agent`,
      INVOICE_DEFAULTS: JSON.stringify({ seller: { name: "ДД Тест ЕООД", eik: "123456789", address: "София, ул. Тест 1", email: "shop@example.com" } }),
      CB_SITES: JSON.stringify([{ id: "bg", label: "Магазин BG", domain: "shop.test", key: "k" }]),
    },
    stdio: ["ignore", "pipe", "inherit"],
  });
  await new Promise((ok, fail) => {
    server.stdout.on("data", (d) => {
      const m = /db (postgres\S+)/.exec(String(d));
      if (m) dbUrl = m[1];
      if (String(d).includes("dev server on")) ok();
    });
    server.on("exit", () => fail(new Error("server exited")));
  });
});
test.after(() => {
  server?.kill();
  fake.close();
});

const pairs = (path) => writes.filter((w) => w.path === path);

test("Лаборатория „Създай“: page + ads + pixel + campaign, paused → form → launch → numbers → verdict", async () => {
  assert.equal((await api("/api/auth/setup", { email: "m@example.com", name: "Митко", password: "a-long-password", code: "labc-setup-code-123" })).status, 200);
  await api("/api/shops");
  const idea = (await api("/api/lab/ideas", { kind: "book", country: "BG", title: "Постна трапеза", title_bg: "Постна трапеза", summary: "40 постни рецепти", econ: { price: 24.9, unitCost: 6 } })).data.idea;

  // Not ready: no Meta, no kie.ai.
  let ch = (await api(`/api/lab/meta?idea=${idea.id}`)).data;
  assert.equal(ch.connected, false);
  assert.equal(ch.kie, false);
  let r = await api(`/api/lab/ideas/${idea.id}/create`, { account: "act_111" });
  assert.equal(r.status, 400);
  assert.match(r.data.message, /kie\.ai/);

  assert.equal((await api("/api/ads/connect", { token: TOKEN })).status, 200);
  assert.equal((await api("/api/ads/auto/kie", { key: KIE_KEY })).status, 200);
  // A domain that does not point at OrderDesk: the page stays on OrderDesk's address, with a warning.
  assert.equal((await api("/api/lab/settings", { domains: { BG: "https://www.nyama-takav-domein.invalid/x" } })).status, 200);
  assert.equal((await api("/api/lab/settings", { domains: { SK: "not a domain" } })).status, 400);

  ch = (await api(`/api/lab/meta?idea=${idea.id}`)).data;
  assert.equal(ch.connected, true);
  assert.deepEqual(ch.accounts.map((a) => a.id), ["act_111"]);
  assert.equal(ch.suggest.price, 24.9);
  assert.equal(ch.suggest.currency, "EUR");
  assert.equal(ch.suggest.days, 5);
  assert.equal(ch.domains.BG, "nyama-takav-domein.invalid");
  ch = (await api("/api/lab/meta?account=act_111")).data;
  assert.deepEqual(ch.pages, [{ id: "55501", name: "Домашна библиотека" }]);
  assert.equal(ch.pixels[0].id, "77701");
  assert.equal(ch.campaigns.find((c) => c.id === "10001").cbo, true);
  assert.equal(ch.campaigns.find((c) => c.id === "10002").cbo, false);

  const base = { account: "act_111", page: "55501", pageName: "Домашна библиотека", price: 24.9, budget: 50, days: 5, n: 4, format: "4:5" };
  assert.equal((await api(`/api/lab/ideas/${idea.id}/create`, { ...base, page: "" })).status, 400);
  r = await api(`/api/lab/ideas/${idea.id}/create`, { ...base, pixel: "new", campaign: "10001" });
  assert.equal(r.status, 400, "a campaign with its own budget does not take the test's ad set");
  assert.match(r.data.message, /бюджет на кампанията/);

  // „🚀 Създай“: new pixel, new campaign.
  r = await api(`/api/lab/ideas/${idea.id}/create`, { ...base, pixel: "new", pixelName: "Домашна библиотека BG", campaign: "new", note: "акцент върху бързите" });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  const tid = r.data.test.id;
  assert.equal(r.data.test.status, "writing");
  assert.equal((await api(`/api/lab/ideas/${idea.id}/create`, { ...base, pixel: "new", campaign: "new" })).status, 400, "one open test per idea");

  let d = (await api(`/api/lab/tests/${tid}`)).data;
  for (let i = 0; i < 20 && ["writing", "pictures"].includes(d.test.status); i++) {
    await api("/api/lab/kick", {});
    d = (await api(`/api/lab/tests/${tid}`)).data;
  }
  const t = d.test;
  assert.equal(t.status, "ready", JSON.stringify({ status: t.status, error: t.error, step: t.step }));
  assert.equal(t.slug, "postna-trapeza");
  assert.equal(t.url, "https://mitko-poruchki.netlify.app/p/postna-trapeza");
  assert.match(t.opts.warn[0], /не сочи към OrderDesk/);

  // What Claude was told: the market, the price, the date, the privacy notice with the company, the note.
  const ask = claude.find((b) => b.tools?.[0]?.name === "lab_page");
  const text = JSON.stringify(ask.messages);
  assert.match(text, /24,90/);
  assert.match(text, /ДД Тест ЕООД, ЕИК 123456789/);
  assert.match(text, /акцент върху бързите/);
  assert.match(text, /Реклами: 4/);
  assert.match(ask.system, /измислени отзиви/);

  // The pictures: the cover first, then the second picture and 4 banners; the first banner drawn twice (bad letter).
  assert.equal(kie.length, 1 + 1 + 4 + 1);
  assert.match(kie[0].input.prompt, /Постната трапеза: 40 рецепти до Бъдни вечер/);
  assert.equal(t.banners.length, 4);
  assert.ok(t.banners.every((b) => b.state === "ok" && b.use && b.img.startsWith("/m/")));
  assert.ok(t.hero.startsWith("/m/"));

  // Meta: a new pixel, a paused sales campaign, the ad set with the whole budget, 4 ads.
  const m = t.meta;
  assert.equal(pairs("act_111/adspixels").length, 1);
  assert.equal(pairs("act_111/adspixels")[0].params.name, "Домашна библиотека BG");
  assert.equal(m.pixel_new, true);
  const camp = pairs("act_111/campaigns")[0].params;
  assert.equal(camp.objective, "OUTCOME_SALES");
  assert.equal(camp.status, "PAUSED");
  assert.equal(camp.special_ad_categories, "[]");
  assert.equal(camp.is_adset_budget_sharing_enabled, "false");
  const set = pairs("act_111/adsets")[0].params;
  assert.equal(set.status, "PAUSED");
  assert.equal(set.lifetime_budget, "5000");
  assert.equal(set.optimization_goal, "OFFSITE_CONVERSIONS");
  assert.deepEqual(JSON.parse(set.promoted_object), { pixel_id: m.pixel_id, custom_event_type: "PURCHASE" });
  assert.deepEqual(JSON.parse(set.targeting).geo_locations, { countries: ["BG"] });
  assert.equal(set.dsa_payor, "ДД Тест ЕООД");
  assert.equal(set.dsa_beneficiary, "Домашна библиотека");
  assert.equal(Date.parse(set.end_time) - Date.parse(set.start_time), 5 * 86400e3);
  assert.equal(pairs("act_111/adimages").length, 4);
  assert.equal(pairs("act_111/ads").length, 4);
  assert.ok(pairs("act_111/ads").every((a) => a.params.status === "ACTIVE" && a.params.adset_id === m.adset_id));
  const spec = JSON.parse(pairs("act_111/adcreatives")[0].params.object_story_spec);
  assert.equal(spec.page_id, "55501");
  assert.equal(spec.link_data.link, "https://mitko-poruchki.netlify.app/p/postna-trapeza");
  assert.match(pairs("act_111/adcreatives")[0].params.url_tags, /utm_id=\{\{ad\.id\}\}/);
  assert.ok(notes.some((n) => /готово за пускане/.test(n)));

  // The public page.
  let res = await fetch(`${B}/p/postna-trapeza`);
  assert.equal(res.status, 200);
  assert.match(res.headers.get("content-security-policy"), /connect\.facebook\.net/);
  assert.match(res.headers.get("x-robots-tag"), /noindex/);
  let html = await res.text();
  assert.deepEqual([...html.matchAll(/data-step="(\d+)"/g)].map(m=>Number(m[1])),[1,2,3,4,5,6,7,8,9,10]);
  assert.match(html,/Заявяваш бройка предварително/);
  assert.match(html,/Примерно постно меню/);
  assert.match(html, /<h1>Постната трапеза: 40 рецепти до Бъдни вечер<\/h1>/);
  assert.match(html, /24,90/);
  assert.match(html, /Плащате при получаване/);
  assert.match(html, /ЕИК\/ID 123456789/);
  assert.ok(!html.includes("<script>alert(1)"), "Claude's text is escaped");
  assert.match(html, /&lt;script&gt;/);
  assert.match(html, new RegExp(`"px":"${m.pixel_id}"`));
  assert.match(html, /src="\/assets\/lab-page\.js"/);
  assert.equal((await fetch(`${B}/p/nyama-takava`)).status, 404);
  assert.deepEqual(await (await fetch(`${B}/api/labp?ping=1`)).json(), { od: 1 });

  // The form: only from the page itself; checks; a try before the launch is not counted.
  assert.equal((await order({ t: "o", s: "postna-trapeza", name: "Иван", phone: "0888123456", city: "Пловдив" }, "https://evil.test")).status, 403);
  assert.equal((await order({ t: "o", s: "postna-trapeza", name: "Иван", phone: "0888123456", city: "Пловдив" }, null)).status, 403);
  res = await order({ t: "o", s: "postna-trapeza", name: "Иван", phone: "12", city: "Пловдив" });
  assert.equal(res.status, 400);
  assert.equal((await res.json()).error, "phone");
  res = await order({ t: "o", s: "postna-trapeza", name: "Проба", phone: "0888 111 222", city: "София", qty: 1 });
  assert.equal(res.status, 200);
  assert.match((await res.json()).id, /^lab\d+$/);

  // „▶ Пусни“: the ad set (from today) and the new campaign start; the idea is „На тест“.
  r = await api(`/api/lab/tests/${tid}/launch`, {});
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.equal(r.data.test.status, "live");
  const setW = writes.filter((w) => w.path === m.adset_id);
  assert.ok(setW.some((w) => w.params.end_time) && setW.some((w) => w.params.status === "ACTIVE"));
  assert.ok(writes.some((w) => w.path === m.campaign_id && w.params.status === "ACTIVE"));
  assert.equal((await api("/api/lab")).data.ideas.find((i) => i.id === idea.id).status, "testing");

  // Visits and pre-orders while it runs; with consent → Conversions API with the hashed phone (+359).
  assert.equal((await order({ t: "v", s: "postna-trapeza" })).status, 204);
  res = await order({ t: "o", s: "postna-trapeza", name: "Мария Петрова", phone: "0888 123 456", city: "Варна", qty: 2, offers: true, consent: true, utm: { utm_campaign: "Лаборатория", bad: "x" }, fbp: "fb.1.1.2" });
  assert.equal(res.status, 200);
  const ev = await (async () => {
    for (let i = 0; i < 20; i++) {
      const w = writes.find((x) => x.path === `${m.pixel_id}/events`);
      if (w) return JSON.parse(w.params.data)[0];
      await new Promise((ok) => setTimeout(ok, 50));
    }
  })();
  assert.equal(ev.event_name, "Purchase");
  assert.equal(ev.custom_data.value, 49.8);
  const { createHash } = await import("node:crypto");
  assert.deepEqual(ev.user_data.ph, [createHash("sha256").update("359888123456").digest("hex")]);
  assert.equal(ev.user_data.fbp, "fb.1.1.2");
  await order({ t: "o", s: "postna-trapeza", name: "Петър", phone: "+359 899 000 111", city: "Русе" }); // no consent → no event
  assert.equal(writes.filter((x) => x.path === `${m.pixel_id}/events`).length, 1);
  assert.ok(notes.some((n) => /Предварителна поръчка №2/.test(n)));

  // The numbers: 30 € spent, 2 pre-orders – it goes on.
  SPEND[m.adset_id] = 30;
  r = await api(`/api/lab/tests/${tid}/check`, {});
  assert.equal(r.data.test.status, "live");
  assert.equal(r.data.test.stats.spend_eur, 30);
  assert.equal(r.data.test.stats.signups, 2);
  assert.equal(r.data.test.stats.qty, 3);
  assert.equal(r.data.test.views, 1);
  d = (await api(`/api/lab/tests/${tid}`)).data;
  assert.equal(d.signups.filter((x) => x.live).length, 2);
  assert.equal(d.signups.filter((x) => !x.live).length, 1, "the try before the launch");
  assert.deepEqual(d.signups.find((x) => x.name === "Мария Петрова").utm, { utm_campaign: "Лаборатория" });

  // „⏸ Спри“: 15 € per pre-order is over the maximum → „не“, the idea goes to „Неуспешни“.
  r = await api(`/api/lab/tests/${tid}/stop`, {});
  assert.equal(r.data.test.status, "done");
  assert.equal(r.data.test.verdict, "no");
  assert.match(r.data.test.verdict_why, /2 заявки по 15,00 €/);
  assert.ok(writes.some((w) => w.path === m.adset_id && w.params.status === "PAUSED"));
  assert.equal((await api("/api/lab")).data.ideas.find((i) => i.id === idea.id).status, "lost");
  html = await (await fetch(`${B}/p/postna-trapeza`)).text();
  assert.match(html, /Предварителните поръчки са затворени/);
  assert.equal((await order({ t: "o", s: "postna-trapeza", name: "Късно", phone: "0888999888", city: "Сливен" })).status, 410);

  // A second idea: an existing pixel and campaign; Meta refuses the ad set once → „Опитай пак“ goes on from there
  // (no second campaign, no second upload of the banners).
  const idea2 = (await api("/api/lab/ideas", { kind: "book", country: "BG", title: "Еърфрайър", econ: { price: 19.9, unitCost: 5 } })).data.idea;
  failAdset = 1;
  const before = { camps: pairs("act_111/campaigns").length, imgs: pairs("act_111/adimages").length, px: pairs("act_111/adspixels").length };
  r = await api(`/api/lab/ideas/${idea2.id}/create`, { ...base, n: 3, pixel: "77701", pixelName: "Стар пиксел", campaign: "10002" });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  const t2 = r.data.test.id;
  d = (await api(`/api/lab/tests/${t2}`)).data;
  for (let i = 0; i < 20 && ["writing", "pictures"].includes(d.test.status); i++) {
    await api("/api/lab/kick", {});
    d = (await api(`/api/lab/tests/${t2}`)).data;
  }
  assert.equal(d.test.status, "failed");
  assert.match(d.test.error, /Бюджетът е твърде малък/);
  r = await api(`/api/lab/tests/${t2}/retry`, {});
  assert.equal(r.status, 200);
  d = (await api(`/api/lab/tests/${t2}`)).data;
  for (let i = 0; i < 10 && d.test.status !== "ready"; i++) {
    await api("/api/lab/kick", {});
    d = (await api(`/api/lab/tests/${t2}`)).data;
  }
  assert.equal(d.test.status, "ready", d.test.error);
  assert.equal(pairs("act_111/campaigns").length, before.camps, "the existing campaign");
  assert.equal(pairs("act_111/adspixels").length, before.px, "the existing pixel");
  assert.equal(pairs("act_111/adimages").length, before.imgs + 3, "each banner uploaded once");
  assert.equal(d.test.meta.campaign_id, "10002");
  assert.equal(d.test.meta.pixel_id, "77701");
  assert.equal(d.test.slug, "postna-trapeza-2", "the address is unique");

  // The monthly cap: 30 € spent this month + 50 € > 60 €.
  assert.equal((await api("/api/lab/settings", { monthCap: 60 })).status, 200);
  r = await api(`/api/lab/tests/${t2}/launch`, {});
  assert.equal(r.status, 400);
  assert.match(r.data.message, /месечния таван/);
  await api("/api/lab/settings", { monthCap: 200 });
  assert.equal((await api(`/api/lab/tests/${t2}/launch`, {})).data.test.status, "live");
  // Early stop: half the budget without a single pre-order (the sync does this every 30 min; here „Провери“).
  SPEND[d.test.meta.adset_id] = 26;
  r = await api(`/api/lab/tests/${t2}/check`, {});
  assert.equal(r.data.test.status, "done");
  assert.equal(r.data.test.verdict, "no");
  assert.match(r.data.test.verdict_why, /без нито една заявка.*ранен стоп/);
  // The existing campaign is not paused (only the test's ad set).
  assert.ok(!writes.some((w) => w.path === "10002" && w.params.status === "PAUSED"));

  // Delete a ready test: its new campaign in Meta goes too.
  const idea3 = (await api("/api/lab/ideas", { kind: "digital", country: "BG", title: "Е-книга", econ: { price: 9.9, unitCost: 0 } })).data.idea;
  r = await api(`/api/lab/ideas/${idea3.id}/create`, { ...base, n: 2, pixel: "77701", campaign: "new" });
  const t3 = r.data.test.id;
  d = (await api(`/api/lab/tests/${t3}`)).data;
  for (let i = 0; i < 20 && ["writing", "pictures"].includes(d.test.status); i++) {
    await api("/api/lab/kick", {});
    d = (await api(`/api/lab/tests/${t3}`)).data;
  }
  assert.equal(d.test.status, "ready", d.test.error);
  // A digital product: the form asks for the e-mail.
  html = await (await fetch(`${B}/p/${d.test.slug}`)).text();
  assert.match(html, /name="email"/);
  assert.ok(!html.includes('name="city"'));
  assert.equal((await api(`/api/lab/tests/${t3}/delete`, {})).status, 200);
  assert.ok(deletes.includes(d.test.meta.campaign_id));
  assert.equal((await fetch(`${B}/p/${d.test.slug}`)).status, 404);

  // The overview: the latest test of each idea.
  const ov = (await api("/api/lab")).data;
  assert.equal(ov.tests[idea.id].verdict, "no");
  assert.equal(ov.tests[idea3.id], undefined);
});
