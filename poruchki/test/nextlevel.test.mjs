// Пратките в чужбина от Next Level (фалшив API), статусите от Middleware за вече внесените поръчки
// и правилото „Без движение“ (таблото, филтърът, масовото архивиране).
import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { sofiaIso, stateOf } from "../netlify/lib/nextlevel.mts";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const PORT = 9750 + Math.floor(Math.random() * 200);
const FAKE_PORT = PORT + 400;
const B = `http://localhost:${PORT}`;
const APP_ID = "nl-app-id-123";
const SECRET = "nl-secret-abcdefghijklmnop";
const ago = (d) => new Date(Date.now() - d * 86400e3);
// Next Level writes the time in Sofia: "YYYY-MM-DD HH:MM:SS".
const nlTime = (d) => new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Sofia", dateStyle: "short", timeStyle: "medium" }).format(d);

const shipments = [
  // Order 7001: no waybill in OrderDesk – found by phone + cash on delivery, delivered.
  {
    awb: "NL1001", courier_awb: "GLS111", subcontractor: "GLS", status_id: 11, status: "delivered", created_at: nlTime(ago(4.5)),
    receiver: { phone: "+421 900 111 222" }, price: { cod: 39.9, native_cod: 39.9, currency: "EUR" },
    movements: [
      { status_id: 2, status: "received_by_courier", description: "Prevzaté kuriérom", place: "Bratislava", date: nlTime(ago(4)) },
      { status_id: 11, status: "delivered", description: "Doručené", place: "Košice", date: nlTime(ago(2)) },
    ],
    last_movement: nlTime(ago(2)),
  },
  // Order 7002 has the GLS number from the shop: waiting at a parcel shop.
  {
    awb: "NL1002", courier_awb: "GLS222", subcontractor: "GLS", status_id: 31, status: "in_parcelshop", created_at: nlTime(ago(3)),
    receiver: { phone: "+421 900 333 444" }, price: { cod: 49.9 },
    movements: [{ status_id: 31, status: "in_parcelshop", description: "V ParcelShope", place: "Nitra", date: nlTime(ago(1)) }],
  },
  // Nobody in OrderDesk with this phone.
  { awb: "NL1003", courier_awb: "GLS333", subcontractor: "GLS", status_id: 4, created_at: nlTime(ago(2)), receiver: { phone: "+421 911 000 000" }, price: { cod: 10 }, movements: [] },
  // Cancelled at Next Level: not a parcel.
  { awb: "NL1004", status_id: 12, status: "cancelled", created_at: nlTime(ago(2)), receiver: { phone: "+421 900 555 666" }, price: { cod: 39.9 }, movements: [] },
];

// Middleware: order 5101 (BG, old, still "new" here) is completed there with a Speedy waybill; 5102 is archived there.
const mwOrders = [
  { id: "u1", store_id: "store-bg", external_id: 88101, label: "5101", sn: 101, status_key: "completed", is_archived: false, tracking_number: "60000000101", ordered_at: ago(20).toISOString(),
    meta: { local_shipping: nlTime(ago(19)) }, status_history: [{ key: "completed", changed_at: ago(16).toISOString() }], addresses: [{ type: "shipping", name: "Иван", phone: "0888000101", city: "София" }],
    items: [{ name: "Гел", quantity: 1, price: 3990 }], totals: [{ key: "total", value: "3990" }], fulfillment: { carrier: "dpd-courier", waybill_number: "60000000101" } },
  { id: "u2", store_id: "store-bg", external_id: 88102, label: "5102", sn: 102, status_key: "pending", is_archived: true, ordered_at: ago(18).toISOString(),
    addresses: [{ type: "shipping", name: "Мария", phone: "0888000102" }], items: [], totals: [{ key: "total", value: "2990" }], fulfillment: {} },
  // Not in OrderDesk.
  { id: "u3", store_id: "store-bg", external_id: 88103, label: "5103", sn: 103, status_key: "pending", ordered_at: ago(1).toISOString(), addresses: [{ type: "shipping" }], items: [], totals: [], fulfillment: {} },
];

const calls = [];
const fake = createServer(async (req, res) => {
  const u = new URL(req.url, "http://x");
  const json = (x, status = 200) => res.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(x));
  if (u.pathname === "/nl/v1/shipments/") {
    calls.push(Object.fromEntries(u.searchParams));
    if (req.headers["app-id"] !== APP_ID || req.headers["app-secret"] !== SECRET) return json({ message: "Unauthenticated." }, 401);
    return json(Number(u.searchParams.get("page")) === 1 && u.searchParams.get("per_page") !== "1" ? shipments : []);
  }
  if (u.pathname === "/mw/orders") {
    if (req.headers.authorization !== "Bearer mw-token" || req.headers["x-tenant-id"] !== "tenant-1") return json({}, 401);
    const desc = u.searchParams.get("sort") === "-ordered_at";
    const list = [...mwOrders].sort((a, b) => (desc ? -1 : 1) * a.ordered_at.localeCompare(b.ordered_at));
    return json({ data: Number(u.searchParams.get("page")) === 1 ? list : [], meta: { total: list.length, last_page: 1 } });
  }
  json({ error: "unknown " + u.pathname }, 404);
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
  await new Promise((ok) => fake.listen(FAKE_PORT, ok));
  server = spawn(process.execPath, ["scripts/dev-server.mjs", String(PORT)], {
    cwd: root,
    env: {
      ...process.env,
      DEMO: "",
      PRINT_DB: "1",
      SETUP_CODE: "nl-setup-code-123",
      NEXTLEVEL_API_URL: `http://127.0.0.1:${FAKE_PORT}/nl`,
      NEXTLEVEL_APP_ID: "",
      NEXTLEVEL_APP_SECRET: "",
      MW_TOKEN: "mw-token",
      MW_API_URL: `http://127.0.0.1:${FAKE_PORT}/mw`,
      MW_TENANT: "tenant-1",
      MW_STORES: JSON.stringify({ bg: "store-bg" }),
      CB_SITES: JSON.stringify([
        { id: "bg", label: "BeeVenom BG", domain: "shop.test", key: "k" },
        { id: "sk", label: "BeeVenom SK", domain: "shop.sk", key: "k2" },
      ]),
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

test("Next Level statuses and times", () => {
  // Winter: Sofia is UTC+2; summer: UTC+3.
  assert.equal(sofiaIso("2026-11-27 17:15:00"), "2026-11-27T15:15:00.000Z");
  assert.equal(sofiaIso("2026-07-10 09:00:00"), "2026-07-10T06:00:00.000Z");
  assert.equal(sofiaIso(""), null);
  const st = stateOf(shipments[0]);
  assert.equal(st.status, "delivered");
  assert.equal(st.final, true);
  assert.ok(st.deliveredAt);
  assert.match(st.text, /^GLS: Doručené/);
  assert.equal(st.events.length, 2);
  assert.equal(stateOf(shipments[1]).status, "at_office");
  assert.equal(stateOf({ status_id: 30 }).status, "refused");
  assert.equal(stateOf({ status_id: 19 }).status, "returned");
  assert.equal(stateOf({ status_id: 4 }).status, "in_transit");
  assert.equal(stateOf({ status_id: 12 }), null, "a cancelled shipment is no parcel");
});

test("Next Level: connect, find the orders abroad, give them waybill and status", async () => {
  assert.equal((await api("/api/auth/setup", { email: "m@example.com", name: "Митко", password: "a-long-password", code: "nl-setup-code-123" })).status, 200);
  await api("/api/settings"); // creates the shops from CB_SITES (sk is abroad)
  const pg = (await import("pg")).default;
  const db = new pg.Client({ connectionString: dbUrl });
  await db.connect();
  const ins = (shop, no, days, phone, total, extra = "") =>
    db.query(
      `INSERT INTO orders (shop, cb_id, order_no, ordered_at, day, cb_status, phone, total, total_eur${extra ? ", " + extra.split("=")[0] : ""})
       VALUES ($1, $2, $3, now() - ($4 || ' days')::interval, (now() - ($4 || ' days')::interval)::date, 'pending', $5, $6, $6${extra ? ", " + extra.split("=")[1] : ""}) RETURNING id`,
      [shop, Number(no), no, String(days), phone, total],
    );
  await ins("sk", "7001", 5, "0900111222", 39.9);
  await ins("sk", "7002", 4, "0900333444", 49.9, "tracking_no='GLS222'");
  await ins("sk", "7003", 6, "0900555666", 39.9); // its shipment was cancelled at Next Level
  // Old ones without any movement.
  await ins("bg", "5101", 20, "0888000101", 39.9);
  await ins("bg", "5102", 18, "0888000102", 29.9);
  await ins("bg", "5104", 16, "0888000104", 19.9);
  await ins("sk", "7004", 30, "0900777888", 59.9, "cb_shipped=true");
  await ins("bg", "5105", 3, "0888000105", 9.9); // recent – still open

  // Wrong secret: said plainly, nothing saved.
  const bad = await api("/api/nextlevel/connect", { appId: APP_ID, secret: "wrong-secret-0000000" });
  assert.equal(bad.status, 400);
  assert.match(bad.data.error?.message || JSON.stringify(bad.data), /App ID/);
  assert.equal((await api("/api/nextlevel")).data.configured, false);

  const ok = await api("/api/nextlevel/connect", { appId: APP_ID, secret: SECRET });
  assert.equal(ok.status, 200, JSON.stringify(ok.data));
  assert.equal(ok.data.configured, true);
  assert.ok(!JSON.stringify(ok.data).includes(SECRET), "the secret never goes back to the browser");

  const run = await api("/api/nextlevel/run", {});
  assert.equal(run.status, 200, JSON.stringify(run.data));
  assert.deepEqual(
    { ...run.data.result },
    { shipments: 4, matched: 2, numbered: 1, changed: 2, unmatched: 1, cancelled: 1 },
  );
  assert.ok(calls.some((c) => c.from && c.to && c.per_page === "100"));

  const row = async (no) => (await db.query("SELECT stage, tracking_no, courier, tracking_source, sent_at, delivered_at, parcel_final, office_since FROM orders WHERE order_no = $1", [no])).rows[0];
  const a = await row("7001");
  assert.equal(a.stage, "delivered");
  assert.equal(a.tracking_no, "GLS111");
  assert.equal(a.courier, "gls");
  assert.equal(a.tracking_source, "nextlevel");
  assert.equal(a.parcel_final, true);
  assert.ok(Math.abs(Date.parse(a.sent_at) - ago(4)) < 120e3, "sent when GLS took it, not now");
  assert.ok(Math.abs(Date.parse(a.delivered_at) - ago(2)) < 120e3);
  const b2 = await row("7002");
  assert.equal(b2.stage, "at_office");
  assert.ok(b2.office_since);
  assert.equal((await row("7003")).stage, "new", "a cancelled shipment does not touch the order");

  // A second run changes nothing.
  const again = await api("/api/nextlevel/run", {});
  assert.equal(again.data.result.numbered, 0);
  assert.equal(again.data.result.changed, 0);
  assert.equal(again.data.last.matched, 2);
  await db.end();
});

test("Middleware: the status of orders that are here but still look open (dry first)", async () => {
  const dry = await api("/api/orders/update-mw", { page: 1, dry: true });
  assert.equal(dry.status, 200, JSON.stringify(dry.data));
  assert.equal(dry.data.updated, 2);
  assert.equal(dry.data.skipped["няма я в OrderDesk"], 1);
  assert.ok(dry.data.last >= dry.data.first);
  const before = (await api("/api/orders?tab=&q=5101")).data.orders.find((o) => o.order_no === "5101");
  assert.equal(before.stage, "new", "the dry run writes nothing");

  const run = await api("/api/orders/update-mw", { page: 1, dry: false });
  assert.equal(run.data.updated, 2);
  const o = (await api("/api/orders?tab=&q=5101")).data.orders.find((x) => x.order_no === "5101");
  assert.equal(o.stage, "delivered");
  assert.equal(o.tracking_no, "60000000101");
  const d = (await api(`/api/orders/${o.id}`)).data;
  assert.ok(d.events.some((e) => /От Middleware: статус „Завършена“, товарителница 60000000101/.test(e.text)));
  const arch = (await api("/api/orders?tab=&archived=1&q=5102")).data.orders.find((x) => x.order_no === "5102");
  assert.ok(arch, "archived in Middleware → archived here");
  assert.equal((await api("/api/orders/update-mw", { page: 1, dry: false })).data.updated, 0, "a second run changes nothing");
});

test("„Без движение“: out of „Още не са приключили“, a filter and „Архивирай“", async () => {
  const from = new Date(Date.now() - 40 * 86400e3).toISOString().slice(0, 10);
  const to = new Date().toISOString().slice(0, 10);
  const dash = (await api(`/api/stats?from=${from}&to=${to}`)).data;
  // 5104 (new, 16 days) and 7004 (sent by the shop 30 days ago, no news) – not 5105 (3 days) nor the archived 5102.
  assert.equal(dash.open.stale.n, 2, JSON.stringify(dash.open));
  assert.equal(dash.open.stale.sum, 79.8);
  assert.equal(dash.open.archived.n, 1);

  const list = (await api("/api/orders?stale=1")).data;
  assert.deepEqual(list.orders.map((o) => o.order_no).sort(), ["5104", "7004"]);
  assert.equal(list.facets.stale, 2);

  const r = await api("/api/orders/archive-many", { ids: list.orders.map((o) => o.id) });
  assert.equal(r.data.changed, 2);
  assert.equal((await api("/api/orders?stale=1")).data.orders.length, 0);
  const after = (await api(`/api/stats?from=${from}&to=${to}`)).data;
  assert.equal(after.open.stale.n, 0);
  assert.equal(after.open.archived.n, 3);
  const ev = (await api(`/api/orders/${list.orders[0].id}`)).data.events;
  assert.ok(ev.some((e) => e.text === "Поръчката е архивирана"));
});
