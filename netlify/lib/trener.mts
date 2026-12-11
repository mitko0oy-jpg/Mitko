// НВО тренажор: personal codes (no account), up to N devices per code, grades kept with the code.
import { createHash } from "node:crypto";
import { one } from "./db.mts";

export const DEVICE_IDLE_DAYS = 60; // a device unused this long frees its place by itself

export const deviceHash = (raw: string) => createHash("sha256").update(raw).digest("hex");
export const publicId = (hash: string) => hash.slice(0, 12);
export const validDevice = (raw: unknown): raw is string => typeof raw === "string" && /^[a-f0-9]{32,128}$/.test(raw);

// The newest question bank. Its id is checked on every call (cheap); the data is read again only when it changes.
let cache: { id: number; data: any } | null = null;
export async function latestBank(): Promise<{ id: number; data: any } | null> {
  const top = await one<{ id: string | null }>("SELECT max(id) AS id FROM trener_bank");
  if (!top?.id) return null;
  if (cache && cache.id === Number(top.id)) return cache;
  const row = await one<{ id: string; data: any }>("SELECT id, data FROM trener_bank WHERE id = $1", [top.id]);
  cache = row ? { id: Number(row.id), data: row.data } : null;
  return cache;
}

/* ---------- invisible watermark ---------- */
// Every copy of the questions a code receives carries that code's fingerprint, hidden in the explanations as
// zero-width characters (invisible on screen, kept when the text is copied). A leaked copy can be traced back
// to its code (scripts/admin.mjs trener-trace <file>) and the code stopped.
const ZW0 = "​", ZW1 = "‌", ZWMARK = "⁠";
export const fingerprint = (code: string) => createHash("sha256").update("edubel-wm:" + code).digest("hex").slice(0, 8);
// Puts the mark at a space near the middle of the text, never inside an HTML tag (the math explanations are HTML).
function markText(s: string, mark: string) {
  let inTag = false;
  for (let i = Math.floor(s.length / 2); i < s.length; i++) {
    const c = s[i];
    if (c === "<") inTag = true;
    else if (c === ">") inTag = false;
    else if (c === " " && !inTag && s.lastIndexOf("<", i) <= s.lastIndexOf(">", i)) return s.slice(0, i) + mark + s.slice(i);
  }
  return s + mark;
}
export function watermark(data: any, code: string) {
  const bits = [...parseInt(fingerprint(code), 16).toString(2).padStart(32, "0")].map((b) => (b === "1" ? ZW1 : ZW0)).join("");
  const mark = ZWMARK + bits + ZWMARK;
  const out = JSON.parse(JSON.stringify(data));
  for (const q of out.questions || []) {
    if (typeof q.why === "string" && q.why.length > 20) q.why = markText(q.why, mark);
  }
  // The math cards too: one block on each side.
  for (const c of out.math?.cards || []) {
    for (const side of [c.front, c.back]) {
      const b = Array.isArray(side) ? side.find((x: any) => typeof x?.html === "string" && x.html.length > 40) : null;
      if (b) b.html = markText(b.html, mark);
    }
  }
  return out;
}
// Reads the fingerprints (8 hex characters) hidden in a piece of text.
export function readMarks(text: string) {
  const re = new RegExp(`${ZWMARK}([${ZW0}${ZW1}]{32})${ZWMARK}`, "g");
  const found = new Set<string>();
  for (const m of text.matchAll(re)) found.add(parseInt([...m[1]].map((c) => (c === ZW1 ? "1" : "0")).join(""), 2).toString(16).padStart(8, "0"));
  return [...found];
}

/* ---------- the pupil's saved state ---------- */
// Shape (written by public/assets/trener.js):
// { name, avatar, hist: [{m, d, p, n, s, w: [ids], a?: {read:[p,n], lang:[p,n], lit:[p,n]}}], mist: {id: {n, ok, d}},
//   resetAt, resets: {module: ts}, at, klas: 5|6|7 (0 = всичко, null = not chosen yet), upto: "auto"|"all" }
const ID = /^[a-z0-9-]{1,24}$/;
const MIN_TS = Date.UTC(2026, 0, 1);
const LOG_MAX = 3000;
const int = (v: unknown, lo: number, hi: number) => (Number.isFinite(Number(v)) ? Math.max(lo, Math.min(hi, Math.round(Number(v)))) : lo);
const ts = (v: unknown) => {
  const n = Number(v);
  return Number.isFinite(n) && n >= MIN_TS && n <= Date.now() + 86_400_000 ? Math.round(n) : 0;
};

export function cleanState(s: any) {
  const out: any = { name: "", avatar: "", hist: [], mist: {}, dos: {}, resetAt: 0, resets: {}, at: 0, log: [], diag: {}, klas: null, upto: "auto" };
  if (!s || typeof s !== "object") return out;
  // The class the pupil chose (tasks up to what the class has covered by today, by the MON program) – or all.
  out.klas = [0, 5, 6, 7].includes(s.klas) ? s.klas : null;
  out.upto = s.upto === "all" ? "all" : "auto";
  out.name = typeof s.name === "string" ? s.name.trim().slice(0, 40) : "";
  // The picture the child chose (Erčo or a hero from the game), by its file name.
  out.avatar = typeof s.avatar === "string" && ID.test(s.avatar) ? s.avatar : "";
  out.at = ts(s.at);
  out.resetAt = ts(s.resetAt);
  if (s.resets && typeof s.resets === "object") {
    for (const [k, v] of Object.entries(s.resets).slice(0, 30)) if (ID.test(k) && ts(v)) out.resets[k] = ts(v);
  }
  if (Array.isArray(s.hist)) {
    for (const h of s.hist.slice(-1000)) {
      if (!h || typeof h !== "object" || typeof h.m !== "string" || !ID.test(h.m) || !ts(h.d)) continue;
      const n = int(h.n, 1, 100);
      const e: any = { m: h.m, d: ts(h.d), p: Math.min(int(h.p, 0, 100), n), n, s: int(h.s, 0, 36_000) };
      e.w = Array.isArray(h.w) ? h.w.filter((x: unknown) => typeof x === "string" && ID.test(x)).slice(0, 60) : [];
      if (h.a && typeof h.a === "object") {
        e.a = {};
        for (const k of ["read", "lang", "lit"]) {
          const v = h.a[k];
          if (Array.isArray(v)) { const an = int(v[1], 0, 100); e.a[k] = [Math.min(int(v[0], 0, 100), an), an]; }
        }
      }
      out.hist.push(e);
    }
  }
  // Progress in the game „Литературни досиета“: small objects per dossier, kept as they are if the whole is small.
  if (s.dos && typeof s.dos === "object" && !Array.isArray(s.dos)) {
    const ids = Object.keys(s.dos).filter((k) => ID.test(k)).slice(0, 60);
    const dos = Object.fromEntries(ids.map((k) => [k, s.dos[k]]).filter(([, v]) => v && typeof v === "object" && !Array.isArray(v)));
    if (JSON.stringify(dos).length <= 80_000) out.dos = dos;
  }
  if (s.mist && typeof s.mist === "object") {
    for (const [k, v] of Object.entries<any>(s.mist).slice(0, 400)) {
      if (ID.test(k) && v && typeof v === "object") out.mist[k] = { n: int(v.n, 0, 999), ok: int(v.ok, 0, 9), d: ts(v.d) };
    }
  }
  // The log of answers – [time, task id, 1 right / 0 wrong] – from which the browser works out the skill map,
  // the review days and today's plan. The newest 3000 are kept.
  if (Array.isArray(s.log)) {
    for (const e of s.log.slice(-LOG_MAX)) {
      if (Array.isArray(e) && ts(e[0]) && typeof e[1] === "string" && ID.test(e[1])) out.log.push([ts(e[0]), e[1], e[2] ? 1 : 0]);
    }
  }
  // When the entry test of each subject was done.
  if (s.diag && typeof s.diag === "object") for (const k of ["bel", "math"]) if (ts(s.diag[k])) out.diag[k] = ts(s.diag[k]);
  return out;
}

// Two devices can save in turn: results from both are kept, resets win over older results,
// and the name and the mistakes notebook come from whichever state changed last.
export function mergeState(a: any, b: any) {
  a = cleanState(a);
  b = cleanState(b);
  const resetAt = Math.max(a.resetAt, b.resetAt);
  const resets: Record<string, number> = { ...a.resets };
  for (const [k, v] of Object.entries<number>(b.resets)) resets[k] = Math.max(resets[k] || 0, v);
  const byKey = new Map<string, any>();
  for (const h of [...a.hist, ...b.hist]) byKey.set(`${h.m}|${h.d}`, h);
  const hist = [...byKey.values()]
    .filter((h) => h.d > resetAt && h.d > (resets[h.m] || 0))
    .sort((x, y) => x.d - y.d)
    .slice(-1000);
  const newer = b.at >= a.at ? b : a;
  // Answers from both devices are all kept (the same answer twice is one), apart from those before a full reset.
  const seen = new Map<string, [number, string, number]>();
  for (const e of [...a.log, ...b.log]) if (e[0] > resetAt) seen.set(`${e[0]}|${e[1]}`, e);
  const log = [...seen.values()].sort((x, y) => x[0] - y[0]).slice(-LOG_MAX);
  const diag: Record<string, number> = {};
  for (const k of ["bel", "math"]) { const v = Math.max(a.diag[k] || 0, b.diag[k] || 0); if (v > resetAt) diag[k] = v; }
  const klas = newer.klas ?? (b.at >= a.at ? a : b).klas;
  return { name: newer.name, avatar: newer.avatar, hist, mist: newer.mist, dos: newer.dos, resetAt, resets, at: Math.max(a.at, b.at), log, diag, klas, upto: newer.upto };
}

// "iPhone · Safari", "Android · Chrome" – just enough for the family to recognise its devices.
export const cleanLabel = (v: unknown) => (typeof v === "string" ? v.replace(/[^\p{L}\p{N} .·()/,+-]/gu, "").trim().slice(0, 60) : "") || "Устройство";

/* ---------- levels of access ---------- */
// Старт: one module from each NVO part, the first math cards (1–8, five of them with practice), no mock exam and no game.
// Стандарт: one subject. Пълен: everything. What is locked does not reach the browser – only its title, for the board.
export const TIERS = ["start", "std", "full"] as const;
export const TIER_NAME: Record<string, string> = { start: "Старт", std: "Стандарт", full: "Пълен" };
export const TIER_RANK: Record<string, number> = { start: 0, std: 1, full: 2 };
// Старт: one module of each NVO part in БЕЛ, the first math cards and the first math module „като на НВО“.
const START_MODULES = new Set(["chetene", "pravopis", "lit1", "mz-chisla"]);
const START_MATH = 8;

// The level a code gives now: after its term it falls back to Старт (never locked, the grades stay).
export function accessOf(key: any) {
  const expired = !!(key.expires_at && new Date(key.expires_at) < new Date());
  const tier = expired ? "start" : TIERS.includes(key.tier) ? key.tier : "full";
  const subject = tier === "std" ? (key.subject === "math" ? "math" : "bel") : null;
  return { tier, subject, expired, paidTier: key.tier || "full" };
}

// Modules marked draft (new tasks waiting for the teacher) reach only the review codes (batch „преглед…“).
export const isReviewBatch = (batch: unknown) => /^преглед/i.test(String(batch || ""));
export function withoutDrafts(data: any) {
  const drafts = new Set((data.modules || []).filter((m: any) => m.draft).map((m: any) => m.id));
  if (!drafts.size) return data;
  return { ...data, modules: data.modules.filter((m: any) => !drafts.has(m.id)), questions: (data.questions || []).filter((q: any) => !drafts.has(q.m)) };
}

// The retelling texts reach the browser without what the check uses (events, details, characters):
// everything with „Пълен“ or „Стандарт“ БЕЛ, the first text with „Старт“, none with „Стандарт“ математика.
const retellView = (list: any[] | null | undefined, n: number) =>
  (list || []).slice(0, n).map(({ id, author, title, source, text, task, narrator }: any) => ({ id, author, title, source, text, task, narrator }));
export function tierBank(data: any, tier: string, subject: string | null, drafts = false) {
  if (!drafts) data = withoutDrafts(data);
  const retellN = tier === "full" || (tier === "std" && subject !== "math") ? 999 : tier === "start" ? 1 : 0;
  data = { ...data, retell: retellView(data.retell, retellN), retellLocked: Math.max(0, (data.retell || []).length - retellN) };
  if (tier === "full") return data;
  const isMath = (m: any) => m.area === "math";
  const mathOk = (n: number) => (tier === "start" ? n <= START_MATH : subject === "math");
  const cardNo = (m: any) => (/^mk-\d+$/.test(String(m.id)) ? Number(String(m.id).slice(3)) : 0);
  const modOk = (m: any) => (tier === "start" ? START_MODULES.has(m.id) || (isMath(m) && cardNo(m) > 0 && mathOk(cardNo(m))) : subject === "math" ? isMath(m) : !isMath(m));
  const modules = (data.modules || []).filter(modOk);
  const ok = new Set(modules.map((m: any) => m.id));
  const questions = (data.questions || []).filter((q: any) => ok.has(q.m));
  const used = new Set(questions.map((q: any) => q.p).filter(Boolean));
  const passages = Object.fromEntries(Object.entries(data.passages || {}).filter(([k]) => used.has(k)));
  const math = data.math ? { ...data.math, cards: (data.math.cards || []).filter((c: any) => mathOk(c.n)) } : data.math;
  const game = tier === "std" && subject === "bel";
  const count = (id: string) => (data.questions || []).filter((q: any) => q.m === id).length;
  return {
    ...data,
    modules,
    questions,
    passages,
    math,
    dossiers: game ? data.dossiers : null,
    locked: {
      tier,
      subject,
      modules: (data.modules || []).filter((m: any) => !modOk(m)).map((m: any) => ({ id: m.id, title: m.title, area: m.area, sec: m.sec, desc: m.desc, n: count(m.id) })),
      math: data.math ? (data.math.cards || []).filter((c: any) => !mathOk(c.n)).map((c: any) => c.n) : [],
      // How many tasks of each unit of the program are locked (the grade sections show them with 🔒).
      units: (data.questions || []).filter((q: any) => q.u && !ok.has(q.m)).reduce((o: any, q: any) => ((o[q.u] = (o[q.u] || 0) + 1), o), {}),
      dossiers: !game && data.dossiers ? (data.dossiers.dossiers || []).length : 0,
      mock: !(tier === "std" && subject === "bel"),
    },
  };
}
