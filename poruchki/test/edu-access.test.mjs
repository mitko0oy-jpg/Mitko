// Local PostgreSQL with the real migrations. All courier and shop calls are synthetic.
import test, { after, afterEach, before, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { NetlifyDB } from "@netlify/database-dev";
import { closeDatabase, q } from "../netlify/lib/db.mts";
import { setCbFetch } from "../netlify/lib/cb.mts";
import { setCourierFetch } from "../netlify/lib/couriers.mts";
import { withCompany } from "../netlify/lib/tenant.mts";
import { eduCheck, eduTick, runEduAccess } from "../netlify/lib/edu-access.mts";
import { confirmEduSheet, listEduSheets, openEduSheet, prepareEduSheets } from "../netlify/lib/edu-sheets.mts";

const originalFetch = globalThis.fetch;
const group = { id: 33, name: "Литературата оживява · 27 теми" };
const product = { productId: 76, sku: "EDU-LIT27-COD", name: group.name + " с наложен платеж", quantity: 1, total: 39.9, shippingRequired: true };
const run = (company = 1) => withCompany(company, () => runEduAccess(Date.now() + 60000));
const done = async () => (await q("SELECT order_id FROM order_events WHERE kind='edu_access' AND info->>'done'='true'")).length;
let db, seq = 0, order, member, parcels, shipments, statuses, groups, writes, reads, unexpected, ignoreWrite;
let creations, createFailure, searchFailure;

before(async () => {
  db = new NetlifyDB({ logger: () => {} });
  process.env.NETLIFY_DB_URL = await db.start();
  process.env.SECRET_KEY = "a long test-only string used for a local worker";
  process.env.CB_SITES = JSON.stringify([{ id: "edubelbg", label: "EduBel", key: "test", domain: "edubel.bg" }]);
  for (const k of ["SPEEDY_USER", "SPEEDY_PASS", "ECONT_USER", "ECONT_PASS"]) process.env[k] = "test";
  globalThis.Netlify = { env: { get: (k) => process.env[k] } };
  await db.applyMigrations("netlify/database/migrations");
  await q("INSERT INTO companies (id, name) VALUES (2,'Друга') ON CONFLICT DO NOTHING");
  await q(`INSERT INTO users (id,email,password_hash,role,company_id,shops) VALUES
    (11,'pack@example.test','unused','staff',1,NULL),
    (12,'partner@example.test','unused','partner',1,ARRAY['edubelbg']),
    (13,'other@example.test','unused','admin',2,NULL)`);
  await q(`INSERT INTO shops (id, label, domain, region, currency, company_id) VALUES
    ('edubelbg','EduBel','edubel.bg','bg','EUR',1), ('else','Друг','else.test','bg','EUR',1), ('foreign','Друг','foreign.test','bg','EUR',2)`);
  setCbFetch(async (url, init) => {
    const u = new URL(url);
    const path = u.pathname.replace(/^\/api\/site/, "");
    const method = init.method;
    if (u.hostname === "edubel.bg" && method === "GET") {
      reads.push(path);
      if (path === "/products/76") return Response.json({ id: 76, type: "physical", variants: [{ sku: product.sku }] });
      if (path === "/members" && u.searchParams.get("groupId") === String(group.id)) return Response.json({ items: [member], totalCount: 1 });
      if (path === "/orders/" + order.id) return Response.json(order);
      if (path === "/member-groups") return Response.json(groups);
      if (path === "/members/search-by-email" && u.searchParams.get("email") === order.customerEmail) {
        if (searchFailure) return Response.json({}, { status: 503 });
        return member ? Response.json(member) : Response.json({}, { status: 404 });
      }
    }
    if (creations && u.hostname === "edubel.bg" && method === "POST" && path === "/members") {
      const { password, ...details } = JSON.parse(init.body);
      creations.push({ ...details, password });
      if (createFailure) return Response.json({ message: password }, { status: 502 });
      member = { ...details, id: order.id + 8 };
      return Response.json(member, { status: 201 });
    }
    if (u.hostname === "edubel.bg" && method === "PUT" && path === "/members/" + member?.id) {
      const body = JSON.parse(init.body);
      writes.push(body);
      if (!ignoreWrite) Object.assign(member, body);
      return Response.json(member);
    }
    unexpected.push(method + " " + path);
    return Response.json({}, { status: 400 });
  });
  setCourierFetch(async (url, init) => {
    const path = new URL(url).pathname;
    const b = JSON.parse(init.body);
    const number = order.fulfillment.trackingNo;
    if (path.endsWith("/track") && String(b.parcels?.[0]?.id) === number) return Response.json({ parcels });
    if (path.endsWith("/shipment/info") && String(b.shipmentIds?.[0]) === number) return Response.json({ shipments });
    if (path.endsWith("/Shipments/ShipmentService.getShipmentStatuses.json") && String(b.shipmentNumbers?.[0]) === number)
      return Response.json({ shipmentStatuses: statuses });
    unexpected.push(path);
    return Response.json({}, { status: 400 });
  });
});
beforeEach(async () => {
  creations = null; createFailure = searchFailure = false;
  writes = []; reads = []; unexpected = []; ignoreWrite = false;
  globalThis.fetch = async () => { unexpected.push("unmocked fetch"); throw new Error("offline test"); };
  groups = [{ id: 1, name: "Members" }, group];
  await q("DELETE FROM orders");
});
afterEach(() => {
  globalThis.fetch = originalFetch;
  assert.deepEqual(unexpected, [], "no other writes, registrations or calls");
});
after(async () => {
  setCbFetch(null);
  setCourierFetch(null);
  await closeDatabase();
  await db.stop();
});

async function delivered(courier = "speedy", extra = {}, item = product) {
  const id = 10000 + ++seq;
  const number = "1051600" + id;
  const phone = "08880" + id;
  const email = "student+" + id + "@example.test";
  const name = "Тест Ученик";
  const dateTime = new Date(Date.now() - 600000).toISOString();
  member = { id: id + 5, approved: true, name, email, groups: [1, 17] };
  order = {
    id, invoiceNo: String(id), status: "SHIPPED", customerName: name, customerEmail: email,
    paymentMethod: "cod", total: 24.85, currency: "EUR", paid: false, shippingAddress: { phone },
    fulfillment: { courier, trackingNo: number }, items: [{ ...item }],
  };
  parcels = [{ parcelId: number, operations: [{ operationCode: -14, dateTime, description: "Доставена" }] }];
  shipments = [{ id: number, recipient: { phones: [{ number: phone }] },
    service: { additionalServices: { cod: { amount: 24.85, currencyCode: "EUR" } } } }];
  statuses = [{ status: { shipmentNumber: number, shortDeliveryStatus: "Доставена", shortDeliveryStatusEn: "Delivered",
    deliveryTime: dateTime, cdCollectedAmount: 24.85, cdCollectedCurrency: "EUR", receiverClient: { phones: [phone] },
    trackingEvents: [{ time: dateTime, destinationType: "client" }] } }];
  const row = {
    shop: "edubelbg", cb_id: id, order_no: String(id), cb_status: "shipped", phone, email, customer_name: name,
    items: JSON.stringify([{ name: item.name, sku: item.sku, qty: 1, total: 39.9 }]), raw: JSON.stringify(order),
    sub_total: 39.9, discount: 19.95, shipping: 4.9, total: 24.85, total_eur: 24.85, currency: "EUR",
    payment_method: "cod", tracking_source: "own", courier, tracking_no: number,
    waybill: JSON.stringify({ courier, number, cod: 24.85, currency: "EUR" }),
    parcel_status: "delivered", parcel_final: true, delivered_at: dateTime, tracked_at: new Date(), ...extra,
  };
  const keys = Object.keys(row);
  await q(`INSERT INTO orders (${keys.join(",")}, ordered_at, day)
    VALUES (${keys.map((_, i) => "$" + (i + 1)).join(",")}, now() - interval '1 day', current_date - 1)`, Object.values(row));
}

for (const courier of ["speedy", "econt"]) test(courier + ": delivered BEL50 order grants access once, preserving existing groups", async () => {
  await delivered(courier);
  if (courier === "econt") order.paid = true;
  await run();
  assert.equal(writes.length, 1);
  assert.deepEqual(writes[0].groups, [1, 17, group.id]);
  assert.equal(writes[0].email, order.customerEmail);
  assert.equal(writes[0].name, order.customerName);
  assert.ok(!("password" in writes[0]));
  assert.ok(reads.filter(p => p === "/members/search-by-email").length >= 2, "verified after the write");
  assert.equal(await done(), 1);
  await run();
  assert.equal(writes.length, 1);
  assert.equal(await done(), 1);
});

test("customer with existing access is not edited", async () => {
  await delivered();
  member.groups.push(group.id);
  await run();
  assert.deepEqual(writes, []);
  assert.equal(await done(), 1);
});

test("a successful HTTP response alone is not proof of membership", async () => {
  await delivered();
  ignoreWrite = true;
  await run();
  assert.equal(writes.length, 1);
  assert.equal(await done(), 0);
});

for (const status of ["at_office", "in_transit", "refused", "returned"]) {
  test(status + " cannot be bypassed by a manual stage or shop payment", async () => {
    await delivered("speedy", { parcel_status: status, manual_stage: "delivered", delivered_at: null, paid: true, cb_status: "completed" });
    await run();
    assert.equal(writes.length, 0);
    assert.equal(await done(), 0);
  });
}

for (const [label, change] of [
  ["another shop", { shop: "else" }],
  ["another firm's shop", { shop: "foreign" }],
  ["cancelled order", { canceled_at: new Date() }],
  ["order email changed", { email: "other@example.test" }],
  ["item removed after import", { items: "[]" }],
]) test(label, async () => {
  await delivered("speedy", change);
  await run();
  assert.equal(writes.length, 0);
  assert.equal(await done(), 0);
});

test("different company cannot activate a real shop's order", async () => {
  await delivered();
  await run(2);
  assert.equal(writes.length, 0);
  assert.equal(await done(), 0);
});

test("card variant with a similar name is excluded", async () => {
  await delivered("speedy", {}, { ...product, productId: 75, sku: "EDU-LIT27", name: group.name, shippingRequired: false });
  await run();
  assert.equal(writes.length, 0);
  assert.equal(await done(), 0);
});

for (const [label, courier, change] of [
  ["fresh scan still at an office", "speedy", () => { parcels[0].operations[0].operationCode = 134; }],
  ["parcel refused after an earlier scan", "speedy", () => { parcels[0].operations.push({ operationCode: 123, dateTime: new Date() }); }],
  ["return journey", "econt", () => { statuses[0].status.nextShipments = [{ reason: "return" }]; }],
  ["no COD collected", "econt", () => { statuses[0].status.cdCollectedAmount = 0; }],
  ["wrong recipient", "econt", () => { statuses[0].status.receiverClient.phones = ["0899999999"]; }],
  ["wrong waybill", "speedy", () => { parcels[0].parcelId = "1111111111"; }],
  ["shop now has a different buyer", "speedy", () => { order.customerEmail = "other@example.test"; member.email = order.customerEmail; }],
  ["shop now has another product", "speedy", () => { order.items = []; }],
  ["unregistered buyer", "speedy", () => { member = null; }],
  ["blocked buyer", "speedy", () => { member.approved = false; }],
  ["ambiguous group", "speedy", () => { groups.push({ ...group, id: 34 }); }],
]) test(label + " blocks automatic access", async () => {
  await delivered(courier);
  change();
  await run();
  assert.equal(writes.length, 0);
  assert.equal(await done(), 0);
});

test("admin status is read only and reports the scheduler heartbeat",async()=>{
  await delivered();
  groups.push({ id: 0, name: "Basic Members" });
  member.groups = [0,1,group.id];
  assert.ok(await withCompany(1,eduTick));
  const result=await withCompany(1,eduCheck);
  for (const k of ["connected","product","group","basic","members","speedy","econt","last","method"]) assert.ok(result[k],k);
  assert.equal(result.pending,1);
  assert.equal(result.opened,0);
  assert.ok(!JSON.stringify(result).includes(member.email));
  assert.deepEqual(writes,[]);
  assert.equal((await withCompany(2,eduCheck)).connected,false);
});

test("in transit in OrderDesk, then actually collected at Speedy, including fiscal order at full price",async()=>{
  await delivered("speedy",{parcel_status:"in_transit",parcel_final:false,delivered_at:null,tracked_at:null});
  const no=order.fulfillment.trackingNo;
  order.total=44.80;
  await q("UPDATE orders SET discount=0,total=44.8,raw=$1,waybill=jsonb_set(waybill,'{cod}','44.80')",[JSON.stringify(order)]);
  const cod=shipments[0].service.additionalServices.cod;
  cod.amount=0; cod.fiscalReceiptItems=[{amountWithVat:39.90},{amountWithVat:4.90}];
  const op=parcels[0].operations[0];
  op.operationCode=134;
  await run();
  assert.equal(writes.length,0);
  op.operationCode=-14;
  await run();
  assert.equal(writes.length,1);
  assert.equal((await q("SELECT parcel_status FROM orders WHERE tracking_no=$1",[no]))[0].parcel_status,"delivered");
  assert.equal(await withCompany(1,eduTick),false);
});

test("a missing profile is retried and simultaneous workers cannot duplicate access",async()=>{
  await delivered("econt");
  const original=member; member=null;
  await run(); await run();
  assert.equal((await q("SELECT * FROM order_events WHERE kind='edu_access' AND info->>'result'='missing'")).length,1);
  assert.equal(writes.length,0);
  member=original;
  await Promise.all([run(),run()]);
  assert.equal(writes.length,1);
  assert.equal(await done(),1);
});

for (const [label, change] of [
  ["wrong amount",()=>{shipments[0].service.additionalServices.cod.amount=0.25}],
  ["different owner of account",()=>{order.memberId=member.id+1}],
  ["card payment",()=>{order.paymentMethod="stripe"}],
  ["shop cancelled",()=>{order.status="CANCELED"}],
  ["unexpected product id",()=>{order.items[0].productId=77}],
  ["pre-order delivery timestamp",()=>{parcels[0].operations[0].dateTime=new Date(Date.now()-86400000*2).toISOString()}],
  ["bad fiscal total",()=>{shipments[0].service.additionalServices.cod.fiscalReceiptItems=[{amountWithVat:3}]}],
]) test(label+" cannot unlock",async()=>{
  await delivered(); change(); await run(); assert.equal(writes.length,0); assert.equal(await done(),0);
});

test("only the production scheduler queues a job, only an authenticated worker can activate",async()=>{
  const {default:cron,config}=await import("../netlify/functions/edu-access-cron.mts");
  const {default:worker}=await import("../netlify/functions/jobs.mts");
  const request=new Request("https://orders.example.test/scheduled");
  const context={site:{url:"https://orders.example.test"},deploy:{published:true,context:"production"}};
  const preview={...context,deploy:{context:"deploy-preview",published:false}};
  const jobs=[];
  globalThis.fetch=async (url,init)=>{ jobs.push(new Request(url,init));return new Response(null,{status:202}); };
  assert.equal(config.schedule,"*/5 * * * *");
  await cron(request,context);
  await delivered("econt",{parcel_status:"at_office",delivered_at:null,parcel_final:false});
  await cron(request,preview);
  assert.equal(jobs.length,0);
  await cron(request,context);
  assert.equal(jobs.length,1);
  assert.equal(new URL(jobs[0].url).pathname,"/api/jobs/edu-access");
  assert.equal((await worker(new Request(jobs[0].url,{method:"POST"}),context)).status,404);
  await worker(jobs[0],preview);
  assert.equal(writes.length,0);
  await worker(jobs[0],context);
  assert.equal(writes.length,1);
  assert.equal(await done(),1);
  await cron(request,context);
  assert.equal(jobs.length,1);
});

// Packing a COD order and granting the paid group are deliberately separate steps.
const basic = { id: 7, name: "Basic Members" };
const prepare = (company = 1) => withCompany(company, () => prepareEduSheets(Date.now() + 60000));
const list = () => withCompany(1, listEduSheets);
const openSheet = (id) => withCompany(1, () => openEduSheet(id, 11));
const confirm = (id, tracking) => withCompany(1, () => confirmEduSheet(id, tracking, 11));
const secret = async () => (await q("SELECT password_sealed FROM edu_sheets"))[0]?.password_sealed;

async function packed({ courier = "speedy", existing = false, change = {}, item = product } = {}) {
  await delivered(courier, { parcel_status: "prepared", parcel_final: false, delivered_at: null, tracked_at: null, ...change }, item);
  const [row] = await q(`UPDATE orders SET waybill = waybill || jsonb_build_object('eduRecipient',true,'at',now())
    WHERE cb_id=$1 RETURNING id`, [order.id]);
  groups = [basic, group];
  creations = [];
  if (!existing) member = null;
  return Number(row.id);
}

for (const courier of ["speedy", "econt"]) test(courier + ": the sheet is ready before collection, only receipt grants the 27 topics", async () => {
  const id = await packed({ courier });
  assert.equal((await list())[0].status, "pending");
  assert.deepEqual(creations, []);
  await prepare();
  assert.equal(creations.length, 1);
  const { password, ...details } = creations[0];
  assert.ok(password.length >= 12);
  assert.deepEqual(details, { email: order.customerEmail, name: order.customerName, approved: true, groups: [basic.id] });
  assert.ok(reads.filter(p => p === "/members/search-by-email").length >= 2);
  assert.deepEqual(writes, []);
  assert.equal(await done(), 0);
  const rows = await list();
  assert.equal(rows.length, 1);
  assert.equal(Number(rows[0].id), id);
  assert.equal(rows[0].status, "new");
  assert.ok(await secret());
  await assert.rejects(confirm(id, order.fulfillment.trackingNo), "cannot mark printed before opening a sheet");
  const sheet = await openSheet(id);
  assert.equal(sheet.mode, "new");
  assert.equal(sheet.email, order.customerEmail);
  assert.equal(sheet.password, password);
  assert.equal(sheet.tracking, order.fulfillment.trackingNo);
  for (const data of [rows, ...await Promise.all(["orders","order_events","edu_sheets","job_log"].map(t => q("SELECT * FROM " + t)))])
    assert.ok(!JSON.stringify(data).includes(password), "no plaintext password in lists, orders or logs");
  await assert.rejects(confirm(id, "9999999999"));
  assert.equal((await openSheet(id)).password, password, "closing without confirming must allow reprinting");
  await confirm(id, sheet.tracking);
  assert.ok(!await secret());
  assert.equal((await list())[0].status, "printed");
  const copy = await openSheet(id);
  assert.equal(copy.mode, "existing");
  assert.ok(!copy.password);
  assert.deepEqual(member.groups, [basic.id]);
  await run();
  assert.equal(creations.length, 1);
  assert.equal(writes.length, 1);
  assert.deepEqual(writes[0].groups, [basic.id, group.id]);
  assert.ok(!("password" in writes[0]));
  assert.equal(await done(), 1);
  await assert.rejects(openSheet(id));
});

test("existing approved profile remains unchanged and receives no new password", async () => {
  const id = await packed({ existing: true });
  const original = structuredClone(member);
  await prepare();
  assert.equal((await list())[0].status, "existing");
  const result = await openSheet(id);
  assert.equal(result.mode, "existing");
  assert.equal(result.email, member.email);
  assert.ok(!result.password && !await secret());
  assert.deepEqual(member, original);
  assert.deepEqual(creations, []);
  assert.deepEqual(writes, []);
});

test("the built-in basic group may have id zero and is kept after delivery", async () => {
  const id = await packed();
  groups = [{ ...basic, id: 0 }, group];
  assert.equal((await openSheet(id)).mode, "new");
  assert.deepEqual(creations[0].groups, [0]);
  await run();
  assert.deepEqual(writes[0].groups, [0, group.id]);
});

test("two simultaneous opens and another worker pass create just one profile", async () => {
  const id = await packed();
  const [a, b] = await Promise.all([openSheet(id), openSheet(id)]);
  await prepare();
  assert.equal(creations.length, 1);
  assert.equal(a.password, creations[0].password);
  assert.equal(b.password, a.password);
  assert.deepEqual(writes, []);
});

test("an ambiguous member POST is never blindly repeated and its response is redacted", async () => {
  const id = await packed();
  createFailure = true;
  await prepare();
  assert.equal(creations.length, 1);
  await prepare();
  const password = creations[0].password;
  await assert.rejects(openSheet(id), e => !String(e).includes(password));
  assert.equal(creations.length, 1);
  assert.ok(!await secret());
  assert.equal((await list())[0].status, "review");
  for (const data of [await list(), await q("SELECT * FROM order_events"), await q("SELECT * FROM job_log")])
    assert.ok(!JSON.stringify(data).includes(password));
});

test("expired initial password cannot be recovered or reset by a reprint", async () => {
  const id = await packed();
  await prepare();
  assert.ok(await secret());
  await q("UPDATE edu_sheets SET expires_at=now()-interval '1 minute'");
  await prepare();
  assert.ok(!await secret());
  const result = await openSheet(id);
  assert.equal(result.mode, "existing");
  assert.ok(!result.password);
  assert.equal(creations.length, 1);
  assert.deepEqual(writes, []);
});

test("the password is no longer available if the member tied to the same email changes", async () => {
  const id = await packed();
  await prepare();
  member.id++;
  await assert.rejects(openSheet(id));
  assert.equal(creations.length, 1);
  assert.deepEqual(writes, []);
});

for (const sql of ["canceled_at=now()", "parcel_status='in_transit'", "parcel_status='returned'"])
  test("release of credentials stops after " + sql, async () => {
    const id = await packed();
    await prepare();
    await q("UPDATE orders SET " + sql);
    await assert.rejects(openSheet(id));
    await prepare();
    assert.ok(!await secret());
    assert.equal(creations.length, 1);
    assert.deepEqual(writes, []);
  });

test("the scheduler purges the last cancelled order even with no worker due", async () => {
  const { default: cron } = await import("../netlify/functions/edu-access-cron.mts");
  await packed();
  await prepare();
  assert.ok(await secret());
  await q("UPDATE orders SET canceled_at=now()");
  const context = { site: { url: "https://orders.example.test" }, deploy: { published: true, context: "production" } };
  await cron(new Request("https://orders.example.test/scheduled"), context);
  assert.ok(!await secret());
});

for (const [label, change] of [
  ["missing recipient check", () => q("UPDATE orders SET waybill=waybill-'eduRecipient'")],
  ["foreign label", () => q("UPDATE orders SET tracking_source='cb'")],
  ["non-COD order", () => q("UPDATE orders SET payment_method='stripe'")],
  ["paid order", () => q("UPDATE orders SET paid=true")],
  ["unavailable membership search", () => { searchFailure = true; }],
  ["duplicate base group", () => { groups.push({ ...basic, id: 19 }); }],
  ["known but missing profile", () => { order.memberId = 987; }],
  ["unapproved profile", () => { member = { name: order.customerName, email: order.customerEmail, approved: false, id: 989, groups: [basic.id] }; }],
  ["different buyer in store", () => { order.customerEmail = "different@example.test"; }],
  ["digital pack in store", () => { order.items[0].sku = "EDU-LIT27"; }],
]) test(label + " prevents sheet creation", async () => {
  const id = await packed();
  await change();
  await prepare();
  await assert.rejects(openSheet(id));
  assert.deepEqual(creations, []);
  assert.deepEqual(writes, []);
  assert.ok(!await secret());
});

test("only an authenticated in-company packing session on production may request the credential", async () => {
  const { default: api } = await import("../netlify/functions/waybills.mts");
  const { createSession } = await import("../netlify/lib/auth.mts");
  const orderId = await packed();
  const base = "https://orders.example.test/api/waybills/";
  const session = async user => (await createSession(new Request(base), user)).split(";")[0];
  const staff = await session(11), partner = await session(12), foreign = await session(13);
  function request(cookie, action = "edu-sheet", payload = { orderId }, published = true) {
    return api(new Request(base + action, {
      method: payload ? "POST" : "GET",
      headers: { cookie, "content-type": "application/json" },
      body: payload ? JSON.stringify(payload) : undefined,
    }), { deploy: { published, context: published ? "production" : "deploy-preview" } });
  }
  await prepare(2);
  for (const cookie of ["", partner, foreign]) assert.ok([401,403,404].includes((await request(cookie)).status));
  assert.ok(!(await request(staff, "edu-sheet", { orderId }, false)).ok);
  assert.ok(!(await request(staff, "edu-sheet", null)).ok);
  assert.deepEqual(creations, []);
  const res = await request(staff);
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("cache-control"), "no-store");
  const sheet = await res.json();
  assert.equal(sheet.password, creations[0].password);
  const queue = await (await request(staff, "edu-sheets", null)).json();
  assert.equal(queue.sheets[0].status, "new");
  assert.ok(!JSON.stringify(queue).includes(sheet.password));
  assert.ok(!(await request(foreign, "edu-printed", { orderId, tracking: sheet.tracking })).ok);
  assert.ok(await secret());
  assert.ok((await request(staff, "edu-printed", { orderId, tracking: sheet.tracking })).ok);
  assert.ok(!await secret());
});

for (const mode of ["scheduled", "waitUntil", "other recipient"]) test("waybill → profile preparation: " + mode, async () => {
  const redirected = mode === "other recipient";
  const context = { site: { url: "https://orders.example.test" }, deploy: { published: true, context: "production" } };
  const { createFor, setWaybillFetch } = await import("../netlify/lib/waybills.mts");
  const { default: cron } = await import("../netlify/functions/edu-access-cron.mts");
  const { default: worker } = await import("../netlify/functions/jobs.mts");
  const id = await packed();
  await q("UPDATE orders SET waybill=NULL, tracking_no=NULL, tracking_source=NULL, parcel_status=NULL");
  const number = order.fulfillment.trackingNo;
  parcels[0].operations[0].operationCode = 134; // Still in the courier's office.
  process.env.SHIPPING_DEFAULTS = JSON.stringify({ speedy: { clientId: 1234 } });
  setWaybillFetch(async url => {
    if (new URL(url).pathname.endsWith("/shipment")) return Response.json({ id: number });
    throw new Error("unexpected courier call");
  });
  const draft = { type: "office", officeId: "414", ...(redirected ? { phone: "0899999988" } : {}) };
  try {
    let made;
    if (mode === "scheduled") {
      made = await withCompany(1, () => createFor(id, draft, 11));
      assert.equal(creations.length, 0);
    } else {
      const { default: api } = await import("../netlify/functions/waybills.mts");
      const { createSession } = await import("../netlify/lib/auth.mts");
      const url = context.site.url + "/api/waybills/create";
      const cookie = (await createSession(new Request(url), 11)).split(";")[0];
      const tasks = [];
      const result = await api(new Request(url, { method: "POST", headers: { cookie, "content-type": "application/json" },
        body: JSON.stringify({ orderId: id, draft }) }), { ...context, waitUntil: p => tasks.push(p) });
      assert.equal(result.status, 200);
      made = await result.json();
      assert.equal(tasks.length, redirected ? 0 : 1);
      await Promise.all(tasks);
      assert.equal(creations.length, redirected ? 0 : 1);
    }
    assert.equal(made.number, number);
    assert.equal(!!made.eduSheet, !redirected);
    assert.ok(!JSON.stringify(made).includes("password"));
  } finally {
    setWaybillFetch(null);
    delete process.env.SHIPPING_DEFAULTS;
  }
  const jobs = [];
  globalThis.fetch = async (url, init) => { jobs.push(new Request(url, init)); return new Response(null, { status: 202 }); };
  await cron(new Request("https://orders.example.test/scheduled"), context);
  assert.equal(jobs.length, 1);
  await worker(jobs[0], context);
  assert.equal(creations.length, redirected ? 0 : 1);
  assert.deepEqual(writes, []);
  if (redirected) await assert.rejects(openSheet(id));
  else assert.equal((await openSheet(id)).password, creations[0].password);
});
