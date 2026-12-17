import test from "node:test";
import assert from "node:assert/strict";
import {NetlifyDB} from "@netlify/database-dev";
import {q,closeDatabase} from "../netlify/lib/db.mts";
import {withCompany,enterShops} from "../netlify/lib/tenant.mts";
import {orderTrace} from "../netlify/lib/order-trace.mts";

// Three completed Sofia days containing the spring clock change.
const now=Date.parse("2026-03-30T21:15:00Z");
const at="2026-03-30T13:00:00Z";
const db=new NetlifyDB({logger:()=>{}});
const previous=process.env.NETLIFY_DB_URL;
const decode=(company=1,account="act_111",shops=null,days=3)=>withCompany(company,async()=>{
  enterShops(shops);
  return orderTrace(account,days,now);
});
const marker={at:1774875600,fbp:"private-browser",fbc:"private-click",ua:"private-agent"};
const direct={extra_id:"301"};
const group={adset:"201"};
let seq=0;
async function sale(number,src,{shop="main",stamp=at,raw={},mk=null,status="pending",lead=null,archived=null}={}){
  const [row]=await q(`INSERT INTO orders(shop,cb_id,order_no,ordered_at,day,cb_status,customer_name,phone,email,src,raw,mk,lead_id,archived_at)
    VALUES($1,$2,$3,$4,($4::timestamptz AT TIME ZONE 'Europe/Sofia')::date,$5,'private-buyer','0000001234','private@example.test',
      $6::jsonb,$7::jsonb,$8::jsonb,$9,$10) RETURNING id`,
    [shop,++seq,number,stamp,status,JSON.stringify({channel:"meta",fine:"meta_ads",page:"/private-url",first:{ad_id:"302"},...src}),
      JSON.stringify({notes:"private-notes",...raw}),mk&&JSON.stringify(mk),lead,archived]);
  return row.id;
}
async function form(sid,utm,{shop="main",mk=null,order=null,known=false,stamp=at}={}){
  const [row]=await q(`INSERT INTO leads(shop,sid,utm,mk,order_id,first_at,last_at,phone,email,known)
    VALUES($1,$2,$3::jsonb,$4::jsonb,$5,$6,$6,'0000001234','private@example.test',$7) RETURNING id`,
    [shop,sid,JSON.stringify(utm),mk&&JSON.stringify(mk),order,stamp,known]);
  return row.id;
}

test.before(async()=>{
  process.env.NETLIFY_DB_URL=await db.start();
  await db.applyMigrations(new URL("../netlify/database/migrations/",import.meta.url).pathname);
  await q("INSERT INTO companies(id,name) VALUES(2,'Second')");
  await q(`INSERT INTO shops(id,label,domain,company_id) VALUES
    ('main','Main','main.test',1),('extra','Extra','extra.test',1),('outside','Outside','other.test',2)`);
  await q(`INSERT INTO meta_accounts(company_id,id,name,currency,timezone,synced_at) VALUES
    (1,'act_111','First','EUR','Europe/Sofia',$1),(2,'act_111','Outside','EUR','Europe/Sofia',$1),
    (1,'act_222','Second','EUR','Europe/Sofia',$1)`,[new Date(now-60000).toISOString()]);
  await q(`INSERT INTO meta_objects(company_id,id,level,account_id,campaign_id,adset_id,name,status,effective_status,info) VALUES
    (1,'101','campaign','act_111',NULL,NULL,'Campaign','ACTIVE','ACTIVE','{}'),
    (1,'201','adset','act_111','101',NULL,'Set','ACTIVE','ACTIVE','{}'),
    (1,'301','ad','act_111','101','201','Banner','ACTIVE','ACTIVE','{"link":"https://main.test/?ref=private-path","url_tags":"utm_content=short&ref=private-tag"}'),
    (1,'302','ad','act_111','101','201','Video','ACTIVE','ACTIVE','{"link":"https://main.test/","url_tags":"od_ad={{ad.id}}"}'),
    (1,'303','ad','act_111','101','201','Archive','ARCHIVED','ARCHIVED','{}'),
    (1,'102','campaign','act_222',NULL,NULL,'Other account','ACTIVE','ACTIVE','{}'),
    (2,'101','campaign','act_111',NULL,NULL,'Outside','ACTIVE','ACTIVE','{}')`);
  await q(`INSERT INTO meta_stats(company_id,ad_id,account_id,day,spend) VALUES
    (1,'301','act_111','2026-03-28',2.30),(1,'301','act_111','2026-03-30',1.45),
    (1,'301','act_111','2026-03-31',400),(2,'301','act_111','2026-03-30',500)`);
  await sale("first",direct,{stamp:"2026-03-27T22:00:00Z"});
  await sale("last",{ad:"302"},{stamp:"2026-03-30T20:59:59.999Z"});
  await sale("past",direct,{stamp:"2026-03-27T21:59:59.999Z"});
  await sale("today",direct,{stamp:"2026-03-30T21:00:00Z"});
  await sale("canceled",direct,{status:"canceled"});
  await sale("archived",direct,{archived:at});
  await sale("google",{...direct,channel:"google_ads"});
  await sale("conflict",{...direct,ad:"302"});
  await sale("remembered",{...direct,later:true});
  await sale("old-ad",{ad_id:"303"});
  await sale("name",{ad:"Banner"},{raw:{od_ad:"301"}});
  await sale("label",{ad:"short"},{raw:{utm:{utm_content:"301"}}});
  await sale("campaign",{campaign:"101"},{raw:{payload:{ad_id:"302"},utm_id:"301 extra"}});
  await sale("extra-shop",direct,{shop:"extra"});
  await sale("other-account",{campaign:"102"});
  await sale("outside",{campaign:"101"},{shop:"outside"});
  const lead=await form("private-visit",{s:"facebook",c:"101"});
  await sale("linked",group,{lead});
  await q(`INSERT INTO visits(shop,sid,source,utm) VALUES
    ('main','private-visit','Facebook','{"aid":"301"}'),('outside','private-visit','Facebook','{"aid":"302"}')`);
  const order=await sale("reverse",group);
  await form("private-reverse",{s:"facebook",aid:"302"},{order});
  await sale("current",group,{mk:marker});
  await form("private-current",{s:"facebook",aid:"301"},{mk:marker});
  await form("private-known",{s:"facebook",aid:"302"},{mk:marker,known:true});
  await form("private-old",{s:"facebook",aid:"302"},{mk:marker,stamp:"2026-03-25T13:00:00Z"});
  await form("private-foreign",{s:"facebook",aid:"302"},{mk:marker,shop:"outside"});
  const reused={...marker,at:marker.at-1};
  await form("private-reused",{s:"facebook",aid:"302"},{mk:reused});
  await sale("reused1",group,{mk:reused});
  await sale("reused2",group,{mk:reused});
});
test.after(async()=>{
  await closeDatabase();
  await db.stop();
  if(previous===undefined)delete process.env.NETLIFY_DB_URL;
  else process.env.NETLIFY_DB_URL=previous;
});

test("Sofia date boundaries, represented orders, direct vs indirect sources and actual spend",async()=>{
  const r=await decode();
  assert.deepEqual([r.from,r.to,r.stale,r.active],["2026-03-28","2026-03-30",false,2]);
  assert.deepEqual(r.counts,{exact:3,label:2,adset:5,campaign:1});
  assert.deepEqual([r.linked,r.orders.length,r.byName,r.byLabel],[11,11,1,1]);
  assert.deepEqual(r.excluded,{conflict:1,older:1,archived:1});
  assert.deepEqual(r.orders.filter(o=>o.kind==="direct").map(o=>o.number).sort(),["extra-shop","first","last"]);
  assert.deepEqual(r.repairs.map(a=>[a.id,a.related,a.spend]),[["301",2,3.75]]);
  assert.equal((await decode(1,"act_111",null,7)).linked,12);
  const stale=await withCompany(1,()=>orderTrace("act_111",3,now+4*3600000));
  assert.equal(stale.stale,true);
  assert.equal(stale.repairs[0].spend,null);
  await assert.rejects(decode(1,"act_111",null,1),e=>e.status===400);
});

test("supplemental order and same-session evidence are distinct, ambiguous forms never become exact",async()=>{
  const r=await decode();
  const byNo=Object.fromEntries(r.orders.map(o=>[o.number,[o.evidence,o.candidate]]));
  assert.deepEqual(r.evidence,{store:2,form:3,ambiguous:2,none:1});
  for(const key of ["name","label"])assert.deepEqual(byNo[key],["store","301"]);
  for(const key of ["linked","current"])assert.deepEqual(byNo[key],["form","301"]);
  assert.deepEqual(byNo.reverse,["form","302"]);
  for(const key of ["reused1","reused2"])assert.deepEqual(byNo[key],["ambiguous",""]);
  assert.deepEqual(byNo.campaign,["none",""]);
  assert.doesNotMatch(JSON.stringify(r),/private|0000001234|example\.test|"(?:mk|src|raw|utm|fbp|fbc|phone|email|tags|sid|link|customer_name)":/i);
});

test("tenant, account and shop scoping and non-mutating reads",async()=>{
  const snapshot=()=>q(`SELECT
    (SELECT jsonb_agg(o ORDER BY o.id) FROM orders o) AS orders,
    (SELECT jsonb_agg(l ORDER BY l.id) FROM leads l) AS leads,
    (SELECT jsonb_agg(v ORDER BY v.shop,v.sid) FROM visits v) AS visits,
    (SELECT jsonb_agg(a ORDER BY a.company_id,a.id) FROM meta_objects a) AS objects,
    (SELECT count(*) FROM ads_actions) AS actions`);
  const before=await snapshot();
  await assert.rejects(orderTrace("act_111",3,now),/no company/);
  await assert.rejects(decode(2,"act_222"),e=>e.status===404);
  assert.deepEqual((await decode(2)).orders.map(o=>o.number),["outside"]);
  assert.deepEqual((await decode(1,"act_222")).orders.map(o=>o.number),["other-account"]);
  assert.deepEqual((await decode(1,"act_111",["extra"])).orders.map(o=>o.number),["extra-shop"]);
  assert.equal((await decode(1,"act_111",[])).linked,0);
  assert.equal((await decode()).linked,11);
  assert.deepEqual(await snapshot(),before);
});

test("entry roles close at Sofia midnight and banner memory counts the first two hours of spend day",async()=>{
  const {entryReport}=await import("../netlify/lib/entry-ads.mts");
  const {bannerMemory}=await import("../netlify/lib/banner-memory.mts");
  const {sofiaDay,addDays}=await import("../netlify/lib/dates.mts");
  const r=await withCompany(1,()=>entryReport("act_111","2026-03-30"));
  assert.equal(r.get("301").closed,3);
  assert.equal(r.get("302").closed,1);
  const day=addDays(sofiaDay(Date.now()),-1);
  await q(`INSERT INTO meta_objects(company_id,id,level,account_id,campaign_id,adset_id,name,status,effective_status,info)
    VALUES(1,'320','ad','act_111','101','201','Midnight','ACTIVE','ACTIVE','{"image_hash":"example","link":"https://main.test/"}')`);
  await q("INSERT INTO meta_stats(company_id,ad_id,account_id,day,spend) VALUES(1,'320','act_111',$1,10)",[day]);
  const [{stamp}]=await q("SELECT ($1::date + time '00:01') AT TIME ZONE 'Europe/Sofia' AS stamp",[day]);
  await sale("midnight",{ad_id:"320"},{stamp});
  const memory=await withCompany(1,()=>bannerMemory("act_111","EUR","bg",8));
  assert.equal(memory.rows.find(x=>x.id==="320").orders,1);
});
