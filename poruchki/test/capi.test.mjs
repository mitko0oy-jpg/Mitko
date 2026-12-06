// Сигнал към Meta (Conversions API): ключовете на клика от формата (c.js → leads → orders), пикселът от страницата на
// магазина, потвърдените / доставените / върнатите поръчки към пиксела (хеширани данни, 7 дни, по веднъж), лошо
// събитие не спира другите, аларма, персонализираната конверсия и аудиториите в Meta.
import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const PORT = 10100 + Math.floor(Math.random() * 300);
const FAKE_PORT = PORT + 600;
const B = `http://localhost:${PORT}`;
const TOKEN = "EAAtest" + "c".repeat(80);
const PIXEL = "123456789012";
const sha = (v) => createHash("sha256").update(v, "utf8").digest("hex");

// ---------- фалшиви Meta и страница на магазина ----------
const events = []; // {pixel, data[], test}
const created = [];
const meta = createServer(async (req, res) => {
  let raw = "";
  for await (const c of req) raw += c;
  const u = new URL(req.url, "http://x");
  const out = (data, status = 200) => {
    res.writeHead(status, { "content-type": status === 200 && u.pathname.startsWith("/page/") ? "text/html" : "application/json" });
    res.end(typeof data === "string" ? data : JSON.stringify(data));
  };
  // The shop's page (ConvertBuilder): the pixel in fbq('init', …).
  if (u.pathname.startsWith("/page/")) {
    const domain = decodeURIComponent(u.pathname.slice(6));
    if (domain === "shop.test") return out(`<html><script>fbq('init', '${PIXEL}');fbq('set', 'autoConfig', false, '${PIXEL}');fbq('track', 'PageView');</script></html>`);
    return out("<html>no pixel</html>");
  }
  if (u.pathname === "/agent/api/notify") return out({ ok: true });
  const p = u.pathname.replace(/^\/v\d+\.\d+\//, "");
  const params = Object.fromEntries(new URLSearchParams(req.method === "GET" ? u.search : raw));
  if (params.access_token !== TOKEN) return out({ error: { message: "Invalid OAuth access token.", type: "OAuthException", code: 190 } }, 400);
  if (req.method === "GET") {
    if (p === "me") return out({ id: "61594927709904", name: "Tablo App" });
    if (p === "me/adaccounts") return out({ data: [{ id: "act_111", name: "BeeVenom", currency: "EUR", timezone_name: "Europe/Sofia", account_status: 1 }] });
    if (p === PIXEL) return out({ id: PIXEL, last_fired_time: new Date(Date.now() - 3 * 86400e3).toISOString() });
    if (p === "dataset_quality" && params.dataset_id === PIXEL)
      return out({ web: [
        { event_name: "OrderConfirmed", event_match_quality: { composite_score: 6.4, match_key_feedback: [{ identifier: "phone", coverage: { percentage: 100 } }, { identifier: "fbc", coverage: { percentage: 40 } }] } },
        { event_name: "Purchase", event_match_quality: { composite_score: 5.1, match_key_feedback: [] } },
        { event_name: "PageView", event_match_quality: { composite_score: 4 } },
      ] });
    if (/^act_(111|222)\/custom(conversions|audiences)$/.test(p)) return out({ data: created.filter((c) => c.path === p).map((c) => ({ id: c.id, name: c.params.name })) });
    return out({ data: [] });
  }
  if (p === `${PIXEL}/events`) {
    const data = JSON.parse(params.data);
    // One bad event fails the whole request (as Meta does).
    const bad = data.find((e) => e.custom_data?.order_id === "BAD-1");
    if (bad) return out({ error: { message: "Invalid parameter", error_user_msg: "Стойността на event_time е твърде стара.", code: 100, error_subcode: 2804003 } }, 400);
    events.push({ pixel: PIXEL, data, test: params.test_event_code || "" });
    return out({ events_received: data.length, messages: [], fbtrace_id: "trace" });
  }
  if (/^act_(111|222)\/custom(conversions|audiences)$/.test(p)) {
    const id = String(9000 + created.length);
    created.push({ path: p, params, id });
    return out({ id });
  }
  return out({ error: { message: "Unsupported post request.", code: 100 } }, 400);
});

let server;
let dbUrl = "";
let cookie = "";
async function api(p, body, extra = {}) {
  const r = await fetch(B + p, { method: body ? "POST" : "GET", headers: { ...(body ? { "content-type": "application/json" } : {}), cookie, ...extra }, body: body ? JSON.stringify(body) : undefined });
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
      SETUP_CODE: "capi-setup-code-123",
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

test("Сигнал към Meta: click keys, the pixel, confirmed / delivered / returned orders, the alarm and the setup", async () => {
  assert.equal((await api("/api/auth/setup", { email: "m@example.com", name: "Митко", password: "a-long-password", code: "capi-setup-code-123" })).status, 200);
  assert.equal((await api("/api/ads/connect", { token: TOKEN })).status, 200);
  const pg = (await import("pg")).default;
  const db = new pg.Client({ connectionString: dbUrl });
  await db.connect();
  await db.query("INSERT INTO shops (id, label, domain, region, currency, company_id) VALUES ('bg', 'BeeVenom BG', 'shop.test', 'bg', 'EUR', 1) ON CONFLICT (id) DO NOTHING");

  // 1) The order form from the shop's page: the pixel's cookies come with it; the IP and the browser are added.
  const fbc = "fb.1.1733390000000.IwAR3xyzClickId_123";
  const fbp = "fb.1.1733300000000.1234567890";
  const lead = (sid, phone, mk) =>
    fetch(`${B}/api/collect`, {
      method: "POST",
      headers: { origin: "https://shop.test", "content-type": "text/plain", "user-agent": "Mozilla/5.0 (iPhone) Test" },
      body: JSON.stringify({ sid, name: "Иван Петров", phone, email: "", city: "гр. Пловдив", address: "ул. 1", cart: ["Гел · 1 · 30 €"], total: "30 €", page: "/gel", ...(mk ? { mk } : {}) }),
    });
  assert.equal((await lead("sidwithkeys01", "0888 123 456", { fbp, fbc, junk: "x" })).status, 204);
  assert.equal((await lead("sidnotrack001", "0899 765 432", undefined)).status, 204); // „без проследяване“ – no keys
  const lk = (await db.query("SELECT sid, mk FROM leads ORDER BY sid")).rows;
  const withKeys = lk.find((r) => r.sid === "sidwithkeys01").mk;
  assert.equal(withKeys.fbc, fbc);
  assert.equal(withKeys.fbp, fbp);
  assert.equal(withKeys.ua, "Mozilla/5.0 (iPhone) Test");
  assert.equal(withKeys.ip, "127.0.0.1");
  assert.equal(withKeys.junk, undefined);
  assert.equal(lk.find((r) => r.sid === "sidnotrack001").mk, null, "no keys, no IP from a browser that does not want tracking");

  // 2) Orders: confirmed (from the form above, from the no-tracking one), delivered, returned, too old, cancelled,
  //    a phone order (not from the site) and one Meta refuses.
  let n = 7000;
  const order = async (o) => {
    const r = await db.query(
      `INSERT INTO orders (shop, cb_id, order_no, ordered_at, day, cb_status, customer_name, phone, email, city, zip, total, total_eur, currency, items, source,
                           confirmed_at, parcel_status, parcel_at, delivered_at, canceled_at, tracking_no, mk)
       VALUES ('bg', $1, $2, now() - ($3::float * interval '1 hour'), current_date, $4, $5, $6, $7, $8, $9, $10, $10, 'EUR', $11, $12,
               $13, $14, $15, $16, $17, $18, $19) RETURNING id`,
      [
        ++n,
        o.no || String(n),
        o.agoH ?? 3,
        o.cb || "pending",
        o.name ?? "Иван Петров",
        o.phone ?? "0888 123 456",
        o.email ?? "",
        o.city ?? "гр. Пловдив",
        o.zip ?? "4000",
        o.total ?? 30,
        JSON.stringify(o.items || [{ name: "Гел с пчелна отрова", qty: 2, total: 30 }]),
        o.source || "shop",
        o.confirmed ?? null,
        o.parcel ?? null,
        o.parcelAt ?? null,
        o.delivered ?? null,
        o.canceled ?? null,
        o.parcel ? `T${n}` : null,
        o.mk ? JSON.stringify(o.mk) : null,
      ],
    );
    return r.rows[0].id;
  };
  const now = new Date();
  const ago = (h) => new Date(Date.now() - h * 3600e3).toISOString();
  const tied = await order({ agoH: 0, confirmed: ago(0.01) }); // just after its order form: gets the keys from the lead
  const plain = await order({ phone: "+359 899 765 432", email: "Ivan@Abv.bg", confirmed: ago(2) });
  const delivered = await order({ agoH: 80, confirmed: ago(78), parcel: "delivered", parcelAt: ago(5), delivered: ago(5), mk: { fbc, ua: "UA" } });
  const returned = await order({ agoH: 120, confirmed: ago(118), parcel: "returned", parcelAt: ago(10) });
  const old = await order({ agoH: 300, confirmed: ago(290) }); // confirmed 12 days ago – Meta would refuse it
  const canceled = await order({ confirmed: ago(1), canceled: now.toISOString() });
  const phoneOrder = await order({ source: "phone", confirmed: ago(1) });
  const bad = await order({ no: "BAD-1", confirmed: ago(1) });
  const notYet = await order({}); // not confirmed

  // 3) Off by default: nothing goes.
  let cv = await api("/api/ads/capi");
  assert.equal(cv.status, 200, JSON.stringify(cv.data));
  assert.equal(cv.data.on, false);
  let r = await api("/api/ads/capi/run", {});
  assert.equal(r.data.sent.off, true);
  assert.equal(events.length, 0);

  // 4) The pixel from the shop's page.
  r = await api("/api/ads/capi/find", {});
  assert.equal(r.status, 200, JSON.stringify(r.data));
  const bg = r.data.shops.find((s) => s.id === "bg");
  assert.equal(bg.pixel, PIXEL);
  assert.equal(bg.found.pixel, PIXEL);
  // A wrong pixel number is refused.
  assert.equal((await api("/api/ads/capi/settings", { shops: { bg: { pixel: "12ab" } } })).status, 400);

  // 5) On, with a test code: the events go, once each.
  r = await api("/api/ads/capi/settings", { on: true, test: "TEST 4242!" });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.equal(r.data.test, "TEST4242");
  r = await api("/api/ads/capi/run", {});
  assert.equal(r.status, 200, JSON.stringify(r.data));
  const all = events.flatMap((e) => e.data);
  assert.ok(events.every((e) => e.test === "TEST4242"));
  const byId = Object.fromEntries(all.map((e) => [e.event_id, e]));
  assert.ok(byId[`od-c-${tied}`], Object.keys(byId).join(","));
  assert.ok(byId[`od-c-${plain}`]);
  assert.ok(byId[`od-d-${delivered}`]);
  assert.ok(byId[`od-c-${delivered}`], "confirmed 78 h ago is still in the 7 days – sent too");
  assert.ok(byId[`od-r-${returned}`]);
  for (const id of [old, canceled, phoneOrder, notYet]) assert.ok(!all.some((e) => e.event_id.endsWith(`-${id}`)), `order ${id} must not go`);
  assert.equal(r.data.sent.failed, 1, "the bad one failed alone");
  assert.ok(!all.some((e) => e.custom_data.order_id === "BAD-1"));

  // What one event carries.
  const c = byId[`od-c-${tied}`];
  assert.equal(c.event_name, "OrderConfirmed");
  assert.equal(c.action_source, "website");
  assert.equal(c.event_source_url, "https://shop.test/gel");
  assert.ok(Math.abs(c.event_time - (Date.now() / 1000 - 36)) < 120, "the time of the confirmation");
  assert.deepEqual(c.user_data.ph, [sha("359888123456")]);
  assert.deepEqual(c.user_data.external_id, [sha("ph:359888123456")]);
  assert.deepEqual(c.user_data.fn, [sha("иван")]);
  assert.deepEqual(c.user_data.ln, [sha("петров")]);
  assert.deepEqual(c.user_data.ct, [sha("пловдив")]);
  assert.deepEqual(c.user_data.zp, [sha("4000")]);
  assert.deepEqual(c.user_data.country, [sha("bg")]);
  assert.equal(c.user_data.fbc, fbc, "the keys of the click came from the order form");
  assert.equal(c.user_data.fbp, fbp);
  assert.equal(c.user_data.client_ip_address, "127.0.0.1");
  assert.equal(c.user_data.client_user_agent, "Mozilla/5.0 (iPhone) Test");
  assert.equal(c.custom_data.value, 30);
  assert.equal(c.custom_data.currency, "EUR");
  assert.equal(c.custom_data.num_items, 2);
  assert.deepEqual(c.custom_data.contents, [{ id: "Гел с пчелна отрова", quantity: 2 }]);
  const p2 = byId[`od-c-${plain}`];
  assert.deepEqual(p2.user_data.ph, [sha("359899765432")], "+359 stays as it is");
  assert.deepEqual(p2.user_data.em, [sha("ivan@abv.bg")]);
  assert.equal(p2.user_data.fbc, undefined);
  assert.equal(p2.action_source, "system_generated", "no browser known: not a website event (Meta wants the browser for those)");
  assert.equal(p2.event_source_url, undefined);
  assert.equal(byId[`od-r-${returned}`].event_name, "OrderReturned");
  assert.equal(byId[`od-r-${returned}`].custom_data.value, undefined, "a returned parcel has no value");
  assert.equal(byId[`od-d-${delivered}`].event_name, "OrderDelivered");

  // Marked: a second run sends nothing again.
  const before = events.flatMap((e) => e.data).length;
  r = await api("/api/ads/capi/run", {});
  assert.equal(events.flatMap((e) => e.data).length, before);
  const marks = (await db.query("SELECT id, capi FROM orders WHERE id = ANY($1::bigint[])", [[tied, bad]])).rows;
  assert.ok(marks.find((m) => String(m.id) === String(tied)).capi.c);
  assert.equal(marks.find((m) => String(m.id) === String(tied)).capi.p, PIXEL);
  assert.ok(marks.find((m) => String(m.id) === String(bad)).capi.e, "the error is kept on the order");

  // The page: the week by shop.
  cv = await api("/api/ads/capi");
  const w = cv.data.shops.find((s) => s.id === "bg");
  assert.ok(w.ok, "Meta took the events");
  assert.ok(w.week.c >= 3 && w.week.fbc >= 1, JSON.stringify(w.week));

  // 6) Delivered later: the confirmed order gets its delivery too.
  await db.query("UPDATE orders SET parcel_status = 'delivered', parcel_at = now(), delivered_at = now(), tracking_no = 'T1' WHERE id = $1", [tied]);
  await api("/api/ads/capi/run", {});
  assert.ok(events.flatMap((e) => e.data).some((e) => e.event_id === `od-d-${tied}`));

  // 7) Switched off per shop: nothing more for it.
  await api("/api/ads/capi/settings", { shops: { bg: { off: true } } });
  cv = await api("/api/ads/capi");
  assert.equal(cv.data.shops.find((s) => s.id === "bg").pixel, null);
  await api("/api/ads/capi/settings", { shops: { bg: { off: false } } });

  // 8) The alarm: confirmed orders that did not reach Meta and a silent pixel (3 days, with orders).
  await db.query("UPDATE orders SET capi = NULL WHERE id = $1", [plain]);
  await db.query("UPDATE orders SET confirmed_at = now() - interval '3 hours' WHERE id = $1", [plain]);
  await api("/api/ads/capi/settings", { on: true, events: { c: true, d: true, r: true } });
  for (let i = 0; i < 3; i++) await order({ agoH: 2 });
  // A token for the pixel from Events Manager: kept sealed, never shown.
  r = await api("/api/ads/capi/settings", { token: { pixel: PIXEL, value: "short" } });
  assert.equal(r.status, 400);
  r = await api("/api/ads/capi/settings", { token: { pixel: PIXEL, value: TOKEN } });
  assert.equal(r.status, 200);
  assert.ok(!JSON.stringify(r.data).includes(TOKEN));
  assert.equal(r.data.shops.find((s) => s.id === "bg").token, true);
  r = await api("/api/ads/capi/check", {});
  assert.equal(r.status, 200, JSON.stringify(r.data));
  const lines = r.data.alarm?.lines || [];
  assert.ok(lines.some((l) => /(не са стигнали|не е стигнала) до Meta/.test(l)), lines.join("\n"));
  assert.ok(lines.some((l) => /Пикселът на BeeVenom BG не е пращал/.test(l)), lines.join("\n"));
  const emq = r.data.shops.find((x) => x.id === "bg").emq;
  assert.equal(emq.events.find((e) => e.name === "OrderConfirmed").score, 6.4, JSON.stringify(emq));

  // 9) In Meta: the goal „Доставена поръчка“ (from OrderDelivered), „Потвърдена поръчка“ (confirmed orders were sent
  //    too) and the two audiences, once (a second press finds them).
  await api("/api/ads/settings", { accounts: { act_111: { managed: true, shop: "bg" } } });
  r = await api("/api/ads/capi/setup", { pixel: PIXEL, account: "act_111" });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.equal(r.data.done.ok, true, JSON.stringify(r.data.done));
  const convs = created.filter((x) => x.path === "act_111/customconversions");
  assert.equal(convs.length, 2);
  const paid = convs.find((x) => /OrderDelivered/.test(x.params.rule));
  assert.equal(paid.params.name, "Доставена поръчка (OrderDesk)");
  assert.equal(paid.params.event_source_id, PIXEL);
  assert.equal(paid.params.custom_event_type, "PURCHASE");
  const conv = convs.find((x) => /OrderConfirmed/.test(x.params.rule));
  assert.equal(conv.params.name, "Потвърдена поръчка (OrderDesk)");
  const auds = created.filter((x) => x.path === "act_111/customaudiences");
  assert.equal(auds.length, 2);
  assert.match(auds[0].params.rule, /OrderDelivered/);
  assert.match(auds[1].params.rule, /OrderReturned/);
  assert.equal(r.data.setup[PIXEL].paid.id, paid.id);
  assert.equal(r.data.setup[PIXEL].conv.id, conv.id);
  r = await api("/api/ads/capi/setup", { pixel: PIXEL, account: "act_111" });
  assert.equal(created.length, 4, "nothing made twice");

  // 9b) No confirmed orders for a pixel (confirmation happens outside OrderDesk): the paid goal is still made,
  //     „Потвърдена“ is skipped – not an error – and the setup counts as done.
  await db.query("UPDATE orders SET capi = capi - 'c' WHERE capi->>'p' = $1", [PIXEL]);
  created.length = 0;
  r = await api("/api/ads/capi/setup", { pixel: PIXEL, account: "act_222" });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.equal(r.data.done.ok, true, JSON.stringify(r.data.done));
  assert.ok(r.data.done.paid.id);
  assert.ok(r.data.done.conv.skip && !r.data.done.conv.error, JSON.stringify(r.data.done.conv));
  assert.deepEqual(created.filter((x) => x.path === "act_222/customconversions").map((x) => x.params.name), ["Доставена поръчка (OrderDesk)"]);

  // 10) Only the owner changes it; anyone not logged in gets nothing.
  const saved = cookie;
  cookie = "";
  assert.equal((await api("/api/ads/capi")).status, 401);
  cookie = saved;
  await db.end();
});
