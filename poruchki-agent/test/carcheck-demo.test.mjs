import test from "node:test";
import assert from "node:assert/strict";
import { memoryStore } from "../lib/store.mjs";
import { deskControl } from "../lib/desk-control.mjs";
import { initiationData } from "../lib/callback.mjs";
import { handleWebhook } from "../lib/engine.mjs";
import { ALEKSANDRA_VOICES } from "../lib/persona.mjs";

const clock = () => new Date("2026-12-21T10:00:00Z");
const input = { scenario: "carcheck", voice: "alexandra", action: "voicePreview" };
async function setup() {
  const store = memoryStore();
  await store.setJSON("meta/settings", { paused: true, mode: "off" });
  await store.setJSON("order/fixture/1", { manual: true, state: "queued", attempts: 0 });
  const calls = [];
  const config = { testPhone: "0888000000", ready: true, callRoute: "zadarma", pausedByEnv: true };
  const call = async args => { calls.push(args); return { route: "zadarma" }; };
  return { store, config, calls, call };
}

test("owner CarCheck rehearsal is single-use, private and separate from the customer queues", async () => {
  const d = await setup();
  const { store, calls } = d;
  const before = await store.get("order/fixture/1");
  const view = await deskControl(d, input, clock);
  assert.equal(view.canDial, true);
  assert.equal(view.phoneLast4, "0000");
  assert.match(view.first, /Александра.*Кар Чек.*господин Димитров/);
  assert.match(view.description, /14,80/);
  assert.equal(calls.length, 0);
  const dial = { ...input, action: "voiceDial", permit: view.permit };
  assert.deepEqual(await deskControl(d, dial, clock), { started: true });
  await assert.rejects(deskControl(d, dial, clock));
  assert.equal(calls.length, 1);
  const [picked] = calls;
  assert.equal(picked.to, "+359888000000");
  assert.equal(picked.script, "carcheck-demo");
  const { variables, script } = picked;
  await store.setJSON("pending/359888000000", { variables, script, at: clock().toISOString() });
  const { response, orderKey } = await initiationData({
    store, body: { caller_id: picked.to }, now: clock(),
    outboundScript: () => assert.fail("no production script"), lessons: [{ text: "unrelated" }],
  });
  assert.equal(orderKey, "test");
  const { agent, tts } = response.conversation_config_override;
  assert.equal(agent.first_message, view.first);
  assert.equal(tts.voice_id, ALEKSANDRA_VOICES.find(v => v.key === "alexandra").id);
  const opening = "Обаждам се във връзка с поръчката Ви на книгата „Как да си купиш кола“ с приложението.";
  assert.ok(view.description.includes(opening));
  assert.ok(agent.prompt.prompt.includes(opening));
  const access = "На предпоследната страница на книгата ще видите как да влезете в приложението. След като получите книгата, ще Ви изпратим бонусите по имейл.";
  assert.ok(view.description.includes(opening + " " + access));
  assert.ok(agent.prompt.prompt.includes(opening + " " + access + " С доставката сумата е"));
  assert.doesNotMatch(agent.prompt.prompt, /Обаждам се за поръчката/i);
  assert.match(agent.prompt.prompt, /Как да си купиш кола.*четиринайсет евро и осемдесет цента.*Еконт.*Пловдив Търговска зона/);
  const closing = "Благодаря Ви! Днес ще изпратим поръчката Ви. Очаквайте я утре в офиса на Еконт. Хубав и успешен ден Ви желая и весело посрещане на коледните и новогодишните празници!";
  assert.ok(view.description.includes(closing));
  assert.equal(agent.prompt.prompt.split(closing).length, 2);
  assert.match(agent.prompt.prompt, /Първото „да“ е само за името.*без благодарност[\s\S]*Потвърждавате ли поръчката\?[\s\S]*Само след изрично потвърждение на поръчката[\s\S]*Днес ще изпратим/);
  assert.doesNotMatch(agent.prompt.prompt, /Не обещавай срок|Благодаря Ви за потвърждението|Благодаря Ви! Хубав ден!/);
  assert.doesNotMatch(agent.prompt.prompt, /пчелна|Еду БЕЛ|Здравец|unrelated|\{\{/i);
  const result = await handleWebhook(d, { type:"post_call_transcription",
    data: { conversation_initiation_client_data: response } }, clock());
  assert.equal(result.pickup, "private test");
  assert.equal(await store.get("order/fixture/1"), before);
  assert.deepEqual(await store.get("meta/settings", {type:"json"}), {paused:true, mode:"off"});
});

test("reject substituted recipient, order, voice, custom script or changed pause, and block unavailable line", async () => {
  const d = await setup();
  const view = await deskControl(d, input, clock);
  const dial = { ...input, action: "voiceDial", permit: view.permit };
  for (const extra of [{to:"0888111111"}, {order_key:"order/fixture/1"}, {voice:"elena"},
                       {script:"feedback"}, {scenario:"confirm"}]) {
    await assert.rejects(deskControl(d, { ...dial, ...extra }, clock));
  }
  d.config.pausedByEnv = false;
  await assert.rejects(deskControl(d, dial, clock));
  d.config.testPhone = "";
  assert.equal((await deskControl(d, input, clock)).canDial, false);
  assert.equal(d.calls.length, 0);
});
