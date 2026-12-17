// Read the scheduler's current state. Never run a queue, backfill, contact
// an integration or return whole records when the dashboard refreshes.
import { getSettings } from "./store.mjs";
import { BG_HOURS, inCallingHours, normalizePhoneBG } from "./format.mjs";
import { ALEKSANDRA_VOICES } from "./persona.mjs";
import { PICKUP_DAY } from "./pickup-calls.mjs";
import { alreadyCalled } from "./feedback-callbacks.mjs";

const json = { type: "json" };
const maxRows = 50;
const sofia = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Sofia", year: "numeric", month: "2-digit", day: "2-digit" });
const names = { alexandra: "Александра", monica: "Моника", milena: "Милена" };
// Manual orders use T + the sequence in OrderDesk. Never echo a phone-sized
// identifier or a free-form label supplied by a store.
const reference = value => /^T?\d{1,7}$/.test(String(value)) ? String(value) : null;
const timestamp = value => typeof value === "string" && /^\d{4}-\d\d-\d\dT/.test(value) && Number.isFinite(Date.parse(value))
  ? new Date(value).toISOString() : null;
const byTime = (a, b) => a && b ? a.localeCompare(b) : Number(!a) - Number(!b);
const inactive = new Set(["done", "gave_up", "needs_mitko", "skipped", "failed", "no_answer", "held", "blocked", "stopped", "cancelled", "canceled"]);

// 'due' is the agreed date, not permission to call. The queue checks the
// original request and permission again before starting any callback.
async function promiseRow(store, rec, now, settings) {
  const label = reference(rec.label ?? rec.order?.label);
  const when = timestamp(rec.callbackDue);
  const result = { label, when, status: "blocked" };
  if (!label || !when || rec.blocked || rec.deskPilot || rec.status !== "done" ||
      sofia.format(new Date(when)) < sofia.format(now)) return result;
  const [mark, previous] = await Promise.all([
    alreadyCalled(store, label, rec.order?.phone),
    store.get("feedback/fb-" + label, json),
  ]);
  if (mark?.doNotCall || previous?.doNotCall || previous?.sideEffect) return result;
  result.status = settings.datedOnly || settings.paused || settings.feedbackPaused ? "paused" : Date.parse(when) <= +now ? "due" : "scheduled";
  return result;
}

// Bound fan-out and work per refresh. An unavailable or incomplete section
// must not look like an empty queue, even when the remaining sections load.
async function section(store, prefix, kind, now, settings) {
  const rows = [], promises = [];
  const counts = { waiting: 0, calling: 0 };
  if (kind === "feedback") counts.ready = 0;
  if (kind === "confirm") counts.manual = 0;
  let partial = false;
  const deadline = Date.now() + 5000;
  try {
    const { blobs } = await store.list({ prefix });
    // fb-called/* records are hashed opt-out markers, not queue entries.
    const keys = blobs.filter(({ key }) => kind === "confirm" || !key.includes("/"));
    let cursor = 0;
    async function readNext() {
      while (cursor < keys.length) {
        if (Date.now() >= deadline) { partial = true; break; }
        const { key } = keys[cursor++];
        const rec = await store.get(key, json);
        if (!rec) continue; // moved to the archive after the list request
        const orderCall = kind === "confirm";
        const state = orderCall ? (rec.state === "queued" ? "waiting" : rec.state) : rec.status;
        if (kind === "feedback" && rec.callbackDue && !rec.callbackStarted)
          promises.push(await promiseRow(store, rec, now, settings));
        if (inactive.has(state)) continue;
        if (!(state === "calling" || state === "waiting" || (state === "ready" && kind === "feedback"))) {
          partial = true;
          continue;
        }
        const manual = orderCall && !!rec.manual;
        const at = state === "calling" ? (orderCall ? rec.callingSince : rec.startedAt)
          : orderCall ? rec.nextAttemptAt : rec.notBefore || rec.queuedAt;
        const order = orderCall ? rec.orderNo : kind === "feedback" ? rec.label ?? rec.order?.label : rec.order?.orderNo;
        const attempts = orderCall ? rec.attempts : rec.tries;
        counts[state]++;
        if (manual) counts.manual++;
        rows.push({ kind, order: reference(order), at: timestamp(at), state, manual,
          attempts: Number.isSafeInteger(attempts) && attempts >= 0 && attempts < 100 ? attempts : 0 });
      }
    }
    await Promise.all(Array.from({ length: Math.min(4, keys.length) }, () =>
      readNext().catch(() => { partial = true; })));
  } catch {
    partial = true;
  }
  if (partial) for (const key of Object.keys(counts)) counts[key] = null;
  return { counts, rows, promises, partial };
}

export async function deskStatus({ store, config }, now = new Date()) {
  const settings = await getSettings(store);
  const [orders, pickup, feedback] = await Promise.all([
    section(store, "order/", "confirm", now, settings),
    section(store, "pk-", "pickup", now, settings),
    section(store, "fb-", "feedback", now, settings),
  ]);
  const queues = [...orders.rows, ...pickup.rows, ...feedback.rows];
  const rank = { calling: 0, waiting: 1, ready: 2 };
  queues.sort((a, b) => rank[a.state] - rank[b.state] || byTime(a.at, b.at) ||
    (a.order || "").localeCompare(b.order || ""));
  const promises = feedback.promises.sort((a, b) => byTime(a.when, b.when) ||
    (a.label || "").localeCompare(b.label || ""));
  const mode = settings.mode || config.mode;
  const voice = ALEKSANDRA_VOICES.find(v => v.id === settings.aleksandraVoiceId);
  const test = String(config.testPhone || "").replace(/[\s().-]/g, "");
  const phone = /^((0|00359|[+]?359)[2-9]\d{7,8}|(8[789]|9[89])\d{7})$/.test(test) && normalizePhoneBG(test);
  return {
    asOf: now.toISOString(),
    ...(settings.datedOnly ? {scheduledDay:settings.datedOnly.day,scheduledCount:settings.datedOnly.count} : {}),
    paused: !!settings.paused, orderPaused: !!config.pausedByEnv,
    mode: ["live", "test", "off"].includes(mode) ? mode : "off",
    ready: !!config.ready, open: inCallingHours(BG_HOURS, now), hours: BG_HOURS,
    voice: voice?.key ?? (settings.aleksandraVoiceId ? "unknown" : "off"),
    voices: ALEKSANDRA_VOICES.map(v => ({ id: v.key, label: names[v.key] || v.label })),
    testLast4: phone ? phone.slice(-4) : null,
    orders: orders.counts,
    pickup: { on: !!settings.pickupOn, day: Number.isInteger(settings.pickupDay) && settings.pickupDay >= 2 &&
      settings.pickupDay <= 9 ? settings.pickupDay : PICKUP_DAY, ...pickup.counts },
    feedback: { on: !!settings.feedbackOn, paused: !!settings.feedbackPaused, ...feedback.counts },
    queues: queues.slice(0, maxRows), promises: promises.slice(0, maxRows),
    partial: orders.partial || pickup.partial || feedback.partial,
    more: queues.length > maxRows || promises.length > maxRows,
  };
}
