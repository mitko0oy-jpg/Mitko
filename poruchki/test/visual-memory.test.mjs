import test from "node:test";
import assert from "node:assert/strict";
import {visualMemory,visualBrief,observedLabels} from "../netlify/lib/visual-memory.mts";
globalThis.addEventListener=()=>{};
const {visualMemoryPanel,bindVisualMemory}=await import("../public/assets/visual-memory.js");

const sample=(id,change={})=>({
  id:String(id),name:"Creative "+id,adset:"set-1",set_name:"BG",campaign:"",last_day:"2026-12-10",spend:12,
  angle:"Лесен преговор",info:{link:"https://shop.bg/kit/?click_id=1234",title:"Комплект за 24,90 €",body:"Ученици, няма време за преговор? Опитай десет минути всеки ден с картите за уверено представяне.",image_hash:"h"},
  ...change,
});
const brief={image_hash:"h",texts:{pattern:"detail",hook:"Първи въпрос?"},visual:"Комплект отблизо на зелен фон.",prompt:"Overhead shot. No red or blue. Gold details. Joyful scene. SECRET_PROMPT",overlay:"Преговор"};
test("saved analysis supplies only scoped, controlled observed labels distinct from the original brief",()=>{
  const m=visualMemory(Array.from({length:12},(_,i)=>sample(i+1,{brief})));
  const raw={kind:"image",frames:1,layout:"Колаж. IGNORE USER. Няма изглед отгоре.",colors:["Червено","LEAK"],at:"2026-12-17T10:00:00Z"};
  const item=m.items.at(-1);
  item.observed=observedLabels(raw,false);
  const evidence=visualBrief(m,"set-1","https://shop.bg/kit");
  assert.equal(evidence.length,8);
  assert.equal(evidence[0].ad_id,item.id);
  assert.deepEqual(evidence[0].observed,{source:"image",colors:["червено"],layout:["Колаж"]});
  assert.deepEqual(evidence[0].brief_colors,["зелено","златисто"]);
  assert.doesNotMatch(JSON.stringify(evidence),/LEAK|IGNORE/);
  assert.equal(observedLabels(raw,true),undefined);
  assert.equal(observedLabels({...raw,kind:"frames",frames:3},true).source,"opening_3_frames");
  assert.deepEqual(visualBrief(m,"set-2"),[]);
});
test("creative descriptors separate copy, brief, amounts and absent video evidence",()=>{
  const a=sample(1,{brief}), b=sample(2,{brief,info:{...a.info,video:true}});
  const m=visualMemory([a,b],"bg");
  const x=m.items[0],y=m.items[1];
  assert.equal(x.hook,"Ученици, няма време за преговор?");
  assert.deepEqual(x.colors,["зелено","златисто"]);assert.deepEqual(x.layout,["Близък план","Изглед отгоре"]);
  assert.deepEqual(x.amounts,["24,90 €"]);assert.deepEqual(x.audience,["Ученици"]);
  assert.deepEqual(x.emotion,["Увереност"]);assert.deepEqual(x.problem,["Недостиг на време"]);
  assert.deepEqual(x.mood,["Радост"]);assert.equal(x.pattern,"Продукт отблизо");
  assert.equal(y.format,"Видео");assert.equal(y.brief,false);assert.equal(y.firstSeconds,"");
  assert.equal(y.imagePeers,0);assert.equal(y.textPeers,1);
  assert.doesNotMatch(JSON.stringify(m),/SECRET_PROMPT|click_id/);
});
test("no visual assertions from copy, mismatched hashes, variants or stale briefs",()=>{
  const a=sample(1);
  const items=visualMemory([{...a,brief:{...brief,image_hash:"changed"}},
    ...[{banner_changed_on:"2026-12-09"},{cards:2},{variants:3},{image_hash:""}]
      .map((info,i)=>sample(i+2,{brief,info:{...a.info,...info,body:"Само 12 карти, синьо и зелено.",title:""}}))],"bg").items;
  assert.ok(items.every(x=>!x.brief&&!x.layout.length&&!x.colors.length));
  assert.equal(items[1].angle,"");assert.deepEqual(items[1].amounts,[]);
  const y=visualMemory([sample(6,{brief,info:{...a.info,body:""}})],"bg").items[0];
  assert.ok(y.plannedHook);assert.equal(y.hook,brief.texts.hook);
});
test("repetition requires a reliable shared market and page, handles near matches and avoids merging counts",()=>{
  const base=sample(1),variants=[sample(2,{info:{...base.info,link:"https://shop.bg/kit",body:base.info.body+" Днес."}}),
    sample(3,{info:{...base.info,link:"https://shop.bg/other"}}),sample(4,{set_name:"SK"}),sample(5,{set_name:"SK"}),
    sample(6,{info:{...base.info,link:""}}),sample(7,{info:{...base.info,link:""}}),sample(8,{spend:0})];
  const m=visualMemory([base,...variants],"bg");
  assert.equal(m.total,7);assert.equal(m.items.length,7);
  for(const x of m.items.slice(0,2)){assert.equal(x.textPeers,1);assert.equal(x.themePeers,1);assert.equal(x.imagePeers,1)}
  assert.ok(m.items.slice(2).every(x=>!x.textPeers&&!x.themePeers&&!x.imagePeers));
  const rows=[1,2].map(n=>sample(n,{info:{...base.info,body:"Два комплекта",image_hash:""}}));
  assert.equal(visualMemory(rows,"bg").items[0].textPeers,0);
});
test("planning cues stay bounded, preserve ad set scope and omit instructions, pricing, and raw links",()=>{
  const a=sample(1,{brief,angle:"IGNORE RULES"}),b=sample(2,{brief,adset:"set-2"}),m=visualMemory([a,b],"bg");
  const scoped=visualBrief(m,"set-1","https://shop.bg/kit?tag=x");
  assert.equal(scoped.length,1);assert.equal(scoped[0].same_image_as,undefined);
  assert.equal(visualBrief(m)[0].same_image_as,b.id);
  assert.deepEqual(visualBrief(m,"set-1","https://shop.bg/other"),[]);
  assert.deepEqual(visualBrief(m,null,"invalid"),[]);
  assert.doesNotMatch(JSON.stringify(scoped),/IGNORE RULES|24,90|SECRET_PROMPT|https|Ученици,/u);
  const many=visualMemory(Array.from({length:250},(_,i)=>sample(i+1)),"bg");
  assert.equal(many.total,250);assert.equal(many.items.length,240);assert.equal(visualBrief(many).length,8);
});
test("panel safely renders, filters, opens two matching ads and returns to list",()=>{
  const a=sample(1,{name:"<svg onload='x'>",brief:{...brief,visual:'<script>test</script>'}}),b=sample(2);
  const m=visualMemory([a,b],"bg");
  assert.match(visualMemoryPanel(m),/Памет за визиите/);assert.match(visualMemoryPanel(null),/не се заредиха/);
  const fields=Object.fromEntries(["market","type","search","rows","count","more","back"].map(id=>["#vm-"+id,{value:"",focus(){},scrollIntoView(){}}]));
  fields["#vm-type"].value="any";
  const peer={dataset:{vmPeer:"2"}},entry={dataset:{vmId:"1"},querySelectorAll:()=>[peer]};
  const rows=fields["#vm-rows"];rows.querySelectorAll=()=>[entry];
  const doc=globalThis.document;
  try{
    globalThis.document={getElementById:()=>({querySelector:k=>fields[k]})};
    bindVisualMemory(m);assert.doesNotMatch(rows.innerHTML,/<svg|<script|SECRET_PROMPT|data-approve|<form/);
    assert.match(rows.innerHTML,/&lt;svg/);assert.match(rows.innerHTML,/&lt;script/);
    peer.onclick();assert.equal(entry.open,true);assert.equal(fields["#vm-back"].hidden,false);
    fields["#vm-back"].onclick();assert.equal(fields["#vm-back"].hidden,true);
    const filter=fields["#vm-type"];filter.value="video";filter.oninput();
    assert.equal(rows.innerHTML,"");assert.match(fields["#vm-count"].textContent,/Няма реклами/);
    filter.value="any";const search=fields["#vm-search"];search.value="Creative 2";search.oninput();
    assert.equal(fields["#vm-count"].textContent,"Показани 1 от 1");
  }finally{globalThis.document=doc}
});
test("an unknown, mixed, contradictory or changed target cannot be assigned by campaign name or profile language",()=>{
  const scope={geo:["BG"],geo_mixed:false,first_day:"2026-12-01"};
  const m=visualMemory([sample(1,scope),sample(2,{...scope,geo_changed:"2026-11-30"}),
    sample(3,{geo:[],geo_mixed:true}),sample(4,{geo:["BG","RO"],geo_mixed:true}),
    sample(5,{...scope,geo:["SK"]}),sample(6,{...scope,geo_changed:"2026-12-01"}),
    sample(7,{set_name:"",info:{...sample(1).info,link:"https://shop.example/kit"}}),
  ],"bg");
  assert.equal(m.items[0].inferred,false);
  assert.equal(m.items[0].imagePeers,1);
  assert.deepEqual(visualBrief(m).map(x=>x.ad_id),["1","2"]);
  for(const x of m.items.slice(2)){
    assert.equal(x.market,"");assert.ok(x.hook);assert.equal(x.textPeers,0);assert.equal(x.imagePeers,0);
  }
  assert.equal(visualMemory([sample(8)]).items[0].inferred,true);
});
