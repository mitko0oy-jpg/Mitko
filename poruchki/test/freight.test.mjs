import test from "node:test";
import assert from "node:assert/strict";
import {validBook,quote,lookup} from "../netlify/lib/freight.mts";
import {aggregate} from "../netlify/lib/profit-model.mts";
const b={origin:"BG",name:"test",start:"2026-01-01",tiers:[[100,1,10],[500,.7,15]],included:1,extra:.1,back:.4,backExtra:.2,kg:.1,routes:{CZ:{name:"Test",address:[3,4],point:[2],cod:[[100,.5]],fuel:true,toll:.1,ret:.5,sms:.2,card:.01}}};
const p={country:"CZ",kg:1.2,qty:2,volume:101,amount:20,cod:true,fuel:10};
test("version selection by date and destination",()=>{
 const c={books:[b],rules:[{country:"CZ",book:"test",from:b.start}]};
 assert.ok(validBook(b));assert.equal(lookup(c,"CZ","2025-12-31"),undefined);assert.equal(lookup(c,"CZ",b.start),b);
 assert.equal(lookup(c,"GR",b.start),undefined);assert.ok(!validBook({...b,routes:{PL:b.routes.CZ}}));
});
test("tier, COD and reverse handling",()=>{
 const r=quote(b,p);assert.equal(r.delivered,5.9);assert.equal(r.returned,8);assert.equal(r.monthly,15);
 assert.equal(quote(b,{...p,kg:1,point:true,volume:100,card:true,sms:true}).delivered,4.3);
});
test("no silent fallback on unavailable rates",()=>{
 for(const patch of [{point:true},{kg:3},{country:"GR"},{amount:105}])assert.ok(quote(b,{...p,...patch}).error);
 assert.equal(quote(b,{...p,fuel:null}).missingFuel,true);
});
test("actual courier charge overrides modeled shipping and COD",()=>{
 const sale={day:b.start,shop:"A",gross:24,net:20,stage:"delivered",lines:[{kind:"physical",qty:2,name:"gel"}],contract:quote(b,p)};
 const fees=(o)=>aggregate([{id:"A"}],[o],new Map([["gel",2]]),[],[]).fees;
 assert.equal(fees(sale),5.9);assert.equal(fees({...sale,cost:2}),2.8);
 assert.equal(fees({...sale,stage:"returned"}),8);
});

import {cancelSchedule} from "../netlify/lib/freight.mts";
test("withdraw only future routes, preserve history and allow rescheduling",()=>{
 const c={books:[b,{...b,name:"second"}],rules:[{country:"CZ",from:b.start,book:b.name},{country:"CZ",from:"2027-01-01",book:"second"}],canceled:[]};
 for(const [date,cc] of [["2027-01-01",["CZ"]],["2026-12-01",["CZ","SK"]]]){
   assert.equal(cancelSchedule(c,"second","2027-01-01",cc,date,{}),false);
 }
 assert.equal(c.rules.length,2);
 assert.ok(cancelSchedule(c,"second","2027-01-01",["CZ"],"2026-12-01",{who:"admin"}));
 assert.equal(lookup(c,"CZ","2027-01-02"),b);
 assert.equal(c.canceled.length,1);
 c.rules.push({country:"CZ",from:"2027-01-05",book:"second"});
 assert.equal(lookup(c,"CZ","2027-01-05").name,"second");
});
