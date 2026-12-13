import {test} from "node:test";
import assert from "node:assert/strict";
import {adFinance} from "../netlify/lib/ad-finance.mts";
const ad={id:"123",name:"<svg>",spend:12,on:true,orders:3,fate:{take:80}};
const row={stage:"delivered",src:{channel:"meta",ad_id:"123"},shop:"test",country:"BG",day:"2026-12-01",
  net:25,cogs:5,courier:4,fulfil:1,other:0,ret:2,physical:true,product:"<b>gift</b>",missing:[]};
const report=(rows,a=ad)=>adFinance(rows,[a],new Set(["123","456"]),row.day,"2026-12-07",25,12,95);
const orders=[row,{...row,stage:"returned"},{...row,stage:"new",courierGuess:true}];
test("one spend, realized margin, reverse logistics and open risk",()=>{
 const f=report(orders);
 assert.deepEqual([f.closed,f.pending,f.forecast,f.stress,f.estimated,f.cpa,f.be,f.target],[8,10.6,6.6,4.4,1,4,6.2,4.65]);
 assert.equal(f.groups[0].orders,3);
 assert.equal(f.details[0].forecast,6.6);
});
test("no cross account, conflicting IDs, loose names, canceled orders or outside dates",()=>{
 const f=report([{...row,stage:"canceled"},{...row,day:"2026-11-30"},{...row,day:"2026-12-08"},
 ...[{channel:"google",ad_id:"123"},{channel:"meta",ad_id:"456"},{...row.src,extra_id:"456"},{channel:"meta",ad:ad.name}].map(src=>({...row,src}))]);
 assert.equal(f.orders,0);assert.equal(f.forecast,null);
});
test("unknown cost suppresses profit and separates offers, entry role first",()=>{
 const f=report([...orders,{...row,country:"GR",cogs:0}],{...ad,entry:{hold:true}});
 assert.equal(f.forecast,null);assert.equal(f.groups.length,2);
 assert.equal(f.groups[1].target,null);assert.equal(f.groups[0].target,4.65);
 assert.match(f.details[0].reason,/входящата/);
});
test("panel safely renders creative and product labels and missing data",async()=>{
 globalThis.addEventListener=()=>{};
 const {financePanel}=await import("../public/assets/ad-finance.js");
 const html=financePanel({finance:report(orders),totals:{orders:3},profit:{keep:25}});
 assert.match(html,/&lt;svg&gt;/);assert.doesNotMatch(html,/<b>gift|NaN|undefined/);
 assert.match(financePanel({}),/Липсват/);
});
