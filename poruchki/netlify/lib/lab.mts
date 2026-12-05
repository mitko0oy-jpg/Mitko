// Лаборатория: идеи за нови продукти и книги. Стъпка 1 – идеите и оценката им (без пари за реклама).
// Идеята идва от собственика или от Claude (по тема, сезона напред, нашите продажби и рекламите на конкурентите от
// библиотеката на Meta). Оценката 0–100 е от шест неща: търсене, марж (смятаме го ние – от цената, себестойността,
// доставката и колко % от пратките се вземат в тази държава), конкуренция, пасва ли ни, сезон и риск.
// Следва (стъпка 2): тест с лендинг и до 50 € реклама; после производство (малък тираж) и магазин в ConvertBuilder.
import { getSetting, hit, one, q, setSetting } from "./db.mts";
import { HttpError, env } from "./http.mts";
import { cKey, companyId, inCompany } from "./tenant.mts";
import { countryCode } from "./sales.mts";
import { MARKETS, shopCountry } from "./countries.mts";
import { ADS_MODEL, toolAnswer } from "./ads-ai.mts";

// ---------- constants ----------

/** Пазарите за тестовете. ДДС: стандартна и намалена ставка за книги (провери със счетоводителя преди старта). */
// От общия списък (countries.mts): BG, SK, SI, HU и от 04.12.2026 CZ, PL, RO, GR, HR.
export const COUNTRIES: Record<string, { name: string; lang: string; langName: string; vat: number; vatBook: number }> = Object.fromEntries(
  Object.entries(MARKETS).map(([cc, m]) => [cc, { name: m.name, lang: m.lang, langName: m.langName, vat: m.vat, vatBook: m.vatBook }]),
);
export const KINDS: Record<string, string> = { book: "Книга", product: "Продукт", digital: "Дигитален продукт" };
export const STATUSES = ["idea", "testing", "won", "lost", "production", "launched", "archived"] as const;
type Status = (typeof STATUSES)[number];

/** Тежестта на всяка част от оценката (сборът е 100). */
export const WEIGHTS = { demand: 25, margin: 20, competition: 15, fit: 15, season: 15, risk: 10 } as const;
const AI_PARTS = ["demand", "competition", "fit", "season", "risk"] as const;

/** Без данни за държавата: колко % от пратките се вземат и колко струва доставката на пратка (€). */
const COLLECT_FALLBACK = 0.85;
const SHIP_FALLBACK: Record<string, number> = { BG: 3.5, SK: 6, SI: 6, HU: 6, CZ: 6, PL: 6, RO: 6, GR: 6, HR: 6 };

// ---------- settings ----------

export type LabSettings = {
  testBudget: number; // € на тест
  monthCap: number; // € на месец за всички тестове
  minScore: number; // от колко нагоре идеята е „за тест“
  shipping: Record<string, number>; // ръчно: € на пратка (за върната – два пъти); празно – от нашите поръчки
  collect: Record<string, number>; // ръчно: дял взети пратки; празно – от нашите поръчки
  publishers: Record<string, string>; // името на издателството във всяка държава
  testDays: number; // колко дни върви тестът
  domains: Record<string, string>; // домейнът на тестовите страници във всяка държава (насочен към OrderDesk)
};
const DEFAULTS: LabSettings = { testBudget: 50, monthCap: 200, minScore: 70, shipping: {}, collect: {}, publishers: {}, testDays: 5, domains: {} };
/** A bare domain name (domashnabiblioteka.bg) – without https://, www. or a path. */
export const cleanDomain = (v: unknown) => {
  const d = String(v ?? "").trim().toLowerCase().replace(/^https?:\/\//, "").replace(/^www\./, "").replace(/[/?#].*$/, "");
  return /^(?=.{4,100}$)([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,24}$/.test(d) ? d : "";
};

const num = (v: unknown, min: number, max: number, dflt: number) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : dflt;
};
const r2 = (n: number) => Math.round(n * 100) / 100;
const text = (v: unknown, max: number) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, max);
/** A list of short texts. Without a forced tool Claude may send a list inside an idea as text („["…"]“) – read it back. */
function list(v: unknown, n: number, max: number) {
  let a: unknown = v;
  if (typeof v === "string") {
    try {
      a = JSON.parse(v.trim());
    } catch {
      a = v.split(/\n+/);
    }
  }
  return (Array.isArray(a) ? a : []).map((x) => text(x, max)).filter(Boolean).slice(0, n);
}

export async function labSettings(): Promise<LabSettings> {
  const s = (await getSetting<any>(cKey("lab"))) || {};
  // Само ръчно зададените; без тях – от нашите поръчки, после приблизително (econOf).
  const per = (o: any, min: number, max: number) => {
    const out: Record<string, number> = {};
    for (const cc of Object.keys(COUNTRIES)) {
      const v = o?.[cc];
      if (v !== undefined && v !== null && v !== "" && Number.isFinite(Number(v))) out[cc] = num(v, min, max, 0);
    }
    return out;
  };
  const pubs: Record<string, string> = {};
  for (const cc of Object.keys(COUNTRIES)) if (text(s.publishers?.[cc], 80)) pubs[cc] = text(s.publishers[cc], 80);
  const domains: Record<string, string> = {};
  for (const cc of Object.keys(COUNTRIES)) if (cleanDomain(s.domains?.[cc])) domains[cc] = cleanDomain(s.domains[cc]);
  return {
    testBudget: num(s.testBudget, 10, 500, DEFAULTS.testBudget),
    monthCap: num(s.monthCap, 0, 5000, DEFAULTS.monthCap),
    minScore: Math.round(num(s.minScore, 30, 95, DEFAULTS.minScore)),
    shipping: per(s.shipping, 0, 50),
    collect: per(s.collect, 0.3, 1),
    publishers: pubs,
    testDays: Math.round(num(s.testDays, 3, 14, DEFAULTS.testDays)),
    domains,
  };
}

export async function saveLabSettings(b: any) {
  const cur = await labSettings();
  const next: any = { ...cur };
  if (b?.testBudget !== undefined) next.testBudget = num(b.testBudget, 10, 500, cur.testBudget);
  if (b?.monthCap !== undefined) next.monthCap = num(b.monthCap, 0, 5000, cur.monthCap);
  if (b?.minScore !== undefined) next.minScore = Math.round(num(b.minScore, 30, 95, cur.minScore));
  // Празно поле – пак от нашите поръчки. Взетите: процент от формата (85) или дял (0.85).
  const merge = (cur: Record<string, any>, v: any, conv: (x: number) => number) => {
    const o: Record<string, any> = { ...cur };
    for (const [cc, x] of Object.entries<any>(v || {})) {
      if (!COUNTRIES[cc]) continue;
      if (x === "" || x === null) delete o[cc];
      else if (Number.isFinite(Number(x))) o[cc] = conv(Number(x));
    }
    return o;
  };
  if (b?.shipping && typeof b.shipping === "object") next.shipping = merge(cur.shipping, b.shipping, (x) => x);
  if (b?.collect && typeof b.collect === "object") next.collect = merge(cur.collect, b.collect, (x) => (x > 1 ? x / 100 : x));
  if (b?.testDays !== undefined) next.testDays = Math.round(num(b.testDays, 3, 14, cur.testDays));
  if (b?.domains && typeof b.domains === "object") {
    const doms = { ...cur.domains };
    for (const [cc, x] of Object.entries<any>(b.domains)) {
      if (!COUNTRIES[cc]) continue;
      const d = cleanDomain(x);
      if (String(x ?? "").trim() && !d) throw new HttpError(400, "domain", `Невалиден домейн за ${COUNTRIES[cc].name}: „${String(x).slice(0, 60)}“ – само името, напр. domashnabiblioteka.bg.`);
      if (d) doms[cc] = d;
      else delete doms[cc];
    }
    next.domains = doms;
  }
  if (b?.publishers && typeof b.publishers === "object") {
    const pubs = { ...cur.publishers };
    for (const [cc, x] of Object.entries<any>(b.publishers)) if (COUNTRIES[cc]) pubs[cc] = text(x, 80);
    next.publishers = pubs;
  }
  await setSetting(cKey("lab"), next);
  return labSettings();
}

// ---------- what we know about each market ----------

export type Facts = Record<string, { orders: number; delivered: number; returned: number; collect: number | null; aov: number | null; ship: number | null; top: { name: string; qty: number }[] }>;

/** Нашите поръчки за последните 120 дни по държави: колко, колко % се вземат, средна стойност, най-продаваните. */
export async function marketFacts(): Promise<Facts> {
  const live = "stage NOT IN ('canceled', 'abandoned', 'duplicate')";
  const [rows, tops, shops, acc] = await Promise.all([
    q<any>(
      `SELECT country, shop, count(*) FILTER (WHERE ${live})::int AS orders,
              count(*) FILTER (WHERE stage = 'delivered')::int AS delivered,
              count(*) FILTER (WHERE stage = 'returned')::int AS returned,
              avg(total_eur) FILTER (WHERE ${live}) AS aov,
              avg(courier_cost) FILTER (WHERE courier_cost > 0) AS ship
         FROM orders WHERE ${inCompany()} AND day > current_date - 120 GROUP BY country, shop`,
    ),
    q<any>(
      `SELECT country, shop, it->>'name' AS name, sum(CASE WHEN it->>'qty' ~ '^[0-9]+(\\.[0-9]+)?$' THEN (it->>'qty')::numeric ELSE 1 END)::int AS qty
         FROM orders, jsonb_array_elements(CASE WHEN jsonb_typeof(items) = 'array' THEN items ELSE '[]'::jsonb END) it
        WHERE ${inCompany()} AND day > current_date - 120 AND ${live} AND coalesce(it->>'name', '') <> ''
        GROUP BY 1, 2, 3 ORDER BY qty DESC LIMIT 200`,
    ),
    q<any>("SELECT id, label, domain, region, currency FROM shops WHERE company_id = $1", [companyId()]),
    getSetting<any>(cKey("acc")),
  ]);
  // Поръчка без държава: държавата на магазина (от Счетоводството, после от името/адреса/валутата – „BeeVenom CZ“, .hu, beevenom-pl…).
  const shopCc: Record<string, string> = {};
  for (const sh of shops) {
    const guess = shopCountry(sh);
    const set = String(acc?.shops?.[sh.id]?.country || "").toUpperCase();
    shopCc[sh.id] = COUNTRIES[set] ? set : COUNTRIES[guess] ? guess : sh.region === "bg" ? "BG" : "";
  }
  const out: Facts = {};
  const ccOf = (raw: unknown, shop: string) => {
    const cc = countryCode(raw) || String(raw || "").trim().toUpperCase();
    return COUNTRIES[cc] ? cc : String(raw || "").trim() ? "" : shopCc[shop] || "";
  };
  const get = (cc: string) => (out[cc] ||= { orders: 0, delivered: 0, returned: 0, collect: null, aov: null, ship: null, top: [] });
  const sums: Record<string, { aov: number; ship: number; shipN: number }> = {};
  for (const r of rows) {
    const cc = ccOf(r.country, r.shop);
    if (!cc) continue;
    const f = get(cc);
    const s = (sums[cc] ||= { aov: 0, ship: 0, shipN: 0 });
    f.orders += r.orders;
    f.delivered += r.delivered;
    f.returned += r.returned;
    s.aov += (Number(r.aov) || 0) * r.orders;
    if (r.ship != null) {
      s.ship += Number(r.ship);
      s.shipN++;
    }
  }
  for (const [cc, f] of Object.entries(out)) {
    const done = f.delivered + f.returned;
    // Под 20 приключени пратки процентът е случаен – тогава не го ползваме.
    f.collect = done >= 20 ? r2(f.delivered / done) : null;
    f.aov = f.orders ? r2(sums[cc].aov / f.orders) : null;
    f.ship = sums[cc].shipN ? r2(sums[cc].ship / sums[cc].shipN) : null;
  }
  for (const t of tops) {
    const cc = ccOf(t.country, t.shop);
    const f = cc ? get(cc) : null;
    if (!f) continue;
    const same = f.top.find((x) => x.name === text(t.name, 80));
    if (same) same.qty += t.qty;
    else if (f.top.length < 8) f.top.push({ name: text(t.name, 80), qty: t.qty });
  }
  for (const f of Object.values(out)) f.top.sort((a, b) => b.qty - a.qty);
  return out;
}

// ---------- the season ahead ----------

const iso = (d: Date) => d.toISOString().slice(0, 10);
const utc = (y: number, m: number, d: number) => new Date(Date.UTC(y, m - 1, d));
const plusDays = (d: Date, n: number) => new Date(d.getTime() + n * 86400e3);

/** Великден (католически – SK, SI, HU, CZ, PL, HR). */
export function westernEaster(y: number) {
  const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4;
  const f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31), day = ((h + l - 7 * m + 114) % 31) + 1;
  return utc(y, month, day);
}
/** Великден (православен – BG, RO, GR): по юлианския календар + 13 дни (вярно за 1900–2099). */
export function orthodoxEaster(y: number) {
  const a = y % 4, b = y % 7, c = y % 19, d = (19 * c + 15) % 30, e = (2 * a + 4 * b - d + 34) % 7;
  const month = Math.floor((d + e + 114) / 31), day = ((d + e + 114) % 31) + 1;
  return plusDays(utc(y, month, day), 13);
}
const nthSunday = (y: number, m: number, n: number) => {
  const first = utc(y, m, 1);
  return plusDays(first, ((7 - first.getUTCDay()) % 7) + (n - 1) * 7);
};

/** Празниците и сезоните в следващите `days` дни – за кои държави и кога да се започне рекламата. */
export function seasonAhead(today: string, days = 150, only: string[] = Object.keys(COUNTRIES)) {
  const start = new Date(today + "T00:00:00Z");
  const end = plusDays(start, days);
  const all = Object.keys(COUNTRIES);
  const orth = all.filter((c) => MARKETS[c]?.church === "orthodox");
  const cath = all.filter((c) => MARKETS[c]?.church === "catholic");
  const out: { from: string; to?: string; name: string; countries: string[] }[] = [];
  for (const y of [start.getUTCFullYear(), start.getUTCFullYear() + 1]) {
    const we = westernEaster(y), oe = orthodoxEaster(y);
    const ev: [Date, string, string[], Date?][] = [
      [utc(y, 1, 1), "Новогодишни решения: по-леко хранене, спорт, ред (цял януари)", all, utc(y, 1, 31)],
      [utc(y, 2, 14), "Свети Валентин", all],
      [utc(y, 3, 8), "8 март – Ден на жената", all],
      [utc(y, 3, 25), "Ден на майката (SI)", ["SI"]],
      [plusDays(oe, -48), "Велики пости (православни) – постни рецепти", orth, plusDays(oe, -1)],
      [plusDays(we, -46), "Великите пости (католически)", cath, plusDays(we, -1)],
      [oe, `Великден (${orth.join(", ")}) – козунаци, агнешко, яйца`, orth],
      [we, `Великден (${cath.join(", ")}) – великденски сладкиши и трапеза`, cath],
      [nthSunday(y, 5, 1), "Ден на майката (HU, RO)", ["HU", "RO"]],
      [nthSunday(y, 5, 2), "Ден на майката (SK, CZ, HR, GR)", ["SK", "CZ", "HR", "GR"]],
      [utc(y, 5, 26), "Ден на майката (PL)", ["PL"]],
      [utc(y, 6, 1), "Лято: скара, салати, бързи ястия, пътувания", all, utc(y, 8, 31)],
      [utc(y, 8, 1), "Зимнина и консервиране – буркани, туршии, сладка", all, utc(y, 10, 15)],
      [utc(y, 9, 1), "Първи учебен ден (BG – 15.09) – кутии за обяд, детски менюта", all],
      [utc(y, 11, 15), "Коледни пости (BG, RO, GR) – постни рецепти до Бъдни вечер", orth, utc(y, 12, 24)],
      [plusDays(utc(y, 11, 1), ((5 - utc(y, 11, 1).getUTCDay() + 7) % 7) + 21), "Черен петък", all],
      [utc(y, 12, 24), "Коледа – подаръци и празнична трапеза (пратките трябва да стигнат до ~20.12)", all],
    ];
    for (const [from, name, cs, to] of ev) {
      const last = to || from;
      const countries = cs.filter((c) => only.includes(c));
      if (!countries.length || last < start || from > end) continue;
      out.push({ from: iso(from), ...(to ? { to: iso(to) } : {}), name, countries });
    }
  }
  return out.sort((a, b) => a.from.localeCompare(b.from));
}

// ---------- economics and the score ----------

export type Econ = {
  price: number;
  unitCost: number;
  vat: number;
  ship: number;
  shipFrom: "orders" | "settings" | "estimate";
  collect: number;
  collectFrom: "orders" | "settings" | "estimate";
  perOrder: number; // печалба на изпратена поръчка преди рекламата
  maxCpa: number; // до толкова € реклама на поръчка – на нула
  goodCpa: number; // целта: остава печалба
  testOrders: number; // колко поръчки се очакват от теста при добра цена на поръчка
};

/** Сметката за една идея в една държава: колко може да струва поръчката от реклама, за да не сме на загуба. */
export function econOf(idea: { kind: string; country: string; econ?: any }, facts: Facts, s: LabSettings): Econ {
  const cc = COUNTRIES[idea.country] ? idea.country : "BG";
  const c = COUNTRIES[cc];
  const price = num(idea.econ?.price, 0, 10000, 0);
  const unitCost = num(idea.econ?.unitCost, 0, 10000, 0);
  const vat = idea.kind === "book" ? c.vatBook : c.vat;
  const ship = s.shipping[cc] ?? facts[cc]?.ship ?? SHIP_FALLBACK[cc] ?? 5;
  const shipFrom = s.shipping[cc] != null ? "settings" : facts[cc]?.ship != null ? "orders" : "estimate";
  const collectFrom = s.collect[cc] != null ? "settings" : facts[cc]?.collect != null ? "orders" : "estimate";
  const collect = s.collect[cc] ?? facts[cc]?.collect ?? COLLECT_FALLBACK;
  const net = price / (1 + vat / 100);
  // Взета пратка: цената без ДДС − себестойността − доставката. Върната: доставката натам и обратно (стоката се връща).
  const perOrder = r2(collect * (net - unitCost - ship) - (1 - collect) * 2 * ship);
  const maxCpa = r2(Math.max(0, perOrder));
  const goodCpa = r2(maxCpa * 0.6);
  return { price, unitCost, vat, ship, shipFrom, collect, collectFrom, perOrder, maxCpa, goodCpa, testOrders: goodCpa > 0 ? Math.round((s.testBudget / goodCpa) * 10) / 10 : 0 };
}

/** Маржът като оценка 1–10: 15 € и повече за реклама на поръчка е отлично, под 3 € е трудно. */
export const marginScore = (maxCpa: number) => Math.max(1, Math.min(10, Math.round(maxCpa / 1.5)));

export function scoreOf(scores: Record<string, unknown>, econ: Econ) {
  const parts: Record<string, number> = {};
  for (const k of AI_PARTS) parts[k] = Math.round(num(scores?.[k], 1, 10, 5));
  parts.margin = econ.price > 0 ? marginScore(econ.maxCpa) : 1;
  let sum = 0;
  for (const [k, w] of Object.entries(WEIGHTS)) sum += (w * parts[k]) / 10;
  return { parts, score: Math.round(sum) };
}

export function verdictOf(score: number | null, s: LabSettings) {
  if (score == null) return "none";
  if (score >= s.minScore) return "go";
  if (score >= s.minScore - 15) return "maybe";
  return "weak";
}

// ---------- the ideas ----------

const COLS = `id, kind, country, title, title_bg, summary, audience, angle, format, theme, status, scores, score, econ, season, evidence, risks, test_plan, notes, source, by, created_at, updated_at`;

function view(row: any, facts: Facts, s: LabSettings) {
  const econ = econOf(row, facts, s);
  return { ...row, id: Number(row.id), calc: econ, parts: scoreOf(row.scores, econ).parts, verdict: verdictOf(row.score, s) };
}

/** Всичко за страницата: идеите (без архивираните – те отделно, последните 30), настройките, пазарите, сезонът. */
export async function labOverview(today: string) {
  const co = companyId();
  const [s, facts, rows, archived, job] = await Promise.all([
    labSettings(),
    marketFacts(),
    q<any>(`SELECT ${COLS} FROM lab_ideas WHERE company_id = $1 AND status <> 'archived' ORDER BY score DESC NULLS LAST, id DESC LIMIT 300`, [co]),
    q<any>(`SELECT ${COLS} FROM lab_ideas WHERE company_id = $1 AND status = 'archived' ORDER BY updated_at DESC LIMIT 30`, [co]),
    labJob(),
  ]);
  return {
    settings: s,
    countries: COUNTRIES,
    kinds: KINDS,
    weights: WEIGHTS,
    facts,
    season: seasonAhead(today, 150),
    ideas: rows.map((r) => view(r, facts, s)),
    archived: archived.map((r) => view(r, facts, s)),
    job,
    fallback: { ship: SHIP_FALLBACK, collect: COLLECT_FALLBACK },
    ai: Boolean(env("ANTHROPIC_API_KEY")),
  };
}

async function rescore(id: number) {
  const row = await one<any>(`SELECT ${COLS} FROM lab_ideas WHERE id = $1 AND company_id = $2`, [id, companyId()]);
  if (!row) throw new HttpError(404, "not_found", "Няма такава идея.");
  const [s, facts] = await Promise.all([labSettings(), marketFacts()]);
  const { score } = scoreOf(row.scores, econOf(row, facts, s));
  const saved = await one<any>(`UPDATE lab_ideas SET score = $3 WHERE id = $1 AND company_id = $2 RETURNING ${COLS}`, [id, companyId(), score]);
  return view(saved, facts, s);
}

/** Полетата на идея от формата (своя идея или поправка) – само познатите, с граници. */
function fields(b: any, partial: boolean) {
  const out: Record<string, unknown> = {};
  const has = (k: string) => !partial || b?.[k] !== undefined;
  if (has("kind")) out.kind = KINDS[b?.kind] ? b.kind : "book";
  if (has("country")) out.country = COUNTRIES[String(b?.country || "").toUpperCase()] ? String(b.country).toUpperCase() : "BG";
  if (has("title")) {
    out.title = text(b?.title, 160);
    if (!out.title) throw new HttpError(400, "title", "Напиши заглавие.");
  }
  for (const [k, max] of [["title_bg", 160], ["summary", 1500], ["audience", 400], ["angle", 400], ["format", 300], ["theme", 120], ["season", 300], ["test_plan", 1000], ["notes", 3000]] as const)
    if (has(k)) out[k] = text(b?.[k], max);
  if (has("evidence")) out.evidence = JSON.stringify(list(b?.evidence, 8, 300));
  if (has("risks")) out.risks = JSON.stringify(list(b?.risks, 8, 300));
  if (b?.econ !== undefined || !partial) out.econ = JSON.stringify({ price: r2(num(b?.econ?.price, 0, 10000, 0)), unitCost: r2(num(b?.econ?.unitCost, 0, 10000, 0)) });
  if (b?.scores !== undefined || !partial) {
    const sc: Record<string, number> = {};
    for (const k of AI_PARTS) sc[k] = Math.round(num(b?.scores?.[k], 1, 10, 5));
    out.scores = JSON.stringify(sc);
  }
  return out;
}

export async function addLabIdea(b: any, by: string) {
  const f = fields(b, false);
  const keys = Object.keys(f);
  const row = await one<any>(
    `INSERT INTO lab_ideas (company_id, source, by, ${keys.join(", ")}) VALUES ($1, 'user', $2, ${keys.map((_, i) => `$${i + 3}`).join(", ")}) RETURNING id`,
    [companyId(), by, ...Object.values(f)],
  );
  return rescore(Number(row.id));
}

export async function editLabIdea(id: number, b: any) {
  const f = fields(b, true);
  if (b?.status !== undefined) {
    if (!STATUSES.includes(b.status)) throw new HttpError(400, "status", "Непознат етап.");
    f.status = b.status as Status;
  }
  const keys = Object.keys(f);
  if (!keys.length) return rescore(id);
  const r = await one<any>(
    `UPDATE lab_ideas SET ${keys.map((k, i) => `${k} = $${i + 3}`).join(", ")}, updated_at = now() WHERE id = $1 AND company_id = $2 RETURNING id`,
    [id, companyId(), ...Object.values(f)],
  );
  if (!r) throw new HttpError(404, "not_found", "Няма такава идея.");
  return rescore(id);
}

export async function deleteLabIdea(id: number) {
  const r = await one<any>("DELETE FROM lab_ideas WHERE id = $1 AND company_id = $2 AND status IN ('idea', 'archived') RETURNING id", [id, companyId()]);
  if (!r) throw new HttpError(400, "not_deletable", "Изтриват се само идеи, които още не са тествани. Другите се архивират.");
  return { ok: true };
}

// ---------- Claude: new ideas ----------

const LAB_TOOL = {
  name: "lab_ideas",
  description: "Върни новите идеи с оценките им.",
  input_schema: {
    type: "object",
    properties: {
      ideas: {
        type: "array",
        items: {
          type: "object",
          properties: {
            country: { type: "string", enum: Object.keys(COUNTRIES), description: "пазарът за теста" },
            title: { type: "string", description: "заглавието на езика на пазара – както би го нарекъл местен издател/търговец" },
            title_bg: { type: "string", description: "преводът на заглавието на български" },
            summary: { type: "string", description: "2–3 изречения на български: какво е и защо ще се купи" },
            audience: { type: "string", description: "за кого (на български)" },
            angle: { type: "string", description: "куката за рекламата – една мисъл на български" },
            format: { type: "string", description: "книга: страници, размер, корица, цветна или не; продукт: какво точно" },
            price: { type: "number", description: "продажна цена в € с ДДС, реалистична за пазара при наложен платеж" },
            unit_cost: { type: "number", description: "себестойност на брой в € (книга: печат в тираж 50–100 бр.)" },
            demand: { type: "integer", minimum: 1, maximum: 10, description: "търсене сега и в следващите 2–3 месеца" },
            competition: { type: "integer", minimum: 1, maximum: 10, description: "10 = малко и слаба конкуренция, 1 = пренаситено" },
            fit: { type: "integer", minimum: 1, maximum: 10, description: "пасва ли на нашите клиенти и на наложения платеж, лесно ли се прави" },
            season: { type: "integer", minimum: 1, maximum: 10, description: "моментът: 10 = идеалното време да се тества сега" },
            risk: { type: "integer", minimum: 1, maximum: 10, description: "10 = нисък риск (без авторски права, здравни твърдения, марки)" },
            when: { type: "string", description: "кога да се продава и докога (на български)" },
            evidence: { type: "array", items: { type: "string" }, description: "2–4 конкретни причини от дадените данни (сезон, реклами на конкуренти, наши продажби)" },
            risks: { type: "array", items: { type: "string" }, description: "1–3 риска" },
            test_plan: { type: "string", description: "как да се тества евтино с лендинг и ~50 € реклама за 5–7 дни" },
          },
          required: ["country", "title", "title_bg", "summary", "audience", "angle", "format", "price", "unit_cost", "demand", "competition", "fit", "season", "risk", "when", "evidence", "risks", "test_plan"],
        },
      },
    },
    required: ["ideas"],
  },
};

export type GenParams = { kind: string; countries: string[]; theme: string; n: number; note?: string };

export function genParams(b: any): GenParams {
  const countries = (Array.isArray(b?.countries) ? b.countries : [b?.countries]).map((c: unknown) => String(c || "").toUpperCase()).filter((c: string) => COUNTRIES[c]);
  return {
    kind: KINDS[b?.kind] ? b.kind : "book",
    countries: countries.length ? [...new Set<string>(countries)] : ["BG"],
    theme: text(b?.theme, 200),
    n: Math.round(num(b?.n, 1, 8, 5)),
    note: text(b?.note, 1500) || undefined,
  };
}

const JOB_ACCOUNT = "lab";

export async function labJob() {
  return one<any>(
    "SELECT id, status, params, result, error, created_at, started_at, finished_at FROM ads_jobs WHERE company_id = $1 AND account_id = $2 AND kind = 'lab_ideas' ORDER BY id DESC LIMIT 1",
    [companyId(), JOB_ACCOUNT],
  );
}

/** Нови идеи – в опашката на фоновата функция (по една заявка наведнъж, до 20 на ден). */
export async function enqueueLab(p: GenParams, by: string) {
  if (!env("ANTHROPIC_API_KEY")) throw new HttpError(503, "ai_unavailable", "AI не е достъпен в момента.");
  const co = companyId();
  const open = await one<any>(
    "SELECT * FROM ads_jobs WHERE company_id = $1 AND account_id = $2 AND kind = 'lab_ideas' AND status IN ('waiting', 'running') AND created_at > now() - interval '20 minutes'",
    [co, JOB_ACCOUNT],
  );
  if (open) return open;
  if (!(await hit(cKey("lab_gen"), 20, 86400))) throw new HttpError(429, "limit", "Днес вече поиска много идеи. Опитай утре.");
  return one<any>("INSERT INTO ads_jobs (company_id, account_id, kind, params, by) VALUES ($1, $2, 'lab_ideas', $3::jsonb, $4) RETURNING *", [co, JOB_ACCOUNT, JSON.stringify(p), by]);
}

/** Рекламите на конкурентите, които вървят най-дълго (значи им носят пари) – за пазарите на заявката. */
async function marketAds(countries: string[]) {
  const rows = await q<any>(
    `SELECT page_name, country, bodies, titles, started_at, stopped_at FROM ads_market
      WHERE company_id = $1 AND country = ANY($2) AND seen_at > now() - interval '60 days'
      ORDER BY (stopped_at IS NULL) DESC, started_at ASC NULLS LAST LIMIT 30`,
    [companyId(), countries],
  );
  const now = Date.now();
  return rows.map((r) => {
    const days = r.started_at ? Math.round(((r.stopped_at ? new Date(r.stopped_at).getTime() : now) - new Date(r.started_at).getTime()) / 86400e3) : null;
    const body = text((r.titles || [])[0] || "", 80) + " – " + text((r.bodies || [])[0] || "", 220);
    return `[${r.country}] ${text(r.page_name, 60)}${days != null ? ` (върви ${days} дни${r.stopped_at ? ", спряна" : ""})` : ""}: ${body}`;
  });
}

const SYSTEM = `Ти си продуктов стратег на малък издател и онлайн търговец от България. Продаваме с наложен платеж през реклами във Facebook и Instagram в България, Словакия, Словения, Унгария, а от декември 2026 и в Чехия, Полша, Румъния, Гърция и Хърватия. Търсим нови книги и продукти, които да тестваме евтино: лендинг и до 50 € реклама за 5–7 дни; ако тестът мине – правим ги.

Правила:
- Книгите ги пишем ние (оригинален текст и рецепти, проверени от носител на езика) и ги печатаме в малък тираж 50–100 бр. Не копираме чужди книги, не ползваме имена на известни готвачи, автори или марки в заглавието.
- Без здравни и медицински обещания („лекува“, „отслабваш с 10 кг“) – само ползи, които са верни.
- Заглавието е на езика на пазара, естествено, както би го нарекъл местен издател; давай и превод на български.
- Цените са реалистични за пазара при наложен платеж; себестойността – реалистична за малък тираж (цветният печат е по-скъп).
- Оценките са честни. Не измисляй числа (търсения, продажби) – причините са само от дадените данни и от това, което знаеш за сезона и пазара.
- Идеите са различни една от друга (различен ъгъл, читател или повод), не варианти на едно и също, и не повтарят идеите, които вече имаме.
- Ако са дадени няколко пазара, разпредели идеите между тях там, където пасват (местната кухня и празници са различни).`;

/** The background job: Claude → the ideas → scored and saved. */
export async function runLabJob(job: any) {
  const p = genParams(job.params || {});
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Sofia" }).format(new Date());
  const [s, facts, ads, have] = await Promise.all([
    labSettings(),
    marketFacts(),
    marketAds(p.countries),
    q<any>("SELECT title_bg, title FROM lab_ideas WHERE company_id = $1 ORDER BY id DESC LIMIT 60", [companyId()]),
  ]);
  const markets = p.countries
    .map((cc) => {
      const f = facts[cc];
      const c = COUNTRIES[cc];
      const sales = f
        ? `${f.orders} поръчки за 120 дни, взети ${f.collect != null ? Math.round(f.collect * 100) + "%" : "– (малко данни)"}, средна поръчка ${f.aov ?? "–"} €; най-продавани: ${f.top.map((t) => `${t.name} (${t.qty})`).join(", ") || "–"}`
        : "още нямаме продажби там";
      return `- ${cc} (${c.name}, език: ${c.langName}${s.publishers[cc] ? `, издателство „${s.publishers[cc]}“` : ""}): ${sales}`;
    })
    .join("\n");
  const season = seasonAhead(today, 150, p.countries)
    .map((e) => `- ${e.from}${e.to ? ` – ${e.to}` : ""}: ${e.name} [${e.countries.join(", ")}]`)
    .join("\n");
  const msg = [
    `Днес е ${today}. Дай ${p.n} идеи.`,
    `Вид: ${KINDS[p.kind]}.`,
    `Тема: ${p.theme || "свободна – това, което има най-голям шанс сега"}.`,
    p.note ? `Бележка от собственика: ${p.note}` : "",
    `\nПазари:\n${markets}`,
    `\nСезонът напред (рекламата започва 3–6 седмици по-рано; книга в малък тираж се печата за ~2 седмици):\n${season || "–"}`,
    `\nРеклами на конкуренти от библиотеката на Meta (дълго вървящите обикновено печелят):\n${ads.length ? ads.map((a) => "- " + a).join("\n") : "– няма събрани"}`,
    `\nИдеи, които вече имаме (не ги повтаряй):\n${have.length ? have.map((h) => `- ${h.title_bg || h.title}`).join("\n") : "– няма"}`,
  ]
    .filter(Boolean)
    .join("\n");
  const out = await toolAnswer({ model: ADS_MODEL(), max_tokens: 1200 * p.n + 1500, system: SYSTEM, tools: [LAB_TOOL], messages: [{ role: "user", content: msg }] });
  const ideas = (Array.isArray(out.ideas) ? out.ideas : []).slice(0, p.n);
  if (!ideas.length) throw new Error("AI не върна идеи. Опитай пак.");
  const ids: number[] = [];
  for (const i of ideas) {
    const country = p.countries.includes(String(i.country || "").toUpperCase()) ? String(i.country).toUpperCase() : p.countries[0];
    const f = fields(
      {
        kind: p.kind,
        country,
        title: i.title || i.title_bg,
        title_bg: i.title_bg,
        summary: i.summary,
        audience: i.audience,
        angle: i.angle,
        format: i.format,
        theme: p.theme,
        season: i.when,
        test_plan: i.test_plan,
        evidence: i.evidence,
        risks: i.risks,
        econ: { price: i.price, unitCost: i.unit_cost },
        scores: { demand: i.demand, competition: i.competition, fit: i.fit, season: i.season, risk: i.risk },
      },
      false,
    );
    const econ = econOf({ kind: p.kind, country, econ: JSON.parse(f.econ as string) }, facts, s);
    const score = scoreOf(JSON.parse(f.scores as string), econ).score;
    const keys = Object.keys(f);
    const row = await one<any>(
      `INSERT INTO lab_ideas (company_id, source, by, job_id, score, ${keys.join(", ")}) VALUES ($1, 'ai', $2, $3, $4, ${keys.map((_, n) => `$${n + 5}`).join(", ")}) RETURNING id`,
      [companyId(), job.by || "auto", job.id, score, ...Object.values(f)],
    );
    ids.push(Number(row.id));
  }
  return { ideas: ids.length, ids };
}
