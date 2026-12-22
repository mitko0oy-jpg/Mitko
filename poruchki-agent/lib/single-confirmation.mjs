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
// The operator grant identifies exactly one order and a narrow UTC request window.
// A legacy 317 grant is retained for its already-completed pilot.
function eduGrant(config){
  const raw=String(config.singleRelease||"");
  if(raw==="2026-12-22/202498/317")return {id:202498,number:"317",day:"2026-12-22",requested:"2026-12-22T09:00",created:"2026-12-22T08:26",until:"2026-12-22T10:00:00Z",release:raw};
  const m=/^(\d{4}-\d{2}-\d{2})\/(\d{1,8})\/(\d{1,7})\/(\d{2}:\d{2})\/(\d{2}:\d{2})\/(\d{2}:\d{2})$/.exec(raw);
  if(!m)return null;
  const [,day,id,number,request,creation,end]=m;
  const requested=day+"T"+request,created=day+"T"+creation,until=day+"T"+end+":00Z";
  const from=Date.parse(requested+":00Z"),to=Date.parse(until),createdAt=Date.parse(created+":00Z");
  if(!Number.isFinite(from)||!Number.isFinite(to)||!Number.isFinite(createdAt)||createdAt>from||from>=to||to-from>3600000)return null;
  return {id:Number(id),number,day,requested,created,until,release:raw};
}
export const singleOrderNo = config => eduGrant(config)?.number || number;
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
  const edu=eduGrant(config);
  return (edu || config.singleRelease === release) && config.callRoute === "zadarma" && config.ready === true &&
    config.pausedByEnv === true && settings?.paused === true && !settings.datedOnly &&
    (settings.mode || config.mode) === "off" &&
    now >= new Date(edu ? edu.requested+":00Z" : "2026-12-21T11:16:00Z") && now < new Date(edu ? edu.until : "2026-12-21T13:00:00Z") &&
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
  const edu=eduGrant(config);
  if(!edu||o?.id!==edu.id || String(o.orderNo)!==edu.number || !o.stillToCall || o.confirmed || o.trackingNo || o.stage!=="new" || !o.requested || !o.requestedAt ||
    o.requestedAt!==rec?.requestedAt || o.requestedAt.slice(0,16)!==edu.requested || o.createdAt?.slice(0,16)!==edu.created ||
    rec.platformId!==edu.id || rec.site!==o.site || clean(o.siteLabel)!=="EduBel (edubel.bg)" || String(rec.orderNo)!==edu.number ||
    rec.manual!==true || rec.state!=="queued" || rec.attempts!==0 || rec.callingSince || rec.answeredAt || rec.conversationIds?.length ||
    !digits(o.phone) || digits(o.phone)!==rec.phone || digits(o.phone)===digits(config.testPhone) || !clean(o.name)||clean(o.name)!==clean(rec.name)||!formalNameBG(o.name))fail(changed);
  const items=o.items||[],recItems=rec.items||[];
  if(o.currency!=="EUR"||!Number.isFinite(o.total)||o.total<=0||!Number.isFinite(o.shipping)||o.shipping<0||o.shipping!==rec.shipping||
    o.deliveryType!=="office"||!['speedy','econt'].includes(o.deliveryCourier)||!/^\d{1,6}$/.test(o.officeId)||!clean(o.deliveryText)||clean(o.deliveryText)!==clean(rec.deliveryText))fail("Провери сумата и офиса. Не е набрано.");
  // Match exact immutable cart snapshot; require at least one clearly physical card set.
  const itemKey=i=>JSON.stringify([clean(i.name),i.qty,i.price]);
  if(!items.length||items.some(x=>!clean(x.name)||!Number.isInteger(x.qty)||x.qty<1||!Number.isFinite(x.price)||x.price<0)||
    !items.some(x=>x.price>0&&/карти|литература|български език|математика/i.test(x.name)&&!/PDF|дигитал|виртуал/i.test(x.name))||
    JSON.stringify(items.map(itemKey).sort())!==JSON.stringify(recItems.map(itemKey).sort())||Math.abs(items.reduce((a,x)=>a+x.price,0)+o.shipping-o.total)>0.011)fail("Съдържанието е променено. Не е набрано.");
  if(edu.number==="317"&&(o.total!==49.8||o.officeId!=="138"))fail(changed);

}
export async function singleOrder(deps,input,clock,settingsEntry) {
  const {store,platform,config,mw} = deps;
  const edu=eduGrant(config);
  const id=edu?edu.id:193834, number=edu?edu.number:"1826", release=edu?edu.release:"2026-12-21/193834/1826";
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
    persona:"aleksandra",voice_id:ALEKSANDRA_VOICES.find(v=>v.key==="alexandra").id, ...(edu?{edu_id:String(id),edu_items:o.items.map(i=>`${i.qty===1?"":i.qty+" броя "}${i.name}`).join("; "),edu_total:o.total.toFixed(2),edu_shipping:o.shipping.toFixed(2),edu_delivery:o.deliveryText,edu_digital:o.items.some(i=>/PDF|дигитал|ключ с верните/i.test(i.name))?"yes":"no"}: {})};
  const args={to:rec.phone, script:edu?"edubel-confirm":"carcheck-confirm", variables};
  const script=edu?eduSingleConfirmation(args):carCheckConfirmation(args);
  if (!script) fail("Невалиден сценарий. Не е набрано.");
  const binding=hash([input.revision,release,entry.etag,rec.phone,o.name,o.requestedAt,script]);
  const permitKey="single-preview/"+id;
  if (!dialing) {
    const permit=randomBytes(32).toString("hex");
    await store.setJSON(permitKey,{digest:hash([binding,permit]),until:+clock()+240000});
    return {permit,summary:edu?"Реално обаждане само за EDU BEL №"+number+" към ••• "+rec.phone.slice(-3)+". "+(number==="317"?"Три комплекта, ":"")+o.items[0].name+", "+o.total.toFixed(2).replace(".",",")+" евро, "+o.deliveryText+". Един опит без повторение. Всички други обаждания остават на пауза.":"Реално обаждане само за CarCheck №1826 към ••• "+rec.phone.slice(-3)+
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
