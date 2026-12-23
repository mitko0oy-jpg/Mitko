import test from "node:test";
import assert from "node:assert/strict";
import {deskControl} from "../lib/desk-control.mjs";
import {memoryStore} from "../lib/store.mjs";
import {bookpeekDetails,bookpeekVars,bookpeekConfirmation,BOOKPEEK_TITLES,bookpeekDemoSample} from "../lib/bookpeek-confirm.mjs";
import {BOOKPEEK_IDS,runBookpeekBatch} from "../lib/bookpeek-batch.mjs";
import {initiationData} from "../lib/callback.mjs";
import {runDueCalls,handleWebhook} from "../lib/engine.mjs";
import {reportBody} from "../lib/platform.mjs";
import {rememberCalled} from "../lib/feedback-callbacks.mjs";

const now=new Date("2026-12-23T09:00:00Z");
const clock=()=>now;
const settings={paused:true,mode:"off",feedbackPaused:true,pickupOn:true};
const ids=BOOKPEEK_IDS.slice(0,2);
function order(id,i){
  return {id,site:"bookpeek",siteLabel:"BookPeek",orderNo:String(777+i),createdAt:"2026-12-20T10:00:00Z",
    name:"Мария Примерова",phone:"+35988800000"+i,items:[{name:BOOKPEEK_TITLES[0],qty:1,price:19.90}],
    total:24.80,shipping:4.90,currency:"EUR",deliveryType:"office",deliveryCourier:"speedy",officeId:"123",
    deliveryText:"до офис на Спиди „Пример“",stage:"new",stillToCall:true,confirmed:false,trackingNo:null,
    phoneStatus:"unchecked",callState:"",callAttempts:0};
}
async function fixture(grant=true){
  const store=memoryStore();await store.setJSON("meta/settings",settings);
  const items=ids.map(order),calls=[],reports=[];
  await store.setJSON("order/edubel/99",{state:"queued",attempts:0,manual:true,requestedAt:now.toISOString(),nextAttemptAt:now.toISOString()});
  const deps={store,config:{pausedByEnv:true,mode:"off",ready:true,callRoute:"zadarma",testPhone:"+359888000009",
    bookpeekRelease:grant?JSON.stringify({day:"2026-12-23",ids,from:"2026-12-23T08:00:00Z",until:"2026-12-23T16:00:00Z"}):""},
    platform:{enabled:true,currentOrder:async id=>items.find(x=>x.id===id),calling:async()=>{},
      report:async(rec,r)=>reports.push(r),pushCalls:async()=>{}},mw:{stillOpen:async()=>true},
    notify:async()=>{},call:async a=>{calls.push(a);return {route:"zadarma"}}};
  return {store,deps,items,calls,reports};
}
async function approve(f){
  const status=await deskControl(f.deps,{action:"status"},clock);
  const preview=await deskControl(f.deps,{action:"bookpeekPreview",revision:status.revision},clock);
  assert.equal(preview.eligible,2);
  const body={action:"bookpeekConfirm",revision:status.revision,permit:preview.permit,confirmed:true,dispatchConfirmed:true};
  assert.equal((await deskControl(f.deps,body,clock)).approved,true);
  return body;
}

test("owner demo uses a unique recent synthetic bridge, reordered fields, no CRM/result",async()=>{
  const f=await fixture(false);
  const s={scenario:"bookpeek",voice:"alexandra"};
  const preview=await deskControl(f.deps,{action:"voicePreview",...s},clock);
  assert.equal(preview.canDial,true);assert.match(preview.first,/BookPeek.*Димитър/);
  const request={action:"voiceDial",...s,permit:preview.permit};
  const r=await deskControl(f.deps,request,clock);
  assert.equal(r.started,true);assert.equal(f.calls[0].to,f.deps.config.testPhone);
  await assert.rejects(deskControl(f.deps,request,clock));
  const digits=f.calls[0].to.slice(1);
  const reordered=Object.fromEntries(Object.entries(f.calls[0].variables).reverse());
  await f.store.setJSON("pending/"+digits,{...f.calls[0],variables:reordered,at:now.toISOString()});
  const wrong=await initiationData({store:f.store,body:{caller_id:"+359877000001",conversation_id:"bad"},now});
  assert.equal(wrong.orderKey,null);assert.doesNotMatch(wrong.response.conversation_config_override.agent.first_message,/BookPeek/);
  const res=await initiationData({store:f.store,body:{caller_id:"+442045775777",conversation_id:"demo"},now:new Date(+now+33000)});
  assert.equal(res.diagnostic,"bookpeek-demo-bridge-bound");
  assert.equal(res.orderKey,"test"); assert.equal(res.response.dynamic_variables.private_voice_test,"yes");
  assert.match(res.response.conversation_config_override.agent.prompt.prompt,/24 декември.*ако графикът позволява/);
  await handleWebhook(f.deps,{type:"post_call_transcription",data:{conversation_id:"demo",conversation_initiation_client_data:res.response}},now);
  assert.equal(f.reports.length,0);
  assert.equal((await f.store.get("bookpeek-private-test",{type:"json"})).state,"finished");
  const duplicate=await initiationData({store:f.store,body:{caller_id:"+442045775777",conversation_id:"late"},now:new Date(+now+60000)});
  assert.equal(duplicate.orderKey,null);assert.equal(duplicate.diagnostic,"bookpeek-demo-bridge-already-used-or-missing");
  assert.deepEqual(await f.store.get("meta/settings",{type:"json"}),settings);
});
test("owner demo rejects stale, ambiguous, altered or unapproved bridge; exact owner still works",async()=>{
  async function demoFixture(){
    const f=await fixture(false),s={scenario:"bookpeek",voice:"alexandra"};
    const p=await deskControl(f.deps,{action:"voicePreview",...s},clock);
    await deskControl(f.deps,{action:"voiceDial",...s,permit:p.permit},clock);
    const digits=f.calls[0].to.slice(1);
    await f.store.setJSON("pending/"+digits,{...f.calls[0],at:now.toISOString()});
    return {...f,digits};
  }
  for(const change of [
    f=>f.store.setJSON("pending/359888111111",{script:"feedback",at:now.toISOString()}),
    f=>f.store.delete("bookpeek-private-test"),
    async f=>{const m=await f.store.get("bookpeek-private-test",{type:"json"});await f.store.setJSON("bookpeek-private-test",{...m,recipientHash:"wrong"})},
    async f=>{const p=await f.store.get("pending/"+f.digits,{type:"json"});p.variables.bookpeek_total="42.00";await f.store.setJSON("pending/"+f.digits,p)},
    f=>f.store.setJSON("meta/settings",{paused:false,mode:"off"})
  ]){
    const f=await demoFixture();await change(f);
    const r=await initiationData({store:f.store,body:{caller_id:"+442045775777",conversation_id:"bad"},now:new Date(+now+33000)});
    assert.equal(r.orderKey,null);assert.doesNotMatch(r.response.conversation_config_override.agent.first_message,/BookPeek|Здравец/);
  }
  const f=await demoFixture();
  const stale=await initiationData({store:f.store,body:{caller_id:"+442045775777",conversation_id:"stale"},now:new Date(+now+6*60000)});
  assert.equal(stale.orderKey,null);
  const g=await demoFixture();
  const res=await initiationData({store:g.store,body:{caller_id:g.calls[0].to,conversation_id:"owner"},now:new Date(+now+4*60000)});
  assert.equal(res.orderKey,"test");assert.equal(res.diagnostic,"bookpeek-demo-exact-bound");
});
test("no release or approval means no dial; approval allows only allowlisted once",async()=>{
  const f=await fixture();
  assert.equal((await runBookpeekBatch(f.deps,now,clock)).bookpeek,"off");
  assert.equal(f.calls.length,0);
  await approve(f);
  assert.equal((await runDueCalls(f.deps,now)).started,0);
  const a=await Promise.all([runBookpeekBatch(f.deps,now,clock),runBookpeekBatch(f.deps,now,clock)]);
  assert.equal(a.filter(x=>x.bookpeek==="started").length,1);assert.equal(f.calls.length,1);
  assert.equal(f.calls[0].variables.bookpeek_id,String(ids[0]));
  const digits=f.calls[0].to.slice(1);
  await f.store.setJSON("pending/"+digits,{...f.calls[0],at:now.toISOString()});
  const bad=await initiationData({store:f.store,body:{caller_id:"+442045775777",conversation_id:"wrong"},now});
  assert.equal(bad.orderKey,null);assert.doesNotMatch(bad.response.conversation_config_override.agent.first_message,/BookPeek|Здравец/);
  const res=await initiationData({store:f.store,body:{caller_id:f.calls[0].to,conversation_id:"right"},now:new Date(+now+4*60000)});
  assert.equal(res.orderKey,"order/bookpeek/777");
  assert.match(res.response.conversation_config_override.agent.first_message,/Мария/);
  const again=await initiationData({store:f.store,body:{caller_id:f.calls[0].to,conversation_id:"duplicate"},now:new Date(+now+4*60000)});
  assert.equal(again.orderKey,null);assert.doesNotMatch(again.response.conversation_config_override.agent.first_message,/Здравец|BookPeek/);
  const payload={type:"post_call_transcription",data:{conversation_id:"right",conversation_initiation_client_data:res.response,
    analysis:{data_collection_results:{outcome:{value:"confirmed"}}},transcript:[]}};
  await handleWebhook(f.deps,payload,now);
  await handleWebhook(f.deps,payload,now);
  assert.equal(f.reports.length,1);assert.equal(f.reports[0].edit,null);assert.match(f.reports[0].summary,/BookPeek/);
  assert.notEqual(f.reports[0].outcome,"confirmed");
  assert.deepEqual(await f.store.get("meta/settings",{type:"json"}),settings);
  assert.equal((await f.store.get("order/edubel/99",{type:"json"})).attempts,0);
});
test("changed data, opt-outs, invalid grants, missing dispatch approval or stopped batch never dial",async()=>{
  for(const change of [f=>f.items[0].phone="+359888000007",f=>f.items[0].confirmed=true,
    f=>f.items[0].trackingNo="test",f=>f.items[0].total=10,f=>f.items[0].site="edubel",
    f=>rememberCalled(f.store,{phone:f.items[0].phone,doNotCall:true},now)]){
    const f=await fixture(); await approve(f);await change(f);
    await runBookpeekBatch(f.deps,now,clock);
    assert.ok(f.calls.every(c=>c.variables.bookpeek_id===String(ids[1])));
  }
  const f=await fixture();
  const status=await deskControl(f.deps,{action:"status"},clock);
  const p=await deskControl(f.deps,{action:"bookpeekPreview",revision:status.revision},clock);
  await assert.rejects(deskControl(f.deps,{action:"bookpeekConfirm",revision:status.revision,permit:p.permit,confirmed:true,dispatchConfirmed:false},clock));
  assert.equal((await runBookpeekBatch(f.deps,now,clock)).bookpeek,"off");
  await approve(f);
  await deskControl(f.deps,{action:"bookpeekStop",revision:status.revision,confirmed:true},clock);
  assert.equal((await runBookpeekBatch(f.deps,now,clock)).bookpeek,"off");
});
test("destination and exact FAQ differ for home vs office, unknown SKU held",()=>{
  const o=order(ids[0],0);
  o.deliveryType="address";o.deliveryText="до адрес със Спиди, София";
  const v=bookpeekVars(o,bookpeekDetails(o));
  const text=bookpeekConfirmation({script:"bookpeek-notify",variables:v}).response.conversation_config_override.agent.prompt.prompt;
  assert.match(text,/в началото на следващата седмица/);assert.doesNotMatch(text,/Възможно е да я получите още утре/);
  assert.match(text,/SMS с информация за проследяване/);assert.match(text,/Д\. К\. Вранов/);
  assert.match(text,/безплатна/);assert.match(text,/Не прави промени/);
  o.items=[{name:"неизвестен продукт",qty:1,price:19.9}];
  assert.equal(bookpeekDetails(o),null);
});

test("BookPeek says романа for one title and романите for multiple exact titles",()=>{
  const o=order(ids[0],0);
  const phr=()=>bookpeekConfirmation({script:"bookpeek-notify",variables:bookpeekVars(o,bookpeekDetails(o))}).response.conversation_config_override.agent.prompt.prompt;
  assert.ok(phr().includes(`поръчката Ви на романа „${BOOKPEEK_TITLES[0]}“. Общата`));
  o.items[0].qty=2;
  assert.ok(phr().includes(`поръчката Ви на 2 броя от романа „${BOOKPEEK_TITLES[0]}“. Общата`));
  o.items[0].name=BOOKPEEK_TITLES.slice(0,2).join(" + ");o.items[0].qty=1;
  assert.ok(phr().includes(`поръчката Ви на романите „${BOOKPEEK_TITLES[0]}“ и „${BOOKPEEK_TITLES[1]}“. Общата`));
  o.items[0].qty=2;
  assert.ok(phr().includes(`поръчката Ви на романите „${BOOKPEEK_TITLES[0]}“ (2 броя) и „${BOOKPEEK_TITLES[1]}“ (2 броя). Общата`));
  const demo=bookpeekDemoSample().response.conversation_config_override.agent.prompt.prompt;
  assert.ok(demo.includes(`поръчката Ви на романите „${BOOKPEEK_TITLES[0]}“, „${BOOKPEEK_TITLES[1]}“ и „${BOOKPEEK_TITLES[2]}“. Общата`));
  const v=bookpeekVars(o,bookpeekDetails(o));v.bookpeek_items="„неизвестен роман“";
  assert.equal(bookpeekConfirmation({script:"bookpeek-notify",variables:v}),null);
});

test("native pilot requires passed private proof, exact 31, one reservation and no callback fallback",async()=>{
  const f=await fixture();
  f.items[0].orderNo="31";
  f.deps.config.bookpeekRelease=JSON.stringify({day:"2026-12-23",ids:[210700],from:"2026-12-23T08:00:00Z",until:"2026-12-23T16:00:00Z"});
  f.deps.config.bookpeekNativeReady=true;
  f.deps.config.bookpeekNativePilot=JSON.stringify({id:210700,ownerConversationId:"conv_owner",ownerSipCallId:"sip_owner"});
  f.deps.call=()=>assert.fail("never fallback to Zadarma");
  let native=0;
  f.deps.bookpeekDirectCall=async args=>{native++;assert.equal(args.record.platformId,210700);assert.equal(args.record.orderNo,"31");assert.equal(args.record.route,"bookpeek-native");return {route:"bookpeek-native",conversationId:"conv_order",sipCallId:"sip_order",target:args.to,agentId:"agent_demo",phoneNumberId:"phone_demo",variablesHash:"test-hash"};};
  assert.equal((await runBookpeekBatch(f.deps,now,clock)).bookpeek,"off");
  const bad=await deskControl(f.deps,{action:"status"},clock);
  await assert.rejects(deskControl(f.deps,{action:"bookpeekPreview",revision:bad.revision},clock));
  await f.store.setJSON("bookpeek-native-owner",{state:"passed",binding:{route:"bookpeek-native",target:f.deps.config.testPhone,conversationId:"conv_owner",sipCallId:"sip_owner"}});
  const status=await deskControl(f.deps,{action:"status"},clock);
  const preview=await deskControl(f.deps,{action:"bookpeekPreview",revision:status.revision},clock);
  assert.equal(preview.eligible,1);
  await deskControl(f.deps,{action:"bookpeekConfirm",revision:status.revision,permit:preview.permit,confirmed:true,dispatchConfirmed:true},clock);
  assert.equal((await runBookpeekBatch(f.deps,now,clock)).bookpeek,"started");assert.equal(native,1);
  const stored=await f.store.get("order/bookpeek/31",{type:"json"});assert.equal(stored.nativeBinding.sipCallId,"sip_order");assert.deepEqual(stored.conversationIds,["conv_order"]);
  await runBookpeekBatch(f.deps,now,clock);assert.equal(native,1);
  f.deps.config.bookpeekNativePilot="";assert.equal((await runBookpeekBatch(f.deps,now,clock)).bookpeek,"off");assert.equal(native,1);assert.deepEqual(await f.store.get("meta/settings",{type:"json"}),settings);
});

test("explicit native owner-only mode does not start callbacks or approve orders",async()=>{
 const f=await fixture(false);f.deps.config.bookpeekNativeOwner=true;f.deps.config.bookpeekNativeReady=true;
 f.deps.call=()=>assert.fail("never fallback");let n=0;
 f.deps.bookpeekOwnerDirect=async({to})=>{n++;assert.equal(to,f.deps.config.testPhone);return {route:"bookpeek-native",conversationId:"conv_owner",sipCallId:"sip_owner",target:to};};
 const s={scenario:"bookpeek",voice:"alexandra"};const p=await deskControl(f.deps,{action:"voicePreview",...s},clock);
 assert.equal(p.canDial,true);assert.match(p.description,/Директен SIP тест/);
 const req={action:"voiceDial",...s,permit:p.permit};assert.equal((await deskControl(f.deps,req,clock)).started,true);
 await assert.rejects(deskControl(f.deps,req,clock));assert.equal(n,1);
 assert.equal((await f.store.get("bookpeek-native-owner",{type:"json"})).state,"accepted");
 assert.equal((await runBookpeekBatch(f.deps,now,clock)).bookpeek,"off");assert.equal(f.reports.length,0);
 assert.equal((await f.store.list({prefix:"pending/"})).blobs.length,0);assert.deepEqual(await f.store.get("meta/settings",{type:"json"}),settings);
});
