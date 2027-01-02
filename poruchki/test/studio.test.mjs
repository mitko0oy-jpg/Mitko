import test from "node:test";
import assert from "node:assert/strict";
import {brands,readBrief,copyPlan,template,organicLink,bind} from "../netlify/lib/studio.mts";
import {parseFeed} from "../netlify/lib/studio-news.mts";

const b=readBrief({...brands.edubel,brand:"edubel",market:"BG",start:"2027-01-04",refs:[]});
test("Studio: save a complete draft, reject malformed or extra data",()=>{
  const plan=template(b,true);
  assert.match(plan.scenes[0].text,/Вълка гони ловецът/);
  assert.equal(plan.scenes.reduce((n,x)=>n+x.seconds,0),21);
  const copy=copyPlan(b,{...plan,ad:"spoof",calendar:plan.calendar.map(c=>({...c,date:"2027-08-01"}))});
  assert.equal(copy.ad,undefined);
  assert.equal(copy.calendar[0].date,b.start);
  assert.deepEqual(copy.scenes,plan.scenes);
  for(const s of [null,{}, {...plan,scenes:plan.scenes.slice(1)},{...plan,guide:""},{...plan,calendar:[]},
    {...plan,scenes:plan.scenes.map(r=>({...r,seconds:0}))}])assert.throws(()=>copyPlan(b,s));
  for(const patch of [{market:"constructor"},{start:"2027-02-29"},{link:"javascript:alert(1)"},{link:"https://x.example.org/?utm_id=22"},{link:"https://me:password@x.org/"},{refs:[{}]}])
    assert.throws(()=>readBrief({...b,...patch}));
});
test("Only an exact, confirmed, unique ad version can be bound",()=>{
  const shelf={owner:17,revision:0,versions:[{id:"a",ad:null},{id:"b",ad:"101:202:303"}]};
  const ads=[{accountId:"101",adId:"202",creativeId:"303"},{accountId:"102",adId:"204",creativeId:"305"}];
  for(const key of ["","101:202:303","101:202:","102:204:404","103:204:305"])assert.throws(()=>bind(shelf,"a",key,ads));
  assert.equal(bind(shelf,"a","102:204:305",ads)[0].ad,"102:204:305");
  assert.equal(bind(shelf,"b",null,[])[1].ad,null);
  assert.equal(shelf.versions[0].ad,null);
});
test("Organic medium is unique to the edition and never marked as a paid ad",()=>{
  const id="a1234567a1234567";
  for(const channel of ["instagram","facebook","tiktok"]){
    const u=new URL(organicLink(b,id,channel));
    assert.deepEqual([...u.searchParams],[["utm_source",channel],["utm_medium","organic_od"+id]]);
  }
  assert.equal(organicLink(b,id,"other"),"");
  assert.equal(organicLink(b,"x","instagram"),"");
});
test("News are recent, dated and limited to Google News references",()=>{
  const now=new Date("2027-01-02T13:00:00Z");
  const article=(day,link)=>"<item><title>Тема</title><link>"+link+"</link><pubDate>"+day+"</pubDate></item>";
  const link="https://news.google.com/rss/articles/xyz?oc=5";
  const a=article("2027-01-01",link);
  const items=parseFeed(article("2026-10-25",link)+article("2027-01-01","https://invalid.test")+a+a,now);
  assert.deepEqual(items,[{title:"Тема",when:"2027-01-01T00:00:00.000Z",url:link}]);
});
