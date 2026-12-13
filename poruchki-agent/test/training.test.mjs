import test from "node:test";
import assert from "node:assert/strict";
import {memoryStore} from "../lib/store.mjs";
import {cases,trainingRequest} from "../lib/training.mjs";
const token="t".repeat(40);
function setup(){
  const store=memoryStore(),requests=[];
  let at=100000;
  const deps={env:k=>k==="PLATFORM_TOKEN"?token:"",openStore:()=>store,now:()=>at,flip:()=>1,
    ask:async p=>{requests.push(p);return p.schema.properties.text?{text:requests.length%3===1?"old":"new"}:{first:true,second:false,reason:"why",example:"try"}}};
  const call=(body,key=token)=>trainingRequest(new Request("https://example.test/api/training",{method:body?"POST":"GET",headers:{authorization:"Bearer "+key},body:JSON.stringify(body)}),deps);
  return {store,requests,deps,call,advance:()=>at+=31000};
}
const input={scenario:"pushy",variant:1};
test("isolated training: authentication, whitelist, no AI on reads",async()=>{
 const {call,requests,store}=setup();
 assert.equal((await call(input,"bad")).status,404);
 assert.equal((await call({...input,scenario:"constructor"})).status,400);
 assert.equal((await call({...input,variant:3})).status,400);
 assert.equal((await (await call()).json()).cases.length,11);
 assert.equal(requests.length,0);
 assert.equal(store._dump().size,0);
});
test("33 synthetic situations, blind grade maps back, no transcript or production writes",async()=>{
 const {call,store,requests,advance}=setup();
 await store.setJSON("coach/lessons",{items:[{text:"approved"}]});
 for(const c of cases)for(const variant of [0,1,2]){
   const r=await (await call({scenario:c.scenario,variant,transcript:"privateData"})).json();
   assert.equal(r.passA,false);assert.equal(r.passB,true);
   const [a,b,j]=requests.slice(-3);
   assert.equal(a.user,b.user);assert.ok(b.system.includes(c.lesson));
   assert.equal(a.system.includes("approved"),c.kind==="confirm");
   assert.deepEqual(JSON.parse(j.user).responses,["new","old"]);
   assert.equal(JSON.parse(a.user).customer,c.lines[variant]);
   advance();
 }
 assert.equal(requests.length,99);
 assert.ok(!JSON.stringify(requests).includes("privateData"));
 assert.equal((await (await call()).json()).history.length,30);
 assert.deepEqual([...store._dump().keys()],["coach/lessons","training/bg/v1/lock","training/bg/v1/results"]);
});
test("concurrent double click starts only one test and malformed scores never persist",async()=>{
 const {call,deps,requests,advance}=setup();
 assert.deepEqual((await Promise.all([call(input),call(input)])).map(r=>r.status).sort(),[200,429]);
 assert.equal(requests.length,3);
 advance();deps.ask=async()=>({text:"ok",first:"true"});
 assert.equal((await call(input)).status,502);
 assert.equal((await (await call()).json()).history.length,1);
});
