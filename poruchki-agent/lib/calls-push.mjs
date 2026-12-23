// Кол център в OrderDesk (/kol-centar/): every call the agents make or take goes there.
//   - after each call (post-call webhook): the call with its transcript, outcome, upsell, sale, flags → POST /api/agent/calls
//   - a callback nobody answered (it never reaches ElevenLabs): a short record "na:<key>:<attempt>"
//   - the coach's review a few minutes later → POST /api/agent/calls/review
//   - OrderDesk asks for older calls (/api/history) and for a recording (/api/audio/:conv); the ElevenLabs key stays here.
// All best effort: OrderDesk being down never stops or slows the calls.
import priceList from "../agent/pricelist-bg.json" with { type: "json" };
import { readPostCall } from "./elevenlabs.mjs";
import { sofiaDay } from "./coach.mjs";
import { feedbackFields, feedbackTotal, parseExtras, FEEDBACK_OFFER, confirmedPack, deliveryKind } from "./feedback.mjs";
import { pickupFields } from "./pickup-calls.mjs";

const EL = "https://api.elevenlabs.io";
const yes = (v) => v === true || String(v).toLowerCase() === "true";
const NO_TALK = new Set(["voicemail", "no_conversation", "busy", "no-answer", "no_answer", ""]);
const round2 = (x) => Math.round(Number(x) * 100) / 100;

// Dashboard rehearsals stay out of both webhook ingestion and manual imports.
export const privatePickupTest = v => v?.test==="yes" && v?.order_key==="test" && (
  (v.private_pickup_test==="yes" && v.campaign==="pickup") ||
  (v.private_voice_test==="yes" && (!v.campaign || v.campaign==="feedback"))
);

/** confirm / feedback / pickup / test / inbound – from the call's variables. */
export function callKind(v = {}) {
  if (v.order_key === "test" || v.test === "yes") return "test";
  if (v.campaign === "feedback") return "feedback";
  if (v.campaign === "pickup") return "pickup";
  if (v.order_key) return "confirm";
  return "inbound";
}

/** The transcript with the second of the call each line was said (the page plays the recording from there). */
export function transcriptLines(data) {
  return (data?.transcript || [])
    .filter((t) => t && typeof t.message === "string" && t.message.trim())
    .map((t) => ({ r: t.role === "agent" ? "a" : "c", t: t.message.trim(), s: Number.isFinite(Number(t.time_in_call_secs)) ? Number(t.time_in_call_secs) : null }));
}

/** The extra box(es) of plasters the customer took during a confirmation (price from the price list). */
export function upsellEur(upsell, pl = priceList) {
  const n = upsell === "one_box" ? 1 : upsell === "two_boxes" ? 2 : 0;
  return n && pl.upsell?.price ? round2(n * pl.upsell.price) : 0;
}

/** A new order taken in a feedback call: the pack, the add-ons and the total with delivery. */
export function feedbackSale(fields, o = FEEDBACK_OFFER, vars = {}) {
  const f = feedbackFields(fields);
  const pack = confirmedPack(f.reorder_pack, o);
  if (!pack) return null;
  const extras = parseExtras(f.extras);
  const where = deliveryKind(f.delivery_change) || deliveryKind(vars.delivery_text) || "office";
  const total = feedbackTotal(pack, extras, o, where);
  if (!total) return null;
  const text = [`${o.packs[pack].words} гела`, ...extras.map((e) => o.extras[e].name)].join(" + ");
  return { eur: total, sale: { pack, extras, text } };
}

/**
 * One call in OrderDesk's words, from an ElevenLabs post-call payload (or a conversation read from the API,
 * which has the same shape). `ctx` adds what only the agent knows: the order record, the outcome it decided,
 * the order id in OrderDesk, the promised callback.
 */
export function callRecord(payload, ctx = {}, now = new Date()) {
  const data = payload?.data || {};
  const call = readPostCall(payload);
  const v = call.variables || {};
  const kind = ctx.kind || callKind(v);
  const meta = data.metadata || {};
  const lines = transcriptLines(data);
  const secs = Number.isFinite(Number(meta.call_duration_secs)) ? Math.round(Number(meta.call_duration_secs)) : null;
  const start = Number(meta.start_time_unix_secs) ? new Date(Number(meta.start_time_unix_secs) * 1000) : new Date(now.getTime() - (secs || 0) * 1000);
  const order = ctx.order || {};
  let outcome = String(ctx.outcome ?? "").toLowerCase();
  const f = kind === "feedback" ? feedbackFields(call.fields) : kind === "pickup" ? pickupFields(call.fields,call) : call.fields || {};
  if (!outcome) {
    if (kind === "feedback") outcome = String(f.outcome || "").toLowerCase() || "no_conversation";
    else if (kind === "pickup") outcome = String(f.outcome || "").toLowerCase() || (lines.some((l) => l.r === "c") ? "unknown" : "no_conversation");
    else if (kind === "inbound") outcome = call.intent || "other";
    else outcome = call.outcome || "no_conversation";
  }
  // Someone talked: the customer said something and it was not a voicemail or a dropped call.
  const talked = lines.some((l) => l.r === "c") && !NO_TALK.has(outcome);
  const flags = {};
  if (call.needsHuman || outcome === "needs_human" || yes(f.needs_human)) flags.needs_human = true;
  if (call.health) flags.health = true;
  if (yes(f.side_effect) || outcome === "side_effect") flags.side_effect = true;
  if (yes(f.do_not_call) || outcome === "do_not_call") flags.do_not_call = true;
  if (call.intent === "complaint" || outcome === "complaint") flags.complaint = true;
  if (call.failedChecks?.length) flags.failed_checks = call.failedChecks;
  if (ctx.callbackDue) flags.callback_due = ctx.callbackDue;
  const sale = kind === "feedback" && outcome === "reorder" ? feedbackSale(call.fields, FEEDBACK_OFFER, v) : null;
  const upsell = order.singleScope==="bookpeek"?"":call.upsell || "";
  const phone = String(order.phone || order.rawPhone || (kind === "inbound" ? v.system__caller_id : "") || v.system__called_number || "");
  return {
    ext_id: call.conversationId || data.conversation_id,
    kind,
    direction: kind === "inbound" ? "in" : "out",
    persona: String(v.persona || (kind === "inbound" ? "stela" : "elena")),
    shop: order.site || order.shop || (kind === "feedback" ? "bg" : ""),
    order_id: ctx.orderId ?? order.platformId ?? null,
    order_no: String(order.orderNo ?? v.order_number ?? ""),
    phone,
    name: String(order.name || v.customer_name || ""),
    started_at: start.toISOString(),
    duration_secs: secs,
    answered: true,
    talked,
    attempt: ctx.attempt || order.attempts || null,
    manual: Boolean(order.manual),
    outcome,
    summary: String(f.summary || call.summary || "").slice(0, 3000),
    transcript: lines,
    fields: call.fields || {},
    upsell,
    upsell_eur: kind === "confirm" && outcome === "confirmed" ? upsellEur(upsell) : 0,
    sale_eur: sale?.eur || 0,
    sale: sale?.sale || null,
    flags,
    cost: Number(meta.cost) || null,
    has_audio: data.has_audio !== false && secs !== 0,
    agent_id: call.agentId || data.agent_id || "",
    ...(ctx.review ? { review: ctx.review } : {}),
  };
}

/** A callback nobody answered: it never reached ElevenLabs, so only we know about it. */
export function noAnswerRecord({ key, kind, order = {}, orderId = null, attempt, startedAt, outcome = "no-answer", persona = "" }) {
  return {
    ext_id: `na:${String(key).replace(/[^\w:./@-]/g, "")}:${attempt || 1}`.slice(0, 120),
    kind,
    direction: "out",
    persona,
    shop: order.site || order.shop || "",
    order_id: orderId ?? order.platformId ?? null,
    order_no: String(order.orderNo ?? order.label ?? ""),
    phone: String(order.phone || order.rawPhone || ""),
    name: String(order.name || ""),
    started_at: new Date(startedAt || Date.now()).toISOString(),
    duration_secs: 0,
    answered: false,
    talked: false,
    attempt: attempt || 1,
    manual: Boolean(order.manual),
    outcome,
  };
}

/** Send calls to OrderDesk (never throws). */
export async function pushCalls(deps, calls) {
  const list = calls.filter((c) => c && c.ext_id);
  if (!list.length || !deps.platform?.enabled || !deps.platform.pushCalls) return null;
  try {
    return await deps.platform.pushCalls(list);
  } catch (err) {
    console.error("push calls failed", err.message);
    return { error: String(err.message).slice(0, 200) };
  }
}

/** The order/feedback/pickup record a call was about (for the phone, the order id, the attempt). */
export async function contextFor(store, v = {}) {
  const key = String(v.order_key || "");
  if (!key || key === "test") return {};
  const read = (k) => store.get(k, { type: "json" }).catch(() => null);
  if (key.startsWith("order/")) {
    const rec = (await read(key)) || (await read(key.replace(/^order\//, "done/")));
    return rec ? { order: rec, orderId: rec.platformId ?? null } : {};
  }
  if (key.startsWith("fb-") || key.startsWith("pk-")) {
    const rec = await read(key);
    if (!rec?.order) return {};
    const o = rec.order;
    // Pickup records hold OrderDesk's order (its id); feedback records come from Middleware/ConvertBuilder (no OrderDesk id).
    return { order: { ...o, orderNo: o.orderNo ?? o.label ?? rec.label, attempts: rec.tries }, orderId: key.startsWith("pk-") ? (o.id ?? null) : null };
  }
  return {};
}

// ---------- asked by OrderDesk ----------

const listUrl = ({ cursor, after, size }) => {
  const q = new URLSearchParams({ page_size: String(size), call_start_after_unix: String(after) });
  if (cursor) q.set("cursor", cursor);
  return `${EL}/v1/convai/conversations?${q}`;
};

/**
 * One page of the call history (newest first): the calls of our agents since `days` ago, in OrderDesk's words,
 * with the coach's review if there is one. OrderDesk keeps asking with `next_cursor` until it is null.
 */
export async function historyPage({ store, env, fetchImpl = fetch }, { cursor = null, days = 60, size = 15 } = {}, now = new Date()) {
  const key = env("ELEVENLABS_API_KEY");
  if (!key) throw new Error("ELEVENLABS_API_KEY липсва");
  const ours = new Set(["EL_AGENT_ID", "EL_FEEDBACK_AGENT_ID", "EL_INBOUND_AGENT_ID"].map((k) => env(k)).filter(Boolean));
  const after = Math.floor(now.getTime() / 1000) - Math.max(1, Math.min(365, Number(days) || 60)) * 86400;
  const res = await fetchImpl(listUrl({ cursor, after, size }), { headers: { "xi-api-key": key }, signal: AbortSignal.timeout(10000) });
  if (!res.ok) throw new Error(`ElevenLabs conversations: ${res.status}`);
  const list = await res.json();
  const items = (list.conversations || []).filter((c) => !ours.size || ours.has(c.agent_id)).filter((c) => !["in-progress", "processing", "initiated"].includes(c.status));
  const calls = [];
  // Five at a time: fast enough for a page, gentle with the API.
  for (let i = 0; i < items.length; i += 5) {
    const part = await Promise.all(
      items.slice(i, i + 5).map(async (c) => {
        const r = await fetchImpl(`${EL}/v1/convai/conversations/${encodeURIComponent(c.conversation_id)}`, { headers: { "xi-api-key": key }, signal: AbortSignal.timeout(10000) }).catch(() => null);
        if (!r?.ok) return null;
        const data = await r.json().catch(() => null);
        if (!data) return null;
        const payload = { type: "post_call_transcription", data };
        const v = data.conversation_initiation_client_data?.dynamic_variables || {};
        if (privatePickupTest(v)) return null;
        const ctx = await contextFor(store, v);
        const start = Number(data.metadata?.start_time_unix_secs) ? new Date(data.metadata.start_time_unix_secs * 1000) : now;
        const rv = await store.get(`review/${sofiaDay(start)}/${c.conversation_id}`, { type: "json" }).catch(() => null);
        return callRecord(payload, { ...ctx, review: rv?.review || undefined }, now);
      }),
    );
    calls.push(...part.filter(Boolean));
  }
  return { calls, next_cursor: list.has_more && list.next_cursor ? list.next_cursor : null, scanned: (list.conversations || []).length };
}

/** A call's recording from ElevenLabs (mp3), for OrderDesk's player. */
export async function audioOf({ env, fetchImpl = fetch }, conversationId) {
  return fetchImpl(`${EL}/v1/convai/conversations/${encodeURIComponent(conversationId)}/audio`, { headers: { "xi-api-key": env("ELEVENLABS_API_KEY") || "" }, signal: AbortSignal.timeout(20000) });
}
