// Fixed rehearsals for the owner. Never accept a recipient, order or script.
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { BG_HOURS, inCallingHours, normalizePhoneBG } from "./format.mjs";
import { alreadyCalled } from "./feedback-callbacks.mjs";
import { feedbackVariables } from "./feedback.mjs";
import { eduConfirmation } from "./catalog.mjs";
import { FEEDBACK_SCRIPT } from "./scripts.generated.mjs";
import { ALEKSANDRA_VOICES, NIKOLAY_VOICE, PERSONAS, renamePersona } from "./persona.mjs";
import { privatePickupTest } from "./calls-push.mjs";
import { lineBusy, testLineKey } from "./line.mjs";
import { getSettings } from "./store.mjs";
import { carCheckSample } from "./carcheck-demo.mjs";
import { bookpeekDemoSample } from "./bookpeek-confirm.mjs";

const json = { type: "json" };
const permitTTL = 4 * 60_000;
const lineTTL = 5 * 60_000;
const busy = "Линията е заета. Изчакай и провери отново.";
const expired = "Прегледът е изтекъл, променен или използван. Отвори нов преглед.";
const invalid = "Избери сценарий и подходящ глас.";
const fail = (message, status = 409) => { throw Object.assign(new Error(message), { status }); };
const digest = value => createHash("sha256").update(JSON.stringify(value)).digest();
export const ownerPhone = value => {
  const clean = String(value || "").replace(/[\s().-]/g, "");
  return /^((0|00359|[+]?359)[2-9]\d{7,8}|(8[789]|9[89])\d{7})$/.test(clean) ? normalizePhoneBG(clean) : null;
};

function sample(scenario, voice, now) {
  if (scenario === "carcheck") return carCheckSample();
  if (scenario === "bookpeek") return bookpeekDemoSample();
  const variant = ALEKSANDRA_VOICES.find(v => v.key === voice);
  const persona = variant ? "aleksandra" : voice;
  const variables = scenario === "confirm" ? {
    shop_name: "Еду БЕЛ", customer_name: "госпожа Примерова",
    order_items: "три комплекта образователни карти по български език, литература и математика за седми клас",
    delivery_text: "до офис на Спиди „София Център“",
    order_total: "четиресет и девет евро и осемдесет цента",
    delivery_days: "един до два дни",
  } : feedbackVariables({
    label: "demo", name: "Мария Примерова", city: "София",
    deliveredAt: new Date(now.getTime() - 21 * 86400000).toISOString(),
    items: [{name:"Гел BeeVenom", q:3}],
  }, now, null, "gel3");
  if (scenario === "feedback") {
    variables.opening = variables.opening.replace(/Обажда се (?:Елена|Николай)/u, "Обажда се " + PERSONAS[persona]);
    delete variables.voice_id;
  }
  Object.assign(variables, {
    order_key: "test", order_number: "примерна поръчка", test: "yes", private_voice_test: "yes", persona,
  });
  if (variant) variables.voice_id = variant.id;
  if (persona === "nikolay") variables.voice_id = NIKOLAY_VOICE.id;
  const script = scenario === "confirm" ? "" : "feedback";
  const first = renamePersona((script ? FEEDBACK_SCRIPT : eduConfirmation).firstMessage, persona)
    .replace(/\{\{(\w+)\}\}/g, (_, key) => variables[key] || "");
  const description = scenario === "confirm"
    ? "EDU BEL · Три комплекта по български език, литература и математика за 7. клас, офис на Спиди, примерна сума 49,80 €."
    : "Покупка преди три седмици. При интерес след положителна оценка агентът предлага три гела за 15,90 € плюс доставка.";
  return { variables, script, first, description };
}

async function stopReason(deps, to, clock, claimed = false) {
  const { config, store } = deps;
  const check = () => {
    if (!to || to !== ownerPhone(config.testPhone)) return "Няма валиден тестов номер на собственика.";
    if (!config.ready || config.callRoute !== "zadarma") return "Тестовата линия през Zadarma не е настроена.";
    if (!inCallingHours(BG_HOURS, clock())) return "Обажданията са между 10:00 и 19:00 ч. българско време.";
    return "";
  };
  const block = check();
  if (block) return block;
  if (await lineBusy(store, clock(), claimed ? testLineKey : "")) return busy;
  const { blobs } = await store.list({ prefix:"order/" });
  for (let i=0; i<blobs.length; i+=10) {
    const orders = await Promise.all(blobs.slice(i,i+10).map(({key}) => store.get(key,json)));
    if (orders.some(order => order?.state === "calling")) return busy;
  }
  if ((await alreadyCalled(store, null, to))?.doNotCall) return "За този номер е отбелязан отказ от обаждания.";
  return check();
}

// Only called from the authenticated admin bridge. The one live preview per
// voice/scenario stores a digest, not a token, phone number or order data.
export async function deskDemo(deps, input, clock = () => new Date()) {
  const { action, scenario, voice, permit } = input || {};
  const dial = action === "voiceDial";
  if ((!dial && action !== "voicePreview") ||
      Object.keys(input).sort().join(",") !== (dial ? "action,permit,scenario,voice" : "action,scenario,voice") ||
      !["confirm","feedback","carcheck","bookpeek"].includes(scenario) ||
      !(["carcheck","bookpeek"].includes(scenario) ? ["alexandra"] :
        scenario === "confirm" ? ["elena","alexandra","monica","milena"] : ["elena","nikolay"]).includes(voice) ||
      (dial && (typeof permit !== "string" || !/^[a-f0-9]{64}$/.test(permit)))) fail(invalid, 400);

  const { store, config } = deps;
  const to = ownerPhone(config.testPhone);
  const { variables, script, first, description } = sample(scenario, voice, clock());
  if (!privatePickupTest(variables)) fail("Изолирането на тестовете не е налично.");
  const key = "desk-demo/v1/" + scenario + "/" + voice;
  const prior = await store.getWithMetadata(key, json);
  // Owner-only manual practice is independent of customer queue settings.
  // A change to either pause still invalidates an outstanding preview.
  const stops=async()=>[!!config.pausedByEnv,!!(await getSettings(store)).paused].join("/");
  const nativeOwner=scenario==="bookpeek"&&config.bookpeekNativeOwner===true;
  const policy=(await stops())+"/"+nativeOwner;
  if(nativeOwner&&(!config.bookpeekNativeReady||!deps.bookpeekOwnerDirect))fail("Няма потвърден SIP маршрут за пробата.");
  const bookpeekSafe=async()=>scenario!=="bookpeek"||(
    config.pausedByEnv===true&&(await getSettings(store)).paused===true&&
    ((await getSettings(store)).mode||config.mode)==="off"&&
    new Intl.DateTimeFormat("sv-SE",{timeZone:"Europe/Sofia"}).format(clock())==="2026-12-23");
  if(!await bookpeekSafe())fail("BookPeek тестът е само на 23.12 при обща пауза и изключени автоматични обаждания.");

  const bind = token => digest([token, scenario, voice, to, script, first, variables,policy,scenario === "confirm" ? eduConfirmation.prompt : scenario==="bookpeek" ? bookpeekDemoSample().response.conversation_config_override.agent.prompt.prompt : ""]);
  const fresh = () => prior?.data?.until > clock().getTime() && /^[a-f0-9]{64}$/.test(prior.data.digest || "") &&
    timingSafeEqual(bind(permit), Buffer.from(prior.data.digest, "hex"));
  if (dial && !fresh()) fail(expired);
  const reason = await stopReason(deps, to, clock);
  if (!dial) {
    const preview = { first, description:description+(nativeOwner?" · Директен SIP тест, без резервен маршрут.":""), phoneLast4: to?.slice(-4) || null, reason, canDial: !reason };
    if (reason) return preview;
    const token = randomBytes(32).toString("hex");
    const result = await store.setJSON(key, { digest: bind(token).toString("hex"), until: clock().getTime()+permitTTL },
      prior ? { onlyIfMatch:prior.etag } : { onlyIfNew:true });
    if (!result.modified) fail(expired);
    return { ...preview, permit: token };
  }
  if (reason) fail(reason);
  const line = await store.getWithMetadata(testLineKey,json);
  const now = clock().getTime();
  if (line?.data?.until > now || !(await store.setJSON(testLineKey, { until:now+lineTTL },
      line ? { onlyIfMatch:line.etag } : { onlyIfNew:true })).modified) fail(busy);
  const stopped = await stopReason(deps, to, clock, true);
  if (stopped) fail(stopped);
  if (policy!==(await stops())+"/"+nativeOwner || !await bookpeekSafe() || !fresh() || !(await store.setJSON(key, { used:true }, { onlyIfMatch:prior.etag })).modified) fail(expired);
  // Never retry after an indeterminate response or release the shared line early.
  try {
    if(nativeOwner){
      const mark={state:"reserved",at:clock().toISOString(),until:clock().getTime()+15*60_000};
      const old=await store.getWithMetadata("bookpeek-native-owner",json);
      if(old?.data?.until>clock().getTime())fail(busy);
      const claim=await store.setJSON("bookpeek-native-owner",mark,old?{onlyIfMatch:old.etag}:{onlyIfNew:true});
      if(!claim.modified)fail(busy);
      const result=await deps.bookpeekOwnerDirect({to});
      if(result?.route!=="bookpeek-native"||!result.conversationId||!result.sipCallId)fail("Непотвърдена SIP заявка.");
      if(!(await store.setJSON("bookpeek-native-owner",{...mark,state:"accepted",binding:result},{onlyIfMatch:claim.etag})).modified)fail("Непотвърдена SIP заявка.");
      return {started:true};
    }
    if(scenario==="bookpeek"){
      const startedAt=clock().getTime();
      await store.setJSON("bookpeek-private-test",{startedAt,until:startedAt+15*60_000,state:"ready",
        recipientHash:createHash("sha256").update(to.replace(/\D/g,"")).digest("hex"),
        settingsMode:(await getSettings(store)).mode||"", verifiedMode:"off"});
    }
    const result = await deps.call({ to, variables, script });
    if (result?.route === "zadarma") return { started:true };
  } catch { /* No provider details or phone numbers in user-visible errors. */ }
  fail("Няма потвърждение от линията. Изчакай обаждане. Няма да набирам повторно.");
}
