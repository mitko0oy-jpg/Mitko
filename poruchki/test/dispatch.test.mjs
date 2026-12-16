import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
async function pure(name){
  const file=new URL("../netlify/lib/"+name+".mts",import.meta.url);
  if(process.features.typescript)return import(file);
  const {transform}=await import("esbuild");
  const {code}=await transform(await readFile(file,"utf8"),{loader:"ts",format:"esm"});
  return import("data:text/javascript;base64,"+Buffer.from(code).toString("base64"));
}
const {recipientMatch,suggestRecipients}=await pure("redirect-match");
const {timings,aggregateTime,taggedCountry}=await pure("transit");
const product={name:"Комплект",qty:2,sku:"RED",total:20};
const gift={name:"Подарък",qty:1,total:0};
const a={id:100,phone:"0888000000",currency:"EUR",items:[product,gift],total:23.9,waybill:{cod:23.9}};
const b={...a,id:102,phone:"0888000001",customer_name:"Тест",stage:"new",confirmed_at:"2026-01-01",region:"bg",shipVia:"econt",delivery:{type:"office",officeId:"101"},items:[gift,product],waybill:null};
test("Match includes every item, groups quantities, and compares actual COD",()=>{
  assert.equal(recipientMatch(a,b).eligible,true);
  assert.equal(recipientMatch(a,{...b,items:[gift,{...product,qty:1},{...product,qty:1}]}).eligible,true);
  for(const delta of [{items:[product]},{items:[gift,{...product,qty:1}]},{items:[gift,{...product,sku:"BLUE"}]},{items:[gift,{...product,variant:"S"}]},
    {total:24},{paid:true},{currency:"RON"},{confirmed_at:null},{payment_method:"Stripe"},{delivery:{}},{phone:"1"}])
    assert.equal(recipientMatch(a,{...b,...delta}).eligible,false);
  assert.equal(recipientMatch({...a,waybill:{cod:0}},b).eligible,false);
});
test("Do not suggest the same customer, unrelated orders, another carrier or an existing shipment",()=>{
  for(const delta of [{phone:"+359888000000"},{items:[gift]},{shipVia:"speedy"},{region:"abroad"},{tracking_no:"1"},{cb_shipped:true},
    {waybill:{pending:true}},{waybill:{transferPending:{}}},{stage:"duplicate"},{stage:"canceled"},{stage:"abandoned"},{archived_at:"x"}])
    assert.equal(recipientMatch(a,{...b,...delta}),null);
  const r=suggestRecipients(a,[{...b,id:105,total:25},{...b,id:107,confirmed_at:null},b]);
  assert.deepEqual([r.eligible,r.total,r.matches[0].id],[1,3,102]);
});
test("Separate order preparation, time to pickup office and delivery to a person",()=>{
  const o={ordered_at:"2026-01-02T08:00Z",sent_at:"2026-01-02T12:00Z",stage:"delivered",delivered_at:"2026-01-05T18:00Z",
    parcel_events:[{at:"2026-01-05T08:00Z",text:"SMS"},{at:"2026-01-04T07:00Z",officeArrival:true}]};
  assert.deepEqual(timings(o),{dispatch:4,office:43,delivery:78});
  assert.equal(timings({...o,delivery_type:"address"}).office,null);
  assert.equal(timings({...o,stage:"returned"}).delivery,null);
  assert.equal(timings({...o,office_since:"2026-01-01T10:00Z"}).office,null);
  assert.deepEqual(aggregateTime([timings(o),timings({...o,delivered_at:null})],"delivery"),{n:1,hours:78});
  assert.deepEqual(aggregateTime([timings({})],"office"),{n:0,hours:null});
  // BigArena: the courier's delivered event wins over a delivered_at kept for an already reported month.
  assert.equal(timings({...o,delivered_at:"2026-01-02T13:00Z",parcel_events:[...o.parcel_events,{at:"2026-01-06T10:00Z",text:"The parcel is with you",delivered:true}]}).delivery,94);
});
test("Only explicit single-market payment references are allocated",()=>{
  assert.equal(taggedCountry("превод #SK"),"SK");
  assert.equal(taggedCountry("плащане [si]"),"SI");
  assert.equal(taggedCountry("#SI #SK"),"");
  assert.equal(taggedCountry("BANK SK / 15"),"");
});
