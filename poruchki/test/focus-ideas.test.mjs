import test from "node:test";
import assert from "node:assert/strict";
globalThis.addEventListener=()=>{};
const {waiting, gallery, preview, viewIdeaReview}=await import("../public/assets/focus-ideas.js");
const {dashboard,heldMarkup,parseRoute,navMarkup}=await import("../public/assets/focus-dashboard.js");

const id="act_111", other="act_222";
const profile={id,name:"Shop",managed:true,mode:"semi"};
const item={id:123,status:"review",account_id:id,angle:"<Angle>",image_url:"https://cdn.example.test/ad.jpg",adset_id:"345",texts:{primary:"A & B"}};
test("profiles with pending creatives are one click away, no leaks from disconnected accounts",()=>{
  const E={admin:true,st:{ov:{accounts:[profile,{...profile,id:other,name:"<Shop>"},{id:"act_333",managed:false}]}},money:String};
  const d={account:id,managed:true,mode:"semi",from:"2026-12-11",to:"2026-12-13",days:3,totals:{},ideas:{review:1},
    proposals:[],actions:[],issues:[],pendingByAccount:{},reviewByAccount:{act_111:1,act_222:10,act_333:1},blocked:2,
    held:[{name:"<Banner>",reason:"Провери & изчакай.",kind:"budget"}]};
  const html=dashboard(d,E);
  assert.match(html,/href="\?a=act_222#pregled">&lt;Shop&gt; · 10 идеи/);
  assert.match(html,/href="#pregled"/);
  assert.doesNotMatch(html,/\?a=act_111|\?a=act_333/);
  assert.match(navMarkup(parseRoute("#pregled",true)).trail,/href="#tablo"/);
  assert.match(html,/data-held/);
  assert.match(heldMarkup(d),/&lt;Banner&gt;/);
  assert.match(heldMarkup(d),/Провери &amp; изчакай/);
  assert.doesNotMatch(heldMarkup(d),/data-review|data-choice/);
});
test("gallery only contains the active profile and items actually awaiting manual review",()=>{
  const list=waiting([item,{...item,id:124,status:"ready",draft_status:"draft"},
    {...item,id:125,status:"ready",draft_status:"ready"},{...item,id:126,account_id:other},
    {...item,id:"../launch"},{...item,id:129,status:"rejected"}],id);
  assert.deepEqual(list.map(i=>i.id),[123,124]);
  const html=gallery(list,"Shop");
  assert.doesNotMatch(html,/<Angle>|data-choice|launch/);
  assert.match(html,/&lt;Angle&gt;/);
});
function mock(t,{admin=true,image=true,changed=false}={}) {
  const calls=[],toasts=[];
  const approve={},reject={},link={};
  const img=image ? {complete:true,naturalWidth:400} : null;
  const d={open:true,close:()=>{d.open=false},classList:{add(){}},
    querySelector:s=>({"a":link,img,"[data-choice=approve]":approve})[s],
    querySelectorAll:()=>[reject,approve]};
  const E={admin,acc:()=>profile,st:{tab:"pregled",acc:id},toast:(...msg)=>toasts.push(msg),
    dialog:html=>{d.html=html;return d}};
  const root={innerHTML:"",querySelectorAll:()=>[]};
  const fresh=changed ? {...item,texts:{primary:"Edited"}} : item;
  t.mock.method(globalThis,"fetch",async (url,{method,body})=>{
    calls.push({url,method,body:body&&JSON.parse(body)});
    const result = method==="GET" ? {ideas:[fresh]} : {...item,status:url.endsWith("approve")?"ready":"rejected"};
    return new Response(JSON.stringify(result));
  });
  const show=()=>preview(E,item,()=>true,()=>{});
  return {E,calls,toasts,approve,reject,d,root,show};
}
test("opening ideas loads only the lightweight read and the preview posts nothing",async t=>{
  const {E,root,calls,show,d}=mock(t);
  await viewIdeaReview(root,E,()=>true);
  show();
  assert.match(d.html,/A &amp; B/);
  assert.match(d.html,/автоматично/);
  assert.deepEqual(calls.map(x=>[x.url,x.method]),[["/api/ads/auto/light?account=act_111","GET"]]);
});
test("double approval queues once without launching",async t=>{
  const {calls,approve,show,toasts}=mock(t);
  show();
  await Promise.all([approve.onclick(),approve.onclick()]);
  assert.equal(calls.length,2);
  assert.deepEqual(calls[1],{method:"POST",url:"/api/ads/ideas/123/approve",body:{launch:false}});
  assert.equal(toasts[0][0],"Рекламата е в опашката.");
});
test("rejection applies to the selected draft only",async t=>{
  const {calls,reject,show}=mock(t);
  show();
  await reject.onclick();
  assert.deepEqual(calls[1],{method:"POST",url:"/api/ads/ideas/123/reject",body:{}});
});
test("a stale idea is never approved",async t=>{
  const {calls,approve,show,toasts}=mock(t,{changed:true});
  show();
  await approve.onclick();
  assert.ok(calls.every(c=>c.method==="GET"));
  assert.equal(toasts[0][1],true);
});
test("profile change, missing image and staff never trigger writes", async t=>{
  const m=mock(t,{image:false});
  m.show();
  assert.equal(m.approve.disabled,true);
  await m.approve.onclick();
  m.E.st.acc=other;
  await m.reject.onclick();
  assert.equal(m.calls.length,0);
});
test("staff can inspect but cannot accept or reject an idea", t=>{
  const {show,d,approve,reject}=mock(t,{admin:false});
  show();
  assert.doesNotMatch(d.html,/data-choice/);
  assert.equal(approve.onclick,undefined);
  assert.equal(reject.onclick,undefined);
});
