// The browser test page (/proba/) – the model of the zdravets-voice test page (1 Dec 2026):
// Mitko is the customer, the conversation runs through this computer's microphone (WebRTC),
// no one gets a phone call and Zadarma is not used. The agent gets exactly what a real
// order-confirmation call gets (lib/callback.mjs startData): the script, the hard situations,
// the ready-made sentences, the approved rules, Елена's or Александра's voice.
//
// Access: a link from Telegram (/proba) with a key in the address after „#“, valid 7 days.
// Limits: 40 conversations a day, 08:00–22:00 Sofia time.
import { createHmac, timingSafeEqual } from "node:crypto";
import priceList from "../agent/pricelist-bg.json" with { type: "json" };
import { itemsTextBG, moneyBG, formalNameBG, sofiaNow } from "./format.mjs";
import { upsellFor } from "./upsell.mjs";
import { upsellVariables } from "./engine.mjs";
import { spokenVariables } from "./speech.mjs";

export const PROBA_DAILY = 40;
export const PROBA_HOURS = { from: 8, to: 22 };
export const PROBA_DAYS = 7;
const EL = "https://api.elevenlabs.io";

/** What the page lets you choose: the products (no patches – they are the offer) and the deliveries. */
export function probaOptions(pl = priceList) {
  return {
    packs: pl.products.filter((p) => !/^patches/.test(p.id)).map((p) => ({ k: p.id, label: `${p.name} · ${String(p.price.toFixed(2)).replace(".", ",")} €` })),
    deliveries: Object.entries(pl.delivery).map(([k, d]) => ({ k, label: `${d.label} · ${String(d.price.toFixed(2)).replace(".", ",")} €` })),
    personas: [
      { k: "elena", label: "Елена" },
      { k: "aleksandra", label: "Александра" },
    ],
    sample: { name: "Мария Петрова", pack: "gel-1", delivery: "econt_office", city: "Пловдив", place: "Тракия", persona: "elena", hasPatches: false },
  };
}

const clean = (v, n = 80) => String(v ?? "").replace(/[\u0000-\u001f<>{}]/g, " ").replace(/\s+/g, " ").trim().slice(0, n);

/** „ПЛОВДИВ“ / „пловдив“ → „Пловдив“. */
const title = (s) => s.replace(/(^|[\s–-])(\p{L})(\p{L}*)/gu, (_, a, b, c) => a + b.toUpperCase() + c.toLowerCase());

/**
 * The test order as the call engine would see it (lib/engine.mjs record) and the call's variables.
 * @param {{name?: string, pack?: string, delivery?: string, city?: string, place?: string, persona?: string, hasPatches?: boolean}} input
 * @returns {{rec: object, variables: Record<string, string>}}
 */
export function probaOrder(input = {}, { shopName = "магазина с пчелната отрова", deliveryDays = "един до два работни дни" } = {}, pl = priceList) {
  const product = pl.products.find((p) => p.id === input.pack && !/^patches/.test(p.id)) || pl.products[0];
  const deliveryKey = pl.delivery[input.delivery] ? input.delivery : Object.keys(pl.delivery)[0];
  const delivery = pl.delivery[deliveryKey];
  const name = clean(input.name, 60) || "Мария Петрова";
  const city = title(clean(input.city, 40) || "Пловдив");
  const place = clean(input.place, 80);
  const items = [{ name: product.cb, qty: 1, price: product.price }];
  if (product.gift) items.push({ name: `Подарък: ${product.gift}`, qty: 1, price: 0 });
  // An order that already has a box of patches: the agent must offer nothing.
  if (input.hasPatches) items.push({ name: "Кутия Билкови пластири 12бр.", qty: 1, price: pl.upsell.price });
  const shipping = delivery.price;
  const total = Math.round((items.reduce((s, i) => s + i.price, 0) + shipping) * 100) / 100;
  const courier = /еконт/i.test(delivery.label) ? "Еконт" : "Спиди";
  const deliveryText = /адрес/i.test(delivery.label)
    ? `${courier} до адрес, ${city}${place ? `, ${place}` : ""}`
    : `до офис на ${courier} „${place ? `${city} – ${title(place)}` : city}“`;
  const rec = { name, itemsText: itemsTextBG(items), deliveryText, totalText: moneyBG(total), upsell: upsellFor({ items, total, shipping }, pl) };
  const persona = input.persona === "aleksandra" ? "aleksandra" : "elena";
  const variables = {
    order_key: "test",
    test: "yes",
    // A browser test: the result shows on the page, no Telegram message (lib/engine.mjs).
    proba: "yes",
    shop_name: shopName,
    customer_name: formalNameBG(name) || name.split(" ")[0],
    order_number: "1000",
    order_items: rec.itemsText,
    order_total: rec.totalText,
    delivery_text: deliveryText,
    delivery_days: deliveryDays,
    ...upsellVariables(rec.upsell),
    ...spokenVariables(rec),
    persona,
  };
  return { rec, variables };
}

/** {{name}} in a text → the variable's value (for the preview of the first sentence). */
export function fillVariables(text, vars) {
  return String(text || "").replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_, k) => (vars[k] == null ? "" : String(vars[k])));
}

/** What the page shows under „Какво ще каже“. */
export function probaPreview(variables, firstMessage = "") {
  const persona = variables.persona === "aleksandra" ? "Александра" : "Елена";
  return {
    first: fillVariables(firstMessage, variables).replace(/Елена/g, persona),
    order: variables.order_line || "",
    offer: variables.upsell_line || "",
    totals: [
      ["Ако не добави нищо", variables.total_words],
      ["С една кутия лепенки", variables.total_with_one_box_words],
      ["С две кутии (доставката става безплатна)", variables.total_with_two_boxes_words],
    ].filter(([, v]) => v),
  };
}

// ---- access key ---------------------------------------------------------------------------------

const keyFor = (secret) => createHmac("sha256", String(secret)).update("proba-page").digest();

/** A key for the page, valid `days` days: "<expiry seconds>.<signature>". */
export function probaKey(secret, now = new Date(), days = PROBA_DAYS) {
  const exp = Math.floor(now.getTime() / 1000) + days * 86400;
  const sig = createHmac("sha256", keyFor(secret)).update(String(exp)).digest("base64url");
  return `${exp}.${sig}`;
}

export function checkProbaKey(secret, key, now = new Date()) {
  if (!secret || String(secret).length < 16) return false;
  const m = /^(\d{9,11})\.([\w-]{43})$/.exec(String(key || ""));
  if (!m || Number(m[1]) * 1000 < now.getTime()) return false;
  const want = Buffer.from(createHmac("sha256", keyFor(secret)).update(m[1]).digest("base64url"));
  const got = Buffer.from(m[2]);
  return want.length === got.length && timingSafeEqual(want, got);
}

// ---- limits and the list of test conversations -------------------------------------------------------

const sofiaDay = (now) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Sofia" }).format(now);

/** null when a conversation may start now, else the reason in Bulgarian. */
export async function probaAllowed(store, now = new Date()) {
  const { hour } = sofiaNow(now);
  if (hour < PROBA_HOURS.from || hour >= PROBA_HOURS.to) return `Пробните разговори са от ${PROBA_HOURS.from} до ${PROBA_HOURS.to} ч.`;
  const count = (await store.get(`proba/count/${sofiaDay(now)}`, { type: "json" }))?.n || 0;
  if (count >= PROBA_DAILY) return `За днес има вече ${PROBA_DAILY} пробни разговора – утре пак.`;
  return null;
}

export async function countProba(store, now = new Date()) {
  const key = `proba/count/${sofiaDay(now)}`;
  const n = ((await store.get(key, { type: "json" }))?.n || 0) + 1;
  await store.setJSON(key, { n });
  return n;
}

/** Remember a started test conversation (the page sends its id once it is connected). */
export async function rememberProba(store, { conversationId, persona, label }, now = new Date()) {
  if (!/^conv_[A-Za-z0-9]{10,60}$/.test(String(conversationId || ""))) return false;
  await store.setJSON(`proba/calls/${now.toISOString()}_${conversationId}`, { id: conversationId, at: now.toISOString(), persona: persona === "aleksandra" ? "aleksandra" : "elena", label: clean(label, 120) });
  return true;
}

export async function probaIds(store, limit = 8) {
  const keys = (await store.list({ prefix: "proba/calls/" })).blobs.map((b) => b.key).sort().reverse().slice(0, limit);
  return (await Promise.all(keys.map((k) => store.get(k, { type: "json" })))).filter(Boolean);
}

export const OUTCOME_BG = {
  confirmed: "потвърди",
  canceled: "отказа",
  change_requested: "иска промяна",
  callback_later: "да се потърси",
  wrong_person: "друг човек",
  wrong_number: "грешен номер",
  needs_human: "иска човек",
  voicemail: "гласова поща",
  no_conversation: "няма разговор",
};
export const UPSELL_BG = { none: "не", one_box: "една кутия лепенки", two_boxes: "две кутии лепенки" };
const FIELD_BG = [
  ["upsell", "Прие предложението"],
  ["cancel_reason", "Защо отказа"],
  ["delivery_change", "Нова доставка"],
  ["order_change", "Промяна в поръчката"],
  ["callback_when", "Да се потърси"],
  ["questions", "Въпроси за колега"],
  ["allergy_or_health", "Алергия / здраве"],
];

/** One test conversation from ElevenLabs, in the page's words. */
export function probaCall(rec, conv) {
  const dc = conv?.analysis?.data_collection_results || {};
  const val = (k) => {
    const v = dc[k]?.value;
    return v == null || v === "" || v === false || v === "false" ? "" : String(v);
  };
  const outcome = val("outcome");
  const fields = FIELD_BG.map(([k, label]) => {
    let v = val(k);
    if (k === "upsell") v = v ? UPSELL_BG[v] || v : "";
    if (k === "allergy_or_health" && v) v = "да";
    return [label, v];
  }).filter(([, v]) => v);
  const status = conv?.status || "";
  return {
    id: rec.id,
    at: rec.at,
    persona: rec.persona === "aleksandra" ? "Александра" : "Елена",
    label: rec.label || "",
    status: status === "done" ? "готов" : status === "failed" ? "грешка" : conv ? "обработва се" : "няма данни",
    sec: conv?.metadata?.call_duration_secs ?? null,
    outcome: outcome ? OUTCOME_BG[outcome] || outcome : "",
    fields,
    summary: val("summary") || conv?.analysis?.transcript_summary || "",
    checks: Object.entries(conv?.analysis?.evaluation_criteria_results || {})
      .filter(([, r]) => r?.result === "failure")
      .map(([id, r]) => `${id}: ${String(r.rationale || "").slice(0, 200)}`),
    transcript: (conv?.transcript || [])
      .filter((t) => t?.message)
      .map((t) => ({ who: t.role === "agent" ? "agent" : "user", text: String(t.message).replace(/\[[a-z ]+\]\s*/gi, "") })),
    audio: Boolean(conv?.has_audio || conv?.has_response_audio),
  };
}

// ---- ElevenLabs ----------------------------------------------------------------------------------------

/** A one-time token for a WebRTC conversation with the agent (the API key stays on the server). */
export async function conversationToken({ apiKey, agentId, fetchImpl = fetch }) {
  const res = await fetchImpl(`${EL}/v1/convai/conversation/token?agent_id=${encodeURIComponent(agentId)}`, { headers: { "xi-api-key": apiKey }, signal: AbortSignal.timeout(15000) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.token) throw new Error(`ElevenLabs token: ${res.status}`);
  return data.token;
}

export async function conversation({ apiKey, id, fetchImpl = fetch }) {
  const res = await fetchImpl(`${EL}/v1/convai/conversations/${encodeURIComponent(id)}`, { headers: { "xi-api-key": apiKey }, signal: AbortSignal.timeout(15000) });
  return res.ok ? res.json() : null;
}

/** ElevenLabs' start data (lib/callback.mjs startData) → the browser SDK's overrides. */
export function sdkOverrides(response) {
  const o = response?.conversation_config_override || {};
  const a = o.agent || {};
  return {
    agent: {
      ...(a.prompt?.prompt ? { prompt: { prompt: a.prompt.prompt } } : {}),
      ...(a.first_message ? { firstMessage: a.first_message } : {}),
      ...(a.language ? { language: a.language } : {}),
    },
    ...(o.tts?.voice_id ? { tts: { voiceId: o.tts.voice_id } } : {}),
  };
}
