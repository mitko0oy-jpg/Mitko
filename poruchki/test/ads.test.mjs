// Рекламен мениджър: връзка с Meta (фалшив Graph API), синхронизация, поръчките по реклама, решенията,
// трите режима (ръчен / полуавтоматичен / автоматичен), връщане, нови реклами с AI текстове, AI анализ.
import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build } from "esbuild";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const PORT = 9400 + Math.floor(Math.random() * 300);
const FAKE_PORT = PORT + 700;
const B = `http://localhost:${PORT}`;
const TOKEN = "EAAtest" + "x".repeat(80);
const sofia = (d = new Date()) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Sofia", year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
const TODAY = sofia();
const YDAY = sofia(new Date(Date.now() - 86400e3));
const OLD = new Date(Date.now() - 10 * 86400e3).toISOString();

// ---------- фалшив Meta Graph API ----------
const objs = {
  c1: { id: "1001", name: "ABO Гел", status: "ACTIVE", effective_status: "ACTIVE", created_time: OLD, objective: "OUTCOME_SALES" },
  c2: { id: "1002", name: "CBO Winners", status: "ACTIVE", effective_status: "ACTIVE", daily_budget: "2000", created_time: OLD },
  s1: { id: "2001", name: "Коляно", campaign_id: "1001", status: "ACTIVE", effective_status: "ACTIVE", daily_budget: "1000", created_time: OLD, learning_stage_info: { status: "SUCCESS" } },
  s2: { id: "2002", name: "Рамо", campaign_id: "1001", status: "ACTIVE", effective_status: "ACTIVE", daily_budget: "500", created_time: OLD },
  s3: { id: "2003", name: "Всички", campaign_id: "1002", status: "ACTIVE", effective_status: "ACTIVE", created_time: OLD },
};
const creative = (n) => ({ id: "cr" + n, title: "Гел с пчелна отрова", body: `Текст ${n}`, thumbnail_url: `https://img.test/${n}.jpg`, image_url: `https://img.test/big-${n}.jpg`, object_story_spec: { page_id: "555", link_data: { link: "https://shop.test/gel?x=1", message: `Текст ${n}` } },
  // Ads 1–4 carry the utm parameters; ad 5 does not (its orders are not known to OrderDesk).
  ...(n === 3 ? { url_tags: "utm_source=facebook&utm_campaign=gel_bf&utm_term={{adset.id}}&utm_content=mlady" } : n < 5 ? { url_tags: "utm_source=facebook&utm_id={{ad.id}}" } : {}) });
const ads = {
  a1: { id: "3001", name: "Winner", adset_id: "2001", campaign_id: "1001", status: "ACTIVE", effective_status: "ACTIVE", created_time: OLD, creative: creative(1) },
  a2: { id: "3002", name: "Loser", adset_id: "2001", campaign_id: "1001", status: "ACTIVE", effective_status: "ACTIVE", created_time: OLD, creative: creative(2) },
  a3: { id: "3003", name: "Young", adset_id: "2001", campaign_id: "1001", status: "ACTIVE", effective_status: "ACTIVE", created_time: new Date().toISOString(), creative: creative(3) },
  a4: { id: "3004", name: "Meh", adset_id: "2002", campaign_id: "1001", status: "ACTIVE", effective_status: "ACTIVE", created_time: OLD, creative: creative(4) },
  a5: { id: "3005", name: "Meta only", adset_id: "2003", campaign_id: "1002", status: "ACTIVE", effective_status: "ACTIVE", created_time: OLD, creative: creative(5) },
};
// spend per day (today and yesterday), Meta purchases per day
const SPEND = { 3001: [10, 8], 3002: [12, 0], 3003: [1.5, 0], 3004: [15, 1], 3005: [20, 6] };
const writes = [];
const insightCalls = [];
const notes = [];
const claude = [];
let textsAsks = 0;
const meta = createServer(async (req, res) => {
  let raw = "";
  for await (const c of req) raw += c;
  const u = new URL(req.url, "http://x");
  const out = (data, status = 200) => {
    res.writeHead(status, { "content-type": "application/json" });
    res.end(JSON.stringify(data));
  };
  // Telegram through the call agent.
  if (u.pathname === "/agent/api/notify") {
    notes.push(JSON.parse(raw));
    return out({ ok: true });
  }
  // Claude (Messages API).
  if (u.pathname === "/claude/v1/messages") {
    const b = JSON.parse(raw);
    claude.push(b);
    // Like Claude Sonnet 5.5: a forced tool is a 400.
    if (["tool", "any"].includes(b.tool_choice?.type)) return out({ type: "error", error: { type: "invalid_request_error", message: 'tool_choice: type "tool" and "any" are not supported for this model.' } }, 400);
    // The first texts come without the list – OrderDesk asks again with a tool_result for that call (as the API wants).
    if (b.tools?.[0]?.name === "ad_texts" && textsAsks++ === 0)
      return out({ id: "m0", type: "message", role: "assistant", model: "fake", stop_reason: "tool_use", usage: { input_tokens: 1, output_tokens: 1 }, content: [{ type: "tool_use", id: "t0", name: "ad_texts", input: {} }] });
    if (b.tools?.[0]?.name === "ad_texts" && textsAsks === 2) {
      const last = b.messages.at(-1);
      const okAgain = b.messages.at(-2)?.role === "assistant" && last?.role === "user" && last.content?.[0]?.type === "tool_result" && last.content[0].tool_use_id === "t0";
      if (!okAgain) return out({ type: "error", error: { type: "invalid_request_error", message: "tool_use ids were found without tool_result blocks immediately after" } }, 400);
    }
    if (b.tools?.[0]?.name === "ad_texts")
      return out({ id: "m1", type: "message", role: "assistant", model: "fake", stop_reason: "tool_use", usage: { input_tokens: 1, output_tokens: 1 },
        content: [{ type: "tool_use", id: "t1", name: "ad_texts", input: { variants: [
          { angle: "зимна кука", primary: "Студът се върна – и коленете го усещат. 5 гела + 36 пластира.", headline: "Зимна оферта", description: "Безплатна доставка" },
          { angle: "механизъм", primary: "Не купуваш поредния крем. Купуваш формула.", headline: "Формулата", description: "" },
          { angle: "ежедневие", primary: "Обуването на чорапите не трябва да е изпитание.", headline: "Всяка сутрин", description: "" },
        ] } }] });
    return out({ id: "m2", type: "message", role: "assistant", model: "fake", stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 },
      content: [{ type: "text", text: "КАКВО СТАВА\n**Winner** носи поръчките.\nПЛАН ЗА ДНЕС\n1. Вдигни Коляно." }] });
  }
  const p = u.pathname.replace(/^\/v\d+\.\d+\//, "");
  const params = Object.fromEntries(new URLSearchParams(req.method === "GET" ? u.search : raw));
  if (params.access_token !== TOKEN) return out({ error: { message: "Invalid OAuth access token.", type: "OAuthException", code: 190 } }, 400);
  if (req.method === "GET") {
    if (p === "me") return out({ id: "61594927709904", name: "Tablo App" });
    if (p === "me/adaccounts")
      return out({ data: [
        { id: "act_111", name: "BeeVenom", currency: "EUR", timezone_name: "Europe/Sofia", account_status: 1 },
        { id: "act_222", name: "Унгария", currency: "HUF", timezone_name: "Europe/Budapest", account_status: 1 },
      ] });
    if (p === "act_111/campaigns") return out({ data: [objs.c1, objs.c2] });
    if (p === "act_111/adsets") return out({ data: [objs.s1, objs.s2, objs.s3] });
    if (p === "act_111/ads") {
      // A big page is "too much data" for Meta: the platform asks again with fewer rows.
      if (Number(u.searchParams.get("limit")) > 50) return out({ error: { message: "Please reduce the amount of data you're asking for, then retry your request", code: 1, error_subcode: 99 } }, 500);
      // Two pages, to check the paging.
      if (u.searchParams.get("after") === "p2") return out({ data: [ads.a4, ads.a5, ...Object.values(ads).filter((a) => a.id.startsWith("39"))] });
      return out({ data: [ads.a1, ads.a2, ads.a3], paging: { next: `http://127.0.0.1:${FAKE_PORT}/v25.0/act_111/ads?after=p2&access_token=${TOKEN}` } });
    }
    if (p === "act_111/insights") {
      if (params.date_preset === "last_7d") return out({ data: Object.keys(SPEND).map((id) => ({ ad_id: id, frequency: id === "3001" ? "1.4" : "2.1", inline_link_click_ctr: "1.2" })) });
      const rows = [];
      const range = JSON.parse(params.time_range);
      insightCalls.push(range);
      for (const [id, [sp, pu]] of Object.entries(SPEND)) {
        const ad = Object.values(ads).find((a) => a.id === id);
        for (const day of [YDAY, TODAY].filter((d) => d >= range.since && d <= range.until))
          rows.push({ ad_id: id, adset_id: ad.adset_id, campaign_id: ad.campaign_id, date_start: day, spend: String(sp), impressions: "2000", reach: "1500", inline_link_clicks: "30",
            actions: pu ? [{ action_type: "purchase", value: String(pu / 2) }, { action_type: "offsite_conversion.fb_pixel_purchase", value: String(pu / 2) }] : [], action_values: pu ? [{ action_type: "purchase", value: String(pu * 15) }] : [] });
      }
      return out({ data: rows });
    }
    if (/^act_222\//.test(p)) return out({ data: [] });
    // One ad (a copy just made) and Meta's preview of an ad.
    const one = Object.values(ads).find((a) => a.id === p);
    if (one) return out(one);
    const cr = Object.values(ads).find((a) => a.creative?.id === p);
    if (cr) return out(cr.creative);
    if (/^\d+\/previews$/.test(p))
      return out({ data: [{ body: `<iframe src="https://business.facebook.com/ads/api/preview_iframe.php?d=AQ&amp;t=AQ&amp;f=${params.ad_format}" width="320" height="690" scrolling="yes" style="border: none;"></iframe>` }] });
    return out({ error: { message: "Unknown path " + p, code: 100 } }, 400);
  }
  // Writes.
  writes.push({ path: p, params });
  if (p === "act_111/adimages") return out({ images: { "banner.jpg": { hash: "hash123", url: "https://img.test/new.jpg" } } });
  if (p === "act_111/adcreatives") return out({ id: "4001" });
  if (p === "act_111/ads") {
    const id = "39" + String(writes.length).padStart(3, "0");
    ads["n" + id] = { id, name: params.name, adset_id: params.adset_id, campaign_id: "1001", status: params.status, effective_status: params.status, created_time: new Date().toISOString(), creative: creative(9) };
    return out({ id });
  }
  const copy = /^(\d+)\/copies$/.exec(p);
  if (copy) {
    const src = Object.values(ads).find((a) => a.id === copy[1]);
    if (!src) return out({ copied_adset_id: "2999" });
    ads.c3999 = { ...src, id: "3999", name: `${src.name}${JSON.parse(params.rename_options || "{}").rename_suffix || ""}`, status: "PAUSED", effective_status: "PAUSED", created_time: new Date().toISOString() };
    return out({ copied_ad_id: "3999" });
  }
  const all = [...Object.values(objs), ...Object.values(ads)];
  const o = all.find((x) => x.id === p);
  if (!o) return out({ error: { message: "Unsupported post request.", code: 100 } }, 400);
  if (params.status) o.status = o.effective_status = params.status;
  if (params.daily_budget) o.daily_budget = params.daily_budget;
  if (params.name) o.name = params.name;
  if (params.creative) o.creative = { ...o.creative, id: JSON.parse(params.creative).creative_id, image_url: "https://img.test/new.jpg" };
  return out({ success: true });
});

let server;
let dbUrl = "";
let cookie = "";
async function api(p, body, method) {
  const r = await fetch(B + p, { method: method || (body ? "POST" : "GET"), headers: { ...(body ? { "content-type": "application/json" } : {}), cookie }, body: body ? JSON.stringify(body) : undefined });
  const set = r.headers.get("set-cookie");
  if (set) cookie = set.split(";")[0];
  return { status: r.status, data: await r.json().catch(() => null) };
}

test.before(async () => {
  await new Promise((ok) => meta.listen(FAKE_PORT, ok));
  server = spawn(process.execPath, ["scripts/dev-server.mjs", String(PORT)], {
    cwd: root,
    env: {
      ...process.env,
      DEMO: "",
      PRINT_DB: "1",
      SETUP_CODE: "ads-setup-code-123",
      META_API_URL: `http://127.0.0.1:${FAKE_PORT}`,
      ANTHROPIC_API_KEY: "test-key",
      ANTHROPIC_BASE_URL: `http://127.0.0.1:${FAKE_PORT}/claude`,
      AGENT_TOKEN: "agent-token-agent-token-agent-token-0000",
      AGENT_URL: `http://127.0.0.1:${FAKE_PORT}/agent`,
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
  meta.close();
});

test("the engine: verdicts, budgets within the cap, new creatives", async () => {
  const out = path.join(root, "tmp/ads-engine.mjs");
  await build({ entryPoints: [path.join(root, "netlify/lib/ads-engine.mts")], bundle: true, platform: "node", format: "esm", outfile: out, logLevel: "warning" });
  const E = await import(pathToFileURL(out).href + `?t=${Date.now()}`);
  const g = E.cleanGoals({ targetCpa: 10, maxCpa: 15, dailyCap: 40, minBudget: 5, maxBudget: 30, scaleStep: 20, minActiveAds: 2 });
  const ad = (x) => ({ adsetId: "s1", campaignId: "c1", active: true, ageH: 200, impressions: 4000, clicks: 60, freq: 1.5, ...x });
  const r = E.decide({
    goals: g,
    now: new Date(),
    days: 3,
    totalBudget: 35,
    ordersPerDay: 2,
    ads: [
      ad({ id: "w", name: "W", spend: 20, conv: 4, cpa: 5 }),
      ad({ id: "k", name: "K", spend: 16, conv: 0, cpa: null }),
      ad({ id: "y", name: "Y", spend: 3, conv: 0, cpa: null, ageH: 5 }),
      ad({ id: "f", name: "F", spend: 9, conv: 0.5, cpa: 18, freq: 4.2 }),
    ],
    boxes: [
      { id: "s1", level: "adset", name: "S1", active: true, budget: 20, lastUpAt: null, spend: 48, conv: 6, value: 160 },
      { id: "s2", level: "adset", name: "S2", active: true, budget: 15, lastUpAt: null, spend: 30, conv: 0, value: 0 },
    ],
    adsets: [{ id: "s1", name: "S1", active: true, activeAds: 4 }],
    drafts: [{ id: 7, adsetId: "s1", name: "Нова" }],
  });
  assert.equal(r.verdicts.get("w").v, "win");
  assert.equal(r.verdicts.get("k").v, "kill");
  assert.equal(r.verdicts.get("y").v, "learn");
  assert.equal(r.verdicts.get("f").v, "fatigue");
  const pause = r.actions.filter((a) => a.kind === "pause").map((a) => a.id);
  assert.deepEqual(pause, ["k"]);
  // The tired ad gets the ready new one in its place (one in, one out); the stopped one does not need it.
  const swap = r.actions.find((a) => a.kind === "swap");
  assert.equal(swap.id, "f");
  assert.equal(swap.draftId, 7);
  assert.equal(swap.key, "swap:f:7");
  assert.equal(E.cleanGoals({ allowReplace: false }).allowReplace, false);
  assert.equal(E.cleanGoals({}).allowReplace, true);
  const s1 = r.actions.find((a) => a.kind === "budget" && a.id === "s1");
  // 20 → 24 wanted, but S2 is cut first (15 → 11.25) – the cap of 40 is respected either way.
  assert.equal(s1.to, 24);
  const s2 = r.actions.find((a) => a.kind === "budget" && a.id === "s2");
  assert.equal(s2.to, 11.25);
  // A recent increase: not again.
  const again = E.decide({ goals: g, now: new Date(), days: 3, totalBudget: 35, ordersPerDay: 2, ads: [], boxes: [{ id: "s1", level: "adset", name: "S1", active: true, budget: 20, lastUpAt: new Date().toISOString(), spend: 48, conv: 4.5, value: 120 }], adsets: [], drafts: [] });
  assert.equal(again.actions.length, 0);
  // Over the cap: the worst comes down.
  const over = E.decide({ goals: { ...g, dailyCap: 25 }, now: new Date(), days: 3, totalBudget: 35, ordersPerDay: 2, ads: [], boxes: [
    { id: "s1", level: "adset", name: "S1", active: true, budget: 20, lastUpAt: new Date().toISOString(), spend: 30, conv: 3, value: 90 },
    { id: "s2", level: "adset", name: "S2", active: true, budget: 15, lastUpAt: null, spend: 10, conv: 0.6, value: 10 },
  ], adsets: [], drafts: [] });
  assert.ok(over.actions.some((a) => a.id === "s2" && a.to === 5 && /тавана/.test(a.reason)), JSON.stringify(over.actions));
  // Min working ads: a ready draft is launched, the rest asked for.
  const few = E.decide({ goals: { ...g, minActiveAds: 3 }, now: new Date(), days: 3, totalBudget: 0, ordersPerDay: 0, ads: [], boxes: [], adsets: [{ id: "s1", name: "S1", active: true, activeAds: 1 }], drafts: [{ id: 7, adsetId: "s1", name: "Нова" }] });
  assert.deepEqual(few.actions.map((a) => a.kind), ["launch_draft", "need_creatives"]);
  // Limits.
  assert.equal(E.cleanGoals({ targetCpa: "8,5", maxCpa: 2 }).maxCpa, 8.5, "the max is never below the target");
  // Its own prices (from the profit: more returned parcels = less an order may cost) win over the goals.
  const own = E.judgeAd(ad({ id: "o", name: "O", spend: 40, conv: 3, cpa: 13.33 }), g);
  assert.equal(own.v, "watch", "13,33 € is under the account's max of 15 €");
  const ownLow = E.judgeAd(ad({ id: "o", name: "O", spend: 40, conv: 3, cpa: 13.33, targetCpa: 8, maxCpa: 11 }), g);
  assert.equal(ownLow.v, "kill");
  assert.match(ownLow.why, /11,00 €/);
  assert.equal(E.cleanGoals({}).profitGoals, false);
  assert.equal(E.cleanGoals({ profitGoals: true, profitKeep: 95 }).profitKeep, 80);
  assert.equal(E.purchaseRatio(2, 10), 0.3);
  assert.equal(E.convOf(1, 8, 0.5), 4);
});

test("connect, sync, the report with real orders, the three modes, undo, new ads, AI", async () => {
  assert.equal((await api("/api/auth/setup", { email: "m@example.com", name: "Митко", password: "a-long-password", code: "ads-setup-code-123" })).status, 200);
  await api("/api/shops");
  let ov = (await api("/api/ads")).data;
  assert.equal(ov.connected, false);
  assert.equal((await api("/api/ads/report?account=act_111&days=3")).status, 404);

  // A wrong token is refused, the right one connects and lists the accounts.
  const bad = await api("/api/ads/connect", { token: "EAAwrong" + "y".repeat(60) });
  assert.equal(bad.status, 400);
  assert.match(bad.data.message, /токен/i);
  const ok = await api("/api/ads/connect", { token: TOKEN });
  assert.equal(ok.status, 200, JSON.stringify(ok.data));
  assert.equal(ok.data.accounts, 2);
  ov = ok.data.overview;
  assert.equal(ov.connected, true);
  assert.equal(ov.me.name, "Tablo App");
  assert.deepEqual(ov.accounts.map((a) => a.id).sort(), ["act_111", "act_222"]);
  assert.equal(ov.accounts.find((a) => a.id === "act_222").lang, "hu");
  assert.ok(!JSON.stringify(ov).includes(TOKEN), "the token never goes back to the browser");

  // Goals for the account.
  const set = await api("/api/ads/settings", { accounts: { act_111: { managed: true, shop: "bg", goals: { targetCpa: 12, maxCpa: 20, dailyCap: 50, minBudget: 5, maxBudget: 40 } } } });
  assert.equal(set.status, 200, JSON.stringify(set.data));
  const a111 = set.data.accounts.find((a) => a.id === "act_111");
  assert.equal(a111.goals.targetCpa, 12);
  assert.equal(a111.goals.scaleStep, 20, "the rest are the defaults");
  assert.deepEqual(Object.keys(a111.ownGoals).sort(), ["dailyCap", "maxBudget", "maxCpa", "targetCpa"]);

  // Real orders tied to the ads (by the ad id, and by the names).
  const pg = (await import("pg")).default;
  const db = new pg.Client({ connectionString: dbUrl });
  await db.connect();
  const order = (n, status, src, total = 30) =>
    db.query(
      `INSERT INTO orders (shop, cb_id, order_no, ordered_at, day, cb_status, total, total_eur, src) VALUES ('bg', $1, $2, now() - interval '2 hours', (now() AT TIME ZONE 'Europe/Sofia')::date, $3, $4, $4, $5)`,
      [n, String(n), status, total, JSON.stringify(src)],
    );
  for (let i = 1; i <= 4; i++) await order(100 + i, i <= 2 ? "completed" : "pending", { channel: "meta", ad_id: "3001", campaign: "ABO Гел" });
  await order(105, "pending", { channel: "meta", campaign: "ABO Гел", adset: "Рамо", ad: "Meh" });
  await order(106, "canceled", { channel: "meta", ad: "Loser", campaign: "1001" });
  // An ad with its own label in utm_content (like Slovakia's "rano"): found by the label, the ad set by its id.
  await order(108, "canceled", { channel: "meta", campaign: "gel_bf", adset: "2001", ad: "mlady", ad_id: "1001" });
  await order(107, "pending", { channel: "google_ads", ad: "Winner" });
  // The tracking began days ago (an older order tied to an ad).
  await db.query(`INSERT INTO orders (shop, cb_id, order_no, ordered_at, day, cb_status, total, total_eur, src) VALUES ('bg', 99, '99', now() - interval '9 days', (now() - interval '9 days')::date, 'completed', 30, 30, '{"channel":"meta","campaign":"Стара кампания"}')`);
  await db.query("UPDATE shops SET synced_at = now() - interval '4 hours' WHERE id = 'bg'");

  // Sync: the structure (two pages of ads), the days, the frequency.
  const sy = await api("/api/ads/sync", { account: "act_111" });
  assert.equal(sy.status, 200, JSON.stringify(sy.data));
  assert.equal(sy.data.act_111.ads, 5);
  assert.equal(sy.data.act_111.stats, 10);
  assert.equal(sy.data.act_111.full, false, "a button press reads 3 days; the 35 come with the background sync");
  assert.equal(sy.data.act_111.never, true);
  assert.equal(insightCalls.length, 1);
  assert.ok(insightCalls[0].until > insightCalls[0].since);

  // A fresh Meta report cannot compensate for a stale order feed.
  const stale = (await api("/api/ads/report?account=act_111&days=3")).data;
  assert.equal(stale.stale, true);
  assert.match(stale.account.last_error, /BeeVenom BG/);
  assert.deepEqual(stale.actions, []);
  assert.equal(stale.tree[0].adsets[0].ads[0].verdict, null);
  await db.query("UPDATE shops SET synced_at = now() WHERE id = 'bg'");
  await db.end();

  let rep = (await api("/api/ads/report?account=act_111&days=3")).data;
  assert.equal(rep.stale, false);
  assert.equal(rep.finance.partial, true);
  assert.equal(rep.finance.cpa, null);
  assert.equal(rep.finance.orders,4);
  assert.equal(rep.finance.details.find(a=>a.id==="3001").orders,4);
  assert.equal(rep.finance.forecast,null,"No cost for orders without items");
  assert.equal(rep.attribution30.exact, 4);
  assert.equal(rep.attribution30.label, 1);
  assert.equal(rep.attribution30.other, 0);
  assert.ok(rep.attribution30.tagged === 3 && rep.attribution30.active === 5);
  assert.equal(rep.totalBudget, 35, "10 + 5 (ad sets) + 20 (CBO campaign)");
  const camp = rep.tree.find((c) => c.name === "ABO Гел");
  const s1 = camp.adsets.find((s) => s.name === "Коляно");
  const w = s1.ads.find((a) => a.name === "Winner");
  assert.equal(w.orders, 4);
  assert.equal(w.delivered, 2);
  assert.equal(w.spend, 20);
  assert.equal(w.conv, 4.4, "4 tied orders, but Meta's 8 purchases × 0.56 say a little more");
  assert.equal(w.cpa, 4.55);
  assert.equal(w.verdict.v, "win");
  assert.equal(w.freq, 1.4);
  assert.equal(w.thumb, "https://img.test/1.jpg");
  assert.equal(w.image, "https://img.test/big-1.jpg", "the banner in full size for the Реклами tab");
  assert.equal(w.landing.path, "/gel");
  const loser = s1.ads.find((a) => a.name === "Loser");
  assert.equal(loser.orders, 0, "a cancelled order is not an order");
  assert.equal(loser.canceled, 1);
  assert.equal(loser.verdict.v, "kill");
  const young = s1.ads.find((a) => a.name === "Young");
  assert.equal(young.verdict.v, "learn");
  assert.equal(young.entry.review,true);
  assert.equal(rep.attribution30.review,2);
  assert.equal(young.canceled, 1, "found by its own utm_content label");
  const meh = camp.adsets.find((s) => s.name === "Рамо").ads[0];
  assert.equal(meh.orders, 1, "matched by the names");
  assert.equal(meh.verdict.v, "kill");
  const metaOnly = rep.tree.find((c) => c.name === "CBO Winners").adsets[0].ads[0];
  assert.equal(metaOnly.orders, 0);
  assert.equal(metaOnly.estimated, true);
  // Only the ads with utm parameters teach the correction: 5 real orders vs 9 Meta purchases (ads 1 and 4) → 0.56;
  // ad 5 (no utm) does not count – a missing order there means "not tracked", not "not real".
  assert.equal(rep.ratio, 0.56);
  assert.deepEqual(rep.tracking.ads, 4);
  assert.equal(metaOnly.conv, 3.3);
  const kinds = rep.actions.map((a) => `${a.kind}:${a.name}`);
  assert.ok(kinds.includes("pause:Loser") && kinds.includes("pause:Meh"), kinds.join());
  const up = rep.actions.find((a) => a.kind === "budget");
  assert.equal(up.id, "2001");
  assert.equal(up.from, 10);
  assert.equal(up.to, 12);
  assert.ok(rep.actions.some((a) => a.kind === "need_creatives"));

  // Manual: nothing happens by itself.
  const man = await api("/api/ads/run", { account: "act_111" });
  assert.equal(man.data.mode, "manual");
  assert.equal(writes.length, 0);

  const control=(options)=>api("/api/ads/auto/control",{account:"act_111",previous:"manual",wasCreating:false,create:false,...options});
  assert.equal((await control({mode:"auto"})).status,400);
  assert.equal((await control({mode:"semi",create:true})).status,200);
  assert.equal((await control({mode:"manual"})).status,409);
  const ownControls=(await api("/api/ads/auto?account=act_111")).data;
  assert.equal(ownControls.controls.create,true);
  assert.equal(ownControls.mode,"semi");
  assert.equal((await api("/api/ads/auto?account=act_222")).data.controls.create,false);
  assert.equal((await control({previous:"semi",wasCreating:true,mode:"auto",confirmed:true})).status,200);
  assert.equal((await api("/api/ads/run",{account:"act_111",expectedMode:"semi"})).status,409);
  assert.equal((await control({previous:"auto",mode:"manual"})).status,200);
  assert.equal(writes.length,0);
  // Semi-automatic: proposals (once), a note in Telegram, approve one, reject one.
  await api("/api/ads/settings", { accounts: { act_111: { mode: "semi" } } });
  const semi = await api("/api/ads/run", { account: "act_111" });
  assert.equal(semi.status, 200, JSON.stringify(semi.data));
  assert.equal(semi.data.proposed, 3);
  assert.equal(notes.length, 1);
  assert.match(notes[0].text, /3 предложения чакат одобрение/);
  assert.match(notes[0].text, /Бюджет „Коляно“: 10 → 12 €/);
  assert.equal((await api("/api/ads/run", { account: "act_111" })).data.proposed, 0, "not twice");
  rep = (await api("/api/ads/report?account=act_111&days=3")).data;
  assert.equal(rep.proposals.length, 3);
  const budgetP = rep.proposals.find((p) => p.kind === "budget");
  const appr = await api(`/api/ads/proposals/${budgetP.id}/approve`, {});
  assert.equal(appr.status, 200, JSON.stringify(appr.data));
  assert.deepEqual(writes.at(-1), { path: "2001", params: { daily_budget: "1200", access_token: TOKEN } });
  const mehP = rep.proposals.find((p) => p.object_name === "Meh");
  assert.equal((await api(`/api/ads/proposals/${mehP.id}/reject`, {})).status, 200);
  assert.equal((await api(`/api/ads/proposals/${mehP.id}/approve`, {})).status, 400, "already decided");

  // The original ad starts a purchase credited to a different ad.
  // Stop proposals created before that point must fail closed too.
  const pathDb=new pg.Client({connectionString:dbUrl});
  await pathDb.connect();
  const firstAt=new Date(Math.floor(Date.now()/1000-86400)*1000);
  const old=rep.proposals.find(p=>p.object_name==="Loser");
  const stopWrites=writes.length;
  const assist={first:{fine:"meta_ads",at:firstAt.toISOString(),ad_id:"3002",captured:true},touches:2,fine:"meta_ads"};
  await pathDb.query("UPDATE orders SET src=src||$1::jsonb WHERE shop='bg' AND cb_id=101",[JSON.stringify(assist)]);
  const guarded=async()=> (await api("/api/ads/report?account=act_111&days=3")).data;
  const r1=await guarded();
  const getAd=(r,id)=>r.tree.flatMap(c=>c.adsets.flatMap(g=>g.ads)).find(a=>a.id===id);
  assert.equal(getAd(r1,"3002").verdict.v,"entry");
  assert.equal(getAd(r1,"3002").entry.otherAd,1);
  assert.equal(getAd(r1,"3002").entry.closers[0].id,"3001");
  assert.equal(r1.totals.orders,rep.totals.orders);
  assert.ok(!r1.actions.some(a=>a.id==="3002"));
  assert.ok(!r1.proposals.some(a=>a.id===old.id));
  assert.equal((await api(`/api/ads/proposals/${old.id}/approve`,{})).status,409);
  assert.equal((await api("/api/ads/do",{account:"act_111",kind:"swap",id:"3002",level:"ad"})).status,409);
  assert.equal((await api("/api/ads/do",{account:"act_111",kind:"pause",id:"3005",level:"ad",suggested:true})).status,409);
  assert.equal(writes.length,stopWrites);
  // Recover an old order via the original shop and form, then verify that
  // a manual lock also works for an ad with no usable tracking.
  await pathDb.query("UPDATE orders SET src=src-'first'||$1::jsonb,phone='123456789' WHERE shop='bg' AND cb_id=101",[JSON.stringify({first:{fine:"meta_ads",at:firstAt.toISOString()}})]);
  await pathDb.query("INSERT INTO leads (shop,sid,phone,first_at,trail) VALUES ('bg','entrycase1','123456789',now()-interval '2 hours',$1)",[JSON.stringify([{t:firstAt.getTime()/1000,u:{id:"3002"}}])]);
  assert.equal(getAd(await guarded(),"3002").entry.assists,1);
  await pathDb.query("UPDATE orders SET src=src-'first'-'touches'-'fine',phone='' WHERE shop='bg' AND cb_id=101");
  await pathDb.end();
  const lock=async data=>api("/api/ads/auto/memory",{account:"act_111",kind:"entry",action:"save",revision:0,...data});
  assert.equal((await lock({text:"999999999"})).status,400);
  const held=await lock({text:"3002"});
  assert.equal(held.status,200);
  assert.equal(getAd(await guarded(),"3002").entry.manual,true);
  assert.equal((await lock({action:"remove",id:held.data.book.entries[0].id,revision:1})).status,200);

  // Automatic: does what is left; the raised budget is not raised again so soon.
  await api("/api/ads/settings", { accounts: { act_111: { mode: "auto" } } });
  const before = writes.length;
  const auto = await api("/api/ads/run", { account: "act_111" });
  assert.equal(auto.status, 200, JSON.stringify(auto.data));
  assert.equal(auto.data.mode, "auto");
  const made = writes.slice(before).map((x) => `${x.path}:${x.params.status || x.params.daily_budget}`);
  assert.deepEqual(made.sort(), ["3002:PAUSED", "3004:PAUSED"]);
  assert.match(notes.at(-1).text, /автоматичен/);
  rep = (await api("/api/ads/report?account=act_111&days=3")).data;
  assert.ok(!rep.actions.some((a) => a.kind === "budget" && a.id === "2001"), "raised less than 12 h ago");
  assert.equal(rep.tree[0].adsets[0].budget, 12);

  // The log, and undo.
  let log = (await api("/api/ads/log?account=act_111")).data.log;
  const bLog = log.find((x) => x.kind === "budget");
  assert.equal(bLog.status, "done");
  const und = await api(`/api/ads/undo/${bLog.id}`, {});
  assert.equal(und.status, 200, JSON.stringify(und.data));
  assert.deepEqual(writes.at(-1).params.daily_budget, "1000");
  log = (await api("/api/ads/log?account=act_111")).data.log;
  assert.equal(log.find((x) => x.id === bLog.id).status, "undone");
  assert.ok(log.some((x) => x.by === "auto" && x.kind === "pause" && x.status === "done"));

  // By hand: budget, pause, start, copy.
  assert.equal((await api("/api/ads/do", { account: "act_111", kind: "budget", level: "adset", id: "2002", to: 7.5 })).status, 200);
  assert.equal(writes.at(-1).params.daily_budget, "750");
  assert.equal((await api("/api/ads/do", { account: "act_111", kind: "budget", level: "adset", id: "2003", to: 9 })).status, 400, "no budget on a CBO ad set");
  assert.equal((await api("/api/ads/do", { account: "act_111", kind: "activate", level: "ad", id: "3002" })).status, 200);
  assert.equal(writes.at(-1).params.status, "ACTIVE");
  const cp = await api("/api/ads/do", { account: "act_111", kind: "copy", level: "adset", id: "2001" });
  assert.equal(cp.status, 200, JSON.stringify(cp.data));
  assert.equal(cp.data.after.id, "2999");
  assert.equal(writes.at(-1).params.deep_copy, "true");
  assert.equal((await api("/api/ads/do", { account: "act_999", kind: "pause", level: "ad", id: "3001" })).status, 404);

  // One ad: a copy (paused, in the same ad set) is on the page at once; a new name and back; Meta's preview.
  const ca = await api("/api/ads/do", { account: "act_111", kind: "copy", level: "ad", id: "3001" });
  assert.equal(ca.status, 200, JSON.stringify(ca.data));
  assert.equal(ca.data.after.id, "3999");
  assert.equal(writes.at(-1).path, "3001/copies");
  assert.equal(writes.at(-1).params.status_option, "PAUSED");
  assert.equal(writes.at(-1).params.deep_copy, undefined, "an ad is copied as it is");
  const allAds = (r) => r.tree.flatMap((c) => c.adsets).flatMap((x) => x.ads);
  const copied = allAds((await api("/api/ads/report?account=act_111&days=3")).data).find((a) => a.id === "3999");
  assert.ok(copied, "the copy is shown without waiting for the sync");
  assert.equal(copied.status, "PAUSED");
  assert.equal(copied.name, "Winner – копие");
  assert.equal(copied.image, "https://img.test/big-1.jpg");
  const rn = await api("/api/ads/do", { account: "act_111", kind: "rename", level: "ad", id: "3999", name: "  Winner   v2 " });
  assert.equal(rn.status, 200, JSON.stringify(rn.data));
  assert.equal(writes.at(-1).params.name, "Winner v2");
  assert.equal(allAds((await api("/api/ads/report?account=act_111&days=3")).data).find((a) => a.id === "3999").name, "Winner v2");
  assert.equal((await api("/api/ads/do", { account: "act_111", kind: "rename", level: "ad", id: "3999", name: "  " })).status, 400);
  assert.equal((await api(`/api/ads/undo/${rn.data.id}`, {})).status, 200);
  assert.equal(writes.at(-1).params.name, "Winner – копие");
  const pv = await api("/api/ads/preview?account=act_111&id=3001&format=INSTAGRAM_STORY");
  assert.equal(pv.status, 200, JSON.stringify(pv.data));
  assert.equal(pv.data.src, "https://business.facebook.com/ads/api/preview_iframe.php?d=AQ&t=AQ&f=INSTAGRAM_STORY");
  assert.equal(pv.data.height, 690);
  assert.match((await api("/api/ads/preview?account=act_111&id=3001&format=nonsense")).data.src, /f=MOBILE_FEED_STANDARD$/);
  assert.equal((await api("/api/ads/preview?account=act_111&id=2001")).status, 400, "a preview is only for an ad");

  // New ad: picture, AI texts, into the queue, launched by the automatic mode when the ad set needs it.
  const def = (await api("/api/ads/adset?account=act_111&id=2001")).data;
  assert.equal(def.link, "https://shop.test/gel");
  assert.equal(def.page_id, "555");
  const up2 = await api("/api/ads/upload", { account: "act_111", name: "banner.jpg", data: "data:image/jpeg;base64," + "A".repeat(400) });
  assert.equal(up2.status, 200, JSON.stringify(up2.data));
  assert.equal(up2.data.hash, "hash123");
  const tx = await api("/api/ads/texts", { account: "act_111", adset: "2001", brief: "зимна кука", n: 3 });
  assert.equal(tx.status, 200, JSON.stringify(tx.data));
  assert.equal(tx.data.variants.length, 3);
  assert.equal(tx.data.lang, "bg");
  const sys = claude.at(-1).system;
  assert.match(sys, /Регламент 1223\/2009/, "the company's rules go to Claude");
  assert.match(claude.at(-1).messages[0].content, /Текст 1/, "the ad set's ads are the examples");
  const v = tx.data.variants[0];
  const dr = await api("/api/ads/drafts", { account: "act_111", adset_id: "2001", name: "Зимна кука", image_hash: "hash123", image_url: "https://img.test/new.jpg", link: "https://shop.test/gel", page_id: "555", texts: v, cta: "ORDER_NOW", status: "ready" });
  assert.equal(dr.status, 200, JSON.stringify(dr.data));
  assert.equal((await api("/api/ads/drafts", { account: "act_111", link: "http://bad" })).status, 400);
  await api("/api/ads/settings", { accounts: { act_111: { goals: { targetCpa: 12, maxCpa: 20, dailyCap: 50, minBudget: 5, maxBudget: 40, minActiveAds: 3 } } } });
  const w0 = writes.length;
  const auto2 = await api("/api/ads/run", { account: "act_111" });
  assert.equal(auto2.status, 200, JSON.stringify(auto2.data));
  const cr = writes.slice(w0).find((x) => x.path === "act_111/adcreatives");
  assert.ok(cr, "the queued ad was launched: " + JSON.stringify(writes.slice(w0)));
  assert.match(cr.params.url_tags, /utm_id=\{\{ad\.id\}\}/);
  const spec = JSON.parse(cr.params.object_story_spec);
  assert.equal(spec.page_id, "555");
  assert.equal(spec.link_data.image_hash, "hash123");
  assert.equal(spec.link_data.name, "Зимна оферта");
  const newAd = writes.slice(w0).find((x) => x.path === "act_111/ads");
  assert.equal(newAd.params.adset_id, "2001");
  assert.equal(newAd.params.status, "ACTIVE");
  const drafts = (await api("/api/ads/drafts?account=act_111")).data.drafts;
  assert.equal(drafts[0].status, "launched");

  // A launched draft by hand, on pause.
  const dr2 = await api("/api/ads/drafts", { account: "act_111", adset_id: "2002", name: "Ръчна", image_hash: "hash123", link: "https://shop.test/gel", page_id: "555", texts: v });
  const l2 = await api(`/api/ads/drafts/${dr2.data.id}/launch`, { status: "PAUSED" });
  assert.equal(l2.status, 200, JSON.stringify(l2.data));
  assert.equal(writes.at(-1).params.status, "PAUSED");
  assert.equal((await api(`/api/ads/drafts/${dr2.data.id}/launch`, {})).status, 400, "not twice");

  // A new banner in place of the old one: a new ad with the same texts in the same ad set, the old one stops…
  const rp = await api("/api/ads/do", { account: "act_111", kind: "replace", level: "ad", id: "3002", hash: "hash777", image_url: "https://img.test/new.jpg" });
  assert.equal(rp.status, 200, JSON.stringify(rp.data));
  assert.equal(rp.data.after.mode, "new");
  const crW = writes.filter((x) => x.path === "act_111/adcreatives").at(-1);
  const sp2 = JSON.parse(crW.params.object_story_spec);
  assert.equal(sp2.link_data.image_hash, "hash777");
  assert.equal(sp2.link_data.message, "Текст 2", "the old text stays");
  assert.equal(sp2.link_data.link, "https://shop.test/gel?x=1");
  assert.equal(sp2.page_id, "555");
  assert.equal(crW.params.url_tags, "utm_source=facebook&utm_id={{ad.id}}", "the ad's own URL parameters stay");
  const adW = writes.filter((x) => x.path === "act_111/ads").at(-1);
  assert.equal(adW.params.adset_id, "2001");
  assert.equal(adW.params.name, "Loser | нов банер");
  assert.equal(adW.params.status, "ACTIVE");
  assert.equal(JSON.parse(adW.params.creative).creative_id, "4001");
  assert.deepEqual([writes.at(-1).path, writes.at(-1).params.status], ["3002", "PAUSED"], "the old ad stops");
  const after = allAds((await api("/api/ads/report?account=act_111&days=3")).data);
  assert.equal(after.find((a) => a.id === "3002").status, "PAUSED");
  assert.ok(after.some((a) => a.id === rp.data.after.ad_id && a.name === "Loser | нов банер"), "the new ad is on the page at once");
  // … or the same ad gets it.
  const rs = await api("/api/ads/do", { account: "act_111", kind: "replace", level: "ad", id: "3004", hash: "hash778", mode: "same" });
  assert.equal(rs.status, 200, JSON.stringify(rs.data));
  assert.equal(writes.at(-1).path, "3004");
  assert.equal(JSON.parse(writes.at(-1).params.creative).creative_id, "4001");
  assert.equal(allAds((await api("/api/ads/report?account=act_111&days=3")).data).find((a) => a.id === "3004").image, "https://img.test/new.jpg");
  // A video has no banner to replace; without a picture nothing happens.
  ads.a5.creative = { ...creative(5), object_story_spec: { page_id: "555", video_data: { video_id: "v1", image_url: "https://img.test/cover.jpg", message: "Видео" } } };
  const rv = await api("/api/ads/do", { account: "act_111", kind: "replace", level: "ad", id: "3005", hash: "hash779" });
  assert.equal(rv.status, 502);
  assert.match(JSON.stringify(rv.data), /видео/);
  assert.equal((await api("/api/ads/do", { account: "act_111", kind: "replace", level: "ad", id: "3001" })).status, 400);

  // AI analysis.
  const an = await api("/api/ads/analyze", { account: "act_111" });
  assert.equal(an.status, 200, JSON.stringify(an.data));
  assert.match(an.data.text, /Winner носи поръчките/);
  assert.match(claude.at(-1).messages[0].content, /"targetCpa":12/);
  assert.equal((await api("/api/ads/notes?account=act_111")).data.notes.length, 1);

  // An expired token is shown on the connection.
  const sy2 = await fetch(`http://127.0.0.1:${FAKE_PORT}/v25.0/me?access_token=wrong`).then((r) => r.json());
  assert.equal(sy2.error.code, 190);

  // Disconnect.
  assert.equal((await api("/api/ads/disconnect", {})).status, 200);
  assert.equal((await api("/api/ads")).data.connected, false);
  assert.equal((await api("/api/ads/run", { account: "act_111" })).status, 200, "manual evaluation still reads the stored data");
});

test("profit: what an order may cost, by shop, offer, country and ad; the goals from it", async () => {
  const pg = (await import("pg")).default;
  const db = new pg.Client({ connectionString: dbUrl });
  await db.connect();
  const item = (await db.query("INSERT INTO stock_items (company_id, name, unit_cost) VALUES (1, 'Гел', 5) RETURNING id")).rows[0].id;
  await db.query("INSERT INTO stock_links (item_id, product, units) VALUES ($1, 'Гел с пчелна отрова', 1), ($1, 'Пакет 3+2', 5)", [item]);
  await db.query("INSERT INTO shops (id, label, domain, region, currency, company_id) VALUES ('sk', 'BeeVenom SK', 'shop-sk.test', 'abroad', 'EUR', 1) ON CONFLICT (id) DO NOTHING");
  let n = 5000;
  const order = (o) =>
    db.query(
      `INSERT INTO orders (shop, cb_id, order_no, ordered_at, day, cb_status, total, total_eur, items, courier_cost, tracking_no, src)
       VALUES ($1, $2, $3, now() - ($4::int * interval '1 day'), (now() - ($4::int * interval '1 day'))::date, $5, $6, $6, $7, $8, $9, $10)`,
      [o.shop || "bg", ++n, String(n), o.ago, o.status, o.total, JSON.stringify(o.items), o.courier ?? null, o.status === "canceled" && o.back ? `T${n}` : null, o.src ? JSON.stringify(o.src) : null],
    );
  const gel = [{ name: "Гел с пчелна отрова", qty: 1, total: 30 }];
  const pack = [{ name: "Пакет 3+2", qty: 1, total: 60 }, { name: "Упътване (PDF)", qty: 1, total: 0, digital: true }];
  // 17 taken + 3 returned of the gel, 5 + 1 of the package (weeks ago – finished), 2 cancelled before sending.
  for (let i = 0; i < 20; i++) await order({ ago: 20 + i, status: i < 17 ? "completed" : "canceled", back: true, total: 30, items: gel, courier: 4 });
  for (let i = 0; i < 6; i++) await order({ ago: 25 + i, status: i < 5 ? "completed" : "canceled", back: true, total: 60, items: pack, courier: 4.5 });
  for (let i = 0; i < 2; i++) await order({ ago: 15, status: "canceled", total: 30, items: gel, courier: null });
  // Ad 3002 brings parcels that come back.
  for (let i = 0; i < 3; i++) await order({ ago: 5, status: "canceled", back: true, total: 30, items: gel, courier: 4, src: { channel: "meta", ad_id: "3002", campaign: "ABO Гел" } });
  // Slovakia: no courier price from the API (the fulfilment sends).
  for (let i = 0; i < 5; i++) await order({ shop: "sk", ago: 10 + i, status: "pending", total: 35, items: gel });

  let pf = await api("/api/ads/profit?account=act_111");
  assert.equal(pf.status, 200, JSON.stringify(pf.data));
  const bg = pf.data.shops.find((s) => s.id === "bg");
  const offer = bg.offers.find((o) => o.name === "Пакет 3+2");
  assert.ok(offer, JSON.stringify(bg.offers.map((o) => o.name)));
  assert.equal(offer.cogs, 25, "5 gels for the package from the warehouse links");
  assert.equal(offer.courier, 4.5);
  assert.equal(offer.perTaken, 30, "60 − 25 goods − 4,50 courier − 0,50 other (no VAT before the registration)");
  assert.equal(offer.perReturned, 9.5, "4,50 there + 4,50 back + 0,50");
  assert.ok(offer.be > 22 && offer.be < 26, String(offer.be));
  assert.equal(bg.canceled >= 2, true);
  assert.ok(!bg.missing?.includes("Упътване (PDF)"), "a digital line needs no cost");
  const sk = pf.data.shops.find((s) => s.id === "sk");
  assert.equal(sk.courier, 4, "no price from the courier: the median of the known ones");
  assert.equal(pf.data.countries.find((c) => c.country === "SK").guessed, 5);
  const p = pf.data.account.profit;
  assert.deepEqual(p.shops, ["bg"]);
  assert.ok(Math.abs(p.be - ((p.takePct / 100) * p.perTaken - (1 - p.takePct / 100) * p.perReturned)) < 0.03, JSON.stringify(p));
  assert.equal(p.on, false, "the goals are not from the profit until it is switched on");
  assert.equal(pf.data.account.goals.maxCpa, 20);

  // The costs a courier does not tell: per country.
  const cs = await api("/api/ads/profit/settings", { countries: { SK: { ship: "6", fulfil: 1.2, ret: 3, other: "0,4" } }, days: 60 });
  assert.equal(cs.status, 200, JSON.stringify(cs.data));
  assert.deepEqual(cs.data.settings.countries.SK, { ship: 6, fulfil: 1.2, ret: 3, other: 0.4 });
  pf = await api("/api/ads/profit?account=act_111");
  const sk2 = pf.data.shops.find((s) => s.id === "sk");
  assert.equal(sk2.courier, 6);
  assert.equal(sk2.perTaken, 22.4, "35 − 5 − 6 − 1,20 − 0,40");
  assert.equal(sk2.perReturned, 10.6, "6 + 3 + 1,20 + 0,40");
  assert.equal(pf.data.days, 60);

  // VAT: after the registration the price is without it.
  await db.query(`INSERT INTO settings (key, value) VALUES ('acc@1', '{"vatFrom": "2020-01"}') ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`);
  pf = await api("/api/ads/profit?account=act_111");
  const offerV = pf.data.shops.find((s) => s.id === "bg").offers.find((o) => o.name === "Пакет 3+2");
  assert.equal(offerV.perTaken, 20, "60 / 1,2 = 50 − 25 − 4,50 − 0,50");

  // A shop without product lines must not drive profit-based decisions, even
  // if other orders already meet the minimum number of closed parcels.
  const report = async () => (await api("/api/ads/report?account=act_111&days=7")).data;
  let rep = await report();
  assert.ok(rep.profit.incompleteOrders > 0);
  assert.equal(rep.totals.profit, null);
  assert.equal(rep.tree.flatMap(c => c.adsets.flatMap(s => s.ads)).find(a => a.id === "3002").profit, null);

  // Switched on: the manual prices remain in effect until the ledger is ready.
  const on = await api("/api/ads/settings", { accounts: { act_111: { goals: { ...rep.goals, profitGoals: true, profitKeep: 20 } } } });
  assert.equal(on.status, 200);
  const blocked = async (reason) => {
    const r = await report();
    assert.equal(r.profit.wanted, true);
    assert.equal(r.profit.on, false);
    assert.deepEqual([r.goals.targetCpa, r.goals.maxCpa], [12, 20]);
    assert.match(r.goalReason, reason);
    return r;
  };
  await blocked(/себестойност/);
  await db.query("UPDATE orders SET items = $1, courier_cost = 4 WHERE shop = 'bg' AND cb_id < 5000", [JSON.stringify(gel)]);

  // A non-EUR amount with no usable exchange rate is not a known margin.
  await db.query("UPDATE orders SET currency = 'HUF', fx = 0 WHERE shop = 'bg' AND cb_id = 5001");
  assert.equal((await blocked(/курс/)).profit.invalidValues, 1);
  await db.query("UPDATE orders SET currency = 'EUR', fx = 1 WHERE shop = 'bg' AND cb_id = 5001");

  // 19 closed orders, despite more than 20 placed. Restore the deliveries
  // to verify that the same configuration becomes eligible without a save.
  await db.query("UPDATE orders SET cb_status = 'pending' WHERE shop = 'bg' AND cb_id BETWEEN 5001 AND 5013");
  assert.equal((await blocked(/20/)).profit.finished, 19);
  await db.query("UPDATE orders SET cb_status = 'completed' WHERE shop = 'bg' AND cb_id BETWEEN 5001 AND 5013");

  // The ad whose parcels come back may cost less.
  rep = await report();
  assert.equal(rep.profit.incompleteOrders, 0);
  assert.equal(rep.goalReason, "");
  const flat = rep.tree.flatMap((c) => c.adsets.flatMap((x) => x.ads));
  const a2 = flat.find((a) => a.id === "3002");
  assert.equal(a2.fate.returned, 3);
  assert.equal(a2.fate.refusal, 100);
  assert.ok(a2.be < rep.profit.be, `${a2.be} < ${rep.profit.be}`);
  assert.equal(a2.profit, Math.round((a2.conv * a2.be - a2.spend) * 100) / 100);
  assert.equal(typeof rep.totals.profit, "number");

  // The goals now come from the profit (the manual ones stay as a reserve).
  assert.equal(rep.profit.on, true);
  assert.equal(rep.goals.maxCpa, rep.profit.be);
  assert.equal(rep.goals.targetCpa, Math.round(rep.profit.be * 0.8 * 100) / 100);
  assert.deepEqual(rep.manualGoals, { targetCpa: 12, maxCpa: 20 });
  assert.equal(rep.profit.keep, 20);
  await api("/api/ads/settings",{accounts:{act_111:{mode:"manual",managed:true}}});
  const badCycle=await api("/api/ads/settings",{reviewProfiles:["act_111","act_9999999"]});
  assert.equal(badCycle.status,409);
  const preset=await api("/api/ads/settings",{reviewProfiles:["act_111"]});
  assert.equal(preset.status,200,JSON.stringify(preset.data).slice(0,200));
  const selected=(await api("/api/ads/report?account=act_111&days=3")).data;
  assert.deepEqual([selected.mode,selected.goals.checkEveryHours,selected.goals.lookbackDays,selected.goals.profitKeep],["semi",72,3,20]);
  const cycle=(await api("/api/ads/report?account=act_111&days=3")).data;
  assert.equal(cycle.to,YDAY);assert.ok(cycle.cycle);

  // The seven-day view still includes today. Losing ad metadata must never
  // drop its billed spend, nor credit a remembered or conflicting ad ID.
  await db.query(`INSERT INTO meta_stats (company_id, account_id, ad_id, day, spend, purchases)
    VALUES (1, 'act_111', '9999', $1, 3.25, 1)`, [TODAY]);
  await db.query(`UPDATE orders SET src = src || '{"later":true}'::jsonb WHERE shop = 'bg' AND cb_id = 101`);
  await db.query(`UPDATE orders SET src = src || '{"extra_id":"3002"}'::jsonb WHERE shop = 'bg' AND cb_id = 102`);
  const gap = await report();
  assert.equal(gap.totals.unassigned, 3.25);
  assert.equal(gap.totals.spend, rep.totals.spend + 3.25);
  assert.equal(gap.totals.purchases, rep.totals.purchases + 1);
  assert.equal(gap.totals.profit, null);
  assert.deepEqual([gap.attribution30.later, gap.attribution30.conflicts], [1, 1]);
  assert.equal(gap.totals.orders, rep.totals.orders - 2);
  assert.equal(gap.finance.orders, rep.finance.orders - 2);
  await db.end();
});

test("not logged in: nothing", async () => {
  const r = await fetch(`${B}/api/ads`);
  assert.equal(r.status, 401);
});

test("the 35 days come a week at a time; a page that is too big is asked again smaller", async () => {
  const out = path.join(root, "tmp/meta-lib.mjs");
  await build({ entryPoints: [path.join(root, "netlify/lib/meta.mts")], bundle: true, platform: "node", format: "esm", packages: "external", outfile: out, logLevel: "warning" });
  process.env.META_API_URL = `http://127.0.0.1:${FAKE_PORT}`;
  const M = await import(pathToFileURL(out).href + `?t=${Date.now()}`);
  insightCalls.length = 0;
  const since = sofia(new Date(Date.now() - 34 * 86400e3));
  const rows = await M.adInsights(TOKEN, "act_111", since, TODAY);
  assert.equal(insightCalls.length, 5, JSON.stringify(insightCalls));
  assert.equal(insightCalls[0].until, TODAY, "the newest week first");
  assert.equal(insightCalls.at(-1).since, since);
  assert.equal(rows.length, 10, "every day once");
  const list = await M.listAds(TOKEN, "act_111");
  assert.ok(list.length >= 5);
});
