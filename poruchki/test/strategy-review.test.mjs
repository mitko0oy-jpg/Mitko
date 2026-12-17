import {test} from "node:test";
import assert from "node:assert/strict";
import {buildReview,reviewBrief} from "../netlify/lib/strategy-review.mts";

const row={orders:36,taken:28,returned:5,partial:false,estimated:0,unknown:0,cpa:6,forecast:35,stress:17,target:7};
const ad={id:"100",name:"Control",ageH:180,offerKey:"BG · shop.test/kit",on:true,spend:216,purchases:35,entry:{tag:"od_ad"}};
const good={id:"100",signal:"stable",reason:"ok",change:{ctr:-1,cpa:5},previous:{clicks:100,spend:100,meta:10},current:{clicks:102,spend:100,meta:11}};
const fatigue={...good,signal:"fatigue",reason:"Check two numbers",change:{ctr:-32,cpa:40}};
const trend={previous:{from:"2026-12-11",to:"2026-12-13"},current:{from:"2026-12-14",to:"2026-12-16"},timezone:"Europe/Sofia",fresh:true,aligned:true,reason:"",rows:[good]};
function fixture(){
  return {from:"2026-12-04",to:"2026-12-17",days:14,totalBudget:45,
    profit:{on:true},goals:{dailyCap:60,targetOrdersDay:4,targetCpa:8,profitGoals:true,minOrdersToScale:5,learningHours:48,checkEveryHours:72},
    finance:{...row,details:[{...row,id:"100"}]},tree:[{on:true,adsets:[{id:"A",on:true,name:"Group",ads:[structuredClone(ad)]}]}]};
}
function result({creative,finance,detail,observation,report}={}){
  const rep=fixture();
  Object.assign(rep.tree[0].adsets[0].ads[0],creative);
  Object.assign(rep.finance.details[0],detail);
  Object.assign(rep.finance,finance); Object.assign(rep,report);
  return buildReview(rep,{...trend,rows:[observation||fatigue]});
}
test("a recommendation has one variable and no execution parameters, no input changes",()=>{
  const rep=fixture(),old=structuredClone(rep);
  const x=buildReview(rep,{...trend,rows:[fatigue]});
  assert.deepEqual(rep,old); assert.equal(x.items[0].code,"fatigue");
  assert.match(x.items[0].test.variable,/снимка/);
  assert.match(result({creative:{video:true}}).items[0].test.variable,/3 секунди/);
  assert.equal(x.items[0].test.control,"Control");assert.equal(x.budget.eligible,false);
  assert.doesNotMatch(JSON.stringify(x),/"(?:key|approval|approve|draft|execute|toBudget)":/);
});
test("protected, learning, uncertain, weak and return-heavy ads do not get replacements",()=>{
  for(const [code,opts] of [
    ["protected",{creative:{entry:{hold:true,review:true}}}],["learning",{creative:{ageH:71}}],
    ["learning",{creative:{verdict:{v:"learn"}}}],["tracking",{creative:{entry:{review:true}}}],
    ["tracking",{detail:{partial:true}}],["tracking",{creative:{purchases:50}}],
    ["landing",{creative:{landingWeak:true}}],["landing",{creative:{entry:{tag:"od_ad",filling:6,forms:2}}}],
    ["returns",{detail:{returned:17,taken:16}}],["wait",{report:{stale:true}}],
    ["watch",{creative:{offerKey:""}}],["wait",{observation:{...good,signal:"insufficient"}}]
  ]){
    const x=result(opts);assert.equal(x.items[0].code,code);assert.equal(x.items[0].test,null);
    assert.equal(x.budget.eligible,false);
  }
  assert.equal(buildReview(fixture(),null).items[0].code,"wait");
  assert.equal(buildReview(fixture(),{...trend,aligned:false}).items[0].trend,null);
});
test("distinguish traffic loss and post-click signals while keeping Meta and exact counts separate",()=>{
  const obs=changes=>({...good,current:{...good.current,...changes}});
  const x=result({observation:obs({meta:6,clicks:95})});
  assert.equal(x.items[0].code,"conversion");assert.equal(x.items[0].exact,36);
  assert.equal(result({observation:obs({meta:6,clicks:65})}).items[0].code,"traffic");
  assert.equal(result({observation:{...good,signal:"watch"}}).items[0].code,"watch");
});
test("the cap, target, attribution, closed orders and downside must all pass for budget review",()=>{
  const rep=fixture(), x=buildReview(rep,trend);
  assert.equal(x.budget.room,15);assert.equal(x.budget.eligible,true);
  assert.equal(x.budget.exactDaily,2.57);assert.equal(x.budget.cpa,6);
  for(const change of [{stress:0},{forecast:null},{target:5},{estimated:1},{taken:14},{unknown:1},{partial:true}]){
    const xx=result({observation:good,finance:change});assert.equal(xx.budget.eligible,false);
    if(change.partial){assert.equal(xx.budget.cpa,null);assert.equal(xx.budget.exactDaily,null)}
  }
  rep.goals.targetOrdersDay=2;assert.equal(buildReview(rep,trend).budget.eligible,false);
  rep.goals.targetOrdersDay=4;rep.totalBudget=65;
  const over=buildReview(rep,trend);assert.equal(over.budget.room,-5);assert.equal(over.budget.eligible,false);
});
test("the planner gets only a bounded summary for its group, never other groups' ad IDs",()=>{
  const rep=fixture(), sets=rep.tree[0].adsets;
  sets.push({id:"B",name:"B",on:true,ads:Array.from({length:10},(_,i)=>({...ad,id:String(900+i)}))});
  sets.push({id:"C",name:"Off",on:false,ads:[ad]});
  const plan=buildReview(rep,trend);
  assert.equal(plan.items.length,11);assert.equal(plan.counts.tracking,10);
  assert.equal(reviewBrief(plan,"B").checks.length,8);
  assert.deepEqual(reviewBrief(plan,"A").checks.map(i=>i.ad_id),["100"]);
  assert.deepEqual(reviewBrief(plan,"C").checks,[]);
  assert.equal(reviewBrief(plan).advice_only,true);
});
