import test from "node:test";
import assert from "node:assert/strict";
import { callbackDisposition } from "../lib/zadarma.mjs";
const args={key:"test",secret:"test",phone:"+359888123456",startedAt:"2026-12-22T09:17:00Z"};
const row={id:"123",to:359888123456,callstart:"2026-12-22 11:17:30",disposition:"no answer",billseconds:0};
function fetcher(stats){return async url=>url.includes("timezone")?Response.json({status:"success",datetime:"2026-12-22 11:30:00",unixtime:Date.parse("2026-12-22T09:30:00Z")/1000}):Response.json({status:"success",stats});}
test("exact CDR destination/time and account time zone",async()=>{
  for(const [disposition,outcome] of [["no answer","no-answer"],["busy","busy"],["call failed","call_error"],["answered","answered"]]){
    assert.equal((await callbackDisposition({...args,fetchImpl:fetcher([{...row,disposition}])})).outcome,outcome);
  }
});
test("no guessing on absent, old, unrelated, or ambiguous records",async()=>{
  for(const rows of [[],[{...row,to:359888123455}],[{...row,callstart:"2026-12-22 10:17:30"}],[row,{...row,id:"456"}],[{...row,disposition:"unknown"}]]){
    assert.equal(await callbackDisposition({...args,fetchImpl:fetcher(rows)}),null);
  }
});
