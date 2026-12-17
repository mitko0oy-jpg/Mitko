import test from "node:test";
import assert from "node:assert/strict";
globalThis.addEventListener = () => {};
const {parseRoute,navMarkup,dashboard,directory,viewFocus,cancelFocus} = await import("../public/assets/focus-dashboard.js");
const account = "act_123";
const a = {id:account,name:"Профил",mode:"semi",managed:true};
const other = {id:"act_456",name:"<Втори>",mode:"semi",managed:true};
function env(admin=true) {
  return {st:{acc:account,tab:"tablo",ov:{accounts:[a,other]}},admin,money:n=>n+" €",acc:()=>a};
}
const proposal = {id:"1",object_id:"334",object_name:"<Бюджет>",reason:"A & B",kind:"budget",before:{eur:12},after:{eur:14}};
function data(extra={}) {
  return {account,mode:"semi",managed:true,from:"2026-12-13",to:"2026-12-15",days:3,
    syncedAt:"2026-12-16T08:13:00Z",review:{due:false,next:"2026-12-17T08:00:00Z"},
    totals:{spend:50,purchases:5,exact:3},ideas:{review:0,ready:0},
    proposals:[proposal],actions:[],issues:[],pendingByAccount:{[other.id]:1},...extra};
}
test("one home page for direct and legacy links with exactly four primary destinations",()=>{
  for (const hash of ["","#tablo","#avtopilot","#unknown","#constructor","#avtopilot/__proto__"]) {
    const route = parseRoute(hash,true);
    assert.equal(route.tab,"tablo");
    const {nav,trail} = navMarkup(route);
    assert.equal(trail,"");
    assert.equal(nav.match(/href=/g).length,4);
    assert.equal(nav.match(/aria-current/g).length,1);
    assert.match(nav,/href="#tablo" aria-current="page"/);
  }
  assert.equal(parseRoute("#avtopilot/gear",false).tab,"tablo");
  assert.equal(parseRoute("#avtopilot/gear",true).pilotPanel,"gear");
  assert.equal(parseRoute("#avtopilot/audit",false).pilotPanel,"audit");
});
test("every drill-down has a back link and is reachable from the directory",()=>{
  const paths = [...directory().matchAll(/href="#([^"]+)"/g)].map(x=>x[1]);
  assert.ok(paths.includes("avtopilot/budgets") && paths.includes("otchet") && paths.includes("avtopilot/strategy"));
  for (const path of paths) {
    const {trail,nav} = navMarkup(parseRoute("#"+path,true));
    assert.match(trail,/href="#(analizi|reklami|nastroiki)"/);
    assert.equal(nav.match(/aria-current/g).length,1);
    assert.doesNotMatch(trail,/undefined/);
  }
});
test("first view gives the budget effect, escaped reason and active account only",()=>{
  const html = dashboard(data(),env());
  assert.match(html,/12 € → 14 €/);
  assert.match(html,/A &amp; B/);
  assert.match(html,/&lt;Бюджет&gt;/);
  assert.match(html,/data-review="0"/);
  assert.match(html,/data-profile="act_456"/);
  assert.doesNotMatch(html,/<Втори>|data-profile="act_123"|Одобри всички/);
  assert.match(html,/10 €/);
  assert.match(html,/13.12 – 15.12/);
});
test("a stale source never exposes approval, creation or prep controls for a proposal",()=>{
  for (const shopsPending of [0,1]) {
    const html = dashboard(data({stale:true,shopsPending,partial:true,issues:[{name:"Тест",why:"Недостиг"}]}),env());
    assert.doesNotMatch(html,/data-review|data-check|data-issue|12 € → 14 €/);
    if (shopsPending) {
      assert.match(html,/Изчакваме данни от магазините/);
      assert.doesNotMatch(html,/data-sync/);
    } else assert.match(html,/data-sync/);
  }
});
test("manual only lists direct actions, auto and staff cannot decide or generate proposals",()=>{
  const actions=[{kind:"pause",name:"Вариант",reason:"Няма покупки"}];
  const manual = dashboard(data({actions,mode:"manual"}),env());
  assert.match(manual,/Спиране на реклама/);
  assert.match(manual,/data-review/);
  assert.doesNotMatch(manual,/data-check|12 € → 14 €/);
  for (const html of [dashboard(data({actions,mode:"auto"}),env()),dashboard(data(),env(false))])
    assert.doesNotMatch(html,/data-review|data-check|data-sync/);
  assert.doesNotMatch(dashboard(data(),env(false)),/href="#nova"/);
});
test("no division by zero, no fabricated exact order count, and grouped attention",()=>{
  const html = dashboard(data({proposals:[],totals:{spend:15,purchases:0,exact:null},ideas:{review:1,ready:0},
    issues:[{code:"tracking",name:"Реклама",why:"Провери връзката",count:5}]}),env());
  assert.doesNotMatch(html,/Infinity|NaN|undefined|data-review/);
  assert.match(html,/5 реклами/);
  assert.match(html,/data-issue="0"/);
  assert.match(html,/Нови идеи за преглед/);
  assert.match(html,/Няма промени за одобрение/);
  assert.match(html,/точен номер на реклама<\/dt><dd>—/);
});
test("no bulk approval and overflow is available on demand",()=>{
  const html=dashboard(data({proposals:Array(7).fill(proposal)}),env());
  assert.equal(html.split("<details")[0].match(/data-review/g).length,3);
  assert.equal(html.match(/data-review/g).length,7);
  assert.match(html,/Виж още 4/);
  assert.doesNotMatch(html,/appAll|rejAll/);
});
function mockView(t) {
  const calls = [];
  const root={innerHTML:"",querySelectorAll:()=>[],querySelector:()=>null};
  globalThis.document={getElementById:()=>root,querySelector:()=>null};
  t.after(()=>{cancelFocus();delete globalThis.document});
  t.mock.method(globalThis,"fetch",(url,options)=>new Promise(resolve=>calls.push({
    url,method:options.method,reply:d=>resolve(new Response(JSON.stringify(d))),
  })));
  return {root,calls};
}
test("home only GETs one compact result, never starts a sync or requests an AI report", async t=>{
  const {root,calls}=mockView(t), E=env();
  const promise=viewFocus(E);
  assert.deepEqual(calls.map(c=>[c.method,c.url]),[["GET","/api/manager-inbox?account=act_123"]]);
  calls[0].reply(data());
  await promise;
  assert.match(root.innerHTML,/За одобрение/);
  assert.equal(calls.length,1);
});
test("a late account response cannot replace the open analysis directory", async t=>{
  const {root,calls}=mockView(t), E=env();
  const promise=viewFocus(E);
  cancelFocus();
  E.st.tab="analizi";
  viewFocus(E);
  calls[0].reply(data());
  await promise;
  assert.equal(root.innerHTML,directory());
  assert.equal(calls.length,1);
});
test("both settings and analysis directory render without live analysis requests", t=>{
  const {root,calls}=mockView(t), E=env(false);
  E.st.tab="nastroiki";
  viewFocus(E);
  assert.match(root.innerHTML,/data-mode="semi" aria-pressed="true" disabled/);
  assert.doesNotMatch(root.innerHTML,/gear|vruzka/);
  E.st.tab="analizi";
  viewFocus(E);
  assert.equal(calls.length,0);
});
