import {test} from "node:test";
import assert from "node:assert/strict";
import {DEFAULT_GOALS} from "../netlify/lib/ads-engine.mts";
import {strategyDates} from "../netlify/lib/strategy-dates.mts";

const goals = {...DEFAULT_GOALS,hoursFrom:8,hoursTo:21,checkEveryHours:72};
const now = Date.parse("2026-12-16T22:15:00Z");
const review = {next:"2026-12-17T06:24:15.100Z",due:false};

test("30 Sofia dates cross the year boundary and the next review retains its exact instant",()=>{
  const days = strategyDates(goals,review,now);
  assert.equal(days.length,30);
  assert.equal(new Set(days.map(d=>d.day)).size,30);
  assert.deepEqual(days[0],{day:"2026-12-17",first:review.next,last:review.next,count:1,due:false});
  assert.equal(days.at(-1).day,"2027-01-15");
  assert.equal(days.filter(d=>d.count).length,10);
  assert.equal(days[15].first,"2027-01-01T06:24:15.100Z");
  assert.equal(days[1].first,null);
  assert.equal(days[1].last,null);
});

test("after closing the first slot shifts overnight, subsequent intervals use that new opening",()=>{
  const g = {...goals,checkEveryHours:5};
  const days = strategyDates(g,{next:"2026-12-17T19:00:00Z",due:false},now);
  assert.equal(days[0].count,0);
  assert.deepEqual(days[1],{day:"2026-12-18",count:3,first:"2026-12-18T06:00:00.000Z",last:"2026-12-18T16:00:00.000Z",due:false});
  assert.equal(days[2].first,"2026-12-19T06:00:00.000Z");
});

test("only today's due slot is flagged, including when a previously due review is still waiting",()=>{
  const clock = Date.parse("2026-12-17T08:12:34Z");
  const days = strategyDates({...goals,checkEveryHours:1},{...review,due:true},clock);
  assert.equal(days.filter(d=>d.due).length,1);
  assert.equal(days[0].due,true);
  assert.equal(days[0].count,11);
  assert.equal(days[0].first,new Date(clock).toISOString());
  assert.equal(days[0].last,"2026-12-17T18:12:34.000Z");
  assert.equal(days[1].count,13);
  assert.equal(strategyDates(goals,{...review,due:true},now).some(d=>d.due),false);
});

test("in spring and autumn a full-day hourly schedule counts 23 and 25 real hours",()=>{
  const g={...goals,hoursFrom:0,hoursTo:24,checkEveryHours:1};
  for(const [next,day,count,last] of [
    ["2026-03-28T22:00:00Z","2026-03-29",23,"2026-03-29T20:00:00.000Z"],
    ["2026-10-24T21:00:00Z","2026-10-25",25,"2026-10-25T21:00:00.000Z"],
  ]){
    const days=strategyDates(g,{next,due:true},Date.parse(next));
    assert.deepEqual(days[0],{day,first:new Date(next).toISOString(),last,count,due:true});
    assert.equal(days[1].count,24);
    assert.equal(days.reduce((n,d)=>n+d.count,0),count+24*29);
  }
});

test("a missing 03:00 Sofia opening never fabricates a spring review",()=>{
  const g={...goals,hoursFrom:3,hoursTo:4,checkEveryHours:1};
  const next="2026-03-28T01:00:00Z";
  const days=strategyDates(g,{next,due:true},Date.parse(next));
  assert.equal(days[0].count,1);
  assert.equal(days[1].day,"2026-03-29");
  assert.equal(days[1].count,0);
  assert.equal(days[2].first,"2026-03-30T00:00:00.000Z");
});

test("manual mode, invalid input and a first review outside the calendar leave all days blank",()=>{
  const blank=strategyDates(goals,null,now);
  assert.equal(blank.length,30);
  assert.ok(blank.every(r=>!r.due && !r.count && r.first===null && r.last===null));
  for(const next of ["not a timestamp","2026-12-17","2027-01-16T08:00:00Z","2026-12-17T10:00:00"])
    assert.deepEqual(strategyDates(goals,{next,due:false},now),blank);
  for(const changes of [{hoursTo:7},{hoursFrom:-1},{hoursTo:25},{hoursFrom:NaN},
    {checkEveryHours:0},{checkEveryHours:-1},{checkEveryHours:Infinity},{checkEveryHours:169}])
    assert.deepEqual(strategyDates({...goals,...changes},review,now),blank);
  assert.deepEqual(strategyDates(null,review,now),blank);
  assert.deepEqual(strategyDates(goals,{},now),blank);
  assert.equal(strategyDates(goals,review,NaN).length,30);
});
