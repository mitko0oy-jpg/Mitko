import test from "node:test";
import assert from "node:assert/strict";
import {partialTracking, incompleteCosts} from "../netlify/lib/ad-reliability.mts";
import {adFinance} from "../netlify/lib/ad-finance.mts";
import {performance, reportedPerformance} from "../netlify/lib/creative-results.mts";
import {compareDecisions} from "../netlify/lib/decision-review.mts";
import {offerGoals} from "../netlify/lib/offer-goals.mts";
import {orderValue, summarize} from "../netlify/lib/profit.mts";
import {DEFAULTS} from "../netlify/lib/sales.mts";

const day="2026-11-25";
const ad={id:"101",name:"Cards",link:"https://shop.test/kit",kind:"Видео",spend:12,on:true,orders:1,meta:1,purchases:1,clicks:20,impressions:200};
const row={stage:"delivered",src:{channel:"meta",ad_id:"101"},country:"BG",shop:"s",day,net:30,cogs:5,courier:4,fulfil:1,other:0,ret:2,physical:true,product:"Kit",missing:[]};
const flags={active:2,tagged:1,alternate:1};
const finance=(tracking,ads=[ad],orders=[row])=>adFinance(orders,ads,new Set(["101","102"]),day,day,25,12,95,tracking);
test("one tracking policy for spend-based outcomes, retaining direct evidence",()=>{
  const direct=performance([ad],[row],1,25,"bg");
  assert.equal(registered(direct, flags).contribution,8);
  assert.equal(finance(flags).forecast,8);
  for(const flag of [{stale:true},{active:3},{conflicts:1},{label:1},{group:1},{review:1},{later:1},{unassigned:10}]){
    const t={...flags,...flag};
    assert.equal(partialTracking(t,1,1),true);
    const f=finance(t), r=registered(direct,t);
    if (t.stale) assert.equal(f.details[0].forecast,null);
    assert.deepEqual([f.spend,f.orders,f.closed,f.forecast,f.stress,f.cpa],[12,1,20,null,null,null]);
    assert.deepEqual([r.spend,r.orders,r.delivered,r.contribution,r.cpa,r.costDelivered],[12,1,1,null,null,null]);
  }
  function registered(x,t){return reportedPerformance(x,t).all;}
});
test("equal aggregate Meta and exact counts cannot hide cross-ad mismatches",()=>{
  const ads=[{...ad,orders:2},{...ad,id:"102",orders:0,spend:0}];
  const r=reportedPerformance(performance(ads,[row,row],2,25,"bg"),flags);
  assert.equal(r.all.orders,r.all.meta);
  assert.equal(r.all.spend,6);
  assert.equal(r.all.partial,true);
  assert.equal(r.diagnosticAds.length,2);
  assert.equal(r.diagnosticAds[0].page,r.pages[0].name);
  assert.equal(r.diagnosticAds[1].meta,1);
  assert.equal(r.diagnosticAds[1].orders,0);
  assert.equal(r.formats[0].contribution,null);
  assert.equal(finance(flags,ads,[row,row]).forecast,null);
});
test("later sessions and invalid order stages do not count as direct purchases",()=>{
  const orders=[{...row,src:{...row.src,later:true}},...["duplicate","abandoned","canceled","archived"].map(stage=>({...row,stage}))];
  assert.equal(finance(flags,[ad],orders).orders,0);
  assert.equal(performance([ad],orders,1,25).all.orders,0);
  assert.equal(offerGoals([ad],orders,"2026-12-10",25,"bg").pages.length,0);
});
test("missing costs or invalid order values block offer targets and margins",()=>{
  for(const change of [{cogs:0},{missing:["Bonus"]},{invalidValue:true},{courier:null},{other:NaN}]){
    const order={...row,...change};
    assert.equal(incompleteCosts(order),true);
    assert.equal(finance(flags,[ad],[order]).forecast,null);
    assert.equal(performance([ad],[order],1,25).all.contribution,null);
    const page=offerGoals([ad],Array(20).fill(order),"2026-12-10",25,"bg").pages[0];
    assert.deepEqual([page.ready,page.target,page.be],[false,null,null]);
  }
  assert.equal(incompleteCosts({...row,cogs:0,physical:false}),false);
  assert.equal(summarize([{...row,invalidValue:true}]).invalidValues,1);
  assert.equal(summarize([row,{...row,product:"Без артикули"},{...row,stage:"returned",cogs:0}]).incompleteOrders,2);
});
test("registered shops use configured product, digital and shipping rates separately",()=>{
  const shop={id:"s",region:"bg"};
  const cfg={...DEFAULTS,vat:{physical:20,digital:10,shipping:20,products:{kit:9}}};
  const basket={shop:"s",day,currency:"EUR",items:[{name:"Kit",total:10.90},{name:"PDF",digital:true,total:11}],shipping:6,total_eur:27.90};
  assert.deepEqual(orderValue(basket,shop,cfg,true),{gross:27.9,net:25,invalidValue:false});
  assert.equal(orderValue(basket,shop,cfg,false).net,27.9);
  assert.equal(orderValue({...basket,currency:"HUF",fx:null},shop,cfg,true).invalidValue,true);
  assert.equal(orderValue({...basket,total_eur:null},shop,cfg,true).invalidValue,true);
});
test("post-decision analysis does not report gains for partly attributed windows",()=>{
  const action={id:"a",object_id:"101",kind:"budget",level:"adset",status:"done",day:"2026-11-26"};
  const before="2026-11-25", after="2026-11-27";
  const stats=[before,after].map(day=>({day,ad_id:"101",adset_id:"101",spend:12,purchases:day===before?5:7}));
  const orders=[before,after].flatMap(day=>Array(5).fill({...row,day}));
  const c=compareDecisions([action],stats,orders,"2026-12-13",1,true,true)[0].checks[0];
  assert.equal(c.before.margin,88);
  assert.equal(c.after.margin,null);
  assert.equal(c.after.perTaken,null);
  assert.equal(c.delta,null);
  assert.match(c.reason,/проследяване/);
});
test("profit keeps the EU scheme and uses the delivery date across the start boundary",()=>{
  const shop={id:"sk",region:"abroad",currency:"EUR"};
  const cfg={...DEFAULTS,shops:{sk:{vat:23,vatShipping:23}},sme:{no:"BG000000000-EX",from:"2026-12-09"}};
  const basket={shop:"sk",country:"Slovakia",day:"2026-12-07",currency:"EUR",items:[{name:"Kit",qty:1,total:12.3}],total:12.3,total_eur:12.3};
  assert.equal(orderValue({...basket,delivered_day:"2026-12-08"},shop,cfg,true).net,10);
  assert.deepEqual(orderValue({...basket,delivered_day:"2026-12-09"},shop,cfg,true),{gross:12.3,net:12.3,invalidValue:false});
});
