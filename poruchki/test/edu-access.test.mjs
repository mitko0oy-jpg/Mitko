// Local PostgreSQL with the real migrations. All courier and shop calls are synthetic.
import test, { after, afterEach, before, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { NetlifyDB } from "@netlify/database-dev";
import { closeDatabase, q } from "../netlify/lib/db.mts";
import { setCbFetch } from "../netlify/lib/cb.mts";
import { setCourierFetch } from "../netlify/lib/couriers.mts";
import { withCompany } from "../netlify/lib/tenant.mts";
import { eduCheck, eduTick, runEduAccess } from "../netlify/lib/edu-access.mts";

const originalFetch = globalThis.fetch;
const group = { id: 33, name: "Литературата оживява · 27 теми" };
const product = { productId: 76, sku: "EDU-LIT27-COD", name: group.name + " с наложен платеж", quantity: 1, total: 39.9, shippingRequired: true };
const run = (company = 1) => withCompany(company, () => runEduAccess(Date.now() + 60000));
const done = async () => (await q("SELECT order_id FROM order_events WHERE kind='edu_access' AND info->>'done'='true'")).length;
let db, seq = 0, order, member, parcels, shipments, statuses, groups, writes, reads, unexpected, ignoreWrite;

before(async () => {
  db = new NetlifyDB({ logger: () => {} });
  process.env.NETLIFY_DB_URL = await db.start();
  process.env.CB_SITES = JSON.stringify([{ id: "edubelbg", label: "EduBel", key: "test", domain: "edubel.bg" }]);
  for (const k of ["SPEEDY_USER", "SPEEDY_PASS", "ECONT_USER", "ECONT_PASS"]) process.env[k] = "test";
  globalThis.Netlify = { env: { get: (k) => process.env[k] } };
  await db.applyMigrations("netlify/database/migrations");
  await q("INSERT INTO companies (id, name) VALUES (2,'Друга') ON CONFLICT DO NOTHING");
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
      if (path === "/members/search-by-email" && u.searchParams.get("email") === order.customerEmail)
        return member ? Response.json(member) : Response.json({}, { status: 404 });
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
  member.groups = [0,1,group.id];
  assert.ok(await withCompany(1,eduTick));
  const result=await withCompany(1,eduCheck);
  for (const k of ["connected","product","group","members","speedy","econt","last","method"]) assert.ok(result[k],k);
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
  process.env.SECRET_KEY="a long test-only string used for a local worker";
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
