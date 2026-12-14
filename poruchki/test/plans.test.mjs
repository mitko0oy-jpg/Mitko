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

test("The four monthly plans and active-store limits are cumulative",()=>{
  for(const [i,[price,limit]] of [[19,3],[39,10],[79,25],[149,50]].entries()){
    const x={level:i+1,extra:0};
    assert.ok(validSelection(x));
    const p=describePlan(x);
    assert.equal(p.price,price);
    assert.equal(p.limit,limit);
    assert.ok(fits(p.limit,limit));
    assert.ok(!fits(p.limit,limit+1));
  }
});
test("A single extension is available on Max only",()=>{
  for(const extra of [10,20,30,"custom"]) {
    assert.equal(describePlan({level:4,extra}).price,({10:168,20:184,30:198,custom:null})[extra]);
    assert.equal(describePlan({level:4,extra}).limit,extra==="custom"?null:50+extra);
    for(const level of [1,2,3]) assert.ok(!validSelection({level,extra}));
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
