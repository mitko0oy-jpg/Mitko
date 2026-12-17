import test from "node:test";
import assert from "node:assert/strict";
globalThis.addEventListener=()=>{};
const {orderTracePanel,bindOrderTrace,traceView}=await import("../public/assets/order-trace.js");
const sample=(data={})=>({account:"act_111",name:"Profile <test>",days:3,from:"2026-12-14",to:"2026-12-16",active:4,
  linked:3,counts:{exact:1,label:1,adset:0,campaign:1},byLabel:0,byName:1,excluded:{conflict:0,older:0,archived:0},
  evidence:{store:0,form:1,ambiguous:0,none:1},repairs:[{name:"<script>",group:"<em>",id:"412",related:1,spend:4,state:"missing",suffix:"&od_ad={{ad.id}}"}],
  orders:["name","campaign","direct"].map((kind,i)=>({kind,name:"<strong>test</strong>",day:"2026-12-15",shop:"main",number:"1&2",id:"412",candidate:i===0?"412":"",evidence:i===0?"form":"none"})),...data});
function ui(t){
  const calls=[];
  t.mock.method(globalThis,"fetch",(url,options)=>new Promise(resolve=>calls.push({url,method:options.method,reply:(data,status=200)=>resolve(new Response(JSON.stringify(data),{status}))})));
  const el=Object.fromEntries(["period","reload","status","report","filter","orders","count","more","search","repairs","next"].map(id=>[id,{value:"",innerHTML:"",setAttribute(k,v){this[k]=v},querySelectorAll(){return []}}]));
  el.period.value="3";el.filter.value="uncertain";
  const panel={querySelector:s=>el[s.slice(4)]},root={querySelector:s=>s==="#pd-audit"?panel:null};
  const E={st:{acc:"act_111"}};
  return {el,calls,run:bindOrderTrace(root,E),E};
}
test("a read-only view starts at 3 completed days, separates candidates, escapes names and links to orders",async t=>{
  assert.match(orderTracePanel(),/3 пълни дни/);
  const {el,calls,run}=ui(t);
  assert.equal(calls.length,0);
  const p=run();run();
  assert.equal(calls.length,1);assert.equal(calls[0].method,"GET");
  assert.equal(calls[0].url,"/api/order-trace?account=act_111&days=3");
  calls[0].reply(sample());await p;
  assert.match(el.report.innerHTML,/1 от 3/);
  assert.match(el.orders.innerHTML,/q=1%262&amp;shop=main/);
  assert.match(el.orders.innerHTML,/Провери номера от формата/);
  assert.equal(el.count.textContent,"Показани 2 от 2");
  assert.match(el.repairs.innerHTML,/&amp;od_ad=\{\{ad.id\}\}/);
  assert.doesNotMatch(el.repairs.innerHTML+el.orders.innerHTML+el.report.innerHTML,/<test>|<script>|<em>|<strong>test/);
  el.filter.value="candidate";el.filter.onchange();assert.equal(el.count.textContent,"Показани 1 от 1");
  el.search.value="zzz";el.search.oninput();assert.match(el.count.textContent,/Няма поръчки/);
});
test("switching windows or accounts rejects wrong replies and errors do not look like missing sales",async t=>{
  const {el,calls,run,E}=ui(t);
  const p=run();
  el.period.value="7";const newer=el.period.onchange();
  calls[1].reply(sample({days:7,name:"seven"}));await newer;
  calls[0].reply(sample());await p;
  assert.match(el.report.innerHTML,/seven/);
  E.st.acc="act_222";const other=run();
  assert.equal(el.report.innerHTML,"");
  calls[2].reply(sample({days:7}));await other;
  assert.match(el.status.textContent,/не се зареди/);
  const retry=run();calls[3].reply({message:"Офлайн"},500);await retry;
  assert.equal(el.report.innerHTML,"");
  assert.match(el.status.textContent,/Офлайн/);
});
test("no division by zero for profiles without sales",()=>{
  const text=traceView(sample({linked:0,counts:{label:0,adset:0,campaign:0,exact:0},orders:[]}));
  assert.match(text,/Няма свързани/);assert.doesNotMatch(text,/NaN|Infinity|<progress/);
});
