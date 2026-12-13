import test from "node:test";
import assert from "node:assert/strict";
import {NetlifyDB} from "@netlify/database-dev";
import {closeDatabase} from "../netlify/lib/db.mts";
import {withCompany} from "../netlify/lib/tenant.mts";
import {addDays,sofiaDay} from "../netlify/lib/dates.mts";
import {saveCall,saveReview,callDetail,setHandled,supervisorReport,callStats} from "../netlify/lib/calls.mts";

test("late AI judgement, resolution, company, store, test and date isolation", async()=>{
  const db=new NetlifyDB({logger:()=>{}});
  process.env.NETLIFY_DB_URL=await db.start();
  globalThis.Netlify={env:{get:k=>process.env[k]}};
  const day=sofiaDay(Date.now()-86400000);
  const scope=new URLSearchParams({from:day,to:day,shop:"bg"});
  const call={ext_id:"cc_test_a",shop:"bg",started_at:day+"T09:00:00Z",kind:"feedback",talked:true,outcome:"declined"};
  const review={natural:5,clear:4,correct:4,issues:[{kind:"pushy",quote:"А може ли още...",fix:"Приключи след отказ."}]};
  try {
    await db.applyMigrations("netlify/database/migrations");
    await withCompany(2,()=>saveCall({...call,review}));
    await withCompany(1,async()=>{
      await saveCall({...call,ext_id:"cc_test_b",review,shop:"other"});
      await saveCall({...call,ext_id:"cc_test_prior",review,started_at:addDays(day,-1)+"T09:00:00Z"});
      await saveCall({...call,ext_id:"cc_test_hidden",review,kind:"test"});
      await saveCall({...call,ext_id:"cc_test_hidden"});
      const {id}=await saveCall(call);
      const before=await supervisorReport(scope);
      assert.equal(before.calls,1);
      assert.equal(before.open,0);
      assert.equal(before.previous.flagged,1);
      assert.equal(before.previous.from,addDays(day,-1));
      await saveReview(call.ext_id,review);
      const flagged=await supervisorReport(scope);
      assert.equal(flagged.open,1);
      assert.equal(flagged.queue[0].reason,"Натиск за покупка");
      assert.equal((await callDetail(id)).call.attention,true);
      assert.equal((await callStats(scope)).total.attention,1);
      await setHandled(id,true,"owner");
      const closed=await supervisorReport(scope);
      assert.equal(closed.open,0);
      assert.equal(closed.problems[0].n,1);
      assert.equal(closed.problems[0].open,0);
      await setHandled(id,false,"owner");
      assert.equal((await supervisorReport(scope)).open,1);
    });
  } finally {await closeDatabase();await db.stop()}
});
