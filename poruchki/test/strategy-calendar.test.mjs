import {test} from "node:test";
import assert from "node:assert/strict";
import {strategyDates} from "../netlify/lib/strategy-dates.mts";
globalThis.addEventListener=()=>{};
const {calendarPanel,calendarTask,bindCalendar}=await import("../public/assets/strategy-calendar.js");
const {deskHeader}=await import("../public/assets/pilot-desk.js");
const g={hoursFrom:8,hoursTo:21,checkEveryHours:72,targetCpa:10,dailyCap:70};
const review={next:"2026-12-19T07:15:00Z",due:false};
const now=Date.parse("2026-12-17T10:15:00Z");
const items=[
  {id:"1",name:'Kit <img src=x>',code:"tracking",action:"Провери номера.",exact:0,spend:207.1},
  {id:"2",name:"Film",code:"fatigue",action:"Подготви резервен вариант.",test:{variable:"Само началото"}},
  {id:"3",name:"Locked",code:"protected",action:"Запази рекламата."},
];
function state(){
  return {reviewPlan:{items:structuredClone(items),periodHours:72,budget:{daily:50,cap:70,reason:"Изчакай."}},
    reviewDates:strategyDates(g,review,now),controls:{goals:g,review,ready:true,stale:false,pending:[]},
    mode:"semi",knowledge:{entryAds:[]},ideas:[],today:{made:0,perDay:4}};
}
test("a 30-day calendar appears in Autopilot, showing local time and never approval or launch controls",()=>{
  const ov=state();
  const header=deskHeader(ov,{admin:false,acc:()=>({name:"shop",managed:true,goals:g})});
  assert.match(header,/id="pd-calendar"/);assert.match(header,/data-panel="calendar"/);
  const html=calendarPanel(ov);
  assert.equal((html.match(/data-sc-day="/g)||[]).length,30);
  assert.equal((html.match(/class="sc-review"/g)||[]).length,10);
  assert.match(html,/09:15/);assert.match(html,/2026 .*2027/);
  assert.match(html,/Kit &lt;img/);assert.doesNotMatch(html,/<img|data-approve|data-decline|data-control|<form|undefined|NaN/);
  assert.equal(calendarTask(ov,0).link,"audit");
  assert.equal(calendarTask(ov,5).subject,"Film");
  assert.equal(calendarTask(ov,29).title,"Равносметка за 30 дни");
  for(let i=0;i<30;i++)assert.notEqual(calendarTask(ov,i).subject,"Locked");
});
test("manual and stale states avoid misleading claims or unsafe changes",()=>{
  const ov=state();ov.controls.review=null;ov.reviewDates=strategyDates(g,null,now);
  assert.match(calendarPanel(ov),/изключен/);
  assert.doesNotMatch(calendarPanel(ov),/class="sc-review"|Следващ преглед/);
  ov.controls.stale=true;
  assert.equal(calendarTask(ov,5).link,"audit");
  assert.doesNotMatch(calendarPanel(ov),/Kit|резервен вариант/);
  assert.match(calendarPanel({}),/не се зареди/);
  ov.reviewPlan.items=[];ov.controls.stale=false;
  assert.match(calendarPanel(ov),/Няма активни реклами/);
});
test("jump to next projected review, keyboard navigation and a new destination work without reloading",()=>{
  const ov=state(),attrs=new Map();
  const cells=Array.from({length:30},(_,i)=>({setAttribute:(k,v)=>attrs.set(i,v),focus(){}}));
  const jumps=[{dataset:{scGo:"0"}},{dataset:{scGo:"2"}}], details={}, link={dataset:{}};
  const panel={querySelector:s=>s==="#sc-link"?link:details,querySelectorAll:s=>s==="[data-sc-go]"?jumps:cells};
  bindCalendar(ov,{querySelector:()=>panel});
  jumps[1].onclick();assert.equal(attrs.get(2),"true");assert.match(details.innerHTML,/09:15/);
  cells[5].onclick();assert.equal(link.dataset.panel,"strategy");assert.match(details.innerHTML,/Само началото/);
  cells[5].onkeydown({key:"ArrowRight",preventDefault(){}});assert.equal(link.dataset.panel,"book");
  jumps[0].onclick();assert.equal(link.dataset.panel,"audit");assert.equal(attrs.get(0),"true");
  assert.equal([...attrs.values()].filter(x=>x==="true").length,1);
});
