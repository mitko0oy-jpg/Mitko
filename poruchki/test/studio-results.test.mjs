import test from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";

async function load() {
  const entry = new URL("../netlify/lib/studio-results.mts", import.meta.url);
  const tenant = new URL("../netlify/lib/tenant.mts", import.meta.url);
  if (process.features.typescript) return {...await import(entry), ...await import(tenant)};
  const { build } = await import("esbuild");
  const { outputFiles } = await build({
    stdin:{contents:'export * from "./studio-results.mts"; export * from "./tenant.mts";',
      resolveDir:fileURLToPath(new URL(".",entry)),loader:"ts"},
    bundle:true, platform:"node", format:"esm", external:["@netlify/database"], write:false,
  });
  return import("data:text/javascript;base64," + Buffer.from(outputFiles[0].contents).toString("base64"));
}
const {buildStudioResults, studioMargin, studioResults, withCompany, enterShops}=await load();
const now=new Date("2027-01-02T09:00:00Z");
const shop={id:"store",active:true,synced_at:"2027-01-02T08:30:00Z",failed:false};
const ad={id:"123",account_id:"act_400",account:"Example",name:"Ad",active:true,creative:"900",changed:null,
  link:"https://example.invalid",tags:"od_ad={{ad.id}}",seen_at:now,synced_at:now,full_at:now,
  failed:false,timezone:"Europe/Sofia",currency:"EUR",days:7,spend:10.01,purchases:2};
const order={id:"1",shop:"store",stage:"delivered",src:{channel:"meta",ad_id:"123"},valid_lines:true};
const other={...order,id:"2",stage:"returned"};
const orders=[order,other];
const margins=new Map([
  ["1",{stage:"delivered",shop:"store",ad:"123",amount:19.24}],
  ["2",{stage:"returned",shop:"store",ad:"123",amount:-5.5}],
]);
const read=(patch={},os=orders,ms=margins,ss=[shop])=>buildStudioResults(now,[{...ad,...patch}],ss,os,ms).ads[0];

test("seven complete Sofia days, including midnight, DST and the previous year",()=>{
  for (const [iso,from,to] of [
    ["2027-01-01T22:00Z","2026-12-26","2027-01-01"],
    ["2027-01-01T21:59Z","2026-12-25","2026-12-31"],
    ["2026-03-29T21:05Z","2026-03-23","2026-03-29"],
    ["2026-10-25T21:55Z","2026-10-18","2026-10-24"],
  ]) {
    const v=buildStudioResults(new Date(iso),[],[],[],new Map());
    assert.deepEqual([v.from,v.to,v.asOf,v.stale,v.ads],[from,to,null,true,[]]);
  }
});

test("one spend per active ad, direct orders by exact IDs only, no leakage of source or shop fields",()=>{
  const v=buildStudioResults(now,[ad,{...ad,id:"124",active:false},{...ad,id:"125",account_id:"act_500",spend:3,purchases:0}],
    [shop],[...orders,{...order,id:"3",src:{ad:"124"}},{...order,id:"4",src:{ad:ad.name}}],margins);
  assert.deepEqual(v.ads.map(x=>[x.adId,x.real,x.delivered,x.returned,x.pending,x.contribution]),
    [["123",2,1,1,0,3.73],["125",0,0,0,0,null]]);
  assert.equal(v.asOf,"2027-01-02T08:30:00.000Z");
  assert.equal(v.stale,false);
  assert.doesNotMatch(JSON.stringify(v),/store|example.invalid|od_ad|src|act_999/);
});

test("all known ad IDs participate in conflict detection, even a paused ad",()=>{
  for (const detail of [{ad_conflict:true},{later:true},{fine:"organic"},{adset:"124"}]){
    const v=buildStudioResults(now,[ad,{...ad,id:"124",active:false}],[shop],
      [{...order,src:{...order.src,...detail}}],margins);
    assert.deepEqual([v.ads[0].real,v.ads[0].contribution],[null,null]);
    assert.match(v.ads[0].note,/проследяване/);
  }
  assert.equal(read({},[{...order,src:{campaign:"123",ad:"123"}}]).real,1);
});

test("video flags and local promotional text are bounded, account prefixes stay intact",()=>{
  const promo="А".repeat(499)+"🎬"+ "tail";
  const r=read({video:"true",promo});
  assert.deepEqual([r.video,r.promo,r.accountId],[true,"А".repeat(499)+"🎬","act_400"]);
  for(const video of ["0",false,null,"false",""]) assert.equal(read({video}).video,false);
  for(const video of ["1",true,"989898"]) assert.equal(read({video}).video,true);
  assert.equal(read().promo,"");
});

test("untracked, changed or absent creative, pending orders and mismatched Meta totals preclude contribution",()=>{
  assert.equal(read({tags:""},[]).real,null);
  assert.equal(read({tags:""}).real,2);
  assert.equal(read({tags:""}).contribution,null);
  assert.equal(read({changed:"2026-12-26"}).creativeId,"");
  assert.equal(read({creative:null}).creativeId,"");
  assert.equal(read({changed:"2026-12-25"}).creativeId,"900");
  const open=read({},[order,{...other,stage:"at_office"}]);
  assert.deepEqual([open.delivered,open.returned,open.pending,open.contribution],[1,0,1,null]);
  for(const patch of [{creative:null},{changed:"2027-01-01"},{purchases:1.75},{purchases:3}])
    assert.equal(read(patch).contribution,null);
  assert.equal(read({},orders,new Map()).contribution,null);
  assert.equal(read({},[order,{...other,valid_lines:false}]).contribution,null);
  assert.equal(read({},orders,new Map([...margins,["2",{...margins.get("2"),ad:"999"}]])).contribution,null);
});

test("missing and zero are different, incomplete days, stale data and foreign currency are not estimated",()=>{
  assert.equal(read({spend:0}).spend,0);
  assert.equal(read({currency:"USD"}).meta,2);
  for(const patch of [{days:6},{timezone:"UTC"},{spend:NaN},{spend:null},{spend:-1},{currency:"USD"},
     {full_at:null},{seen_at:null},{synced_at:"2027-01-02T05:59Z"},{failed:true},{synced_at:"2027-01-02T10:00Z"}]){
    const r=read(patch);
    assert.deepEqual([r.spend,r.contribution],[null,null]);
    assert.ok(r.note);
  }
  for(const ss of [[],[{...shop,failed:true}],[{...shop,active:false}],[{...shop,synced_at:null}]]){
    const r=read({},orders,margins,ss);
    assert.deepEqual([r.real,r.returned,r.delivered,r.pending,r.contribution],[null,null,null,null,null]);
  }
});

test("only known costs and final statuses earn contribution, returns restore goods but cost both trips",()=>{
  const o={stage:"delivered",country:"BG",product:"Book",physical:true,missing:[],net:30,cogs:5,
    courier:4,fulfil:1,other:0.5,ret:2,courierGuess:false};
  const set={countries:{BG:{ret:2}}};
  assert.equal(studioMargin(o,set),19.5);
  assert.equal(studioMargin({...o,stage:"returned",missing:["Book"]},set),-7.5);
  assert.equal(studioMargin({...o,stage:"returned"},{countries:{BG:{ret:null}}}),null);
  for(const patch of [{stage:"pending"},{missing:["Book"]},{courierGuess:true},{invalidValue:true},
    {country:"CZ"},{destination:"SK"},{cogs:0},{net:NaN},{other:-1}]){
    assert.equal(studioMargin({...o,...patch},set),null);
  }
});

test("foreign companies and shop-limited accounts are rejected before database access",async()=>{
  await assert.rejects(withCompany(2,()=>studioResults(now)),e=>e.status===403);
  await assert.rejects(withCompany(1,()=>{enterShops(["store"]);return studioResults(now)}),e=>e.status===403);
});
