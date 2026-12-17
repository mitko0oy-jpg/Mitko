import test from "node:test";
import assert from "node:assert/strict";
import {applicable,forbiddenCopy,lessons,ownerData} from "../netlify/lib/business-memory.mts";
import {auditOf,missingSteps,steps} from "../netlify/lib/funnel-method.mts";
import {renderLabPage} from "../netlify/lib/lab-page.mts";

test("remember facts only in the selected group and date window",()=>{
  const book={entries:[
    {kind:"fact",text:"Sample",adset_id:"",until:""},
    {kind:"ban",text:"Гарантиран резултат",adset_id:"101",until:"2026-03-05"},
    {kind:"test",text:"Draft",adset_id:"102",until:""},
  ]};
  const day="2026-03-05";
  const rules=applicable(book,day,["101"]);
  assert.deepEqual(ownerData(rules).map(x=>x.text),["Sample","Гарантиран резултат"]);
  assert.equal(applicable(book,day).length,1);
  assert.equal(applicable(book,"2026-03-06",["101"]).length,1);
  for (const field of ["headline","primary","overlay","text_seen","description","hook"])
    assert.equal(forbiddenCopy(rules,"101",{[field]:"Тук ГАРАНТИРАН – резултат!"}),true);
  assert.equal(forbiddenCopy(rules,"102",{headline:"Гарантиран резултат"}),false);
  assert.equal(forbiddenCopy(rules,"101",{overlay:"Гарантиран резултатен"}),false);
});
test("require repeatable outcomes on the same market and page, re-evaluate after returns",()=>{
  const b={id:"101",market:"BG",page:"example.test/a",signal:"proven",title:"A clear headline",spend:12,orders:4,delivered:3,returned:0,meta:4,targetCpa:4};
  const pair=[b,{...b,id:"102"}];
  assert.deepEqual(lessons([b,{...b,market:"GR"},{...b,page:"example.test/b"}]),[]);
  assert.equal(lessons(pair)[0].state,"repeat");
  assert.equal(lessons([...pair,{...b,id:"103",orders:0,delivered:0,signal:"unlinked"}])[0].state,"tracking");
  assert.equal(lessons([b,{...b,id:"102",delivered:0,returned:4,signal:"returns"}])[0].state,"returns");
  assert.equal(lessons([b,{...b,id:"102",spend:25}])[0].state,"cost");
  assert.equal(lessons([b,{...b,id:"102",delivered:0}])[0].state,"wait");
});
test("an audit needs valid evidence from the supplied outline and a single focus",()=>{
  const items=steps.map(s=>({y:s.step/10}));
  const audit=steps.map(s=>({step:s.step,state:"present",element:s.step-1,note:"Evidence"}));
  assert.deepEqual(auditOf(audit,1,items).risks,[]);
  for(const a of [audit.slice(1),[...audit,audit[2]],[...audit.slice(1),audit[1]],audit.map(x=>({...x,element:45})),audit.map(x=>({...x,element:10-x.step})),[]])
    assert.ok(auditOf(a,1,items).risks.length);
  assert.ok(auditOf(audit,11,items).risks.length);
});
test("require all ten sections on new pages while preserving the previous layout",()=>{
  const block={title:"Accountability",text:"An example"};
  const page={title:"Example",subtitle:"Details",benefits:["One","Two","Three"].map(title=>({...block,title})),
    trust:block,audience_title:"Who",audience:["Problem"],obstacle:block,inside_title:"How",inside:["A","B"],
    sample_title:"Preview",sample:"Example",outcome:block,delay:block,offer_title:"Offer",offer:["1 copy"],
    value:"Value",how:"Form",now:"Preorder",cta:"Order",faq:[{q:"When",a:"Later"}]};
  assert.deepEqual(missingSteps(page),[]);
  for(const [i,key] of ["title","benefits","trust","audience","obstacle","inside","outcome","delay","how","faq"].entries())
    assert.deepEqual(missingSteps({...page,[key]:null}),[(i+1)+". "+steps[i].name]);
  assert.ok(missingSteps({...page,benefits:[block,block,block]}).length);
  const old=renderLabPage({test:{content:{page:{title:"Old page",sample:"Old extract"}},opts:{date:"2027-01-01",price:10}},kind:"book",seller:{},publisher:"Test",origin:"https://example.test"});
  assert.match(old,/Old extract/);
  assert.doesNotMatch(old,/data-step=/);
});

import {diagnose} from "../netlify/lib/funnel-path.mts";

test("compare like-for-like Meta funnel stages and flag scarce or invalid counts",()=>{
  const current={visits:120,checkout:60,filling:40,ordered:5};
  const previous={...current,ordered:20};
  const result=diagnose(current,previous);
  assert.equal(result.rates[2].delta,-37.5);
  assert.match(result.check,/задължителните/);
  assert.equal(diagnose({...current,filling:19},previous).rates[2].delta,null);
  assert.deepEqual(diagnose({...current,ordered:50},previous).rates,[]);
});

import {entryRoles} from "../netlify/lib/entry-ads.mts";
import {srcOf} from "../netlify/lib/attribution.mts";
import {decide,DEFAULT_GOALS} from "../netlify/lib/ads-engine.mts";

test("first tracked ad guards assists, never a guess, last-click copy or previous creative",()=>{
  const ads=["301","302","303","304"].map(id=>({id,account_id:id==="303"?"b":"a",name:id,changed:id==="304"?"2026-03-05":""}));
  const ordered_at="2026-03-06T12:00:00Z";
  const t=Date.parse("2026-03-05T05:30:00Z")/1000;
  const src=srcOf({vsource:"Facebook",utm:{id:"302"},trail:[{s:"Facebook",u:{n:"301",id:"100"},t},{s:"Facebook",u:{id:"302"},t:t+86400}]},ordered_at);
  assert.equal(src.first.ad,"301");
  const order=(id,change={},stage="delivered")=>({id,stage,src:{...src,...change},ordered_at});
  const rows=entryRoles(ads,"a",[
    order(1),order(1),order(2,{fine:"direct",later:true,ad_id:"301"},"returned"),
    order(3,{ad_id:"301"}),order(4,{touches:1,ad_id:"301"}),order(5,{},"canceled"),
    order(6,{first:{...src.first,ad:"303"}}),order(7,{first:{...src.first,ad:"304"}}),
    order(8,{first:{...src.first,ad_id:"302"}}),order(9,{first:{...src.first,ad:"name"}}),
    order(10,{ad_id:"",fine:"meta_ads"}),order(11,{first:{...src.first,at:"2025-11-01"}})
  ],[]);
  const r=rows.get("301");
  assert.equal(rows.size,2);
  assert.equal(rows.get("302").role,"close");
  assert.equal(rows.has("303"),false);
  assert.equal(rows.has("304"),false);
  assert.deepEqual([r.hold,r.first,r.assists,r.otherAd,r.otherChannel,r.unclear,r.delivered,r.returned],[true,5,2,1,1,1,1,1]);
  assert.equal(entryRoles(ads,"a",[order(3,{ad_id:"301"})],[]).get("301").hold,false);
  const a={id:"301",adsetId:"123",name:"Ad",ageH:200,active:true,spend:200,conv:0,cpa:null,freq:8,clicks:20,impressions:7000};
  const input={goals:DEFAULT_GOALS,days:7,now:new Date(),totalBudget:0,ordersPerDay:0,boxes:[],adsets:[],drafts:[{id:7,adsetId:"123",name:"Swap"}]};
  assert.equal(decide({...input,ads:[a]}).actions[0].kind,"pause");
  for(const spend of [200,1]){
    const guarded=decide({...input,ads:[{...a,spend,entryReason:"check"}]});
    assert.equal(guarded.verdicts.get("301").v,"entry");
    assert.equal(guarded.actions.length,0);
  }
});

import {adTag} from "../netlify/lib/ad-source.mts";
test("alternate tags and missing first touch require review before pausing or swapping",()=>{
  assert.equal(adTag("309","","utm_id={{campaign.id}}&utm_content={{ad.id}}"),"utm_content");
  assert.equal(adTag("309","https://shop.test/?utm_term=%7B%7Bad.id%7D%7D"),"utm_term");
  assert.equal(adTag("309","","utm_content={{ad.name}}&utm_term={{adset.id}}"),"");
  assert.equal(adTag("309","","utm_id=405&ad_id=309"),"ad_id");
  assert.equal(adTag("309","","utm_id=405&ad_id=309",new Set(["309","405"])),"");
  assert.equal(adTag("309","","utm_id=309&utm_id=444"),"");
  const ads=[{id:"309",account_id:"a",active:true,name:"ad",tags:"utm_content={{ad.id}}"}];
  const order={id:1,ordered_at:"2026-03-06T12:00:00Z",stage:"delivered",src:{fine:"meta_ads",ad:"309",first:{at:"2026-03-06T11:00:00Z",fine:"meta_ads"},touches:1}};
  const role=(o)=>entryRoles(ads,"a",[o],[]).get("309");
  const legacy=role(order);
  assert.deepEqual([legacy.first,legacy.single,legacy.review,legacy.assists],[1,1,true,0]);
  assert.equal(role({...order,src:{...order.src,touches:2}}).first,0);
  assert.equal(role({...order,src:{...order.src,later:true}}).first,0);
  assert.equal(role({...order,src:{...order.src,first:{...order.src.first,captured:true,ad:"309"}}}).review,false);
  const a={id:"309",adsetId:"123",name:"Ad",ageH:200,active:true,spend:200,conv:0,cpa:null,freq:8,clicks:20,impressions:7000,reviewReason:"Tracking"};
  const input={goals:DEFAULT_GOALS,days:7,now:new Date(),totalBudget:0,ordersPerDay:0,boxes:[],adsets:[],drafts:[{id:7,adsetId:"123",name:"Swap"}]};
  for(const spend of [200,1]){
    const guarded=decide({...input,ads:[{...a,spend}]});
    assert.equal(guarded.verdicts.get("309").v,"review");
    assert.equal(guarded.actions.length,0);
  }
});

import {newAdTags} from "../netlify/lib/meta.mts";
test("new ad tags do not overwrite a campaign ID, a custom value or an existing macro",()=>{
  const link="https://shop.test/gel?utm_id=1122&utm_source=fb";
  const tags=newAdTags(link,"utm_source=facebook&utm_medium=paid&utm_id={{ad.id}}&ref=blue");
  assert.equal(tags,"utm_medium=paid&ref=blue&od_ad={{ad.id}}");
  assert.equal(adTag("300",link,tags),"od_ad");
  assert.equal(newAdTags(link,tags),tags);
  assert.throws(()=>newAdTags("https://shop.test/?utm_id=555&od_ad=333",""),/od_ad/);
});
test("four observed roles, no duplicate middle assists or cross-account leakage",()=>{
  const ids=["301","302","303","304","305"];
  const ads=ids.map(id=>({id,account_id:id==="305"?"b":"a",active:true,name:id,tags:"utm_id={{ad.id}}"}));
  const when=Date.parse("2026-03-05T05:30:00Z");
  const order=(id,path)=>({id,stage:"delivered",ordered_at:new Date(when+500000),src:srcOf({vsource:"Facebook",utm:{id:path.at(-1)},trail:path.map((a,i)=>({s:"Facebook",t:when/1000+i*5,u:{id:"100",aid:a}}))})});
  const rows=entryRoles(ads,"a",[order(1,["301","302","302","303"]),order(1,["301","303"]),order(2,["304"]),order(3,["305","303"]),order(4,["301","302","303"]),order(5,["301","302","303"])],[],[{u:{aid:"301"},at:new Date(),visits:2},{u:{aid:"301",later:true},at:new Date(),visits:5}]);
  assert.deepEqual(ids.map(id=>rows.get(id)?.role),["open","warm","close","full",undefined]);
  assert.equal(rows.get("302").middle,3);
  assert.equal(rows.get("302").taken,3);
  assert.equal(rows.get("302").hold,true);
  assert.equal(rows.get("301").visits,2);
  assert.equal(rows.get("302").repeated,true);
  assert.equal(rows.get("304").repeated,false);
  assert.equal(rows.get("304").paths,1);
  assert.equal(rows.get("303").closed,4);
});
