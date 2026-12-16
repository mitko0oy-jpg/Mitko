import test from "node:test";
import assert from "node:assert/strict";
import {catalog,catalogStatus,eduGuide,education} from "../lib/catalog.mjs";
import {extras,parseE,syncSite} from "../lib/catalog-sync.mjs";
import {quoteZ,renderZdravets} from "../lib/zdravets.mjs";
import {memoryStore} from "../lib/store.mjs";
import {buildPriceList} from "../lib/site-price.mjs";
import {initiationData} from "../lib/callback.mjs";
import {upsellEdit} from "../lib/platform.mjs";
import {shopSite} from "../lib/engine.mjs";
import {pickupVariables} from "../lib/pickup-calls.mjs";

const data=await catalog(memoryStore(),"z");
const q=(pairs,d="econt_office")=>quoteZ(data,{items:pairs.map(([product_id,quantity])=>({product_id,quantity})),delivery:d});
test("public gel packs including the actual office threshold and gifts",()=>{
 for(const [n,amount,gifts] of [[2,19.9,0],[3,24.9,1],[4,27.9,1],[5,29.9,2],[7,37.9,2]]){
   const r=q([["gel",n]]);
   assert.deepEqual(r.errors,[]);assert.equal(r.gift?.packs||0,gifts);
   assert.equal(r.subtotal,amount);assert.equal(r.delivery.price,n===7?0:4.9);
   assert.equal(q([["gel",n]],"speedy_address").delivery.price,5.9);
 }
 assert.equal(q([["bf7",1]]).total,37.9);
 assert.equal(q([["trio",1]]).subtotal,22.9);
 assert.ok(q([["gel",1]]).errors.length);
 assert.ok(q([["sg",1]]).errors.length);
 assert.match(renderZdravets(data),/24 броя/);
});
test("wellness quantities include the gifts exactly once with correct combo identifiers",()=>{
 for(const [n,price,store] of [[3,22.9,41],[4,29.9,91],[5,35.9,42]]){
   const r=q([["apetit",n-1],["berberin",1]]);
   assert.deepEqual(r.errors,[]);assert.equal(r.lines.length,1);assert.equal(r.subtotal,price);
   assert.match(r.lines[0].cb,new RegExp("№"+store));assert.equal(r.delivery.price,n===5?0:4.9);
 }
 assert.equal(q([["berberin",1]]).subtotal,12.9);
 assert.ok(q([["berberin",2]]).errors.length);
});
test("EDU orders cannot receive cosmetics, old lessons or a patch edit",async()=>{
 const store=memoryStore(),o={site:"edubel",items:[{name:"НВО по БЕЛ"}]};
 assert.ok(education(o));assert.equal(shopSite(o),"edubel.bg");assert.equal(upsellEdit(o,"one_box"),null);
 assert.equal(upsellEdit({site:"zdravets"},"one_box"),null);
 assert.equal(pickupVariables({...o,shop:"edubel",name:"Тест",total:25}).shop_name,"Еду БЕЛ");
 await store.setJSON("pending/359888000001",{at:new Date().toISOString(),variables:{shop_site:"edubel.bg",order_key:"test"}});
 const {response}=await initiationData({store,body:{caller_id:"0888000001"},lessons:[{text:"buy patches"}]});
 const a=response.conversation_config_override.agent;
 assert.match(a.first_message,/Еду БЕЛ/);
 assert.doesNotMatch(a.prompt.prompt,/гел за|пластир|buy patches|пчелна/i);
 assert.match(a.prompt.prompt,/130 карти/); assert.match(a.prompt.prompt,/600 въпроса/);
 assert.match(a.prompt.prompt,/ДЗИ/);
});
const block=p=>`DECKS:()=>d,DELIVERY_FROM:()=>y,DZI:()=>b,FREE_SHIP_FROM:()=>f,FREE_SHIP_LATER:()=>l,LADDER:()=>a,PRICES:()=>c,TRIO_GIFT:()=>g}
var t={plans:{m1:{title:"one",price:990},m6:{price:2990},m12:{price:3990}}},b={price:2490},a=[0,${p},3990,4980];
var x=0,c={"lit-1":${p},"ezik-1":${p},duo:3990},y=490,f=4980,l=null,g={store:[69],until:"2099-12-31"},d={lit:{sub:"40 карти"},ezik:{sub:"40 карти"},mat:{sub:"50 карти"}};
var r={packages:{"dos-1":{title:"book",price:1490},"dos-lit":{price:3480}}}`;
test("published version change updates reference, inconsistent price blocks, no script execution, recovery",async()=>{
 const store=memoryStore(),alerts=[];
 let pointer="a",html=block(2490),reads=0;
 const read=async u=>u.endsWith("version.txt")?pointer.repeat(40):u.endsWith(".html")?(reads++,html):"";
 const sync=()=>syncSite(store,"e",async t=>alerts.push(t),read);
 assert.equal(await sync(),"checked");await sync();assert.equal(reads,1);
 pointer="b";html=block(2690);await sync();
 assert.match(eduGuide(await catalog(store,"e")),/26,90/);
 pointer="c";html=block(2590).replace("duo:3990","duo:4200");
 assert.equal(await sync(),"blocked");assert.equal(await catalog(store,"e"),null);
 assert.equal((await catalogStatus(store))[1].blocked,true);
 await sync();assert.equal(alerts.length,2);
 html=block(2490);assert.equal(await sync(),"checked");
 assert.throws(()=>parseE(block(2490).replace("0,2490","0,(()=>{throw Error()})()")));
 const text="Досиета Пробна матура 600 въпроса "+"САМО 9.90€ ".repeat(3);
 assert.equal(extras(text),990);assert.equal(extras(text.replace("9.90","5.90")),null);
});

test("gift patches set on a site pack itself (2 and 3 sprays) reach the phone quote",()=>{
 const pl=buildPriceList({CONFIG:{shipping:[],promo:{active:true},giftStoreId:32},BUNDLES:[{id:"bf3",items:[["gel",3]],gift:[["plastiri",1]]}],
  PRODUCTS:[{id:"spray",cat:"stavi",name:"Спрей",price:19.9,store:5,packs:"spray"},{id:"gel",cat:"stavi",name:"Гел",price:19.9,store:2,packs:"gel"}],
  PACKS:{spray:[{label:"1 спрей",store:5,price:19.9},{label:"2 спрея",store:44,price:29.9,gift:1},{label:"3 спрея",store:45,price:37.9,gift:2},{label:"4 спрея",store:46,price:45,gift:"2"}],
   gel:[{label:"3 гела",store:53,price:24.9,bundle:"bf3"}]}});
 assert.deepEqual(pl.products[0].packs.map(k=>k.giftPacks||0),[0,1,2,0]);
 assert.equal(pl.products[1].packs[0].giftPacks,1);
});
