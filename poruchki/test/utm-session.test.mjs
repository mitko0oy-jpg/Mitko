import test from "node:test";
import assert from "node:assert/strict";
import { NetlifyDB } from "@netlify/database-dev";
import { savePing, cleanPing } from "../netlify/lib/visits.mts";
import { saveLead, cleanLead } from "../netlify/lib/leads.mts";
import { srcOf } from "../netlify/lib/attribution.mts";
import { exactAd } from "../netlify/lib/ad-source.mts";
import { q, closeDatabase } from "../netlify/lib/db.mts";

const A = "120000000000000111", B = "120000000000000112";
const known = new Set([A, B]);
const database = new NetlifyDB({logger: () => {}});
const previous = process.env.NETLIFY_DB_URL;

test.before(async () => {
  process.env.NETLIFY_DB_URL = await database.start();
  await database.applyMigrations(new URL("../netlify/database/migrations/", import.meta.url).pathname);
  await q("INSERT INTO shops(id,label,domain,company_id) VALUES ('first','First','first.test',1),('other','Other','other.test',1)");
});
test.after(async () => {
  await closeDatabase();
  await database.stop();
  if (previous === undefined) delete process.env.NETLIFY_DB_URL;
  else process.env.NETLIFY_DB_URL = previous;
});

async function post(sid,utm,{shop="first",source="Facebook",page="/offer",stage="browsing"}={}) {
  await savePing(shop, cleanPing({sid,utm,source,page,stage}), {});
  await saveLead(shop, cleanLead({sid,utm,page,email:"test@example.test"}));
}
async function get(sid,shop="first") {
  const [row] = await q(`SELECT v.utm AS vutm,v.source AS vsource,v.landing,v.reached,
      l.utm,l.page,l.hits FROM leads l JOIN visits v USING (shop,sid)
      WHERE l.shop=$1 AND l.sid=$2`, [shop,sid]);
  return row;
}

test("complementary beacons fill missing fields in either order with no loss on a partial retry", async () => {
  const tagged = {s:"facebook",c:"cards",id:"1001"};
  const extra = {aid:A,m:"paid",ck:"fbclid"};
  for (const [sid,a,b] of [["partial01",tagged,extra],["partial02",extra,tagged]]) {
    await post(sid,a);
    await post(sid,b,{page:"/checkout",stage:"filling"});
    await post(sid,null,{page:"/done"});
    await post(sid,a,{page:"/done"});
    const row=await get(sid);
    for (const utm of [row.vutm,row.utm]) assert.deepEqual(utm,{...tagged,...extra});
    assert.equal(exactAd(srcOf(row),known),A);
    assert.deepEqual([row.landing,row.page,row.reached,row.hits],["/offer","/done","filling",4]);
  }
});

test("same session conflicts suppress IDs and attribution labels even after a retry",async()=>{
  const first={s:"facebook",m:"paid",ck:"fbclid",aid:A,id:"1001",c:"cards",t:"literature",n:"one"};
  const differences=[{aid:B},{id:"1002"},{s:"tiktok"},{m:"organic"},{ck:"gclid"},
    {c:"gels"},{t:"math"},{n:"two"},{conflict:true}];
  for (const [i,second] of differences.entries()) {
    const sid="conflict"+i;
    await post(sid,first);
    await post(sid,second);
    await post(sid,first);
    const row=await get(sid);
    for (const u of [row.vutm,row.utm])
      assert.deepEqual(u,{s:"facebook",m:"paid",ck:"fbclid",conflict:true});
    assert.equal(srcOf(row).ad_conflict,true);
    assert.equal(exactAd(srcOf(row),known),"");
  }
});

test("remembered clicks cannot become exact, in either arrival order",async()=>{
  const current={aid:A,s:"facebook"};
  const prior={later:true,s:"facebook"};
  for (const [sid,a,b] of [["earlier01",prior,current],["earlier02",current,prior]]) {
    await post(sid,a);
    await post(sid,b);
    const row=await get(sid);
    for(const u of [row.vutm,row.utm])assert.deepEqual(u,{s:"facebook",later:true,conflict:true});
    assert.equal(exactAd(srcOf(row),known),"");
  }
  await post("earlier03",prior);
  await post("earlier03",{later:true,aid:A});
  const row=await get("earlier03");
  assert.deepEqual(row.utm,prior);
  assert.deepEqual(row.vutm,prior);
  await post("earlier04",{later:true});
  await post("earlier04",current);
  assert.equal(exactAd(srcOf(await get("earlier04")),known),"");
});

test("a conflicting visit source prevents attribution, while another shop or tab stays independent", async()=>{
  await post("isolate01",null);
  await post("isolate01",{aid:A,s:"facebook"});
  await post("isolate01",{aid:B,s:"facebook"},{shop:"other"});
  await post("isolate02",{aid:A,s:"facebook"});
  assert.equal(exactAd(srcOf(await get("isolate01")),known),A);
  await post("isolate01",null,{source:"TikTok"});
  const row=await get("isolate01");
  assert.equal(row.vutm.conflict,true);
  assert.equal(row.vsource,"Facebook");
  assert.equal(exactAd(srcOf(row),known),"");
  assert.equal(exactAd(srcOf(await get("isolate01","other")),known),B);
  assert.equal(exactAd(srcOf(await get("isolate02")),known),A);
});
