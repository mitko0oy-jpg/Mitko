import {readFileSync} from "node:fs";
import assert from "node:assert/strict";
import {Script, runInNewContext} from "node:vm";
const base=new URL("../landing/zdravets/",import.meta.url);
const file=name=>readFileSync(new URL(name,base),"utf8");
const list=JSON.parse(file("pages.json"));
for(const {out} of list){
  const blocks=[...file(out+".html").matchAll(/<script>([\s\S]*?)<\/script>/g)];
  for(const [,body] of blocks) new Script(body,{filename:out+".html"});
}
const js=file('produkt.html').split('<script>').pop().split('</script>')[0];
const source=js.slice(0,js.indexOf('/* ---------- init ---------- */'));
const doc={dataset:{page:'product'},querySelector:()=>null,querySelectorAll:()=>[],classList:{add(){},remove(){}},addEventListener(){}};
const ctx={document:{...doc,currentScript:{previousElementSibling:doc}},window:{clarity(){},addEventListener(){}},URLSearchParams,location:{pathname:'/gel-za-stavi',search:''},assert,console,setTimeout,clearTimeout,setInterval:()=>{},localStorage:{getItem(){},setItem(){}}};
for (const {out} of list) {
  const block=file(out+'.html').split('<script>').pop().split('</script>')[0];
  const root={...doc,dataset:{page:out}};
  runInNewContext(block.slice(0,block.indexOf('/* ---------- init ---------- */'))+' productLook(P("gel")); productLook(P("vein")); })();',{...ctx,document:{...ctx.document,currentScript:{previousElementSibling:root}}},{timeout:2000});
}
runInNewContext(source+`
const main=(store,price,bf=true)=>({store,price,qty:1,bf});
for(const [id,office,gifts] of [['bf2',24.8,0],['bf3',29.8,1],['bf4',32.8,1],['bf5',34.8,2],['bf7',37.9,2]]){
 const b=B(id);
 assert.equal(quoteCart([],main(b.store,b.price),[]).office,office);
 assert.equal(hasGift(b.store)?giftPacksFor(b.store):0,gifts);
}
// спреят: 12 пластира за стави подарък към 2 спрея, 24 – към 3 спрея (gift в PACKS), 1 спрей – без подарък
for(const [store,gifts] of [[5,0],[44,1],[45,2]]) assert.equal(hasGift(store)?giftPacksFor(store):0,gifts);
assert.equal(giftFromOf(P('spray')),2);
assert.equal(giftFromOf(P('gel')),3);
assert.ok(giftEarned([{productId:44,quantity:1}]));
assert.ok(giftEarned([{productId:45,quantity:1},{productId:25,quantity:1}]));
assert.ok(!giftEarned([{productId:5,quantity:2}]));
assert.equal(giftQty([{productId:44,quantity:1}]),1);
assert.equal(giftQty([{productId:45,quantity:1}]),2);
assert.equal(giftQty([{productId:45,quantity:1},{productId:87,quantity:1}]),2);
{
 const sp=P('spray'), top=productTop(sp,LANDING.spray,{packs:PACKS.spray,theme:THEMES.spray,reviewsOn:false}), offers=landingOffers(sp,LANDING.spray);
 assert.equal(top.split('+ подарък: 12 пластира за стави и мускули').length-1,1);
 assert.ok(top.includes('+ подарък: 2 пакета пластири за стави (24 бр.)'));
 assert.ok(top.includes('Вземи <b>2 или повече</b>') && top.includes('а към 3 спрея <b>24 пластира</b>'));
 assert.ok(top.includes('Безплатно до офис'));
 for(const t of ['19,90','29,90','37,90']) assert.ok(top.includes(t));
 assert.equal(offers.split('bv-gift--pic').length-1,2);
 assert.ok(offers.includes('2 × 19,90') && offers.includes('пластири 14,90'));
 assert.ok(offers.includes('3 × 19,90') && offers.includes('пластири 2 × 14,90') && offers.includes('доставка 4,90'));
 assert.equal(money(packCalc(sp,PACKS.spray[1]).regular),54.7);
 assert.equal(money(packCalc(sp,PACKS.spray[2]).regular),94.4);
 assert.ok(!top.includes('undefined') && !offers.includes('undefined'));
 // продукт без подарък към пакетите си остава както беше
 const hy=P('hyal'), hyTop=productTop(hy,LANDING.hyal,{packs:PACKS.hyal,theme:THEMES.hyal,reviewsOn:false});
 assert.ok(!hyTop.includes('пластира за стави и мускули'));
 assert.equal(giftPacksOf(hy).length,0);
}
const spray=P('spray').store, combo=main(87,37.9), five=main(43,29.9);
assert.equal(quoteCart([],combo,[spray]).office,47.85);
assert.equal(quoteCart([],combo,[spray]).address,53.75);
assert.equal(quoteCart([],five,[77]).office,40.7);
assert.equal(quoteCart([],five,[77]).address,41.7);
assert.equal(quoteCart([],five,[77,78]).sub,44.7);
assert.equal(quoteCart([{productId:43,price:29.9,quantity:1}],combo,[spray]).office,47.85);
assert.equal(quoteCart([{productId:65,price:9.95,quantity:1}],combo,[]).office,47.85);
assert.equal(quoteCart([{productId:65,price:9.95,quantity:1}],five,[]).office,49.8);
assert.equal(quoteCart([],main(60,34.9,false),[]).office,39.8);
// 3 спрея за 37,90 € са над прага: безплатно до офис, до адрес + 5,90 €
assert.equal(quoteCart([],main(45,37.9,false),[]).office,37.9);
assert.equal(quoteCart([],main(45,37.9,false),[]).address,43.8);
assert.equal(quoteCart([],main(44,29.9,false),[]).office,34.8);
assert.equal(quoteCart([],main(5,19.9,false),[]).office,24.8);
assert.equal(delivered(35.9).ship,0);
assert.equal(delivered(35.89).ship,4.90);
assert.equal(money(27.90/4),6.98);
const boxes=[{productId:91,quantity:1},{productId:33,quantity:2},{productId:34,quantity:1}];
assert.equal(comboState(boxes).valid,false);
boxes.push({productId:35,quantity:1});
assert.ok(comboState(boxes).valid);
assert.equal(comboState(boxes.concat({productId:36,quantity:1})).valid,false);
assert.equal(delivered(PATCH_COMBOS.find(c=>c.store===91).price).office,34.80);
assert.equal(delivered(PATCH_COMBOS.find(c=>c.store===42).price).office,35.90);
console.log("prices, gift counts, thresholds, combo guard OK");
const gel=P('gel'), markup=pdpTop(gel,LANDING.gel,{packs:PACKS.gel,theme:THEMES.gel,reviewsOn:true});
assert.ok(markup.includes('data-sp-buy') && markup.includes('data-bv-total'));
assert.ok(markup.includes('7 гела по 20 г + 24 пластира подарък'));
assert.ok(markup.includes('pack-gel-7-gift.webp'));
assert.ok(!markup.includes('ужилвания'));
assert.ok(!gelAfter(LANDING.gel).includes('undefined'));
for(const k of PACKS.gel){
 location.search='?pack='+k.key;
 const top=pdpTop(gel,LANDING.gel,{packs:PACKS.gel});
 assert.ok(top.includes('value="'+k.key+'" checked'));
 assert.ok(top.includes('data-zn-pack-img src="'+gelPhoto(k)+'"'));
 assert.ok(!top.includes('undefined'));
}
console.log("gel gallery and pack links OK");
})();`,ctx,{timeout:3500});
