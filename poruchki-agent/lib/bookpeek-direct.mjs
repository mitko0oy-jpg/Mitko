// Isolated native outbound SIP adapter. No caller/bridge association, no fallback.
// This module is deliberately not wired to the scheduler until the native SIP
// route is independently proven and a single operator-selected order is released.
import {createHash} from 'node:crypto';
import {normalizePhoneBG} from './format.mjs';
import {bookpeekConfirmation,bookpeekDemoSample} from './bookpeek-confirm.mjs';
export const BOOKPEEK_PILOT_ID=210700;
export const BOOKPEEK_PILOT_NO='31';
const endpoint='https://api.elevenlabs.io/v1/convai/sip-trunk/outbound-call';
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const id=s=>typeof s==='string'&&/^[\w-]{5,100}$/.test(s);
const canonical=v=>JSON.stringify(Object.entries(v||{}).sort(([a],[b])=>a.localeCompare(b)));
export async function startBookpeekDirect({apiKey,agentId,phoneNumberId,record,to,variables,fetchImpl=fetch}){
  const target=normalizePhoneBG(to),recordPhone=normalizePhoneBG(record?.phone);
  const expected=bookpeekConfirmation({script:'bookpeek-notify',variables});
  if(!apiKey||!id(agentId)||!id(phoneNumberId)||!target||target!==recordPhone||
     !expected||record?.site!=='bookpeek'||record.singleScope!=='bookpeek'||record.state!=='calling'||
     record.attempts!==1||record.route!=='bookpeek-native'||record.platformId!==BOOKPEEK_PILOT_ID||String(record.orderNo)!==BOOKPEEK_PILOT_NO||record.platformId!==Number(variables.bookpeek_id)||
     expected.orderKey!==`order/bookpeek/${record.orderNo}`||record.bookpeekVariablesHash!==hash(variables)||
     record.conversationIds?.length)throw new Error('BookPeek pilot identity check failed');
  return sendDirect({apiKey,agentId,phoneNumberId,target,variables,expected,fetchImpl});
}
export async function startBookpeekOwnerDirect({apiKey,agentId,phoneNumberId,to,ownerPhone,fetchImpl=fetch}){
  const target=normalizePhoneBG(to),owner=normalizePhoneBG(ownerPhone);
  if(!apiKey||!id(agentId)||!id(phoneNumberId)||!target||target!==owner)throw new Error('BookPeek owner pilot identity check failed');
  const sample=bookpeekDemoSample();
  return sendDirect({apiKey,agentId,phoneNumberId,target,variables:sample.variables,expected:sample,fetchImpl});
}
async function sendDirect({apiKey,agentId,phoneNumberId,target,variables,expected,fetchImpl}){
  const res=await fetchImpl(endpoint,{method:'POST',headers:{'content-type':'application/json','xi-api-key':apiKey},
    body:JSON.stringify({agent_id:agentId,agent_phone_number_id:phoneNumberId,to_number:target,async:true,
      conversation_initiation_client_data:{dynamic_variables:variables,conversation_config_override:expected.response.conversation_config_override},
      telephony_call_config:{ringing_timeout_secs:35}}),signal:AbortSignal.timeout(15000)});
  // No automatic repeat. An accepted but incomplete provider response is held.
  const body=await res.json().catch(()=>null);
  if(!res.ok||body?.success!==true||!id(body.conversation_id)||!id(body.sip_call_id))throw new Error('BookPeek pilot result unknown');
  return {route:'bookpeek-native',conversationId:body.conversation_id,sipCallId:body.sip_call_id,agentId,phoneNumberId,
    target,variablesHash:hash(canonical(variables))};
}
// Caller supplies a record with these IDs already durably bound from the
// original API response. Never trust a webhook's proposed order_key alone.
// Must be called only after the existing signed webhook authentication.
export function verifyBookpeekDirectResult(record,payload){
  const d=payload?.data, bound=record?.nativeBinding;
  if(!d||!bound||record.site!=='bookpeek'||record.route!=='bookpeek-native'||record.singleScope!=='bookpeek'||
     record.attempts!==1||record.state!=='calling'||!id(bound.conversationId)||!id(bound.sipCallId)||!id(bound.agentId)||
     record.conversationIds?.length!==1||record.conversationIds[0]!==bound.conversationId||
     d.conversation_id!==bound.conversationId||d.agent_id!==bound.agentId||
     !normalizePhoneBG(bound.target)||normalizePhoneBG(record.phone)!==normalizePhoneBG(bound.target))return false;
  if(payload.type==='call_initiation_failure'){
    const m=d.metadata;
    return m?.type==='sip'&&m.body?.call_sid===bound.sipCallId&&normalizePhoneBG(m.body.to_number)===normalizePhoneBG(bound.target);
  }
  if(payload.type!=='post_call_transcription')return false;
  if(!checkNativePost(bound,d))return false;
  const v=d.conversation_initiation_client_data?.dynamic_variables;
  return v.order_key===`order/bookpeek/${record.orderNo}`&&v.bookpeek_id===String(record.platformId);
}
function checkNativePost(bound,d){
  const p=d.metadata?.phone_call,v=d.conversation_initiation_client_data?.dynamic_variables;
  if(!p||p.type!=='sip'&&p.type!=='sip_trunk'||p.direction!=='outbound'||p.call_sid!==bound.sipCallId||
     normalizePhoneBG(p.external_number)!==normalizePhoneBG(bound.target)||p.phone_number_id!==bound.phoneNumberId||!v)return false;
  const expectedKeys=Object.keys(v).filter(k=>!k.startsWith('system__'));
  const vars=Object.fromEntries(expectedKeys.map(k=>[k,v[k]]));
  return hash(canonical(vars))===bound.variablesHash;
}
export function verifiedOwnerDirect(bound,payload){
  const d=payload?.data;
  if(!bound||payload?.type!=='post_call_transcription'||d?.conversation_id!==bound.conversationId||d.agent_id!==bound.agentId||!checkNativePost(bound,d))return false;
  const v=d.conversation_initiation_client_data.dynamic_variables;
  if(v.order_key!=='test'||v.test!=='yes'||v.private_voice_test!=='yes'||v.bookpeek_demo!=='yes')return false;
  const turns=d.transcript||[];
  const yes=turns.filter(t=>t.role==='user'&&/^(?:(?:да|точно така|правилно)[!. ,]*)+$/iu.test(String(t.message||'').trim())).length;
  return yes>=3&&turns.some(t=>t.role==='agent'&&/BookPeek/i.test(t.message||''))&&turns.some(t=>t.role==='agent'&&/Днес ще изпратим поръчката Ви/i.test(t.message||''));
}
