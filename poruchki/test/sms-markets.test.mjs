import test from "node:test";
import assert from "node:assert/strict";
import { smsDestination, orderMarket, serviceTexts } from "../netlify/lib/sms-markets.mts";

const markets = [
  // market, country code, national trunk, mobile subscriber number, local landline
  ["BG", "359", "0", "888123456", "029123456"],
  ["SK", "421", "0", "912123456", "0221234567"],
  ["SI", "386", "0", "31234567", "012345678"],
  ["HU", "36", "06", "201234567", "0612345678"],
  ["CZ", "420", "", "601123456", "212345678"],
  ["HR", "385", "0", "921234567", "012345678"],
  ["RO", "40", "0", "712034567", "0212345678"],
  ["GR", "30", "", "6912345678", "2112345678"],
];

for (const [cc, dial, trunk, number, fixed] of markets) {
  test(cc + " normalises a mobile number only in its own market", () => {
    const full = dial + number;
    for (const raw of [trunk + number, number, full, "+" + full, "00" + full, `+${dial} (${number.slice(0, 2)}) ${number.slice(2, 5)}-${number.slice(5)}`]) {
      assert.equal(smsDestination(raw, cc), full, raw);
    }
    for (const [other] of markets) {
      if (other !== cc) for (const form of [full, "+" + full, "00" + full]) assert.equal(smsDestination(form, other), null);
    }
    for (const raw of [fixed, "+" + full + "2", "+" + full.slice(0, -2), full + " ext. 1", full + " / " + full, "+" + number, "+00" + full]) {
      assert.equal(smsDestination(raw, cc), null, raw);
    }
  });
}

test("no default market, unsupported destinations or guessing prefixes for local numbers", () => {
  for (const cc of ["", null, undefined, "PL", "DE", "__proto__"]) assert.equal(smsDestination("0888123456", cc), null);
  for (const p of ["", null, "+3590888123456", "0912123456", "0722123456", "++359888123456", "0888+123456", "https://0888123456"]) {
    assert.equal(smsDestination(p, "BG"), null);
  }
  assert.equal(smsDestination("0912123456", "SK"), "421912123456");
  assert.equal(smsDestination("0722123456", "RO"), "40722123456");
  assert.equal(smsDestination("06 30 123 4567", "hu"), "36301234567");
  assert.equal(smsDestination("098 123 456", "HR"), "38598123456");
  assert.equal(smsDestination("06912345678", "GR"), null);
  assert.equal(smsDestination("0601123456", "CZ"), null);
});

test("order market recognises explicit clues without silently defaulting to Bulgaria", () => {
  for (const [row, cc] of [
    [{ shop: "bg", shop_label: "BeeVenom BG", shop_domain: "beevenombg.eu", country: "България" }, "BG"],
    [{ shop: "zdravets", shop_domain: "www.zdravets.eu" }, "BG"],
    [{ shop: "edubel", shop_domain: "edubel.bg" }, "BG"],
    [{ shop_region: "bg", currency: "EUR" }, "BG"],
    [{ shop_region: "abroad", shop_domain: "vcelijed.eu", country: "Slovensko" }, "SK"],
    [{ shop: "beevenom-sl", shop_label: "BeeVenom SI", country: "Slovenija" }, "SI"],
    [{ shop_country: "hr", country: "Hrvatska" }, "HR"],
    [{ shop_label: "BeeVenom GR", country: "Ελλάδα" }, "GR"],
    [{ shop_domain: "beevenom-cz.convertbuilder.com", country: "CZ" }, "CZ"],
    [{ currency: "HUF" }, "HU"],
    [{ currency: "RON" }, "RO"],
    [{ shop_label: "Store SK", country: "unparsed", phone: "+421 912123456" }, "SK"],
  ]) assert.equal(orderMarket(row), cc, JSON.stringify(row));
});

test("unavailable, ambiguous and conflicting shop or customer markets block sending", () => {
  for (const row of [
    null, {}, { currency: "EUR" }, { shop_region: "abroad" }, { shop_country: "PL" }, { shop_label: "BeeVenom PL" },
    { shop_region: "bg", shop_label: "BeeVenom SI" }, { shop_region: "abroad", shop: "edubel" },
    { shop: "bg", country: "DE" }, { shop: "bg", country: "Slovensko" }, { shop: "bg", country: "PL" },
    { shop_label: "Store SK", shop_domain: "shop.bg" }, { shop_label: "BeeVenom GR", currency: "HUF" },
    { shop_label: "Store SK", country: "unknown", phone: "0912123456" },
    { shop_label: "Store SK", country: "unknown", phone: "+359888123456" },
  ]) assert.equal(orderMarket(row), "", JSON.stringify(row));
});

test("all eight service templates identify the shop and order without links, price or private details", () => {
  const expected = ["поръчка", "objednávku", "naročilo", "rendelését", "objednávku", "narudžbu", "comanda", "παραγγελία"];
  for (const [i, [cc]] of markets.entries()) {
    const o = { shop_label: "BeeVenom " + cc, order_no: "#12345", tracking_no: "12345678901234", customer_name: "Customer", total: 14.99, tracking_url: "https://test.invalid/" };
    const texts = serviceTexts(o, cc);
    assert.deepEqual(Object.keys(texts).sort(), ["confirm", "office", "shipped"]);
    assert.ok(texts.confirm.includes(expected[i]));
    assert.ok(texts.shipped.includes(o.tracking_no));
    for (const t of Object.values(texts)) {
      assert.ok(t.length <= 70, t);
      assert.ok(t.includes("BeeVenom") && t.includes("#12345"));
      assert.doesNotMatch(t, /Customer|14[.,]99|€|\/|\w\.\w|https?|\n|##/iu);
    }
  }
});

test("malformed fields do not introduce a URL or arbitrary text", () => {
  const o = { shop_label: "EDU BEL", order_no: "A-123", tracking_no: "https://test.invalid/123" };
  assert.deepEqual(serviceTexts(o, "PL"), {});
  assert.deepEqual(serviceTexts({ ...o, order_no: "123\nMessage" }, "BG"), {});
  assert.deepEqual(serviceTexts({ ...o, shop_label: "www.test.invalid" }, "SK"), {});
  assert.deepEqual(serviceTexts({ ...o, order_no: "test.invalid" }, "RO"), {});
  assert.equal(serviceTexts(o, "BG").shipped, "EDU BEL. Изпратихме поръчка #A-123.");
  assert.equal(serviceTexts({ ...o, shop_domain: "edubel.bg", shop_label: "edubel.bg" }, "BG").confirm, "edubel. Приехме поръчка #A-123.");
});

test("EL and GR identify the same Greek shop, without overriding cross-market checks", () => {
  const shop = {shop_label:"BeeVenom GR",shop_region:"abroad",currency:"EUR",phone:"+306912345678",order_no:"102"};
  for(const country of ["EL","el","GR"]){
    const cc=orderMarket({...shop,country});
    assert.equal(cc,"GR");
    assert.equal(smsDestination(shop.phone,cc),"306912345678");
    assert.match(serviceTexts(shop,cc).confirm,/παραγγελία/);
    assert.equal(smsDestination("+359888123456",cc),null);
  }
  assert.equal(orderMarket({...shop,shop_label:"BeeVenom SK",country:"EL"}),"");
});
