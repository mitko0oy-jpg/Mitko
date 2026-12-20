// Deliberately separate from the full MCP catalog. No order lookups, customer
// data, visitor-supplied UTM text, landing URLs, free-form notes or raw errors.
import type { Tool } from "./mcp.mts";
import { daysBetween, isDay, sofiaDay } from "./dates.mts";

type Period = { from: string; to: string; shop: string };
type Reports = {
  dashboard: (filter: Period & { region: string }) => Promise<any>;
  report: (from: string, to: string, shop: string) => Promise<any>;
  overview: (options: { skipSeed: true }) => Promise<any>;
};

const stages = ["new", "prepared", "shipped", "at_office", "delivered", "returned", "canceled", "archived"];
const channels = ["meta", "google_ads", "tiktok", "search", "email", "sms", "viber", "calls", "other", "direct", "before", "pending", "manual", "unknown"];
const shopId = /^[a-zA-Z0-9._-]{1,40}$/;
const regionCode = /^(?:bg|abroad|[A-Z]{2})$/;
const dateField = { type: "string", format: "date", description: "YYYY-MM-DD, Europe/Sofia" };
const fields = { from: dateField, to: dateField, shop: { type: "string", pattern: shopId.source } };
const dates = "Дати по София, включително. Без дати — днес. Една дата — само този ден. До 400 дни. Суми в EUR.";
const invalid = () => { throw new Error("Провери полетата, периода и филтрите на справката."); };

function period(a: any): Period {
  const valid = (d: any) => isDay(d) && d >= "2000-01-01" && d <= sofiaDay(Date.now()) && new Date(d).toISOString().slice(0, 10) === d;
  for (const date of ["from", "to"]) if (date in a && !valid(a[date])) invalid();
  const from = a.from ?? a.to ?? sofiaDay(Date.now());
  const to = a.to ?? from;
  if (from > to || daysBetween(from, to) >= 400) invalid();
  if ("shop" in a && (typeof a.shop !== "string" || !shopId.test(a.shop))) invalid();
  if ("region" in a && (typeof a.region !== "string" || !regionCode.test(a.region))) invalid();
  return { from, to, shop: a.shop ?? "" };
}

// Keep null for unknowns. Project individual scalar fields even inside nested
// rows: these services also feed the owner UI and can gain new columns.
const num = (x: unknown) => typeof x === "number" && Number.isFinite(x) ? x : null;
const bool = (x: unknown) => typeof x === "boolean" ? x : null;
const count = (rows: unknown) => Array.isArray(rows) ? rows.length : null;
const pick = (r: any, names: string[]) => Object.fromEntries(names.map(k => [k, num(r?.[k])]));
const cell = (r: any) => pick(r, ["n", "sum"]);
const totals = (r: any) => pick(r, ["orders", "sum", "takenRate"]);
const rows = (items: any, fn: (x: any) => any) => Array.isArray(items) ? items.map(fn) : null;
const time = (x: any) => (typeof x === "string" || x instanceof Date) && Number.isFinite(new Date(x).getTime())
  ? new Date(x).toISOString() : null;
// Only owner-managed catalog / shop names, never names from ordered line items.
const label = (v: any) => typeof v === "string" && /^[\p{L}\p{M}\p{N} ()+.,%/'™®&°–—_-]{1,100}$/u.test(v)
  && !/(?:\d[ ().-]*){7}/.test(v) ? v : null;
const adId = (v: any) => typeof v === "string" && /^(?:[1-9]\d{0,6}|[1-9]\d{14,21})$/.test(v) ? v : null;
const outcome = (r: any) => ({
  channel: channels.includes(r?.channel) ? r.channel : null,
  ...pick(r, ["orders", "delivered", "returned", "canceled", "open", "sum", "taken"]),
});

function sales(d: any) {
  const c = d.costs;
  return {
    ...totals(d),
    stages: Object.fromEntries(stages.map(k => [k, cell(d.stages?.[k])])),
    happened: { got: cell(d.happened?.got), back: cell(d.happened?.back), shipped: cell(d.happened?.shipped) },
    shops: rows(d.shops, s => ({
      id: typeof s?.id === "string" && shopId.test(s.id) ? s.id : null,
      label: label(s?.label), ...totals(s),
    })),
    costs: {
      ...pick(c, ["total", "ads"]), adsScoped: bool(c?.adsScoped),
      courier: pick(c?.courier, ["sum", "n", "missing"]), cogs: pick(c?.cogs, ["taken", "open", "missing"]),
      sms: pick(c?.sms, ["sent", "cost"]), callsCreditsExcluded: num(c?.calls?.credits),
    },
    projectedProfit: { ...pick(d.profit, ["likely", "all", "rate"]), rateGuess: bool(d.profit?.rateGuess) },
    freshness: { latestShopSync: time(d.sources?.last), shopWarnings: count(d.sources?.orders), metaWarnings: c?.adsScoped ? null : count(d.sources?.meta) },
    note: "Поръчки по дата на създаване без отказаните преди изпращане, дубликатите и количките. happened е по дата на събитието. Печалбата е прогноза по наличните разходи. Липсващите разходи не са нула. При филтър рекламите са изключени.",
  };
}

function ads(d: any) {
  return {
    coverage: pick(d.coverage, ["total", "before", "tracked", "known", "withAd", "pct"]),
    channels: rows(d.channels, outcome),
    ads: rows(d.ads, r => ({
      ...outcome(r), ad_id: adId(r?.ad_id), campaign_id: adId(r?.campaign), adset_id: adId(r?.adset),
    })),
    possiblyTruncated: Array.isArray(d.ads) ? d.ads.length >= 300 : null,
    note: "Атрибуция на поръчки, не разход в Meta. До 300 групи по UTM. Общият брой и sum включват отменените, taken е от получени поръчки. Скритите идентификатори са null. Не обединявай редовете по null.",
  };
}

function stock(d: any) {
  return {
    speedDays: num(d.speedDays), total: pick(d.total, ["items", "low", "value"]), unlinkedCount: count(d.unlinked),
    items: rows(Array.isArray(d.items) ? d.items.filter((r: any) => r?.archived === false) : null, r => ({
      ...pick(r, ["id", "qty", "value", "unit_cost", "days", "perDay", "min_days", "waiting"]),
      name: label(r.name), status: ["out", "still", "nolink", "low", "ok"].includes(r.status) ? r.status : null,
    })),
  };
}

export function buildDotTools({ dashboard, report, overview }: Reports): Tool[] {
  function tool(name: string, title: string, description: string, properties: Record<string, unknown>, run: (a: any) => Promise<any>): Tool {
    return {
      name, title, description, inputSchema: { type: "object", properties, additionalProperties: false },
      annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
      run: async (a: any = {}) => {
        if (!a || typeof a !== "object" || Object.getPrototypeOf(a) !== Object.prototype ||
            Object.keys(a).some(k => !Object.hasOwn(properties, k))) invalid();
        const p = name === "dot_stock" ? null : period(a);
        try {
          const result = await run(p ? { ...p, region: a.region ?? "" } : {});
          return { ...(p && { from: p.from, to: p.to }), currency: "EUR", ...result };
        } catch {
          throw new Error("Справката в OrderDesk не е достъпна. Опитай отново по-късно.");
        }
      },
    };
  }
  return [
    tool("dot_sales", "Продажби и прогноза за печалбата",
      "Поръчки, оборот, етапи, магазини, разходи и предупреждения за синхронизация. " + dates,
      { ...fields, region: { type: "string", pattern: regionCode.source, description: "bg, abroad или код на държава, напр. SK" } },
      async f => sales(await dashboard(f))),
    tool("dot_ads", "Поръчки по реклами",
      "Поръчки по канали и рекламни идентификатори. Не показва разходи или реклами без поръчки. " + dates,
      fields, async f => ads(await report(f.from, f.to, f.shop))),
    tool("dot_stock", "Наличности",
      "Активни складови артикули, количества, стойности в EUR и прогнозни дни до изчерпване.",
      {}, async () => stock(await overview({ skipSeed: true }))),
  ];
}
