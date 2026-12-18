import test from "node:test";
import assert from "node:assert/strict";
import { bgLinkText, bgShippingText } from "../netlify/lib/sms-markets.mts";

const link = "https://mitko-poruchki.netlify.app/t/aBcD1234eF56";
const short = "https://p.example.org/aBcD1234eF56";
const order = {
  tracking_no:"1234567890123", courier:"econt", shop_label:"Здравец", order_no:"1234",
  tracking_url:"https://bad.invalid", customer_name:"Иван", phone:"0888000000",
};
const samples = [
  ["BeeVenom Care Gel 2+1 броя + Подарък 8 бр. билкови пластира", "Гелът е на път."],
  ["Пчелна отрова Пакет 3+2 бр.", "Гелът е на път."],
  ["Лепенки с берберин за апетит и метаболизъм (30 бр.)", "Лепенките пътуват"],
  ["Образователни карти за НВО", "Картите пътуват."],
  ["Литературни досиета", "Книгата е на път."],
  ["Спрей с пчелна отрова", "Спреят е на път."],
  ["Крем с пчелна отрова", "Кремът е на път."],
  ["Пластири с пчелна отрова", "Пластирите идват."],
  ["Гел за разширени вени", "Гелът е на път."],
  ["Крем с конски кестен", "Кремът е на път."],
  ["Лепенки за отслабване", "Лепенките пътуват"],
  ["Пластири за стави", "Пластирите идват."],
  ["Селото, в което никой не умира", "Романът е на път."],
  ["„Седем дни“", "Романът е на път."],
  ["Роман с произволно заглавие", "Романът е на път."],
  ["Книга за пътешествия", "Книгата е на път."],
  ["Как да си купим кола", "Книгата е на път."],
  ["Крем за папиломи и брадавици", "Кремът е на път."],
];

test("one Mobica SMS with product cue and the exact trusted URL for each family",()=>{
  assert.equal(link.length,49);
  assert.equal(short.length,34);
  for(const [name,label] of samples){
    const o={...order,items:[{name}]};
    assert.equal(bgLinkText(o,link),label+" "+link,name);
    for(let n=34;n<=49;n++){
      const url=short.padEnd(n,"X");
      const msg=bgLinkText(o,url);
      assert.ok(msg.length<=67 && msg.endsWith(" "+url),msg);
      assert.equal(msg.split("https://").length,2);
      assert.doesNotMatch(msg,/Иван|0888000000|bad\.invalid|1234567890123|апетит|папиломи|брадавици|вени|произволно|отслабване|[\r\n]/iu);
    }
  }
  assert.equal(bgLinkText({items:[{name:"Лепенки с берберин"}]},short),"Лепенките с берберин са на път. "+short);
  assert.equal(bgLinkText({items:[{name:"Крем с конски кестен"}]},short),"Кремът с конски кестен е на път. "+short);
});

test("no arbitrary labels for unknown, digital, ambiguous or mixed products",()=>{
  const gel={name:"Гел с пчелна отрова https://bad.invalid"};
  const cards={name:"Карти по литература"};
  for(const items of [[],null,["произволно"],[{name:"За седем дни"}],[gel,cards],[gel,{name:"друго"}],
    [{name:"Гел + крем с пчелна отрова"}],[{...cards,digital:true}],[{name:"Тайно заглавие https://bad.invalid"}]]){
    assert.equal(bgLinkText({...order,items},link),"Пратката е на път "+link);
  }
  for(const item of [{...cards,total:0},{...cards,qty:0},{...cards,shippingRequired:false},{name:"Подарък: карти за НВО"}]){
    assert.equal(bgLinkText({...order,items:[gel,item]},link),"Гелът е на път. "+link);
  }
  assert.doesNotMatch(bgLinkText({items:[{name:"Лепенки с берберин, лепенки за енергия"}]},short),/берберин/);
});

test("COD, brief and standard stay within budget and respect the current confirmed waybill",()=>{
  const o={...order,items:[{name:"Крем с пчелна отрова"}],tracking_source:"own",waybill_no:order.tracking_no,waybill_cod:24.8};
  for(const url of [short,link]){
    for(const style of ["standard","brief","cod"]){
      const msg=bgLinkText(o,url,style);
      assert.ok(msg.length<=67 && msg.endsWith(" "+url));
      assert.doesNotMatch(msg,/крем/i);
      assert.equal(msg.includes("НП 24,80 €"),style==="cod");
    }
    for(const extra of [{paid:true},{currency:"HUF"},{tracking_source:"cb"},{waybill_no:"999999"},{waybill_cod:0},{waybill_cod:9999}]){
      assert.doesNotMatch(bgLinkText({...o,...extra},url,"cod"),/НП|€/);
    }
  }
  assert.ok(bgLinkText({...o,waybill:{number:order.tracking_no,cod:15.5}},link,"cod").includes("15,50 €"));
});

test("an invalid or oversized link cannot result in a broken URL or extra segment",()=>{
  for(const url of ["",null,undefined,"http://example.org/a","javascript:x","https://x","https://test.invalid",
    short+"\n",short+"?to=abc",short+" https://bad.invalid",short.padEnd(57,"X")]){
    assert.equal(bgLinkText(order,url),"");
  }
  const max=short.padEnd(56,"X");
  assert.equal(bgLinkText(order,max),"Проследете "+max);
  assert.equal(bgLinkText(null,short),"");
});

test("new general book and cream labels do not change traditional shipping templates",()=>{
  for(const name of ["Роман", "Книга", "Крем за папиломи"]){
    assert.equal(bgShippingText({...order,items:[{name}]},"product"),bgShippingText(order));
  }
});
