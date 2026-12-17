import "./fixtures/local-only.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { NetlifyDB } from "@netlify/database-dev";
import { closeDatabase, q, setSetting } from "../netlify/lib/db.mts";
import { withCompany } from "../netlify/lib/tenant.mts";
import { addDay, sofiaDay } from "../netlify/lib/ads.mts";
import { refreshManagerInboxes } from "../netlify/lib/manager-inbox.mts";
import api from "../netlify/functions/manager-inbox.mts";

const db = new NetlifyDB({ logger: () => {} });
const previous = process.env.NETLIFY_DB_URL;
const today = sofiaDay();
const last = new Date(Date.now() - 60000).toISOString();
const account = "act_111";
const key = "manager-inbox-v2:act_111@1";
const warm = (remaining = 60000) => withCompany(1, () => refreshManagerInboxes(Date.now() + remaining));
const snapshots = () => q("SELECT key,value FROM settings WHERE key LIKE 'manager-inbox-v2:%' ORDER BY key");
function request(role = "admin", params = "account=" + account, method = "GET") {
  return api(new Request("https://orderdesk.test/api/manager-inbox?" + params, {
    method, headers: { cookie: "pr_s=mock-" + role, "content-type": "application/json" },
  }), {});
}
async function load(params, role) {
  const response = await request(role, params);
  const data = await response.json();
  assert.equal(response.status, 200, JSON.stringify(data));
  assert.equal(response.headers.get("cache-control"), "no-store");
  return data;
}
function configure(mode = "semi", managed = true, goals = {}) {
  return setSetting("ads@1", { copyRules: "private-copy-rules", accounts: {
    act_111: { mode, managed, shop: "main", goals: { lookbackDays: 5, minActiveAds: 0, ...goals } },
    act_222: { mode: "semi", managed: true }, act_333: { mode: "semi", managed: false },
  } });
}

test.before(async () => {
  process.env.NETLIFY_DB_URL = await db.start();
  await db.applyMigrations(new URL("../netlify/database/migrations/", import.meta.url).pathname);
  await q("INSERT INTO companies(id,name) VALUES(2,'Second')");
  await q("INSERT INTO shops(id,label,domain,company_id,synced_at) VALUES ('main','Main','main.test',1,now())");
  for (const role of ["admin", "staff", "partner", "other"]) {
    const [user] = await q("INSERT INTO users(company_id,email,role,password_hash,shops) VALUES($1,$2,$3,'test',$4) RETURNING id",
      [role === "other" ? 2 : 1, role + "@example.test", role === "other" ? "admin" : role, role === "partner" ? ["main"] : null]);
    await q("INSERT INTO sessions(token_hash,user_id,expires_at) VALUES ($1,$2,now()+interval '1 hour')",
      [createHash("sha256").update("mock-" + role).digest("hex"), user.id]);
  }
  await q(`INSERT INTO meta_accounts(company_id,id,currency,timezone,synced_at,full_at) VALUES
    (1,'act_111','USD','Europe/Sofia',now(),now()), (2,'act_111','EUR','Europe/Sofia',now(),now()),
    (1,'act_222','EUR','Europe/Sofia',now(),now()), (1,'act_333','EUR','Europe/Sofia',null,null),
    (2,'act_444','EUR','Europe/Sofia',now(),now())`);
  await q(`INSERT INTO meta_objects(company_id,id,level,account_id,campaign_id,adset_id,name,status,effective_status,created_time,daily_budget,info) VALUES
    (1,'101','campaign','act_111',NULL,NULL,'Campaign','ACTIVE','ACTIVE',now()-interval '10 days',NULL,'{}'),
    (1,'201','adset','act_111','101',NULL,'Set','ACTIVE','ACTIVE',now()-interval '10 days',40,'{}'),
    (1,'301','ad','act_111','101','201','Banner','ACTIVE','ACTIVE',now()-interval '10 days',NULL,'{"url_tags":"od_ad={{ad.id}}","secret":"private-creative"}')`);
  await q(`INSERT INTO meta_stats(company_id,ad_id,day,account_id,adset_id,campaign_id,spend,impressions,clicks) VALUES
    (1,'301',$1::date,'act_111','201','101',80,500,40),
    (1,'301',$1::date-2,'act_111','201','101',20,500,40),
    (1,'301',$1::date-4,'act_111','201','101',20,500,40),
    (1,'301',$1::date-5,'act_111','201','101',200,500,40)`, [today]);
  await setSetting("fx", { rates: { USD: 2 } });
  await setSetting("ads_state@1", { lastEval: { act_111: last } });
});

test.beforeEach(async () => {
  await q("DELETE FROM settings WHERE key LIKE 'manager-inbox-v2:%' OR key='tier@1'");
  await q("UPDATE shops SET last_error=NULL, synced_at=now()");
  await q("UPDATE meta_accounts SET last_error=NULL, synced_at=now() WHERE id='act_111'");
  await q("UPDATE meta_objects SET daily_budget=40 WHERE id='201'");
  await q("DELETE FROM orders");
  await q("DELETE FROM ads_actions");
  await q(`INSERT INTO ads_actions(company_id,account_id,object_id,level,kind,key,status,by,before,after) VALUES
    (1,'act_111','201','adset','budget','budget:201','proposed','auto','{"eur":20}', '{"eur":15,"private":"private-data"}'),
    (1,'act_222','202','adset','budget','budget:202','proposed','auto',NULL,NULL),
    (1,'act_333','203','adset','budget','budget:203','proposed','auto',NULL,NULL),
    (2,'act_111','204','adset','budget','budget:204','proposed','auto',NULL,NULL)`);
  await q("DELETE FROM ads_ideas");
  await q(`INSERT INTO ads_ideas(company_id,account_id,status,nova,prompt) VALUES
    (1,'act_111','ready',false,'private-prompt'),(1,'act_111','review',false,''),
    (1,'act_111','review',true,''),(1,'act_222','review',false,''),(2,'act_111','ready',false,'')`);
  await configure();
});
test.after(async () => {
  await closeDatabase();
  await db.stop();
  if (previous === undefined) delete process.env.NETLIFY_DB_URL;
  else process.env.NETLIFY_DB_URL = previous;
});

test("GET is scoped by role, plan and company, including a reused Meta account ID", async () => {
  assert.equal((await request("none")).status, 401);
  assert.equal((await request("partner")).status, 403);
  assert.equal((await request("admin", "account=act_111", "POST")).status, 405);
  assert.equal((await request("admin", "account=invalid")).status, 400);
  assert.equal((await request("admin", "account=act_111&account=act_222")).status, 400);
  assert.equal((await request("staff", "account=act_444")).status, 404);
  await setSetting("tier@1", { level: 3, extra: 0 });
  assert.equal((await request()).status, 403);
  assert.deepEqual(await snapshots(), []);
  const other = await load(undefined, "other");
  assert.equal(other.totals.spend, 0);
  assert.equal(other.managed, false);
  assert.deepEqual(other.pendingByAccount, {});
  assert.deepEqual(other.ideas, { ready: 1, review: 0 });
  assert.deepEqual((await snapshots()).map(r => r.key), ["manager-inbox-v2:act_111@2"]);
});

test("a cold read caches only one compact local summary, filters ideas and never decides a proposal", async () => {
  const before = await q("SELECT * FROM ads_actions ORDER BY id");
  const inbox = await load(undefined, "staff");
  assert.equal(inbox.cached, false);
  assert.equal(inbox.days, 5);
  assert.equal(inbox.from, addDay(today, -4));
  assert.equal(inbox.to, today);
  assert.equal(inbox.totals.spend, 60);
  assert.equal(inbox.totals.totalBudget, 20);
  assert.equal(inbox.totals.active, 1);
  assert.equal(inbox.totals.exact, null);
  assert.equal(inbox.partial, true);
  assert.equal(inbox.stale, false);
  assert.equal(inbox.review.last, last);
  assert.equal(inbox.review.due, false);
  assert.ok(Date.parse(inbox.review.next) > Date.parse(last));
  assert.deepEqual(inbox.ideas, { ready: 1, review: 1 });
  assert.equal(inbox.proposals[0]?.key, "budget:201");
  assert.deepEqual(inbox.proposals[0].after, { eur: 15 });
  assert.deepEqual(inbox.pendingByAccount, { act_111: 1, act_222: 1 });
  assert.equal(inbox.counts.tracking, 1);
  assert.equal(inbox.issues[0]?.code, "tracking");
  const cache = await snapshots();
  assert.deepEqual(cache.map(r => r.key), [key]);
  assert.doesNotMatch(JSON.stringify([cache, inbox]), /private-|tree|url_tags|account_id|last_error/);
  await q("UPDATE ads_ideas SET status='rejected' WHERE company_id=1 AND status='ready'");
  const cached = await load();
  assert.equal(cached.cached, true);
  assert.equal(cached.ideas.ready, 0);
  assert.equal((await load("account=act_111&refresh=1")).cached, false);
  assert.deepEqual(await q("SELECT * FROM ads_actions ORDER BY id"), before);
});

test("exact orders exclude name-only matches and follow the same reporting days as spend", async () => {
  await q(`INSERT INTO orders(shop,cb_id,order_no,ordered_at,day,cb_status,customer_name,src,raw)
    SELECT 'main',n,n::text,($1::date - age + time '12:00') AT TIME ZONE 'Europe/Sofia',$1::date-age,'completed',
      'private-buyer',jsonb_build_object('channel','meta','ad',ad),'{}'
    FROM (VALUES (1,0,'301'),(2,2,'301'),(3,2,'Banner'),(4,4,'301'),(5,5,'301')) AS sales(n,age,ad)`, [today]);
  const inbox = await load();
  assert.equal(inbox.totals.orders, 4);
  assert.equal(inbox.totals.exact, 3);
  assert.equal(inbox.totals.delivered, 3);
  assert.equal(inbox.totals.returned, 0);
  await configure("semi", true, { lookbackDays: 3, checkEveryHours: 72 });
  const cycle = await load();
  assert.equal(cycle.totals.orders, 2);
  assert.equal(cycle.totals.exact, 1);
  assert.equal(cycle.totals.spend, 10);
  assert.doesNotMatch(JSON.stringify([inbox, cycle, await snapshots()]), /private-buyer/);
});

test("the background job yields to the deadline and only prepares managed profiles", async () => {
  await warm(100);
  assert.deepEqual(await snapshots(), []);
  await warm();
  assert.deepEqual((await snapshots()).map(r => r.key), [key, "manager-inbox-v2:act_222@1"]);
  assert.equal((await load()).cached, true);
  const fresh = await load("account=act_333");
  assert.equal(fresh.cached, false);
  assert.equal(fresh.stale, true);
  assert.equal(fresh.syncedAt, null);
  assert.equal(fresh.review, null);
  assert.deepEqual(fresh.proposals, []);
});

test("resolved and changed proposals, manual budgets, ownership, and cycle dates invalidate cached decisions", async () => {
  assert.equal((await load()).proposals.length, 1);
  await q("UPDATE ads_actions SET after='{\"eur\":14}' WHERE company_id=1 AND account_id='act_111'");
  assert.deepEqual((await load()).proposals, []);
  await q("UPDATE ads_actions SET after='{\"eur\":15}' WHERE company_id=1 AND account_id='act_111'");
  assert.equal((await load()).proposals.length, 1);
  await q("UPDATE ads_actions SET status='rejected' WHERE company_id=1 AND account_id='act_111'");
  assert.equal((await load()).pendingByAccount.act_111, 0);
  await configure("manual");
  const manual = await load();
  assert.equal(manual.review, null);
  const action = manual.actions.find(a => a.key === "budget:201");
  assert.equal(action.from, 20);
  assert.equal(action.to, 15);
  await q("UPDATE meta_objects SET daily_budget=60 WHERE id='201'");
  assert.equal((await load()).actions.find(a => a.key === "budget:201").from, 30);
  await configure("semi", true, { lookbackDays: 3, checkEveryHours: 72 });
  const cycle = await load();
  assert.equal(cycle.cycle, true);
  assert.equal(cycle.to, addDay(today, -1));
  assert.equal(cycle.totals.spend, 10);
  await configure("semi", false);
  assert.equal((await load()).review, null);
});

test("a failed shop or outdated Meta read suppresses suggestions even after a warm read", async () => {
  await warm();
  assert.equal((await load()).proposals.length, 1);
  await q("UPDATE shops SET last_error='private-shop-error'");
  const hold = await load();
  assert.equal(hold.stale, true);
  assert.equal(hold.shopsPending, 1);
  assert.equal(hold.metaError, false);
  assert.deepEqual(hold.proposals, []);
  assert.deepEqual(hold.actions, []);
  assert.deepEqual(hold.issues, []);
  await q("UPDATE shops SET last_error=NULL");
  await q("UPDATE meta_accounts SET synced_at=now()-interval '4 hours' WHERE company_id=1 AND id='act_111'");
  assert.equal((await load()).stale, true);
  await q("UPDATE meta_accounts SET synced_at=now(), last_error='private-meta-error' WHERE company_id=1 AND id='act_111'");
  const error = await load();
  assert.equal(error.metaError, true);
  assert.equal(error.stale, true);
  assert.doesNotMatch(JSON.stringify([error, await snapshots()]), /private-/);
});

test("Автопилот review includes ready banners awaiting approval and only other linked managed accounts", async () => {
  await setSetting("ads@1", { accounts: {
    act_111: { mode: "semi", managed: true }, act_222: { mode: "manual", managed: true },
    act_333: { mode: "semi", managed: false }, act_444: { mode: "semi", managed: true },
  } });
  // act_333 is unmanaged and act_444 is only linked in the other company.
  await q(`INSERT INTO ads_ideas(company_id,account_id,status) VALUES
    (1,'act_333','review'),(1,'act_444','review'),(2,'act_222','review'),(2,'act_111','review')`);
  await q(`WITH drafts AS (
      INSERT INTO ads_drafts(company_id,account_id,status) VALUES
        (1,'act_111','draft'),(1,'act_222','draft'),(1,'act_222','ready')
      RETURNING id,company_id,account_id
    ) INSERT INTO ads_ideas(company_id,account_id,status,draft_id)
      SELECT company_id,account_id,'ready',id FROM drafts`);
  const inbox = await load();
  assert.deepEqual(inbox.ideas, { ready: 1, review: 2 });
  assert.deepEqual(inbox.reviewByAccount, { act_222: 2 });
  const second = await load("account=act_222");
  assert.deepEqual(second.ideas, { ready: 1, review: 2 });
  assert.deepEqual(second.reviewByAccount, { act_111: 2 });
  await q("UPDATE ads_drafts SET status='ready' WHERE company_id=1 AND status='draft'");
  const updated = await load();
  assert.deepEqual(updated.ideas, { ready: 2, review: 1 });
  assert.deepEqual(updated.reviewByAccount, { act_222: 1 });
  // Only the newest 80 visible ideas count, independently for each account.
  await q(`INSERT INTO ads_ideas(company_id,account_id,status,created_at)
    SELECT 1,'act_222','launched',now()+interval '1 minute' FROM generate_series(1,80)`);
  const limited = await load();
  assert.equal(limited.cached, true);
  assert.deepEqual(limited.reviewByAccount, { act_222: 0 });
  assert.deepEqual(limited.ideas, { ready: 2, review: 1 });
});

test("held lists at most ten reasons without approval keys and is omitted for stale sources", async () => {
  await configure("semi", true, { lookbackDays: 3, checkEveryHours: 72 });
  await q(`INSERT INTO meta_objects(company_id,id,level,account_id,campaign_id,adset_id,name,status,effective_status,created_time,info)
    SELECT 1,n::text,'ad','act_111','101','201','Young '||n,'ACTIVE','ACTIVE',
      now()-interval '48 hours','{"url_tags":"od_ad={{ad.id}}"}'
    FROM generate_series(401,412) n`);
  await q(`INSERT INTO meta_stats(company_id,ad_id,day,account_id,adset_id,campaign_id,spend,impressions,clicks)
    SELECT 1,n::text,$1::date-1,'act_111','201','101',80,500,40 FROM generate_series(401,412) n`, [today]);
  const inbox = await load();
  assert.ok(inbox.blocked > 10);
  assert.equal(inbox.held.length, 10);
  for (const item of inbox.held) {
    assert.deepEqual(Object.keys(item).sort(), ["kind", "name", "reason"]);
    assert.ok(item.reason.length > 0);
  }
  assert.deepEqual((await load()).held, inbox.held);
  await q("UPDATE shops SET last_error='private-error'");
  const stale = await load();
  assert.equal(stale.stale, true);
  assert.ok(stale.blocked > 10);
  assert.equal("held" in stale, false);
});
