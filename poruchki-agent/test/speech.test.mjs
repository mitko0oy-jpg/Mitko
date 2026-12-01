import test from "node:test";
import assert from "node:assert/strict";
import { numberBG, moneyWordsBG, spokenVariables, orderLinesSection } from "../lib/speech.mjs";
import { upsellFor } from "../lib/upsell.mjs";
import { initiationData } from "../lib/callback.mjs";
import { memoryStore } from "../lib/store.mjs";

test("numbers in Bulgarian words", () => {
  assert.equal(numberBG(0), "нула");
  assert.equal(numberBG(4), "четири");
  assert.equal(numberBG(12), "дванадесет");
  assert.equal(numberBG(20), "двадесет");
  assert.equal(numberBG(24), "двадесет и четири");
  assert.equal(numberBG(105), "сто и пет");
  assert.equal(numberBG(120), "сто и двадесет");
  assert.equal(numberBG(124), "сто двадесет и четири");
  assert.equal(numberBG(1024), "хиляда двадесет и четири");
  assert.equal(numberBG(2000), "две хиляди");
  assert.equal(numberBG(1, "n"), "едно");
  assert.equal(numberBG(22, "n"), "двадесет и две");
  assert.equal(numberBG(2, "m"), "два");
});

test("money in words, as the test page says it", () => {
  assert.equal(moneyWordsBG(20.8), "двадесет евро и осемдесет цента");
  assert.equal(moneyWordsBG(25.7), "двадесет и пет евро и седемдесет цента");
  assert.equal(moneyWordsBG(15.9), "петнадесет евро и деветдесет цента");
  assert.equal(moneyWordsBG(4.9), "четири евро и деветдесет цента");
  assert.equal(moneyWordsBG(1), "едно евро");
  assert.equal(moneyWordsBG(32), "тридесет и две евро");
  assert.equal(moneyWordsBG(0.5), "петдесет цента");
  assert.equal(moneyWordsBG(3.01), "три евро и един цент");
  assert.equal(moneyWordsBG(24.02), "двадесет и четири евро и два цента");
  assert.equal(moneyWordsBG(-1), "");
});

test("an order's sentences: what was ordered, the offer, every total", () => {
  const order = { items: [{ name: "BeeVenom Care Gel 2+1 броя", qty: 1, price: 22.9 }], total: 27.4, shipping: 4.5 };
  const v = spokenVariables({ itemsText: "BeeVenom Care Gel 2 плюс 1 броя", deliveryText: "до офис на Еконт „Пловдив – Тракия“", upsell: upsellFor(order) });
  assert.equal(
    v.order_line,
    "Обаждам се за поръчката Ви – BeeVenom Care Gel 2 плюс 1 броя, общо двадесет и седем евро и четиридесет цента с доставката, плащате при получаване. Пращаме я до офис на Еконт „Пловдив – Тракия“ – така ли е?",
  );
  assert.match(v.upsell_line, /^Към гела .* по четири евро и деветдесет цента\. А ако са две кутии, доставката Ви става безплатна\. Да Ви сложа ли\?$/);
  assert.equal(v.total_words, "двадесет и седем евро и четиридесет цента");
  assert.equal(v.total_with_one_box_words, "тридесет и две евро и тридесет цента");
  assert.equal(v.total_with_two_boxes_words, "тридесет и две евро и седемдесет цента");
  assert.doesNotMatch(Object.values(v).join(" "), /\d+[.,]\d/, "no figures with decimals left for the voice");
});

test("free delivery, an address and an order that already has patches", () => {
  const free = spokenVariables({ itemsText: "Bee Venom крем за стави 2 плюс 1 бурканчета", deliveryText: "", upsell: upsellFor({ items: [{ name: "Bee Venom крем за стави 2+1 бурканчета", qty: 1, price: 22.9 }], total: 22.9, shipping: 0 }) });
  assert.match(free.order_line, /общо двадесет и две евро и деветдесет цента, плащате при получаване\. Всичко така ли е\?$/);
  assert.doesNotMatch(free.order_line, /безплатна/, "no delivery price is never called free delivery");
  assert.match(free.upsell_line, /^Към крема .*кутия билкови лепенки/);
  assert.equal(free.total_with_two_boxes_words, "");
  const address = spokenVariables({ itemsText: "Гел", deliveryText: "Спиди до адрес, Пловдив, ул. Иван Вазов 5", upsell: upsellFor({ items: [{ name: "Гел", qty: 1, price: 15.9 }], total: 21.8, shipping: 5.9 }) });
  assert.match(address.order_line, /Адресът за доставка е: Спиди до адрес, Пловдив, ул\. Иван Вазов 5 – така ли е\?$/);
  const has = spokenVariables({ itemsText: "Гел и Кутия билкови пластири", upsell: upsellFor({ items: [{ name: "Гел", qty: 1, price: 15.9 }, { name: "Кутия Билкови пластири 12бр.", qty: 1, price: 4.9 }], total: 25.3, shipping: 4.5 }) });
  assert.equal(has.upsell_line, "");
  assert.equal(has.total_with_one_box_words, "");
  assert.match(orderLinesSection(has), /Допълнително предложение няма/);
  assert.deepEqual(spokenVariables({ itemsText: "Гел" }), {}, "an old record without totals: nothing");
  assert.equal(orderLinesSection({}), "");
});

test("the callback's script gets this order's sentences; an old queued call does not", async () => {
  const store = memoryStore();
  const vars = { order_key: "order/bg/1", customer_name: "госпожа Петрова", ...spokenVariables({ itemsText: "Гел", deliveryText: "до офис на Спиди „Бургас“", upsell: upsellFor({ items: [{ name: "Гел", qty: 1, price: 15.9 }], total: 20.4, shipping: 4.5 }) }) };
  const now = new Date("2026-12-01T10:00:00Z");
  await store.setJSON("pending/359888123456", { variables: vars, agentId: "", script: "", at: now.toISOString() });
  const outboundScript = async () => ({ prompt: "Сценарий за {{customer_name}}", firstMessage: "Здравейте, обажда се Елена.", language: "bg" });
  const { response } = await initiationData({ store, body: { caller_id: "+359888123456" }, outboundScript, now });
  const prompt = response.conversation_config_override.agent.prompt.prompt;
  assert.match(prompt, /# Готови изречения за тази поръчка/);
  assert.match(prompt, /общо двадесет евро и четиридесет цента с доставката/);
  assert.match(prompt, /с една кутия лепенки: двадесет и пет евро и тридесет цента/);

  await store.setJSON("pending/359888123457", { variables: { order_key: "order/bg/2", customer_name: "Х" }, at: now.toISOString() });
  const old = await initiationData({ store, body: { caller_id: "+359888123457" }, outboundScript, now });
  assert.doesNotMatch(old.response.conversation_config_override.agent.prompt.prompt, /Готови изречения/);
});
