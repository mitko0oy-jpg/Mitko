// Кол център in OrderDesk: every call goes there in OrderDesk's words (lib/calls-push.mjs).
import test from "node:test";
import assert from "node:assert/strict";
import { memoryStore } from "../lib/store.mjs";
import { callRecord, callKind, feedbackSale, historyPage, upsellEur } from "../lib/calls-push.mjs";
import { syncOrders, runDueCalls, handleWebhook } from "../lib/engine.mjs";
import { reviewPending, saveReview, sofiaDay } from "../lib/coach.mjs";

const T0 = new Date("2026-11-12T10:00:00Z"); // 12:00 Sofia
const min = (n) => new Date(T0.getTime() + n * 60_000);
const env = (vars) => (k) => vars[k] ?? "";

const payload = (id, vars, dc = {}, extra = {}) => ({
  type: "post_call_transcription",
  data: {
    conversation_id: id,
    agent_id: "agent_main",
    transcript: [
      { role: "agent", message: "Здравейте, обаждам се за поръчката ви.", time_in_call_secs: 0 },
      { role: "user", message: "Да, слушам.", time_in_call_secs: 4 },
      { role: "agent", message: "", time_in_call_secs: 6 },
    ],
    metadata: { start_time_unix_secs: Math.floor(min(1).getTime() / 1000), call_duration_secs: 74.6, cost: 410 },
    has_audio: true,
    analysis: { data_collection_results: Object.fromEntries(Object.entries(dc).map(([k, v]) => [k, { value: v }])), transcript_summary: "Обобщение." },
    conversation_initiation_client_data: { dynamic_variables: vars },
    ...extra,
  },
});

function fakePlatform() {
  const pushed = [];
  const reviews = [];
  return {
    pushed,
    reviews,
    platform: {
      enabled: true,
      async pushCalls(calls) {
        pushed.push(...calls);
        return { ok: true, saved: calls.length };
      },
      async pushReview(id, review) {
        reviews.push({ id, review });
        return { ok: true };
      },
      async report() {
        return { ok: true };
      },
      async calling() {
        return { ok: true };
      },
    },
  };
}

test("the kind of call from its variables", () => {
  assert.equal(callKind({ order_key: "order/bg/1" }), "confirm");
  assert.equal(callKind({ order_key: "order/bg/1", test: "yes" }), "test");
  assert.equal(callKind({ order_key: "test" }), "test");
  assert.equal(callKind({ campaign: "feedback", order_key: "fb-1" }), "feedback");
  assert.equal(callKind({ campaign: "pickup", order_key: "pk-1-x" }), "pickup");
  assert.equal(callKind({ system__caller_id: "+359888" }), "inbound");
});

test("a confirmation call: transcript with seconds, the upsell from the price list, the order id", () => {
  const r = callRecord(
    payload("conv_1", { order_key: "order/bg/1703", persona: "aleksandra", order_number: "1703" }, { outcome: "confirmed", upsell: "one_box" }),
    { order: { site: "bg", orderNo: 1703, phone: "+359888123456", name: "Мария Петрова", attempts: 2, platformId: 55 }, orderId: 55, outcome: "confirmed" },
  );
  assert.equal(r.ext_id, "conv_1");
  assert.equal(r.kind, "confirm");
  assert.equal(r.direction, "out");
  assert.equal(r.persona, "aleksandra");
  assert.equal(r.order_id, 55);
  assert.equal(r.order_no, "1703");
  assert.equal(r.phone, "+359888123456");
  assert.equal(r.attempt, 2);
  assert.equal(r.duration_secs, 75);
  assert.equal(r.started_at, min(1).toISOString());
  assert.equal(r.talked, true);
  assert.equal(r.upsell_eur, 4.9);
  assert.equal(upsellEur("two_boxes"), 9.8);
  assert.deepEqual(r.transcript, [
    { r: "a", t: "Здравейте, обаждам се за поръчката ви.", s: 0 },
    { r: "c", t: "Да, слушам.", s: 4 },
  ]);
  assert.equal(r.cost, 410);
  assert.equal(r.has_audio, true);
  // Voicemail: the greeting is "the customer", but nobody talked.
  assert.equal(callRecord(payload("conv_2", { order_key: "order/bg/1" }, { outcome: "voicemail" })).talked, false);
});

test("a feedback call: a new order with its total, a promised call, a side effect", () => {
  assert.deepEqual(feedbackSale({ reorder_pack: "3", extras: "мляко" }), { eur: 30.7, sale: { pack: "3", extras: ["milk"], text: "три гела + златно мляко" } });
  assert.deepEqual(feedbackSale({ reorder_pack: "3", extras: "patches" }, undefined, { delivery_text: "до адреса Ви в Русе" }), { eur: 25.8, sale: { pack: "3", extras: ["patches"], text: "три гела + пакет дванайсет лепенки за стави и мускули" } });
  assert.equal(feedbackSale({ reorder_pack: "5" }), null, "five gels are not offered any more");
  const r = callRecord(payload("conv_3", { campaign: "feedback", order_key: "fb-1649", order_number: "1649", customer_name: "Иван" }, { fb_outcome: "reorder", fb_reorder_pack: "3", fb_extras: "patches", fb_satisfaction: "5" }), {
    order: { phone: "+359887000111", orderNo: "1649" },
    outcome: "reorder",
  });
  assert.equal(r.kind, "feedback");
  assert.equal(r.sale_eur, 24.8);
  assert.equal(r.order_id, null, "feedback orders come from Middleware – no OrderDesk id");
  const s = callRecord(payload("conv_4", { campaign: "feedback", order_key: "fb-1650" }, { fb_outcome: "side_effect", fb_side_effect: true }), { outcome: "side_effect", callbackDue: "2026-12-01T09:00:00.000Z" });
  assert.equal(s.flags.side_effect, true);
  assert.equal(s.flags.callback_due, "2026-12-01T09:00:00.000Z");
  assert.equal(s.sale_eur, 0);
});

test("an incoming call to Стела: the caller's number, needs a person", () => {
  const r = callRecord(payload("conv_5", { system__caller_id: "+359899111222" }, { intent: "complaint", needs_human: true }));
  assert.equal(r.kind, "inbound");
  assert.equal(r.direction, "in");
  assert.equal(r.persona, "stela");
  assert.equal(r.phone, "+359899111222");
  assert.equal(r.outcome, "complaint");
  assert.deepEqual(r.flags, { needs_human: true, complaint: true });
});

test("the webhook sends the call to OrderDesk; a Zadarma callback nobody answered too", async () => {
  const store = memoryStore();
  const p = fakePlatform();
  const orders = [];
  let conv = 0;
  const deps = {
    store,
    platform: p.platform,
    cb: { fetchNewOrders: async () => orders, isStillPending: async () => true },
    call: async () => ({ conversationId: `conv_${++conv}` }),
    notify: async () => {},
    config: { mode: "live", hours: "09:00-21:00", shopName: "BeeVenom", deliveryDays: "1-2 дни" },
  };
  await syncOrders(deps, T0);
  orders.push({ site: "bg", orderNo: 1703, platformId: 77, createdAt: min(1).toISOString(), name: "Мария Петрова", phone: "0888 123 456", items: [], total: 24.4 });
  await syncOrders(deps, min(2));
  await runDueCalls(deps, min(2));
  await handleWebhook(deps, payload("conv_1", { order_key: "order/bg/1703", test: "no" }, { outcome: "confirmed", upsell: "two_boxes" }), min(4));
  assert.equal(p.pushed.length, 1);
  const c = p.pushed[0];
  assert.equal(c.ext_id, "conv_1");
  assert.equal(c.order_id, 77);
  assert.equal(c.outcome, "confirmed");
  assert.equal(c.phone, "+359888123456");
  assert.equal(c.upsell_eur, 9.8);
  assert.equal(c.attempt, 1);

  // A callback through Zadarma that nobody answered: "na:<order>:<attempt>".
  orders.push({ site: "bg", orderNo: 1704, platformId: 78, createdAt: min(5).toISOString(), name: "Петър", phone: "0888 123 457", items: [], total: 20 });
  deps.call = async () => ({ conversationId: null, route: "zadarma" });
  deps.callbackDisposition=async()=>({outcome:"no-answer",id:"123",seconds:0});
  await syncOrders(deps, min(6));
  await runDueCalls(deps, min(6));
  await runDueCalls(deps, min(16));
  const na = p.pushed.find((x) => x.ext_id.startsWith("na:"));
  assert.ok(na, "the missed callback is in OrderDesk");
  assert.equal(na.ext_id, "na:order/bg/1704:1");
  assert.equal(na.order_id, 78);
  assert.equal(na.talked, false);
  assert.equal(na.outcome, "no-answer");
});

test("the coach's review goes to OrderDesk too", async () => {
  const store = memoryStore();
  await saveReview(store, { conversationId: "conv_9", transcript: "Асистент: Здравейте\nКлиент: Да", outcome: "confirmed", variables: { order_key: "order/bg/1" } }, T0);
  const p = fakePlatform();
  const answer = { natural: 4, clear: 5, correct: 2, issues: [{ kind: "wrong_fact", quote: "20 евро", fix: "24,40 евро" }], good: [] };
  const fetchImpl = async () => Response.json({ content: [{ type: "text", text: JSON.stringify(answer) }] });
  const ctx = { store, env: env({ ANTHROPIC_API_KEY: "k", ANTHROPIC_BASE_URL: "https://gw.example/anthropic" }), fetchImpl, onReview: (id, review) => p.platform.pushReview(id, review) };
  assert.deepEqual(await reviewPending(ctx, T0), { reviewed: 1 });
  assert.equal(p.reviews.length, 1);
  assert.equal(p.reviews[0].id, "conv_9");
  assert.equal(p.reviews[0].review.correct, 2);
  assert.equal(p.reviews[0].review.issues[0].kind, "wrong_fact");
});

test("history for OrderDesk: our agents' calls, page by page, with the review", async () => {
  const store = memoryStore();
  const start = Math.floor(min(-60).getTime() / 1000);
  await store.setJSON(`review/${sofiaDay(min(-60))}/conv_h1`, { review: { natural: 5, clear: 4, correct: 5, issues: [], good: [] } });
  await store.setJSON("done/bg/1703", { site: "bg", orderNo: 1703, platformId: 77, phone: "+359888123456", name: "Мария", attempts: 1 });
  const seen = [];
  const fetchImpl = async (url, init) => {
    seen.push(String(url));
    assert.equal(init.headers["xi-api-key"], "el-key");
    const u = new URL(url);
    if (u.pathname === "/v1/convai/conversations") {
      assert.equal(u.searchParams.get("page_size"), "15");
      return Response.json({
        conversations: [
          { conversation_id: "conv_h1", agent_id: "agent_main", status: "done" },
          { conversation_id: "conv_other", agent_id: "someone_else", status: "done" },
          { conversation_id: "conv_live", agent_id: "agent_main", status: "in-progress" },
        ],
        has_more: true,
        next_cursor: "c2",
      });
    }
    if (u.pathname === "/v1/convai/conversations/conv_h1") {
      return Response.json({ ...payload("conv_h1", { order_key: "order/bg/1703" }, { outcome: "confirmed" }).data, metadata: { start_time_unix_secs: start, call_duration_secs: 60 } });
    }
    return new Response("{}", { status: 404 });
  };
  const page = await historyPage({ store, env: env({ ELEVENLABS_API_KEY: "el-key", EL_AGENT_ID: "agent_main" }), fetchImpl }, { days: 30 }, T0);
  assert.equal(page.next_cursor, "c2");
  assert.equal(page.scanned, 3);
  assert.equal(page.calls.length, 1, "only our agents, only finished calls");
  const c = page.calls[0];
  assert.equal(c.ext_id, "conv_h1");
  assert.equal(c.order_id, 77, "the order from the finished record");
  assert.equal(c.phone, "+359888123456");
  assert.equal(c.review.clear, 4);
  assert.ok(seen[0].includes(`call_start_after_unix=${Math.floor(T0.getTime() / 1000) - 30 * 86400}`));
});
