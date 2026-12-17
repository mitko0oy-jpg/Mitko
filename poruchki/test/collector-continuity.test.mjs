import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { cleanLead } from "../netlify/lib/leads.mts";
import { cleanPing } from "../netlify/lib/visits.mts";
import { srcOf } from "../netlify/lib/attribution.mts";
import { exactAd } from "../netlify/lib/ad-source.mts";

const script = readFileSync(new URL("../public/c.js", import.meta.url), "utf8");
const ad = "120250123498740403", other = "120250123498740404";
const known = new Set([ad, other]);
const shop = "https://shop.test";
const storage = () => {
  const values = new Map();
  return {getItem: k => values.get(k), setItem: (k,v) => values.set(k,v), values};
};

// One browser tab, a fresh execution of the actual storefront script on each page.
function tab({noTrack = false, localStorage = storage()} = {}) {
  const sessionStorage = storage();
  return (path, referrer = "") => {
    const listeners = {}, timers = [], messages = [];
    const form = {}, field = {form, value: ""};
    const document = {
      currentScript: {src: "https://desk.test/c.js"}, readyState: "loading", referrer,
      visibilityState: "visible", cookie: "", querySelector: () => null, querySelectorAll: () => [],
      getElementsByName: name => name === "email" ? [field] : [],
      addEventListener: (key, fn) => { listeners[key] = fn; },
    };
    const fetch = async () => ({ok:false});
    runInNewContext(script, {
      document, location: new URL(path, shop), screen: {width:1024,height:768},
      window: {JSON,fetch,addEventListener() {}}, fetch, URL, URLSearchParams, localStorage, sessionStorage,
      navigator: {globalPrivacyControl:noTrack,sendBeacon: (_,blob) => {messages.push(JSON.parse(blob.body));return true;}},
      Blob: class {constructor([body]) {this.body = body;}},
      setTimeout: fn => timers.push(fn), setInterval() {}, clearTimeout() {},
    });
    timers[0]();
    const ping = cleanPing(messages.at(-1));
    field.value = "fixture@example.test";
    listeners.change({target:{name:"email"}});
    timers.at(-1)();
    const lead = cleanLead(messages.at(-1));
    return {ping, lead, src:srcOf(lead), id:exactAd(srcOf(lead),known)};
  };
}

test("same-origin checkout enriches the click without dropping the ad, landing or session", () => {
  const page = tab();
  const first = page("/offer?utm_source=fb&utm_medium=paid&od_ad="+ad);
  const next = page("/cart?utm_source=facebook&utm_medium=internal&utm_campaign=123",shop+"/offer");
  const last = page("/checkout?utm_term=456",shop+"/cart");
  for (const step of [next,last]) {
    assert.equal(step.ping.sid,first.ping.sid);
    assert.equal(step.lead.sid,first.ping.sid);
    assert.deepEqual(step.lead.utm,step.ping.utm);
    assert.equal(step.id,ad);
    assert.equal(step.src.page,"/offer");
    assert.equal(step.src.touches,1);
    assert.equal(step.src.campaign,"123");
    assert.equal(step.src.medium,"paid");
    assert.equal(step.src.utm_source,"fb");
  }
  assert.equal(last.src.adset,"456");
  assert.deepEqual(last.src.path,["/offer","/cart","/checkout"]);
});

test("a forwarded ad_id alias does not displace a campaign ID", () => {
  const page = tab();
  const first = page("/offer?utm_source=facebook&utm_id=123&od_ad="+ad);
  const last = page("/checkout?ad_id="+ad,shop+"/offer");
  assert.equal(last.lead.sid,first.lead.sid);
  assert.equal(last.src.ad_id,"123");
  assert.equal(last.src.extra_id,ad);
  assert.equal(last.id,ad);
  const another = tab();
  const entry = another("/offer?od_ad="+ad);
  const switched = another("/checkout?utm_source=facebook&ad_id="+other,shop+"/offer");
  assert.notEqual(switched.ping.sid,entry.ping.sid);
  assert.equal(switched.id,other);
});

test("external source-only or untagged navigation drops previous ad credit, including in the same tab", () => {
  for (const [path,ref] of [["/post?utm_source=facebook",""],["/post?utm_source=facebook","https://social.test/post"],["/post","https://facebook.com/"]]) {
    const page = tab();
    const first = page("/offer?od_ad="+ad);
    const post = page(path,ref);
    assert.notEqual(post.ping.sid,first.ping.sid);
    assert.equal(post.id,"");
    assert.equal(post.src.page,"/post");
    assert.equal(srcOf({...post.lead,vsource:post.ping.source,vutm:post.ping.utm}).fine,"meta_org");
    assert.equal(post.src.extra_id,undefined);
    assert.equal(page("/checkout",shop+"/post").id,"");
  }
});

test("a different channel, ad or conflicting query cannot enroll the previous ad", () => {
  for (const [query,current] of [["utm_source=google",""],["od_ad="+other,other],["od_ad="+ad+"&ad_id="+other,""]]) {
    const page = tab();
    const first = page("/offer?od_ad="+ad);
    const next = page("/other?"+query,shop+"/offer");
    assert.notEqual(next.lead.sid,first.lead.sid);
    assert.equal(next.id,current);
  }
  const fresh = tab();
  const fromRef = fresh("/offer?fbclid=fake&utm_id="+ad);
  const changed = fresh("/cart?utm_source=google",shop+"/offer");
  assert.notEqual(changed.lead.sid,fromRef.lead.sid);
  assert.equal(changed.id,"");
});

test("same-origin enrichment never revives a prior tab or writes local storage under privacy control", () => {
  const localStorage = storage();
  tab({localStorage})("/offer?od_ad="+ad);
  const page = tab({localStorage});
  assert.equal(page("/return").src.later,true);
  assert.equal(page("/checkout?utm_source=facebook&utm_campaign=123",shop+"/return").id,"");
  const restricted = storage();
  const privatePage = tab({localStorage:restricted,noTrack:true});
  privatePage("/offer?od_ad="+ad+"&fbclid=fake");
  const checkout = privatePage("/checkout?utm_campaign=123",shop+"/offer");
  assert.equal(checkout.id,ad);
  assert.equal(checkout.ping.vid,checkout.lead.sid);
  assert.equal(checkout.lead.mk,null);
  assert.equal(restricted.values.size,0);
});
