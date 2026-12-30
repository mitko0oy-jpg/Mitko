// BigArena с два профила (от 30.12.2026: старият – склад Пловдив, новият – склад Словакия): новият токен на магазин
// не изтрива стария, докато пътуват старите пратки; поръчките за HU/SI/CZ/HR, пуснати в новия профил през магазина
// „vcelijed“, се връзват с поръчката в техния магазин (номер + телефон).
import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const PORT = 11350 + Math.floor(Math.random() * 200);
const FAKE_PORT = PORT + 400;
const B = `http://localhost:${PORT}`;
const T = {
  oldHu: "100|old-profile-hu-token-aaaa1111",
  newHu: "200|new-profile-hu-token-bbbb2222",
  newVc: "201|new-profile-vcelijed-token-cccc3333",
  newSk: "202|new-profile-sk-skwh-token-dddd4444",
  other: "203|new-profile-hu-token-again-eeee5555",
};

const ba = (id, ref, phone, status, number, parcel, courier = "gls_hu") => ({
  id, client_order_id: ref, api_order_id: ref, customer_telephone: phone, status, original_order_payment_amount: "30.0000",
  shipping_details: { loadings: number ? [number] : [], courier_service: courier, tracking_url: number ? `https://my.bigarena.net/tracking/order/${number}` : null },
  fulfillment: number ? [{ loading_num: number, shipment_status: parcel }] : [], updated_at: new Date().toISOString(),
});
const lists = {
  [T.oldHu]: [
    ba(1, "1480", "+36301111480", "packed", "OLD1480", "sent", "hu_express_one"), // пътува от Пловдив, няма я в новия
    ba(2, "1481", "+36301111481", "canceled", "OLD1481", "not-sent", "hu_express_one"), // етикет в Пловдив, отказана там
    ba(3, "1483", "+36301111483", "canceled", null, null),
    ba(4, "1486", "+36301111486", "packed", "OLD1486", "sent", "hu_express_one"), // тръгнала и от двата склада
    ba(5, "1487", "+36301111487", "out_of_stock", null, null),
  ],
  [T.newVc]: [
    ba(11, "1481", "+36301111481", "packed", "GLS1481", "not-sent"),
    ba(12, "1483", "+36301111483", "packed", "GLS1483", "not-sent"),
    ba(13, "1486", "+36301111486", "packed", "GLS1486", "not-sent"),
    ba(14, "200", "+36301110200", "packed", "GLS200", "not-sent"), // № 200 има и във Vcelijed, но е друг човек
    ba(15, "98974", "+421900098974", "packed", "SK98974", "not-sent", "gls_sk"),
    ba(16, "777", "+36301110777", "packed", "GLS777", "not-sent"), // няма такава в OrderDesk, а Vcelijed има № 777
  ],
  [T.newSk]: [ba(21, "98977", "+421900098977", "packed", "SK98977", "not-sent", "gls_sk")],
  [T.newHu]: [ba(31, "1487", "+36301111487", "packed", "GLS1487", "not-sent")],
  [T.other]: [],
};
const dead = new Set();
const fake = createServer((req, res) => {
  const u = new URL(req.url, "http://x");
  const json = (x, status = 200) => res.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(x));
  const token = String(req.headers.authorization || "").replace("Bearer ", "");
  if (!lists[token] || dead.has(token)) return json({ message: "Unauthenticated." }, 401);
  if (u.pathname === "/api/v1/orders") return json({ data: Number(u.searchParams.get("page") || 1) === 1 ? lists[token] : [], meta: { current_page: 1, last_page: 1 } });
  json({ message: "No query results for model." }, 404);
});

let server, db;
let dbUrl = "";
let cookie = "";
async function api(p, body) {
  const r = await fetch(B + p, { method: body ? "POST" : "GET", headers: { ...(body ? { "content-type": "application/json" } : {}), cookie }, body: body ? JSON.stringify(body) : undefined });
  const set = r.headers.get("set-cookie");
  if (set) cookie = set.split(";")[0];
  return { status: r.status, data: await r.json().catch(() => null) };
}
const save = async (shop, token) => {
  const r = await api("/api/bigarena/token", { shop, token });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  return r.data.shops.find((s) => s.shop === shop).token;
};
const tokenOf = async (shop) => (await api("/api/bigarena")).data.shops.find((s) => s.shop === shop).token;
let cb = 5000;
const order = async (shop, no, phone, tracked = null) =>
  (await db.query(
    `INSERT INTO orders (shop, cb_id, order_no, ordered_at, day, cb_status, phone, total, total_eur, tracking_no, tracking_source, courier, parcel_status, parcel_text)
     VALUES ($1, $2, $3, now() - interval '2 days', (now() - interval '2 days')::date, 'pending', $4, 30, 30, $5::text,
             CASE WHEN $5::text IS NULL THEN NULL ELSE 'bigarena' END, CASE WHEN $5::text IS NULL THEN NULL ELSE 'huexpressone' END,
             CASE WHEN $5::text IS NULL THEN NULL ELSE 'prepared' END, CASE WHEN $5::text IS NULL THEN NULL ELSE 'BigArena: Подготвена в склада' END) RETURNING id`,
    [shop, cb++, no, phone, tracked],
  )).rows[0].id;
const row = async (id) => (await db.query("SELECT tracking_no, courier, parcel_status, tracking_url FROM orders WHERE id = $1", [id])).rows[0];

test.before(async () => {
  await new Promise((ok) => fake.listen(FAKE_PORT, ok));
  server = spawn(process.execPath, ["scripts/dev-server.mjs", String(PORT)], {
    cwd: root,
    env: {
      ...process.env, DEMO: "", PRINT_DB: "1", SETUP_CODE: "ba-setup-code-123", BIGARENA_API_URL: `http://127.0.0.1:${FAKE_PORT}`,
      CB_SITES: JSON.stringify([
        { id: "vcelijed", label: "Vcelijed SK", domain: "vcelijed.test", key: "k1" },
        { id: "sk", label: "BeeVenom SK", domain: "beevenom-sk.test", key: "k2" },
        { id: "hu", label: "BeeVenom HU", domain: "beevenom-hu.test", key: "k3" },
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
  assert.equal((await api("/api/auth/setup", { email: "m@example.com", name: "Митко", password: "a-long-password", code: "ba-setup-code-123" })).status, 200);
  await api("/api/settings");
  const pg = (await import("pg")).default;
  db = new pg.Client({ connectionString: dbUrl });
  await db.connect();
});
test.after(async () => {
  await db?.end();
  server?.kill();
  fake.close();
});

test("a new token keeps the shop's old one", async () => {
  assert.equal((await save("hu", T.oldHu)).old, null);
  const both = await save("hu", T.newHu);
  assert.equal(both.last4, "2222");
  assert.equal(both.old.last4, "1111");
});

test("a corrected new token replaces only the new one", async () => {
  const t = await save("hu", T.other);
  assert.equal(t.last4, "5555");
  assert.equal(t.old.last4, "1111", "the old profile is still the old one");
});

test("the same token again does not become its own old one", async () => {
  await save("sk", T.newSk);
  assert.equal((await save("sk", T.newSk)).old, null);
});

test("pasting the old token back leaves one token", async () => {
  assert.deepEqual([(await save("hu", T.oldHu)).last4, (await tokenOf("hu")).old], ["1111", null]);
  await save("hu", T.newHu);
});

test("removing the new token brings the old one back", async () => {
  await api("/api/bigarena/remove", { shop: "hu" });
  const t = await tokenOf("hu");
  assert.equal(t.last4, "1111");
  assert.equal(t.old, null);
  await save("hu", T.newHu);
});

test("both profiles are read and the orders sent through „vcelijed“ find their own shop", async () => {
  await save("vcelijed", T.newVc);
  const id = {
    travelling: await order("hu", "1480", "06301111480", "OLD1480"),
    moved: await order("hu", "1481", "06301111481", "OLD1481"),
    canceledOnly: await order("hu", "1483", "06301111483"),
    twice: await order("hu", "1486", "06301111486", "OLD1486"),
    restocked: await order("hu", "1487", "06301111487"),
    hu200: await order("hu", "200", "06301110200"),
    vc200: await order("vcelijed", "200", "0900000200"),
    vc777: await order("vcelijed", "777", "0900000777"),
    vc: await order("vcelijed", "98974", "0900098974"),
    viaSk: await order("vcelijed", "98977", "0900098977"),
  };
  const run = await api("/api/bigarena/run", {});
  assert.equal(run.status, 200, JSON.stringify(run.data));
  const got = {};
  for (const k of Object.keys(id)) got[k] = await row(id[k]);
  assert.deepEqual([got.travelling.tracking_no, got.travelling.parcel_status], ["OLD1480", "in_transit"], "a parcel from the old warehouse still gets its status");
  assert.equal(got.canceledOnly.tracking_no, "GLS1483", "cancelled in the old profile, sent from the new one");
  assert.equal(got.restocked.tracking_no, "GLS1487", "waiting in the old profile, sent from the new one");
  assert.deepEqual([got.moved.tracking_no, got.moved.courier], ["GLS1481", "glshu"], "the cancelled label gives way to the new one");
  assert.ok(got.moved.tracking_url.endsWith("GLS1481"));
  assert.deepEqual([got.twice.tracking_no, got.twice.parcel_status], ["OLD1486", "in_transit"], "a live parcel keeps its own number and status");
  assert.equal(got.hu200.tracking_no, "GLS200", "by number and phone, in the right shop");
  assert.equal(got.vc200.tracking_no, null, "the same number of another customer is left alone");
  assert.equal(got.vc777.tracking_no, null, "a Hungarian order never lands on a Slovak one by number only");
  assert.equal(got.vc.tracking_no, "SK98974");
  assert.equal(got.viaSk.tracking_no, "SK98977", "a token on another Slovak shop finds the Vcelijed order");
  const r = run.data.result;
  assert.deepEqual([r.orders, r.unmatched, r.waiting], [13, 1, 0]);
  assert.equal((await db.query("SELECT count(*)::int AS n FROM order_events WHERE order_id = $1 AND text LIKE '%OLD1481%GLS1481%'", [id.moved])).rows[0].n, 1, "the change of number is in the order's history");
});

test("a dead old token is named and does not stop the new one", async () => {
  dead.add(T.oldHu);
  lists[T.newHu].push(ba(32, "1490", "+36301111490", "packed", "GLS1490", "not-sent"));
  const late = await order("hu", "1490", "06301111490");
  await api("/api/bigarena/run", {});
  assert.equal((await row(late)).tracking_no, "GLS1490");
  assert.match((await api("/api/bigarena")).data.error, /BeeVenom HU \(стар токен\)/);
});

test("while the old token does not answer, its labels are not replaced", async () => {
  lists[T.newHu].push(ba(33, "1491", "+36301111491", "packed", "GLS1491", "not-sent"));
  const kept = await order("hu", "1491", "06301111491", "OLD1491");
  await api("/api/bigarena/run", {});
  assert.equal((await row(kept)).tracking_no, "OLD1491");
  dead.clear();
});

test("the old token is removed on its own", async () => {
  await api("/api/bigarena/remove", { shop: "hu", old: true });
  const t = await tokenOf("hu");
  assert.equal(t.last4, "2222");
  assert.equal(t.old, null);
});
