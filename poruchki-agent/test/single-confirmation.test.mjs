import test from "node:test";
import assert from "node:assert/strict";
import {deskControl} from "../lib/desk-control.mjs";
import {memoryStore} from "../lib/store.mjs";
import {initiationData} from "../lib/callback.mjs";
import {runDueCalls,handleWebhook} from "../lib/engine.mjs";
import {rememberCalled} from "../lib/feedback-callbacks.mjs";
import {reportBody} from "../lib/platform.mjs";
import {applyOutcome} from "../lib/policy.mjs";
const now=new Date("2026-12-21T11:30:00Z");
const clock=()=>now;
const settings={paused:true,mode:"off",pickupOn:true};
const key="order/carcheck/1826";
async function fixture(){
  const store=memoryStore();
  const o={id:193834,site:"carcheck",orderNo:"1826",name:"Ivan Ivanov",phone:"+359888000000",
    createdAt:"2026-12-21T10:18:45.000Z",requestedAt:"2026-12-21T10:22:35.000Z",stage:"new",
    siteLabel:"CarCheck 6X",total:14.8,shipping:4.9,currency:"EUR",deliveryText:"до офис на Еконт „Пловдив Търговска зона“",
    deliveryCourier:"econt",deliveryType:"office",officeId:"4036",
    items:[{qty:1,name:"Как да си купиш кола (книга + приложение)",price:9.9},
      {qty:1,name:"Дигитални PRO Скриптове за преговори",price:0},{qty:1,name:"Дигитален чеклист 110 контролни точки",price:0}],
    requested:true,stillToCall:true};
  await store.setJSON(key,{...o,platformId:o.id,attempts:0,manual:true,state:"queued",history:[],nextAttemptAt:o.requestedAt});
  await store.setJSON("meta/settings",settings);
  await store.setJSON("pk-fixture",{status:"waiting"});
  const calls=[],reports=[];
  const deps={store,config:{mode:"off",ready:true,callRoute:"zadarma",pausedByEnv:true,singleRelease:"2026-12-21/193834/1826"},
    platform:{enabled:true,currentOrder:async()=>o,calling:async()=>{},report:async(rec,body)=>reports.push(body),pushCalls:async()=>{}},
    mw:{stillOpen:async()=>true},notify:async()=>{},call:async args=>{calls.push(args);return {route:"zadarma"}}};
  const status=await deskControl(deps,{action:"status"},clock);
  const review={action:"singlePreview",revision:status.revision};
  const preview=await deskControl(deps,review,clock);
  const dial={...review,action:"singleConfirm",permit:preview.permit,confirmed:true};
  return {store,o,deps,calls,dial,reports,review};
}

test("single order approval uses the correct voice and no automatic fulfillment",async()=>{
  const {store,o,deps,calls,dial,reports}=await fixture();
  assert.equal((await runDueCalls(deps,now)).started,0);
  assert.equal(calls.length,0);
  const attempts=await Promise.allSettled([deskControl(deps,dial,clock),deskControl(deps,dial,clock)]);
  assert.equal(attempts.filter(x=>x.value?.started).length,1);
  assert.equal(calls.length,1);
  assert.equal(calls[0].to,o.phone);
  await store.setJSON("pending/359888000000",{...calls[0],at:now.toISOString()});
  const {response,orderKey}=await initiationData({store,body:{caller_id:o.phone,conversation_id:"fixture"},now});
  assert.equal(orderKey,key);
  const agent=response.conversation_config_override.agent;
  assert.match(agent.first_message,/Александра.*Кар Чек.*господин Иванов/);
  assert.match(agent.prompt.prompt,/във връзка.*предпоследната.*бонусите по имейл.*четиринайсет.*Пловдив Търговска зона/);
  assert.match(agent.prompt.prompt,/Днес ще изпратим.*утре.*новогодишните празници/);
  assert.doesNotMatch(agent.prompt.prompt,/Димитров|учебен|пчелна|Еду БЕЛ/);
  const payload={type:"post_call_transcription",data:{conversation_id:"fixture",conversation_initiation_client_data:response,
    analysis:{data_collection_results:{outcome:{value:"confirmed"}}},transcript:[]}};
  await handleWebhook(deps,payload,now);
  await handleWebhook(deps,payload,now);
  assert.equal(reports.length,1);
  assert.equal(reports[0].edit,null);assert.notEqual(reports[0].outcome,"confirmed");
  assert.deepEqual(await store.get("meta/settings",{type:"json"}),settings);
  assert.deepEqual(await store.get("pk-fixture",{type:"json"}),{status:"waiting"});
  await assert.rejects(deskControl(deps,dial,clock));
  assert.equal(calls.length,1);
});
test("reject altered request, recipient, time, order, pause and opt out",async()=>{
  for(const change of [f=>f.o.phone="+359888000001", f=>f.o.total=15, f=>f.o.id=123, f=>f.o.stage="sent", f=>f.o.stillToCall=false,
      f=>f.o.deliveryText="друг офис", f=>f.o.officeId="0000", f=>f.o.deliveryCourier="speedy", f=>f.o.currency="BGN",
      f=>f.o.requested=false, f=>f.dial.permit="a".repeat(64), f=>f.dial.to=f.o.phone,
      f=>f.deps.config.singleRelease="",f=>f.deps.config.pausedByEnv=false, f=>f.dial.confirmed=false,
      f=>f.store.setJSON("meta/settings",{...settings,paused:false}),
      f=>rememberCalled(f.store,{phone:f.o.phone,doNotCall:true},now)]){
    const f=await fixture(); await change(f);
    await assert.rejects(deskControl(f.deps,f.dial,clock));assert.equal(f.calls.length,0);
  }
  const f=await fixture();await assert.rejects(deskControl(f.deps,f.dial,()=>new Date("2026-12-22T11:30:00Z")));
});
test("uncertain response is never redialed, even after global restart",async()=>{
  const f=await fixture();
  f.deps.call=async a=>{f.calls.push(a);throw Error("timeout")};
  await assert.rejects(deskControl(f.deps,f.dial,clock));
  await assert.rejects(deskControl(f.deps,f.dial,clock));
  for (const delay of [6,90]) await runDueCalls(f.deps,new Date(+now+delay*60000));
  assert.equal(f.calls.length,1);
  assert.equal(f.reports.length,1);assert.equal(f.reports[0].final,true);
  for(const outcome of ["no-answer","busy","voicemail","no_conversation","unknown","canceled","confirmed"]){
    const rec={attempts:1,singleConfirmation:true,history:[]};
    const next=applyOutcome(rec,{outcome},now).rec;
    assert.notEqual(next.state,"queued");
    assert.equal(reportBody(rec,next,null,outcome).final,true);
  }
});
