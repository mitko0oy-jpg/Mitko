import test from "node:test";
import assert from "node:assert/strict";
import {aggregate,allowed,validDay,validEdit} from "../netlify/lib/profit-model.mts";
const sale={day:"2026-10-10",shop:"one",stage:"delivered",gross:24,net:20,cost:3,lines:[{kind:"physical",qty:2,name:"Gel"}]};
const calc=(orders,edit=[],stale=false)=>aggregate([{id:"one",stale}],orders,new Map([["gel",2]]),[{shop:"one",n:20,taken:15,fee:4,samples:12}],edit);
test("order cohort and projected margin",()=>{
 const d=calc([sale,{...sale,stage:"new",cost:null},{...sale,stage:"returned"},{...sale,stage:"canceled",cost:null},{...sale,shop:"two"}],[{amount:2}]);
 assert.equal(d.byShop[0].canceled,1);assert.equal(d.gross,72);assert.equal(d.delivered,24);assert.equal(d.fees,10);assert.equal(d.beforeAds,16);assert.equal(d.pending,1);
});
test("no false result for stale or incomplete data",()=>{
 for(const patch of [{vatMissing:true},{invalid:true},{lines:[{kind:"physical",name:"missing"}]}])assert.equal(calc([{...sale,...patch}]).beforeAds,null);
 assert.equal(calc([sale],[],true).beforeAds,null);
 assert.equal(aggregate([{id:"one"}],[{...sale,stage:"new",cost:null}],new Map(),[],[]).beforeAds,null);
});
test("digital and reversal",()=>assert.equal(calc([{...sale,cost:null,lines:[{kind:"digital"}]}],[{amount:-2}]).beforeAds,22));
test("exclude Poland",()=>{
 for(const s of [{country:"PL"},{label:"Полша"},{domain:"shop-pl.example"}])assert.equal(allowed(s),false);
 assert.equal(allowed({country:"SK",label:"Simple"}),true);
});
test("validate dates and adjustments",()=>{
 const d={day:"2026-12-01",id:"01234567-aaaa-aaaa-aaaa-0123456789ab",reason:"test",amount:1.04};
 assert.ok(validEdit(d,d.day));assert.ok(!validDay("2026-02-29"));
 for(const patch of [{amount:1.111},{amount:0},{day:"2026-12-02"},{reason:" "},{id:"x"}])assert.ok(!validEdit({...d,...patch},d.day));
});
test("configured handling and return fees",()=>{
 const pricing={ship:5,ret:2,fulfil:1,other:0.5};
 const r=calc([{...sale,cost:null,pricing},{...sale,stage:"returned",pricing}]);
 assert.equal(r.fees,13);assert.equal(r.beforeAds,3);
 assert.equal(calc([{...sale,pricing:null}]).beforeAds,null);
});

