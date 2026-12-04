// Лаборатория: идеите от Claude (фалшив) – какво му пращаме (сезон, нашите продажби, конкуренти), оценката 0–100,
// сметката колко може да струва поръчка от реклама (по взетите пратки в държавата), промени, етапи, своя идея,
// настройките и правата.
import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const PORT = 11200 + Math.floor(Math.random() * 300);
const FAKE_PORT = PORT + 700;
const B = `http://localhost:${PORT}`;
const FAKE = `http://127.0.0.1:${FAKE_PORT}`;

const claude = [];
const msg = (content, stop = "tool_use") => ({ id: "m", type: "message", role: "assistant", model: "fake", stop_reason: stop, usage: { input_tokens: 1, output_tokens: 1 }, content });
const idea = (o) => ({
  title: "Рецепти за еърфрайър",
  title_bg: "Рецепти за еърфрайър",
  summary: "Бързи ястия за уреда, който всички получиха за Коледа.",
  audience: "Хора, които току-що са купили еърфрайър",
  angle: "Получи еърфрайър за Коледа? Ето 80 ястия за него.",
  format: "120 стр., A5, цветна, мека корица",
  price: 24.9,
  unit_cost: 6,
  demand: 8,
  competition: 6,
  fit: 7,
  season: 9,
  risk: 8,
  when: "27.12 – 31.01",
  evidence: ["Коледа идва – уредът е честият подарък", "Конкурентна реклама върви 40 дни"],
  risks: ["Много безплатни рецепти онлайн"],
  test_plan: "Лендинг с предварителна поръчка и 50 € реклама за 6 дни.",
  ...o,
});
// The third idea: a country we did not ask for (→ the first one asked) and a list sent as text (fixed by toolAnswer).
const IDEAS = [
  idea({ country: "BG" }),
  idea({ country: "SK", title: "Recepty do teplovzdušnej fritézy", title_bg: "Рецепти за еърфрайър (SK)", price: 22, unit_cost: 6.5, demand: 7, competition: 7, fit: 6, season: 8, risk: 8 }),
  idea({ country: "RO", title: "Постни рецепти за всеки ден", title_bg: "", price: 9, unit_cost: 7, demand: 5, competition: 4, fit: 5, season: 6, risk: 9, evidence: '["Коледни пости до 24.12"]' }),
];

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
    if (b.tools?.[0]?.name === "lab_ideas") return out(msg([{ type: "tool_use", id: "t1", name: "lab_ideas", input: { ideas: IDEAS } }]));
    return out(msg([{ type: "text", text: "ok" }], "end_turn"));
  }
  out({ error: "no" }, 404);
});

let server;
let dbUrl = "";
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
    env: {
      ...process.env,
      DEMO: "",
      PRINT_DB: "1",
      URL: "",
      SETUP_CODE: "lab-setup-code-123",
      ANTHROPIC_API_KEY: "test-key",
      ANTHROPIC_BASE_URL: `${FAKE}/claude`,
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

test("Лаборатория: ideas from Claude, the score and the sums, edits, stages, own idea, settings, rights", async () => {
  assert.equal((await api("/api/lab")).status, 401);
  assert.equal((await api("/api/auth/setup", { email: "m@example.com", name: "Митко", password: "a-long-password", code: "lab-setup-code-123" })).status, 200);
  await api("/api/shops");

  // Our orders in Bulgaria: 30 taken, 10 back (75%), and the best seller; a competitor's ad that runs for 40 days.
  const pg = (await import("pg")).default;
  const db = new pg.Client({ connectionString: dbUrl });
  await db.connect();
  for (let n = 1; n <= 40; n++)
    await db.query(
      `INSERT INTO orders (shop, cb_id, order_no, ordered_at, day, cb_status, country, total, total_eur, items, parcel_status)
       VALUES ('bg', $1, $2, now() - interval '10 days', (now() - interval '10 days')::date, 'shipped', 'Bulgaria', 30, 30, $3, $4)`,
      [n, String(n), JSON.stringify([{ name: "Гел с пчелна отрова", qty: 1, total: 30 }]), n <= 30 ? "delivered" : "returned"],
    );
  await db.query(
    `INSERT INTO ads_market (company_id, id, account_id, page_name, country, bodies, titles, started_at) VALUES (1, 'm1', 'act_1', 'Готварски книги ООД', 'BG', '["80 рецепти за еърфрайър"]', '["Книгата"]', now() - interval '40 days')`,
  );
  await db.end();

  let ov = (await api("/api/lab")).data;
  assert.deepEqual(ov.ideas, []);
  assert.equal(ov.facts.BG.orders, 40);
  assert.equal(ov.facts.BG.collect, 0.75);
  assert.equal(ov.facts.BG.top[0].name, "Гел с пчелна отрова");
  assert.ok(ov.season.length > 0, "the season ahead");
  assert.equal(ov.settings.testBudget, 50);
  assert.equal(ov.ai, true);

  // Claude: three ideas for BG and SK.
  const gen = await api("/api/lab/generate", { kind: "book", countries: ["BG", "SK", "XX"], theme: "книги с рецепти", n: 3 });
  assert.equal(gen.status, 200, JSON.stringify(gen.data));
  assert.equal(gen.data.job.kind, "lab_ideas");
  assert.deepEqual(gen.data.job.params.countries, ["BG", "SK"]);
  assert.equal(gen.data.run.inline[0].ideas, 3, JSON.stringify(gen.data.run));
  const ask = claude.find((b) => b.tools?.[0]?.name === "lab_ideas");
  assert.equal(ask.tool_choice.type, "auto");
  const text = String(ask.messages[0].content);
  assert.match(text, /книги с рецепти/);
  assert.match(text, /взети 75%/);
  assert.match(text, /Гел с пчелна отрова/);
  assert.match(text, /Готварски книги ООД \(върви 40 дни\)/);
  assert.match(text, /Коледа/);
  assert.match(text, /словашки/);

  ov = (await api("/api/lab")).data;
  assert.equal(ov.job.status, "done");
  assert.equal(ov.ideas.length, 3);
  const bg = ov.ideas.find((i) => i.title === "Рецепти за еърфрайър");
  // 24,90 € with 9% VAT on books = 22,84 €; 75% taken: 0,75 × (22,84 − 6 − 3,50) − 0,25 × 2 × 3,50 = 8,26 € per sent order.
  assert.equal(bg.calc.vat, 9);
  assert.equal(bg.calc.collectFrom, "orders");
  assert.equal(bg.calc.maxCpa, 8.26);
  assert.equal(bg.calc.goodCpa, 4.96);
  assert.equal(bg.parts.margin, 6);
  // 25×0,8 + 20×0,6 + 15×0,6 + 15×0,7 + 15×0,9 + 10×0,8 = 73 → for a test (from 70).
  assert.equal(bg.score, 73);
  assert.equal(bg.verdict, "go");
  assert.equal(bg.source, "ai");
  assert.deepEqual(bg.evidence, ["Коледа идва – уредът е честият подарък", "Конкурентна реклама върви 40 дни"]);
  const sk = ov.ideas.find((i) => i.country === "SK");
  assert.equal(sk.calc.collectFrom, "estimate");
  assert.equal(sk.calc.collect, 0.85);
  assert.equal(sk.title_bg, "Рецепти за еърфрайър (SK)");
  const lent = ov.ideas.find((i) => i.title === "Постни рецепти за всеки ден");
  assert.equal(lent.country, "BG", "a country not asked for → the first one asked");
  assert.deepEqual(lent.evidence, ["Коледни пости до 24.12"]);
  assert.equal(lent.calc.maxCpa, 0, "9 € with 7 € cost leaves nothing for ads");
  assert.equal(lent.parts.margin, 1);
  assert.equal(lent.verdict, "weak");
  assert.ok(ov.ideas[0].score >= ov.ideas[1].score, "best first");

  // A better price: the margin and the score go up.
  let r = await api(`/api/lab/ideas/${lent.id}`, { econ: { price: 19.9, unitCost: 4 } });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.ok(r.data.idea.calc.maxCpa > 5);
  assert.ok(r.data.idea.score > lent.score);
  // Scores by hand, notes, the stage.
  r = await api(`/api/lab/ideas/${bg.id}`, { scores: { demand: 10, competition: 10, fit: 10, season: 10, risk: 10 }, notes: "Да се тества първа.", status: "testing" });
  assert.equal(r.data.idea.score, 92);
  assert.equal(r.data.idea.status, "testing");
  assert.equal(r.data.idea.notes, "Да се тества първа.");
  assert.equal((await api(`/api/lab/ideas/${bg.id}`, { status: "nonsense" })).status, 400);
  // A tested idea is archived, not deleted.
  assert.equal((await api(`/api/lab/ideas/${bg.id}/delete`, {})).status, 400);
  assert.equal((await api(`/api/lab/ideas/${sk.id}`, { status: "archived" })).data.idea.status, "archived");
  assert.equal((await api(`/api/lab/ideas/${sk.id}/delete`, {})).status, 200);
  assert.equal((await api(`/api/lab/ideas/${sk.id}`, { notes: "x" })).status, 404);

  // Own idea: no title is an error; with one it is scored at once.
  assert.equal((await api("/api/lab/ideas", { kind: "product", country: "HU", title: " " })).status, 400);
  r = await api("/api/lab/ideas", { kind: "product", country: "hu", title: "Szilikon sütőforma", title_bg: "Силиконова форма", econ: { price: 29.9, unitCost: 5 }, scores: { demand: 6 } });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.equal(r.data.idea.country, "HU");
  assert.equal(r.data.idea.source, "user");
  assert.equal(r.data.idea.calc.vat, 27);
  assert.equal(r.data.idea.scores.demand, 6);
  assert.equal(r.data.idea.scores.fit, 5);

  // Settings: shipping by hand in BG, the taken share in SK (as %), the publisher's name; the sums follow.
  r = await api("/api/lab/settings", { testBudget: 40, minScore: 75, shipping: { BG: "4", SK: "" }, collect: { SK: "90" }, publishers: { BG: "Издателство Тест", XX: "x" } });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.equal(r.data.settings.testBudget, 40);
  assert.equal(r.data.settings.collect.SK, 0.9);
  assert.equal(r.data.settings.shipping.BG, 4);
  assert.deepEqual(r.data.settings.publishers, { BG: "Издателство Тест" });
  ov = (await api("/api/lab")).data;
  const bg2 = ov.ideas.find((i) => i.id === bg.id);
  assert.equal(bg2.calc.ship, 4);
  assert.equal(bg2.calc.shipFrom, "settings");
  assert.equal(ov.settings.minScore, 75);
  assert.ok(ov.archived.length === 0);

  // The page and the menu line.
  const page = await fetch(`${B}/laboratoriya/`);
  assert.equal(page.status, 200);
  assert.match(await page.text(), /laboratoriya\.js/);

  // A worker sees the ideas but changes nothing.
  r = await api("/api/settings/users", { email: "w@example.com", name: "Работник", role: "staff", password: "worker-password-1" });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  let wc = "";
  const login = await fetch(`${B}/api/auth/login`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email: "w@example.com", password: "worker-password-1" }) });
  wc = (login.headers.get("set-cookie") || "").split(";")[0];
  assert.equal(login.status, 200);
  assert.equal((await api("/api/lab", undefined, wc)).status, 200);
  assert.equal((await api("/api/lab/generate", { theme: "x" }, wc)).status, 403);
  assert.equal((await api(`/api/lab/ideas/${lent.id}`, { notes: "x" }, wc)).status, 403);
});
