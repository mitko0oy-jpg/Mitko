import test from "node:test";
import assert from "node:assert/strict";
import {rankBanners, relevantBanners, distinctIdeas, planEvidence} from "../netlify/lib/banner-memory.mts";
import {creativeDecisions, dataHold, learnPatterns} from "../netlify/lib/creative-strategy.mts";
import {qualityResult} from "../netlify/lib/creative-quality.mts";
import {performance} from "../netlify/lib/creative-results.mts";
import {movement, marketSignals} from "../netlify/lib/market-signals.mts";
import {videoFrames} from "../netlify/lib/clip-review.mts";

const sample = {id:"101", name:"A", adset:"20", set_name:"HR", campaign:"Campaign", pattern:"demo",
  info:{link:"https://shop.test/gel?a=1",image_hash:"aaa",image:"https://img.test/1.jpg?signature=test"},
  first_day:"2026-11-15", last_day:"2026-12-02", spend:15, purchases:20, orders:5, delivered:4, returned:1};
const banners = (rows) => rankBanners(rows, "bg",1,5);
test("combine only the same image, destination and market, never multi-image or video", () => {
  const rows = banners([sample, {...sample,id:"102",info:{...sample.info,link:"https://shop.test/gel/?utm=abc"}},
    {...sample,id:"103",set_name:"GR"}, {...sample,id:"104",info:{...sample.info,link:"https://shop.test/other"}},
    ...[{cards:2},{video:true},{variants:3}].map(x => ({...sample,info:{...sample.info,...x}}))]);
  assert.equal(rows.length,3);
  assert.equal(rows[0].orders,10);
  assert.equal(rows[0].cpa,3);
  assert.equal(rows[0].costDelivered,3.75);
  assert.equal(rows[0].market,"HR");
  assert.equal(relevantBanners(rows,"99").length,0);
  assert.equal(relevantBanners(rows,"20","https://shop.test/other").length,1);
  assert.doesNotMatch(JSON.stringify(planEvidence(rows)),/signature|utm/);
});
test("no Meta-only winner, a minimum sample and a return guard", () => {
  const signal = x => banners([{...sample,...x}])[0].signal;
  assert.equal(signal({orders:0,delivered:0,returned:0,purchases:100}),"unlinked");
  assert.equal(signal({orders:1,delivered:1,returned:0,spend:1}),"promising");
  assert.equal(signal({delivered:2,returned:2}),"returns");
  assert.equal(signal({spend:33}),"costly");
  assert.equal(signal({}),"proven");
});
test("a repeated model requires distinct creatives and completed orders", () => {
  const a = banners([sample])[0];
  const b = {...a, id:"102"};
  assert.equal(learnPatterns([a],5)[0].good,false);
  assert.equal(learnPatterns([a,b],5)[0].good,true);
  assert.equal(learnPatterns([a,b],5,{perTaken:3,perReturned:3})[0].good,false);
  assert.equal(learnPatterns([a,{...b,delivered:0,returned:5}],5)[0].good,false);
});
test("same scene or near-identical copy suppressed in the same ad set", () => {
  const a={angle:"Удобство",hook:"Първи опит",adset_id:"x",visual:"Покажи продукта върху маса до отворена синя кутия с подарък"};
  const b={...a,hook:"Друга кука",visual:a.visual+"!"};
  const c={...a,hook:"Как става?",visual:"Демонстрация на открито"};
  const d={...a,adset_id:"other"};
  const result=distinctIdeas([b,c,{...c},d],[a],4);
  assert.deepEqual(result.accepted,[c,d]);
  assert.equal(result.skipped,2);
});
test("an attractive but generic image, missing review and invalid claims cannot pass", () => {
  const ratings={hook:2,product:2,value:2,mobile:2,distinctive:2,action:1};
  const x={ratings,score:9,text_ok:true,rules_ok:true,product_ok:true,problems:[]};
  assert.equal(qualityResult(x).verdict,"ok");
  assert.equal(qualityResult({...x,ratings:{...ratings,distinctive:0}}).verdict,"retry");
  assert.equal(qualityResult({...x,rules_ok:false}).verdict,"retry");
  assert.equal(qualityResult({...x,ratings:undefined}).verdict,"review");
});
const observation=(day,reach,headline="1 + 1")=>({day,seen_at:day+"T09:00:00Z",reach,headline,body:"А",platforms:"facebook"});
test("EU reach per elapsed day, price changes, no acceleration with missing or corrected reach", () => {
  const history=[observation("2026-12-10",100),observation("2026-12-11",140),observation("2026-12-13",300,"2 + 1")];
  const x=movement(history);
  assert.equal(x.perDay,80);
  assert.equal(x.trend,"up");
  assert.deepEqual(x.changes,["заглавие","числа или цена"]);
  assert.equal(movement(history.slice(0,1)).perDay,null);
  assert.equal(movement(history.slice(0,2)).trend,null);
  for(const v of [null,100]) assert.equal(movement([...history,observation("2026-12-14",v)]).perDay,null);
  const a={page_id:"p",country:"BG",id:"a",titles:["Оферта"]};
  const signals=marketSignals([a,{...a,id:"b"},{...a,country:"GR"}],history.map(h=>({...h,ad_id:"a",country:"BG"})));
  assert.equal(signals[0].similar,2);
  assert.equal(signals[0].trend,"up");
  assert.equal(signals.filter(x=>x.perDay==null).length,2);
});
test("delivered margin after spending on ALL formats; orders cannot be attributed by name", () => {
  const ad={id:"101",kind:"Банер",name:"Gel",spend:10,meta:14,impressions:100,clicks:2};
  const o={stage:"delivered",src:{channel:"meta",ad_id:"101"},gross:50,net:40,cogs:5,courier:4,ret:2,fulfil:1,other:0,physical:true,missing:[],product:"Gel"};
  const result=performance([ad,{...ad,id:"102",kind:"Видео",spend:5}],[o,{...o,stage:"returned"},{...o,stage:"shipped"},{...o,stage:"canceled"},{...o,src:{channel:"meta",ad:"Gel"}}],1,20);
  assert.equal(result.all.contribution,30-7-15);
  assert.equal(result.all.costDelivered,15);
  assert.equal(result.all.orders,3);
  assert.equal(result.all.open,1);
  assert.equal(result.all.deliveryPct,50);
  assert.equal(result.all.target,9.2);
  assert.equal(result.videos[0].orders,0);
  assert.equal(performance([ad],[{...o,missing:["Gel"]}],1,20).all.contribution,null);
});
test("autopilot handles fatigue, learning, tracking, goal, stale data and missing costs", () => {
  const now=Date.now(), ad={on:true,spend:20,link:"https://shop.test/gel",verdict:{v:"win"}};
  const rep={account:{synced_at:new Date(now).toISOString()},days:3,goals:{minActiveAds:1,targetCpa:5,targetOrdersDay:4},totals:{orders:8}};
  const decision=(props={},over={},ads=[ad])=>creativeDecisions({...rep,...over,tree:[{on:true,adsets:[{id:"20",on:true,activeAds:1,orders:4,spend:20,ads,...props}]}]},[{id:"20",need:1}],banners([sample]),now)[0];
  assert.equal(decision().action,"develop");
  assert.equal(decision({}, {}, [{...ad,verdict:{v:"fatigue"}}]).action,"refresh");
  assert.equal(decision({}, {}, [{...ad,verdict:{v:"weak"}}]).action,"rethink");
  assert.equal(decision({}, {}, [{...ad,verdict:{v:"learn"}}]).need,0);
  assert.equal(decision({}, {}, [{...ad,landingWeak:true}]).need,0);
  assert.equal(decision({orders:0,purchases:3}).need,0);
  assert.equal(decision({}, {totals:{orders:12}}).need,0);
  assert.equal(decision({}, {account:{synced_at:new Date(now-4*3600000)}}).need,0);
  assert.ok(dataHold({...rep,goals:{profitGoals:true},profit:{on:true,missing:["A"]}}));
});
test("a video with an unreadable container never gets a pass", async () => {
  assert.deepEqual(await videoFrames(Buffer.from("invalid")),[]);
});
test("repeated historical headlines include failed spend and separate offers and markets", () => {
  const ad={...sample,info:{...sample.info,title:"How to use it"}};
  const b={...ad,id:"102",info:{...ad.info,image_hash:"bbb",title:"HOW  TO USE IT"},delivered:0,orders:0,returned:0};
  const rows=banners([ad,b,{...ad,id:"103",set_name:"GR"},{...b,id:"104",info:{...b.info,link:"https://shop.test/other"}}]);
  const groups=planEvidence(rows).repeated_headlines;
  assert.equal(groups.length,1);
  assert.equal(groups[0].proven,1);
  assert.equal(groups[0].banners,2);
  assert.equal(groups[0].costDelivered,7.5);
});
test("market breakdown accounts for unknown spend and never merges different countries", () => {
  const ad={id:"101",kind:"Банер",name:"Gel",link:"https://shop.test/gel?a=b",set_name:"HR",spend:10,meta:14,impressions:100,clicks:2};
  const r=performance([ad,{...ad,id:"102",set_name:"GR"},{...ad,id:"103",kind:"Други / сменени"}],[],1,20,"bg");
  assert.deepEqual(r.pages.map(x=>x.name),["HR · shop.test/gel","GR · shop.test/gel","Без сигурна страница"]);
  assert.equal(r.pages.reduce((s,p)=>s+p.spend,0),r.all.spend);
});
test("unconverted versions count in pattern spend, not successful examples", () => {
  const x = banners([sample])[0], y = {...x,id:"102",orders:0,delivered:0,returned:0,spend:50};
  const match=rows=>learnPatterns(rows,5).find(p=>p.key==="demo");
  assert.equal(match([x,y]).reliable,false);
  assert.equal(match([x,{...x,id:"103"},y]).good,false);
});
test("an incomplete insight window, extra pages and malformed responses cannot replace daily history", async t => {
  const {adInsights,graphAll}=await import("../netlify/lib/meta.mts");
  await assert.rejects(adInsights("test","mock","2026-12-01","2026-12-13",0), /Непълна/);
  const mock=t.mock.method(globalThis,"fetch",async()=>Response.json({data:[{}],paging:{next:"https://example.test/next"}}));
  await assert.rejects(graphAll("test","ads",{},1), /Непълни/);
  mock.mock.mockImplementation(async()=>Response.json({}));
  await assert.rejects(graphAll("test","ads",{}), /Невалиден/);
  mock.mock.mockImplementation(async()=>Response.json({data:[]}));
  assert.deepEqual(await graphAll("test","ads",{}),[]);
});
import {offerGoals, budgetLimit, localLimit} from "../netlify/lib/offer-goals.mts";
import {decide,DEFAULT_GOALS} from "../netlify/lib/ads-engine.mts";
const baseOrder={stage:"delivered",src:{channel:"meta",ad_id:"101"},day:"2026-11-25",country:"HR",product:"Gel",net:20,cogs:5,courier:4,ret:2,fulfil:1,other:0,physical:true,missing:[]};
const group=Array.from({length:20},(_,i)=>({...baseOrder,stage:i<16?"delivered":"returned"}));
const offers=rows=>offerGoals([{id:"101",link:"https://shop.test/gel",set_name:"HR"}],rows,"2026-12-13",25,"bg");
test("settled offer economics after returns, age, shop, attribution and reserve",()=>{
 const g=offers([...group,...["2026-12-02","2026-11-01"].map(day=>({...baseOrder,day})),{...baseOrder,src:{channel:"meta",ad_id:"102"}}]);
 const p=g.pages[0];
 assert.equal(p.done,20);assert.equal(p.be,6.6);assert.equal(p.target,4.95);assert.equal(p.ready,true);
 assert.equal(g.products[0].name,"HR · Gel");
 assert.equal(g.products[0].target,p.target);
 assert.equal(localLimit(g,p.name,DEFAULT_GOALS).targetCpa,4.95);
 assert.equal(localLimit(g,p.name,{targetCpa:4,maxCpa:5}).targetCpa,4);
 assert.equal(banners([sample])[0].signal,"proven");
 assert.equal(rankBanners([{...sample,spend:26}],"bg",1,8,g)[0].signal,"costly");
});
test("no expansion on uncertain or mixed offers",()=>{
 for(const rows of [group.slice(1),group.map(o=>({...o,country:"BG"})),group.map(o=>({...o,courierGuess:true})),group.map(o=>({...o,missing:["Gel"]})),group.map(o=>({...o,stage:"returned"})),group.concat(Array(4).fill({...baseOrder,stage:"pending"}))])
 assert.equal(offers(rows).pages[0].ready,false);
 const g=offers(group),key=g.pages[0].name;
 const action=(keys,spend)=>decide({goals:DEFAULT_GOALS,days:3,ordersPerDay:1,totalBudget:10,now:new Date(),ads:[],drafts:[],adsets:[],boxes:[{...budgetLimit(g,keys,DEFAULT_GOALS),id:"1",name:"Box",active:true,level:"adset",spend,conv:4,budget:10,lastUpAt:null,value:80}]}).actions[0]?.to;
 assert.equal(action([key,"other"],10),undefined);
 assert.equal(action([key],22),undefined);
 assert.equal(action([key],18),12);
 assert.equal(action([key],32),7.5);
});

import {exactAd} from "../netlify/lib/ad-source.mts";
test("resolve alternate UTM fields without names, false campaign matches or conflicting ads",()=>{
  const known=new Set(["123456789012345678","789"]);
  assert.equal(exactAd({ad_id:"456",ad:" 123456789012345678 "},known),"123456789012345678");
  assert.equal(exactAd({ad_id:"456",adset:"789",campaign:"789"},known),"789");
  assert.equal(exactAd({ad_id:"789",ad:"123456789012345678"},known),"");
  assert.equal(exactAd({ad_id:"456",ad:"ad 789"},known),"");
  assert.equal(exactAd(null,known),"");
});
