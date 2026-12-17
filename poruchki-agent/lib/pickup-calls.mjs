// „Невзета пратка“ (idea from RevOrder's call center): Елена calls the customers whose parcel still waits at the
// courier's office after OrderDesk's two SMS reminders (day 4 and day 6), before the courier sends it back.
//   /nevzeti_start [ден] – switched on: every half hour in the calling hours the list comes from OrderDesk
//                          (parcels from day 6 – or the given day – not called yet for this stay) and Елена calls
//                          them one by one, like the feedback calls (never two calls at once).
//   /nevzeti_stop, /nevzeti (the list now and the queue), /nevzeti_test <id> – the call to Mitko's test phone.
// What the customer said goes to OrderDesk (the order's history; a „Провери“ note when someone must act, e.g.
// redirect the parcel) and to Telegram. Records: "pk-<order id>-<since>" (one per stay at the office).
import { addressBG } from "./feedback.mjs";
import { alreadyCalled, rememberCalled } from "./feedback-callbacks.mjs";
import { feedbackHoursOpen } from "./feedback-queue.mjs";
import { moneyBG, normalizePhoneBG } from "./format.mjs";
import { lineBusy } from "./line.mjs";
import { getSettings, saveSettings } from "./store.mjs";
import { phoneDigits } from "./callback.mjs";
import { noAnswerRecord, pushCalls } from "./calls-push.mjs";

export const PICKUP_DAY = 6; // after the second SMS (OrderDesk: day 4 and day 6)
export const MAX_TRIES = 2;
export const RETRY_AFTER_MIN = 90;
const NO_ANSWER_MIN = 2;
const RESULT_WAIT_MIN = 15;
const REFRESH_MIN = 30;
const KEEP_DAYS = 14;
const HOURS_TEXT = "10:00–19:00";

const esc = (v) => String(v ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const first = (name) => String(name || "").trim().split(/\s+/)[0] || "?";
const recKey = (o) => `pk-${o.id}-${o.since}`;
const ORD = { 2: "втори", 3: "трети", 4: "четвърти", 5: "пети", 6: "шести", 7: "седми", 8: "осми", 9: "девети", 10: "десети" };
const COURIER = { econt: "Еконт", speedy: "Спиди" };

export const OUTCOME_BG = {
  will_pickup: "✅ ще я вземе",
  someone_else: "✅ ще я вземе друг човек",
  redirect: "🔀 иска друг офис или адрес",
  already_picked: "❔ казва, че вече я е взел",
  refuse: "❌ не я иска",
  busy: "⏰ зает, да звъннем по-късно",
  wrong_person: "👤 вдигна друг човек",
  wrong_number: "⚠️ грешен номер",
  do_not_call: "🚫 не иска обаждания",
  needs_human: "🙋 иска да говори с колега",
  voicemail: "📭 гласова поща",
  no_answer: "📵 не вдигна",
  no_conversation: "📵 няма разговор",
  unknown: "❔ говорихме, но резултатът не дойде – виж разговора",
};

/** The office as it is said: „в офис на Еконт „Шумен – Център““ (the street left out). */
export function officeText(o) {
  const name = String(o.office || "")
    .replace(/^До офис (econt|speedy)\[\d+\]:\s*/i, "")
    .replace(/\s*(,\s*)?(ул\.|бул\.|ж\.к\.|кв\.|пл\.).*$/i, "")
    .replace(/\s*\(автомат\)\s*/i, "")
    .trim();
  const c = COURIER[o.courier] || "куриера";
  const automat = /автомат|apt|box/i.test(String(o.office || ""));
  return name ? `в ${automat ? "автомат" : "офис"} на ${c} „${name}“` : `в офиса на ${c}`;
}

/** What Елена knows for the call. */
import {education} from "./catalog.mjs";
export function pickupVariables(o, { test = false } = {}) {
  const shop = String(o.shop || "").trim();
  const shopName = education(o) || /^(edu|еду)$/iu.test(shop) ? "Еду БЕЛ"
    : /здравец|zdrave[tc]s?/iu.test(shop) ? "Здравец Натура"
    : /bee[ ._-]*venom|бий[ ._-]*венъм|пчелна отрова/iu.test(shop) ? "Бий Венъм"
    : /book[ ._-]*peek/iu.test(shop) ? "Бук Пийк"
    : "онлайн магазина, от който поръчахте";
  const cards = shopName==="Еду БЕЛ" && (o.items||[]).some(i=>i && !i.digital &&
    /(?:^|[^\p{L}])(?:карти(?:те)?|тесте(?:та)?)(?!\p{L})/iu.test(String(i.name||"")) &&
    !/(?:подаръчн|банков|кредитн|дигиталн|виртуалн)/iu.test(String(i.name||"")));
  const items = (o.items || []).map((i) => `${Number(i.qty) > 1 ? `${i.qty} броя ` : ""}${String(i.name || "").replace(/\s*[-–]\s*\d.*$/, "").trim()}`).filter(Boolean);
  const amount = String(o.currency || "EUR") === "EUR" ? moneyBG(o.total) : `${o.total} ${o.currency}`;
  return {
    campaign: "pickup",
    order_key: test ? "test" : recKey(o),
    persona: "elena",
    test: test ? "yes" : "no",
    ...(cards ? {pickup_goods:"edu_cards"} : {}),
    customer_name: addressBG(o.name).replace(/^госпожо /iu,"госпожа "),
    shop_name: shopName,
    order_number: String(o.orderNo || ""),
    items_text: items.join(", ") || "поръчката Ви",
    office_text: officeText(o),
    days_text: ORD[o.officeDay] ? `вече ${ORD[o.officeDay]} ден` : "от няколко дни",
    courier_name: COURIER[o.courier] || "куриера",
    tracking_text: String(o.trackingNo || "").replace(/(\d{3})(?=\d)/g, "$1 "),
    amount_text: amount || "сумата по поръчката",
    redirect_text: o.canRedirect ? "да – колега може да я пренасочи към друг офис или адрес" : "не обещавай пренасочване или получаване от друг човек, колега ще провери при куриера",
  };
}

/** The pickup call's fields (the incoming agent collects them with a "pk_" prefix). */
export function pickupFields(fields = {}, call = null) {
  const out = {};
  for (const [k, v] of Object.entries(fields || {})) if (k.startsWith("pk_") && v !== "" && v != null) out[k.slice(3)] = v;
  // A bare yes/no to a two-part question does not establish a refusal.
  if (call?.variables?.pickup_goods==="edu_cards" && String(out.outcome).toLowerCase()==="refuse") {
    const replies=String(call.transcript||"").split("\n").filter(t=>t.startsWith("Клиент:"))
      .map(t=>t.slice(7).toLowerCase().replace(/[^\p{L}]+/gu," ").trim());
    if(replies.every(t=>/^(?:(?:ало|здравейте|кажете|слушам|да|не|не мога днес|днес не мога|не знам|не съм решил[а]?|може би|благодаря) *)*$/u.test(t)))
      out.outcome="needs_human";
  }
  return out;
}

async function records(store) {
  const out = [];
  for (const { key } of (await store.list({ prefix: "pk-" })).blobs) {
    const entry = await store.getWithMetadata(key, { type: "json" });
    if (entry?.data?.order) out.push({ key, etag: entry.etag, rec: entry.data });
  }
  return out.sort((a, b) => String(a.rec.queuedAt).localeCompare(String(b.rec.queuedAt)));
}
async function update(store, { key, etag, rec }, changes) {
  const { modified } = await store.setJSON(key, { ...rec, ...changes }, { onlyIfMatch: etag });
  return modified;
}

/** Tell OrderDesk (never stops the queue). */
async function report(deps, rec, body) {
  if (!deps.platform?.enabled || !rec.order?.id) return null;
  return deps.platform.pickupResult(rec.order.id, { since: rec.order.since, trackingNo: rec.order.trackingNo, attempt: rec.tries || 1, ...body }).catch((err) => ({ error: err.message }));
}

// Never rely on a queued phone, destination or state, even on retry.
function bgPhone(value) {
  const clean = String(value || "").replace(/[\s().-]/g, "");
  return /^((0|00359|[+]?359)[2-9]\d{7,8}|(8[789]|9[89])\d{7})$/.test(clean) ? normalizePhoneBG(clean) : null;
}
async function recheck(deps, rec, day, attempt) {
  const o = rec.order, phone = bgPhone(o.phone);
  if (!phone || !["speedy","econt"].includes(o.courier) || !o.trackingNo ||
      !Number.isSafeInteger(o.id) || o.id<1 || !/^\d{6,12}$/.test(o.since) ||
      !Number.isInteger(attempt) || attempt<1 || attempt>MAX_TRIES) return {};
  if (!deps.platform?.enabled || !deps.platform.pickupEligible) return {retry:true};
  const result = await deps.platform.pickupEligible(o.id, o.since, day, attempt);
  if (result?.eligible !== true) return {retry:result?.eligible !== false || result?.retry === true};
  const live = result.order;
  if (!live || live.id!==o.id || live.since!==o.since || live.trackingNo!==o.trackingNo ||
      live.courier!==o.courier || bgPhone(live.phone)!==phone || live.orderNo!==o.orderNo ||
      !Number.isInteger(live.officeDay) || live.officeDay<day || live.officeDay>(day===5 ? 5 : day+2)) return {};
  const mark = await alreadyCalled(deps.store, live.orderNo, live.phone);
  const old = await deps.store.get("feedback/fb-"+live.orderNo, {type:"json"});
  if (mark?.doNotCall || old?.doNotCall) return {};
  return {order:live};
}

/** New parcels from OrderDesk into the queue (and old finished records out). */
async function refresh(deps, settings, now) {
  if (!deps.platform?.enabled) return { added: 0, error: "OrderDesk не е свързан (PLATFORM_URL, PLATFORM_TOKEN)" };
  const list = await deps.platform.pickupOrders(settings.pickupDay || PICKUP_DAY);
  let added = 0;
  for (const o of list) {
    if (!bgPhone(o.phone) || (settings.pickupDay === 5 && o.officeDay !== 5)) continue;
    const key = recKey(o);
    if (await deps.store.get(key, { type: "json" })) continue;
    const created = await deps.store.setJSON(key, { status: "waiting", tries: 0, order: o, queuedAt: now.toISOString(), notBefore: now.toISOString() }, { onlyIfNew:true });
    if (created.modified) added++;
  }
  for (const r of await records(deps.store)) {
    if (["done", "no_answer", "failed", "skipped"].includes(r.rec.status) && now - new Date(r.rec.finishedAt || r.rec.queuedAt) > KEEP_DAYS * 86_400_000) await deps.store.delete(r.key);
  }
  return { added, found: list.length };
}

/** Every tick (and after each result): close unanswered calls, take new parcels, start the next call. */
export async function runPickupQueue(deps, now = new Date()) {
  const { store } = deps;
  let settings = await getSettings(store);
  if (!settings.pickupOn) return { pickup: "off" };

  // 1. Calls in progress.
  let busy = false;
  for (const r of await records(store)) {
    if (r.rec.status !== "calling") continue;
    const mins = (now - new Date(r.rec.startedAt)) / 60_000;
    let answered = Boolean(r.rec.answeredAt);
    if (answered && mins > 2 && deps.conversationState) {
      const conv = (r.rec.conversationIds || []).at(-1);
      const st = conv ? await deps.conversationState(conv).catch(() => null) : null;
      if (st && ["done", "failed"].includes(st.status) && !st.secs && !st.messages) answered = false;
    }
    if (answered) {
      if (mins > RESULT_WAIT_MIN) await update(store, r, { status: "done", outcome: r.rec.outcome || "no_result", finishedAt: now.toISOString() });
      else busy = true;
    } else if (mins > NO_ANSWER_MIN) {
      const digits = phoneDigits(r.rec.order.phone);
      if (digits) await store.delete(`pending/${digits}`);
      const again = (r.rec.tries || 0) < MAX_TRIES;
      if (await update(store, r, again ? { status: "waiting", notBefore: new Date(now.getTime() + RETRY_AFTER_MIN * 60_000).toISOString() } : { status: "no_answer", finishedAt: now.toISOString() })) {
        await report(deps, r.rec, { outcome: "no_answer", final: !again });
        await pushCalls(deps, [noAnswerRecord({ key: r.key, kind: "pickup", order: r.rec.order, orderId: r.rec.order.id, attempt: r.rec.tries, startedAt: r.rec.startedAt, outcome: "no_answer", persona: "elena" })]);
        if (!again) await deps.notify(`📦 Невзета пратка #${esc(r.rec.order.orderNo)} ${esc(first(r.rec.order.name))} – 📵 не вдигна и на втория опит. Пратката чака ${esc(officeText(r.rec.order))}.`);
      }
    } else busy = true;
  }

  // 2. New parcels, every half hour in the calling hours.
  const open = feedbackHoursOpen(now);
  let refreshed = null;
  if (open && (!settings.pickupRefreshedAt || now - new Date(settings.pickupRefreshedAt) > REFRESH_MIN * 60_000)) {
    refreshed = await refresh(deps, settings, now).catch((err) => ({ error: err.message }));
    // Do not undo a concurrent /stop or reset a newly chosen day.
    const snapshot = await store.getWithMetadata("meta/settings", {type:"json"});
    if (snapshot?.data?.pickupOn && snapshot.data.pickupDay === settings.pickupDay && !refreshed.error)
      await store.setJSON("meta/settings", {...snapshot.data, pickupRefreshedAt:now.toISOString()}, {onlyIfMatch:snapshot.etag});
    settings = await getSettings(store);
    if (!settings.pickupOn) return { pickup:"off", refreshed };
  }

  // 3. The next call, if the line is free.
  if (settings.paused || settings.datedOnly) return { pickup: "paused", refreshed };
  if (!open) return { pickup: "outside hours", refreshed };
  if (busy) return { pickup: "call in progress", refreshed };
  const line = await lineBusy(store, now, "pk-");
  if (line) return { pickup: line, refreshed };
  const next = (await records(store)).find((r) => r.rec.status === "waiting" && new Date(r.rec.notBefore || 0) <= now);
  if (!next) return { pickup: "nothing to call", refreshed };
  const tries = (next.rec.tries || 0) + 1;
  const day = settings.pickupDay || PICKUP_DAY;
  const check = await recheck(deps,next.rec,day,tries).catch(()=>({retry:true}));
  if (!check.order) {
    await update(store,next,check.retry ? { notBefore:new Date(now.getTime()+5*60000).toISOString() }
      : { status:"skipped", finishedAt:now.toISOString() });
    return {pickup:check.retry ? "verification unavailable" : "no longer eligible",refreshed};
  }
  const latest = await getSettings(store);
  if (!latest.pickupOn || latest.paused || latest.datedOnly || (latest.pickupDay || PICKUP_DAY)!==day)
    return {pickup:"settings changed",refreshed};
  // The confirmation queue has separate records and may still be talking
  // after its short-lived pending callback key was removed.
  for (const {key} of (await store.list({prefix:"order/"})).blobs) {
    const active = await store.get(key,{type:"json"});
    if (active?.state==="calling") return {pickup:"confirmation call in progress",refreshed};
  }
  const busyNow = await lineBusy(store,now);
  if (busyNow) return {pickup:busyNow,refreshed};
  if (!(await update(store, next, { status: "calling", order:check.order, tries, startedAt: now.toISOString(), answeredAt: null }))) return { pickup: "busy", refreshed };
  try {
    await deps.call({ to: check.order.phone, variables: pickupVariables(check.order), script: "pickup" });
    return { pickup: `calling #${next.rec.order.orderNo} (try ${tries})`, refreshed };
  } catch (err) {
    const entry = await store.getWithMetadata(next.key, { type: "json" });
    if(err.outsideHours && entry?.data?.status==="calling"){
      await update(store,{key:next.key,etag:entry.etag,rec:entry.data},{status:"waiting",tries:tries-1,startedAt:null});
      return {pickup:"outside hours"};
    }
    if (entry?.data) await update(store, { key: next.key, etag: entry.etag, rec: entry.data }, { status: tries < MAX_TRIES ? "waiting" : "failed", error: String(err.message).slice(0, 200), notBefore: new Date(now.getTime() + 10 * 60_000).toISOString(), ...(tries < MAX_TRIES ? {} : { finishedAt: now.toISOString() }) });
    return { pickup: `call failed #${next.rec.order.orderNo}: ${err.message}`, refreshed };
  }
}

/** The result of a pickup call (ElevenLabs webhook): OrderDesk, the queue and Telegram. */
export async function handlePickupCall(deps, call, now = new Date()) {
  const v = call.variables || {};
  const f = pickupFields(call.fields,call);
  const spoke = /^Клиент:/m.test(call.transcript || "");
  let outcome = String(f.outcome || "").toLowerCase();
  // No pk_ result although the customer spoke (e.g. /callback_setup not run yet): a person must look.
  if (!OUTCOME_BG[outcome]) outcome = spoke ? "unknown" : "no_conversation";
  const lines = [
    `📦 <b>Невзета пратка</b>${v.test === "yes" ? " (тест)" : ""} #${esc(v.order_number)} ${esc(v.customer_name)} – ${OUTCOME_BG[outcome]}`,
    f.when ? `Кога: „${esc(f.when)}“` : "",
    f.new_place ? `Къде: „${esc(f.new_place)}“${outcome === "redirect" ? " → пренасочи я от OrderDesk (за Еконт: „Пренасочи“ в поръчката)" : ""}` : "",
    f.reason ? `Защо: „${esc(f.reason)}“` : "",
    f.questions ? `Въпроси: ${esc(f.questions)}` : "",
    f.summary ? esc(f.summary) : call.summary ? esc(call.summary) : "",
  ].filter(Boolean);
  if (v.test === "yes" || v.order_key === "test") {
    await deps.notify(lines.join("\n"));
    return { pickup: "test", outcome };
  }
  const entry = await deps.store.getWithMetadata(String(v.order_key || ""), { type: "json" });
  const rec = entry?.data;
  if (!rec) {
    await deps.notify(lines.join("\n"));
    return { pickup: "no record", outcome };
  }
  // Dropped before the customer said anything: once more later, like a missed call.
  if (outcome === "no_conversation" && !spoke && (rec.tries || 0) < MAX_TRIES) {
    await deps.store.setJSON(v.order_key, { ...rec, status: "waiting", notBefore: new Date(now.getTime() + RETRY_AFTER_MIN * 60_000).toISOString() }, { onlyIfMatch: entry.etag });
    await report(deps, rec, { outcome: "no_conversation", final: false });
    return { pickup: "dropped, retry", outcome };
  }
  await deps.store.setJSON(v.order_key, { ...rec, status: "done", outcome, finishedAt: now.toISOString(), conversationId: call.conversationId }, { onlyIfMatch: entry.etag });
  if (outcome === "do_not_call") {
    await rememberCalled(deps.store,{label:rec.order.orderNo,phone:rec.order.phone,outcome,doNotCall:true},now)
      .catch(()=>lines.push("⚠️ Провери забраната за следващи обаждания."));
  }
  const pr = await report(deps, rec, {
    outcome,
    when: String(f.when || ""),
    new_place: String(f.new_place || ""),
    reason: String(f.reason || ""),
    summary: String(f.summary || call.summary || "").slice(0, 500),
    final: true,
  });
  if (pr?.error) lines.push(`⚠️ Не успях да го запиша в OrderDesk: ${esc(pr.error)}`);
  await deps.notify(lines.join("\n"));
  return { pickup: outcome, outcome };
}

// ---- Telegram ----

const parseDay = (text) => {
  const n = Number((String(text || "").match(/\d+/) || [])[0]);
  return n >= 2 && n <= 9 ? n : null;
};

/** /nevzeti_start [ден] */
export async function startPickup(deps, text = "", now = new Date()) {
  if (!deps.platform?.enabled) return "OrderDesk не е свързан с агента (PLATFORM_URL, PLATFORM_TOKEN в Netlify).";
  const settings = await getSettings(deps.store);
  const day = parseDay(text) || settings.pickupDay || PICKUP_DAY;
  await saveSettings(deps.store, { ...settings, pickupOn: true, pickupDay: day, pickupRefreshedAt: null });
  const lines = [
    `▶️ <b>Невзети пратки</b>: Елена звъни на клиентите, чиято пратка чака в офиса ${day === 5 ? "само на 5-ия ден" : `от ${day}-ия ден`} (денят на пристигане е 1-ви).`,
    `Всеки ден ${HOURS_TEXT}, по един – след обратната връзка, никога две обаждания наведнъж. Всеки клиент веднъж за пратка (до 2 опита).`,
    "Какво каза клиентът – тук и в поръчката в OrderDesk (при пренасочване – бележка „Провери“).",
    "Първия път след обновяването пусни веднъж /callback_setup – добавя в ElevenLabs полетата за резултата (pk_…).",
    "/nevzeti_stop спира, /nevzeti показва списъка.",
  ];
  if (settings.paused) lines.push("⚠️ Обажданията са на пауза (/stop) – напиши /pusni.");
  return lines.join("\n");
}

/** /nevzeti_stop */
export async function stopPickup(deps) {
  const settings = await getSettings(deps.store);
  await saveSettings(deps.store, { ...settings, pickupOn: false });
  return "⏸ Обажданията за невзети пратки са спрени. /nevzeti_start ги пуска пак.";
}

/** /nevzeti: the parcels waiting now (from OrderDesk) and what happened with the ones called. */
export async function pickupStatus(deps, now = new Date()) {
  const settings = await getSettings(deps.store);
  const day = settings.pickupDay || PICKUP_DAY;
  const head = `<b>Невзети пратки</b> – ${settings.pickupOn ? `▶️ звъни (${day===5 ? "само на 5-ия ден" : `от ${day}-ия ден`})` : "⏸ спряно (/nevzeti_start)"}`;
  let list = [];
  let err = "";
  if (deps.platform?.enabled) list = await deps.platform.pickupOrders(day).catch((e) => ((err = e.message), []));
  else err = "OrderDesk не е свързан";
  const recs = (await records(deps.store)).filter((r) => now - new Date(r.rec.queuedAt) < 7 * 86_400_000);
  const STATUS = { skipped:"пропусната след проверка", waiting: "⏳ на опашката", calling: "📞 звъни се", no_answer: "📵 не вдигна", failed: "⚠️ грешка" };
  return [
    head,
    err ? `⚠️ ${esc(err)}` : `Чакат в офис ${day===5 ? "на 5-ия ден" : `от ${day}-ия ден`} и не са звънени: ${list.length}`,
    ...list.slice(0, 15).map((o) => `#${esc(o.orderNo)} ${esc(first(o.name))} · ден ${o.officeDay} · ${esc(COURIER[o.courier] || o.courier)} · id ${o.id}`),
    ...(recs.length ? ["", "Последните 7 дни:"] : []),
    ...recs.slice(-15).map(({ rec }) => `#${esc(rec.order.orderNo)} ${esc(first(rec.order.name))} – ${rec.status === "done" ? OUTCOME_BG[rec.outcome] || esc(rec.outcome) : STATUS[rec.status] || esc(rec.status)}`),
    "",
    list.length ? `Пробно обаждане до теб: /nevzeti_test ${list[0].id}` : "",
  ]
    .filter((l) => l !== null)
    .join("\n")
    .trim();
}

/** /nevzeti_test <id>: the call for that parcel, to Mitko's test phone. */
export async function testPickup(deps, text = "", clock = () => new Date()) {
  if (!deps.config?.testPhone) return "Няма зададен тестов номер (TEST_PHONE).";
  if (!deps.platform?.enabled) return "OrderDesk не е свързан с агента.";
  const id = Number(String(text).trim());
  if (!Number.isSafeInteger(id) || id < 1) return "Въведи /nevzeti_test и вътрешния номер от /nevzeti.";
  try {
    // Day 2 only covers 2–4. Day 5 is exact, day 6 includes day 7.
    const lists = await Promise.all([5,6].map(day => deps.platform.pickupOrders(day,100)));
    const o = lists.flat().find(x => x.id===id && [5,6,7].includes(x.officeDay));
    if (!o) return `Няма подходяща пратка с id ${id} на ден 5, 6 или 7. /nevzeti показва списъка.`;
    const { runPickupTest } = await import("./pickup-test.mjs");
    const result = await runPickupTest(deps,{action:"dial",id,since:o.since,day:o.officeDay,trackingNo:o.trackingNo,attempt:1},clock,o);
    if (!result.ok) return esc(result.reason);
    return `📞 Елена звъни на ${esc(deps.config.testPhone)} като за пратка #${esc(o.orderNo)} (${esc(o.name)}, ${esc(officeText(o))}). Отговаряй като клиента. После ще ти пиша резултата – в OrderDesk нищо не се записва.`;
  } catch {
    return "Провери връзката с OrderDesk и статуса на теста преди нов опит.";
  }
}
