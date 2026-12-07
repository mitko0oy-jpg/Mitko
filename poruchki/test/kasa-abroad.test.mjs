// Касата в чужбина (BigArena, фалшив API): услугите с офиси/автомати за държавата на магазина, точките им
// (свалени веднъж и пазени у нас), публичният списък за /k.js и как OrderDesk чете избраната точка от адреса.
import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { pickServices, pointRow } from "../netlify/lib/ba-points.mts";
import { parseOffice } from "../netlify/lib/cb.mts";
import { cleanContact } from "../netlify/lib/manage.mts";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const PORT = 10600 + Math.floor(Math.random() * 200);
const FAKE_PORT = PORT + 400;
const B = `http://localhost:${PORT}`;
const TOKEN = "3264|ba-token-sk-0123456789abcdef";

// GET /couriers – shape from my.bigarena.net/docs („Retrieve couriers“).
const couriers = {
  data: [
    {
      id: 12,
      code: "packeta",
      services: [
        { code: "packeta_sk_door", shipping_code: "packeta.packeta_sk_door", delivery_type: "door", points_nomenclature: null, countries: [{ country: "SK", cod: true }] },
        { code: "packeta_sk_zbox", shipping_code: "packeta.packeta_sk_zbox", delivery_type: "aps", points_nomenclature: "/api/v1/couriers/nomenclature/packeta/offices", countries: [{ country: "SK", cod: true }, { country: "CZ", cod: true }] },
        { code: "packeta_sk_zpoint", shipping_code: "packeta.packeta_sk_zpoint", delivery_type: "office", points_nomenclature: "/api/v1/couriers/nomenclature/packeta/offices", countries: [{ country: "SK", cod: true }] },
        { code: "packeta_rosamedaybox", shipping_code: "packeta.packeta_rosamedaybox", delivery_type: "aps", points_nomenclature: "/api/v1/couriers/nomenclature/packeta/offices", countries: [{ country: "RO", cod: false }] },
      ],
    },
    { id: 30, code: "gls_sk", services: [{ code: "gls_sk_office", shipping_code: "gls_sk.gls_sk_office", delivery_type: "office", points_nomenclature: "/api/v1/couriers/nomenclature/gls/offices", countries: [{ country: "SK", cod: true }] }] },
  ],
};
// The Packeta points (the list ignores the country filter here – OrderDesk keeps only the shop's country).
const packeta = [
  { id: "1001", name: "Z-BOX Bratislava Hlavná", street: "Hlavná", streetNumber: "1", city: "Bratislava", zip: "811 01", country: "SK", location_type: "aps", shipping_codes: ["packeta.packeta_sk_zbox"] },
  { id: "1002", name: "Z-Point Košice Tesco", street: "Hlavná", streetNumber: "100", city: "Košice", zip: "040 01", country: "SK", location_type: "office", shipping_codes: ["packeta.packeta_sk_zpoint"] },
  { id: "1003", name: "Skrytý bod", street: "X", city: "Nitra", zip: "949 01", country: "SK", location_type: "office", displayFrontend: 0, shipping_codes: ["packeta.packeta_sk_zpoint"] },
  { id: "2001", name: "Z-BOX Praha", street: "Václavské nám.", streetNumber: "1", city: "Praha", zip: "110 00", country: "CZ", location_type: "aps", shipping_codes: ["packeta.packeta_sk_zbox"] },
  { carrier_name: "RO Sameday Box", code: "2", street: "Sos. Oltenitei, Nr. 2", city: "Sectorul 4", zip: "044501", country: "RO", location_type: "aps", shipping_codes: ["packeta.packeta_rosamedaybox"] },
];

const calls = [];
const fake = createServer((req, res) => {
  const u = new URL(req.url, "http://x");
  const json = (x, status = 200) => res.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(x));
  calls.push({ path: u.pathname, q: Object.fromEntries(u.searchParams), at: Date.now() });
  if (req.headers.authorization !== `Bearer ${TOKEN}`) return json({ message: "Unauthenticated." }, 401);
  if (u.pathname === "/api/v1/orders") return json({ data: [], meta: { last_page: 1 } });
  if (u.pathname === "/api/v1/couriers") return json(couriers);
  if (u.pathname === "/api/v1/couriers/nomenclature/packeta/offices") return json({ data: packeta, meta: { current_page: 1, last_page: 1, total: packeta.length } });
  json({ message: "unknown " + u.pathname }, 404);
});

let server;
let cookie = "";
async function api(p, body) {
  const r = await fetch(B + p, { method: body ? "POST" : "GET", headers: { ...(body ? { "content-type": "application/json" } : {}), cookie }, body: body ? JSON.stringify(body) : undefined });
  const set = r.headers.get("set-cookie");
  if (set) cookie = set.split(";")[0];
  return { status: r.status, data: await r.json().catch(() => null), headers: r.headers };
}

test.before(async () => {
  await new Promise((ok) => fake.listen(FAKE_PORT, ok));
  server = spawn(process.execPath, ["scripts/dev-server.mjs", String(PORT)], {
    cwd: root,
    env: {
      ...process.env,
      DEMO: "",
      SETUP_CODE: "kasa-setup-code-123",
      BIGARENA_API_URL: `http://127.0.0.1:${FAKE_PORT}`,
      CB_SITES: JSON.stringify([
        { id: "bg", label: "BeeVenom BG", domain: "shop.test", key: "k" },
        { id: "sk", label: "BeeVenom SK", domain: "shop.sk", key: "k2" },
      ]),
    },
    stdio: ["ignore", "pipe", "inherit"],
  });
  await new Promise((ok, fail) => {
    server.stdout.on("data", (d) => String(d).includes("dev server on") && ok());
    server.on("exit", () => fail(new Error("server exited")));
  });
});
test.after(() => {
  server?.kill();
  fake.close();
});

test("BigArena lists: services with points, any courier's point shape", () => {
  const s = pickServices(couriers);
  assert.deepEqual(s.map((x) => x.shippingCode), ["packeta.packeta_sk_zbox", "packeta.packeta_sk_zpoint", "packeta.packeta_rosamedaybox", "gls_sk.gls_sk_office"], "doors are not for the office picker");
  assert.equal(s[0].nomenclature, "couriers/nomenclature/packeta/offices");
  assert.equal(s[0].type, "aps");
  assert.equal(pickServices({ data: couriers.data[1] }).length, 1, "GET /couriers/{id} gives one courier");
  // GLS, InPost (keys with a space at the end), SPS, a closed point – from the docs
  const gls = pointRow({ pclshopid: "85101-PARCELLOCK01", name: "Balíkomat Lamačská (OMV)", address: "Lamačská cesta 1B", city: "Bratislava", zipcode: "84103", country: "SK", location_type: "aps", shipping_codes: ["gls_sk.gls_sk_office"] }, "gls_sk");
  assert.deepEqual([...gls], ["85101-PARCELLOCK01", "Bratislava", "Balíkomat Lamačská (OMV)", "Lamačská cesta 1B", 1, "84103", "gls_sk.gls_sk_office"]);
  const inpost = pointRow({ name: "ADA01M", status: "Operating", address_1: "Kościuszki 27", city: "Adamów", post_code: "21-412", "latitude ": "51.7", type: "parcel_locker", location_type: "aps", shipping_codes: ["inpost.inpost_office"] }, "inpost");
  assert.equal(inpost[0], "ADA01M");
  assert.equal(inpost[2], "Paczkomat ADA01M");
  const sps = pointRow({ id: "PS-NRTT1293", type: "PS", description: "Phonecare s.r.o.", zip: "94901", city: "Nitra", address: "Cabajská 1243/4A", countryISO: "SK", status: 1, location_type: "aps", shipping_codes: ["sps.sps_office"] }, "sps");
  assert.equal(sps[2], "Phonecare s.r.o.");
  assert.equal(pointRow({ id: "1", status: "NonOperating", city: "X" }, "inpost"), null);
});

test("OrderDesk reads the pick-up point abroad from the address; Bulgaria as before", () => {
  const d = parseOffice("Výdajné miesto packeta[1001]: Z-BOX Bratislava Hlavná - Hlavná 1, Bratislava");
  assert.deepEqual(d, { type: "automat", courier: "packeta", officeId: "1001", officeName: "Z-BOX Bratislava Hlavná - Hlavná 1, Bratislava" });
  assert.equal(parseOffice("Výdejní místo gls_cz[CZ-12345]: Trafika - Dlouhá 3").courier, "gls_cz");
  assert.equal(parseOffice("Σημείο παραλαβής geniki[ΘΔ]: ΑΓ.ΔΗΜΗΤΡΙΟΥ - ΑΓ. ΔΗΜΗΤΡΙΟΥ 50-52").officeId, "ΘΔ");
  assert.equal(parseOffice("Hlavná 1[2]: byt 3"), null, "an ordinary address is not a point");
  const bg = parseOffice("До офис econt[6308]: Хасково -  Хасково Източна индустриална зона бул. Съединение 67");
  assert.equal(bg.courier, "econt");
  assert.equal(bg.officeId, "6308");
  // Editing the name of such an order keeps its point (letters in the id).
  const c = cleanContact({ name: "Ján Novák" }, { name: "J", phone: "+421911991320", city: "Bratislava", address: "x", delivery: { type: "office", courier: "gls_sk", officeId: "85101-PARCELLOCK01", officeName: "Balíkomat" } });
  assert.equal(c.delivery.officeId, "85101-PARCELLOCK01");
  assert.equal(c.delivery.courier, "gls_sk");
  assert.throws(() => cleanContact({ name: "X", delivery: { type: "office", courier: "econt", officeId: "AB" } }, { phone: "0888123456" }), /Избери офис/);
});

test("checkout abroad: services, points kept, public list for /k.js", async () => {
  assert.equal((await api("/api/auth/setup", { email: "m@example.com", name: "Митко", password: "a-long-password", code: "kasa-setup-code-123" })).status, 200);
  await api("/api/settings"); // makes the shops from CB_SITES (sk is abroad)

  // Without a BigArena token: settings say so, the services cannot be read, the public list is empty.
  const s0 = (await api("/api/kasa/sk/settings")).data;
  assert.deepEqual({ country: s0.abroad.country, lang: s0.abroad.lang, token: s0.abroad.token }, { country: "SK", lang: "sk", token: false });
  assert.equal(s0.settings.abroad.on, false, "off until switched on");
  assert.equal((await api("/api/kasa/bg/settings")).data.abroad, null, "a shop in Bulgaria has Econt and Speedy");
  assert.match((await api("/api/kasa/sk/services")).data.message, /няма токен/);
  const pub0 = await (await fetch(B + "/api/kasa/sk")).json();
  assert.deepEqual(pub0.couriers, [], "no Econt / Speedy abroad");
  assert.equal(pub0.abroad, null);

  assert.equal((await api("/api/bigarena/token", { shop: "sk", token: TOKEN })).status, 200);
  const sv = await api("/api/kasa/sk/services");
  assert.equal(sv.status, 200, JSON.stringify(sv.data));
  const here = sv.data.services.filter((x) => x.here).map((x) => x.shippingCode);
  assert.deepEqual(here, ["packeta.packeta_sk_zbox", "packeta.packeta_sk_zpoint", "gls_sk.gls_sk_office"]);
  assert.equal(sv.data.services.find((x) => x.shippingCode === "packeta.packeta_rosamedaybox").here, false);

  // Switch on with two Packeta services (and a made-up code, which is dropped).
  const saved = await api("/api/kasa/sk/settings", { ...s0.settings, abroad: { on: true, title: "", services: ["packeta.packeta_sk_zbox", "packeta.packeta_sk_zpoint", "bad code"], automats: true, text: "Doručenie do 2 dní" } });
  assert.equal(saved.status, 200, JSON.stringify(saved.data));
  assert.deepEqual(saved.data.settings.abroad.services, ["packeta.packeta_sk_zbox", "packeta.packeta_sk_zpoint"]);
  const pub = await (await fetch(B + "/api/kasa/sk")).json();
  assert.equal(pub.abroad.lang, "sk");
  assert.equal(pub.abroad.text, "Doručenie do 2 dní");
  assert.match(pub.abroad.v, /^[0-9a-f]{8}$/);

  const before = calls.filter((c) => c.path.includes("nomenclature")).length;
  const r = await fetch(B + "/api/offices/ba/sk");
  assert.equal(r.status, 200);
  assert.equal(r.headers.get("access-control-allow-origin"), "*");
  assert.match(r.headers.get("netlify-cdn-cache-control") || "", /s-maxage=86400/);
  const list = (await r.json()).offices;
  assert.deepEqual(list, [
    ["1001", "Bratislava", "Z-BOX Bratislava Hlavná", "Hlavná 1", "a", "packeta", "811 01"],
    ["1002", "Košice", "Z-Point Košice Tesco", "Hlavná 100", "", "packeta", "040 01"],
  ], "only Slovakia, without hidden points, automats marked");
  const asked = calls.filter((c) => c.path.includes("nomenclature"));
  assert.equal(asked.length, before + 1, "one request for the whole list");
  assert.equal(asked.at(-1).q["filters[country_code]"], "SK");
  await fetch(B + "/api/offices/ba/sk");
  assert.equal(calls.filter((c) => c.path.includes("nomenclature")).length, before + 1, "kept – BigArena is not asked again");

  // The check in the settings: without automats only the office.
  const chk = await api("/api/kasa/sk/points?services=packeta.packeta_sk_zbox,packeta.packeta_sk_zpoint&automats=0");
  assert.equal(chk.status, 200, JSON.stringify(chk.data));
  assert.equal(chk.data.count, 1);
  assert.deepEqual(chk.data.byCourier, { packeta: { offices: 1, automats: 0 } });

  assert.equal((await fetch(B + "/api/offices/ba/bg")).status, 404, "a shop in Bulgaria has no BigArena points");
  assert.equal((await fetch(B + "/api/offices/ba/nosuch")).status, 404);
  // Switched off → an empty list (the checkout keeps the address field).
  await api("/api/kasa/sk/settings", { ...saved.data.settings, abroad: { ...saved.data.settings.abroad, on: false } });
  assert.deepEqual((await (await fetch(B + "/api/offices/ba/sk")).json()).offices, []);
  assert.equal((await (await fetch(B + "/api/kasa/sk")).json()).abroad, null);
});
