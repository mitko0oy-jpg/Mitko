import test from "node:test";
import assert from "node:assert/strict";
import { budgetPaths } from "../netlify/lib/budget-paths.mts";
import { adsetScope, listScopes, matchScopes } from "../netlify/lib/adset-scope.mts";

const now=Date.parse("2026-12-17T09:00:00Z");
const set=(id,budget=null,opts={})=>({id,name:"Group "+id,budget,on:true,ads:[{on:true}],...opts});
const camp=(id,budget,adsets,opts={})=>({id,name:"Campaign "+id,budget,on:true,adsets,...opts});
const paths=(totalBudget,...tree)=>budgetPaths({totalBudget,tree},now);
const totals=r=>[r.configured,r.active,r.dormant,r.unknown];

test("daily limits are counted once at the configured level, reserving shared and dormant limits",()=>{
  const report=paths(593.90,
    camp("a",null,[set("1",55.05),set("2",100.35,{ads:[{on:false}]}),set("3",100,{on:false})]),
    camp("b",400,[set("4"),set("5"),set("6",null,{on:false})]),
    camp("c",38.50,[]),camp("d",300,[set("7")],{on:false}));
  assert.deepEqual(totals(report),[593.9,455.05,138.85,0]);
  assert.deepEqual(report.issues,[]);
  assert.deepEqual(report.boxes.map(b=>[b.id,b.level,b.state]),[
    ["b","campaign","active"],["2","adset","dormant"],["1","adset","active"],["c","campaign","dormant"]]);
  assert.deepEqual(report.boxes[0].sets,["4","5","6"]);
});

test("date windows are start-inclusive and end-exclusive; inactive parents and inactive children have no active paths",()=>{
  const t=new Date(now).toISOString();
  const report=paths(60,camp("a",null,[
    set("1",10,{starts:t}),set("2",10,{ends:t}),set("3",10,{starts:"2026-12-17T11:00:01+0200"}),
    set("4",10,{ends:"invalid"}),set("5",10,{ads:[]}),
  ]),camp("b",null,[set("6",10)],{on:false}));
  assert.deepEqual(totals(report),[60,10,40,10]);
  assert.ok(report.issues.some(x=>x.includes("края")));
  assert.match(report.boxes.find(x=>x.id==="6").reason,/Кампанията/);
  assert.deepEqual(totals(paths(10,camp("a",10,[set("1",null,{ends:t}),set("2")]))),[10,10,0,0]);
});

test("orphaned totals, contradictory budgets, duplicates and lifetime limits cannot create incentives",()=>{
  const bar=camp("foo",12.49,[set("s")]);
  assert.deepEqual(totals(paths(15,bar)),[15,12.49,0,2.51]);
  assert.deepEqual(totals(paths(8,bar)),[12.49,12.49,0,0]);
  for(const r of [
    paths(15,bar),paths(8,bar),paths(12.49,bar,bar),paths(10,camp("a",10,[set("1",12)])),
    paths(0,camp("a",0,[set("1",12)])),paths(0,camp("a",null,[set("1")],{lifetime:150})),
    paths(0,camp("a",null,[set("1",null,{lifetime:35})])),paths(0,camp("a",null,[set("1",NaN)])),
    budgetPaths(null),
  ])assert.ok(r.issues.length);
  assert.equal(paths(10,camp("a",10,[set("1",12)])).boxes.length,1);
});

test("only explicit country codes and sanitized schedule metadata survive targeting projection",()=>{
  const scope=geo_locations=>adsetScope({targeting:{geo_locations,age_min:30}});
  assert.deepEqual(scope({countries:["sk","SK"],location_types:["home"]}),{
    geo:["SK"],geoMixed:false,starts:null,ends:null,windowInvalid:false
  });
  for(const locations of [null,{}, {countries:["SK","BG"]},{countries:["SK",null]},
    {countries:["BG"],cities:[{key:"secret-city"}]}, {country_groups:["worldwide"]}])
    assert.equal(scope(locations).geoMixed,true);
  assert.equal(adsetScope({start_time:"2026-12-17T11:00:00+0200"}).starts,new Date(now).toISOString());
  assert.equal(adsetScope({end_time:"invalid"}).windowInvalid,true);
});

test("Graph field fallback discards the raw audience and does not mask authentication errors",async()=>{
  const original=globalThis.fetch;
  try{
    let calls=0;
    globalThis.fetch=async url=>{
      calls++;
      if(calls===1)return Response.json({error:{code:100,message:"Unsupported subfield"}});
      assert.ok(url.searchParams.get("fields").includes("targeting"));
      return Response.json({data:[{id:"1",targeting:{interests:["private"],geo_locations:{countries:["BG"]}}}]});
    };
    const [set]=await listScopes("fixture","one");
    assert.equal(calls,2); assert.equal(set.geoMixed,false);
    assert.deepEqual(set.geo,["BG"]);assert.equal("targeting" in set,false);
    calls=0;globalThis.fetch=async()=>{calls++;return Response.json({error:{code:190}})};
    await assert.rejects(listScopes("fixture","one"),e=>e.code===190);assert.equal(calls,1);
  }finally{globalThis.fetch=original}
});

test("read-only targeting checks account structure and does not change budgets or status",async()=>{
  const rep={tree:[camp("100",null,[set("200",20)])]};
  const row={id:"200",campaign:"100",active:true,geo:["SK"],geoMixed:false,starts:null,ends:null,windowInvalid:false};
  const item=rep.tree[0].adsets[0];
  assert.ok(matchScopes(rep,null));
  assert.ok(matchScopes(rep,[]));
  assert.ok(matchScopes(rep,[{...row,campaign:"other"}]));
  assert.ok(matchScopes(rep,[{...row,active:false}]));
  assert.equal(item.geo,undefined);
  assert.equal(matchScopes(rep,[{...row,budget:55,private:"ignore"}]),"");
  assert.deepEqual(item.geo,["SK"]);
  assert.equal(item.budget,20);
  assert.equal(item.on,true);
  assert.equal(item.private,undefined);
  assert.ok(matchScopes(rep,[row,{...row,id:"201"}]));
});
