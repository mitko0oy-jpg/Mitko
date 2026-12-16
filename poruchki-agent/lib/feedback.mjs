// Feedback calls: after delivery (2–3 weeks, or months later for older
// customers) the agent asks how the customer is doing with the gel and, if
// they are happy, offers a repeat order.
// The offer is two choices in one sentence (Mitko, 16.12.2026): three gels for
// 15,90 €, or three gels + a pack of 12 joint & muscle patches („лепенки“) for 19,90 €.
// Delivery is paid to the courier: 4,90 € to an office, 5,90 € to an address.
import { feedbackPersona, NIKOLAY_VOICE, PERSONAS } from "./persona.mjs";
import { requestedCallback, declinedCalls, agreedCallback, rememberCalled, dateBG } from "./feedback-callbacks.mjs";
import { formalNameBG, moneyBG } from "./format.mjs";
import { officeName } from "./convertbuilder.mjs";

export const FEEDBACK_OFFER = {
  // Paid to the courier (Mitko, 16.12.2026).
  delivery: { office: 4.9, address: 5.9 },
  // Only three gels are offered now; any other quantity goes to a colleague.
  packs: {
    3: { qty: 3, words: "три", price: 15.9, gift: "" },
  },
  // The second offer is the three gels + the pack of patches (15,90 + 4,00 = 19,90 €).
  // Golden milk and tea only if the customer asks.
  extras: {
    patches: { name: "пакет дванайсет лепенки за стави и мускули", price: 4.0 },
    milk: { name: "златно мляко", price: 9.9 },
    tea: { name: "чай с куркума, джинджифил и канела", price: 4.9 },
  },
};

const PACK_WORDS = { 3: "три гела" };
const PLACE_WORDS = { office: "до офис", address: "до адрес" };

/** "До офис speedy…" / "до адреса Ви…" → "office" / "address"; null when the words do not say. */
export function deliveryKind(text) {
  const t = String(text || "").toLowerCase();
  if (/офис|автомат|бокс|office/.test(t)) return "office";
  if (/адрес|вкъщи|в къщи|до вратата|ул\.|улица|бул\.|ж\.к\./.test(t)) return "address";
  if (/еконт|econt|спиди|speedy/.test(t)) return "office";
  return null;
}

/** The pack the customer confirmed ("3"), or null for anything we do not offer. */
export function confirmedPack(value, o = FEEDBACK_OFFER) {
  const m = String(value || "").match(/\d+/)?.[0];
  return m && o.packs[m] ? m : null;
}

/** Pack + add-ons + delivery (office or address), rounded to cents. */
export function feedbackTotal(pack, extras = [], o = FEEDBACK_OFFER, where = "office") {
  const p = o.packs[pack];
  if (!p) return null;
  const fee = o.delivery[where] ?? o.delivery.office;
  const sum = p.price + fee + extras.reduce((t, e) => t + (o.extras[e]?.price || 0), 0);
  return Math.round(sum * 100) / 100;
}

/** Every total the agent may say, so it never adds up by itself. */
function sumsText(o = FEEDBACK_OFFER) {
  const combos = [
    [[], "три гела"],
    [["patches"], "три гела с пакета лепенки"],
    [["milk"], "три гела със златно мляко"],
    [["tea"], "три гела с чая"],
    [["patches", "milk"], "три гела с пакета лепенки и златно мляко"],
    [["patches", "tea"], "три гела с пакета лепенки и чая"],
  ];
  const out = [];
  for (const where of ["office", "address"]) {
    for (const [extras, words] of combos) out.push(`${words} ${PLACE_WORDS[where]}: ${moneyBG(feedbackTotal(3, extras, o, where))}`);
  }
  return out.join("; ");
}

/** "milk, tea" / "мляко" / "none" → ["milk", "tea"] */
export function parseExtras(text) {
  const t = String(text || "").toLowerCase();
  return ["milk", "tea", "patches"].filter((e) => t.includes(e) || (e === "milk" && /мляко/.test(t)) || (e === "tea" && /чай/.test(t)) || (e === "patches" && /лепенк|пластир/.test(t)));
}

/** How many tubes of gel the order had (1, 3 or 5), 0 when there was no gel. */
export function gelTubes(items) {
  let n = 0;
  for (const it of items || []) {
    const name = String(it.name || "");
    const qty = Number(it.q ?? it.qty ?? 1) || 1;
    if (/подарък|пластир|лепенк/i.test(name)) continue;
    if (/3\s*\+\s*2/.test(name)) n += 5 * qty;
    else if (/2\s*\+\s*1/.test(name)) n += 3 * qty;
    else if (/gel|гел|пчелна отрова/i.test(name)) n += qty;
  }
  return n;
}

const LATIN = [["sht", "щ"], ["zh", "ж"], ["ch", "ч"], ["sh", "ш"], ["yu", "ю"], ["ya", "я"], ["ts", "ц"], ["a", "а"], ["b", "б"], ["v", "в"], ["g", "г"], ["d", "д"], ["e", "е"], ["z", "з"], ["i", "и"], ["y", "й"], ["k", "к"], ["l", "л"], ["m", "м"], ["n", "н"], ["o", "о"], ["p", "п"], ["r", "р"], ["s", "с"], ["t", "т"], ["u", "у"], ["f", "ф"], ["h", "х"], ["c", "ц"], ["w", "в"], ["j", "дж"], ["x", "кс"], ["q", "к"]];

/** "Petko Petkov" → "Петко Петков", so the voice reads it as a Bulgarian name. */
export function cyrillic(text) {
  return String(text || "").replace(/[a-z]+/gi, (word) => {
    let out = "";
    let w = word.toLowerCase();
    while (w) {
      const [lat, cyr] = LATIN.find(([l]) => w.startsWith(l)) || [w[0], w[0]];
      out += cyr;
      w = w.slice(lat.length);
    }
    return word[0] === word[0].toUpperCase() ? out.charAt(0).toUpperCase() + out.slice(1) : out;
  });
}

/** "Петрова" → "госпожо Петрова", "Петров" → "господин Петров", else the first name. */
export function addressBG(rawName) {
  const fullName = cyrillic(rawName);
  const formal = formalNameBG(fullName);
  if (formal) return formal.replace(/^госпожа /, "госпожо ");
  const first = String(fullName || "").trim().split(/\s+/)[0] || "";
  return first ? first.charAt(0).toUpperCase() + first.slice(1).toLowerCase() : "";
}

/** True when the order also had herbal patches (bought or as a gift). */
export function hadPatches(items) {
  return (items || []).some((it) => /пластир|лепенк/i.test(String(it.name || "")));
}

function boughtText(tubes, patches) {
  const gel =
    tubes >= 5 ? "гела с пчелна отрова – пакета 3 плюс 2, пет туби" : tubes >= 3 ? "гела с пчелна отрова – пакета 2 плюс 1, три туби" : "гела с пчелна отрова – една туба";
  return patches ? `${gel}, и билкови лепенки` : gel;
}

const MONTHS = ["януари", "февруари", "март", "април", "май", "юни", "юли", "август", "септември", "октомври", "ноември", "декември"];

/**
 * When the customer got the gel, as the agent says it: "преди около две седмици",
 * or for older orders the month ("през юли").
 * Without a delivery date, the order date + 2 days (delivery takes 1–2 working days).
 */
export function deliveredAgo({ deliveredAt, orderedAt }, now) {
  const at = deliveredAt ? new Date(deliveredAt) : orderedAt ? new Date(new Date(orderedAt).getTime() + 2 * 86_400_000) : null;
  if (!at || Number.isNaN(at.getTime())) return "наскоро";
  const days = Math.round((now - at) / 86_400_000);
  if (days <= 10) return "преди около седмица";
  if (days <= 17) return "преди около две седмици";
  if (days <= 24) return "преди около три седмици";
  if (days <= 40) return "преди около месец";
  const month = Number(new Intl.DateTimeFormat("en", { timeZone: "Europe/Sofia", month: "numeric" }).format(at)) - 1;
  return `през ${MONTHS[month]}`;
}

/** The two offers as the agent says them, with the total for the given place. */
function offerText(extras, where, o = FEEDBACK_OFFER) {
  const price = o.packs[3].price + extras.reduce((t, e) => t + (o.extras[e]?.price || 0), 0);
  const text = extras.includes("patches") ? `три гела и ${o.extras.patches.name} за ${moneyBG(price)}` : `три гела за ${moneyBG(price)}`;
  const totalNum = feedbackTotal(3, extras, o, where);
  return { offer: text, total: moneyBG(totalNum), totalNum };
}

/**
 * Variables for one feedback call.
 * @param {{label: string, name: string, city?: string, address?: string, items: any[], deliveredAt?: string, orderedAt?: string}} order
 */
/**
 * @param {any} order
 * @param {Date} now
 * @param {{when?: string, prevAt?: string}|null} callback a call we promised („след месец“)
 */
export function feedbackVariables(order, now = new Date(), callback = null, deskOffer = null) {
  const tubes = gelTubes(order.items);
  const persona = feedbackPersona(order.name, order.label);
  const office = officeName(order.address).replace(/\s*\([^)]*\)/g, "");
  const city = String(order.city || "").trim();
  // The last parcel went to an office or to an address: the totals start from there.
  const where = office ? "office" : "address";
  const m = offerText([], where);
  const a = offerText(["patches"], where);
  const name = PERSONAS[persona] || "Елена";
  const promised = callback?.prevAt
    ? `Говорихте ${new Intl.DateTimeFormat("bg-BG", { timeZone: "Europe/Sofia", day: "numeric", month: "long" }).format(new Date(callback.prevAt))}. Клиентът каза да звъннете ${callback.when ? `„${callback.when}“` : "по-късно"} – затова звъните сега.`
    : "няма";
  return {
    campaign: "feedback",
    order_key: `fb-${order.label}`,
    persona,
    opening: callback?.prevAt
      ? `Обажда се ${name} – дигиталният асистент на магазина за продукти с пчелна отрова. Разбрахме се да Ви звънна пак. Удобно ли е сега?`
      : `Обажда се ${name} – дигиталният асистент на магазина за продукти с пчелна отрова. Удобно ли е да Ви попитам за последната Ви поръчка?`,
    callback_note: promised,
    ...(persona === "nikolay" ? { voice_id: NIKOLAY_VOICE.id } : {}),
    test: "no",
    customer_name: addressBG(order.name),
    order_number: String(order.label),
    bought_text: boughtText(tubes, hadPatches(order.items)),
    delivered_ago: deliveredAgo(order, now),
    delivery_text: office || (city ? `до адреса Ви в ${city}` : "на същия адрес"),
    main_pack: "3",
    main_offer: m.offer,
    main_total: m.total,
    alt_pack: "3+patches",
    alt_offer: a.offer,
    alt_total: a.total,
    delivery_fee: `до офис на Еконт или Спиди ${moneyBG(FEEDBACK_OFFER.delivery.office)}, до адрес ${moneyBG(FEEDBACK_OFFER.delivery.address)}`,
    delivery_fee_here: moneyBG(FEEDBACK_OFFER.delivery[where]),
    address_fee: moneyBG(FEEDBACK_OFFER.delivery.address),
    office_fee: moneyBG(FEEDBACK_OFFER.delivery.office),
    patches_name: FEEDBACK_OFFER.extras.patches.name,
    milk_offer: `${FEEDBACK_OFFER.extras.milk.name} – ${moneyBG(FEEDBACK_OFFER.extras.milk.price)}`,
    tea_offer: `${FEEDBACK_OFFER.extras.tea.name} – ${moneyBG(FEEDBACK_OFFER.extras.tea.price)}`,
    extras_text: [FEEDBACK_OFFER.extras.milk, FEEDBACK_OFFER.extras.tea].map((e) => `${e.name} – ${moneyBG(e.price)}`).join("; "),
    sums_text: sumsText(),
    ...(deskOffer==="gel3"?{
      desk_offer:"gel3",alt_pack:"",alt_offer:"",alt_total:"",patches_name:"",milk_offer:"",tea_offer:"",extras_text:"",
      sums_text:["office","address"].map(place=>"три гела "+PLACE_WORDS[place]+": "+moneyBG(feedbackTotal(3,[],FEEDBACK_OFFER,place))).join("; ")
    }:{}),
  };
}

const OUTCOME_LABEL = {
  reorder: "🛒 ПОРЪЧА ОТНОВО",
  later: "📅 Иска по-късно",
  declined: "🙅 Не иска сега",
  not_using: "⏳ Още не го ползва",
  unhappy: "😕 Недоволен",
  side_effect: "⚠️ Нежелана реакция – обади се",
  busy: "🕐 Зает – да звъннем пак",
  wrong_person: "👤 Вдигна друг човек",
  wrong_number: "☎️ Грешен номер",
  do_not_call: "🚫 Не иска обаждания",
  needs_human: "🙋 Иска колега да му се обади",
  unclear_order: "❓ Може би иска поръчка – прочети разговора",
  voicemail: "📵 Гласова поща",
  no_conversation: "📵 Не вдигна / затвори",
};

/**
 * The feedback fields of a call. On calls through the Zadarma callback the
 * incoming agent collects them with a "fb_" prefix (its own "outcome" means
 * something else); the feedback agent itself uses the plain names.
 */
export function feedbackFields(fields = {}) {
  const out = { ...fields };
  for (const [k, v] of Object.entries(fields)) {
    if (k.startsWith("fb_") && v !== "" && v != null) out[k.slice(3)] = v;
  }
  return out;
}

/** Mark the queued feedback call (record "fb-<order>") as finished. */
async function finishQueued(store, orderKey, result, now) {
  if (!/^fb-\d+$/.test(String(orderKey || ""))) return;
  for (let i = 0; i < 3; i++) {
    const entry = await store.getWithMetadata(orderKey, { type: "json" });
    if (!entry?.data) return;
    const { modified } = await store.setJSON(
      orderKey,
      { ...entry.data, status: "done", ...result, finishedAt: now.toISOString() },
      { onlyIfMatch: entry.etag },
    );
    if (modified) return;
  }
}

const esc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const yes = (v) => v === true || String(v).toLowerCase() === "true";

/**
 * Telegram message (HTML) for one feedback call.
 * @param {ReturnType<import("./elevenlabs.mjs").readPostCall>} call
 */
export function feedbackMessage(call, again = null) {
  const v = call.variables || {};
  const f = feedbackFields(call.fields);
  let outcome = String(f.outcome || "").toLowerCase() || "no_conversation";
  // "Reorder" without a pack we offer is not an order – Mitko must check the conversation.
  if (outcome === "reorder" && !confirmedPack(f.reorder_pack)) outcome = "unclear_order";
  const lines = [];
  lines.push(`${v.test === "yes" ? "🧪 ТЕСТ · " : ""}💬 <b>Обратна връзка · ${esc(OUTCOME_LABEL[outcome] || `❓ ${outcome}`)}</b>`);
  lines.push(`Поръчка #${esc(v.order_number)} · ${esc(v.customer_name)} · получена ${esc(v.delivered_ago)}`);
  lines.push(`Беше: ${esc(v.bought_text)}`);
  const uses = { yes: "ползва го", no: "още не го ползва", stopped: "спрял е" }[String(f.uses_product || "").toLowerCase()];
  const rating = String(f.satisfaction || "").match(/[1-5]/)?.[0];
  if (uses || rating) lines.push([uses && `🧴 ${uses}`, rating && `⭐ ${rating}/5`].filter(Boolean).join(" · "));
  if (f.feedback) lines.push(`🗣 ${esc(f.feedback)}`);
  if (f.usage) lines.push(`🕒 Как го ползва: ${esc(f.usage)}`);
  const pack = confirmedPack(f.reorder_pack);
  if (pack) {
    const extras = parseExtras(f.extras);
    const where = deliveryKind(f.delivery_change) || deliveryKind(v.delivery_text) || "office";
    const what = [PACK_WORDS[pack], ...extras.map((e) => FEEDBACK_OFFER.extras[e].name)].join(" + ");
    lines.push(`🛒 <b>Нова поръчка: ${esc(what)} · общо ${esc(moneyBG(feedbackTotal(pack, extras, FEEDBACK_OFFER, where)))} с доставката ${esc(PLACE_WORDS[where])}</b>`);
    lines.push(`🚚 ${esc(f.delivery_change || v.delivery_text)}${f.delivery_change ? " (НОВО)" : ""}`);
    lines.push("Въведи я в OrderDesk.");
  }
  if ((again || v.test === "yes") && f.callback_when) lines.push(`📅 <b>Да звъннем:</b> ${esc(f.callback_when)}`);
  if (again) lines.push(`🔁 Ще звънна пак сама: <b>${esc(dateBG(again.due))}</b>${again.exact ? "" : " (предположение – ако не е така, кажи ми)"}`);
  if (f.decline_reason) lines.push(`❔ Защо не: ${esc(f.decline_reason)}`);
  if (yes(f.side_effect)) lines.push("⚠️ <b>Спомена нежелана реакция – обади му се</b>");
  if (yes(f.do_not_call)) lines.push("🚫 Не му звъним повече");
  if (f.questions) lines.push(`❓ ${esc(f.questions)}`);
  if (call.failedChecks?.length) lines.push(`⚠️ <b>Провери разговора</b> – агентът може да е нарушил: ${esc(call.failedChecks.join(", "))}`);
  const summary = f.summary || call.summary;
  if (summary) lines.push(`\n📝 ${esc(summary)}`);
  if (call.transcript) {
    const t = call.transcript.length > 2200 ? call.transcript.slice(0, 2200) + "…" : call.transcript;
    lines.push(`\n<blockquote expandable>${esc(t)}</blockquote>`);
  }
  return lines.join("\n").slice(0, 4000);
}

/** A call that dropped before the customer said anything goes back to the queue once, 30 minutes later. */
export const DROP_RETRY_MIN = 30;

/**
 * The agent spoke but no word from the customer reached it (Zadarma sometimes sends no audio,
 * and ElevenLabs hangs up after 15 s of silence): one more try. True if it was put back.
 */
async function retryDropped(store, orderKey, call, now) {
  if (!/^fb-\d+$/.test(String(orderKey || ""))) return false;
  const entry = await store.getWithMetadata(orderKey, { type: "json" });
  if (!entry?.data || entry.data.deskPilot || (entry.data.drops || 0) >= 1) return false;
  const { modified } = await store.setJSON(
    orderKey,
    {
      ...entry.data,
      status: "waiting",
      drops: (entry.data.drops || 0) + 1,
      tries: Math.max(0, (entry.data.tries || 1) - 1),
      notBefore: new Date(now.getTime() + DROP_RETRY_MIN * 60_000).toISOString(),
      lastDrop: { at: now.toISOString(), conversationId: call.conversationId },
    },
    { onlyIfMatch: entry.etag },
  );
  return modified;
}

/** Save the result (for callbacks and the do-not-call list) and tell Mitko. */
export async function handleFeedbackCall(deps, call, now = new Date()) {
  const v = call.variables || {};
  const f = feedbackFields(call.fields);
  const key = `feedback/${String(v.order_key || "fb-unknown").replace(/[^\w-]/g, "")}`;
  const outcome = (declinedCalls(call.transcript) || yes(f.do_not_call)) ? "do_not_call" : yes(f.side_effect) ? "side_effect" : String(f.outcome || "").toLowerCase() || "no_conversation";
  const dropped = outcome === "no_conversation" && !/^Клиент:/m.test(call.transcript || "");
  if (v.test !== "yes" && dropped && (await retryDropped(deps.store, v.order_key, call, now))) {
    await deps.notify(`📵 Разговорът с ${esc(v.customer_name)} (#${esc(v.order_number)}) прекъсна, преди клиентът да каже нещо. Ще звънна пак след ${DROP_RETRY_MIN} минути.`);
    return { feedback: "dropped, retry", outcome: "no_conversation" };
  }
  let again = null;
  if (v.test !== "yes") {
    // A call we promised: on that day the order goes back to the queue by itself (lib/feedback-queue.mjs).
    if (v.desk_pilot!=="yes" && requestedCallback(call.transcript, f.callback_when)) again = agreedCallback(outcome, f.callback_when, now);
    // The call came from the queue (/obratna): mark it done.
    await finishQueued(
      deps.store,
      v.order_key,
      { outcome, conversationId: call.conversationId, callbackDue: again ? again.due.toISOString() : null, callbackWhen: String(f.callback_when || ""), callbackStarted: null },
      now,
    );
    // We talked to this customer: /obratna will not call them again for another order either.
    if (outcome !== "no_conversation") {
      const rec = await deps.store.get(String(v.order_key || ""), { type: "json" }).catch(() => null);
      await rememberCalled(deps.store, { label: v.order_number, phone: rec?.order?.phone, outcome, doNotCall: yes(f.do_not_call) || outcome === "do_not_call" }, now);
    }
    await deps.store.setJSON(key, {
      at: now.toISOString(),
      orderNo: v.order_number,
      name: v.customer_name,
      outcome,
      persona: v.persona || "elena",
      reorderPack: String(f.reorder_pack || ""),
      callbackWhen: String(f.callback_when || ""),
      ...(again ? { callbackDue: again.due.toISOString(), requested: true } : {}),
      doNotCall: outcome === "do_not_call",
      sideEffect: yes(f.side_effect),
      conversationId: call.conversationId,
    });
  }
  const msg = feedbackMessage({ ...call, fields: { ...call.fields, fb_outcome: outcome } }, again);
  await deps.notify(msg + (outcome === "later" && !again && v.test !== "yes" ? "\nПровери уговорката. Няма насрочено обаждане." : ""));
  // For Кол център: „reorder“ without a pack is not an order yet – a person must read the call.
  const shown = outcome === "reorder" && !confirmedPack(f.reorder_pack) ? "unclear_order" : outcome;
  return { feedback: key, outcome: shown, callbackDue: again ? again.due.toISOString() : null };
}
