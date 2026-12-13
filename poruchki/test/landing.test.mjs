// Рекламен мениджър → Лендинги: страницата се чете (c.js → /api/collect), Claude пише теста, kie.ai прави снимката
// (проверена от Claude – първата е лоша, втори опит) и клипа (Kling), те се пазят тук (/m/ с части), прегледът по
// линк, промени и одобрение, A/B (pings с „12B“ → lp_days → присъда), победителят остава за всички, „Спри промените“,
// автоматичният режим (сам чете, сам пуска). Всичко е фалшиво: Meta, Claude, kie.ai, кол агентът.
import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const PORT = 10500 + Math.floor(Math.random() * 300);
const FAKE_PORT = PORT + 700;
const B = `http://localhost:${PORT}`;
const FAKE = `http://127.0.0.1:${FAKE_PORT}`;
const TOKEN = "EAAland" + "x".repeat(80);
const KIE_KEY = "kie-good-key-0123456789abcdef";
const sofia = (d = new Date()) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Sofia", year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
const TODAY = sofia();
const YDAY = sofia(new Date(Date.now() - 86400e3));
const daysAgo = (n) => sofia(new Date(Date.now() - n * 86400e3));
const OLD = new Date(Date.now() - 20 * 86400e3).toISOString();

// ---------- Meta: two ads, one to /gel, one to /krem ----------
const camp = { id: "1001", name: "ABO Гел", status: "ACTIVE", effective_status: "ACTIVE", created_time: OLD };
const set1 = { id: "2001", name: "Коляно", campaign_id: "1001", status: "ACTIVE", effective_status: "ACTIVE", daily_budget: "1000", created_time: OLD };
const creative = (n, page) => ({ id: "cr" + n, title: `Заглавие ${n}`, body: `Ставаш ли сутрин като робот? Текст ${n}`, image_url: `https://img.test/big-${n}.jpg`, thumbnail_url: `https://img.test/${n}.jpg`,
  url_tags: "utm_source=facebook&utm_id={{ad.id}}", object_story_spec: { page_id: "555", link_data: { link: `https://shop.test/${page}?x=1`, message: `Текст ${n}`, call_to_action: { type: "ORDER_NOW" } } } });
const ads = [
  { id: "3001", name: "Гел реклама", adset_id: "2001", campaign_id: "1001", status: "ACTIVE", effective_status: "ACTIVE", created_time: OLD, creative: creative(1, "gel") },
  { id: "3002", name: "Крем реклама", adset_id: "2001", campaign_id: "1001", status: "ACTIVE", effective_status: "ACTIVE", created_time: OLD, creative: creative(2, "krem") },
];
const notes = [];
const claude = [];
const kie = [];
const tasks = new Map();
let pictureChecks = 0;
let plans = 0;
const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(600, 7), Buffer.from([0xff, 0xd9])]);
// A fake MP4: "ftyp" at bytes 4–8, 6000 bytes – enough to ask for it in parts.
const MP4 = Buffer.concat([Buffer.from([0, 0, 0, 0x18]), Buffer.from("ftypmp42"), Buffer.alloc(5988, 3)]);
const msg = (content, stop = "tool_use") => ({ id: "m", type: "message", role: "assistant", model: "fake", stop_reason: stop, usage: { input_tokens: 1, output_tokens: 1 }, content });

// The first plan (for /gel): a new headline, a price change (thrown away), benefits, a picture, a clip, a sticky
// button and a hidden paragraph (a 6th change – over the limit of 5).
const PLAN_GEL = {
  focus: 1, audit:[{step:1,state:"weak",element:0,note:"Липсва конкретна полза."}],
  analysis: "КАКВО КАЗВАТ ДАННИТЕ\n200 души от Meta, **5** поръчки.\nКЪДЕ ГУБИМ ХОРАТА\nПървият екран не повтаря куката.\nКАКВО ПРОМЕНЯМЕ И ЗАЩО\nЗаглавието като рекламата.",
  title: "Заглавието като рекламата",
  hypothesis: "Повече хора стигат до формата, защото заглавието продължава куката.",
  changes: [
    { type: "text", target: 0, text: "Сутрин без скованост в коленете", why: "Куката на рекламата е за сутринта." },
    { type: "text", target: 3, text: "19,90 €", why: "по-ниска цена" },
    { type: "insert", target: 1, where: "after", block: { kind: "bullets", title: "Защо гелът", items: ["Пчелна отрова", "Билки", "Попива бързо"] }, why: "Ползите са скрити ниско." },
    { type: "insert", target: 2, where: "after", block: { kind: "image", alt: "Гелът в ръка" }, media: { prompt: "Hands applying the gel to a knee", ref: "p1", format: "4:5" }, why: "Продуктът в употреба." },
    { type: "insert", target: 4, where: "before", block: { kind: "video", alt: "Клип с гела" }, media: { prompt: "Slow rotation of the jar on a wooden table", ref: "p1" }, why: "Движение задържа." },
    { type: "sticky", text: "Поръчай с наложен платеж", why: "Формата е на 90%." },
    { type: "hide", target: 5, why: "излишен текст" },
  ],
  risks: [],
};
// The second plan (for /krem, the automatic mode): only text and a note – no pictures, so it is ready at once.
const PLAN_KREM = {
  focus: 9,
  audit:Array.from({length:10},(_,i)=>({step:i+1,state:i===0?"present":"missing",element:i===0?0:-1,note:i===0?"Заглавие":"Няма отделна секция"})),
  analysis: "КАКВО КАЗВАТ ДАННИТЕ\nМалко стигат до формата.",
  title: "Наложен платеж в началото",
  hypothesis: "Плащането при получаване горе намалява страха.",
  changes: [
    { type: "insert", target: 0, where: "after", block: { kind: "note", text: "Плащаш при получаване – с наложен платеж." }, why: "Страхът от плащане." },
    { type: "insert", target: 1, where: "after", block: { kind: "cta", text: "Към поръчката" }, why: "Формата е ниско." },
  ],
  risks: [],
};

const fake = createServer(async (req, res) => {
  let raw = "";
  for await (const c of req) raw += c;
  const u = new URL(req.url, "http://x");
  const out = (data, status = 200) => {
    res.writeHead(status, { "content-type": "application/json" });
    res.end(JSON.stringify(data));
  };
  if (u.pathname === "/agent/api/notify") {
    notes.push(JSON.parse(raw));
    return out({ ok: true });
  }
  if (u.pathname.startsWith("/img/")) {
    res.writeHead(200, { "content-type": "image/jpeg" });
    return res.end(JPEG);
  }
  if (u.pathname.startsWith("/vid/")) {
    res.writeHead(200, { "content-type": "video/mp4" });
    return res.end(MP4);
  }
  if (u.pathname.startsWith("/kie/")) {
    if ((req.headers.authorization || "") !== `Bearer ${KIE_KEY}`) return out({ code: 401, msg: "Unauthorized" });
    const p = u.pathname.slice(4);
    if (p === "/api/v1/chat/credit") return out({ code: 200, msg: "success", data: 500 });
    if (p === "/api/v1/jobs/createTask") {
      const b = JSON.parse(raw);
      kie.push(b);
      const id = `task${kie.length}`;
      tasks.set(id, b.model);
      return out({ code: 200, msg: "success", data: { taskId: id } });
    }
    if (p === "/api/v1/jobs/recordInfo") {
      const id = u.searchParams.get("taskId");
      const video = /kling/.test(tasks.get(id) || "");
      return out({ code: 200, msg: "success", data: { taskId: id, state: "success", resultJson: JSON.stringify({ resultUrls: [`${FAKE}/${video ? "vid" : "img"}/${id}.${video ? "mp4" : "jpg"}`] }) } });
    }
    return out({ code: 404, msg: "no" });
  }
  if (u.pathname === "/claude/v1/messages") {
    const b = JSON.parse(raw);
    claude.push(b);
    // Like Claude Sonnet 5.5: a forced tool is a 400.
    if (["tool", "any"].includes(b.tool_choice?.type)) return out({ type: "error", error: { type: "invalid_request_error", message: 'tool_choice: type "tool" and "any" are not supported for this model.' } }, 400);
    const tool = b.tools?.[0]?.name;
    if (tool === "landing_plan") {
      plans++;
      const krem = String(b.messages[0].content).includes("Крем за ръце");
      return out(msg([{ type: "tool_use", id: "t1", name: "landing_plan", input: krem ? PLAN_KREM : PLAN_GEL }]));
    }
    if (tool === "picture_check") {
      pictureChecks++;
      const bad = pictureChecks === 1;
      return out(
        msg([
          {
            type: "tool_use",
            id: "t2",
            name: "picture_check",
            input: bad ? { score: 4, product_ok: false, text_ok: true, rules_ok: true, problems: ["бурканът е изкривен"], fix: "Keep the jar exactly as in the reference" } : { score: 8, product_ok: true, text_ok: true, rules_ok: true, problems: [] },
          },
        ]),
      );
    }
    return out(msg([{ type: "text", text: "ok" }], "end_turn"));
  }
  // Meta Graph API
  const p = u.pathname.replace(/^\/v\d+\.\d+\//, "");
  const params = Object.fromEntries(new URLSearchParams(req.method === "GET" ? u.search : raw));
  if (params.access_token !== TOKEN) return out({ error: { message: "Invalid OAuth access token.", type: "OAuthException", code: 190 } }, 400);
  if (req.method === "GET") {
    if (p === "me") return out({ id: "61594927709904", name: "Tablo App" });
    if (p === "me/adaccounts") return out({ data: [{ id: "act_111", name: "BeeVenom", currency: "EUR", timezone_name: "Europe/Sofia", account_status: 1 }] });
    if (p === "act_111/campaigns") return out({ data: [camp] });
    if (p === "act_111/adsets") return out({ data: [set1] });
    if (p === "act_111/ads") return out({ data: ads });
    if (p === "act_111/insights") {
      if (params.date_preset === "last_7d") return out({ data: ads.map((a) => ({ ad_id: a.id, frequency: "1.4", inline_link_click_ctr: "1.2" })) });
      const range = JSON.parse(params.time_range);
      const rows = [];
      for (const a of ads)
        for (const day of [YDAY, TODAY].filter((d) => d >= range.since && d <= range.until))
          rows.push({ ad_id: a.id, adset_id: "2001", campaign_id: "1001", date_start: day, spend: "5", impressions: "4000", reach: "3000", inline_link_clicks: "60", actions: [], action_values: [] });
      return out({ data: rows });
    }
    const one = ads.find((a) => a.id === p);
    if (one) return out(one);
    return out({ error: { message: "Unknown path " + p, code: 100 } }, 400);
  }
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
// What the shop page sends (c.js): text/plain from the shop's own domain.
const collect = (body, origin = "https://shop.test") => fetch(`${B}/api/collect`, { method: "POST", headers: { "content-type": "text/plain", origin }, body: JSON.stringify(body) });
const lp = async (q) => {
  const r = await fetch(`${B}/api/lp?${q}`);
  return { status: r.status, headers: r.headers, data: await r.json() };
};

// What c.js reads on /gel.
const SNAP_GEL = {
  t: "snap",
  page: "/gel",
  h: 5200,
  vw: 390,
  vh: 780,
  formY: 0.9,
  title: "Гел с пчелна отрова",
  lang: "bg",
  device: "mobile",
  items: [
    { g: "h1", t: "Гел с пчелна отрова за стави", y: 0.02, fs: 28 },
    { g: "p", t: "Натурален гел с пчелна отрова и билки.", y: 0.06, fs: 16 },
    { g: "img", s: "gel-main.jpg", u: "https://shop.test/img/gel-main.jpg", y: 0.1, w: 390, h: 390, al: "Гелът" },
    { g: "span", t: "39,90 €", y: 0.15 },
    { g: "h2", t: "Как действа", y: 0.3 },
    { g: "p", t: "Втрива се лесно и попива бързо.", y: 0.32 },
    { g: "button", t: "Поръчай сега", y: 0.2, b: 1 },
    { g: "label", t: "Телефон", y: 0.9, f: 1 },
    { g: "script", t: "не е позволен таг", y: 0.5 },
    { g: "img", u: "https://shop.test/no-name.jpg", y: 0.5 },
  ],
};
const SNAP_KREM = {
  t: "snap",
  page: "/krem",
  h: 3000,
  vw: 390,
  vh: 780,
  formY: 0.8,
  title: "Крем за ръце",
  lang: "bg",
  device: "mobile",
  items: [
    { g: "h1", t: "Крем за ръце с пчелна отрова", y: 0.02 },
    { g: "p", t: "За сухи и напукани ръце.", y: 0.05 },
    { g: "p", t: "Състав: пчелна отрова, восък.", y: 0.4 },
  ],
};

test.before(async () => {
  await new Promise((ok) => fake.listen(FAKE_PORT, ok));
  server = spawn(process.execPath, ["scripts/dev-server.mjs", String(PORT)], {
    cwd: root,
    env: {
      ...process.env,
      DEMO: "",
      PRINT_DB: "1",
      SETUP_CODE: "land-setup-code-123",
      META_API_URL: FAKE,
      KIE_API_URL: `${FAKE}/kie`,
      KIE_API_KEY: "",
      ANTHROPIC_API_KEY: "test-key",
      ANTHROPIC_BASE_URL: `${FAKE}/claude`,
      AGENT_TOKEN: "agent-token-agent-token-agent-token-0000",
      AGENT_URL: `${FAKE}/agent`,
      CB_SITES: JSON.stringify([{ id: "bg", label: "BeeVenom BG", domain: "shop.test", key: "k" }]),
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

test("Лендинги: read the page, the plan, a checked picture and a clip, preview, A/B, the winner for everyone, the automatic mode", async () => {
  assert.equal((await api("/api/auth/setup", { email: "m@example.com", name: "Митко", password: "a-long-password", code: "land-setup-code-123" })).status, 200);
  await api("/api/shops");
  assert.equal((await api("/api/ads/connect", { token: TOKEN })).status, 200);
  const goals = { targetCpa: 10, maxCpa: 16, hoursFrom: 0, hoursTo: 24 };
  const set = await api("/api/ads/settings", { accounts: { act_111: { managed: true, shop: "bg", mode: "semi", goals } } });
  assert.equal(set.status, 200, JSON.stringify(set.data));
  assert.equal((await api("/api/ads/auto/kie", { key: KIE_KEY })).status, 200);

  // People from Meta on both pages (14 days), and the product with its photo (p1 – the model for the pictures).
  const pg = (await import("pg")).default;
  const db = new pg.Client({ connectionString: dbUrl });
  await db.connect();
  for (const [landing, people, checkout, ordered] of [["/gel?x=1", 150, 25, 4], ["/gel/", 50, 5, 1], ["/krem", 120, 6, 1]])
    await db.query("INSERT INTO visit_days (shop, day, landing, channel, visits, people, checkout, filling, ordered) VALUES ('bg', $1, $2, 'meta', $3, $3, $4, $4, $5)", [YDAY, landing, people, checkout, ordered]);
  await db.query(`INSERT INTO products (shop, cb_id, title, image) VALUES ('bg', 1, 'Гел с пчелна отрова', 'https://shop.test/p/gel.jpg')`);
  assert.equal((await api("/api/ads/sync", { account: "act_111" })).status, 200);

  // The tab: both landings, nothing read yet.
  let ov = (await api("/api/ads/lp?account=act_111")).data;
  assert.equal(ov.mode, "semi");
  assert.equal(ov.kie.connected, true);
  const gel = ov.pages.find((p) => p.path === "/gel");
  assert.ok(gel, JSON.stringify(ov.pages.map((p) => p.key)));
  assert.equal(gel.key, "bg|/gel");
  assert.equal(gel.url, "https://shop.test/gel");
  assert.equal(gel.page, null);
  assert.equal(gel.lp.people,200);
  assert.deepEqual(gel.funnel.current,{visits:200,checkout:30,filling:30,ordered:5});
  assert.equal(gel.funnel.rates[2].now,16.7);
  assert.ok(ov.pages.some((p) => p.path === "/krem"));

  // A shop page that nobody asked about: nothing to do; an unknown domain: 404.
  assert.deepEqual((await lp("h=shop.test&p=/gel")).data, {});
  assert.equal((await lp("h=other.test&p=/gel")).status, 404);

  // „Анализирай и предложи“: the page is not read yet → c.js is asked to read it.
  const ask = await api("/api/ads/lp/analyze", { account: "act_111", shop: "bg", path: "/gel", url: "https://shop.test/gel?x=1", note: "Заглавието да е за сутринта." });
  assert.equal(ask.status, 200, JSON.stringify(ask.data));
  assert.equal(ask.data.waiting, "snap");
  let cfg = await lp("h=www.shop.test&p=/gel/");
  assert.deepEqual(cfg.data, { snap: 1 }, "the same page with www and a slash");
  assert.match(cfg.headers.get("netlify-cdn-cache-control"), /s-maxage=60/);
  assert.equal(cfg.headers.get("access-control-allow-origin"), "*");

  // c.js reads the page: from another domain – not taken; from the shop – the plan starts (here: with the next kick).
  assert.equal((await collect(SNAP_GEL, "https://evil.test")).status, 403);
  assert.equal((await collect(SNAP_GEL)).status, 204);
  const pageRow = (await db.query("SELECT * FROM lp_pages WHERE path = '/gel'")).rows[0];
  assert.equal(pageRow.want_snap_at, null);
  assert.equal(pageRow.outline.items.length, 8, "no script tag, no picture without a name");
  assert.equal(pageRow.outline.items[3].p, 1, "the price is marked");
  assert.equal(pageRow.outline.formY, 0.9);
  assert.equal((await collect(SNAP_GEL)).status, 204, "a second reading is ignored");
  assert.deepEqual((await lp("h=shop.test&p=/gel")).data, {}, "no more reading");
  const job = (await db.query("SELECT * FROM ads_jobs WHERE kind = 'lp_plan'")).rows;
  assert.equal(job.length, 1);
  assert.equal(job[0].params.note, "Заглавието да е за сутринта.");

  // The background work (here – in the request): the plan → the picture (bad → again) and the clip → waits for approval.
  const kick = await api("/api/ads/auto/kick", {});
  assert.equal(kick.status, 200, JSON.stringify(kick.data));
  const call = claude.find((c) => c.tools?.[0]?.name === "landing_plan");
  assert.ok(call, "Claude was asked for a plan");
  const text = call.messages[0].content;
  assert.match(text, /#0 h1 · 2% · 28px · „Гел с пчелна отрова за стави“/);
  assert.match(text, /#3 span · 15% · \[цена\]/);
  assert.match(text, /#7 label · 90% · \[във формата\]/);
  assert.match(text, /Формата за поръчка започва на 90%/);
  assert.match(text, /"from_meta":\{"people":200,"reached_form":30,"typed":30,"ordered":5,"conversion_pct":2\.5\}/, "the numbers of /gel?x=1 count for /gel");
  assert.match(text, /Ставаш ли сутрин като робот\? Текст 1/, "the ad that leads there");
  assert.ok(!/Текст 2/.test(text), "not the ad of the other page");
  assert.match(text, /"ref":"p1","product":"Гел с пчелна отрова"/);
  assert.match(text, /Бележка от собственика: Заглавието да е за сутринта\./);
  assert.match(call.system, /Без измислени отзиви/);
  assert.match(call.system, /Не пипай и не скривай цените/);
  assert.match(call.system, /Клипът е 5 секунди/);

  // kie.ai: the picture with the product as the model, the clip from the product photo (Kling), and the picture again.
  assert.equal(kie.length, 3, JSON.stringify(kie.map((k) => k.model)));
  const [pic1, clip, pic2] = kie;
  assert.equal(pic1.model, "gpt-image-2-6/flare-image-to-image");
  assert.deepEqual(pic1.input.input_urls, ["https://shop.test/p/gel.jpg"]);
  assert.equal(pic1.input.resolution, "1K");
  assert.match(pic1.input.prompt, /No text, letters, numbers/);
  assert.equal(clip.model, "kling-2.6/image-to-video");
  assert.deepEqual(clip.input.image_urls, ["https://shop.test/p/gel.jpg"]);
  assert.equal(clip.input.duration, "5");
  assert.equal(clip.input.sound, false);
  assert.match(pic2.input.prompt, /fix this from the previous attempt: Keep the jar exactly/);
  assert.equal(pictureChecks, 2, "only the pictures are checked, not the clip");

  ov = (await api("/api/ads/lp?account=act_111")).data;
  let page = ov.pages.find((p) => p.path === "/gel");
  let t = page.tests[0];
  assert.equal(t.status, "review", JSON.stringify(t));
  assert.equal(t.title, "Заглавието като рекламата");
  assert.equal(t.by, `user:${(await db.query("SELECT id FROM users")).rows[0].id}`);
  assert.equal(t.changes.length, 5, "up to 5 changes");
  assert.ok(t.risks.some(r=>r.includes("Непълна проверка")));
  assert.deepEqual(t.changes.map((c) => c.type), ["text", "insert", "insert", "insert", "sticky"]);
  assert.match(t.error, /цена или е във формата/, "the price change was thrown away");
  assert.equal(t.changes[0].target.x, "гел с пчелна отрова за стави");
  assert.equal(t.changes[0].before, "Гел с пчелна отрова за стави");
  const img = t.changes[2].media;
  const vid = t.changes[3].media;
  assert.equal(img.state, "done");
  assert.equal(img.tries, 2);
  assert.equal(img.qa.verdict, "ok");
  assert.match(img.url, /^\/m\/[0-9a-f]{20}\.jpg$/);
  assert.equal(vid.state, "done");
  assert.match(vid.url, /^\/m\/[0-9a-f]{20}\.mp4$/);
  assert.equal(page.page.items, 8);

  // The pictures and clips are ours now: the whole picture, the clip in parts (as Safari asks for it).
  let r = await fetch(B + img.url);
  assert.equal(r.status, 200);
  assert.equal(r.headers.get("content-type"), "image/jpeg");
  assert.match(r.headers.get("cache-control"), /immutable/);
  assert.equal(Buffer.from(await r.arrayBuffer()).length, JPEG.length);
  r = await fetch(B + vid.url, { headers: { range: "bytes=0-99" } });
  assert.equal(r.status, 206);
  assert.equal(r.headers.get("content-range"), `bytes 0-99/${MP4.length}`);
  assert.deepEqual(Buffer.from(await r.arrayBuffer()), MP4.subarray(0, 100));
  r = await fetch(B + vid.url, { headers: { range: "bytes=-10" } });
  assert.deepEqual(Buffer.from(await r.arrayBuffer()), MP4.subarray(MP4.length - 10));
  assert.equal((await fetch(B + vid.url, { headers: { range: "bytes=99999-" } })).status, 416);
  assert.equal((await fetch(`${B}/m/0123456789abcdef0123.jpg`)).status, 404);
  assert.equal((await fetch(`${B}/m/..%2Fetc.jpg`)).status, 404);

  // Nobody sees it yet – only with the preview link (?odx=<token>), and then everything at once.
  assert.deepEqual((await lp("h=shop.test&p=/gel")).data, {});
  assert.deepEqual((await lp("h=shop.test&p=/gel&v=" + "0".repeat(24))).data, {}, "a wrong token");
  cfg = await lp(`h=shop.test&p=/gel&v=${t.token}`);
  assert.equal(cfg.headers.get("cache-control"), "no-store");
  assert.equal(cfg.data.s, 100);
  assert.equal(cfg.data.pv, "Заглавието като рекламата");
  assert.deepEqual(cfg.data.x[0], { o: "text", g: "h1", x: "гел с пчелна отрова за стави", tx: "Сутрин без скованост в коленете" });
  assert.deepEqual(cfg.data.x[1], { o: "insert", g: "p", x: "натурален гел с пчелна отрова и билки.", w: "a", k: "bullets", ti: "Защо гелът", it: ["Пчелна отрова", "Билки", "Попива бързо"] });
  assert.deepEqual(cfg.data.x[2], { o: "insert", g: "img", s: "gel-main.jpg", w: "a", k: "image", m: img.url, al: "Гелът в ръка" });
  assert.equal(cfg.data.x[3].k, "video");
  assert.equal(cfg.data.x[3].w, "b");
  assert.deepEqual(cfg.data.x[4], { o: "sticky", tx: "Поръчай с наложен платеж" });

  // A second analysis of the same page – not while one waits.
  assert.equal((await api("/api/ads/lp/analyze", { account: "act_111", shop: "bg", path: "/gel", url: "https://shop.test/gel" })).status, 400);

  // A new picture with what to fix; then the edits: a shorter headline, no sticky button, 30% of the people.
  const regen = await api(`/api/ads/lp/tests/${t.id}/regen`, { i: 2, fix: "по-светло, бурканът по-голям" });
  assert.equal(regen.status, 200, JSON.stringify(regen.data));
  assert.equal(kie.length, 4);
  assert.match(kie[3].input.prompt, /fix this from the previous attempt: по-светло, бурканът по-голям/);
  t = (await api("/api/ads/lp?account=act_111")).data.pages.find((p) => p.path === "/gel").tests[0];
  assert.equal(t.status, "review", "the new picture is ready, waits again");
  assert.notEqual(t.changes[2].media.url, img.url);
  const ed = await api(`/api/ads/lp/tests/${t.id}/edit`, { title: "Сутрин", split: 30, changes: [{ i: 0, text: "Сутрин без скованост" }, { i: 4, off: true }] });
  assert.equal(ed.status, 200, JSON.stringify(ed.data));
  assert.equal(ed.data.split, 30);
  assert.equal((await api(`/api/ads/lp/tests/${t.id}/edit`, { changes: [0, 1, 2, 3, 4].map((i) => ({ i, off: true })) })).status, 400, "at least one change stays");

  // Approve → 30% of the visitors (by browser) see it; the CDN keeps it a minute.
  const ok = await api(`/api/ads/lp/tests/${t.id}/approve`, {});
  assert.equal(ok.status, 200, JSON.stringify(ok.data));
  assert.equal(ok.data.status, "live");
  cfg = await lp("h=shop.test&p=/gel");
  assert.equal(cfg.data.t, t.id);
  assert.equal(cfg.data.s, 30);
  assert.equal(cfg.data.x.length, 4, "the sticky button is off");
  assert.equal(cfg.data.x[0].tx, "Сутрин без скованост");
  assert.equal(cfg.data.b, undefined);
  assert.equal((await api(`/api/ads/lp/tests/${t.id}/approve`, {})).status, 400);

  // The visitors: c.js tells which version each one saw ("<test>A" / "<test>B"); the first one counts.
  const ping = (sid, lpx, stage = "browsing") => collect({ t: "ping", sid, vid: "v" + sid, page: "/gel", stage, device: "mobile", lpx });
  await ping("visitor0001", `${t.id}A`);
  await ping("visitor0002", `${t.id}B`);
  await ping("visitor0002", `${t.id}B`, "filling");
  await ping("visitor0003", `${t.id}B`, "ordered");
  await ping("visitor0003", `${t.id}A`, "ordered");
  await ping("visitor0004", "1x");
  const vis = (await db.query("SELECT sid, lpx FROM visits ORDER BY sid")).rows;
  assert.deepEqual(vis.map((v) => v.lpx), [`${t.id}A`, `${t.id}B`, `${t.id}B`, null]);

  // „↻ Провери сега“: the numbers are counted; too few people – no verdict yet.
  let run = await api("/api/ads/lp/run", { account: "act_111" });
  assert.equal(run.status, 200, JSON.stringify(run.data));
  assert.equal(run.data.judged.live, 1);
  const days = (await db.query("SELECT variant, people, form, ordered FROM lp_days WHERE test_id = $1 ORDER BY variant", [t.id])).rows;
  assert.deepEqual(days, [{ variant: "A", people: 1, form: 0, ordered: 0 }, { variant: "B", people: 2, form: 2, ordered: 1 }]);
  t = (await api("/api/ads/lp?account=act_111")).data.pages.find((p) => p.path === "/gel").tests[0];
  assert.equal(t.now.v, "wait");
  assert.match(t.now.why, /нужни поне 150/);

  // A week later, clearly better: B wins and stays for everyone.
  for (let d = 2; d <= 8; d++)
    await db.query("INSERT INTO lp_days (test_id, variant, day, people, form, ordered) VALUES ($1, 'A', $2, 60, 6, 1), ($1, 'B', $2, 60, 12, 3)", [t.id, daysAgo(d)]);
  await db.query("UPDATE lp_tests SET started_at = now() - interval '8 days', created_at = now() - interval '8 days' WHERE id = $1", [t.id]);
  run = await api("/api/ads/lp/run", { account: "act_111" });
  assert.equal(run.data.judged.won, 1, JSON.stringify(run.data));
  assert.ok(notes.some((n) => /Лендинги – резултати/.test(n.text) && /🏆 Сутрин/.test(n.text)), JSON.stringify(notes));
  page = (await api("/api/ads/lp?account=act_111")).data.pages.find((p) => p.path === "/gel");
  t = page.tests[0];
  assert.equal(t.status, "won");
  assert.match(t.result.why, /Б печели по поръчки/);
  assert.equal(page.page.base.length, 4);
  assert.ok(page.page.base.every((c) => c.test === t.id));
  cfg = await lp("h=shop.test&p=/gel");
  assert.equal(cfg.data.t, undefined, "no test any more");
  assert.equal(cfg.data.b.length, 4, "the winner for everyone");

  // „Спри промените“ – the page is as it was (within a minute); on again; one won change removed.
  assert.equal((await api(`/api/ads/lp/pages/${page.page.id}/pause`, { paused: true })).status, 200);
  assert.deepEqual((await lp("h=shop.test&p=/gel")).data, {});
  await api(`/api/ads/lp/pages/${page.page.id}/pause`, { paused: false });
  assert.equal((await lp("h=shop.test&p=/gel")).data.b.length, 4);
  await api(`/api/ads/lp/pages/${page.page.id}/base-remove`, { i: 3 });
  assert.equal((await lp("h=shop.test&p=/gel")).data.b.length, 3);
  // Everything off (the settings): no changes anywhere.
  assert.equal((await api("/api/ads/lp/settings", { enabled: false })).data.settings.enabled, false);
  assert.deepEqual((await lp("h=shop.test&p=/gel")).data, {});
  await api("/api/ads/lp/settings", { enabled: true, split: 5, maxLive: 99 });
  const st = (await api("/api/ads/lp?account=act_111")).data.settings;
  assert.equal(st.split, 10, "at least 10%");
  assert.equal(st.maxLive, 20);
  await api("/api/ads/lp/settings", { split: 50, maxLive: 4 });

  // The automatic mode: it finds /krem (enough people from Meta, no test), asks c.js to read it, plans and starts it.
  await api("/api/ads/settings", { accounts: { act_111: { managed: true, shop: "bg", mode: "auto", goals } } });
  run = await api("/api/ads/lp/run", { account: "act_111" });
  assert.equal(run.data.act_111.asked, "read the page first", JSON.stringify(run.data));
  assert.deepEqual((await lp("h=shop.test&p=/krem")).data, { snap: 1 });
  assert.equal((await collect(SNAP_KREM)).status, 204);
  assert.equal((await api("/api/ads/auto/kick", {})).status, 200);
  assert.equal(plans, 2);
  const krem = (await api("/api/ads/lp?account=act_111")).data.pages.find((p) => p.path === "/krem");
  const kt = krem.tests[0];
  assert.equal(kt.status, "live", JSON.stringify(kt));
  assert.equal(kt.by, "auto");
  assert.match(kt.analysis,/10. Въпроси и възражения/);
  assert.match(kt.analysis,/Фокус на теста — Оферта и поръчка/);
  assert.equal(kt.changes[0].methodVersion,1);
  assert.ok(notes.some((n) => /пуснах тест „Наложен платеж в началото“/.test(n.text)), JSON.stringify(notes));
  cfg = await lp("h=shop.test&p=/krem");
  assert.equal(cfg.data.s, 50);
  assert.deepEqual(cfg.data.x.map((x) => x.k), ["note", "cta"]);
  // Stop it by hand: nothing changes on the page any more.
  assert.equal((await api(`/api/ads/lp/tests/${kt.id}/stop`, {})).data.status, "stopped");
  assert.deepEqual((await lp("h=shop.test&p=/krem")).data, {});
  // A fresh reading (less than a week old) → straight to the plan; a waiting test can be refused.
  const again = await api("/api/ads/lp/analyze", { account: "act_111", shop: "bg", path: "/krem", url: "https://shop.test/krem" });
  assert.ok(again.data.job, JSON.stringify(again.data));
  const kt2 = (await api("/api/ads/lp?account=act_111")).data.pages.find((p) => p.path === "/krem").tests[0];
  assert.equal(kt2.status, "live", "automatic mode – it goes live at once");
  assert.equal((await api(`/api/ads/lp/tests/${kt2.id}/reject`, {})).status, 400, "a running test is stopped, not refused");
  assert.equal((await api(`/api/ads/lp/tests/${kt2.id}/stop`, {})).status, 200);

  // The polling for the page.
  const light = (await api("/api/ads/lp/light")).data;
  assert.ok(Array.isArray(light.tests) && Array.isArray(light.jobs) && Array.isArray(light.snaps));
  await db.end();
});

test("the rules of the changes, the reading and the verdict", async () => {
  const { build } = await import("esbuild");
  const out = path.join(root, "tmp/landing-test.mjs");
  await build({ entryPoints: [path.join(root, "netlify/lib/landing.mts")], bundle: true, platform: "node", format: "esm", outfile: out, logLevel: "warning", packages: "external" });
  const L = await import(pathToFileURL(out).href + `?t=${Date.now()}`);

  // The reading: fewer than 3 usable items → nothing; prices are found by themselves; only https pictures.
  assert.equal(L.cleanSnap({ items: [{ g: "h1", t: "Заглавие" }, { g: "p", t: "x" }] }), null);
  const o = L.cleanSnap({
    items: [
      { g: "h1", t: "Гел <script>alert(1)</script>", y: 0 },
      { g: "p", t: "Само 39,90 €", y: 0.1 },
      { g: "img", s: "a.jpg", u: "http://insecure/a.jpg", y: 0.2, w: 400 },
      { g: "img", s: "b.jpg", u: "https://shop.test/b.jpg", y: 0.3, w: 400 },
      { g: "li", t: "Ползa", y: 0.4 },
      { g: "li", t: "Ползa", y: 0.41 },
      { g: "li", t: "Ползa", y: 0.42 },
      { g: "li", t: "Ползa", y: 0.43 },
      { g: "label", t: "Име", y: 0.9, f: 1 },
    ],
    formY: 2,
    device: "tv",
  });
  assert.equal(o.items[0].t, "Гел script alert(1) /script");
  assert.equal(o.items[1].p, 1);
  assert.equal(o.items[2].u, undefined);
  assert.equal(o.items[3].u, "https://shop.test/b.jpg");
  assert.equal(o.formY, null);
  assert.equal(o.device, "");

  const refs = new Map([["p1", "https://shop.test/p1.jpg"]]);
  const { changes, dropped } = L.cleanChanges(
    [
      { type: "text", target: 1, text: "19 €" },
      { type: "text", target: 8, text: "Твоето име" },
      { type: "hide", target: 4 },
      { type: "text", target: 99, text: "няма го" },
      { type: "image", target: 3, media: { prompt: "a jar", ref: "#3" }, why: "по-добра" },
      { type: "insert", target: 0, block: { kind: "video" }, media: { prompt: "rotate", ref: "p1" } },
      { type: "insert", target: 0, block: { kind: "image" }, media: { prompt: "third", ref: "p1" } },
      { type: "insert", target: 0, block: { kind: "faq", faq: [{ q: "Как?", a: "Така." }, { q: "", a: "без въпрос" }] } },
    ],
    o,
    { video: false, refs },
  );
  assert.deepEqual(changes.map((c) => `${c.type}${c.block ? ":" + c.block.kind : ""}`), ["image", "insert:image", "insert:faq"]);
  assert.equal(changes[0].media.ref, "https://shop.test/b.jpg", "#3 → the picture's own address");
  assert.equal(changes[0].media.format, "4:5");
  assert.equal(changes[2].block.faq.length, 1);
  assert.ok(dropped.some((d) => /цена или е във формата/.test(d)));
  assert.ok(dropped.some((d) => /общ елемент/.test(d)), "a hidden list item with 4 twins");
  assert.ok(dropped.some((d) => /клипове са изключени/.test(d)));
  const two = L.cleanChanges(
    [1, 2, 3].map(() => ({ type: "insert", target: 0, block: { kind: "image" }, media: { prompt: "x", ref: "p1" } })),
    o,
    { video: true, refs },
  );
  assert.equal(two.changes.length, 2, "at most 2 pictures/clips");

  // What c.js gets: nothing that is off or not ready.
  const ops = L.clientOps([
    { i: 0, type: "text", target: { g: "h1", x: "a" }, text: "Б" },
    { i: 1, type: "hide", target: { g: "p", x: "b" }, off: true },
    { i: 2, type: "image", target: { g: "img", s: "a.jpg" }, media: { kind: "image", state: "making" } },
    { i: 3, type: "image", target: { g: "img", s: "a.jpg" }, media: { kind: "image", state: "done", url: "/m/0123456789abcdef0123.jpg" } },
  ]);
  assert.deepEqual(ops, [
    { o: "text", g: "h1", x: "a", tx: "Б" },
    { o: "image", g: "img", s: "a.jpg", m: "/m/0123456789abcdef0123.jpg" },
  ]);

  // The verdict.
  assert.ok(Math.abs(L.pBetter({ n: 500, k: 25 }, { n: 500, k: 25 }) - 0.5) < 0.01);
  assert.ok(L.pBetter({ n: 500, k: 10 }, { n: 500, k: 30 }) > 0.99);
  const A = (n, f, o) => ({ n, f, o });
  assert.equal(L.verdictOf(A(400,40,6),A(400,60,16),5,1).v,"wait");
  assert.equal(L.verdictOf(A(200,40,6),A(200,60,16),8,1).v,"wait");
  assert.equal(L.verdictOf(A(400,40,6),A(400,60,16),8,1).v,"won");
  assert.equal(L.verdictOf(A(100, 10, 1), A(100, 20, 3), 2).v, "wait");
  assert.equal(L.verdictOf(A(120, 30, 3), A(120, 8, 1), 2).v, "lost", "clearly fewer to the form – stopped early");
  assert.equal(L.verdictOf(A(400, 40, 6), A(400, 60, 16), 5).v, "won");
  assert.equal(L.verdictOf(A(400, 40, 12), A(400, 40, 3), 5).v, "lost");
  assert.equal(L.verdictOf(A(400, 40, 3), A(400, 70, 4), 5).v, "wait", "more to the form, but only 5 days");
  assert.equal(L.verdictOf(A(400, 40, 3), A(400, 70, 4), 8).v, "won");
  assert.equal(L.verdictOf(A(400, 40, 3), A(400, 41, 3), 22).v, "flat");
  assert.match(L.verdictOf(A(400, 40, 6), A(400, 60, 16), 5).why, /Б: 4% поръчали \(16 от 400\)/);
});
