import test from 'node:test';
import assert from 'node:assert/strict';
import {dueReview,reviewActions} from '../netlify/lib/review-window.mts';
import {cleanGoals} from '../netlify/lib/ads-engine.mts';
test("72 hours elapsed, no five-minute early trigger",()=>{
 const last="2026-12-10T12:00:00Z",now=Date.parse(last)+72*3600000;
 assert.equal(cleanGoals({checkEveryHours:72}).checkEveryHours,72);
 assert.ok(!dueReview(last,72,now-1));assert.ok(dueReview(last,72,now));
});
test("parent budgets respect protected entries, sparse results and unknown cost",()=>{
 const ad={on:true,id:"a",campaign_id:"c",ageH:73,entry:{tag:"utm_id"},orders:20};
 const good={id:"a",orders:20,stress:5,taken:18,returned:2};
 const run=(a={},f={},to=20)=>reviewActions([{level:"campaign",kind:"budget",id:"c",reason:"test",from:15,to}],[{...ad,...a}],{details:[{...good,...f}]},false,3).length;
 assert.equal(run(),1);assert.equal(run({entry:{hold:true}},{},10),0);
 assert.equal(run({ageH:70}),0);assert.equal(run({},{stress:-1}),0);
 assert.equal(run({},{unknown:1}),0);assert.equal(run({},{estimated:1}),0);
 assert.equal(run({},{taken:17}),0);assert.equal(run({estimated:true},{},10),0);
});
