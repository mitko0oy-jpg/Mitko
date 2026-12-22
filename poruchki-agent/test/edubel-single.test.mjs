import test from 'node:test';
import assert from 'node:assert/strict';
import {deskControl} from '../lib/desk-control.mjs';
import {memoryStore} from '../lib/store.mjs';
import {initiationData} from '../lib/callback.mjs';
import {handleWebhook,runDueCalls} from '../lib/engine.mjs';
const now=new Date('2026-12-22T09:10:00Z'),clock=()=>now,key='order/edubel-bg/317';
const settings={paused:true,mode:'off',pickupOn:true};
async function fixture(){
 const store=memoryStore();
 const o={id:202498,site:'edubel-bg',orderNo:'317',name:'Мария Примерова',phone:'+359888000000',createdAt:'2026-12-22T08:26:33Z',requestedAt:'2026-12-22T09:00:15Z',stage:'new',siteLabel:'EduBel (edubel.bg)',total:49.8,shipping:0,currency:'EUR',deliveryText:'до офис на Спиди „София - Люлин 8 (жк)“',deliveryCourier:'speedy',deliveryType:'office',officeId:'138',items:[['Литература + Български език + Математика',49.8],['Ключ с верните отговори',0],['Решения на задачите по математика (PDF)',0],['Подарък: 100 въпроса и задачи – интерактивен PDF (математика, БЕЛ)',0],['Подарък: Пробен изпит по БЕЛ – ноември (PDF)',0]].map(([name,price])=>({name,price,qty:1})),requested:true,stillToCall:true};
 await store.setJSON(key,{...o,platformId:o.id,attempts:0,manual:true,state:'queued',history:[],nextAttemptAt:o.requestedAt});
 await store.setJSON('meta/settings',settings);
 const calls=[],reports=[];
 const d={store,config:{mode:'off',ready:true,callRoute:'zadarma',pausedByEnv:true,singleRelease:'2026-12-22/202498/317'},platform:{enabled:true,currentOrder:async()=>o,calling:async()=>{},report:async(rec,body)=>reports.push(body),pushCalls:async()=>{}},mw:{stillOpen:async()=>true},notify:async()=>{},call:async args=>{calls.push(args);return {route:'zadarma'}}};
 const status=await deskControl(d,{action:'status'},clock);assert.equal(status.singleOrderNo,'317');
 const preview=await deskControl(d,{action:'singlePreview',revision:status.revision},clock);
 assert.match(preview.summary,/EDU BEL №317.*49,80.*Един опит/);
 const dial={action:'singleConfirm',revision:status.revision,permit:preview.permit,confirmed:true};
 return {d,store,o,calls,reports,dial};
}
test('EDU BEL single call requires matching owner order, never auto-retries or alters fulfillment',async()=>{
 const {d,store,o,calls,reports,dial}=await fixture();
 assert.equal((await runDueCalls(d,now)).started,0);
 const attempts=await Promise.allSettled([deskControl(d,dial,clock),deskControl(d,dial,clock)]);
 assert.equal(attempts.filter(x=>x.value?.started).length,1);assert.equal(calls.length,1);assert.equal(calls[0].to,o.phone);
 await store.setJSON('pending/359888000000',{...calls[0],at:now.toISOString()});
 const {response,orderKey}=await initiationData({store,body:{caller_id:o.phone,conversation_id:'single'},now});
 assert.equal(orderKey,key);const a=response.conversation_config_override.agent;
 assert.match(a.first_message,/Александра.*Еду БЕЛ.*госпожа Примерова/);
 assert.match(a.prompt.prompt,/български език, литература и математика.*четиресет и девет евро и осемдесет цента.*Потвърждавате ли поръчката/);
 assert.match(a.prompt.prompt,/Спиди, София, Люлин осем.*Правилно ли е/);
 assert.match(a.prompt.prompt,/Днес ще я изпратим.*новогодишните празници/);
 assert.doesNotMatch(a.prompt.prompt,/Кар Чек|пчелна отрова/);
 const payload={type:'post_call_transcription',data:{conversation_id:'single',conversation_initiation_client_data:response,analysis:{data_collection_results:{outcome:{value:'voicemail'}}},transcript:[]}};
 await handleWebhook(d,payload,now);await handleWebhook(d,payload,now);
 assert.equal(reports.length,1);assert.equal(reports[0].final,true);assert.match(reports[0].summary,/EDU BEL/);assert.notEqual(reports[0].outcome,'confirmed');
 assert.deepEqual(await store.get('meta/settings',{type:'json'}),settings);await assert.rejects(deskControl(d,dial,clock));assert.equal(calls.length,1);
});
test('EDU single rejects already confirmed, wrong office, wrong order or busy line',async()=>{
 for(const change of [f=>f.o.confirmed=true,f=>f.o.officeId='139',f=>f.o.orderNo='316',f=>f.o.items.pop(),f=>f.store.setJSON('pickup-test/v1/line',{until:+now+1000})]){
  const f=await fixture();await change(f);await assert.rejects(deskControl(f.d,f.dial,clock));assert.equal(f.calls.length,0);
 }
});

test('new explicit grant only dials #316 DZI cards, exact total and COD, no digital extras',async()=>{
 const store=memoryStore(),calls=[];const key316='order/edubel-bg/316';const cl=()=>new Date('2026-12-22T09:18:00Z');
 const o={id:201708,site:'edubel-bg',orderNo:'316',name:'Мария Примерова',phone:'+359888000000',createdAt:'2026-12-22T05:45:33Z',requestedAt:'2026-12-22T09:13:15Z',stage:'new',siteLabel:'EduBel (edubel.bg)',total:29.8,shipping:4.9,currency:'EUR',deliveryText:'до офис на Спиди „Бургас - Изгрев (жк), Бл. 94“',deliveryCourier:'speedy',deliveryType:'office',officeId:'390',items:[{name:'Карти по литература за ДЗИ – 12. клас',price:24.9,qty:1}],requested:true,stillToCall:true};
 await store.setJSON(key316,{...o,platformId:o.id,attempts:0,manual:true,state:'queued',history:[],nextAttemptAt:o.requestedAt});await store.setJSON('meta/settings',settings);
 const d={store,config:{mode:'off',ready:true,callRoute:'zadarma',pausedByEnv:true,singleRelease:'2026-12-22/201708/316/09:13/05:45/10:00'},platform:{enabled:true,currentOrder:async()=>o,calling:async()=>{}},mw:{stillOpen:async()=>true},call:async args=>{calls.push(args);return {route:'zadarma'}}};
 const status=await deskControl(d,{action:'status'},cl);assert.equal(status.singleOrderNo,'316');const pre=await deskControl(d,{action:'singlePreview',revision:status.revision},cl);assert.match(pre.summary,/№316.*ДЗИ.*29,80.*Бургас/);
 const req={action:'singleConfirm',revision:status.revision,permit:pre.permit,confirmed:true};await deskControl(d,req,cl);await assert.rejects(deskControl(d,req,cl));assert.equal(calls.length,1);
 await store.setJSON('pending/359888000000',{...calls[0],at:cl().toISOString()});const {response}=await initiationData({store,body:{caller_id:o.phone,conversation_id:'single316'},now:cl()});
 const p=response.conversation_config_override.agent.prompt.prompt;assert.match(p,/ДЗИ – 12. клас.*29,80 евро.*плащате при получаване/);assert.match(p,/Бургас - Изгрев/);assert.doesNotMatch(p,/четиресет и девет|София, Люлин осем|Кар Чек/);assert.match(p,/Не споменавай дигитални материали/);
});

test('male customer and three-subject bundle use the same verified EDU BEL confirmation',async()=>{
 const store=memoryStore(),calls=[];const key319='order/edubel-bg/319';const cl=()=>new Date('2026-12-22T09:52:00Z');
 const o={id:202813,site:'edubel-bg',orderNo:'319',name:'Иван Примеров',phone:'+359888000000',createdAt:'2026-12-22T09:17:33Z',requestedAt:'2026-12-22T09:38:15Z',stage:'new',siteLabel:'EduBel (edubel.bg)',total:49.8,shipping:0,currency:'EUR',deliveryText:'до офис на Еконт „София Горублянско ханче“',deliveryCourier:'econt',deliveryType:'office',officeId:'1366',items:[['Литература + Български език + Математика',49.8],['Ключ с верните отговори',0],['Решения на задачите по математика (PDF)',0],['Подарък: 100 въпроса и задачи – интерактивен PDF (математика, БЕЛ)',0],['Подарък: Пробен изпит по БЕЛ – ноември (PDF)',0]].map(([name,price])=>({name,price,qty:1})),requested:true,stillToCall:true};
 await store.setJSON(key319,{...o,platformId:o.id,attempts:0,manual:true,state:'queued',history:[],nextAttemptAt:o.requestedAt});await store.setJSON('meta/settings',settings);
 const d={store,config:{mode:'off',ready:true,callRoute:'zadarma',pausedByEnv:true,singleRelease:'2026-12-22/202813/319/09:38/09:17/10:10'},platform:{enabled:true,currentOrder:async()=>o,calling:async()=>{}},mw:{stillOpen:async()=>true},call:async args=>{calls.push(args);return {route:'zadarma'}}};
 const st=await deskControl(d,{action:'status'},cl);const pre=await deskControl(d,{action:'singlePreview',revision:st.revision},cl);assert.match(pre.summary,/№319.*49,80.*Горублянско ханче/);
 const request={action:'singleConfirm',revision:st.revision,permit:pre.permit,confirmed:true};await deskControl(d,request,cl);await assert.rejects(deskControl(d,request,cl));assert.equal(calls.length,1);
 await store.setJSON('pending/359888000000',{...calls[0],at:cl().toISOString()});const {response}=await initiationData({store,body:{caller_id:o.phone,conversation_id:'single319'},now:cl()});const a=response.conversation_config_override.agent;assert.match(a.first_message,/господин Примеров/);assert.match(a.prompt.prompt,/образователни карти по български език, литература и математика.*49,80 евро.*плащате при получаване/);assert.match(a.prompt.prompt,/Горублянско ханче/);assert.match(a.prompt.prompt,/дигитални материали ще бъдат получени на електронната поща/);
});
