// Рекламен мениджър → Структура: планове за нови кампании и ад сетове, направени от нулата през Meta API.
//  - createPlan / editPlan: какво да се направи (държава, линк, страница, пиксел, цел, бюджет, ад сетове, реклами).
//  - checkPlan: нашите правила (дневният таван, поръчките седмично, 3–6 реклами, линкът на магазина, целта) +
//    Meta „само проверка“ (execution_options validate_only) – нищо не се прави.
//  - buildPlan: прави в Meta всичко НА ПАУЗА (кампания → ад сетове → реклами) и спира на „готов“; продължава оттам,
//    докъдето е стигнал (meta), ако заявката свърши времето си или Meta върне грешка.
//  - launchPlan: след одобрение пуска ад сетовете и кампанията през doAction (в Дневника, с „Върни“); при копие с
//    цел „Потвърдена поръчка“ спира стария ад сет, при нова кампания на мястото на стара ASC – старата.
//  - deletePlan: трие направеното в Meta (само преди пускане).
import { one, q } from "./db.mts";
import { HttpError } from "./http.mts";
import { companyId } from "./tenant.mts";
import { getRates, rateFor } from "./fx.mts";
import { MetaError, createAd, fromMinor, graph, metaToken, toMinor } from "./meta.mts";
import { UTM_TAGS, adsSettings, doAction, goalsOf, saveAd, upsertObjects } from "./ads.mts";
import { dsaFor, metaChoices, site } from "./lab-test.mts";
import { invoiceSettings } from "./invoices.mts";
import { capiSetups } from "./capi.mts";
import { notifyTeam } from "./chat.mts";

const ID = /^\d{3,25}$/;
const KINDS = ["campaign", "adset", "convert"] as const;
const ROLES = ["main", "existing", "test"] as const;
const COLS = "id, account_id, kind, title, status, spec, checks, meta, step, error, created_by, approved_by, launched_at, created_at, updated_at";
const r2 = (n: number) => Math.round(n * 100) / 100;
const str = (v: unknown, n: number) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, n);
const num = (v: unknown, min: number, max: number, d: number) => {
  const x = Number(String(v ?? "").replace(",", "."));
  return Number.isFinite(x) ? Math.min(max, Math.max(min, Math.round(x * 100) / 100)) : d;
};
const ids = (v: unknown) => (Array.isArray(v) ? [...new Set(v.map((x) => String(x ?? "").trim()).filter((x) => ID.test(x)))].slice(0, 10) : []);
const metaMsg = (e: any) => (e instanceof MetaError ? e.message : e?.message || String(e));
const bad = (msg: string) => new HttpError(400, "plan", msg);

export type AdsetSpec = { role: (typeof ROLES)[number]; name: string; budget: number | null; cap: number | null; ageMin: number; ageMax: number; advantage: boolean; include: string[]; exclude: string[] };
export type PlanSpec = {
  kind: (typeof KINDS)[number];
  name: string;
  campaignId: string;
  copyAdset: string;
  replaces: string;
  shop: string;
  country: string;
  link: string;
  pageId: string;
  pageName: string;
  pixelId: string;
  event: "purchase" | "confirmed";
  ccId: string;
  level: "cbo" | "abo";
  budget: number;
  adsets: AdsetSpec[];
  ads: { from: "ad" | "idea"; id: string }[];
};

// ---------- the spec ----------

/** What the page (or a suggestion) sends → a clean plan. Defaults: one broad ad set (Advantage+), 18–65. */
export function cleanSpec(raw: any): PlanSpec {
  const kind = KINDS.includes(raw?.kind) ? raw.kind : "campaign";
  const cc = String(raw?.country || "").trim().toUpperCase();
  const country = /^[A-Z]{2}$/.test(cc) ? cc : "BG";
  const level = raw?.level === "abo" ? "abo" : "cbo";
  const budget = num(raw?.budget, 0, 10000, 0);
  const link = str(raw?.link, 500);
  const adsets: AdsetSpec[] = (Array.isArray(raw?.adsets) && raw.adsets.length ? raw.adsets : [{ role: "main" }]).slice(0, 4).map((x: any, i: number) => {
    const role = ROLES.includes(x?.role) ? x.role : i === 0 ? "main" : "test";
    const advantage = role === "existing" ? false : x?.advantage !== false;
    let ageMin = Math.round(num(x?.ageMin, 18, 65, 18));
    let ageMax = Math.round(num(x?.ageMax, 18, 65, 65));
    if (ageMax < ageMin) ageMax = ageMin;
    // Advantage+ audience: the age up to 65 is only a hint for Meta, the lowest age may be fixed up to 25.
    if (advantage) {
      ageMax = 65;
      ageMin = Math.min(25, ageMin);
    }
    return {
      role,
      name: str(x?.name, 200) || `${country} · ${role === "existing" ? "стари клиенти" : role === "test" ? "тест" : "широка"} · ${ageMin}–${ageMax}`,
      budget: x?.budget != null && x.budget !== "" ? num(x.budget, 1, 10000, 0) || null : null,
      cap: x?.cap != null && x.cap !== "" ? num(x.cap, 1, 10000, 0) || null : null,
      ageMin,
      ageMax,
      advantage,
      include: ids(x?.include),
      exclude: ids(x?.exclude),
    };
  });
  const ads = (Array.isArray(raw?.ads) ? raw.ads : [])
    .map((a: any) => ({ from: a?.from === "idea" ? "idea" : "ad", id: String(a?.id ?? "").trim() }))
    .filter((a: any) => (a.from === "idea" ? /^\d{1,12}$/.test(a.id) : ID.test(a.id)))
    .filter((a: any, i: number, all: any[]) => all.findIndex((b) => b.from === a.from && b.id === a.id) === i)
    .slice(0, 10);
  return {
    kind,
    name: str(raw?.name, 200) || `${country} · Продажби`,
    campaignId: ID.test(String(raw?.campaignId || "")) ? String(raw.campaignId) : "",
    copyAdset: ID.test(String(raw?.copyAdset || "")) ? String(raw.copyAdset) : "",
    replaces: ID.test(String(raw?.replaces || "")) ? String(raw.replaces) : "",
    shop: str(raw?.shop, 60),
    country,
    link: /^https:\/\//i.test(link) ? link : "",
    pageId: ID.test(String(raw?.pageId || "")) ? String(raw.pageId) : "",
    pageName: str(raw?.pageName, 120),
    pixelId: ID.test(String(raw?.pixelId || "")) ? String(raw.pixelId) : "",
    event: raw?.event === "confirmed" ? "confirmed" : "purchase",
    ccId: ID.test(String(raw?.ccId || "")) ? String(raw.ccId) : "",
    level,
    budget,
    adsets: kind === "convert" ? [] : kind === "adset" ? adsets.slice(0, 1) : adsets,
    ads,
  };
}

const titleOf = (s: PlanSpec) =>
  s.kind === "convert" ? `Копие с цел „Потвърдена поръчка“: ${s.name}` : s.kind === "adset" ? `Нов ад сет: ${s.adsets[0]?.name || s.name}` : `Нова кампания: ${s.name}`;

async function accountOf(account: string) {
  const acc = await one<any>("SELECT id, name, currency FROM meta_accounts WHERE company_id = $1 AND id = $2", [companyId(), account]);
  if (!acc) throw new HttpError(404, "not_found", "Няма такъв рекламен профил.");
  return acc;
}

async function planOf(id: number) {
  const p = await one<any>(`SELECT ${COLS} FROM ads_plans WHERE id = $1 AND company_id = $2 AND status <> 'deleted'`, [id, companyId()]);
  if (!p) throw new HttpError(404, "not_found", "Няма такъв план.");
  return p;
}

export function planView(p: any) {
  return {
    id: Number(p.id),
    account: p.account_id,
    kind: p.kind,
    title: p.title,
    status: p.status,
    spec: p.spec,
    checks: p.checks,
    meta: { campaign: p.meta?.campaign_id || "", campaignNew: !!p.meta?.campaign_new, adsets: (p.meta?.adsets || []).map((x: any) => x.id), ads: (p.meta?.ads || []).length },
    step: p.step,
    error: p.error,
    by: p.created_by,
    approvedBy: p.approved_by,
    launchedAt: p.launched_at,
    createdAt: p.created_at,
    updatedAt: p.updated_at,
  };
}

export async function listPlans(account: string) {
  const rows = await q<any>(`SELECT ${COLS} FROM ads_plans WHERE company_id = $1 AND account_id = $2 AND status <> 'deleted' ORDER BY created_at DESC LIMIT 30`, [companyId(), account]);
  return rows.map(planView);
}

/** For the form: the pages, pixels, campaigns (Meta), the ads with a creative and the ready ideas with a banner. */
export async function planChoices(account: string) {
  const co = companyId();
  const [base, ads, ideas, camps] = await Promise.all([
    metaChoices(account).catch((e: any) => ({ connected: false, error: e?.message || String(e) }) as any),
    q<any>(
      `SELECT a.id, a.name, a.effective_status, a.info->>'thumb' AS thumb, a.info->>'link' AS link, a.info->>'page_id' AS page, c.name AS campaign
         FROM meta_objects a LEFT JOIN meta_objects c ON c.company_id = a.company_id AND c.id = a.campaign_id
        WHERE a.company_id = $1 AND a.account_id = $2 AND a.level = 'ad' AND coalesce(a.info->>'creative_id', '') <> '' AND a.status <> 'ARCHIVED'
        ORDER BY (a.effective_status = 'ACTIVE') DESC, a.created_time DESC NULLS LAST LIMIT 80`,
      [co, account],
    ),
    q<any>(
      `SELECT id, angle, texts, coalesce(meta_url, image_url) AS image, status FROM ads_ideas
        WHERE company_id = $1 AND account_id = $2 AND image_hash IS NOT NULL AND status IN ('ready', 'launched') ORDER BY created_at DESC LIMIT 30`,
      [co, account],
    ),
    q<any>(
      `SELECT id, name, effective_status, daily_budget, lifetime_budget, info->>'smart' AS smart FROM meta_objects
        WHERE company_id = $1 AND account_id = $2 AND level = 'campaign' AND status <> 'ARCHIVED' ORDER BY (effective_status = 'ACTIVE') DESC, name`,
      [co, account],
    ),
  ]);
  return {
    connected: !!base.connected,
    pages: base.pages || [],
    pixels: base.pixels || [],
    campaigns: camps.map((c) => ({ id: c.id, name: c.name, on: c.effective_status === "ACTIVE", cbo: c.daily_budget != null || c.lifetime_budget != null, asc: c.smart === "AUTOMATED_SHOPPING_ADS" })),
    ads: ads.map((a) => ({ id: a.id, name: a.name, on: a.effective_status === "ACTIVE", thumb: a.thumb || "", link: a.link || "", page: a.page || "", campaign: a.campaign || "" })),
    ideas: ideas.map((i) => ({ id: Number(i.id), angle: i.angle, headline: i.texts?.headline || "", image: i.image || "", status: i.status })),
  };
}

export async function createPlan(account: string, raw: any, by: string) {
  await accountOf(account);
  const spec = cleanSpec(raw);
  if (spec.kind === "convert" && spec.copyAdset && !spec.campaignId)
    spec.campaignId = (await one<any>("SELECT campaign_id FROM meta_objects WHERE company_id = $1 AND account_id = $2 AND id = $3", [companyId(), account, spec.copyAdset]))?.campaign_id || "";
  const r = await one<any>(
    `INSERT INTO ads_plans (company_id, account_id, kind, title, spec, created_by) VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
    [companyId(), account, spec.kind, titleOf(spec).slice(0, 300), JSON.stringify(spec), by],
  );
  return checkPlan(Number(r.id));
}

export async function editPlan(id: number, raw: any) {
  const p = await planOf(id);
  if (p.status !== "draft") throw bad("Планът вече е направен в Meta – промените го там или го изтрий и направи нов.");
  const spec = cleanSpec({ ...p.spec, ...raw, kind: p.kind });
  await q("UPDATE ads_plans SET spec = $2, title = $3, updated_at = now() WHERE id = $1", [id, JSON.stringify(spec), titleOf(spec).slice(0, 300)]);
  return checkPlan(id);
}

// ---------- the check ----------

type Check = { ok: boolean; sev: "bad" | "warn" | "ok"; text: string };

/** The daily budget the plan adds (€) and what it takes away (the old ad set / campaign it replaces). */
async function budgetDelta(p: any, acc: any, rate: number) {
  const s: PlanSpec = p.spec;
  const co = companyId();
  const eur = (x: unknown) => (Number(x) || 0) / rate;
  let add = 0;
  let cbo = false;
  if (s.kind === "campaign") {
    cbo = s.level === "cbo";
    add = cbo ? s.budget : s.adsets.reduce((a, x) => a + (x.budget || 0), 0);
  } else if (s.kind === "adset") {
    const c = await one<any>("SELECT daily_budget, lifetime_budget FROM meta_objects WHERE company_id = $1 AND id = $2", [co, s.campaignId]);
    cbo = c?.daily_budget != null || c?.lifetime_budget != null;
    add = cbo ? 0 : s.adsets[0]?.budget || 0;
  } else {
    const x = await one<any>("SELECT daily_budget, effective_status FROM meta_objects WHERE company_id = $1 AND id = $2", [co, s.copyAdset]);
    add = x?.daily_budget != null ? eur(x.daily_budget) : 0;
  }
  let minus = 0;
  if (s.kind === "convert") {
    const x = await one<any>("SELECT daily_budget, effective_status FROM meta_objects WHERE company_id = $1 AND id = $2", [co, s.copyAdset]);
    if (x?.effective_status === "ACTIVE" && x.daily_budget != null) minus = eur(x.daily_budget);
  }
  if (s.replaces) {
    const c = await one<any>("SELECT daily_budget, effective_status FROM meta_objects WHERE company_id = $1 AND id = $2", [co, s.replaces]);
    if (c?.effective_status === "ACTIVE" && c.daily_budget != null) minus = eur(c.daily_budget);
  }
  const now = await one<any>(
    `SELECT coalesce(sum(daily_budget), 0)::float AS s FROM meta_objects WHERE company_id = $1 AND account_id = $2 AND effective_status = 'ACTIVE' AND daily_budget IS NOT NULL AND level IN ('adset', 'campaign')`,
    [co, acc.id],
  );
  return { add: r2(add), minus: r2(minus), now: r2(eur(now?.s)), cbo };
}

/** Our rules, then Meta's „validate only“ for what can be checked before anything exists. */
export async function checkPlan(id: number) {
  const p = await planOf(id);
  const s: PlanSpec = p.spec;
  const acc = await accountOf(p.account_id);
  const rate = rateFor(acc.currency, await getRates());
  const settings = await adsSettings();
  const g = goalsOf(settings, p.account_id);
  const co = companyId();
  const out: Check[] = [];
  const push = (ok: boolean, text: string, sev: "bad" | "warn" = "bad") => out.push({ ok, sev: ok ? "ok" : sev, text });

  // Where it goes.
  if (s.kind === "campaign") push(!!s.name, "Име на кампанията.");
  if (s.kind === "adset" || s.kind === "convert") {
    const c = s.campaignId ? await one<any>("SELECT id, name, info FROM meta_objects WHERE company_id = $1 AND account_id = $2 AND id = $3 AND level = 'campaign'", [co, p.account_id, s.campaignId]) : null;
    push(!!c, c ? `В кампания „${c.name}“.` : "Избери кампания в този профил.");
    if (c?.info?.smart === "AUTOMATED_SHOPPING_ADS") push(false, "Старите Advantage+ shopping кампании не приемат нови ад сетове – направи нова кампания.");
  }
  if (s.kind === "convert") {
    const x = s.copyAdset ? await one<any>("SELECT id, name, lifetime_budget FROM meta_objects WHERE company_id = $1 AND account_id = $2 AND id = $3 AND level = 'adset'", [co, p.account_id, s.copyAdset]) : null;
    push(!!x, x ? `Копие на „${x.name}“ със същата аудитория и бюджет.` : "Няма ад сета за копиране.");
    if (x?.lifetime_budget != null) push(false, "Ад сетът е с бюджет за целия период – такъв се копира в Ads Manager.");
  }
  // The goal.
  if (s.event === "confirmed") {
    const st = (await capiSetups())[s.pixelId];
    push(!!s.ccId && !!s.pixelId, s.ccId ? "Цел: „Потвърдена поръчка (OrderDesk)“ – учи само от потвърдените поръчки." : "Няма преобразуване „Потвърдена поръчка“ – направи го в таб „Сигнал“.");
    if (s.ccId && st?.conv?.id && String(st.conv.id) !== s.ccId) push(false, "Преобразуването е от друг пиксел – избери пиксела на магазина.", "warn");
  } else if (s.kind !== "convert") push(!!s.pixelId, s.pixelId ? "Цел: покупка в пиксела." : "Избери пиксел (пикселът на магазина).");

  if (s.kind !== "convert") {
    // The page, the link, the country.
    push(!!s.pageId, s.pageId ? `Страница: ${s.pageName || s.pageId}.` : "Избери Facebook страница.");
    const needLink = s.ads.some((a) => a.from === "idea");
    if (needLink || s.link) push(!!s.link, s.link ? `Линк: ${s.link}` : "Сложи линк към лендинга (https://…).");
    if (s.shop && s.link) {
      const sh = await one<any>("SELECT domain, label FROM shops WHERE company_id = $1 AND id = $2", [co, s.shop]);
      const dom = String(sh?.domain || "").replace(/^www\./, "").split("/")[0].toLowerCase();
      let h = "";
      try {
        h = new URL(s.link).hostname.replace(/^www\./, "").toLowerCase();
      } catch {}
      if (dom && h && dom !== h) push(false, `Линкът (${h}) не е към магазина „${sh?.label || s.shop}“ (${dom}).`, "warn");
    }
    // The audience.
    for (const x of s.adsets) {
      if (x.role === "existing" && !x.include.length) push(false, `„${x.name}“: изберете аудиторията на старите клиенти.`);
      if (x.role === "main" && x.include.length) push(false, `„${x.name}“: широкият ад сет е без избрани аудитории – Meta сама намира купувачите.`, "warn");
    }
    // The ads.
    const n = s.ads.length;
    push(n >= 1, n ? `${n} реклам${n === 1 ? "а" : "и"} във всеки ад сет.` : "Избери поне една реклама (съществуваща или готова идея).");
    if (n && (n < 3 || n > 6)) push(false, n < 3 ? "Препоръката е 3–6 различни реклами – Meta има от какво да избира." : "Над 6 реклами при малък бюджет – Meta не успява да ги изпробва.", "warn");
  }

  // The money: the daily cap and the orders a week.
  const d = await budgetDelta(p, acc, rate);
  if (s.kind === "campaign" && s.level === "cbo") push(s.budget >= 1, s.budget >= 1 ? `Бюджет на кампанията: ${s.budget} €/ден.` : "Сложи дневен бюджет на кампанията.");
  if (!d.cbo && s.kind !== "convert") for (const x of s.adsets) push(!!x.budget, x.budget ? `„${x.name}“: ${x.budget} €/ден.` : `„${x.name}“: сложи дневен бюджет.`);
  const after = r2(d.now + d.add - d.minus);
  push(after <= g.dailyCap + 0.5, `Дневен бюджет на профила след пускане: ${after} € (таван ${g.dailyCap} €).`);
  if (d.add > 0 && g.targetCpa > 0) {
    const w = Math.round(((d.add * 7) / g.targetCpa) * 10) / 10;
    const wt = String(w).replace(".", ",");
    if (w < 10) push(false, `Около ${wt} поръчки седмично при цел ${g.targetCpa} € на поръчка – малко, Meta ще учи бавно. По-добре е нова реклама в работещ ад сет.`, "warn");
    else push(true, `Около ${wt} поръчки седмично при цел ${g.targetCpa} € на поръчка.`);
  }
  for (const x of s.adsets) if (x.cap && d.cbo && s.budget && x.cap > s.budget) push(false, `„${x.name}“: таванът е над бюджета на кампанията.`, "warn");

  // Meta: validate only (nothing is made).
  const token = await metaToken();
  let metaOk: boolean | null = null;
  let metaText = "";
  if (!token) push(false, "Няма връзка с Meta.");
  else if (!out.some((c) => c.sev === "bad")) {
    try {
      if (s.kind === "campaign") await graph(token, "POST", `${p.account_id}/campaigns`, { ...campaignParams(s, acc, rate), execution_options: ["validate_only"] });
      else if (s.kind === "adset") {
        const dsa = await dsaFor(token, p.account_id, (await invoiceSettings()).seller.name || s.pageName);
        await tryEvents(s, (po) => graph(token, "POST", `${p.account_id}/adsets`, { ...adsetParams(s, s.adsets[0], s.campaignId, d.cbo, acc, rate, dsa, po), execution_options: ["validate_only"] }));
      } else {
        const src = await sourceAdset(token, s.copyAdset);
        await tryEvents(s, (po) => graph(token, "POST", `${p.account_id}/adsets`, { ...copyParams(src, s, po), execution_options: ["validate_only"] }));
      }
      metaOk = true;
      metaText = "Meta провери настройките – приема ги.";
    } catch (e: any) {
      metaOk = false;
      metaText = `Meta не приема: ${metaMsg(e)}`;
    }
    out.push({ ok: !!metaOk, sev: metaOk ? "ok" : "bad", text: metaText });
  }
  const checks = { at: new Date().toISOString(), ok: !out.some((c) => c.sev === "bad"), list: out, budget: d, meta: metaOk };
  await q("UPDATE ads_plans SET checks = $2, updated_at = now() WHERE id = $1", [id, JSON.stringify(checks)]);
  return planView(await planOf(id));
}

// ---------- what goes to Meta ----------

function campaignParams(s: PlanSpec, acc: any, rate: number) {
  const base: Record<string, unknown> = { name: s.name.slice(0, 200), objective: "OUTCOME_SALES", status: "PAUSED", special_ad_categories: [], buying_type: "AUCTION" };
  if (s.level === "cbo") return { ...base, daily_budget: toMinor(s.budget * rate, acc.currency), bid_strategy: "LOWEST_COST_WITHOUT_CAP" };
  // Without a campaign budget Meta asks whether the ad sets may share budget – no.
  return { ...base, is_adset_budget_sharing_enabled: false };
}

/** The goal: a purchase in the pixel, or the custom conversion „Потвърдена поръчка“ (category Purchase; some
 *  accounts want it as OTHER – tried second). */
const promoted = (s: PlanSpec, type = "PURCHASE") =>
  s.event === "confirmed" && s.ccId ? { pixel_id: s.pixelId, custom_event_type: type, custom_conversion_id: s.ccId } : { pixel_id: s.pixelId, custom_event_type: "PURCHASE" };

async function tryEvents<T>(s: PlanSpec, fn: (po: any) => Promise<T>): Promise<T> {
  try {
    return await fn(promoted(s));
  } catch (e) {
    if (s.event !== "confirmed" || !(e instanceof MetaError) || !/custom_event_type|promoted|conversion|event type/i.test(e.message)) throw e;
    return fn(promoted(s, "OTHER"));
  }
}

function adsetParams(s: PlanSpec, x: AdsetSpec, campaignId: string, cbo: boolean, acc: any, rate: number, dsa: { payor: string; beneficiary: string }, po: any) {
  const targeting: Record<string, unknown> = {
    geo_locations: { countries: [s.country] },
    age_min: x.ageMin,
    age_max: x.ageMax,
    targeting_automation: { advantage_audience: x.advantage ? 1 : 0 },
  };
  if (x.include.length) targeting.custom_audiences = x.include.map((id) => ({ id }));
  if (x.exclude.length) targeting.excluded_custom_audiences = x.exclude.map((id) => ({ id }));
  const out: Record<string, unknown> = {
    name: x.name.slice(0, 200),
    campaign_id: campaignId,
    status: "PAUSED",
    billing_event: "IMPRESSIONS",
    optimization_goal: "OFFSITE_CONVERSIONS",
    destination_type: "WEBSITE",
    promoted_object: po,
    targeting,
    dsa_payor: dsa.payor,
    dsa_beneficiary: dsa.beneficiary,
  };
  if (cbo) {
    // A cap inside a campaign budget: this ad set may not take more than this a day.
    if (x.cap) out.daily_spend_cap = toMinor(x.cap * rate, acc.currency);
  } else {
    out.daily_budget = toMinor((x.budget || 0) * rate, acc.currency);
    out.bid_strategy = "LOWEST_COST_WITHOUT_CAP";
  }
  return out;
}

const SRC_FIELDS = "name,campaign_id,daily_budget,lifetime_budget,bid_strategy,bid_amount,billing_event,optimization_goal,destination_type,targeting,promoted_object,dsa_payor,dsa_beneficiary,attribution_spec,daily_spend_cap,daily_min_spend_target";
async function sourceAdset(token: string, id: string) {
  try {
    return await graph<any>(token, "GET", id, { fields: SRC_FIELDS });
  } catch (e) {
    if (e instanceof MetaError && e.code === 100) return graph<any>(token, "GET", id, { fields: SRC_FIELDS.replace(",daily_spend_cap,daily_min_spend_target", "") });
    throw e;
  }
}

/** The copy of an ad set: the same audience, budget, bid and DSA – only the goal is the confirmed order. */
function copyParams(src: any, s: PlanSpec, po: any) {
  if (src.lifetime_budget && Number(src.lifetime_budget) > 0) throw new MetaError("Ад сетът е с бюджет за целия период – копирай го в Ads Manager.");
  const out: Record<string, unknown> = {
    name: s.name.slice(0, 200),
    campaign_id: src.campaign_id,
    status: "PAUSED",
    billing_event: src.billing_event || "IMPRESSIONS",
    optimization_goal: "OFFSITE_CONVERSIONS",
    destination_type: src.destination_type || "WEBSITE",
    promoted_object: po,
    targeting: src.targeting,
  };
  for (const k of ["daily_budget", "bid_strategy", "bid_amount", "attribution_spec", "dsa_payor", "dsa_beneficiary", "daily_spend_cap", "daily_min_spend_target"]) if (src[k] != null && src[k] !== "") out[k] = src[k];
  return out;
}

// ---------- building it in Meta (paused) ----------

/** Make it in Meta, paused, from where it stopped. Returns when it is ready, failed, or the time is up (the page asks
 *  again while it is „building“). */
export async function buildPlan(id: number, by: string, deadline = Date.now() + 20_000) {
  let p = await planOf(id);
  if (p.status === "ready" || p.status === "live") return planView(p);
  if (!["draft", "building", "failed"].includes(p.status)) throw bad("Този план не може да се прави.");
  if (p.status === "draft" && !p.checks?.ok) {
    await checkPlan(id);
    p = await planOf(id);
    if (!p.checks?.ok) throw bad("Проверката не мина – виж червените редове.");
  }
  const got = await one<any>(
    `UPDATE ads_plans SET lock_at = now(), status = 'building', error = NULL, approved_by = coalesce(approved_by, $2), updated_at = now()
      WHERE id = $1 AND (lock_at IS NULL OR lock_at < now() - interval '90 seconds') RETURNING ${COLS}`,
    [id, by],
  );
  if (!got) return planView(p); // another request is building it now
  p = got;
  try {
    const done = await buildSteps(p, deadline);
    if (done) {
      await q("UPDATE ads_plans SET status = 'ready', step = '', lock_at = NULL, updated_at = now() WHERE id = $1", [id]);
      await notifyTeam(companyId(), `🏗 Структура: готово за одобрение – ${p.title}. Всичко е на пауза в Meta.\n${site()}/menidzhar/?a=${encodeURIComponent(p.account_id)}#struktura`).catch(() => false);
    } else await q("UPDATE ads_plans SET lock_at = NULL, updated_at = now() WHERE id = $1", [id]);
  } catch (e: any) {
    await q("UPDATE ads_plans SET status = 'failed', error = $2, lock_at = NULL, updated_at = now() WHERE id = $1", [id, String(metaMsg(e)).slice(0, 500)]);
  }
  return planView(await planOf(id));
}

async function buildSteps(p: any, deadline: number): Promise<boolean> {
  const co = companyId();
  const s: PlanSpec = p.spec;
  const token = await metaToken();
  if (!token) throw new Error("OrderDesk не е свързан с Meta.");
  const acc = await accountOf(p.account_id);
  const rate = rateFor(acc.currency, await getRates());
  const m: any = { ...(p.meta || {}) };
  m.adsets = Array.isArray(m.adsets) ? m.adsets : [];
  m.ads = Array.isArray(m.ads) ? m.ads : [];
  const save = (step: string) => q("UPDATE ads_plans SET meta = $2, step = $3, updated_at = now() WHERE id = $1", [p.id, JSON.stringify(m), step]);
  const late = () => Date.now() > deadline;
  const fail = (what: string, e: any) => new Error(`${what}: ${metaMsg(e)}`);

  // 1) The campaign.
  let cbo = false;
  if (s.kind === "campaign") {
    cbo = s.level === "cbo";
    if (!m.campaign_id) {
      try {
        const r: any = await graph(token, "POST", `${p.account_id}/campaigns`, campaignParams(s, acc, rate));
        m.campaign_id = String(r.id);
        m.campaign_new = true;
      } catch (e) {
        throw fail("Meta не направи кампанията", e);
      }
      await upsertObjects([[co, m.campaign_id, "campaign", p.account_id, m.campaign_id, null, s.name.slice(0, 400), "PAUSED", "PAUSED", cbo ? s.budget * rate : null, null, JSON.stringify({ objective: "OUTCOME_SALES", plan: Number(p.id) })]]);
      await save("Кампанията е готова…");
    }
  } else {
    const campaignId = s.kind === "adset" ? s.campaignId : (await one<any>("SELECT campaign_id FROM meta_objects WHERE company_id = $1 AND id = $2", [co, s.copyAdset]))?.campaign_id || s.campaignId;
    m.campaign_id = campaignId;
    const c = await one<any>("SELECT daily_budget, lifetime_budget FROM meta_objects WHERE company_id = $1 AND id = $2", [co, campaignId]);
    cbo = c?.daily_budget != null || c?.lifetime_budget != null;
  }
  if (late()) return false;

  // 2) The ad sets.
  if (s.kind === "convert") {
    if (!m.adsets.length) {
      let r: any;
      try {
        const src = await sourceAdset(token, s.copyAdset);
        m.campaign_id = String(src.campaign_id || m.campaign_id);
        r = await tryEvents(s, (po) => graph(token, "POST", `${p.account_id}/adsets`, copyParams(src, s, po)));
        m.adsets.push({ i: 0, id: String(r.id), budget: fromMinor(src.daily_budget, acc.currency) });
      } catch (e) {
        throw fail("Meta не направи копието на ад сета", e);
      }
      await upsertObjects([[co, String(r.id), "adset", p.account_id, m.campaign_id, String(r.id), s.name.slice(0, 400), "PAUSED", "PAUSED", m.adsets[0].budget, null,
        JSON.stringify({ goal: "OFFSITE_CONVERSIONS", plan: Number(p.id), po: { pixel: s.pixelId, event: "PURCHASE", cc: s.ccId } })]]);
      await save("Ад сетът е готов…");
    }
  } else {
    let dsa = m.dsa;
    for (let i = 0; i < s.adsets.length; i++) {
      if (m.adsets.some((x: any) => x.i === i)) continue;
      if (late()) return false;
      if (!dsa) dsa = m.dsa = await dsaFor(token, p.account_id, (await invoiceSettings()).seller.name || s.pageName);
      const x = { ...s.adsets[i] };
      // Existing customers: those who bought in the last 30 days are left out (an audience made once).
      if (x.role === "existing" && s.pixelId) {
        const recent = await ensureAudience(token, p.account_id, s.pixelId, "Доставили – 30 дни (OrderDesk)", "OrderDelivered", 30).catch(() => "");
        if (recent && !x.exclude.includes(recent)) x.exclude = [...x.exclude, recent];
      }
      let r: any;
      try {
        r = await tryEvents(s, (po) => graph(token, "POST", `${p.account_id}/adsets`, adsetParams(s, x, m.campaign_id, cbo, acc, rate, dsa, po)));
      } catch (e) {
        throw fail(`Meta не направи ад сета „${x.name}“`, e);
      }
      m.adsets.push({ i, id: String(r.id) });
      await upsertObjects([[co, String(r.id), "adset", p.account_id, m.campaign_id, String(r.id), x.name.slice(0, 400), "PAUSED", "PAUSED", cbo ? null : (x.budget || 0) * rate, null,
        JSON.stringify({ goal: "OFFSITE_CONVERSIONS", plan: Number(p.id), geo: [s.country], age: [x.ageMin, x.ageMax], aud: x.include, xaud: x.exclude, adv: x.advantage, cap: x.cap,
          po: { pixel: s.pixelId, event: "PURCHASE", cc: s.event === "confirmed" ? s.ccId : "" } })]]);
      await save(`Ад сетове: ${m.adsets.length} от ${s.adsets.length}…`);
    }
  }

  // 3) The ads: active inside the paused ad sets – nothing runs until „Пусни“.
  const list = s.kind === "convert"
    ? (await q<any>(
        `SELECT id FROM meta_objects WHERE company_id = $1 AND adset_id = $2 AND level = 'ad' AND effective_status = 'ACTIVE' AND coalesce(info->>'creative_id', '') <> '' ORDER BY created_time DESC NULLS LAST LIMIT 10`,
        [co, s.copyAdset],
      )).map((a) => ({ from: "ad" as const, id: String(a.id) }))
    : s.ads;
  if (!list.length) throw new Error(s.kind === "convert" ? "В стария ад сет няма активни реклами за копиране." : "Няма избрани реклами.");
  const ig = await one<any>(
    `SELECT info->>'instagram_id' AS ig FROM meta_objects WHERE company_id = $1 AND account_id = $2 AND level = 'ad' AND info->>'page_id' = $3 AND coalesce(info->>'instagram_id', '') <> '' LIMIT 1`,
    [co, p.account_id, s.pageId],
  ).catch(() => null);
  for (const set of m.adsets) {
    for (let j = 0; j < list.length; j++) {
      if (m.ads.some((a: any) => a.set === set.id && a.j === j)) continue;
      if (late()) return false;
      const a = list[j];
      let adId = "";
      if (a.from === "ad") {
        const src = await one<any>("SELECT name, info FROM meta_objects WHERE company_id = $1 AND id = $2 AND level = 'ad'", [co, a.id]);
        if (!src?.info?.creative_id) throw new Error(`Рекламата ${a.id} няма криейтив в OrderDesk – натисни „Обнови от Meta“.`);
        try {
          const r: any = await graph(token, "POST", `${p.account_id}/ads`, { name: String(src.name || a.id).slice(0, 400), adset_id: set.id, creative: { creative_id: src.info.creative_id }, status: "ACTIVE" });
          adId = String(r.id);
        } catch (e) {
          throw fail(`Рекламата „${src.name}“ не стана`, e);
        }
      } else {
        const idea = await one<any>("SELECT id, angle, texts, image_hash FROM ads_ideas WHERE company_id = $1 AND account_id = $2 AND id = $3", [co, p.account_id, Number(a.id)]);
        if (!idea?.image_hash) throw new Error("Идеята няма банер в Meta.");
        try {
          const r = await createAd(token, {
            account: p.account_id,
            adsetId: set.id,
            name: `${idea.angle || idea.texts?.headline || "Идея"} · П${p.id}`,
            pageId: s.pageId,
            instagramId: ig?.ig || undefined,
            imageHash: idea.image_hash,
            link: s.link,
            primary: idea.texts?.primary || "",
            headline: idea.texts?.headline || "",
            description: idea.texts?.description || undefined,
            cta: "ORDER_NOW",
            urlTags: UTM_TAGS,
            status: "ACTIVE",
          });
          adId = r.adId;
        } catch (e) {
          throw fail(`Рекламата „${idea.angle}“ не стана`, e);
        }
        await q(
          `INSERT INTO ads_angles (company_id, ad_id, account_id, angle, source) VALUES ($1, $2, $3, $4, 'idea') ON CONFLICT (company_id, ad_id) DO UPDATE SET angle = EXCLUDED.angle, source = 'idea', at = now()`,
          [co, adId, p.account_id, String(idea.angle || "").slice(0, 200)],
        ).catch(() => null);
        await q("UPDATE ads_ideas SET status = 'launched', ad_id = coalesce(ad_id, $2), updated_at = now() WHERE id = $1", [idea.id, adId]).catch(() => null);
      }
      m.ads.push({ set: set.id, j, id: adId });
      await saveAd(token, p.account_id, adId).catch(() => null);
      await save(`Реклами: ${m.ads.length} от ${list.length * m.adsets.length}…`);
    }
  }
  return true;
}

/** An audience of the pixel's event for `days` (made once, found by its name). */
async function ensureAudience(token: string, account: string, pixel: string, name: string, event: string, days: number) {
  const r = await graph<any>(token, "GET", `${account}/customaudiences`, { fields: "id,name", limit: 200 });
  const has = (r?.data || []).find((x: any) => x.name === name);
  if (has) return String(has.id);
  const rule = { inclusions: { operator: "or", rules: [{ event_sources: [{ id: pixel, type: "pixel" }], retention_seconds: days * 86400, filter: { operator: "and", filters: [{ field: "event", operator: "eq", value: event }] } }] } };
  const made = await graph<any>(token, "POST", `${account}/customaudiences`, { name, rule: JSON.stringify(rule), retention_days: days, prefill: true, description: `Взели пратка през последните ${days} дни (OrderDesk) – за изключване.` });
  return String(made.id);
}

// ---------- approve and launch, delete ----------

export async function launchPlan(id: number, by: string) {
  const p = await planOf(id);
  if (p.status !== "ready") throw bad("Планът не е готов за пускане.");
  const s: PlanSpec = p.spec;
  const acc = await accountOf(p.account_id);
  const rate = rateFor(acc.currency, await getRates());
  const g = goalsOf(await adsSettings(), p.account_id);
  const d = await budgetDelta(p, acc, rate);
  const after = r2(d.now + d.add - d.minus);
  if (after > g.dailyCap + 0.5) throw new HttpError(400, "cap", `След пускане дневният бюджет ще е ${after} € – над тавана ${g.dailyCap} € от целите. Вдигни тавана или намали бюджета.`);
  const m = p.meta || {};
  const reason = `план П${id}: ${p.title}`.slice(0, 300);
  const done: string[] = [];
  for (const x of m.adsets || []) {
    await doAction({ account: p.account_id, kind: "activate", level: "adset", id: x.id, reason }, by);
    done.push(x.id);
  }
  if (m.campaign_new) await doAction({ account: p.account_id, kind: "activate", level: "campaign", id: m.campaign_id, reason }, by);
  // What the new one replaces stops (logged, can be undone in Дневник).
  const stop = s.kind === "convert" ? s.copyAdset : s.replaces;
  let stopped = "";
  if (stop) {
    const o = await one<any>("SELECT level, effective_status FROM meta_objects WHERE company_id = $1 AND id = $2", [companyId(), stop]);
    if (o && o.effective_status === "ACTIVE") {
      await doAction({ account: p.account_id, kind: "pause", level: o.level, id: stop, reason: `заменен от план П${id}` }, by).catch(() => null);
      stopped = stop;
    }
  }
  await q("UPDATE ads_plans SET status = 'live', launched_at = now(), approved_by = $2, meta = meta || $3::jsonb, updated_at = now() WHERE id = $1", [id, by, JSON.stringify({ stopped })]);
  return planView(await planOf(id));
}

/** Before the launch: what was made in Meta goes (the new campaign with all in it, or the new ad sets). */
export async function deletePlan(id: number) {
  const p = await planOf(id);
  if (p.status === "live") throw bad("Планът е пуснат – спри кампанията или ад сета в таб „Реклами“.");
  if (p.status === "building" && p.lock_at && Date.now() - Date.parse(p.lock_at) < 90_000) throw bad("Планът се прави в момента – опитай след минута.");
  const m = p.meta || {};
  const gone: string[] = m.campaign_new && m.campaign_id ? [m.campaign_id] : (m.adsets || []).map((x: any) => x.id);
  if (gone.length) {
    const token = await metaToken();
    if (!token) throw bad("Няма връзка с Meta – направеното там не може да се изтрие.");
    for (const oid of gone) {
      try {
        await graph(token, "DELETE", oid);
      } catch (e: any) {
        if (!(e instanceof MetaError && (e.code === 100 || /does not exist|unsupported/i.test(e.message)))) throw new HttpError(502, "meta", metaMsg(e));
      }
    }
    const co = companyId();
    await q(
      `UPDATE meta_objects SET status = 'ARCHIVED', effective_status = 'DELETED' WHERE company_id = $1 AND (id = ANY($2::text[]) OR campaign_id = ANY($2::text[]) OR adset_id = ANY($2::text[]))`,
      [co, gone],
    );
  }
  await q("UPDATE ads_plans SET status = 'deleted', updated_at = now() WHERE id = $1", [id]);
  return { ok: true };
}
