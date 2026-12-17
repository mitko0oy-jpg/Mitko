// The only session data is a short-lived link between browser tabs, an opaque
// reservation token and the old waybill. Never persist any recipient fields.
"use strict";
const desk="https://mitko-poruchki.netlify.app/nevzeti/";
const report="https://myspeedy.speedy.bg/shipment/to-report";
const forward="https://myspeedy.speedy.bg/consignments/forward";
const ttl=15*60*1000;
const session=chrome.storage.session;
const expired={ok:false,message:"Отвори „Невзети пратки“ и избери „Продължи в MySpeedy“."};
const validToken=s=>typeof s==="string"&&/^[a-f0-9-]{36}$/.test(s);
const validNo=s=>typeof s==="string"&&/^[1-9]\d{5,19}$/.test(s);
const page=url=>{const u=new URL(url);return u.origin+u.pathname};
chrome.action.onClicked.addListener(()=>chrome.tabs.create({url:desk+"?courier=speedy"}));
chrome.alarms.onAlarm.addListener(async alarm=>{
  if(alarm.name!=="clear")return;
  const {active}=await session.get("active");
  if(active && active.end<=Date.now())await session.remove("active");
});
chrome.tabs.onRemoved.addListener(async id=>{
  const {active}=await session.get("active");
  if(active && (id===active.source || (id===active.list && !active.form && !active.armed)))
    await session.remove("active");
});
async function route(msg, sender){
  if(!msg || !sender.tab || sender.frameId!==0 || sender.id!==chrome.runtime.id || !sender.url || sender.tab.incognito)return expired;
  const url=page(sender.url),tab=sender.tab.id,windowId=sender.tab.windowId;
  if(url===desk && msg.type==="start" && validToken(msg.token) && validNo(msg.number)){
    const list=await chrome.tabs.create({url:"about:blank",active:true,windowId});
    const active={source:tab,windowId,list:list.id,number:msg.number,token:msg.token,end:Date.now()+ttl};
    await session.set({active});
    chrome.alarms.create("clear",{when:active.end});
    await chrome.tabs.update(list.id,{url:report});
    return {ok:true};
  }
  const {active:a}=await session.get("active");
  if(!a || Date.now()>=a.end || a.windowId!==windowId) return expired;
  if(url===report && tab===a.list){
    if(msg.type==="report")return {ok:true,trackingNo:a.number,end:a.end};
    if(msg.type==="arm" && msg.number===a.number){
      await session.set({active:{...a,form:null,armed:Date.now()+90000}});
      return {ok:true};
    }
  }
  if(url===forward && msg.number===a.number){
    if(msg.type==="bind" && (a.form===tab || (!a.form && Date.now()<a.armed &&
      (sender.tab.openerTabId==null || sender.tab.openerTabId===a.list || tab===a.list)))){
      await session.set({active:{...a,form:tab,armed:0}});
      return {ok:true,end:a.end};
    }
    if(msg.type==="draft" && a.form===tab){
      const response=await chrome.tabs.sendMessage(a.source,{type:"draft",token:a.token},{frameId:0});
      const {active:latest}=await session.get("active");
      if(!latest||latest.token!==a.token||latest.form!==tab||Date.now()>=latest.end)return expired;
      if(response?.ok===false)return {ok:false,message:response.message||expired.message};
      if(response?.job?.trackingNo!==a.number)return expired;
      return {ok:true,job:response.job};
    }
  }
  if(msg.type==="back" && ((url===forward&&tab===a.form)||(url===report&&tab===a.list))){
    await chrome.tabs.update(a.source,{active:true});
    return {ok:true};
  }
  return expired;
}
chrome.runtime.onMessage.addListener((message,sender,answer)=>{
  route(message,sender).then(answer,()=>answer(expired));
  return true;
});
