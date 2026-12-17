import test from "node:test";
import assert from "node:assert/strict";
globalThis.addEventListener=()=>{};
const {openDecision}=await import("../public/assets/focus-decision.js");

const account="act_111",id="120000000000000123";
const from="2026-12-01",to="2026-12-03",days=3;
const proposal={id:"42",object_id:id,object_name:'Литература <img>',kind:"budget",level:"adset",key:"budget:"+id,
  before:{eur:12},after:{eur:14.5},reason:"<script>Пример</script>"};
const pause={kind:"pause",id,name:"Реклама",level:"ad",key:"pause:"+id,reason:"Над целта"};
const item=(mode,action)=>({mode,action,account,accountName:"Bio",days,from,to});
const report=(action,extra={})=>({account:{id:account,synced_at:new Date().toISOString()},days,from,to,
  mode:"manual",goals:{lookbackDays:3},actions:[action],stale:false,...extra});
const draft={id:45,account_id:account,adset_id:id,status:"ready",name:"Косачи",adset_name:"Уроци",image_hash:"aaa",
  link:"https://shop.test/edubel",texts:{primary:"Погледни картата",headline:"Герои"}};
const wait=()=>new Promise(resolve=>setImmediate(resolve));

function setup(t,request,options={}) {
  const calls=[],toasts=[];
  const selected={id:account,name:"Bio",mode:request.mode,managed:true};
  const st={tab:"tablo",acc:account};
  const ui={calls,toasts,st,selected,refreshes:0};
  t.mock.method(globalThis,"fetch",async (url,opts)=>{
    calls.push({url,method:opts.method,body:opts.body&&JSON.parse(opts.body)});
    const data=await options.respond?.(url,calls.length);
    return new Response(JSON.stringify(data),{status:options.status||200});
  });
  const E={st,acc:()=>selected,admin:true,toast:(msg,bad)=>toasts.push({msg,bad}),...options.env,
    dialog(html){
      ui.html=html;
      const listeners={};
      const controls={};
      for(const [,name] of html.matchAll(/data-fd-([a-z]+)/g))controls[name]={disabled:name==="apply"};
      const d={open:true,classList:{add(){}},setAttribute(){},addEventListener:(n,fn)=>listeners[n]=fn,
        querySelector:s=>controls[s.slice(9,-1)]||null,querySelectorAll:()=>Object.values(controls),
        close(){if(this.open){this.open=false;listeners.close()}}};
      ui.el=controls;
      return d;
    }};
  ui.E=E;
  ui.dialog=openDecision(E,request,async()=>{ui.refreshes++});
  return ui;
}

test("single proposal shows both amounts and escapes all ad text before any decision",async t=>{
  const ui=setup(t,item("semi",proposal),{respond:()=>({id:42,status:"done"})});
  assert.equal(ui.calls.length,0);
  assert.match(ui.html,/12,00.*→.*14,50.*на ден/);
  assert.match(ui.html,/Литература &lt;img&gt;/);
  assert.doesNotMatch(ui.html,/<script>|<img>|всички/);
  assert.match(ui.html,/01.12.2026 – 03.12.2026/);
  const post=ui.el.apply.onclick();
  await ui.el.apply.onclick();await ui.el.reject.onclick();await post;
  assert.deepEqual(ui.calls,[{url:"/api/ads/proposals/42/approve",method:"POST",body:{account,expectedMode:"semi"}}]);
  assert.equal(ui.refreshes,1);assert.equal(ui.dialog.open,false);assert.ok(!ui.toasts[0].bad);
});

test("cancel leaves the proposal alone, rejection targets one existing proposal",async t=>{
  const ui=setup(t,item("semi",proposal),{respond:()=>({id:42,status:"rejected"})});
  ui.el.close.onclick();
  await ui.el.apply.onclick();
  assert.equal(ui.calls.length,0);
  openDecision(ui.E,item("semi",proposal),async()=>{ui.refreshes++});
  await ui.el.reject.onclick();
  assert.deepEqual(ui.calls.map(c=>c.url),["/api/ads/proposals/42/reject"]);
  assert.ok(!ui.toasts[0].bad);assert.equal(ui.refreshes,1);
});

test("staff, automatic mode, foreign accounts, unsafe ids and unsupported kinds cannot act",async t=>{
  const ui=setup(t,item("semi",proposal),{env:{admin:false}});
  assert.equal(ui.dialog,undefined);
  ui.E.admin=true;
  const check=req=>assert.equal(openDecision(ui.E,req,()=>{}),undefined);
  for(const delta of [{id:"all"},{id:1.9},{kind:"activate"},{kind:"need_creatives"},{key:"budget:333"},
      {before:{}},{account_id:"act_333"}])check(item("semi",{...proposal,...delta}));
  check({...item("semi",proposal),account:"act_333"});
  check({...item("semi",proposal),stale:true});
  ui.selected.managed=false;
  check(item("semi",proposal));
  ui.selected.mode="auto";check(item("auto",pause));
  assert.equal(ui.calls.length,0);
});

test("no write after changing profile, tab, mode or permissions while dialog is open",async t=>{
  for(const key of ["profile","tab","mode","permissions"])await t.test(key,async t=>{
    const ui=setup(t,item("semi",proposal));
    if(key==="profile")ui.st.acc="act_222";
    if(key==="tab")ui.st.tab="avtopilot";
    if(key==="mode")ui.selected.mode="auto";
    if(key==="permissions")ui.E.admin=false;
    await ui.el.apply.onclick();
    assert.equal(ui.calls.length,0);assert.ok(ui.toasts[0].bad);
  });
});

test("manual action first compares the live suggestion and keeps server protections",async t=>{
  const ui=setup(t,item("manual",pause),{respond:(url,n)=>n===1?report(pause):{id:312}});
  assert.ok(ui.el.apply.disabled);
  await ui.el.apply.onclick();
  await wait();assert.equal(ui.el.apply.disabled,false);
  assert.deepEqual(ui.calls.map(c=>c.url),["/api/ads/report?account=act_111&days=3"]);
  await ui.el.apply.onclick();await ui.el.apply.onclick();
  assert.deepEqual(ui.calls[1],{url:"/api/ads/do",method:"POST",body:{
    account,kind:"pause",level:"ad",id,reason:pause.reason,suggested:true}});
  assert.equal(ui.calls.length,2);assert.equal(ui.refreshes,1);
});

test("stale, moved or changed manual budget suggestions cannot be submitted",async t=>{
  const budget={kind:"budget",name:"НВО",id,key:"budget:"+id,level:"campaign",from:15,to:18};
  for(const [key,delta] of Object.entries({stale:{stale:true},missing:{actions:[]},changed:{actions:[{...budget,to:19}]},
    renamed:{actions:[{...budget,name:"Друга"}]},profile:{account:{id:"act_222",synced_at:new Date().toISOString()}},
    old:{account:{id:account,synced_at:"2020-01-01"}},mode:{mode:"auto"},window:{from:"2026-11-30"}})){
    await t.test(key,async t=>{
      const ui=setup(t,item("manual",budget),{respond:()=>report(budget,delta)});
      await wait();assert.ok(ui.el.apply.disabled);assert.match(ui.el.note.textContent,/актуално/);
      await ui.el.apply.onclick();ui.el.close.onclick();
      assert.equal(ui.refreshes,1);assert.deepEqual(ui.calls.map(c=>c.method),["GET"]);
    });
  }
});

test("a delayed manual confirmation rechecks the budget and stops on a change",async t=>{
  const budget={kind:"budget",name:"НВО",id,key:"budget:"+id,level:"campaign",from:15,to:18};
  const ui=setup(t,item("manual",budget),{respond:(url,n)=>report(n===1?budget:{...budget,to:17})});
  await wait();assert.equal(ui.el.apply.disabled,false);
  const later=Date.now()+31000;
  t.mock.method(Date,"now",()=>later);
  await ui.el.apply.onclick();
  assert.deepEqual(ui.calls.map(c=>c.method),["GET","GET"]);
  assert.ok(ui.toasts[0].bad);assert.equal(ui.refreshes,1);
});

test("only an unchanged ready draft in the same profile can launch",async t=>{
  const launch={kind:"launch_draft",key:"launch:45",level:"ad",id,name:draft.name,draftId:45};
  const ui=setup(t,item("manual",launch),{respond:url=>url.includes("report")?report(launch):
    url.includes("?account=")?{drafts:[draft]}:{adId:"444"}});
  await wait();assert.equal(ui.el.apply.disabled,false);
  assert.match(ui.el.draft.innerHTML,/Погледни картата/);
  await ui.el.apply.onclick();
  assert.deepEqual(ui.calls.filter(c=>c.method==="POST"),[{method:"POST",url:"/api/ads/drafts/45/launch",body:{status:"ACTIVE"}}]);
  assert.equal(ui.refreshes,1);
});

test("reject a changed draft before approving a swap",async t=>{
  const swap={...proposal,key:"swap:"+id+":45",kind:"swap",level:"ad"};
  const ui=setup(t,item("semi",swap),{respond:(url,n)=>({drafts:[n===1?draft:{...draft,image_hash:"bbb"}]})});
  await wait();assert.equal(ui.el.apply.disabled,false);
  await ui.el.apply.onclick();
  assert.deepEqual(ui.calls.map(c=>c.method),["GET","GET"]);assert.equal(ui.refreshes,1);
  assert.ok(ui.toasts[0].bad);
});

test("failed posts refresh once without an automatic retry",async t=>{
  const ui=setup(t,item("semi",proposal),{respond:()=>({message:"Предложението е изтекло."}),status:409});
  await ui.el.apply.onclick();await ui.el.reject.onclick();
  assert.equal(ui.calls.length,1);assert.equal(ui.refreshes,1);
  assert.ok(ui.toasts[0].bad);assert.match(ui.toasts[0].msg,/изтекло/);
});
