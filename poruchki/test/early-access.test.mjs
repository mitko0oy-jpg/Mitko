import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
const file = new URL("../netlify/lib/early-access.mts",import.meta.url);
const policy = process.features.typescript ? await import(file) : await (async()=>{
  const {transform}=await import("esbuild");
  const {code}=await transform(await readFile(file,"utf8"),{loader:"ts",format:"esm"});
  return import("data:text/javascript;base64,"+Buffer.from(code).toString("base64"));
})();
const {parseInterest}=policy;
const input={name:"Иван  Тестов",email:"  I.Test@example.com ",notify:true,plan:4,shops:2,source:"plans"};
test("The normalized email alone identifies a request",()=>{
  const a=parseInterest(input);
  const b=parseInterest({...input,email:"i.test@example.com",plan:1,name:"Ана"});
  assert.equal(a.key,b.key);assert.ok(!a.key.includes("@"));
  assert.equal(a.data.name,"Иван Тестов");
  assert.notEqual(a.key,parseInterest({...input,email:"other@example.com"}).key);
});
test("Explicit launch notification, valid name and email are required",()=>{
  for(const x of [{notify:false},{notify:"yes"},{notify:null},{name:"?"},{name:"<Име>"},{email:"xx"},{email:"ab...b@example.org"},{email:"a@b.c"},{plan:-1},{plan:"2"},{plan:5},{shops:7},{shops:-1}])
    assert.ok(parseInterest({...input,...x}).error);
  assert.ok(parseInterest(null).error);
});
test("No plan or shop count is required, and no credentials are retained",()=>{
  const r=parseInterest({name:"Анна",email:"anna@example.com",notify:true,password:"ignored",source:"unknown"});
  assert.equal(r.data.plan,0);assert.equal(r.data.shops,0);
  assert.equal(r.data.source,"direct");assert.ok(!("password" in r.data));
  for(let plan=0;plan<=4;plan++) for(let shops=0;shops<=6;shops++)assert.ok(parseInterest({...input,plan,shops}).data);
});

test("Exact store counts supplement the legacy bands without changing duplicates",()=>{
 for(const [shopCount,band] of [[0,1],[1,2],[3,3],[4,4],[10,5],[11,6],[20,6],[50,6],[51,6],[2000,6]]) {
   const r=parseInterest({...input,shopCount});
   assert.equal(r.data.shopCount,shopCount);assert.equal(r.data.shops,band);
   assert.equal(r.key,parseInterest(input).key);
 }
 for(const v of [-1,1.3,"999",NaN,Number.MAX_SAFE_INTEGER+1])assert.ok(parseInterest({...input,shopCount:v}).error);
 assert.equal(parseInterest({...input,shopCount:null}).data.shops,2);
});
