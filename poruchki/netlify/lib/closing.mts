import {createHash} from "node:crypto";
import {getSetting,setSetting,one,q} from "./db.mts";
import {seal,unseal} from "./secret.mts";
import {cKey} from "./tenant.mts";
import {bad,json,notFound} from "./http.mts";
import {sofiaDay,addDays} from "./dates.mts";
import {gmailConfig,google} from "./recovery-mail.mts";
import {monthRange,prevMonth,r2} from "./sales.mts";
import {monthPack} from "./accmail.mts";
import {cashMonth,listBank,listEntries,report,isMonth,importAll} from "./acc.mts";
import {sendEmail} from "./email.mts";
import {workbook} from "./workbook.mts";
import {napPdfName} from "./nap.mts";
import {napPdf} from "./nap-pdf.mts";

const digest=(s:string|Buffer)=>createHash("sha256").update(s).digest("hex");
const check=(condition:any,message:string)=>{if(!condition)throw bad("closing",message)};
const field=(v:any)=>String(v||"").trim().slice(0,160);
export function calendar(m:string){
  const y=Number(m.slice(0,4)),n=Number(m.slice(5)),next=monthRange(m)[1].slice(0,7);
  const end=new Date(Date.UTC(y,Math.ceil(n/3)*3+1,0)).toISOString().slice(0,10);
  const quarter=y+" Q"+Math.ceil(n/3);
  return [
    ["vat",m,next+"-14","НАП","ДДС • декларация и дневници","При регистрация. Свери покупки, продажби, протоколи, приложимост на VIES и плащане. Подаване с КЕП.","https://portal.nra.bg/"],
    ["n18",m,next+"-15","НАП","Одиторски XML","Само за приложимия алтернативен режим по Н-18. Провери всеки магазин, изтегли XML и подай с КЕП.","https://portal.nra.bg/"],
    ["ex",quarter,end,"НАП","Малки предприятия • EX","При активен режим в ЕС. Включи България и всички държави от ЕС, включително нулеви обороти. Провери първия период и националните прагове. Избери отчета за реализирани обороти.","https://portal.nra.bg/"],
    ["oss",quarter,end,"НАП","OSS • режим в Съюза","Само при регистрация в България по OSS. Разпредели облагаемите доставки по държави и ставки. Провери декларацията и плащането отделно от EX.","https://portal.nra.bg/"],
    ["nsi",String(y),(y+1)+"-06-30","НСИ","Годишен отчет за дейността","При дейност. Провери кампанията за годината, попълни отчетните форми и запази входящия номер.","https://isbs.nsi.bg/ISBS/"],
    ["corp",String(y),(y+1)+"-06-30","НАП","Годишна декларация • чл. 92","За дружество с дейност. Свери данъчните преобразувания и отчета за дейността. Подай с КЕП и провери плащането.","https://portal.nra.bg/"],
    ["gfo",String(y),(y+1)+"-09-30","ТРРЮЛНЦ","Годишен финансов отчет","При задължение за публикуване. Заявление Г2, приет ГФО и необходимите декларации и приложения.","https://portal.registryagency.bg/"]
  ].map(([kind,period,date,office,title,info,url])=>({id:kind+"-"+period,period,date,office,title,info,url}));
}
export function education(orders:any[],labels:Map<string,string>){
  const rows=orders.filter(o=>/edu[\s.-]*bel|еду[\s.-]*бел/i.test(labels.get(o.shop)||"")).flatMap(o=>o.lines
    .filter((l:any)=>l.rate===9&&l.kind!=="shipping"&&l.name!=="Други")
    .map((l:any)=>[o.delivered,o.order_no,l.name,l.gross,l.net,l.vat]));
  const sum=(i:number)=>r2(rows.reduce((a,r)=>a+r[i],0));
  return {rows,gross:sum(3),net:sum(4),vat:sum(5)};
}
const docKey=(m:string,id:string)=>cKey("closing:"+m+":"+id);
const filePrefix=(m:string)=>cKey("docs:"+m)+":";
async function storePdf(m:string,d:any,source=""){
  const buf=Buffer.from(String(d.content||""),"base64");
  check(buf.length<=3200000 && buf.subarray(0,5).toString()==="%PDF-"&&buf.lastIndexOf("%%EOF")>0,"Избери валиден PDF до 3,2 MB.");
  const id=digest(buf),name=field(d.name).replace(/[^\p{L}\d._ -]/gu,"_").replace(/\.pdf$/i,"")+".pdf";
  const added=await one("INSERT INTO settings (key,value,updated_at) VALUES ($1,$2,now()) ON CONFLICT (key) DO NOTHING RETURNING key",
    [filePrefix(m)+id,JSON.stringify({name,source,bytes:buf.length,blob:seal(buf.toString("base64")),ids:[]})]);
  return {id,added:!!added};
}
async function documents(m:string){
  const prefix=filePrefix(m);
  const data=await q("SELECT key,value - 'blob' AS meta FROM settings WHERE left(key,length($1::text))=$1 ORDER BY key",[prefix]);
  return data.map(r=>({...r.meta,id:r.key.slice(prefix.length)}));
}
export function pdfParts(msg:any){
  const out:any[]=[];
  function walk(p:any){
    if(p?.body?.attachmentId&&/\.pdf$/i.test(p.filename)&&p.body.size<=3200000)
      out.push({name:field(p.filename),attachment:p.body.attachmentId,message:msg.id,from:field(msg.payload.headers?.find((h:any)=>h.name.toLowerCase()==="from")?.value),day:sofiaDay(Number(msg.internalDate))});
    for(const child of p?.parts||[])walk(child);
  }
  walk(msg.payload);return out;
}
async function mail(m:string,d:any){
  const cfg=await gmailConfig();if(!cfg)throw bad("gmail","Свържи Gmail в Незавършени поръчки.");
  const g=google(),token=await g.access(cfg);
  if(d.pick){
    const {message,attachment,box,name,from}=unseal(d.pick);
    check(message&&attachment&&box===cKey(cfg.mail+m),"Провери пощата и периода.");
    const r=await g.api(token,"messages/"+encodeURIComponent(message)+"/attachments/"+encodeURIComponent(attachment));
    return storePdf(m,{name,content:r.data},from);
  }
  const [a,b]=monthRange(m);
  const params=new URLSearchParams({maxResults:"12",q:"-in:sent -in:drafts has:attachment filename:pdf after:"+addDays(a,-7).replaceAll("-","/")+" before:"+addDays(b,11).replaceAll("-","/")});
  if(d.page)params.set("pageToken",String(d.page));
  const list=await g.api(token,"messages?"+params);
  const items=(await Promise.all((list.messages||[]).map(async(x:any)=>pdfParts(await g.api(token,"messages/"+encodeURIComponent(x.id)+"?format=full&fields=id,internalDate,payload"))))).flat();
  return {mail:cfg.mail,next:list.nextPageToken,items:items.map(x=>({name:x.name,from:x.from,day:x.day,pick:seal({...x,box:cKey(cfg.mail+m)})}))};
}
export function reconcile(lines:any[],docs:any[]){
  return lines.filter(b=>b.amount<0).map(b=>{
    const linked=docs.filter(d=>d.ids.includes(b.id)).map(d=>d.name);
    const exempt=["vat","taxes","owner","transfer","loan","fees","salaries","vat97a"].includes(b.category);
    const words=String(b.party+" "+b.description+" "+(b.entry_doc||"")).toLowerCase().match(/[\p{L}\d]{4,}/gu)||[];
    const suggestions=docs.filter(d=>!d.ids.length&&words.some(w=>(d.name+" "+(d.source||"")).toLowerCase().includes(w))).map(d=>d.id);
    return {...b,linked,suggestions,status:linked.length?"Приложен PDF":exempt?"Друг документ":b.entry_doc?"Има номер, липсва PDF":"За проверка",missing:!linked.length&&!exempt};
  });
}
const fileResponse=(data:Buffer,name:string)=>new Response(new Uint8Array(data),{headers:{"Content-Type":"application/octet-stream","Content-Disposition":'attachment; filename="'+name+'"',"Cache-Control":"no-store"}});


async function prepared(m:string){
  const [p,docs,lines,entries]=await Promise.all([monthPack(m),documents(m),listBank(m),listEntries(m)]);
  const edu=education(p.sales.orders,p.labels),bank=reconcile(lines,docs);
  const missing=bank.filter(x=>x.missing),to=p.sales.set.accountant.email;
  const xml=p.files.filter(x=>x.bytes),blocked=p.files.filter(x=>!x.bytes&&x.errors.length).map(x=>x.label);
  const warnings=[...p.sales.warnings,...p.files.flatMap(f=>[...f.errors,...f.warnings].map(w=>f.label+" • "+w))];
  if(!lines.length)warnings.push("Няма банково извлечение.");
  if(!docs.length)warnings.push("Няма приложени фактури.");
  if(!xml.length)warnings.push("Няма готов XML за НАП.");
  if(missing.length)warnings.push("Плащания за проверка без PDF • "+missing.length);
  const refunds=entries.filter(x=>x.kind==="refund");
  if(refunds.length)warnings.push("Провери възстановяванията отделно. Не са приспаднати от справката за EduBel.");
  if(docs.some(x=>!x.ids.length))warnings.push("Има PDF без свързано плащане. Провери за повторени номера и неплатени фактури.");
  const version=digest(JSON.stringify([p.sha,p.sales.set.companyName,to,docs,bank,edu,entries,warnings]));
  const sent=await getSetting(docKey(m,"delivery:"+version));
  const last=await getSetting(docKey(m,"last"));
  const preview={docs,bank,to,version,sent,last,warnings,blocked,lines:lines.length,xml:xml.map(x=>x.fileName),education:{gross:edu.gross,net:edu.net,vat:edu.vat,count:edu.rows.length}};
  const excel=()=>workbook({
    "Обобщение":[["OrderDesk • "+m,"EUR / брой"],["Фирма",p.sales.set.companyName],["Доставени поръчки",p.sales.total.orders],["Общо с доставка и ДДС",p.sales.total.gross],["EduBel 9% • без доставка, преди възстановявания",edu.gross],["Данъчна основа EduBel 9%",edu.net],["ДДС EduBel 9%",edu.vat],["PDF документи",docs.length],["Готови XML",xml.length],["За проверка без PDF",missing.length],...warnings.map(w=>["Внимание",w])],
    "EduBel 9%":[["Доставка на","Поръчка","Продукт","С ДДС EUR","Основа EUR","ДДС EUR"],...edu.rows],
    "По държави":[["Държава","Ставка %","С ДДС EUR","Основа EUR","ДДС EUR"],...p.sales.countries.flatMap(x=>x.rates.map(t=>[x.country,t.rate,t.gross,t.net,t.vat]))],
    "Продажби":[["Доставена","Магазин","Страна","Поръчка","Продукт","Тип","Ставка %","С ДДС EUR","Основа EUR","ДДС EUR"],...p.sales.orders.flatMap(o=>o.lines.map(l=>[o.delivered,p.labels.get(o.shop),o.country,o.order_no,l.name,l.kind,l.rate,l.gross,l.net,l.vat]))],
    "Изходящи плащания":[["Дата","Контрагент","Основание","Сума","Валута","Документ","Статус","Приложения"],...bank.map(x=>[x.day,x.party,x.description,x.amount,x.currency,x.entry_doc,x.status,x.linked.join(", ")])],
    "Липсващи":[["Дата","Контрагент","Основание","Сума","Валута","Статус"],...missing.map(x=>[x.day,x.party,x.description,x.amount,x.currency,x.status])],
    "Документи":[["Приложение","Оригинално име","Плащания","SHA-256"],...docs.map((d,i)=>[pdfName(m,i),d.name,bank.filter(x=>d.ids.includes(x.id)).map(x=>x.day+" "+x.party+" "+x.amount).join(", "),d.id])],
    "Възстановявания":[["Дата","Магазин","Поръчка","Сума EUR","Документ"],...refunds.map(x=>[x.day,p.labels.get(x.shop),x.order_no,x.total_eur,x.doc_no])]
  });
  return {preview,excel,xml};
}
const pdfName=(m:string,i:number)=>"PDF_"+m+"_"+String(i+1).padStart(3,"0")+".pdf";
async function content(m:string,id:string){
  const v=await getSetting(filePrefix(m)+id);if(!v)throw notFound();
  const base64=unseal<string>(v.blob);
  check(digest(Buffer.from(base64,"base64"))===id,"Провери документа.");
  return base64;
}
async function deliver(m:string,d:any,who:string){
  const {preview:v,excel,xml}=await prepared(m);
  check(v.version===d.version&&v.to&&v.to===d.to&&d.confirm===true,"Обнови прегледа и потвърди получателя.");
  check(!v.blocked.length,"Поправи грешките в XML.");
  check(v.docs.reduce((a,x)=>a+x.bytes,0)<13500000,"Приложенията са твърде големи за едно писмо.");
  const attachments=[{name:"OrderDesk_"+m+".xlsx",content:excel().toString("base64")},...xml.map(f=>({name:f.fileName,content:f.bytes!.toString("base64")}))];
  for(const f of xml)attachments.push({name:napPdfName(f),content:Buffer.from(await napPdf(f)).toString("base64")});
  for(const [i,x] of v.docs.entries())attachments.push({name:pdfName(m,i),content:await content(m,x.id)});
  check(attachments.reduce((n,x)=>n+x.content.length,0)<18000000,"Писмото е твърде голямо. Не е изпратено.");
  const key=docKey(m,"delivery:"+v.version),at=new Date().toISOString();
  const lock=await one("INSERT INTO settings (key,value,updated_at) VALUES ($1,$2,now()) ON CONFLICT (key) DO NOTHING RETURNING key",[key,JSON.stringify({at,who,state:"pending"})]);
  check(lock,"Този пакет вече е обработен. Провери изпращането.");
  try{
    const r=await sendEmail({to:v.to,subject:"Счетоводни документи • "+m,text:["Здравейте,","Прилагам месечната справка за "+m+", "+v.docs.length+" PDF документа и "+xml.length+" XML файла за НАП (всеки и като PDF за четене).","EduBel 9% след отстъпки, без доставка и преди възстановявания • "+v.education.gross.toFixed(2)+" EUR с ДДС, основа "+v.education.net.toFixed(2)+" EUR, ДДС "+v.education.vat.toFixed(2)+" EUR.",...v.warnings,"Поздрави"].join("\n"),attachments});
    const receipt={at,who,state:"accepted",to:v.to,id:r.id};
    await setSetting(key,receipt);await setSetting(docKey(m,"last"),receipt);return receipt;
  }catch{
    throw bad("mail","Няма сигурно потвърждение. Провери в Brevo преди повторен опит. Същата версия е блокирана срещу дублиране.");
  }
}
async function programs(){
  const url="https://eumis2020.government.bg/bg/s/Procedure/Active";
  try{
    const r=await fetch(url,{signal:AbortSignal.timeout(6000)});
    if(!r.ok||new URL(r.url).hostname!=="eumis2020.government.bg")throw Error();
    const lines=(await r.text()).replace(/<[^>]*>/g,"\n").replace(/&nbsp;/g," ").split(/\n/).map(x=>x.trim()).filter(x=>/^BG[A-Z0-9.-]{7,}\s*[-–]/.test(x));
    if(!lines.length)throw Error();
    return {url,total:lines.length,hits:[...new Set(lines.filter(x=>/дигитал|цифров|износ|интернационал|МСП|електронна търговия|конкурентоспособност|енергийна ефективност|малки и средни/i.test(x)))].slice(0,20)};
  }catch{return {url,total:null,hits:[]}}
}
export async function closing(m:string,action:string,d:any,who:string){
  check(isMonth(m)&&m>="2000-01"&&m<=sofiaDay(Date.now()).slice(0,7),"Провери периода.");
  const tasks=calendar(m);
  if(action==="director"){
    const [r,c,states]=await Promise.all([report(prevMonth(m),m),cashMonth(m),Promise.all(tasks.map(t=>getSetting(cKey("filing:"+t.id))))]);
    return json({today:sofiaDay(Date.now()),months:r.months,vatMissing:r.vatMissing,cash:c,tasks:tasks.map((t,i)=>({...t,state:states[i]}))});
  }
  if(action==="programs")return json(await programs());
  if(action==="status"){
    check(tasks.some(t=>t.id===d.id)&&["open","prepared","submitted","na"].includes(d.state),"Невалидна задача.");
    const note=field(d.note);
    check(!["submitted","na"].includes(d.state)||note.length>=2,"Въведи номер или причина.");
    await setSetting(cKey("filing:"+d.id),{state:d.state,note,who,at:new Date().toISOString()});return json({ok:true});
  }
  if(action==="review")return json((await prepared(m)).preview);
  if(action==="excel")return fileResponse((await prepared(m)).excel(),"OrderDesk_"+m+".xlsx");
  if(action==="send")return json(await deliver(m,d,who));
  if(action==="gmail")return json(await mail(m,d));
  if(action==="upload")return json(await storePdf(m,d));
  if(action==="statement"){
    check(Array.isArray(d.rows)&&d.rows.length>0&&d.rows.length<=5000,"Провери броя редове.");
    const seen=new Set<string>();
    const bank=d.rows.map((x:any)=>{
      check(typeof x.day==="string"&&x.day.startsWith(m+"-")&&new Date(x.day+"T12:00Z").toJSON()?.slice(0,10)===x.day&&Number.isFinite(x.amount)&&x.amount===r2(x.amount)&&x.currency==="EUR"&&field(x.ref)&&field(x.account),"Изискват се валидни дати за месеца, EUR, сметка и уникална референция.");
      const key="statement:"+digest(JSON.stringify([m,field(x.account),field(x.ref)]));
      check(!seen.has(key),"Повторена банкова референция.");seen.add(key);
      return {day:x.day,amount:x.amount,currency:"EUR",account:field(x.account),party:field(x.party),description:field(x.description),ref:field(x.ref),key};
    });
    check(!(await listBank(m)).length,"Вече има извлечение за месеца. Използвай раздел Банка за корекции.");
    return json(await importAll({bank},who));
  }
  check(typeof d.id==="string"&&/^[a-f0-9]{64}$/.test(d.id),"Провери файла.");
  const key=filePrefix(m)+d.id;
  if(action==="pdf")return fileResponse(Buffer.from(await content(m,d.id),"base64"),d.id+".pdf");
  if(action==="remove"){await q("DELETE FROM settings WHERE key=$1",[key]);return json({ok:true})}
  if(action==="link"){
    const lines=await listBank(m);
    check(Array.isArray(d.ids)&&d.ids.every((id:any)=>lines.some(b=>b.id===id&&b.amount<0)),"Провери плащанията.");
    if(!await one("UPDATE settings SET value=jsonb_set(value,'{ids}',$2::jsonb),updated_at=now() WHERE key=$1 RETURNING key",[key,JSON.stringify([...new Set(d.ids)])]))throw notFound();
    return json({ok:true});
  }
  throw notFound();
}
