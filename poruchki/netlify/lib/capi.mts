// Сигнал към Meta (етап 2 от плана за рекламите, от 05.12.2026): OrderDesk казва сам на Meta (Conversions API) кои
// поръчки са потвърдени, доставени и върнати – за да се учи рекламата от хората, които взимат пратката.
//
// Магазините (ConvertBuilder) вече пращат „Purchase“ в момента на поръчката, със свой eventID. Затова тук не пращаме
// Purchase (щеше да се брои два пъти), а три свои събития към същия пиксел:
//   OrderConfirmed – поръчката е потвърдена (AI агентът или човек; `orders.confirmed_at`) – цел, ако се потвърждава в OrderDesk
//   OrderDelivered – клиентът е взел и платил пратката (`delivered_at`) – основната цел на рекламите (от 06.12.2026),
//                    аудитория „доставили“ и измерване
//   OrderReturned  – пратката е върната/отказана – за аудитория, която да се изключва
// Meta приема събитие само до 7 дни след `event_time`, затова пращаме на всяка синхронизация (30 мин) и само по-новите.
// С всяко събитие: хешираните телефон, имейл, име, град, пощенски код и държава (SHA-256, както иска Meta) и, ако
// браузърът позволява, ключовете на клика от формата (`orders.mk`: _fbp, _fbc, IP, браузър – leads.mts → attribution.mts).
//
// Пикселът на магазин: от страницата му (`fbq('init', '<id>')`, веднъж на ден) или зададен на ръка (таб „Сигнал“).
// Токенът: връзката с Meta (System User), или – ако тя няма достъп до пиксела – токен от Events Manager за този пиксел.
import { createHash } from "node:crypto";
import { allSites } from "./cb.mts";
import { notifyTeam } from "./chat.mts";
import { notBlocked } from "./blocked.mts";
import { getSetting, q, setSetting } from "./db.mts";
import { env } from "./http.mts";
import { graph, MetaError, metaToken } from "./meta.mts";
import { countryCode, shopAcc, accSettings, companyShops } from "./sales.mts";
import { seal, unseal } from "./secret.mts";
import { cKey, companyId } from "./tenant.mts";

export const EVENTS = { c: "OrderConfirmed", d: "OrderDelivered", r: "OrderReturned" } as const;
export type Kind = keyof typeof EVENTS;
const WINDOW = "6 days 20 hours"; // Meta: event_time до 7 дни назад – с малко резерва
const MAX_TRIES = 3;

// ---------- settings ----------

export type CapiSettings = {
  on: boolean;
  events: Record<Kind, boolean>;
  shops: Record<string, { pixel?: string; off?: boolean }>;
  test: string; // test_event_code от Events Manager → „Тестови събития“ („“ = истински)
  tokens: Record<string, string>; // пиксел → токен от Events Manager (криптиран)
};
type Emq = { at: string; events: { name: string; score: number | null; keys: { id: string; pct: number }[] }[]; err?: string };
type CapiState = {
  emq?: Record<string, Emq>; // пиксел → Event Match Quality от Meta (веднъж на ден)
  found?: Record<string, { pixel: string | null; at: string; err?: string }>;
  ok?: Record<string, string>; // пиксел → последно прието
  errors?: Record<string, { at: string; msg: string }>; // пиксел → последна грешка
  last?: { at: string; sent: number; failed: number };
  setup?: Record<string, any>; // пиксел → създаденото в Meta (capiSetup)
  alarm?: { at: string; lines: string[] } | null;
  checked?: string; // денят на последната проверка (capiCheck)
};

const PIXEL = /^\d{6,25}$/;

export async function capiSettings(): Promise<CapiSettings> {
  const s = (await getSetting<any>(cKey("capi"))) || {};
  const ev = s.events || {};
  return {
    on: s.on === true,
    events: { c: ev.c !== false, d: ev.d !== false, r: ev.r !== false },
    shops: s.shops && typeof s.shops === "object" ? s.shops : {},
    test: typeof s.test === "string" ? s.test : "",
    tokens: s.tokens && typeof s.tokens === "object" ? s.tokens : {},
  };
}

/** What the page sends: switches, the pixel per shop, the test code and a token for a pixel (never sent back). */
export async function saveCapiSettings(raw: any) {
  const cur = await capiSettings();
  const shops = new Set((await companyShops()).map((s) => s.id));
  const next: CapiSettings = { ...cur, shops: { ...cur.shops }, tokens: { ...cur.tokens }, events: { ...cur.events } };
  if (typeof raw?.on === "boolean") next.on = raw.on;
  for (const k of Object.keys(EVENTS) as Kind[]) if (typeof raw?.events?.[k] === "boolean") next.events[k] = raw.events[k];
  if (typeof raw?.test === "string") next.test = raw.test.trim().replace(/[^\w-]/g, "").slice(0, 40);
  for (const [id, v] of Object.entries<any>(raw?.shops || {})) {
    if (!shops.has(id) || !v || typeof v !== "object") continue;
    const prev = next.shops[id] || {};
    const pixel = typeof v.pixel === "string" ? v.pixel.trim() : prev.pixel;
    if (pixel && !PIXEL.test(pixel)) throw Object.assign(new Error("Номерът на пиксела е само цифри (6–25)."), { status: 400 });
    next.shops[id] = { ...(pixel ? { pixel } : {}), ...((typeof v.off === "boolean" ? v.off : prev.off) ? { off: true } : {}) };
  }
  if (raw?.token && typeof raw.token === "object") {
    const pixel = String(raw.token.pixel || "");
    const value = String(raw.token.value || "").replace(/\s+/g, "");
    if (!PIXEL.test(pixel)) throw Object.assign(new Error("Избери пиксел за токена."), { status: 400 });
    if (value) {
      if (value.length < 40) throw Object.assign(new Error("Това не прилича на токен от Events Manager – копирай го целия."), { status: 400 });
      next.tokens[pixel] = seal(value);
    } else delete next.tokens[pixel];
  }
  await setSetting(cKey("capi"), next);
  return next;
}

const state = async () => ((await getSetting<CapiState>(cKey("capi_state"))) || {}) as CapiState;
const saveState = (s: CapiState) => setSetting(cKey("capi_state"), s);

// ---------- the pixel of a shop ----------

const pageUrl = (domain: string) => {
  const base = env("CAPI_PAGE_BASE"); // тестовете: фалшива страница
  return base ? `${base.replace(/\/$/, "")}/${encodeURIComponent(domain)}` : `https://${domain}/`;
};

/** The pixel on the shop's own page (ConvertBuilder: fbq('init', '<id>')), once a day per shop or on the button. */
export async function findPixels(force = false) {
  const st = await state();
  const found = { ...(st.found || {}) };
  const sites = (await allSites()).filter((s) => s.company === companyId() && s.domain);
  for (const s of sites) {
    const was = found[s.id];
    if (!force && was && Date.now() - Date.parse(was.at) < 20 * 3600e3) continue;
    try {
      const res = await fetch(pageUrl(s.domain), { signal: AbortSignal.timeout(8000), headers: { "user-agent": "Mozilla/5.0 (OrderDesk)" } });
      const html = res.ok ? await res.text() : "";
      const m = /fbq\(\s*['"]init['"]\s*,\s*['"](\d{6,25})['"]/.exec(html);
      found[s.id] = { pixel: m ? m[1] : null, at: new Date().toISOString(), ...(res.ok ? {} : { err: `HTTP ${res.status}` }) };
    } catch (e: any) {
      // Unreachable now: keep what we knew.
      found[s.id] = { pixel: was?.pixel ?? null, at: new Date().toISOString(), err: String(e?.message || e).slice(0, 120) };
    }
  }
  st.found = found;
  await saveState(st);
  return found;
}

/** shop → pixel: set by hand, else found on the page; null for a shop that is switched off or has none. */
export async function pixelsOf(set?: CapiSettings, st?: CapiState): Promise<Record<string, string | null>> {
  set ||= await capiSettings();
  st ||= await state();
  const out: Record<string, string | null> = {};
  for (const s of await companyShops()) {
    const own = set.shops[s.id];
    out[s.id] = own?.off ? null : own?.pixel || st.found?.[s.id]?.pixel || null;
  }
  return out;
}

async function tokenFor(set: CapiSettings, pixel: string): Promise<string | null> {
  const sealed = set.tokens[pixel];
  if (sealed) {
    try {
      return unseal<string>(sealed);
    } catch {}
  }
  return metaToken();
}

// ---------- what goes to Meta about the customer ----------

const sha = (v: string) => createHash("sha256").update(v, "utf8").digest("hex");
const CALLING: Record<string, string> = { BG: "359", SK: "421", SI: "386", HU: "36", CZ: "420", PL: "48", RO: "40", GR: "30", HR: "385", AT: "43", DE: "49" };

/** The phone as Meta wants it: country code + number, digits only („0888 123 456“ in BG → 359888123456). */
export function e164(phone: string, cc: string): string {
  const raw = String(phone || "").trim();
  let d = raw.replace(/\D/g, "");
  if (d.length < 6) return "";
  if (d.startsWith("00")) return d.slice(2);
  if (raw.startsWith("+")) return d;
  const code = CALLING[cc] || "";
  if (!code) return d;
  if (d.startsWith(code) && d.length >= code.length + 8) return d;
  if (cc === "HU" && d.startsWith("06")) d = d.slice(2);
  else d = d.replace(/^0+/, "");
  return code + d;
}

// Lowercase, without spaces, punctuation and symbols (Meta's rule for names and cities; Cyrillic stays, as UTF-8).
const plain = (v: string) => String(v || "").normalize("NFKC").toLocaleLowerCase().replace(/[\p{P}\p{S}\s]+/gu, "");

export function userData(o: { customer_name?: string; phone?: string; email?: string; city?: string; zip?: string; mk?: any }, cc: string) {
  const u: Record<string, unknown> = {};
  const ph = e164(o.phone || "", cc);
  if (ph) {
    u.ph = [sha(ph)];
    u.external_id = [sha(`ph:${ph}`)];
  }
  const em = String(o.email || "").trim().toLowerCase();
  if (/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/.test(em)) u.em = [sha(em)];
  const words = String(o.customer_name || "").trim().split(/\s+/).filter(Boolean);
  if (words.length) {
    const fn = plain(words[0]);
    const ln = words.length > 1 ? plain(words[words.length - 1]) : "";
    if (fn) u.fn = [sha(fn)];
    if (ln) u.ln = [sha(ln)];
  }
  const ct = plain(String(o.city || "").replace(/^\s*(гр|град|с|село)\.?\s+/i, ""));
  if (ct) u.ct = [sha(ct)];
  const zp = String(o.zip || "").toLowerCase().replace(/[\s-]+/g, "");
  if (/^[a-z0-9]{3,10}$/.test(zp)) u.zp = [sha(zp)];
  if (cc) u.country = [sha(cc.toLowerCase())];
  const mk = o.mk || {};
  if (mk.fbp) u.fbp = mk.fbp;
  if (mk.fbc) u.fbc = mk.fbc;
  if (mk.ip) u.client_ip_address = mk.ip;
  if (mk.ua) u.client_user_agent = mk.ua;
  return u;
}

type Row = {
  id: string;
  shop: string;
  order_no: string;
  customer_name: string;
  phone: string;
  email: string;
  country: string;
  city: string;
  zip: string;
  items: any[];
  currency: string;
  total: string;
  src: any;
  mk: any;
  capi: any;
  confirmed_at: string | null;
  delivered_at: string | null;
  parcel_at: string | null;
  stage: string;
};

const secs = (v: string | null) => Math.floor(Date.parse(String(v)) / 1000);

export function eventOf(kind: Kind, o: Row, cc: string, domain: string) {
  const at = kind === "c" ? o.confirmed_at : kind === "d" ? o.delivered_at : o.parcel_at;
  const items = Array.isArray(o.items) ? o.items : [];
  const page = typeof o.src?.page === "string" && o.src.page.startsWith("/") ? o.src.page : "/";
  const custom: Record<string, unknown> = { order_id: String(o.order_no || o.id), num_items: items.reduce((n, x) => n + (Number(x?.qty) || 1), 0) || 1 };
  if (kind !== "r") {
    custom.value = Math.round(Number(o.total) * 100) / 100;
    custom.currency = String(o.currency || "EUR").toUpperCase();
  }
  const contents = items
    .filter((x) => x?.name)
    .slice(0, 20)
    .map((x) => ({ id: String(x.name).slice(0, 100), quantity: Number(x.qty) || 1 }));
  if (contents.length) {
    custom.contents = contents;
    custom.content_type = "product";
  }
  // Meta wants the browser (and the page) with every "website" event; an order whose form did not reach us (no c.js,
  // „без проследяване“) goes as an event of our system – it still counts for the custom conversion and the audiences.
  const web = Boolean(o.mk?.ua && domain);
  return {
    event_name: EVENTS[kind],
    event_time: secs(at),
    event_id: `od-${kind}-${o.id}`,
    action_source: web ? "website" : "system_generated",
    ...(web ? { event_source_url: `https://${domain}${page}` } : {}),
    user_data: userData(o, cc),
    custom_data: custom,
  };
}

// ---------- sending ----------

/** POST /{pixel}/events. Meta takes up to 1000 events at once; one bad event (e.g. too old) fails the whole request. */
export async function sendEvents(token: string, pixel: string, data: any[], test = "") {
  return graph<{ events_received?: number; messages?: string[]; fbtrace_id?: string }>(token, "POST", `${pixel}/events`, { data, ...(test ? { test_event_code: test } : {}) }, 30_000);
}

const PENDING_SQL = `
  SELECT o.id::text, o.shop, o.order_no, o.customer_name, o.phone, o.email, o.country, o.city, o.zip, o.items, o.currency, o.total::text,
         o.src, o.mk, o.capi, o.confirmed_at, coalesce(o.delivered_at, o.parcel_at, o.manual_stage_at) AS delivered_at,
         coalesce(o.parcel_at, o.manual_stage_at) AS parcel_at, o.stage
    FROM orders o JOIN shops s ON s.id = o.shop
   WHERE s.company_id = $1 AND o.shop = ANY($2::text[]) AND o.source IN ('shop', 'abandoned')
     AND o.ordered_at > now() - interval '45 days' AND o.archived_at IS NULL
     AND coalesce((o.capi->>'n')::int, 0) < ${MAX_TRIES}
     AND (
       ($3::boolean AND o.confirmed_at > now() - interval '${WINDOW}' AND o.capi->>'c' IS NULL
            AND o.stage NOT IN ('canceled', 'duplicate', 'abandoned', 'archived'))
       OR ($4::boolean AND o.stage = 'delivered' AND coalesce(o.delivered_at, o.parcel_at, o.manual_stage_at) > now() - interval '${WINDOW}' AND o.capi->>'d' IS NULL)
       OR ($5::boolean AND o.stage = 'returned' AND coalesce(o.parcel_at, o.manual_stage_at) > now() - interval '${WINDOW}' AND o.capi->>'r' IS NULL)
     )
   ORDER BY o.ordered_at LIMIT 900`;

/** Every 30 minutes (sync step 6c): the new confirmations, deliveries and returns to each shop's pixel. */
export async function runCapi(deadline = Date.now() + 20_000) {
  const set = await capiSettings();
  if (!set.on) return { off: true };
  if (Date.now() > deadline - 3000) return { skipped: "time" };
  await findPixels(false).catch(() => null);
  const st = await state();
  const pixels = await pixelsOf(set, st);
  const shops = Object.keys(pixels).filter((k) => pixels[k]);
  if (!shops.length) return { pixels: 0 };
  const rows = await q<Row>(PENDING_SQL, [companyId(), shops, set.events.c, set.events.d, set.events.r]);
  if (!rows.length) return { sent: 0 };
  const acc = await accSettings();
  const shopRows = new Map((await companyShops()).map((s) => [s.id, s]));
  const domains = new Map((await allSites()).filter((s) => s.company === companyId()).map((s) => [s.id, s.domain.replace(/^https?:\/\//, "").replace(/\/.*$/, "")]));
  // pixel → the events (with their order and kind, to mark them).
  const byPixel = new Map<string, { o: Row; kind: Kind; ev: any }[]>();
  for (const o of rows) {
    const pixel = pixels[o.shop]!;
    const sr = shopRows.get(o.shop);
    const cc = countryCode(o.country) || (sr ? shopAcc(acc, sr).country : "") || "";
    const kinds: Kind[] = [];
    if (set.events.c && o.confirmed_at && !o.capi?.c && Date.now() - Date.parse(o.confirmed_at) < 6.8 * 86400e3 && !["canceled", "duplicate", "abandoned", "archived"].includes(o.stage)) kinds.push("c");
    if (set.events.d && o.stage === "delivered" && o.delivered_at && !o.capi?.d && Date.now() - Date.parse(o.delivered_at) < 6.8 * 86400e3) kinds.push("d");
    if (set.events.r && o.stage === "returned" && o.parcel_at && !o.capi?.r && Date.now() - Date.parse(o.parcel_at) < 6.8 * 86400e3) kinds.push("r");
    for (const kind of kinds) {
      const ev = eventOf(kind, o, cc, domains.get(o.shop) || "");
      if (!Number.isFinite(ev.event_time) || ev.event_time > Date.now() / 1000 + 60) continue;
      (byPixel.get(pixel) || byPixel.set(pixel, []).get(pixel)!).push({ o, kind, ev });
    }
  }
  const done = { sent: 0, failed: 0, pixels: byPixel.size };
  st.ok ||= {};
  st.errors ||= {};
  const now = () => new Date().toISOString();
  const mark = async (list: { o: Row; kind: Kind }[], pixel: string) => {
    for (const { o, kind } of list) {
      await q(`UPDATE orders SET capi = (coalesce(capi, '{}'::jsonb) - 'e') || jsonb_build_object($2::text, $3::text, 'p', $4::text) WHERE id = $1`, [o.id, kind, now(), pixel]);
    }
  };
  const fail = async (list: { o: Row; kind: Kind }[], msg: string) => {
    for (const { o } of list) {
      await q(`UPDATE orders SET capi = coalesce(capi, '{}'::jsonb) || jsonb_build_object('e', $2::text, 'n', coalesce((capi->>'n')::int, 0) + 1) WHERE id = $1`, [o.id, msg.slice(0, 200)]);
    }
  };
  for (const [pixel, list] of byPixel) {
    if (Date.now() > deadline - 2500) break;
    const token = await tokenFor(set, pixel);
    if (!token) {
      st.errors[pixel] = { at: now(), msg: "Няма връзка с Meta (Рекламен мениджър → Връзка с Meta) или токен за този пиксел." };
      continue;
    }
    for (let i = 0; i < list.length; i += 500) {
      const part = list.slice(i, i + 500);
      try {
        await sendEvents(token, pixel, part.map((x) => x.ev), set.test);
        await mark(part, pixel);
        done.sent += part.length;
        st.ok[pixel] = now();
        delete st.errors[pixel];
      } catch (e: any) {
        const msg = String(e?.message || e);
        // A token / access problem: the whole pixel waits for the next run, nothing is counted against the orders.
        if (e instanceof MetaError && (e.code === 190 || e.code === 10 || e.code === 200 || /permission|access token|OAuth/i.test(msg))) {
          st.errors[pixel] = { at: now(), msg: msg.slice(0, 300) };
          done.failed += part.length;
          break;
        }
        // Otherwise one by one, to find the bad events and keep the good ones (the error stays on the bad order).
        let good = 0;
        let last = msg;
        for (const x of part.slice(0, 40)) {
          if (Date.now() > deadline - 1500) break;
          try {
            await sendEvents(token, pixel, [x.ev], set.test);
            await mark([x], pixel);
            done.sent++;
            good++;
          } catch (e2: any) {
            last = String(e2?.message || e2);
            await fail([x], last);
            done.failed++;
          }
        }
        if (good) {
          st.ok[pixel] = now();
          delete st.errors[pixel];
        } else st.errors[pixel] = { at: now(), msg: last.slice(0, 300) };
      }
    }
  }
  st.last = { at: now(), sent: done.sent, failed: done.failed };
  await saveState(st);
  return done;
}

// ---------- the page (Рекламен мениджър → Сигнал) ----------

export async function capiView() {
  const set = await capiSettings();
  const st = await state();
  const pixels = await pixelsOf(set, st);
  const shops = await companyShops();
  const stats = await q<any>(
    `SELECT o.shop,
            count(*) FILTER (WHERE o.capi->>'c' IS NOT NULL)::int AS c,
            count(*) FILTER (WHERE o.capi->>'d' IS NOT NULL)::int AS d,
            count(*) FILTER (WHERE o.capi->>'r' IS NOT NULL)::int AS r,
            count(*) FILTER (WHERE o.capi->>'e' IS NOT NULL AND coalesce((o.capi->>'n')::int, 0) >= ${MAX_TRIES})::int AS bad,
            count(*) FILTER (WHERE o.confirmed_at IS NOT NULL AND o.stage NOT IN ('canceled', 'duplicate', 'abandoned', 'archived'))::int AS confirmed,
            count(*) FILTER (WHERE o.mk->>'fbc' IS NOT NULL)::int AS fbc,
            count(*) FILTER (WHERE o.mk->>'fbp' IS NOT NULL)::int AS fbp,
            count(*) FILTER (WHERE o.mk->>'ip' IS NOT NULL)::int AS ip,
            count(*) FILTER (WHERE o.email <> '')::int AS email,
            count(*) FILTER (WHERE o.phone <> '')::int AS phone,
            count(*)::int AS orders,
            max(o.capi->>'e') FILTER (WHERE o.capi->>'e' IS NOT NULL) AS err
       FROM orders o JOIN shops s ON s.id = o.shop
      WHERE s.company_id = $1 AND o.source IN ('shop', 'abandoned') AND o.ordered_at > now() - interval '7 days'
        AND o.stage NOT IN ('duplicate', 'abandoned') AND ${notBlocked()}
      GROUP BY o.shop`,
    [companyId()],
  );
  const by = new Map(stats.map((r) => [r.shop, r]));
  return {
    on: set.on,
    events: set.events,
    test: set.test,
    names: EVENTS,
    hasMeta: Boolean(await metaToken()),
    last: st.last || null,
    alarm: st.alarm || null,
    setup: st.setup || {},
    shops: shops
      .filter((s) => s.active)
      .map((s) => {
        const pixel = pixels[s.id];
        const own = set.shops[s.id] || {};
        return {
          id: s.id,
          label: s.label,
          domain: s.domain,
          pixel,
          own: own.pixel || "",
          off: own.off === true,
          found: st.found?.[s.id] || null,
          token: pixel ? Boolean(set.tokens[pixel]) : false,
          ok: pixel ? st.ok?.[pixel] || null : null,
          emq: pixel ? st.emq?.[pixel] || null : null,
          error: pixel ? st.errors?.[pixel] || null : null,
          week: by.get(s.id) || null,
        };
      }),
  };
}

// ---------- the alarm: Meta and OrderDesk should see the same orders ----------

const sofiaHour = () => Number(new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Sofia", hour: "2-digit", hourCycle: "h23" }).format(new Date()));
const sofiaToday = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Sofia", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());

/** Once a day (after 9:00 Sofia; the button – at once): Meta takes our events, the pixels fire, and Meta's purchases
 *  in each managed account are about as many as the orders OrderDesk ties to Meta ads (a broken pixel or utm shows here). */
export async function capiCheck(force = false) {
  const st = await state();
  if (!force && (st.checked === sofiaToday() || sofiaHour() < 9)) return { skipped: true };
  const set = await capiSettings();
  const lines: string[] = [];
  const shops = await companyShops();
  const label = new Map(shops.map((s) => [s.id, s.label]));
  if (set.on) {
    const pixels = await pixelsOf(set, st);
    const byPixel = new Map<string, string[]>();
    for (const [shop, px] of Object.entries(pixels)) if (px) (byPixel.get(px) || byPixel.set(px, []).get(px)!).push(label.get(shop) || shop);
    for (const [px, names] of byPixel) {
      const err = st.errors?.[px];
      if (err && Date.now() - Date.parse(err.at) < 26 * 3600e3) lines.push(`⚠️ ${names.join(", ")}: Meta не приема събитията – ${err.msg}`);
    }
    const [late] = await q<any>(
      `SELECT count(*) FILTER (WHERE o.capi->>'c' IS NULL AND coalesce((o.capi->>'n')::int, 0) < ${MAX_TRIES})::int AS waiting,
              count(*) FILTER (WHERE coalesce((o.capi->>'n')::int, 0) >= ${MAX_TRIES})::int AS bad
         FROM orders o JOIN shops s ON s.id = o.shop
        WHERE s.company_id = $1 AND o.shop = ANY($2::text[]) AND o.source IN ('shop', 'abandoned')
          AND o.confirmed_at BETWEEN now() - interval '1 day' AND now() - interval '2 hours'
          AND o.stage NOT IN ('canceled', 'duplicate', 'abandoned', 'archived')`,
      [companyId(), Object.keys(pixels).filter((k) => pixels[k])],
    );
    if (set.events.c && late?.waiting) lines.push(late.waiting === 1 ? "⚠️ 1 потвърдена поръчка от последното денонощие още не е стигнала до Meta." : `⚠️ ${late.waiting} потвърдени поръчки от последното денонощие още не са стигнали до Meta.`);
    if (late?.bad) lines.push(late.bad === 1 ? "⚠️ 1 поръчка Meta не прие 3 пъти – виж грешката в таб „Сигнал“." : `⚠️ ${late.bad} поръчки Meta не прие 3 пъти – виж грешката в таб „Сигнал“.`);
    // The pixels themselves: silent for a day while the shop had orders.
    const token = await metaToken();
    if (token) {
      for (const [px, names] of byPixel) {
        const shopIds = Object.keys(pixels).filter((k) => pixels[k] === px);
        const [n] = await q<any>(`SELECT count(*)::int AS n FROM orders WHERE shop = ANY($1::text[]) AND source = 'shop' AND ordered_at > now() - interval '1 day'`, [shopIds]);
        if ((n?.n || 0) < 3) continue;
        try {
          const p = await graph<any>((await tokenFor(set, px)) || token, "GET", px, { fields: "last_fired_time" }, 15_000);
          if (p?.last_fired_time && Date.now() - Date.parse(p.last_fired_time) > 24 * 3600e3) {
            lines.push(`⚠️ Пикселът на ${names.join(", ")} не е пращал нищо от ${String(p.last_fired_time).slice(0, 10)}, а има ${n.n} поръчки за денонощие – провери сайта.`);
          }
        } catch {}
      }
    }
  }
  if (set.on) await readEmq(set, st).catch(() => null);
  // Meta's purchases vs the orders OrderDesk ties to Meta ads, per managed account with a shop (3 days vs the 14 before).
  const ads = (await getSetting<any>(cKey("ads"))) || {};
  for (const [acc, conf] of Object.entries<any>(ads.accounts || {})) {
    if (!conf?.managed || !conf.shop) continue;
    const [r] = await q<any>(
      `WITH m AS (
         SELECT coalesce(sum(purchases) FILTER (WHERE day >= current_date - 3 AND day < current_date), 0)::float AS p3,
                coalesce(sum(purchases) FILTER (WHERE day >= current_date - 17 AND day < current_date - 3), 0)::float AS p14
           FROM meta_stats WHERE company_id = $1 AND account_id = $2),
       o AS (
         SELECT count(*) FILTER (WHERE day >= current_date - 3 AND day < current_date)::float AS o3,
                count(*) FILTER (WHERE day >= current_date - 17 AND day < current_date - 3)::float AS o14
           FROM orders WHERE shop = $3 AND source = 'shop' AND stage NOT IN ('duplicate', 'abandoned') AND ${notBlocked("block_state")}
            AND src->>'channel' = 'meta' AND day >= current_date - 17)
       SELECT * FROM m, o`,
      [companyId(), acc, conf.shop],
    );
    if (!r || r.o3 < 6) continue;
    const name = (await q<any>("SELECT name FROM meta_accounts WHERE id = $1 AND company_id = $2", [acc, companyId()]))[0]?.name || acc;
    if (r.p3 === 0) {
      lines.push(`⚠️ ${name}: за 3 дни Meta не отчита нито една покупка, а OrderDesk има ${r.o3} поръчки от рекламите – пикселът не работи?`);
      continue;
    }
    if (r.p14 >= 10 && r.o14 >= 10) {
      const now = r.p3 / r.o3;
      const before = r.p14 / r.o14;
      if (now < before * 0.45 || now > before * 2.2) {
        lines.push(`⚠️ ${name}: Meta отчита ${Math.round(r.p3)} покупки за 3 дни срещу ${r.o3} поръчки в OrderDesk (преди: ${Math.round(r.p14)} срещу ${r.o14}) – провери пиксела и utm параметрите.`);
      }
    }
  }
  const was = st.alarm?.lines?.join("\n") || "";
  st.alarm = lines.length ? { at: new Date().toISOString(), lines } : null;
  st.checked = sofiaToday();
  await saveState(st);
  if (lines.length && lines.join("\n") !== was && ads.notify !== false) {
    const site = (env("URL") || "https://mitko-poruchki.netlify.app").replace(/\/$/, "");
    await notifyTeam(companyId(), ["📡 Сигнал към Meta – провери:", ...lines.slice(0, 8), `${site}/menidzhar/#signal`].join("\n")).catch(() => false);
  }
  return { lines };
}

// ---------- Event Match Quality (Dataset Quality API) ----------

/** How well Meta recognises the people of our events (1–10, Meta wants ≥ 6) and which keys it gets – per pixel. */
async function readEmq(set: CapiSettings, st: CapiState) {
  const pixels = [...new Set(Object.values(await pixelsOf(set, st)).filter(Boolean) as string[])];
  st.emq ||= {};
  const ours = new Set<string>(Object.values(EVENTS));
  for (const px of pixels) {
    const token = await tokenFor(set, px);
    if (!token) continue;
    try {
      const r = await graph<any>(token, "GET", "dataset_quality", { dataset_id: px, fields: "web{event_name,event_match_quality{composite_score,match_key_feedback{identifier,coverage{percentage}}}}" }, 15_000);
      const events = (Array.isArray(r?.web) ? r.web : [])
        .filter((e: any) => ours.has(e.event_name) || e.event_name === "Purchase")
        .map((e: any) => ({
          name: String(e.event_name),
          score: e.event_match_quality?.composite_score != null ? Number(e.event_match_quality.composite_score) : null,
          keys: (e.event_match_quality?.match_key_feedback || []).map((k: any) => ({ id: String(k.identifier), pct: Number(k.coverage?.percentage) || 0 })).slice(0, 12),
        }));
      st.emq[px] = { at: new Date().toISOString(), events };
    } catch (e: any) {
      st.emq[px] = { ...(st.emq[px] || { events: [] }), at: new Date().toISOString(), err: String(e?.message || e).slice(0, 200) };
    }
  }
}

// ---------- in Meta: the custom conversion and the audiences ----------

// paid = основната цел (06.12.2026, избор на Митко: потвърждението става извън OrderDesk, а в Словения и Унгария не се
// звъни, затова „Потвърдена“ остава празна); conv = по желание, щом потвърдените поръчки се отбелязват тук.
const SETUP = {
  paid: { name: "Доставена поръчка (OrderDesk)", event: EVENTS.d, kind: "d" as Kind, desc: "Клиентът е взел и платил пратката (OrderDesk, Conversions API)." },
  conv: { name: "Потвърдена поръчка (OrderDesk)", event: EVENTS.c, kind: "c" as Kind, desc: "Поръчката е потвърдена по телефона (OrderDesk, Conversions API)." },
  delivered: { name: "Доставили – 180 дни (OrderDesk)", event: EVENTS.d },
  returned: { name: "Върнали пратка – 180 дни (OrderDesk)", event: EVENTS.r },
};
const RETENTION = 180 * 86400;

/** For the pixel of an account's shop: the custom conversions „Доставена поръчка“ (from OrderDelivered, category
 *  Purchase – the goal of the ad sets) and „Потвърдена поръчка“ (from OrderConfirmed – only once confirmed orders reach
 *  Meta; until then it is skipped, not an error), and the audiences of who took / refused a parcel (180 days, filled
 *  from the past). What exists already (by name) is not made again. A conversion waits for its first event in Meta. */
export async function capiSetup(pixel: string, account: string) {
  if (!PIXEL.test(pixel)) throw Object.assign(new Error("Няма пиксел."), { status: 400 });
  const token = await metaToken();
  if (!token) throw Object.assign(new Error("Няма връзка с Meta."), { status: 400 });
  const st = await state();
  const was = st.setup?.[pixel] || {};
  const out: Record<string, any> = { at: new Date().toISOString(), account };
  const existing = async (edge: string) => {
    try {
      const r = await graph<any>(token, "GET", `${account}/${edge}`, { fields: "id,name", limit: 200 }, 20_000);
      return new Map<string, string>((r?.data || []).map((x: any) => [String(x.name), String(x.id)]));
    } catch {
      return new Map<string, string>();
    }
  };
  // 1) The custom conversions – only once Meta has seen the event (Meta: an event you have already set up).
  const convs = await existing("customconversions");
  const NOT_YET = {
    paid: "Още нито една взета пратка не е стигнала до Meta – включи сигнала, изчакай първите доставки (до 30 мин след като куриерът отчете „взета“) и натисни пак.",
    conv: "Още няма потвърдени поръчки в OrderDesk – тази цел не е нужна, докато потвърждението става извън него.",
  };
  for (const k of ["paid", "conv"] as const) {
    const def = SETUP[k];
    if (was[k]?.id && was.account === account) {
      out[k] = was[k];
      continue;
    }
    if (convs.has(def.name)) {
      out[k] = { id: convs.get(def.name), name: def.name };
      continue;
    }
    const [sent] = await q<any>(`SELECT count(*)::int AS n FROM orders WHERE capi->>'${def.kind}' IS NOT NULL AND capi->>'p' = $1`, [pixel]);
    if (!sent?.n) {
      out[k] = k === "paid" ? { error: NOT_YET.paid } : { skip: NOT_YET.conv };
      continue;
    }
    try {
      const r = await graph<any>(token, "POST", `${account}/customconversions`, {
        name: def.name,
        event_source_id: pixel,
        custom_event_type: "PURCHASE",
        rule: JSON.stringify({ and: [{ event: { eq: def.event } }] }),
        description: def.desc,
      });
      out[k] = { id: String(r.id), name: def.name };
    } catch (e: any) {
      out[k] = { error: String(e?.message || e).slice(0, 300) };
    }
  }
  // 2) The audiences.
  const auds = await existing("customaudiences");
  for (const k of ["delivered", "returned"] as const) {
    const def = SETUP[k];
    if (was[k]?.id && was.account === account) {
      out[k] = was[k];
      continue;
    }
    if (auds.has(def.name)) {
      out[k] = { id: auds.get(def.name), name: def.name };
      continue;
    }
    try {
      const rule = { inclusions: { operator: "or", rules: [{ event_sources: [{ id: pixel, type: "pixel" }], retention_seconds: RETENTION, filter: { operator: "and", filters: [{ field: "event", operator: "eq", value: def.event }] } }] } };
      const r = await graph<any>(token, "POST", `${account}/customaudiences`, {
        name: def.name,
        rule: JSON.stringify(rule),
        retention_days: 180,
        prefill: true,
        description: k === "delivered" ? "Взели пратка (OrderDesk)." : "Върнали или отказали пратка (OrderDesk) – за изключване.",
      });
      out[k] = { id: String(r.id), name: def.name };
    } catch (e: any) {
      out[k] = { error: String(e?.message || e).slice(0, 300) };
    }
  }
  out.ok = Boolean(out.paid?.id && out.delivered?.id && out.returned?.id);
  st.setup = { ...(st.setup || {}), [pixel]: out };
  await saveState(st);
  return out;
}
