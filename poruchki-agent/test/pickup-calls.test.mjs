import test from "node:test";
import assert from "node:assert/strict";
import { memoryStore, getSettings } from "../lib/store.mjs";
import { handleWebhook } from "../lib/engine.mjs";
import { initiationData } from "../lib/callback.mjs";
import { officeText, pickupVariables, runPickupQueue, startPickup, stopPickup, pickupStatus, testPickup, MAX_TRIES, RETRY_AFTER_MIN } from "../lib/pickup-calls.mjs";
import { runFeedbackQueue, prepareFeedback, startFeedback } from "../lib/feedback-queue.mjs";
import { PICKUP_SCRIPT } from "../lib/scripts.generated.mjs";
import { PICKUP_FIELDS } from "../lib/setup-callback.mjs";
import { handleTelegram } from "../lib/commands.mjs";

// Monday 23 Nov 2026, 11:00 Sofia.
const T0 = new Date("2026-11-23T09:00:00Z");
const min = (n) => new Date(T0.getTime() + n * 60_000);

// Only constructed test data goes to the in-memory dialer. No real contacts.
const localTestNumber = n => "08" + String(7) + "0".repeat(6) + n;
const testDestination = n => "+359" + localTestNumber(n).slice(1);
const PARCELS = [
  { id: 501, orderNo: "1001", shop: "Fixture", name: "Тест Примерова", phone: localTestNumber(1), courier: "econt", trackingNo: "tracking-fixture-17", office: "Пример", total: 12.4, currency: "EUR", officeDay: 6, since: "1795400000", canRedirect: true, items: [{ name: "Продукт А", qty: 1 }] },
  { id: 502, orderNo: "1002", shop: "Fixture", name: "Тестов Примеров", phone: localTestNumber(2), courier: "speedy", trackingNo: "tracking-fixture-18", office: "До офис speedy[77]: ТЕСТОВ ОФИС ул. Тест 1", total: 11.9, currency: "EUR", officeDay: 7, since: "1795300000", canRedirect: false, items: [{ name: "Продукт Б", qty: 2 }] },
];

function deps(store = memoryStore(), parcels = PARCELS) {
  const calls = [];
  const messages = [];
  const reports = [];
  return {
    store,
    calls,
    messages,
    reports,
    config: { sites: ["bg"], testPhone: testDestination(7) },
    platform: {
      enabled: true,
      pickupOrders: async () => parcels.filter((p) => !reports.some((r) => r.id === p.id && r.body.final)),
      pickupEligible: async (id,since) => {
        const order = parcels.find(o=>o.id===id && o.since===since);
        return {eligible:!!order,order};
      },
      pickupResult: async (id, body) => {
        reports.push({ id, body });
        return { ok: true };
      },
    },
    mw: { findOrder: async () => null },
    cb: { getOrder: async () => null },
    call: async (c) => {
      calls.push(c);
      return { conversationId: null, route: "zadarma" };
    },
    notify: async (t) => messages.push(t),
  };
}

const postCall = (vars, fields, conv = "conv_pk", said = "Ще мина утре.") => ({
  type: "post_call_transcription",
  data: {
    conversation_id: conv,
    conversation_initiation_client_data: { dynamic_variables: vars },
    analysis: { data_collection_results: Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, { value: v }])) },
    transcript: said ? [{ role: "user", message: said }] : [],
  },
});

test("what Елена says: the office without the street, the day in words, the amount, whether it can be redirected", () => {
  assert.equal(officeText(PARCELS[0]), "в офис на Еконт „Пример“");
  assert.equal(officeText(PARCELS[1]), "в офис на Спиди „ТЕСТОВ ОФИС“");
  const v = pickupVariables(PARCELS[0]);
  assert.deepEqual([v.campaign, v.order_key, v.persona, v.customer_name, v.days_text, v.amount_text, v.courier_name], ["pickup", "pk-501-1795400000", "elena", "госпожо Примерова", "вече шести ден", "12 евро и 40 цента", "Еконт"]);
  assert.match(v.redirect_text, /^да/);
  assert.match(pickupVariables(PARCELS[1]).redirect_text, /^не/);
  assert.equal(pickupVariables(PARCELS[0], { test: true }).order_key, "test");
  // Every {{variable}} of the script has a value.
  for (const [, name] of `${PICKUP_SCRIPT.prompt} ${PICKUP_SCRIPT.firstMessage}`.matchAll(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g)) assert.ok(name in v, name);
  // The script never threatens and never says „пластири“.
  assert.doesNotMatch(PICKUP_SCRIPT.prompt.replace(/^.*Думата „пластири“.*$/m, ""), /пластир/i);
  assert.match(PICKUP_SCRIPT.prompt, /Никога не казвай, че клиентът ще плати нещо/);
  // ElevenLabs collects the result with "pk_".
  assert.ok(PICKUP_FIELDS.pk_outcome && PICKUP_FIELDS.pk_new_place && PICKUP_FIELDS.pk_when);
});

test("off until /nevzeti_start; then the parcels from OrderDesk are called one by one with the pickup script", async () => {
  const d = deps();
  assert.equal((await runPickupQueue(d, T0)).pickup, "off");
  assert.match(await startPickup(d, "", T0), /от 6-ия ден/);
  assert.equal((await getSettings(d.store)).pickupDay, 6);
  const r = await runPickupQueue(d, T0);
  assert.equal(r.refreshed.added, 2);
  assert.match(r.pickup, /calling #1001 \(try 1\)/);
  assert.equal(d.calls.length, 1);
  assert.equal(d.calls[0].script, "pickup");
  assert.equal(d.calls[0].to, localTestNumber(1));
  // One call at a time.
  assert.equal((await runPickupQueue(d, min(1))).pickup, "call in progress");

  // The agent connects: the pickup script, no feedback rules and no order lessons added.
  await d.store.setJSON("pending/"+testDestination(1).slice(1), { variables: d.calls[0].variables, script: "pickup", at: T0.toISOString() });
  const init = await initiationData({ store: d.store, body: { caller_id: testDestination(1), conversation_id: "conv_pk" }, outboundScript: async () => null, feedbackRules: [{ text: "ПРАВИЛО ЗА ОБРАТНА ВРЪЗКА" }], lessons: [{ text: "УРОК ЗА ПОРЪЧКИ" }], now: min(0.5) });
  const prompt = init.response.conversation_config_override.agent.prompt.prompt;
  assert.match(prompt, /невзет|чака в офиса на куриера/);
  assert.doesNotMatch(prompt, /ПРАВИЛО ЗА ОБРАТНА ВРЪЗКА|УРОК ЗА ПОРЪЧКИ/);
  assert.doesNotMatch(init.response.conversation_config_override.agent.first_message, /office_text|days_text/);
  assert.match(init.response.conversation_config_override.agent.prompt.prompt, /Пратката Ви чака \{\{office_text\}\} \{\{days_text\}\}/);
  assert.equal(init.response.dynamic_variables.persona, "elena");

  // She wants another office: OrderDesk gets it, Mitko gets a message, and the next parcel is called.
  await handleWebhook(d, postCall(init.response.dynamic_variables, { outcome: "confirmed", pk_outcome: "redirect", pk_new_place: "Еконт Примерен офис", pk_summary: "Иска офис по-близо." }), min(3));
  const rec = await d.store.get("pk-501-1795400000", { type: "json" });
  assert.deepEqual([rec.status, rec.outcome], ["done", "redirect"]);
  assert.deepEqual(d.reports.at(-1), { id: 501, body: { since: "1795400000", trackingNo: PARCELS[0].trackingNo, attempt: 1, outcome: "redirect", when: "", new_place: "Еконт Примерен офис", reason: "", summary: "Иска офис по-близо.", final: true } });
  assert.match(d.messages.at(-1), /Невзета пратка<\/b> #1001 госпожо Примерова – 🔀 иска друг офис или адрес[\s\S]*Къде: „Еконт Примерен офис“ → пренасочи я от OrderDesk/);
  assert.equal(d.calls.length, 2, "the next parcel right after the result");
  assert.equal(d.calls[1].variables.order_key, "pk-502-1795300000");
  // Not refreshed into the queue again (called for this stay).
  await runPickupQueue(d, min(40));
  assert.ok(!(await d.store.list({ prefix: "pk-" })).blobs.some((b) => b.key.startsWith("pk-501") && b.key !== "pk-501-1795400000"));
});

test("not answered: once more after 90 minutes, then given up – OrderDesk and Mitko know", async () => {
  const d = deps(memoryStore(), [PARCELS[1]]);
  await startPickup(d, "", T0);
  await runPickupQueue(d, T0);
  assert.equal(d.calls.length, 1);
  // Nobody answered within the ring time.
  await runPickupQueue(d, min(3));
  let rec = await d.store.get("pk-502-1795300000", { type: "json" });
  assert.equal(rec.status, "waiting");
  assert.deepEqual(d.reports.at(-1).body, { since: "1795300000", trackingNo: PARCELS[1].trackingNo, attempt: 1, outcome: "no_answer", final: false });
  assert.equal((await runPickupQueue(d, min(30))).pickup, "nothing to call");
  assert.match((await runPickupQueue(d, min(3 + RETRY_AFTER_MIN + 1))).pickup, /calling #1002 \(try 2\)/);
  await runPickupQueue(d, min(3 + RETRY_AFTER_MIN + 5));
  rec = await d.store.get("pk-502-1795300000", { type: "json" });
  assert.equal(MAX_TRIES, 2);
  assert.equal(rec.status, "no_answer");
  assert.deepEqual(d.reports.at(-1).body, { since: "1795300000", trackingNo: PARCELS[1].trackingNo, attempt: 2, outcome: "no_answer", final: true });
  assert.match(d.messages.at(-1), /#1002 Тестов – 📵 не вдигна и на втория опит/);
});

test("one line: no pickup call while a feedback call runs, and no feedback call while a pickup call runs; outside hours and /stop", async () => {
  const d = deps();
  await d.store.setJSON("fb-1003", { label: "1003", status: "calling", startedAt: T0.toISOString(), order: { phone: localTestNumber(3), name: "Демо" }, queuedAt: T0.toISOString() });
  await startPickup(d, "", T0);
  assert.equal((await runPickupQueue(d, min(1))).pickup, "feedback call in progress");
  assert.equal(d.calls.length, 0);
  await d.store.delete("fb-1003");
  await runPickupQueue(d, min(2));
  assert.equal(d.calls.length, 1);

  // A feedback queue waiting at the same time does not start over the pickup call.
  const fbDeps = { ...d, mw: { findOrder: async () => ({ status: "completed", statusText: "доставена е", externalId: "cb-1" }) }, cb: { getOrder: async () => ({ customerName: "Тест Примеров", created: Date.parse("2026-07-20T09:00:00Z") / 1000, shippingAddress: { phone: localTestNumber(4), city: "Град", address: "Тестов адрес" }, items: [{ name: "Продукт Б", quantity: 1 }] }) } };
  await prepareFeedback(fbDeps, "1004", min(2));
  await startFeedback(fbDeps, min(2));
  await d.store.delete("pending/"+testDestination(1).slice(1));
  assert.equal((await runFeedbackQueue(fbDeps, min(2.5))).feedback, "pickup call in progress");

  // Sunday evening: no calls; /stop pauses; /nevzeti_stop switches off.
  const e = deps();
  await startPickup(e, "5", T0);
  assert.equal((await getSettings(e.store)).pickupDay, 5);
  assert.equal((await runPickupQueue(e, new Date("2026-11-22T17:30:00Z"))).pickup, "outside hours");
  await stopPickup(e);
  assert.equal((await runPickupQueue(e, T0)).pickup, "off");
});

test("Telegram: /nevzeti lists the waiting parcels; /nevzeti_test calls Mitko and writes nothing in OrderDesk", async () => {
  const d = deps();
  assert.match(await pickupStatus(d, T0), /⏸ спряно[\s\S]*Чакат в офис от 6-ия ден и не са звънени: 2[\s\S]*#1001 Тест · ден 6 · Еконт · id 501/);
  assert.match(await testPickup(d, "502"), /Елена звъни на \+\d+ като за пратка #1002/);
  assert.equal(d.calls[0].to, testDestination(7));
  assert.equal(d.calls[0].variables.test, "yes");
  await handleWebhook(d, postCall(d.calls[0].variables, { pk_outcome: "will_pickup", pk_when: "утре" }, "conv_test"), min(2));
  assert.equal(d.reports.length, 0);
  assert.match(d.messages.at(-1), /Невзета пратка<\/b> \(тест\) #1002 .* – ✅ ще я вземе\nКога: „утре“/);
  // No pk_ fields although the customer spoke: „unknown“, a person looks.
  const u = await testPickup(d, "501");
  await handleWebhook(d, postCall(d.calls.at(-1).variables, { outcome: "confirmed" }, "conv_test2", "Не знам."), min(4));
  assert.match(d.messages.at(-1), /❔ говорихме, но резултатът не дойде/);
  assert.match(u, /#1001/);
  // From Telegram (Mitko's chat only): start, the list, stop; the help knows them.
  const upd = (text) => ({ message: { chat: { id: 1 }, text } });
  assert.match((await handleTelegram(d, upd("/nevzeti_start"), { fixedChatId: "1" })).reply, /Невзети пратки/);
  assert.equal((await getSettings(d.store)).pickupOn, true);
  assert.match((await handleTelegram(d, upd("/nevzeti"), { fixedChatId: "1" })).reply, /▶️ звъни \(от 6-ия ден\)/);
  assert.match((await handleTelegram(d, upd("/nevzeti_stop"), { fixedChatId: "1" })).reply, /спрени/);
  assert.match((await handleTelegram(d, upd("/help"), { fixedChatId: "1" })).reply || "", /nevzeti_start/);
});

test("fifth Sofia day only, even when an older OrderDesk returned days 6 and 7",async()=>{
  const d=deps(memoryStore(),[...PARCELS,{...PARCELS[1],officeDay:5,id:550}]);
  assert.match(await startPickup(d,"5",T0),/само на 5-ия ден/);
  const result=await runPickupQueue(d,T0);
  assert.equal(result.refreshed.added,1);
  assert.equal(d.calls.length,1);
  assert.equal(d.calls[0].variables.days_text,"вече пети ден");
});
test("no call on stale profile, old tracking, different office, foreign numbers, absent endpoint or carrier error",async()=>{
  for (const variant of [{officeDay:6},{since:"1795490000"},{trackingNo:"other-shipment"},{phone:"invalid"},
    {id:500},{courier:"speedy"},{phone:localTestNumber(9)},"disabled","throw","missing"]) {
    const o={...PARCELS[0],officeDay:5}, d=deps(memoryStore(),[o]);
    await startPickup(d,"5",T0);
    if(variant==="missing")delete d.platform.pickupEligible;
    else d.platform.pickupEligible=async()=>{
      if(variant==="throw")throw Error("offline");
      if(variant==="disabled")return {eligible:false};
      return {eligible:true,order:{...o,...variant}};
    };
    await runPickupQueue(d,T0);
    assert.equal(d.calls.length,0);
    assert.equal(d.reports.length,0);
  }
});
test("a courier outage consumes no attempt and every later attempt gets a separate check",async()=>{
  const o={...PARCELS[0],officeDay:5}, d=deps(memoryStore(),[o]);
  await startPickup(d,"5",T0);
  const checks=[];
  d.platform.pickupEligible=async(...args)=>{
    checks.push(args);
    return checks.length===1 ? {eligible:false,retry:true} : checks.length===2 ? {eligible:true,order:o} : {eligible:false};
  };
  await runPickupQueue(d,T0);
  assert.equal(d.calls.length,0);
  await runPickupQueue(d,min(6));
  await runPickupQueue(d,min(9));
  await runPickupQueue(d,min(100));
  assert.deepEqual(checks.map(args=>args[3]),[1,1,2]);
  assert.equal(d.calls.length,1);
});
test("a recorded do-not-call applies across orders even when reporting to OrderDesk fails",async()=>{
  const o={...PARCELS[0],officeDay:5}, d=deps(memoryStore(),[o]);
  await startPickup(d,"5",T0);
  await runPickupQueue(d,T0);
  d.platform.pickupResult=async()=>{throw Error("offline")};
  await handleWebhook(d,postCall(d.calls[0].variables,{pk_outcome:"do_not_call"},"optout","Не звънете."),min(1));
  const next=deps(d.store,[{...o,id:505,orderNo:"1002"}]);
  await runPickupQueue(next,min(33));
  assert.equal(next.calls.length,0);
});
test("in-progress confirmations and a stop during the check prevent the dial",async()=>{
  for (const stop of [true,false]){
    const o={...PARCELS[0],officeDay:5}, d=deps(memoryStore(),[o]);
    await startPickup(d,"5",T0);
    d.platform.pickupEligible=async()=>{
      if(stop)await stopPickup(d);
      else await d.store.setJSON("order/site/123",{state:"calling"});
      return {eligible:true,order:o};
    };
    await runPickupQueue(d,T0);
    assert.equal(d.calls.length,0);
  }
});
test("simultaneous pickup ticks can only claim a single stay once",async()=>{
  const d=deps(memoryStore(),[{...PARCELS[0],officeDay:5}]);
  await startPickup(d,"5",T0);
  await Promise.all([runPickupQueue(d,T0),runPickupQueue(d,T0)]);
  assert.equal(d.calls.length,1);
});
test("single parcel check uses a read-only authenticated request without contact data in the URL",async()=>{
  const {platform}=await import("../lib/platform.mjs");
  const p=platform({env:k=>({PLATFORM_URL:"https://site.test",PLATFORM_TOKEN:"mock"}[k]),fetchImpl:async(url,init)=>{
    assert.equal(url,"https://site.test/api/agent/orders/501/pickup-eligible?since=1795400000&day=5&attempt=2");
    assert.equal(init.method,"GET");
    assert.equal(init.headers.Authorization,"Bearer mock");
    return Response.json({eligible:false});
  }});
  assert.equal((await p.pickupEligible(501,"1795400000",5,2)).eligible,false);
});
