import {test} from "node:test";
import assert from "node:assert/strict";
globalThis.addEventListener=()=>{};
const {marketBudgetPanel,bindMarketBudgets}=await import("../public/assets/market-budgets.js");
const first={id:"act_100",name:"Книги",configured:40,cap:50,active:35,dormant:3,unknown:2,fixed:5,
  recentSpend:87.45,issues:[],boxes:[{name:"Тест",level:"adset",state:"dormant",reason:"Няма реклами",daily:3,recentSpend:0,market:"България"},
    {name:"Комплекти",level:"campaign",state:"active",reason:"Има реклама",daily:35,recentSpend:84.12,market:"България"}]};
const second={...first,id:"act_200",name:"Друг магазин",boxes:[]};
const row={accountName:"Книги",code:"BG",label:"България",confirmed:true,daily:20,proposed:22,delta:2,locks:[],
  orders:30,taken:26,returned:3,open:1,cpa:4.7,margin:50,spend:141,reason:"Под целта."};
const sample=(data={})=>({from:"2026-11-19",to:"2026-12-09",recentFrom:"2026-12-14",recentTo:"2026-12-16",peers:[second],
  current:40,proposed:40,transfer:2,issues:[],accounts:[first],
  rows:[row,{...row,code:"SK",label:"Словакия",daily:15,proposed:13,delta:-2,margin:-24,open:0,returned:4,reason:"Над целта."}],...data});
function ui(t){
  const calls=[];
  t.mock.method(globalThis,"fetch",(url,options)=>new Promise(resolve=>{
    calls.push({url,method:options.method,reply:(data,status=200)=>resolve(new Response(JSON.stringify(data),{status}))});
  }));
  const elements=Object.fromEntries(["peer","results","status","refresh"].map(k=>["#mb-"+k,{value:"",setAttribute(k,v){this[k]=v}}]));
  const panel={querySelector:s=>elements[s]};
  const root={querySelector:s=>s==="#pd-budgets"?panel:null};
  const E={st:{acc:first.id}};
  return {E,calls,load:bindMarketBudgets(root,E),root,peer:elements["#mb-peer"],results:elements["#mb-results"],
    status:elements["#mb-status"],refresh:elements["#mb-refresh"]};
}
test("a lazy read shows assigned budgets, availability, actual spend, two different windows and the simulated move",async t=>{
  const u=ui(t);
  assert.equal(u.calls.length,0);
  const p=u.load();u.load();
  assert.equal(u.calls.length,1);
  assert.equal(u.calls[0].method,"GET");
  assert.equal(u.calls[0].url,"/api/market-budgets?account=act_100");
  assert.equal(u.results["aria-busy"],"true");
  u.calls[0].reply(sample());await p;
  const html=u.results.innerHTML;
  for(const field of ["Зададени на ден","С активни реклами","Без активни реклами","Неясен статус","87,45","Дневен таван",
    "14.12","16.12","19.11","9.12","21 пълни дни","7 пълни дни","3 пълни дни","Тест","Комплекти","Рекламна група","За преместване",
    "България","Словакия","Насочване в Meta","+2,00","-2,00","Под целта","Принос след реклама","Чакащи","4,70"])
    assert.ok(html.includes(field),field);
  assert.doesNotMatch(html+marketBudgetPanel(),/<form|data-approve|data-panel|data-control|печалба/i);
  assert.equal(u.results["aria-busy"],"false");
  assert.equal(u.peer.disabled,false);
  await u.load();assert.equal(u.calls.length,1);
});
test("peer changes and manual refresh discard earlier answers and escape selector values",async t=>{
  const u=ui(t),firstLoad=u.load();
  const next={id:'act_5&peer=<img>',name:"<svg>"};
  u.calls[0].reply(sample({peers:[second,next]}));await firstLoad;
  assert.doesNotMatch(u.peer.innerHTML,/<img|<svg/);
  u.peer.value=next.id;
  const slow=u.peer.onchange();
  assert.match(u.calls[1].url,/peer=act_5%26peer%3D%3Cimg%3E$/);
  u.peer.value=second.id;
  const fast=u.peer.onchange();
  assert.equal(u.results.innerHTML,"");
  u.calls[2].reply(sample({accounts:[first,second]}));await fast;
  u.calls[1].reply({message:"Стара грешка"},500);await slow;
  assert.match(u.results.innerHTML,/Друг магазин/);
  assert.doesNotMatch(u.status.textContent,/Стара грешка/);
  const reloading=u.refresh.onclick();
  assert.match(u.calls[3].url,/account=act_100&peer=act_200$/);
  u.calls[3].reply(sample({accounts:[first,second]}));await reloading;
  assert.equal(u.calls.every(x=>x.method==="GET"),true);
});
test("account switches, wrong account responses and detached panels cannot expose a previous report",async t=>{
  const u=ui(t),p=u.load();
  u.E.st.acc=second.id;
  const secondRequest=u.load();
  assert.equal(u.calls[1].url,"/api/market-budgets?account=act_200");
  u.calls[0].reply(sample());await p;
  assert.equal(u.results.innerHTML,"");
  assert.equal(u.refresh.disabled,true);
  u.calls[1].reply(sample());await secondRequest;
  assert.match(u.status.textContent,/не се зареди/);
  assert.equal(u.results.innerHTML,"");
  const third=u.refresh.onclick();u.root.querySelector=()=>null;
  u.calls[2].reply(sample({accounts:[second]}));await third;
  assert.equal(u.results.innerHTML,"");
});
test("a failure is retriable and stale or missing figures never appear as an increase",async t=>{
  const u=ui(t),p=u.load();
  u.calls[0].reply({message:"Моля, изчакай."},503);await p;
  assert.equal(u.refresh.disabled,false);
  assert.match(u.refresh.textContent,/Опитай отново/);
  const retry=u.refresh.onclick();
  u.calls[1].reply(sample({stale:true,accounts:[{...first,recentSpend:null,cap:30}]}));await retry;
  assert.match(u.results.innerHTML,/Над тавана с 10,00/);
  assert.match(u.results.innerHTML,/остарели/);
  assert.doesNotMatch(u.results.innerHTML,/За преместване|\+2,00|4,70|87,45/);
});
test("country, campaign, lock, peer names and reasons are rendered only as text",async t=>{
  const u=ui(t),p=u.load();
  const raw='<img src=x onerror="1">';
  u.calls[0].reply(sample({issues:[raw],from:"invalid",accounts:[{...first,name:raw,issues:[raw],
    boxes:[{name:raw,state:"__proto__",market:raw,reason:raw}]}],
    rows:[{...row,confirmed:false,label:raw,accountName:raw,reason:raw,delta:0,locks:[raw],cpa:null,margin:null}]}));
  await p;
  const html=u.results.innerHTML;
  assert.doesNotMatch(html,/NaN|undefined|<img|<script|__proto__|Invalid Date/);
  assert.ok(html.match(/&lt;img/g).length>=8);
  assert.match(html,/Ориентировъчен пазар/);
  assert.match(html,/Без преразпределение/);
});
