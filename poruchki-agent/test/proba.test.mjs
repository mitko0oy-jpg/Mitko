import test from "node:test";
import assert from "node:assert/strict";
import { probaOrder, probaPreview, probaOptions, probaKey, checkProbaKey, probaAllowed, countProba, rememberProba, probaIds, probaCall, sdkOverrides, PROBA_DAILY } from "../lib/proba.mjs";
import { startData } from "../lib/callback.mjs";
import { handleTelegram } from "../lib/commands.mjs";
import { memoryStore } from "../lib/store.mjs";

const SECRET = "a-long-tools-secret-for-tests-0123456789";

test("the test order: the same variables and sentences as a real call", () => {
  const { variables: v } = probaOrder({ name: "Мария Петрова", pack: "gel-1", delivery: "econt_office", city: "пловдив", place: "тракия" });
  assert.equal(v.order_key, "test");
  assert.equal(v.test, "yes");
  assert.equal(v.proba, "yes");
  assert.equal(v.customer_name, "госпожа Петрова");
  assert.equal(v.delivery_text, "до офис на Еконт „Пловдив – Тракия“");
  assert.equal(v.order_total, "20 евро и 40 цента");
  assert.equal(v.total_words, "двадесет евро и четиридесет цента");
  assert.equal(v.upsell_kind, "one_box");
  assert.match(v.order_line, /^Обаждам се за поръчката Ви – BeeVenom Care Gel, общо двадесет евро и четиридесет цента с доставката/);
  assert.equal(v.total_with_one_box_words, "двадесет и пет евро и тридесет цента");

  const mid = probaOrder({ pack: "gel-2p1", delivery: "speedy_address", city: "София", place: "ул. Шипка 5", persona: "aleksandra" }).variables;
  assert.equal(mid.upsell_kind, "two_boxes_free");
  assert.equal(mid.delivery_text, "Спиди до адрес, София, ул. Шипка 5");
  assert.equal(mid.persona, "aleksandra");
  assert.match(mid.order_line, /Адресът за доставка е: Спиди до адрес, София, ул\. Шипка 5 – така ли е\?$/);

  const gift = probaOrder({ pack: "gel-3p2" }).variables;
  assert.match(gift.order_items, /подарък: 12 пластира за стави и мускули/);
  const has = probaOrder({ pack: "gel-1", hasPatches: true }).variables;
  assert.equal(has.upsell_kind, "none");
  assert.equal(has.upsell_line, "");

  const evil = probaOrder({ name: "<b>{{x}}</b>", pack: "patches-herbal", delivery: "nope" }).variables;
  assert.doesNotMatch(evil.customer_name, /[<>{}]/);
  assert.notEqual(evil.order_items, "Кутия Билкови пластири 12бр.", "patches are the offer, not a product to test");
});

test("preview: the first sentence with the name, and only the totals that apply", () => {
  const { variables } = probaOrder({ pack: "gel-1" });
  const p = probaPreview(variables, "Здравейте, обажда се Елена – дигиталният асистент. С {{customer_name}} ли говоря?");
  assert.equal(p.first, "Здравейте, обажда се Елена – дигиталният асистент. С госпожа Петрова ли говоря?");
  assert.equal(p.totals.length, 2);
  const a = probaPreview({ ...variables, persona: "aleksandra" }, "обажда се Елена");
  assert.equal(a.first, "обажда се Александра");
  assert.ok(probaOptions().packs.every((x) => !x.k.startsWith("patches")));
});

test("the page key: valid 7 days, only with our secret", () => {
  const now = new Date("2026-12-01T10:00:00Z");
  const k = probaKey(SECRET, now);
  assert.ok(checkProbaKey(SECRET, k, now));
  assert.ok(checkProbaKey(SECRET, k, new Date("2026-12-07T10:00:00Z")));
  assert.ok(!checkProbaKey(SECRET, k, new Date("2026-12-09T10:00:00Z")), "expired");
  assert.ok(!checkProbaKey("another-secret-of-enough-length-000", k, now));
  assert.ok(!checkProbaKey(SECRET, k.replace(/.$/, (c) => (c === "A" ? "B" : "A")), now));
  assert.ok(!checkProbaKey(SECRET, "", now));
  assert.ok(!checkProbaKey("", k, now), "no secret on the server: nothing opens");
});

test("limits: hours and 40 a day; the list keeps only conversation ids", async () => {
  const store = memoryStore();
  assert.match(await probaAllowed(store, new Date("2026-12-01T05:30:00Z")), /от 8 до 22/, "07:30 in Sofia");
  const noon = new Date("2026-12-01T10:00:00Z");
  assert.equal(await probaAllowed(store, noon), null);
  for (let i = 0; i < PROBA_DAILY; i++) await countProba(store, noon);
  assert.match(await probaAllowed(store, noon), /утре/);
  assert.equal(await probaAllowed(store, new Date("2026-12-02T10:00:00Z")), null, "a new day");

  assert.equal(await rememberProba(store, { conversationId: "room_123" }, noon), false);
  assert.equal(await rememberProba(store, { conversationId: "conv_9501m8rkjtzffpat4rzatchm6e59", persona: "aleksandra", label: "гел" }, noon), true);
  await rememberProba(store, { conversationId: "conv_2901m8rkjc3ffhds79p286gq0w0h" }, new Date("2026-12-01T10:05:00Z"));
  const ids = await probaIds(store);
  assert.deepEqual(ids.map((r) => r.id), ["conv_2901m8rkjc3ffhds79p286gq0w0h", "conv_9501m8rkjtzffpat4rzatchm6e59"], "newest first");
});

test("a test conversation from ElevenLabs in the page's words", () => {
  const c = probaCall(
    { id: "conv_1", at: "2026-12-01T10:00:00Z", persona: "elena", label: "гел" },
    {
      status: "done",
      metadata: { call_duration_secs: 70 },
      has_audio: true,
      analysis: {
        data_collection_results: { outcome: { value: "confirmed" }, upsell: { value: "one_box" }, summary: { value: "Потвърди и добави лепенки." }, allergy_or_health: { value: false }, cancel_reason: { value: "" } },
        evaluation_criteria_results: { no_health_claims: { result: "success" }, totals_from_variables: { result: "failure", rationale: "Каза друга сума." } },
      },
      transcript: [{ role: "agent", message: "[warmly] Здравейте" }, { role: "user", message: "Да" }, { role: "agent", message: null }],
    },
  );
  assert.equal(c.outcome, "потвърди");
  assert.equal(c.status, "готов");
  assert.equal(c.sec, 70);
  assert.deepEqual(c.fields, [["Прие предложението", "една кутия лепенки"]]);
  assert.equal(c.summary, "Потвърди и добави лепенки.");
  assert.equal(c.checks.length, 1);
  assert.deepEqual(c.transcript, [{ who: "agent", text: "Здравейте" }, { who: "user", text: "Да" }]);
  assert.equal(probaCall({ id: "conv_2", at: "x" }, null).status, "няма данни");
});

test("the browser gets exactly the real call's script, sentences and voice", async () => {
  const { variables } = probaOrder({ pack: "gel-1", persona: "aleksandra" });
  const outboundScript = async () => ({ prompt: "Ти си Елена. Клиент: {{customer_name}}", firstMessage: "Здравейте, обажда се Елена. С {{customer_name}} ли говоря?", language: "bg" });
  const start = await startData({ pending: { variables, agentId: "", script: "" }, pickKey: "proba", outboundScript, lessons: [{ text: "Говори по-бавно." }], aleksandraVoiceId: "voice-a" });
  const o = sdkOverrides(start);
  assert.match(o.agent.prompt.prompt, /^Ти си Александра/);
  assert.match(o.agent.prompt.prompt, /# Готови изречения за тази поръчка/);
  assert.match(o.agent.prompt.prompt, /Говори по-бавно/, "the approved rules too");
  assert.equal(o.agent.firstMessage, "Здравейте, обажда се Александра. С {{customer_name}} ли говоря?");
  assert.equal(o.agent.language, "bg");
  assert.deepEqual(o.tts, { voiceId: "voice-a" });
  assert.equal(start.dynamic_variables.proba, "yes");
  const elena = sdkOverrides(await startData({ pending: { variables: probaOrder({ pack: "gel-1" }).variables }, pickKey: "proba", outboundScript }));
  assert.equal(elena.tts, undefined, "Елена speaks with the agent's own voice");
});

test("/proba in Telegram sends the link", async () => {
  const store = memoryStore();
  await store.setJSON("meta/settings", { telegramChatId: 7 });
  const deps = { store, config: { sites: ["bg"], mode: "off" } };
  const r = await handleTelegram(deps, { message: { chat: { id: 7 }, text: "/proba" } }, { fixedChatId: "7", probaLink: () => "https://x.netlify.app/proba/#k=1.abc" });
  assert.match(r.reply, /https:\/\/x\.netlify\.app\/proba\/#k=1\.abc/);
  const none = await handleTelegram(deps, { message: { chat: { id: 7 }, text: "/proba" } }, { fixedChatId: "7" });
  assert.match(none.reply, /не е налична/);
});
