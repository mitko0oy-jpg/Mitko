import {checkStats,outdated,readPenalty} from "./reliable-read.mts";
import { applicable, forbiddenCopy, readBook } from "./business-memory.mts";
import {entryReport,entryReason,checkEntry} from "./entry-ads.mts";
import { goalBlock } from "./ad-diagnostics.mts";
import { exactAd } from "./ad-source.mts";
// Рекламен мениджър: Meta рекламите на фирмата, управлявани от OrderDesk.
//  - syncMeta(): профилите, кампаниите, ад сетовете, рекламите и числата по дни → meta_* (в синхронизацията на 30 мин).
//  - accountReport(): дървото кампания › ад сет › реклама с разхода от Meta, реалните поръчки и взетите пари от
//    OrderDesk (orders.src от utm параметрите), лендинга (visit_days + Clarity) и присъдата на ads-engine.
//  - runAdsAuto(): по режима на профила – ръчен (само показва), полуавтоматичен (предложения за одобрение),
//    автоматичен (прави ги сам, в границите от целите) – на всеки „checkEveryHours“ часа в работните часове.
//  - doAction() / undo(): всяка промяна минава оттук и се пише в ads_actions.
import { getSetting, one, q, setSetting, tx } from "./db.mts";
import { HttpError, env } from "./http.mts";
import { getRates, rateFor } from "./fx.mts";
import { dataHold, groupHold, staleAds } from "./creative-strategy.mts";
import { companyId, cKey } from "./tenant.mts";
import { offerPage } from "./banner-memory.mts";
import { accountResults } from "./creative-results.mts";
import { budgetLimit, keyFor, localLimit } from "./offer-goals.mts";
import { adsetLang, LANG_COUNTRY, LANG_NAMES } from "./countries.mts";
import { clarityPages, pathOf } from "./clarity.mts";
import { notifyTeam } from "./chat.mts";
import {dueReview,reviewActions,type BlockedAction} from "./review-window.mts";
import { adFinance } from "./ad-finance.mts";
import { accountLedger, breakEven, takeOf, type Econ } from "./profit.mts";
import {
  DEFAULT_GOALS,
  MODES,
  VERDICTS,
  cleanGoals,
  convOf,
  decide,
  goalOverrides,
  inHours,
  purchaseRatio,
  type Action,
  type Goals,
  type Mode,
} from "./ads-engine.mts";
import {
  MetaError,
  adInsights,
  adPreview,
  adWeek,
  copyObject,
  createAd,
  creativeInfo,
  fromMinor,
  getAd,
  isTokenError,
  listAdAccounts,
  listAds,
  listAdsets,
  listCampaigns,
  metaEvents,
  metaToken,
  noteTokenState,
  rename,
  setDailyBudget,
  setStatus,
  swapBanner,
  toMinor,
} from "./meta.mts";

// ---------- settings ----------

export type AccountConf = { managed: boolean; shop: string; mode?: Mode; lang?: string; goals?: Partial<Goals> };
export type AdsSettings = {
  mode: Mode;
  defaults: Goals;
  accounts: Record<string, AccountConf>;
  copyRules: string;
  notify: boolean;
  aiDaily: boolean;
};

export const DEFAULT_RULES = `- Козметика (Регламент 1223/2009): без обещания за лечение – не „лекува“, „спира болката“, „без болка“, „премахва артрита“.
- Само реални числа и факти (брой поръчки, отзиви, състав) – нищо измислено.
- Без измислени лекари, експерти и клиенти.
- Ясна оферта: какво получава, цена, безплатна доставка / подарък, ако има.
- Кратко, живо, на „ти“ или „Вие“ според страницата; 1–3 емоджита най-много.`;

export const UTM_TAGS = "utm_source=facebook&utm_medium=paid&utm_campaign={{campaign.name}}&utm_term={{adset.name}}&utm_content={{ad.name}}&utm_id={{ad.id}}";

export async function adsSettings(): Promise<AdsSettings> {
  const s = (await getSetting<any>(cKey("ads"))) || {};
  const defaults = cleanGoals(s.defaults || {}, DEFAULT_GOALS);
  return {
    mode: MODES.includes(s.mode) ? s.mode : "manual",
    defaults,
    accounts: s.accounts && typeof s.accounts === "object" ? s.accounts : {},
    copyRules: typeof s.copyRules === "string" ? s.copyRules : DEFAULT_RULES,
    notify: s.notify !== false,
    aiDaily: s.aiDaily === true,
  };
}

export const goalsOf = (s: AdsSettings, account: string): Goals => cleanGoals(s.accounts[account]?.goals || {}, s.defaults);
export const modeOf = (s: AdsSettings, account: string): Mode => s.accounts[account]?.mode || s.mode;

// Atomic, owner-selected set. Only proposal generation, never a Meta write.
export async function setReviewCycle(ids:string[]){
  if(!ids.length||new Set(ids).size!==ids.length)throw new HttpError(400,"profiles","Провери списъка.");
  const co=companyId(),key=cKey("ads"),ai=cKey("ads_auto");
  return tx(async db=>{
    const found=await db("SELECT id FROM meta_accounts WHERE company_id=$1 AND id=ANY($2::text[])",[co,ids]);
    if(found.length!==ids.length)throw new HttpError(409,"profiles","Обнови списъка.");
    const read=async(k:string)=>{
      await db("INSERT INTO settings (key,value) VALUES ($1,'{}') ON CONFLICT DO NOTHING",[k]);
      return (await db("SELECT value FROM settings WHERE key=$1 FOR UPDATE",[k]))[0].value;
    };
    const s=await read(key),gen=await read(ai);
    gen.accounts ||= {};
    for(const id of ids){
      const prev=s.accounts?.[id];
      if(!prev?.managed||!["manual","semi"].includes(prev.mode||s.mode||"manual"))throw new HttpError(409,"mode","Провери режима на профила.");
      prev.mode="semi";
      prev.goals={...prev.goals,checkEveryHours:72,lookbackDays:3,scaleEveryHours:72,learningHours:72};
      gen.accounts[id]={...gen.accounts[id],local:false,off:true};
    }
    for(const [k,v] of [[key,s],[ai,gen]])await db("UPDATE settings SET value=$2,updated_at=now() WHERE key=$1",[k,JSON.stringify(v)]);
    await db("UPDATE ads_actions SET status='expired', decided_at=now() WHERE company_id=$1 AND account_id=ANY($2::text[]) AND status='proposed'",[co,ids]);
  });
}

export async function saveAdsSettings(raw: any) {
  const cur = await adsSettings();
  const known = new Set((await q<any>("SELECT id FROM meta_accounts WHERE company_id = $1", [companyId()])).map((r) => r.id));
  const shops = new Set((await q<any>("SELECT id FROM shops WHERE company_id = $1", [companyId()])).map((r) => r.id));
  const defaults = raw.defaults ? cleanGoals(raw.defaults, DEFAULT_GOALS) : cur.defaults;
  const accounts: Record<string, AccountConf> = { ...cur.accounts };
  for (const [id, a] of Object.entries<any>(raw.accounts || {})) {
    if (!known.has(id)) continue;
    const prev = accounts[id] || { managed: false, shop: "" };
    const next: AccountConf = {
      managed: typeof a.managed === "boolean" ? a.managed : prev.managed,
      shop: typeof a.shop === "string" && (a.shop === "" || shops.has(a.shop)) ? a.shop : prev.shop,
    };
    const mode = a.mode === "" ? undefined : MODES.includes(a.mode) ? a.mode : prev.mode;
    if (mode) next.mode = mode;
    const lang = typeof a.lang === "string" && (a.lang === "" || LANG_NAMES[a.lang]) ? a.lang : prev.lang;
    if (lang) next.lang = lang;
    const goals = a.goals ? goalOverrides(cleanGoals(a.goals, defaults), defaults) : prev.goals;
    if (goals && Object.keys(goals).length) next.goals = goals;
    accounts[id] = next;
  }
  const s: AdsSettings = {
    mode: MODES.includes(raw.mode) ? raw.mode : cur.mode,
    defaults,
    accounts,
    copyRules: typeof raw.copyRules === "string" ? raw.copyRules.slice(0, 4000) : cur.copyRules,
    notify: typeof raw.notify === "boolean" ? raw.notify : cur.notify,
    aiDaily: typeof raw.aiDaily === "boolean" ? raw.aiDaily : cur.aiDaily,
  };
  await setSetting(cKey("ads"), s);
  return s;
}

type State = { lastEval?: Record<string, string>; lastAi?: Record<string, string>; synced?: string };
export const getState = async () => (await getSetting<State>(cKey("ads_state"))) || {};
export const putState = (s: State) => setSetting(cKey("ads_state"), s);

// ---------- days ----------

export const sofiaDay = (d = new Date()) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Sofia", year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
export function addDay(day: string, n: number) {
  const d = new Date(day + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** The language of an account's ads, from the name or the shop it belongs to. */
export function guessLang(name: string, shop = "") {
  const s = `${name} ${shop}`.toLowerCase();
  if (/словак|slovak|\bsk\b|vcel|slovensk/.test(s)) return "sk";
  if (/унгар|hungar|\bhu\b|magyar/.test(s)) return "hu";
  if (/словен|sloven|\bsi\b|\bsl\b/.test(s)) return "sl";
  if (/чехи|czech|\bcz\b|česk/.test(s)) return "cs";
  if (/полша|polsk|poland|\bpl\b/.test(s)) return "pl";
  if (/румън|romania|\bro\b/.test(s)) return "ro";
  if (/гърци|greece|\bgr\b|ελλ/.test(s)) return "el";
  if (/хърват|croatia|hrvat|\bhr\b/.test(s)) return "hr";
  return "bg";
}

// ---------- sync ----------

const ACTIVE = "ACTIVE";

/** The ad accounts the token sees → meta_accounts. */
export async function syncAccounts(token: string) {
  const list = await listAdAccounts(token);
  for (const a of list) {
    await q(
      `INSERT INTO meta_accounts (company_id, id, name, currency, timezone, status) VALUES ($1, $2, $3, $4, $5, $6)
       ON CONFLICT (company_id, id) DO UPDATE SET name = excluded.name, currency = excluded.currency, timezone = excluded.timezone, status = excluded.status`,
      [companyId(), String(a.id), String(a.name || a.id).trim().slice(0, 200), String(a.currency || "EUR"), String(a.timezone_name || ""), Number(a.account_status) || null],
    );
  }
  return list.length;
}

async function upsertObjects(rows: any[][]) {
  for (let i = 0; i < rows.length; i += 150) {
    const part = rows.slice(i, i + 150);
    const params: unknown[] = [];
    const values = part.map((r) => {
      params.push(...r);
      const n = params.length;
      return `(${Array.from({ length: 12 }, (_, k) => `$${n - 11 + k}`).join(", ")})`;
    });
    await q(
      `INSERT INTO meta_objects (company_id, id, level, account_id, campaign_id, adset_id, name, status, effective_status, daily_budget, lifetime_budget, info)
       SELECT v.company_id::int, v.id, v.level, v.account_id, v.campaign_id, v.adset_id, v.name, v.status, v.effective_status, v.daily_budget::numeric, v.lifetime_budget::numeric, v.info::jsonb
         FROM (VALUES ${values.join(", ")}) AS v(company_id, id, level, account_id, campaign_id, adset_id, name, status, effective_status, daily_budget, lifetime_budget, info)
       ON CONFLICT (company_id, id) DO UPDATE SET level = excluded.level, account_id = excluded.account_id, campaign_id = excluded.campaign_id, adset_id = excluded.adset_id,
         name = excluded.name, status = excluded.status, effective_status = excluded.effective_status, lifetime_budget = excluded.lifetime_budget,
         -- A budget raised outside OrderDesk counts as an increase too (the automatic mode waits before raising it again).
         info = meta_objects.info || excluded.info ||
           -- A new creative on the same ad ID must not inherit yesterday's sales.
           CASE WHEN excluded.level = 'ad' AND coalesce(meta_objects.info->>'creative_id','') <> ''
                  AND coalesce(excluded.info->>'creative_id','') <> ''
                  AND meta_objects.info->>'creative_id' <> excluded.info->>'creative_id'
                THEN jsonb_build_object('banner_changed_on', (now() AT TIME ZONE 'Europe/Sofia')::date)
                ELSE '{}'::jsonb END ||
           CASE WHEN excluded.daily_budget > coalesce(meta_objects.daily_budget, 0) AND meta_objects.daily_budget IS NOT NULL
                  THEN jsonb_build_object('budget_up_at', now()) ELSE '{}'::jsonb END,
         daily_budget = excluded.daily_budget, seen_at = now()`,
      params,
    );
  }
}

/** One account: structure every time, the numbers of the last 3 days (35 once a day). */
export async function syncAccount(token: string, acc: { id: string; currency: string; full_at: string | null }, deadline: number, quick = false) {
  const co = companyId();
  const cur = acc.currency || "EUR";
  const [camps, sets, ads] = await Promise.all([listCampaigns(token, acc.id, deadline), listAdsets(token, acc.id, deadline), listAds(token, acc.id, deadline)]);
  const rows: any[][] = [];
  for (const c of camps)
    rows.push([co, String(c.id), "campaign", acc.id, String(c.id), null, String(c.name || "").slice(0, 400), c.status, c.effective_status, fromMinor(c.daily_budget, cur), fromMinor(c.lifetime_budget, cur),
      JSON.stringify({ objective: c.objective || "", bid: c.bid_strategy || "", created: c.created_time || null })]);
  for (const s of sets)
    rows.push([co, String(s.id), "adset", acc.id, String(s.campaign_id), String(s.id), String(s.name || "").slice(0, 400), s.status, s.effective_status, fromMinor(s.daily_budget, cur), fromMinor(s.lifetime_budget, cur),
      JSON.stringify({ goal: s.optimization_goal || "", bid: s.bid_strategy || "", learning: s.learning_stage_info?.status || null, created: s.created_time || null })]);
  for (const a of ads)
    rows.push([co, String(a.id), "ad", acc.id, String(a.campaign_id), String(a.adset_id), String(a.name || "").slice(0, 400), a.status, a.effective_status, null, null,
      JSON.stringify({ ...creativeInfo(a.creative), created: a.created_time || null })]);
  if(!camps.length||!sets.length||!ads.length){
    const previous=await q<any>("SELECT DISTINCT level FROM meta_objects WHERE company_id=$1 AND account_id=$2 AND status <> 'ARCHIVED'",[co,acc.id]);
    if(previous.some(x=>!rows.some(r=>r[2]===x.level)))throw Error("Meta върна празен списък за познат профил. Запазени са старите данни.");
  }
  await upsertObjects(rows);
  // Gone from Meta (deleted / archived): kept for the history, marked.
  await q(`UPDATE meta_objects SET status = 'ARCHIVED', effective_status = 'ARCHIVED' WHERE company_id = $1 AND account_id = $2 AND seen_at < now() - interval '2 minutes' AND status <> 'ARCHIVED'`, [co, acc.id]);
  await q(`UPDATE meta_objects SET created_time = (info->>'created')::timestamptz WHERE company_id = $1 AND account_id = $2 AND created_time IS NULL AND info->>'created' IS NOT NULL`, [co, acc.id]);

  // Numbers by day.
  const today = sofiaDay();
  // The 35 days are read in the background (the sync); a button press reads the last 3 days.
  const full = !quick && (!acc.full_at || Date.now() - Date.parse(acc.full_at) > 20 * 3600e3);
  const since = addDay(today, full ? -34 : -2);
  let stats = 0;
  if (Date.now() >= deadline) throw new Error("Няма време за статистиката от Meta. Изчаквам следващото обновяване.");
  {
    const ins = await adInsights(token, acc.id, since, today, deadline);
    // One row per ad and day (the weeks may overlap at the edges).
    const seen = new Set<string>();
    const rowsIn = ins.filter((r) => {
      const k = `${r.ad_id}|${r.date_start}`;
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });
    const vals: any[][] = rowsIn.map((r) => {
      const ev = metaEvents(r);
      return [co, String(r.ad_id), r.date_start, acc.id, String(r.adset_id || ""), String(r.campaign_id || ""), Number(r.spend) || 0, Number(r.impressions) || 0, Number(r.reach) || 0,
        Number(r.inline_link_clicks) || 0, ev.purchases, ev.purchase_value, ev.lpv, ev.atc, ev.checkouts];
    });
    // A report must see either the entire previous window or the entire new one.
    await tx(async (write) => {
      await write("SELECT pg_advisory_xact_lock(hashtext($1))",["meta-stats:"+co+":"+acc.id]);
      const known=await write<{day:string}>("SELECT DISTINCT day::text AS day FROM meta_stats WHERE company_id=$1 AND account_id=$2 AND day BETWEEN $3::date AND $4::date AND spend>0",[co,acc.id,since,today]);
      checkStats(rowsIn,known,since,today);
      await write("DELETE FROM meta_stats WHERE company_id=$1 AND account_id=$2 AND day BETWEEN $3::date AND $4::date",[co,acc.id,since,today]);
      for (let i = 0; i < vals.length; i += 150) {
        const part = vals.slice(i, i + 150);
        const params: unknown[] = [];
        const values = part.map((r) => {
          params.push(...r);
          const n = params.length;
          return `(${Array.from({ length: 15 }, (_, k) => `$${n - 14 + k}`).join(", ")})`;
        });
        await write(
          `INSERT INTO meta_stats (company_id, ad_id, day, account_id, adset_id, campaign_id, spend, impressions, reach, clicks, purchases, purchase_value, lpv, atc, checkouts)
           SELECT v.c::int, v.ad, v.d::date, v.acc, v.s, v.cp, v.sp::numeric, v.im::int, v.re::int, v.cl::int, v.pu::numeric, v.pv::numeric, v.lp::numeric, v.at::numeric, v.ch::numeric
             FROM (VALUES ${values.join(", ")}) AS v(c, ad, d, acc, s, cp, sp, im, re, cl, pu, pv, lp, at, ch)
           ON CONFLICT (company_id, ad_id, day) DO UPDATE SET spend = excluded.spend, impressions = excluded.impressions, reach = excluded.reach, clicks = excluded.clicks,
             purchases = excluded.purchases, purchase_value = excluded.purchase_value, lpv = excluded.lpv, atc = excluded.atc, checkouts = excluded.checkouts`,
          params,
        );
      }
    });
    stats = vals.length;
  }
  // Frequency over the last 7 days (it cannot be added up from days).
  if (Date.now() < deadline) {
    const week = await adWeek(token, acc.id).catch(() => []);
    for (let i = 0; i < week.length; i += 200) {
      const part = week.slice(i, i + 200);
      await q(
        `UPDATE meta_objects o SET info = o.info || jsonb_build_object('freq7', v.f::numeric, 'ctr7', v.c::numeric)
           FROM (SELECT * FROM jsonb_to_recordset($3::jsonb) AS x(id text, f text, c text)) v
          WHERE o.company_id = $1 AND o.account_id = $2 AND o.id = v.id`,
        [co, acc.id, JSON.stringify(part.map((w: any) => ({ id: String(w.ad_id), f: String(Number(w.frequency) || 0), c: String(Number(w.inline_link_click_ctr) || 0) })))],
      );
    }
  }
  await q(`UPDATE meta_accounts SET synced_at = now(), last_error = NULL${full ? ", full_at = now()" : ""} WHERE company_id = $1 AND id = $2`, [co, acc.id]);
  return { campaigns: camps.length, adsets: sets.length, ads: ads.length, stats, full, never: !full && !acc.full_at };
}

/** The managed accounts (or one). Token problems are kept on the connection, the rest on the account. */
export async function syncMeta(deadline: number, only = "", quick = false) {
  const token = await metaToken();
  if (!token) return { skipped: "not connected" };
  const s = await adsSettings();
  const out: Record<string, unknown> = {};
  try {
    const st = await getState();
    // The list of accounts: once an hour is enough.
    if (!st.synced || Date.now() - Date.parse(st.synced) > 3600e3 || only === "*") {
      out.accounts = await syncAccounts(token);
      await putState({ ...(await getState()), synced: new Date().toISOString() });
    }
  } catch (e: any) {
    if (isTokenError(e)) {
      await noteTokenState(e.message);
      return { error: e.message };
    }
    out.accounts = { error: e.message };
  }
  const accs = await q<any>("SELECT id, currency, full_at FROM meta_accounts WHERE company_id = $1 ORDER BY id", [companyId()]);
  for (const a of accs) {
    if (only && only !== "*" && a.id !== only) continue;
    if (!only && !s.accounts[a.id]?.managed) continue;
    if (Date.now() > deadline) break;
    const key=cKey("meta-read-limit:"+a.id);
    const previous=await getSetting<{count:number;until:number}>(key);
    const limited=(until:number)=>"Meta ограничи заявките. Следваща проверка най-рано в "+new Date(until).toLocaleTimeString("bg-BG",{timeZone:"Europe/Sofia",hour:"2-digit",minute:"2-digit"})+" ч. по София.";
    if(previous&&previous.until>Date.now()){
      out[a.id]={error:limited(previous.until)};
      continue;
    }
    try {
      out[a.id] = await syncAccount(token, a, deadline, quick);
      if(previous)await setSetting(key,null);
    } catch (e: any) {
      const penalty=readPenalty(e,previous);
      if(penalty)await setSetting(key,penalty);
      const message=penalty?limited(penalty.until):String(e.message);
      out[a.id] = { error: message };
      await q("UPDATE meta_accounts SET last_error = $3 WHERE company_id = $1 AND id = $2", [companyId(), a.id, message.slice(0,300)]);
      if (isTokenError(e)) {
        await noteTokenState(e.message);
        break;
      }
    }
  }
  await noteTokenState(null).catch(() => {});
  return out;
}

// ---------- orders ↔ ads ----------

type Obj = { id: string; level: string; account_id: string; campaign_id: string; adset_id: string; name: string; tags?: string; link?: string };

/** The fixed utm values an ad carries (its URL parameters in Meta, or its link): {utm_content: "rano", …}.
 * Values made by Meta's macros ({{ad.name}}) are left out – those are matched by the name or id. */
export function fixedUtm(tags = "", link = "") {
  const out: Record<string, string> = {};
  const q = [tags, link.includes("?") ? link.slice(link.indexOf("?") + 1) : ""].join("&");
  for (const part of q.split("&")) {
    const i = part.indexOf("=");
    if (i < 1) continue;
    const k = part.slice(0, i).trim().toLowerCase();
    let v = part.slice(i + 1);
    try {
      v = decodeURIComponent(v.replace(/\+/g, " "));
    } catch {}
    v = v.trim();
    if (/^utm_/.test(k) && v && !v.includes("{{") && !out[k]) out[k] = v;
  }
  return out;
}
const norm = (s: unknown) => String(s ?? "").trim().toLowerCase();
const isId = (s: unknown) => /^\d{3,}$/.test(String(s ?? "").trim());

/** Which ad (or at least ad set / campaign) an order came from, by what the utm parameters kept. */
export function matcher(objs: Obj[]) {
  const byId = new Map(objs.map((o) => [o.id, o]));
  const byName = new Map<string, Obj[]>();
  for (const o of objs) {
    const k = `${o.level}\u0001${norm(o.name)}`;
    if (!byName.has(k)) byName.set(k, []);
    byName.get(k)!.push(o);
  }
  const find = (level: string, vals: unknown[]) => {
    for (const v of vals) {
      if (!v) continue;
      const o = byId.get(String(v).trim());
      if (o && o.level === level) return [o];
    }
    for (const v of vals) {
      const l = byName.get(`${level}\u0001${norm(v)}`);
      if (l?.length) return l;
    }
    return [];
  };
  // Ads with their own label in utm_content (e.g. Slovakia: utm_content=rano) → the label finds the ad.
  const byLabel = new Map<string, Obj[]>();
  for (const o of objs) {
    if (o.level !== "ad") continue;
    const label = fixedUtm(o.tags, o.link).utm_content;
    if (!label) continue;
    const k = norm(label);
    if (!byLabel.has(k)) byLabel.set(k, []);
    byLabel.get(k)!.push(o);
  }
  return (src: any): { ad?: Obj; adset?: Obj; campaign?: Obj } | null => {
    if (!src || src.later || src.ad_conflict || (src.fine && src.fine!=="meta_ads")) return null;
    const ids = [src.extra_id,src.ad_id, src.ad, src.adset, src.campaign].filter(isId);
    const direct = new Set(ids.map(v=>String(v).trim()).filter(id=>byId.get(id)?.level==="ad"));
    if(direct.size>1)return null;
    if(direct.size===1)return {ad:byId.get([...direct][0])!};
    const camps = find("campaign", [src.campaign, ...ids]);
    const sets = find("adset", [src.adset, ...ids]);
    let ads = find("ad", [src.ad]);
    if (!ads.length && src.ad) ads = byLabel.get(norm(src.ad)) || [];
    const narrow = (f: (a: Obj) => boolean) => {
      const l = ads.filter(f);
      if (l.length) ads = l;
    };
    if (ads.length > 1 && sets.length) narrow((a) => sets.some((s) => s.id === a.adset_id));
    if (ads.length > 1 && camps.length) narrow((a) => camps.some((c) => c.id === a.campaign_id));
    if (ads.length===1) return { ad: ads[0] };
    if (sets.length===1) return { adset: sets[0] };
    if (camps.length===1) return { campaign: camps[0] };
    return null;
  };
}

// ---------- the report ----------

type M = { spend: number; impressions: number; clicks: number; reach: number; purchases: number; value: number; lpv: number; atc: number; checkouts: number; orders: number; delivered: number; returned: number; canceled: number; sum: number; taken: number };
const zero = (): M => ({ spend: 0, impressions: 0, clicks: 0, reach: 0, purchases: 0, value: 0, lpv: 0, atc: 0, checkouts: 0, orders: 0, delivered: 0, returned: 0, canceled: 0, sum: 0, taken: 0 });
const add = (a: M, b: Partial<M>) => {
  for (const k of Object.keys(b) as (keyof M)[]) a[k] += Number(b[k]) || 0;
  return a;
};
const r2 = (n: number) => Math.round(n * 100) / 100;

export async function accountsList() {
  const s = await adsSettings();
  const rows = await q<any>("SELECT id, name, currency, timezone, status, synced_at, full_at, last_error FROM meta_accounts WHERE company_id = $1 ORDER BY name", [companyId()]);
  return rows.map((a) => ({
    ...a,
    managed: !!s.accounts[a.id]?.managed,
    shop: s.accounts[a.id]?.shop || "",
    mode: modeOf(s, a.id),
    ownMode: s.accounts[a.id]?.mode || "",
    lang: s.accounts[a.id]?.lang || guessLang(a.name, s.accounts[a.id]?.shop || ""),
    goals: goalsOf(s, a.id),
    ownGoals: s.accounts[a.id]?.goals || {},
  }));
}

export async function accountReport(account: string, days: number, now = new Date()) {
  const co = companyId();
  const acc = await one<any>("SELECT * FROM meta_accounts WHERE company_id = $1 AND id = $2", [co, account]);
  if (!acc) throw new HttpError(404, "not_found", "Няма такъв рекламен профил.");
  const s = await adsSettings();
  const g0 = goalsOf(s, account);
  let g = g0;
  const mode = modeOf(s, account);
  const rate = rateFor(acc.currency, await getRates());
  const eur = (x: unknown) => (Number(x) || 0) / rate;
  const cycle=mode==="semi" && g0.checkEveryHours===72 && days===3;
  const today = cycle?addDay(sofiaDay(now),-1):sofiaDay(now);
  const from = addDay(today, -(days - 1));
  const from30 = addDay(today, -29);

  const [objs, allObjs, stats, stats14, daily, orders, shops, lastUps, drafts, track, entries] = await Promise.all([
    q<any>("SELECT * FROM meta_objects WHERE company_id = $1 AND account_id = $2 AND status <> 'ARCHIVED'", [co, account]),
    q<any>(
      `SELECT id, level, account_id, coalesce(campaign_id, '') AS campaign_id, coalesce(adset_id, '') AS adset_id, name,
              coalesce(info->>'url_tags', '') AS tags, coalesce(info->>'link', '') AS link FROM meta_objects WHERE company_id = $1`,
      [co],
    ),
    q<any>(
      `SELECT ad_id, sum(spend)::float AS spend, sum(impressions)::int AS impressions, sum(clicks)::int AS clicks, sum(reach)::int AS reach, sum(purchases)::float AS purchases,
              sum(purchase_value)::float AS value, sum(lpv)::float AS lpv, sum(atc)::float AS atc, sum(checkouts)::float AS checkouts
         FROM meta_stats WHERE company_id = $1 AND account_id = $2 AND day BETWEEN $3::date AND $4::date GROUP BY 1`,
      [co, account, from, today],
    ),
    q<any>(`SELECT ad_id, day::text AS day, purchases::float AS purchases FROM meta_stats WHERE company_id = $1 AND account_id = $2 AND day BETWEEN $3::date - 13 AND $3::date AND purchases > 0`, [co, account, today]),
    q<any>(
      `SELECT day::text AS day, sum(spend)::float AS spend, sum(purchases)::float AS purchases FROM meta_stats
        WHERE company_id = $1 AND account_id = $2 AND day BETWEEN $3::date - 13 AND $3::date GROUP BY 1 ORDER BY 1`,
      [co, account, today],
    ),
    q<any>(
      `SELECT o.id, o.shop, o.stage, o.archived_at, o.total_eur::float AS total, (o.ordered_at AT TIME ZONE 'Europe/Sofia')::date::text AS day, o.src
         FROM orders o JOIN shops sh ON sh.id = o.shop
        WHERE sh.company_id = $1 AND o.src->>'channel' = 'meta' AND o.stage NOT IN ('abandoned', 'duplicate', 'archived')
          AND o.ordered_at >= ($2::date AT TIME ZONE 'Europe/Sofia')`,
      [co, from30 < from ? from30 : from],
    ),
    q<any>("SELECT id, label, domain, active, synced_at, last_error FROM shops WHERE company_id = $1", [co]),
    q<any>(
      `SELECT object_id, max(created_at) AS at FROM ads_actions
        WHERE company_id = $1 AND account_id = $2 AND kind = 'budget' AND status = 'done' AND (after->>'eur')::numeric > (before->>'eur')::numeric GROUP BY 1`,
      [co, account],
    ),
    q<any>("SELECT id, adset_id, name FROM ads_drafts WHERE company_id = $1 AND account_id = $2 AND status = 'ready'", [co, account]),
    // Since when orders are tied to their ads at all: the first order with an ad (the utm tracking began 23.11.2026).
    one<any>(
      `SELECT (min(o.ordered_at) AT TIME ZONE 'Europe/Sofia')::date::text AS d FROM orders o JOIN shops sh ON sh.id = o.shop
        WHERE sh.company_id = $1 AND (o.src ? 'extra_id' OR o.src ? 'ad_id' OR o.src ? 'ad' OR o.src ? 'campaign')`,
      [co],
    ),
    entryReport(account,today),
  ]);

  // Orders → ads.
  const match = matcher(allObjs);
  const knownAds = new Set<string>(allObjs.filter(a=>a.level==="ad").map(a=>a.id));
  const ownAds = new Set(allObjs.filter(a=>a.level==="ad" && a.account_id===account).map(a=>a.id));
  const tracking = { conflicts: 0, later:0, exact: 0, other: 0, label: 0, group: 0, active: 0, tagged: 0, alternate:0, byTag:{} as Record<string,number>, review:0 };

  const per = new Map<string, M>(); // object id → orders in the period
  // The correction of Meta's purchases is learnt only where it can be: ads that carry the utm parameters, on the days
  // since orders are tied to ads. Elsewhere a missing order means "not tracked", not "not real".
  const ratioFrom = [addDay(today, -13), track?.d || today].sort()[1];
  const tracked = new Set(objs.filter((o) => o.level === "ad" && /(?:utm_|(?:^|[?& ])(?:od_ad|ad_id)=)/i.test(`${o.info?.url_tags || ""} ${o.info?.link || ""}`)).map((o) => o.id));
  const per14 = { orders: 0, purchases: stats14.filter((r: any) => r.day >= ratioFrom && tracked.has(r.ad_id)).reduce((a: number, r: any) => a + r.purchases, 0) };
  const shopsSeen = new Map<string, number>();
  const aov: number[] = [];
  let done30 = 0;
  let taken30 = 0;
  const fate30 = new Map<string, { t: number; r: number }>(); // ad → taken / returned parcels in 30 days (for its refusals)
  for (const o of orders) {
    if(o.day>today || o.archived_at)continue;
    const src=o.src;
    const ids=new Set([src.extra_id,src.ad_id,src.ad,src.adset,src.campaign]
      .map(v=>String(v??"").trim()).filter(id=>knownAds.has(id)));
    if(src.later || src.ad_conflict || ids.size>1 || (src.fine && src.fine!=="meta_ads")){
      if(o.stage!=="canceled"&&o.day>=from30&&[...ids].some(id=>ownAds.has(id))){
        if(src.ad_conflict||ids.size>1)tracking.conflicts++;
        else tracking.later++;
      }
      continue;
    }
    const m = match(src);
    const obj = m?.ad || m?.adset || m?.campaign;
    if (!obj || obj.account_id !== account) continue;
    shopsSeen.set(o.shop, (shopsSeen.get(o.shop) || 0) + 1);
    const real = o.stage !== "canceled";
    if (real && !o.archived_at && o.day >= from30 && o.day <= today) {
      const key = String(src.extra_id || src.ad_id || src.ad || "").trim();
      if (!m?.ad) tracking.group++;
      else if (exactAd(src,knownAds) === m.ad.id) {
        if (key === m.ad.id) tracking.exact++;
        else tracking.other++;
      }
      else if ([src.ad_id, src.ad, src.adset, src.campaign].some(v => String(v || "").trim() === m.ad!.id)) tracking.conflicts++;
      else tracking.label++;
    }
    if (m?.ad && exactAd(src,knownAds)===m.ad.id && (o.stage === "delivered" || o.stage === "returned")) {
      const f = fate30.get(m.ad.id) || (fate30.set(m.ad.id, { t: 0, r: 0 }), fate30.get(m.ad.id)!);
      if (o.stage === "delivered") f.t++;
      else f.r++;
    }
    // Tied to this account at all (ad, or only its ad set / campaign): it came from an ad with utm parameters.
    if (o.day >= ratioFrom && real && (!m?.ad || tracked.has(m.ad.id))) per14.orders++;
    if (real) aov.push(o.total || 0);
    if (o.stage === "delivered" || o.stage === "returned") {
      done30++;
      if (o.stage === "delivered") taken30++;
    }
    if (o.day < from) continue;
    const row: Partial<M> = {
      orders: real ? 1 : 0,
      canceled: real ? 0 : 1,
      delivered: o.stage === "delivered" ? 1 : 0,
      returned: o.stage === "returned" ? 1 : 0,
      sum: real ? o.total || 0 : 0,
      taken: o.stage === "delivered" ? o.total || 0 : 0,
    };
    add(per.get(obj.id) || (per.set(obj.id, zero()), per.get(obj.id)!), row);
  }
  const ratio = purchaseRatio(per14.orders, per14.purchases);
  const collect = g.collectRate ? g.collectRate / 100 : done30 >= 10 ? taken30 / done30 : 0.85;
  const avgOrder = aov.length ? aov.reduce((a, b) => a + b, 0) / aov.length : 0;

  // Profit: what an order may cost (the shops of the account – set in the goals, or where its ads' orders went).
  const accShops = s.accounts[account]?.shop ? [s.accounts[account].shop] : [...shopsSeen.keys()];
  const missingSources=shops.filter(sh=>sh.active&&(!accShops.length||accShops.includes(sh.id))&&outdated(sh)).map(sh=>sh.label);
  const metaError=!!acc.last_error;
  if(missingSources.length)acc.last_error=[acc.last_error,"Непотвърдени поръчки от "+missingSources.join(", ")].filter(Boolean).join(" · ");
  const hold=staleAds({account:acc});
  const ledger = await accountLedger(accShops, g0.profitKeep).catch(() => null);
  const econ: Econ | null = ledger?.econ ?? null;
  const goalReason=goalBlock(econ);
  const profitOn = !!(g0.profitGoals && !goalReason);
  if (profitOn) g = { ...g0, targetCpa: Math.max(0.5, econ!.target), maxCpa: Math.max(0.5, econ!.be) };
  // One ad: its own share of taken parcels (pulled to the account's while it has few) → its break-even price.
  const adBe = (id: string) => {
    if (!econ) return null;
    const f = fate30.get(id) || { t: 0, r: 0 };
    if (f.t + f.r === 0) return { be: econ.be, take: econ.takePct, t: 0, r: 0 };
    const take = takeOf(f.t, f.r, econ.takePct / 100);
    return { be: r2(breakEven(take, econ.perTaken, econ.perReturned)), take: r2(take * 100), t: f.t, r: f.r };
  };

  // The tree.
  const statOf = new Map(stats.map((r: any) => [r.ad_id, r]));
  const camps = objs.filter((o) => o.level === "campaign");
  const sets = objs.filter((o) => o.level === "adset");
  const ads = objs.filter((o) => o.level === "ad");
  const shopOfLink = (link: string) => {
    try {
      const host = new URL(link).hostname.replace(/^www\./, "");
      return shops.find((sh) => String(sh.domain || "").replace(/^www\./, "").split("/")[0] === host)?.id || "";
    } catch {
      return "";
    }
  };

  // Landing pages: people from Meta, how far they got (visit_days), and how the page is used (Clarity).
  const landingKeys = new Map<string, [string, string]>();
  for (const a of ads) {
    const link = a.info?.link || "";
    const shop = shopOfLink(link);
    if (shop) landingKeys.set(`${shop}\u0001${pathOf(link)}`, [shop, pathOf(link)]);
  }
  const visits = landingKeys.size
    ? await q<any>(
        `SELECT shop, landing, sum(people)::int AS people, sum(checkout)::int AS checkout, sum(ordered)::int AS ordered
           FROM visit_days WHERE shop IN (SELECT id FROM shops WHERE company_id = $1) AND channel = 'meta' AND day BETWEEN $2::date AND $3::date GROUP BY 1, 2`,
        [co, from, today],
      )
    : [];
  const visitOf = new Map<string,{people:number;checkout:number;ordered:number}>();
  for (const v of visits) {
    const k=`${v.shop}\u0001${pathOf(v.landing)}`;
    const sum=visitOf.get(k) || {people:0,checkout:0,ordered:0};
    sum.people+=v.people; sum.checkout+=v.checkout; sum.ordered+=v.ordered;
    visitOf.set(k,sum);
  }
  const clarity = landingKeys.size ? await clarityPages(addDay(from, -1), today, "", [...landingKeys.values()]).catch(() => new Map()) : new Map();
  const landing = (link: string) => {
    const shop = shopOfLink(link);
    if (!shop) return null;
    const k = `${shop}\u0001${pathOf(link)}`;
    const v: any = visitOf.get(k);
    const c: any = clarity.get(k);
    return {
      shop,
      path: pathOf(link),
      people: v?.people || 0,
      checkout: v?.checkout || 0,
      ordered: v?.ordered || 0,
      conv: v?.people >= 20 ? r2((v.ordered / v.people) * 100) : null,
      scroll: c?.scroll ?? null,
      active: c?.active ?? null,
      rage: c?.rage ?? null,
      quickback: c?.quickback ?? null,
    };
  };
  const convs = [...landingKeys.keys()].map((k) => visitOf.get(k) as any).filter((v) => v?.people >= 20).map((v) => v.ordered / v.people);
  const medianConv = convs.length ? convs.sort((a, b) => a - b)[Math.floor(convs.length / 2)] : null;

  const isOn = (o: any) => o?.effective_status === ACTIVE;
  const setById = new Map(sets.map((x) => [x.id, x]));
  const campById = new Map(camps.map((x) => [x.id, x]));
  const metrics = (m: M) => {
    const conv = convOf(m.orders, m.purchases, ratio);
    return {
      spend: r2(m.spend),
      impressions: m.impressions,
      clicks: m.clicks,
      ctr: m.impressions ? r2((m.clicks / m.impressions) * 100) : null,
      cpm: m.impressions ? r2((m.spend / m.impressions) * 1000) : null,
      cpc: m.clicks ? r2(m.spend / m.clicks) : null,
      purchases: r2(m.purchases),
      orders: m.orders,
      canceled: m.canceled,
      delivered: m.delivered,
      returned: m.returned,
      taken: r2(m.taken),
      sum: r2(m.sum),
      conv: r2(conv),
      estimated: conv > m.orders,
      cpa: conv >= 0.5 ? r2(m.spend / conv) : null,
      // Money expected: what was taken + what is still on the way at the usual rate of taken parcels.
      value: r2(conv * (avgOrder || (m.purchases ? m.value / m.purchases : 0)) * collect),
      roas: m.spend ? r2((conv * (avgOrder || 0) * collect) / m.spend) : null,
      lpv: m.lpv,
      atc: m.atc,
      checkouts: m.checkouts,
    };
  };

  // A row above the ads: the ads' own profit + the orders tied only to the ad set / campaign at the account's price.
  const profitOf = (m: M, under: any[]) => {
    if (!econ || econ.incompleteOrders) return null;
    const conv = convOf(m.orders, m.purchases, ratio);
    const adsConv = under.reduce((a, x) => a + (x.conv || 0), 0);
    const adsProfit = under.reduce((a, x) => a + (x.profit || 0) + x.spend, 0);
    return r2(adsProfit + Math.max(0, conv - adsConv) * econ.be - m.spend);
  };
  const profileLang = s.accounts[account]?.lang || guessLang(acc.name,s.accounts[account]?.shop || "");
  const offerData = g0.profitGoals ? await accountResults(account,acc.currency,g0.profitKeep,profileLang).then(x=>x.offers).catch(()=>null) : null;
  const limits = profitOn && !econ?.few && !econ?.missing.length && offerData ? offerData : undefined;
  // Check configured parameters, not whether redirects actually preserve them.
  for (const a of ads.filter(isOn)) {
    tracking.active++;
    const e=entries.get(a.id);
    const tag=e?.tag;
    if(tag==="utm_id"||tag==="ad_id"||tag==="od_ad") tracking.tagged++;
    else if(tag) tracking.alternate++;
    if(tag)tracking.byTag[tag]=(tracking.byTag[tag]||0)+1;
    if(e?.review&&!e.hold)tracking.review++;
  }
  const adRows = ads.map((a) => {
    const st: any = statOf.get(a.id) || {};
    const m = add(zero(), { spend: eur(st.spend), impressions: st.impressions, clicks: st.clicks, reach: st.reach, purchases: st.purchases, value: eur(st.value), lpv: st.lpv, atc: st.atc, checkouts: st.checkouts });
    add(m, per.get(a.id) || {});
    const on = isOn(a);
    const created = a.created_time ? Date.parse(a.created_time) : now.getTime() - 30 * 86400e3;
    const lp = a.info?.link ? landing(a.info.link) : null;
    const mt = metrics(m);
    const landingWeak = !!lp && mt.clicks >= 80 && ((lp.conv != null && medianConv != null && lp.conv / 100 < medianConv * 0.5) || (lp.scroll != null && lp.scroll < 35));
    const pb = adBe(a.id);
    const market = LANG_COUNTRY[adsetLang(profileLang,{link:a.info?.link,name:setById.get(a.adset_id)?.name,campaign:campById.get(a.campaign_id)?.name})];
    const offerKey = keyFor(market,offerPage(a.info?.link || ""));
    const offerLimit = localLimit(limits,offerKey,g);
    return {
      id: a.id,
      level: "ad",
      offerKey, offerLimit, entry:entries.get(a.id),
      reserved:/[?& ](?:od_ad|ad_id)=/i.test(" "+(a.info?.url_tags||"")+" "+(a.info?.link||"")),
      name: a.name,
      adset_id: a.adset_id,
      campaign_id: a.campaign_id,
      status: a.status,
      effective: a.effective_status,
      on,
      ageH: Math.max(0, (now.getTime() - created) / 3600e3),
      freq: a.info?.freq7 != null ? Number(a.info.freq7) : null,
      thumb: a.info?.thumb || "",
      image: a.info?.image || "",
      video: !!a.info?.video,
      cards: Number(a.info?.cards) || 0,
      variants: Number(a.info?.variants) || 0,
      cta: a.info?.cta || "",
      link: a.info?.link || "",
      title: a.info?.title || "",
      body: a.info?.body || "",
      created: a.created_time || a.info?.created || null,
      landing: lp,
      landingWeak,
      m,
      ...mt,
      // Refused / returned parcels of its orders in 30 days, and money left after the ad (expected, at its rate).
      fate: pb ? { taken: pb.t, returned: pb.r, refusal: pb.t + pb.r ? r2((pb.r / (pb.t + pb.r)) * 100) : null, take: pb.take } : null,
      be: econ?.incompleteOrders ? null : pb?.be ?? null,
      profit: pb && !econ?.incompleteOrders ? r2(mt.conv * pb.be - mt.spend) : null,
    };
  });

  // Budgets: ad set (ABO) or campaign (CBO).
  const setRows = sets.map((x) => {
    const m = zero();
    for (const a of adRows) if (a.adset_id === x.id) add(m, a.m);
    add(m, per.get(x.id) || {});
    const camp = campById.get(x.campaign_id);
    return {
      id: x.id,
      level: "adset",
      name: x.name,
      campaign_id: x.campaign_id,
      status: x.status,
      effective: x.effective_status,
      on: isOn(x),
      budget: x.daily_budget != null ? r2(eur(x.daily_budget)) : null,
      lifetime: x.lifetime_budget != null ? r2(eur(x.lifetime_budget)) : null,
      cbo: camp?.daily_budget != null || camp?.lifetime_budget != null,
      learning: x.info?.learning || null,
      goal: x.info?.goal || "",
      activeAds: adRows.filter((a) => a.adset_id === x.id && a.on).length,
      m,
      ...metrics(m),
      profit: profitOf(m, adRows.filter((a) => a.adset_id === x.id)),
    };
  });
  const campRows = camps.map((c) => {
    const m = zero();
    for (const x of setRows) if (x.campaign_id === c.id) add(m, x.m);
    add(m, per.get(c.id) || {});
    return {
      id: c.id,
      level: "campaign",
      name: c.name,
      status: c.status,
      effective: c.effective_status,
      on: isOn(c),
      budget: c.daily_budget != null ? r2(eur(c.daily_budget)) : null,
      lifetime: c.lifetime_budget != null ? r2(eur(c.lifetime_budget)) : null,
      objective: c.info?.objective || "",
      m,
      ...metrics(m),
      profit: profitOf(m, adRows.filter((a) => a.campaign_id === c.id)),
    };
  });

  const upAt = new Map(lastUps.map((r: any) => [r.object_id, r.at instanceof Date ? r.at.toISOString() : String(r.at)]));
  const lastUpOf = (o: any) => {
    const a = upAt.get(o.id) || null;
    const b = o.info?.budget_up_at || null;
    return a && b ? (a > b ? a : b) : a || b;
  };
  const budgetPolicy = (rows:typeof adRows) => g0.profitGoals && !limits ? {holdIncrease:true} :
    budgetLimit(limits,rows.filter(a=>a.on || a.spend>0).map(a=>a.offerKey),g);
  const boxes = [
    ...setRows.filter((x) => x.budget != null && !x.cbo).map((x) => ({ ...budgetPolicy(adRows.filter(a=>a.adset_id===x.id)), id: x.id, level: "adset" as const, name: x.name, active: x.on, budget: x.budget, lastUpAt: lastUpOf(setById.get(x.id)), spend: x.spend, conv: x.conv, value: x.value })),
    ...campRows.filter((c) => c.budget != null).map((c) => ({ ...budgetPolicy(adRows.filter(a=>a.campaign_id===c.id)), id: c.id, level: "campaign" as const, name: c.name, active: c.on, budget: c.budget, lastUpAt: lastUpOf(campById.get(c.id)), spend: c.spend, conv: c.conv, value: c.value })),
  ];
  const totalBudget = r2(boxes.filter((b) => b.active).reduce((a, b) => a + (b.budget || 0), 0));
  const tot = zero();
  for (const c of campRows) add(tot, c.m);
  // Include billed rows even after an ad or its parent was archived. Never
  // redistribute these amounts to the surviving ads or their campaigns.
  const represented=new Set(adRows.filter(a=>campById.has(setById.get(a.adset_id)?.campaign_id)).map(a=>a.id));
  let unassigned=0;
  for(const row of stats)if(!represented.has(row.ad_id)){
    unassigned+=eur(row.spend);
    add(tot,{spend:eur(row.spend),impressions:row.impressions,clicks:row.clicks,reach:row.reach,purchases:row.purchases,
      value:eur(row.value),lpv:row.lpv,atc:row.atc,checkouts:row.checkouts});
  }
  const totals = { ...metrics(tot), profit: unassigned?null:profitOf(tot, adRows), unassigned:r2(unassigned) };

  const result = decide({
    goals: g,
    now,
    days,
    totalBudget,
    ordersPerDay: totals.conv / days,
    ads: adRows.map((a) => {
      // With the profit goals: an ad whose parcels come back more often may cost less per order (≥ 3 finished).
      const own = profitOn && a.be != null && a.fate && a.fate.taken + a.fate.returned >= 3 && a.be >= 0.5;
      const k = own ? a.be! / econ!.be : 1;
      return {
        id: a.id, name: a.name, adsetId: a.adset_id, campaignId: a.campaign_id, active: a.on, ageH: a.ageH, spend: a.spend, impressions: a.impressions,
        entryReason:a.entry?.hold?entryReason(a.entry):undefined, reviewReason:a.entry?.review?checkEntry:undefined,
        clicks: a.clicks, freq: a.freq, conv: a.conv, cpa: a.cpa, landingWeak: a.landingWeak,
        ...(a.offerLimit || (own ? { targetCpa: r2(Math.max(0.5, g.targetCpa * k)), maxCpa: r2(Math.max(0.5, g.maxCpa * k)) } : {})),
      };
    }),
    boxes,
    adsets: setRows.map((x) => ({ id: x.id, name: x.name, active: x.on, activeAds: x.activeAds })),
    drafts: drafts.map((d: any) => ({ id: Number(d.id), adsetId: d.adset_id, name: d.name })),
  });

  const finance=ledger ? adFinance(ledger.orders,adRows,knownAds,from,today,g0.profitKeep,totals.spend,ledger.econ.takePct,{...tracking,unassigned,stale:hold}) : null;
  const blocked:BlockedAction[]=[];
  if(cycle)result.actions=reviewActions(result.actions,adRows,finance,hold,g.minOrdersToScale,blocked);
  const strip = ({ m, ...rest }: any) => rest;
  const verdict = (id: string) => {
    if(hold)return null;
    const v = result.verdicts.get(id);
    return v ? { v: v.v, label: VERDICTS[v.v], why: v.why } : null;
  };
  const tree = campRows
    .map((c) => ({
      ...strip(c),
      adsets: setRows
        .filter((x) => x.campaign_id === c.id)
        .map((x) => ({ ...strip(x), ads: adRows.filter((a) => a.adset_id === x.id).map((a) => ({ ...strip(a), verdict: verdict(a.id) })).sort((a, b) => Number(b.on) - Number(a.on) || b.spend - a.spend) }))
        .sort((a, b) => Number(b.on) - Number(a.on) || b.spend - a.spend),
    }))
    .sort((a, b) => Number(b.on) - Number(a.on) || b.spend - a.spend);

  const open = await q<any>(
    `SELECT id, object_id, level, object_name, kind, before, after, reason, verdict, key, created_at FROM ads_actions
      WHERE company_id = $1 AND account_id = $2 AND status = 'proposed' ORDER BY created_at DESC`,
    [co, account],
  );
  return {
    account: { id: acc.id, name: acc.name, currency: acc.currency, synced_at: acc.synced_at, last_error: acc.last_error, shops: [...shopsSeen.keys()] },
    from,
    to: today,
    days,
    mode,
    goals: g,
    finance,cycle, blocked, goalReason, stale:hold, metaError, shopsPending:missingSources,
    attribution30: {...tracking,stale:hold}, offerLimits: limits,
    manualGoals: profitOn ? { targetCpa: g0.targetCpa, maxCpa: g0.maxCpa } : null,
    profit: econ
      ? { on: profitOn, wanted: g0.profitGoals, keep: g0.profitKeep, shops: accShops, ...econ }
      : { on: false, wanted: g0.profitGoals, keep: g0.profitKeep, shops: accShops },
    ratio: r2(ratio),
    tracking: { ads: ads.filter((a) => tracked.has(a.id) && isOn(a)).length, of: ads.filter((a) => isOn(a)).length, since: track?.d || null },
    collect: r2(collect * 100),
    avgOrder: r2(avgOrder),
    totalBudget,
    totals,
    daily: daily.map((d: any) => ({ day: d.day, spend: r2(eur(d.spend)), purchases: r2(d.purchases) })),
    tree,
    actions: hold?[]:result.actions,
    proposals: hold?[]:open.filter(p=>(!cycle||result.actions.some(a=>a.key===p.key))&&!(["pause","swap","replace"].includes(p.kind) && (entries.get(p.object_id)?.hold||entries.get(p.object_id)?.review))),
    medianConv: medianConv != null ? r2(medianConv * 100) : null,
  };
}

// ---------- doing things ----------

export type DoIn = { account: string; kind: string; level: string; id: string; to?: number; name?: string; newName?: string; hash?: string; imageUrl?: string; mode?: string; draftId?: number; reason?: string; verdict?: string; key?: string };

async function accountOf(account: string) {
  const acc = await one<any>("SELECT * FROM meta_accounts WHERE company_id = $1 AND id = $2", [companyId(), account]);
  if (!acc) throw new HttpError(404, "not_found", "Няма такъв рекламен профил.");
  return acc;
}

async function objectOf(account: string, id: string) {
  const o = await one<any>("SELECT * FROM meta_objects WHERE company_id = $1 AND account_id = $2 AND id = $3", [companyId(), account, id]);
  if (!o) throw new HttpError(404, "not_found", "Няма такава кампания, ад сет или реклама в този профил.");
  return o;
}

/** One ad read from Meta into meta_objects (e.g. a copy just made). */
async function saveAd(token: string, account: string, id: string) {
  const a = await getAd(token, id);
  if (!a?.id) return;
  await upsertObjects([[companyId(), String(a.id), "ad", account, String(a.campaign_id), String(a.adset_id), String(a.name || "").slice(0, 400), a.status, a.effective_status, null, null,
    JSON.stringify({ ...creativeInfo(a.creative), created: a.created_time || null })]]);
  await q(`UPDATE meta_objects SET created_time = (info->>'created')::timestamptz WHERE company_id = $1 AND id = $2 AND created_time IS NULL AND info->>'created' IS NOT NULL`, [companyId(), String(a.id)]);
}

/** How an ad looks in Facebook / Instagram (Meta's own preview). */
export async function previewAd(account: string, id: string, format: string) {
  const token = await metaToken();
  if (!token) throw new HttpError(400, "not_connected", "Първо свържи OrderDesk с Meta.");
  const o = await objectOf(account, id);
  if (o.level !== "ad") throw new HttpError(400, "level", "Преглед има само за реклама.");
  try {
    return await adPreview(token, id, format);
  } catch (e: any) {
    if (isTokenError(e)) await noteTokenState(e.message);
    throw new HttpError(502, "meta", e instanceof MetaError ? e.message : e?.message || String(e));
  }
}

async function logAction(a: DoIn & { before?: unknown; after?: unknown; status: string; by: string; error?: string; undoOf?: number; level: string; name: string }) {
  const r = await one<any>(
    `INSERT INTO ads_actions (company_id, account_id, object_id, level, object_name, kind, before, after, reason, verdict, status, by, key, error, undo_of, decided_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, CASE WHEN $11 = 'proposed' THEN NULL ELSE now() END) RETURNING id`,
    [companyId(), a.account, a.id, a.level, String(a.name || "").slice(0, 400), a.kind, a.before ? JSON.stringify(a.before) : null, a.after ? JSON.stringify(a.after) : null,
      String(a.reason || "").slice(0, 500), a.verdict || null, a.status, a.by, a.key || null, a.error ? String(a.error).slice(0, 500) : null, a.undoOf || null],
  );
  return Number(r.id);
}

/** Do one change in Meta and write it down. `auto` = the automatic mode: the goals' limits are checked again here. */
export async function doAction(a: DoIn, by: string, opts: { auto?: boolean; proposalId?: number; suggested?: boolean } = {}) {
  const token = await metaToken();
  if (!token) throw new HttpError(400, "not_connected", "Първо свържи OrderDesk с Meta (таб „Връзка с Meta“).");
  const acc = await accountOf(a.account);
  const rate = rateFor(acc.currency, await getRates());
  const s = await adsSettings();
  const g = goalsOf(s, a.account);
  if(opts.auto && (modeOf(s,a.account)!=="auto"||!s.accounts[a.account]?.managed))
    throw new HttpError(409,"mode","Автономното управление е изключено.");
  if(opts.proposalId && (modeOf(s,a.account)!=="semi"||!s.accounts[a.account]?.managed))
    throw new HttpError(409,"mode","Режимът за одобрение е изключен.");
  if(opts.auto && ((a.kind==="pause"&&!g.allowPause)||(a.kind==="swap"&&(!g.allowReplace||!g.allowLaunch))||(a.kind==="launch_draft"&&!g.allowLaunch)))
    throw new HttpError(409,"mode","Това действие вече не е разрешено.");
  let before: any = null;
  let after: any = null;
  let name = a.name || "";
  let id = a.id;
  let level = a.level;
  try {
    // Re-check at execution, including a proposal made before the first
    // assisted order. Explicit owner controls and undo stay available.
    if ((opts.auto || opts.proposalId || opts.suggested || a.kind==="swap") && ["pause","swap","replace"].includes(a.kind)){
      const role=(await entryReport(a.account,sofiaDay())).get(a.id);
      if(role?.hold||role?.review)throw new HttpError(409,"entry",entryReason(role));
    }
    if (a.kind === "pause" || a.kind === "activate") {
      const o = await objectOf(a.account, a.id);
      name = o.name;
      level = o.level;
      const to = a.kind === "pause" ? "PAUSED" : "ACTIVE";
      before = { status: o.status, effective: o.effective_status };
      await setStatus(token, a.id, to);
      after = { status: to };
      await q(
        `UPDATE meta_objects SET status = $3, effective_status = CASE WHEN $3 = 'PAUSED' THEN 'PAUSED' ELSE effective_status END WHERE company_id = $1 AND id = $2`,
        [companyId(), a.id, to],
      );
      if (to === "ACTIVE") await q(`UPDATE meta_objects SET effective_status = 'ACTIVE' WHERE company_id = $1 AND id = $2 AND effective_status = 'PAUSED'`, [companyId(), a.id]);
    } else if (a.kind === "budget") {
      const o = await objectOf(a.account, a.id);
      name = o.name;
      level = o.level;
      if (o.daily_budget == null) throw new HttpError(400, "no_budget", "Тук няма дневен бюджет (бюджетът е на другото ниво или е за целия период).");
      const want = Math.round(Number(a.to) * 100) / 100;
      if (!Number.isFinite(want) || want < 1) throw new HttpError(400, "budget", "Невалиден бюджет.");
      const fromEur = Math.round((Number(o.daily_budget) / rate) * 100) / 100;
      if (opts.auto || opts.proposalId) {
        if(opts.auto && (want>fromEur?!g.allowBudgetUp:!g.allowBudgetDown)) throw new HttpError(409,"budget","Действието вече не е разрешено.");
        if (want > g.maxBudget + 0.01 || want < g.minBudget - 0.01) throw new HttpError(400, "limit", "Извън границите от целите.");
        if (want > fromEur) {
          const t = await one<any>(
            `SELECT coalesce(sum(daily_budget), 0)::float AS s FROM meta_objects WHERE company_id = $1 AND account_id = $2 AND effective_status = 'ACTIVE' AND daily_budget IS NOT NULL AND level IN ('adset', 'campaign')`,
            [companyId(), a.account],
          );
          if ((t?.s || 0) / rate + (want - fromEur) > g.dailyCap + 0.5) throw new HttpError(400, "cap", `Над дневния таван ${g.dailyCap} €.`);
        }
      }
      const amount = want * rate;
      before = { eur: fromEur, amount: Number(o.daily_budget), currency: acc.currency };
      await setDailyBudget(token, a.id, toMinor(amount, acc.currency));
      after = { eur: want, amount: Math.round(amount * 100) / 100, currency: acc.currency };
      await q(
        `UPDATE meta_objects SET daily_budget = $3, info = info || CASE WHEN $4 THEN jsonb_build_object('budget_up_at', now()) ELSE '{}'::jsonb END WHERE company_id = $1 AND id = $2`,
        [companyId(), a.id, after.amount, want > fromEur],
      );
    } else if (a.kind === "launch_draft") {
      const r = await launchDraft(Number(a.draftId), "ACTIVE", by, true);
      id = r.adId;
      level = "ad";
      name = r.name;
      after = { ad_id: r.adId, draft: Number(a.draftId) };
    } else if (a.kind === "swap") {
      // The new ad first – the tired one stops only when the new one runs.
      const o = await objectOf(a.account, a.id);
      if (o.level !== "ad") throw new HttpError(400, "level", "Сменя се само реклама.");
      name = o.name;
      level = "ad";
      before = { status: o.status, effective: o.effective_status };
      const r = await launchDraft(Number(a.draftId), "ACTIVE", by, true);
      after = { ad_id: r.adId, draft: Number(a.draftId), name: r.name, status: "PAUSED" };
      await setStatus(token, a.id, "PAUSED");
      await q(`UPDATE meta_objects SET status = 'PAUSED', effective_status = 'PAUSED' WHERE company_id = $1 AND id = $2`, [companyId(), a.id]);
    } else if (a.kind === "copy") {
      const o = await objectOf(a.account, a.id);
      if (!["ad", "adset", "campaign"].includes(o.level)) throw new HttpError(400, "copy", "Копие се прави на реклама, ад сет или кампания.");
      name = o.name;
      level = o.level;
      const newId = await copyObject(token, o.level, a.id, " – копие");
      before = { from: a.id };
      after = { id: newId, status: "PAUSED" };
      if (newId && Number(a.to) >= 1 && o.daily_budget != null) await setDailyBudget(token, newId, toMinor(Number(a.to) * rate, acc.currency)).catch(() => {});
      // The copy of an ad is shown on the page at once (the sync would bring it only on its next round).
      if (newId && o.level === "ad") await saveAd(token, a.account, newId).catch(() => {});
    } else if (a.kind === "replace") {
      const o = await objectOf(a.account, a.id);
      if (o.level !== "ad") throw new HttpError(400, "level", "Банер се подменя само на реклама.");
      if (!a.hash) throw new HttpError(400, "image", "Качи новия банер.");
      name = o.name;
      level = "ad";
      const mode = a.mode === "same" ? "same" : "new";
      before = { creative_id: o.info?.creative_id || "", image: o.info?.image || o.info?.thumb || "" };
      const r = await swapBanner(token, { account: a.account, adId: a.id, adsetId: o.adset_id, name: o.name, creativeId: o.info?.creative_id || "", hash: a.hash, mode, urlTags: UTM_TAGS });
      after = { mode, creative_id: r.creativeId, ad_id: r.adId, image: a.imageUrl || "" };
      if (mode === "new") await q(`UPDATE meta_objects SET status = 'PAUSED', effective_status = 'PAUSED' WHERE company_id = $1 AND id = $2`, [companyId(), a.id]);
      // The new picture is on the page at once.
      await saveAd(token, a.account, r.adId).catch(() => {});
    } else if (a.kind === "rename") {
      const o = await objectOf(a.account, a.id);
      const to = String(a.newName || "").replace(/\s+/g, " ").trim().slice(0, 400);
      if (!to) throw new HttpError(400, "name", "Напиши новото име.");
      name = o.name;
      level = o.level;
      before = { name: o.name };
      await rename(token, a.id, to);
      after = { name: to };
      await q("UPDATE meta_objects SET name = $3 WHERE company_id = $1 AND id = $2", [companyId(), a.id, to]);
    } else throw new HttpError(400, "kind", "Непознато действие.");
  } catch (e: any) {
    if (e instanceof HttpError && e.code==="entry"){
      if(opts.proposalId)await q("UPDATE ads_actions SET status='expired', decided_at=now() WHERE company_id=$1 AND id=$2 AND status='proposed'",[companyId(),opts.proposalId]);
      throw e;
    }
    if (e instanceof HttpError && ["limit", "cap", "budget", "kind", "copy", "name", "level", "image", "no_budget", "not_found"].includes(e.code)) throw e;
    if (isTokenError(e)) await noteTokenState(e.message);
    const msg = e instanceof MetaError ? e.message : e?.message || String(e);
    const logId = await logAction({ ...a, id, level, name, before, after, status: "failed", by, error: msg });
    if (opts.proposalId) await q("UPDATE ads_actions SET status = 'failed', error = $2, decided_at = now() WHERE id = $1", [opts.proposalId, msg.slice(0, 500)]);
    throw Object.assign(new HttpError(502, "meta", msg), { logId });
  }
  if (opts.proposalId) {
    await q("UPDATE ads_actions SET status = 'done', before = $2, after = $3, by = $4, decided_at = now() WHERE id = $1", [opts.proposalId, JSON.stringify(before), JSON.stringify(after), by]);
    return { id: opts.proposalId, before, after };
  }
  const logId = await logAction({ ...a, id, level, name, before, after, status: "done", by });
  return { id: logId, before, after };
}

/** Put something back as it was before a change. */
export async function undo(actionId: number, by: string) {
  const a = await one<any>("SELECT * FROM ads_actions WHERE id = $1 AND company_id = $2", [actionId, companyId()]);
  if (!a) throw new HttpError(404, "not_found", "Няма такова действие.");
  if (a.status !== "done") throw new HttpError(400, "state", "Може да се върне само направено действие.");
  let r;
  if (a.kind === "pause") r = await doAction({ account: a.account_id, kind: "activate", level: a.level, id: a.object_id, reason: "връщане" }, by);
  else if (a.kind === "activate") r = await doAction({ account: a.account_id, kind: "pause", level: a.level, id: a.object_id, reason: "връщане" }, by);
  else if (a.kind === "budget") r = await doAction({ account: a.account_id, kind: "budget", level: a.level, id: a.object_id, to: Number(a.before?.eur), reason: "връщане" }, by);
  else if (a.kind === "launch_draft") r = await doAction({ account: a.account_id, kind: "pause", level: "ad", id: String(a.after?.ad_id || a.object_id), reason: "връщане" }, by);
  else if (a.kind === "swap" && a.after?.ad_id) {
    await doAction({ account: a.account_id, kind: "pause", level: "ad", id: String(a.after.ad_id), reason: "връщане" }, by);
    r = await doAction({ account: a.account_id, kind: "activate", level: "ad", id: a.object_id, reason: "връщане" }, by);
  }
  else if (a.kind === "rename" && a.before?.name) r = await doAction({ account: a.account_id, kind: "rename", level: a.level, id: a.object_id, newName: String(a.before.name), reason: "връщане" }, by);
  else throw new HttpError(400, "state", "Това действие не се връща оттук.");
  await q("UPDATE ads_actions SET status = 'undone' WHERE id = $1", [actionId]);
  await q("UPDATE ads_actions SET undo_of = $2 WHERE id = $1", [r.id, actionId]);
  return r;
}

// ---------- proposals and the automatic mode ----------

const actionText = (a: { kind: string; name: string; from?: any; to?: any }) =>
  a.kind === "pause"
    ? `⏸ Спри „${a.name}“`
    : a.kind === "budget"
      ? `${Number(a.to) > Number(a.from) ? "⬆" : "⬇"} Бюджет „${a.name}“: ${String(a.from).replace(".", ",")} → ${String(a.to).replace(".", ",")} €`
      : a.kind === "launch_draft"
        ? `▶ Пусни новата реклама „${a.name}“`
        : a.kind === "swap"
          ? `🔄 Смени уморената „${a.name}“ с нова реклама`
          : `🖼 Нужни са нови криейтиви в „${a.name}“`;

const toDo = (a: Action, account: string): DoIn => ({ account, kind: a.kind, level: a.level, id: a.id, to: a.to ?? undefined, name: a.name, draftId: a.draftId, reason: a.reason, verdict: a.verdict, key: a.key });

/** One account, by its mode: proposals (semi) or done (auto). The manual mode only shows them on the page. */
export async function evaluateAccount(account: string, opts: { force?: boolean; by?: string; expectedMode?:string } = {}) {
  const s = await adsSettings();
  const mode = modeOf(s, account);
  if(opts.expectedMode && opts.expectedMode!==mode)throw new HttpError(409,"mode","Режимът е сменен. Презареди преди проверката.");
  const g = goalsOf(s, account);
  const rep = await accountReport(account, g.lookbackDays);
  if(staleAds(rep))return {mode,skipped:"stale"};
  const acts = rep.actions as Action[];
  const out = { mode, proposed: 0, done: 0, failed: 0, skipped: 0, notes: [] as string[] };
  if (mode === "manual"||!s.accounts[account]?.managed) return { ...out, actions: acts.length };
  if (!opts.force && !inHours(g)) return { ...out, outside: true };
  const co = companyId();
  const lines: string[] = [];

  if (mode === "semi") {
    const open = await q<any>("SELECT id, key, before, after FROM ads_actions WHERE company_id = $1 AND account_id = $2 AND status = 'proposed'", [co, account]);
    const current=new Map(acts.map(a=>[a.key,a]));
    // Approval is for the amount displayed. A changed budget gets a new ID.
    const stale = open.filter(p=>{
      const a=current.get(p.key);
      return !a || (a.kind==="budget" && (Number(p.before?.eur)!==a.from||Number(p.after?.eur)!==a.to));
    }).map(p=>p.id);
    if (stale.length) await q("UPDATE ads_actions SET status = 'expired', decided_at = now() WHERE id = ANY($1::bigint[]) AND status='proposed'", [stale]);
    const have = new Set(open.filter(p=>!stale.includes(p.id)).map(p=>p.key));
    for (const a of acts) {
      if (have.has(a.key)) {
        await q("UPDATE ads_actions SET reason = $3 WHERE company_id = $1 AND key = $2 AND account_id=$4 AND status = 'proposed'", [co, a.key, a.reason,account]);
        continue;
      }
      if (a.kind === "need_creatives" && !(await fresh(account, a.key, 20))) continue;
      await logAction({ ...toDo(a, account), level: a.level, name: a.name, before: a.from != null ? { eur: a.from } : null, after: a.to != null ? { eur: a.to } : null, status: a.kind === "need_creatives" ? "noted" : "proposed", by: "auto" });
      if (a.kind !== "need_creatives") out.proposed++;
      lines.push(`${actionText(a)} – ${a.reason}`);
    }
  } else {
    // Automatic: do what the goals allow, at most 25 changes a run. Old proposals (from the semi mode) are not needed.
    await q("UPDATE ads_actions SET status = 'expired', decided_at = now() WHERE company_id = $1 AND account_id = $2 AND status = 'proposed'", [co, account]);
    const allowed = (a: Action) =>
      a.kind === "pause"
        ? g.allowPause
        : a.kind === "launch_draft"
          ? g.allowLaunch
          : a.kind === "swap"
            ? g.allowReplace && g.allowLaunch
            : a.kind === "budget"
              ? (a.to as number) > (a.from as number)
                ? g.allowBudgetUp
                : g.allowBudgetDown
              : false;
    // Stale inputs cannot justify automatic changes. If profit goals are enabled,
    // a missing cost blocks expansion, never an owner-authorized reduction.
    const hold = dataHold(rep);
    const sets = rep.tree.flatMap(c => c.adsets);
    const blocked = new Set(sets.filter(x => groupHold(x, rep.goals.targetCpa)).map(x => x.id));
    const canExpand = (a: Action) => {
      if (hold) return false;
      const group = a.level === "campaign" ? rep.tree.find(c => c.id === a.id) : null;
      const affected = group ? group.adsets.filter(x => x.on) :
        sets.filter(x => x.id === a.id || (a.kind === "swap" && x.ads.some(ad => ad.id === a.id)));
      if (!affected.length || affected.some(x => blocked.has(x.id))) return false;
      if (a.kind !== "budget") return true;
      const box = group || affected[0];
      return !box.estimated && box.orders >= rep.goals.minOrdersToScale &&
        (!rep.goals.profitGoals || (box.profit != null && box.profit > 0));
    };
    let n = 0;
    for (const a of acts) {
      if (a.kind === "need_creatives") {
        if (await fresh(account, a.key, 20)) {
          await logAction({ ...toDo(a, account), level: a.level, name: a.name, status: "noted", by: "auto" });
          lines.push(`${actionText(a)} – ${a.reason}`);
        }
        continue;
      }
      const expanding = a.kind === "swap" || a.kind === "launch_draft" || (a.kind === "budget" && Number(a.to) > Number(a.from));
      if (!allowed(a) || n >= 25 || (expanding && !canExpand(a)) || staleAds(rep)) {
        out.skipped++;
        continue;
      }
      n++;
      try {
        await doAction(toDo(a, account), "auto", { auto: true });
        out.done++;
        lines.push(`✅ ${actionText(a)} – ${a.reason}`);
      } catch (e: any) {
        out.failed++;
        lines.push(`⚠️ ${actionText(a)} – не стана: ${e.message}`);
      }
    }
  }
  const st = await getState();
  st.lastEval = { ...(st.lastEval || {}), [account]: new Date().toISOString() };
  await putState(st);
  if (lines.length && s.notify) {
    const accName = rep.account.name;
    const head = mode === "semi" ? `📣 Рекламен мениджър – ${accName}: ${out.proposed} предложения чакат одобрение` : `🤖 Рекламен мениджър (автоматичен) – ${accName}`;
    const site = (env("URL") || "https://mitko-poruchki.netlify.app").replace(/\/$/, "");
    await notifyTeam(co, [head, ...lines.slice(0, 12), lines.length > 12 ? `…и още ${lines.length - 12}` : "", `${site}/menidzhar/?a=${encodeURIComponent(account)}`].filter(Boolean).join("\n")).catch(() => false);
  }
  out.notes = lines;
  return out;
}

/** true when the same note was not made in the last `hours`. */
async function fresh(account: string, key: string, hours: number) {
  const r = await one<any>(`SELECT 1 FROM ads_actions WHERE company_id = $1 AND account_id = $2 AND key = $3 AND created_at > now() - make_interval(hours => $4)`, [companyId(), account, key, hours]);
  return !r;
}

/** Approve or reject a proposal (semi-automatic). */
export async function decideProposal(id: number, approve: boolean, by: string) {
  const p = await one<any>("SELECT * FROM ads_actions WHERE id = $1 AND company_id = $2", [id, companyId()]);
  if (!p) throw new HttpError(404, "not_found", "Няма такова предложение.");
  if (p.status !== "proposed") throw new HttpError(400, "state", "Предложението вече е решено.");
  if (!approve) {
    await q("UPDATE ads_actions SET status = 'rejected', by = $2, decided_at = now() WHERE id = $1 AND status='proposed'", [id, by]);
    return { id, status: "rejected" };
  }
  const prefs=await adsSettings();
  if(modeOf(prefs,p.account_id)!=="semi" || !prefs.accounts[p.account_id]?.managed)
    throw new HttpError(409,"mode","Избраният профил е в друг режим.");
  const current=await accountReport(p.account_id,goalsOf(prefs,p.account_id).lookbackDays);
  const match=current.actions.find(a=>a.key===p.key && a.kind===p.kind && a.id===p.object_id);
  if(!match || staleAds(current) || (p.kind==="budget"&&(Number(p.before?.eur)!==match.from || Number(p.after?.eur)!==match.to))){
    await q("UPDATE ads_actions SET status='expired',decided_at=now() WHERE id=$1 AND company_id=$2 AND status='proposed'",[id,companyId()]);
    throw new HttpError(409,"stale","Предложението вече не е актуално. Обнови данните и направи нова проверка.");
  }
  // Single-use claim before contacting Meta, even on a double click. A
  // completed action changes this to done, an API failure to failed.
  const claim=await q("UPDATE ads_actions SET status='expired',decided_at=now() WHERE id=$1 AND company_id=$2 AND status='proposed' AND after IS NOT DISTINCT FROM $3::jsonb RETURNING id",[id,companyId(),JSON.stringify(p.after)]);
  if(!claim.length)throw new HttpError(409,"state","Предложението вече е обработено или променено.");
  const keyParts = String(p.key || "").split(":");
  const draftId = p.kind === "launch_draft" ? Number(keyParts[1]) : p.kind === "swap" ? Number(keyParts[2]) : undefined;
  const r = await doAction(
    { account: p.account_id, kind: p.kind, level: p.level, id: p.object_id, to: p.after?.eur ?? undefined, name: p.object_name, draftId, reason: p.reason, verdict: p.verdict, key: p.key },
    by,
    { proposalId: id },
  );
  return { ...r, status: "done" };
}

/** In the sync (every 30 min): fresh numbers from Meta, then each managed account whose time has come. */
export async function runAds(deadline: number) {
  const token = await metaToken();
  if (!token) return { skipped: "not connected" };
  const sync = await syncMeta(deadline - 3000);
  if ((sync as any).error) return { sync };
  const s = await adsSettings();
  const st = await getState();
  const evals: Record<string, unknown> = {};
  for (const [id, a] of Object.entries(s.accounts)) {
    if (!a.managed || Date.now() > deadline - 2000 || !(sync as any)[id] || (sync as any)[id].error) continue;
    const mode = modeOf(s, id);
    if (mode === "manual") continue;
    const g = goalsOf(s, id);
    const last = st.lastEval?.[id];
    if (!dueReview(last,g.checkEveryHours,Date.now())) continue;
    if (!inHours(g)) continue;
    evals[id] = await evaluateAccount(id).catch((e) => ({ error: e.message }));
  }
  return { sync, evals };
}

// ---------- new ads ----------

export async function adsetDefaults(account: string, adsetId: string) {
  const co = companyId();
  const set = await objectOf(account, adsetId);
  if (set.level !== "adset") throw new HttpError(400, "adset", "Избери ад сет.");
  const ads = await q<any>(
    `SELECT o.name, o.info, coalesce(sum(s.spend), 0)::float AS spend FROM meta_objects o LEFT JOIN meta_stats s ON s.company_id = o.company_id AND s.ad_id = o.id
      WHERE o.company_id = $1 AND o.account_id = $2 AND o.level = 'ad' AND (o.adset_id = $3 OR o.campaign_id = $4)
      GROUP BY o.id, o.name, o.info, o.adset_id ORDER BY (o.adset_id = $3) DESC, spend DESC LIMIT 12`,
    [co, account, adsetId, set.campaign_id],
  );
  const first = ads.find((a) => a.info?.page_id) || ads[0];
  const link = (ads.find((a) => a.info?.link)?.info?.link || "").split("?")[0];
  return {
    adset: { id: set.id, name: set.name, campaign_id: set.campaign_id },
    link,
    page_id: first?.info?.page_id || "",
    instagram_id: first?.info?.instagram_id || "",
    cta: ads.find((a) => a.info?.cta)?.info?.cta || "ORDER_NOW",
    examples: ads.filter((a) => a.info?.body).slice(0, 5).map((a) => ({ name: a.name, title: a.info.title || "", body: String(a.info.body || "").slice(0, 600) })),
  };
}

export async function launchDraft(id: number, status: "ACTIVE" | "PAUSED", by: string, fromAction = false) {
  const co = companyId();
  const d = await one<any>("SELECT * FROM ads_drafts WHERE id = $1 AND company_id = $2", [id, co]);
  if (!d) throw new HttpError(404, "not_found", "Няма такава чернова.");
  if (d.status === "launched") throw new HttpError(400, "state", "Тази реклама вече е пусната.");
  if (!d.adset_id || !d.image_hash || !d.link || !d.page_id) throw new HttpError(400, "incomplete", "Липсва ад сет, снимка, линк или страница.");
  const t = d.texts || {};
  const rules=applicable(await readBook(d.account_id),sofiaDay(),[d.adset_id]);
  if(forbiddenCopy(rules,d.adset_id,t)) throw new HttpError(400,"copy","Текстът на черновата съдържа забранена фраза от AI паметта.");
  if (!t.primary || !t.headline) throw new HttpError(400, "incomplete", "Липсва основният текст или заглавието.");
  const token = await metaToken();
  if (!token) throw new HttpError(400, "not_connected", "Първо свържи OrderDesk с Meta.");
  try {
    const r = await createAd(token, {
      account: d.account_id,
      adsetId: d.adset_id,
      name: d.name || `Реклама ${id}`,
      pageId: d.page_id,
      imageHash: d.image_hash,
      link: d.link,
      primary: t.primary,
      headline: t.headline,
      description: t.description || "",
      cta: d.cta || "ORDER_NOW",
      urlTags: UTM_TAGS,
      status,
    });
    await q("UPDATE ads_drafts SET status = 'launched', ad_id = $2, launched_at = now(), error = NULL WHERE id = $1", [id, r.adId]);
    // A banner of the autopilot: its idea is launched and the new ad carries the idea's angle (what the plans learn from).
    const idea = await one<any>("UPDATE ads_ideas SET status = 'launched', ad_id = $3, updated_at = now() WHERE company_id = $1 AND draft_id = $2 RETURNING angle", [co, id, r.adId]);
    if (idea?.angle)
      await q(
        `INSERT INTO ads_angles (company_id, ad_id, account_id, angle, source) VALUES ($1, $2, $3, $4, 'idea') ON CONFLICT (company_id, ad_id) DO UPDATE SET angle = EXCLUDED.angle, source = 'idea', at = now()`,
        [co, r.adId, d.account_id, idea.angle],
      );
    await q(
      `INSERT INTO meta_objects (company_id, id, level, account_id, campaign_id, adset_id, name, status, effective_status, info, created_time)
       SELECT $1, $2, 'ad', $3, s.campaign_id, $4, $5, $6, CASE WHEN $6 = 'ACTIVE' THEN 'IN_PROCESS' ELSE 'PAUSED' END, $7::jsonb, now()
         FROM meta_objects s WHERE s.company_id = $1 AND s.id = $4
       ON CONFLICT (company_id, id) DO NOTHING`,
      [co, r.adId, d.account_id, d.adset_id, d.name || `Реклама ${id}`, status, JSON.stringify({ link: d.link, url_tags:r.tags, thumb: d.image_url || "", title: t.headline, body: t.primary, page_id: d.page_id, created: new Date().toISOString() })],
    );
    if (!fromAction)
      await logAction({ account: d.account_id, kind: "launch_draft", level: "ad", id: r.adId, name: d.name, after: { ad_id: r.adId, draft: id, status }, status: "done", by, reason: "нова реклама от OrderDesk" });
    return { adId: r.adId, name: d.name as string };
  } catch (e: any) {
    await q("UPDATE ads_drafts SET status = CASE WHEN status = 'ready' THEN 'ready' ELSE 'failed' END, error = $2 WHERE id = $1", [id, String(e.message).slice(0, 500)]);
    if (e instanceof HttpError) throw e;
    throw new HttpError(502, "meta", e.message);
  }
}

export async function saveDraft(raw: any) {
  const co = companyId();
  const account = String(raw.account || "");
  await accountOf(account);
  if (raw.adset_id) {
    const s = await objectOf(account, String(raw.adset_id));
    if (s.level !== "adset") throw new HttpError(400, "adset", "Избери ад сет.");
  }
  const link = String(raw.link || "").trim().slice(0, 500);
  if (link && !/^https:\/\/[^\s]+$/i.test(link)) throw new HttpError(400, "link", "Линкът трябва да започва с https://");
  const texts = {
    primary: String(raw.texts?.primary || "").slice(0, 2200),
    headline: String(raw.texts?.headline || "").slice(0, 255),
    description: String(raw.texts?.description || "").slice(0, 255),
  };
  const status = raw.status === "ready" ? "ready" : "draft";
  const vals = [co, account, raw.adset_id ? String(raw.adset_id) : null, String(raw.name || "").slice(0, 200), raw.image_hash ? String(raw.image_hash).slice(0, 100) : null,
    raw.image_url ? String(raw.image_url).slice(0, 1000) : null, link, raw.page_id ? String(raw.page_id).replace(/\D/g, "").slice(0, 30) : null, JSON.stringify(texts),
    /^[A-Z_]{3,30}$/.test(raw.cta || "") ? raw.cta : "ORDER_NOW", status];
  if (raw.id) {
    const r = await one<any>(
      `UPDATE ads_drafts SET account_id = $2, adset_id = $3, name = $4, image_hash = coalesce($5, image_hash), image_url = coalesce($6, image_url), link = $7, page_id = $8, texts = $9::jsonb, cta = $10, status = $11, error = NULL
        WHERE id = $12 AND company_id = $1 AND status <> 'launched' RETURNING *`,
      [...vals, Number(raw.id)],
    );
    if (!r) throw new HttpError(404, "not_found", "Няма такава чернова (или вече е пусната).");
    return r;
  }
  return one<any>(
    `INSERT INTO ads_drafts (company_id, account_id, adset_id, name, image_hash, image_url, link, page_id, texts, cta, status) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb, $10, $11) RETURNING *`,
    vals,
  );
}

export async function listDrafts(account: string) {
  return q<any>(
    `SELECT d.*, s.name AS adset_name FROM ads_drafts d LEFT JOIN meta_objects s ON s.company_id = d.company_id AND s.id = d.adset_id
      WHERE d.company_id = $1 AND d.account_id = $2 AND (d.status <> 'launched' OR d.launched_at > now() - interval '14 days') ORDER BY d.created_at DESC LIMIT 100`,
    [companyId(), account],
  );
}

export async function actionLog(account: string, limit = 150) {
  return q<any>(
    `SELECT id, object_id, level, object_name, kind, before, after, reason, verdict, status, by, error, undo_of, created_at, decided_at
       FROM ads_actions WHERE company_id = $1 AND account_id = $2 AND status <> 'proposed' ORDER BY created_at DESC LIMIT $3`,
    [companyId(), account, limit],
  );
}
