// One manually requested order only. The scheduled queues stay stopped.
// Both the Netlify operator and the authenticated OrderDesk owner must opt in.
// No endpoint accepts a phone number, a script, an order identifier or a time.
import { createHash, randomBytes } from "node:crypto";
import { inCallingHours, BG_HOURS, normalizePhoneBG, formalNameBG } from "./format.mjs";
import { orderKey } from "./store.mjs";
import { alreadyCalled } from "./feedback-callbacks.mjs";
import { lineBusy, testLineKey } from "./line.mjs";
import { ALEKSANDRA_VOICES } from "./persona.mjs";
import { carCheckConfirmation } from "./carcheck-confirm.mjs";
import { eduSingleConfirmation } from "./edubel-single.mjs";

const id = 193834, number = "1826";
const release = "2026-12-21/193834/1826";
const eduRelease = "2026-12-22/202498/317";
const eduId = 202498, eduNumber = "317";
export const singleOrderNo = config => config.singleRelease===eduRelease ? eduNumber : number;
const json = {type:"json"};
const fail = message => {throw Object.assign(new Error(message), {status:409});};
const hash = value => createHash("sha256").update(JSON.stringify(value)).digest("hex");
const changed = "Поръчката е променена или не чака тази заявка. Не е набрано.";
const closed = "Няма активно еднократно разрешение за тази поръчка.";
const busy = "Линията е заета. Не е набрано.";
const used = "Вече има запазен опит. Провери резултата без ново набиране.";
const digits = s => normalizePhoneBG(s);
const clean = s => String(s || "").trim().replace(/\s+/gu," ");

export function singleEnabled(config, settings, now) {
  const edu=config.singleRelease===eduRelease;
  return (edu || config.singleRelease === release) && config.callRoute === "zadarma" && config.ready === true &&
    config.pausedByEnv === true && settings?.paused === true && !settings.datedOnly &&
    (settings.mode || config.mode) === "off" &&
    now >= new Date(edu ? "2026-12-22T09:00:00Z" : "2026-12-21T11:16:00Z") && now < new Date(edu ? "2026-12-22T10:00:00Z" : "2026-12-21T13:00:00Z") &&
    inCallingHours(BG_HOURS, now) && inCallingHours(config.hours, now);
}

function greeting(name) {
  const latin=clean(name).split(" ").at(-1).toLowerCase();
  const letters = {a:"а",b:"б",c:"ц",d:"д",e:"е",f:"ф",g:"г",h:"х",i:"и",j:"й",k:"к",l:"л",m:"м",n:"н",o:"о",p:"п",r:"р",s:"с",t:"т",u:"у",v:"в",y:"й",z:"з"};
  const bg = latin.replace(/sh/g,"ш").replace(/[a-z]/g,c=>letters[c]||c);
  if (!/^[а-я]{2,36}(ов|ев)$/u.test(bg)) fail(changed);
  return "господин "+bg[0].toUpperCase()+bg.slice(1);
}
function verifyOrder(o, rec, config) {
  if (o?.id !== id || String(o.orderNo)!==number || !o.stillToCall || o.confirmed || o.trackingNo ||
      o.stage!=="new" || !o.requested || !o.requestedAt || o.requestedAt!==rec?.requestedAt ||
      o.requestedAt.slice(0,16)!=="2026-12-21T10:22" || o.createdAt?.slice(0,16)!=="2026-12-21T10:18" ||
      rec.platformId!==id || rec.site!==o.site || clean(o.siteLabel)!=="CarCheck 6X" ||
      String(rec.orderNo)!==number || rec.manual!==true || rec.state!=="queued" ||
      rec.attempts!==0 || rec.callingSince || rec.answeredAt || rec.conversationIds?.length ||
      !digits(o.phone) || digits(o.phone)!==rec.phone || digits(o.phone)===digits(config.testPhone) ||
      !clean(o.name) || clean(o.name)!==clean(rec.name)) fail(changed);
  if(o.total!==14.8 || o.shipping!==4.9 || rec.shipping!==o.shipping || o.currency!=="EUR")
    fail("Провери общата сума и доставката. Не е набрано.");
  if(o.deliveryType!=="office" || o.deliveryCourier!=="econt" || o.officeId!=="4036")
    fail("Липсва потвърден офис на Еконт с код 4036. Не е набрано.");
  if(clean(o.deliveryText)!==clean(rec.deliveryText)) fail("Офисът се е променил след заявката. Не е набрано.");
  const items=o.items || [];
  if (items.length!==3 || !items.every(i=>i.qty===1) ||
      !items.some(i=>clean(i.name)==="Как да си купиш кола (книга + приложение)" && i.price===9.9) ||
      !items.some(i=>/Дигитален чеклист 110/i.test(i.name) && i.price===0) ||
      !items.some(i=>/Дигитални PRO Скриптове/i.test(i.name) && i.price===0)) fail("Провери книгата и бонусите. Не е набрано.");
}

function verifyEduOrder(o, rec, config) {
  if(o?.id!==eduId || String(o.orderNo)!==eduNumber || !o.stillToCall || o.confirmed || o.trackingNo || o.stage!=="new" || !o.requested || !o.requestedAt ||
    o.requestedAt!==rec?.requestedAt || o.requestedAt.slice(0,16)!=="2026-12-22T09:00" || o.createdAt?.slice(0,16)!=="2026-12-22T08:26" ||
    rec.platformId!==eduId || rec.site!==o.site || clean(o.siteLabel)!=="EduBel (edubel.bg)" || String(rec.orderNo)!==eduNumber ||
    rec.manual!==true || rec.state!=="queued" || rec.attempts!==0 || rec.callingSince || rec.answeredAt || rec.conversationIds?.length ||
    !digits(o.phone) || digits(o.phone)!==rec.phone || digits(o.phone)===digits(config.testPhone) || !clean(o.name)||clean(o.name)!==clean(rec.name)||!formalNameBG(o.name))fail(changed);
  if(o.total!==49.8||o.shipping!==0||rec.shipping!==0||o.currency!=="EUR"||o.deliveryType!=="office"||o.deliveryCourier!=="speedy"||o.officeId!=="138"||clean(o.deliveryText)!==clean(rec.deliveryText))fail("Провери сумата и офиса на Спиди. Не е набрано.");
  const items=o.items||[];
  const expected=["Литература + Български език + Математика","Ключ с верните отговори","Решения на задачите по математика (PDF)","Подарък: 100 въпроса и задачи – интерактивен PDF (математика, БЕЛ)","Подарък: Пробен изпит по БЕЛ – ноември (PDF)"];
  if(items.length!==expected.length||!items.every(i=>i.qty===1)||!expected.every((name,i)=>items.some(x=>clean(x.name)===name&&x.price===(i===0?49.8:0))))fail("Съдържанието е променено. Не е набрано.");
}
export async function singleOrder(deps,input,clock,settingsEntry) {
  const {store,platform,config,mw} = deps;
  const edu=config.singleRelease===eduRelease;
  const id=edu?eduId:193834, number=edu?eduNumber:"1826", release=edu?eduRelease:"2026-12-21/193834/1826";
  const sentKey="single-confirmation/"+release;
  const verify=edu?verifyEduOrder:verifyOrder;
  const valid = () => singleEnabled(config,settingsEntry.data,clock()) && platform?.enabled;
  if (!valid()) fail(closed);
  const dialing = input.action==="singleConfirm";
  if (dialing && (input.confirmed!==true || typeof input.permit!=="string" || !/^[0-9a-f]{64}$/.test(input.permit))) fail(closed);
  const [o, prior] = await Promise.all([platform.currentOrder(id),store.get(sentKey,json)]);
  if (prior) fail(used);
  if (!o?.site || o.id!==id || String(o.orderNo)!==number) fail(changed);
  const key = orderKey(o.site,number);
  const entry = await store.getWithMetadata(key,json);
  const rec=entry?.data;
  verify(o,rec,config);
  const variables={test:"no", order_key:key, order_number:number, customer_name:edu?formalNameBG(o.name):greeting(o.name),
    persona:"aleksandra",voice_id:ALEKSANDRA_VOICES.find(v=>v.key==="alexandra").id};
  const args={to:rec.phone, script:edu?"edubel-confirm":"carcheck-confirm", variables};
  const script=edu?eduSingleConfirmation(args):carCheckConfirmation(args);
  if (!script) fail("Невалиден сценарий. Не е набрано.");
  const binding=hash([input.revision,release,entry.etag,rec.phone,o.name,o.requestedAt,script]);
  const permitKey="single-preview/"+id;
  if (!dialing) {
    const permit=randomBytes(32).toString("hex");
    await store.setJSON(permitKey,{digest:hash([binding,permit]),until:+clock()+240000});
    return {permit,summary:edu?"Реално обаждане само за EDU BEL №317 към ••• "+rec.phone.slice(-3)+". Три комплекта, 49,80 евро, офис на Спиди №138. Включени дигитални подаръци. Един опит без повторение. Всички други обаждания остават на пауза.":"Реално обаждане само за CarCheck №1826 към ••• "+rec.phone.slice(-3)+
      ". "+script.response.conversation_config_override.agent.first_message+
      " Книга с приложение и бонуси по имейл след получаване. Общо 14,80 € с доставка до Еконт „Пловдив Търговска зона“. Един опит без повторение. Всички други обаждания остават на пауза."};
  }
  const grant=await store.getWithMetadata(permitKey,json);
  const fresh=()=>grant?.data?.digest===hash([binding,input.permit]) && grant.data.until>+clock();
  if (!fresh()) fail(closed);
  // Serialize against owner tests. No other queue can run under the required pause.
  const [line,blocked,open,others,ok]=await Promise.all([
    store.getWithMetadata(testLineKey,json),alreadyCalled(store,null,rec.phone),mw.stillOpen(rec),
    store.list({prefix:"order/"}),lineBusy(store,clock())]);
  if (blocked?.doNotCall || !open) fail("Номерът или поръчката не допускат набиране.");
  if (ok || line?.data?.until>+clock()) fail(busy);
  for (const other of others.blobs) {
    if (other.key===key) continue;
    const row=await store.get(other.key,json);
    if(row?.state==="calling" || row?.phone===rec.phone) fail(busy);
  }
  const [latest,settings,optOut]=await Promise.all([platform.currentOrder(id),store.getWithMetadata("meta/settings",json),alreadyCalled(store,null,rec.phone)]);
  verify(latest,rec,config);
  if (optOut?.doNotCall || settings?.etag!==settingsEntry.etag || !valid() || !fresh()) fail(closed);
  const locked=await store.setJSON(testLineKey,{until:+clock()+300000},line?{onlyIfMatch:line.etag}:{onlyIfNew:true});
  if (!locked.modified) fail(busy);
  const at=clock().toISOString();
  if (!(await store.setJSON(permitKey,{used:true},{onlyIfMatch:grant.etag})).modified) fail(closed);
  if (!(await store.setJSON(sentKey,{at,phase:"reserved"},{onlyIfNew:true})).modified) fail(used);
  const claimed={...rec,state:"calling",route:"zadarma",singleConfirmation:true,...(edu?{singleScope:"edubel"}:{}),attempts:1,
    callingSince:at,upsell:null,persona:"aleksandra",history:[...(rec.history||[]),{at,event:"single owner confirmation"}]};
  if (!(await store.setJSON(key,claimed,{onlyIfMatch:entry.etag})).modified) fail(changed);
  if (!valid() || (await store.getWithMetadata("meta/settings",json))?.etag!==settingsEntry.etag) fail(closed);
  // Consume the attempt before making any outbound request. Never replay on timeout.
  await platform.calling(claimed);
  if (!valid()) fail(closed);
  const result=await deps.call(args);
  if (result?.route!=="zadarma") fail(used);
  await store.setJSON(sentKey,{at,phase:"accepted"});
  return {started:true};
}
