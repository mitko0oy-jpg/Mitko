import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {bookpeekDetails,bookpeekVars,BOOKPEEK_TITLES} from '../lib/bookpeek-confirm.mjs';
import {startBookpeekDirect,verifyBookpeekDirectResult,startBookpeekOwnerDirect,verifiedOwnerDirect} from '../lib/bookpeek-direct.mjs';
const o={name:'Пример',site:'bookpeek',id:210700,orderNo:'31',items:[{name:BOOKPEEK_TITLES[0],qty:1,price:19.90}],total:24.80,shipping:4.90,currency:'EUR',deliveryType:'office',deliveryCourier:'speedy',officeId:'1',deliveryText:'до офис на Спиди, Пример'};
const vars=bookpeekVars(o,bookpeekDetails(o));
const phone='+359888000123',record={site:'bookpeek',orderNo:'31',platformId:210700,phone,route:'bookpeek-native',state:'calling',singleScope:'bookpeek',attempts:1,conversationIds:[],bookpeekVariablesHash:createHash('sha256').update(JSON.stringify(vars)).digest('hex')};
const base={apiKey:'synthetic',agentId:'agent_demo',phoneNumberId:'phone_demo',to:phone,record,variables:vars};
const success={success:true,conversation_id:'conv_demo',sip_call_id:'sip_demo'};
const fake=(body=success)=>async()=>new Response(JSON.stringify(body));
test('native SIP is exact target and prompt, no callback fallback',async()=>{
 let n=0;
 const result=await startBookpeekDirect({...base,fetchImpl:async(url,request)=>{
  n++;assert.equal(url,'https://api.elevenlabs.io/v1/convai/sip-trunk/outbound-call');
  const b=JSON.parse(request.body);assert.equal(b.to_number,phone);assert.equal(b.async,true);
  assert.match(b.conversation_initiation_client_data.conversation_config_override.agent.first_message,/BookPeek/);
  assert.match(b.conversation_initiation_client_data.conversation_config_override.agent.prompt.prompt,/на романа/);
  return new Response(JSON.stringify(success));
 }});
 assert.equal(n,1);assert.equal(result.conversationId,'conv_demo');assert.equal(result.sipCallId,'sip_demo');
 for(const a of [{to:'+359888000124'},{record:{...record,route:'zadarma'}},{record:{...record,attempts:2}},{variables:{...vars,bookpeek_id:'5'}}])await assert.rejects(startBookpeekDirect({...base,...a,fetchImpl:()=>assert.fail('never call')}));
 await assert.rejects(startBookpeekDirect({...base,fetchImpl:fake({...success,sip_call_id:null})}));
});
test('native SIP result requires durable IDs and exact outbound recipient',async()=>{
 const b=await startBookpeekDirect({...base,fetchImpl:fake()});const r={...record,conversationIds:[b.conversationId],nativeBinding:b};
 const d={agent_id:b.agentId,conversation_id:b.conversationId,metadata:{phone_call:{type:'sip',direction:'outbound',call_sid:b.sipCallId,external_number:phone,phone_number_id:b.phoneNumberId}},conversation_initiation_client_data:{dynamic_variables:{...vars,system__caller_id:'synthetic'}}};
 const post={type:'post_call_transcription',data:d};assert.equal(verifyBookpeekDirectResult(r,post),true);
 assert.equal(verifyBookpeekDirectResult(record,post),false);
 for(const p of [{call_sid:'wrong'},{external_number:'+359888000124'},{direction:'inbound'},{phone_number_id:'wrong'}])assert.equal(verifyBookpeekDirectResult(r,{...post,data:{...d,metadata:{phone_call:{...d.metadata.phone_call,...p}}}}),false);
 assert.equal(verifyBookpeekDirectResult(r,{...post,data:{...d,conversation_id:'wrong'}}),false);
 assert.equal(verifyBookpeekDirectResult(r,{...post,data:{...d,conversation_initiation_client_data:{dynamic_variables:{...vars,bookpeek_id:'2'}}}}),false);
 const fail={type:'call_initiation_failure',data:{agent_id:b.agentId,conversation_id:b.conversationId,metadata:{type:'sip',body:{call_sid:b.sipCallId,to_number:phone}}}};
 assert.equal(verifyBookpeekDirectResult(r,fail),true);assert.equal(verifyBookpeekDirectResult(r,{...fail,data:{...fail.data,metadata:{type:'sip',body:{call_sid:'wrong',to_number:phone}}}}),false);
});

test('native owner demo is fixed synthetic, exact owner only, with private proof',async()=>{
 let vars;
 const b=await startBookpeekOwnerDirect({...base,ownerPhone:phone,fetchImpl:async(_,q)=>{
  const p=JSON.parse(q.body);vars=p.conversation_initiation_client_data.dynamic_variables;assert.equal(vars.order_key,'test');assert.equal(vars.private_voice_test,'yes');assert.equal(vars.bookpeek_demo,'yes');
  return new Response(JSON.stringify(success));
 }});
 await assert.rejects(startBookpeekOwnerDirect({...base,ownerPhone:'+359888000124',fetchImpl:()=>assert.fail('wrong owner')}));
 const d={agent_id:b.agentId,conversation_id:b.conversationId,metadata:{phone_call:{type:'sip',direction:'outbound',call_sid:b.sipCallId,external_number:phone,phone_number_id:b.phoneNumberId}},conversation_initiation_client_data:{dynamic_variables:vars},transcript:[{role:'agent',message:'BookPeek'},{role:'user',message:'Да, да.'},{role:'user',message:'Да.'},{role:'user',message:'Да.'},{role:'agent',message:'Днес ще изпратим поръчката Ви.'}]};
 assert.equal(verifiedOwnerDirect(b,{type:'post_call_transcription',data:d}),true);
 assert.equal(verifiedOwnerDirect(b,{type:'post_call_transcription',data:{...d,transcript:[]}}),false);
});
