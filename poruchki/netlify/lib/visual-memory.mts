// Evidence only. No fetching assets, delivery inference or joining on names.
// bannerMemory supplies one account's spent ads, with briefs matched by ad ID + image hash.
import {shopCountry} from "./countries.mts";

type Sample={
  id:string; name:string; adset:string; set_name:string; campaign:string; last_day:string;
  geo?:string[]|null; geo_mixed?:boolean|null; geo_changed?:string|null; first_day?:string;
  info:Record<string,any>; angle?:string; pattern?:string; spend:number; brief?:Record<string,any>|null;
};
const maxRows=240;
const clean=(v:unknown,n=180)=>typeof v==="string"?v.slice(0,5000)
  .replace(/(?:https?:\/\/|www\.)\S+|\S+@\S+\.\S+|(?:\+?\d[\s().-]*){9,}/giu," ")
  .replace(/[\x00-\x1f\s]+/g," ").trim().slice(0,n):"";
const norm=(s:string)=>s.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]+/gu," ").trim();
function destination(raw:unknown) {
  try {
    const u=new URL(String(raw||""));
    return /^(https?:)$/.test(u.protocol)&&!u.username&&!u.password ? u.host.toLowerCase()+u.pathname.replace(/\/+$/,""):"";
  }catch{return ""}
}
const dict=(src:string,labels:[RegExp,string][])=>labels.filter(([pattern])=>pattern.test(src)).map(([,label])=>label).slice(0,4);
const palettes:[RegExp,string][]=[
  [/\bred\b|червен/u,"червено"],[/\bblue\b|синьо|синия|син фон/u,"синьо"],[/\bgreen\b|зелен/u,"зелено"],
  [/\bgold(?:en)?\b|златист/u,"златисто"],[/\byellow\b|жълт/u,"жълто"],[/\borange\b|оранжев/u,"оранжево"],
  [/\b(?:pink|magenta)\b|розов/u,"розово"],[/\b(?:purple|violet)\b|лилав/u,"лилаво"],
  [/\bwhite\b|бял|бяла|бяло/u,"бяло"],[/\bblack\b|черен|черна|черно/u,"черно"],
  [/\bteal\b|тюркоаз/u,"тюркоазено"],[/\bbeige\b|бежов/u,"бежово"],
];
const layouts:[RegExp,string][]=[
  [/split[- ]screen|side by side|two panels|две половини|разделен екран/u,"Две части"],
  [/close[- ]?up|macro shot|отблизо|едър план/u,"Близък план"],
  [/flat[- ]lay|top[- ]down|overhead shot|изглед отгоре/u,"Изглед отгоре"],
  [/product (?:is )?(?:in the cent(?:er|re)|cent(?:er|re)ed)|centered product|продукт[аъ]т? в центъра/u,"Продукт в центъра"],
  [/in (?:her |his |a |the )?hand\b|в ръка|държи в/u,"Продукт в ръка"],
  [/collage|колаж/u,"Колаж"],
];
// Never pass model text to the planner. Read only a fixed vocabulary from the
// observed fields, excluding suggestions and keeping the brief separate.
export function observedLabels(value:any,video:boolean){
  if(value?.kind!==(video?"frames":"image")||value.frames!==(video?3:1)||
     !Number.isFinite(Date.parse(value.at))||!Array.isArray(value.colors)||typeof value.layout!=="string")return;
  const colors=dict(value.colors.slice(0,5).map((v:unknown)=>clean(v,32)).join(" ").toLowerCase(),palettes);
  const parts=clean(value.layout,320).toLowerCase().split(/[.;\n]/).filter(t=>!/(?:\b(?:no|without|avoid|not)\b|без |няма |не е )/.test(t));
  const layout=dict(parts.join(" "),layouts);
  return {source:video?"opening_3_frames":"image",colors,layout};
}
const emotions:[RegExp,string][]=[
  [/уверено|увереност|confiden(?:t|ce)|sebavedom/u,"Увереност"],
  [/спокойств|спокоен|спокойна|peace of mind|reassur|pokoj/u,"Спокойствие"],
  [/облекчение|\brelief\b|úľava/u,"Облекчение"],
  [/притесн|тревог|worried|anxiety|obavy/u,"Притеснение"],
  [/радост|усмив|smiling|joyful|vesel/u,"Радост"],
  [/любопит|curious|curiosity/u,"Любопитство"],
];
const audiences:[RegExp,string][]=[
  [/родител|майк[аи]|бащ[аи]|parents?|rodič/u,"Родители"],
  [/ученик|ученици|седмоклас|зрелостни|students?|žiak/u,"Ученици"],
  [/спортист|атлет|athlet|športov/u,"Спортуващи"],
  [/пенсионер|хора над 60|senior[siy]?\b|възрастни хора/u,"По-възрастни хора"],
];
const problems:[RegExp,string][]=[
  [/няма(?:ш|те)? време|недостиг на време|не стига времето|липса на време|short on time/u,"Недостиг на време"],
  [/забрав|не запомня|трудно запомн|не помни|forgets?/u,"Трудно запомняне"],
  [/болк[аи]|дискомфорт|скованост|болят|болезнен|\bpain\b|bolesť|bolečin|fájdalom/u,"Болка или дискомфорт"],
  [/трудно се движ|трудно изкач|трудно ход|затруднено движ|limited mobility/u,"Затруднено движение"],
  [/притеснява|страх|стрес|anxiety|stres/u,"Притеснение и стрес"],
];
const patterns:Record<string,string>={demo:"Демонстрация",contents:"Съдържание",question:"Възражение",situation:"Всекидневна ситуация",detail:"Продукт отблизо",comparison:"Сравнение"};
function money(s:string){
  const amounts=s.match(/(?<![\p{L}\p{N}.,])(?:\d{1,3}(?:[ .]\d{3})+|\d{1,6})(?:[,.]\d{1,2})?\s*(?:€|eur|евро|лв\.?|bgn|ft|huf|kč|czk|lei|ron|zł|pln|usd|\$)(?![\p{L}\p{N}])|(?:€|\$)\s*\d{1,6}(?:[,.]\d{1,2})?(?![\d.,]\d)/giu);
  return [...new Set(amounts||[])].slice(0,4);
}
function fingerprint(copy:string) {
  const tokens=norm(copy).split(" ");
  const parts=new Set<string>();
  if(tokens.length>=8)for(let i=2;i<tokens.length;i++)parts.add(tokens.slice(i-2,i+1).join(" "));
  return parts;
}
function similar(a:Set<string>,b:Set<string>){
  if(Math.min(a.size,b.size)<5||Math.min(a.size,b.size)<Math.max(a.size,b.size)*.72)return false;
  // Jaccard >= 72% iff 172 * intersection >= 72 * (|a| + |b|).
  const required=Math.ceil(72*(a.size+b.size)/172);
  let overlap=0, remaining=a.size;
  for(const item of a){
    if(b.has(item)&&++overlap>=required)return true;
    if(overlap+ --remaining<required)return false;
  }
  return false;
}
function describe(s:Sample) {
  const a=s.info||{}, page=destination(a.link);
  // Never identify a market via account language. If Meta has recorded a
  // mixed, missing or changed scope, even convincing page names cannot fix it.
  const assigned=[shopCountry({domain:page}),shopCountry({label:s.set_name}),shopCountry({label:s.campaign})].filter(Boolean);
  const hasScope=s.geo!=null||s.geo_mixed!=null||!!s.geo_changed;
  const changed=!!s.geo_changed&&(!s.first_day||s.geo_changed>=s.first_day);
  const target=Array.isArray(s.geo)&&s.geo.length===1&&s.geo_mixed===false&&!changed&&
    /^[A-Z]{2}$/.test(s.geo[0])?s.geo[0]:"";
  const market=hasScope?(target&&assigned.every(c=>c===target)?target:""):
    new Set(assigned).size===1?assigned[0]:"";
  const single=!a.video&&!a.cards&&!(a.variants>1);
  const hash=single?String(a.image_hash||""):"";
  const brief=hash&&!a.banner_changed_on&&(!s.brief?.image_hash||s.brief.image_hash===hash)?s.brief:null;
  const title=clean(a.title,180), body=clean(a.body,1800);
  const copy=body+" "+title;
  const hook=clean(String(a.body||"").split(/\r?\n|(?<=[?!.])\s+/u)[0],160);
  const visual=clean(brief?.visual,200);
  const design=(clean(brief?.visual,600)+". "+clean(brief?.prompt,1800)).toLowerCase()
    .split(/[.;\n]/).filter(t=>!/(?:\b(?:no|negative|without|avoid|exclude|not)\b|без |избягв)/.test(t)).join(" ");
  const angle=a.banner_changed_on?"":clean(s.angle,70);
  const pattern=brief?.texts?.pattern;
  const item={
    id:String(s.id),name:clean(s.name,135),market,inferred:!!market&&!hasScope,page,adset:String(s.adset||""),
    format:a.video?"Видео":a.cards?"Карусел":a.variants>1?"Варианти":"Банер",
    title, hook:hook||clean(brief?.texts?.hook,160), plannedHook:!hook&&!!clean(brief?.texts?.hook),
    angle, scene:visual, layout:dict(design,layouts), colors:dict(design,palettes),
    pattern:typeof pattern==="string"&&Object.hasOwn(patterns,pattern)?patterns[pattern]:"",
    audience:dict(copy.toLowerCase(),audiences),problem:dict(copy.toLowerCase(),problems),
    emotion:dict((copy+" "+angle).toLowerCase(),emotions),mood:dict(design,emotions),
    amounts:money(copy),overlay:clean(brief?.overlay,120),
    // Never use ad copy or thumbnails as a video transcript.
    firstSeconds:a.video?clean(a.first_3s,140):"",
    brief:!!brief, mixed:!!a.cards||a.variants>1, imagePeers:0,textPeers:0,themePeers:0,
    exampleImage:"",exampleText:"",exampleTheme:"",observed:undefined as ReturnType<typeof observedLabels>,
  };
  return {item,hash,parts:fingerprint(body),theme:norm(angle)};
}
export function visualMemory(rows:Sample[],_lang="") {
  const eligible=rows.filter(s=>s.id&&s.spend>0&&s.info);
  const data=eligible.slice().sort((x,y)=>String(y.last_day).localeCompare(String(x.last_day))||
    y.spend-x.spend||String(x.id).localeCompare(String(y.id))).slice(0,maxRows).map(describe);
  const groups=new Map<string,typeof data>();
  for(const row of data){
    const {market,page}=row.item;
    if(!market||!page)continue;
    const key=JSON.stringify([market,page]);
    const peers=groups.get(key)||[];
    for(const other of peers){
      const a=row.item,b=other.item;
      if(a.id===b.id)continue;
      if(row.hash&&row.hash===other.hash){
        a.imagePeers++;b.imagePeers++;a.exampleImage||=b.id;b.exampleImage||=a.id;
      }
      if(row.theme&&row.theme===other.theme){
        a.themePeers++;b.themePeers++;a.exampleTheme||=b.id;b.exampleTheme||=a.id;
      }
      if(similar(row.parts,other.parts)){
        a.textPeers++;b.textPeers++;a.exampleText||=b.id;b.exampleText||=a.id;
      }
    }
    peers.push(row);groups.set(key,peers);
  }
  return {total:eligible.length,items:data.map(x=>x.item)};
}
type Memory=ReturnType<typeof visualMemory>;
// Limit the planner to controlled labels, never full creative briefs or free-text instructions.
export function visualBrief(memory:Memory|null|undefined,adsetId?:string,link?:string){
  const page=destination(link);
  if(!memory||link&&!page)return [];
  const selected=memory.items.filter(x=>x.market&&x.page&&(!adsetId||x.adset===adsetId)&&(!page||x.page===page));
  const ids=new Set(selected.map(x=>x.id));
  const hasEvidence=(x:Memory["items"][number])=>!!(x.observed?.colors.length||x.observed?.layout.length);
  return selected.filter(x=>hasEvidence(x)||x.brief||x.audience.length||x.emotion.length||x.problem.length||
    ids.has(x.exampleImage)||ids.has(x.exampleText)||ids.has(x.exampleTheme))
    .sort((a,b)=>Number(hasEvidence(b))-Number(hasEvidence(a))).slice(0,8).map(x=>({
    ad_id:x.id,market:x.market,inferred_market:x.inferred,format:x.format,copy_topics:x.problem,copy_audience:x.audience,
    language_cues:x.emotion,brief_layout:x.layout,brief_colors:x.colors,brief_mood:x.mood,
    brief_pattern:x.pattern||undefined,observed:hasEvidence(x)?x.observed:undefined,
    same_image_as:ids.has(x.exampleImage)?x.exampleImage:undefined,
    similar_copy_to:ids.has(x.exampleText)?x.exampleText:undefined,
    same_angle_as:ids.has(x.exampleTheme)?x.exampleTheme:undefined,
  }));
}
