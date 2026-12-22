import {readAgain} from "./reliable-read.mts";
// Meta Marketing API (Graph API) for Рекламен мениджър: read the ad accounts, campaigns, ad sets, ads and their
// numbers, and change them (pause / start, daily budget, copies, new ads). Only Meta's official API.
// The token is a System User token from Business Manager (Settings → System users → Generate token, never expires),
// kept encrypted in settings `meta@<company>`. META_API_URL / META_API_VERSION are for the tests.
import { getSetting, setSetting } from "./db.mts";
import { env, HttpError } from "./http.mts";
import { seal, unseal } from "./secret.mts";
import { cKey } from "./tenant.mts";

const BASE = () => `${(env("META_API_URL") || "https://graph.facebook.com").replace(/\/$/, "")}/${env("META_API_VERSION") || "v25.0"}`;

// Currencies Meta counts without cents (a daily budget of 2000 HUF is sent as "2000", 5 EUR as "500").
const NO_CENTS = new Set(["CLP", "COP", "CRC", "HUF", "ISK", "IDR", "JPY", "KRW", "PYG", "TWD", "VND"]);
export const minorFactor = (currency: string) => (NO_CENTS.has(String(currency || "").toUpperCase()) ? 1 : 100);
export const toMinor = (amount: number, currency: string) => String(Math.round(amount * minorFactor(currency)));
export const fromMinor = (v: unknown, currency: string) => (v == null || v === "" ? null : Number(v) / minorFactor(currency));

export class MetaError extends Error {
  code: number;
  sub: number;
  constructor(message: string, code = 0, sub = 0) {
    super(message);
    this.code = code;
    this.sub = sub;
  }
}

/** Meta's error → words Mitko understands. */
export function metaMessage(e: any): string {
  const code = Number(e?.code) || 0;
  if (code === 190) return "Токенът за Meta не е валиден или е изтекъл – сложи нов в „Връзка с Meta“.";
  if (code === 4 || code === 17 || code === 32 || code === 613 || code === 80004 || code === 429) return "Meta ограничи заявките за малко (твърде много наведнъж). Ще опитам пак след няколко минути.";
  if (code === 10 || code === 200 || code === 294) return `Токенът няма права за това: ${e?.message || ""}. Провери правата (ads_management) и достъпа до профила в Business Manager.`;
  return String(e?.message || e || "Грешка от Meta.");
}

type Conf = { sealed: string; added_at: string; me?: { id: string; name: string }; last_ok?: string; last_error?: string };

export async function metaConf(): Promise<Conf | null> {
  return getSetting<Conf>(cKey("meta"));
}

export async function metaToken(): Promise<string | null> {
  const c = await metaConf();
  if (!c?.sealed) return null;
  try {
    return unseal<string>(c.sealed);
  } catch {
    return null;
  }
}

export async function saveToken(token: string, me: { id: string; name: string }) {
  await setSetting(cKey("meta"), { sealed: seal(token), added_at: new Date().toISOString(), me, last_ok: new Date().toISOString() } satisfies Conf);
}

export async function forgetToken() {
  await setSetting(cKey("meta"), null);
}

export async function noteTokenState(error: string | null) {
  const c = await metaConf();
  if (!c) return;
  if (error) c.last_error = error.slice(0, 300);
  else {
    delete c.last_error;
    c.last_ok = new Date().toISOString();
  }
  await setSetting(cKey("meta"), c);
}

type Params = Record<string, unknown>;
const enc = (v: unknown) => (typeof v === "string" ? v : JSON.stringify(v));

/** One call. GET params go in the address, POST params as a form (as Meta expects). */
export async function graph<T = any>(token: string, method: "GET" | "POST" | "DELETE", path: string, params: Params = {}, timeoutMs = 25_000): Promise<T> {
  const url = path.startsWith("http") ? new URL(path) : new URL(`${BASE()}/${path.replace(/^\//, "")}`);
  const init: RequestInit = { method, signal: AbortSignal.timeout(timeoutMs) };
  if (method === "GET" || method === "DELETE") {
    for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null) url.searchParams.set(k, enc(v));
    if (!url.searchParams.has("access_token")) url.searchParams.set("access_token", token);
  } else {
    const form = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null) form.set(k, enc(v));
    form.set("access_token", token);
    init.body = form;
    init.headers = { "content-type": "application/x-www-form-urlencoded" };
  }
  let res: Response;
  try {
    res = await fetch(url, init);
  } catch (e: any) {
    throw new MetaError(`Meta не отговаря (${e?.name === "TimeoutError" ? "изтече времето" : e?.message || "мрежа"}).`);
  }
  const data: any = await res.json().catch(() => null);
  if (!res.ok || data?.error) {
    const err = data?.error || {};
    throw Object.assign(new MetaError(metaMessage({ ...err, message: err.error_user_msg || err.message || `HTTP ${res.status}` }), Number(err.code) || res.status, Number(err.error_subcode) || 0),{transient:err.is_transient===true || res.status>=500,status:res.status});
  }
  return data as T;
}

// Meta's answer when one page would be too big (many ads with their creatives, or many days × ads).
export const tooMuch = (e: unknown) => e instanceof MetaError && (/reduce the amount of data|too much data|request size/i.test(e.message) || (e.code === 1 && e.sub === 99));

/** All pages of a list (Meta's paging.next), up to `max` rows. When Meta says a page is too big, the page size is
 * halved and the same page asked again (down to 5 rows). */
export async function graphAll<T = any>(token: string, path: string, params: Params, max = 5000, deadline = Date.now() + 90_000, timeoutMs = 30_000): Promise<T[]> {
  const out: T[] = [];
  let limit = Number(params.limit) || 100;
  const get = async (url: string | null) => {
    for (;;) {
      try {
        if (!url) return await readAgain(ms=>graph(token, "GET", path, { ...params, limit }, Math.min(timeoutMs,ms)),deadline);
        const u = new URL(url);
        u.searchParams.set("limit", String(limit));
        return await readAgain(ms=>graph(token, "GET", u.toString(), {}, Math.min(timeoutMs,ms)),deadline);
      } catch (e) {
        if (!tooMuch(e) || limit <= 5) throw e;
        limit = Math.max(5, Math.floor(limit / 2));
      }
    }
  };
  let page: any = await get(null);
  for (;;) {
    if (!Array.isArray(page?.data)) throw new MetaError("Невалиден отговор от Meta. Запазвам предишната статистика.");
    out.push(...page.data);
    const next = page?.paging?.next;
    if (!next) break;
    if (out.length >= max || Date.now() > deadline)
      throw new MetaError("Непълни данни от Meta. Остават още страници за зареждане.");
    page = await get(next);
  }
  return out;
}

export async function whoAmI(token: string) {
  return graph<{ id: string; name: string }>(token, "GET", "me", { fields: "id,name" });
}

export async function listAdAccounts(token: string) {
  return graphAll<any>(token, "me/adaccounts", { fields: "id,name,currency,timezone_name,account_status", limit: 100 }, 500);
}

const NOT_GONE = [{ field: "effective_status", operator: "NOT_IN", value: ["DELETED", "ARCHIVED"] }];

export async function listCampaigns(token: string, account: string, deadline=Date.now()+90000) {
  return graphAll<any>(token, `${account}/campaigns`, {
    fields: "id,name,status,effective_status,daily_budget,lifetime_budget,objective,bid_strategy,created_time",
    filtering: NOT_GONE,
    limit: 200,
  },5000,deadline);
}

export async function listAdsets(token: string, account: string, deadline=Date.now()+90000) {
  const fields = "id,name,campaign_id,status,effective_status,daily_budget,lifetime_budget,optimization_goal,bid_strategy,created_time";
  try {
    return await graphAll<any>(token, `${account}/adsets`, { fields: `${fields},learning_stage_info`, filtering: NOT_GONE, limit: 200 },5000,deadline);
  } catch (e: any) {
    // An older API or a missing permission for the learning phase: the rest still works.
    if (e instanceof MetaError && e.code === 100) return graphAll<any>(token, `${account}/adsets`, { fields, filtering: NOT_GONE, limit: 200 },5000,deadline);
    throw e;
  }
}

const AD_FIELDS =
  "id,name,adset_id,campaign_id,status,effective_status,created_time," +
  "creative{id,name,title,body,thumbnail_url,image_url,object_story_spec,effective_object_story_id,asset_feed_spec,call_to_action_type,link_url,url_tags}";

export async function listAds(token: string, account: string, deadline=Date.now()+90000) {
  return graphAll<any>(token, `${account}/ads`, { fields: AD_FIELDS, filtering: NOT_GONE, limit: 100 },5000,deadline);
}

/** One ad with its creative (the same fields as the list) – e.g. a copy just made. */
export const getAd = (token: string, id: string) => graph<any>(token, "GET", id, { fields: AD_FIELDS });

// The places Meta can draw an ad preview for (GET /{ad}/previews).
export const PREVIEW_FORMATS = ["MOBILE_FEED_STANDARD", "INSTAGRAM_STANDARD", "INSTAGRAM_STORY", "INSTAGRAM_REELS", "FACEBOOK_STORY_MOBILE", "DESKTOP_FEED_STANDARD"];

/** The ad as Facebook / Instagram shows it: the address of Meta's preview frame (it is valid for about a day). */
export async function adPreview(token: string, id: string, format: string) {
  const r: any = await graph(token, "GET", `${id}/previews`, { ad_format: PREVIEW_FORMATS.includes(format) ? format : PREVIEW_FORMATS[0] });
  const body = String(r?.data?.[0]?.body || "");
  const m = /src=["']([^"']+)["']/i.exec(body);
  const src = m ? m[1].replace(/&amp;/g, "&") : "";
  // Meta answers with www.facebook.com or business.facebook.com.
  if (!/^https:\/\/(www\.|business\.)?facebook\.com\//i.test(src)) return { src: "", width: 0, height: 0 };
  const num = (k: string) => Number(new RegExp(`${k}=["']?(\\d+)`, "i").exec(body)?.[1]) || 0;
  return { src, width: num("width"), height: num("height") };
}

/** Per ad and day: spend, impressions, link clicks and the pixel's events. Asked a week at a time (a long history of
 * many ads in one answer is too much for Meta); a week that is still too big is asked day by day. */
export async function adInsights(token: string, account: string, since: string, until: string, deadline = Date.now() + 120_000) {
  const fields = "ad_id,adset_id,campaign_id,spend,impressions,reach,inline_link_clicks,actions,action_values,date_start";
  const ask = (from: string, to: string) =>
    graphAll<any>(token, `${account}/insights`, { level: "ad", time_increment: 1, time_range: { since: from, until: to }, fields, limit: 200 }, 50_000, deadline, 45_000);
  const day = (d: string, n: number) => {
    const x = new Date(d + "T12:00:00Z");
    x.setUTCDate(x.getUTCDate() + n);
    return x.toISOString().slice(0, 10);
  };
  const out: any[] = [];
  // Never let an incomplete window overwrite previously complete daily data.
  for (let to = until; to >= since; to = day(to, -7)) {
    if (Date.now() > deadline) throw new MetaError("Непълна статистика от Meta за периода.");
    const from = day(to, -6) < since ? since : day(to, -6);
    try {
      out.push(...(await ask(from, to)));
    } catch (e) {
      if (!tooMuch(e) && !(e instanceof MetaError && /изтече времето/.test(e.message))) throw e;
      for (let d = to; d >= from; d = day(d, -1)) {
        if (Date.now() > deadline) throw new MetaError("Непълна статистика от Meta за периода.");
        out.push(...(await ask(d, d)));
      }
    }
  }
  return out;
}

/** The last 7 days together per ad: frequency and CTR need the whole period, not a sum of days. */
export async function adWeek(token: string, account: string) {
  return graphAll<any>(token, `${account}/insights`, { level: "ad", date_preset: "last_7d", fields: "ad_id,frequency,reach,impressions,inline_link_click_ctr", limit: 200 }, 5000, Date.now() + 60_000, 45_000);
}

// The pixel's purchase can come under several names; the first one present is taken (they overlap).
const PURCHASE = ["omni_purchase", "purchase", "offsite_conversion.fb_pixel_purchase"];
const ATC = ["omni_add_to_cart", "add_to_cart", "offsite_conversion.fb_pixel_add_to_cart"];
const CHECKOUT = ["omni_initiated_checkout", "initiate_checkout", "offsite_conversion.fb_pixel_initiate_checkout"];
const LPV = ["landing_page_view", "omni_landing_page_view"];
export function actionValue(list: any[] | undefined, names: string[]): number {
  if (!Array.isArray(list)) return 0;
  for (const n of names) {
    const a = list.find((x) => x?.action_type === n);
    if (a) return Number(a.value) || 0;
  }
  return 0;
}
export const metaEvents = (row: any) => ({
  purchases: actionValue(row.actions, PURCHASE),
  purchase_value: actionValue(row.action_values, PURCHASE),
  atc: actionValue(row.actions, ATC),
  checkouts: actionValue(row.actions, CHECKOUT),
  lpv: actionValue(row.actions, LPV),
});

/** The landing page, picture and texts of an ad's creative, from whichever shape Meta gives. */
export function creativeInfo(c: any) {
  if (!c) return {};
  const s = c.object_story_spec || {};
  const ld = s.link_data || {};
  const vd = s.video_data || {};
  const feed = c.asset_feed_spec || {};
  const link = ld.link || vd.call_to_action?.value?.link || feed.link_urls?.[0]?.website_url || c.link_url || "";
  const pageId = s.page_id || (c.effective_object_story_id ? String(c.effective_object_story_id).split("_")[0] : "");
  return {
    creative_id: c.id || "",
    image_hash: String(ld.image_hash || c.image_hash || feed.images?.[0]?.hash || "").slice(0, 100),
    link: String(link || "").slice(0, 500),
    thumb: String(c.thumbnail_url || c.image_url || ld.picture || vd.image_url || "").slice(0, 1000),
    // The banner itself, in full size (the thumbnail is 64 px): the picture, the first card of a carousel,
    // the cover of a video, the first picture of a flexible ad.
    image: String(c.image_url || ld.picture || ld.child_attachments?.[0]?.picture || vd.image_url || feed.images?.[0]?.url || "").slice(0, 1000),
    video: !!(vd.video_id || feed.videos?.length),
    cards: Array.isArray(ld.child_attachments) ? ld.child_attachments.length : 0,
    variants: Array.isArray(feed.images) ? feed.images.length : 0,
    title: String(c.title || ld.name || feed.titles?.[0]?.text || "").slice(0, 300),
    body: String(c.body || ld.message || vd.message || feed.bodies?.[0]?.text || "").slice(0, 2000),
    page_id: String(pageId || ""),
    instagram_id: String(s.instagram_user_id || s.instagram_actor_id || ""),
    cta: String(c.call_to_action_type || ld.call_to_action?.type || "").slice(0, 40),
    url_tags: String(c.url_tags || "").slice(0, 500),
  };
}

// ---------- changes ----------

export const setStatus = (token: string, id: string, status: "ACTIVE" | "PAUSED") => graph(token, "POST", id, { status });
export const setDailyBudget = (token: string, id: string, minor: string) => graph(token, "POST", id, { daily_budget: minor });
export const rename = (token: string, id: string, name: string) => graph(token, "POST", id, { name });

/** A copy of an ad (in the same ad set), an ad set (with its ads) or a campaign (with its ad sets and ads), paused. */
export async function copyObject(token: string, level: "ad" | "adset" | "campaign", id: string, suffix: string) {
  const r: any = await graph(
    token,
    "POST",
    `${id}/copies`,
    level === "ad"
      ? { status_option: "PAUSED", rename_options: { rename_suffix: suffix } }
      : { deep_copy: true, status_option: "PAUSED", rename_options: { rename_suffix: suffix, rename_strategy: "ONLY_TOP_LEVEL_RENAME" } },
  );
  const first = r.ad_object_ids?.[0]?.copied_id || "";
  return String((level === "ad" ? r.copied_ad_id : level === "adset" ? r.copied_adset_id : r.copied_campaign_id) || first);
}

/** A picture into the ad account's library → its hash (used by the creative) and address. */
export async function uploadImage(token: string, account: string, base64: string, name: string) {
  const r: any = await graph(token, "POST", `${account}/adimages`, { bytes: base64, name }, 60_000);
  const img: any = Object.values(r?.images || {})[0];
  if (!img?.hash) throw new MetaError("Meta не върна снимката.");
  return { hash: String(img.hash), url: String(img.url || img.permalink_url || "") };
}

export type NewAd = {
  account: string;
  adsetId: string;
  name: string;
  pageId: string;
  instagramId?: string;
  imageHash: string;
  link: string;
  primary: string;
  headline: string;
  description?: string;
  cta: string;
  urlTags: string;
  status: "ACTIVE" | "PAUSED";
};

/** Creative (picture + texts + link) and the ad in the ad set. */
export function newAdTags(link:string,template:string){
  const base=(link||"").split("#")[0];
  const qs=new URLSearchParams(base.includes("?")?base.slice(base.indexOf("?")+1):"");
  const raw=(template||"").replace(/^[?&]/,"");
  const original=new URLSearchParams(raw);
  const keys=["od_ad","ad_id","utm_id","utm_source","utm_medium","utm_content","utm_term","utm_campaign"];
  // Check each side before removing duplicate parameters from the template.
  // Other UTM values may intentionally prefer the destination's own value
  // (e.g. utm_id is a campaign ID and the ad ID gets the od_ad fallback).
  // Explicit ad IDs, unlike generic UTM values, must never be fixed.
  for(const key of keys){
    const linkValues=qs.getAll(key).map(v=>v.trim());
    const templateValues=original.getAll(key).map(v=>v.trim());
    if(new Set(linkValues).size>1||new Set(templateValues).size>1)
      throw new MetaError("Различни стойности за "+key+". Провери адреса на рекламата.");
    if((key==="od_ad"||key==="ad_id")&&[...linkValues,...templateValues].some(v=>v!=="{{ad.id}}"))
      throw new MetaError("Адресът съдържа фиксиран "+key+". Използвай чист адрес за новата реклама.");
  }
  // Decode the parameter name for the comparison, but keep the raw template
  // (including Meta macros and custom parameters) when sending it to Meta.
  const parts=raw.split("&").filter(x=>x && ![...new URLSearchParams(x).keys()].some(key=>qs.has(key)));
  const params=new URLSearchParams(parts.join("&"));
  const has=(k:string)=>params.has(k)||qs.has(k);
  if(!has("utm_source"))parts.push("utm_source=facebook");
  if(!has("utm_medium")&&!has("utm_id"))parts.push("utm_medium=paid");
  if(!["od_ad","ad_id","utm_id","utm_term","utm_content","utm_campaign"].some(k=>(qs.get(k)||params.get(k))==="{{ad.id}}")){
    parts.push((has("utm_id")?"od_ad":"utm_id")+"={{ad.id}}");
  }
  return parts.join("&");
}
export async function createAd(token: string, a: NewAd) {
  const link_data: Record<string, unknown> = {
    image_hash: a.imageHash,
    link: a.link,
    message: a.primary,
    name: a.headline,
    call_to_action: { type: a.cta || "ORDER_NOW", value: { link: a.link } },
  };
  if (a.description) link_data.description = a.description;
  const spec: Record<string, unknown> = { page_id: a.pageId, link_data };
  if (a.instagramId) spec.instagram_user_id = a.instagramId;
  const tags=newAdTags(a.link,a.urlTags);
  const creative: any = await graph(token, "POST", `${a.account}/adcreatives`, { name: a.name.slice(0, 100), object_story_spec: spec, url_tags: tags });
  const ad: any = await graph(token, "POST", `${a.account}/ads`, { name: a.name.slice(0, 400), adset_id: a.adsetId, creative: { creative_id: creative.id }, status: a.status });
  return { creativeId: String(creative.id), adId: String(ad.id),tags };
}

/** A new banner in place of the old one: a new creative with the old one's texts, link, button, page and URL
 * parameters and the new picture; then either the same ad gets it (`same` – Meta reviews it again and the learning
 * starts over) or a new ad in the same ad set gets it and the old one stops (`new` – the numbers stay apart).
 * Only for an ad with one picture (not a video, a carousel, a flexible ad or a boosted post). */
export async function swapBanner(
  token: string,
  a: { account: string; adId: string; adsetId: string; name: string; creativeId: string; hash: string; mode: "same" | "new"; urlTags: string },
) {
  if (!a.creativeId) throw new MetaError("Не знам криейтива на тази реклама – натисни „Обнови от Meta“ и опитай пак.");
  const cr: any = await graph(token, "GET", a.creativeId, { fields: "id,name,object_story_spec,asset_feed_spec,url_tags" });
  if (cr.asset_feed_spec) throw new MetaError("Това е гъвкава реклама с няколко банера (Meta ги редува) – подмени ги в Ads Manager.");
  const spec = JSON.parse(JSON.stringify(cr.object_story_spec || {}));
  const ld = spec.link_data;
  if (!ld) throw new MetaError(spec.video_data ? "Това е видео реклама – тук се подменя само банер." : "Рекламата е от публикация и няма свой банер – подмени я в Ads Manager.");
  if (Array.isArray(ld.child_attachments) && ld.child_attachments.length) throw new MetaError("Това е карусел – картите му се сменят в Ads Manager.");
  delete ld.picture;
  delete ld.image_crops;
  ld.image_hash = a.hash;
  // Meta's old name for the Instagram profile is not accepted in new creatives.
  if (spec.instagram_actor_id && !spec.instagram_user_id) spec.instagram_user_id = spec.instagram_actor_id;
  delete spec.instagram_actor_id;
  const inherited=/utm_/i.test(cr.url_tags || "") ? cr.url_tags : a.urlTags;
  const tags=a.mode==="new"?newAdTags(ld.link,cr.url_tags||a.urlTags):inherited;
  const created: any = await graph(token, "POST", `${a.account}/adcreatives`, {
    name: `${String(cr.name || a.name).slice(0, 80)} | нов банер`,
    object_story_spec: spec,
    ...(tags ? { url_tags: tags } : {}),
  });
  const creativeId = String(created.id);
  if (a.mode === "same") {
    await graph(token, "POST", a.adId, { creative: { creative_id: creativeId } });
    return { creativeId, adId: a.adId };
  }
  const ad: any = await graph(token, "POST", `${a.account}/ads`, { name: `${a.name.replace(/ \| нов банер( \d+)?$/, "")} | нов банер`.slice(0, 400), adset_id: a.adsetId, creative: { creative_id: creativeId }, status: "ACTIVE" });
  await graph(token, "POST", a.adId, { status: "PAUSED" });
  return { creativeId, adId: String(ad.id) };
}

/** Pages the token may advertise with (for new ads when the ad set has none to copy). */
export async function listPages(token: string) {
  return graphAll<any>(token, "me/accounts", { fields: "id,name", limit: 100 }, 200).catch(() => []);
}

/** Token errors are worth remembering on the connection; the rest belong to the account or the action. */
export function isTokenError(e: unknown) {
  return e instanceof MetaError && (e.code === 190 || e.code === 102);
}

export function asHttp(e: unknown): HttpError {
  if (e instanceof HttpError) return e;
  return new HttpError(502, "meta", e instanceof Error ? e.message : String(e));
}
