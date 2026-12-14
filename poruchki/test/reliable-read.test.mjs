import test from "node:test";
import assert from "node:assert/strict";
import {checkStats,orderPage,outdated,readAgain} from "../netlify/lib/reliable-read.mts";

test("intermittent failure succeeds after two bounded retries",async()=>{
  let count=0;const delays=[];
  const data=await readAgain(async()=>{if(++count<3)throw Error("upstream_error");return 42},Date.now()+10000,async d=>{delays.push(d)});
  assert.equal(data,42);assert.equal(count,3);assert.ok(delays[0]<delays[1]);
});
test("no request storm on permanent errors or expired deadlines",async()=>{
  for(const [code,expected] of [[401,1],[190,1],[403,1],[429,1],[502,3],[2,3]]){
    let n=0;
    await assert.rejects(readAgain(async()=>{n++;throw Object.assign(Error("test"),{code})},Date.now()+5000,async()=>{}));
    assert.equal(n,expected);
  }
  await assert.rejects(readAgain(async()=>42,0));
});
test("only an explicit empty page is zero orders",()=>{
  for(const d of [null,{}, {items:[]},{items:[],totalCount:1},{items:[{}],totalCount:1},{items:[],totalCount:0,error:"upstream_error"}]){
    assert.throws(()=>orderPage(d,0,50));
  }
  assert.equal(orderPage({items:[],totalCount:0},0,50).totalCount,0);
  assert.equal(orderPage({items:[{id:10}],totalCount:51},50,50).totalCount,51);
});
test("reject disappearing daily spend, preserve a true zero with no prior spend",()=>{
  const from="2026-12-13",to="2026-12-14",known=[{day:to}],r={date_start:to,ad_id:"A",spend:"4.50"};
  for(const rows of [[],[{...r,spend:0}],[{...r,date_start:from}],[{...r,spend:null}],[{...r,spend:"N/A"}]]){
    assert.throws(()=>checkStats(rows,known,from,to));
  }
  checkStats([],[],from,to);checkStats([r],known,from,to);
});
test("order and Meta freshness needs an actual success with no subsequent error",()=>{
  const now=Date.now(),synced_at=new Date(now).toISOString();
  assert.equal(outdated({synced_at},now),false);
  assert.equal(outdated({synced_at,last_error:"intermittent"},now),true);
  assert.equal(outdated({synced_at},now+10800001),true);
  assert.equal(outdated({},now),true);
});import {readPenalty} from "../netlify/lib/reliable-read.mts";
test("rate limits back off by account and reset after inactivity",()=>{
  let state=null,now=0;
  for(const minutes of [10,20,40,60,60]){
    state=readPenalty({code:80004},state,now);
    assert.equal(state.until-now,minutes*60000);now=state.until;
  }
  assert.equal(readPenalty({code:429},state,now+4*3600000).count,1);
  assert.equal(readPenalty({code:190},state),null);
});
