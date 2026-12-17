import test from "node:test";
import assert from "node:assert/strict";
import {deskSmsRequest} from "../lib/desk-sms.mjs";
import {memoryStore} from "../lib/store.mjs";
import {sign,buildQuery} from "../lib/zadarma.mjs";

const token="t".repeat(40),requestId="0".repeat(64),number="359888000123";
const owner="359877001234";
const text="Магазин #23. Пратката Ви е изпратена.";
const send={op:"send",number,text,requestId};
const success={status:"success",messages:1,cost:"0.055",currency:"EUR",denied_numbers:[],sms_detalization:[{number}]};
const accepted={ok:true,status:"accepted",cost:0.055,currency:"EUR"};

function setup({env={},senders=["Teamsale"],result=success,broken=false,templates}={}) {
  const values={PLATFORM_TOKEN:token,TEST_PHONE:"+359 (87) 700-1234",...env};
  const store=memoryStore(),calls=[];
  const deps={
    env:k=>values[k], zadarmaConfig:()=>({key:"fake",secret:"key"}),
    openStore:()=>store,
    fetchImpl:async(url,params)=>{
      calls.push({url,...params});
      const {pathname}=new URL(url);
      if(pathname==="/v1/sms/senderid/")return Response.json({senders});
      if(pathname==="/v1/info/balance/")return Response.json({status:"success",balance:1.55,currency:"EUR"});
      if(pathname==="/v1/sms/templates/")return Response.json(templates ?? {list:[{templates:[{},{}]},{templates:[{}]}]});
      if(pathname!=="/v1/sms/send/")throw Error("unexpected request");
      if(broken)throw Error("offline test "+number+" "+text);
      if(result instanceof Response)return result;
      return Response.json(result);
    }
  };
  const submit=(body,auth="Bearer "+token,method="POST")=>deskSmsRequest(new Request("https://agent.example/api/desk-sms",{
    method,headers:{authorization:auth,"content-type":"application/json"},body:JSON.stringify(body)
  }),deps);
  const post=async body=>(await submit(body)).json();
  return {post,submit,calls,store,deps};
}

test("strict platform bearer authentication before any API or store action",async()=>{
  const f=setup();
  for(const auth of ["","Bearer x",token,"Bearer "+"x".repeat(40)])assert.equal((await f.submit(send,auth)).status,404);
  assert.equal((await f.submit(send,undefined,"PUT")).status,404);
  assert.equal((await setup({env:{PLATFORM_TOKEN:"weak"}}).submit(send,"Bearer weak")).status,404);
  assert.equal(f.calls.length,0);
  assert.equal(f.store._dump().size,0);
});

test("read-only balance and sender inspection never include original data in results",async()=>{
  const f=setup();
  assert.deepEqual(await f.post({op:"status"}),{ok:true,currency:"EUR",balance:1.55,templateCount:3,last4:"1234"});
  assert.deepEqual(await f.post({op:"check",number}),{ok:true,available:true});
  assert.deepEqual(await f.post({op:"ownerCheck"}),{ok:true,available:true});
  assert.equal(f.calls[2].url,"https://api.zadarma.com/v1/sms/senderid/?phones="+number);
  assert.equal(f.calls[3].url,"https://api.zadarma.com/v1/sms/senderid/?phones="+owner);
  assert.ok(f.calls.every(c=>c.method==="GET" && c.redirect==="error"));
  assert.equal(f.store._dump().size,0);
  const missing=setup({templates:{status:"error",message:"private data"},env:{TEST_PHONE:""}});
  assert.deepEqual(await missing.post({op:"status"}),{ok:true,currency:"EUR",balance:1.55,templateCount:null,last4:""});
});

test("owner operations never take client text or target",async()=>{
  const f=setup({result:{...success,sms_detalization:[{number:owner}]}});
  for(const op of ["ownerCheck","ownerTest"]){
    for(const override of [{number},{text},{number:owner},{sender:"wrong"}]){
      assert.deepEqual(await f.post({op,...(op==="ownerTest"?{requestId}:{}),...override}),{ok:false,error:"input"});
    }
    const foreign=setup({env:{TEST_PHONE:"00306911111111"}});
    assert.deepEqual(await foreign.post({op,...(op==="ownerTest"?{requestId}:{})}),{ok:false,error:"input"});
  }
  assert.equal(f.calls.length,0);
  assert.deepEqual(await f.post({op:"ownerTest",requestId}),accepted);
  assert.deepEqual(Object.fromEntries(new URLSearchParams(f.calls[1].body)),{
    number:owner,message:"OrderDesk: Пробно съобщение. Връзката за SMS работи."
  });
});

test("check all eight mobile markets and reject foreign, bulk, links, nonprintable text and invalid request IDs",async()=>{
  const f=setup();
  for(const n of [number,"421901000123","38640123456","36301234567","420721123456","385911234567","40722123456","306911111111"])
    assert.deepEqual(await f.post({op:"check",number:n}),{ok:true,available:true},n);
  for(const n of [number+","+number,"+"+number,"0","35921234567","48987123456",Number(number),[number],number+"\n"])
    assert.deepEqual(await f.post({...send,number:n}),{ok:false,error:"input"});
  for(const s of ["","  ","a".repeat(281),"one\ntwo","alpha\u2029beta","https://t.bg","a.co","bit.ly/q","x＠mail.com","127.0.0.1","http:example"])
    assert.deepEqual(await f.post({...send,text:s}),{ok:false,error:"input"});
  for(const delta of [{requestId:"0"}, {requestId:"1".repeat(65)}, {sender:"not allowed"}, {op:"__proto__"}])
    assert.deepEqual(await f.post({...send,...delta}),{ok:false,error:"input"});
  assert.equal(f.calls.length,8);
});

test("one signed POST for concurrent duplicate sends, unchanged text and no stored PII",async()=>{
  const f=setup();
  const both=await Promise.all([f.post(send),f.post(send)]);
  assert.deepEqual(both.find(x=>x.ok),accepted);
  assert.deepEqual(both.find(x=>!x.ok),{ok:false,error:"duplicate"});
  assert.deepEqual(await f.post(send),{ok:false,error:"duplicate"});
  const sent=f.calls.filter(c=>c.method==="POST");
  assert.equal(sent.length,1);
  const path="/v1/sms/send/", query=buildQuery({number,message:text});
  assert.equal(sent[0].url,"https://api.zadarma.com"+path);
  assert.equal(sent[0].body,query);
  assert.equal(sent[0].headers.Authorization,"fake:"+sign(path,query,"key"));
  assert.equal(sent[0].headers["Content-Type"],"application/x-www-form-urlencoded");
  const persisted=JSON.stringify([...f.store._dump()]);
  for(const v of [number,text,token,owner])assert.ok(!persisted.includes(v));
});

test("an unavailable sender blocks sending and a negative reply never exposes the phone or provider details",async()=>{
  const no=setup({senders:[]});
  assert.deepEqual(await no.post({op:"check",number}),{ok:true,available:false});
  assert.deepEqual(await no.post(send),{ok:false,error:"sender"});
  assert.ok(no.calls.every(c=>c.method==="GET"));
  for(const [message,error] of [["Template required","template"],["SenderID","sender"],["Low balance","funds"],["blocked","rejected"]]){
    const f=setup({result:{...success,messages:0,denied_numbers:[{number,message:message+" "+number}]}});
    assert.deepEqual(await f.post(send),{ok:false,error});
  }
});

test("ambiguous response or timeout keeps the claim and never sends again",async()=>{
  for(const config of [{broken:true},{result:new Response("unavailable",{status:503})},
    {result:{...success,messages:0}},{result:{...success,sms_detalization:[{number:owner}]}},{result:{status:"success"}}]){
    const f=setup(config);
    assert.deepEqual(await f.post(send),{ok:false,error:"unknown"});
    assert.deepEqual(await f.post(send),{ok:false,error:"duplicate"});
    assert.equal(f.calls.length,2);
  }
});
