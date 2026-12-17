import "./fixtures/local-only.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { NetlifyDB } from "@netlify/database-dev";
import { closeDatabase, q, setSetting } from "../netlify/lib/db.mts";
import { withCompany } from "../netlify/lib/tenant.mts";
import { saveToken } from "../netlify/lib/meta.mts";
import api from "../netlify/functions/manager-inbox.mts";

const db = new NetlifyDB({logger:()=>{}});
const env = {NETLIFY_DB_URL:undefined,SECRET_KEY:"local-fake-key-".repeat(3),META_API_URL:"https://meta.test"};
const previous = Object.fromEntries(Object.keys(env).map(key=>[key,process.env[key]]));
const params = "account=act_111&images=review";
const request = (query=params,role="admin",method="GET") => api(new Request("https://orderdesk.test/api/manager-inbox?"+query,{
  method,headers:{cookie:"pr_s=mock-"+role,"content-type":"application/json"}
}),{});
const sample = "https://scontent.xx.fbcdn.net/example.jpg?abc=1&abc=2";
function graphMock(t,data,status=200) {
  const calls=[];
  t.mock.method(globalThis,"fetch",async (url,options)=>{
    calls.push({url:new URL(url),method:options.method});
    return new Response(JSON.stringify(data),{status});
  });
  return calls;
}

test.before(async()=>{
  Object.assign(process.env,{...env,NETLIFY_DB_URL:await db.start()});
  await db.applyMigrations(new URL("../netlify/database/migrations/",import.meta.url).pathname);
  await q("INSERT INTO companies(id,name) VALUES(2,'Second')");
  for (const role of ["admin","staff"]) {
    const [u]=await q("INSERT INTO users(company_id,email,role,password_hash) VALUES(1,$1,$2,'test') RETURNING id",
      [role+"@example.test",role]);
    await q("INSERT INTO sessions(token_hash,user_id,expires_at) VALUES($1,$2,now()+interval '1 hour')",
      [createHash("sha256").update("mock-"+role).digest("hex"),u.id]);
  }
  await q(`INSERT INTO meta_accounts(company_id,id,currency,timezone) VALUES
    (1,'act_111','USD','Europe/Sofia'),(1,'act_222','EUR','Europe/Sofia'),
    (1,'act_333','EUR','Europe/Sofia'),(2,'act_111','EUR','Europe/Sofia'),(2,'act_444','EUR','Europe/Sofia')`);
  await setSetting("ads@1",{accounts:{act_111:{managed:true},act_222:{managed:false},act_333:{managed:true},act_444:{managed:true}}});
  await withCompany(1,()=>saveToken("fake-token",{id:"789",name:"Test"}));
  await q(`INSERT INTO ads_drafts(id,company_id,account_id,status,image_hash) VALUES
    (1,1,'act_111','draft','draft-hash'),(2,1,'act_111','ready','queued'),
    (3,1,'act_222','draft','another'),(4,2,'act_111','draft','foreign')`);
  await q(`INSERT INTO ads_ideas(company_id,account_id,status,draft_id,image_hash,nova) VALUES
    (1,'act_111','ready',1,'draft-hash',false),(1,'act_111','ready',2,'queued',false),
    (1,'act_111','ready',3,'another',false),(1,'act_111','ready',4,'foreign',false),
    (1,'act_111','ready',1,'changed-image',false),(1,'act_111','review',null,'not-visible',true),
    (1,'act_111','review',null,'banner',false),(1,'act_111','review',null,'banner',false),
    (1,'act_111','review',null,'unsafe',false),(1,'act_111','review',null,null,false),
    (1,'act_111','review',null,'bad/hash',false),(1,'act_111','rejected',null,'removed',false),
    (1,'act_222','review',null,'wrong-profile',false),(2,'act_111','review',null,'private',false)`);
  await q(`INSERT INTO ads_ideas(company_id,account_id,status,image_hash,created_at)
    VALUES(1,'act_333','review','outside',now()-interval '2 days')`);
  await q(`INSERT INTO ads_ideas(company_id,account_id,status)
    SELECT 1,'act_333','launched' FROM generate_series(1,80)`);
});
test.after(async()=>{
  await closeDatabase();
  await db.stop();
  for (const [k,v] of Object.entries(previous)) {
    if (v===undefined) delete process.env[k]; else process.env[k]=v;
  }
});

test("one read for visible local review hashes only, no writes, no unsafe URLs or token in response",async t=>{
  const before=await q("SELECT * FROM ads_ideas ORDER BY id");
  const calls=graphMock(t,{data:[
    {hash:"banner",url:sample},{hash:"draft-hash",url:"https://video.cdninstagram.com/banner.jpg"},
    {hash:"not-asked",url:sample},{hash:"foreign",url:sample},
    ...["http://a.fbcdn.net/test","https://fbcdn.net.attacker.test/","https://evilfbcdn.net/",
      "https://x@fbcdn.net/","https://fbcdn.net:444/","https://fbcdn.net/?access_token=fake-token",
      "file:///test","javascript:test","bad"].map(url=>({hash:"unsafe",url}))
  ],paging:{next:"https://meta.test/not-used"}});
  const response=await request(params,"staff");
  assert.equal(response.status,200);
  assert.equal(response.headers.get("cache-control"),"no-store");
  assert.deepEqual(await response.json(),{account:"act_111",images:{banner:sample,"draft-hash":"https://video.cdninstagram.com/banner.jpg"}});
  assert.equal(calls.length,1);
  const [{url,method}]=calls;
  assert.equal(method,"GET");assert.equal(url.origin,"https://meta.test");
  assert.match(url.pathname,/\/act_111\/adimages$/);
  assert.equal(url.searchParams.get("fields"),"hash,url");
  assert.deepEqual(JSON.parse(url.searchParams.get("hashes")).sort(),["banner","draft-hash","unsafe"]);
  assert.deepEqual(await q("SELECT * FROM ads_ideas ORDER BY id"),before);
  assert.deepEqual(await q("SELECT * FROM settings WHERE key LIKE 'manager-inbox-%'"),[]);
});

test("no Meta call on client hash input, inaccessible profiles or an empty visible queue",async t=>{
  const calls=graphMock(t,{data:[]});
  assert.equal((await request(params,"none")).status,401);
  assert.equal((await request(params,"admin","POST")).status,405);
  for (const extra of ["&hashes=foreign","&images=review","&account=act_222","&refresh=1"])
    assert.equal((await request(params+extra)).status,400);
  assert.equal((await request("account=act_111&images=all")).status,400);
  assert.equal((await request("account=act_222&images=review")).status,404);
  assert.equal((await request("account=act_444&images=review")).status,404);
  assert.deepEqual(await (await request("account=act_333&images=review")).json(),{account:"act_333",images:{}});
  assert.equal(calls.length,0);
});

test("Meta failure is sanitized and never retried",async t=>{
  const calls=graphMock(t,{error:{message:"private fake-token"}},503);
  const res=await request();
  assert.equal(res.status,502);
  assert.doesNotMatch(await res.text(),/private|fake-token/);
  assert.equal(calls.length,1);
});
