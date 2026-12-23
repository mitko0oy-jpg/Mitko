// Calls through the Zadarma callback (CALL_ROUTE=zadarma).
//
// 1. startCallbackCall(): saves what the agent needs to know (the order's
//    dynamic variables) under pending/<phone> and asks Zadarma to ring the customer.
// 2. When the customer answers, Zadarma connects them to the configured number,
//    which forwards to ElevenLabs. Before the agent speaks, ElevenLabs asks
//    our initiation webhook who is calling (caller_id).
// 3. initiationData(): finds the pending call by that number and returns the
//    order's variables plus the order-confirmation agent's script and first
//    sentence. A caller with no pending call gets the normal incoming line:
//    Стела with the zdravets.eu catalogue (agent/inbound-zdravets*), filled in per call.
import {sofiaNow} from "./format.mjs";
import {createHash} from "node:crypto";
import {bookpeekConfirmation,bookpeekDemo} from "./bookpeek-confirm.mjs";
import { carCheckRehearsal } from "./carcheck-demo.mjs";
import { carCheckConfirmation } from "./carcheck-confirm.mjs";
import { eduSingleConfirmation } from "./edubel-single.mjs";
import {catalog,shortZ,eduGuide,inboundEdu,eduConfirmation,education} from "./catalog.mjs";
import {readNight,rulesFor} from "./night-state.mjs";
import { requestCallback } from "./zadarma.mjs";
import { pickPersona, renamePersona, personaNote, PERSONAS } from "./persona.mjs";
import { lessonsSection } from "./coach.mjs";
import { FEEDBACK_SCRIPT, INBOUND_SCRIPT, PICKUP_SCRIPT, ORDER_SITUATIONS } from "./scripts.generated.mjs";
import { fbRulesSection } from "./sales-coach.mjs";
import { renderPriceList } from "./inbound.mjs";
import inboundPriceList from "../agent/pricelist-zdravets.json" with { type: "json" };

// Scripts that live in git (scripts/build-scripts.mjs) instead of an ElevenLabs agent.
const BUNDLED = { feedback: FEEDBACK_SCRIPT };
export function pickupScriptFor(vars) {
  return vars?.pickup_goods==="edu_cards" && vars.shop_name==="Еду БЕЛ"
    ? PICKUP_SCRIPT.cards : PICKUP_SCRIPT;
}

// A callback that has not reached the agent in this time is no longer ours.
export const PENDING_TTL_MIN = 15;
// Not answered: Zadarma rings the customer for about half a minute. If the
// agent has not been connected this long after the call started, the customer
// did not answer (or was busy).
export const NO_ANSWER_MIN = 5;

/** "+359 888 123 456" / "0888123456" → "359888123456"; null if it is not a phone. */
export function phoneDigits(raw) {
  let d = String(raw ?? "").replace(/\D/g, "");
  if (d.startsWith("00")) d = d.slice(2);
  if (d.startsWith("0")) d = "359" + d.slice(1);
  if (/^[89]\d{8}$/.test(d)) d = "359" + d; // Bulgarian mobile without the leading 0
  return d.length >= 8 ? d : null;
}

const pendingKey = (digits) => `pending/${digits}`;
const restrictedKey=digits=>`restricted-callback/${digits}`;
const restricted=p=>["carcheck-confirm","edubel-confirm","bookpeek-notify","bookpeek-demo"].includes(p?.script);
const hash=v=>createHash("sha256").update(JSON.stringify(v)).digest("hex");
// If a restricted callback cannot be positively bound, don't fall through to a
// different store's greeting, expose order details, or invoke the inbound tools.
export const neutralCallback=(diagnostic="restricted-neutral")=>({response:{type:"conversation_initiation_client_data",dynamic_variables:{},
  conversation_config_override:{agent:{first_message:"Извинете, в момента има технически проблем с връзката. Приятен ден!",language:"bg",
    prompt:{prompt:"Технически проблем с връзката. Не споменавай магазин, клиент или поръчка. Не разкривай данни, не използвай никакви инструменти, не задавай въпроси и приключи учтиво."}}}},orderKey:null,diagnostic});


/** Every dynamic variable value must be a string (or number/boolean) for ElevenLabs. */
function cleanVariables(vars) {
  return Object.fromEntries(
    Object.entries(vars || {})
      .filter(([, v]) => v !== undefined && v !== null)
      .map(([k, v]) => [k, typeof v === "number" || typeof v === "boolean" ? v : String(v)]),
  );
}

/**
 * Start a call through Zadarma.
 * @returns {Promise<{conversationId: null, route: "zadarma"}>}
 */
export async function startCallbackCall({ store, zadarma, to, variables, agentId = "", script = "", now = new Date(), beforeDial, fetchImpl }) {
  const digits = phoneDigits(to);
  if (!digits) {
    const err = new Error(`invalid phone number: ${to}`);
    err.status = 400;
    throw err;
  }
  // agentId: whose script the agent follows on this call (empty = the order-confirmation agent);
  // script: a script bundled in the code instead ("feedback").
  const p={variables:cleanVariables(variables),agentId,script,at:now.toISOString()};
  if(restricted(p)){
    // Preserve a tombstone so late or duplicate callbacks do not get Стела.
    await store.setJSON(restrictedKey(digits),{at:now.toISOString()});
    const old=await store.getWithMetadata(pendingKey(digits),{type:"json"});
    if(old?.data&&now-new Date(old.data.at)<PENDING_TTL_MIN*60_000)
      throw Object.assign(new Error("Обаждане вече се свързва."),{status:409});
    if(!(await store.setJSON(pendingKey(digits),p,old?{onlyIfMatch:old.etag}:{onlyIfNew:true})).modified)
      throw Object.assign(new Error("Обаждане вече се свързва."),{status:409});
  }else await store.setJSON(pendingKey(digits),p);
  try{beforeDial?.()}catch(err){await store.delete(pendingKey(digits));throw err}
  await requestCallback({ ...zadarma, to: digits, fetchImpl });
  return { conversationId: null, route: "zadarma" };
}

/**
 * Answer ElevenLabs' conversation initiation webhook.
 * @param {object} args
 * @param {object} args.store   Blobs store
 * @param {object} args.body    { caller_id, called_number, agent_id, call_sid, conversation_id }
 * @param {(agentId?: string) => Promise<{prompt: string, firstMessage: string, language?: string}|null>} args.outboundScript
 *        an agent's script (read from ElevenLabs, cached); no id = the order-confirmation agent
 * @param {{text: string}[]} [args.lessons] rules Mitko approved from the call reviews (lib/coach.mjs)
 * @param {{text: string}[]} [args.feedbackRules] rules Mitko approved after feedback calls (lib/sales-coach.mjs)
 * @param {string} [args.aleksandraVoiceId] when set, half of the calls are made by Александра (lib/persona.mjs)
 * @returns {Promise<{response: object, orderKey: string|null}>}
 */
/** The incoming line's script for a real incoming call (null = the agent's own script in ElevenLabs). */
export function incomingOverride(script = INBOUND_SCRIPT, priceList = inboundPriceList, now = new Date()) {
  if (!script?.prompt) return null;
  return {
    agent: {
      prompt: { prompt: script.prompt.replace("[[PRICE_LIST]]", priceList?renderPriceList(priceList, now):"Каталогът не е проверен. Не приемай нови поръчки и не давай оферти, насочи към колега.") },
      ...(script.firstMessage ? { first_message: script.firstMessage } : {}),
      ...(script.language ? { language: script.language } : {}),
    },
  };
}

export async function initiationData({ store, body, outboundScript, ownNumber = "", lessons = [], feedbackRules = [], aleksandraVoiceId = "", inboundScript = INBOUND_SCRIPT, now = new Date() }) {
  const [night,z,e]=await Promise.all([readNight(store).catch(()=>({})),catalog(store,"z").catch(()=>null),catalog(store,"e").catch(()=>null)]);
  const override = incomingOverride(inboundScript, z, now);
  if(override && inboundScript===INBOUND_SCRIPT)override.agent.prompt.prompt+=inboundEdu(e,now)+rulesFor(night,"inbound");
  const inbound = {
    response: { type: "conversation_initiation_client_data", dynamic_variables: {}, ...(override ? { conversation_config_override: override } : {}) },
    orderKey: null,
  };
  const digits = phoneDigits(body?.caller_id);
  let key = digits ? pendingKey(digits) : null;
  let pending = key ? await store.get(key, { type: "json" }) : null;
  let exact=!!pending;
  const at=digits?await store.get(restrictedKey(digits),{type:"json"}):null;
  if(!pending&&at&&now-new Date(at.at)<30*60_000)return neutralCallback();
  // Zadarma connects the callback with its own number, not the customer's: our
  // number, none, or a foreign line (seen: +44 20 4577 5777). Bulgarian
  // customers call from 359… numbers, so anything else right after a callback
  // is the callback: take the one started in the last 3 minutes (at most one at a time).
  const lineSide = !digits || digits === phoneDigits(ownNumber) || !digits.startsWith("359");
  if (!pending && lineSide) {
    let newest = null;
    const active=[];
    for (const { key: k } of (await store.list({ prefix: "pending/" })).blobs) {
      const p = await store.get(k, { type: "json" });
      const age=p?now-new Date(p.at):Infinity;
      if(p&&Number.isFinite(age)&&age>=0&&age<PENDING_TTL_MIN*60_000)active.push({k,p});
      if (p && Number.isFinite(age)&&age>=0&&age<3*60_000 && (!newest || p.at > newest.p.at)) newest = { k, p };
    }
    const test=await store.get("bookpeek-private-test",{type:"json"});
    // Only the fixed synthetic owner rehearsal may bind to a unique recent bridge.
    // No customer order can use this fallback.
    if(active.length===1&&active[0].p.script==="bookpeek-demo")
      return bindRestricted({store,key:active[0].k,pending:active[0].p,body,now,digits,exact:false,lineSide,demoBridge:true});
    if(active.some(({p})=>restricted(p)))return neutralCallback("restricted-ambiguous-bridge");
    if(test?.until>+now)return neutralCallback("bookpeek-demo-bridge-already-used-or-missing");
    if (newest) ({ k: key, p: pending } = newest);
  }
  if(restricted(pending))return bindRestricted({store,key,pending,body,now,digits,exact,lineSide});
  if (!pending || now - new Date(pending.at) > PENDING_TTL_MIN * 60_000) return inbound;

  // One callback = one conversation: a second call from the same number is a real incoming call.
  await store.delete(key);
  if (pending.script === "carcheck-demo") return carCheckRehearsal(pending) ?? inbound;
  const orderKey = pending.variables?.order_key || null;
  const edu=education(pending.variables||{});
  const confirmEdu=edu&&!pending.script&&!pending.agentId;
  const single=pending.script==="feedback"&&pending.variables?.desk_offer==="gel3";
  const bundled = pending.script==="pickup" ? pickupScriptFor(pending.variables) :
    confirmEdu?eduConfirmation:BUNDLED[pending.script] || null;
  let script = bundled
    ? { prompt: bundled.prompt, firstMessage: bundled.firstMessage, language: bundled.language }
    : await outboundScript(pending.agentId || undefined).catch((err) => {
        console.error("outbound script unavailable", err.message);
        return null;
      });
  // An order-confirmation call (the ElevenLabs order agent): its script plus the hard situations from git.
  if (!bundled && !pending.agentId && script?.prompt) script = { ...script, prompt: `${script.prompt}\n\n${ORDER_SITUATIONS}` };
  if (pending.script==="pickup" && script?.prompt && sofiaNow(now).hour>=18) {
    // Resolve at answer time, including calls queued before 18:00 in Sofia.
    script.prompt=script.prompt.replace("Извинете за безпокойството. Приятен ден!", "Извинете за безпокойството. Лека вечер!");
  }
  if(script?.prompt&&!pending.agentId){
    const productInfo=edu?eduGuide(e,now):shortZ(z);
    const task=confirmEdu?"confirm":pending.script||"confirm";
    script={...script,prompt:script.prompt+"\n# Справка само при въпрос. Не променяй целта на разговора.\n"+productInfo+
      (task==="pickup"?"\nСамо за невзета пратка. Не предлагай нова покупка.":task==="feedback"?"\nИзползвай само личната оферта от данните за обратна връзка. Не комбинирай с офертите от сайта.":"\nСумата и подаръците от вече направената поръчка са водещи. Не добавяй нищо от каталога.")};
  }
  if(single)script={...script,prompt:"# Само обратна връзка за гела и една възможна оферта\nТи си Елена, дигитален асистент на магазина beevenombg.eu. Вече се представи. Изчакай отговора. Говори на български, на „Вие“, кратко и естествено. Не се представяй за човек. Не оставяй гласови съобщения.\nАко отговори друг човек, не разкривай данни и приключи. Ако не е удобно, благодари и приключи. При отказ от бъдещи обаждания отбележи do_not_call и приключи.\nАко говориш с клиента и му е удобно, попитай „Как Ви се стори гелът?“. Изслушай отговора, без да подсказваш. Не повтаряй въпрос, на който клиентът е отговорил.\nАко не го е ползвал, има достатъчно, колебае се, недоволен е, бърза или не дава ясно положителен отговор, не споменавай цена или оферта. При оплакване изслушай и предай на колега. При нежелана реакция отбележи side_effect. Не давай медицински съвети, обещания или оценки. Приключи учтиво.\nСамо ако клиентът е използвал гела и изрично казва, че е доволен, попитай „Искате ли да Ви кажа каква цена можем да Ви предложим за повторна поръчка?“. Изчакай ясно съгласие. Без съгласие приключи.\nПри съгласие кажи веднъж „Можем да Ви предложим {{main_offer}}. Всяка тубичка е по двайсет грама. Доставката се заплаща отделно.“ Изчакай. Това е единствената оферта. Няма подарък, добавки или други предложения. Не настоявай. При отказ благодари и приключи.\nПри въпрос за размера отговори точно „Това е гелът за стави BeeVenom. Всяка тубичка е по двайсет грама, общо шейсет грама за трите.“ Не приравнявай грамове и милилитри. Не твърди, че има друга разфасовка. Изчакай отговора. При неизяснен въпрос не преминавай към поръчка, отбележи нужда от колега. Съгласие да чуе цената или да бъде потърсен от колега не е заявка за покупка.\nЕдва ако иска да поръча, попитай „До кой град и до кой офис или адрес искате да получите пратката?“. Изчакай клиентът сам да посочи мястото. За офис или автомат уточни куриер, град, точно име или номер и дали е автомат. Ако иска същия автомат, поискай да го назове и повтори избора, без да го заменяш с офис. За автомат използвай цената и общата сума за доставка до офис. За адрес уточни град, улица, номер или блок, вход, етаж и апартамент, ако има. Повтори точните данни на глас и изчакай изрично потвърждение. При корекция повтори отново. Само „на стария адрес“ не е достатъчно. При неяснота запиши нужда от колега и не приемай поръчка. Не разкривай предишния адрес на друг човек. Не използвай submit_order или други инструменти за въвеждане на поръчката, тя се обработва след разговора. Доставката е {{delivery_fee}}. Повтори количеството, мястото, плащането при получаване и точната обща сума за избраната доставка от {{sums_text}}. Не смятай сам. Попитай „Потвърждавате ли поръчката?“. Единствено при ясно потвърждение след сумата запиши reorder_pack 3, extras none и reorder. При неяснота предай на колега. Не искай данни за банкова карта, ЕГН или пароли. Приключи с благодарност."};
  // ElevenLabs refuses to start if a {{variable}} in the script has no value.
  const variables = { ...(pending.variables || {}) };
  // Which voice makes this call (an order keeps its voice on retries); it comes back with the result.
  // A test call may ask for a specific voice (voice_id); otherwise Александра's chosen voice.
  const voiceId = variables.voice_id || aleksandraVoiceId;
  const persona =
    variables.persona === "nikolay" && variables.voice_id
      ? "nikolay"
      : variables.persona === "aleksandra" && voiceId
        ? "aleksandra"
        : variables.persona === "elena"
          ? "elena"
          : pickPersona(orderKey || key, { aleksandraVoiceId });
  variables.persona = persona;
  if (persona === "aleksandra") variables.voice_id = voiceId;
  // A feedback call queued before the first sentence became a variable: the usual opening.
  if (variables.campaign === "feedback" && !variables.opening) {
    variables.opening = `Обажда се ${PERSONAS[persona] || "Елена"} – дигиталният асистент на магазина за продукти с пчелна отрова. Звъня Ви за обратна връзка – доволни ли бяхте от гела с пчелна отрова за ставите?`;
  }
  if (variables.campaign === "feedback" && !variables.callback_note) variables.callback_note = "няма";
  for (const [, name] of `${script?.prompt || ""} ${script?.firstMessage || ""}`.matchAll(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g)) {
    if (!name.startsWith("system__") && !(name in variables)) variables[name] = "";
  }
  const response = { type: "conversation_initiation_client_data", dynamic_variables: variables };
  if (script?.prompt) {
    response.conversation_config_override = {
      agent: {
        // Learned rules are about confirming orders: not added to another agent's script.
        // Each script gets the rules learned for it: order rules, or the feedback rules Mitko approved.
        prompt: { prompt: renamePersona(script.prompt, persona) + personaNote(persona) + (single ? "" : pending.script === "feedback" ? fbRulesSection(feedbackRules) : bundled || pending.agentId ? "" : lessonsSection(lessons)) + (single || pending.agentId ? "" : rulesFor(night,pending.script || "confirm")) },
        ...(script.firstMessage ? { first_message: renamePersona(script.firstMessage, persona) } : {}),
        ...(script.language ? { language: script.language } : {}),
      },
    };
  }
  if (persona !== "elena" && variables.voice_id) {
    response.conversation_config_override = { ...(response.conversation_config_override || {}), tts: { voice_id: variables.voice_id } };
  }
  return recordAnswer(store, orderKey, body, now, response);
}

const stable=value=>value&&typeof value==="object"
  ? Array.isArray(value)?value.map(stable):Object.fromEntries(Object.keys(value).sort().map(k=>[k,stable(value[k])]))
  : value;
const canonical=value=>JSON.stringify(stable(value));
const digestText=text=>createHash("sha256").update(String(text)).digest("hex");

async function bindRestricted({store,key,pending,body,now,digits,exact,lineSide,demoBridge=false}){
  const age=now-new Date(pending.at);
  if(pending.consumed||!Number.isFinite(age)||age<0||age>PENDING_TTL_MIN*60_000||
     !body?.conversation_id||typeof body.conversation_id!=="string")return neutralCallback("restricted-invalid-age-or-conversation");
  if(pending.script==="bookpeek-demo"){
    const demo=bookpeekDemo(pending);
    if(!demo)return neutralCallback("bookpeek-demo-invalid-fixed-sample");
    const direct=exact&&key===pendingKey(digits);
    const bridge=demoBridge&&!exact&&lineSide;
    if(!direct&&!bridge)return neutralCallback("bookpeek-demo-no-match");
    const ownerDigits=String(key).match(/^pending\/(359\d{8,9})$/)?.[1];
    const [current,marker,settings]=await Promise.all([
      store.getWithMetadata(key,{type:"json"}),
      store.getWithMetadata("bookpeek-private-test",{type:"json"}),
      store.get("meta/settings",{type:"json"})]);
    const m=marker?.data;
    if(!ownerDigits||!m||m.state!=="ready"||m.recipientHash!==digestText(ownerDigits)||
       !Number.isFinite(m.startedAt)||!Number.isFinite(m.until)||m.startedAt>+now||m.until<=+now||
       age>5*60_000||+now-m.startedAt>5*60_000||
       +new Date(pending.at)<m.startedAt||+new Date(pending.at)-m.startedAt>60000||
       settings?.paused!==true||m.verifiedMode!=="off"||(settings.mode||"")!==m.settingsMode)
      return neutralCallback("bookpeek-demo-owner-marker-or-pause");
    if(!current||canonical(current.data)!==canonical(pending))
      return neutralCallback("bookpeek-demo-pending-changed");
    if(!(await store.setJSON(key,{...pending,consumed:true},{onlyIfMatch:current.etag})).modified)
      return neutralCallback("bookpeek-demo-already-consumed");
    if(!(await store.setJSON("bookpeek-private-test",{...m,state:"connected",conversationHash:digestText(body.conversation_id)},
      {onlyIfMatch:marker.etag})).modified)return neutralCallback("bookpeek-demo-marker-changed");
    await store.setJSON(restrictedKey(ownerDigits),{at:now.toISOString()});
    await store.delete(key);
    return {...demo,diagnostic:bridge?"bookpeek-demo-bridge-bound":"bookpeek-demo-exact-bound"};
  }
  // Real orders never rely on the caller-ID fallback, including BookPeek.
  if(!exact||lineSide)return neutralCallback("restricted-real-order-exact-required");
  const v=pending.variables||{},orderKey=v.order_key;
  const edu=pending.script==="edubel-confirm",book=pending.script==="bookpeek-notify";
  const intended=book?bookpeekConfirmation(pending):edu?eduSingleConfirmation(pending):carCheckConfirmation(pending);
  if(!intended)return neutralCallback();
  const id=book?Number(v.bookpeek_id):edu?Number(v.edu_id):193834;
  const row=await store.getWithMetadata(orderKey,{type:"json"});
  const call=row?.data;
  if(!call?.singleConfirmation||call.state!=="calling"||call.attempts!==1||call.answeredAt||
     call.platformId!==id||phoneDigits(call.phone)!==digits||edu&&call.singleScope!=="edubel"||
     book&&(call.singleScope!=="bookpeek"||call.site!=="bookpeek"||
      call.bookpeekVariablesHash!==hash(v)))return neutralCallback();
  // Callback claims the exact record atomically before revealing any data.
  // Concurrent/late terminal results cannot attach another conversation.
  const currentPending=await store.getWithMetadata(key,{type:"json"});
  if(!currentPending||hash(currentPending.data)!==hash(pending))return neutralCallback();
  const answered={...call,answeredAt:now.toISOString(),conversationIds:[body.conversation_id],
    history:[...(call.history||[]),{at:now.toISOString(),event:"answered",conversationId:body.conversation_id}]};
  if(!(await store.setJSON(orderKey,answered,{onlyIfMatch:row.etag})).modified)return neutralCallback();
  await store.setJSON(restrictedKey(digits),{at:now.toISOString()});
  await store.setJSON("conv/"+body.conversation_id,{key:orderKey});
  await store.delete(key);
  return {response:intended.response,orderKey};
}

async function recordAnswer(store, orderKey, body, now, response) {
  // Remember the conversation and that the customer answered.
  if (orderKey && orderKey !== "test") {
    const conversationId = body?.conversation_id || null;
    if (conversationId) await store.setJSON(`conv/${conversationId}`, { key: orderKey });
    // The call loop may write the same record a moment earlier: retry on a lost race.
    for (let i = 0; i < 3; i++) {
      const entry = await store.getWithMetadata(orderKey, { type: "json" });
      if (!entry?.data) break;
      const rec = entry.data;
      const { modified } = await store.setJSON(
        orderKey,
        {
          ...rec,
          answeredAt: now.toISOString(),
          conversationIds: conversationId ? [...(rec.conversationIds || []).filter((c) => c !== conversationId), conversationId] : rec.conversationIds,
          history: [...(rec.history || []), { at: now.toISOString(), event: "answered", conversationId }],
        },
        { onlyIfMatch: entry.etag },
      );
      if (modified) break;
    }
  }
  return { response, orderKey };
}

/**
 * An agent's script (default: the order-confirmation agent), read from
 * ElevenLabs and cached for 10 minutes, so edits made in the ElevenLabs
 * dashboard apply to callbacks too.
 */
export function outboundScriptLoader({ apiKey, agentId: defaultAgentId, store, fetchImpl = fetch, ttlMin = 10 }) {
  const memo = new Map();
  const fresh = (c) => c && Date.now() - c.fetchedAt < ttlMin * 60_000;
  return async (wanted) => {
    const agentId = wanted || defaultAgentId;
    if (!agentId) return null;
    if (fresh(memo.get(agentId))) return memo.get(agentId);
    const cacheKey = `meta/script/${agentId}`;
    const cached = await store.get(cacheKey, { type: "json" }).catch(() => null);
    if (fresh(cached)) {
      memo.set(agentId, cached);
      return cached;
    }
    if (!apiKey) return cached || null;
    try {
      const res = await fetchImpl(`https://api.elevenlabs.io/v1/convai/agents/${agentId}`, { headers: { "xi-api-key": apiKey } });
      if (!res.ok) throw new Error(`ElevenLabs agent ${agentId}: ${res.status}`);
      const a = (await res.json())?.conversation_config?.agent || {};
      const script = { agentId, prompt: a.prompt?.prompt || "", firstMessage: a.first_message || "", language: a.language || "", fetchedAt: Date.now() };
      memo.set(agentId, script);
      await store.setJSON(cacheKey, script);
      return script;
    } catch (err) {
      // Better an older script than none.
      if (cached?.prompt) return cached;
      throw err;
    }
  };
}
