import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
// Node 20 builds through esbuild, later versions can import the policy directly.
const file = new URL("../netlify/lib/plan-policy.mts",import.meta.url);
const policy = process.features.typescript ? await import(file) : await (async()=>{
  const {transform}=await import("esbuild");
  const {code}=await transform(await readFile(file,"utf8"),{loader:"ts",format:"esm"});
  return import("data:text/javascript;base64,"+Buffer.from(code).toString("base64"));
})();
const {apiLevel,validSelection,describePlan,fits}=policy;

test("Only a platform assignment can give a company complimentary Max",()=>{
  const assignment={level:4,extra:0,tester:true};
  assert.equal(validSelection(assignment),false);
  assert.equal(validSelection(assignment,true),true);
  for(const other of [{level:1},{level:2},{level:3},{extra:10},{tester:"true"}])
    assert.equal(validSelection({...assignment,...other},true),false);
  const p=describePlan({...assignment,actor:12});
  assert.equal(p.price,0);
  assert.equal(p.tester,true);
  assert.equal(p.legacy,false);
  assert.equal(p.level,4);
  assert.equal(p.limit,null);
  assert.equal(describePlan({level:4,extra:0}).price,149);
  assert.equal(policy.tiers.length,4);
});

test("The four monthly plans and active-store limits are cumulative",()=>{
  for(const [i,[price,limit]] of [[19,3],[39,5],[79,10],[149,null]].entries()){
    const x={level:i+1,extra:0};
    assert.ok(validSelection(x));
    const p=describePlan(x);
    assert.equal(p.price,price);
    assert.equal(p.limit,limit);
    if(limit===null){assert.ok(fits(p.limit,100)&&fits(p.limit,10000));continue;}
    assert.ok(fits(p.limit,limit));
    assert.ok(!fits(p.limit,limit+1));
  }
});
test("Max includes all shops, old selections migrate and extra charges are disabled",()=>{
  for(const extra of [10,20,30,"custom"]) {
    assert.equal(describePlan({level:4,extra}).price,149);
    assert.equal(describePlan({level:4,extra}).limit,null);
    for(const level of [1,2,3,4])assert.ok(!validSelection({level,extra}));
  }
  for(const x of [null,{}, {level:4,extra:40},{level:4,extra:-10},{level:"4",extra:0},{level:4,extra:"10"},{level:5,extra:0}])assert.ok(!validSelection(x));
  assert.equal(describePlan(null).legacy,true);
  assert.equal(describePlan(null).limit,null);
  assert.equal(describePlan({level:9}).level,1);
});
test("Subscription checks also apply to direct API routes",()=>{
  for(const [level,paths] of [
    [1,["orders","orders/7/confirm","stock/6/move","waybills/label","waybills/create","shops","stats/alerts"]],
    [2,["stats","stats/summary","leads/stream","leads/9","sms","klienti"]],
    [3,["acc/profit","acc/bank","invoices"]],
    [4,["ads","orders/7/ai-call","orders/7/ai%2Dcall","calls","mcp","onboarding/support","new-module"]]
  ]) for(const path of paths) assert.equal(apiLevel("/api/"+path),level,path);
});
