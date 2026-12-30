// Кол център (/kol-centar/): the calls of the AI agents and the SMS to customers in one place.
// The agent (mitko-obazhdania, poruchki-agent/) sends every call here when it ends (POST /api/agent/calls),
// its coach's review later (POST /api/agent/calls/review), and the history from ElevenLabs on request
// (POST /api/calls/history → the agent's /api/history). Recordings stay in ElevenLabs: /api/calls/:id/audio
// asks the agent, which holds the ElevenLabs key. Transcripts and summaries are cleared after 90 days.
import { one, q } from "./db.mts";
import { companyId, ENV_COMPANY } from "./tenant.mts";
import { env, HttpError, notFound } from "./http.mts";
import { phoneKey } from "./match.mts";
import { PRICE_PER_PART, smsParts } from "./sms.mts";
import { callSupervisor, criticalIssues, issueNames } from "./call-supervisor.mts";
import { addDays, daysBetween, isDay } from "./dates.mts";

const fail = (m: string) => new HttpError(400, "calls", m);

export const KINDS = ["confirm", "inbound", "feedback", "pickup", "test", "other"] as const;
/** Outcomes that mean nobody talked (the same list as the agent's RETRY_OUTCOMES, plus „no_answer“). */
export const NO_TALK = new Set(["voicemail", "no_conversation", "busy", "no-answer", "no_answer", "unknown_noanswer", ""]);
/** Outcomes a person should look at, whatever the kind of call. */
const ATTENTION_OUTCOMES = ["needs_human", "side_effect", "unhappy", "unclear_order", "complaint", "unknown"];
/** Kept after 90 days (numbers for the reports, no free text). */
const KEEP_FIELDS = ["outcome", "fb_outcome", "pk_outcome", "satisfaction", "fb_satisfaction", "uses_product", "fb_uses_product", "reorder_pack", "fb_reorder_pack", "intent", "upsell"];

const s = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/\u0000/g, "").trim().slice(0, max) : typeof v === "number" ? String(v).slice(0, max) : "");
const word = (v: unknown, max = 40) => s(v, max).toLowerCase().replace(/[^\p{L}\p{N}_:.-]/gu, "");
const bool = (v: unknown) => v === true || v === "true" || v === 1 || v === "1";
const numIn = (v: unknown, min: number, max: number): number | null => {
  const n = Number(v);
  return Number.isFinite(n) && n >= min && n <= max ? n : null;
};
const round2 = (x: number) => Math.round((Number(x) || 0) * 100) / 100;

export type CallInput = Record<string, any>;

function cleanTranscript(v: unknown) {
  if (!Array.isArray(v)) return null;
  const out: { r: "a" | "c"; t: string; s: number | null }[] = [];
  let total = 0;
  for (const m of v.slice(0, 500)) {
    const t = s(m?.t ?? m?.text ?? m?.message, 3000);
    if (!t) continue;
    const r = m?.r === "c" || m?.role === "user" || m?.role === "c" ? "c" : "a";
    total += t.length;
    if (total > 80_000) break;
    out.push({ r, t, s: numIn(m?.s ?? m?.time_in_call_secs, 0, 36000) });
  }
  return out.length ? out : null;
}

function cleanFields(v: unknown) {
  const out: Record<string, string | number | boolean> = {};
  if (!v || typeof v !== "object" || Array.isArray(v)) return out;
  for (const [k, raw] of Object.entries(v).slice(0, 80)) {
    const key = word(k, 60);
    if (!key) continue;
    if (typeof raw === "boolean" || (typeof raw === "number" && Number.isFinite(raw))) out[key] = raw;
    else if (typeof raw === "string" && raw.trim()) out[key] = raw.trim().slice(0, 800);
  }
  return out;
}

export function cleanReview(v: unknown) {
  if (!v || typeof v !== "object") return null;
  const r = v as any;
  const score = (x: unknown) => {
    const n = Math.round(Number(x));
    return n >= 1 && n <= 5 ? n : null;
  };
  const review = {
    natural: score(r.natural),
    clear: score(r.clear),
    correct: score(r.correct),
    issues: (Array.isArray(r.issues) ? r.issues : []).slice(0, 6).map((i: any) => ({ kind: word(i?.kind, 30) || "other", quote: s(i?.quote, 200), fix: s(i?.fix, 400) })),
    good: (Array.isArray(r.good) ? r.good : []).slice(0, 3).map((g: unknown) => s(g, 240)).filter(Boolean),
  };
  return review.natural || review.clear || review.correct || review.issues.length ? review : null;
}

/** What the agent sends, checked and trimmed. */
export function cleanCall(c: CallInput) {
  const ext = s(c?.ext_id ?? c?.conversation_id, 120);
  if (!/^[\w:./@-]{3,120}$/.test(ext)) throw fail("ext_id липсва или е невалиден.");
  const started = new Date(c?.started_at);
  const t = started.getTime();
  if (!Number.isFinite(t) || t < Date.now() - 400 * 86400000 || t > Date.now() + 86400000) throw fail("started_at липсва или е невалиден.");
  const kind = (KINDS as readonly string[]).includes(c?.kind) ? c.kind : "other";
  const direction = c?.direction === "in" || (c?.direction == null && kind === "inbound") ? "in" : "out";
  const flagsIn = c?.flags && typeof c.flags === "object" ? c.flags : {};
  const failed = (Array.isArray(flagsIn.failed_checks) ? flagsIn.failed_checks : []).slice(0, 12).map((x: unknown) => word(x, 60)).filter(Boolean);
  const flags: Record<string, unknown> = {};
  for (const k of ["needs_human", "side_effect", "complaint", "health", "do_not_call"]) if (bool(flagsIn[k])) flags[k] = true;
  if (failed.length) flags.failed_checks = failed;
  const callbackDue = new Date(flagsIn.callback_due);
  if (Number.isFinite(callbackDue.getTime())) flags.callback_due = callbackDue.toISOString();
  const saleText = c?.sale && typeof c.sale === "object" && !Array.isArray(c.sale) ? JSON.stringify(c.sale) : "";
  const sale = saleText && saleText.length <= 2000 ? JSON.parse(saleText) : null;
  const phone = s(c?.phone, 40);
  const answered = c?.answered === undefined ? true : bool(c.answered);
  const outcome = word(c?.outcome, 40);
  const secs = numIn(c?.duration_secs, 0, 36000);
  // Without „talked“: someone talked if there is an outcome that is not a no-talk one (and the call lasted, when we know how long).
  const talked = answered && (c?.talked === undefined ? !NO_TALK.has(outcome) && (secs === null || secs > 0) : bool(c.talked));
  return {
    ext_id: ext,
    kind,
    direction,
    persona: word(c?.persona, 20),
    shop: s(c?.shop, 40) || null,
    order_id: numIn(c?.order_id, 1, Number.MAX_SAFE_INTEGER),
    order_no: s(c?.order_no, 40),
    phone,
    phone_key: phoneKey(phone),
    name: s(c?.name, 120),
    started_at: started.toISOString(),
    duration_secs: secs === null ? null : Math.round(secs),
    answered,
    talked,
    attempt: numIn(c?.attempt, 1, 50),
    manual: bool(c?.manual),
    outcome,
    summary: s(c?.summary, 3000),
    transcript: cleanTranscript(c?.transcript),
    fields: cleanFields(c?.fields),
    upsell: word(c?.upsell, 40),
    upsell_eur: round2(numIn(c?.upsell_eur, 0, 10000) ?? 0),
    sale_eur: round2(numIn(c?.sale_eur, 0, 100000) ?? 0),
    sale,
    flags,
    review: cleanReview(c?.review),
    cost: numIn(c?.cost, 0, 1e7),
    has_audio: bool(c?.has_audio),
    agent_id: s(c?.agent_id, 80),
  };
}

type Clean = ReturnType<typeof cleanCall>;

/** The order the call was about: the id the agent knows, else by number and phone, else an order taken in this call. */
async function linkOrder(c: Clean) {
  const cid = companyId();
  const base = `SELECT o.id, o.shop, o.order_no, o.phone, o.customer_name, o.source, o.total_eur, o.ordered_at FROM orders o JOIN shops s ON s.id = o.shop WHERE s.company_id = ${cid}`;
  if (c.order_id) {
    const o = await one<any>(`${base} AND o.id = $1`, [c.order_id]);
    if (o) return o;
    c.order_id = null;
  }
  if (c.phone_key.length !== 9) return null;
  const byPhone = `right(regexp_replace(o.phone, '\\D', '', 'g'), 9) = $1`;
  if (c.order_no) {
    // The same number can be in two shops (and a held duplicate has it too): the call's shop first, then not a duplicate.
    const o = await one<any>(
      `${base} AND ${byPhone} AND (o.order_no = $2 OR o.order_no = 'MW' || $2)
        ORDER BY (o.shop = $3) DESC, (o.order_no = $2) DESC, (o.stage = 'duplicate') ASC, o.ordered_at DESC LIMIT 1`,
      [c.phone_key, c.order_no, c.shop || ""],
    );
    if (o) return o;
  }
  // An incoming call in which Стела took an order: the phone order made during (or right after) the call.
  if (c.kind === "inbound") {
    const end = new Date(Date.parse(c.started_at) + ((c.duration_secs || 0) + 3600) * 1000).toISOString();
    const o = await one<any>(
      `${base} AND ${byPhone} AND o.source = 'phone' AND o.ordered_at BETWEEN $2::timestamptz - interval '2 minutes' AND $3::timestamptz ORDER BY o.ordered_at LIMIT 1`,
      [c.phone_key, c.started_at, end],
    );
    if (o) return { ...o, takenInCall: true };
  }
  return null;
}

/** Save one call (the same ext_id again updates it; a review or transcript already here is kept if the new one has none). */
export async function saveCall(input: CallInput) {
  const c = cleanCall(input);
  const o = await linkOrder(c);
  if (o) {
    c.order_id = Number(o.id);
    c.shop ||= o.shop;
    c.order_no ||= o.order_no || "";
    if (!c.phone) {
      c.phone = o.phone || "";
      c.phone_key = phoneKey(c.phone);
    }
    c.name ||= o.customer_name || "";
    if (o.takenInCall && !(c.sale_eur > 0)) {
      c.sale_eur = round2(Number(o.total_eur) || 0);
      c.sale = { kind: "phone_order", order_id: Number(o.id), order_no: o.order_no };
    }
  }
  const cols = [
    "company_id", "ext_id", "kind", "direction", "persona", "shop", "order_id", "order_no", "phone", "phone_key", "name", "started_at", "duration_secs",
    "answered", "talked", "attempt", "manual", "outcome", "summary", "transcript", "fields", "upsell", "upsell_eur", "sale_eur", "sale", "flags", "review", "cost", "has_audio", "agent_id",
  ];
  const vals = [
    companyId(), c.ext_id, c.kind, c.direction, c.persona, c.shop, c.order_id, c.order_no, c.phone, c.phone_key, c.name, c.started_at, c.duration_secs,
    c.answered, c.talked, c.attempt, c.manual, c.outcome, c.summary, c.transcript ? JSON.stringify(c.transcript) : null, JSON.stringify(c.fields), c.upsell, c.upsell_eur, c.sale_eur,
    c.sale ? JSON.stringify(c.sale) : null, JSON.stringify(c.flags), c.review ? JSON.stringify(c.review) : null, c.cost, c.has_audio, c.agent_id,
  ];
  const keep = new Set(["company_id", "ext_id"]);
  const sets = cols
    .filter((k) => !keep.has(k))
    .map((k) => {
      if (k === "kind") return "kind = CASE WHEN calls.kind = 'test' THEN 'test' ELSE EXCLUDED.kind END";
      if (k === "review" || k === "transcript" || k === "sale" || k === "order_id" || k === "cost" || k === "duration_secs" || k === "attempt" || k === "shop") return `${k} = COALESCE(EXCLUDED.${k}, calls.${k})`;
      if (k === "upsell_eur" || k === "sale_eur") return `${k} = CASE WHEN EXCLUDED.${k} > 0 THEN EXCLUDED.${k} ELSE calls.${k} END`;
      if (k === "summary" || k === "name" || k === "order_no" || k === "phone" || k === "phone_key" || k === "persona" || k === "upsell" || k === "agent_id") return `${k} = CASE WHEN EXCLUDED.${k} <> '' THEN EXCLUDED.${k} ELSE calls.${k} END`;
      if (k === "fields" || k === "flags") return `${k} = calls.${k} || EXCLUDED.${k}`;
      // Once someone talked, a later copy of the same call (from the history) does not undo it.
      if (k === "has_audio" || k === "talked" || k === "answered" || k === "manual") return `${k} = calls.${k} OR EXCLUDED.${k}`;
      return `${k} = EXCLUDED.${k}`;
    });
  const row = await one<any>(
    `INSERT INTO calls (${cols.join(", ")}) VALUES (${cols.map((_, i) => `$${i + 1}`).join(", ")})
     ON CONFLICT (company_id, ext_id) DO UPDATE SET ${sets.join(", ")}, updated_at = now()
     RETURNING id, (xmax = 0) AS inserted`,
    vals,
  );
  return { id: Number(row.id), inserted: Boolean(row.inserted), order_id: c.order_id };
}

/** The coach's review, a few minutes after the call. */
export async function saveReview(extId: string, review: unknown) {
  const r = cleanReview(review);
  if (!r) throw fail("Празна оценка.");
  const row = await one<any>("UPDATE calls SET review = $3, updated_at = now() WHERE company_id = $1 AND ext_id = $2 RETURNING id", [companyId(), s(extId, 120), JSON.stringify(r)]);
  return { ok: Boolean(row), id: row ? Number(row.id) : null };
}

// ---------- reading ----------

/** "from"/"to" (Sofia days) → [from 00:00, the day after "to" 00:00) in Sofia, as SQL bounds. */
export function range(from?: string | null, to?: string | null) {
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Sofia" }).format(new Date());
  const f = isDay(from) ? from! : addDays(today, -6);
  const t = isDay(to) ? to! : today;
  return { from: f <= t ? f : t, to: f <= t ? t : f };
}
const RANGE_SQL = (col: string, a: number, b: number) => `${col} >= ($${a}::date)::timestamp AT TIME ZONE 'Europe/Sofia' AND ${col} < ($${b}::date + 1)::timestamp AT TIME ZONE 'Europe/Sofia'`;

// Test calls never wait for a person; a broken rule counts only when someone talked
// (ElevenLabs marks „ai_disclosed“ as failed on a 3-second call that never started).
export const ATTENTION_SQL = `(c.handled_at IS NULL AND c.kind <> 'test' AND (
  c.flags ? 'needs_human' OR c.flags ? 'side_effect' OR c.flags ? 'complaint' OR c.flags ? 'health' OR (c.talked AND jsonb_array_length(coalesce(c.flags->'failed_checks', '[]'::jsonb)) > 0)
  OR (c.talked AND (${criticalIssues.map(kind => `c.review->'issues' @> '[{"kind":"${kind}"}]'::jsonb`).join(" OR ")}))
  OR c.outcome IN (${ATTENTION_OUTCOMES.map((o) => `'${o}'`).join(", ")})
  OR (c.review IS NOT NULL AND least(coalesce((c.review->>'natural')::int, 5), coalesce((c.review->>'clear')::int, 5), coalesce((c.review->>'correct')::int, 5)) <= 2)))`;

/** The agent's own checks (evaluation criteria in ElevenLabs, poruchki-agent/agent/*.json), in words. */
const CHECKS: Record<string, string> = {
  ai_disclosed: "не каза, че е дигитална асистентка",
  no_pressure: "настояваше",
  prices_from_tools: "каза сума, която не е от инструмента",
  totals_from_variables: "смяташе сумата сама",
  no_health_claims: "здравно твърдение",
};

/** Why a call needs a person (shown under it). */
export function attentionReasons(c: any): string[] {
  const out: string[] = [];
  const f = c.flags || {};
  if (f.needs_human || c.outcome === "needs_human") out.push("иска човек");
  if (f.side_effect || c.outcome === "side_effect") out.push("спомена нежелана реакция");
  if (f.health) out.push("здраве / алергия");
  if (f.complaint || c.outcome === "complaint") out.push("оплакване");
  if (c.outcome === "unhappy") out.push("недоволен");
  if (c.outcome === "unclear_order") out.push("може би иска поръчка");
  if (c.outcome === "unknown") out.push("резултатът не е ясен");
  if (c.talked && f.failed_checks?.length) out.push(`агентът може да е нарушил: ${f.failed_checks.map((x: string) => CHECKS[x] || x).join(", ")}`);
  const r = c.review;
  if (c.talked && r?.issues) {
    for (const code of criticalIssues)
      if (r.issues.some((i:any) => i.kind === code)) out.push(issueNames[code]);
  }
  if (r && Math.min(r.natural ?? 5, r.clear ?? 5, r.correct ?? 5) <= 2) out.push("ниска оценка на разговора");
  return out;
}

const LIST_COLS = `c.id, c.ext_id, c.kind, c.direction, c.persona, c.shop, c.order_id, c.order_no, c.phone, c.name, c.started_at, c.duration_secs, c.answered, c.talked,
  c.attempt, c.manual, c.outcome, left(c.summary, 280) AS summary, c.upsell, c.upsell_eur::float AS upsell_eur, c.sale_eur::float AS sale_eur, c.flags,
  c.review, c.has_audio, c.handled_at, c.fields, o.stage AS order_stage, ${ATTENTION_SQL} AS attention`;

export async function listCalls(p: URLSearchParams) {
  const { from, to } = range(p.get("from"), p.get("to"));
  const params: unknown[] = [companyId(), from, to];
  const where = [`c.company_id = $1`, RANGE_SQL("c.started_at", 2, 3)];
  const add = (sql: string, v: unknown) => {
    params.push(v);
    where.push(sql.replace("?", `$${params.length}`));
  };
  const kind = p.get("kind");
  if (kind && (KINDS as readonly string[]).includes(kind)) add("c.kind = ?", kind);
  const dir = p.get("dir");
  if (dir === "in" || dir === "out") add("c.direction = ?", dir);
  const persona = word(p.get("persona"), 20);
  if (persona) add("c.persona = ?", persona);
  const shop = s(p.get("shop"), 40);
  if (shop) add("c.shop = ?", shop);
  const outcome = word(p.get("outcome"), 40);
  if (outcome) add("c.outcome = ?", outcome);
  const res = p.get("res");
  if (res === "talked") where.push("c.talked");
  if (res === "noanswer") where.push("NOT c.talked");
  if (res === "sale") where.push("(c.sale_eur > 0 OR c.upsell_eur > 0)");
  if (res === "upsell") where.push("c.upsell_eur > 0");
  if (p.get("attention") === "1") where.push(ATTENTION_SQL);
  if (p.get("reviewed") === "low") where.push("c.review IS NOT NULL AND least(coalesce((c.review->>'natural')::int, 5), coalesce((c.review->>'clear')::int, 5), coalesce((c.review->>'correct')::int, 5)) <= 3");
  const qq = s(p.get("q"), 60);
  if (qq) {
    const digits = qq.replace(/\D/g, "");
    params.push(`%${qq}%`);
    const ilike = `$${params.length}`;
    if (digits.length >= 4) {
      params.push(`%${digits.slice(-9)}%`);
      where.push(`(c.name ILIKE ${ilike} OR c.order_no ILIKE ${ilike} OR c.summary ILIKE ${ilike} OR c.phone_key LIKE $${params.length})`);
    } else where.push(`(c.name ILIKE ${ilike} OR c.order_no ILIKE ${ilike} OR c.summary ILIKE ${ilike})`);
  }
  const page = Math.max(0, Math.min(200, Math.trunc(Number(p.get("page")) || 0)));
  const per = 50;
  const [rows, cnt] = await Promise.all([
    q<any>(`SELECT ${LIST_COLS} FROM calls c LEFT JOIN orders o ON o.id = c.order_id WHERE ${where.join(" AND ")} ORDER BY c.started_at DESC LIMIT ${per} OFFSET ${page * per}`, params),
    one<any>(`SELECT count(*)::int AS n FROM calls c WHERE ${where.join(" AND ")}`, params),
  ]);
  return {
    from,
    to,
    page,
    per,
    total: cnt?.n || 0,
    calls: rows.map((r) => ({ ...r, id: Number(r.id), order_id: r.order_id ? Number(r.order_id) : null, reasons: r.attention ? attentionReasons(r) : [] })),
  };
}

/** One call: everything, the order, and the customer's other calls and SMS (one timeline). */
export async function callDetail(id: number) {
  const c = await one<any>(
    `SELECT c.*, c.upsell_eur::float AS upsell_eur, c.sale_eur::float AS sale_eur, c.cost::float AS cost, ${ATTENTION_SQL} AS attention,
            o.order_no AS o_no, o.stage AS o_stage, o.total_eur::float AS o_total, o.customer_name AS o_name, o.confirmed_by AS o_confirmed_by, sh.label AS shop_label
       FROM calls c LEFT JOIN orders o ON o.id = c.order_id LEFT JOIN shops sh ON sh.id = c.shop
      WHERE c.id = $1 AND c.company_id = $2`,
    [id, companyId()],
  );
  if (!c) throw notFound("Няма такъв разговор.");
  const key = c.phone_key;
  const [calls, sms] = await Promise.all([
    key.length === 9
      ? q<any>(`SELECT c.id, c.kind, c.direction, c.persona, c.started_at, c.duration_secs, c.talked, c.outcome, c.sale_eur::float AS sale_eur, c.upsell_eur::float AS upsell_eur FROM calls c WHERE c.company_id = $1 AND c.phone_key = $2 AND c.id <> $3 ORDER BY c.started_at DESC LIMIT 30`, [companyId(), key, id])
      : Promise.resolve([]),
    key.length === 9 ? smsRows({ phoneKey: key, limit: 30 }) : Promise.resolve([]),
  ]);
  return {
    call: {
      ...c,
      id: Number(c.id),
      order_id: c.order_id ? Number(c.order_id) : null,
      reasons: c.attention ? attentionReasons(c) : [],
      audio: c.has_audio && !String(c.ext_id).startsWith("na:") && agentReady(),
    },
    calls: calls.map((x) => ({ ...x, id: Number(x.id) })),
    sms,
  };
}

export async function setHandled(id: number, handled: boolean, who: string) {
  const r = await one<any>(
    `UPDATE calls SET handled_at = ${handled ? "now()" : "NULL"}, handled_by = $3 WHERE id = $1 AND company_id = $2 RETURNING id, handled_at`,
    [id, companyId(), handled ? who.slice(0, 120) : null],
  );
  if (!r) throw notFound("Няма такъв разговор.");
  return { id: Number(r.id), handled_at: r.handled_at };
}

// ---------- SMS (sent from OrderDesk: by hand, automatic, reminders to unfinished orders) ----------

const SMS_LABEL: Record<string, string> = {
  manual: "Ръчен",
  office1: "Чака в офис (1-во)",
  office2: "Последно напомняне",
  shipped: "Изпратена пратка",
  reorder: "Време за нова поръчка",
  "cart:manual": "Количка – ръчно",
  "cart:auto1": "Количка – 1-во напомняне",
  "cart:auto2": "Количка – 2-ро напомняне",
  "cart:auto3": "Количка – 3-то напомняне",
};
export const smsLabel = (t: string) => SMS_LABEL[t] || t;

/** An SMS line from the order history: "SMS до 0888…: текст" / "Автоматичен SMS (…) до …: текст" / "… не е изпратен: …". */
export function parseSmsEvent(text: string, info: any) {
  const failed = info?.ok === false || /не е изпратен/.test(text);
  const m = /^(?:Автоматичен SMS \([^)]*\) |SMS )до ([^:]+): ([\s\S]*)$/.exec(text);
  const body = m ? m[2] : failed ? text.replace(/^[^:]*:\s*/, "") : text;
  return { to: m ? m[1].trim() : "", text: body, ok: !failed };
}

async function smsRows(opt: { from?: string; to?: string; phoneKey?: string; type?: string; q?: string; limit?: number; offset?: number; shops?: string[] | null }) {
  const params: unknown[] = [companyId()];
  const oWhere = ["s.company_id = $1", "e.kind = 'sms'"];
  const lWhere = ["s.company_id = $1", "m.channel = 'sms'"];
  if (opt.from && opt.to) {
    params.push(opt.from, opt.to);
    oWhere.push(RANGE_SQL("e.at", params.length - 1, params.length));
    lWhere.push(RANGE_SQL("m.at", params.length - 1, params.length));
  }
  if (opt.shops) {
    params.push(opt.shops);
    oWhere.push(`o.shop = ANY($${params.length}::text[])`);
    lWhere.push(`l.shop = ANY($${params.length}::text[])`);
  }
  if (opt.phoneKey) {
    params.push(opt.phoneKey);
    oWhere.push(`right(regexp_replace(o.phone, '\\D', '', 'g'), 9) = $${params.length}`);
    lWhere.push(`right(regexp_replace(l.phone, '\\D', '', 'g'), 9) = $${params.length}`);
  }
  if (opt.q) {
    params.push(`%${opt.q}%`);
    oWhere.push(`(o.customer_name ILIKE $${params.length} OR o.phone ILIKE $${params.length} OR o.order_no ILIKE $${params.length} OR e.text ILIKE $${params.length})`);
    lWhere.push(`(l.name ILIKE $${params.length} OR l.phone ILIKE $${params.length} OR m.text ILIKE $${params.length})`);
  }
  let parts = [
    `SELECT 'o' || e.id AS id, e.at, 'order' AS src, e.order_id, o.order_no, o.shop, o.customer_name AS name, o.phone, e.text, e.info, coalesce(u.name, e.who) AS who,
            CASE WHEN e.info ? 'auto' THEN e.info->>'auto' ELSE 'manual' END AS type
       FROM order_events e JOIN orders o ON o.id = e.order_id JOIN shops s ON s.id = o.shop LEFT JOIN users u ON u.id = e.user_id
      WHERE ${oWhere.join(" AND ")}`,
    `SELECT 'l' || m.id AS id, m.at, 'cart' AS src, l.order_id, '' AS order_no, l.shop, l.name, l.phone, m.text,
            jsonb_build_object('ok', m.ok, 'error', m.error) AS info, u.name AS who, 'cart:' || m.step AS type
       FROM lead_messages m JOIN leads l ON l.id = m.lead_id JOIN shops s ON s.id = l.shop LEFT JOIN users u ON u.id = m.user_id
      WHERE ${lWhere.join(" AND ")}`,
  ];
  if (opt.type === "cart") parts = [parts[1]];
  else if (opt.type === "auto" || opt.type === "manual") parts = [parts[0]];
  const typeFilter = opt.type === "auto" ? "WHERE x.type <> 'manual'" : opt.type === "manual" ? "WHERE x.type = 'manual'" : "";
  const rows = await q<any>(`SELECT * FROM (${parts.join(" UNION ALL ")}) x ${typeFilter} ORDER BY x.at DESC LIMIT ${opt.limit ?? 100} OFFSET ${opt.offset ?? 0}`, params);
  return rows.map((r) => {
    const parsed = r.src === "order" ? parseSmsEvent(r.text, r.info) : { to: r.phone, text: r.text, ok: r.info?.ok !== false };
    const partsN = Number(r.info?.parts) || (parsed.ok ? smsParts(parsed.text).parts : 0);
    return {
      id: r.id,
      at: r.at,
      dir: "out",
      type: r.type,
      label: smsLabel(r.type),
      order_id: r.order_id ? Number(r.order_id) : null,
      order_no: r.order_no || "",
      shop: r.shop,
      name: r.name || "",
      phone: parsed.to || r.phone || "",
      text: parsed.text,
      ok: parsed.ok,
      error: parsed.ok ? "" : String(r.info?.error || (r.src === "order" ? r.text : "")).slice(0, 300),
      parts: parsed.ok ? partsN : 0,
      provider: ["mobica","zadarma"].includes(r.info?.provider) ? r.info.provider : "smsapi",
      cost: parsed.ok ? (["mobica","zadarma"].includes(r.info?.provider) ? Number(r.info.costEur) || 0 : round2(partsN * PRICE_PER_PART)) : 0,
      status: String(r.info?.status || ""),
      who: r.who || "",
    };
  });
}

/** For the dashboard's „Разходи“: the SMS sent in the period (orders and cart reminders) and the AI calls (ElevenLabs credits, not EUR). */
export async function smsCost(from: string, to: string, shops: string[] | null) {
  const rows = await smsRows({ from, to, shops, limit: 20000 });
  let sent = 0;
  let cost = 0;
  for (const r of rows) {
    if (!r.ok) continue;
    sent++;
    cost += r.cost;
  }
  return { sent, cost: round2(cost) };
}
export async function callsCost(from: string, to: string, shops: string[] | null) {
  const params: unknown[] = [companyId(), from, to];
  let shopSql = "";
  if (shops) {
    params.push(shops);
    shopSql = ` AND c.shop = ANY($4::text[])`;
  }
  const r = await one<any>(
    `SELECT count(*)::int AS n, count(*) FILTER (WHERE c.talked)::int AS talked, coalesce(sum(c.cost), 0)::float AS credits
       FROM calls c WHERE c.company_id = $1 AND c.kind <> 'test' AND ${RANGE_SQL("c.started_at", 2, 3)}${shopSql}`,
    params,
  );
  return { n: r?.n || 0, talked: r?.talked || 0, credits: Math.round(r?.credits || 0) };
}

export async function smsList(p: URLSearchParams) {
  const { from, to } = range(p.get("from"), p.get("to"));
  const type = ["auto", "manual", "cart"].includes(String(p.get("type"))) ? String(p.get("type")) : "";
  const qq = s(p.get("q"), 60);
  const page = Math.max(0, Math.min(200, Math.trunc(Number(p.get("page")) || 0)));
  const shop = s(p.get("shop"), 40);
  const shops = shop ? [shop] : null;
  const [list, all] = await Promise.all([smsRows({ from, to, shops, type, q: qq, limit: 50, offset: page * 50 }), smsRows({ from, to, shops, limit: 5000 })]);
  const by: Record<string, { label: string; n: number; failed: number; parts: number; cost: number }> = {};
  let sent = 0, failed = 0, parts = 0, cost = 0;
  for (const r of all) {
    const b = (by[r.type] ||= { label: r.label, n: 0, failed: 0, parts: 0, cost: 0 });
    if (r.ok) {
      sent++;
      b.n++;
      parts += r.parts;
      b.parts += r.parts;
      cost += r.cost;
      b.cost += r.cost;
    } else {
      failed++;
      b.failed++;
    }
  }
  for (const b of Object.values(by)) b.cost = round2(b.cost);
  return { from, to, page, sms: list, totals: { sent, failed, parts, cost: round2(cost), pricePerPart: PRICE_PER_PART }, byType: by, inbound: { connected: false } };
}

// ---------- the reports ----------

const SOFIA_PARTS = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Sofia", weekday: "short", hour: "2-digit", hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit" });
const DOW: Record<string, number> = { Mon: 0, Tue: 1, Wed: 2, Thu: 3, Fri: 4, Sat: 5, Sun: 6 };
function sofiaParts(d: Date) {
  const p = Object.fromEntries(SOFIA_PARTS.formatToParts(d).map((x) => [x.type, x.value]));
  return { day: `${p.year}-${p.month}-${p.day}`, dow: DOW[p.weekday] ?? 0, hour: Number(p.hour) % 24 };
}
const pct = (a: number, b: number) => (b ? Math.round((1000 * a) / b) / 10 : null);
const inc = (o: Record<string, number>, k: string, by = 1) => (o[k || "—"] = (o[k || "—"] || 0) + by);
const sat = (f: any) => {
  const m = String(f?.satisfaction ?? f?.fb_satisfaction ?? "").match(/[1-5]/);
  return m ? Number(m[0]) : null;
};
const ACCEPTED = new Set(["one_box", "two_boxes", "yes", "accepted", "bought"]);
const OFFERED = new Set([...ACCEPTED, "declined", "no", "refused", "offered"]);
const REORDER = new Set(["reorder"]);
const NOT_REACHABLE = new Set(["wrong_person", "wrong_number"]);

/** Everything the overview, upsell, repeat-order and quality tabs show for a period. */
export async function callStats(p: URLSearchParams) {
  const { from, to } = range(p.get("from"), p.get("to"));
  const shop = s(p.get("shop"), 40);
  const params: unknown[] = [companyId(), from, to];
  let shopSql = "";
  if (shop) {
    params.push(shop);
    shopSql = ` AND c.shop = $${params.length}`;
  }
  const rows = await q<any>(
    `SELECT c.id, c.kind, c.direction, c.persona, c.shop, c.order_id, c.order_no, c.name, c.started_at, c.duration_secs, c.answered, c.talked, c.outcome, c.upsell,
            c.upsell_eur::float AS upsell_eur, c.sale_eur::float AS sale_eur, c.fields, c.flags, c.review, c.cost::float AS cost, c.manual, ${ATTENTION_SQL} AS attention,
            o.stage AS stage
       FROM calls c LEFT JOIN orders o ON o.id = c.order_id
      WHERE c.company_id = $1 AND ${RANGE_SQL("c.started_at", 2, 3)}${shopSql}
      ORDER BY c.started_at LIMIT 20000`,
    params,
  );

  const total = { calls: 0, out: 0, in: 0, answered: 0, talked: 0, talkSecs: 0, cost: 0, attention: 0, sale: 0, upsell: 0 };
  const days: Record<string, { day: string; out: number; in: number; answered: number; talked: number; talkedOut: number }> = {};
  for (let d = from; d <= to; d = addDays(d, 1)) days[d] = { day: d, out: 0, in: 0, answered: 0, talked: 0, talkedOut: 0 };
  const hours = Array.from({ length: 7 }, () => Array.from({ length: 24 }, () => ({ n: 0, talked: 0 })));
  const kinds: Record<string, { n: number; answered: number; talked: number; talkSecs: number; outcomes: Record<string, number> }> = {};
  const personas: Record<string, { n: number; talked: number; confirmCalls: number; confirmTalked: number; confirmed: number; upsellOffered: number; upsellAccepted: number; upsellEur: number; feedbackTalked: number; reorders: number; saleEur: number; scoreSum: number; scored: number }> = {};
  const shops: Record<string, { n: number; talked: number; confirmed: number; upsellEur: number; saleEur: number }> = {};

  const confirm = { orders: new Set<number>(), confirmed: new Set<number>(), canceled: new Set<number>(), talkedOrders: new Set<number>(), stages: {} as Record<string, number>, manualCalls: 0 };
  const upsell = { offered: 0, accepted: 0, eur: 0, confirmedCalls: 0, byPersona: {} as Record<string, { offered: number; accepted: number; eur: number; calls: number }>, byShop: {} as Record<string, { offered: number; accepted: number; eur: number }>, byKind: {} as Record<string, { accepted: number; eur: number }> };
  const feedback = { calls: 0, talked: 0, reachable: 0, reorders: 0, saleEur: 0, satSum: 0, satN: 0, satDist: [0, 0, 0, 0, 0], outcomes: {} as Record<string, number>, doNotCall: 0, sideEffects: 0, callbacks: [] as any[], reasons: {} as Record<string, number> };
  const pickup = { calls: 0, talked: 0, outcomes: {} as Record<string, number>, promised: 0, promisedTaken: 0, promisedReturned: 0 };
  const inbound = { calls: 0, talked: 0, intents: {} as Record<string, number>, orders: 0, saleEur: 0, needsHuman: 0, talkSecs: 0 };
  const quality = { reviewed: 0, natural: 0, clear: 0, correct: 0, issues: {} as Record<string, number>, failedChecks: 0, low: 0, examples: [] as any[] };

  let tests = 0;
  for (const r of rows) {
    // Mitko's test calls are in the list, not in the numbers.
    if (r.kind === "test") {
      tests++;
      continue;
    }
    const t = new Date(r.started_at);
    const sp = sofiaParts(t);
    const persona = r.persona || "—";
    total.calls++;
    r.direction === "in" ? total.in++ : total.out++;
    if (r.answered) total.answered++;
    if (r.talked) {
      total.talked++;
      total.talkSecs += Number(r.duration_secs) || 0;
    }
    total.cost += Number(r.cost) || 0;
    if (r.attention) total.attention++;
    total.sale += Number(r.sale_eur) || 0;
    total.upsell += Number(r.upsell_eur) || 0;
    const d = days[sp.day];
    if (d) {
      r.direction === "in" ? d.in++ : d.out++;
      if (r.answered) d.answered++;
      if (r.talked) d.talked++;
      if (r.talked && r.direction === "out") d.talkedOut++;
    }
    // When people pick up: outgoing calls only (an incoming call is always "answered").
    if (r.direction === "out" && r.kind !== "test") {
      hours[sp.dow][sp.hour].n++;
      if (r.talked) hours[sp.dow][sp.hour].talked++;
    }
    const k = (kinds[r.kind] ||= { n: 0, answered: 0, talked: 0, talkSecs: 0, outcomes: {} });
    k.n++;
    if (r.answered) k.answered++;
    if (r.talked) {
      k.talked++;
      k.talkSecs += Number(r.duration_secs) || 0;
    }
    inc(k.outcomes, r.outcome);
    const pe = (personas[persona] ||= { n: 0, talked: 0, confirmCalls: 0, confirmTalked: 0, confirmed: 0, upsellOffered: 0, upsellAccepted: 0, upsellEur: 0, feedbackTalked: 0, reorders: 0, saleEur: 0, scoreSum: 0, scored: 0 });
    pe.n++;
    if (r.talked) pe.talked++;
    const sh = (shops[r.shop || "—"] ||= { n: 0, talked: 0, confirmed: 0, upsellEur: 0, saleEur: 0 });
    sh.n++;
    if (r.talked) sh.talked++;
    sh.upsellEur += Number(r.upsell_eur) || 0;
    sh.saleEur += Number(r.sale_eur) || 0;
    pe.saleEur += Number(r.sale_eur) || 0;

    // Upsell, any kind of call (the confirmation calls and Стела).
    const up = String(r.upsell || "");
    const offered = OFFERED.has(up) || Number(r.upsell_eur) > 0;
    // Taken = the box was added (a confirmation with „one_box“; „one_box“ and then „call me later“ is not a sale yet).
    const accepted = Number(r.upsell_eur) > 0 || (ACCEPTED.has(up) && r.outcome === "confirmed");
    if (offered && r.talked) {
      upsell.offered++;
      pe.upsellOffered++;
      const bp = (upsell.byPersona[persona] ||= { offered: 0, accepted: 0, eur: 0, calls: 0 });
      bp.offered++;
      const bs = (upsell.byShop[r.shop || "—"] ||= { offered: 0, accepted: 0, eur: 0 });
      bs.offered++;
      if (accepted) {
        upsell.accepted++;
        upsell.eur += Number(r.upsell_eur) || 0;
        pe.upsellAccepted++;
        pe.upsellEur += Number(r.upsell_eur) || 0;
        bp.accepted++;
        bp.eur += Number(r.upsell_eur) || 0;
        bs.accepted++;
        bs.eur += Number(r.upsell_eur) || 0;
        const bk = (upsell.byKind[r.kind] ||= { accepted: 0, eur: 0 });
        bk.accepted++;
        bk.eur += Number(r.upsell_eur) || 0;
      }
    }

    if (r.kind === "confirm") {
      if (r.manual) confirm.manualCalls++;
      pe.confirmCalls++;
      if (r.talked) pe.confirmTalked++;
      if (r.order_id) {
        const id = Number(r.order_id);
        confirm.orders.add(id);
        if (r.talked) confirm.talkedOrders.add(id);
        if (r.outcome === "confirmed") {
          if (!confirm.confirmed.has(id)) inc(confirm.stages, r.stage || "—");
          confirm.confirmed.add(id);
          pe.confirmed++;
          sh.confirmed++;
          upsell.confirmedCalls++;
          (upsell.byPersona[persona] ||= { offered: 0, accepted: 0, eur: 0, calls: 0 }).calls++;
        }
        if (r.outcome === "canceled") confirm.canceled.add(id);
      }
    } else if (r.kind === "feedback") {
      feedback.calls++;
      inc(feedback.outcomes, r.outcome);
      if (r.talked) {
        feedback.talked++;
        pe.feedbackTalked++;
        if (!NOT_REACHABLE.has(r.outcome)) feedback.reachable++;
      }
      if (REORDER.has(r.outcome) || Number(r.sale_eur) > 0) {
        feedback.reorders++;
        pe.reorders++;
        feedback.saleEur += Number(r.sale_eur) || 0;
      }
      const sv = sat(r.fields);
      if (sv) {
        feedback.satSum += sv;
        feedback.satN++;
        feedback.satDist[sv - 1]++;
      }
      if (r.flags?.do_not_call || r.outcome === "do_not_call") feedback.doNotCall++;
      if (r.flags?.side_effect || r.outcome === "side_effect") feedback.sideEffects++;
      const why = String(r.fields?.decline_reason || r.fields?.fb_decline_reason || "").trim();
      if (why && !REORDER.has(r.outcome)) inc(feedback.reasons, why.slice(0, 80));
    } else if (r.kind === "pickup") {
      pickup.calls++;
      if (r.talked) pickup.talked++;
      inc(pickup.outcomes, r.outcome);
      if (r.outcome === "will_pickup" || r.outcome === "someone_else") {
        pickup.promised++;
        if (r.stage === "delivered") pickup.promisedTaken++;
        if (r.stage === "returned") pickup.promisedReturned++;
      }
    } else if (r.kind === "inbound") {
      inbound.calls++;
      if (r.talked) {
        inbound.talked++;
        inbound.talkSecs += Number(r.duration_secs) || 0;
      }
      inc(inbound.intents, String(r.fields?.intent || r.outcome || ""));
      if (Number(r.sale_eur) > 0) {
        inbound.orders++;
        inbound.saleEur += Number(r.sale_eur);
      }
      if (r.flags?.needs_human || r.outcome === "needs_human") inbound.needsHuman++;
    }

    if (r.review) {
      const rv = r.review;
      quality.reviewed++;
      quality.natural += rv.natural || 0;
      quality.clear += rv.clear || 0;
      quality.correct += rv.correct || 0;
      const sc = ((rv.natural || 0) + (rv.clear || 0) + (rv.correct || 0)) / 3;
      pe.scoreSum += sc;
      pe.scored++;
      for (const i of rv.issues || []) inc(quality.issues, i.kind || "other");
      if (Math.min(rv.natural ?? 5, rv.clear ?? 5, rv.correct ?? 5) <= 2) quality.low++;
      for (const i of (rv.issues || []).slice(0, 1)) if (quality.examples.length < 40) quality.examples.push({ id: Number(r.id), kind: i.kind, quote: i.quote, fix: i.fix, persona, at: r.started_at });
    }
    if (r.talked && r.flags?.failed_checks?.length) quality.failedChecks++;
  }

  // Promised calls (feedback): from today on, whatever the period.
  const promised = await q<any>(
    `SELECT c.id, c.name, c.order_no, c.persona, c.started_at, c.flags->>'callback_due' AS due, coalesce(c.fields->>'callback_when', c.fields->>'fb_callback_when', '') AS said
       FROM calls c WHERE c.company_id = $1 AND ($2::text IS NULL OR c.shop = $2) AND c.kind = 'feedback' AND NOT (c.flags ? 'do_not_call') AND c.outcome NOT IN ('do_not_call','side_effect') AND c.flags ? 'callback_due' AND (c.flags->>'callback_due')::timestamptz > now() - interval '1 day'
      ORDER BY (c.flags->>'callback_due')::timestamptz LIMIT 30`,
    [companyId(), shop || null],
  );
  feedback.callbacks = promised.map((x) => ({ ...x, id: Number(x.id) }));

  // The orders people confirmed by hand in the same period, to compare with the AI's confirmations.
  const human = await q<any>(
    `SELECT o.stage, count(*)::int AS n FROM orders o JOIN shops s ON s.id = o.shop
      WHERE s.company_id = $1 AND o.confirmed_at IS NOT NULL AND coalesce(o.confirmed_by, '') <> 'AI агент' AND o.source NOT IN ('phone', 'middleware')
        AND ${RANGE_SQL("o.confirmed_at", 2, 3)}${shop ? ` AND o.shop = $4` : ""}
      GROUP BY o.stage`,
    shop ? [companyId(), from, to, shop] : [companyId(), from, to],
  );
  const humanStages: Record<string, number> = {};
  for (const h of human) humanStages[h.stage] = h.n;
  const takeRate = (st: Record<string, number>) => pct(st.delivered || 0, (st.delivered || 0) + (st.returned || 0));

  const r1 = (x: number) => Math.round(x * 10) / 10;
  return {
    from,
    to,
    shop: shop || null,
    agent: agentReady(),
    tests,
    total: {
      ...total,
      cost: Math.round(total.cost),
      sale: round2(total.sale),
      upsell: round2(total.upsell),
      answerRate: pct(total.answered, total.out ? total.out : total.calls),
      talkRate: pct(total.talked, total.calls),
      avgTalkSecs: total.talked ? Math.round(total.talkSecs / total.talked) : null,
    },
    days: Object.values(days),
    hours,
    kinds,
    personas: Object.fromEntries(
      Object.entries(personas).map(([k, v]) => [
        k,
        {
          ...v,
          saleEur: round2(v.saleEur),
          upsellEur: round2(v.upsellEur),
          talkRate: pct(v.talked, v.n),
          // Of the confirmation calls in which the customer spoke: how many ended with „потвърди“.
          confirmRate: pct(v.confirmed, v.confirmTalked),
          upsellRate: pct(v.upsellAccepted, v.upsellOffered),
          reorderRate: pct(v.reorders, v.feedbackTalked),
          score: v.scored ? r1(v.scoreSum / v.scored) : null,
        },
      ]),
    ),
    shops,
    confirm: {
      orders: confirm.orders.size,
      reached: confirm.talkedOrders.size,
      confirmed: confirm.confirmed.size,
      canceled: confirm.canceled.size,
      unreached: [...confirm.orders].filter((id) => !confirm.talkedOrders.has(id)).length,
      manualCalls: confirm.manualCalls,
      confirmRate: pct(confirm.confirmed.size, confirm.orders.size),
      reachRate: pct(confirm.talkedOrders.size, confirm.orders.size),
      stages: confirm.stages,
      takeRate: takeRate(confirm.stages),
      human: { stages: humanStages, confirmed: Object.values(humanStages).reduce((a, b) => a + b, 0), takeRate: takeRate(humanStages) },
    },
    upsell: {
      offered: upsell.offered,
      accepted: upsell.accepted,
      eur: round2(upsell.eur),
      acceptRate: pct(upsell.accepted, upsell.offered),
      confirmedCalls: upsell.confirmedCalls,
      attachRate: pct(upsell.byKind.confirm?.accepted || 0, upsell.confirmedCalls),
      byPersona: upsell.byPersona,
      byShop: upsell.byShop,
      byKind: upsell.byKind,
    },
    feedback: {
      calls: feedback.calls,
      talked: feedback.talked,
      reachable: feedback.reachable,
      reorders: feedback.reorders,
      saleEur: round2(feedback.saleEur),
      conversion: pct(feedback.reorders, feedback.reachable),
      goal: [20, 25],
      satisfaction: feedback.satN ? r1(feedback.satSum / feedback.satN) : null,
      satN: feedback.satN,
      satDist: feedback.satDist,
      outcomes: feedback.outcomes,
      doNotCall: feedback.doNotCall,
      sideEffects: feedback.sideEffects,
      reasons: Object.entries(feedback.reasons).sort((a, b) => b[1] - a[1]).slice(0, 12),
      callbacks: feedback.callbacks,
    },
    pickup: { ...pickup, keptRate: pct(pickup.promisedTaken, pickup.promisedTaken + pickup.promisedReturned) },
    inbound: { ...inbound, saleEur: round2(inbound.saleEur), avgTalkSecs: inbound.talked ? Math.round(inbound.talkSecs / inbound.talked) : null, orderRate: pct(inbound.orders, inbound.talked) },
    quality: {
      reviewed: quality.reviewed,
      natural: quality.reviewed ? r1(quality.natural / quality.reviewed) : null,
      clear: quality.reviewed ? r1(quality.clear / quality.reviewed) : null,
      correct: quality.reviewed ? r1(quality.correct / quality.reviewed) : null,
      issues: Object.entries(quality.issues).sort((a, b) => b[1] - a[1]),
      failedChecks: quality.failedChecks,
      low: quality.low,
      examples: quality.examples.slice(-12).reverse(),
    },
  };
}

/** For the bell and the tab „Нужна намеса“: calls of the last 30 days that still need a person. */
export async function attentionCount(todayOnly = false) {
  const r = await one<any>(
    `SELECT count(*)::int AS n FROM calls c WHERE c.company_id = $1 AND c.started_at >= ((now() AT TIME ZONE 'Europe/Sofia')::date - ${todayOnly ? 0 : 29})::timestamp AT TIME ZONE 'Europe/Sofia' AND ${ATTENTION_SQL}`,
    [companyId()],
  );
  return r?.n || 0;
}

/** After 90 days only the numbers stay: no transcript, no summary, no free text. */
export async function purgeCallTexts() {
  await q(
    `UPDATE calls SET transcript = NULL, summary = '',
            fields = coalesce((SELECT jsonb_object_agg(k, v) FROM jsonb_each(fields) AS f(k, v) WHERE k = ANY($1)), '{}'::jsonb)
      WHERE started_at < now() - interval '90 days' AND (transcript IS NOT NULL OR summary <> '')`,
    [KEEP_FIELDS],
  );
}

// ---------- the agent (mitko-obazhdania): recordings and the history from ElevenLabs ----------

const agentBase = () => (env("AGENT_URL") || "https://mitko-obazhdania.netlify.app").replace(/\/$/, "");
const agentToken = () => env("AGENT_TOKEN") || "";
/** The agent works for the company whose Netlify settings it uses (company 1). */
export const agentReady = () => agentToken().length >= 32 && companyId() === ENV_COMPANY;

/** The recording of a call, through the agent (it has the ElevenLabs key). Supports Range for seeking. */
export async function callAudio(id: number, rangeHeader: string | null) {
  const c = await one<any>("SELECT ext_id, has_audio FROM calls WHERE id = $1 AND company_id = $2", [id, companyId()]);
  if (!c || String(c.ext_id).startsWith("na:")) throw notFound("Няма запис на този разговор.");
  if (!agentReady()) throw notFound("Записите се пускат през агента за обаждания – той не е свързан за тази фирма.");
  const res = await fetch(`${agentBase()}/api/audio/${encodeURIComponent(c.ext_id)}`, { headers: { Authorization: `Bearer ${agentToken()}` }, signal: AbortSignal.timeout(25000) }).catch(() => null);
  if (!res || !res.ok) throw new HttpError(404, "audio", "Записът не е наличен (ElevenLabs пази записите ограничено време).");
  const buf = Buffer.from(await res.arrayBuffer());
  const type = res.headers.get("content-type") || "audio/mpeg";
  const m = /^bytes=(\d*)-(\d*)$/.exec(rangeHeader || "");
  if (m && buf.length) {
    const start = m[1] ? Number(m[1]) : Math.max(0, buf.length - Number(m[2]));
    const end = m[1] && m[2] ? Math.min(Number(m[2]), buf.length - 1) : buf.length - 1;
    if (start <= end && start < buf.length) {
      return new Response(buf.subarray(start, end + 1), {
        status: 206,
        headers: { "content-type": type, "content-range": `bytes ${start}-${end}/${buf.length}`, "accept-ranges": "bytes", "content-length": String(end - start + 1), "cache-control": "private, max-age=3600" },
      });
    }
  }
  return new Response(buf, { headers: { "content-type": type, "accept-ranges": "bytes", "content-length": String(buf.length), "cache-control": "private, max-age=3600" } });
}

/**
 * One page of the call history: the agent reads it from ElevenLabs and gives it in our shape; we save it.
 * The page keeps going with `cursor` until `done`.
 */
export async function pullHistory(input: { cursor?: unknown; days?: unknown }) {
  if (!agentReady()) throw fail("Агентът за обаждания не е свързан (AGENT_TOKEN).");
  const days = Math.max(1, Math.min(365, Math.trunc(Number(input.days) || 60)));
  const res = await fetch(`${agentBase()}/api/history`, {
    method: "POST",
    headers: { Authorization: `Bearer ${agentToken()}`, "content-type": "application/json" },
    body: JSON.stringify({ cursor: typeof input.cursor === "string" ? input.cursor.slice(0, 500) : null, days }),
    signal: AbortSignal.timeout(28000),
  }).catch((e) => {
    throw fail(`Агентът не отговори: ${String(e?.message || e).slice(0, 120)}`);
  });
  const d: any = await res.json().catch(() => null);
  if (!res.ok || !d) throw fail(`Агентът върна грешка (${res.status}).${d?.error ? ` ${String(d.error).slice(0, 160)}` : ""}`);
  let saved = 0, added = 0;
  for (const c of Array.isArray(d.calls) ? d.calls.slice(0, 100) : []) {
    try {
      const r = await saveCall(c);
      saved++;
      if (r.inserted) added++;
    } catch (e: any) {
      console.error("history call", e.message);
    }
  }
  const next = typeof d.next_cursor === "string" && d.next_cursor ? d.next_cursor : null;
  return { saved, added, scanned: Number(d.scanned) || saved, next_cursor: next, done: !next };
}

// Compare equal local calendar windows; cap independently.
export async function supervisorReport(p:URLSearchParams) {
  const {from,to} = range(p.get("from"),p.get("to"));
  const span = daysBetween(from,to)+1;
  if (!(span > 0 && span <= 366) || from < "2000-01-01" || to > "2100-12-31") throw fail("Избери период до 366 дни.");
  const shop = s(p.get("shop"),40) || null;
  const previous = {from:addDays(from,-span),to:addDays(from,-1)};
  const read = async (start:string,end:string) => {
    const rows = await q<any>(`SELECT c.id,c.persona,c.kind,c.started_at,c.talked,c.outcome,c.order_id,c.flags,c.review,
      c.sale_eur,${ATTENTION_SQL} AS attention,o.stage,o.total_eur,o.paid
      FROM calls c
      LEFT JOIN orders o ON o.id=c.order_id AND EXISTS (SELECT 1 FROM shops s WHERE s.id=o.shop AND s.company_id=c.company_id)
      WHERE c.company_id=$1 AND c.kind <> 'test' AND ${RANGE_SQL("c.started_at",2,3)} AND ($4::text IS NULL OR c.shop=$4)
      ORDER BY c.started_at DESC,c.id DESC LIMIT 10001`,[companyId(),start,end,shop]);
    if (rows.length>10000) throw fail("Над 10 000 разговора. Избери по-кратък период или конкретен магазин.");
    for (const row of rows) if (row.attention) row.reason=attentionReasons(row).join(" · ");
    return callSupervisor(rows);
  };
  const [now,before] = await Promise.all([read(from,to),read(previous.from,previous.to)]);
  return {from,to,shop,...now,previous:{...previous,reviewed:before.reviewed,flagged:before.flagged,
    issueRate:before.issueRate,talked:before.talked,calls:before.calls,coverage:before.coverage,
    problems:before.problems.map(({code,n})=>({code,n}))}};
}

// No transcript, customer, custom prompt or shop data crosses this boundary.
export async function training(input?:any) {
  if (!agentReady()) throw fail("Обучението е достъпно само за свързаната фирма.");
  if (input !== undefined && (!/^[a-z_]{2,30}$/.test(String(input?.scenario)) || typeof input?.scenario!=="string" ||
      !Number.isInteger(input?.variant) || input.variant<0 || input.variant>2)) throw fail("Избери ситуация и реплика.");
  const res=await fetch(agentBase()+"/api/training", {
    method:input ? "POST":"GET", redirect:"error",
    headers:{Authorization:"Bearer "+agentToken(),"content-type":"application/json"},
    body:input ? JSON.stringify({scenario:input.scenario,variant:input.variant}) : undefined,
    signal:AbortSignal.timeout(25500)
  }).catch(()=>null);
  if(res?.status===429) throw fail("Изчакай 30 секунди между тестовете.");
  const result=await res?.json().catch(()=>null);
  if(!res?.ok || !(input ? result?.a && result?.b : Array.isArray(result?.cases)))
    throw fail("Симулаторът не отговори успешно. Провери последния резултат преди нов опит.");
  return result;
}
