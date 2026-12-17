import test from "node:test";
import assert from "node:assert/strict";
import {allocateMarkets} from "../netlify/lib/market-allocation.mts";

const policy={dailyCap:100,fixed:4,scaleStep:20,cutStep:25,issues:[]};
const base={daily:20,orders:20,taken:18,returned:2,open:0,target:5,locks:[],floor:5,ceiling:80};
const weak={...base,code:"SK",spend:150,netBeforeAds:120};
const strong={...base,code:"BG",spend:80,netBeforeAds:130};
const cents=n=>Math.round(n*100);
const plan=(a={},b={},changes={})=>allocateMarkets([{...weak,...a},{...strong,...b}],{...policy,...changes});
const unchanged=p=>{
  assert.equal(p.transfer,0);
  assert.equal(p.current,p.proposed);
  for(const r of p.rows){
    assert.equal(r.proposed,r.daily);
    assert.equal(r.delta,0);
    assert.ok(r.reason);
  }
};

test("a transfer conserves daily cents including locked and unassigned budgets, with no side effects",()=>{
  const input=[weak,strong,{...strong,code:"HU",locks:["Защитена реклама"]}];
  const before=structuredClone(input);
  const x=allocateMarkets(input,policy);
  assert.deepEqual(input,before);
  assert.deepEqual([x.current,x.proposed,x.transfer],[64,64,4]);
  assert.deepEqual(x.rows.map(r=>[r.code,r.cpa,r.margin,r.proposed,r.delta]),[
    ["SK",7.5,-30,16,-4],["BG",4,50,24,4],["HU",4,50,20,0],
  ]);
  assert.equal(x.rows[2].reason,"Защитена реклама");
  assert.deepEqual(x.issues,[]);
  assert.doesNotMatch(JSON.stringify(x),/"(?:approve|execute|action|adset_id|campaign_id|key)":/);
});

test("incomplete sales never create a cut; a gain must be proven with closed orders only",()=>{
  unchanged(plan({orders:21,open:1}));
  unchanged(plan({orders:19,taken:17}));
  unchanged(plan({}, {orders:23,taken:17,open:4})); // 19 finished
  unchanged(plan({}, {orders:24,open:4})); // 83.3% finished
  unchanged(plan({}, {orders:23,open:3,spend:105})); // 4.57 per order, 5.25 per closed
  const p=plan({}, {orders:40,taken:32,open:6,spend:170,netBeforeAds:200}); // 85% finished
  assert.equal(p.transfer,4);
  assert.equal(p.rows[1].cpa,4.25);
  assert.equal(p.rows[1].margin,30);
  unchanged(plan({netBeforeAds:180}));
  unchanged(plan({target:7.5}));
  unchanged(plan({},{netBeforeAds:80}));
  unchanged(plan({},{spend:100.01})); // displayed CPA rounds to target
  assert.equal(plan({},{orders:30,taken:28,spend:123,target:4.1}).transfer,4);
});

test("one-sided plans, protected markets, Poland, unknown countries and missing data are never funding sources",()=>{
  unchanged(allocateMarkets([strong],policy));
  unchanged(allocateMarkets([weak],policy));
  unchanged(allocateMarkets([],policy));
  for(const bad of [{code:"PL"},{code:" pl "},{code:"??"},{locks:["изчакване"]},
    {spend:0},{spend:NaN},{netBeforeAds:null},{netBeforeAds:Infinity},{target:null},{target:0},
    {open:-1},{taken:18.5},{orders:35},{returned:NaN},{floor:21},{ceiling:19},{daily:0},
    {ceiling:undefined},{locks:undefined}]){
    unchanged(plan(bad));
    unchanged(plan({},bad));
  }
  assert.equal(plan({netBeforeAds:null}).rows[0].margin,null);
  assert.equal(plan({}, {spend:0}).rows[1].cpa,null);
});

test("over-cap, duplicate, stale and invalid settings block the whole simulation",()=>{
  for(const change of [{dailyCap:43.99},{fixed:61},{fixed:null},{dailyCap:NaN},
    {scaleStep:0},{scaleStep:-1},{cutStep:Infinity},{issues:["Остарели данни"]}]){
    const p=plan({},{},change);
    unchanged(p);
    assert.ok(p.issues.length);
  }
  const both=allocateMarkets([weak,strong,{...weak,code:"sk"}],policy);
  unchanged(both);
  assert.match(both.issues.join(" "),/повторена/);
  const bad=allocateMarkets([weak,strong,{...weak,code:"GR",daily:NaN}],policy);
  unchanged(bad);
  assert.ok(bad.issues.length>0);
  assert.equal(plan({},{},{dailyCap:44}).transfer,4);
});

test("the smaller of the allowed steps wins, rounded down, and floor and ceiling are binding",()=>{
  assert.equal(plan({daily:11.11},{daily:13.33}).transfer,2.66);
  assert.equal(plan({floor:19.99}).transfer,0.01);
  assert.equal(plan({},{ceiling:20.01}).transfer,0.01);
  assert.equal(plan({daily:16.01},{daily:19.53},{scaleStep:12.34,cutStep:7.12}).transfer,1.13);
  assert.equal(plan({floor:19.975}).transfer,0.02);
  assert.equal(plan({},{ceiling:20.025}).transfer,0.02);
  unchanged(plan({floor:20}));
  unchanged(plan({}, {ceiling:20}));
});

test("the strongest and weakest contribution per euro come first independent of the order of inputs",()=>{
  const list=[strong,weak,{...strong,code:"SI",netBeforeAds:180},{...weak,code:"GR",netBeforeAds:50}];
  const byMarket=rows=>Object.fromEntries(allocateMarkets(rows,policy).rows.map(r=>[r.code,r.delta]));
  assert.deepEqual(byMarket(list),{BG:4,SK:-3,SI:4,GR:-5});
  assert.deepEqual(byMarket([...list].reverse()),byMarket(list));
  const split=[{...weak,daily:22},strong,{...strong,code:"CZ"}];
  assert.deepEqual(byMarket(split),{SK:-5.5,BG:4,CZ:1.5});
});

test("many-to-many redistribution always conserves budget, percent limits and exact cents",()=>{
  let seed=42;
  function integer(max){seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed%max}
  for(let trial=0;trial<300;trial++){
    const limits={dailyCap:900,fixed:integer(9900)/100,scaleStep:(integer(9000)+100)/100,cutStep:(integer(8900)+100)/100,issues:[]};
    const input=["BG","SK","GR","RO","HU","CZ","SI","HR"].map((code,i)=>{
      const daily=100+integer(8900);
      return {...(i%2?weak:strong),code,daily:daily/100,floor:(daily-integer(daily))/100,ceiling:(daily+integer(2000))/100};
    });
    const output=allocateMarkets(input,limits);
    let total=cents(limits.fixed),up=0,down=0;
    for(const r of output.rows){
      total+=cents(r.proposed);
      assert.equal(cents(r.daily)+cents(r.delta),cents(r.proposed));
      assert.ok(r.proposed>=r.floor&&r.proposed<=r.ceiling);
      assert.ok(cents(r.delta)*10000<=cents(r.daily)*cents(limits.scaleStep));
      assert.ok(-cents(r.delta)*10000<=cents(r.daily)*cents(limits.cutStep));
      if(r.delta>0)up+=cents(r.delta);else down-=cents(r.delta);
    }
    assert.equal(up,down);assert.equal(cents(output.transfer),up);
    assert.equal(total,cents(output.proposed));assert.equal(total,cents(output.current));
    assert.ok(total<=cents(limits.dailyCap));
  }
});
