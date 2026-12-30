// Блокирани клиенти: a blocked e-mail / phone / name – the shop's new orders are refused and archived, the unfinished
// carts are hidden, nothing reaches the numbers, the call agent or the reminders. Against the local server with a fake shop.
import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createHmac } from "node:crypto";
import { createServer } from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const PORT = 9100 + Math.floor(Math.random() * 300);
const SHOP_PORT = PORT + 600;
const B = `http://localhost:${PORT}`;
const now = Math.floor(Date.now() / 1000);

const orders = [];
const hooks = [];
const puts = [];
let refusePuts = false;
const order = (id, name, phone, email, extra = {}) => ({
  id, invoiceNo: 5000 + id, created: now - 3600 + id, status: "pending", customerName: name, customerEmail: email,
  shippingAddress: { name: "", phone, city: "Praha", address: "Ulice 1" },
  items: [{ name: "BeeVenom Care Gel", quantity: 1, total: 20 }],
  subTotal: 20, shippingAmount: 4.5, total: 24.5, shippingName: "Адрес", ...extra,
});
const shop = createServer((req, res) => {
  const u = new URL(req.url, "http://x");
  const read = (fn) => { let b = ""; req.on("data", (c) => (b += c)).on("end", () => fn(JSON.parse(b || "{}"))); };
  if (u.pathname === "/api/site/orders") {
    const skip = Number(u.searchParams.get("skip")) || 0;
    const min = Number(u.searchParams.get("created_at_min")), max = Number(u.searchParams.get("created_at_max"));
    const all = orders.filter((o) => o.created >= min && o.created <= max);
    return res.end(JSON.stringify({ totalCount: all.length, limit: 50, skip, items: all.slice(skip, skip + 50) }));
  }
  if (u.pathname === "/api/site/products") return res.end(JSON.stringify({ totalCount: 0, limit: 50, skip: 0, items: [] }));
  if (u.pathname === "/api/site/webhooks") return read((b) => (hooks.push(b), res.end(JSON.stringify({ id: "rh", ...b }))));
  const m = /^\/api\/site\/orders\/(\d+)$/.exec(u.pathname);
  if (m && req.method === "PUT")
    return read((b) => {
      puts.push({ id: Number(m[1]), body: b });
      if (refusePuts) return res.writeHead(500).end('{"message":"down"}');
      const o = orders.find((x) => x.id === Number(m[1]));
      Object.assign(o, { status: String(b.status).toLowerCase() });
      res.end(JSON.stringify(o));
    });
  res.writeHead(404).end("{}");
});

let server, dbUrl = "", cookie = "", db;
async function api(p, body) {
  const r = await fetch(B + p, { method: body ? "POST" : "GET", headers: { ...(body ? { "content-type": "application/json" } : {}), cookie }, body: body ? JSON.stringify(body) : undefined });
  const set = r.headers.get("set-cookie");
  if (set) cookie = set.split(";")[0];
  return { status: r.status, data: await r.json().catch(() => null) };
}
const collect = (body) => fetch(`${B}/api/collect`, { method: "POST", headers: { "Content-Type": "text/plain", Origin: `http://127.0.0.1:${SHOP_PORT}` }, body: JSON.stringify(body) });
const byNo = async (no) => {
  const l = (await api(`/api/orders?q=${encodeURIComponent(no)}&tab=`)).data.orders.find((o) => o.order_no === String(no));
  return l ? (await api(`/api/orders/${l.id}`)).data : null;
};
const sync = () => api("/api/settings/sync", {});
const lead = async (sid) => (await db.query("SELECT * FROM leads WHERE sid = $1", [sid])).rows[0];
const month = () => {
  const d = (n) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
  return `from=${d(-3)}&to=${d(1)}`;
};

test.before(async () => {
  await new Promise((ok) => shop.listen(SHOP_PORT, ok));
  server = spawn(process.execPath, ["scripts/dev-server.mjs", String(PORT)], {
    cwd: root,
    env: { ...process.env, DEMO: "", SETUP_CODE: "test-setup-code-123", PRINT_DB: "1", REMINDER_HOURS: "0-24", AGENT_TOKEN: "agent-token-agent-token-agent-token-0000",
      CB_SITES: JSON.stringify([{ id: "cz", label: "BeeVenom CZ", domain: `127.0.0.1:${SHOP_PORT}`, key: "test-key" }]) },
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
  assert.equal((await api("/api/auth/setup", { email: "m@example.com", name: "Митко", password: "a-long-password", code: "test-setup-code-123" })).status, 200);
  const pg = (await import("pg")).default;
  db = new pg.Client({ connectionString: dbUrl });
  await db.connect();
});
test.after(async () => {
  await db?.end();
  server?.kill();
  shop.close();
});

test("a blocked e-mail and name: the open and the earlier refused orders leave the list and the numbers; other customers stay", async () => {
  orders.push(order(1, "robo test", "+15550100123", "robot@example.org"));
  orders.push(order(2, "Jana Nováková", "+420777111222", "jana@example.cz"));
  orders.push(order(3, "Robo  Test", "+420700000222", "other@example.cz")); // the same name, another e-mail
  orders.push(order(4, "robo test", "+385900000333", "robot@example.org", { paid: true })); // paid: a person decides
  assert.equal((await sync()).status, 200);
  const first = await byNo(5001);
  // One of them is refused by hand before the block.
  await db.query("UPDATE orders SET dup_state = NULL");
  assert.equal((await api(`/api/orders/${first.id}/cancel-order`, {})).data.stage, "canceled");
  const canceled = async () => (await api(`/api/stats/dashboard?${month()}`)).data.lines.canceled.n;
  const before = await canceled();
  assert.ok(before >= 1);

  assert.deepEqual((await api("/api/blocked")).data.list, []);
  const add = await api("/api/blocked", { items: [{ kind: "email", value: " ROBOT@example.org " }, { kind: "name", value: "Robo Test" }] });
  assert.equal(add.status, 200, JSON.stringify(add.data));
  assert.deepEqual(add.data.list.map((x) => [x.kind, x.value]).sort(), [["email", "robot@example.org"], ["name", "robo test"]]);
  assert.equal(add.data.list[0].by, "Митко");

  const o1 = await byNo(5001), o2 = await byNo(5002), o3 = await byNo(5003), o4 = await byNo(5004);
  assert.ok(o1.archived_at, "refused before: goes to the archive");
  assert.equal(o3.stage, "canceled");
  assert.ok(o3.archived_at);
  assert.match(o3.cancel_reason, /Блокиран клиент/);
  assert.equal(o2.stage, "new");
  assert.equal(o2.archived_at, null);
  assert.equal(o4.stage, "new", "a paid order waits for a person");
  assert.equal(await canceled(), before - 1, "not in the refused ones either");
  assert.ok(!(await api("/api/klienti?q=robo")).data.customers.some((c) => /50100123$/.test(c.phone)), "not in Клиенти");
  assert.ok(puts.some((p) => p.id === 3 && p.body.status === "CANCELED"), "refused in the shop too");
});

test("a new order by webhook is refused at once – before the duplicates, the call agent and the waybill", async () => {
  assert.equal((await api("/api/settings/hooks", {})).data.result.cz, "ok");
  const send = (o) => {
    const raw = JSON.stringify(o);
    return fetch(`${B}/api/hooks/cb/cz`, { method: "POST", body: raw, headers: { "content-type": "application/json", "x-webhook-topic": "order_created", "x-webhook-signature": createHmac("sha512", hooks[0].secret).update(raw).digest("hex") } });
  };
  orders.push(order(10, "robo test", "+420700000111", "robot@example.org"));
  orders.push(order(11, "Petr Svoboda", "+420777333444", "petr@example.cz"));
  assert.equal((await send(orders.at(-2))).status, 200);
  assert.equal((await send(orders.at(-1))).status, 200);
  const o = await byNo(5010);
  assert.equal(o.stage, "canceled");
  assert.ok(o.archived_at);
  assert.ok(o.events.some((e) => /Блокиран клиент/.test(e.text) && /robot@example\.org/.test(e.text)), JSON.stringify(o.events));
  assert.ok(!o.events.some((e) => e.kind === "duplicate"));
  assert.equal((await byNo(5011)).stage, "new");
  const call = await fetch(`${B}/api/agent/orders?shops=cz&since=${new Date(Date.now() - 86400000).toISOString()}`, { headers: { authorization: "Bearer agent-token-agent-token-agent-token-0000" } }).then((r) => r.json());
  assert.ok(!call.orders.some((x) => x.orderNo === "5010"));
  // The archive keeps it and the sync does not bring it back.
  await sync();
  assert.equal((await byNo(5010)).stage, "canceled");
  assert.ok(!(await api("/api/orders?tab=active")).data.orders.some((x) => x.order_no === "5010"));
});

test("the shop was down when the order was refused: it gets „отказана“ later, though the order is in the archive", async () => {
  refusePuts = true;
  orders.push(order(12, "robo test", "+420700000111", "robot@example.org"));
  await sync();
  assert.equal((await byNo(5012)).stage, "canceled");
  refusePuts = false;
  puts.length = 0;
  await db.query("UPDATE orders SET cb_push_due = now() WHERE order_no = '5012' AND cb_push_due IS NOT NULL");
  await sync();
  assert.deepEqual(puts.filter((p) => p.id === 12).map((p) => p.body.status), ["CANCELED"]);
});

test("an unfinished cart of a blocked customer is hidden while it is typed: no row in Поръчки, not in the bell; others are kept", async () => {
  await collect({ sid: "blocked0001", name: "robo", phone: "+420700000111", cart: ["Gel · 1 · 23,90 €"], total: "28,80 €" });
  assert.equal((await lead("blocked0001")).status, "open", "not known yet");
  await collect({ sid: "blocked0001", email: "robot@example.org", phone: "+420700000111" });
  assert.equal((await lead("blocked0001")).status, "dismissed");
  await collect({ sid: "normal00001", name: "Eva Malá", phone: "+420777999888", cart: ["Gel · 1 · 23,90 €"], total: "28,80 €" });
  await db.query("UPDATE leads SET last_at = now() - interval '25 minutes', first_at = now() - interval '30 minutes'");
  await sync();
  const rows = (await api("/api/orders?tab=&stage=abandoned")).data.orders.map((o) => o.customer_name);
  assert.deepEqual(rows, ["Eva Malá"]);
  assert.ok(!(await api("/api/leads?tab=open")).data.leads.some((l) => l.email === "robot@example.org"));
});

test("„Блокирай клиента“ from an order: phone and e-mail by default, the name only when chosen; that cart is refused and archived", async () => {
  const eva = (await api("/api/orders?tab=&stage=abandoned")).data.orders[0];
  const info = (await api(`/api/blocked?order=${eva.id}`)).data;
  assert.deepEqual(info.order, { id: eva.id, name: "Eva Malá", phone: "+420777999888", email: "" });
  assert.deepEqual(info.matched, []);
  assert.equal((await api("/api/blocked", { order: eva.id, kinds: [] })).status, 400);
  const r = await api("/api/blocked", { order: eva.id, kinds: ["phone"] });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.equal(r.data.refused, 1);
  const o = (await api(`/api/orders/${eva.id}`)).data;
  assert.equal(o.stage, "canceled");
  assert.ok(o.archived_at);
  assert.equal(o.blocked, true);
  assert.equal((await lead("normal00001")).status, "dismissed");
  // Written differently, still the same phone.
  orders.push(order(20, "Eva M.", "777 999 888", "eva@example.cz"));
  await sync();
  assert.equal((await byNo(5020)).stage, "canceled");
});

test("„Махни отказа“ brings one order back for good; unblocking lets the next ones through", async () => {
  const o = await byNo(5020);
  const back = (await api(`/api/orders/${o.id}/uncancel-order`, {})).data;
  assert.equal(back.stage, "new");
  assert.equal(back.archived_at, null, "back from the archive too");
  await sync();
  assert.equal((await byNo(5020)).stage, "new", "not refused again");
  const p = (await api("/api/blocked")).data.list.find((x) => x.kind === "phone");
  const left = await api("/api/blocked/remove", { kind: "phone", value: p.value });
  assert.ok(!left.data.list.some((x) => x.kind === "phone"));
  orders.push(order(21, "Eva M.", "777 999 888", "eva2@example.cz"));
  await sync();
  assert.notEqual((await byNo(5021)).stage, "canceled");
});

test("only real values are taken; a name needs two words; signed-out people see nothing", async () => {
  for (const x of [{ kind: "email", value: "abc" }, { kind: "email", value: "123@no.email" }, { kind: "phone", value: "12345" }, { kind: "name", value: "Иван" }, { kind: "city", value: "Praha" }])
    assert.equal((await api("/api/blocked", { items: [x] })).status, 400, JSON.stringify(x));
  const keep = cookie;
  cookie = "";
  assert.equal((await api("/api/blocked")).status, 401);
  assert.equal((await api("/api/blocked", { items: [{ kind: "name", value: "robo test" }] })).status, 401);
  cookie = keep;
});
