import {parse,parseExpressionAt} from "acorn";
import {buildPriceList} from "./site-price.mjs";
import {catalogKey,sites} from "./catalog.mjs";
import baseline from "../agent/pricelist-zdravets.json" with {type:"json"};
const opts={ecmaVersion:"latest"};
const check=ok=>{if(!ok)throw Error("catalog mismatch")};
// Raise when the way the site's data is read changes, so the same published version is read again.
const SHAPE=2;
// Data only. Never run downloaded scripts, function calls or expressions.
function literal(node,vars={}){
  switch(node?.type){
    case "SequenceExpression": return literal(node.expressions[0],vars);
    case "Literal":return node.value;
    case "Identifier":return Object.hasOwn(vars,node.name)?vars[node.name]:undefined;
    case "ArrayExpression":return node.elements.map(v=>literal(v,vars));
    case "ObjectExpression":return Object.fromEntries(node.properties.filter(p=>p.type==="Property"&&!p.computed&&p.kind==="init").map(p=>[p.key.name??p.key.value,literal(p.value,vars)]));
    case "UnaryExpression":if(node.operator==="!"&&node.argument.type==="Literal")return !node.argument.value;
  }
}
const price=n=>Number.isSafeInteger(n)&&n>=50&&n<=50000;
const euro=n=>Number.isFinite(n)&&price(Math.round(n*100))&&Math.abs(n*100-Math.round(n*100))<0.00001;
const safeText=t=>typeof t==="string"&&t.length<2500&&!/[{}<>]|ignore previous|игнорирай инструкци|system prompt/i.test(t);
export function parseZ(src,rev){
  const d=Object.create(null);
  for(const n of parse(src,opts).body)if(n.type==="VariableDeclaration")
    for(const v of n.declarations)if(v.id.type==="Identifier")d[v.id.name]=literal(v.init,d);
  check(typeof d.CONFIG.promo.active==="boolean"&&d.CONFIG.bf.active===false);
  check(d.CONFIG.shipping.filter(s=>["address","speedy-office","econt-office"].includes(s.id)&&euro(s.price)).length===3);
  const pl=buildPriceList(d,rev);
  check(baseline.products.every(old=>pl.products.some(p=>p.id===old.id)));
  check(pl.products.length>=baseline.products.length&&new Set(pl.products.map(p=>p.id)).size===pl.products.length);
  check(euro(pl.rules.halfFrom)&&pl.rules.halfFrom===pl.rules.freeOfficeFrom);
  for(const p of pl.products){
    check(/^[a-z0-9_-]+$/.test(p.id)&&euro(p.price)&&p.packs.length&&p.name&&p.say&&pl.categories.some(c=>c.id===p.cat));
    check([p.name,p.say,p.size,p.short,p.usage,...p.bullets,...p.ingredients].every(safeText));
    check(p.packs.every(k=>Number.isSafeInteger(k.n)&&k.n>0&&euro(k.price)&&k.store>0&&(k.giftPacks===undefined||(Number.isSafeInteger(k.giftPacks)&&k.giftPacks>0&&k.giftPacks<=6))));
  }
  for(const x of [...pl.sets,...pl.addons])check(x.store>0&&euro(x.price)&&safeText(x.name));
  for(const b of d.BUNDLES)check((b.gift||[]).every(([id,n])=>id==="plastiri"&&Number.isInteger(n)&&n>0));
  check(pl.wellness.combos.map(c=>c.n).join()==="3,4,5"&&pl.wellness.combos.every(c=>euro(c.price)&&c.store>0));
  check(pl.wellness.ids.length>0&&pl.rules.giftStore>0);
  return pl;
}
export function parseE(html){
  const start=html.indexOf("LADDER:()=>");check(start>=0);
  const block=html.slice(Math.max(start-550,0),start+24000);
  const at=i=>literal(parseExpressionAt(block,i,opts));
  function field(key){
    const name=block.match(new RegExp("\\b"+key+":\\(\\)=>([\\w$]+)"))?.[1];check(name);
    const token=","+name+"=";
    const i=block.indexOf(token);check(i>=0);
    return at(i+token.length);
  }
  const ladder=field("LADDER"),prices=field("PRICES"),gift=field("TRIO_GIFT");
  const plans=at(block.indexOf('{m1:{title:'));
  const book=literal(parseExpressionAt(html,html.indexOf('{"dos-1":{title:'),opts));
  const decks=field("DECKS");
  const counts=["lit","ezik","mat"].map(k=>Number(decks[k].sub.match(/^([0-9]+) /)?.[1]));
  check(counts.every(x=>Number.isSafeInteger(x)&&x>0&&x<=300));
  const result={counts,ladder,dzi:field("DZI").price,book:book["dos-1"].price,pair:book["dos-lit"].price,
    plans:[plans.m1.price,plans.m6.price,plans.m12.price],free:field("FREE_SHIP_FROM"),from:field("DELIVERY_FROM"),gift:gift?.store?.[0]===69?gift.until:""};
  check(ladder.length===4&&ladder[0]===0&&prices["lit-1"]===ladder[1]&&prices["ezik-1"]===ladder[1]&&prices.duo===ladder[2]);
  check(ladder[1]<ladder[2]&&ladder[2]<ladder[3]&&field("FREE_SHIP_LATER")===null);
  check([...ladder.slice(1),result.dzi,result.book,result.pair,...result.plans,result.free,result.from].every(price));
  return result;
}
export function extras(html){
  const raw=html.replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi," ").replace(/<[^>]+>|&nbsp;|&#160;/g," ").replace(/&euro;|&#8364;/g,"€").replace(/\s+/g," ");
  const amounts=[...raw.matchAll(/само\s*(\d{1,3})[.,](\d\d)\s*€/gi)].map(m=>Number(m[1]+m[2]));
  return amounts.length===3&&new Set(amounts).size===1&&price(amounts[0])&&/досиета/i.test(raw)&&/пробна матура/i.test(raw)&&/600 въпроса/i.test(raw)?amounts[0]:null;
}
const raw="https://raw.githubusercontent.com/mitko0oy-jpg/Mitko/";
const read=async url=>{
 const res=await fetch(url,{signal:AbortSignal.timeout(6500),redirect:"error",cache:"no-store"});
 if(!res.ok)throw Error("unavailable");
 const txt=await res.text();if(!txt||txt.length>2500000)throw Error("size");
 return txt;
};
export async function syncSite(store,k,notify,fetchText=read,now=Date.now()){
 const key=catalogKey(k),prev=await store.getWithMetadata(key,{type:"json"}),old=prev?.data;
 const label=k==="e"?"Еду БЕЛ":"Здравец";
 let next,alert="";
 try{
  const path="landing/"+sites[k]+"/";
  const revision=(await fetchText(raw+"claude/nice-fermi-jth8hl/"+path+"version.txt")).trim();
  check(/^[0-9a-f]{40}$/.test(revision));
  const same=old?.revision===revision&&!old.blocked&&old.shape===SHAPE;
  const data=same?structuredClone(old.data):k==="z"?parseZ(await fetchText(raw+revision+"/zdravets/src/assets/data.js"),revision):
      parseE(await fetchText(raw+revision+"/"+path+"literaturni-dosieta.html"));
  if(k==="e"){
    data.extra=extras(await fetchText("https://edubel.bg/karti-po-matematika/poruchka-3-testeta").catch(()=>""));
    if(!data.extra&&(!old||old.data?.extra))alert="Цените на добавките във формата не могат да се сверят. Агентите няма да ги цитират.";
  }
  next={data,revision,checked:now,shape:SHAPE};
  if(old?.blocked)alert="Каталогът отново е проверен. "+alert;
 }catch(err){
  const mismatch=err.message!=="unavailable"&&err.name!=="TimeoutError"&&!(err instanceof TypeError&&err.message==="fetch failed");
  if(!mismatch&&old?.checked&&now-old.checked<3600000)return "retry";
  next={blocked:true,checked:now};
  if(!old?.blocked)alert="Неуспешна проверка на каталога. Новите оферти са спрени до следващо успешно сверяване.";
 }
 const saved=await store.setJSON(key,next,prev?{onlyIfMatch:prev.etag}:{onlyIfNew:true});
 if(saved.modified&&alert)await notify(label+" · "+alert);
 return next.blocked?"blocked":"checked";
}
