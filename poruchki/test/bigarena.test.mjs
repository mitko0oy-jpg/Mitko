// BigArena (фалшив API): токен за всеки магазин – проверява се, пази се криптиран и не се връща към браузъра;
// поръчките от BigArena се връзват с тези в OrderDesk по номера („Ref“) и получават товарителница и статус.
import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { baState, statusOf } from "../netlify/lib/bigarena.mts";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const PORT = 10350 + Math.floor(Math.random() * 200);
const FAKE_PORT = PORT + 400;
const B = `http://localhost:${PORT}`;
const TOKEN = "3264|ba-token-sk-0123456789abcdef";

// What BigArena returns for the Slovak shop (shape from my.bigarena.net/docs).
const baOrders = [
  // Ref 98869: handed to Packeta, delivered.
  { id: 7611993, client_order_id: "98869", api_order_id: "98869", customer_telephone: "+421911991320", status: "sent", payment_amount: "25.90",
    shipping_details: { loadings: ["Z123456789"], courier_service: "packeta_door", tracking_url: "https://my.bigarena.net/tracking/order/abc" },
    fulfillment: [{ loading_num: "Z123456789", shipment_status: "delivered" }], updated_at: "2026-11-30T09:00:00.000000Z" },
  // Ref 98868: still in the warehouse, no loading yet.
  { id: 7608798, client_order_id: "98868", api_order_id: "98868", customer_telephone: "+421915472590", status: "fulfillment_validation", payment_amount: "25.90",
    shipping_details: { loadings: [] }, fulfillment: [] },
  // Ref 98863: cancelled at BigArena.
  { id: 7601055, client_order_id: "98863", status: "canceled", customer_telephone: "+421918889912", shipping_details: { loadings: [] }, fulfillment: [] },
  // Not in OrderDesk.
  { id: 7000001, client_order_id: "11111", status: "sent", customer_telephone: "+421900000000", shipping_details: { loadings: ["Z999"] }, fulfillment: [] },
  // Ref 98861: label made, parcel still in the warehouse („not-sent“, as BigArena writes it).
  { id: 7591111, client_order_id: "98861", status: "processing", customer_telephone: "+421900000002", shipping_details: { loadings: ["2156615860"], courier_service: "packeta_si_post_hd" },
    fulfillment: [{ loading_num: "2156615860", shipment_status: "not-sent" }], updated_at: "2026-11-30T14:00:00.000000Z" },
  // Ref 98860: a status word we do not know yet.
  { id: 7590000, client_order_id: "98860", status: "teleported", customer_telephone: "+421900000001", shipping_details: { loadings: ["Z555"] }, fulfillment: [] },
];

const calls = [];
const fake = createServer((req, res) => {
  const u = new URL(req.url, "http://x");
  const json = (x, status = 200) => res.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(x));
  if (u.pathname === "/api/v1/orders") {
    calls.push(Object.fromEntries(u.searchParams));
    if (req.headers.authorization !== `Bearer ${TOKEN}`) return json({ message: "Unauthenticated." }, 401);
    const per = Number(u.searchParams.get("per_page")) || 100;
    return json({ data: Number(u.searchParams.get("page")) === 1 ? baOrders.slice(0, per) : [], meta: { current_page: 1, last_page: 1, total: baOrders.length } });
  }
  json({ message: "unknown " + u.pathname }, 404);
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
  await new Promise((ok) => fake.listen(FAKE_PORT, ok));
  server = spawn(process.execPath, ["scripts/dev-server.mjs", String(PORT)], {
    cwd: root,
    env: {
      ...process.env,
      DEMO: "",
      PRINT_DB: "1",
      SETUP_CODE: "ba-setup-code-123",
      BIGARENA_API_URL: `http://127.0.0.1:${FAKE_PORT}`,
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

test("BigArena statuses", () => {
  assert.equal(statusOf("delivered"), "delivered");
  assert.equal(statusOf("collected"), "delivered");
  assert.equal(statusOf("failed_delivery"), "in_transit", "a failed attempt is not delivered");
  assert.equal(statusOf("sent"), "in_transit");
  assert.equal(statusOf("fulfillment_validation"), "before");
  assert.equal(statusOf("processing"), "before");
  assert.equal(statusOf("canceled"), "canceled");
  assert.equal(statusOf("returned_to_sender"), "returned");
  assert.equal(statusOf("teleported"), null);
  // Live on 30.11.2026: a label is made but the parcel is still in the warehouse.
  assert.equal(statusOf("not-sent"), "before", "„not-sent“ is not sent");
  assert.equal(statusOf("not_delivered"), "in_transit");
  assert.equal(statusOf("undelivered"), "in_transit");
  assert.equal(statusOf("requires_correction"), "before");
  const label = baState({ status: "processing", shipping_details: { loadings: ["2156615860"] }, fulfillment: [{ loading_num: "2156615860", shipment_status: "not-sent" }] });
  assert.equal(label.number, "2156615860");
  assert.equal(label.state.status, "prepared", "a label in the warehouse = prepared, not shipped");
  const d = baState(baOrders[0]);
  assert.equal(d.number, "Z123456789");
  assert.equal(d.state.status, "delivered", "the parcel's status wins over the order's „sent“");
  assert.equal(d.state.final, true);
  assert.equal(baState(baOrders[1]).state, null, "nothing sent yet");
  assert.equal(baState(baOrders[2]).canceled, true);
});

test("BigArena: a token per shop, checked, kept secret; orders get waybill and status", async () => {
  assert.equal((await api("/api/auth/setup", { email: "m@example.com", name: "Митко", password: "a-long-password", code: "ba-setup-code-123" })).status, 200);
  await api("/api/settings"); // makes the shops from CB_SITES (sk is abroad)
  const pg = (await import("pg")).default;
  const db = new pg.Client({ connectionString: dbUrl });
  await db.connect();
  const ins = (no, phone, total) =>
    db.query(
      `INSERT INTO orders (shop, cb_id, order_no, ordered_at, day, cb_status, phone, total, total_eur)
       VALUES ('sk', $1, $2, now() - interval '1 day', (now() - interval '1 day')::date, 'pending', $3, $4, $4) RETURNING id`,
      [Number(no), no, phone, total],
    );
  const delivered = (await ins("98869", "0911991320", 25.9)).rows[0].id;
  const waiting = (await ins("98868", "0915472590", 25.9)).rows[0].id;
  await ins("98863", "0918889912", 29.9);
  await ins("98860", "0900000001", 19.9);
  const label = (await ins("98861", "0900000002", 25.9)).rows[0].id;

  const start = await api("/api/bigarena");
  assert.equal(start.data.configured, false);
  assert.deepEqual(start.data.shops.map((s) => s.shop), ["sk", "bg"], "the shops abroad first");

  assert.equal((await api("/api/bigarena/token", { shop: "sk", token: "abc" })).status, 400);
  assert.equal((await api("/api/bigarena/token", { shop: "nope", token: TOKEN })).status, 400, "only the company's own shops");
  const wrong = await api("/api/bigarena/token", { shop: "sk", token: "3264|wrong-token-0000000000000" });
  assert.equal(wrong.status, 400);
  assert.match(wrong.data.error?.message || JSON.stringify(wrong.data), /не прие токена/);
  assert.equal((await api("/api/bigarena")).data.configured, false, "a refused token is not saved");

  const ok = await api("/api/bigarena/token", { shop: "sk", token: ` ${TOKEN} ` });
  assert.equal(ok.status, 200, JSON.stringify(ok.data));
  assert.equal(ok.data.configured, true);
  assert.equal(ok.data.shops.find((s) => s.shop === "sk").token.last4, "cdef");
  assert.equal(ok.data.shops.find((s) => s.shop === "bg").token, null);
  assert.ok(!JSON.stringify(ok.data).includes(TOKEN), "the token never goes back to the browser");

  const run = await api("/api/bigarena/run", {});
  assert.equal(run.status, 200, JSON.stringify(run.data));
  const r = run.data.result;
  assert.deepEqual({ orders: r.orders, matched: r.matched, numbered: r.numbered, changed: r.changed, unmatched: r.unmatched, canceled: r.canceled, waiting: r.waiting }, { orders: 6, matched: 5, numbered: 3, changed: 2, unmatched: 1, canceled: 1, waiting: 1 });
  assert.deepEqual(r.unknown, ["teleported"], "unknown words are shown, to be mapped later");
  const last = calls.at(-1);
  assert.equal(last.show_fulfillment, "1");
  assert.ok(last["filters[date_from]"] && last["filters[date_to]"]);

  const o = (await db.query("SELECT tracking_no, courier, tracking_source, stage, parcel_status FROM orders WHERE id = $1", [delivered])).rows[0];
  assert.deepEqual(o, { tracking_no: "Z123456789", courier: "packetadoor", tracking_source: "bigarena", stage: "delivered", parcel_status: "delivered" });
  const lb = (await db.query("SELECT tracking_no, parcel_status, sent_at FROM orders WHERE id = $1", [label])).rows[0];
  assert.deepEqual(lb, { tracking_no: "2156615860", parcel_status: "prepared", sent_at: null }, "a label in the warehouse is not „sent“");
  assert.ok((await db.query("SELECT sent_at FROM orders WHERE id = $1", [delivered])).rows[0].sent_at, "a delivered one has its sent date");
  const w = (await db.query("SELECT tracking_no, stage FROM orders WHERE id = $1", [waiting])).rows[0];
  assert.deepEqual(w, { tracking_no: null, stage: "new" });
  assert.ok((await api("/api/bigarena")).data.last.at);

  const off = await api("/api/bigarena/remove", { shop: "sk" });
  assert.equal(off.status, 200);
  assert.equal(off.data.configured, false);
  await db.end();
});
