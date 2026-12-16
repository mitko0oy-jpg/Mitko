// BigArena (фалшив API): токен за всеки магазин – проверява се, пази се криптиран и не се връща към браузъра;
// поръчките от BigArena се връзват с тези в OrderDesk по номера („Ref“) и получават товарителница и статус.
import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { baState, mergeState, statusOf, trackEvents, trackState, TRACK_MARK } from "../netlify/lib/bigarena.mts";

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
  // Ref И77: a cart made into an order by hand and sent through BigArena – delivered.
  { id: 7650755, client_order_id: "И77", status: "packed", customer_telephone: "+421900000077", shipping_details: { loadings: ["1534571060"], courier_service: "packeta_si_post_hd" },
    fulfillment: [{ loading_num: "1534571060", shipment_status: "delivered" }], updated_at: "2026-12-14T07:55:07.000000Z" },
  // Ref 98870: BigArena still says „sent“, the courier says it waits in a Z-Point.
  { id: 7700070, client_order_id: "98870", status: "packed", customer_telephone: "+421900000070", shipping_details: { loadings: ["3700000070"], courier_service: "packeta_sk" },
    fulfillment: [{ loading_num: "3700000070", shipment_status: "sent" }], updated_at: "2026-12-09T14:30:00.000000Z" },
  // Ref 98871: BigArena says „failed_delivery“; the courier: refused, back to the sender, „delivered“ (to the sender).
  { id: 7700071, client_order_id: "98871", status: "packed", customer_telephone: "+421900000071", shipping_details: { loadings: ["2900000071"], courier_service: "hu_express_one" },
    fulfillment: [{ loading_num: "2900000071", shipment_status: "failed_delivery" }], updated_at: "2026-12-09T08:00:00.000000Z" },
  // Ref 98872: „sent“, the courier has only moved it between depots.
  { id: 7700072, client_order_id: "98872", status: "packed", customer_telephone: "+421900000072", shipping_details: { loadings: ["3700000072"], courier_service: "packeta_sk" },
    fulfillment: [{ loading_num: "3700000072", shipment_status: "sent" }], updated_at: "2026-12-09T14:30:00.000000Z" },
];

// GET /orders/{id}/track (shape from my.bigarena.net/docs; texts as the couriers wrote them on 16.12.2026).
const ev = (time, message) => ({ time, message, depot: "" });
const tracks = {
  7700070: { 0: { loading_num: "3700000070", status: { events: [
    ev("2026-12-09 14:30:50", "We are aware of your parcel and are waiting for the sender to hand it over to us. (received data)"),
    ev("2026-12-15 07:28:09", "Your parcel has arrived at the depot Oradea. We’re now preparing it for its onward journey."),
    ev("2026-12-16 05:07:38", "Packet has arrived at the final destination. (ready for pick-up)"),
    ev("2026-12-16 06:00:00", "Ready for pickup at Z-Point (133)"),
  ] } } },
  7700071: { 0: { loading_num: "2900000071", status: { events: [
    ev("2026-12-09 06:51:00", "Handed over to the courier (OFD)"),
    ev("2026-12-09 08:00:00", "Recipient refuses the package (V13)"),
    ev("2026-12-09 22:00:00", "Back to the sender (VV)"),
    ev("2026-12-11 10:00:00", "Successfully delivered (D00)"),
  ] } } },
  7700072: { 0: { loading_num: "3700000072", status: { events: [
    ev("2026-12-15 07:28:10", "Packet has been prepared to be dispatched from Depo Oradea to DEPO Trnava."),
    ev("2026-12-16 05:07:38", "Packet has been dispatched to branch DEPO Trnava. (departed)"),
  ] } } },
};
let trackDown = false;

const calls = [];
const fake = createServer((req, res) => {
  const u = new URL(req.url, "http://x");
  const json = (x, status = 200) => res.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(x));
  const tr = /^\/api\/v1\/orders\/(\d+)\/track$/.exec(u.pathname);
  if (tr) {
    calls.push({ track: tr[1] });
    if (req.headers.authorization !== `Bearer ${TOKEN}`) return json({ message: "Unauthenticated." }, 401);
    if (trackDown) return json({ message: "Too Many Attempts." }, 429);
    return tracks[tr[1]] ? json(tracks[tr[1]]) : json({ message: "No query results for model." }, 404);
  }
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
  assert.equal(statusOf("failed_delivery"), "returned", "BigArena counts a failed delivery as returned");
  assert.equal(statusOf("out_for_delivery"), "in_transit", "out for delivery is not delivered");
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
  const failed = baState(baOrders[8]).state;
  assert.equal(failed.status, "returned");
  assert.equal(failed.final, false, "a failed delivery can still change");
  assert.match(failed.text, /Неуспешна доставка/);
  assert.equal(baState(baOrders[2]).canceled, true);
});

test("BigArena: the courier's own events", () => {
  assert.deepEqual(trackEvents(tracks[7700072]).map((e) => e.at), ["2026-12-15T07:28:10.000Z", "2026-12-16T05:07:38.000Z"], "times without a zone are UTC");
  const office = trackState(tracks[7700070], "packeta_sk");
  assert.equal(office.status, "at_office");
  assert.equal(office.officeAt, "2026-12-16T05:07:38.000Z", "since it first arrived at the point");
  assert.ok(office.text.includes(TRACK_MARK));
  assert.equal(office.final, false);
  const back = trackState(tracks[7700071]);
  assert.equal(back.status, "returned", "„delivered“ after a refusal is the parcel reaching the sender");
  assert.equal(back.final, true);
  assert.equal(trackState(tracks[7700072]), null, "depot to depot says nothing new");
  const one = (...texts) => trackState({ 0: { status: { events: texts.map((t, i) => ev(`2026-12-1${i} 10:00:00`, t)) } } })?.status ?? null;
  assert.equal(one("Item prepared for pick-up at the post office. (PVI)", "Final delivery. (VR)", "The parcel is with you. Thank you, and we look forward to next time."), "delivered");
  assert.equal(one("Returned to depot (6)", "Handing over the packet to the courier (4)", "Shipment not delivered (138)"), null, "a failed attempt is no news");
  assert.equal(one("Shipment not delivered (138)", "Return (161)"), "returned");
  assert.equal(one("The parcel could not be delivered, so we will return it to the sender."), "returned");
  assert.equal(one("Returned to the sender. (VRP)"), "returned");
  assert.equal(one("Your parcel will be delivered tomorrow"), null);
  assert.equal(one("Packet has been delivered to the pick-up point"), "at_office");
  assert.equal(one("Ready for pickup at Z-Point (133)", "Packet has been delivered"), "delivered");
  assert.equal(trackState([]), null);
  // BigArena's „sent“ does not take back what the courier said, unless the courier is read again.
  const sent = baState(baOrders[9]).state;
  assert.equal(mergeState(sent, office, true, {}), office);
  assert.equal(mergeState(sent, null, false, { status: "at_office", text: office.text }), null, "kept without a fresh reading");
  assert.equal(mergeState(sent, null, true, { status: "at_office", text: office.text }), sent);
  assert.equal(mergeState(sent, null, false, { status: "at_office", text: "Еконт: в офис" }), sent, "only what the courier's events gave is kept");
  assert.equal(mergeState(failed0(), back, true, {}), back, "a final status wins over a failed delivery");
});
const failed0 = () => baState(baOrders[8]).state;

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
  const cart = (await db.query(
    `INSERT INTO orders (shop, cb_id, order_no, ordered_at, day, cb_status, source, phone, total, total_eur)
     VALUES ('sk', -1000000077, 'И77', now() - interval '3 days', (now() - interval '3 days')::date, 'abandoned', 'abandoned', '0900000077', 27.9, 27.9) RETURNING id`,
  )).rows[0].id;
  const atPoint = (await ins("98870", "0900000070", 25.9)).rows[0].id;
  const refused = (await ins("98871", "0900000071", 25.9)).rows[0].id;
  const moving = (await ins("98872", "0900000072", 25.9)).rows[0].id;
  assert.equal((await db.query("SELECT stage FROM orders WHERE id = $1", [cart])).rows[0].stage, "abandoned");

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
  assert.deepEqual(
    { orders: r.orders, matched: r.matched, numbered: r.numbered, changed: r.changed, unmatched: r.unmatched, canceled: r.canceled, waiting: r.waiting, revived: r.revived, tracked: r.tracked, byTrack: r.byTrack },
    { orders: 10, matched: 9, numbered: 7, changed: 6, unmatched: 1, canceled: 1, waiting: 1, revived: 1, tracked: 3, byTrack: 2 },
  );
  assert.equal(r.trackError, null);
  assert.deepEqual(r.unknown, ["teleported"], "unknown words are shown, to be mapped later");
  assert.deepEqual(calls.filter((c) => c.track).map((c) => c.track).sort(), ["7700070", "7700071", "7700072"], "only the parcels still „sent“ (or failed) a day later");
  const last = calls.filter((c) => !c.track).at(-1);
  assert.equal(last.show_fulfillment, "1");
  assert.ok(last["filters[date_from]"] && last["filters[date_to]"]);

  const o = (await db.query("SELECT tracking_no, courier, tracking_source, stage, parcel_status FROM orders WHERE id = $1", [delivered])).rows[0];
  assert.deepEqual(o, { tracking_no: "Z123456789", courier: "packetadoor", tracking_source: "bigarena", stage: "delivered", parcel_status: "delivered" });
  const lb = (await db.query("SELECT tracking_no, parcel_status, sent_at FROM orders WHERE id = $1", [label])).rows[0];
  assert.deepEqual(lb, { tracking_no: "2156615860", parcel_status: "prepared", sent_at: null }, "a label in the warehouse is not „sent“");
  assert.ok((await db.query("SELECT sent_at FROM orders WHERE id = $1", [delivered])).rows[0].sent_at, "a delivered one has its sent date");
  const c = (await db.query("SELECT stage, cb_status, tracking_no, parcel_status, delivered_at FROM orders WHERE id = $1", [cart])).rows[0];
  assert.deepEqual({ ...c, delivered_at: c.delivered_at?.toISOString() }, { stage: "delivered", cb_status: "pending", tracking_no: "1534571060", parcel_status: "delivered", delivered_at: "2026-12-14T07:55:07.000Z" }, "the cart sent through BigArena is a delivered order");
  assert.equal((await db.query("SELECT count(*)::int AS n FROM order_events WHERE order_id = $1 AND text LIKE 'Изоставената количка е пратена през BigArena%'", [cart])).rows[0].n, 1);
  const p = (await db.query("SELECT stage, office_since, parcel_text, parcel_final FROM orders WHERE id = $1", [atPoint])).rows[0];
  assert.equal(p.stage, "at_office", "the courier says it waits in a Z-Point");
  assert.equal(p.office_since?.toISOString(), "2026-12-16T05:07:38.000Z");
  assert.ok(p.parcel_text.includes("Ready for pickup at Z-Point"));
  assert.equal(p.parcel_final, false);
  const rf = (await db.query("SELECT stage, parcel_status, parcel_final FROM orders WHERE id = $1", [refused])).rows[0];
  assert.deepEqual(rf, { stage: "returned", parcel_status: "returned", parcel_final: true });
  assert.equal((await db.query("SELECT stage FROM orders WHERE id = $1", [moving])).rows[0].stage, "shipped");

  // Next run, the courier's tracking does not answer: BigArena's „sent“ does not take the Z-Point back.
  trackDown = true;
  const again = (await api("/api/bigarena/run", {})).data.result;
  assert.match(again.trackError || "", /Too Many|429/);
  assert.equal(again.tracked, 0);
  assert.equal((await db.query("SELECT stage, office_since FROM orders WHERE id = $1", [atPoint])).rows[0].office_since?.toISOString(), "2026-12-16T05:07:38.000Z");
  assert.equal((await db.query("SELECT stage FROM orders WHERE id = $1", [atPoint])).rows[0].stage, "at_office");
  assert.equal((await db.query("SELECT stage FROM orders WHERE id = $1", [moving])).rows[0].stage, "shipped");
  assert.equal((await api("/api/bigarena")).data.ok, true, "a tracking hiccup is not a broken connection");
  trackDown = false;

  const w = (await db.query("SELECT tracking_no, stage FROM orders WHERE id = $1", [waiting])).rows[0];
  assert.deepEqual(w, { tracking_no: null, stage: "new" });
  assert.ok((await api("/api/bigarena")).data.last.at);

  const off = await api("/api/bigarena/remove", { shop: "sk" });
  assert.equal(off.status, 200);
  assert.equal(off.data.configured, false);
  await db.end();
});
