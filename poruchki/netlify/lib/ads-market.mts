// Автопилот → конкуренцията: работещите реклами на другите в същата ниша от библиотеката с реклами на Meta
// (Ad Library API, `GET /ads_archive`). В ЕС библиотеката дава всички реклами (не само политическите) с текстовете,
// откога вървят и обхвата. Търси се по ключови думи (на езика на пазара) и по страниците на конкурентите, само в
// държавата на профила. Продължителността не показва приходи. Нашите страници се пропускат.
// Токенът: отделен потребителски токен за библиотеката (settings `ads_lib@<фирма>`), иначе токенът на Meta.
import { marketSignals } from "./market-signals.mts";
import { getSetting, one, q, setSetting } from "./db.mts";
import { HttpError } from "./http.mts";
import { seal, unseal } from "./secret.mts";
import { cKey, companyId } from "./tenant.mts";
import { MetaError, graph, metaToken } from "./meta.mts";
import { LANG_COUNTRY as LANG_COUNTRY_ALL } from "./countries.mts";

export const LANG_COUNTRY: Record<string, string> = LANG_COUNTRY_ALL;

const FIELDS = [
  "id",
  "page_id",
  "page_name",
  "ad_creative_bodies",
  "ad_creative_link_titles",
  "ad_creative_link_descriptions",
  "ad_creative_link_captions",
  "ad_delivery_start_time",
  "ad_delivery_stop_time",
  "publisher_platforms",
  "eu_total_reach",
].join(",");

type LibConf = { sealed: string; added_at: string; last4: string };
export const libConf = () => getSetting<LibConf>(cKey("ads_lib"));
export async function saveLibToken(token: string | null) {
  await setSetting(cKey("ads_lib"), token ? ({ sealed: seal(token), added_at: new Date().toISOString(), last4: token.slice(-4) } satisfies LibConf) : null);
}
async function libToken() {
  const c = await libConf();
  if (c?.sealed) {
    try {
      return unseal<string>(c.sealed);
    } catch {
      /* fall back to the Meta token */
    }
  }
  return metaToken();
}

/** "a, b; c" → ["a", "b", "c"] (no empties, no repeats). */
export const splitList = (s: unknown, max = 10) => [...new Set(String(s || "").split(/[,;\n]+/).map((x) => x.trim()).filter(Boolean))].slice(0, max);

/** A page given as an id or a facebook.com address with ?id= → the id (names are searched as words instead). */
export function pageIdOf(s: string) {
  const t = s.trim();
  if (/^\d{5,25}$/.test(t)) return t;
  const m = /[?&](?:id|view_all_page_id)=(\d{5,25})/.exec(t);
  return m ? m[1] : "";
}

// Meta's ad_snapshot_url carries the access token – never kept or shown; the public page of the ad instead.
const libraryLink = (id: string) => (/^\d{3,30}$/.test(id) ? `https://www.facebook.com/ads/library/?id=${id}` : null);

/**
 * Text for the database: by whole characters (an emoji cut in half is a lone surrogate, which Postgres refuses in
 * jsonb – the first browser import on 03.12.2026 failed with 500 because of it), without NUL.
 */
export function cut(v: unknown, n: number) {
  const s = String(v ?? "")
    .replace(/\u0000/g, "")
    .replace(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g, "");
  return Array.from(s).slice(0, n).join("");
}
const arr = (v: unknown) => (Array.isArray(v) ? v.map((x) => cut(x || "", 1500)).filter(Boolean).slice(0, 5) : []);

function permissionHelp(e: MetaError) {
  if (e.code === 10 || e.code === 200 || e.code === 2332002 || e.code === 2332004 || /permission|ads_archive|ID confirm|identity/i.test(e.message))
    return "Meta не дава библиотеката с реклами с този токен. Отвори facebook.com/ads/library/api → „Access the API“, потвърди самоличността си, после в developers.facebook.com/tools/explorer вземи потребителски токен и го постави в „Токен за библиотеката с реклами“ (Автопилот → Настройки).";
  return e.message;
}

/** A token for the library: one search; Meta's refusal → what to do, in Bulgarian. */
export async function checkLibToken(token: string) {
  try {
    await graph(token, "GET", "ads_archive", { search_terms: "крем", ad_reached_countries: ["BG"], ad_type: "ALL", ad_active_status: "ACTIVE", fields: "id", limit: 1 }, 20_000);
  } catch (e: any) {
    throw new HttpError(400, "token", e instanceof MetaError ? permissionHelp(e) : e?.message || String(e));
  }
}

/** One profile's market: search, save, return the counts. `conf` = {keywords, pages, country}. */
export async function scanMarket(account: string, conf: { keywords?: string; pages?: string; country?: string }, lang: string, deadline = Date.now() + 40_000) {
  const token = await libToken();
  if (!token) throw new HttpError(400, "not_connected", "Първо свържи OrderDesk с Meta.");
  const co = companyId();
  const country = /^[A-Z]{2}$/.test(conf.country || "") ? (conf.country as string) : LANG_COUNTRY[lang] || "BG";
  const words = splitList(conf.keywords, 6);
  const pagesRaw = splitList(conf.pages, 20);
  const pageIds = pagesRaw.map(pageIdOf).filter(Boolean).slice(0, 10);
  // A page given by its name is searched as words.
  for (const p of pagesRaw) if (!pageIdOf(p) && words.length < 8) words.push(p);
  if (!words.length && !pageIds.length) throw new HttpError(400, "no_keywords", "Напиши ключови думи (напр. „пчелна отрова, гел за стави“) или страниците на конкурентите.");
  // Our own pages are not competitors.
  const ours = new Set(
    (await q<any>("SELECT DISTINCT info->>'page_id' AS p FROM meta_objects WHERE company_id = $1 AND level = 'ad' AND info->>'page_id' IS NOT NULL", [co])).map((r) => String(r.p)),
  );
  const searches: { by: string; params: Record<string, unknown> }[] = [
    ...(pageIds.length ? [{ by: "страници", params: { search_page_ids: pageIds } }] : []),
    ...words.map((w) => ({ by: w, params: { search_terms: w, search_type: "KEYWORD_UNORDERED" } })),
  ];
  let found = 0;
  let saved = 0;
  const errors: string[] = [];
  for (const s of searches) {
    if (Date.now() > deadline) break;
    let rows: any[] = [];
    try {
      const r: any = await graph(token, "GET", "ads_archive", { ...s.params, ad_reached_countries: [country], ad_active_status: "ACTIVE", ad_type: "ALL", fields: FIELDS, limit: 60 }, 25_000);
      rows = Array.isArray(r?.data) ? r.data : [];
    } catch (e: any) {
      const msg = e instanceof MetaError ? permissionHelp(e) : e?.message || String(e);
      errors.push(msg);
      // Without access every search fails the same way – no need to try them all.
      if (/библиотеката/.test(msg)) break;
      continue;
    }
    found += rows.length;
    for (const a of rows) {
      if (!a?.id || ours.has(String(a.page_id))) continue;
      await saveAd(co, account, a, s.by, country);
      saved++;
    }
  }
  await q("DELETE FROM ads_market_days WHERE company_id = $1 AND account_id = $2 AND day < current_date - 90", [co, account]);
  // Ads not seen for 30 days are gone from the market.
  await q("DELETE FROM ads_market WHERE company_id = $1 AND seen_at < now() - interval '30 days'", [co]);
  if (!saved && errors.length) throw new HttpError(502, "meta", errors[0]);
  return { country, searches: searches.length, found, saved, errors };
}

/** One ad of the library (the API's field names) into the market of a profile. */
async function saveAd(co: number, account: string, a: any, by: string, country: string) {
  await q(
    `INSERT INTO ads_market (company_id, id, account_id, page_id, page_name, found_by, country, bodies, titles, descriptions, captions, snapshot_url, platforms, reach, started_at, stopped_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9::jsonb, $10::jsonb, $11::jsonb, $12, $13::jsonb, $14, $15, $16)
     ON CONFLICT (company_id, id) DO UPDATE SET account_id = EXCLUDED.account_id, country = EXCLUDED.country, page_name = EXCLUDED.page_name, found_by = EXCLUDED.found_by, bodies = EXCLUDED.bodies,
       titles = EXCLUDED.titles, descriptions = EXCLUDED.descriptions, captions = EXCLUDED.captions, snapshot_url = EXCLUDED.snapshot_url, platforms = EXCLUDED.platforms,
       page_id = coalesce(EXCLUDED.page_id, ads_market.page_id), reach = coalesce(EXCLUDED.reach, ads_market.reach),
       started_at = coalesce(EXCLUDED.started_at, ads_market.started_at), stopped_at = EXCLUDED.stopped_at, seen_at = now()`,
    [co, String(a.id), account, a.page_id ? String(a.page_id) : null, cut(a.page_name || "", 200), cut(by || "", 100), country,
      JSON.stringify(arr(a.ad_creative_bodies)), JSON.stringify(arr(a.ad_creative_link_titles)), JSON.stringify(arr(a.ad_creative_link_descriptions)),
      JSON.stringify(arr(a.ad_creative_link_captions)), libraryLink(String(a.id)), JSON.stringify(arr(a.publisher_platforms)),
      Number.isFinite(Number(a.eu_total_reach)) && a.eu_total_reach !== null && a.eu_total_reach !== "" ? Number(a.eu_total_reach) : null,
      a.ad_delivery_start_time || null, a.ad_delivery_stop_time || null],
  );
  const reach = a.eu_total_reach;
  await q(
    `INSERT INTO ads_market_days (company_id,account_id,country,ad_id,day,reach,headline,body,platforms)
     VALUES ($1,$2,$3,$4,(now() AT TIME ZONE 'Europe/Sofia')::date,$5,$6,$7,$8)
     ON CONFLICT (company_id,account_id,country,ad_id,day)
     DO UPDATE SET seen_at = now(), reach = coalesce(excluded.reach, ads_market_days.reach),
       headline = excluded.headline, body = excluded.body, platforms = excluded.platforms`,
    [co, account, country, String(a.id), /^\d{1,15}$/.test(String(reach)) ? Number(reach) : null,
      arr(a.ad_creative_link_titles).join(" · "), arr(a.ad_creative_bodies).join(" · "), arr(a.publisher_platforms).sort().join(",")],
  );
}

/** Where the ads read from the public library in the owner's browser are marked (`found_by`). They count 14 days, not 4. */
export const BROWSER_MARK = "библиотеката (браузър)";
const dayOk = (v: unknown) => (/^\d{4}-\d{2}-\d{2}$/.test(String(v || "")) && !Number.isNaN(Date.parse(String(v))) ? String(v) : null);

/**
 * The competitors' ads read from the public Ad Library page in the owner's browser (when Meta does not give the
 * library to our token). Same table and same use in the plans as the API's – only `found_by` says where they came from.
 * `ads`: [{id, page_name, page_id?, started (ГГГГ-ММ-ДД), body, title?, description?, platforms?[], query?}].
 */
export async function importMarket(account: string, ads: any[], country: string) {
  const co = companyId();
  const c = /^[A-Z]{2}$/.test(country) ? country : "BG";
  const ourNames = new Set(
    (await q<any>("SELECT DISTINCT lower(info->>'page_name') AS n FROM meta_objects WHERE company_id = $1 AND level = 'ad' AND info->>'page_name' IS NOT NULL", [co])).map((r) => String(r.n)),
  );
  const ours = new Set(
    (await q<any>("SELECT DISTINCT info->>'page_id' AS p FROM meta_objects WHERE company_id = $1 AND level = 'ad' AND info->>'page_id' IS NOT NULL", [co])).map((r) => String(r.p)),
  );
  let saved = 0;
  let skipped = 0;
  for (const x of (Array.isArray(ads) ? ads : []).slice(0, 300)) {
    const id = String(x?.id || "").trim();
    const name = String(x?.page_name || "").trim();
    const bodyText = String(x?.body || "").trim();
    if (!/^\d{5,30}$/.test(id) || !name || !bodyText || ours.has(String(x?.page_id || "")) || ourNames.has(name.toLowerCase())) {
      skipped++;
      continue;
    }
    const started = dayOk(x.started);
    await saveAd(co, account, {
      id,
      page_id: /^\d{5,25}$/.test(String(x.page_id || "")) ? String(x.page_id) : null,
      page_name: name,
      ad_creative_bodies: [bodyText],
      ad_creative_link_titles: x.title ? [String(x.title)] : [],
      ad_creative_link_descriptions: x.description ? [String(x.description)] : [],
      ad_creative_link_captions: [],
      publisher_platforms: Array.isArray(x.platforms) ? x.platforms.map(String).slice(0, 6) : [],
      eu_total_reach: /^\d{1,15}$/.test(String(x.eu_total_reach)) ? Number(x.eu_total_reach) : null,
      ad_delivery_start_time: started ? `${started}T00:00:00Z` : null,
      ad_delivery_stop_time: null,
    }, `${BROWSER_MARK}${x.query ? `: ${String(x.query).slice(0, 60)}` : ""}`, c);
    saved++;
  }
  return { saved, skipped };
}

/** Ads read in the browser that should not be there (e.g. a wrong page) – only those, never the API's. */
export async function removeMarket(account: string, ids: unknown[], pages: unknown[] = []) {
  const list = (Array.isArray(ids) ? ids : []).map(String).filter((x) => /^\d{5,30}$/.test(x)).slice(0, 300);
  const names = (Array.isArray(pages) ? pages : []).map((x) => cut(x, 200).trim()).filter(Boolean).slice(0, 50);
  if (!list.length && !names.length) return { removed: 0 };
  const r = await q<any>(
    `DELETE FROM ads_market WHERE company_id = $1 AND account_id = $2 AND (id = ANY($3) OR page_name = ANY($4)) AND found_by LIKE '${BROWSER_MARK}%' RETURNING id`,
    [companyId(), account, list, names],
  );
  if (r.length) await q("DELETE FROM ads_market_days WHERE company_id = $1 AND account_id = $2 AND ad_id = ANY($3::text[])", [companyId(), account, r.map(x => x.id)]);
  return { removed: r.length };
}

// Still „on the market“: seen by the API in the last 4 days, or read in the browser in the last 14.
const FRESH = `seen_at > now() - (CASE WHEN found_by LIKE '${BROWSER_MARK}%' THEN interval '14 days' ELSE interval '4 days' END)`;

/** The market of a profile as seen lately: including changes since the last observations, and the pages behind them. */
export async function marketView(account: string, limit = 40) {
  const co = companyId();
  const ads = await q<any>(
    `SELECT id, page_id, page_name, found_by, country, bodies, titles, descriptions, captions, snapshot_url, platforms, reach, started_at, first_seen, seen_at,
            greatest(0, extract(epoch FROM (coalesce(stopped_at, now()) - started_at)) / 86400)::int AS days
       FROM ads_market WHERE company_id = $1 AND account_id = $2 AND ${FRESH}
      ORDER BY seen_at DESC, id LIMIT $3`,
    [co, account, Math.max(limit, 500)],
  );
  const pages = await q<any>(
    `SELECT max(page_id) AS page_id, max(page_name) AS page_name, count(*)::int AS ads,
            max(greatest(0, extract(epoch FROM (now() - started_at)) / 86400))::int AS longest, sum(coalesce(reach, 0))::bigint AS reach
       FROM ads_market WHERE company_id = $1 AND account_id = $2 AND ${FRESH} GROUP BY coalesce(page_id, page_name) ORDER BY ads DESC, longest DESC LIMIT 15`,
    [co, account],
  );
  const last = await one<any>("SELECT max(seen_at) AS at, count(*)::int AS n FROM ads_market WHERE company_id = $1 AND account_id = $2", [co, account]);
  const history = ads.length ? await q<any>(
    `SELECT country, ad_id, day::text, seen_at, reach, headline, body, platforms FROM (
        SELECT d.*, row_number() OVER (PARTITION BY country, ad_id ORDER BY day DESC) AS n
        FROM ads_market_days d WHERE company_id = $1 AND account_id = $2 AND day >= current_date - 30 AND ad_id = ANY($3::text[])
     ) ranked WHERE n <= 3`, [co,account,ads.map(a => a.id)]) : [];
  const signals = marketSignals(ads, history);
  return { ads: ads.sort((a,b) => (b.days || 0) - (a.days || 0)).slice(0, limit), signals: signals.slice(0, 20), pages: pages.map((p) => ({ ...p, reach: Number(p.reach) || 0 })), lastAt: last?.at || null, total: last?.n || 0 };
}
