import test from "node:test";
import assert from "node:assert/strict";
import { bgLinkText, bgNumberText, bgShippingText } from "../netlify/lib/sms-markets.mts";

const token="aBcD1234eF56";
const link=host=>"https://"+host+"/#t"+token;
const order={order_no:"1234",tracking_no:"1234567890123",tracking_url:"https://bad.invalid",courier:"econt",
  shop_label:"Здравец",customer_name:"Иван",phone:"0888000000"};
const samples=[
  ["BeeVenom Care Gel 2+1 броя + Подарък 8 бр. билкови пластира","Гелът с пчелна отрова"],
  ["Пчелна отрова Пакет 3+2 бр.","Гелът с пчелна отрова"],
  ["Лепенки с берберин за апетит и метаболизъм (30 бр.)","берберин"],
  ["Образователни карти за НВО","Картите пътуват"],
  ["Литературни досиета","Литературни досиета"],
  ["Спрей с пчелна отрова","Спреят"],
  ["Крем с пчелна отрова","Кремът"],
  ["Пластири с пчелна отрова","Пластирите BeeVenom"],
  ["Гел за разширени вени","Гелът за крака"],
  ["Крем с конски кестен","кестен"],
  ["Лепенки за отслабване","Лепенките"],
  ["Пластири за стави","Пластирите"],
  ["Селото, в което никой не умира","Романът"],
  ["„Седем дни“","Романът"],
  ["Роман с произволно заглавие","Романът"],
  ["Книга за пътешествия","Книгата"],
  ["Как да си купиш кола","Книгата"],
  ["Крем за папиломи и брадавици","Кремът"],
  ["Балсам за суха и зряла кожа с GHK-Cu и метиленово синьо","Балсамът"]
];
const hosts=["zdravets.eu","beevenombg.eu","edubel.bg"];
test("the full shop URL and product cue always fit one Mobica part",()=>{
  for(const [name,label] of samples)for(const domain of hosts){
    const text=bgLinkText({...order,items:[{name}]},link(domain));
    assert.ok(text.toLowerCase().includes(label.toLowerCase()),name+" -> "+text);
    assert.ok(text.length<=67 && text.endsWith(" → "+link(domain)),text);
    assert.equal(text.split("https://").length,2);
    assert.doesNotMatch(text,/митко|mitko|netlify|Иван|0888000000|bad\.invalid|1234567890123|апетит|папиломи|брадавици|вени|произволно|отслабване|[\r\n]/iu);
  }
  assert.equal(bgLinkText({items:[{name:"Лепенки с берберин"}]},link("zdravets.eu")),"Бербериновите лепенки пътуват → "+link("zdravets.eu"));
});
test("EDU BEL decks can be named only by subject, bonus PDFs do not change the message",()=>{
  const text=(...items)=>bgLinkText({...order,shop_domain:'edubel.bg',shop:'edubelbg',items},link('edubel.bg'));
  const cards="Картите пътуват. Проследете ги → "+link('edubel.bg');
  for(const name of ["Литература + Български език + Математика","2 × Математика + Литература","Български език + Литература","Карти по литература","Математика"]){
    assert.equal(text({name,qty:1,total:49.80},{name:"Решения на задачите по математика (PDF)",total:0},
      {name:"Подарък: 100 въпроса и задачи – интерактивен PDF (математика, БЕЛ)",total:0}),cards);
  }
  assert.equal(text({sku:"klbm-3-pre",name:"Три тестета"},{sku:"pm-1-v2",name:"Пробна матура"}),cards);
  assert.match(text({name:"Литературни досиета"},{name:"Математика"}),/Картите и книгата/);
  assert.match(text({name:"Досиета (спирала) + Карти по литература"}),/Картите и книгата/);
  assert.match(text({name:"Пробна матура НВО – книжен вариант"}),/Пробната матура/);
  assert.doesNotMatch(text({name:"Матура по математика"}),/Картите/);
  assert.doesNotMatch(bgLinkText({...order,items:[{name:"Математика"}]},link("zdravets.eu")),/Картите/);
});
test("unknown and mixed parcels identify the shop and order without copying uncontrolled data",()=>{
  const gel={name:"Гел с пчелна отрова https://bad.invalid"};
  const cards={name:"Карти по литература"};
  for(const items of [[],null,["произволно"],[{name:"За седем дни"}],[gel,cards],[gel,{name:"друго"}],
    [{name:"Гел + крем с пчелна отрова"}],[{...cards,digital:true}],[{name:"Тайно заглавие https://bad.invalid"}]]){
    for(const domain of hosts){
      const t=bgLinkText({...order,items},link(domain));
      assert.match(t,/№1234/);
      assert.match(t,/Здравец|EDU BEL|BeeVenom/);
      assert.doesNotMatch(t,/произволно|тайно|invalid|Пратката е на път/iu);
      assert.ok(t.length<=67 && t.endsWith(link(domain)));
    }
  }
  for(const item of [{...cards,total:0},{...cards,qty:0},{...cards,shippingRequired:false},{name:"Подарък: карти за НВО"}]){
    assert.match(bgLinkText({...order,items:[gel,item]},link(hosts[0])),/^Гелът с пчелна отрова/);
  }
  assert.doesNotMatch(bgLinkText({items:[{name:"Лепенки с берберин, лепенки за енергия"}]},link(hosts[0])),/берберин/);
  assert.doesNotMatch(bgLinkText({...order,order_no:"https://invalid"},link(hosts[0])),/invalid/);
});
test("templates stay within budget and COD is shown only when confirmed",()=>{
  const o={...order,items:[{name:"Крем с пчелна отрова"}],tracking_source:"own",waybill_no:order.tracking_no,waybill_cod:24.8};
  for(const url of hosts.map(link)){
    for(const style of ["standard","brief","cod"]){
      const msg=bgLinkText(o,url,style);
      assert.ok(msg.length<=67 && msg.endsWith(" "+url));
      assert.doesNotMatch(msg,/крем/i);
      assert.equal(msg.includes("НП 24,80 €"),style==="cod");
    }
    for(const extra of [{paid:true},{currency:"HUF"},{tracking_source:"cb"},{waybill_no:"999999"},{waybill_cod:0},{waybill_cod:9999}]){
      assert.doesNotMatch(bgLinkText({...o,...extra},url,"cod"),/НП|€/);
    }
    assert.ok(bgLinkText({...o,waybill:{number:order.tracking_no,cod:15.5}},url,"cod").includes("15,50 €"));
  }
});
test("only verified store URLs are allowed, other stores can use a plain courier number",()=>{
  const url=link(hosts[0]);
  for(const invalid of ["",null,undefined,"http://example.org/a","javascript:x",link("edubel.bg.evil.invalid"),
    url+"\n",url+"?to=abc",url+" https://bad.invalid",url+"X",url.slice(0,-1),"https://mitko-poruchki.netlify.app/t/"+token]){
    assert.equal(bgLinkText(order,invalid),"");
  }
  assert.equal(bgLinkText(null,url),"");
  const book=bgNumberText({...order,shop_label:"BookPeek BG",items:[{name:"„Седем дни“"}]});
  assert.match(book,/Романът пътува към вас. Еконт №1234567890123\./);
  assert.ok(book.length<=67);
  assert.doesNotMatch(book,/http/);
  for(const name of ["Роман", "Книга", "Крем за папиломи"]){
    assert.equal(bgShippingText({...order,items:[{name}]},"product"),bgShippingText(order));
  }
});
