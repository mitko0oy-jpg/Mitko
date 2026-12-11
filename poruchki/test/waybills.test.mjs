// Waybill building: the same choices Middleware made, from the order data.
import test from "node:test";
import assert from "node:assert/strict";
import { cleanDraft, draftFor, econtLabel, fiscalItems } from "../netlify/lib/waybills.mts";
import { setLookupFetch, speedyByRef } from "../netlify/lib/lookup.mts";

const DEF = {
  speedy: { clientId: 1, dropoffOfficeId: 301, serviceId: 505, obpd: "TEST", package: "ENVELOPE", weight: 1, vatGroup: "А", paper: "A6" },
  econt: { senderOfficeCode: "1152", sms: true, weight: 0.5, agreement: true, payAfterTest: false, payAfterAccept: false },
};
const order = (extra = {}) => ({
  id: 7,
  shop: "edubel",
  order_no: "7846",
  customer_name: "Мария Петрова",
  phone: "0888123456",
  city: "Пловдив",
  zip: "4000",
  address: "До офис speedy[414]: ПЛОВДИВ - ВЕЛЕШКИ ул. Авксентий Велешки 31",
  address2: "",
  delivery: { type: "office", courier: "speedy", officeId: "414", officeName: "Пловдив – Велешки" },
  items: [
    { name: "Български език и Литература", qty: 1, total: 44.9 },
    { name: "Подарък", qty: 1, total: 0 },
  ],
  shipping: 0,
  total: 44.9,
  paid: false,
  shipping_name: "Доставка до офис на Спиди",
  ...extra,
});

test("parcel contents like Middleware: every product x quantity, gifts marked, no offer words", async () => {
  const { parcelContents } = await import("../netlify/lib/waybills.mts");
  const boyka = [
    { name: "5 гела за стави BeeVenom", qty: 1, total: 34.9 },
    { name: "Подарък: 12 пластира за стави и мускули", qty: 3, total: 0 },
    { name: "Bee Venom пластири с пчелна отрова – −50% към поръчка над 34,90 €", qty: 1, total: 4.95 },
    { name: "Хиалуронов крем за стави – специална цена към поръчка", qty: 1, total: 7.9 },
    { name: "Упътване PDF", qty: 1, total: 0, digital: true },
  ];
  assert.equal(parcelContents(boyka), "5 гела стави, 12 пласт. стави x3 подар., пласт. пч.отрова, Хиалур. крем стави");
  // Still too long: whole products, then how many more.
  assert.equal(parcelContents(boyka, 50), "5 гела стави, 12 пласт. стави x3 подар. и още 2");
  assert.equal(parcelContents([{ name: "Пчелна отрова Пакет 3+2 бр.", qty: 1, total: 29.9 }]), "Пчелна отрова Пакет 3+2 бр.");
  assert.equal(parcelContents([{ name: "Български език и Литература", qty: 2, total: 44.9 }]), "Български език и Литература x2", "„за“ only as a word");
});

test("Speedy prints only the first line of the contents (about 47 characters): the decks and the book fit in it", async () => {
  const { parcelContents } = await import("../netlify/lib/waybills.mts");
  const decks = { name: "Литература + Български език + Математика", qty: 1, total: 49.8, sku: "klbm-3-pre" };
  const pdfs = [
    { name: "Ключ с верните отговори", qty: 1, total: 0, sku: "kvo_v0", digital: true },
    { name: "Решения на задачите по математика (PDF)", qty: 1, total: 0, sku: "rzm_v1", digital: true },
    { name: "Подарък: 100 въпроса и задачи – интерактивен PDF (математика, БЕЛ)", qty: 1, total: 0, digital: true },
    { name: "Подарък: Пробен изпит по БЕЛ – ноември (PDF)", qty: 1, total: 0, digital: true },
  ];
  const bump = { name: "Книга-игра „Литературни досиета“ – черно-бяла, спирала", qty: 1, total: 9.9, sku: "ld-cb-spirala-bump" };
  const upsell = { name: "Литературни досиета – черно-бяла спирала (ъпсел)", qty: 1, total: 9.9, sku: "ld-cb-spirala-ups" };
  const speedy = (items) => draftFor(order({ items }), DEF).contents;

  // Order 145 of 11.12.2026: the label showed „Литература + Български език + Математика,“ and nothing about the book.
  assert.equal(speedy([decks, ...pdfs, bump]), "Лит. + Бълг. език + Мат., Книга Лит. досиета");
  assert.equal(speedy([decks, ...pdfs, upsell]), "Лит. + Бълг. език + Мат., Лит. досиета");
  // The book as a gift (order 7883): „подар.“ is dropped when that is what makes it fit.
  assert.equal(speedy([decks, { ...bump, total: 0 }]), "Лит. + Бълг. език + Мат., Книга Лит. досиета");
  assert.equal(speedy([{ name: "Литература + Български език", qty: 1, total: 39.9 }, bump]), "Лит. + Бълг. език, Книга Лит. досиета");
  for (const items of [[decks, ...pdfs, bump], [decks, ...pdfs, upsell], [decks, { ...bump, total: 0 }]]) assert.ok(speedy(items).length <= 45, speedy(items));
  // What fits the line anyway stays as it is written in the shop.
  assert.equal(speedy([{ name: "Български език и Литература", qty: 2, total: 44.9 }]), "Български език и Литература x2");
  assert.equal(speedy([{ name: "Карти по литература", qty: 1, total: 24.9 }, { name: "Карти по математика", qty: 1, total: 15 }]), "Карти по литература, Карти по математика");
  // Econt prints the whole description on its label: full names there.
  const econt = draftFor(order({ delivery: { type: "office", courier: "econt", officeId: "1152" }, shipping_name: "До офис на Еконт", items: [decks, ...pdfs, bump] }), DEF).contents;
  assert.equal(econt, "Литература + Български език + Математика, Книга-игра „Литературни досиета“ – черно-бяла, спирала");
  // Too long even so: as before (whole products, „и още N“ at Speedy's 100 characters) – the other shops' texts do not change.
  const boyka = [
    { name: "5 гела за стави BeeVenom", qty: 1, total: 34.9 },
    { name: "Подарък: 12 пластира за стави и мускули", qty: 3, total: 0 },
    { name: "Bee Venom пластири с пчелна отрова – −50% към поръчка над 34,90 €", qty: 1, total: 4.95 },
    { name: "Хиалуронов крем за стави – специална цена към поръчка", qty: 1, total: 7.9 },
  ];
  assert.equal(parcelContents(boyka, 100, 45), "5 гела стави, 12 пласт. стави x3 подар., пласт. пч.отрова, Хиалур. крем стави");
});

test("draft from an order: office, COD = total, contents = products", () => {
  const d = draftFor(order(), DEF);
  assert.equal(d.courier, "speedy");
  assert.equal(d.type, "office");
  assert.equal(d.officeId, "414");
  assert.equal(d.cod, 44.9);
  assert.equal(d.contents, "Български език и Литература");
  assert.equal(d.address, ""); // the office line is not an address
  assert.equal(d.obpd, "TEST");
  assert.equal(draftFor(order({ paid: true }), DEF).cod, 0);
  const a = draftFor(order({ delivery: { type: "address", courier: "econt" }, address: "ул. Шипка 5", shipping_name: "До адрес – Еконт" }), DEF);
  assert.equal(a.courier, "econt");
  assert.equal(a.type, "address");
  assert.equal(a.address, "ул. Шипка 5");
  assert.equal(a.weight, 0.5);
});

test("draft checks", () => {
  const base = draftFor(order(), DEF);
  assert.throws(() => cleanDraft({ phone: "12" }, base), /телефона/);
  assert.throws(() => cleanDraft({ officeId: "" }, base), /офис/);
  assert.throws(() => cleanDraft({ type: "address", address: "" }, base), /адрес/);
  assert.equal(cleanDraft({ cod: "-5" }, base).cod, 0);
  assert.equal(cleanDraft({ weight: 999 }, base).weight, 50);
});

test("delivery before a time (Econt „Приоритетен час“): from the order to the label, never with Speedy or an office", async () => {
  const { cleanContact } = await import("../netlify/lib/manage.mts");
  const toAddress = { name: "Ваня Тест", phone: "0888123456", city: "Пловдив", address: "бул. Васил Априлов 15", delivery: { type: "address", courier: "econt", before: "12:00" } };
  assert.equal(cleanContact(toAddress).delivery.before, "12:00");
  assert.equal(cleanContact({ ...toAddress, delivery: { ...toAddress.delivery, before: "16:30" } }).delivery.before, undefined, "only the offered times");
  assert.equal(cleanContact({ ...toAddress, delivery: { type: "office", courier: "econt", officeId: "8501", before: "12:00" } }).delivery.before, undefined, "an office keeps its own hours");
  // Kept when the form does not send it, dropped when it sends „без значение“.
  const cur = cleanContact(toAddress);
  assert.equal(cleanContact({ name: "Ваня Тест", phone: "0888123456", delivery: { type: "address", courier: "econt" } }, cur).delivery.before, "12:00");
  assert.equal(cleanContact({ ...toAddress, delivery: { type: "address", courier: "econt", before: "" } }, cur).delivery.before, undefined);

  const o = order({ delivery: { type: "address", courier: "econt", before: "12:00" }, address: "бул. Васил Априлов 15", shipping_name: "До адрес" });
  const d = draftFor(o, DEF);
  assert.equal(d.before, "12:00");
  const l = econtLabel(cleanDraft({}, d), o, DEF.econt, { client: { name: "Фирма" }, agreement: "CD1" });
  assert.equal(l.services.priorityTimeTo, "12:00");
  assert.equal(l.services.priorityTimeFrom, undefined, "only „before“, as BEFORE 12:00 in Econt's XML");
  assert.equal(econtLabel(cleanDraft({ before: "" }, d), o, DEF.econt, { client: { name: "Фирма" }, agreement: "CD1" }).services.priorityTimeTo, undefined);
  assert.throws(() => cleanDraft({ courier: "speedy" }, d), /само с Еконт/);
  assert.equal(cleanDraft({ type: "office", officeId: "8501" }, d).before, "", "to an office the time is dropped");
  assert.equal(draftFor(order(), DEF).before, "", "orders without it stay as they were");
});

test("fiscal receipt lines add up to the COD amount", () => {
  assert.deepEqual(fiscalItems(order(), 44.9, "А"), [{ description: "Български език и Литература", vatGroup: "А", amount: 44.9, amountWithVat: 44.9 }]);
  const withShipping = fiscalItems(order({ shipping: 4.5, total: 49.4 }), 49.4, "А");
  assert.deepEqual(withShipping.map((i) => i.amount), [44.9, 4.5]);
  // A discount breaks the sum: one line for the whole order.
  assert.deepEqual(fiscalItems(order(), 40, "А"), [{ description: "Поръчка 7846", vatGroup: "А", amount: 40, amountWithVat: 40 }]);
});

test("Econt label: sender office, COD agreement, order number", () => {
  const d = draftFor(order({ delivery: { type: "office", courier: "econt", officeId: "8501" } }), DEF);
  const l = econtLabel(d, order(), DEF.econt, { client: { name: "Фирма" }, agreement: "CD1" });
  assert.equal(l.senderOfficeCode, "1152");
  assert.equal(l.receiverOfficeCode, "8501");
  assert.equal(l.orderNumber, "7846");
  assert.equal(l.paymentSenderMethod, "cash", "the sender pays, in cash by default (as in Middleware)");
  const numbered = econtLabel(d, order(), { ...DEF.econt, clientNumber: "СФ9793", payMethod: "credit" }, { client: { name: "Фирма", clientNumber: "" }, agreement: null });
  assert.equal(numbered.senderClient.clientNumber, "СФ9793", "the company's client number from Куриери → Еконт");
  assert.equal(numbered.paymentSenderMethod, "credit");
  assert.deepEqual(l.services, { cdAmount: 44.9, cdType: "get", cdCurrency: "EUR", cdPayOptionsTemplate: "CD1", smsNotification: true });
  assert.throws(() => econtLabel(d, order(), { ...DEF.econt, senderOfficeCode: "" }, { client: {}, agreement: null }), /офис на подателя/);
});

test("Econt „наложен платеж“: the agreement's template, but an agreement „по департамент“ pays to its bank account directly", () => {
  const d = draftFor(order({ delivery: { type: "office", courier: "econt", officeId: "8501" } }), DEF);
  const plain = econtLabel(d, order(), DEF.econt, { client: { name: "Ф" }, agreement: "CD1", cd: { num: "CD1", method: "bank" } });
  assert.equal(plain.services.cdPayOptionsTemplate, "CD1");
  const dept = econtLabel(d, order(), DEF.econt, {
    client: { name: "Ф", phones: ["0888000111"] },
    agreement: "CD257529",
    cd: { num: "CD257529", moneyTransfer: false, express: false, method: "bank", IBAN: "BG00TEST00000000000000", BIC: "TESTBGSF", bankCurrency: "EUR", departamentNum: 13107 },
  });
  assert.equal(dept.services.cdPayOptionsTemplate, undefined);
  assert.deepEqual(dept.services.cdPayOptions, { moneyTransfer: false, express: false, method: "bank", IBAN: "BG00TEST00000000000000", BIC: "TESTBGSF", bankCurrency: "EUR", client: { name: "Ф", phones: ["0888000111"] } });
  assert.equal(econtLabel(d, order(), { ...DEF.econt, agreement: false }, { client: { name: "Ф" }, agreement: "CD1" }).services.cdPayOptions, undefined);
});

test("Econt label: a company sender needs „упълномощено лице“ – from Куриери → Еконт, else the МОЛ", () => {
  const d = draftFor(order({ delivery: { type: "office", courier: "econt", officeId: "8501" } }), DEF);
  const firm = { name: "Фирма ЕООД", juridicalEntity: true, phones: ["+359888000111"], mol: "Иван Иванов" };
  const set = econtLabel(d, order(), { ...DEF.econt, agentName: "Мария Петрова", agentPhone: "" }, { client: firm, agreement: null });
  assert.deepEqual(set.senderAgent, { name: "Мария Петрова", phones: ["+359888000111"] }, "the company's phone when none is set");
  const own = econtLabel(d, order(), { ...DEF.econt, agentName: "Мария Петрова", agentPhone: "0877123456" }, { client: firm, agreement: null });
  assert.deepEqual(own.senderAgent.phones, ["0877123456"]);
  assert.equal(econtLabel(d, order(), DEF.econt, { client: firm, agreement: null }).senderAgent.name, "Иван Иванов", "МОЛ from the profile");
  assert.throws(() => econtLabel(d, order(), DEF.econt, { client: { ...firm, mol: "" }, agreement: null }), /упълномощено лице/);
  assert.equal(econtLabel(d, order(), DEF.econt, { client: { name: "Физическо лице" }, agreement: null }).senderAgent, undefined, "a person sends without one");
});

test("Speedy: Middleware's waybill found by order number, only with the same phone", async () => {
  setLookupFetch(async (url, init) => {
    const b = JSON.parse(init.body);
    if (url.endsWith("/track")) {
      assert.deepEqual(b.parcels, [{ ref: "7846" }, { ref: "100" }]);
      return new Response(JSON.stringify({ parcels: [
        { parcelId: "111", ref: "7846", operations: [{ operationCode: 148, dateTime: "2026-11-17T15:39:02+0200", description: "Получена информация за пратка" }] },
        { parcelId: "222", ref: "7846", operations: [{ operationCode: -14, dateTime: "2026-10-01T10:00:00+0200", description: "Доставена" }] },
        { parcelId: "999", ref: "100", operations: [] },
      ] }));
    }
    assert.ok(url.endsWith("/shipment/info"));
    return new Response(JSON.stringify({ shipments: [
      { id: "111", recipient: { phones: [{ number: "+359888123456" }] }, content: { parcels: [{ id: "111" }] } },
      { id: "222", recipient: { phones: [{ number: "0899000000" }] }, content: { parcels: [{ id: "222" }] } }, // another shop's order 7846
    ] }));
  });
  const found = await speedyByRef({ user: "u", pass: "p" }, [
    { id: 1, order_no: "7846", phone: "0888 123 456", ordered_at: "2026-11-17T12:48:26Z" },
    { id: 2, order_no: "100", phone: "0888000000", ordered_at: "2026-11-17T12:00:00Z" },
  ], new Set(["999"]));
  setLookupFetch(null);
  assert.equal(found.length, 1);
  assert.equal(found[0].orderId, 1);
  assert.equal(found[0].number, "111");
  assert.equal(found[0].state.status, "prepared"); // only "Получена информация за пратка" so far
});
