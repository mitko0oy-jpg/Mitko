import {test} from 'node:test';
import assert from 'node:assert/strict';
import {trackingAudit,reviewTime,goalBlock} from '../netlify/lib/ad-diagnostics.mts';
import {reviewActions} from '../netlify/lib/review-window.mts';
import {newAdTags} from '../netlify/lib/meta.mts';
import {adTag} from '../netlify/lib/ad-source.mts';
import {entryRoles} from '../netlify/lib/entry-ads.mts';

const goals={hoursFrom:8,hoursTo:21,checkEveryHours:72,targetCpa:5.5,dailyCap:40,lookbackDays:3};
const ads=[{id:"100",on:true,name:'<img onerror=alert()>',entry:{tag:"",visits:2,checkout:1,filling:1,forms:0,review:true}},
  {id:"200",on:true,name:"Second",entry:{visits:0,tag:"od_ad",hold:true}},
  {id:"300",on:true,name:"No spend",entry:{tag:"utm_id"}},
  {id:"500",on:true,name:"Not tagged",entry:{review:true}}];
const pages=[{name:"shop.test/offers",spend:12.25,meta:2,orders:0},{name:"shop.test/page",spend:7.75,meta:1,orders:1}];
const results={pages,all:{orders:1,spend:20,meta:3,partial:true,delivered:1,returned:0,open:0},diagnosticAds:[
  {id:"100",page:pages[1].name,spend:7.75,meta:1,orders:1,delivered:1},
  {id:"200",page:pages[0].name,spend:10.25,meta:2,orders:0},
  {id:"400",name:"archived",page:pages[0].name,spend:2,meta:0,orders:0},
]};
test('page exposure is counted once, current activity and historical orders are separate',()=>{
  const d=trackingAudit(ads,results);
  assert.deepEqual(d.unlinked,{spend:12.25,pages:1,meta:2,pct:61.25});
  assert.equal(d.totals.seen,1);
  assert.equal(d.totals.active,4);
  assert.equal(d.totals.review,2);
  assert.equal(d.totals.protected,1);
  assert.deepEqual(d.items.map(a=>[a.id,a.issue]),[["200","orders"],["100","form"],["400","history"],["300","wait"],["500","tag"]]);
  assert.equal(trackingAudit([], {pages:[],all:{spend:0},diagnosticAds:[]}).unlinked.pct,null);
});
test('a verified ID stays visible during Meta review without adding activity or attributing sales',()=>{
  const edited={id:"400",name:"Edited",account_id:"one",active:false,changed:"2026-12-17",
    tags:"utm_content={{ad.name}}&od_ad={{ad.id}}"};
  const roles=entryRoles([edited,{...edited,id:"401",account_id:"two"},
    {...edited,id:"402",link:"https://shop.test/?od_ad=401"}],"one",[],[]);
  assert.deepEqual([...roles.keys()],["400"]);
  const entry=roles.get("400");
  assert.equal(entry.paths,0);
  const d=trackingAudit([...ads,{...edited,on:false,entry}],results);
  assert.deepEqual(d.totals,trackingAudit(ads,results).totals);
  const item=d.items.find(x=>x.id==="400");
  assert.deepEqual([item.active,item.tag,item.orders,item.review,item.protected],[false,"od_ad",0,false,false]);
});
test('review does not trigger early, respects Sofia hours and DST',()=>{
  const now=Date.parse('2026-03-26T20:01:00Z');
  assert.equal(reviewTime('2026-03-26T20:00:00Z',goals,now).next,'2026-03-30T05:00:00.000Z');
  assert.equal(reviewTime('2026-12-10T07:22:00Z',goals,Date.parse('2026-12-13T07:21:59Z')).due,false);
  assert.equal(reviewTime(undefined,goals,Date.parse('2026-12-10T07:35:12Z')).due,true);
});
test('fallback goal uses completed orders, not count of checkouts',()=>{
  const e={be:18,target:13.5,finished:20};
  assert.equal(goalBlock(e),'');
  assert.match(goalBlock({...e,finished:19}),/20/);
  assert.match(goalBlock({...e,incompleteOrders:1}),/себестойност/);
  assert.match(goalBlock({...e,invalidValues:1}),/ДДС/);
  assert.match(goalBlock({...e,target:0.1}),/0,50/);
});
test('blocked actions explain the actual policy and never expose approval keys',()=>{
  const blocked=[];
  const actions=reviewActions([{level:"ad",kind:"pause",name:"A",id:"100",key:"test"}],ads,null,false,3,blocked);
  assert.equal(actions.length,0);
  assert.equal(blocked[0].key,undefined);
  assert.match(blocked[0].reason,/Номерът/);
});
test('new ad must not copy a fixed ad ID or contradict a link parameter',()=>{
  assert.throws(()=>newAdTags('https://shop.test/?ad_id=309','utm_id={{ad.id}}'),/ad_id/);
  assert.throws(()=>newAdTags('https://shop.test/','utm_id=a&utm_id=b'),/utm_id/);
  const link='https://shop.test/?utm_id=405&ad_id={{ad.id}}';
  const tags=newAdTags(link,'');
  assert.doesNotMatch(tags,/od_ad/);
  assert.equal(adTag("309",link,tags),"ad_id");
});
test('new ad tag validation checks the raw template before link overrides',()=>{
  const macro='{{ad.id}}';
  assert.throws(()=>newAdTags(`https://shop.test/?od_ad=${macro}`, 'od_ad=309'), /od_ad/);
  assert.throws(()=>newAdTags(`https://shop.test/?ad_id=${macro}`, `ad_id=${macro}&ad_id=309`), /ad_id/);
  assert.throws(()=>newAdTags('https://shop.test/?utm_id=405','utm_id=a&utm_id=b'), /utm_id/);
  assert.throws(()=>newAdTags('https://shop.test/?utm_source=fb','utm_source=facebook&utm_source=google'), /utm_source/);
  // Preserve the established campaign-ID and source override, with exact macro fallback.
  const link='https://shop.test/?utm_id=405&utm_source=fb';
  const tags=newAdTags(link,`%75tm_id=${macro}&utm_source=facebook&utm_medium=paid&ref=blue`);
  assert.equal(tags,`utm_medium=paid&ref=blue&od_ad=${macro}`);
  assert.equal(newAdTags(link,tags),tags);
  assert.equal(adTag('309',link,tags),'od_ad');
  // Identical explicit macros are safe and deduplicate, including encoded key names.
  const explicit=`https://shop.test/?od_ad=${macro}`;
  assert.equal(newAdTags(explicit,`%6fd_ad=${macro}`),'utm_source=facebook&utm_medium=paid');
});
test('diagnostic rendering escapes ad names, limits hidden results and handles unavailable data',async()=>{
  globalThis.addEventListener=()=>{};
  const {auditPanel,auditRow,auditSummary,reviewSummary}=await import('../public/assets/ad-diagnostics.js');
  const {deskHeader}=await import('../public/assets/pilot-desk.js');
  const ov={diagnostics:trackingAudit(ads,results),results,market:{},plans:[],mode:'semi',knowledge:{entryAds:ads},
    controls:{ready:true,pending:[],goals,review:reviewTime(null,goals),partial:true},ideas:[],today:{made:0,perDay:4}};
  const header=deskHeader(ov,{admin:false,acc:()=>({name:"Test",managed:true,goals})});
  assert.match(header,/id="pd-audit"/);
  assert.match(auditPanel(ov),/shop.test\/offers/);
  assert.match(auditSummary(ov),/61,3%/);
  assert.match(reviewSummary(ov),/синхронизация/);
  assert.doesNotMatch(auditRow(ov.diagnostics.items[1]),/<img/);
  assert.match(auditSummary({}),/не се зареди/);
});
