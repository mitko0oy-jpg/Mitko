// Новите държави (04.12.2026: Чехия, Полша, Румъния, Гърция, Хърватия): държавата на магазина, езикът на
// напомнянията и чата, SMS азбуката, езикът на ад сета, сезонът и ДДС в Лабораторията.
import test from "node:test";
import assert from "node:assert/strict";
import { adsetLang, marketDefaults, shopCountry, shopLangOf } from "../netlify/lib/countries.mts";
import { gsmSafe, shopName, smsParts } from "../netlify/lib/sms.mts";
import { fillLead, LANG_TEXTS, shopLang, UNSUB_LINE } from "../netlify/lib/reminders.mts";
import { COUNTRIES, seasonAhead } from "../netlify/lib/lab.mts";
import { publicChat, defaults, LANGS as CHAT_LANGS } from "../netlify/lib/chat.mts";
import { shopCountry as pageShopCountry, flagSvg } from "../public/assets/countries.js";

test("the country of a shop: name, address, id, currency", () => {
  const shops = [
    [{ id: "beevenomcz", label: "BeeVenom CZ", domain: "beevenom-cz.convertbuilder.com", currency: "CZK" }, "CZ"],
    [{ id: "x1", label: "Моят магазин", domain: "beevenom-pl.convertbuilder.com" }, "PL"],
    [{ id: "x2", label: "BeeVenom Румъния", domain: "shop.example.com" }, "RO"],
    [{ id: "x3", label: "BeeVenom GR", domain: "" }, "GR"],
    [{ id: "beevenomhr", label: "BeeVenom Hr", domain: "beevenom-hr.convertbuilder.com" }, "HR"],
    [{ id: "beevenomro", label: "Shop", domain: "x.com" }, "RO"],
    [{ id: "z", label: "Z", domain: "z.com", currency: "PLN" }, "PL"],
    // The ones we had.
    [{ id: "sk", label: "BeeVenom SK", domain: "beevenom-sk.convertbuilder.com" }, "SK"],
    [{ id: "sl", label: "BeeVenom SI", domain: "beevenom-sl.convertbuilder.com" }, "SI"],
    [{ id: "hu", label: "BeeVenom HU", domain: "beevenom-hu.convertbuilder.com", currency: "HUF" }, "HU"],
    [{ id: "vcelijed", label: "Vcelijed SK", domain: "vcelijed.eu" }, "SK"],
    [{ id: "edubelbg", label: "EduBel (edubel.bg)", domain: "edubel.bg" }, "BG"],
    [{ id: "max4", label: "4 Max BG", domain: "beeevenom.eu" }, "BG"],
    [{ id: "zdravets", label: "Здравец Натура", domain: "zdravets.eu" }, ""],
    [{ id: "carcheck6x", label: "CarCheck 6X", domain: "carcheck6x.eu" }, ""],
  ];
  for (const [s, cc] of shops) {
    assert.equal(shopCountry(s), cc, JSON.stringify(s));
    assert.equal(pageShopCountry(s), cc, `страницата: ${JSON.stringify(s)}`);
  }
  assert.deepEqual(marketDefaults({ label: "BeeVenom CZ", domain: "beevenom-cz.convertbuilder.com" }), { country: "CZ", region: "abroad", currency: "CZK" });
  assert.deepEqual(marketDefaults({ domain: "beevenom-gr.convertbuilder.com" }), { country: "GR", region: "abroad", currency: "EUR" });
  assert.equal(marketDefaults({ label: "Здравец Натура", domain: "zdravets.eu" }), null);
  assert.equal(shopLangOf({ label: "BeeVenom CZ" }), "cs");
  assert.equal(shopLangOf({ domain: "beevenom-gr.convertbuilder.com" }), "el");
  assert.equal(shopLangOf({ label: "Здравец Натура" }), "bg");
  assert.match(flagSvg("CZ"), /<svg[^>]+aria-label="Чехия"/);
  assert.match(flagSvg("GR"), /Гърция/);
  assert.match(flagSvg("XX"), /class="dflag code"/);
});

test("reminders in the language of the new shops", () => {
  assert.equal(shopLang({ id: "beevenomcz", label: "BeeVenom CZ", domain: "beevenom-cz.convertbuilder.com" }), "cs");
  assert.equal(shopLang({ label: "BeeVenom PL", domain: "beevenom-pl.convertbuilder.com" }), "pl");
  assert.equal(shopLang({ label: "BeeVenom RO" }), "ro");
  assert.equal(shopLang({ domain: "beevenom-gr.convertbuilder.com" }), "el");
  assert.equal(shopLang({ label: "BeeVenom Hr" }), "hr");
  assert.equal(shopLang({ id: "vcelijed", label: "Vcelijed SK", domain: "vcelijed.eu" }), "sk");
  assert.equal(shopLang({ label: "Здравец Натура", domain: "zdravets.eu" }), "bg");
  for (const k of ["cs", "pl", "ro", "el", "hr"]) {
    assert.ok(LANG_TEXTS[k].sms.includes("{линк}"), k);
    assert.ok(UNSUB_LINE[k], k);
  }
  const lead = { name: "Jana Nováková", shop_label: "BeeVenom CZ", shop_domain: "beevenom-cz.convertbuilder.com", page: "/gel", cart: ["Gel · 1 · 449 Kč"], total: "449 Kč" };
  assert.equal(fillLead(LANG_TEXTS.cs.sms, lead), "Dobrý den, Jana! Vaše objednávka v obchodě BeeVenom není dokončená. Dokončit ji můžete zde: https://beevenom-cz.convertbuilder.com/gel");
  // Without a name: „Γεια σας, !“ → „Γεια σας!“; the subject starts with a capital.
  assert.match(fillLead(LANG_TEXTS.el.sms, { ...lead, name: "" }), /^Γεια σας! /);
  assert.match(fillLead(LANG_TEXTS.pl.emailSubject, { ...lead, name: "" }), /^Zamówienie w sklepie BeeVenom/);
});

test("SMS abroad: 160 letters a part also in Polish, Croatian, Romanian and Greek", () => {
  assert.equal(shopName("BeeVenom CZ", "beevenom-cz.convertbuilder.com"), "BeeVenom");
  assert.equal(shopName("BeeVenom Hr", "beevenom-hr.convertbuilder.com"), "BeeVenom");
  assert.equal(gsmSafe("Dzień dobry, Łukasz! Zamówienie nie zostało dokończone."), "Dzien dobry, Lukasz! Zamowienie nie zostalo dokonczone.");
  assert.equal(gsmSafe("Đurđica, narudžba nije dovršena"), "Djurdjica, narudzba nije dovrsena");
  assert.equal(gsmSafe("Bună ziua! Comanda nu este finalizată, așteptăm"), "Buna ziua! Comanda nu este finalizata, asteptam");
  const gr = gsmSafe("Γεια σας! Η παραγγελία σας δεν ολοκληρώθηκε.");
  assert.equal(gr, "ΓEIA ΣAΣ! H ΠAPAΓΓEΛIA ΣAΣ ΔEN OΛOKΛHPΩΘHKE.");
  assert.equal(smsParts(gr).unicode, false);
  const lead = { name: "Ana", shop_label: "BeeVenom", shop_domain: "beevenom-x.convertbuilder.com", page: "/" };
  for (const k of ["cs", "pl", "ro", "el", "hr", "sk", "sl", "hu"]) assert.equal(smsParts(gsmSafe(fillLead(LANG_TEXTS[k].sms, lead))).unicode, false, k);
});

test("the site chat speaks the new languages", () => {
  for (const k of ["cs", "pl", "ro", "el", "hr"]) {
    assert.ok(CHAT_LANGS.includes(k), k);
    const p = publicChat({ ...defaults("x", k), enabled: true });
    assert.equal(p.lang, k);
    assert.ok(p.greeting && p.ui.send, k);
  }
  assert.equal(defaults("nova-shop", "cs").lang, "cs");
  assert.equal(defaults("nova-shop").lang, "sk");
});

test("an ad set's language follows its page (one account, several countries)", () => {
  assert.equal(adsetLang("sk", { link: "https://beevenom-cz.convertbuilder.com/gel" }), "cs");
  assert.equal(adsetLang("sk", { link: "https://vcelijed.eu/" }), "sk");
  assert.equal(adsetLang("sk", { name: "PL – гел, 25+" }), "pl");
  assert.equal(adsetLang("sk", { link: "not a link", name: "Ženy 45+" }), "sk");
});

test("Лаборатория: the new markets, their VAT and Easter", () => {
  for (const cc of ["CZ", "PL", "RO", "GR", "HR"]) assert.ok(COUNTRIES[cc], cc);
  assert.equal(COUNTRIES.CZ.vatBook, 0);
  assert.equal(COUNTRIES.RO.vat, 21);
  const s = seasonAhead("2027-03-01", 75);
  const orth = s.find((e) => e.name.startsWith("Великден (BG"));
  const cath = s.find((e) => e.name.startsWith("Великден (SK"));
  assert.deepEqual(orth.countries, ["BG", "RO", "GR"]);
  assert.deepEqual(cath.countries, ["SK", "SI", "HU", "CZ", "PL", "HR"]);
});
