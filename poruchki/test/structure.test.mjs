// Структура (етап 3): седмичните поръчки на кампания и лентата, проблемите (разделен бюджет, ограничено обучение,
// стара ASC, ретаргетинг под 100 €/ден, неизключени върнали пратка), предложенията с готов план, изключването на
// аудитория с „Върни“, плановете (проверка с Meta „само проверка“, направа на пауза, пускане, триене) и областите
// с много откази.
import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const PORT = 10500 + Math.floor(Math.random() * 300);
const FAKE_PORT = PORT + 600;
const B = `http://localhost:${PORT}`;
const TOKEN = "EAAtest" + "s".repeat(80);
const PIXEL = "123456789012";
const CC = "777000111";
const AUD_D = "888000111";
const AUD_R = "888000222";
const AUD_X = "888000333";
const sofia = (d = new Date()) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Sofia", year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
const TODAY = sofia();
const OLD = new Date(Date.now() - 20 * 86400e3).toISOString();

// ---------- фалшив Meta ----------
const camps = [
  { id: "1101", name: "BG Продажби", status: "ACTIVE", effective_status: "ACTIVE", daily_budget: "3000", objective: "OUTCOME_SALES", created_time: OLD },
  { id: "1102", name: "Стара ASC", status: "ACTIVE", effective_status: "ACTIVE", daily_budget: "1000", objective: "OUTCOME_SALES", smart_promotion_type: "AUTOMATED_SHOPPING_ADS", created_time: OLD },
];
const broad = { geo_locations: { countries: ["BG"] }, age_min: 25, age_max: 65, targeting_automation: { advantage_audience: 1 } };
const sets = [
  { id: "2101", name: "Широка", campaign_id: "1101", status: "ACTIVE", effective_status: "ACTIVE", optimization_goal: "OFFSITE_CONVERSIONS", billing_event: "IMPRESSIONS", destination_type: "WEBSITE",
    created_time: OLD, learning_stage_info: { status: "FAIL" }, targeting: broad, promoted_object: { pixel_id: PIXEL, custom_event_type: "PURCHASE" }, dsa_payor: "Фирма ООД", dsa_beneficiary: "Фирма ООД" },
  { id: "2102", name: "Ретаргет", campaign_id: "1101", status: "ACTIVE", effective_status: "ACTIVE", optimization_goal: "OFFSITE_CONVERSIONS", created_time: OLD,
    targeting: { geo_locations: { countries: ["BG"] }, custom_audiences: [{ id: AUD_X, name: "Посетители" }] }, promoted_object: { pixel_id: PIXEL, custom_event_type: "PURCHASE" } },
  { id: "2103", name: "ASC сет", campaign_id: "1102", status: "ACTIVE", effective_status: "ACTIVE", optimization_goal: "OFFSITE_CONVERSIONS", created_time: OLD, targeting: { geo_locations: { countries: ["BG"] } } },
];
const creative = (n) => ({ id: "cr" + n, title: "Гел", body: `Текст ${n}`, thumbnail_url: `https://img.test/${n}.jpg`, url_tags: "utm_source=facebook&utm_id={{ad.id}}",
  object_story_spec: { page_id: "555", link_data: { link: "https://shop.test/gel", message: `Текст ${n}` } } });
const ads = [
  { id: "3101", name: "Болка", adset_id: "2101", campaign_id: "1101", status: "ACTIVE", effective_status: "ACTIVE", created_time: OLD, creative: creative(1) },
  { id: "3102", name: "Резултат", adset_id: "2101", campaign_id: "1101", status: "ACTIVE", effective_status: "ACTIVE", created_time: OLD, creative: creative(2) },
  { id: "3103", name: "Ретаргет реклама", adset_id: "2102", campaign_id: "1101", status: "ACTIVE", effective_status: "ACTIVE", created_time: OLD, creative: creative(3) },
  { id: "3104", name: "ASC реклама", adset_id: "2103", campaign_id: "1102", status: "ACTIVE", effective_status: "ACTIVE", created_time: OLD, creative: creative(4) },
];
const SPEND = { 3101: 12, 3102: 9, 3103: 5, 3104: 8 };
const writes = [];
const deleted = [];
const notes = [];
let next = 6000;
const meta = createServer(async (req, res) => {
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
  const p = u.pathname.replace(/^\/v\d+\.\d+\//, "");
  const params = Object.fromEntries(new URLSearchParams(req.method === "POST" ? raw : u.search));
  if (params.access_token !== TOKEN) return out({ error: { message: "Invalid OAuth access token.", code: 190 } }, 400);
  if (req.method === "DELETE") {
    deleted.push(p);
    return out({ success: true });
  }
  if (req.method === "GET") {
    if (p === "me") return out({ id: "61594927709904", name: "Tablo App" });
    if (p === "me/adaccounts") return out({ data: [{ id: "act_111", name: "BeeVenom", currency: "EUR", timezone_name: "Europe/Sofia", account_status: 1 }] });
    if (p === "act_111") return out({ id: "act_111", default_dsa_payor: "Фирма ООД", default_dsa_beneficiary: "Фирма ООД" });
    if (p === "act_111/campaigns") return out({ data: camps });
    if (p === "act_111/adsets") return out({ data: sets });
    if (p === "act_111/ads") return out({ data: ads });
    if (p === "act_111/promote_pages") return out({ data: [{ id: "555", name: "BeeVenom" }] });
    if (p === "act_111/adspixels") return out({ data: [{ id: PIXEL, name: "BeeVenom пиксел" }] });
    if (p === "act_111/customaudiences") return out({ data: [{ id: AUD_D, name: "Доставили – 180 дни (OrderDesk)" }, { id: AUD_R, name: "Върнали пратка – 180 дни (OrderDesk)" }] });
    if (p === "act_111/insights") {
      if (params.date_preset === "last_7d") return out({ data: [] });
      const range = JSON.parse(params.time_range);
      return out({ data: ads.filter((a) => SPEND[a.id] && TODAY >= range.since && TODAY <= range.until).map((a) => ({
        ad_id: a.id, adset_id: a.adset_id, campaign_id: a.campaign_id, date_start: TODAY, spend: String(SPEND[a.id]), impressions: "3000", reach: "2000", inline_link_clicks: "40", actions: [], action_values: [] })) });
    }
    const set = sets.find((s) => s.id === p);
    if (set) return out(set);
    const ad = ads.find((a) => a.id === p);
    if (ad) return out(ad);
    return out({ data: [] });
  }
  writes.push({ path: p, params });
  const validate = String(params.execution_options || "").includes("validate_only");
  if (p === "act_111/campaigns") {
    if (params.status !== "PAUSED") return out({ error: { message: "test: a new campaign must be paused", code: 100 } }, 400);
    if (validate) return out({ success: true });
    const id = String(next++);
    camps.push({ id, name: params.name, status: "PAUSED", effective_status: "PAUSED", daily_budget: params.daily_budget, objective: params.objective, created_time: new Date().toISOString() });
    return out({ id });
  }
  if (p === "act_111/adsets") {
    if (params.status !== "PAUSED") return out({ error: { message: "test: a new ad set must be paused", code: 100 } }, 400);
    const po = JSON.parse(params.promoted_object || "{}");
    // This account wants the custom conversion as OTHER (OrderDesk tries PURCHASE first, then OTHER).
    if (po.custom_conversion_id && po.custom_event_type === "PURCHASE") return out({ error: { message: "Invalid custom_event_type for the custom conversion", code: 100 } }, 400);
    if (!params.dsa_payor) return out({ error: { message: "test: DSA payor missing", code: 100 } }, 400);
    if (validate) return out({ success: true });
    const id = String(next++);
    sets.push({ id, name: params.name, campaign_id: params.campaign_id, status: "PAUSED", effective_status: "PAUSED", daily_budget: params.daily_budget, targeting: JSON.parse(params.targeting), promoted_object: po, created_time: new Date().toISOString() });
    return out({ id });
  }
  if (p === "act_111/ads") {
    const id = String(next++);
    const cr = JSON.parse(params.creative).creative_id;
    ads.push({ id, name: params.name, adset_id: params.adset_id, campaign_id: sets.find((s) => s.id === params.adset_id)?.campaign_id, status: params.status, effective_status: params.status, created_time: new Date().toISOString(), creative: { ...creative(9), id: cr } });
    return out({ id });
  }
  const o = [...camps, ...sets, ...ads].find((x) => x.id === p);
  if (!o) return out({ error: { message: "Unsupported post request.", code: 100 } }, 400);
  if (params.status) o.status = o.effective_status = params.status;
  if (params.targeting) o.targeting = JSON.parse(params.targeting);
  return out({ success: true });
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

test.before(async () => {
  await new Promise((ok) => meta.listen(FAKE_PORT, ok));
  server = spawn(process.execPath, ["scripts/dev-server.mjs", String(PORT)], {
    cwd: root,
    env: {
      ...process.env,
      DEMO: "",
      PRINT_DB: "1",
      SETUP_CODE: "struct-setup-code-123",
      META_API_URL: `http://127.0.0.1:${FAKE_PORT}`,
      CAPI_PAGE_BASE: `http://127.0.0.1:${FAKE_PORT}/page`,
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

test("Структура: W and the band, the problems, the suggestions, exclude + undo, plans paused → launch / delete, the regions", async () => {
  assert.equal((await api("/api/auth/setup", { email: "m@example.com", name: "Митко", password: "a-long-password", code: "struct-setup-code-123" })).status, 200);
  assert.equal((await api("/api/ads/connect", { token: TOKEN })).status, 200);
  assert.equal((await api("/api/ads/settings", { accounts: { act_111: { managed: true, shop: "bg", goals: { targetCpa: 10, maxCpa: 16, dailyCap: 100, minBudget: 5, maxBudget: 60 } } } })).status, 200);
  const pg = (await import("pg")).default;
  const db = new pg.Client({ connectionString: dbUrl });
  await db.connect();
  await db.query("INSERT INTO shops (id, label, domain, region, currency, company_id) VALUES ('bg', 'BeeVenom BG', 'shop.test', 'bg', 'EUR', 1) ON CONFLICT (id) DO NOTHING");
  // Сигнал към Meta is set up: the custom conversion and the two audiences for the pixel; 12 confirmed orders sent this week.
  await db.query("INSERT INTO settings (key, value) VALUES ('capi_state@1', $1) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value", [
    JSON.stringify({ setup: { [PIXEL]: { account: "act_111", conv: { id: CC, name: "Потвърдена поръчка (OrderDesk)" }, delivered: { id: AUD_D }, returned: { id: AUD_R }, ok: true } } }),
  ]);
  await db.query("INSERT INTO settings (key, value) VALUES ('capi@1', $1) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value", [JSON.stringify({ on: true, shops: { bg: { pixel: PIXEL } } })]);
  // The couriers' list of places (the postcode → the oblast).
  await db.query("INSERT INTO settings (key, value) VALUES ('bg_places', $1) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value", [
    JSON.stringify({ at: Date.now(), v: 2, list: [["София", "1000", "София (столица)", ""], ["Сливен", "8800", "Сливен", ""], ["Варна", "9000", "Варна", ""]] }),
  ]);
  let n = 0;
  const order = (o) =>
    db.query(
      `INSERT INTO orders (shop, cb_id, order_no, ordered_at, day, cb_status, city, zip, total, total_eur, parcel_status, tracking_no, src, capi)
       VALUES ('bg', $1, $2, now() - ($3::float * interval '1 day'), current_date, 'pending', $4, $5, 40, 40, $6, $7, $8, $9)`,
      [++n, String(n), o.days ?? 1, o.city || "", o.zip || "", o.parcel || null, o.parcel ? `T${n}` : null, JSON.stringify(o.src || {}), o.capi ? JSON.stringify(o.capi) : null],
    );
  for (let i = 0; i < 12; i++) await order({ days: 20, src: { channel: "meta", ad_id: "3101" }, capi: { c: new Date(Date.now() - 2 * 86400e3).toISOString(), p: PIXEL } });
  // 180 days of parcels: Sofia 60 (6 back), Sliven 40 (20 back) → 26 % in the country, Sliven 50 %.
  for (let i = 0; i < 60; i++) await order({ days: 30, city: "София", zip: "1000", parcel: i < 6 ? "returned" : "delivered" });
  for (let i = 0; i < 40; i++) await order({ days: 40, city: "гр. Сливен", zip: i % 2 ? "8800" : "", parcel: i < 20 ? "refused" : "delivered" });
  await db.end();
  assert.equal((await api("/api/ads/sync", { account: "act_111" })).status, 200);

  // 1) The structure.
  let st = await api("/api/ads/structure?account=act_111");
  assert.equal(st.status, 200, JSON.stringify(st.data));
  let v = st.data;
  assert.equal(v.budget, 40, "30 + 10 € a day (two campaign budgets)");
  assert.equal(v.cpaFrom, "goal", "few orders yet: the goal's price per order");
  assert.equal(v.w, 28, "40 × 7 ÷ 10");
  assert.equal(v.band, "small");
  assert.match(v.bandText.text, /3–6 различни идеи/);
  const c1 = v.campaigns.find((c) => c.id === "1101");
  assert.equal(c1.w, 21);
  assert.deepEqual(c1.geo, ["BG"]);
  const kinds = c1.issues.map((i) => i.k).sort();
  assert.deepEqual(kinds, ["learning", "retarget", "returners", "split"], JSON.stringify(c1.issues));
  assert.equal(c1.issues.find((i) => i.k === "returners").audience, AUD_R);
  const s1 = c1.adsets.find((x) => x.id === "2101");
  assert.deepEqual(s1.geo, ["BG"]);
  assert.deepEqual(s1.age, [25, 65]);
  assert.equal(s1.adv, true);
  assert.equal(s1.event, "PURCHASE");
  const asc = v.campaigns.find((c) => c.id === "1102");
  assert.equal(asc.asc, true);
  assert.ok(asc.issues.some((i) => i.k === "asc"));
  const conv = v.suggestions.find((s) => s.k === "convert");
  assert.equal(conv.adset, "2101");
  assert.equal(conv.spec.ccId, CC);
  assert.match(conv.text, /12 потвърдени поръчки/);
  const repl = v.suggestions.find((s) => s.k === "asc_replace");
  assert.equal(repl.spec.replaces, "1102");
  assert.equal(repl.spec.pageId, "555");
  assert.equal(repl.spec.budget, 10);
  assert.deepEqual(repl.spec.ads, [{ from: "ad", id: "3104" }]);
  assert.ok(!v.suggestions.some((s) => s.k === "existing"), "existing customers only from 100 €/day");
  assert.deepEqual(v.conversions, [{ pixel: PIXEL, id: CC, name: "Потвърдена поръчка (OrderDesk)", sent7: 12 }]);

  // 2) Leave out who returned a parcel – and back (Дневник → Върни).
  const ex = await api("/api/ads/structure/exclude", { account: "act_111", adset: "2101", audience: AUD_R });
  assert.equal(ex.status, 200, JSON.stringify(ex.data));
  const tw = writes.filter((w) => w.path === "2101" && w.params.targeting).at(-1);
  const t = JSON.parse(tw.params.targeting);
  assert.deepEqual(t.excluded_custom_audiences, [{ id: AUD_R }]);
  assert.deepEqual(t.geo_locations, { countries: ["BG"] }, "the rest of the targeting stays");
  v = (await api("/api/ads/structure?account=act_111")).data;
  assert.ok(!v.campaigns.find((c) => c.id === "1101").issues.some((i) => i.k === "returners"));
  const back = await api(`/api/ads/undo/${ex.data.id}`, {});
  assert.equal(back.status, 200, JSON.stringify(back.data));
  assert.equal(JSON.parse(writes.filter((w) => w.path === "2101" && w.params.targeting).at(-1).params.targeting).excluded_custom_audiences, undefined);

  // 3) A plan by hand: checked by us and by Meta (validate only), over the cap → not sent to Meta.
  const before = writes.length;
  let pl = await api("/api/ads/plans", { account: "act_111", spec: { kind: "campaign", name: "BG · Гел · нова", country: "BG", shop: "bg", link: "https://shop.test/gel", pageId: "555", pageName: "BeeVenom", pixelId: PIXEL, level: "cbo", budget: 20, ads: [{ from: "ad", id: "3101" }, { from: "ad", id: "3102" }, { from: "ad", id: "3103" }] } });
  assert.equal(pl.status, 200, JSON.stringify(pl.data));
  assert.equal(pl.data.status, "draft");
  assert.equal(pl.data.checks.ok, true, JSON.stringify(pl.data.checks));
  assert.equal(pl.data.checks.meta, true);
  assert.ok(pl.data.checks.list.some((c) => /60 € \(таван 100 €\)/.test(c.text)), JSON.stringify(pl.data.checks.list));
  const val = writes.slice(before);
  assert.equal(val.length, 1);
  assert.match(val[0].params.execution_options, /validate_only/);
  assert.equal(camps.length, 2, "nothing made by the check");
  const planId = pl.data.id;
  pl = await api(`/api/ads/plans/${planId}/edit`, { spec: { budget: 80 } });
  assert.equal(pl.data.checks.ok, false);
  assert.ok(pl.data.checks.list.some((c) => c.sev === "bad" && /таван 100/.test(c.text)));
  assert.equal(writes.length, before + 1, "a plan that fails our rules is not sent to Meta");
  assert.equal((await api(`/api/ads/plans/${planId}/build`, {})).status, 400);
  pl = await api(`/api/ads/plans/${planId}/edit`, { spec: { budget: 20 } });
  assert.equal(pl.data.checks.ok, true);

  // 4) Build: all paused, the ads inside; then launch (logged, the old ASC stops).
  pl = await api(`/api/ads/plans/${planId}/build`, {});
  assert.equal(pl.status, 200, JSON.stringify(pl.data));
  assert.equal(pl.data.status, "ready", pl.data.error || "");
  const nc = camps.at(-1);
  assert.equal(nc.name, "BG · Гел · нова");
  assert.equal(nc.status, "PAUSED");
  assert.equal(nc.daily_budget, "2000");
  const ns = sets.at(-1);
  assert.equal(ns.campaign_id, nc.id);
  assert.equal(ns.status, "PAUSED");
  assert.deepEqual(ns.targeting.geo_locations, { countries: ["BG"] });
  assert.equal(ns.targeting.targeting_automation.advantage_audience, 1);
  assert.equal(ns.targeting.age_max, 65);
  assert.deepEqual(ns.promoted_object, { pixel_id: PIXEL, custom_event_type: "PURCHASE" });
  const nads = ads.filter((a) => a.adset_id === ns.id);
  assert.equal(nads.length, 3);
  assert.deepEqual(nads.map((a) => a.creative.id).sort(), ["cr1", "cr2", "cr3"], "the creatives are reused");
  assert.ok(notes.some((x) => /готово за одобрение/.test(x.text || x.message || JSON.stringify(x))));
  assert.equal((await api(`/api/ads/plans/${planId}/launch`, {})).status, 200);
  assert.equal(nc.status, "ACTIVE");
  assert.equal(ns.status, "ACTIVE");
  assert.equal((await api(`/api/ads/plans/${planId}/delete`, {})).status, 400, "a live plan is not deleted from here");
  const log = (await api("/api/ads/log?account=act_111")).data.log;
  assert.ok(log.filter((x) => x.kind === "activate" && /план П/.test(x.reason)).length >= 2);

  // 5) The ASC in its place: the suggestion's plan → paused → launch stops the old one.
  pl = await api("/api/ads/plans", { account: "act_111", spec: repl.spec });
  assert.equal(pl.data.checks.ok, true, JSON.stringify(pl.data.checks));
  assert.ok(pl.data.checks.list.some((c) => c.sev === "warn" && /3–6/.test(c.text)), "one ad only: a warning, not a stop");
  pl = await api(`/api/ads/plans/${pl.data.id}/build`, {});
  assert.equal(pl.data.status, "ready", pl.data.error || "");
  pl = await api(`/api/ads/plans/${pl.data.id}/launch`, {});
  assert.equal(pl.status, 200, JSON.stringify(pl.data));
  assert.equal(camps.find((c) => c.id === "1102").status, "PAUSED", "the old ASC stops when the new one runs");

  // 6) The copy with the goal „Потвърдена поръчка“ (the conversion as OTHER here), then deleted before the launch.
  pl = await api("/api/ads/plans", { account: "act_111", spec: conv.spec });
  assert.equal(pl.data.checks.ok, true, JSON.stringify(pl.data.checks));
  pl = await api(`/api/ads/plans/${pl.data.id}/build`, {});
  assert.equal(pl.data.status, "ready", pl.data.error || "");
  const cs = sets.at(-1);
  assert.equal(cs.name, "Широка · Потвърдена (OD)");
  assert.deepEqual(cs.promoted_object, { pixel_id: PIXEL, custom_event_type: "OTHER", custom_conversion_id: CC });
  assert.equal(cs.campaign_id, "1101");
  assert.deepEqual(cs.targeting, broad, "the same audience");
  assert.deepEqual(ads.filter((a) => a.adset_id === cs.id).map((a) => a.creative.id).sort(), ["cr1", "cr2"]);
  assert.equal((await api(`/api/ads/plans/${pl.data.id}/delete`, {})).status, 200);
  assert.deepEqual(deleted, [cs.id], "only the new ad set goes");
  const plans = (await api("/api/ads/structure?account=act_111")).data.plans;
  assert.deepEqual(plans.map((x) => x.status), ["live", "live"]);

  // 7) The oblasts with many refused parcels.
  const rg = (await api("/api/ads/structure/regions")).data;
  assert.equal(rg.total, 100);
  assert.equal(rg.rate, 26);
  assert.deepEqual(rg.flagged.map((r) => [r.name, r.n, r.rate, r.adjust]), [["Сливен", 40, 50, -20]]);
});
