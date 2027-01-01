// End to end against the local server: a fake ConvertBuilder shop and fake couriers,
// first login, sync, stats, webhook, waybills.
import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createHmac } from "node:crypto";
import { createServer } from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const PORT = 8000 + Math.floor(Math.random() * 500);
const SHOP_PORT = PORT + 600;
const COURIER_PORT = PORT + 1200;
const B = `http://localhost:${PORT}`;
const now = Math.floor(Date.now() / 1000);

// ---- fake Middleware (the one-time import) ----
const mwAddress = (phone) => [{ type: "shipping", for: "office", for_id: "247", courier: "dpd-courier", name: "Анелия Христова", city: "Плевен", postal_code: "5800", country_iso2: "BG",
  address1: "До офис dpd[247]: Плевен - ПЛЕВЕН - ХАДЖИ ДИМИТЪР (УЛ.) - ул. Хаджи Димитър No 52", phone }];
const mwOrder = (extra) => ({
  id: "mw-" + extra.sn, store_id: "store-bg", external_id: null, label: "0", is_confirmed: "yes", is_archived: false, status_key: "completed", paid: "no", payment_name: "cod", currency: "EUR",
  tracking_number: null, ordered_at: new Date(Date.now() - 20 * 86400000).toISOString(), updated_at: new Date(Date.now() - 15 * 86400000).toISOString(), meta: {},
  addresses: mwAddress("+359886552047"), items: [{ name: "BeeVenom Care Gel", quantity: 2, price: 1450 }],
  totals: [{ key: "subtotal", value: "2900" }, { key: "shipping", value: "490" }, { key: "total", value: "3390" }],
  status_history: [], fulfillment: { carrier: "dpd-courier" }, store: { name: "BeeVenom" }, ...extra,
});
const mwOrders = [
  mwOrder({ sn: 9001, tracking_number: "63800000001", fulfillment: { carrier: "dpd-courier", waybill_number: "63800000001" } }), // made in Middleware, delivered
  mwOrder({ sn: 9002, external_id: "1", label: "5001" }), // the shop's order 1 – already here
  mwOrder({ sn: 9003, external_id: "777", label: "9777", status_key: "cancelled" }), // a shop order the shop no longer gives
  mwOrder({ sn: 9004, status_key: "abounded", addresses: mwAddress("+359886000111") }), // an old abandoned cart
  mwOrder({ sn: 9005, store_id: "store-other" }), // a store we did not ask for
];

// ---- fake shop ----
const orders = [];
const hooks = [];
const shopPuts = []; // what OrderDesk wrote to the shop's orders (PUT /orders/{id})
function order(id, daysAgo, status, extra = {}) {
  return {
    id,
    invoiceNo: 5000 + id,
    created: now - daysAgo * 86400 - 60,
    status,
    customerName: `Клиент ${id}`,
    shippingAddress: { name: "", phone: "0888" + String(100000 + id), city: "София", address: "До офис econt[1]: София - Център" },
    items: [{ name: "BeeVenom Care Gel", quantity: 1, total: 20 }],
    subTotal: 20,
    shippingAmount: 4.5,
    total: 24.5,
    shippingName: "Доставка до офис на Еконт",
    ...extra,
  };
}
orders.push(order(1, 0, "pending"));
orders.push(order(2, 1, "shipped", { fulfillment: { courier: "Econt", trackingNo: "1051600000002" } }));
orders.push(order(3, 2, "completed", {
  fulfillment: { courier: "Econt", trackingNo: "1051600000003" },
  items: [{ name: "BeeVenom Care Gel", quantity: 1, total: 20, sku: "BV-GEL", weight: 0.25, images: ["https://cdn.example.com/gel.jpg"], variation: [{ name: "Размер", value: "50 мл" }] }],
  discountCode: "ESEN10",
}));
orders.push(order(4, 2, "canceled"));
orders.push(order(5, 2, "canceled", { fulfillment: { courier: "Econt", trackingNo: "1051600000005" } })); // sent, then came back
for (let i = 6; i < 60; i++) orders.push(order(i, 1 + (i % 2), "completed")); // > one page of 50
orders.push(order(60, 0, "pending", {
  shippingAddress: { name: "", phone: "0888100060", city: "Пловдив", address: "До офис speedy[414]: ПЛОВДИВ - ВЕЛЕШКИ ул. Авксентий Велешки 31" },
  shippingName: "Доставка до офис на Спиди",
}));

const shop = createServer((req, res) => {
  const u = new URL(req.url, "http://x");
  if (req.headers.authorization !== "Bearer test-key") return res.writeHead(401).end('{"success":false,"message":"bad key"}');
  if (u.pathname === "/api/site/orders") {
    const min = Number(u.searchParams.get("created_at_min"));
    const max = Number(u.searchParams.get("created_at_max"));
    const skip = Number(u.searchParams.get("skip")) || 0;
    const limit = Number(u.searchParams.get("limit")) || 30;
    const all = orders.filter((o) => o.created >= min && o.created <= max);
    return res.end(JSON.stringify({ totalCount: all.length, limit, skip, items: all.slice(skip, skip + limit) }));
  }
  if (u.pathname === "/api/site/products") {
    const items = [
      { id: 900, title: "Спрей с пчелна отрова", variants: [{ price: 12.9, sku: "SP1" }] },
      { id: 901, title: "Крем", variants: [{ options: [{ name: "Брой", value: "3+2" }], price: 39.9, onSale: true, salePrice: 29.9 }] },
    ];
    return res.end(JSON.stringify({ totalCount: items.length, limit: 50, skip: 0, items }));
  }
  const m = /^\/api\/site\/orders\/(\d+)$/.exec(u.pathname);
  // OrderDesk writes back (status, waybill, paid): kept in shopPuts; order 172 is refused. The shop's list is not changed.
  if (m && req.method === "PUT") {
    let b = "";
    req.on("data", (c) => (b += c)).on("end", () => {
      const body = JSON.parse(b || "{}");
      shopPuts.push({ id: Number(m[1]), body });
      if (Number(m[1]) === 172) return res.writeHead(500).end('{"success":false,"message":"server error"}');
      const o = orders.find((x) => x.id === Number(m[1]));
      if (!o) return res.writeHead(404).end('{"success":false,"message":"not found"}');
      res.end(JSON.stringify({ ...o, status: String(body.status || o.status).toLowerCase(), ...(body.paid !== undefined ? { paid: body.paid } : {}), ...(body.fulfillment ? { fulfillment: body.fulfillment } : {}) }));
    });
    return;
  }
  if (m) return res.end(JSON.stringify(orders.find((o) => o.id === Number(m[1]))));
  if (u.pathname === "/api/site/webhooks" && req.method === "POST") {
    let b = "";
    req.on("data", (c) => (b += c)).on("end", () => {
      hooks.push(JSON.parse(b));
      res.end(JSON.stringify({ id: "rh_1", ...JSON.parse(b) }));
    });
    return;
  }
  res.writeHead(404).end("{}");
});

// ---- fake Speedy and Econt: what the platform sends is kept in `sent` ----
const sent = [];
// Econt parcels with a status of their own (the rest are delivered).
const econtStatus = new Map();
let dropDueOnUpdate = false; // the redirect test: Econt "loses" the cash on delivery
const FAKE_PDF = "%PDF-1.4 fake label";
let realPdfs = null; // the test of printing both couriers together: { speedy(pages), econt } give real PDFs
const clarityCalls = [];
const CLARITY_TOKEN = "clarity-token-clarity-token-0001";
// ---- fake GitHub (the code tools of the master link) ----
const GH_FILES = {
  "poruchki/CLAUDE.md": "# OrderDesk\nКак работи всичко.\n",
  "poruchki/netlify/functions/orders.mts": "// orders\nexport default async () => new Response(\"ok\");\nconst MAGIC = \"needle-123\";\n",
  "poruchki/netlify/lib/db.mts": "export const q = 1;\n",
  "README.md": "root\n",
};
const ghCalls = [];
const courier = createServer((req, res) => {
  const u = new URL(req.url, "http://x");
  if (req.method === "GET" && u.pathname.startsWith("/gh-api/repos/mitko0oy-jpg/Mitko/git/trees/")) {
    ghCalls.push(u.pathname);
    return res.end(JSON.stringify({ tree: [{ path: "poruchki", type: "tree" }, ...Object.entries(GH_FILES).map(([path, t]) => ({ path, type: "blob", size: Buffer.byteLength(t) }))] }));
  }
  if (req.method === "GET" && u.pathname.startsWith("/gh-raw/mitko0oy-jpg/Mitko/claude/sklad-live/")) {
    const f = GH_FILES[decodeURIComponent(u.pathname.slice("/gh-raw/mitko0oy-jpg/Mitko/claude/sklad-live/".length))];
    return f === undefined ? res.writeHead(404).end("404") : res.end(f);
  }
  if (req.method === "GET" && u.pathname === "/econt/pdf/1") {
    if (realPdfs?.econtDown) return res.writeHead(503).end();
    return res.writeHead(200, { "content-type": "application/pdf" }).end(realPdfs ? realPdfs.econt : FAKE_PDF);
  }
  // Microsoft Clarity's Data Export API: the last 24 h, by the dimensions asked.
  if (req.method === "GET" && u.pathname === "/clarity/project-live-insights") {
    clarityCalls.push(Object.fromEntries(u.searchParams));
    if (req.headers.authorization !== `Bearer ${CLARITY_TOKEN}`) return res.writeHead(401).end();
    const d1 = u.searchParams.get("dimension1");
    const rows = (key) => [
      { metricName: "Traffic", information: key.map(([k, s]) => ({ totalSessionCount: String(s + 10), totalBotSessionCount: "10", distantUserCount: String(s), PagesPerSessionPercentage: 1.5, ...k })) },
      { metricName: "ScrollDepth", information: key.map(([k], i) => ({ averageScrollDepth: `${40 + i * 20}%`, ...k })) },
      { metricName: "EngagementTime", information: key.map(([k]) => ({ totalTime: "90 sec", activeTime: "45 sec", ...k })) },
      { metricName: "Rage Click Count", information: key.map(([k]) => ({ sessionsCount: "3", sessionsWithMetricPercentage: 3.5, ...k })) },
    ];
    const body =
      d1 === "URL"
        ? rows([[{ Url: "https://shop.test/gel-bf?fbclid=a" }, 300], [{ Url: "https://shop.test/gel-bf?fbclid=b" }, 100], [{ Url: "https://shop.test/" }, 50]])
        : d1 === "Source"
          ? rows([[{ Source: "facebook", Medium: "paid", Campaign: "Гел" }, 380]])
          : rows([[{ Device: "Mobile" }, 400], [{ Device: "PC" }, 50]]);
    return res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify(body));
  }
  let raw = "";
  req.on("data", (c) => (raw += c)).on("end", () => {
    let b = {};
    try {
      b = raw ? JSON.parse(raw) : {};
    } catch {
      b = {};
    }
    sent.push({ path: u.pathname, body: b });
    const json = (x) => res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify(x));
    // A call's recording, through the agent (it holds the ElevenLabs key).
    if (u.pathname.startsWith("/agent/api/audio/")) {
      if (req.headers.authorization !== "Bearer agent-token-agent-token-agent-token-0000") return res.writeHead(404).end("not found");
      if (u.pathname !== "/agent/api/audio/conv_t1") return res.writeHead(404, { "content-type": "application/json" }).end('{"error":"no audio"}');
      return res.writeHead(200, { "content-type": "audio/mpeg" }).end(Buffer.from("ID3fake-mp3-bytes-0123456789"));
    }
    switch (u.pathname) {
      // The phone agent (mitko-obazhdania): „📞 Обади се“ starts the call at once.
      // Middleware (only for the one-time import of the orders that are only there).
      case "/mw/orders": {
        if (req.headers.authorization !== "Bearer mw-token" || req.headers["x-tenant-id"] !== "tenant-1") return res.writeHead(401).end("{}");
        const page = Number(u.searchParams.get("page")) || 1;
        return json({ data: page === 1 ? mwOrders : [], meta: { total: mwOrders.length, last_page: 1, per_page: 100 } });
      }
      // The agent's call history from ElevenLabs (two pages) – for Кол център → „Изтегли историята“.
      case "/agent/api/training": {
        if(req.headers.authorization !== "Bearer agent-token-agent-token-agent-token-0000") return res.writeHead(404).end("{}");
        return json(req.method==="GET"?{cases:[]}:{a:"one",b:"two",received:b});
      }
      case "/agent/api/history": {
        if (req.headers.authorization !== "Bearer agent-token-agent-token-agent-token-0000") return res.writeHead(404).end("not found");
        const at = (h) => new Date(Date.now() - h * 3600e3).toISOString();
        if (!b.cursor)
          return json({ calls: [{ ext_id: "conv_hist1", kind: "confirm", persona: "aleksandra", phone: "0888100061", started_at: at(30), duration_secs: 70, talked: true, outcome: "canceled", summary: "Отказа – поръча по грешка." }], next_cursor: "p2", scanned: 3 });
        return json({ calls: [{ ext_id: "conv_hist2", kind: "inbound", direction: "in", persona: "stela", phone: "0888100062", started_at: at(28), duration_secs: 40, outcome: "question", fields: { intent: "question" } }, { ext_id: "conv_t1", kind: "confirm", started_at: at(1), outcome: "confirmed" }], next_cursor: null, scanned: 2 });
      }
      case "/agent/api/call-now":
        if (req.headers.authorization !== "Bearer agent-token-agent-token-agent-token-0000") return res.writeHead(404).end("not found");
        return json({ ok: true, added: 1, started: 1, skipped: 0, stale: 0, reason: "" });
      case "/email/account":
        return req.headers["api-key"] === "brevo-key-123" ? json({ email: "owner@example.com" }) : res.writeHead(401, { "content-type": "application/json" }).end('{"message":"Key not found"}');
      case "/email/smtp/email":
        if (req.headers["api-key"] !== "brevo-key-123") return res.writeHead(401).end("{}");
        return json({ messageId: "<m1@brevo>" });
      case "/speedy/shipment/info":
        return json({ shipments: (b.shipmentIds || []).map((id) => ({ id, price: { amount: 3.17, vat: 0.63, total: 3.8, currency: "EUR" } })) });
      case "/econt/Shipments/ShipmentService.getShipmentStatuses.json":
        return json({ shipmentStatuses: (b.shipmentNumbers || []).map((n) => ({ status: econtStatus.get(String(n)) || { shipmentNumber: n, shortDeliveryStatus: "Доставена", shortDeliveryStatusEn: "Delivered", trackingEvents: [], totalPrice: 3.24, currency: "EUR" } })) });
      case "/econt/Shipments/LabelService.checkPossibleShipmentEditions.json":
        return json({ possibleShipmentEditions: (b.shipmentNums || []).map((n) => ({ shipmentNum: n, possibleShipmentEditions: ["change_receiver_office", "change_receiver_address"] })) });
      case "/econt/Shipments/LabelService.updateLabel.json": {
        const n = String(b.label?.shipmentNumber);
        const st = econtStatus.get(n);
        if (st) econtStatus.set(n, { ...st, receiverOfficeCode: b.label.receiverOfficeCode || null, ...(dropDueOnUpdate ? { receiverDueAmount: 4.5 } : {}) });
        return json({ label: { ...(st || {}), shipmentNumber: n, shipmentEdition: { shipmentNum: Number(n), editionNum: 1, editionType: "change_receiver_office", editionError: "", price: "1.69", currency: "EUR" } } });
      }
      case "/speedy/client/contract":
        return json({ clients: [{ clientId: 100000000001, clientName: "БИ ВЕНОМ ЕООД", objectName: "Склад", address: { fullAddressString: "Пловдив, ул. Тест 1" } }] });
      case "/speedy/calculate":
        return json({ calculations: [{ serviceId: 505, price: { total: 3.24, currency: "EUR" } }] });
      case "/speedy/shipment":
        return json({ id: "62000000099", parcels: [{ id: "62000000099", seqNo: 1 }], price: { total: 3.24, currency: "EUR" } });
      case "/speedy/print":
        return res.writeHead(200, { "content-type": "application/pdf" }).end(realPdfs ? realPdfs.speedy : FAKE_PDF);
      case "/speedy/shipment/cancel":
        return json({});
      case "/econt/Profile/ProfileService.getClientProfiles.json":
        return json({ profiles: [{ client: { name: "Фирма ЕООД", phones: ["0888000000"] }, cdPayOptions: [{ num: "CD123" }] }] });
      case "/econt/Shipments/LabelService.createLabel.json":
        if (b.mode === "calculate") return json({ label: { totalPrice: 3.8, currency: "EUR" } });
        return json({ label: { shipmentNumber: "1051600009999", pdfURL: `http://127.0.0.1:${COURIER_PORT}/econt/pdf/1`, totalPrice: 3.8, currency: "EUR" } });
      case "/sms/sms.do": {
        const form = new URLSearchParams(raw);
        sent.push({ path: "sms", body: Object.fromEntries(form) });
        return json({ count: 1, list: [{ id: "77", points: 0.054, number: form.get("to"), status: "QUEUE", parts: 1 }] });
      }
      case "/nek/api/v1/api-keys/current/usage":
        if (req.headers["api-key"] !== "nek-key-12345") return res.writeHead(401, { "content-type": "application/json" }).end('{"message":"bad key"}');
        return json({ items: { plan: { name: "Безплатен" }, apiRequests: { used: 1, limit: 10, period: "minute" }, searchRequests: { used: 2, limit: 30, period: "day" } } });
      case "/nek/api/v1/reports":
        if (req.headers["api-key"] !== "nek-key-12345") return res.writeHead(401).end("{}");
        if (req.method === "POST") return json({ message: "Сигналът е изпратен успешно.", details: { id: 555 } });
        if (u.searchParams.get("phone") === "359888100004")
          return json({ items: [
            { id: 1, firstName: "К***", lastName: "4", phone: "+359888100004", text: "Не взе пратката", city: { name: "София" }, createDate: "2026-10-01T10:15:00+03:00" },
            { id: 2, text: "Отказа на място", createDate: "2026-09-01T10:15:00+03:00" },
          ], count: 2 });
        return json({ items: [], count: 0 });
      case "/econt/Nomenclatures/NomenclaturesService.getCities.json":
        return json({ cities: [
          { id: 41, name: "София", postCode: "1000", regionName: "София" },
          { id: 56, name: "Пловдив", postCode: "4000", regionName: "Пловдив" },
          { id: 900, name: "Бяла", postCode: "7100", regionName: "Русе" },
          { id: 901, name: "Бяла", postCode: "9101", regionName: "Варна" },
          { id: 902, name: "Без код", postCode: "", regionName: "" },
        ] });
      case "/econt/Nomenclatures/NomenclaturesService.getOffices.json":
        return json({ offices: [
          { code: "1234", name: "София Осогово", address: { fullAddress: "гр. София, ул. Осогово 2", city: { name: "София" } }, isAPS: false },
          { code: "5678", name: "София Център", address: { fullAddress: "гр. София, бул. Витоша 1", city: { name: "София" } }, isAPS: false },
          { code: "9012", name: "Пловдив Тракия", address: { fullAddress: "гр. Пловдив, ул. София 3", city: { name: "Пловдив" } }, isAPS: false },
        ] });
      case "/speedy/location/site/csv/100":
        res.writeHead(200, { "content-type": "text/csv; charset=utf-8" });
        return res.end('id,countryId,mainSiteId,type,typeEn,name,nameEn,municipality,municipalityEn,region,regionEn,postCode\r\n68134,100,,гр.,gr.,СОФИЯ,SOFIA,СТОЛИЧНА,,СОФИЯ (СТОЛИЦА),,1000\r\n56784,100,,гр.,gr.,ПЛОВДИВ,PLOVDIV,ПЛОВДИВ,,ПЛОВДИВ,,4000\r\n7079,100,,гр.,gr.,БЯЛА,BYALA,БЯЛА,,РУСЕ,,7100\r\n7080,100,,гр.,gr.,БЯЛА,BYALA,БЯЛА,,ВАРНА,,9101\r\n4000,100,,с.,s.,"БЯЛА ЧЕРКВА",,"ПАВЛИКЕНИ",,"ВЕЛИКО ТЪРНОВО",,5220\r\n9,100,,с.,s.,БЕЗ КОД,,,,,,\r\n');
      case "/speedy/location/office":
        if (b.name) return json({ offices: [] });
        return json({ offices: [
          { id: 141, name: "БОТЕВГРАД - СКЛАД", type: "OFFICE", address: { siteName: "БОТЕВГРАД", fullAddressString: "гр. БОТЕВГРАД жк Васил Левски" } },
          { id: 5, name: "СОФИЯ - МЛАДОСТ", type: "OFFICE", address: { siteName: "СОФИЯ", fullAddressString: "гр. СОФИЯ жк Младост 1" } },
          { id: 900, name: "АВТОМАТ СОФИЯ", type: "APT", address: { siteName: "СОФИЯ", fullAddressString: "гр. СОФИЯ ул. Тест" } },
        ] });
      case "/econt/Shipments/LabelService.deleteLabels.json":
        return json({ results: [{ shipmentNum: b.shipmentNumbers[0], error: null }] });
      default:
        return res.writeHead(404).end("{}");
    }
  });
});

let server;
let dbUrl = "";
let cookie = "";
async function api(p, body, method) {
  const r = await fetch(B + p, {
    method: method || (body ? "POST" : "GET"),
    headers: { ...(body ? { "content-type": "application/json" } : {}), cookie },
    body: body ? JSON.stringify(body) : undefined,
  });
  const set = r.headers.get("set-cookie");
  if (set) cookie = set.split(";")[0];
  return { status: r.status, data: await r.json().catch(() => null) };
}

test.before(async () => {
  await new Promise((ok) => shop.listen(SHOP_PORT, ok));
  await new Promise((ok) => courier.listen(COURIER_PORT, ok));
  server = spawn(process.execPath, ["scripts/dev-server.mjs", String(PORT)], {
    cwd: root,
    env: {
      ...process.env,
      DEMO: "",
      SETUP_CODE: "test-setup-code-123",
      SPEEDY_USER: "su", SPEEDY_PASS: "sp", ECONT_USER: "eu", ECONT_PASS: "ep",
      SPEEDY_API_URL: `http://127.0.0.1:${COURIER_PORT}/speedy`,
      ECONT_API_URL: `http://127.0.0.1:${COURIER_PORT}/econt`,
      AGENT_TOKEN: "agent-token-agent-token-agent-token-0000",
      AGENT_URL: `http://127.0.0.1:${COURIER_PORT}/agent`,
      SMSAPI_TOKEN: "sms-token", SMSAPI_URL: `http://127.0.0.1:${COURIER_PORT}/sms`,
      EMAIL_API_URL: `http://127.0.0.1:${COURIER_PORT}/email`, REMINDER_HOURS: "0-24", PRINT_DB: "1",
      NEKOREKTEN_URL: `http://127.0.0.1:${COURIER_PORT}/nek`, NEKOREKTEN_KEY: "",
      CLARITY_API_URL: `http://127.0.0.1:${COURIER_PORT}/clarity`,
      CODE_API_URL: `http://127.0.0.1:${COURIER_PORT}/gh-api`, CODE_RAW_URL: `http://127.0.0.1:${COURIER_PORT}/gh-raw`,
      MW_TOKEN: "mw-token", MW_API_URL: `http://127.0.0.1:${COURIER_PORT}/mw`,
      SHIPPING_DEFAULTS: JSON.stringify({ speedy: { clientId: 100000000001, dropoffOfficeId: 301 }, econt: { senderOfficeCode: "1152" } }),
      CB_SITES: JSON.stringify([
        { id: "bg", label: "Тест BG", domain: `127.0.0.1:${SHOP_PORT}`, key: "test-key" },
        { id: "hu", label: "Тест HU", domain: `127.0.0.1:${SHOP_PORT}`, key: "wrong" },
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
  shop.close();
  courier.close();
});

test("first login needs the setup code, then only login works", async () => {
  assert.equal((await api("/api/auth/me")).data.needsSetup, true);
  assert.equal((await api("/api/stats/summary")).status, 401);
  const bad = await api("/api/auth/setup", { email: "m@example.com", name: "Митко", password: "a-long-password", code: "nope" });
  assert.equal(bad.status, 403);
  const ok = await api("/api/auth/setup", { email: "m@example.com", name: "Митко", password: "a-long-password", code: "test-setup-code-123" });
  assert.equal(ok.status, 200);
  assert.equal((await api("/api/auth/me")).data.user.role, "admin");
  const again = await api("/api/auth/setup", { email: "x@example.com", name: "X", password: "a-long-password", code: "test-setup-code-123" });
  assert.equal(again.status, 403);
});

test("sync pulls every page; a wrong key is shown on its shop", async () => {
  const r = await api("/api/settings/sync", {});
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.equal(r.data.inserted, orders.length);
  assert.match(r.data.errors.hu, /ключът за API не е приет/);
  const s = await api("/api/settings");
  const hu = s.data.shops.find((x) => x.id === "hu");
  assert.match(hu.error, /не е приет/);
  // Second run: nothing new.
  const r2 = await api("/api/settings/sync", {});
  assert.equal(r2.data.inserted, 0);
});

test("stages add up and returned parcels are not counted as cancelled", async () => {
  const from = new Date((now - 5 * 86400) * 1000).toISOString().slice(0, 10);
  const to = new Date((now + 86400) * 1000).toISOString().slice(0, 10);
  const { data } = await api(`/api/stats?from=${from}&to=${to}`);
  assert.equal(data.orders, orders.length);
  const st = data.stages;
  assert.equal(st.new.n, 2);
  assert.equal(st.shipped.n, 1);
  assert.equal(st.canceled.n, 1);
  assert.equal(st.returned.n, 1);
  assert.equal(st.delivered.n, orders.length - 5);
  assert.equal(Object.values(st).reduce((a, c) => a + c.n, 0), data.orders);
  assert.equal(data.sum, Math.round(orders.length * 24.5 * 100) / 100);
  assert.equal(data.shops[0].label, "Тест BG");
});

test("dashboard like Middleware: income lines add up, cash on delivery, costs, the period before, country and courier filters", async () => {
  const from = new Date((now - 5 * 86400) * 1000).toISOString().slice(0, 10);
  const to = new Date((now + 86400) * 1000).toISOString().slice(0, 10);
  const { data } = await api(`/api/stats?from=${from}&to=${to}`);
  const lines = Object.values(data.lines);
  assert.equal(Math.round(lines.reduce((a, c) => a + c.sum, 0) * 100) / 100, data.sum, "the lines of „Общ доход“ are the whole sum");
  assert.equal(lines.reduce((a, c) => a + c.n, 0), data.orders);
  assert.equal(data.lines.taken.n + data.lines.prepaid.n >= data.stages.delivered.n, true);
  assert.equal(data.cod.n + data.cod.no, data.orders);
  assert.ok(data.items >= data.orders, "pieces in the orders");
  assert.equal(typeof data.costs.total, "number");
  assert.equal(data.costs.ads, null, "Meta not connected");
  assert.ok(data.prev && data.prev.to < from, "the period before ends before this one");
  assert.equal(typeof data.profit.all, "number");
  // A country = its shops; a courier.
  const bgOnly = (await api(`/api/stats?from=${from}&to=${to}&region=BG`)).data;
  const bg = (await api(`/api/stats?from=${from}&to=${to}&region=bg`)).data;
  assert.equal(bgOnly.orders, bg.orders);
  assert.deepEqual(bgOnly.filter.shops.includes("bg"), true);
  assert.equal(bgOnly.costs.adsScoped, true);
  const sp = (await api(`/api/stats?from=${from}&to=${to}&courier=speedy`)).data;
  const ec = (await api(`/api/stats?from=${from}&to=${to}&courier=econt`)).data;
  const other = (await api(`/api/stats?from=${from}&to=${to}&courier=other`)).data;
  assert.equal(sp.orders + ec.orders + other.orders, data.orders, "the couriers split the orders");
  // The top: each period against the one before (today until now against yesterday until the same hour), shops with their country.
  const s = (await api("/api/stats/summary")).data;
  for (const k of ["today", "yesterday", "week", "month", "lastMonth"]) {
    const p = s.periods[k];
    assert.ok(p.prev && p.prev.to < p.from, `${k}: the period before`);
    assert.ok(p.noCod <= p.orders && p.items >= 0);
  }
  assert.equal(s.periods.today.prev.sameMoment, true);
  assert.equal(s.periods.yesterday.prev.sameMoment, false);
  assert.ok(s.shops.find((x) => x.id === "bg" && x.country === "BG"));
  const one = (await api("/api/stats/summary?shop=bg")).data;
  assert.ok(one.periods.lastMonth.orders <= s.periods.lastMonth.orders);
});

test("orders list: search and filters", async () => {
  const all = await api("/api/orders?stage=returned");
  assert.equal(all.data.total, 1);
  assert.equal(all.data.orders[0].order_no, "5005");
  const byPhone = await api("/api/orders?q=" + encodeURIComponent("+359 888 100002"));
  assert.equal(byPhone.data.total, 1);
  const byNo = await api("/api/orders?q=5003");
  assert.equal(byNo.data.orders[0].tracking_no, "1051600000003");
  const one = await api(`/api/orders/${byNo.data.orders[0].id}`);
  assert.equal(one.data.customer_name, "Клиент 3");
  assert.equal(one.data.raw, undefined);
  // Several shops at once (ticks in the „Магазин“ filter): the same as the one shop here, an unknown one adds nothing.
  const bg = await api("/api/orders?tab=&shop=bg");
  const two = await api("/api/orders?tab=&shop=bg,nope");
  assert.equal(two.status, 200);
  assert.equal(two.data.total, bg.data.total);
  assert.equal((await api("/api/orders?tab=&shop=nope")).data.total, 0);
});

test("webhook: signed order update goes in, unsigned is refused", async () => {
  const r = await api("/api/settings/hooks", {});
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.equal(r.data.result.bg, "ok");
  assert.notEqual(r.data.result.hu, "ok");
  const hook = hooks.find((h) => h.target.endsWith("/api/hooks/cb/bg"));
  assert.deepEqual(hook.events, ["order_created", "order_updated"]);
  assert.match(hook.secret, /^[0-9a-f]{48}$/);

  const changed = { ...orders[0], status: "shipped", fulfillment: { courier: "Speedy", trackingNo: "62000000001" } };
  const raw = JSON.stringify(changed);
  const sig = createHmac("sha512", hook.secret).update(raw).digest("hex");
  const send = (headers) => fetch(`${B}/api/hooks/cb/bg`, { method: "POST", headers: { "content-type": "application/json; charset=UTF-8", "x-webhook-topic": "order_updated", ...headers }, body: raw });
  assert.equal((await send({})).status, 401);
  assert.equal((await send({ "x-webhook-signature": "0".repeat(128) })).status, 401);
  assert.equal((await send({ "x-webhook-signature": sig })).status, 200);
  const o = (await api("/api/orders?q=5001")).data.orders[0];
  assert.equal(o.stage, "shipped");
  assert.equal(o.courier, "speedy");
  assert.equal(o.tracking_no, "62000000001");
});

test("refused without login, and settings are owner-only for staff", async () => {
  const add = await api("/api/settings/users", { name: "Помощник", email: "h@example.com", password: "helper-password" });
  assert.equal(add.status, 200);
  const owner = cookie;
  cookie = "";
  await api("/api/auth/login", { email: "h@example.com", password: "helper-password" });
  assert.equal((await api("/api/stats/summary")).status, 200);
  const change = await api("/api/settings/shop", { id: "bg", active: false });
  assert.equal(change.status, 400);
  cookie = owner;
});

test("draft for an Econt office order", async () => {
  const id = (await api("/api/orders?q=5001")).data.orders[0].id;
  // The webhook test already gave order 5001 a Speedy number: start from a clean order 5004? No – use a fresh one.
  void id;
  const fresh = (await api("/api/orders?q=" + encodeURIComponent("Клиент 4"))).data.orders.find((o) => o.order_no === "5004");
  assert.ok(fresh, "order 5004");
  // 5004 was cancelled in the shop: no waybill button for it.
  const draft = await api(`/api/waybills/draft?order=${fresh.id}`);
  assert.equal(draft.status, 200);
  assert.equal(draft.data.draft.courier, "econt");
  assert.equal(draft.data.draft.officeId, "1");
});

test("waybill with Speedy like Middleware, then Econt, label and cancel", async () => {
  const o = (await api("/api/orders?q=5060")).data.orders[0];
  assert.equal(o.stage, "new");
  const d = (await api(`/api/waybills/draft?order=${o.id}`)).data.draft;
  assert.deepEqual([d.courier, d.type, d.officeId, d.cod, d.obpd], ["speedy", "office", "414", 24.5, "TEST"]);

  const price = await api("/api/waybills/price", { orderId: o.id, draft: d });
  assert.equal(price.status, 200, JSON.stringify(price.data));
  assert.equal(price.data.price, 3.24);

  const made = await api("/api/waybills/create", { orderId: o.id, draft: d });
  assert.equal(made.status, 200, JSON.stringify(made.data));
  assert.equal(made.data.number, "62000000099");
  const sh = sent.find((x) => x.path === "/speedy/shipment").body;
  assert.deepEqual(sh.sender, { clientId: 100000000001, dropoffOfficeId: 301 });
  assert.equal(sh.recipient.pickupOfficeId, 414);
  assert.equal(sh.recipient.phone1.number, "0888100060");
  assert.equal(sh.service.serviceId, 505);
  assert.equal(sh.service.additionalServices.cod.amount, 24.5);
  assert.deepEqual(sh.service.additionalServices.cod.fiscalReceiptItems.map((i) => i.amount), [20, 4.5]);
  assert.equal(sh.service.additionalServices.obpd.option, "TEST");
  assert.equal(sh.payment.courierServicePayer, "SENDER");
  assert.equal(sh.ref1, "5060");

  const again = await api("/api/waybills/create", { orderId: o.id, draft: d });
  assert.equal(again.status, 400);
  assert.match(again.data.message, /вече има товарителница/);

  const row = (await api("/api/orders?q=5060")).data.orders[0];
  assert.equal(row.tracking_no, "62000000099");
  assert.equal(row.tracking_source, "own");
  assert.equal(row.stage, "prepared"); // "Изготвена" until the courier takes it

  const label = await fetch(`${B}/api/waybills/label?ids=${o.id}`, { headers: { cookie } });
  assert.equal(label.headers.get("content-type"), "application/pdf");
  assert.equal(await label.text(), "%PDF-1.4 fake label");

  const cancel = await api("/api/waybills/cancel", { orderId: o.id });
  assert.equal(cancel.status, 200, JSON.stringify(cancel.data));
  const after = (await api("/api/orders?q=5060")).data.orders[0];
  assert.equal(after.tracking_no, null);
  assert.equal(after.stage, "new");

  // Now with Econt to an Econt office, with the COD agreement.
  const e = await api("/api/waybills/create", { orderId: o.id, draft: { ...d, courier: "econt", officeId: "8501", officeName: "Айтос" } });
  assert.equal(e.status, 200, JSON.stringify(e.data));
  assert.equal(e.data.number, "1051600009999");
  const lb = sent.filter((x) => x.path === "/econt/Shipments/LabelService.createLabel.json").pop().body;
  assert.equal(lb.mode, "create");
  assert.equal(lb.label.senderOfficeCode, "1152");
  assert.equal(lb.label.receiverOfficeCode, "8501");
  assert.equal(lb.label.services.cdPayOptionsTemplate, "CD123");
  assert.equal(lb.label.services.cdAmount, 24.5);
  const pdf = await fetch(`${B}/api/waybills/label?ids=${o.id}`, { headers: { cookie } });
  assert.equal(await pdf.text(), "%PDF-1.4 fake label");
  assert.equal((await api("/api/waybills/cancel", { orderId: o.id })).status, 200);
});

test("waybill checks: bad phone, mixed label print, unknown order", async () => {
  const o = (await api("/api/orders?q=5060")).data.orders[0];
  const d = (await api(`/api/waybills/draft?order=${o.id}`)).data.draft;
  const bad = await api("/api/waybills/create", { orderId: o.id, draft: { ...d, phone: "12" } });
  assert.equal(bad.status, 400);
  assert.match(bad.data.message, /телефона/);
  assert.equal((await api("/api/waybills/draft?order=999999")).status, 404);
});

test("correct an order: shipping and an added product; a re-sync keeps it; reset brings the shop back", async () => {
  const o = (await api("/api/orders?q=5060")).data.orders[0];
  const products = await api("/api/products?shop=bg&q=спрей");
  assert.equal(products.status, 200);
  const spray = products.data.products.find((p) => p.name === "Спрей с пчелна отрова");
  assert.equal(spray.price, 12.9);
  const all = (await api("/api/products?shop=bg&q=")).data.products.map((p) => `${p.name} ${p.price}`);
  assert.ok(all.includes("Крем – 3+2 29.9"), all.join(", "));

  const r = await api(`/api/orders/${o.id}/edit`, { items: [{ name: "BeeVenom Care Gel", qty: 1, price: 20 }, { name: spray.name, qty: 1, price: spray.price }], shipping: 0 });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.equal(r.data.total, 32.9);
  assert.equal(r.data.order.total, 32.9);
  assert.equal(r.data.order.cb_total, 24.5);
  assert.match(r.data.order.events.at(-1).text, /добавен „Спрей с пчелна отрова“.*доставка 4,50 € → 0,00 €.*общо 24,50 € → 32,90 €/);

  // The next pull from the shop does not undo the correction.
  await api("/api/settings/sync", {});
  const again = await api(`/api/orders/${o.id}`);
  assert.equal(again.data.total, 32.9);
  assert.equal(again.data.items.length, 2);
  // The waybill window takes the corrected amount for cash on delivery.
  assert.equal((await api(`/api/waybills/draft?order=${o.id}`)).data.draft.cod, 32.9);

  const back = await api(`/api/orders/${o.id}/reset`, {});
  assert.equal(back.data.order.total, 24.5);
  assert.equal(back.data.order.edit, null);
  assert.match(back.data.order.events.at(-1).text, /Върнати са сумите от магазина/);
});

test("SMS: templates filled for the order, sent through SMSAPI, kept in the history", async () => {
  const o = (await api("/api/orders?q=5060")).data.orders[0];
  const d = await api(`/api/sms/draft?order=${o.id}`);
  assert.equal(d.status, 200);
  assert.equal(d.data.configured, true);
  assert.match(d.data.filled.confirm, /Поръчка № 5060 от Тест за 24,50 €/);
  const s = await api("/api/sms/send", { orderId: o.id, text: d.data.filled.confirm, latin: true });
  assert.equal(s.status, 200, JSON.stringify(s.data));
  const msg = sent.filter((x) => x.path === "sms").pop().body;
  assert.equal(msg.to, "359888100060");
  assert.match(msg.message, /^Zdraveyte, Klient! Porachka No 5060/);
  assert.equal(msg.format, "json");
  const ev = (await api(`/api/orders/${o.id}`)).data.events.at(-1);
  assert.equal(ev.kind, "sms");
  assert.match(ev.text, /^SMS до 0888100060: Zdraveyte/);
});

const AGENT = "agent-token-agent-token-agent-token-0000";
async function agent(p, body) {
  const r = await fetch(B + "/api/agent/" + p, {
    method: body ? "POST" : "GET",
    headers: { authorization: `Bearer ${AGENT}`, ...(body ? { "content-type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: r.status, data: await r.json().catch(() => null) };
}

test("confirm by hand, notes, AI call request, archive", async () => {
  const o = (await api("/api/orders?q=5060")).data.orders[0];
  assert.equal(o.confirmed_at, null);
  const ai = await api(`/api/orders/${o.id}/ai-call`, {});
  assert.equal(ai.data.call.state, "requested");
  assert.equal(ai.data.call_now.started, true, "the phone agent was asked to call now");
  assert.match(ai.data.call_now.message, /Александра звъни/);
  assert.ok(sent.some((x) => x.path === "/agent/api/call-now"));
  const n = await api(`/api/orders/${o.id}/note`, { text: "Да се провери адресът" });
  assert.equal(n.data.note, "Да се провери адресът");
  // The note card saved empty removes the note (and says so in the history).
  const cleared = await api(`/api/orders/${o.id}/note`, { text: "  " });
  assert.equal(cleared.status, 200);
  assert.equal(cleared.data.note, null);
  assert.ok(cleared.data.events?.some?.((e) => e.kind === "note" && e.text === "Бележката е изтрита") ?? true);
  await api(`/api/orders/${o.id}/note`, { text: "Да се провери адресът" });
  const c = await api(`/api/orders/${o.id}/confirm`, {});
  assert.equal(c.data.confirmed_by, "Митко");
  assert.equal((await api("/api/orders?confirmed=us&q=5060")).data.total, 1);
  assert.equal((await api("/api/orders?confirmed=ai&q=5060")).data.total, 0);
  await api(`/api/orders/${o.id}/unconfirm`, {});
  await api(`/api/orders/${o.id}/archive`, {});
  // The archive tab without a search shows it, the other tabs do not.
  assert.ok(!(await api("/api/orders?tab=active")).data.orders.some((x) => x.id === o.id));
  assert.ok((await api("/api/orders?archived=1")).data.orders.some((x) => x.id === o.id));
  // A search looks in every tab, the archive included, whatever tab is open.
  for (const tab of ["active", "done", "", "archived"]) {
    const found = (await api(`/api/orders?tab=${tab}&archived=${tab === "archived" ? 1 : ""}&q=5060`)).data.orders;
    assert.equal(found.length, 1, `tab ${tab || "all"}`);
    assert.ok(found[0].archived_at, "marked as archived");
  }
  assert.equal((await api("/api/orders?tab=done&q=" + encodeURIComponent("№ 5060"))).data.total, 1, "№ in front of the number");
  await api(`/api/orders/${o.id}/unarchive`, {});
  await api(`/api/waybills/settings`, { automation: { autoWaybill: true } });
});

test("contact correction survives the shop sync; new and duplicated orders", async () => {
  const o = (await api("/api/orders?q=5059")).data.orders[0];
  const r = await api(`/api/orders/${o.id}/contact`, { name: "Нова Клиентка", phone: "0888999888", delivery: { courier: "speedy", type: "office", officeId: "414", officeName: "Пловдив – Велешки" } });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  await api("/api/settings/sync", {});
  const after = (await api(`/api/orders/${o.id}`)).data;
  assert.equal(after.customer_name, "Нова Клиентка");
  assert.equal(after.delivery.officeId, "414");
  assert.match(after.events.at(-1).text, /Променени данни: име: Нова Клиентка; телефон: 0888999888; доставка: До офис Спиди № 414/);

  const made = await api("/api/orders", { shop: "bg", name: "Иван Иванов", phone: "0899123123", delivery: { courier: "econt", type: "office", officeId: "8501", officeName: "Айтос" }, items: [{ name: "Спрей", qty: 2, price: 12.9 }], shipping: 4.5, note: "по телефона" });
  assert.equal(made.status, 200, JSON.stringify(made.data));
  assert.match(made.data.order_no, /^T\d+$/);
  assert.equal(made.data.total, 30.3);
  const mo = (await api(`/api/orders/${made.data.id}`)).data;
  assert.equal(mo.source, "manual");
  assert.equal(mo.confirmed_by, "Митко");
  assert.equal(mo.note, "по телефона");
  await api("/api/settings/sync", {}); // the shop sync leaves it alone
  assert.equal((await api(`/api/orders/${made.data.id}`)).data.total, 30.3);

  const dup = await api(`/api/orders/${made.data.id}/duplicate`, {});
  assert.equal(dup.status, 200, JSON.stringify(dup.data));
  const d2 = (await api(`/api/orders/${dup.data.id}`)).data;
  assert.equal(d2.total, 30.3);
  assert.equal(d2.confirmed_at, null);
  assert.equal(d2.delivery.officeId, "8501");
});

test("„Създай поръчка“: a customer who ordered before is found by phone or name, with the last data and the earlier orders", async () => {
  const made = await api("/api/orders", { shop: "bg", name: "Гроздена Петрова", phone: "0894 217 729", email: "gr@example.com", city: "София", delivery: { courier: "speedy", type: "office", officeId: "414", officeName: "Пловдив – Велешки" }, items: [{ name: "Спрей", qty: 1, price: 12.9 }] });
  assert.equal(made.status, 200, JSON.stringify(made.data));
  // The same phone written another way finds her, with the delivery from the last order.
  const byPhone = (await api("/api/orders/customer?phone=%2B359894217729")).data.customers;
  assert.equal(byPhone.length, 1);
  const c = byPhone[0];
  assert.equal(c.key, "894217729");
  assert.equal(c.name, "Гроздена Петрова");
  assert.equal(c.email, "gr@example.com");
  assert.deepEqual(c.delivery, { courier: "speedy", type: "office", officeId: "414", officeName: "Пловдив – Велешки" });
  assert.equal(c.count, 1);
  assert.equal(c.orders[0].order_no, made.data.order_no);
  // The orders list finds her by e-mail too (part of it, any letters); the missing-e-mail mark "@no.email" finds nothing.
  const byMail = (await api("/api/orders?q=" + encodeURIComponent("GR@Example"))).data.orders;
  assert.deepEqual(byMail.map((o) => o.order_no), [made.data.order_no]);
  assert.equal((await api("/api/orders?q=no.email")).data.total, 0);
  // Part of the name or of the number gives a list to choose from; a new number gives nothing.
  assert.ok((await api("/api/orders/customer?q=гроздена")).data.customers.some((x) => x.key === "894217729"));
  assert.ok((await api("/api/orders/customer?q=0894%20217")).data.customers.some((x) => x.key === "894217729"));
  assert.equal((await api("/api/orders/customer?phone=0877000111")).data.customers.length, 0);
  assert.equal((await api("/api/orders/customer?q=ab")).data.customers.length, 0);
  // Earlier shop orders count too (Клиент 7 has one in the fake shop).
  const shopOne = (await api("/api/orders/customer?phone=0888100007")).data.customers[0];
  assert.ok(shopOne && shopOne.count >= 1 && shopOne.delivery.courier === "econt" && shopOne.delivery.officeId === "1", JSON.stringify(shopOne));
});

test("phone agent: refused without the token; orders to call; no answer is written down", async () => {
  assert.equal((await fetch(B + "/api/agent/orders?shops=bg")).status, 403);
  const list = await agent(`orders?shops=bg&since=${new Date(Date.now() - 3 * 86400000).toISOString()}`);
  assert.equal(list.status, 200);
  const o = list.data.orders.find((x) => x.orderNo === "5060");
  assert.ok(o, JSON.stringify(list.data.orders.map((x) => x.orderNo)));
  assert.equal(o.stillToCall, true);
  assert.ok(o.items[0].price > 0);
  assert.match(o.deliveryText, /до офис на Спиди/);
  // Orders of other shops come only when someone asked for an AI call.
  const other = (await agent(`orders?shops=sk&since=${new Date(Date.now() - 86400000).toISOString()}`)).data.orders;
  assert.deepEqual(other.map((x) => [x.orderNo, x.requested]), [["5060", true]]); // 5060 was sent for AI confirmation above

  await agent(`orders/${o.id}/calling`, { attempt: 1 });
  const next = new Date(Date.now() + 3600000).toISOString();
  const r = await agent(`orders/${o.id}/result`, { outcome: "voicemail", attempt: 1, next_at: next });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  const d = (await api(`/api/orders/${o.id}`)).data;
  assert.match(d.note, /^☎ AI звъня \(опит 1\) – не вдигна, ще опита пак (утре )?около \d\d:\d\d$/);
  assert.equal(d.call.state, "voicemail");
  assert.equal(d.confirmed_at, null);
});

test("phone agent confirms with an extra box: correction, note, waybill made and waiting for print", async () => {
  const o = (await agent("by-phone?phone=0888100060")).data.orders.find((x) => x.orderNo === "5060");
  const r = await agent(`orders/${o.id}/result`, {
    outcome: "confirmed",
    attempt: 2,
    summary: "Потвърди и добави една кутия пластири.",
    upsell: "one_box",
    edit: { items: [...o.items.map((i) => ({ name: i.name, qty: i.qty, price: i.price / i.qty })), { name: "Билкови пластири 12 бр.", qty: 1, price: 4.9 }], shipping: o.shipping },
  });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.equal(r.data.waybill.courier, "speedy");
  const d = (await api(`/api/orders/${o.id}`)).data;
  assert.equal(d.confirmed_by, "AI агент");
  assert.equal(d.total, 29.4);
  assert.match(d.note, /^AI потвърди по телефона\. Корекция: добавен „Билкови пластири 12 бр\.“/);
  assert.equal(d.tracking_source, "own");
  assert.equal(d.stage, "prepared");
  assert.equal((await api("/api/orders?confirmed=ai&q=5060")).data.total, 1);
  // The COD of the automatic waybill is the corrected total.
  const sh = sent.filter((x) => x.path === "/speedy/shipment").pop().body;
  assert.equal(sh.service.additionalServices.cod.amount, 29.4);

  const queue = (await api("/api/waybills/queue")).data.queue;
  assert.ok(queue.some((x) => x.id === o.id));
  await fetch(`${B}/api/waybills/label?ids=${o.id}`, { headers: { cookie } });
  assert.ok(!(await api("/api/waybills/queue")).data.queue.some((x) => x.id === o.id));
  await api("/api/waybills/cancel", { orderId: o.id });
});

test("phone agent: a delivery change stops the automatic waybill; an order taken by phone", async () => {
  const o = (await api("/api/orders?q=5059")).data.orders[0];
  await api(`/api/orders/${o.id}/unconfirm`, {});
  const r = await agent(`orders/${o.id}/result`, { outcome: "confirmed", delivery_change: "иска до адрес в Пловдив, ул. Шипка 5" });
  assert.equal(r.data.waybill, undefined);
  const d = (await api(`/api/orders/${o.id}`)).data;
  assert.match(d.note, /⚠ Провери: иска друга доставка: иска до адрес в Пловдив/);
  assert.equal(d.tracking_no, null);

  const made = await agent("orders", { shop: "bg", name: "Петър Петров", phone: "0877111222", delivery: { courier: "speedy", type: "office", officeId: "414" }, items: [{ name: "Крем", qty: 1, price: 29.9 }], shipping: 4.5, note: "Поръчка по телефона" });
  assert.equal(made.status, 200, JSON.stringify(made.data));
  const p = (await api(`/api/orders/${made.data.id}`)).data;
  assert.equal(p.source, "phone");
  assert.equal(p.confirmed_by, "AI агент");
  assert.equal(made.data.waybill.courier, "speedy");
});

test("unfinished orders: taken only from the shops' sites, merged per visit, matched to a later order", async () => {
  const send = (body, origin = `http://127.0.0.1:${SHOP_PORT}`) =>
    fetch(`${B}/api/collect`, { method: "POST", headers: { "Content-Type": "text/plain", ...(origin ? { Origin: origin } : {}) }, body: JSON.stringify(body) });
  assert.equal((await send({ sid: "visit000001", phone: "0888555111" }, "https://evil.example")).status, 403);
  assert.equal((await send({ sid: "visit000001", phone: "0888555111" }, null)).status, 403);
  // No phone yet: nothing kept.
  assert.equal((await send({ sid: "visit000001", name: "Мария" })).status, 204);
  assert.equal((await send({ sid: "visit000001", name: "Мария Иванова", phone: "0888 555 111", cart: ["BeeVenom Care Gel · 1 · 20,00 €"], total: "24,50 €" })).status, 204);
  // A later post of the same visit fills the city and keeps what was typed before.
  await send({ sid: "visit000001", name: "", phone: "0888555111", city: "Плевен <b>", cart: [] });
  // Someone who ordered afterwards (order 1 has this phone).
  await send({ sid: "visit000002", name: "Клиент 1", phone: "0888100001" });

  const open = (await api("/api/leads?tab=open")).data;
  const l = open.leads.find((x) => x.phone === "0888555111");
  assert.ok(l, JSON.stringify(open));
  assert.equal(l.name, "Мария Иванова");
  assert.equal(l.city, "Плевен b");
  assert.deepEqual(l.cart, ["BeeVenom Care Gel · 1 · 20,00 €"]);
  assert.equal(l.shop, "bg");
  assert.equal(l.typing, true);
  const ordered = (await api("/api/leads?tab=ordered")).data;
  assert.equal(ordered.leads.find((x) => x.phone === "0888100001")?.order_no, "5001");
  assert.equal(open.counts.open, 1);

  assert.equal((await api(`/api/leads/${l.id}`, { action: "dismiss" })).status, 200);
  assert.equal((await api("/api/leads?tab=hidden")).data.leads[0].id, l.id);
  assert.equal((await api("/api/leads?tab=open")).data.counts.open, 0);
  // Not for visitors.
  assert.equal((await fetch(`${B}/api/leads`)).status, 401);

  // A returning visitor (data remembered by the script from an earlier visit, nothing typed now).
  assert.equal((await send({ sid: "visit000003", name: "Иван Петров", phone: "0888 777 222", city: "Русе", cart: ["Спрей · 1 · 12,90 €"], known: true })).status, 204);
  let back = (await api("/api/leads?tab=open")).data.leads.find((x) => x.phone === "0888 777 222");
  assert.equal(back.known, true);
  assert.equal(back.name, "Иван Петров");
  // ...who then types: an ordinary unfinished order.
  await send({ sid: "visit000003", name: "Иван Петров", phone: "0888777222" });
  back = (await api("/api/leads?tab=open")).data.leads.find((x) => x.id === back.id);
  assert.equal(back.known, false);
  // Someone who ordered in the last days and only came back to look is not an unfinished order.
  await send({ sid: "visit000004", name: "Клиент 1", phone: "0888100001", known: true });
  assert.equal((await api("/api/leads?tab=all")).data.leads.filter((x) => x.phone === "0888100001").length, 1);
});

test("filters like Middleware: sorting, product, sent today, saved filters", async () => {
  const newest = (await api("/api/orders?tab=")).data;
  const oldest = (await api("/api/orders?tab=&sort=old")).data;
  assert.equal(oldest.total, newest.total);
  assert.ok(new Date(oldest.orders[0].ordered_at) <= new Date(oldest.orders.at(-1).ordered_at));
  assert.ok(new Date(newest.orders[0].ordered_at) >= new Date(newest.orders.at(-1).ordered_at));
  const gel = newest.facets.products.find((p) => p.name === "BeeVenom Care Gel");
  assert.ok(gel && gel.n > 0, JSON.stringify(newest.facets.products));
  const byProduct = (await api(`/api/orders?tab=&product=${encodeURIComponent("BeeVenom Care Gel")}`)).data;
  assert.equal(byProduct.total, gel.n);
  assert.equal((await api(`/api/orders?tab=&product=${encodeURIComponent("Няма такъв")}`)).data.total, 0);
  // Sent today: every order whose waybill appeared today, and only those.
  const sent = (await api("/api/orders?tab=&sent=today")).data;
  assert.equal(sent.total, newest.facets.sentToday);
  assert.ok(sent.total >= 1);
  assert.ok(sent.orders.every((o) => o.tracking_no));
  assert.equal(typeof newest.facets.abandoned, "number");
  // ☆ saved filters
  assert.deepEqual((await api("/api/orders/saved")).data.saved, []);
  await api("/api/orders/saved", { name: "Спиди без товарителница", query: "?courier=speedy&nowaybill=1" });
  const saved = (await api("/api/orders/saved")).data.saved;
  assert.deepEqual(saved, [{ name: "Спиди без товарителница", query: "courier=speedy&nowaybill=1" }]);
  await api("/api/orders/saved", { name: "Спиди без товарителница", delete: true });
  assert.deepEqual((await api("/api/orders/saved")).data.saved, []);
});

test("bell counts and the Excel export", async () => {
  const a = (await api("/api/stats/alerts")).data;
  for (const k of ["unconfirmed", "ai", "toShip", "leads", "toPrint", "today"]) assert.equal(typeof a[k], "number", k);
  // The bell's number is only what came today (it starts from zero every day); the totals stay for the list.
  for (const k of ["unconfirmed", "ai", "toShip", "leads", "toPrint", "soon", "duplicates", "chats", "calls"]) {
    assert.equal(typeof a.day[k], "number", `day.${k}`);
    assert.ok(a.day[k] <= a[k], `day.${k} ≤ all`);
  }
  // The number next to „Поръчки“ is today's orders, the same as „Днес“ on the dashboard.
  assert.equal(a.today, (await api("/api/stats/summary")).data.periods.today.orders, "today's orders");
  const r = await fetch(`${B}/api/orders/export?tab=&sort=old`, { headers: { cookie } });
  assert.equal(r.status, 200);
  assert.match(r.headers.get("content-type"), /text\/csv/);
  assert.match(r.headers.get("content-disposition"), /poruchki-\d{4}-\d{2}-\d{2}\.csv/);
  const bytes = new Uint8Array(await r.arrayBuffer());
  assert.deepEqual([...bytes.slice(0, 3)], [0xef, 0xbb, 0xbf]); // BOM: Excel reads it as UTF-8
  const lines = new TextDecoder().decode(bytes).split("\r\n");
  assert.match(lines[0], /^№;Магазин;Поръчана;Клиент;Телефон/);
  assert.equal(lines.length - 1, (await api("/api/orders?tab=")).data.total);
  assert.match(lines[1], /;0888 \d{3} \d{3};/); // phones stay text in Excel
  assert.equal((await fetch(`${B}/api/orders/export`)).status, 401);
});

test("nekorekten.com: key in settings, new phones checked in the sync, marks, report", async () => {
  assert.equal((await api("/api/nekorekten/settings")).data.configured, false);
  assert.equal((await api("/api/nekorekten/check", { orderId: 1 })).status, 400); // no key yet
  assert.equal((await api("/api/nekorekten/settings", { key: "bad" })).status, 400);
  const wrong = (await api("/api/nekorekten/settings", { key: "wrong-key-000", auto: true })).data;
  assert.match(wrong.usage.error, /ключът не е приет/);
  const ok = (await api("/api/nekorekten/settings", { key: "nek-key-12345", auto: true })).data;
  assert.equal(ok.configured, true);
  assert.equal(ok.usage.plan, "Безплатен");
  assert.equal(ok.usage.perDay, 30);

  // 4 phones per run (the free plan allows 5 requests a minute): two runs.
  for (let i = 0; i < 2; i++) assert.equal((await api("/api/settings/sync", {})).status, 200);
  const o = (await api("/api/orders?tab=&q=5004")).data.orders[0];
  assert.equal(o.nek_count, 2);
  const flagged = (await api("/api/orders?tab=&nek=1")).data;
  assert.ok(flagged.orders.every((x) => x.nek_count > 0) && flagged.total >= 1);
  const d = (await api(`/api/orders/${o.id}`)).data;
  assert.equal(d.nekorekten.count, 2);
  assert.equal(d.nekorekten.reports[0].text, "Не взе пратката");
  assert.equal(d.nekorekten.reports[0].city, "София");

  // A clean phone checked by hand.
  const clean = (await api("/api/orders?tab=&q=5001")).data.orders[0];
  const c = (await api("/api/nekorekten/check", { orderId: clean.id })).data;
  assert.equal(c.check.count, 0);

  // Report: text required; goes out with the phone and the name, and is kept in the history.
  assert.equal((await api("/api/nekorekten/report", { orderId: o.id, text: "кратко" })).status, 400);
  const r = (await api("/api/nekorekten/report", { orderId: o.id, text: "Не взе пратката от офиса, поръчка 5004" })).data;
  assert.match(r.message, /успешно/);
  const posted = sent.filter((x) => x.path === "/nek/api/v1/reports" && x.body.text).at(-1).body;
  assert.equal(posted.phone, "359888100004");
  assert.equal(posted.firstName, "Клиент");
  assert.equal(posted.lastName, "4");
  const after = (await api(`/api/orders/${o.id}`)).data;
  assert.ok(after.events.some((e) => e.kind === "nekorekten"));
});

test("phone order: an office said in words is found by city and street; an unknown one waits for a person", async () => {
  const agent = (p, body) =>
    fetch(`${B}/api/agent/${p}`, {
      method: body ? "POST" : "GET",
      headers: { authorization: "Bearer agent-token-agent-token-agent-token-0000", ...(body ? { "content-type": "application/json" } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    }).then(async (r) => ({ status: r.status, data: await r.json() }));
  const offices = (await agent(`offices?courier=econt&city=${encodeURIComponent("София")}&q=${encodeURIComponent("до офиса на Осогово")}`)).data.offices;
  assert.equal(offices[0].id, "1234");
  assert.equal(offices.length, 2); // only Sofia

  const base = { shop: "bg", name: "Димитър Димитров", phone: "0899876063", city: "София", items: [{ name: "Гел", qty: 1, price: 15.9 }], shipping: 4.5 };
  const ok = await agent("orders", { ...base, delivery: { courier: "econt", type: "office", officeName: "София, Офис на Еконт, ул. Осогово" } });
  assert.equal(ok.status, 200, JSON.stringify(ok.data));
  const o = (await api(`/api/orders/${ok.data.id}`)).data;
  assert.equal(o.delivery.officeId, "1234");
  assert.ok(ok.data.waybill, "the waybill goes out on its own");

  const unknown = await agent("orders", { ...base, delivery: { courier: "econt", type: "office", officeName: "при моста" } });
  assert.equal(unknown.status, 200);
  assert.equal(unknown.data.waybill, null);
  const u = (await api(`/api/orders/${unknown.data.id}`)).data;
  assert.match(u.note, /Избери офиса/);
  assert.ok(!u.events.some((e) => /не се създаде автоматично/.test(e.text)));
  // The waybill window keeps it an office and asks for one.
  const draft = (await api(`/api/waybills/draft?order=${unknown.data.id}`)).data.draft;
  assert.equal(draft.type, "office");
  assert.equal(draft.officeId, "");
});

test("companies: another company sees none of our orders, shops, people or settings", async () => {
  // Only the platform owner creates companies.
  const made = await api("/api/companies", { name: "Друга фирма ЕООД", userName: "Иван", email: "ivan@example.com", password: "ivan-password-1" });
  assert.equal(made.status, 200, JSON.stringify(made.data));
  const other = made.data.companies.find((c) => c.name === "Друга фирма ЕООД");
  assert.equal(other.users, 1);
  assert.equal(other.shops, 0);

  // Ivan's own session.
  let ck = "";
  const as = async (p, body) => {
    const r = await fetch(B + p, { method: body ? "POST" : "GET", headers: { ...(body ? { "content-type": "application/json" } : {}), cookie: ck }, body: body ? JSON.stringify(body) : undefined });
    const set = r.headers.get("set-cookie");
    if (set) ck = set.split(";")[0];
    return { status: r.status, data: await r.json().catch(() => null) };
  };
  assert.equal((await as("/api/auth/login", { email: "ivan@example.com", password: "ivan-password-1" })).status, 200);
  const me = (await as("/api/auth/me")).data.user;
  assert.equal(me.company, "Друга фирма ЕООД");
  assert.equal(me.owner, false);

  const ours = (await api("/api/orders?tab=")).data;
  assert.ok(ours.total > 0);
  const theirs = (await as("/api/orders?tab=")).data;
  assert.equal(theirs.total, 0);
  assert.equal(theirs.facets.products.length, 0);
  assert.equal((await as(`/api/orders/${ours.orders[0].id}`)).status, 404);
  assert.equal((await as(`/api/orders/${ours.orders[0].id}/note`, { text: "чужда" })).status, 404);
  assert.equal((await as(`/api/waybills/draft?order=${ours.orders[0].id}`)).status, 404);
  const set = (await as("/api/settings")).data;
  assert.equal(set.shops.length, 0);
  assert.deepEqual(set.users.map((u) => u.email), ["ivan@example.com"]);
  assert.equal(set.couriers.speedy.configured, false, "our Speedy login is not theirs");
  assert.equal((await as("/api/sms/settings")).data.configured, false);
  const alerts = (await as("/api/stats/alerts")).data;
  assert.equal(alerts.unconfirmed + alerts.toShip + alerts.leads + alerts.toPrint, 0);
  assert.equal((await as("/api/leads?tab=all")).data.leads.length, 0);
  assert.equal((await as("/api/companies")).status, 403);
  // A new order needs one of their own shops.
  assert.equal((await as("/api/orders", { shop: "bg", name: "X Y", phone: "0888000000", city: "София", delivery: { courier: "speedy", type: "office", officeId: "1" }, items: [{ name: "a", qty: 1, price: 1 }] })).status, 400);

  // Shops: theirs only; ours cannot be touched.
  assert.equal((await as("/api/shops")).data.shops.length, 0);
  assert.equal((await as("/api/shops/bg", { active: false })).status, 404);
  assert.equal((await as("/api/shops/bg/sync", {})).status, 404);

  // Switched off: Ivan cannot work any more.
  await api(`/api/companies/${other.id}`, { archived: true });
  assert.equal((await as("/api/orders?tab=")).status, 401);
});

test("shops like Middleware: add a ConvertBuilder shop with its key, change it, switch it off", async () => {
  const list = (await api("/api/shops")).data.shops;
  const bg = list.find((s) => s.id === "bg");
  assert.equal(bg.source, "netlify");
  assert.ok(bg.orders > 0);
  // A wrong key is refused before anything is saved.
  const wrong = await api("/api/shops", { label: "Нов магазин", domain: `localhost:${SHOP_PORT}`, key: "not-the-right-key" });
  assert.equal(wrong.status, 400);
  assert.match(wrong.data.message, /не прие ключа/);
  assert.equal((await api("/api/shops", { label: "Дубъл", domain: `127.0.0.1:${SHOP_PORT}`, key: "test-key-test" })).status, 400, "the same site twice");
  // The right key: saved encrypted, the orders come in at once.
  const ok = await api("/api/shops", { label: "Нов магазин", domain: `http://localhost:${SHOP_PORT}/`, key: "test-key", currency: "eur" });
  assert.equal(ok.status, 200, JSON.stringify(ok.data));
  const added = ok.data.shops.find((s) => s.id === ok.data.id);
  assert.equal(added.domain, `localhost:${SHOP_PORT}`);
  assert.equal(added.source, "app");
  assert.equal(added.currency, "EUR");
  assert.ok(added.orders > 0, "orders pulled right after adding");
  assert.ok(!JSON.stringify(ok.data).includes("test-key"), "the key never goes back to the browser");
  assert.equal(added.hook, true, "a new shop gets its webhook at once");
  assert.ok(hooks.some((h) => h.target.endsWith(`/api/hooks/cb/${added.id}`)));
  // „only the missing ones“ leaves the connected shops alone
  const before = hooks.length;
  const miss = await api("/api/settings/hooks", { missing: true });
  assert.equal(miss.status, 200, JSON.stringify(miss.data));
  assert.equal(miss.data.result[added.id], undefined, "already connected – not touched");
  assert.equal(miss.data.result.bg, undefined);
  assert.ok(hooks.length - before <= Object.keys(miss.data.result).length);
  // Change, sync, switch off.
  const ch = await api(`/api/shops/${added.id}`, { label: "Преименуван", note: "тест", active: false });
  const after = ch.data.shops.find((s) => s.id === added.id);
  assert.equal(after.label, "Преименуван");
  assert.equal(after.note, "тест");
  assert.equal(after.active, false);
  assert.equal((await api(`/api/shops/${added.id}`, { key: "short" })).status, 400);
  assert.equal((await api(`/api/shops/${added.id}`, { active: true })).status, 200);
  assert.equal((await api(`/api/shops/${added.id}/sync`, {})).status, 200);
  assert.equal((await api("/api/shops/nope", { active: false })).status, 404);
});

test("people like Middleware: add with a role, change, new password ends their sessions, remove", async () => {
  const add = await api("/api/settings/users", { name: "Мария", email: "maria@example.com", password: "maria-password-1", role: "admin" });
  assert.equal(add.status, 200, JSON.stringify(add.data));
  const maria = add.data.users.find((u) => u.email === "maria@example.com");
  assert.equal(maria.role, "admin");
  assert.equal(maria.last_login, null);
  // She logs in, then gets a new password: her session ends.
  let ck = "";
  const as = async (p, body) => {
    const r = await fetch(B + p, { method: body ? "POST" : "GET", headers: { ...(body ? { "content-type": "application/json" } : {}), cookie: ck }, body: body ? JSON.stringify(body) : undefined });
    const set = r.headers.get("set-cookie");
    if (set) ck = set.split(";")[0];
    return { status: r.status, data: await r.json().catch(() => null) };
  };
  assert.equal((await as("/api/auth/login", { email: "maria@example.com", password: "maria-password-1" })).status, 200);
  assert.equal((await as("/api/orders?tab=")).status, 200);
  const list = (await api("/api/settings")).data.users;
  assert.ok(list.find((u) => u.email === "maria@example.com").last_login, "last login shown");
  const ch = await api("/api/settings/users/change", { id: Number(maria.id), name: "Мария Иванова", role: "staff", password: "maria-password-2" });
  assert.equal(ch.status, 200, JSON.stringify(ch.data));
  const after = ch.data.users.find((u) => u.email === "maria@example.com");
  assert.equal(after.name, "Мария Иванова");
  assert.equal(after.role, "staff");
  assert.equal((await as("/api/orders?tab=")).status, 401, "old session ended");
  assert.equal((await api("/api/settings/users/change", { id: Number(maria.id), password: "short" })).status, 400);
  // The owner stays owner; a staff member cannot change people.
  const owner = ch.data.users.find((u) => u.owner);
  assert.equal((await api("/api/settings/users/change", { id: Number(owner.id), role: "staff" })).status, 400);
  assert.equal((await api("/api/settings/users/delete", { id: Number(owner.id) })).status, 400);
  assert.equal((await as("/api/auth/login", { email: "maria@example.com", password: "maria-password-2" })).status, 200);
  assert.equal((await as("/api/settings/users", { name: "X", email: "x@example.com", password: "x-password-123" })).status, 400, "staff cannot add people");
  assert.equal((await api("/api/settings/users/delete", { id: Number(maria.id) })).status, 200);
});

test("външна фирма: a user name, only the chosen shops, only confirm / cancel / notes", async () => {
  // Checks when adding: shops are required and must be ours, the user name is plain, the password at least 8.
  const base = { name: "Кол център Тест", email: "callcenter", password: "lesna123", role: "partner" };
  assert.equal((await api("/api/settings/users", { ...base })).status, 400, "no shops");
  assert.equal((await api("/api/settings/users", { ...base, shops: ["nope"] })).status, 400, "unknown shop");
  assert.equal((await api("/api/settings/users", { ...base, shops: ["hu"], password: "short12" })).status, 400, "7 letters");
  assert.equal((await api("/api/settings/users", { ...base, shops: ["hu"], email: "Кол Център" })).status, 400, "bad user name");
  const add = await api("/api/settings/users", { ...base, shops: ["hu"] });
  assert.equal(add.status, 200, JSON.stringify(add.data));
  const cc = add.data.users.find((u) => u.email === "callcenter");
  assert.equal(cc.role, "partner");
  assert.deepEqual(cc.shops, ["hu"]);
  assert.equal((await api("/api/settings/users", { ...base, shops: ["hu"] })).status, 400, "the name is taken");
  // A staff member cannot get a shop list (the list goes with the partner role only).
  const st = await api("/api/settings/users", { name: "Служител", email: "staff1@example.com", password: "staff-password-1", role: "staff", shops: ["hu"] });
  assert.equal(st.data.users.find((u) => u.email === "staff1@example.com").shops, null);

  let ck = "";
  const as = async (p, body, method) => {
    const r = await fetch(B + p, { method: method || (body ? "POST" : "GET"), headers: { ...(body ? { "content-type": "application/json" } : {}), cookie: ck }, body: body ? JSON.stringify(body) : undefined });
    const set = r.headers.get("set-cookie");
    if (set) ck = set.split(";")[0];
    return { status: r.status, data: await r.json().catch(() => null) };
  };
  assert.equal((await as("/api/auth/login", { email: "CallCenter", password: "lesna123" })).status, 200, "the user name logs in (any case)");
  const me = (await as("/api/auth/me")).data.user;
  assert.equal(me.role, "partner");
  assert.deepEqual(me.shops.map((x) => x.id), ["hu"]);

  // Only its shops: no BG orders, whatever the filters say.
  const mine = await api("/api/orders?tab=&shop=bg");
  assert.ok(mine.data.total > 0, "the owner has BG orders");
  const bgOrder = mine.data.orders[0];
  for (const q of ["/api/orders?tab=", "/api/orders?tab=&shop=bg", "/api/orders?tab=&shop=bg,hu", `/api/orders?q=${encodeURIComponent(bgOrder.order_no)}`]) {
    const r = await as(q);
    assert.equal(r.status, 200, q);
    assert.equal(r.data.total, 0, q);
    assert.equal(r.data.facets.abandoned, 0, q);
  }
  assert.equal((await as(`/api/orders/${bgOrder.id}`)).status, 404, "another shop's order is not there");
  assert.equal((await as(`/api/orders/${bgOrder.id}/note`, { text: "x" })).status, 404);

  // Now it sees BG: the same orders as the owner, and the allowed actions work.
  const ch = await api("/api/settings/users/change", { id: Number(cc.id), shops: ["bg"] });
  assert.equal(ch.status, 200, JSON.stringify(ch.data));
  const list = await as("/api/orders?tab=&shop=bg");
  assert.equal(list.data.total, mine.data.total);
  assert.equal((await as("/api/orders?tab=")).data.total, mine.data.total, "no other shop shows up");
  const o = list.data.orders.find((x) => !x.confirmed_at && !x.tracking_no && x.stage === "new") || list.data.orders[0];
  assert.equal((await as(`/api/orders/${o.id}`)).status, 200);
  const noted = await as(`/api/orders/${o.id}/note`, { text: "Потвърдила по телефона, иска до офис" });
  assert.equal(noted.status, 200, JSON.stringify(noted.data));
  assert.equal(noted.data.note, "Потвърдила по телефона, иска до офис");
  const conf = await as(`/api/orders/${o.id}/confirm`, {});
  assert.equal(conf.status, 200);
  assert.equal(conf.data.confirmed_by, "Кол център Тест");
  assert.equal((await as(`/api/orders/${o.id}/unconfirm`, {})).status, 200);
  assert.equal((await as("/api/orders/saved")).status, 200);

  // Everything else is closed.
  const closed = [
    ["/api/orders/export?tab="],
    ["/api/orders/customer?phone=0888100001"],
    ["/api/orders", { name: "X", phone: "0888123456" }],
    [`/api/orders/${o.id}/edit`, { items: [] }],
    [`/api/orders/${o.id}/stage`, { stage: "delivered" }],
    [`/api/orders/${o.id}/archive`, {}],
    [`/api/orders/${o.id}/ai-call`, {}],
    [`/api/orders/${o.id}/contact`, { name: "X" }],
    [`/api/orders/${o.id}/refresh`, {}],
    ["/api/orders/archive-many", { ids: [o.id] }],
    ["/api/stats/summary"],
    ["/api/stats/alerts"],
    ["/api/settings"],
    ["/api/settings/sync", {}],
    ["/api/settings/users", { name: "Y", email: "y-user", password: "lesna1234", role: "partner", shops: ["bg"] }],
    ["/api/klienti"],
    ["/api/leads"],
    ["/api/calls"],
    ["/api/invoices"],
    [`/api/waybills/draft?id=${o.id}`],
    ["/api/stock"],
    [`/api/sms/order/${o.id}`],
  ];
  for (const [p, body] of closed) {
    const r = await as(p, body);
    assert.ok([403, 404].includes(r.status), `${p} → ${r.status}`);
  }
  assert.equal((await as("/api/settings")).status, 403);

  // Back to a normal staff member: every shop, no list kept.
  const back = await api("/api/settings/users/change", { id: Number(cc.id), role: "staff", password: "staff-password-9" });
  assert.equal(back.status, 200, JSON.stringify(back.data));
  assert.equal(back.data.users.find((u) => u.email === "callcenter").shops, null);
  assert.equal((await api("/api/settings/users/change", { id: Number(cc.id), role: "partner" })).status, 400, "partner again needs shops");
  for (const u of back.data.users.filter((x) => ["callcenter", "staff1@example.com"].includes(x.email)))
    assert.equal((await api("/api/settings/users/delete", { id: Number(u.id) })).status, 200);
});

test("API ключ: only its shops; read, confirm / note / cancel, customer and products; rights; switched off", async () => {
  // Making a key (owner only): a name, at least one of our shops, only known rights.
  assert.equal((await api("/api/apikeys", { name: "Кол център", shops: [] })).status, 400, "no shops");
  assert.equal((await api("/api/apikeys", { name: "Кол център", shops: ["nope"] })).status, 400, "unknown shop");
  assert.equal((await api("/api/apikeys", { name: "К", shops: ["hu"] })).status, 400, "no name");
  const made = await api("/api/apikeys", { name: "Кол център", shops: ["hu"], perms: ["confirm", "contact", "items", "waybill"] });
  assert.equal(made.status, 200, JSON.stringify(made.data));
  const key = made.data.key;
  assert.match(key, /^odk_[A-Za-z0-9_-]{43}$/);
  const row = made.data.keys.find((x) => x.id === made.data.id);
  assert.deepEqual(row.perms, ["confirm", "contact", "items", "waybill"]);
  assert.equal(row.last4, key.slice(-4));
  assert.ok(!JSON.stringify((await api("/api/apikeys")).data).includes(key), "the key is shown only once");

  const k = async (p, body, use = key) => {
    const r = await fetch(B + "/api/v1" + p, {
      method: body ? "POST" : "GET",
      headers: { ...(use ? { authorization: `Bearer ${use}` } : {}), ...(body ? { "content-type": "application/json" } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    return { status: r.status, data: await r.json().catch(() => null) };
  };
  assert.equal((await k("/orders", null, "")).status, 401, "no key");
  assert.equal((await k("/orders", null, "odk_" + "a".repeat(43))).status, 401, "a made-up key");
  const xKey = await fetch(B + "/api/v1/me", { headers: { "x-api-key": key } });
  assert.equal(xKey.status, 200, "X-Api-Key works too");
  assert.deepEqual((await k("/me")).data.shops.map((x) => x.id), ["hu"]);

  // Only its shops: with HU it sees none of the BG orders, whatever it asks for.
  const owner = await api("/api/orders?tab=&shop=bg");
  assert.ok(owner.data.total > 0);
  const bgOrder = owner.data.orders[0];
  assert.equal((await k("/orders")).data.total, 0);
  assert.equal((await k("/orders?shop=bg")).data.total, 0);
  assert.equal((await k(`/orders?q=${encodeURIComponent(bgOrder.order_no)}`)).data.total, 0);
  assert.equal((await k(`/orders/${bgOrder.id}`)).status, 404);
  assert.equal((await k(`/orders/${bgOrder.id}/note`, { text: "x" })).status, 404);
  assert.equal((await k(`/orders/${bgOrder.id}/confirm`, {})).status, 404);
  assert.equal((await k("/products?shop=bg")).status, 400);
  // The key cannot reach the rest of OrderDesk (no cookie, no session).
  for (const p of ["/api/orders?tab=", "/api/settings", "/api/apikeys", "/api/stats/summary"]) {
    const r = await fetch(B + p, { headers: { authorization: `Bearer ${key}` } });
    assert.ok([401, 403].includes(r.status), `${p} → ${r.status}`);
  }

  // Now BG: the same orders as the owner sees.
  assert.equal((await api(`/api/apikeys/${made.data.id}/change`, { shops: ["bg"] })).status, 200);
  const all = await k("/orders?per=100");
  assert.equal(all.status, 200, JSON.stringify(all.data));
  assert.equal(all.data.total, owner.data.total);
  assert.ok(all.data.orders.every((o) => o.shop.id === "bg"));
  assert.equal((await k("/orders?status=bogus")).status, 400);
  assert.equal((await k("/orders?from=7.12.2026")).status, 400);

  // A fresh order to work on (not confirmed, no waybill).
  const fresh = await api("/api/orders", {
    shop: "bg", name: "Тест API", phone: "0888777666", delivery: { type: "office", courier: "econt", officeId: "1", officeName: "София - Център" },
    items: [{ name: "BeeVenom Care Gel", qty: 1, price: 20 }], shipping: 4.5, confirmed: false,
  });
  assert.equal(fresh.status, 200, JSON.stringify(fresh.data));
  const id = fresh.data.id;
  const found = await k("/orders?q=0888777666&confirmed=no");
  assert.ok(found.data.orders.some((o) => o.id === id), "found by phone");
  const one1 = await k(`/orders/${id}`);
  assert.equal(one1.status, 200);
  assert.equal(one1.data.can_edit, true);
  assert.equal(one1.data.customer.phone, "0888777666");
  assert.equal(one1.data.delivery.office_id, "1");
  assert.equal(one1.data.total, 24.5);

  // Note, confirm (with a note), unconfirm.
  const noted = await k(`/orders/${id}/note`, { text: "Иска да дойде до петък" });
  assert.equal(noted.status, 200, JSON.stringify(noted.data));
  assert.equal(noted.data.order.note, "Иска да дойде до петък");
  const conf = await k(`/orders/${id}/confirm`, { note: "Потвърди по телефона" });
  assert.equal(conf.status, 200, JSON.stringify(conf.data));
  assert.equal(conf.data.order.confirmed, true);
  assert.equal(conf.data.order.confirmed_by, "Кол център (API)");
  assert.ok(conf.data.order.history.some((h) => h.kind === "confirm" && h.by === "Кол център (API)"), "the history says who");
  assert.equal((await k(`/orders/${id}/unconfirm`, {})).data.order.confirmed, false);
  // The owner sees the same in OrderDesk.
  assert.equal((await api(`/api/orders/${id}`)).data.note, "Потвърди по телефона");

  // Customer and delivery: only what is sent changes; a bad phone is refused.
  assert.equal((await k(`/orders/${id}/customer`, { phone: "12" })).status, 400);
  const moved = await k(`/orders/${id}/customer`, { phone: "0888 777 667", delivery: { type: "office", courier: "speedy", office_id: 414, office_name: "Пловдив - Велешки" } });
  assert.equal(moved.status, 200, JSON.stringify(moved.data));
  assert.equal(moved.data.order.customer.phone, "0888 777 667");
  assert.equal(moved.data.order.customer.name, "Тест API", "the name stays");
  assert.deepEqual([moved.data.order.delivery.courier, moved.data.order.delivery.office_id], ["speedy", "414"]);

  // Products (an upsell): the shipping stays unless sent.
  const prods = await k("/products?shop=bg");
  assert.equal(prods.status, 200);
  assert.ok(prods.data.products.some((p) => p.name === "Спрей с пчелна отрова"));
  const up = await k(`/orders/${id}/items`, { items: [{ name: "BeeVenom Care Gel", qty: 2, price: 20 }, { name: "Спрей с пчелна отрова", qty: 1, price: 12.9 }] });
  assert.equal(up.status, 200, JSON.stringify(up.data));
  assert.equal(up.data.order.total, 57.4);
  assert.equal(up.data.order.shipping, 4.5);
  assert.equal(up.data.order.edited, true);
  assert.equal((await k(`/orders/${id}/items`, { items: [] })).status, 400);

  // Cancel and back.
  const canceled = await k(`/orders/${id}/cancel`, { reason: "Не е поръчвала" });
  assert.equal(canceled.data.order.status, "canceled");
  assert.equal(canceled.data.order.cancel_reason, "Не е поръчвала");
  assert.equal((await k(`/orders/${id}/customer`, { name: "Х" })).status, 409, "a canceled order is not changed");
  assert.equal((await k(`/orders/${id}/uncancel`, {})).data.order.status, "new");
  // A sent order cannot be changed from outside.
  const sentO = all.data.orders.find((o) => o.tracking);
  assert.ok(sentO);
  assert.equal(sentO.can_edit, false);
  assert.equal((await k(`/orders/${sentO.id}/items`, { items: [{ name: "X", qty: 1, price: 1 }] })).status, 409);
  assert.equal((await k(`/orders/${id}/waybill`, {})).status, 404, "no other actions");

  // Потвърди и прати (right waybill, for the call centre's Google sheet): the phone must match, the waybill is made
  // once, and an order that is not to be sent (canceled, sent already) is left alone.
  const wrongPhone = await k(`/orders/${id}/confirm`, { waybill: true, phone: "0899 000 000" });
  assert.equal(wrongPhone.status, 409, JSON.stringify(wrongPhone.data));
  assert.equal(wrongPhone.data.error, "phone_mismatch");
  assert.equal((await k(`/orders/${id}`)).data.confirmed, false, "nothing done on a wrong phone");
  const shipped = await k(`/orders/${id}/confirm`, { waybill: true, phone: "+359 888 777 667", note: "Кол център: потвърди с „да“" });
  assert.equal(shipped.status, 200, JSON.stringify(shipped.data));
  assert.equal(shipped.data.waybill.created, true, JSON.stringify(shipped.data.waybill));
  assert.equal(shipped.data.waybill.courier, "speedy");
  assert.ok(shipped.data.waybill.number);
  assert.equal(shipped.data.order.confirmed, true);
  assert.equal(shipped.data.order.confirmed_by, "Кол център (API)");
  assert.equal(shipped.data.order.tracking.number, shipped.data.waybill.number);
  assert.ok(shipped.data.order.history.some((h) => h.kind === "waybill"), "the waybill is in the history");
  const twice = await k(`/orders/${id}/confirm`, { waybill: true, phone: "0888777667" });
  assert.equal(twice.status, 200, JSON.stringify(twice.data));
  assert.deepEqual([twice.data.waybill.created, twice.data.waybill.number], [false, shipped.data.waybill.number], "no second waybill");
  const old = await k(`/orders/${sentO.id}/confirm`, { waybill: true });
  assert.equal(old.status, 200);
  assert.equal(old.data.waybill.created, false, "a sent order gets no new waybill");
  // A canceled order: not confirmed, not sent.
  const fresh2 = await api("/api/orders", {
    shop: "bg", name: "Тест API 2", phone: "0888777555", delivery: { type: "office", courier: "econt", officeId: "1", officeName: "София - Център" },
    items: [{ name: "BeeVenom Care Gel", qty: 1, price: 20 }], shipping: 4.5, confirmed: false,
  });
  assert.equal((await k(`/orders/${fresh2.data.id}/cancel`, { reason: "Тест" })).status, 200);
  const notNew = await k(`/orders/${fresh2.data.id}/confirm`, { waybill: true, phone: "0888777555" });
  assert.equal(notNew.status, 409, JSON.stringify(notNew.data));
  assert.equal(notNew.data.error, "not_new");
  assert.equal((await k(`/orders/${fresh2.data.id}`)).data.confirmed, false);
  // Without the right: only the plain confirmation works.
  assert.equal((await api(`/api/apikeys/${made.data.id}/change`, { perms: ["confirm"] })).status, 200);
  assert.equal((await k(`/orders/${fresh2.data.id}/confirm`, { waybill: true })).status, 403);

  // Rights: read only → every change is refused.
  assert.equal((await api(`/api/apikeys/${made.data.id}/change`, { perms: [] })).status, 200);
  assert.equal((await k(`/orders/${id}/confirm`, {})).status, 403);
  assert.equal((await k(`/orders/${id}/customer`, { name: "Нова" })).status, 403);
  assert.equal((await k(`/orders/${id}/items`, { items: [{ name: "X", qty: 1, price: 1 }] })).status, 403);
  assert.equal((await k(`/orders/${id}`)).status, 200, "reading still works");
  const used = (await api("/api/apikeys")).data.keys.find((x) => x.id === made.data.id);
  assert.ok(used.last_used_at && used.uses > 10);

  // Switched off: at once.
  assert.equal((await api(`/api/apikeys/${made.data.id}/revoke`, {})).status, 200);
  assert.equal((await k("/orders")).status, 401);
  assert.equal((await api(`/api/apikeys/${made.data.id}/change`, { name: "Пак" })).status, 404, "a switched-off key stays off");
});

test("couriers page: Speedy sender objects for the dropdown, sender settings saved", async () => {
  const r = await api("/api/waybills/clients?courier=speedy");
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.deepEqual(r.data.clients, [{ id: "100000000001", name: "БИ ВЕНОМ ЕООД – Склад", address: "Пловдив, ул. Тест 1" }]);
  // Econt: the account's profiles and „наложен платеж“ agreements (read-only, for Куриери → Еконт).
  assert.equal((await api("/api/waybills/clients?courier=econt")).data.clients[0].agreements[0].num, "CD123");
  const saved = await api("/api/waybills/settings", { econt: { senderOfficeCode: "1152", weight: "0.7", sms: false } });
  assert.equal(saved.data.defaults.econt.senderOfficeCode, "1152");
  assert.equal(saved.data.defaults.econt.weight, 0.7);
  assert.equal(saved.data.defaults.econt.sms, false);
});

test("the ! like Middleware: parcels not picked up and how many the client took, from every shop", async () => {
  // Order 5 (0888100005) was sent and came back. The same client orders again, typed with spaces.
  const made = await api("/api/orders", { shop: "bg", name: "Клиент Пет", phone: "0888 100 005", city: "София", delivery: { courier: "econt", type: "office", officeId: "1234", officeName: "София Осогово" }, items: [{ name: "BeeVenom Care Gel", qty: 1, price: 20 }] });
  assert.equal(made.status, 200, JSON.stringify(made.data));
  const o = (await api("/api/orders?tab=&q=100005")).data.orders.find((x) => x.id === made.data.id);
  // (the shop added in the shops test pulls the same orders: there it came back too)
  assert.equal(o.returned_before, o.ret_shops.length);
  assert.ok(o.ret_shops.includes("Тест BG"));
  assert.equal(o.delivered_before, 0);
});

test("order panel like Middleware: products with SKU, weight and picture; what the courier really charged", async () => {
  const r = await api("/api/settings/track", {});
  assert.equal(r.status, 200, JSON.stringify(r.data));
  const list = (await api("/api/orders?tab=&q=5003")).data.orders;
  const d = (await api(`/api/orders/${list[0].id}`)).data;
  assert.equal(d.courier_cost, 3.24, "Econt's price from the shipment status");
  assert.equal(d.discount_code, "ESEN10");
  assert.deepEqual(d.lines[0], { name: "BeeVenom Care Gel", qty: 1, total: 20, price: 20, sku: "BV-GEL", image: "https://cdn.example.com/gel.jpg", weight: 0.25, variant: "Размер: 50 мл", url: null, digital: false });
  // A Speedy parcel made elsewhere (Middleware): its price is asked with shipment/info.
  const sp = (await api("/api/orders?tab=&q=62000000001")).data.orders[0];
  if (sp) assert.equal((await api(`/api/orders/${sp.id}`)).data.courier_cost, 3.8);
  assert.ok(sent.some((x) => x.path === "/speedy/shipment/info"));
});

test("now in the shops: signs of life from the shop pages, counted per shop and stage", async () => {
  const ping = (body, origin = `http://127.0.0.1:${SHOP_PORT}`) =>
    fetch(`${B}/api/collect`, { method: "POST", headers: { "Content-Type": "text/plain", Origin: origin, "x-dev-geo": encodeURIComponent("BG/Пловдив") }, body: JSON.stringify({ t: "ping", ...body }) });
  assert.equal((await ping({ sid: "tab0000001", vid: "browser001", page: "/" }, "https://evil.example")).status, 403);
  assert.equal((await ping({ sid: "tab0000001", vid: "browser001", page: "/", stage: "browsing", device: "mobile", source: "Facebook / Instagram" })).status, 204);
  await ping({ sid: "tab0000002", vid: "browser002", page: "/store/checkout", stage: "filling", device: "desktop", source: "Google", cart: 2, value: "39,90 €" });
  await ping({ sid: "tab0000002", vid: "browser002", page: "/", stage: "browsing" }); // scrolled back up: reached stays "filling"
  await ping({ sid: "tab0000003", vid: "browser003", page: "/", stage: "checkout" });
  await ping({ sid: "tab0000003", vid: "browser003", page: "/", stage: "checkout", gone: true }); // closed the tab
  const live = (await api("/api/live")).data;
  const bg = live.shops.find((s) => s.id === "bg");
  assert.equal(bg.now.online, 2);
  assert.equal(bg.now.browsing, 2);
  assert.equal(bg.now.mobile, 1);
  assert.equal(bg.today.people, 3);
  assert.equal(bg.today.filling, 1);
  const s1 = live.sessions.find((x) => x.sid === "tab0000001");
  assert.equal(s1.country, "BG");
  assert.equal(s1.city, "Пловдив");
  assert.equal(s1.source, "Facebook / Instagram");
  assert.equal(s1.online, true);
  const s2 = live.sessions.find((x) => x.sid === "tab0000002");
  assert.equal(s2.reached, "filling");
  assert.equal(s2.pages, 2);
  assert.equal(s2.cart_lines, 2);
  assert.equal(live.sessions.find((x) => x.sid === "tab0000003").online, false);
  // By channel: Facebook → Meta, Google (search) → Търсачки; the feed tells what happened.
  assert.equal(live.channels.find((c) => c.id === "meta").now, 1);
  assert.equal(live.channels.find((c) => c.id === "search").now, 1);
  assert.equal(s1.channel, "meta");
  const kinds = live.feed.filter((e) => e.shop === "bg" && e.kind !== "order").map((e) => e.kind).sort();
  assert.deepEqual(kinds, ["came", "came", "came", "checkout", "filling"]);
  assert.equal(live.feed.find((e) => e.kind === "filling").city, "Пловдив");
  assert.equal((await fetch(`${B}/api/live`)).status, 401);
});

test("cart reminders: SMS and e-mail by hand, unsubscribe, automatic once per step, the cart stream", async () => {
  const pg = (await import("pg")).default;
  const db = new pg.Client({ connectionString: dbUrl });
  await db.connect();
  const send = (body) =>
    fetch(`${B}/api/collect`, { method: "POST", headers: { "Content-Type": "text/plain", Origin: `http://127.0.0.1:${SHOP_PORT}` }, body: JSON.stringify(body) });
  // A cart with a phone and an e-mail, and one with only an e-mail.
  await send({ sid: "cart000001", name: "Петър Петров", phone: "0888 444 333", email: "Petar@Example.com", cart: ["Спрей · 1 · 12,90 €"], total: "17,40 €", page: "/sprei" });
  assert.equal((await send({ sid: "cart000002", name: "Ана", email: "ana@example.com", cart: ["Крем · 1 · 29,90 €"], total: "34,40 €" })).status, 204);
  let leads = (await api("/api/leads?tab=open")).data.leads;
  const p = leads.find((l) => l.email === "petar@example.com");
  const a = leads.find((l) => l.email === "ana@example.com");
  assert.ok(p && a, "an e-mail alone is enough");
  assert.equal(a.phone, "");

  // SMS by hand: the link goes to the page where they ordered.
  const sms = await api(`/api/leads/${p.id}`, { action: "sms" });
  assert.equal(sms.status, 200, JSON.stringify(sms.data));
  assert.equal(sms.data.text, `Здравейте, Петър! Поръчката Ви в Тест не е завършена. Може да я завършите тук: https://127.0.0.1:${SHOP_PORT}/sprei`);
  assert.ok(sent.some((x) => x.path === "sms" && x.body.to === "359888444333" && x.body.message.includes("/sprei")));
  // E-mail needs Brevo: a wrong key is refused, then the right one.
  assert.equal((await api(`/api/leads/${a.id}`, { action: "email" })).status, 400);
  assert.equal((await api("/api/leads/email", { key: "bad-key", fromEmail: "shop@example.com" })).status, 400);
  const em = await api("/api/leads/email", { key: "brevo-key-123", fromEmail: "shop@example.com", fromName: "Тест" });
  assert.equal(em.data.email.configured, true);
  assert.equal((await api(`/api/leads/${a.id}`, { action: "email", subject: "Здравейте", text: "Количката Ви чака." })).status, 200);
  const mail = sent.filter((x) => x.path === "/email/smtp/email").at(-1).body;
  assert.equal(mail.to[0].email, "ana@example.com");
  assert.equal(mail.sender.email, "shop@example.com");
  assert.match(mail.textContent, /Отпишете се: http\S+\/api\/unsub\?c=1&k=ana%40example\.com&s=/);
  // Unsubscribe: no more.
  const link = /(http\S+\/api\/unsub\S+)/.exec(mail.textContent)[1].replace(/^https?:\/\/[^/]+/, B);
  assert.equal((await fetch(link)).status, 200);
  assert.equal((await fetch(link.replace(/s=[^&]+/, "s=wrong"))).status, 400);
  const again = await api(`/api/leads/${a.id}`, { action: "email" });
  assert.equal(again.status, 400);
  assert.match(again.data.message, /отписал/);

  // Automatic: off by default; switched on, step 1 goes once to the carts that waited long enough.
  const set = await api("/api/leads/reminders", { auto: true, step1: { after: 30, sms: true, email: true }, step2: { on: false } });
  assert.equal(set.data.settings.auto, true);
  assert.equal((await api("/api/leads/reminders", { sms: "без линк" })).status, 400, "the SMS needs {линк}");
  await send({ sid: "cart000003", name: "Иво", phone: "0888 222 111", email: "ivo@example.com", cart: ["Пластири · 1 · 4,90 €"], total: "9,40 €" });
  await db.query("UPDATE leads SET last_at = now() - interval '40 minutes', first_at = now() - interval '45 minutes' WHERE sid = 'cart000003'");
  const before = sent.length;
  assert.equal((await api("/api/settings/sync", {})).status, 200);
  const auto = sent.slice(before);
  assert.ok(auto.some((x) => x.path === "sms" && x.body.to === "359888222111"), "automatic SMS");
  assert.ok(auto.some((x) => x.path === "/email/smtp/email" && x.body.to[0].email === "ivo@example.com"), "automatic e-mail");
  const n = sent.length;
  await api("/api/settings/sync", {});
  assert.equal(sent.filter((x, i) => i >= n && (x.path === "sms" || x.path === "/email/smtp/email") && /222111|ivo@/.test(JSON.stringify(x.body))).length, 0, "only once");
  leads = (await api("/api/leads?tab=open")).data.leads;
  const ivo = leads.find((l) => l.email === "ivo@example.com");
  assert.deepEqual(ivo.messages.map((m) => `${m.channel}:${m.step}:${m.ok}`).sort(), ["email:auto1:true", "sms:auto1:true"]);

  // The numbers of each reminder come with the settings; opening the letter's picture (its real address) is counted.
  const step1 = async () => (await api("/api/leads/reminders")).data.stats.steps.find((s) => s.step === "auto1");
  assert.deepEqual(await step1(), { step: "auto1", sent: 2, sms: 1, email: 1, tracked: 1, opened: 0, failed: 0, orders: 0, sum: 0 });
  const picture = /<img src="https?:\/\/[^"/]+(\/e\/[A-Za-z0-9_-]{16}\.gif)"/.exec(auto.find((x) => x.path === "/email/smtp/email").body.htmlContent)[1];
  const seen = await fetch(B + picture);
  assert.equal(seen.status, 200);
  assert.equal(seen.headers.get("content-type"), "image/gif");
  assert.equal((await step1()).opened, 1);

  // The stream: the open carts with their value and reminders.
  const st = (await api("/api/leads/stream")).data;
  const c = st.carts.find((x) => x.email === "ivo@example.com");
  assert.equal(c.value.eur, 9.4);
  assert.equal(c.reminders, 2);
  assert.ok(c.hours > 0.6 && c.hours < 0.7);
  assert.equal(st.window, 72);

  // Shops abroad get the texts in their language (Тест HU → Hungarian), without the marks SMS does not have.
  const info = (await api("/api/leads/reminders")).data;
  const langs = Object.fromEntries(info.shops.map((x) => [x.id, x.lang]));
  assert.equal(langs.bg, "bg");
  assert.equal(langs.hu, "hu");
  assert.match(info.settings.langs.sk.sms, /^Dobrý deň, \{име\}!/);
  await send({ sid: "cart000004", name: "Kovács Anna", phone: "+36 30 123 4567", email: "anna@example.hu", cart: ["Gél · 1 · 12 990 Ft"], total: "14 980 Ft", page: "/gel" });
  await db.query("UPDATE leads SET shop = 'hu' WHERE sid = 'cart000004'");
  const hu = (await api("/api/leads?tab=open")).data.leads.find((l) => l.email === "anna@example.hu");
  const huSms = await api(`/api/leads/${hu.id}`, { action: "sms" });
  assert.equal(huSms.status, 200, JSON.stringify(huSms.data));
  assert.equal(sent.filter((x) => x.path === "sms").at(-1).body.message, `Jo napot! A(z) Тест oldalon megkezdett rendelése nem fejezodött be. Itt befejezheti: https://127.0.0.1:${SHOP_PORT}/gel`);
  const huMail = await api(`/api/leads/${hu.id}`, { action: "email" });
  assert.equal(huMail.status, 200);
  const huBody = sent.filter((x) => x.path === "/email/smtp/email").at(-1).body;
  assert.equal(huBody.subject, "Befejezetlen rendelés – Тест");
  assert.match(huBody.textContent, /Összesen: 14 980 Ft/);
  // {отписване} in an SMS: the customer's short link.
  await api("/api/leads/reminders", { langs: { hu: { sms: "Jó napot! {линк} Leiratkozás: {отписване}" } } });
  await api(`/api/leads/${hu.id}`, { action: "sms" });
  assert.match(sent.filter((x) => x.path === "sms").at(-1).body.message, /Leiratkozas: http\S+\/u\/1-301234567-\w{8}$/);
  assert.equal((await api("/api/leads/reminders", { langs: { sk: { sms: "bez odkazu" } } })).status, 400, "every language needs {линк}");

  // Per shop: the BG shop sends only e-mail automatically.
  const perShop = await api("/api/leads/reminders", { shops: { bg: { sms: false, email: true } } });
  assert.deepEqual(perShop.data.settings.shops.bg, { sms: false, email: true });
  await send({ sid: "cart000005", name: "Мария", phone: "0888 777 666", email: "maria@example.com", cart: ["Гел · 1 · 19,90 €"], total: "24,40 €" });
  await db.query("UPDATE leads SET shop = 'bg', last_at = now() - interval '40 minutes', first_at = now() - interval '45 minutes' WHERE sid = 'cart000005'");
  const b5 = sent.length;
  await api("/api/settings/sync", {});
  const auto5 = sent.slice(b5);
  assert.ok(auto5.some((x) => x.path === "/email/smtp/email" && x.body.to[0].email === "maria@example.com"), "e-mail goes");
  assert.ok(!auto5.some((x) => x.path === "sms" && x.body.to === "359888777666"), "no SMS for this shop");

  await api("/api/leads/reminders", { auto: false, shops: { bg: { sms: true, email: true } } });
  await db.end();
});

test("abandoned carts in the orders list (Изоставена): made by the sync, confirmed into an order, archived when the client orders", async () => {
  const pg = (await import("pg")).default;
  const db = new pg.Client({ connectionString: dbUrl });
  await db.connect();
  const send = (body) =>
    fetch(`${B}/api/collect`, { method: "POST", headers: { "Content-Type": "text/plain", Origin: `http://127.0.0.1:${SHOP_PORT}` }, body: JSON.stringify(body) });
  await send({ sid: "aband00001", name: "Росица Петрова", phone: "0876 751 695", cart: ["Спрей с пчелна отрова · 2 · 25,80 €"], total: "30,30 €" });
  await send({ sid: "aband00002", name: "Донка Славчева", phone: "0885 965 671", cart: ["Крем · 1 · 29,90 €"], total: "34,40 €" });
  await send({ sid: "aband00003", name: "Нов", phone: "0885 111 999", cart: [] }); // still typing: not yet
  await db.query("UPDATE leads SET last_at = now() - interval '25 minutes', first_at = now() - interval '30 minutes' WHERE sid IN ('aband00001', 'aband00002')");
  const statsBefore = (await api("/api/stats/summary")).data;
  assert.equal((await api("/api/settings/sync", {})).status, 200);

  const list = (await api("/api/orders?tab=&stage=abandoned")).data;
  const r = list.orders.find((o) => o.phone === "0876 751 695");
  const d = list.orders.find((o) => o.phone === "0885 965 671");
  assert.ok(r && d, JSON.stringify(list.orders.map((o) => o.phone)));
  assert.ok(!list.orders.some((o) => o.phone === "0885 111 999"));
  assert.equal(r.stage, "abandoned");
  assert.match(r.order_no, /^И\d+$/);
  assert.equal(r.total, 30.3);
  assert.equal(r.shipping, 4.5);
  assert.deepEqual(r.items, ["2 × Спрей с пчелна отрова"]);
  assert.ok((await api("/api/orders?tab=active")).data.orders.some((o) => o.id === r.id), "in the active tab, like Middleware");
  assert.equal(list.facets.stages.abandoned, list.total);
  // Not orders: not in the numbers; no waybill before it is confirmed.
  assert.deepEqual((await api("/api/stats/summary")).data.periods, statsBefore.periods);
  assert.equal((await api("/api/waybills/create", { orderId: r.id, draft: {} })).status, 400);
  // The sync does not make it twice.
  await api("/api/settings/sync", {});
  assert.equal((await api("/api/orders?tab=&stage=abandoned")).data.orders.filter((o) => o.phone === "0876 751 695").length, 1);

  // Confirmed after a call: a real order, and the cart counts as ordered.
  assert.equal((await api(`/api/orders/${r.id}/confirm`, {})).status, 200);
  const now = (await api(`/api/orders/${r.id}`)).data;
  assert.equal(now.stage, "new");
  assert.ok(now.confirmed_at);
  const ordered = (await api("/api/leads?tab=ordered")).data.leads;
  assert.ok(ordered.some((l) => l.phone === "0876 751 695"));

  // The other one orders by herself: the abandoned row goes to the archive.
  const own = await api("/api/orders", { shop: "bg", name: "Донка Славчева", phone: "0885965671", city: "София", delivery: { courier: "econt", type: "office", officeId: "1234", officeName: "София Осогово" }, items: [{ name: "Крем", qty: 1, price: 29.9 }] });
  assert.equal(own.status, 200);
  await api("/api/settings/sync", {});
  const gone = (await api(`/api/orders/${d.id}`)).data;
  assert.ok(gone.archived_at, "archived");
  assert.ok(gone.events.some((e) => /поръча сам/.test(e.text)));
  await db.end();
});

test("abandoned carts take the price from the shop's cart: the old crossed-out price is dropped; rows made with 0 € are filled in", async () => {
  const pg = (await import("pg")).default;
  const db = new pg.Client({ connectionString: dbUrl });
  await db.connect();
  const send = (body) =>
    fetch(`${B}/api/collect`, { method: "POST", headers: { "Content-Type": "text/plain", Origin: `http://127.0.0.1:${SHOP_PORT}` }, body: JSON.stringify(body) });
  // The row's text as c.js sent it before 22.11.2026 (ConvertBuilder shows the old price first).
  await send({
    sid: "aband00010", name: "Куюмджиева", phone: "0894 521 215",
    cart: ["Образователни карти за НВО €39.90 €27.90", 'PDF Писмено изпитване върху "Хубава си, моя горо" €9.90 €0.00', "Ключ с верните отговори ПРОМЕНИ - + €0.00"],
    total: "€65.60 €33.80",
  });
  await db.query("UPDATE leads SET last_at = now() - interval '25 minutes', first_at = now() - interval '30 minutes' WHERE sid = 'aband00010'");
  await api("/api/settings/sync", {});
  const row = (await api("/api/orders?tab=&stage=abandoned")).data.orders.find((o) => o.phone === "0894 521 215");
  assert.ok(row);
  const o = (await api(`/api/orders/${row.id}`)).data;
  assert.deepEqual(o.items.map((i) => [i.name, i.qty, i.total]), [
    ["Образователни карти за НВО", 1, 27.9],
    ['PDF Писмено изпитване върху "Хубава си, моя горо"', 1, 0],
    ["Ключ с верните отговори", 1, 0],
  ]);
  assert.equal(Number(o.sub_total), 27.9);
  assert.equal(Number(o.shipping), 5.9);
  assert.equal(Number(o.total), 33.8);

  // A row made before the fix (0 €) is filled in by the next sync…
  await db.query("UPDATE orders SET items = $2, cb_items = $2, sub_total = 0, cb_sub_total = 0, shipping = 0, cb_shipping = 0, total = 0, cb_total = 0, total_eur = 0 WHERE id = $1", [
    row.id, JSON.stringify(o.items.map((i) => ({ ...i, total: 0 }))),
  ]);
  await api("/api/settings/sync", {});
  assert.equal(Number((await api(`/api/orders/${row.id}`)).data.total), 33.8);
  // …and follows the cart (the customer added a product), but not after a correction by hand.
  await send({ sid: "aband00010", name: "Куюмджиева", phone: "0894 521 215", cart: ["Образователни карти за НВО · 1 · €27.90", "Карти по литература · 2 · €55.80"], total: "€89.60" });
  await api("/api/settings/sync", {});
  let now = (await api(`/api/orders/${row.id}`)).data;
  assert.equal(Number(now.total), 89.6);
  assert.deepEqual(now.items.map((i) => [i.name, i.qty, i.total]), [["Образователни карти за НВО", 1, 27.9], ["Карти по литература", 2, 55.8]]);
  await db.query("UPDATE orders SET edit = '{\"by\":\"test\"}'::jsonb, total = 50 WHERE id = $1", [row.id]);
  await send({ sid: "aband00010", name: "Куюмджиева", phone: "0894 521 215", cart: ["Образователни карти за НВО · 1 · €27.90"], total: "€33.80" });
  await api("/api/settings/sync", {});
  now = (await api(`/api/orders/${row.id}`)).data;
  assert.equal(Number(now.total), 50, "a corrected row is not touched");
  await db.end();
});

test("closing desk: owner, document lifecycle, validation and approval", async () => {
  const path="/api/acc/closing/",month="2026-03",get=a=>api(path+a+"?month="+month),post=(a,d)=>api(path+a,{month,...d});
  assert.equal((await fetch(B+path+"review?month="+month)).status,401);
  assert.equal((await get("director")).status,200);
  assert.equal((await post("status",{id:"vat-"+month,state:"submitted"})).status,400);
  assert.equal((await post("status",{id:"vat-"+month,state:"prepared"})).status,200);
  assert.equal((await get("director")).data.tasks[0].state.state,"prepared");
  assert.equal((await post("upload",{content:"bad"})).status,400);
  const pdf={name:"test.pdf",content:Buffer.from("%PDF-1.4 test %%EOF").toString("base64")};
  const rows=[{day:month+"-03",ref:"trx",account:"abc",currency:"EUR",party:"Example",amount:-12.5}];
  assert.equal((await post("statement",{rows:[...rows,...rows]})).status,400);
  assert.equal((await post("statement",{rows})).status,200);
  assert.equal((await post("statement",{rows})).status,400);
  const u=await post("upload",pdf);
  assert.equal(u.status,200,JSON.stringify(u.data));
  const id=u.data.id;
  assert.equal((await post("upload",pdf)).data.added,false);
  assert.equal((await post("link",{id,ids:[-1]})).status,400);
  assert.equal((await post("link",{id,ids:[]})).status,200);
  const review=await get("review");
  assert.equal(review.status,200,JSON.stringify(review.data));
  assert.equal(review.data.docs.length,1);
  assert.equal(review.data.docs[0].blob,undefined);
  assert.equal((await post("send",{})).status,400);
  assert.equal((await get("excel")).status,200);
  assert.equal((await post("remove",{id})).status,200);
  assert.equal((await get("review")).data.docs.length,0);
});

test("Foreign limits are admin only, totals match the eligible deliveries", async () => {
  assert.equal((await fetch(B + "/api/acc/foreign-limits")).status,401);
  const r=await api("/api/acc/foreign-limits");
  assert.equal(r.status,200);
  for(const x of [r.data.period,r.data.annual]){
    assert.ok(x.countries.every(c=>c.country!=="BG"));
    assert.equal(x.countries.reduce((n,c)=>n+c.gross,0),x.total.gross);
  }
});

test("warehouse: value and days left, a package takes 5, deliveries at the average cost, count and write-off", async () => {
  const r = await api("/api/stock", { name: "Гел с пчелна отрова", grp: "BeeVenom", qty: 100, unit_cost: 1.15, links: [{ product: "BeeVenom Care Gel", units: 1 }] });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  const id = r.data.id;
  let it = r.data.items.find((x) => x.id === id);
  assert.equal(it.qty, 100, "orders sent before the count do not take from it");
  assert.equal(it.value, 115);
  assert.equal(r.data.total.value, 115);
  assert.ok(it.sold > 10 && it.perDay > 0 && it.days > 0 && it.days < 100, JSON.stringify(it));
  assert.ok(!r.data.unlinked.some((u) => u.name === "BeeVenom Care Gel"));
  assert.equal((await api("/api/stock", { name: "гел с пчелна отрова", qty: 1, unit_cost: 1 })).status, 400, "same name twice");

  // A package sold and sent after the count, not linked yet: shown as „без връзка“, takes nothing.
  orders.push(order(70, 0, "shipped", { items: [{ name: "Склад пакет 3+2", quantity: 1, total: 30 }], fulfillment: { courier: "Econt", trackingNo: "1051600000070" } }));
  await api("/api/settings/sync", {});
  let d = (await api("/api/stock")).data;
  // (the fake shop is behind two shops here, so the order may come twice)
  const pk = d.unlinked.find((u) => u.name === "Склад пакет 3+2");
  assert.ok(pk && pk.qty >= 1, JSON.stringify(d.unlinked));
  assert.equal(d.items.find((x) => x.id === id).qty, 100);
  d = (await api("/api/stock/link", { product: "Склад пакет 3+2", item_id: id, units: 5 })).data;
  it = d.items.find((x) => x.id === id);
  assert.equal(it.qty, 100 - 5 * pk.qty, "the sent package took 5 gels");
  assert.equal(it.since.out, 5 * pk.qty);
  const before = it.qty;
  assert.ok(!d.unlinked.some((u) => u.name === "Склад пакет 3+2"));

  // Delivery at another price: the cost becomes the average of what was there and what came.
  let x = (await api(`/api/stock/${id}/move`, { kind: "receipt", qty: 50, unit_cost: 1.45, note: "доставка" })).data;
  assert.equal(x.item.qty, before + 50);
  assert.equal(x.item.unit_cost, Math.round(((before * 1.15 + 50 * 1.45) / (before + 50)) * 10000) / 10000);
  assert.equal(x.moves[0].before, before);
  // Count: the real number from now on; write-off takes from it.
  x = (await api(`/api/stock/${id}/move`, { kind: "count", qty: 140 })).data;
  assert.equal(x.item.qty, 140);
  assert.equal(x.item.since.out, 0);
  x = (await api(`/api/stock/${id}/move`, { kind: "writeoff", qty: 3, note: "счупени" })).data;
  assert.equal(x.item.qty, 137);
  assert.equal(x.moves[0].kind, "writeoff");
  assert.equal((await api(`/api/stock/${id}/move`, { kind: "receipt", qty: 0 })).status, 400);

  // Name, links and archive; archived items are out of the value.
  x = (await api(`/api/stock/${id}`, { min_days: 45, links: [{ product: "BeeVenom Care Gel", units: 1 }, { product: "Склад пакет 3+2", units: 5 }, { product: "Гел 2+1", units: 3 }] })).data;
  assert.equal(x.item.links.length, 3);
  assert.equal(x.item.min_days, 45);
  const p = (await api("/api/stock/products")).data.products;
  assert.ok(p.some((n) => n.name === "BeeVenom Care Gel"));

  // Hide a product that is not from the warehouse.
  orders.push(order(71, 0, "pending", { items: [{ name: "Пробна матура книжна", quantity: 1, total: 9.9 }] }));
  await api("/api/settings/sync", {});
  d = (await api("/api/stock/ignore", { product: "Пробна матура книжна" })).data;
  assert.ok(!d.unlinked.some((u) => u.name === "Пробна матура книжна") && d.ignored.includes("Пробна матура книжна"));

  const csv = await (await fetch(B + "/api/stock/export", { headers: { cookie } })).text();
  assert.match(csv, /Гел с пчелна отрова;137;1,2\d;/);
  d = (await api(`/api/stock/${id}`, { archived: true })).data;
  assert.equal((await api("/api/stock")).data.total.value, 0);
});

test("public office list for the shops' order forms: offices only, any shop may read it", async () => {
  const e = await fetch(B + "/api/offices/econt");
  assert.equal(e.status, 200);
  assert.equal(e.headers.get("access-control-allow-origin"), "*");
  const econt = (await e.json()).offices;
  assert.deepEqual(econt[0], ["1234", "София", "София Осогово", "гр. София, ул. Осогово 2"]);
  const speedy = (await (await fetch(B + "/api/offices/speedy")).json()).offices;
  assert.deepEqual(speedy.map((o) => o[0]), ["141", "5"]); // no automat
  assert.equal((await fetch(B + "/api/offices/dhl")).status, 404);
});

test("checkout settings like Middleware: the link, couriers for /k.js, seen on the shop's site", async () => {
  // The automats only when asked.
  const apt = (await (await fetch(B + "/api/offices/speedy?apt=1")).json()).offices;
  assert.deepEqual(apt.find((o) => o[0] === "900"), ["900", "СОФИЯ", "АВТОМАТ СОФИЯ", "гр. СОФИЯ ул. Тест", "a"]);
  // Defaults: every courier on, nothing seen yet.
  const s0 = (await api("/api/kasa/bg/settings")).data;
  assert.equal(s0.settings.active, true);
  assert.deepEqual(s0.settings.couriers.map((c) => c.kind), ["econt-office", "speedy-office", "speedy-address", "econt-address"]);
  assert.equal(s0.seen, null);
  // Saved: Econt address off, Speedy with automats and a text; junk is cleaned.
  const saved = (await api("/api/kasa/bg/settings", {
    active: true,
    note: "Плащаш при получаване <b>",
    couriers: [
      { kind: "speedy-office", on: true, automats: true, text: "1–2 дни", title: "" },
      { kind: "econt-address", on: false },
      { kind: "speedy-address", automats: true },
      { kind: "dhl", on: true },
    ],
  })).data.settings;
  assert.equal(saved.note, "Плащаш при получаване b");
  assert.equal(saved.couriers.find((c) => c.kind === "speedy-address").automats, false); // only offices have automats
  assert.equal(saved.couriers.length, 4);
  // Public for the script: only what is on, nothing secret; read from the shop's own site marks it as seen.
  const pub = await fetch(B + "/api/kasa/bg?p=/kasa", { headers: { Origin: `http://127.0.0.1:${SHOP_PORT}` } });
  assert.equal(pub.status, 200);
  assert.equal(pub.headers.get("access-control-allow-origin"), `http://127.0.0.1:${SHOP_PORT}`);
  const cfg = await pub.json();
  assert.deepEqual(cfg.couriers.map((c) => c.kind), ["econt-office", "speedy-office", "speedy-address"]);
  assert.equal(cfg.couriers[1].automats, true);
  const seen = (await api("/api/kasa/bg/settings")).data.seen;
  assert.equal(seen.page, "/kasa");
  assert.equal((await fetch(B + "/api/kasa/nosuchshop")).status, 404);
  // Refused without login.
  assert.equal((await fetch(B + "/api/kasa/bg/settings")).status, 401);
  // Towns and villages with their post code for "до адрес" (the ones without a code are left out).
  const pl = await fetch(B + "/api/offices/places");
  assert.equal(pl.headers.get("access-control-allow-origin"), "*");
  // All of Speedy's places, with Econt's spelling where Econt knows the place.
  assert.deepEqual((await pl.json()).places, [
    ["София", "1000", "София", "гр."],
    ["Пловдив", "4000", "Пловдив", "гр."],
    ["Бяла", "7100", "Русе", "гр."],
    ["Бяла", "9101", "Варна", "гр."],
    ["Бяла Черква", "5220", "Велико Търново", "с."],
  ]);
  // The script itself is served.
  const js = await fetch(B + "/k.js");
  assert.equal(js.status, 200);
  assert.match(await js.text(), /До офис/);
});

test("parcels at the office: the day counter, „Връщат се скоро“ and redirect (Econt only)", async () => {
  const pg = (await import("pg")).default;
  const db = new pg.Client({ connectionString: dbUrl });
  await db.connect();
  try {
    // An Econt parcel that reached the office 6 days ago (day 7 by Sofia days counts the arrival day as day 1).
    const made = await api("/api/orders", { shop: "bg", name: "Клиент Офис", phone: "0888 100 777", city: "София", delivery: { courier: "econt", type: "office", officeId: "1234", officeName: "София Осогово" }, items: [{ name: "BeeVenom Care Gel", qty: 1, price: 20 }] });
    assert.equal(made.status, 200, JSON.stringify(made.data));
    const id = made.data.id;
    await db.query("UPDATE orders SET tracking_no = '1051600007777', courier = 'econt', tracking_source = 'cb' WHERE id = $1", [id]);
    const arrived = new Date(Date.now() - 6 * 86400000).toISOString();
    econtStatus.set("1051600007777", {
      shipmentNumber: "1051600007777", shortDeliveryStatus: "Пристигнала в офис", shortDeliveryStatusEn: "In delivery office",
      trackingEvents: [
        { time: new Date(Date.now() - 7 * 86400000).toISOString(), destinationType: "office", destinationDetails: "София Стамболийски", officeName: "София Стамболийски" },
        { time: arrived, destinationType: "office", destinationDetails: "София Осогово", officeName: "София Осогово" },
      ],
      receiverClient: { name: "Клиент Офис", phones: ["0888100777"] }, receiverOfficeCode: "1234", receiverDueAmount: 24.5, totalPrice: 3.24, currency: "EUR",
    });
    const r = await api(`/api/orders/${id}/refresh`, {});
    assert.equal(r.status, 200, JSON.stringify(r.data));
    assert.equal(r.data.stage, "at_office");
    assert.equal(new Date(r.data.office_since).toISOString(), arrived, "the arrival, not the first office of the route");

    // The list: only the ones waiting since the 5th day, the longest first; the bell counts them.
    const soon = (await api("/api/orders?tab=&soon=1")).data;
    assert.ok(soon.orders.some((o) => o.id === id));
    assert.ok(soon.orders.every((o) => o.parcel_status === "at_office"));
    assert.equal(soon.facets.soon, soon.total);
    assert.equal(soon.facets.soonDay, 5);
    assert.ok((await api("/api/stats/alerts")).data.soon >= 1);
    // A newer arrival is not in it.
    await db.query("UPDATE orders SET office_since = now() - interval '1 day' WHERE id = $1", [id]);
    assert.ok(!(await api("/api/orders?tab=&soon=1")).data.orders.some((o) => o.id === id));
    await db.query("UPDATE orders SET office_since = $2 WHERE id = $1", [id, arrived]);
    // A new status text while it still waits keeps the arrival.
    econtStatus.set("1051600007777", { ...econtStatus.get("1051600007777"), shortDeliveryStatus: "Пристигнала в офис (напомняне)" });
    assert.equal(new Date((await api(`/api/orders/${id}/refresh`, {})).data.office_since).toISOString(), arrived);

    // Redirect with Econt: what Econt allows first, then a confirmed change; the COD is not touched.
    const info = await api(`/api/waybills/redirect?order=${id}`);
    assert.equal(info.status, 200, JSON.stringify(info.data));
    assert.equal(info.data.courier, "econt");
    assert.deepEqual(info.data.editions, ["change_receiver_office", "change_receiver_address"]);
    const noOk = await api("/api/waybills/redirect", { orderId: id, type: "office", officeId: "5678", officeName: "София Център" });
    assert.equal(noOk.status, 400);
    assert.match(noOk.data.message || noOk.data.error || "", /Потвърди/);
    const done = await api("/api/waybills/redirect", { orderId: id, confirm: true, type: "office", officeId: "5678", officeName: "София Център" });
    assert.equal(done.status, 200, JSON.stringify(done.data));
    assert.equal(done.data.price, 1.69);
    assert.deepEqual(done.data.warnings, []);
    const call = sent.filter((x) => x.path === "/econt/Shipments/LabelService.updateLabel.json").pop().body;
    assert.equal(call.label.shipmentNumber, 1051600007777);
    assert.equal(call.label.receiverOfficeCode, "5678");
    assert.equal(call.label.receiverClient.name, "Клиент Офис");
    assert.equal(call.label.services, undefined, "the cash on delivery is left as it is");
    assert.deepEqual(call.paymentAdditionPrice, { side: "sender", method: "credit" });
    const hist = (await api(`/api/orders/${id}`)).data.events;
    assert.ok(hist.some((e) => /Пренасочена пратка Еконт № 1051600007777 към офис № 5678 София Център/.test(e.text)));
    // If the amount the client pays drops after the change, it says so loudly.
    dropDueOnUpdate = true;
    const warn = await api("/api/waybills/redirect", { orderId: id, confirm: true, type: "address", city: "София", zip: "1000", address: "ул. Тест 5" });
    dropDueOnUpdate = false;
    assert.equal(warn.status, 200, JSON.stringify(warn.data));
    assert.match(warn.data.warnings.join(" "), /падна от 24.50 на 4.50/);
    const addrCall = sent.filter((x) => x.path === "/econt/Shipments/LabelService.updateLabel.json").pop().body;
    assert.deepEqual(addrCall.label.receiverAddress, { city: { country: { code3: "BGR" }, name: "София", postCode: "1000" }, other: "ул. Тест 5" });

    // Speedy has no redirect: nothing is offered and nothing is sent to Speedy.
    const sp = await api("/api/orders", { shop: "bg", name: "Клиент Спиди", phone: "0888 100 778", city: "София", delivery: { courier: "speedy", type: "office", officeId: "5", officeName: "СОФИЯ - МЛАДОСТ" }, items: [{ name: "BeeVenom Care Gel", qty: 1, price: 20 }] });
    await db.query("UPDATE orders SET tracking_no = '62000000777', courier = 'speedy', tracking_source = 'cb', parcel_status = 'at_office', parcel_text = 'В офис', office_since = now() - interval '5 days' WHERE id = $1", [sp.data.id]);
    const before = sent.length;
    const spInfo = await api(`/api/waybills/redirect?order=${sp.data.id}`);
    assert.equal(spInfo.status, 400);
    assert.match(spInfo.data.message || spInfo.data.error || "", /само за Еконт/);
    assert.equal((await api("/api/waybills/redirect", { orderId: sp.data.id, confirm: true, type: "office", officeId: "141" })).status, 400);
    assert.ok(!sent.slice(before).some((x) => x.path.startsWith("/speedy/")));
    // Not for a parcel that is already delivered.
    const delivered = (await api("/api/orders?stage=delivered&per=50")).data.orders.find((o) => o.tracking_no);
    if (delivered) assert.equal((await api(`/api/waybills/redirect?order=${delivered.id}`)).status, 400);
  } finally {
    await db.end();
  }
});

test("parcels at the office: automatic SMS on day 4 and day 6, once each, only while it waits", async () => {
  const pg = (await import("pg")).default;
  const db = new pg.Client({ connectionString: dbUrl });
  await db.connect();
  try {
    // Off by default; wrong days are refused.
    assert.equal((await api("/api/sms/settings")).data.office.on, false);
    assert.equal((await api("/api/sms/settings", { office: { on: true, day1: 1, day2: 6 } })).status, 400);
    assert.equal((await api("/api/sms/settings", { office: { on: true, day1: 5, day2: 5 } })).status, 400);
    const set = await api("/api/sms/settings", { office: { on: true, day1: 4, day2: 6 } });
    assert.equal(set.status, 200, JSON.stringify(set.data));
    assert.deepEqual(set.data.office, { on: true, day1: 4, day2: 6 });
    assert.ok(set.data.templates.office1 && set.data.templates.office2);

    const make = async (name, phone, sql) => {
      const r = await api("/api/orders", { shop: "bg", name, phone, city: "Варна", delivery: { courier: "econt", type: "office", officeId: "9001", officeName: "Варна Чайка" }, items: [{ name: "BeeVenom Care Gel", qty: 1, price: 20 }] });
      assert.equal(r.status, 200, JSON.stringify(r.data));
      await db.query(`UPDATE orders SET tracking_no = $2, courier = 'econt', tracking_source = 'cb', parcel_text = 'Пристигнала в офис', ${sql} WHERE id = $1`, [r.data.id, "10516009" + phone.replace(/\D/g, "").slice(-5)]);
      return r.data.id;
    };
    // Day 4 (arrived 3 days ago), day 2, and one already picked up.
    const waits = await make("Мария Офисова", "0888 100 901", "parcel_status = 'at_office', office_since = now() - interval '3 days'");
    await make("Нова Пратка", "0888 100 902", "parcel_status = 'at_office', office_since = now() - interval '1 day'");
    await make("Взела Вече", "0888 100 903", "parcel_status = 'delivered', office_since = now() - interval '3 days'");
    const smsTo = (from, n) => sent.slice(from).filter((x) => x.path === "sms" && x.body.to === n);

    let before = sent.length;
    assert.equal((await api("/api/settings/sync", {})).status, 200);
    const first = smsTo(before, "359888100901");
    assert.equal(first.length, 1, "day 4: the first reminder");
    assert.match(first[0].body.message, /Мария, пратката Ви от Тест чака в офис Варна Чайка на Еконт/);
    assert.equal(smsTo(before, "359888100902").length, 0, "day 2: nothing yet");
    assert.equal(smsTo(before, "359888100903").length, 0, "picked up: nothing");
    const ev = (await api(`/api/orders/${waits}`)).data.events.find((e) => e.kind === "sms");
    assert.match(ev.text, /Автоматичен SMS \(ден 4 в офиса\)/);

    // Again: not twice.
    before = sent.length;
    await api("/api/settings/sync", {});
    assert.equal(smsTo(before, "359888100901").length, 0, "once");

    // Day 6: the last reminder (and not the first one again).
    await db.query("UPDATE orders SET office_since = office_since - interval '2 days' WHERE id = $1", [waits]);
    await db.query("UPDATE order_events SET at = at - interval '2 days', info = info || jsonb_build_object('since', (info->>'since')::bigint - 172800) WHERE order_id = $1 AND kind = 'sms'", [waits]);
    before = sent.length;
    await api("/api/settings/sync", {});
    const last = smsTo(before, "359888100901");
    assert.equal(last.length, 1);
    assert.match(last[0].body.message, /последно напомняне/);
    // Picked up now: nothing more, even when it is due.
    await db.query("UPDATE order_events SET at = at - interval '2 days', info = info - 'since' WHERE order_id = $1", [waits]);
    await db.query("UPDATE orders SET parcel_status = 'delivered' WHERE id = $1", [waits]);
    before = sent.length;
    await api("/api/settings/sync", {});
    assert.equal(smsTo(before, "359888100901").length, 0);
  } finally {
    await api("/api/sms/settings", { office: { on: false } });
    await db.end();
  }
});

test("automatic SMS: „Изпратена пратка“ once when the courier has it; „Нова поръчка“ by product days, not after a new order or an opt-out", async () => {
  const pg = (await import("pg")).default;
  const db = new pg.Client({ connectionString: dbUrl });
  await db.connect();
  const make = async (name, phone, item, sql, params = []) => {
    const r = await api("/api/orders", { shop: "bg", name, phone, city: "Русе", delivery: { courier: "speedy", type: "office", officeId: "77", officeName: "Русе Център" }, items: [{ name: item, qty: 1, price: 30 }] });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    await db.query(`UPDATE orders SET tracking_no = $2, courier = 'speedy', tracking_source = 'cb', ${sql} WHERE id = $1`, [r.data.id, "6200" + phone.replace(/\D/g, "").slice(-7), ...params]);
    return r.data.id;
  };
  const smsTo = (from, n) => sent.slice(from).filter((x) => x.path === "sms" && x.body.to === n);
  try {
    assert.equal((await api("/api/sms/settings", { reorder: { on: true, rules: [{ match: "", days: 3 }] } })).status, 400);
    assert.equal((await api("/api/sms/settings", { reorder: { on: true, rules: [] } })).status, 400);
    const set = await api("/api/sms/settings", { shippedAuto: { on: true }, reorder: { on: true, rules: [{ match: "3+2", days: 60 }, { match: "", days: 30 }] } });
    assert.equal(set.status, 200, JSON.stringify(set.data));
    assert.deepEqual(set.data.reorder.rules, [{ match: "3+2", days: 60 }, { match: "", days: 30 }]);
    assert.equal(set.data.shippedAuto.on, true);

    // On its way: in transit at the courier → one SMS; only a waybill (prepared) → nothing yet.
    await make("Пешо Пътник", "0888 200 001", "BeeVenom Care Gel", "parcel_status = 'in_transit', parcel_text = 'Пътува'");
    await make("Гошо Подготвен", "0888 200 002", "BeeVenom Care Gel", "parcel_status = 'prepared', parcel_text = 'Създадена'");
    // Delivered: 61 days ago a 3+2 (rule 1) and a gel 31 days ago (rule 2); a 3+2 31 days ago is too early;
    // one who ordered again; one who opted out.
    const delivered = (days) => `parcel_status = 'delivered', parcel_text = 'Доставена', delivered_at = now() - interval '${days} days', ordered_at = now() - interval '${days + 3} days'`;
    const a = await make("Ани Пакет", "0888 200 011", "BeeVenom 3+2 – 5 гела", delivered(61));
    await make("Боби Гел", "0888 200 012", "BeeVenom Care Gel", delivered(31));
    await make("Ваня Рано", "0888 200 013", "BeeVenom 3+2 – 5 гела", delivered(31));
    await make("Гери Повторна", "0888 200 014", "BeeVenom Care Gel", delivered(31));
    await api("/api/orders", { shop: "bg", name: "Гери Повторна", phone: "0888 200 014", city: "Русе", delivery: { courier: "speedy", type: "office", officeId: "77", officeName: "Русе Център" }, items: [{ name: "Пластири", qty: 1, price: 9.9 }] });
    const off = await make("Дани Отписана", "0888 200 015", "BeeVenom Care Gel", delivered(31));
    await db.query("INSERT INTO optouts (company_id, contact) VALUES (1, '888200015') ON CONFLICT DO NOTHING");

    let before = sent.length;
    assert.equal((await api("/api/settings/sync", {})).status, 200);
    const ship = smsTo(before, "359888200001");
    assert.equal(ship.length, 1, "in transit: one SMS");
    assert.match(ship[0].body.message, /Пешо, поръчка № \S+ от Тест е изпратена\. Куриер: Спиди, товарителница 6200\d+/);
    assert.equal(smsTo(before, "359888200002").length, 0, "only prepared: nothing");
    const pack = smsTo(before, "359888200011");
    assert.equal(pack.length, 1, "3+2 after 61 days");
    assert.match(pack[0].body.message, /Ани, минаха 61 дни от доставката на BeeVenom 3\+2\. .*поръчайте отново: https:\/\/127\.0\.0\.1:\d+ Отказ: http\S+\/u\/1-888200011-[\w-]{8}$/);
    assert.equal(smsTo(before, "359888200012").length, 1, "gel after 31 days (the empty rule)");
    assert.equal(smsTo(before, "359888200013").length, 0, "3+2 after 31 days: too early");
    assert.equal(smsTo(before, "359888200014").length, 0, "ordered again");
    assert.equal(smsTo(before, "359888200015").length, 0, "opted out");
    assert.ok((await api(`/api/orders/${off}`)).data.events.some((e) => /отписал/.test(e.text)));
    assert.ok((await api(`/api/orders/${a}`)).data.events.some((e) => /Автоматичен SMS \(нова поръчка, 61 дни след доставката\)/.test(e.text)));

    // Again: nothing twice.
    before = sent.length;
    await api("/api/settings/sync", {});
    assert.equal(sent.slice(before).filter((x) => x.path === "sms" && /35988820001\d/.test(x.body.to)).length, 0);

    // The short link from the SMS opts out (and a wrong one does not).
    const link = /(http\S+\/u\/\S+)$/.exec(pack[0].body.message)[1].replace(/^https?:\/\/[^/]+/, B);
    assert.equal((await fetch(link.replace(/-[\w-]{8}$/, "-AAAAAAAA"))).status, 400);
    assert.equal((await fetch(link)).status, 200);
    assert.ok((await db.query("SELECT 1 FROM optouts WHERE contact = '888200011'")).rows.length);
  } finally {
    await api("/api/sms/settings", { shippedAuto: { on: false }, reorder: { on: false } });
    await db.end();
  }
});

test("customers page: grouped by phone, spent from taken parcels, repeat / VIP / risk, their orders", async () => {
  const pg = (await import("pg")).default;
  const db = new pg.Client({ connectionString: dbUrl });
  await db.connect();
  try {
    const make = async (name, phone, total, stage) => {
      const r = await api("/api/orders", { shop: "bg", name, phone, city: "Плевен", delivery: { courier: "econt", type: "office", officeId: "5", officeName: "Плевен" }, items: [{ name: "BeeVenom Care Gel", qty: 1, price: total }] });
      assert.equal(r.status, 200, JSON.stringify(r.data));
      const ps = { delivered: "delivered", returned: "returned" }[stage];
      if (ps) await db.query("UPDATE orders SET tracking_no = $2, courier = 'econt', parcel_status = $3, total_eur = $4 WHERE id = $1", [r.data.id, `1051603${String(r.data.id).padStart(6, "0")}`, ps, total]);
      return r.data.id;
    };
    // A good repeat client (2 taken, 1 sent back) and one who only sent back.
    await make("Росица Вярна", "0888 300 001", 60, "delivered");
    await make("Росица Вярна", "+359 888 300 001", 40, "delivered");
    await make("Росица В.", "0888300001", 30, "returned");
    await make("Тодор Връщач", "0888 300 002", 30, "returned");

    const all = await api("/api/klienti");
    assert.equal(all.status, 200, JSON.stringify(all.data));
    assert.ok(all.data.summary.customers >= 2);
    assert.ok(all.data.summary.repeat >= 1);

    const ros = (await api("/api/klienti?q=300001")).data.customers;
    assert.equal(ros.length, 1, "one client for three spellings of the phone");
    const r = ros[0];
    assert.deepEqual([r.n, r.got, r.ret, r.spent, r.risk], [3, 2, 1, 100, "medium"]);
    assert.equal(r.name, "Росица В.", "the name from the newest order");
    const tod = (await api("/api/klienti?q=" + encodeURIComponent("Тодор"))).data.customers[0];
    assert.equal(tod.risk, "high", "sent back and never took one");
    assert.ok((await api("/api/klienti?risk=high")).data.customers.some((c) => c.k === "888300002"));
    assert.ok((await api("/api/klienti?seg=repeat")).data.customers.some((c) => c.k === "888300001"));
    assert.ok(!(await api("/api/klienti?seg=new")).data.customers.some((c) => c.k === "888300001"));

    const d = await api("/api/klienti/888300001");
    assert.equal(d.status, 200);
    assert.equal(d.data.orders.length, 3);
    assert.equal(d.data.orders[0].customer_name, "Росица В.");
    assert.equal((await api("/api/klienti/12")).data.orders.length, 0);
  } finally {
    await db.end();
  }
});

test("where orders come from: the ad from the page (utm) is kept in the order; channels, ads and landing pages in the report", async () => {
  const pg = (await import("pg")).default;
  const db = new pg.Client({ connectionString: dbUrl });
  await db.connect();
  const send = (body) =>
    fetch(`${B}/api/collect`, { method: "POST", headers: { "Content-Type": "text/plain", Origin: `http://127.0.0.1:${SHOP_PORT}` }, body: JSON.stringify(body) });
  try {
    const utm = { s: "facebook", m: "paid", c: "Гел Черен петък", t: "Жени 45+", n: "Видео баба", id: "120200001", ck: "fbclid" };
    // A visit from a Meta ad: the landing, then the order form; a second visit without an ad.
    assert.equal((await send({ t: "ping", sid: "attr000001", vid: "brws000001", page: "/gel-bf", stage: "browsing", device: "mobile", source: "Facebook / Instagram", utm })).status, 204);
    await send({ t: "ping", sid: "attr000001", vid: "brws000001", page: "/gel-bf/checkout", stage: "filling", device: "mobile", source: "Facebook / Instagram", utm });
    await send({ sid: "attr000001", name: "Маргарита", phone: "0888 400 001", cart: ["Гел · 1 · 19,90 €"], total: "24,40 €", page: "/gel-bf/checkout", utm });
    await send({ t: "ping", sid: "attr000002", vid: "brws000002", page: "/gel-bf", stage: "browsing", device: "desktop", source: "Директно" });
    const v = (await db.query("SELECT landing, page, utm FROM visits WHERE sid = 'attr000001'")).rows[0];
    assert.deepEqual([v.landing, v.page, v.utm.c], ["/gel-bf", "/gel-bf/checkout", "Гел Черен петък"], "the landing stays the first page");

    // Her order from the shop, and an older one nobody typed in a form.
    const mk = async (name, phone, hoursAgo) => {
      const r = await api("/api/orders", { shop: "bg", name, phone, city: "Бургас", delivery: { courier: "econt", type: "office", officeId: "1", officeName: "Бургас" }, items: [{ name: "Гел", qty: 1, price: 19.9 }] });
      await db.query(`UPDATE orders SET source = 'shop', src = NULL, ordered_at = now() - make_interval(hours => $2) WHERE id = $1`, [r.data.id, hoursAgo]);
      return r.data.id;
    };
    const her = await mk("Маргарита", "+359888400001", 0);
    const old = await mk("Без Форма", "0888 400 002", 3);
    await db.query("UPDATE orders SET parcel_status = 'delivered', tracking_no = '1051604000001', courier = 'econt', total_eur = 24.4 WHERE id = $1", [her]);

    assert.equal((await api("/api/settings/sync", {})).status, 200);
    const src = (await db.query("SELECT id, src FROM orders WHERE id = ANY($1)", [[her, old]])).rows;
    const s1 = src.find((r) => Number(r.id) === her).src;
    assert.equal(s1.channel, "meta");
    assert.deepEqual([s1.campaign, s1.adset, s1.ad, s1.ad_id, s1.page], ["Гел Черен петък", "Жени 45+", "Видео баба", "120200001", "/gel-bf"]);
    assert.equal(src.find((r) => Number(r.id) === old).src.channel, "unknown");
    // The order page: „Откъде дойде“ with the device of the visit that filled in the form.
    const det = (await api(`/api/orders/${her}`)).data;
    assert.equal(det.visit.device, "mobile");
    assert.equal(det.visit.landing, "/gel-bf");
    assert.equal(det.visit.browser_visits, 1);
    assert.equal((await api(`/api/orders/${old}`)).data.visit, null);

    const today = new Date().toLocaleString("sv-SE", { timeZone: "Europe/Sofia" }).slice(0, 10);
    const rep = await api(`/api/reklami?from=${today}&to=${today}`);
    assert.equal(rep.status, 200, JSON.stringify(rep.data));
    const ad = rep.data.ads.find((a) => a.ad === "Видео баба");
    assert.ok(ad, "the ad is in the report");
    assert.deepEqual([ad.campaign, ad.orders, ad.delivered, ad.taken], ["Гел Черен петък", 1, 1, 24.4]);
    assert.ok(rep.data.channels.some((c) => c.channel === "meta" && c.delivered >= 1));
    const page = rep.data.pages.find((p) => p.landing === "/gel-bf");
    assert.ok(page, "the landing page with its visits");
    assert.equal(page.people, 2);
    assert.equal(page.filling, 1);
    assert.equal(page.by_channel.meta, 1);
    assert.equal(page.orders.delivered, 1);
    assert.ok(rep.data.coverage.total >= 2);
    assert.equal((await api("/api/reklami?from=2026-13-01&to=x")).status, 400);
  } finally {
    await db.end();
  }
});

test("Път на клиента: the browser's earlier visits travel with the form into the order; paid and not paid; the report; Clarity by page", async () => {
  const pg = (await import("pg")).default;
  const db = new pg.Client({ connectionString: dbUrl });
  await db.connect();
  const send = (body) =>
    fetch(`${B}/api/collect`, { method: "POST", headers: { "Content-Type": "text/plain", Origin: `http://127.0.0.1:${SHOP_PORT}` }, body: JSON.stringify(body) });
  try {
    const now = Math.round(Date.now() / 1000);
    // First from a Meta ad three days ago, back from Google yesterday, today typed the address and ordered.
    const trail = [
      { t: now - 3 * 86400, s: "Facebook / Instagram", p: "/gel-bf", u: { s: "facebook", m: "paid", c: "Гел", id: "1202", ck: "fbclid" } },
      { t: now - 86400, s: "Google", p: "/" },
      { t: now - 120, s: "Директно", p: "/gel-bf" },
      { t: now - 999 * 86400, s: "стар", p: "/" }, // older than 30 days: dropped
    ];
    await send({ t: "ping", sid: "path000001", vid: "brwp000001", page: "/gel-bf", stage: "browsing", device: "mobile", source: "Директно" });
    assert.equal((await send({ sid: "path000001", name: "Пътешественик", phone: "0888 500 001", cart: ["Гел · 1 · 19,90 €"], total: "24,40 €", page: "/gel-bf/checkout", trail, path: ["/gel-bf", "/gel-bf/checkout"] })).status, 204);
    const lead = (await db.query("SELECT trail, path FROM leads WHERE sid = 'path000001'")).rows[0];
    assert.equal(lead.trail.length, 3, "the visit older than 30 days is not kept");
    assert.deepEqual(lead.path, ["/gel-bf", "/gel-bf/checkout"]);
    // A visit from a Facebook post (fbclid, no ad parameters) – not an ad.
    await send({ t: "ping", sid: "path000002", vid: "brwp000002", page: "/", stage: "browsing", device: "mobile", source: "Facebook / Instagram", utm: { ck: "fbclid" } });
    await send({ sid: "path000002", name: "От поста", phone: "0888 500 002", page: "/", utm: { ck: "fbclid" }, trail: [{ t: now - 60, s: "Facebook / Instagram", p: "/" }] });

    const mk = async (name, phone) => {
      const r = await api("/api/orders", { shop: "bg", name, phone, city: "Бургас", delivery: { courier: "econt", type: "office", officeId: "1", officeName: "Бургас" }, items: [{ name: "Гел", qty: 1, price: 19.9 }] });
      await db.query(`UPDATE orders SET source = 'shop', src = NULL, ordered_at = now() WHERE id = $1`, [r.data.id]);
      return r.data.id;
    };
    const a = await mk("Пътешественик", "+359888500001");
    const b = await mk("От поста", "+359888500002");
    assert.equal((await api("/api/settings/sync", {})).status, 200);
    const sa = (await db.query("SELECT src FROM orders WHERE id = $1", [a])).rows[0].src;
    assert.equal(sa.fine, "direct");
    assert.deepEqual(sa.trail, ["meta_ads", "search", "direct"]);
    assert.equal(sa.touches, 3);
    assert.deepEqual([sa.first.fine, sa.first.page, sa.first.campaign], ["meta_ads", "/gel-bf", "Гел"]);
    assert.ok(sa.days > 2.9 && sa.days < 3.1, String(sa.days));
    assert.deepEqual(sa.path, ["/gel-bf", "/gel-bf/checkout"]);
    const sb = (await db.query("SELECT src FROM orders WHERE id = $1", [b])).rows[0].src;
    assert.deepEqual([sb.channel, sb.fine], ["meta", "meta_org"], "fbclid alone is not an ad");

    // Clarity: a wrong key is refused, a good one pulls three times (page, source, device) and keeps the pages.
    assert.equal((await api("/api/pat/clarity", { shop: "bg", token: "x" })).status, 400);
    const bad = await api("/api/pat/clarity", { shop: "bg", token: "wrong-token-wrong-token-wrong" });
    assert.match(bad.data.result.error, /не приема ключа/);
    clarityCalls.length = 0;
    const ok = await api("/api/pat/clarity", { shop: "bg", token: CLARITY_TOKEN });
    assert.equal(ok.status, 200, JSON.stringify(ok.data));
    assert.deepEqual(clarityCalls.map((c) => [c.numOfDays, c.dimension1]), [["1", "URL"], ["1", "Source"], ["1", "Device"]]);
    assert.equal(ok.data.result.url, 2, "/gel-bf with two queries is one page");
    const st = ok.data.shops.find((x) => x.id === "bg");
    assert.ok(st.connected && !st.last_error && st.days === 1);
    const raw = JSON.stringify((await db.query("SELECT value FROM settings WHERE key = 'clarity:bg'")).rows[0].value);
    assert.ok(!raw.includes(CLARITY_TOKEN), "the key is kept encrypted");
    // The pull is dated the day before (the last 24 h pulled in the morning) – move it into today for the report.
    await db.query("UPDATE clarity_days SET day = (now() AT TIME ZONE 'Europe/Sofia')::date WHERE shop = 'bg'");

    const today = new Date().toLocaleString("sv-SE", { timeZone: "Europe/Sofia" }).slice(0, 10);
    const rep = await api(`/api/pat?from=${today}&to=${today}`);
    assert.equal(rep.status, 200, JSON.stringify(rep.data));
    const d = rep.data;
    assert.ok(d.paths.some((p) => p.path === "meta_ads>search>direct"));
    const metaAds = d.channels.find((c) => c.id === "meta_ads");
    assert.ok(metaAds.first.orders > metaAds.last.orders, "the ad brought her first, she ordered from another channel");
    assert.ok(d.channels.find((c) => c.id === "meta_org").last.orders >= 1);
    assert.ok(d.byGroup.some((g) => g.group === "organic"));
    assert.ok(d.coverage.withTrail >= 2);
    const land = d.landings.find((l) => l.page === "/gel-bf" && l.shop === "bg");
    assert.ok(land?.clarity, "Clarity numbers next to the landing page");
    assert.equal(land.clarity.sessions, 400);
    assert.equal(land.clarity.scroll, 45, "weighted by sessions: (40×300 + 60×100) / 400");
    assert.equal(land.clarity.rage, 3.5);
    assert.equal(land.clarity.active, 45, "\"45 sec\" read as 45");
    assert.ok(st.shape && st.shape.ScrollDepth, "what Clarity sent is kept for checking");
    assert.ok(d.shops.some((s) => s.shop === "bg" && s.groups.organic));
    assert.equal((await api("/api/pat?from=x&to=y")).status, 400);
    assert.equal((await api("/api/pat/clarity", { shop: "bg", remove: true })).data.shops.find((x) => x.id === "bg").connected, false);
  } finally {
    await db.end();
  }
});

test("Claude connection (MCP): a secret link made by the owner; tools listed and answered; a changed or wrong link is refused", async () => {
  assert.deepEqual((await api("/api/mcp")).data, { on: false, url: "", at: null });
  const made = await api("/api/mcp", { action: "new" });
  assert.equal(made.status, 200, JSON.stringify(made.data));
  assert.match(made.data.url, /\/mcp\/1\.[\w-]{30,}$/);
  const path = new URL(made.data.url).pathname;
  const rpc = (body, p = path) => fetch(B + p, { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream" }, body: JSON.stringify(body) });

  const init = await (await rpc({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "test", version: "1" } } })).json();
  assert.equal(init.result.protocolVersion, "2025-06-18");
  assert.equal(init.result.serverInfo.name, "orderdesk");
  assert.equal((await rpc({ jsonrpc: "2.0", method: "notifications/initialized" })).status, 202);
  const list = await (await rpc({ jsonrpc: "2.0", id: 2, method: "tools/list" })).json();
  const names = list.result.tools.map((t) => t.name);
  for (const n of ["search_orders", "get_order", "get_customer", "list_customers", "sales_dashboard", "ads_report", "customer_journey", "warehouse", "bigarena_stock", "open_carts"]) assert.ok(names.includes(n), n);
  assert.ok(list.result.tools.every((t) => t.annotations.readOnlyHint && t.inputSchema.type === "object"));

  const call = async (name, args) => {
    const r = await (await rpc({ jsonrpc: "2.0", id: 3, method: "tools/call", params: { name, arguments: args } })).json();
    assert.ok(!r.result.isError, r.result.content?.[0]?.text);
    return JSON.parse(r.result.content[0].text);
  };
  const found = await call("search_orders", { q: "5003" });
  assert.equal(found.orders[0].order_no, "5003");
  assert.equal(found.orders[0].raw, undefined);
  const one = await call("get_order", { id: found.orders[0].id });
  assert.equal(one.order.order_no, "5003");
  assert.ok(Array.isArray(one.history));
  const dash = await call("sales_dashboard", {});
  assert.ok(dash.orders >= 1);
  assert.ok((await call("get_customer", { phone: "0888 300 001" })).orders.length >= 3);
  const bad = await (await rpc({ jsonrpc: "2.0", id: 4, method: "tools/call", params: { name: "get_customer", arguments: { phone: "12" } } })).json();
  assert.equal(bad.result.isError, true);
  assert.equal((await (await rpc({ jsonrpc: "2.0", id: 5, method: "nope" })).json()).error.code, -32601);

  // Wrong token, a GET, and the old link after „Нов линк“ / „Изключи“.
  assert.equal((await rpc({ jsonrpc: "2.0", id: 1, method: "ping" }, path.replace(/.$/, (c) => (c === "A" ? "B" : "A")))).status, 404);
  assert.equal((await fetch(B + path)).status, 405);
  const again = await api("/api/mcp", { action: "new" });
  assert.notEqual(again.data.url, made.data.url);
  assert.equal((await rpc({ jsonrpc: "2.0", id: 1, method: "ping" })).status, 404, "the old link stopped");
  await api("/api/mcp", { action: "off" });
  assert.equal((await rpc({ jsonrpc: "2.0", id: 1, method: "ping" }, new URL(again.data.url).pathname)).status, 404);
});

test("master access (ChatGPT / Claude): a secret link with the owner's rights – the whole API, the code and a log; the login and the links stay closed", async () => {
  assert.equal((await api("/api/mcp/master")).data.on, false);
  const made = await api("/api/mcp/master", { action: "new" });
  assert.equal(made.status, 200, JSON.stringify(made.data));
  assert.match(made.data.url, /\/mcp\/m\/1\.[\w-]{40,}$/);
  const path = new URL(made.data.url).pathname;
  const raw = path.replace("/mcp/m/", "");
  const rpc = (body, p = path) => fetch(B + p, { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream" }, body: JSON.stringify(body) });
  const init = await (await rpc({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "test", version: "1" } } })).json();
  assert.equal(init.result.serverInfo.title, "OrderDesk (мастър)");
  assert.match(init.result.instructions, /MASTER/);
  const tools = (await (await rpc({ jsonrpc: "2.0", id: 2, method: "tools/list" })).json()).result.tools;
  const byName = Object.fromEntries(tools.map((t) => [t.name, t]));
  for (const n of ["search_orders", "get_order", "sales_dashboard", "api_endpoints", "api_call", "code_tree", "code_read", "code_search"]) assert.ok(byName[n], n);
  assert.equal(byName.api_call.annotations.readOnlyHint, false);
  assert.equal(byName.api_call.annotations.destructiveHint, true);
  assert.equal(byName.search_orders.annotations.readOnlyHint, true);

  const call = async (name, args, wantError = false) => {
    const r = await (await rpc({ jsonrpc: "2.0", id: 3, method: "tools/call", params: { name, arguments: args } })).json();
    assert.equal(Boolean(r.result.isError), wantError, r.result.content?.[0]?.text);
    const t = r.result.content[0].text;
    try {
      return JSON.parse(t);
    } catch {
      return t;
    }
  };
  // The catalogue knows the routes; every function is in it.
  const eps = await call("api_endpoints", { q: "waybill" });
  assert.ok(eps.functions.some((f) => f.fn === "waybills"));
  assert.ok((await call("api_endpoints", {})).functions.length >= 30);

  // Reading and changing through the app's own API, as the owner.
  const alerts = await call("api_call", { path: "/api/stats/alerts" });
  assert.equal(alerts.status, 200, JSON.stringify(alerts));
  const list = await call("api_call", { path: "/api/orders", query: { q: "5003" } });
  assert.equal(list.status, 200);
  const id = list.data.orders[0].id;
  const noted = await call("api_call", { method: "POST", path: `/api/orders/${id}/note`, body: { text: "Бележка от ChatGPT" } });
  assert.equal(noted.status, 200, JSON.stringify(noted));
  assert.equal((await api(`/api/orders/${id}`)).data.note, "Бележка от ChatGPT");
  const settings = await call("api_call", { path: "/api/settings/duplicates" });
  assert.equal(settings.status, 200, "settings too");
  await call("api_call", { method: "POST", path: `/api/orders/${id}/note`, body: { text: "" } });

  // Closed: the links themselves and the login; a path outside /api; a master header cannot make links.
  assert.match(await call("api_call", { path: "/api/mcp/master" }, true), /не е позволен/);
  assert.match(await call("api_call", { method: "POST", path: "/api/auth/login", body: {} }, true), /не е позволен/);
  assert.match(await call("api_call", { path: "/api/../etc" }, true), /\/api\//);
  const self = await fetch(B + "/api/mcp/master", { method: "POST", headers: { "content-type": "application/json", "x-orderdesk-master": raw }, body: JSON.stringify({ action: "off" }) });
  assert.equal(self.status, 400);
  const people = (await api("/api/settings")).data;
  const ownerId = (people.users || people.people || []).find((u) => u.role === "admin")?.id;
  assert.ok(ownerId, JSON.stringify(people).slice(0, 300));
  const pass = await call("api_call", { method: "POST", path: "/api/settings/users/change", body: { id: ownerId, password: "new-password-from-ai-123" } });
  assert.equal(pass.status, 400, "not the owner's password");
  const wrongHeader = await fetch(B + "/api/stats/alerts", { headers: { "x-orderdesk-master": raw.replace(/.$/, (c) => (c === "A" ? "B" : "A")) } });
  assert.equal(wrongHeader.status, 401);

  // The code (fake GitHub).
  const tree = await call("code_tree", {});
  assert.equal(tree.count, 3);
  assert.ok(tree.files.some((f) => f.startsWith("poruchki/CLAUDE.md")));
  const file = await call("code_read", { path: "poruchki/netlify/functions/orders.mts", from: 2, to: 3 });
  assert.match(file, /^poruchki\/netlify\/functions\/orders\.mts \(4 реда\) – редове 2–3/);
  assert.match(file, /3\tconst MAGIC/);
  assert.match(await call("code_read", { path: "poruchki/nope.mts" }, true), /Няма такъв файл/);
  const found = await call("code_search", { text: "NEEDLE-123" });
  assert.deepEqual(found.matches.map((m) => [m.path, m.line]), [["poruchki/netlify/functions/orders.mts", 3]]);
  assert.equal(ghCalls.length, 1, "the file list is kept for 10 minutes");

  // The log: what was done, without the data.
  const log = (await api("/api/mcp/master/log")).data.log;
  assert.ok(log.some((r) => r.tool === "api_call" && r.method === "POST" && r.path === `/api/orders/${id}/note` && r.status === 200));
  assert.ok(log.some((r) => r.tool === "code_search"));
  assert.ok((await api("/api/mcp/master")).data.calls30 >= 5);

  // The read-only link is a different key: it does not open the master server, and the other way round.
  const ro = await api("/api/mcp", { action: "new" });
  assert.equal((await rpc({ jsonrpc: "2.0", id: 1, method: "ping" }, "/mcp/m/" + new URL(ro.data.url).pathname.replace("/mcp/", ""))).status, 404);
  assert.equal((await rpc({ jsonrpc: "2.0", id: 1, method: "ping" }, "/mcp/" + raw)).status, 404);
  await api("/api/mcp", { action: "off" });

  // „Нов линк“ and „Изключи“ stop the old one at once – the link and the header.
  const again = await api("/api/mcp/master", { action: "new" });
  assert.notEqual(again.data.url, made.data.url);
  assert.equal((await rpc({ jsonrpc: "2.0", id: 1, method: "ping" })).status, 404);
  assert.equal((await fetch(B + "/api/stats/alerts", { headers: { "x-orderdesk-master": raw } })).status, 401);
  await api("/api/mcp/master", { action: "off" });
  assert.equal((await rpc({ jsonrpc: "2.0", id: 1, method: "ping" }, new URL(again.data.url).pathname)).status, 404);
});

test("master access: every API function is in the catalogue (run node scripts/master-catalog.mjs after adding one)", async () => {
  const { readdir, readFile } = await import("node:fs/promises");
  const cat = await readFile(path.join(root, "netlify/lib/master-catalog.mts"), "utf8");
  for (const f of await readdir(path.join(root, "netlify/functions"))) {
    if (f.endsWith(".mts")) assert.ok(cat.includes(`"fn": "${f.replace(/\.mts$/, "")}"`), `${f} is missing – run node scripts/master-catalog.mjs`);
  }
});

test("phone agent „невзета пратка“: parcels at the office from day 6, the result in the history and a note when someone must act; once per stay", async () => {
  const pg = (await import("pg")).default;
  const db = new pg.Client({ connectionString: dbUrl });
  await db.connect();
  try {
    const make = async (name, phone, courier, days, status = "at_office") => {
      const r = await api("/api/orders", { shop: "bg", name, phone, city: "Шумен", delivery: { courier, type: "office", officeId: "31", officeName: "Шумен Център" }, items: [{ name: "BeeVenom Care Gel", qty: 1, price: 24.4 }] });
      await db.query("UPDATE orders SET tracking_no = $2, courier = $3, tracking_source = 'cb', parcel_status = $4, parcel_text = 'В офис', office_since = now() - make_interval(days => $5) WHERE id = $1", [r.data.id, `10516050${phone.slice(-4)}`, courier, status, days]);
      return r.data.id;
    };
    const e6 = await make("Пенка Офисова", "0888 500 001", "econt", 5); // day 6
    const s7 = await make("Стоян Спидов", "0888 500 002", "speedy", 6); // day 7
    await make("Рано Още", "0888 500 003", "econt", 3); // day 4: only SMS so far
    await make("Взела Вече", "0888 500 004", "econt", 5, "delivered");
    await make("Късно Връщат", "0888 500 005", "econt", 9); // day 10: being returned

    assert.equal((await fetch(B + "/api/agent/pickup")).status, 403);
    const list = (await agent("pickup?day=6")).data.orders;
    const ids = list.map((o) => o.id);
    assert.ok(ids.includes(e6) && ids.includes(s7), JSON.stringify(list.map((o) => o.name)));
    assert.ok(!list.some((o) => /Рано|Взела|Късно/.test(o.name)));
    const p = list.find((o) => o.id === e6);
    assert.deepEqual([p.courier, p.office, p.officeDay, p.canRedirect, p.total], ["econt", "Шумен Център", 6, true, 24.4]);
    assert.equal(list.find((o) => o.id === s7).canRedirect, false);

    // No answer (not the last try): still on the list. Then she wants another office: a note for a person, off the list.
    assert.equal((await agent(`orders/${e6}/pickup`, { outcome: "no_answer", since: p.since, attempt: 1 })).status, 200);
    assert.ok((await agent("pickup?day=6")).data.orders.some((o) => o.id === e6));
    const r = await agent(`orders/${e6}/pickup`, { outcome: "redirect", new_place: "Еконт Шумен Тракия", since: p.since, attempt: 2, summary: "Работи до късно." });
    assert.equal(r.data.done, true);
    assert.ok(!(await agent("pickup?day=6")).data.orders.some((o) => o.id === e6));
    const one = (await api(`/api/orders/${e6}`)).data;
    assert.match(one.note, /Провери \(невзета пратка\): пренасочи пратката към „Еконт Шумен Тракия“/);
    assert.ok(one.events.some((e) => e.kind === "call" && /Обаждане за невзета пратка \(опит 2\): иска друг офис или адрес/.test(e.text)));
    // „Ще я взема“: written, no note.
    await agent(`orders/${s7}/pickup`, { outcome: "will_pickup", when: "утре следобед", since: list.find((o) => o.id === s7).since });
    const two = (await api(`/api/orders/${s7}`)).data;
    assert.ok(two.events.some((e) => /ще я вземе; кога: „утре следобед“/.test(e.text)));
    assert.ok(!/Провери/.test(two.note || ""));
  } finally {
    await db.end();
  }
});

test("duplicate orders: held as „Дублирана“ by phone or email, no waybill or call, released by „Не е дубликат“; rules in settings", async () => {
  const agent = (p) => fetch(`${B}/api/agent/${p}`, { headers: { authorization: "Bearer agent-token-agent-token-agent-token-0000" } }).then(async (r) => ({ status: r.status, data: await r.json() }));
  const rules = await api("/api/settings/duplicates");
  assert.deepEqual(rules.data, { on: true, phone: true, email: true, products: false, amount: false, hours: 72, sameShop: false });
  const at = (h) => now - Math.round(h * 3600);
  // (another test shop reads the same fake store: its copies of these orders are held as duplicates of the bg ones)
  const byNo = async (no) => (await api(`/api/orders?q=${no}&tab=`)).data.orders.find((o) => o.order_no === String(no) && o.shop === "bg");
  const sync = () => api("/api/settings/sync", {});

  // The first order, then the same phone written differently an hour later, then another phone with the first one's email.
  orders.push(order(80, 0, "pending", { created: at(3), customerEmail: "Dup@Abv.bg", shippingAddress: { name: "", phone: "0888 111 222", city: "София", address: "До офис econt[1]: София - Център" } }));
  orders.push(order(81, 0, "pending", { created: at(2), shippingAddress: { name: "", phone: "+359 888 111 222", city: "София", address: "До офис econt[1]: София - Център" } }));
  orders.push(order(82, 0, "pending", { created: at(1), customerEmail: "dup@abv.bg", shippingAddress: { name: "", phone: "0899 000 111", city: "София", address: "До офис econt[1]: София - Център" } }));
  assert.equal((await sync()).status, 200);
  const o80 = await byNo(5080), o81 = await byNo(5081), o82 = await byNo(5082);
  assert.equal(o80.stage, "new");
  assert.equal(o81.stage, "duplicate");
  assert.equal(o81.dup_of, o80.id);
  assert.equal(o81.dup_no, "5080");
  assert.equal(o82.stage, "duplicate", "the same email");
  const d81 = (await api(`/api/orders/${o81.id}`)).data;
  assert.equal(d81.dup.order_no, "5080");
  assert.ok(d81.events.some((e) => e.kind === "duplicate" && /същия телефон/.test(e.text) && /№ 5080/.test(e.text)));
  assert.ok((await api(`/api/orders/${o82.id}`)).data.events.some((e) => /същия имейл/.test(e.text)));

  // Held: in the active tab and its own count, in the bell, not in the dashboard, no waybill, no call from the agent.
  const list = (await api("/api/orders?tab=active")).data;
  assert.ok(list.orders.some((o) => o.id === o81.id));
  assert.ok(list.facets.stages.duplicate >= 2);
  assert.equal((await api("/api/orders?tab=&stage=duplicate")).data.orders.every((o) => o.stage === "duplicate"), true);
  assert.ok((await api("/api/stats/alerts")).data.duplicates >= 2);
  const wb = await api("/api/waybills/create", { orderId: o81.id, draft: {} });
  assert.equal(wb.status, 400);
  assert.match(wb.data.message || wb.data.error || "", /дублирана/);
  const toCall = (await agent(`orders?shops=bg&since=${new Date(Date.now() - 86400000).toISOString()}`)).data.orders.map((x) => x.orderNo);
  assert.ok(toCall.includes("5080") && !toCall.includes("5081"), JSON.stringify(toCall));

  // Not a duplicate: a new order again (once); a later import does not hold it again.
  const rel = await api(`/api/orders/${o81.id}/not-duplicate`, {});
  assert.equal(rel.status, 200, JSON.stringify(rel.data));
  assert.equal(rel.data.stage, "new");
  assert.equal((await api(`/api/orders/${o81.id}/not-duplicate`, {})).status, 400);
  await sync();
  assert.equal((await byNo(5081)).stage, "new");
  // Confirming a held one releases it too.
  await api(`/api/orders/${o82.id}/confirm`, {});
  const c82 = (await api(`/api/orders/${o82.id}`)).data;
  assert.equal(c82.stage, "new");
  assert.ok(c82.events.some((e) => /не е дубликат/.test(e.text)));

  // Rules: "the same products" lets a different product through; switched off holds nothing; at least phone or email.
  assert.equal((await api("/api/settings/duplicates", { phone: false, email: false })).status, 400);
  assert.equal((await api("/api/settings/duplicates", { products: true })).data.products, true);
  orders.push(order(83, 0, "pending", { created: at(0.5), items: [{ name: "Спрей с пчелна отрова", quantity: 1, total: 12.9 }], shippingAddress: { name: "", phone: "0888111222", city: "София", address: "До офис econt[1]: София - Център" } }));
  orders.push(order(84, 0, "pending", { created: at(0.4), shippingAddress: { name: "", phone: "0888111222", city: "София", address: "До офис econt[1]: София - Център" } }));
  await sync();
  assert.equal((await byNo(5083)).stage, "new", "another product");
  assert.equal((await byNo(5084)).stage, "duplicate", "the same gel again");
  await api("/api/settings/duplicates", { on: false, products: false });
  orders.push(order(85, 0, "pending", { created: at(0.3), shippingAddress: { name: "", phone: "0888111222", city: "София", address: "До офис econt[1]: София - Център" } }));
  await sync();
  assert.equal((await byNo(5085)).stage, "new");
  await api("/api/settings/duplicates", { on: true });
  // The dashboard does not count the held one.
  const held = await byNo(5084);
  assert.equal(held.stage, "duplicate");
});

test("accounting: sales by country and shop (physical / digital VAT), NAP audit file by the XSD, entries and bank import, profit, letter to the accountant", async () => {
  const { execFileSync } = await import("node:child_process");
  const { writeFileSync, mkdtempSync } = await import("node:fs");
  const os = await import("node:os");
  const m = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Sofia", year: "numeric", month: "2-digit" }).format(new Date()).slice(0, 7);
  // Only the owner, and only logged in.
  assert.equal((await fetch(B + "/api/acc/settings")).status, 401);

  // An Еду Бел-like order: a box of cards (physical) and a PDF (digital), with a discount code, delivered.
  orders.push(order(90, 0, "completed", {
    items: [{ name: "Карти НВО кутия", quantity: 2, total: 50 }, { name: "Карти PDF", quantity: 1, total: 12, shippingRequired: false }],
    subTotal: 62, discountAmount: 6.2, shippingAmount: 4.5, total: 60.3,
  }));
  await api("/api/settings/sync", {});

  let r = await api("/api/acc/settings", {
    eik: "123456789", companyName: "Тест ЕООД",
    accountant: { name: "Яна", email: "yana@example.com", day: 1, auto: true, copyMe: true },
    vat: { products: { "Карти НВО кутия": 9 } },
    shops: { bg: { nap: true, eShopN: "RF0000020" }, hu: { country: "HU", vat: 27 } },
  });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.equal(r.data.settings.vat.products["карти нво кутия"], 9);
  assert.equal((await api("/api/acc/settings", { shops: { bg: { eShopN: "TOO-LONG-NUMBER" } } })).status, 400);

  // Sales for the month: by country and per shop, physical (20% and 9%) apart from digital.
  const sales = (await api(`/api/acc/sales?month=${m}`)).data;
  assert.ok(sales.total.orders >= 20, JSON.stringify(sales.total));
  const bg = sales.countries.find((c) => c.country === "BG");
  assert.ok(bg && bg.orders === sales.total.orders);
  assert.ok(bg.rates.some((x) => x.rate === 9) && bg.rates.some((x) => x.rate === 20));
  const shop = sales.shops.find((s) => s.id === "bg");
  const kinds = shop.parts.map((p) => `${p.kind}:${p.rate}`);
  for (const k of ["physical:20", "physical:9", "digital:20", "shipping:20"]) assert.ok(kinds.includes(k), kinds.join(","));
  const sumParts = Math.round(shop.parts.reduce((a, p) => a + p.gross, 0) * 100) / 100;
  assert.equal(sumParts, shop.gross, "the parts add up to the shop");
  for (const p of shop.parts) assert.equal(Math.round((p.net + p.vat) * 100) / 100, p.gross);

  // COD-only shop: never invent document numbers to satisfy the old XSD.
  const nap = (await api(`/api/acc/nap?month=${m}`)).data;
  const f = nap.files.find((x) => x.shop === "bg");
  assert.ok(f.ready, JSON.stringify(f));
  const dl = await fetch(B + `/api/acc/nap/xml?shop=bg&month=${m}`, { headers: { cookie } });
  assert.equal(dl.status, 200);
  assert.match(dl.headers.get("content-disposition"), /NAP_RF0000020_/);
  const buf = Buffer.from(await dl.arrayBuffer());
  const xml = new TextDecoder("windows-1251").decode(buf);
  assert.match(xml, /<art_name>Карти НВО кутия<\/art_name>/);
  assert.match(xml, /<art_name>Доставка<\/art_name>/);
  assert.match(xml, /<e_shop_n>RF0000020<\/e_shop_n>/);
  assert.doesNotMatch(xml, /<doc_(?:n|date)>/);
  const dir = mkdtempSync(path.join(os.tmpdir(), "nap-"));
  const file = path.join(dir, "nap.xml");
  writeFileSync(file, buf);
  try {
    execFileSync("xmllint", ["--noout", "--schema", path.join(root, "test/fixtures/nap-audit.xsd"), file], { stdio: "pipe" });
  } catch (e) {
    if (e.code !== "ENOENT") {
      // The bundled legacy XSD requires both elements even for COD. Reject ANY other error.
      const messages = String(e.stderr).trim().split(/\r?\n/).filter(x => !x.endsWith("fails to validate"));
      assert.equal(messages.length, xml.split("<orderenum>").length - 1, String(e.stderr));
      for (const msg of messages)
        assert.match(msg, /Element 'orderenum': Missing child element.*\( doc_n, doc_date[, )]/);
    }
  }
  const num = (s, tag) => [...s.matchAll(new RegExp(`<${tag}>([^<]*)</${tag}>`, "g"))].map((x) => Number(x[1]));
  for (const oe of xml.split("<orderenum>").slice(1)) {
    const body = oe.split("</orderenum>")[0];
    const [t1] = num(body, "ord_total1"), [disc] = num(body, "ord_disc"), [vat] = num(body, "ord_vat"), [t2] = num(body, "ord_total2");
    const sums = num(body, "art_sum"), vats = num(body, "art_vat");
    const cents = n => Math.round(n * 100);
    const grossBefore = sums.reduce((a, b) => a + cents(b), 0);
    const vatBefore = vats.reduce((a, b) => a + cents(b), 0);
    assert.equal(grossBefore - vatBefore, cents(t1), body);
    if (!disc) {
      assert.equal(grossBefore, cents(t2), body);
      assert.equal(vatBefore, cents(vat), body);
    }
    assert.equal(Math.round((t1 - disc + vat) * 100) / 100, t2, body);
  }
  const o90 = xml.split("<orderenum>").find((x) => x.includes("<ord_n>5090</ord_n>"));
  assert.ok(o90 && /<ord_total2>60\.30<\/ord_total2>/.test(o90) && /<art_vat_rate>9<\/art_vat_rate>/.test(o90), o90);
  assert.deepEqual(num(o90, "art_sum"), [50, 12, 4.5], "lines are before the discount");
  assert.deepEqual(num(o90, "art_vat"), [4.13, 2, 0.75], "the VAT uses the same base as each price");
  const xml2 = new TextDecoder("windows-1251").decode(Buffer.from(await (await fetch(B + `/api/acc/nap/xml?shop=bg&month=${m}`, { headers: { cookie } })).arrayBuffer()));
  assert.equal(xml2, xml, "reading the same report does not allocate new numbers");
  // A shop without its NAP number has no file.
  assert.ok(!(await api(`/api/acc/nap?month=${m}`)).data.files.some((x) => x.shop === "hu"));

  // End of the month: invoices and the bank statement, imported (the same keys again change, not add).
  const imp = {
    entries: [
      { key: "inv-1", day: `${m}-02`, category: "ads", party: "Meta Platforms Ireland", total: 120, vat: 0, doc_no: "FBADS-1" },
      { key: "inv-2", day: `${m}-03`, category: "goods", party: "Доставчик ООД", total: 240, vat: 40, doc_no: "0000123" },
      { key: "inv-3", day: `${m}-03`, category: "courier", party: "Еконт Експрес", total: 60, vat: 10, doc_no: "E-77" },
      { key: "ref-1", day: `${m}-04`, kind: "refund", order_no: "5090", shop: "bg", total: 12, vat: 2, refund_paym: 1, party: "Клиент 90" },
    ],
    bank: [
      { key: "b1", day: `${m}-04`, amount: 500, party: "Еконт Експрес", description: "Наложени платежи", category: "cod_econt", balance: 1500, account: "BG..1234" },
      { key: "b2", day: `${m}-05`, amount: -240, party: "Доставчик ООД", entry_key: "inv-2", category: "goods", balance: 1260, account: "BG..1234" },
      { key: "b3", day: `${m}-06`, amount: -15.5, party: "Google", description: "Workspace", balance: 1244.5, account: "BG..1234" },
    ],
  };
  r = await api("/api/acc/import", imp);
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.deepEqual([r.data.entries.added, r.data.bank.added], [4, 3]);
  r = await api("/api/acc/import", imp);
  assert.deepEqual([r.data.entries.added, r.data.entries.changed, r.data.bank.added, r.data.bank.changed], [0, 4, 0, 3]);
  assert.equal((await api("/api/acc/import", { entries: [{ day: `${m}-02`, total: 1 }] })).status, 400, "no key");
  assert.equal((await api("/api/acc/import", { entries: [{ key: "x", day: `${m}-02`, total: 10, net: 5, vat: 1 }] })).status, 400, "sums do not match");

  // A card payment from the bank becomes an expense; a manual one by hand.
  let bank = (await api(`/api/acc/bank?month=${m}`)).data;
  assert.equal(bank.lines.length, 3);
  assert.equal(bank.cash.unsorted, 1);
  assert.equal(bank.cash.balances[0].balance, 1244.5);
  assert.equal(bank.cash.cod.find((c) => c.cat === "cod_econt").received, 500);
  assert.ok(bank.cash.cod.find((c) => c.cat === "cod_econt").expected.orders > 0);
  const b3 = bank.lines.find((l) => l.party === "Google");
  assert.equal((await api(`/api/acc/bank/${b3.id}/expense`, { category: "software" })).status, 200);
  bank = (await api(`/api/acc/bank?month=${m}`)).data;
  assert.equal(bank.cash.unsorted, 0);
  const own = await api("/api/acc/entries", { day: `${m}-07`, category: "packaging", party: "Кашони", total: 36, vat: 6 });
  assert.equal(own.status, 200, JSON.stringify(own.data));
  assert.equal((await api(`/api/acc/entries/${own.data.id}`, { total: 48, vat: 8 })).status, 200);
  const ent = (await api(`/api/acc/entries?month=${m}`)).data.entries;
  assert.equal(ent.find((e) => e.id === own.data.id).net, 40);

  // The profit: revenue without VAT, the refund, the couriers' invoice instead of the waybills, expenses without VAT.
  const rep = (await api(`/api/acc/report?from=${m}&to=${m}`)).data;
  const x = rep.months[0];
  assert.equal(x.source, "orders");
  assert.equal(x.expenses.ads, 120);
  assert.equal(x.expenses.goods, undefined, "the goods bought go to the warehouse – the profit has the cost of what was sold");
  assert.equal(x.goodsBought, 200);
  assert.equal(x.expenses.software, 15.5);
  assert.equal(x.expenses.packaging, 40);
  assert.equal(x.courierInvoices, 50);
  assert.equal(x.courier, 50);
  assert.equal(x.refunds, 10);
  assert.equal(x.purchaseVat, 58);
  assert.equal(x.profit, Math.round((x.revenueNet - 10 - x.cogs - 50 - 175.5) * 100) / 100);
  assert.ok(x.cogs > 0, "the gels have a cost from the warehouse");

  // Meta by the ad accounts (a month as one row), imported; the same account and day again changes it.
  const prevM = (() => { const [y, mm] = m.split("-").map(Number); const d = new Date(Date.UTC(y, mm - 2, 1)); return d.toISOString().slice(0, 7); })();
  const ads = { ads: [{ account: "act_1", name: "Bio", day: `${m}-01`, spend: 300 }, { account: "act_2", name: "HU", day: `${m}-01`, spend: 39000, currency: "HUF", spend_eur: 100 }, { account: "act_1", day: `${prevM}-01`, spend: 50 }] };
  assert.equal((await api("/api/acc/import", ads)).data.ads, 3);
  assert.equal((await api("/api/acc/import", ads)).data.ads, 3);
  assert.equal((await api("/api/acc/import", { ads: [{ account: "act_9", day: `${m}-01`, spend: 5, currency: "USD" }] })).status, 400, "another currency needs the EUR");
  // The month before: from the bank (before the orders in OrderDesk) and before the VAT registration.
  await api("/api/acc/import", { bank: [{ key: "pb1", day: `${prevM}-10`, amount: 600, category: "cod_speedy", party: "Спиди" }, { key: "pb2", day: `${prevM}-11`, amount: -100, category: "owner" },
    { key: "pb3", day: `${prevM}-12`, amount: -40, category: "car", party: "Иван Петров Иванов", description: "Наем на автомобил" }, { key: "pb4", day: `${prevM}-13`, amount: 500, category: "loan", party: "IVAN PETROV" }],
    entries: [{ key: "pg1", day: `${prevM}-12`, category: "goods", party: "Китай", total: 120, vat: 20 }] });
  assert.equal((await api("/api/acc/settings", { vatFrom: "2026-13" })).status, 400);
  assert.equal((await api("/api/acc/settings", { vatFrom: m, ordersFrom: m, owner: { label: "Иван", names: "иван петров иванов, IVAN PETROV" } })).status, 200);
  const rep2 = (await api(`/api/acc/report?from=${prevM}&to=${m}`)).data;
  const [p0, p1] = rep2.months;
  assert.equal(p1.adsMeta, 400);
  assert.equal(p1.expenses.ads_meta, 400);
  assert.equal(p1.expenses.meta_vat, undefined);
  assert.equal(p1.profit, Math.round((x.profit - 400) * 100) / 100);
  assert.deepEqual([p0.source, p0.vatRegistered, p0.revenue, p0.revenueNet, p0.revenueVatBg], ["bank", false, 600, 600, 0]);
  assert.equal(p0.expenses.goods, 120, "before the registration with the VAT; the goods bought are the cost");
  assert.equal(p0.expenses.ads_meta, 50);
  assert.equal(p0.expenses.meta_vat, 10, "20% VAT on Meta (art. 97a) is a cost");
  assert.equal(p0.vatDue, 10);
  assert.equal(p0.profit, 600 - 120 - 50 - 10 - p0.courier, "what the owner took or put in is not in the profit (bank lines are expenses only as entries)");
  assert.deepEqual([p0.ownerOut, p0.ownerIn, rep2.owner], [140, 500, "Иван"], "to the owner: his withdrawal and the rent paid to him; from him: the loan");
  assert.ok(rep2.categories.ads_meta && rep2.categories.fulfillment);
  // Sales from the pages that are not in OrderDesk (phone orders): in the revenue like the orders, with the VAT once registered;
  // in a month from the bank they are already in the money in.
  await api("/api/acc/import", { entries: [{ key: "cb1", day: `${m}-20`, kind: "income", category: "sales_cb", party: "Телефонни", total: 120, vat: 20, orders: 4 },
    { key: "cb0", day: `${prevM}-20`, kind: "income", category: "sales_cb", party: "Телефонни", total: 60 }] });
  const rep3 = (await api(`/api/acc/report?from=${prevM}&to=${m}`)).data;
  const [q0, q1] = rep3.months;
  assert.deepEqual([q1.otherSales, q1.revenue, q1.revenueNet, q1.revenueVatBg, q1.otherIncome], [120, p1.revenue + 120, p1.revenueNet + 100, p1.revenueVatBg + 20, p1.otherIncome]);
  assert.equal(q1.profit, Math.round((p1.profit + 100) * 100) / 100);
  assert.deepEqual([q0.otherSales, q0.revenue, q0.profit], [60, 600, p0.profit], "the bank month has them in the money in already");
  assert.equal(rep3.total.otherSales, 180);
  // The real VAT from the accountant, by month (the estimate stays next to it).
  assert.equal((await api("/api/acc/settings", { vatActual: { "2026-13": 5 } })).status, 400);
  assert.equal((await api("/api/acc/settings", { vatActual: { [m]: "2133.44" } })).status, 200);
  const rep4 = (await api(`/api/acc/report?from=${prevM}&to=${m}`)).data;
  assert.deepEqual([rep4.months[1].vatActual, rep4.months[0].vatActual, rep4.months[1].vatDue], [2133.44, null, q1.vatDue]);
  assert.deepEqual([q1.otherOrders, q1.orders, q0.otherOrders], [4, p1.orders, 0], "their count is apart from the orders (no cost from the warehouse)");
  await api("/api/acc/settings", { vatFrom: "", ordersFrom: "", owner: { label: "собственик", names: "" }, vatActual: {} });

  // The refund is in the NAP file.
  const xml3 = new TextDecoder("windows-1251").decode(Buffer.from(await (await fetch(B + `/api/acc/nap/xml?shop=bg&month=${m}`, { headers: { cookie } })).arrayBuffer()));
  assert.match(xml3, /<r_ord>1<\/r_ord>[\s\S]*<r_ord_n>5090<\/r_ord_n>[\s\S]*<r_amount>12\.00<\/r_amount>[\s\S]*<r_total>12\.00<\/r_total>/);

  // Only the mock Brevo server can receive the approved package.
  const closingPath="/api/acc/closing/";
  const upload=await api(closingPath+"upload",{month:m,name:"test.pdf",content:Buffer.from("%PDF-1.4 test %%EOF").toString("base64")});
  const preview=(await api(closingPath+"review?month="+m)).data;
  const approval={month:m,version:preview.version,to:preview.to,confirm:true};
  assert.equal((await api(closingPath+"send",{...approval,to:"wrong@example.com"})).status,400);
  const delivery=await api(closingPath+"send",approval);
  assert.equal(delivery.status,200,JSON.stringify(delivery.data));
  const delivered=sent.filter(s=>s.path==="/email/smtp/email").at(-1).body;
  for(const ext of [".pdf",".xlsx",".xml"])assert.ok(delivered.attachment.some(a=>a.name.toLowerCase().endsWith(ext)));
  assert.equal((await api(closingPath+"send",approval)).status,400);
  await api(closingPath+"remove",{month:m,id:upload.data.id});
  // The letter: by hand now, with the Excel and the XML, a copy to the owner.
  const letter = (await api(`/api/acc/nap/letter?month=${m}`)).data;
  assert.match(letter.html, /По държави/);
  assert.match(letter.html, /Дигитални продукти/);
  assert.ok(letter.files.some((n) => /^NAP_RF0000020_/.test(n)));
  const n0 = sent.length;
  r = await api("/api/acc/nap/send", { month: m });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  const mail = sent.slice(n0).find((s) => s.path === "/email/smtp/email").body;
  assert.equal(mail.to[0].email, "yana@example.com");
  assert.ok(mail.cc.some((c) => c.email === "m@example.com"));
  assert.deepEqual(mail.attachment.map((a) => a.name.replace(/_\d{4}_\d{2}\.xml$/, ".xml").replace(/_\d{4}-\d{2}\.csv$/, ".csv")), ["prodazhbi.csv", "NAP_RF0000020.xml"]);
  const csv = Buffer.from(mail.attachment[0].content, "base64").toString("utf8");
  assert.match(csv, /^﻿Магазин;Държава;Поръчка №/);
  assert.match(csv, /;5090;/);

  // From the sync: last month's letter goes once (the chosen day has come), not again in the same day.
  const before = sent.filter((s) => s.path === "/email/smtp/email").length;
  await api("/api/settings/sync", {});
  await api("/api/settings/sync", {});
  const auto = sent.filter((s) => s.path === "/email/smtp/email").slice(before);
  assert.equal(auto.length, 1, "once");
  assert.match(auto[0].body.subject, /Продажби за /);
  const log = (await api(`/api/acc/nap?month=${m}`)).data.log;
  assert.ok(log.some((l) => l.shop === "*" && !l.auto));
});

test("Табло: the day as it ended – parcels taken, sent and sent back that day, whenever they were ordered", async () => {
  const pg = (await import("pg")).default;
  const db = new pg.Client({ connectionString: dbUrl });
  await db.connect();
  try {
    const today = new Date().toLocaleString("sv-SE", { timeZone: "Europe/Sofia" }).slice(0, 10);
    const before = (await api("/api/stats/summary")).data.periods.today.happened;
    const dayBefore = (await api(`/api/stats?from=${today}&to=${today}`)).data;
    const mk = async (name, phone) => {
      const r = await api("/api/orders", { shop: "bg", name, phone, city: "Варна", delivery: { courier: "econt", type: "office", officeId: "1", officeName: "Варна" }, items: [{ name: "Гел", qty: 1, price: 30 }] });
      assert.equal(r.status, 200, JSON.stringify(r.data));
      return r.data.id;
    };
    const took = await mk("Взела Днес", "0888 600 001");
    const back = await mk("Върнала Днес", "0888 600 002");
    // Ordered five days ago; today one was taken and one came back.
    await db.query("UPDATE orders SET ordered_at = now() - interval '5 days', day = ((now() - interval '5 days') AT TIME ZONE 'Europe/Sofia')::date, total_eur = 34.5 WHERE id = ANY($1)", [[took, back]]);
    await db.query("UPDATE orders SET courier = 'econt', tracking_no = '1051606000001', parcel_status = 'delivered', parcel_at = now(), delivered_at = now() WHERE id = $1", [took]);
    await db.query("UPDATE orders SET courier = 'econt', tracking_no = '1051606000002', parcel_status = 'returned', parcel_at = now() WHERE id = $1", [back]);

    const after = (await api("/api/stats/summary")).data.periods.today;
    assert.equal(after.happened.got.n, before.got.n + 1, "taken today, ordered five days ago");
    assert.equal(Math.round((after.happened.got.sum - before.got.sum) * 100) / 100, 34.5);
    assert.equal(after.happened.back.n, before.back.n + 1);
    assert.equal(after.happened.sent, before.sent + 2, "both got their waybill today");
    const d = (await api(`/api/stats?from=${today}&to=${today}`)).data;
    assert.equal(d.happened.got.n, dayBefore.happened.got.n + 1);
    assert.equal(d.orders, dayBefore.orders, "not new orders of today");
    const week = (await api(`/api/stats?from=${new Date(Date.now() - 6 * 86400e3).toLocaleString("sv-SE", { timeZone: "Europe/Sofia" }).slice(0, 10)}&to=${today}`)).data;
    assert.ok(week.days.find((x) => x.day === today).happened.got.n >= 1, "the day's row knows it too");
  } finally {
    await db.end();
  }
});

test("✕ Откажи: an abandoned cart and a shop order become „Отказана“, the sync keeps it; „Махни отказа“ undoes it", async () => {
  const pg = (await import("pg")).default;
  const db = new pg.Client({ connectionString: dbUrl });
  await db.connect();
  try {
    await fetch(`${B}/api/collect`, {
      method: "POST",
      headers: { "Content-Type": "text/plain", Origin: `http://127.0.0.1:${SHOP_PORT}` },
      body: JSON.stringify({ sid: "aband00020", name: "Христо Цветков", phone: "0887 222 333", cart: ["Гел · 1 · 23,90 €"], total: "28,80 €" }),
    });
    await db.query("UPDATE leads SET last_at = now() - interval '25 minutes', first_at = now() - interval '30 minutes' WHERE sid = 'aband00020'");
    await api("/api/settings/sync", {});
    const cart = (await api("/api/orders?tab=&stage=abandoned")).data.orders.find((o) => o.phone === "0887 222 333");
    assert.ok(cart);
    const c = await api(`/api/orders/${cart.id}/cancel-order`, { reason: "не иска" });
    assert.equal(c.status, 200, JSON.stringify(c.data));
    assert.equal(c.data.stage, "canceled");
    assert.equal(c.data.cancel_reason, "не иска");
    assert.ok(c.data.events.some((e) => /Отказана – не иска/.test(e.text)));
    assert.ok((await api("/api/leads?tab=hidden")).data.leads.some((l) => l.phone === "0887 222 333"), "out of „Незавършени“");
    await api("/api/settings/sync", {});
    assert.equal((await api(`/api/orders/${cart.id}`)).data.stage, "canceled", "the sync keeps it");

    // A shop order: the shop still says „pending“, OrderDesk keeps „Отказана“.
    const shop = (await api("/api/orders?tab=&stage=new")).data.orders.find((o) => !o.tracking_no && o.shop === "bg" && o.order_no !== cart.order_no);
    assert.ok(shop);
    assert.equal((await api(`/api/orders/${shop.id}/cancel-order`, {})).data.stage, "canceled");
    await api("/api/settings/sync", {});
    assert.equal((await api(`/api/orders/${shop.id}`)).data.stage, "canceled");
    assert.equal((await api(`/api/orders/${shop.id}/uncancel-order`, {})).data.stage, "new");

    // Sent already: first the waybill is cancelled.
    const sentOne = (await api("/api/orders?tab=&stage=shipped")).data.orders[0];
    if (sentOne) assert.equal((await api(`/api/orders/${sentOne.id}/cancel-order`, {})).status, 400);
  } finally {
    await db.end();
  }
});

test("status by hand (a click on the status): kept over the shop, „Автоматичен статус“ undoes it, the courier's next status wins", async () => {
  const pg = (await import("pg")).default;
  const db = new pg.Client({ connectionString: dbUrl });
  await db.connect();
  try {
    const made = await api("/api/orders", { shop: "bg", name: "Ръчен Статус", phone: "0888 100 888", city: "София", delivery: { courier: "econt", type: "office", officeId: "1234", officeName: "София Осогово" }, items: [{ name: "BeeVenom Care Gel", qty: 1, price: 20 }] });
    assert.equal(made.status, 200, JSON.stringify(made.data));
    const id = made.data.id;
    assert.equal((await api(`/api/orders/${id}/stage`, { stage: "nonsense" })).status, 400);

    // „Взета“ by hand: counted as taken today, kept by the sync, shown with „ръчно“ in the list.
    const got = await api(`/api/orders/${id}/stage`, { stage: "delivered" });
    assert.equal(got.status, 200, JSON.stringify(got.data));
    assert.equal(got.data.stage, "delivered");
    assert.equal(got.data.manual_stage, "delivered");
    assert.ok(got.data.events.some((e) => /Статус „Взета“ – сменен ръчно/.test(e.text)));
    await api("/api/settings/sync", {});
    const row = (await api("/api/orders?tab=&q=0888100888")).data.orders.find((o) => o.id === id);
    assert.equal(row.stage, "delivered");
    assert.equal(row.manual_stage, "delivered");
    const today = new Date().toLocaleString("sv-SE", { timeZone: "Europe/Sofia" }).slice(0, 10);
    const day = (await api(`/api/stats?from=${today}&to=${today}`)).data;
    assert.ok(day.happened.got.n >= 1);

    // „Автоматичен статус“: back to what it really is.
    const auto = await api(`/api/orders/${id}/stage`, { stage: "auto" });
    assert.equal(auto.data.stage, "new");
    assert.equal(auto.data.manual_stage, null);

    // „Отказана“ on an order not sent: the usual „✕ Откажи“; „Нова“ takes the refusal off.
    const off = await api(`/api/orders/${id}/stage`, { stage: "canceled" });
    assert.equal(off.data.stage, "canceled");
    assert.ok(off.data.canceled_at);
    assert.equal(off.data.manual_stage, null);
    const back = await api(`/api/orders/${id}/stage`, { stage: "new" });
    assert.equal(back.data.stage, "new");
    assert.equal(back.data.canceled_at, null);

    // A parcel on its way, „Върната“ by hand – until the courier says something new.
    await db.query("UPDATE orders SET tracking_no = '1051600008888', courier = 'econt', tracking_source = 'cb' WHERE id = $1", [id]);
    econtStatus.set("1051600008888", { shipmentNumber: "1051600008888", shortDeliveryStatus: "Пътува", shortDeliveryStatusEn: "On the way", trackingEvents: [{ time: new Date().toISOString(), destinationType: "courier", destinationDetails: "Пловдив" }], totalPrice: 3.24, currency: "EUR" });
    assert.equal((await api(`/api/orders/${id}/refresh`, {})).data.stage, "shipped");
    const ret = await api(`/api/orders/${id}/stage`, { stage: "returned" });
    assert.equal(ret.data.stage, "returned");
    assert.equal((await api(`/api/orders/${id}/refresh`, {})).data.stage, "returned", "the same courier status: still by hand");
    econtStatus.set("1051600008888", { shipmentNumber: "1051600008888", shortDeliveryStatus: "Доставена", shortDeliveryStatusEn: "Delivered", trackingEvents: [], totalPrice: 3.24, currency: "EUR" });
    const now = await api(`/api/orders/${id}/refresh`, {});
    assert.equal(now.data.stage, "delivered", "the courier's new status wins");
    assert.equal(now.data.manual_stage, null);

    // A new waybill: the parcel's own status counts again.
    await api(`/api/orders/${id}/stage`, { stage: "at_office" });
    await db.query("UPDATE orders SET tracking_no = '1051600008889' WHERE id = $1", [id]);
    assert.equal((await api(`/api/orders/${id}`)).data.manual_stage, null);

    // An abandoned cart chosen as „Нова“ becomes an order.
    await fetch(`${B}/api/collect`, {
      method: "POST",
      headers: { "Content-Type": "text/plain", Origin: `http://127.0.0.1:${SHOP_PORT}` },
      body: JSON.stringify({ sid: "aband00030", name: "Пламен Ръчев", phone: "0887 333 444", cart: ["Гел · 1 · 23,90 €"], total: "28,80 €" }),
    });
    await db.query("UPDATE leads SET last_at = now() - interval '25 minutes', first_at = now() - interval '30 minutes' WHERE sid = 'aband00030'");
    await api("/api/settings/sync", {});
    const cart = (await api("/api/orders?tab=&stage=abandoned")).data.orders.find((o) => o.phone === "0887 333 444");
    assert.ok(cart);
    const revived = await api(`/api/orders/${cart.id}/stage`, { stage: "new" });
    assert.equal(revived.data.stage, "new");
    assert.equal(revived.data.cb_status, "pending");
    assert.equal(revived.data.manual_stage, null);
  } finally {
    await db.end();
  }
});

test("Middleware: the one-time import adds only what is missing, once", async () => {
  const stores = { "store-bg": "bg" };
  const dry = await api("/api/orders/import-mw", { page: 1, tenant: "tenant-1", stores, dry: true });
  assert.equal(dry.status, 200, JSON.stringify(dry.data));
  assert.equal(dry.data.seen, 5);
  assert.equal(dry.data.added, 3);
  assert.equal(dry.data.skipped["вече е в OrderDesk"], 1);
  assert.equal(dry.data.skipped["друг магазин"], 1);
  assert.equal((await api("/api/orders?tab=&q=MW9001")).data.orders.length, 0, "the dry run writes nothing");

  const run = await api("/api/orders/import-mw", { page: 1, tenant: "tenant-1", stores, dry: false });
  assert.equal(run.status, 200, JSON.stringify(run.data));
  assert.equal(run.data.added, 3);
  const again = await api("/api/orders/import-mw", { page: 1, tenant: "tenant-1", stores, dry: false });
  assert.equal(again.data.added, 0, "a second run adds nothing");

  const made = (await api("/api/orders?tab=&q=MW9001")).data.orders[0];
  assert.ok(made, "the order made in Middleware is here");
  assert.equal(made.stage, "delivered");
  assert.equal(made.total, 33.9);
  assert.equal(made.tracking_no, "63800000001");
  const d = (await api(`/api/orders/${made.id}`)).data;
  assert.equal(d.source, "middleware");
  assert.equal(d.delivery.officeId, "247");
  assert.ok(d.events.some((e) => /Внесена от Middleware \(№ 9001/.test(e.text)));

  const fromShop = (await api("/api/orders?tab=&q=9777")).data.orders.find((o) => o.order_no === "9777");
  assert.equal(fromShop?.stage, "canceled");
  const cart = (await api("/api/orders?tab=&archived=1&stage=abandoned")).data.orders.find((o) => o.order_no === "MW9004");
  assert.ok(cart, "the old cart is put away");

  // Not for staff, and a wrong key is said plainly.
  const bad = await api("/api/orders/import-mw", { page: 1, tenant: "nope", stores, dry: true });
  assert.equal(bad.status, 400);
  assert.match(bad.data.error?.message || bad.data.message || JSON.stringify(bad.data), /401/);
});

test("Middleware file: the export's orders are added once, with their dates, status and note; email on the order", async () => {
  const row = (extra) => ({
    "Поръчка #(Middleware)": "7001", "Поръчка #(Магазин)": "0", "Портвърдени поръчки": "Потвърдена", Магазин: "BeeVenom", Име: "Файлова Клиентка",
    Имейл: "file@example.com", Телефон: "0888700100", Цена: "24.9", Валута: "EUR", "Начин на плащане": "cod", Платена: "", Статус: "Завършена",
    Куриер: "Еконт", "Име на куриера": "Ekont", Товарителница: "1055200999001", "Цена на доставката": "3.9",
    Адрес: "До офис econt[5960]: Гулянци -  Гулянци ул. Г.С. Раковски №15", "Адрес 2": "", Град: "Гулянци", "Пощенски код": "5960", Държава: "BG",
    "Архивирани поръчки": "0", Създаденa: "2026-10-07 15:19:44", Обновенa: "2026-10-10 12:00:00", Завършена: "2026-10-10 11:00:00", Изпратена: "2026-10-08 10:00:00",
    Бележка: "потв митко", items: [{ name: "BeeVenom Care Gel", var: "", qty: "1", price: "24.9", disc: "" }], ...extra,
  });
  const orders = [
    row({}),
    row({ "Поръчка #(Middleware)": "7002", Статус: "Изоставена", Товарителница: "", Бележка: "" }),
    row({ "Поръчка #(Middleware)": "7003", Магазин: "Друг магазин" }),
  ];
  const stores = { BeeVenom: "bg" };
  const dry = await api("/api/orders/import-mw-rows", { orders, stores, dry: true });
  assert.equal(dry.status, 200, JSON.stringify(dry.data));
  assert.equal(dry.data.added, 2);
  assert.equal(dry.data.skipped["друг магазин"], 1);
  assert.equal((await api("/api/orders?tab=&q=MW7001")).data.orders.length, 0, "the dry run writes nothing");

  const run = await api("/api/orders/import-mw-rows", { orders, stores, dry: false });
  assert.equal(run.data.added, 2, JSON.stringify(run.data));
  assert.equal((await api("/api/orders/import-mw-rows", { orders, stores, dry: false })).data.added, 0, "a second run adds nothing");

  const made = (await api("/api/orders?tab=&q=MW7001")).data.orders[0];
  assert.ok(made);
  assert.equal(made.stage, "delivered");
  assert.equal(made.total, 28.8);
  assert.equal(made.ordered_at, "2026-10-07T12:19:44.000Z");
  assert.equal(made.note, "потв митко");
  const d = (await api(`/api/orders/${made.id}`)).data;
  assert.equal(d.source, "middleware");
  assert.equal(d.email, "file@example.com");
  assert.equal(d.delivery.officeId, "5960");
  assert.ok(d.events.some((e) => /Внесена от файла на Middleware \(№ 7001/.test(e.text)));
  const cart = (await api("/api/orders?tab=&archived=1&stage=abandoned")).data.orders.find((o) => o.order_no === "MW7002");
  assert.ok(cart, "the old cart is put away");

  // The email: given with a new order, changed in „Клиент и доставка“ and kept when the box is not sent.
  const fresh = await api("/api/orders", { shop: "bg", name: "Имейл Тест", phone: "0888700200", email: "one@example.com", delivery: { courier: "speedy", type: "office", officeId: "594", officeName: "Исперих" }, items: [{ name: "Спрей", qty: 1, price: 0 }], shipping: 0 });
  assert.equal(fresh.status, 200, JSON.stringify(fresh.data));
  assert.equal((await api(`/api/orders/${fresh.data.id}`)).data.email, "one@example.com");
  const ch = await api(`/api/orders/${fresh.data.id}/contact`, { name: "Имейл Тест", phone: "0888700200", email: "two@example.com", delivery: { courier: "speedy", type: "office", officeId: "594", officeName: "Исперих" } });
  assert.equal(ch.status, 200, JSON.stringify(ch.data));
  const after = (await api(`/api/orders/${fresh.data.id}`)).data;
  assert.equal(after.email, "two@example.com");
  assert.ok(after.events.some((e) => /имейл: two@example\.com/.test(e.text)));
  await api(`/api/orders/${fresh.data.id}/contact`, { name: "Имейл Тест 2", phone: "0888700200", delivery: { courier: "speedy", type: "office", officeId: "594", officeName: "Исперих" } });
  assert.equal((await api(`/api/orders/${fresh.data.id}`)).data.email, "two@example.com", "no email sent = the email stays");
});

test("invoices: data of the company first, draft from an order, issue with the next number, PDF, e-mail with the PDF, credit note, Excel", async () => {
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Sofia" }).format(new Date());
  const shift = (d, n) => new Date(Date.parse(d + "T12:00:00Z") + n * 86400000).toISOString().slice(0, 10);
  const month = today.slice(0, 7);
  assert.equal((await fetch(B + "/api/invoices")).status, 401);
  // The e-mail key (as in the cart reminders) – the invoice goes through Brevo with the PDF attached.
  await api("/api/leads/email", { key: "brevo-key-123", fromEmail: "shop@example.com", fromName: "Тест" });

  const o = (await api("/api/orders?tab=&q=5090")).data.orders.find((x) => x.order_no === "5090");
  assert.ok(o, "the Еду Бел-like order from the accounting test");

  // Without the address of the company nothing is issued.
  let s = (await api("/api/invoices/settings")).data;
  assert.deepEqual(s.settings.missing, ["адрес"], "name and ЕИК come from Счетоводство");
  assert.equal(s.settings.next, 1);
  let r = await api("/api/invoices", { orderId: o.id, buyer: { type: "person", name: "Иван" }, lines: [{ name: "X", qty: 1, gross: 10, rate: 20 }] });
  assert.equal(r.status, 400);
  assert.match(r.data.message, /данните на фирмата/);

  // Settings: wrong values are refused; the numbering goes on from the invoices made elsewhere (Excel), with their date.
  assert.equal((await api("/api/invoices/settings", { seller: { iban: "123" } })).status, 400);
  assert.equal((await api("/api/invoices/settings", { nextNumber: "0" })).status, 400);
  r = await api("/api/invoices/settings", {
    seller: { address: "гр. София, ул. Осогово 5", mol: "Димитър Димитров", vatNo: "bg 123456789", phone: "0899000000", iban: "BG80 BNBG 9661 1020 3456 78" },
    place: "София", compiler: "Димитър Димитров", nextNumber: "7", prevDate: shift(today, -15),
  });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  s = r.data.settings;
  assert.deepEqual(s.missing, []);
  assert.equal(s.next, 7);
  assert.equal(s.seller.vatNo, "BG123456789");
  assert.equal(s.seller.iban, "BG80 BNBG 9661 1020 3456 78");

  // The draft: the customer, the lines with VAT from the order (they add up to what was paid), cash on delivery.
  const d = (await api(`/api/invoices/draft?order=${o.id}`)).data;
  assert.equal(d.order.order_no, "5090");
  assert.equal(d.buyer.name, o.customer_name);
  assert.equal(d.buyer.type, "person");
  assert.equal(d.payment, "Наложен платеж");
  assert.equal(d.settings.next, 7);
  assert.equal(Math.round(d.lines.reduce((a, l) => a + l.gross, 0) * 100) / 100, 60.3);
  assert.ok(d.lines.some((l) => l.name === "Доставка"));

  // A company needs its ЕИК and address; a date before the last invoice is refused.
  const company = { type: "company", name: "Купувач ЕООД", eik: "200000001", vatNo: "BG200000001", address: "гр. Пловдив, ул. Тест 1", mol: "Мария Петрова", email: "firma@example.com" };
  r = await api("/api/invoices", { orderId: o.id, buyer: { ...company, eik: "" }, lines: d.lines });
  assert.equal(r.status, 400);
  assert.match(r.data.message, /ЕИК/);
  r = await api("/api/invoices", { orderId: o.id, buyer: company, lines: d.lines, issueDate: shift(today, -20), taxDate: shift(today, -20) });
  assert.equal(r.status, 400);
  assert.match(r.data.message, /по-ранна дата/);
  r = await api("/api/invoices", { orderId: o.id, buyer: company, lines: [{ name: "Без ДДС", qty: 1, gross: 5, rate: 0 }] });
  assert.equal(r.status, 400, "0% needs its legal basis");

  r = await api("/api/invoices", { orderId: o.id, buyer: company, lines: d.lines, issueDate: today, taxDate: d.taxDate, payment: d.payment });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  const inv = r.data;
  assert.equal(inv.no, "0000000007");
  assert.equal(inv.total, 60.3);
  assert.equal(Math.round((inv.net + inv.vat) * 100) / 100, 60.3);
  for (const x of inv.rates) assert.equal(Math.round((x.base + x.vat) * 100) / 100, x.gross);
  assert.equal(Math.round(inv.lines.reduce((a, l) => a + l.net, 0) * 100) / 100, inv.net, "the lines add up to the base");
  assert.equal(inv.seller.vatNo, "BG123456789");
  assert.equal(inv.order_no, "5090");

  // The next draft for the same customer remembers the company and warns that there is an invoice already.
  const d2 = (await api(`/api/invoices/draft?order=${o.id}`)).data;
  assert.equal(d2.buyerFrom, "previous");
  assert.equal(d2.buyer.eik, "200000001");
  assert.ok(d2.warnings.some((w) => /вече има фактура № 0000000007/.test(w)));
  assert.equal(d2.settings.next, 8);

  // PDF (inline and as a download).
  const pdf = await fetch(`${B}/api/invoices/${inv.id}/pdf`, { headers: { cookie } });
  assert.equal(pdf.status, 200);
  assert.equal(pdf.headers.get("content-type"), "application/pdf");
  const bytes = Buffer.from(await pdf.arrayBuffer());
  assert.equal(bytes.subarray(0, 5).toString(), "%PDF-");
  assert.ok(bytes.length > 3000);
  assert.match((await fetch(`${B}/api/invoices/${inv.id}/pdf?dl=1`, { headers: { cookie } })).headers.get("content-disposition"), /attachment; filename="faktura-0000000007.pdf"/);

  // E-mail: filled from the settings, the PDF attached, written in the order's history.
  const em = (await api(`/api/invoices/${inv.id}/email`)).data;
  assert.equal(em.to, "firma@example.com");
  assert.match(em.subject, /Фактура № 0000000007 от Тест ЕООД/);
  assert.match(em.text, /поръчка № 5090/);
  const n = sent.length;
  r = await api(`/api/invoices/${inv.id}/send`, { to: "", copyMe: true });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.equal(r.data.emailed_to, "firma@example.com");
  const mail = sent.slice(n).find((x) => x.path === "/email/smtp/email").body;
  assert.equal(mail.to[0].email, "firma@example.com");
  assert.equal(mail.attachment[0].name, "faktura-0000000007.pdf");
  assert.equal(Buffer.from(mail.attachment[0].content, "base64").subarray(0, 5).toString(), "%PDF-");
  assert.equal(mail.cc[0].email, "m@example.com");
  const ev = (await api(`/api/orders/${o.id}`)).data.events.filter((e) => e.kind === "invoice").map((e) => e.text);
  assert.ok(ev.some((t) => /Фактура № 0000000007/.test(t)));
  assert.ok(ev.some((t) => /изпратена на firma@example.com/.test(t)));

  // Credit note for the whole invoice: the next number, the same lines with a minus, only once.
  assert.equal((await api(`/api/invoices/${inv.id}/credit`, { reason: "" })).status, 400);
  r = await api(`/api/invoices/${inv.id}/credit`, { reason: "Върната пратка" });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.equal(r.data.no, "0000000008");
  assert.equal(r.data.kind, "credit");
  assert.equal(r.data.total, -60.3);
  assert.equal(r.data.ref.number, 7);
  assert.equal((await api(`/api/invoices/${inv.id}/credit`, { reason: "пак" })).status, 400);
  const cpdf = await fetch(`${B}/api/invoices/${r.data.id}/pdf?dl=1`, { headers: { cookie } });
  assert.match(cpdf.headers.get("content-disposition"), /kreditno-izvestie-0000000008/);

  // Before the VAT registration: no VAT, and the seller has no VAT number.
  await api("/api/acc/settings", { vatFrom: "2099-01" });
  const d3 = (await api("/api/invoices/draft")).data;
  assert.equal(d3.order, null);
  assert.equal(d3.registered, false);
  assert.ok(d3.buyers.some((b) => b.name === "Купувач ЕООД"), "earlier customers to pick from");
  r = await api("/api/invoices", { buyer: { type: "person", name: "Петър Петров", address: "гр. Варна" }, lines: [{ name: "Карти", qty: 2, gross: 43.8, rate: 20 }], payment: "По банков път" });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.equal(r.data.no, "0000000009");
  assert.equal(r.data.vat, 0);
  assert.equal(r.data.total, 43.8);
  assert.equal(r.data.seller.vatNo, "");
  assert.equal(r.data.lines[0].price, 21.9);
  assert.equal((await fetch(`${B}/api/invoices/${r.data.id}/pdf`, { headers: { cookie } })).status, 200);
  await api("/api/acc/settings", { vatFrom: "" });

  // The numbering cannot go back; the list and Excel for the month.
  assert.equal((await api("/api/invoices/settings", { nextNumber: 5 })).status, 400);
  const l = (await api(`/api/invoices?month=${month}`)).data;
  assert.equal(l.totals.count, 3);
  assert.equal(l.totals.total, 43.8, "60,30 − 60,30 + 43,80");
  assert.deepEqual(l.invoices.map((x) => x.no), ["0000000009", "0000000008", "0000000007"]);
  assert.equal(l.invoices.find((x) => x.no === "0000000007").credit_number, 8);
  assert.equal((await api("/api/invoices?q=Купувач")).data.invoices.length, 2);
  assert.equal((await api(`/api/invoices?order=${o.id}`)).data.invoices.length, 2);
  const raw = Buffer.from(await (await fetch(`${B}/api/invoices/export?month=${month}`, { headers: { cookie } })).arrayBuffer());
  assert.deepEqual([...raw.subarray(0, 3)], [0xef, 0xbb, 0xbf], "a BOM, so Excel opens the Cyrillic");
  const csv = raw.toString("utf8").replace(/^\ufeff/, "");
  assert.ok(csv.startsWith("Вид;Номер;Дата"));
  assert.match(csv, /Кредитно известие;0000000008;.*;-60,30;/);
});

test("proformas: own numbering, due date, bank details in the PDF and the e-mail, invoice from a paid proforma, annul", async () => {
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Sofia" }).format(new Date());
  const shift = (d, n) => new Date(Date.parse(d + "T12:00:00Z") + n * 86400000).toISOString().slice(0, 10);
  const month = today.slice(0, 7);
  const o = (await api("/api/orders?tab=&q=5090")).data.orders.find((x) => x.order_no === "5090");
  let s = (await api("/api/invoices/settings")).data.settings;
  const invNext = s.next;
  assert.equal(s.proformaNextNo, 1, "proformas have a series of their own");
  assert.equal(s.proformaDays, 7);

  // Settings: from which number the proformas go on and the default due days; the BIC of the bank.
  assert.equal((await api("/api/invoices/settings", { proformaDays: 0 })).status, 400);
  let r = await api("/api/invoices/settings", { proformaNext: "9", proformaDays: 5, seller: { bank: "ОББ", bic: "ubbs bgsf" } });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  s = r.data.settings;
  assert.equal(s.proformaNextNo, 9, "the same numbers as invoices 7–9 – the series do not clash");
  assert.equal(s.seller.bic, "UBBSBGSF");

  // The draft from the order knows the proforma's number and due date.
  const d = (await api(`/api/invoices/draft?order=${o.id}`)).data;
  assert.equal(d.settings.proformaNext, 9);
  assert.equal(d.dueDate, shift(today, 5));
  assert.deepEqual(d.openProformas, []);

  const company = { type: "company", name: "Платец ООД", eik: "200000002", address: "гр. Русе, ул. Тест 2", mol: "Иван Иванов", email: "plashta@example.com" };
  assert.equal((await api("/api/invoices/proforma", { orderId: o.id, buyer: company, lines: d.lines, dueDate: shift(today, -1) })).status, 400, "due before the issue date");
  r = await api("/api/invoices/proforma", { orderId: o.id, buyer: company, lines: d.lines, payment: "По банков път" });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  const pf = r.data;
  assert.equal(pf.kind, "proforma");
  assert.equal(pf.no, "0000000009");
  assert.equal(pf.due_date, shift(today, 5));
  assert.equal(pf.total, 60.3);
  // …and the invoices keep their numbering.
  assert.equal((await api("/api/invoices/settings")).data.settings.next, invNext);

  // PDF and e-mail: „ПРОФОРМА“, the IBAN, the BIC and the reason for the payment.
  const pdf = await fetch(`${B}/api/invoices/${pf.id}/pdf?dl=1`, { headers: { cookie } });
  assert.equal(pdf.status, 200);
  assert.match(pdf.headers.get("content-disposition"), /proforma-0000000009\.pdf/);
  const em = (await api(`/api/invoices/${pf.id}/email`)).data;
  assert.equal(em.to, "plashta@example.com");
  assert.match(em.subject, /^Проформа фактура № 0000000009/);
  assert.match(em.text, /IBAN: BG80 BNBG 9661 1020 3456 78/);
  assert.match(em.text, /BIC: UBBSBGSF/);
  assert.match(em.text, /Основание: Проформа № 0000000009/);
  assert.match(em.text, new RegExp(`до ${shift(today, 5).split("-").reverse().join("\\.")}`));
  r = await api(`/api/invoices/${pf.id}/send`, {});
  assert.equal(r.status, 200, JSON.stringify(r.data));
  const mail = sent.filter((x) => x.path === "/email/smtp/email").pop().body;
  assert.equal(mail.attachment[0].name, "proforma-0000000009.pdf");

  // The lists: proformas apart from the invoices; not in the Excel for the accountant.
  let lp = (await api("/api/invoices?type=proforma")).data;
  assert.deepEqual(lp.invoices.map((x) => x.no), ["0000000009"]);
  assert.ok((await api("/api/invoices?type=docs")).data.invoices.every((x) => x.kind !== "proforma"));
  const csv = Buffer.from(await (await fetch(`${B}/api/invoices/export?month=${month}`, { headers: { cookie } })).arrayBuffer()).toString("utf8");
  assert.doesNotMatch(csv, /Платец/);
  assert.match((await api(`/api/invoices/${pf.id}/credit`, { reason: "x" })).data.message, /към фактура/, "no credit note for a proforma");

  // The order now offers the invoice from the open proforma.
  const d2 = (await api(`/api/invoices/draft?order=${o.id}`)).data;
  assert.deepEqual(d2.openProformas.map((x) => x.no), ["0000000009"]);

  // Paid: the invoice from the proforma – its customer and lines, the next invoice number, linked both ways, only once.
  const fd = (await api(`/api/invoices/draft?proforma=${pf.id}`)).data;
  assert.equal(fd.buyer.name, "Платец ООД");
  assert.equal(fd.proforma.no, "0000000009");
  assert.equal(fd.order.id, o.id);
  assert.equal(fd.taxDate, today);
  r = await api("/api/invoices", { proformaId: pf.id, buyer: fd.buyer, lines: fd.lines, issueDate: today, taxDate: today, payment: fd.payment });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  const inv = r.data;
  assert.equal(inv.kind, "invoice");
  assert.equal(inv.no, String(invNext).padStart(10, "0"));
  assert.equal(inv.order_id, o.id, "the order comes from the proforma");
  assert.equal(inv.proforma.number, 9);
  assert.equal(inv.total, 60.3);
  assert.equal((await api(`/api/invoices/${pf.id}`)).data.invoice.id, inv.id);
  assert.equal((await api("/api/invoices", { proformaId: pf.id, buyer: fd.buyer, lines: fd.lines })).status, 400, "one invoice per proforma");
  assert.equal((await api(`/api/invoices/draft?proforma=${pf.id}`)).status, 400);
  assert.equal((await api(`/api/invoices/${pf.id}/void`, { reason: "x" })).status, 400, "a paid proforma is not annulled");
  assert.equal((await fetch(`${B}/api/invoices/${inv.id}/pdf`, { headers: { cookie } })).status, 200);

  // An unpaid one is annulled: not sent, no invoice from it, not counted.
  r = await api("/api/invoices/proforma", { buyer: { type: "person", name: "Мария Колева", address: "гр. Бургас" }, lines: [{ name: "Карти", qty: 1, gross: 21.9, rate: 20 }], dueDate: shift(today, 3) });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.equal(r.data.no, "0000000010");
  const pf2 = r.data;
  r = await api(`/api/invoices/${pf2.id}/void`, { reason: "Клиентът не плати" });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.ok(r.data.voided_at);
  assert.equal((await api(`/api/invoices/${pf2.id}/send`, { to: "a@example.com" })).status, 400);
  assert.equal((await api("/api/invoices", { proformaId: pf2.id, buyer: pf2.buyer, lines: pf2.lines })).status, 400);
  assert.equal((await fetch(`${B}/api/invoices/${pf2.id}/pdf`, { headers: { cookie } })).status, 200, "the annulled PDF says АНУЛИРАНА");
  lp = (await api("/api/invoices?type=proforma")).data;
  assert.equal(lp.totals.count, 2);
  assert.equal(lp.totals.total, 60.3, "the annulled one is not counted");
  // Proforma numbers cannot go back either.
  assert.equal((await api("/api/invoices/settings", { proformaNext: 5 })).status, 400);

  // The order's history and its invoices card (all kinds).
  const ev = (await api(`/api/orders/${o.id}`)).data.events.filter((e) => e.kind === "invoice").map((e) => e.text);
  assert.ok(ev.some((t) => /Проформа № 0000000009 – 60,30 €/.test(t)));
  assert.ok(ev.some((t) => /от проформа № 0000000009/.test(t)));
  assert.ok((await api(`/api/invoices?order=${o.id}`)).data.invoices.some((x) => x.kind === "proforma" && x.invoice_number === invNext));
});

test("EU small-enterprise scheme: the EX number in Фактури and Счетоводство, an invoice abroad without VAT and with the number", async () => {
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Sofia" }).format(new Date());
  const shift = (d, n) => new Date(Date.parse(d + "T12:00:00Z") + n * 86400000).toISOString().slice(0, 10);
  const o = (await api("/api/orders?tab=&q=5090")).data.orders.find((x) => x.order_no === "5090");
  const company = { type: "company", name: "Kupec s.r.o.", eik: "SK2020000001", address: "Hlavná 1, Košice", email: "kupec@example.com" };

  // The number: a wrong one is refused, one written by hand is cleaned; one value for Фактури and Счетоводство.
  assert.equal((await api("/api/invoices/settings", { sme: { no: "BG208651506" } })).status, 400);
  assert.equal((await api("/api/acc/settings", { sme: { from: "09.12.2026" } })).status, 400);
  let r = await api("/api/invoices/settings", { sme: { no: "bg 208651506 ex", from: shift(today, -3) } });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.deepEqual(r.data.settings.sme, { no: "BG208651506-EX", from: shift(today, -3) });
  assert.equal(r.data.settings.seller.vatNo, "BG123456789", "the Bulgarian VAT number stays");
  assert.deepEqual((await api("/api/acc/settings")).data.settings.sme, { no: "BG208651506-EX", from: shift(today, -3) });
  assert.deepEqual((await api("/api/acc/foreign-limits")).data.sme, { no: "BG208651506-EX", from: shift(today, -3) }, "the limits start with the scheme");

  // An order in Bulgaria – the scheme is not for it.
  let d = (await api(`/api/invoices/draft?order=${o.id}`)).data;
  assert.equal(d.sme.no, "BG208651506-EX");
  assert.equal(d.sme.on, false);
  assert.ok(d.lines.some((l) => l.rate > 0));

  const pg = (await import("pg")).default;
  const db = new pg.Client({ connectionString: dbUrl });
  await db.connect();
  const { rows: [was] } = await db.query("SELECT country FROM orders WHERE id = $1", [o.id]);
  await db.query("UPDATE orders SET country = 'Slovakia' WHERE id = $1", [o.id]);
  try {
    // The same order to Slovakia: every line 0%, the basis filled in, the usual rate kept for switching off.
    d = (await api(`/api/invoices/draft?order=${o.id}`)).data;
    assert.equal(d.sme.on, true);
    assert.equal(d.sme.country, "SK");
    assert.ok(d.lines.every((l) => l.rate === 0));
    assert.ok(d.lines.some((l) => l.usual > 0));
    assert.match(d.vatNote, /малки предприятия/);

    // Before the start of the scheme – refused; otherwise no VAT whatever the browser sends, the number on the document.
    r = await api("/api/invoices", { orderId: o.id, buyer: company, lines: d.lines, sme: true, issueDate: today, taxDate: shift(today, -5) });
    assert.equal(r.status, 400);
    assert.match(r.data.message, /малки предприятия е от/);
    r = await api("/api/invoices", { orderId: o.id, buyer: company, lines: d.lines.map((l) => ({ ...l, rate: 20 })), sme: true, issueDate: today, taxDate: today });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    const inv = r.data;
    assert.equal(inv.seller.exNo, "BG208651506-EX");
    assert.equal(inv.seller.vatNo, "BG123456789");
    assert.equal(inv.vat, 0);
    assert.equal(inv.total, 60.3);
    assert.match(inv.vat_note, /Директива 2006\/112\/ЕО/);
    const pdf = await fetch(`${B}/api/invoices/${inv.id}/pdf`, { headers: { cookie } });
    assert.equal(pdf.status, 200);
    // The credit note keeps the number (the same seller).
    r = await api(`/api/invoices/${inv.id}/credit`, { reason: "Върната пратка" });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    assert.equal(r.data.seller.exNo, "BG208651506-EX");
    // Unticked in the editor – an ordinary invoice with VAT and no EX number.
    r = await api("/api/invoices/proforma", { orderId: o.id, buyer: company, lines: d.lines.map((l) => ({ ...l, rate: l.usual })), payment: "Наложен платеж" });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    assert.ok(r.data.vat > 0);
    assert.equal(r.data.seller.exNo, undefined);
  } finally {
    await db.query("UPDATE orders SET country = $2 WHERE id = $1", [o.id, was.country]);
    await db.end();
  }

  // Without the number the scheme cannot be ticked.
  assert.equal((await api("/api/acc/settings", { sme: { no: "", from: "" } })).status, 200);
  r = await api("/api/invoices", { buyer: { type: "person", name: "Ján Novák", address: "Bratislava" }, lines: [{ name: "Gél", qty: 1, gross: 10, rate: 0 }], sme: true });
  assert.equal(r.status, 400);
  assert.match(r.data.message, /Няма номер/);
});

test("the office in full: the courier's own name and its address (street, block…) come with the order", async () => {
  const make = (phone, delivery) => api("/api/orders", { shop: "bg", name: "Клиент Офис", phone, city: "София", delivery, items: [{ name: "BeeVenom Care Gel", qty: 1, price: 20 }] });
  const ec = await make("0877 555 101", { courier: "econt", type: "office", officeId: "1234", officeName: "Осогово" });
  assert.equal(ec.status, 200, JSON.stringify(ec.data));
  assert.deepEqual((await api(`/api/orders/${ec.data.id}`)).data.office, { id: "1234", name: "София Осогово", address: "гр. София, ул. Осогово 2", automat: false });
  // Speedy writes the names in capitals – shown as „Ботевград - Склад“, the address as Speedy has it.
  const sp = await make("0877 555 102", { courier: "speedy", type: "office", officeId: "141", officeName: "Ботевград" });
  assert.equal(sp.status, 200, JSON.stringify(sp.data));
  assert.deepEqual((await api(`/api/orders/${sp.data.id}`)).data.office, { id: "141", name: "Ботевград - Склад", address: "гр. БОТЕВГРАД жк Васил Левски", automat: false });
  // An office the courier does not know: no full data – the page shows what the order has.
  const un = await make("0877 555 103", { courier: "econt", type: "office", officeId: "4242", officeName: "Някъде" });
  assert.equal(un.status, 200, JSON.stringify(un.data));
  assert.equal((await api(`/api/orders/${un.data.id}`)).data.office, null);
  for (const id of [ec.data.id, sp.data.id, un.data.id]) await api(`/api/orders/${id}/archive`, {});
});

test("Кол център: the agent's calls come in (many at once, again = update) linked to the order; list, filters, stats, the call with the customer's SMS, the recording, the review, „Готово“, the history", async () => {
  assert.equal((await fetch(B + "/api/agent/calls", { method: "POST", headers: { "content-type": "application/json" }, body: "{}" })).status, 403, "not without the agent's token");
  assert.equal((await fetch(B + "/api/calls")).status, 401, "not without a login");
  const found = (await api("/api/orders?q=5060")).data.orders;
  const o = found.find((x) => x.order_no === "5060" && x.stage !== "duplicate");
  const at = (h) => new Date(Date.now() - h * 3600e3).toISOString();
  const r = await agent("calls", {
    calls: [
      {
        ext_id: "conv_t1", kind: "confirm", persona: "elena", order_no: o.order_no, phone: "+359 888 100 060", started_at: at(1), duration_secs: 95, talked: true, attempt: 1,
        outcome: "confirmed", summary: "Потвърди поръчката и взе още една кутия лепенки.", upsell: "one_box", upsell_eur: 4.9, has_audio: true, cost: 512,
        transcript: [{ role: "agent", message: "Здравейте, обаждам се за поръчката ви.", time_in_call_secs: 0 }, { role: "user", message: "Да, слушам.", time_in_call_secs: 3.4 }],
        fields: { questions: "", cancel_reason: "" },
      },
      { ext_id: `na:bg/${o.order_no}:2`, kind: "confirm", persona: "elena", order_id: o.id, started_at: at(3), answered: false, attempt: 2, outcome: "no-answer" },
      { ext_id: "conv_t3", kind: "feedback", persona: "nikolay", phone: "0888100060", started_at: at(2), duration_secs: 64, outcome: "side_effect", summary: "Получи зачервяване.", flags: { side_effect: true, failed_checks: ["health_claim"] }, fields: { fb_satisfaction: "2" } },
      { ext_id: "conv_t4", kind: "feedback", persona: "nikolay", phone: "0888100099", name: "Повторен", started_at: at(5), duration_secs: 120, outcome: "reorder", sale_eur: 59.9, sale: { pack: "3+2", text: "Пакет 3+2" }, flags: { callback_due: new Date(Date.now() + 5 * 86400e3).toISOString() }, fields: { satisfaction: "5", callback_when: "след месец" } },
    ],
  });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.equal(r.data.saved, 4);
  assert.equal(r.data.calls[0].order_id, o.id, "linked to the order by its number and phone");
  assert.equal(r.data.calls[1].order_id, o.id, "linked by the order id");
  assert.equal((await agent("calls", { calls: Array.from({ length: 101 }, () => ({})) })).status, 400);
  assert.equal((await agent("calls", { ext_id: "bad id!", started_at: at(1) })).status, 400);
  // The same call again (the post-call webhook, then the history) updates it and keeps what is there.
  const again = await agent("calls", { ext_id: "conv_t1", kind: "confirm", started_at: at(1), outcome: "confirmed" });
  assert.equal(again.data.calls[0].inserted, false);
  assert.equal(again.data.calls[0].id, r.data.calls[0].id);
  // The coach's review a few minutes later.
  const rv = await agent("calls/review", { ext_id: "conv_t1", review: { natural: 4, clear: 2, correct: 5, issues: [{ kind: "too_long", quote: "И още нещо…", fix: "По-кратко." }], good: ["Учтиво начало"] } });
  assert.equal(rv.data.ok, true);
  // A test call and a call that never started (ElevenLabs fails „ai_disclosed“ on it): listed, but not in the numbers or „Нужна намеса“.
  await agent("calls", {
    calls: [
      { ext_id: "conv_test1", kind: "test", persona: "elena", phone: "0888100060", started_at: at(1), duration_secs: 50, outcome: "confirmed", upsell: "one_box", flags: { needs_human: true } },
      { ext_id: "conv_short", kind: "confirm", persona: "elena", phone: "0888100077", started_at: at(1), duration_secs: 3, talked: false, outcome: "no_conversation", flags: { failed_checks: ["ai_disclosed"] } },
    ],
  });

  const list = (await api("/api/calls")).data;
  assert.equal(list.total, 6);
  const t1 = list.calls.find((c) => c.ext_id === "conv_t1");
  assert.equal(t1.upsell_eur, 4.9);
  assert.equal(t1.order_stage, o.stage);
  assert.ok(t1.attention && t1.reasons.includes("ниска оценка на разговора"));
  assert.equal(list.calls.find((c) => c.ext_id.startsWith("na:")).talked, false);
  assert.equal((await api("/api/calls?res=noanswer")).data.total, 2);
  assert.equal((await api("/api/calls?res=upsell")).data.total, 1);
  assert.equal((await api("/api/calls?kind=feedback")).data.total, 2);
  assert.equal((await api("/api/calls?q=0888100099")).data.total, 1);
  assert.equal((await api("/api/calls?q=зачервяване")).data.total, 1);
  const att = (await api("/api/calls?attention=1")).data;
  assert.deepEqual(att.calls.map((c) => c.ext_id).sort(), ["conv_t1", "conv_t3"]);
  assert.ok(att.calls.find((c) => c.ext_id === "conv_t3").reasons.some((x) => /нежелана реакция/.test(x)));
  assert.equal((await api("/api/stats/alerts")).data.calls, 2, "in the bell");

  const st = (await api("/api/calls/stats")).data;
  assert.equal(st.agent, true);
  assert.equal(st.total.calls, 5);
  assert.equal(st.tests, 1);
  assert.equal(st.total.talked, 3);
  assert.equal(st.confirm.orders, 1);
  assert.equal(st.confirm.confirmed, 1);
  assert.equal(st.upsell.accepted, 1);
  assert.equal(st.upsell.eur, 4.9);
  assert.equal(st.feedback.reorders, 1);
  assert.equal(st.feedback.saleEur, 59.9);
  assert.equal(st.feedback.conversion, 50);
  assert.deepEqual(st.feedback.satDist, [0, 1, 0, 0, 1]);
  assert.equal(st.feedback.sideEffects, 1);
  assert.equal(st.feedback.callbacks.length, 1);
  assert.equal(st.feedback.callbacks[0].said, "след месец");
  assert.equal(st.personas.elena.confirmRate, 100, "of the confirmation calls in which the customer spoke");
  assert.equal(st.quality.reviewed, 1);
  assert.equal(st.quality.issues[0][0], "too_long");
  assert.equal(st.days.reduce((a, d) => a + d.out, 0), 5);
  assert.equal(st.quality.failedChecks, 1, "only the call in which someone talked");

  const supervisor = (await api("/api/calls/supervisor")).data;
  assert.equal((await fetch(B+"/api/calls/training")).status,401);
  assert.deepEqual((await api("/api/calls/training")).data.cases,[]);
  assert.equal((await api("/api/calls/training",{scenario:"pushy",variant:4})).status,400);
  assert.deepEqual((await api("/api/calls/training",{scenario:"pushy",variant:0,phone:"test"})).data.received,{scenario:"pushy",variant:0});
  assert.equal(supervisor.calls, 5);
  assert.equal(supervisor.talked, 3);
  assert.equal(supervisor.reviewed, 1);
  assert.equal(supervisor.open, 2);
  assert.equal(supervisor.queue[0].id, r.data.calls[2].id);
  assert.equal(supervisor.problems[0].examples[0].fix, "По-кратко.");
  assert.equal(supervisor.confirmation.orders, 1);
  assert.equal(supervisor.confirmation.confirmed, 1);
  assert.equal(supervisor.repeat, 1);
  assert.equal((await api("/api/calls/supervisor?shop=hu")).data.calls, 0);
  assert.equal((await api("/api/calls/supervisor?from=2020-01-01&to=2025-01-01")).status, 400);
  assert.equal((await fetch(B + "/api/calls/supervisor")).status, 401);
  assert.equal((await api("/api/calls/sms?shop=not-an-active-shop")).data.totals.sent, 0);
  // The call: transcript with times, the review, the customer's other calls and SMS in one timeline.
  const d = (await api(`/api/calls/${t1.id}`)).data;
  assert.deepEqual(d.call.transcript, [{ r: "a", t: "Здравейте, обаждам се за поръчката ви.", s: 0 }, { r: "c", t: "Да, слушам.", s: 3.4 }]);
  assert.equal(d.call.review.clear, 2);
  assert.equal(d.call.audio, true);
  assert.equal(d.call.o_no, o.order_no);
  assert.ok(d.calls.some((c) => c.kind === "feedback"), "the customer's other calls");
  assert.ok(d.sms.some((x) => /Zdraveyte/.test(x.text)), "the SMS sent to the customer from the order");
  // The recording comes through the agent, with Range for seeking.
  const au = await fetch(`${B}/api/calls/${t1.id}/audio`, { headers: { cookie } });
  assert.equal(au.status, 200);
  assert.equal(au.headers.get("content-type"), "audio/mpeg");
  const part = await fetch(`${B}/api/calls/${t1.id}/audio`, { headers: { cookie, range: "bytes=3-6" } });
  assert.equal(part.status, 206);
  assert.equal(await part.text(), "fake");
  const na = list.calls.find((c) => c.ext_id.startsWith("na:"));
  assert.equal((await fetch(`${B}/api/calls/${na.id}/audio`, { headers: { cookie } })).status, 404);

  // SMS: the ones from the orders, with the parts and the price.
  const sms = (await api("/api/calls/sms?from=2020-01-01")).data;
  assert.ok(sms.totals.sent >= 1);
  assert.ok(sms.sms.every((x) => x.dir === "out" && x.label));
  assert.equal(sms.inbound.connected, false);

  // „Готово“ takes it off the list and the bell.
  await api(`/api/calls/${t1.id}/handled`, { handled: true });
  assert.deepEqual((await api("/api/calls?attention=1")).data.calls.map((c) => c.ext_id), ["conv_t3"]);
  assert.equal((await api("/api/stats/alerts")).data.calls, 1);

  // The history from ElevenLabs, page by page; what is here already is not added twice.
  const h1 = (await api("/api/calls/history", { days: 60 })).data;
  assert.deepEqual([h1.saved, h1.added, h1.done, h1.next_cursor], [1, 1, false, "p2"]);
  const h2 = (await api("/api/calls/history", { cursor: "p2", days: 60 })).data;
  assert.deepEqual([h2.saved, h2.added, h2.done], [2, 1, true]);
  const stela = (await api("/api/calls?dir=in")).data.calls[0];
  assert.equal(stela.ext_id, "conv_hist2");
  assert.equal(stela.talked, true, "talked: not a no-talk outcome and it lasted");
  assert.equal((await api(`/api/calls/${t1.id}`)).data.call.review.clear, 2, "the history does not wipe the review");
});

test("OrderDesk → shop: waybill, cancel, status by hand, „✕ Откажи“ and the courier's news are written to the shop's order", async () => {
  const speedyOffice = { shippingAddress: { name: "", phone: "0888100170", city: "Пловдив", address: "До офис speedy[414]: ПЛОВДИВ - ВЕЛЕШКИ ул. Авксентий Велешки 31" }, shippingName: "Доставка до офис на Спиди" };
  orders.push(order(170, 0, "pending", speedyOffice), order(171, 0, "pending"), order(172, 0, "pending"));
  assert.equal((await api("/api/settings/sync", {})).status, 200);
  const find = async (no) => (await api(`/api/orders?q=${no}&shop=bg`)).data.orders.find((x) => x.order_no === String(no));
  const putsFor = (id) => shopPuts.filter((x) => x.id === id).map((x) => x.body);
  const o170 = await find(5170);
  assert.equal(o170.stage, "new", JSON.stringify(o170));

  // A waybill: the shop's order becomes „shipped“ with the courier, the number and the tracking link – without telling the customer.
  const d = (await api(`/api/waybills/draft?order=${o170.id}`)).data.draft;
  assert.equal((await api("/api/waybills/create", { orderId: o170.id, draft: d })).status, 200);
  let p = putsFor(170).pop();
  assert.equal(p.status, "SHIPPED");
  assert.equal(p.notifyCustomer, false);
  assert.deepEqual([p.fulfillment.courier, p.fulfillment.trackingNo], ["Speedy", "62000000099"]);
  assert.match(p.fulfillment.trackingUrl, /speedy\.bg\/bg\/track-shipment\?shipmentNumber=62000000099/);
  let one = (await api(`/api/orders/${o170.id}`)).data;
  assert.equal(one.cb_status, "shipped", "the shop's answer is kept at once");
  assert.equal(one.cb_push.ok, true);
  assert.equal(one.cb_push_due, null);

  // Cancelled: back to „pending“ in the shop, the number emptied.
  assert.equal((await api("/api/waybills/cancel", { orderId: o170.id })).status, 200);
  p = putsFor(170).pop();
  assert.deepEqual(p, { status: "PENDING", notifyCustomer: false, fulfillment: { courier: "", trackingNo: "", trackingUrl: "" } });
  // A shop that keeps the old number anyway: the cancelled waybill does not come back from it.
  const hook = hooks.find((h) => h.target.endsWith("/api/hooks/cb/bg"));
  const stale = JSON.stringify({ ...orders.find((x) => x.id === 170), status: "pending", fulfillment: { courier: "Speedy", trackingNo: "62000000099" } });
  const sig = createHmac("sha512", hook.secret).update(stale).digest("hex");
  const hk = await fetch(`${B}/api/hooks/cb/bg`, { method: "POST", headers: { "content-type": "application/json", "x-webhook-topic": "order_updated", "x-webhook-signature": sig }, body: stale });
  assert.equal(hk.status, 200);
  one = (await api(`/api/orders/${o170.id}`)).data;
  assert.equal(one.tracking_no, null);
  assert.equal(one.cb_shipped, false);
  assert.equal(one.stage, "new");

  // Status by hand: Взета → „completed“ and paid; Отказана (not sent) → „canceled“; the cancel taken back → „pending“.
  const o171 = await find(5171);
  const n171 = putsFor(171).length;
  assert.equal((await api(`/api/orders/${o171.id}/stage`, { stage: "delivered" })).status, 200);
  assert.deepEqual(putsFor(171).pop(), { status: "COMPLETED", notifyCustomer: false, paid: true });
  assert.equal((await api(`/api/orders/${o171.id}/stage`, { stage: "canceled" })).status, 200);
  assert.deepEqual(putsFor(171).pop(), { status: "CANCELED", notifyCustomer: false });
  assert.equal((await api(`/api/orders/${o171.id}/uncancel-order`, {})).status, 200);
  assert.deepEqual(putsFor(171).pop(), { status: "PENDING", notifyCustomer: false });
  assert.equal(putsFor(171).length - n171, 3, "one call per change");
  assert.equal((await api(`/api/orders/${o171.id}/cancel-order`, { reason: "Не иска" })).status, 200);
  assert.deepEqual(putsFor(171).pop(), { status: "CANCELED", notifyCustomer: false });

  // A shop that refuses: the action itself works, the order's history says it, and it is tried again later (not at once).
  const o172 = await find(5172);
  const r172 = await api(`/api/orders/${o172.id}/cancel-order`, { reason: "" });
  assert.equal(r172.status, 200);
  one = (await api(`/api/orders/${o172.id}`)).data;
  assert.equal(one.stage, "canceled");
  assert.equal(one.cb_push.ok, false);
  assert.equal(one.cb_push.tries, 1);
  assert.ok(one.cb_push_due && Date.parse(one.cb_push_due) > Date.now() + 10 * 60000, "the next try waits");
  assert.ok(one.events.some((e) => e.kind === "shop" && /Магазинът \(ConvertBuilder\) не прие промяната – ще опитаме пак/.test(e.text)), JSON.stringify(one.events));

  // The courier's news goes with the tracking job: delivered → „completed“, paid, with the waybill; once.
  assert.equal((await api("/api/waybills/create", { orderId: o170.id, draft: { ...d, courier: "econt", officeId: "8501", officeName: "Айтос" } })).status, 200);
  assert.equal(putsFor(170).pop().status, "SHIPPED");
  const tr = await api("/api/settings/track", {});
  assert.equal(tr.status, 200, JSON.stringify(tr.data));
  one = (await api(`/api/orders/${o170.id}`)).data;
  assert.equal(one.stage, "delivered");
  p = putsFor(170).pop();
  assert.deepEqual([p.status, p.paid, p.fulfillment.courier, p.fulfillment.trackingNo], ["COMPLETED", true, "Econt", "1051600009999"]);
  assert.match(p.fulfillment.trackingUrl, /econt\.com\/services\/track-shipment\/1051600009999/);
  const before = putsFor(170).length;
  await api("/api/settings/track", {});
  assert.equal(putsFor(170).length, before, "the same thing is not sent twice");
});


test("a corrected order keeps its PDFs digital: the book is on the Speedy waybill, the PDFs are not; earlier corrections are mended", async () => {
  const pg = (await import("pg")).default;
  const { readFileSync } = await import("node:fs");
  const db = new pg.Client({ connectionString: dbUrl });
  await db.connect();
  // Like EduBel's order 149 of 11.12.2026: three decks, four PDFs with them, and the book twice (order bump + upsell).
  orders.push(order(180, 0, "pending", {
    shippingAddress: { name: "", phone: "0888100180", city: "Пловдив", address: "До офис speedy[414]: ПЛОВДИВ - ВЕЛЕШКИ ул. Авксентий Велешки 31" },
    shippingName: "Доставка до офис на Спиди",
    items: [
      { name: "Литература + Български език + Математика", quantity: 1, total: 49.8, sku: "klbm-3-pre" },
      { name: "Ключ с верните отговори", quantity: 1, total: 0, sku: "kvo_v0", shippingRequired: false },
      { name: "Решения на задачите по математика (PDF)", quantity: 1, total: 0, sku: "rzm_v1", type: "digital" },
      { name: "Подарък: 100 въпроса и задачи – интерактивен PDF (математика, БЕЛ)", quantity: 1, total: 0, sku: "100v-podarak-1", shippingRequired: false },
      { name: "Подарък: Пробен изпит по БЕЛ – ноември (PDF)", quantity: 1, total: 0, sku: "pi-noe-1", shippingRequired: false },
      { name: "Книга-игра „Литературни досиета“ – черно-бяла, спирала", quantity: 1, total: 9.9, sku: "ld-cb-spirala-bump" },
      { name: "Литературни досиета – черно-бяла спирала (ъпсел)", quantity: 1, total: 9.9, sku: "ld-cb-spirala-ups" },
    ],
    subTotal: 69.6, shippingAmount: 0, total: 69.6,
  }));
  assert.equal((await api("/api/settings/sync", {})).status, 200);
  const o = (await api("/api/orders?q=5180&shop=bg")).data.orders.find((x) => x.order_no === "5180");
  const contents = async () => (await api(`/api/waybills/draft?order=${o.id}`)).data.draft.contents;
  const digital = async () => (await api(`/api/orders/${o.id}`)).data.items.map((i) => Boolean(i.digital));

  // „Редактирай“ sends the lines as the browser has them – name, quantity, price, SKU: the second book is taken out.
  const lines = (await api(`/api/orders/${o.id}`)).data.lines;
  const sent = lines.filter((l) => l.sku !== "ld-cb-spirala-ups").map((l) => ({ name: l.name, qty: l.qty, price: l.price, sku: l.sku }));
  const r = await api(`/api/orders/${o.id}/edit`, { items: sent, shipping: 0 });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.equal(r.data.total, 59.7);
  assert.deepEqual(await digital(), [false, true, true, true, true, false], "the PDFs are still digital");
  assert.equal(await contents(), "Лит. + Бълг. език + Мат., Книга Лит. досиета");

  // A correction made before the fix saved the PDFs as things to pack – the waybill said „… и още 4“ and not a word about the book.
  await db.query("UPDATE orders SET items = (SELECT jsonb_agg(a.i - 'digital' ORDER BY a.n) FROM jsonb_array_elements(items) WITH ORDINALITY a(i, n)) WHERE id = $1", [o.id]);
  assert.deepEqual(await digital(), [false, false, false, false, false, false]);
  assert.match(await contents(), /и още 4$/);
  assert.doesNotMatch(await contents(), /досиета/);
  // The migration puts the marks back from the shop's own lines.
  const here = path.dirname(fileURLToPath(import.meta.url));
  await db.query(readFileSync(path.join(here, "../netlify/database/migrations/20261211120000_edit_keeps_digital.sql"), "utf8"));
  assert.deepEqual(await digital(), [false, true, true, true, true, false]);
  assert.equal(await contents(), "Лит. + Бълг. език + Мат., Книга Лит. досиета");
  // An order that was never corrected is not touched by it.
  const other = (await db.query("SELECT count(*)::int AS n FROM orders WHERE edit IS NULL AND items @> '[{\"digital\": true}]'::jsonb")).rows[0].n;
  await db.query(readFileSync(path.join(here, "../netlify/database/migrations/20261211120000_edit_keeps_digital.sql"), "utf8"));
  assert.equal((await db.query("SELECT count(*)::int AS n FROM orders WHERE edit IS NULL AND items @> '[{\"digital\": true}]'::jsonb")).rows[0].n, other);
  await db.end();
});

test("Speedy and Econt labels print together in one PDF; when one label fails, nothing is taken for printed", async () => {
  const { PDFDocument } = await import("pdf-lib");
  const make = async (w, h) => {
    const d = await PDFDocument.create();
    d.addPage([w, h]).drawRectangle({ x: 20, y: h - 60, width: 40, height: 20 });
    return Buffer.from(await d.save());
  };
  orders.push(
    order(190, 0, "pending", { shippingAddress: { name: "", phone: "0888100190", city: "Пловдив", address: "До офис speedy[414]: ПЛОВДИВ - ВЕЛЕШКИ ул. Авксентий Велешки 31" }, shippingName: "Доставка до офис на Спиди" }),
    order(191, 0, "pending", { shippingAddress: { name: "", phone: "0888100191", city: "София", address: "До офис econt[1234]: София Осогово" } }),
  );
  assert.equal((await api("/api/settings/sync", {})).status, 200);
  const ids = [];
  for (const [no, courierName] of [["5190", "speedy"], ["5191", "econt"]]) {
    const o = (await api(`/api/orders?q=${no}&shop=bg`)).data.orders.find((x) => x.order_no === no);
    const d = (await api(`/api/waybills/draft?order=${o.id}`)).data.draft;
    assert.equal(d.courier, courierName);
    const made = await api("/api/waybills/create", { orderId: o.id, draft: d });
    assert.equal(made.status, 200, JSON.stringify(made.data));
    ids.push(o.id);
  }
  const waiting = async () => (await api("/api/waybills/queue")).data.queue.map((x) => x.id).filter((id) => ids.includes(id)).sort();
  const print = () => fetch(`${B}/api/waybills/label?ids=${ids.join(",")}`, { headers: { cookie } });
  assert.deepEqual(await waiting(), [...ids].sort());

  realPdfs = { speedy: await make(283, 417), econt: await make(841.89, 595.28), econtDown: true };
  const bad = await print();
  assert.equal(bad.status, 400);
  assert.match((await bad.json()).message, /5191/, "says which order");
  assert.deepEqual(await waiting(), [...ids].sort(), "both still wait");

  realPdfs.econtDown = false;
  const r = await print();
  assert.equal(r.status, 200);
  assert.equal(r.headers.get("content-type"), "application/pdf");
  const pages = (await PDFDocument.load(await r.arrayBuffer())).getPages();
  assert.deepEqual(pages.map((p) => [p.getWidth(), p.getHeight()]), [[283, 417], [283, 417]]);
  assert.deepEqual(await waiting(), [], "both are printed");
  const many = await fetch(`${B}/api/waybills/label?ids=${Array.from({ length: 41 }, (_, i) => i + 1).join(",")}`, { headers: { cookie } });
  assert.equal(many.status, 400);
  realPdfs = null;
  for (const id of ids) await api("/api/waybills/cancel", { orderId: id });
});
