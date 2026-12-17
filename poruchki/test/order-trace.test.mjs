import test from "node:test";
import assert from "node:assert/strict";
import {traceOrders,checkParams,tracePeriod} from "../netlify/lib/order-trace.mts";
import {srcOf} from "../netlify/lib/attribution.mts";
import {exactAd} from "../netlify/lib/ad-source.mts";
const act="act_111",alt="act_222";
const campaign={id:"100",name:"C",level:"campaign",account_id:act,status:"ACTIVE",effective_status:"ACTIVE"};
const set={...campaign,id:"200",name:"S",level:"adset",campaign_id:"100"};
const ad={...set,id:"300",name:"A",level:"ad",adset_id:"200",link:"https://shop.test/offer?utm_content=label",tags:"utm_campaign={{campaign.id}}"};
const b={...ad,id:"301",name:"B",tags:"utm_id={{ad.id}}",link:"https://shop.test/"};
const objects=[campaign,set,ad,b,{...ad,id:"302",name:"Old",link:"",status:"ARCHIVED"},{...b,id:"400",name:"Elsewhere",account_id:alt}];
const sale=(over={},extra={})=>({day:"2026-12-15",order_no:"123",shop:"s",src:{channel:"meta",fine:"meta_ads",...over},...extra});
const report=sales=>traceOrders(act,objects,sales,[{ad_id:"300",spend:40}],2);
test("three full Sofia days are independent of DST and current partial day",()=>{
  assert.deepEqual(tracePeriod(3,Date.parse("2026-03-29T21:15:00Z")),{from:"2026-03-27",to:"2026-03-29"});
  assert.deepEqual(tracePeriod(3,Date.parse("2026-12-16T22:00:00Z")),{from:"2026-12-14",to:"2026-12-16"});
  assert.throws(()=>tracePeriod(2));
});
test("order total reconciles once across ID, name, static tag, ad set and campaign",()=>{
  const r=report([sale({ad_id:"100",extra_id:"300"}),sale({ad:"A"}),sale({ad:"label"}),sale({adset:"200"}),sale({campaign:"C"}),
    sale({ad_id:"400"}),sale({later:true,ad_id:"300"}),sale({ad_id:"300",ad:"301"}),sale({ad_id:"302"}),sale({channel:"calls",ad:"A"})]);
  assert.equal(r.linked,5);
  assert.deepEqual(r.counts,{exact:1,label:2,adset:1,campaign:1});
  assert.equal(r.byName,1);assert.equal(r.byLabel,1);
  assert.deepEqual(r.excluded,{conflict:1,older:1,archived:1});
  assert.equal(r.repairs[0].related,2);
  assert.equal(r.repairs[0].spend,20);
  assert.equal(r.repairs[0].suffix,"&od_ad={{ad.id}}");
  assert.doesNotMatch(JSON.stringify(r),/shop.test|Elsewhere|utm_campaign|secret/);
});
test("potential matching evidence stays separate and never upgrades the original order",()=>{
  const form={utm:{s:"facebook",aid:"300"}};
  const list=[sale({ad:"A"},{forms:[form]}),sale({adset:"200"},{recorded:["301"]}),
    sale({ad:"A"},{recorded:["301"]}),sale({campaign:"100"},{forms:[form,form]}),
    sale({ad:"A"},{forms:[{utm:{s:"facebook",id:"300",later:true}}]}),sale({ad:"A"},{recorded:["400"]}),
    sale({ad:"A",first:{ad:"300"},ad_path:[{ids:["300"]}]}),sale({ad:"A"},{recorded:["301"],forms:[form]})];
  const before=JSON.stringify(list),r=report(list);
  assert.deepEqual(r.evidence,{store:1,form:1,ambiguous:5,none:1});
  assert.equal(r.counts.exact,0);
  assert.deepEqual(r.orders.filter(x=>x.candidate).map(x=>x.candidate),["300","301"]);
  assert.equal(JSON.stringify(list),before);
});
test("only append safe parameters and preserve campaign IDs, never replace existing URL strings",()=>{
  const known=new Set(["300","301"]);
  const check=(tags,link="https://shop.test/")=>checkParams({...ad,tags,link},known);
  for(const tags of ["utm_source=google&od_ad={{ad.id}}","ttclid=123&od_ad={{ad.id}}","od_ad=301","ad_id=888","utm_id=301","utm_id=1&utm_id=2","OD_AD={{ad.id}}","utm_source=google","od_ad=","u={{ad.id}}"])assert.equal(check(tags).state,"review",tags);
  assert.equal(check("utm_id={{campaign.id}}").suffix,"&od_ad={{ad.id}}");
  assert.equal(check("").suffix,"od_ad={{ad.id}}");
  assert.equal(check("od_ad={{ad.id}}").state,"tagged");
  assert.equal(check("utm_content={{ad.id}}").state,"tagged");
  assert.equal(check("utm_id=123","https://shop.test/?utm_id=99").state,"review");
  assert.equal(check("","").state,"review");
});
test("different media, remembered traffic and incompatible channel signals block attribution",()=>{
  const ad={s:"facebook",id:"300",m:"paid"};
  for(const input of [{vutm:{...ad,later:true},utm:ad},{vutm:ad,utm:{m:"organic"}},{vsource:"Facebook",utm:{...ad,ck:"gclid"}},
    {vsource:"TikTok",utm:ad},{vsource:"Facebook",utm:{...ad,s:"google"}},{vutm:ad,utm:{ck:"ttclid"}}]){
    const src=srcOf(input);
    assert.equal(src.ad_conflict,true);
    assert.equal(exactAd(src,new Set(["300"])),"");
    assert.equal(src.ad_id,undefined);
  }
  assert.equal(exactAd(srcOf({vsource:"Facebook",vutm:ad,utm:{m:"paid"}}),new Set(["300"])),"300");
});
