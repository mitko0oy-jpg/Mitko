import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { exactAd, adTag } from "../netlify/lib/ad-source.mts";
import { cleanLead } from "../netlify/lib/leads.mts";
import { cleanPing } from "../netlify/lib/visits.mts";
import { srcOf } from "../netlify/lib/attribution.mts";
import { entryRoles } from "../netlify/lib/entry-ads.mts";

const A = "120250123498740403", B = "120250123498740404";
const known = new Set([A, B]);
const script = readFileSync(new URL("../public/c.js", import.meta.url), "utf8");
const storage = () => {
  const values = new Map();
  return { getItem: key => values.get(key), setItem: (key, v) => values.set(key, v), values };
};

// Exercise the real collector script without a network or browser login.
function tab(localStorage = storage(), gpc = false) {
  const sessionStorage = storage();
  return function visit(path, referrer = "") {
    const listeners = {}, timers = [], messages = [];
    const form = {}, phone = {form, value: ""};
    const document = {
      currentScript: {src: "https://desk.test/c.js"}, readyState: "loading", referrer,
      visibilityState: "visible", cookie: "", querySelector: () => null, querySelectorAll: () => [],
      getElementsByName: name => name === "shippingPhone" ? [phone] : [],
      addEventListener: (key, fn) => { listeners[key] = fn; },
    };
    const fetch = async () => ({ok: false});
    runInNewContext(script, {
      document, location: new URL(path, "https://shop.test/"), screen: {width: 1024, height: 768},
      window: {JSON, fetch, addEventListener() {}}, fetch, URL, URLSearchParams, localStorage, sessionStorage,
      navigator: {globalPrivacyControl: gpc, sendBeacon: (_, blob) => { messages.push(JSON.parse(blob.body)); return true; }},
      Blob: class { constructor([body]) { this.body = body; } },
      setTimeout: fn => timers.push(fn), setInterval() {}, clearTimeout() {},
    });
    return {
      ping() { timers[0](); return cleanPing(messages.at(-1)); },
      submit() {
        phone.value = "0888000000";
        listeners.submit({target: form});
        listeners.submit({target: form});
        assert.equal(messages.filter(m => !m.t).length, 1, "same payload is sent once");
        return cleanLead(messages.at(-1));
      }
    };
  };
}

test("same-origin checkout without tags retains the incoming ID, page and session even on fast submit", () => {
  const open = tab();
  const first = open("/offer?od_ad=" + A).ping();
  const checkout = open("/checkout", "https://shop.test/offer");
  const lead = checkout.submit();
  assert.equal(lead.sid, first.sid);
  assert.equal(lead.utm.aid, A);
  const src = srcOf(lead);
  assert.equal(src.page, "/offer");
  assert.equal(src.fine, "meta_ads");
  assert.equal(exactAd(src, known), A);
  assert.equal(src.first.extra_id, A);
  assert.equal(src.touches, 1);
});

test("utm_id can be a campaign alongside ad_id, repeated ad clicks do not reuse the previous lead", () => {
  const open = tab();
  const first = open("/one?utm_source=facebook&utm_id=123&ad_id=" + A).ping();
  const lead = open("/two?utm_source=facebook&utm_id=123&ad_id=" + B).submit();
  const src = srcOf(lead);
  assert.notEqual(lead.sid, first.sid);
  assert.deepEqual([src.ad_id, src.extra_id, src.touches], ["123", B, 2]);
  assert.equal(exactAd(src.first, known), A);
  assert.equal(exactAd(src, known), B);
  assert.equal(src.page, "/two");
  assert.equal(adTag(B, "https://shop.test/?utm_id=123", "ad_id={{ad.id}}", known), "ad_id");
});

test("an organic post in the same tab, a later visit or a different channel never receives prior ad credit", () => {
  const local = storage(), open = tab(local);
  const paid = open("/paid?fbclid=contact1&od_ad=" + A).ping();
  const later = srcOf(tab(local)("/return").submit());
  assert.equal(later.later, true);
  assert.equal(exactAd(later, known), "");
  assert.equal(exactAd({channel:"meta", ad_id:A, later:true}, known), "");
  const post = open("/organic?fbclid=contact2").submit();
  assert.notEqual(post.sid, paid.sid);
  assert.equal(srcOf(post).fine, "meta_org");
  assert.equal(exactAd(srcOf(post), known), "");
  open("/paid?utm_source=facebook&utm_id=" + A).ping();
  const search = srcOf(open("/other?gclid=from-search").submit());
  assert.equal(search.channel, "google_ads");
  assert.equal(exactAd(search, known), "");
});

test("conflicting IDs fail closed, matching duplicate values are accepted", () => {
  for (const q of ["od_ad="+A+"&od_ad="+B, "ad_id="+A+"&od_ad="+B, "utm_id="+A+"&utm_id="+B]) {
    const src = srcOf(tab()("/?utm_source=facebook&" + q).submit());
    assert.equal(src.ad_conflict, true);
    assert.equal(exactAd(src, known), "");
    assert.equal(adTag(A, "", q, known), "");
  }
  assert.equal(exactAd(srcOf(tab()("/?od_ad="+A+"&od_ad="+A).submit()),known), A);
  const visit = {vsource:"Facebook", vutm:{id:A}, utm:{m:"paid"}};
  assert.equal(exactAd(srcOf(visit),known), A);
  const clash = srcOf({...visit, utm:{id:B}});
  assert.equal(clash.ad_conflict, true);
  assert.equal(exactAd(clash,known), "");
});

test("privacy control avoids local storage and click cookies", () => {
  const local = storage(), visit = tab(local, true);
  const first = visit("/?od_ad="+A+"&fbclid=contact1").ping();
  const lead = visit("/checkout", "https://shop.test/").submit();
  assert.equal(first.sid, first.vid);
  assert.equal(lead.mk, null);
  assert.equal(local.values.size, 0);
});

test("visit funnel counts only matching shop/session form IDs within the selected ad account", () => {
  const ads = [{id:A,account_id:"one",active:true}, {id:B,account_id:"two",active:true}];
  const base = {u:{id:A}, at:new Date(), visits:2, checkout:2, filling:1};
  const roles = entryRoles(ads, "one", [], [], [
    {...base,lead:{aid:A}}, {...base,lead:{aid:B}}, {...base,lead:{aid:A,id:B}},
    {...base,u:{id:B}}, {...base,u:{id:A,later:true}}, {...base,u:{id:A,aid:B}},
    {...base,lead:{aid:A,later:true}}
  ]);
  assert.equal(roles.has(B),false);
  const r = roles.get(A);
  assert.deepEqual([r.visits,r.checkout,r.filling,r.forms],[8,8,4,2]);
});

test("from shop through form to order and ad report, without cross-shop or remembered matches", async () => {
  const {NetlifyDB} = await import("@netlify/database-dev");
  const db = new NetlifyDB({logger: () => {}});
  const previous = process.env.NETLIFY_DB_URL;
  process.env.NETLIFY_DB_URL = await db.start();
  const {q,closeDatabase} = await import("../netlify/lib/db.mts");
  try {
    await db.applyMigrations(new URL("../netlify/database/migrations/",import.meta.url).pathname);
    const {withCompany} = await import("../netlify/lib/tenant.mts");
    const {attributeOrders,report} = await import("../netlify/lib/attribution.mts");
    const {savePing} = await import("../netlify/lib/visits.mts");
    const {saveLead} = await import("../netlify/lib/leads.mts");
    const {entryReport} = await import("../netlify/lib/entry-ads.mts");
    await withCompany(1, async () => {
      await q("INSERT INTO shops(id,label,domain,company_id) VALUES ('bg','BG','shop.test',1),('other','Other','other.test',1)");
      await q("INSERT INTO meta_objects (company_id,account_id,id,level,effective_status) VALUES (1,'one',$1,'ad','ACTIVE'), (1,'one',$2,'ad','ACTIVE')",[A,B]);
      const offer = tab()("/offer?od_ad=" + A);
      const ping = offer.ping(), lead = offer.submit();
      await savePing("bg",{...ping,stage:"filling"},{});
      await saveLead("bg",lead);
      const second = tab()("/other?od_ad=" + B);
      await savePing("bg",{...second.ping(),stage:"checkout"},{});
      await saveLead("bg",{...second.submit(),known:true});
      await saveLead("other",{...lead,utm:{aid:B,s:"facebook"}});
      await saveLead("bg",{...lead,sid:"otherphonenumber",phone:"0888000001",email:"shared@example.test",utm:{aid:B,s:"facebook"}});
      const [order] = await q(`INSERT INTO orders (shop, cb_id, order_no, ordered_at, day, cb_status, phone, email, source)
        VALUES ('bg', 1, '1', now(), (now() AT TIME ZONE 'Europe/Sofia')::date, 'pending', $1,'shared@example.test','shop') RETURNING day::text`,[lead.phone]);
      assert.equal((await attributeOrders(Date.now()+10000)).tied,1);
      const [{src}] = await q("SELECT src FROM orders WHERE shop='bg'");
      assert.equal(exactAd(src,known), A);
      assert.equal((await attributeOrders(Date.now()+10000)).tied,0);
      const entries = await entryReport("one",order.day);
      assert.equal(entries.get(A).forms,1);
      assert.equal(entries.get(A).filling,1);
      assert.equal(entries.get(A).closed,1);
      assert.equal(entries.get(B).forms,0);
      assert.equal(entries.get(B).checkout,1);
      const summary = await report(order.day,order.day);
      assert.equal(summary.ads.length,1);
      assert.equal(summary.ads[0].ad_id,A);
    });
  } finally {
    await closeDatabase();
    await db.stop();
    if (previous === undefined) delete process.env.NETLIFY_DB_URL;
    else process.env.NETLIFY_DB_URL = previous;
  }
});
