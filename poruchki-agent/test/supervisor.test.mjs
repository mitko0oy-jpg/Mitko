import test from "node:test";
import assert from "node:assert/strict";
import { memoryStore } from "../lib/store.mjs";
import { callKind } from "../lib/calls-push.mjs";
import { buildDigest, saveReview, reviewKind, sofiaDay } from "../lib/coach.mjs";
import { handleFeedbackCall } from "../lib/feedback.mjs";
import { alreadyCalled, rememberCalled, agreedCallback, requestedCallback } from "../lib/feedback-callbacks.mjs";
import { runFeedbackQueue, stopFeedback } from "../lib/feedback-queue.mjs";
import { FEEDBACK_SCRIPT, ORDER_SITUATIONS, INBOUND_SCRIPT, PICKUP_SCRIPT } from "../lib/scripts.generated.mjs";

const now = new Date("2026-11-18T10:00:00Z");
const next = new Date("2026-11-19T10:00:00Z");
const phone = "+3598" + "0".repeat(8);
async function fixture() {
  const store = memoryStore();
  const calls = [];
  await store.setJSON("fb-123", {status:"calling", label:"123", order:{phone,label:"123"}, startedAt:now.toISOString()});
  return {store,calls,notify:async()=>{},call:async c=>calls.push(c)};
}
const result = (d,words,fields={})=>handleFeedbackCall(d,{
  variables:{order_key:"fb-123",campaign:"feedback",order_number:"123"},conversationId:"one",
  fields:{fb_outcome:"later",fb_callback_when:"утре",...fields},transcript:"Асистент: Да се обадя ли утре?\nКлиент: "+words
},now);

test("flag tests before campaigns, separate pickup from orders",()=>{
  for (const campaign of ["feedback","pickup","order"]) {
    for (const vars of [{campaign,order_key:"test"},{campaign,test:"yes",order_key:"order/bg/123"}]) {
      assert.equal(callKind(vars),"test");
      assert.equal(reviewKind(vars),"test");
    }
  }
  assert.equal(reviewKind({campaign:"pickup",order_key:"x"}),"pickup");
});
test("no order lessons from incoming or pickup calls, count risky calls once",async()=>{
  const {store}=await fixture();
  for(const [id,variables] of [["one",{}],["two",{campaign:"pickup",order_key:"pk-1"}],["three",{campaign:"feedback",test:"yes"}]]) {
    const key=await saveReview(store,{conversationId:id,variables,transcript:"Клиент: Да."},now);
    const rec=await store.get(key,{type:"json"});
    await store.setJSON(key,{...rec,reviewed:true,review:{natural:4,clear:4,correct:4,issues:[{kind:"privacy",quote:"x",fix:"y"},{kind:"pushy",quote:"x",fix:"y"}]}});
  }
  let requests=0;
  const digest=await buildDigest({store,env:()=>"test",fetchImpl:async()=>{requests++;throw Error("unexpected request")}},now,sofiaDay(now));
  assert.equal(requests,0);
  assert.match(digest,/2 разговора за проверка/);
  assert.doesNotMatch(digest,/\/urok_|\/da_/);
});
test("no offer chaining, unsupported social proof or disclosure at pickup greeting",()=>{
  assert.doesNotMatch(FEEDBACK_SCRIPT.prompt,/петдесет ужилвания|А \{\{tea_offer\}\}|около пенсията/);
  assert.doesNotMatch(INBOUND_SCRIPT.prompt,/90%|3500 поръчки|най-много две:/);
  assert.match(ORDER_SITUATIONS,/Без точна сума или сигурен адрес запиши change_requested/);
  assert.doesNotMatch(PICKUP_SCRIPT.firstMessage,/office_text|days_text/);
});
test("vague dates, a refusal, an agent's own suggestion or customer uncertainty cannot schedule a call",async()=>{
  for(const [outcome,when] of [["later",""],["busy","утре"],["declined","утре"],["later","в удобно време"],["later","утре в 14:30"],["later","след пенсията"],["later","след празниците"],["later","след 32-ри"]])
    assert.equal(agreedCallback(outcome,when,now),null);
  for(const answer of ["Сега бързам.","Не, благодаря.","Ще помисля.","Утре пътувам.","Обадете се утре. Размислих."]) {
    const d=await fixture();
    assert.equal((await result(d,answer)).callbackDue,null);
    await runFeedbackQueue(d,next);
    assert.equal(d.calls.length,0);
  }
  assert.equal(requestedCallback("Клиент: Обадете се утре.","утре"),true);
  assert.equal(requestedCallback("Клиент: Обадете се утре в 19:45.","утре"),false);
  assert.equal(agreedCallback("later","след месец",new Date("2026-01-31T12:00Z")),null);
});
test("an opt-out beats conflicting extracted fields and survives a late webhook",async()=>{
  const d=await fixture();
  const r=await result(d,"Не ми се обаждайте повече.");
  assert.equal(r.outcome,"do_not_call");
  assert.equal(r.callbackDue,null);
  await rememberCalled(d.store,{label:"456",phone,outcome:"later"},now);
  assert.equal((await alreadyCalled(d.store,"456",phone)).doNotCall,true);
});
test("check the phone again before old callbacks, never re-enable a paused queue",async()=>{
  for(const stop of [false,true]) {
    const d=await fixture();
    assert.ok((await result(d,"Обадете се утре.")).callbackDue);
    if(stop) await stopFeedback(d);
    else await rememberCalled(d.store,{label:"456",phone,outcome:"do_not_call",doNotCall:true},now);
    await runFeedbackQueue(d,next);
    assert.equal(d.calls.length,0);
    if(stop) assert.equal((await d.store.get("meta/settings",{type:"json"})).feedbackOn,false);
  }
});
test("a refusal while queued blocks the actual dial, a storage error cannot bypass the check",async()=>{
  for(const outage of [false,true]){
    const d=await fixture();
    await d.store.setJSON("fb-123",{status:"waiting",order:{phone,label:"123"},label:"123"});
    await d.store.setJSON("meta/settings",{feedbackOn:true,callbacksBackfilled:true});
    await rememberCalled(d.store,{label:"456",phone,outcome:"do_not_call",doNotCall:true},now);
    if(outage){
      const read=d.store.get;
      d.store.get=async(k,opts)=>{if(k.startsWith("fb-called/")) throw Error("offline"); return read(k,opts)};
      await assert.rejects(runFeedbackQueue(d,now),/offline/);
    } else assert.equal((await runFeedbackQueue(d,now)).feedback,"blocked");
    assert.equal(d.calls.length,0);
  }
});
