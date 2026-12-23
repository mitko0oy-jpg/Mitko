// One specific, time-limited BookPeek dispatch notification batch.
// No production calls while release is unset, or before the owner confirms the exact preview.
// The legacy scheduler remains paused. Do not reuse this release for another date or shop.
import {createHash,randomBytes} from "node:crypto";
import {inCallingHours,BG_HOURS,normalizePhoneBG} from "./format.mjs";
import {alreadyCalled} from "./feedback-callbacks.mjs";
import {bookpeekDetails,bookpeekVars,bookpeekConfirmation} from "./bookpeek-confirm.mjs";
import {lineBusy,testLineKey} from "./line.mjs";
import {BOOKPEEK_PILOT_ID,BOOKPEEK_PILOT_NO} from "./bookpeek-direct.mjs";
import {singleEnabled} from "./single-confirmation.mjs";

export const BOOKPEEK_IDS=Object.freeze([210700,210431,209593,197664,196622,196287,196281,195847,195688,194648,193985,193009,186466,183263,179955,175727,175405,175067,172732,170102,169697,169509,168919,168556,166838,164125,163799]);
const DAY="2026-12-23", json={type:"json"};
const key="bookpeek-notify/"+DAY;
const batchKey=key+"/batch", previewKey=key+"/preview";
const attemptKey=id=>key+"/attempt/"+id;
const hash=v=>createHash("sha256").update(JSON.stringify(v)).digest("hex");
const fail=message=>{throw Object.assign(new Error(message),{status:409})};
const closed="Няма активно разрешение за уведомленията на BookPeek.";
const changed="Данните или настройките са променени. Направи нов преглед.";
const used="Вече има запазена заявка. Не е заявено повторно набиране.";

export function parseBookpeekGrant(config){
  try{
    const g=JSON.parse(config.bookpeekRelease||"null");
    if(!g||Object.keys(g).sort().join(",")!=="day,from,ids,until"||g.day!==DAY||
       !Array.isArray(g.ids)||!g.ids.length||g.ids.length!==new Set(g.ids).size||
       !g.ids.every(id=>BOOKPEEK_IDS.includes(id))||
       !/^2026-12-23T\d{2}:\d{2}:00Z$/.test(g.from)||!/^2026-12-23T\d{2}:\d{2}:00Z$/.test(g.until))return null;
    const start=Date.parse(g.from),end=Date.parse(g.until);
    if(!Number.isFinite(start)||!Number.isFinite(end)||start>=end||
       start<Date.parse(DAY+"T08:00:00Z")||end>Date.parse(DAY+"T17:00:00Z"))return null;
    return {...g,from:start,until:end,release:hash(g)};
  }catch{return null}
}
function nativePilot(config,g){
  if(!config.bookpeekNativePilot)return null;
  try{
    const p=JSON.parse(config.bookpeekNativePilot);
    if(config.bookpeekNativeReady!==true||!p||Object.keys(p).sort().join(",")!=="id,ownerConversationId,ownerSipCallId"||p.id!==BOOKPEEK_PILOT_ID||
      g?.ids?.length!==1||g.ids[0]!==BOOKPEEK_PILOT_ID||!/^conv_[\w-]{5,100}$/.test(p.ownerConversationId)||!/^[\w-]{5,100}$/.test(p.ownerSipCallId))return false;
    return p;
  }catch{return false;}
}
async function nativeProof(deps,g){
  const p=nativePilot(deps.config,g);
  if(p===null)return false;
  if(p===false||!deps.bookpeekDirectCall)return false;
  const m=await deps.store.get("bookpeek-native-owner",json);
  return m?.state==="passed"&&m.binding?.conversationId===p.ownerConversationId&&m.binding?.sipCallId===p.ownerSipCallId&&
    m.binding?.target===normalizePhoneBG(deps.config.testPhone)&&m.binding?.route==="bookpeek-native";
}
export function bookpeekEnabled(config,settings,now){
  const g=parseBookpeekGrant(config);
  return !!g&&(!config.bookpeekNativeOwner||!!config.bookpeekNativePilot)&&nativePilot(config,g)!==false&&config.callRoute==="zadarma"&&config.ready===true&&config.pausedByEnv===true&&
    settings?.paused===true&&!settings.datedOnly&&(settings.mode||config.mode)==="off"&&
    !singleEnabled(config,settings,now)&&+now>=g.from&&+now<g.until&&
    inCallingHours(BG_HOURS,now)&&inCallingHours(config.hours||BG_HOURS,now);
}
const history=async(store,orderKey)=>{
  for (const k of [orderKey,orderKey.replace(/^order\//,"done/")]){
    const r=await store.get(k,json);
    if(r&&(r.attempts>0||r.callingSince||r.answeredAt||r.conversationIds?.length||r.singleConfirmation))return true;
  }
  return false;
};
const phone=o=>normalizePhoneBG(o?.phone);
const noCallStatuses=new Set(["missing","invalid","invalid_format","absent","pending"]);
function validOrder(o,id,config){
  const d=bookpeekDetails(o);
  return !!d&&o.id===id&&o.site==="bookpeek"&&o.stage==="new"&&o.stillToCall===true&&!o.confirmed&&!o.trackingNo&&
    /^\d{1,7}$/.test(String(o.orderNo))&&phone(o)&&phone(o)!==normalizePhoneBG(config.testPhone)&&
    typeof o.phoneStatus==="string"&&!noCallStatuses.has(o.phoneStatus)&&typeof o.callState==="string"&&
    (!o.callState||o.callState==="requested")&&Number.isInteger(o.callAttempts)&&o.callAttempts===0&&d;
}
const fingerprint=(o,d)=>hash([o.id,o.site,o.orderNo,o.createdAt,phone(o),o.name,o.items,o.total,o.shipping,o.currency,
  o.deliveryType,o.deliveryCourier,o.officeId,o.deliveryText,o.callState??"",o.callAttempts??0,d]);
const readSettings=store=>store.getWithMetadata("meta/settings",json);
const orderKey=o=>"order/bookpeek/"+String(o.orderNo);
const bindings=(g,revision,snapshot)=>hash([g.release,revision,snapshot]);

// Preview uses read-only eligibility lookups. A missing/invalid row is excluded;
// same phone on multiple approved orders is held for an operator, not rung twice.
async function snapshot(deps,g){
  const {store,platform,config}=deps;
  const rows=[];
  for(let i=0;i<g.ids.length;i+=6){
    rows.push(...await Promise.all(g.ids.slice(i,i+6).map(async id=>{
      try{
        const o=await platform.currentOrder(id);
        const d=validOrder(o,id,config);
        if(!d)return {id,eligible:false,reason:"данните/статусът не допускат обаждане"};
        if(await store.get(attemptKey(id),json)||await history(store,orderKey(o))||
          (await alreadyCalled(store,null,phone(o)))?.doNotCall)
          return {id,no:String(o.orderNo),eligible:false,reason:"предишен опит или отказ от обаждания"};
        const rec={site:o.site,platformId:id,orderNo:o.orderNo,phone:phone(o),name:o.name};
        if(deps.mw?.stillOpen&&!(await deps.mw.stillOpen(rec)))return {id,no:String(o.orderNo),eligible:false,reason:"вече обработена в Middleware"};
        return {id,no:String(o.orderNo),eligible:true,phoneHash:hash(phone(o)),digest:fingerprint(o,d),type:d.type,courier:d.courier};
      }catch{return {id,eligible:false,reason:"непотвърдени данни"}}
    })));
  }
  const numbers=new Map();
  for(const r of rows)if(r.eligible)numbers.set(r.phoneHash,(numbers.get(r.phoneHash)||0)+1);
  return rows.map(r=>r.eligible&&numbers.get(r.phoneHash)>1?{id:r.id,no:r.no,eligible:false,reason:"повторен телефон – оператор"}:r);
}

export async function bookpeekStatus(deps,settings,now){
  const {config,store,platform}=deps;
  if(!bookpeekEnabled(config,settings,now)||!platform?.enabled)return null;
  const g=parseBookpeekGrant(config);
  if(config.bookpeekNativePilot&&!await nativeProof(deps,g))return null;
  const batch=await store.get(batchKey,json);
  const attempts=await store.list({prefix:key+"/attempt/"});
  return {count:g.ids.length,approved:!!batch,stopped:batch?.stopped===true,attempted:attempts.blobs.length};
}
export async function bookpeekControl(deps,input,clock,settingsEntry){
  const {store,platform,config}=deps;
  if(!bookpeekEnabled(config,settingsEntry.data,clock())||!platform?.enabled)fail(closed);
  const g=parseBookpeekGrant(config);
  if(config.bookpeekNativePilot&&!await nativeProof(deps,g))fail("Няма потвърден собствен SIP тест.");
  const existing=await store.getWithMetadata(batchKey,json);
  if(input.action==="bookpeekStop"){
    if(input.confirmed!==true||!existing||existing.data.stopped)fail(closed);
    if(!(await store.setJSON(batchKey,{...existing.data,stopped:true},{onlyIfMatch:existing.etag})).modified)fail(changed);
    return {changed:true};
  }
  if(existing)fail(used);
  const rows=await snapshot(deps,g), accepted=rows.filter(r=>r.eligible);
  if(!accepted.length)fail("Няма безопасно допустими поръчки на BookPeek.");
  const all=bindings(g,input.revision,rows);
  if(input.action==="bookpeekPreview"){
    const permit=randomBytes(32).toString("hex");
    await store.setJSON(previewKey,{digest:hash([all,permit]),until:+clock()+240000});
    const counts=accepted.reduce((m,r)=>(m[r.courier+"/"+r.type]=(m[r.courier+"/"+r.type]||0)+1,m),{});
    const kinds=(counts["speedy/office"]||0)+" до офис на Спиди, "+(counts["econt/office"]||0)+" до офис на Еконт, "+(counts["speedy/address"]||0)+" до адрес със Спиди";
    return {permit,eligible:accepted.length,excluded:rows.length-accepted.length,summary:"BookPeek: "+accepted.length+" поръчки ("+kinds+"). Номера: "+accepted.map(r=>r.no).join(", ")+". Изключени: "+(rows.length-accepted.length)+". Само по един опит. Изрично потвърди, че всички тези книги са налични и ще бъдат предадени на куриер днес, 23.12. Възможна доставка на 24.12 до офис, адреси в началото на следващата седмица. Другите магазини остават спрени. Без автоматични товарителници, промени или повторения."};
  }
  if(input.action!=="bookpeekConfirm"||input.confirmed!==true||input.dispatchConfirmed!==true||
     !/^[0-9a-f]{64}$/.test(input.permit||""))fail(closed);
  const permit=await store.getWithMetadata(previewKey,json);
  if(!permit||permit.data.digest!==hash([all,input.permit])||permit.data.until<=+clock())fail(changed);
  if((await readSettings(store))?.etag!==settingsEntry.etag||!bookpeekEnabled(config,settingsEntry.data,clock()))fail(changed);
  if(!(await store.setJSON(previewKey,{used:true},{onlyIfMatch:permit.etag})).modified)fail(used);
  const mark={release:g.release,nativePilot:!!config.bookpeekNativePilot,settingsETag:settingsEntry.etag,at:clock().toISOString(),dispatchConfirmed:true,
    orders:accepted.map(({id,no,digest})=>({id,no,digest}))};
  if(!(await store.setJSON(batchKey,mark,{onlyIfNew:true})).modified)fail(used);
  // Start one call on the next scheduled pass; no second real request from the dashboard.
  return {approved:true,eligible:accepted.length};
}

function sameRecord(rec,o){
  return !rec||(!rec.attempts&&!rec.callingSince&&!rec.answeredAt&&!rec.conversationIds?.length&&(!rec.platformId||rec.platformId===o.id)&&
    (!rec.phone||rec.phone===phone(o))&&rec.state==="queued");
}
async function lineFree(store,now){
  if(await lineBusy(store,now))return false;
  for(const {key:k} of (await store.list({prefix:"order/"})).blobs){
    const row=await store.get(k,json);
    if(row?.state==="calling")return false;
  }
  return true;
}
export async function runBookpeekBatch(deps,now=new Date(),freshClock=()=>new Date()){
  const {store,platform,config}=deps;
  const settings=await readSettings(store), entry=await store.getWithMetadata(batchKey,json);
  const g=parseBookpeekGrant(config);
  const direct=!!config.bookpeekNativePilot;
  if(direct&&!await nativeProof(deps,g))return {bookpeek:"off"};
  const valid=()=>bookpeekEnabled(config,settings?.data,freshClock())&&platform?.enabled&&
    entry?.data?.dispatchConfirmed&&!!entry.data.nativePilot===direct&&entry.data.release===g?.release&&entry.data.settingsETag===settings?.etag&&!entry.data.stopped;
  if(!valid())return {bookpeek:"off"};
  for(const approved of entry.data.orders){
    if(!g.ids.includes(approved.id))continue;
    if(await store.get(attemptKey(approved.id),json))continue;
    let o,d;
    try{o=await platform.currentOrder(approved.id);d=validOrder(o,approved.id,config)}catch{return {bookpeek:"order unavailable"}}
    if(!d||(direct&&(o.id!==BOOKPEEK_PILOT_ID||String(o.orderNo)!==BOOKPEEK_PILOT_NO))||approved.digest!==fingerprint(o,d)||await history(store,orderKey(o))||
      (await alreadyCalled(store,null,phone(o)))?.doNotCall){
      await store.setJSON(attemptKey(approved.id),{status:"held",at:now.toISOString()},{onlyIfNew:true});
      continue;
    }
    const order=orderKey(o), recEntry=await store.getWithMetadata(order,json);
    if(!sameRecord(recEntry?.data,o)){
      await store.setJSON(attemptKey(approved.id),{status:"held",at:now.toISOString()},{onlyIfNew:true});continue;
    }
    if(!await lineFree(store,now))return {bookpeek:"busy"};
    const variables=bookpeekVars(o,d),args={to:phone(o),script:"bookpeek-notify",variables};
    if(!bookpeekConfirmation(args))return {bookpeek:"script invalid"};
    const rec={site:o.site,siteLabel:"BookPeek",orderNo:o.orderNo,platformId:o.id,createdAt:o.createdAt,manual:true,
      name:o.name,phone:phone(o),items:o.items,itemsText:d.items,totalText:d.total+" евро",deliveryText:d.delivery,
      shipping:o.shipping,state:"calling",route:direct?"bookpeek-native":"zadarma",singleConfirmation:true,singleScope:"bookpeek",attempts:1,
      bookpeekVariablesHash:hash(variables),callingSince:now.toISOString(),conversationIds:[],history:[{at:now.toISOString(),event:"owner approved BookPeek dispatch notification"}]};
    if(deps.mw?.stillOpen&&!(await deps.mw.stillOpen(rec))){
      await store.setJSON(attemptKey(approved.id),{status:"held",at:now.toISOString()},{onlyIfNew:true});continue;
    }
    const line=await store.getWithMetadata(testLineKey,json);
    if(line?.data?.until>+now)return {bookpeek:"busy"};
    if(!(await store.setJSON(testLineKey,{until:+now+300000},line?{onlyIfMatch:line.etag}:{onlyIfNew:true})).modified)return {bookpeek:"busy"};
    // Lock before the last read and before consuming the exact immutable attempt.
    const [latest,state,freshBatch,optOut]=await Promise.all([platform.currentOrder(approved.id),readSettings(store),
      store.getWithMetadata(batchKey,json),alreadyCalled(store,null,rec.phone)]);
    const ld=validOrder(latest,approved.id,config);
    if(!valid()||state?.etag!==settings.etag||freshBatch?.etag!==entry.etag||optOut?.doNotCall||
      !ld||fingerprint(latest,ld)!==approved.digest)return {bookpeek:"held"};
    if(!(await store.setJSON(attemptKey(approved.id),{at:now.toISOString(),status:"reserved"},{onlyIfNew:true})).modified)return {bookpeek:"already attempted"};
    if(!(await store.setJSON(order,rec,recEntry?{onlyIfMatch:recEntry.etag}:{onlyIfNew:true})).modified)return {bookpeek:"held"};
    try{
      // Do not dial if explicit stop/settings change happened during reservation.
      if(!valid()||(await readSettings(store))?.etag!==settings.etag||
        (await store.getWithMetadata(batchKey,json))?.etag!==entry.etag)return {bookpeek:"held"};
      await platform.calling(rec);
      if(!valid()||(await store.getWithMetadata(batchKey,json))?.etag!==entry.etag||
        (await readSettings(store))?.etag!==settings.etag)return {bookpeek:"held"};
      if(direct){
        if(!await nativeProof(deps,g))return {bookpeek:"held"};
        const r=await deps.bookpeekDirectCall({...args,record:rec});
        if(r?.route!=="bookpeek-native"||!r.conversationId||!r.sipCallId||r.target!==rec.phone)return {bookpeek:"unknown"};
        const waiting=await store.getWithMetadata(order,json);
        if(!waiting||waiting.data.state!=="calling"||waiting.data.attempts!==1||waiting.data.bookpeekVariablesHash!==rec.bookpeekVariablesHash)return {bookpeek:"unknown"};
        if(!(await store.setJSON(order,{...waiting.data,conversationIds:[r.conversationId],nativeBinding:r},{onlyIfMatch:waiting.etag})).modified)return {bookpeek:"unknown"};
        await store.setJSON("conv/"+r.conversationId,{key:order});
      }else{
        const r=await deps.call(args);
        if(r?.route!=="zadarma")return {bookpeek:"unknown"};
      }
      await store.setJSON(attemptKey(approved.id),{at:now.toISOString(),status:"accepted"});
      return {bookpeek:"started"};
    }catch{return {bookpeek:"unknown"}}
  }
  return {bookpeek:"complete"};
}
