// Owner-authorized Gmail connection. Conversation bodies only for recovery threads. Sent-recipient check reads IDs only.
import { createHash, randomBytes } from "node:crypto";
import { getSetting, setSetting, one } from "./db.mts";
import { cKey,companyId } from "./tenant.mts";
import { seal,unseal } from "./secret.mts";
import { HttpError,env,str } from "./http.mts";
import { validEmail } from "./email.mts";
import { UNSUB_LINE,unsubLink,type Lang } from "./reminders.mts";

export const fail=(reason:string)=>new HttpError(400,"recovery",reason);
export const hash=(s:string)=>createHash("sha256").update(s).digest("base64url");
const random=()=>randomBytes(32).toString("base64url");
const scopes=["gmail.send","gmail.readonly"].map(x=>"https://www.googleapis.com/auth/"+x);
const key=()=>cKey("recovery_gmail");
type Credentials={client:string,secret:string,mail:string,refresh:string};
export async function gmailConfig():Promise<Credentials|null>{
  const v=await getSetting<string>(key());
  return v?unseal<Credentials>(v):null;
}
export async function disableRecovery(){
  await setSetting(cKey("recovery_live"),{shops:[]});
}
export async function unlink(){
  await disableRecovery();
  await setSetting(cKey("recovery_oauth"),{});
  await setSetting(cKey("recovery_check"),null);
  await setSetting(key(),"");
}
const tokenUrl="https://oauth2.googleapis.com/token",root="https://gmail.googleapis.com/gmail/v1/users/me/";
type Send=typeof fetch;
export const google=(send:Send=fetch)=>{
  const token=async (cfg:{client:string,secret:string},params:Record<string,string>)=>{
    const r=await send(tokenUrl,{method:"POST",body:new URLSearchParams({client_id:cfg.client,client_secret:cfg.secret,...params}),redirect:"error",signal:AbortSignal.timeout(7000)});
    const result=await r.json().catch(()=>({}));
    if(!r.ok||!result?.access_token)throw fail("Провери връзката с Google. Нужен е валиден достъп за Gmail.");
    return result;
  };
  const api=async (access:string,path:string,body?:any)=>{
    const r=await send(root+path,{method:body?"POST":"GET",headers:{Authorization:"Bearer "+access,"Content-Type":"application/json"},body:body?JSON.stringify(body):undefined,redirect:"error",signal:AbortSignal.timeout(8000)});
    if(!r.ok)throw fail("Gmail не потвърди заявката. Провери пощата и достъпа.");
    return await r.json();
  };
  return {token,api,access:async (cfg:Credentials)=>(await token(cfg,{grant_type:"refresh_token",refresh_token:cfg.refresh})).access_token};
};
export function redirectUri(){
  const url=new URL(env("URL")||"https://mitko-poruchki.netlify.app");
  return url.origin+"/api/recovery/callback";
}
// Exercise the offline grant even before the first cart. No mailbox listing or message send.
export async function verifyGmail(g=google()){
  const cfg=await gmailConfig();
  if(!cfg)throw fail("Първо свържи Gmail.");
  try{
    const profile=await g.api(await g.access(cfg),"profile");
    if(String(profile?.emailAddress||"").toLowerCase()!==cfg.mail)throw fail("Различна поща.");
  }catch{
    throw fail("Не успях да потвърдя пощата. Опитай отново или поднови достъпа през Google.");
  }
  return {mail:cfg.mail};
}
export async function renewGoogle(uid:number,session:string){
  const cfg=await gmailConfig();
  if(!cfg)throw fail("Първо свържи Gmail.");
  return startGoogle({client:cfg.client,secret:cfg.secret,mail:cfg.mail},uid,session,hash(cfg.refresh));
}
export async function startGoogle(input:any,uid:number,session:string,renewal=""){
  const client=str(input.client,260),secret=str(input.secret,300),mail=str(input.mail,220).toLowerCase();
  if(!/^[a-z0-9_-]+\.apps\.googleusercontent\.com$/i.test(client)||!secret||!validEmail(mail))throw fail("Провери имейла и данните от Google Cloud.");
  const state=random(),code_verifier=random(),redirect_uri=redirectUri();
  await setSetting(cKey("recovery_oauth"),{nonce:hash(state+session),uid,expires:Date.now()+600000,packet:seal({client,secret,mail,code_verifier,redirect_uri,renewal,co:companyId()})});
  const qs=new URLSearchParams({client_id:client,redirect_uri,response_type:"code",scope:scopes.join(" "),state,access_type:"offline",prompt:"consent select_account",login_hint:mail,code_challenge:hash(code_verifier),code_challenge_method:"S256"});
  return {url:"https://accounts.google.com/o/oauth2/v2/auth?"+qs};
}
export async function finishGoogle(p:URLSearchParams,uid:number,session:string,g=google()){
  const state=p.get("state"),code=p.get("code");
  if(!state||!code)throw fail("Достъпът не е предоставен.");
  const saved=await one<any>("DELETE FROM settings WHERE key=$1 AND value->>'nonce'=$2 AND value->>'uid'=$3 RETURNING value",[cKey("recovery_oauth"),hash(state+session),String(uid)]);
  if(!saved||saved.value.expires<Date.now())throw fail("Заяви нова връзка с Google.");
  const {client,secret,mail,code_verifier,redirect_uri,renewal,co}=unseal(saved.value.packet);
  if(co!==companyId()||redirect_uri!==redirectUri())throw fail("Невалидна връзка.");
  const t=await g.token({client,secret},{code,code_verifier,redirect_uri,grant_type:"authorization_code"});
  if(!t.refresh_token||!scopes.every(x=>String(t.scope||"").split(" ").includes(x)))throw fail("Не са дадени нужните права за Gmail.");
  const profile=await g.api(t.access_token,"profile");
  if(String(profile.emailAddress||"").toLowerCase()!==mail)throw fail("Избрана е друга поща.");
  if(renewal){
    const old=await gmailConfig();
    if(!old||old.client!==client||old.mail!==mail||hash(old.refresh)!==renewal)throw fail("Връзката е променена.");
  }else await disableRecovery();
  await setSetting(cKey("recovery_check"),null);
  await setSetting(key(),seal({client,secret,mail,refresh:t.refresh_token}));
}
export const copy:Record<Lang,string[]>={
  bg:["Потвърждение на поръчка","Поръчката не е завършена. Искате ли да я изпратим на посочения адрес?","Общо с доставка, плащане при получаване","Отговорете с ДА, за да потвърдите поръчката и адреса. За промяна напишете какво да коригираме. Без потвърждение няма да изпращаме.","ДА","НЕ"],
  sk:["Potvrdenie objednávky","Objednávka nebola dokončená. Máme ju poslať na uvedenú adresu?","Celkom s dopravou, platba pri prevzatí","Odpovedzte ÁNO, ak potvrdzujete objednávku aj adresu. Prípadné zmeny nám napíšte. Bez potvrdenia nič nepošleme.","ÁNO","NIE"],
  sl:["Potrditev naročila","Naročilo ni zaključeno. Naj ga pošljemo na navedeni naslov?","Skupaj z dostavo, plačilo po povzetju","Odgovorite z DA, če potrjujete naročilo in naslov. Če želite spremembo, nam pišite. Brez potrditve naročila ne bomo poslali.","DA","NE"],
  hu:["Rendelés megerősítése","A rendelés nem fejeződött be. Elküldjük a megadott címre?","Végösszeg szállítással, fizetés átvételkor","A rendelés és a cím megerősítéséhez válaszoljon az IGEN szóval. Ha módosítana, írja meg nekünk. Megerősítés nélkül nem küldjük el a csomagot.","IGEN","NEM"],
  cs:["Potvrzení objednávky","Objednávka nebyla dokončena. Máme ji odeslat na uvedenou adresu?","Celkem s dopravou, platba při převzetí","Odpovězte ANO, pokud potvrzujete objednávku i adresu. Případné změny nám napište. Bez potvrzení nic neodešleme.","ANO","NE"],
  pl:["Potwierdzenie zamówienia","Zamówienie nie zostało zakończone. Czy mamy je wysłać na podany adres?","Razem z dostawą, płatność przy odbiorze","Odpowiedz TAK, aby potwierdzić zamówienie i adres. Jeśli chcesz coś zmienić, napisz do nas. Bez potwierdzenia nic nie wyślemy.","TAK","NIE"],
  ro:["Confirmarea comenzii","Comanda nu a fost finalizată. O trimitem la adresa indicată?","Total cu livrare, plata la primire","Răspundeți DA pentru a confirma comanda și adresa. Dacă doriți o modificare, scrieți-ne. Nu trimitem nimic fără confirmare.","DA","NU"],
  el:["Επιβεβαίωση παραγγελίας","Η παραγγελία δεν ολοκληρώθηκε. Να τη στείλουμε στη διεύθυνση που δηλώσατε;","Σύνολο με μεταφορικά, πληρωμή με αντικαταβολή","Απαντήστε ΝΑΙ για να επιβεβαιώσετε την παραγγελία και τη διεύθυνση. Για αλλαγές γράψτε μας. Χωρίς επιβεβαίωση δεν θα γίνει αποστολή.","ΝΑΙ","ΟΧΙ"],
  hr:["Potvrda narudžbe","Narudžba nije dovršena. Želite li da je pošaljemo na navedenu adresu?","Ukupno s dostavom, plaćanje pouzećem","Odgovorite DA za potvrdu narudžbe i adrese. Ako želite promjenu, napišite nam. Bez potvrde ništa ne šaljemo.","DA","NE"]
};
export function letter(o:any){
  const [subject,intro,total,action]=copy[o.lang as Lang];
  const masked=o.address.slice(0,Math.min(5,Math.floor(o.address.length/2)))+"…";
  const price=new Intl.NumberFormat(o.lang,{style:"currency",currency:o.currency}).format(Number(o.total));
  const text=[o.domain,intro,o.items.map((i:any)=>i.qty+" × "+i.name).join("\n"),total+" · "+price,o.city+" · "+masked,action].join("\n\n");
  return {subject,text};
}
const b64=(s:string)=>Buffer.from(s,"utf8").toString("base64");
export async function sendRequest(g:ReturnType<typeof google>,access:string,mail:string,o:any,ref:string){
  const {text,subject}=letter(o);
  if(!validEmail(o.email)||!validEmail(mail)||!/^[A-Z0-9-]+$/.test(ref))throw fail("Провери имейла.");
  const body=b64(text+"\n\n"+UNSUB_LINE[o.lang as Lang]+" "+unsubLink(o.email)).match(/.{1,76}/g)!.join("\r\n");
  const raw=Buffer.from(["From: "+mail,"To: "+o.email,"Subject: =?UTF-8?B?"+b64(subject)+"?= ["+ref+"]","MIME-Version: 1.0",'Content-Type: text/plain; charset="UTF-8"',"Content-Transfer-Encoding: base64","",body].join("\r\n")).toString("base64url");
  const r=await g.api(access,"messages/send",{raw});
  if(!r.id||!r.threadId)throw fail("Липсва потвърждение от Gmail.");
  return r;
}
function header(m:any,key:string){
  const values=(m.payload?.headers||[]).filter((h:any)=>String(h.name).toLowerCase()===key);
  return values.length===1?String(values[0].value).trim():"";
}
const fold=(s:string)=>s.normalize("NFC").trim().toUpperCase().replace(/[.!]+$/u,"").trim();
function plain(part:any):string[]{
  if(part?.filename||part?.body?.attachmentId)return [];
  if(part?.mimeType==="text/plain"&&part.body?.data)return [Buffer.from(part.body.data,"base64url").toString("utf8")];
  return /^multipart\/(alternative|mixed|related)$/i.test(part?.mimeType)?(part.parts||[]).flatMap(plain):[];
}
// No subject matching, no sentiment inference and no free-text instructions.
// A response is at most an invitation to review, never a warehouse order.
export function readReply(t:any,r:any,lang:Lang){
  const list=t?.messages||[],original=list.find((m:any)=>m.id===r.message_id);
  const review={state:"review",reason:"Прегледай разговора в Gmail."};
  if(!original||t.id!==r.thread_id||!original.labelIds?.includes("SENT"))return review;
  const replies=list.filter((m:any)=>m.id!==original.id&&!m.labelIds?.includes("DRAFT"));
  if(!replies.length)return {state:"waiting",reason:""};
  const m=replies[0],from=header(m,"from"),addr=(/^[^<>,]*<([^<>]+)>$/.exec(from)?.[1]||from).toLowerCase();
  const mid=header(original,"message-id");
  if(replies.length!==1||!mid||!m.id||m.threadId!==t.id||addr!==r.email.toLowerCase()||!validEmail(addr)||
    header(m,"in-reply-to")!==mid||!(Number(m.internalDate)>Number(original.internalDate))||
    ["TRASH","SPAM","SENT"].some(x=>m.labelIds?.includes(x))||
    (m.payload?.headers||[]).some((h:any)=>/^(auto-submitted|x-autoreply|x-autorespond|list-id|precedence|resent-from)$/i.test(h.name)))return review;
  const parts=plain(m.payload);
  if(parts.length!==1||parts[0].length>30000)return review;
  const lines=parts[0].split(/\r?\n/);
  const quote=lines.findIndex(x=>/^\s*>/.test(x));
  const visible=quote<0?lines:lines.slice(0,quote);
  if(quote>=0&&lines.slice(quote).some(x=>x.trim()&&!/^\s*>/.test(x)))return review;
  while(visible.length&&!visible.at(-1)?.trim())visible.pop();
  if(quote>=0&&visible.length>1&&/^[^<>]{0,180}<[^<>]+>[^<>]{0,60}:\s*$/.test(visible.at(-1)!)&&visible.at(-1)!.toLowerCase().includes(r.mailbox.toLowerCase()))visible.pop();
  const text=fold(visible.join("\n"));
  if(text===copy[lang][5])return {state:"declined",reason:"Клиентът отказа.",id:m.id};
  if(text!==copy[lang][4])return review;
  return {state:"approval",reason:"",id:m.id};
}
