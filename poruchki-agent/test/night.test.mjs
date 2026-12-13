import test from "node:test";
import assert from "node:assert/strict";
import {memoryStore} from "../lib/store.mjs";
import {nightTick} from "../lib/night.mjs";
import {readNight,rulesFor,nightCommand} from "../lib/night-state.mjs";
import {handleTelegram} from "../lib/commands.mjs";
import {initiationData} from "../lib/callback.mjs";
import {realCall,readConfig} from "../lib/config.mjs";
import {feedbackHoursOpen} from "../lib/feedback-queue.mjs";
import {inCallingHours} from "../lib/format.mjs";

function setup(){
  const store=memoryStore(),msgs=[],requests=[];
  const deps={store,notify:async t=>!!msgs.push(t),env:()=>"",flip:()=>0,ask:async p=>{
    requests.push(p);
    return p.schema.properties.text?{text:"reply"+requests.length}:{first:false,second:true,example:"example",reason:"why"};
  }};
  const run=(min,day="2026-12-13",hour=19)=>nightTick(deps,new Date(day+"T"+hour+":"+min+":00Z"));
  const at=Date.parse("2026-12-13T20:00Z");
  return {deps,run,store,msgs,requests,at};
}
test("evening: one run, 9 requests, blind scores, reviewed BG issue, dated decision and rollback",async()=>{
 const {run,store,msgs,requests,at}=setup();
 for(const kind of ["test","feedback","inbound"]){
  const issue={kind:"health_claim",quote:"PRIVATE"};
  await store.setJSON("review/2026-12-13/"+kind,{kind,conversationId:kind,review:{issues:[issue,issue]},transcript:"PRIVATE"});
 }
 assert.equal(await run(30,undefined,18),"outside");
 for(const m of [30,35,40,45,50,55])await Promise.all([run(m),run(m)]);
 assert.equal(requests.length,9);assert.equal(msgs.length,1);
 assert.ok(!JSON.stringify([msgs,requests]).includes("PRIVATE"));
 assert.match(msgs[0],/Сигнали по темата · 1 · извадка от 2/);
 assert.match(msgs[0],/priema_20261213/);
 const prompt=async()=> (await initiationData({store,body:{caller_id:""}})).response.conversation_config_override.agent.prompt.prompt;
 const lesson=(await readNight(store)).last.lesson;
 assert.ok(!(await prompt()).includes(lesson));
 await nightCommand(store,"/priema_20261212",at);
 assert.ok(!(await prompt()).includes(lesson));
 await nightCommand(store,"/priema_20261213",at);
 assert.ok((await prompt()).includes(lesson));
 assert.equal(rulesFor(await readNight(store),"confirm"),"");
 await nightCommand(store,"/maham_20261213",at);
 await nightCommand(store,"/priema_20261213",at);
 assert.ok(!(await prompt()).includes(lesson));
});
test("no auto approval after rejection, expired decision, incomplete run, tie, or prompt change",async()=>{
 for(const mode of ["reject","expired","missing","tie","changed"]){
  const {run,store,at,deps,msgs}=setup();
  if(mode==="tie")deps.ask=async p=>p.schema.properties.text?{text:"same"}:{first:true,second:true,example:"yes",reason:"tie"};
  await run(30);await run(35);
  if(mode==="changed")await store.setJSON("coach/fb-rules",{items:[{text:"new rule"}]});
  for(const m of [40,45])if(mode!=="missing")await run(m);
  await run(50);
  if(mode==="reject")await nightCommand(store,"/otkaz_20261213",at);
  if(!["reject","expired"].includes(mode))assert.doesNotMatch(msgs[0],/priema/);
  await nightCommand(store,"/priema_20261213",at+(mode==="expired"?5*86400000:0));
  assert.equal(rulesFor(await readNight(store),"feedback"),"");
 }
});
test("only owner in private chat can pause, summer schedule and restart",async()=>{
 const {deps,run,store}=setup();
 const cmd=(text,id=7,type="private")=>handleTelegram(deps,{message:{chat:{id,type},text}},{fixedChatId:"7"});
 await cmd("/tren_off",8);await cmd("/tren_off",7,"group");
 assert.ok(!(await readNight(store)).paused);
 await cmd("/tren_off");assert.equal(await run(30),"idle");
 await cmd("/tren_on");assert.equal(await run(30,"2026-07-12",18),"planned");
 assert.equal(await run(30,"2026-07-12",19),"outside");
});
test("daily start inclusive, end exclusive, both DST offsets and last-mile dispatch guard",async()=>{
 const cfg=readConfig();
 for(const day of ["2026-07-12","2026-12-13","2026-12-14"]){
  for(const [time,ok] of [["09:59",false],["10:00",true],["18:59",true],["19:00",false]]){
   const t=new Date(day+"T"+time+":00"+(day.includes("-07-")?"+03:00":"+02:00"));
   for(const hours of [cfg.hours,cfg.hoursSunday])assert.equal(inCallingHours(hours,t),ok);
   assert.equal(feedbackHoursOpen(t),ok);
   if(!ok)await assert.rejects(realCall(memoryStore(),()=>t)({}),e=>e.outsideHours===true);
  }
 }
});
