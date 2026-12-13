import { randomUUID } from "node:crypto";
import {getSetting,tx} from "./db.mts";
import {companyId,cKey} from "./tenant.mts";
import {HttpError} from "./http.mts";
import type {Banner} from "./banner-memory.mts";
import {PATTERNS,patternOf} from "./creative-strategy.mts";

// One private, versioned record per company and ad account. No customer data,
// credentials or raw course files. Historical metrics are rebuilt from orders.
export const kinds = {fact:"Факт за продукта",avoid:"Какво да се избягва",question:"Възражение на клиент",test:"Хипотеза за тест",ban:"Забранена фраза",entry:"Защити входяща реклама"};
type Rule={id:string; kind:keyof typeof kinds; text:string; adset_id:string; until:string; updated:string};
type Book={revision:number; entries:Rule[]};
const fresh=():Book=>({revision:0,entries:[]});
const key=(account:string)=>cKey("creative-memory:"+account);
export async function readBook(account:string):Promise<Book> {
  return account ? (await getSetting<Book>(key(account))) ?? fresh() : fresh();
}
const normalized=(s:string)=>s.normalize("NFKC").toLowerCase().replace(/[\p{P}\p{Z}\s]+/gu," ").trim();
const bad=(msg:string)=>new HttpError(400,"memory",msg);

export async function writeBook(account:string,b:any,today:string) {
  const co=companyId(), k=key(account);
  return tx(async db=>{
    if(!(await db("SELECT 1 FROM meta_accounts WHERE company_id=$1 AND id=$2",[co,account])).length)
      throw bad("Няма такъв профил.");
    await db("INSERT INTO settings (key,value) VALUES ($1,$2) ON CONFLICT DO NOTHING",[k,JSON.stringify(fresh())]);
    const book:Book=(await db("SELECT value FROM settings WHERE key=$1 FOR UPDATE",[k]))[0].value;
    if(b.revision!==book.revision) throw new HttpError(409,"stale","Паметта вече е променена. Обнови екрана и опитай отново.");
    const index=book.entries.findIndex(x=>x.id===b.id);
    if(b.id && index<0) throw bad("Записът не е намерен в този профил.");
    if(b.action==="remove" && index>=0) book.entries.splice(index,1);
    else if(b.action==="save"){
      const kind=b.kind, text=typeof b.text==="string"?b.text.replace(/\s+/g," ").trim():"";
      const set=b.adset_id ?? "", until=b.until ?? "";
      if(typeof kind!=="string"||!Object.hasOwn(kinds,kind)||normalized(text).length<3||text.length>(kind==="ban"?100:360)) throw bad("Избери вид и въведи от 3 до 360 знака. За фраза максимумът е 100.");
      if(typeof until!=="string" || (until && (!/^\d{4}-\d\d-\d\d$/.test(until)|| !Number.isFinite(Date.parse(until)) || new Date(until).toISOString().slice(0,10)!==until || until<today)))
        throw bad("Датата на валидност трябва да е днес или по-късно.");
      if(typeof set!=="string" || (set && (!/^\d{3,30}$/.test(set) || !(await db("SELECT 1 FROM meta_objects WHERE company_id=$1 AND account_id=$2 AND level='adset' AND id=$3",[co,account,set])).length)))
        throw bad("Избери група от този рекламен профил.");
      if(kind==="entry" && (set || !/^\d{3,30}$/.test(text) || !(await db("SELECT 1 FROM meta_objects WHERE company_id=$1 AND account_id=$2 AND level='ad' AND id=$3 AND status<>'ARCHIVED'",[co,account,text])).length))
        throw bad("Избери реклама от този профил.");
      if(book.entries.some((x,i)=>i!==index && x.kind===kind && x.adset_id===set && normalized(x.text)===normalized(text))) throw bad("Тази бележка вече съществува.");
      if(index<0 && book.entries.length>=40) throw bad("Има 40 бележки. Изтрий остарелите, преди да добавиш нова.");
      if(index>=0) book.entries.splice(index,1);
      book.entries.unshift({id:index>=0?b.id:randomUUID(),kind:kind as Rule["kind"],adset_id:set,text,until,updated:today});
    } else throw bad("Невалидно действие.");
    book.revision++;
    await db("UPDATE settings SET value=$2,updated_at=now() WHERE key=$1",[k,JSON.stringify(book)]);
    return book;
  });
}

// With an empty set only profile-wide entries apply. Pass a list explicitly
// when planning for several ad sets. Expiry is inclusive in Sofia time.
export function applicable(book:Book,today:string,sets:string[]=[]){
  return book.entries.filter(e=>(!e.until || e.until>=today) && (!e.adset_id || sets.includes(e.adset_id)));
}
export function ownerData(rules:Rule[]){
  return rules.map(e=>({type:kinds[e.kind],text:e.text,adset_id:e.adset_id||null,until:e.until||null}));
}
export function forbiddenCopy(rules:Rule[],set:string,ad:any) {
  const copy=[ad?.hook,ad?.primary,ad?.headline,ad?.description,ad?.overlay,ad?.text_seen].map(t=>normalized(String(t||"")));
  return rules.some(e=>e.kind==="ban" && (!e.adset_id || e.adset_id===set) && copy.some(t=>(" "+t+" ").includes(" "+normalized(e.text)+" ")));
}

// Look for replication across distinct images within one destination. Aggregate
// all matching spend, including attempts with no link. Never rank by Meta alone.
export function lessons(rows:Banner[]) {
  const groups=new Map<string,{type:string;label:string;rows:Banner[]}>();
  for(const b of rows){
    if(!b.page||!b.market) continue;
    const pattern=patternOf(b.pattern);
    for(const [type,raw] of [["Визуален подход",pattern?PATTERNS[pattern]:""],["Послание",b.title],["Мотив",b.angle]]){
      const label=String(raw||"").replace(/\s+/g," ").trim();
      if(label.length<4) continue;
      const key=JSON.stringify([b.market,b.page,type,label.normalize("NFKC").toLowerCase()]);
      if(!groups.has(key)) groups.set(key,{type,label:label.slice(0,140),rows:[]});
      groups.get(key)!.rows.push(b);
    }
  }
  return [...groups.values()].filter(g=>g.rows.length>1).map(g=>{
    const a=g.rows;
    const total=(k:"spend"|"orders"|"delivered"|"returned")=>a.reduce((s,b)=>s+b[k],0);
    const delivered=total("delivered"),returned=total("returned"),orders=total("orders"),done=delivered+returned;
    const spend=Math.round(total("spend")*100)/100, target=Math.min(...a.map(b=>b.targetCpa));
    const wins=a.filter(b=>b.signal==="proven").length;
    const untracked=a.filter(b=>!b.orders && b.meta>0).length;
    const state=untracked?"tracking":done<5 || done<orders*0.7 || a.filter(b=>b.delivered+b.returned>0).length<2?"wait":
      returned>=delivered?"returns":spend>target*orders?"cost":wins>=2?"repeat":"wait";
    return {market:a[0].market,page:a[0].page,type:g.type,label:g.label,banners:a.length,wins,orders,delivered,returned,spend,target,
      evidence:a.slice(0,5).map(b=>b.id),state,next:{
        tracking:"Има покупки в Meta без точна връзка при част от банерите. Провери номера на рекламата.",
        wait:"Още няма повторяем резултат. Изчакай доставки или провери с отделен тест.",
        returns:"Върнатите са поне колкото взетите. Свери обещанието, условията и реалния продукт.",
        cost:"Разходът за свързана поръчка надхвърля целта. Провери проследяването и офертата.",
        repeat:"Повтарящ се сигнал в целта. Запази мотива и сравни с различна сцена. Провери разходите преди увеличение.",
      }[state]};
  }).sort((a,b)=>Number(b.state==="repeat")-Number(a.state==="repeat") || b.delivered-a.delivered || b.spend-a.spend);
}
