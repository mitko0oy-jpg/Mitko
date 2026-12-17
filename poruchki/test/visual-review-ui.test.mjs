import test from "node:test";
import assert from "node:assert/strict";
import {visualMemory} from "../netlify/lib/visual-memory.mts";
globalThis.addEventListener=()=>{};
const {bindVisualMemory}=await import("../public/assets/visual-memory.js");

const account="act_123456",ad="123456789012345678";
const ready={account,ad,canAnalyze:true,review:null,cached:false};
const image={kind:"image",frames:1,at:"2026-12-10T10:00:00Z",scene:"Книга върху маса.",colors:["червено","бяло"],
  layout:"Централно",hook:"Заглавието",readability:"Едър шрифт",improvement:"Покажи и корицата."};
function panel(t,{admin=true,info={}}={}){
  const calls=[];
  t.mock.method(globalThis,"fetch",(url,options)=>new Promise(resolve=>calls.push({
    url,method:options.method,body:options.body&&JSON.parse(options.body),
    reply:(payload,status=200)=>resolve(new Response(JSON.stringify(payload),{status})),
  })));
  const memory=visualMemory([{id:ad,spend:12,name:"Тест",info:{image_hash:"h",body:"Текстът",...info},
    brief:{visual:"Сцена от задание",image_hash:"h"}}]);
  const E={admin,st:{acc:account}};
  const fields=Object.fromEntries(["market","type","search","rows","count","more","back"].map(id=>["#vm-"+id,{value:""}]));
  fields["#vm-type"].value="any";
  const rows=fields["#vm-rows"];
  let entry;
  rows.querySelectorAll=()=>{
    const buttons={"[data-vm-run]":{},"[data-vm-check]":{}};
    const slot={innerHTML:"",setAttribute(k,v){this[k]=v},set textContent(text){this.innerHTML=text},
      querySelector(s){return this.innerHTML.includes(s.slice(1,-1))?buttons[s]:null}};
    entry={slot,dataset:{vmId:ad},open:false,querySelectorAll:()=>[],
      querySelector:s=>s==="[data-vm-result]"&&rows.innerHTML.includes("data-vm-result")?slot:null};
    return [entry];
  };
  const root={querySelector:s=>fields[s],contains:box=>entry.slot===box};
  const doc=globalThis.document;
  globalThis.document={getElementById:id=>id==="vm-panel"?root:null};
  t.after(()=>{globalThis.document=doc});
  bindVisualMemory(memory,E);
  return {calls,rows,E,get slot(){return entry.slot},open(){entry.open=true;return entry.ontoggle?.()},
    redraw(){fields["#vm-search"].oninput()}};
}

test("opening an ad only reads the cache, an explicit admin click analyzes that ad once",async t=>{
  const ui=panel(t);
  const {rows,calls,slot}=ui;
  assert.equal(calls.length,0);
  assert.match(rows.innerHTML,/AI анализ на изображението[\s\S]*По рекламния текст[\s\S]*Текстът[\s\S]*По задание за банера[\s\S]*Сцена от задание/);
  const check=ui.open();
  assert.equal(calls[0].method,"GET");
  assert.equal(calls[0].url,"/api/visual-review?account="+account+"&ad="+ad);
  calls[0].reply(ready);await check;
  assert.match(slot.innerHTML,/Claude.*таксува/);
  const run=slot.querySelector("[data-vm-run]").onclick;
  const post=run();await run();
  assert.equal(slot["aria-busy"],"true");
  assert.deepEqual(calls.map(x=>x.method),["GET","POST"]);
  assert.equal(calls[1].url,"/api/visual-review");
  assert.deepEqual(calls[1].body,{account,ad});
  calls[1].reply({...ready,review:{...image,scene:"<svg>Книга https://cdn.example/SECRET",colors:["<script>","червено"],
    hook:"Заглавието access_token=PRIVATE",improvement:"<img> sk-sensitive"}});await post;
  assert.equal(slot["aria-busy"],"false");
  assert.match(slot.innerHTML,/Изображение от Meta/);
  assert.match(slot.innerHTML,/&lt;svg&gt;Книга/);
  assert.match(slot.innerHTML,/&lt;script&gt;, червено/);
  assert.match(slot.innerHTML,/Идея за тест.*&lt;img&gt;/);
  assert.doesNotMatch(slot.innerHTML,/<svg|<script|<img|SECRET|PRIVATE|sensitive|https|data-vm-run/);
  await run();assert.equal(calls.length,2);
});

test("staff see cached video evidence with its source and limits, without a new AI action",async t=>{
  const ui=panel(t,{admin:false,info:{video:true}});
  const check=ui.open();
  ui.calls[0].reply({...ready,cached:true,review:{...image,kind:"frames",frames:3}});await check;
  assert.match(ui.slot.innerHTML,/3 кадъра от първите 3 секунди · без звук/);
  for(const key of ["scene","layout","hook","readability","improvement"])assert.ok(ui.slot.innerHTML.includes(image[key]));
  assert.doesNotMatch(ui.slot.innerHTML,/data-vm-run/);
  const reload=ui.open();
  ui.calls[1].reply(ready);await reload;
  assert.match(ui.slot.innerHTML,/Само собственикът/);
  assert.doesNotMatch(ui.slot.innerHTML,/data-vm-run/);
  assert.deepEqual(ui.calls.map(x=>x.method),["GET","GET"]);
});

test("mixed creatives have no review control or requests",async t=>{
  const ui=panel(t,{info:{variants:2,video:true}});
  await ui.open();
  assert.doesNotMatch(ui.rows.innerHTML,/data-vm-result|data-vm-run/);
  assert.equal(ui.calls.length,0);
});

test("an unavailable source explains the reason without offering an AI action",async t=>{
  const ui=panel(t);
  const check=ui.open();
  ui.calls[0].reply({...ready,canAnalyze:false,reason:"Налично е само умалено изображение."});await check;
  assert.match(ui.slot.innerHTML,/само умалено изображение/);
  assert.doesNotMatch(ui.slot.innerHTML,/data-vm-run/);
});

test("after a failed POST the retry checks for an existing result without another charge",async t=>{
  const ui=panel(t,{info:{video:true}});
  const check=ui.open();
  ui.calls[0].reply(ready);await check;
  assert.match(ui.slot.innerHTML,/три кадъра от първите 3 секунди на видеото, без звук/);
  const post=ui.slot.querySelector("[data-vm-run]").onclick();
  ui.calls[1].reply({message:"Няма видео. https://cdn.example/PRIVATE"},502);await post;
  assert.match(ui.slot.innerHTML,/Няма видео/);
  assert.doesNotMatch(ui.slot.innerHTML,/PRIVATE|https|data-vm-run/);
  const retry=ui.slot.querySelector("[data-vm-check]").onclick();
  ui.calls[2].reply({...ready,review:{...image,kind:"frames",frames:3}});await retry;
  assert.deepEqual(ui.calls.map(x=>x.method),["GET","POST","GET"]);
  assert.match(ui.slot.innerHTML,/Книга върху маса/);
});

test("a refreshed card rejoins its pending analysis, without updating the detached card",async t=>{
  const ui=panel(t);
  const check=ui.open();
  ui.calls[0].reply(ready);await check;
  const original=ui.slot;
  const post=original.querySelector("[data-vm-run]").onclick();
  ui.redraw();const joined=ui.open();
  ui.calls[1].reply({...ready,review:image});await Promise.all([post,joined]);
  assert.deepEqual(ui.calls.map(x=>x.method),["GET","POST"]);
  assert.match(ui.slot.innerHTML,/Книга върху маса/);
  assert.doesNotMatch(original.innerHTML,/Книга върху маса/);
});

test("responses for another ad, another media type or a previous account cannot populate a card",async t=>{
  const ui=panel(t);
  const first=ui.open();
  ui.calls[0].reply({...ready,ad:"111111",review:image});await first;
  assert.doesNotMatch(ui.slot.innerHTML,/Книга върху маса|data-vm-run/);
  const second=ui.open();
  ui.calls[1].reply({...ready,review:{...image,kind:"frames",frames:3}});await second;
  assert.doesNotMatch(ui.slot.innerHTML,/Книга върху маса|data-vm-run/);
  const third=ui.open();
  ui.E.st.acc="act_789";
  ui.calls[2].reply({...ready,review:image});await third;
  assert.doesNotMatch(ui.slot.innerHTML,/Книга върху маса|data-vm-run/);
});
