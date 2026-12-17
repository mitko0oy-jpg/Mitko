import {test} from "node:test";
import assert from "node:assert/strict";

globalThis.addEventListener=()=>{};
const {strategyPanel}=await import("../public/assets/strategy-panel.js");

const period={from:"2026-12-04",to:"2026-12-17",periodHours:72,
  previous:{from:"2026-12-11",to:"2026-12-13"},current:{from:"2026-12-14",to:"2026-12-16"},timezone:"Europe/Sofia"};
const budget={daily:80,cap:100,room:20,targetOrders:10,exactDaily:5.5,cpa:9.33,reason:"Липсва себестойност.",eligible:false};
const metrics={days:3,spend:60,impressions:3000,clicks:60,ctr:2,cpc:1,meta:6,cpa:10};
const trend={signal:"fatigue",reason:"Провери креатива.",previous:metrics,
  current:{...metrics,clicks:45,ctr:1.5,meta:4,cpa:15},change:{ctr:-25,cpa:50,spend:0}};
const one={id:"800",name:"Кратък урок",group:"НВО",code:"fatigue",why:"По-малко кликове.",action:"Смени кадъра.",spend:320,exact:15,trend,
  test:{control:"Версия А",variable:"Първи кадър",metric:"Цена за покупка"}};
const panel=(items,patch={},controls={})=>strategyPanel({controls,reviewPlan:{...period,budget,items,...patch}});
test("priorities are sorted, recommendations are read-only and timescales stay separate",()=>{
  const items=[one,{...one,name:"Друг урок",code:"tracking",trend:null,test:null,action:"Свери номера."}];
  const html=panel(items);
  assert.equal(items[0].name,"Кратък урок");
  assert.ok(html.indexOf("Друг урок")<html.indexOf("Кратък урок"));
  for (const word of ["72 часа","За проверка · 2","14 дни","3 пълни дни","Europe/Sofia","Покупки в Meta","Цена за покупка в Meta","-25%","+50%","Версия А","Първи кадър","Без увеличение","Липсва себестойност.","5,5","9,33","€"])assert.ok(html.includes(word),word);
  assert.equal((html.match(/<button/g)||[]).length,1);
  assert.match(html,/data-panel="audit"/);
  assert.doesNotMatch(html,/data-approve|data-decline|data-control|<form/);
});
test("protected, learning, blocked and incomplete signals do not suggest tests or fabricated prices",()=>{
  const items=["protected","learning","wait","tracking","landing","returns"].map(code=>({...one,code,trend:{...trend,signal:"insufficient",reason:"Нужни са още данни."}}));
  const html=panel(items,{budget:{...budget,exactDaily:null,cpa:null}});
  assert.doesNotMatch(html,/Тест с една промяна|Цена на свързана поръчка|Точно свързани на ден|\+50%|<table/);
  assert.match(html,/Нужни са още данни/);
  assert.match(html,/Защитена · 1/);
  assert.match(html,/В обучение · 1/);
  assert.equal((html.match(/<details class="sp-row"/g)||[]).length,6);
});
test("unavailable, stale, and invalid input degrade safely",()=>{
  assert.match(strategyPanel({reviewPlan:null}),/не е налична/);
  assert.match(panel([]),/Няма реклами за анализ/);
  const html=panel([one],{from:"broken",budget:{...budget,eligible:true}},{stale:true});
  assert.match(html,/Данните са остарели/);
  assert.doesNotMatch(html,/Смени кадъра|Тест с една промяна|<table|9,33|NaN|undefined|Invalid Date/);
  const noBase=panel([{...one,trend:{...trend,previous:{...metrics,cpa:null}}}]);
  assert.doesNotMatch(noBase,/\+50%/);
});
test("names, reasons, warning, timezone, test copy and unexpected status are safe",()=>{
  const raw='<img src=x onerror="alert(1)">';
  const html=panel([{...one,name:raw,group:raw,action:raw,why:raw,test:{control:raw,variable:raw,metric:raw},trend:{...trend,reason:raw}},
    {...one,code:"__proto__"}],{timezone:raw,warning:raw,budget:{...budget,reason:raw}});
  assert.doesNotMatch(html,/<img|<script|__proto__/);
  assert.ok((html.match(/&lt;img/g)||[]).length>=10);
  assert.match(html,/Изчакване/);
});
