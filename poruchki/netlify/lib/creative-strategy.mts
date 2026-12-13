// Creative selection is separate from changing a budget. Keep the existing account
// mode, spend limits, daily generation quota and approval workflow authoritative.
import { offerPage, type Banner } from "./banner-memory.mts";

export const PATTERNS = {
  demo: "Демонстрация в действие",
  contents: "Какво получаваш",
  question: "Отговор на възражение",
  situation: "Ситуация от ежедневието",
  detail: "Продуктът отблизо",
  comparison: "Сравнение на варианти",
} as const;
type Pattern = keyof typeof PATTERNS;
export const patternOf = (k: unknown): Pattern | null =>
  typeof k === "string" && Object.hasOwn(PATTERNS, k) ? k as Pattern : null;

// Use actual completed orders to shrink the effect of small samples. Only
// compare patterns for one destination. Negative returns change tomorrow's pick.
export function learnPatterns(rows: Banner[], target: number, profit?: any) {
  const sums = new Map<Pattern, { delivered: number; returned: number; orders: number; spend: number; banners: number; withOrders: number }>();
  for (const b of rows) {
    const k = patternOf(b.pattern);
    if (!k) continue;
    const x = sums.get(k) || { delivered: 0, returned: 0, orders: 0, spend: 0, banners: 0, withOrders: 0 };
    x.banners++; if (b.orders > 0) x.withOrders++; x.orders += b.orders; x.delivered += b.delivered; x.returned += b.returned; x.spend += b.spend;
    sums.set(k, x);
  }
  return (Object.keys(PATTERNS) as Pattern[]).map(key => {
    const x = sums.get(key) || { delivered: 0, returned: 0, orders: 0, spend: 0, banners: 0, withOrders: 0 };
    const done = x.delivered + x.returned;
    const cpa = x.orders ? x.spend / x.orders : null;
    const margin = profit && !profit.few && !profit.missing?.length && profit.perTaken != null && profit.perReturned != null
      ? x.delivered * profit.perTaken - x.returned * profit.perReturned - x.spend : null;
    const reliable = x.withOrders >= 2 && done >= 5 && done * 2 >= x.orders;
    const good = reliable && cpa != null && cpa <= target && x.delivered > x.returned && (margin == null || margin > 0);
    const score = ((x.delivered + 1) / (done + 2)) * ((target * x.orders) / (x.spend + 2 * target));
    return { key, label: PATTERNS[key], ...x, good, reliable, score, margin: margin == null ? null : Math.round(margin * 100) / 100 };
  }).sort((a,b) => Number(b.good) - Number(a.good) || b.score - a.score);
}

export function staleAds(rep: any, now = Date.now()) {
  const last = Date.parse(rep.account.synced_at || "");
  return Boolean(rep.account.last_error || !Number.isFinite(last) || now - last > 3 * 3600000);
}

export function dataHold(rep: any, now = Date.now()) {
  if (staleAds(rep, now))
    return "Изчаквам актуални данни от Meta.";
  if (rep.goals.profitGoals) {
    if (rep.profit?.be != null && rep.profit.be <= 0) return "Разходите надхвърлят приходите още преди рекламата. Провери офертата.";
    if (!rep.profit?.on || rep.profit?.missing?.length || rep.profit?.few)
      return "Провери себестойността в „Печалба“. Трябват попълнени разходи и поне 20 приключили поръчки.";
  }
  return "";
}

export function groupHold(set: any, target: number) {
  const ads = set.ads.filter((a: any) => a.on);
  const spend = ads.reduce((s: number, a: any) => s + a.spend, 0);
  if (ads.length && spend > 0 && ads.filter((a: any) => a.landingWeak).reduce((s: number,a: any) => s + a.spend, 0) >= spend * 0.5)
    return "Кликват, но страницата губи клиенти. Провери офертата и формата за поръчка.";
  if (!set.orders && set.purchases >= 3 && set.spend >= 2 * target)
    return "Meta отчита покупки без свързани поръчки. Провери проследяването.";
  if (set.returned >= 3 && set.returned >= set.delivered)
    return "Много върнати пратки. Провери обещанието в рекламата и доставката.";
  return "";
}

// Pick the brief deterministically, then let the planner write the actual ideas.
// A gap in tracking, a weak checkout or a learning ad is not a request for more images.
export function creativeDecisions(rep: any, needs: any[], banners: Banner[], now = Date.now()) {
  const hold = dataHold(rep, now);
  const g = rep.goals;
  const bySet = new Map(needs.map(x => [x.id, x]));
  const reached = g.targetOrdersDay > 0 && rep.totals.orders / Math.max(1, rep.days) >= g.targetOrdersDay;
  const output = [];
  for (const c of rep.tree.filter((c: any) => c.on)) for (const set of c.adsets.filter((s: any) => s.on)) {
    const need = bySet.get(set.id);
    if (!need) continue;
    const active = set.ads.filter((a: any) => a.on);
    const destinations = (active.length ? active : set.ads).map((a: any) => offerPage(a.link));
    const pages = new Set<string>(destinations);
    const page = [...pages][0];
    const local = banners.filter(b => b.adsets.includes(set.id) && b.page === page);
    const targetCpa = active[0]?.offerLimit?.targetCpa ?? g.targetCpa;
    const patterns = learnPatterns(local, targetCpa, rep.profit);
    const strong = patterns.find(x => x.good);
    const best = local.find(b => b.signal === "proven" && b.pattern === strong?.key) || local.find(b => b.signal === "proven");
    const fatigue = active.some((a: any) => a.verdict?.v === "fatigue");
    const weak = active.some((a: any) => ["kill","weak"].includes(a.verdict?.v));
    const peers = active.filter((a: any) => a.verdict?.v === "learn");
    const reason = hold || groupHold(set, targetCpa) ||
      (!page || pages.size !== 1 ? "Липсва еднозначна продуктова страница за тази група." :
       !need.need ? "Има достатъчно реклами и резерв." :
       !fatigue && !weak && peers.length > 0 ? "Изчаквам данни за новите реклами." :
       !fatigue && !weak && reached && set.activeAds >= g.minActiveAds ? "Целта за поръчки е достигната. Запазвам текущите реклами." : "");
    const action = reason ? "wait" : fatigue ? "refresh" : weak ? "rethink" : best ? "develop" : "explore";
    const direction = reason || (fatigue ? "Аудиторията вижда рекламата често. Смени сцената и гледната точка." :
      weak ? "Слаб резултат. Тествай различен мотив за покупка и различен първи кадър." :
      best ? "Развий работещото послание и сравни с нов подход." : "Няма достатъчно доставки за извод. Тествай различни мотиви в рамките на лимита.");
    const least = [...patterns].filter(x => !x.reliable).sort((a, b) => a.banners - b.banners);
    const explore = (least.length ? least : patterns).filter(p => p.key !== strong?.key);
    const first = weak || fatigue ? explore[0] : strong || explore[0];
    const test = [first, ...explore.filter(x => x !== first), strong].filter(Boolean).slice(0, 3).map(x => x!.key);
    output.push({
      id: set.id, name: set.name, page, action, direction, targetCpa, need: reason ? 0 : need.need, source: best?.id,
      pattern: strong?.key, evidence: strong || null, test: reason ? [] : test,
      priority: reason ? 9 : fatigue ? 0 : weak ? 1 : set.activeAds < g.minActiveAds ? 2 : 3,
    });
  }
  return output.sort((a,b) => a.priority - b.priority || b.need - a.need || a.id.localeCompare(b.id));
}
