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

// Run the actual shop script, including the public landing configuration.
async function thankPage(host,path,mode="product",kind="zdravets",late=false) {
  const notes=[], callbacks=[], listeners=[];
  let loaded=!late;
  const spot={textContent:kind==="edu"?"Изпращане до 1–2 работни дни.":"Пратката тръгва с Еконт или Спиди.",
    appendChild(n){notes.push(n)}};
  const heading={textContent:"Благодарим Ви за поръчката!",getBoundingClientRect:()=>({width:320,height:40}),
    parentNode:{insertBefore(n){notes.push(n)}}};
  const document={
    currentScript:{src:"https://desk.test/c.js"},readyState:"loading",referrer:"",visibilityState:"visible",
    body:{textContent:""},cookie:"",getElementsByName:()=>[],
    addEventListener(key,fn){if(key==="DOMContentLoaded") listeners.push(fn)},
    querySelector(s){
      if(!loaded)return null;
      if(s==="[data-od-dispatch]")return notes[0];
      if(kind==="zdravets" && s==='#znl[data-page="thanks"] .steps .step:nth-child(2) p')return spot;
      if(kind==="edu" && s===".ty-main .ty-lead")return {textContent:"Картите тръгват до 1–2 работни дни."};
      if(kind==="edu" && s===".ty-main .ty-next li:nth-child(2) span")return spot;
      return null;
    },
    querySelectorAll:s=>loaded && kind==="bee" && s.includes("h1")?[heading]:[],
    createElement:()=>({setAttribute(){},style:{}}),
  };
  class Observer {constructor(fn){callbacks.push(fn)}observe(){}disconnect(){}}
  const fetch=async()=>({ok:true,json:async()=>({dispatch:mode})});
  runInNewContext(script,{
    window:{JSON,fetch,MutationObserver:Observer,addEventListener(){}},MutationObserver:Observer,
    document,location:new URL(path,"https://"+host),screen:{width:1024,height:768},navigator:{globalPrivacyControl:true},
    sessionStorage:storage(),localStorage:storage(),URL,URLSearchParams,fetch,setTimeout(){},setInterval(){},clearTimeout(){}
  });
  await new Promise(resolve=>setImmediate(resolve));
  listeners.forEach(fn=>fn());
  loaded=true;
  callbacks.forEach(fn=>{fn();fn()});
  return notes.map(n=>n.textContent);
}

test("dispatch note appears once on physical confirmations only and follows the selected template",async()=>{
  for(const [host,path,kind] of [["zdravets.eu","/kasa/blagodarim","zdravets"],["www.edubel.bg","/dzi-literatura/blagodarim","edu"],["beevenombg.eu","/thank-you","bee"]]){
    for(const late of [false,true]){
      const notes=await thankPage(host,path,"product",kind,late);
      assert.equal(notes.length,1,host);
      assert.match(notes[0],/SMS с името на продукта или магазина, куриера и номера на товарителницата/);
    }
    assert.deepEqual(await thankPage(host,path,null,kind),[]);
    assert.match((await thankPage(host,path,"tracking",kind))[0],/SMS с името на куриера/);
    assert.match((await thankPage(host,path,"link",kind))[0],/SMS с линк за проследяване/);
  }
  assert.deepEqual(await thankPage("edubel.bg","/digitalni/blagodarim","product","edu"),[]);
  assert.deepEqual(await thankPage("zdravets.eu","/kasa","product","checkout"),[]);
  assert.deepEqual(await thankPage("beevenombg.eu.other","/thanks","product","bee"),[]);
  assert.deepEqual(await thankPage("vcelijed.eu","/thanks","product","bee"),[]);
});

test("storefront tracking keeps the fragment out of analytics, fails closed and only opens the courier",async()=>{
  async function visit(host,url,status=200,token="Ab1234567890") {
    const calls=[],moves=[],events=[],notice={};
    const document={currentScript:{src:"https://desk.test/c.js"},body:{},
      getElementById:()=>({querySelector:()=>notice})};
    const fetch=async (u,opts)=>{calls.push([u,opts]);return {status,ok:status===200,json:async()=>({url})}};
    const location={hash:"#t"+token,pathname:"/",hostname:host,protocol:"https:",replace:u=>moves.push(u)};
    const history={replaceState:(state,title,path)=>events.push(path)};
    const sessionStorage=storage(),localStorage=storage();
    runInNewContext(script,{window:{fetch,JSON},document,location,history,fetch,URL,sessionStorage,localStorage,setTimeout(){}});
    await new Promise(resolve=>setImmediate(resolve));
    assert.equal(localStorage.values.size,0);
    assert.equal(sessionStorage.values.size,0);
    return {calls,moves,events,message:notice.textContent};
  }
  const targets=["https://www.speedy.bg/bg/track-shipment?shipmentNumber=700001","https://www.econt.com/services/track-shipment/7000012345678"];
  for(const host of ["edubel.bg","www.zdravets.eu","beevenombg.eu"])for(const target of targets){
    const r=await visit(host,target);
    assert.deepEqual(r.events,["/"]);
    assert.deepEqual(r.moves,[target]);
    assert.equal(r.calls.length,1);
    assert.equal(r.calls[0][0],"https://desk.test/t/Ab1234567890?store=1");
    assert.equal(r.calls[0][1].credentials,"omit");
    assert.equal(r.calls[0][1].referrerPolicy,"no-referrer");
  }
  assert.equal((await visit("edubel.bg.invalid",targets[0])).calls.length,0);
  assert.equal((await visit("edubel.bg",targets[0],200,"123/456")).calls.length,0);
  for(const target of ["https://www.speedy.bg.other.invalid/bg/track-shipment?shipmentNumber=123456",targets[0]+"&redirect=other","javascript:alert(1)"]){
    assert.deepEqual((await visit("edubel.bg",target)).moves,[]);
  }
  const missing=await visit("edubel.bg",targets[0],404);
  assert.deepEqual(missing.moves,[]);
  assert.match(missing.message,/изтекъл/);
});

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
