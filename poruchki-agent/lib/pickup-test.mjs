// One order, one registered test destination. Never enqueue, report an order
// result or retry. A timeout after handing the call off counts as a dial.
import { createHash, timingSafeEqual } from "node:crypto";
import { sofiaDay } from "./coach.mjs";
import { pickupScriptFor } from "./callback.mjs";
import { pickupVariables } from "./pickup-calls.mjs";
import { BG_HOURS, inCallingHours, normalizePhoneBG } from "./format.mjs";
import { alreadyCalled } from "./feedback-callbacks.mjs";
import { getSettings } from "./store.mjs";
import { lineBusy, testLineKey } from "./line.mjs";

const ttl = 5 * 60_000;
const json = {type:"json"};
const failed = reason => ({ok:false,reason});
const unavailable = "Не успях да потвърдя данните на пратката. Обнови списъка и провери отново.";
const busy = "Телефонната линия е заета. Изчакай и провери отново.";
const used = "Вече е заявен тест за този престой. Няма да набирам повторно.";
const hash = value => createHash("sha256").update(JSON.stringify(value)).digest("hex");
const phone = raw => {
  const clean = String(raw || "").replace(/[\s().-]/g,"");
  return /^((0|00359|[+]?359)[2-9]\d{7,8}|(8[789]|9[89])\d{7})$/.test(clean) ? normalizePhoneBG(clean) : null;
};
function render(template,variables) {
  if (!template) throw Error("No matching script");
  const text = template.replace(/\{\{(\w+)\}\}/g,(_,name)=>variables[name]||"");
  if (/[\r\n{}<>]/u.test(text) || text.length>400) throw Error("Unexpected text");
  return text;
}

async function stopReason(deps,o,to,now,practice,claimed=false) {
  const {config,store}=deps;
  if (!to || to!==phone(config.testPhone)) return "Няма валиден тестов номер на собственика.";
  if (to===phone(o.phone)) return "Тестовият номер съвпада с този на получателя. Обаждането е блокирано.";
  if (!config.ready || config.callRoute!=="zadarma") return "Линията за тест с Елена през Zadarma не е настроена.";
  // Only an authenticated, manual, fictional exercise to TEST_PHONE is
  // separate from the two customer stops. Keep live-order tests paused.
  if (!practice && (config.pausedByEnv || (await getSettings(store)).paused)) return "Обажданията по реални поръчки са на пауза.";
  if (!inCallingHours(BG_HOURS,now)) return "Тестовите обаждания са от 10:00 до 19:00 ч. българско време.";
  const marks = await Promise.all([
    alreadyCalled(store,null,to),
    ...(o.phone ? [alreadyCalled(store,o.orderNo,o.phone),store.get("feedback/fb-"+o.orderNo,json)] : []),
  ]);
  if (marks.some(m=>m?.doNotCall)) return "Има отбелязан отказ от обаждания.";
  if (await lineBusy(store,now,claimed ? testLineKey : "")) return busy;
  for (const {key} of (await store.list({prefix:"order/"})).blobs) {
    if ((await store.get(key,json))?.state==="calling") return busy;
  }
  return "";
}

export async function runPickupTest(deps,input,clock=()=>new Date(),telegramOrder=null) {
  const {action,id,since,day=5,attempt,trackingNo}=input;
  const {platform,config,store}=deps;
  const demo=action==="demoPreview" || action==="demoDial";
  if (![5,6,7].includes(day)) return failed(unavailable);
  let o;
  if (demo) {
    // A fixed practice conversation. No live order, customer, tracking ID or
    // order API access. The only possible destination is the configured phone.
    o={shop:"Еду БЕЛ",name:"Мария Примерова",officeDay:day,office:"София Център",courier:"speedy",
       total:24.90,currency:"EUR",items:[{name:"комплект карти по БЕЛ",qty:1}]};
  } else {
    if (!platform?.enabled || ![1,2].includes(attempt)) return failed(unavailable);
    const check=await platform.pickupEligible(id,since,day,attempt);
    o=check?.order;
    if (check?.eligible!==true || !o || o.id!==id || !o.orderNo || o.since!==since ||
        o.officeDay!==day || !trackingNo || o.trackingNo!==trackingNo || !["speedy","econt"].includes(o.courier) ||
        !phone(o.phone) || !String(o.name||"").trim() || (telegramOrder && (telegramOrder.orderNo!==o.orderNo ||
          telegramOrder.courier!==o.courier || phone(telegramOrder.phone)!==phone(o.phone)))) return failed(unavailable);
  }
  const variables=pickupVariables(o,{test:true});
  if (!telegramOrder) variables.private_pickup_test="yes";
  if (demo) {
    variables.order_number="учебна поръчка";
    variables.tracking_text="това е учебен пример без товарителница";
  }
  if (!variables.customer_name || Object.values(variables).some(v=>/[\r\n{}<>]/u.test(String(v)))) return failed(unavailable);
  const script=pickupScriptFor(variables);
  const first=render(script.firstMessage,variables);
  const reminder=render(script.followUp || script.prompt.match(/Чак тогава кажи „([^“]+)“/u)?.[1],variables);
  const to=phone(config.testPhone);
  // No contact, address, phone, prompt or raw order identifier in these locks.
  const key=demo ? "pickup-test/v1/demo/"+sofiaDay(clock()) : "pickup-test/v1/stays/"+hash([id,since]);
  const practice=demo && !telegramOrder && !o.id && !o.phone && !o.orderNo &&
    variables.test==="yes" && variables.order_key==="test" && variables.private_pickup_test==="yes" &&
    variables.persona==="elena" && variables.campaign==="pickup";
  const stops=async()=>[!!config.pausedByEnv,!!(await getSettings(store)).paused].join("/");
  const policy=await stops();
  const digest=hash([id,since,day,attempt,trackingNo,phone(o.phone),to,variables,first,reminder,policy]);
  const prior=await store.getWithMetadata(key,json);
  const reason=prior?.data?.dialed ? (demo?"Вече е заявен учебен тест днес. Следващият е възможен утре.":used)
    : await stopReason(deps,o,to,clock(),practice);
  if (action==="preview" || action==="demoPreview") {
    if (!reason) {
      const result=await store.setJSON(key,{digest,until:clock().getTime()+ttl},prior?{onlyIfMatch:prior.etag}:{onlyIfNew:true});
      if (!result.modified) return failed("Прегледът се промени. Обнови го.");
    }
    return {ok:true,first,reminder,...(script.followUp?{followUp:"cards"}:{}),phoneLast4:to?.slice(-4)||null,canDial:!reason,reason};
  }
  if (!["dial","demoDial"].includes(action) || reason) return failed(reason||unavailable);
  const now=clock().getTime();
  if (!telegramOrder && (prior?.data?.digest!==digest || !(prior.data.until>now)))
    return failed("Данните са променени или прегледът е изтекъл. Прегледай отново теста.");
  const line=await store.getWithMetadata(testLineKey,json);
  if (line?.data?.until>now || !(await store.setJSON(testLineKey,{until:now+ttl},line?{onlyIfMatch:line.etag}:{onlyIfNew:true})).modified)
    return failed(busy);
  const stopped=await stopReason(deps,o,to,clock(),practice,true);
  if (stopped) return failed(stopped);
  if (policy!==await stops()) return failed("Режимът се промени. Прегледай теста отново.");
  const claim=await store.setJSON(key,{dialed:true},prior?{onlyIfMatch:prior.etag}:{onlyIfNew:true});
  if (!claim.modified) return failed("Тестът е променен или вече е заявен.");
  try {
    await deps.call({to,variables,script:"pickup"});
    return {ok:true,started:true};
  } catch {
    return failed("Няма потвърждение от телефонната линия. Няма да набирам повторно.");
  }
}

const send=(data,status=200)=>Response.json(data,{status,headers:{"cache-control":"private, no-store"}});
const keys="action,attempt,day,id,since,trackingNo";
export async function pickupTestRequest(req,{env,realDeps,clock}) {
  const secret=env("PLATFORM_TOKEN")||"";
  const expected=Buffer.from("Bearer "+secret),actual=Buffer.from(req.headers.get("authorization")||"");
  if (secret.length<32 || expected.length!==actual.length || !timingSafeEqual(expected,actual))
    return send(failed("Няма достъп."),403);
  if (req.method!=="POST") return send(failed("Неподдържана заявка."),405);
  const invalid=()=>send(failed("Избери пратка на ден 5, 6 или 7."),400);
  if (!/^application\/json(?:;|$)/i.test(req.headers.get("content-type")||"") || Number(req.headers.get("content-length"))>1024) return invalid();
  const raw=await req.text().catch(()=>"");
  if (raw.length>1024) return invalid();
  let b;
  try { b=JSON.parse(raw); } catch { return invalid(); }
  if (b?.action==="demoPreview" || b?.action==="demoDial") {
    if (Object.keys(b).some(k=>k!=="day" && k!=="action") || (b.day!==undefined && ![5,6,7].includes(b.day))) return invalid();
  } else if (!b || Object.keys(b).sort().join(",")!==keys || !["preview","dial"].includes(b.action) ||
    !Number.isSafeInteger(b.id) || b.id<=0 || ![5,6,7].includes(b.day) || ![1,2].includes(b.attempt) ||
    typeof b.since!=="string" || !/^\d{6,12}$/.test(b.since) ||
    typeof b.trackingNo!=="string" || !/^\d{6,24}$/.test(b.trackingNo)) return invalid();
  try {
    const result=await runPickupTest(realDeps(),b,clock);
    return send(result,result.ok ? 200 : 409);
  } catch {
    return send(failed(unavailable),503);
  }
}
