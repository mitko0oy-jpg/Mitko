// Автопилот → конкуренцията: работещите реклами на другите в същата ниша от библиотеката с реклами на Meta
// (Ad Library API, `GET /ads_archive`). В ЕС библиотеката дава всички реклами (не само политическите) с текстовете,
// откога вървят и обхвата. Търси се по ключови думи (на езика на пазара) и по страниците на конкурентите, само в
// държавата на профила. Дълго вървяща реклама = най-вероятно печели. Нашите страници се пропускат.
// Токенът: отделен потребителски токен за библиотеката (settings `ads_lib@<фирма>`), иначе токенът на Meta.
import { getSetting, one, q, setSetting } from "./db.mts";
import { HttpError } from "./http.mts";
import { seal, unseal } from "./secret.mts";
import { cKey, companyId } from "./tenant.mts";
import { MetaError, graph, metaToken } from "./meta.mts";

export const LANG_COUNTRY: Record<string, string> = { bg: "BG", sk: "SK", hu: "HU", sl: "SI", cs: "CZ", ro: "RO", en: "GB" };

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

const arr = (v: unknown) => (Array.isArray(v) ? v.map((x) => String(x || "").slice(0, 1500)).filter(Boolean).slice(0, 5) : []);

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
      await q(
        `INSERT INTO ads_market (company_id, id, account_id, page_id, page_name, found_by, country, bodies, titles, descriptions, captions, snapshot_url, platforms, reach, started_at, stopped_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9::jsonb, $10::jsonb, $11::jsonb, $12, $13::jsonb, $14, $15, $16)
         ON CONFLICT (company_id, id) DO UPDATE SET account_id = EXCLUDED.account_id, page_name = EXCLUDED.page_name, bodies = EXCLUDED.bodies, titles = EXCLUDED.titles,
           descriptions = EXCLUDED.descriptions, captions = EXCLUDED.captions, snapshot_url = EXCLUDED.snapshot_url, platforms = EXCLUDED.platforms,
           reach = coalesce(EXCLUDED.reach, ads_market.reach), stopped_at = EXCLUDED.stopped_at, seen_at = now()`,
        [co, String(a.id), account, a.page_id ? String(a.page_id) : null, String(a.page_name || "").slice(0, 200), s.by.slice(0, 100), country,
          JSON.stringify(arr(a.ad_creative_bodies)), JSON.stringify(arr(a.ad_creative_link_titles)), JSON.stringify(arr(a.ad_creative_link_descriptions)),
          JSON.stringify(arr(a.ad_creative_link_captions)), libraryLink(String(a.id)), JSON.stringify(arr(a.publisher_platforms)),
          Number.isFinite(Number(a.eu_total_reach)) ? Number(a.eu_total_reach) : null, a.ad_delivery_start_time || null, a.ad_delivery_stop_time || null],
      );
      saved++;
    }
  }
  // Ads not seen for 30 days are gone from the market.
  await q("DELETE FROM ads_market WHERE company_id = $1 AND seen_at < now() - interval '30 days'", [co]);
  if (!saved && errors.length) throw new HttpError(502, "meta", errors[0]);
  return { country, searches: searches.length, found, saved, errors };
}

/** The market of a profile as seen lately: the longest running ads first (they pay off), and the pages behind them. */
export async function marketView(account: string, limit = 40) {
  const co = companyId();
  const ads = await q<any>(
    `SELECT id, page_id, page_name, found_by, country, bodies, titles, descriptions, captions, snapshot_url, platforms, reach, started_at, first_seen, seen_at,
            greatest(0, extract(epoch FROM (coalesce(stopped_at, now()) - started_at)) / 86400)::int AS days
       FROM ads_market WHERE company_id = $1 AND account_id = $2 AND seen_at > now() - interval '4 days'
      ORDER BY started_at ASC NULLS LAST LIMIT $3`,
    [co, account, limit],
  );
  const pages = await q<any>(
    `SELECT page_id, max(page_name) AS page_name, count(*)::int AS ads,
            max(greatest(0, extract(epoch FROM (now() - started_at)) / 86400))::int AS longest, sum(coalesce(reach, 0))::bigint AS reach
       FROM ads_market WHERE company_id = $1 AND account_id = $2 AND seen_at > now() - interval '4 days' GROUP BY page_id ORDER BY ads DESC, longest DESC LIMIT 15`,
    [co, account],
  );
  const last = await one<any>("SELECT max(seen_at) AS at, count(*)::int AS n FROM ads_market WHERE company_id = $1 AND account_id = $2", [co, account]);
  return { ads, pages: pages.map((p) => ({ ...p, reach: Number(p.reach) || 0 })), lastAt: last?.at || null, total: last?.n || 0 };
}
