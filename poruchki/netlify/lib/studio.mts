// Owner Studio. Pure input/output boundaries shared by templates, AI and saved editions.
import {bad} from "./http.mts";
import {isDay,addDays} from "./dates.mts";
import {makePlan} from "./studio-plan.mts";
export const brands={
  edubel:{name:"EDU BEL",product:"Карти по БЕЛ за 7. клас",topic:"Пълен или кратък член?",cta:"Виж картите на edubel.bg",link:"https://edubel.bg/",search:"НВО по БЕЛ 7 клас"},
  bookpeek:{name:"BookPeek",product:"Селото, в което никой не умира",topic:"Кого погребват всяка есен?",cta:"Прочети първата глава в BookPeek.",link:"https://bookpeek.eu/",search:"български романи трилър"},
  zdravec:{name:"Здравец",product:"BeeVENOM Care Gel",topic:"Какво пише на опаковката?",cta:"Виж етикета на продукта.",link:"",search:"козметика етикет състав"},
  orderdesk:{name:"OrderDesk",product:"OrderDesk",topic:"Коя пратка да провериш първо?",cta:"Разгледай OrderDesk.",link:"",search:"онлайн търговия доставки"}
};
export const languages={BG:"български",SK:"словашки",SI:"словенски",HR:"хърватски",HU:"унгарски",CZ:"чешки"};
const invalid=(why="Провери полетата в сценария."):never=>{throw bad("studio_input",why)};
function str(s:any,n:number,required=true){
  if(typeof s!=="string"||s.length>n||s.includes("\0")||(required&&!s.trim()))invalid();
  return s.trim();
}
function optionalNumber(x:any,lo:number){
  if(x==null)return null;
  if(!Number.isSafeInteger(x)||x<lo||x>1e11)invalid("Провери гледанията и дните.");
  return x;
}
function urlOnly(s:string){
  if(!s)return "";
  try{
    const url=new URL(s);
    if(url.protocol==="https:"&&!url.username&&!url.password&&url.hostname.includes("."))return url.href;
  }catch{}
  return invalid("Постави пълен публичен линк с https.");
}
export function readBrief(v:any){
  if(!v||typeof v.brand!=="string"||!Object.hasOwn(brands,v.brand)||typeof v.market!=="string"||!Object.hasOwn(languages,v.market))invalid("Избери марка и пазар.");
  if(!isDay(v.start)||v.start<"2025-01-01"||v.start>"2050-12-01"||addDays(v.start,0)!==v.start)invalid("Невалидна начална дата.");
  if(!Array.isArray(v.refs)||v.refs.length>6)invalid("Добави до шест примера.");
  const refs=v.refs.map((r:any)=>({title:str(r?.title,110,false),url:urlOnly(str(r?.url,500,false)),views:optionalNumber(r?.views,0),days:optionalNumber(r?.days,1),transcript:str(r?.transcript,1500,false)}));
  const link=urlOnly(str(v.link??"",500,false));
  if(link&&[...new URL(link).searchParams.keys()].some(k=>/^(utm_|fbclid|ttclid|gclid|od_ad|ad_id|token|key|auth|email|phone)/i.test(k)))invalid("Постави чист адрес на страницата без ключове и рекламни параметри.");
  return {brand:v.brand as keyof typeof brands,market:v.market as keyof typeof languages,product:str(v.product,90),topic:str(v.topic,110),cta:str(v.cta,130),start:v.start as string,refs,link};
}
export type Brief=ReturnType<typeof readBrief>;
export function template(b:Brief,wolf=false){
  const plan=makePlan(b);
  if(wolf && b.brand==="edubel" && b.market==="BG"){
    plan.scenes=[
      {text:"Вълка гони ловецът. Кой кого гони?",seconds:4,visual:"Покажи изречението. Остави време за отговор."},
      {text:"Първата дума може да те подведе. Замени я с „него“.",seconds:5,visual:"Посочи „Вълка“ и го замени с „него“."},
      {text:"Него гони той. Значи ловецът гони вълка.",seconds:4,visual:"Подчертай „ловецът“. Той е подлогът."},
      {text:"Смени местата на пълния и краткия член. Вълкът гони ловеца.",seconds:5,visual:"Оцвети променените окончания."},
      {text:b.cta,seconds:Math.max(3,Math.ceil(b.cta.length/15)),visual:"Завърши с картите за 7. клас."}
    ];
    plan.caption="„Вълка гони ловецът.“ Кой е подлогът? Пробвай с „той“ и „него“.\n"+b.cta;
    plan.calendar[0].title="Кой кого гони? Пълен и кратък член";
    plan.guide="Първо намери кой извършва действието. В „Вълка гони ловецът“ можеш да замениш „ловецът“ с „той“. За „вълка“ използвай „него“. Сега провери „Вълкът гони ловеца“.";
  }
  return plan;
}
export function copyPlan(b:Brief,v:any){
  if(!v||!Array.isArray(v.scenes)||v.scenes.length!==5||!Array.isArray(v.calendar)||v.calendar.length!==12)invalid();
  const base=template(b);
  const scenes=v.scenes.map((s:any)=>{
    if(!Number.isInteger(s?.seconds)||s.seconds<1||s.seconds>15)invalid("Избери от 1 до 15 секунди за всеки кадър.");
    return {text:str(s.text,180),seconds:s.seconds,visual:str(s.visual,450)};
  });
  const calendar=base.calendar.map((c:any,i:number)=>({date:c.date,title:str(v.calendar[i]?.title,250)}));
  return {...base,scenes,calendar,guide:str(v.guide,1400),profile:str(v.profile,480),reply:str(v.reply,800),caption:str(v.caption,1500),analysis:str(v.analysis,1400),localization:str(v.localization,850)};
}
export type Version={id:string;when:string;brief:Brief;plan:ReturnType<typeof copyPlan>;ad:string|null};
export type Shelf={owner:number; revision:number;versions:Version[]};
export const adKey=(r:any)=>r?.creativeId?[r.accountId,r.adId,r.creativeId].join(":"):"";
export function bind(s:Shelf,id:string,key:string|null,ads:any[]){
  const version=s.versions.find(v=>v.id===id);
  if(!version)invalid("Избери записана версия.");
  if(key!==null){
    if(!key||ads.filter(a=>adKey(a)===key).length!==1)invalid("Няма потвърдена версия на рекламата. Обнови отчета.");
    if(s.versions.some(v=>v.id!==id&&v.ad===key))invalid("Тази реклама е свързана с друга версия.");
  }
  return s.versions.map(v=>v.id===id?{...v,ad:key}:v);
}
export function organicLink(b:Brief,id:string,channel:string){
  if(!b.link||!["instagram","facebook","tiktok"].includes(channel)||!/^[a-f0-9]{16}$/.test(id))return "";
  const u=new URL(b.link);
  // Existing store tracking classifies campaign/content/term/id as paid. Keep
  // only source + a unique organic medium, never an ad ID.
  u.searchParams.set("utm_source",channel);
  u.searchParams.set("utm_medium","organic_od"+id);
  return u.href;
}
