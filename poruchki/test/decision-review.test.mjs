import test from "node:test";
import assert from "node:assert/strict";
import {compareDecisions} from "../netlify/lib/decision-review.mts";
const action={id:"1",object_id:"a",next_id:"b",kind:"swap",level:"ad",status:"done",day:"2026-11-17",campaign:"c",adset:"s"};
const row=(day,ad_id,spend)=>({day:"2026-11-"+day,ad_id,spend,adset_id:"s",campaign_id:"c"});
const stats=[row(16,"a",20),row(17,"a",999),row(18,"b",10),row(19,"a",100),row(16,"b",100)];
const order=(id,day)=>({day:"2026-11-"+day,stage:"delivered",src:{channel:"meta",ad_id:id},gross:30,net:25,cogs:5,courier:4,fulfil:1,other:0,ret:2,physical:true,product:"Item",missing:[]});
const orders=Array.from({length:5},()=>[order("a",16),order("b",18)]).flat();
const run=(events=[action],list=orders,day="2026-12-13",fresh=true,aligned=true)=>compareDecisions(events,stats,list,day,2,fresh,aligned);
test("correct comparison excludes change day, switches ad IDs, converts spend and revalues returns",()=>{
 const checks=run()[0].checks;
 assert.deepEqual(checks.map(x=>x.delta),[5,5,5]);
 assert.equal(checks[0].before.spend,10);
 assert.equal(checks[0].after.perTaken,1);
 assert.equal(run(undefined,[...orders.slice(0,-1),{...orders.at(-1),stage:"returned"}])[0].checks[2].delta,-17);
});
test("wait for full days and parcel settlement; suppress overlapping actions and uncertain costs",()=>{
 assert.equal(run(undefined,orders,"2026-11-20")[0].checks[0].due,"2026-11-21");
 assert.match(run(undefined,orders,"2026-11-21")[0].checks[0].reason,/връщания/);
 const overlapping={...action,id:"2",kind:"pause",object_id:"other",day:"2026-11-22"};
 assert.deepEqual(run([action,overlapping])[0].checks.map(x=>x.delta),[5,null,null]);
 for(const flag of [{missing:["Item"]},{courierGuess:true},{stage:"pending"},{src:{channel:"meta",ad:"name"}}])
  assert.equal(run(undefined,[{...orders[0],...flag},...orders.slice(1)])[0].checks[0].delta,null);
 assert.equal(run(undefined,orders,"2026-12-13",false)[0].checks[0].delta,null);
 assert.equal(run(undefined,orders,"2026-12-13",true,false)[0].checks[0].delta,null);
});
test("budget uses all ads at that level and ignores proposals, undo and stale history",()=>{
 const change={...action,kind:"budget",object_id:"s",level:"adset",next_id:null};
 const stats2=run([change])[0].checks[0];
 assert.equal(stats2.before.spend,60);assert.equal(stats2.after.spend,55);
 assert.deepEqual(run([{...change,undo_of:1},{...action,status:"proposed"},{...change,status:"undone"},{...change,day:"2026-10-01"}]),[]);
});
