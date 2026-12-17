import test from "node:test";
import assert from "node:assert/strict";
import { addDays } from "../netlify/lib/dates.mts";
import { adTrends, compareAdTrends } from "../netlify/lib/ad-trends.mts";
import { withCompany } from "../netlify/lib/tenant.mts";

// The spring DST change is inside the comparison. Meta stores daily link clicks.
const today="2026-03-31";
const sample=()=>Array.from({length:6},(_,i)=>({
  id:"100",name:"Cards",active:true,changed:null,day:addDays(today,i-6),spend:i<3?10:12.5,
  impressions:1000,clicks:i<3?20:16,meta:1,
}));
const trend=(days,rate=1,hold="")=>compareAdTrends(days,today,rate,hold)[0];

test("compare weighted CTR, attributed purchases and costs in EUR, ignoring today and days outside the window",()=>{
  const days=sample();
  const extra=day=>({...days[0],day,spend:99999});
  days[0].impressions=500;
  days[1].impressions=1500;
  const r=trend([extra(today),extra("2026-03-24"),...days.reverse()],2);
  assert.deepEqual(r.previous,{days:3,spend:15,impressions:3000,clicks:60,meta:3,ctr:2,cpa:5,cpc:0.25});
  assert.deepEqual(r.current,{days:3,spend:18.75,impressions:3000,clicks:48,meta:3,ctr:1.6,cpa:6.25,cpc:0.39});
  assert.deepEqual(r.change,{spend:25,impressions:0,clicks:-20,meta:0,ctr:-20,cpa:25,cpc:56.25});
  assert.equal(r.signal,"fatigue");
});
test("no fatigue for a solitary indicator, high frequency alone or a single poor day",()=>{
  const days=sample();
  assert.equal(trend(days.map(d=>({...d,spend:10}))).signal,"watch");
  assert.equal(trend(days.map(d=>({...d,clicks:20}))).signal,"watch");
  assert.equal(trend(days.map(d=>({...d,clicks:20,spend:10,reach:10}))).signal,"stable");
  [20,20,5].forEach((n,i)=>days[3+i].clicks=n);
  assert.equal(trend(days).signal,"watch");
});
test("zero denominators stay null, and missing days or small samples cannot generate fatigue",()=>{
  const days=sample();
  const r=trend(days.slice(3));
  assert.equal(r.previous.ctr,null);
  assert.equal(r.previous.cpa,null);
  assert.equal(r.previous.cpc,null);
  assert.ok(Object.values(r.change).every(x=>x===null));
  assert.equal(r.signal,"insufficient");
  for(const rows of [days.slice(1),days.map(d=>({...d,impressions:499})),days.map(d=>({...d,clicks:9})),
      days.map((d,i)=>i===4?{...d,meta:0}:d),days.map((d,i)=>i===0?{...d,spend:0}:d)]){
    assert.equal(trend(rows).signal,"insufficient");
  }
  assert.equal(trend(days.map((d,i)=>i>=3?{...d,meta:0}:d)).change.cpa,null);
  assert.deepEqual(compareAdTrends(days,today,0),[]);
});
test("per-ad separation, same ID after creative swap, inactive ad and stale source",()=>{
  const days=sample();
  const second=days.map(d=>({...d,id:"200",spend:30,changed:"2026-03-25"}));
  const rows=compareAdTrends([...days,...second],today,1);
  assert.deepEqual(rows.map(x=>[x.id,x.signal,x.current.spend]),[["200","insufficient",90],["100","fatigue",37.5]]);
  assert.match(rows[0].reason,/сменена/);
  assert.equal(trend(days.map(d=>({...d,active:false}))).signal,"insufficient");
  assert.equal(trend(days.map(d=>({...d,changed:"2026-03-24"}))).signal,"fatigue");
  assert.equal(trend(days,1,"stale").signal,"insufficient");
});

test("read-only DB comparison isolates companies and accounts, validates local midnight, full sync and FX",async()=>{
  const {NetlifyDB}=await import("@netlify/database-dev");
  const db=new NetlifyDB({logger:()=>{}});
  const old=process.env.NETLIFY_DB_URL;
  process.env.NETLIFY_DB_URL=await db.start();
  const {q,closeDatabase}=await import("../netlify/lib/db.mts");
  try{
    await db.applyMigrations(new URL("../netlify/database/migrations/",import.meta.url).pathname);
    const now=Date.parse("2026-03-30T21:15:00Z");
    const timestamp=new Date(now-300000).toISOString();
    await q("INSERT INTO settings (key,value) VALUES ('fx', $1::jsonb) ON CONFLICT (key) DO UPDATE SET value=excluded.value",
      [JSON.stringify({rates:{HUF:400}})]);
    await q(`INSERT INTO meta_accounts (company_id,id,currency,timezone,synced_at,full_at) VALUES
      (1,'one','HUF','Europe/Sofia',$1,$1), (2,'one','EUR','Europe/Sofia',$1,$1), (1,'two','EUR','America/New_York',$1,$1)`,[timestamp]);
    await q(`INSERT INTO meta_objects (company_id,id,level,account_id,name,effective_status) VALUES
      (1,'100','ad','one','Visible','ACTIVE'),(2,'100','ad','one','Private','ACTIVE'),(1,'200','ad','two','Second','ACTIVE')`);
    for(const d of sample()){
      await q(`INSERT INTO meta_stats (company_id,ad_id,account_id,day,impressions,clicks,purchases,spend) VALUES
        (1,'100','one',$1,1000,$2,1,$3),(2,'100','one',$1,1000,$2,1,10000),(1,'200','two',$1,1000,$2,1,50)`,[d.day,d.clicks,d.spend*400]);
    }
    await q(`INSERT INTO meta_stats (company_id,ad_id,account_id,day,spend) VALUES (1,'100','one',$1,1000000)`,[today]);
    const read=(account="one",co=1)=>withCompany(co,()=>adTrends(account,now));
    await assert.rejects(adTrends("one",now),/no company/);
    const one=await read();
    assert.deepEqual(one.previous,{from:"2026-03-25",to:"2026-03-27"});
    assert.deepEqual(one.current,{from:"2026-03-28",to:"2026-03-30"});
    assert.equal(one.fresh,true);
    assert.equal(one.timezone,"Europe/Sofia");
    assert.deepEqual(one.rows.map(r=>[r.name,r.current.spend,r.signal]),[["Visible",37.5,"fatigue"]]);
    assert.deepEqual((await read("one",2)).rows.map(r=>r.name),["Private"]);
    const two=await read("two");
    assert.equal(two.aligned,true);
    assert.equal(two.current.to,"2026-03-29");
    assert.equal(two.rows[0].current.spend,150);
    assert.equal(two.rows[0].previous.days,2);
    assert.deepEqual((await read("one",3)).rows,[]);
    const edit=(sql)=>q("UPDATE meta_accounts SET "+sql+" WHERE company_id=1 AND id='one'");
    await edit("synced_at=synced_at-interval '20 minutes'");
    assert.equal((await read()).fresh,false); // local midnight has passed since the previous sync
    await edit("synced_at=full_at, full_at=full_at-interval '37 hours'");
    const held=await read();
    assert.equal(held.fresh,false);
    assert.equal(held.rows[0].signal,"insufficient");
    await edit("full_at=synced_at, currency='XYZ'");
    assert.match((await read()).reason,/курс/);
    await edit("currency='EUR', timezone='Invalid/Zone'");
    assert.equal((await read()).aligned,false);
    assert.deepEqual((await read()).rows,[]);
  } finally {
    await closeDatabase();
    await db.stop();
    if(old===undefined)delete process.env.NETLIFY_DB_URL;
    else process.env.NETLIFY_DB_URL=old;
  }
});
