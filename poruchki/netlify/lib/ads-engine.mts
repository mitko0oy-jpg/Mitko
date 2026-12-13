// Рекламен мениджър – how it decides. Pure functions (no database, no Meta), so the tests can feed them numbers.
// Everything is in EUR. "Поръчки" = real orders in OrderDesk tied to the ad (without cancelled, duplicates and
// abandoned carts); where an ad has no tracked orders, Meta's purchases count, corrected by how many real
// orders a Meta purchase has meant in this account lately (`ratio`).

export type Goals = {
  targetCpa: number; // целева цена на поръчка
  maxCpa: number; // над нея рекламата се спира
  targetRoas: number; // 0 = не се гледа; иначе взети пари / разход
  targetOrdersDay: number; // 0 = без цел за брой; иначе не се скалира над него
  dailyCap: number; // общ дневен бюджет на профила – автоматичният не минава над него
  minBudget: number; // най-малък дневен бюджет на ад сет / кампания
  maxBudget: number; // най-голям
  scaleStep: number; // % при вдигане
  cutStep: number; // % при сваляне
  scaleEveryHours: number; // поне толкова часа между две вдигания на един бюджет
  killSpendX: number; // спри реклама без поръчка след разход = X × целевата цена
  minOrdersToScale: number;
  lookbackDays: number; // за колко дни назад (с днешния) се съди
  maxFrequency: number;
  minCtr: number; // %
  learningHours: number; // нова реклама не се пипа толкова часа (освен ако харчи много)
  minActiveAds: number; // поне толкова работещи реклами в ад сет (Andromeda: 3–5 различни)
  collectRate: number; // % взети пратки; 0 = от поръчките в OrderDesk
  checkEveryHours: number;
  hoursFrom: number; // автоматичният действа от … (София)
  hoursTo: number; // … до
  allowPause: boolean;
  allowBudgetUp: boolean;
  allowBudgetDown: boolean;
  allowLaunch: boolean;
  allowReplace: boolean; // уморена реклама (честота / слаб CTR) → готовата нова от опашката влиза на нейно място
  profitGoals: boolean; // целевата и максималната цена идват от печалбата (таб „Печалба“), не от полетата горе
  profitKeep: number; // % от рентабилната цена, който остава за фирмата: целева = рентабилна × (100 − keep)%
};

export const DEFAULT_GOALS: Goals = {
  targetCpa: 8,
  maxCpa: 14,
  targetRoas: 0,
  targetOrdersDay: 0,
  dailyCap: 100,
  minBudget: 5,
  maxBudget: 80,
  scaleStep: 20,
  cutStep: 25,
  scaleEveryHours: 12,
  killSpendX: 1.5,
  minOrdersToScale: 2,
  lookbackDays: 3,
  maxFrequency: 3,
  minCtr: 0.8,
  learningHours: 48,
  minActiveAds: 3,
  collectRate: 0,
  checkEveryHours: 2,
  hoursFrom: 7,
  hoursTo: 23,
  allowPause: true,
  allowBudgetUp: true,
  allowBudgetDown: true,
  allowLaunch: true,
  allowReplace: true,
  profitGoals: false,
  profitKeep: 25,
};

// [key, min, max] – the fields that are numbers, with the range a person may set.
export const GOAL_LIMITS: [keyof Goals, number, number][] = [
  ["targetCpa", 0.5, 1000],
  ["maxCpa", 0.5, 2000],
  ["targetRoas", 0, 50],
  ["targetOrdersDay", 0, 10000],
  ["dailyCap", 1, 100000],
  ["minBudget", 1, 10000],
  ["maxBudget", 1, 100000],
  ["scaleStep", 5, 100],
  ["cutStep", 5, 90],
  ["scaleEveryHours", 1, 168],
  ["killSpendX", 0.5, 10],
  ["minOrdersToScale", 1, 100],
  ["lookbackDays", 1, 14],
  ["maxFrequency", 1, 20],
  ["minCtr", 0, 20],
  ["learningHours", 0, 240],
  ["minActiveAds", 0, 20],
  ["collectRate", 0, 100],
  ["checkEveryHours", 1, 168],
  ["hoursFrom", 0, 23],
  ["hoursTo", 1, 24],
  ["profitKeep", 0, 80],
];
const FLAGS: (keyof Goals)[] = ["allowPause", "allowBudgetUp", "allowBudgetDown", "allowLaunch", "allowReplace", "profitGoals"];

/** What a person typed → goals within the limits (missing = the base value). */
export function cleanGoals(raw: any, base: Goals = DEFAULT_GOALS): Goals {
  const g: any = { ...base };
  for (const [k, min, max] of GOAL_LIMITS) {
    const v = Number(String(raw?.[k] ?? "").replace(",", "."));
    if (raw?.[k] !== undefined && raw?.[k] !== "" && Number.isFinite(v)) g[k] = Math.min(max, Math.max(min, Math.round(v * 100) / 100));
  }
  for (const k of FLAGS) if (typeof raw?.[k] === "boolean") g[k] = raw[k];
  if (g.maxCpa < g.targetCpa) g.maxCpa = g.targetCpa;
  if (g.maxBudget < g.minBudget) g.maxBudget = g.minBudget;
  if (g.hoursTo <= g.hoursFrom) g.hoursTo = Math.min(24, g.hoursFrom + 1);
  return g as Goals;
}

/** Only the fields that differ from the base (an account keeps just its own changes). */
export function goalOverrides(g: Goals, base: Goals): Partial<Goals> {
  const out: any = {};
  for (const k of Object.keys(g) as (keyof Goals)[]) if (g[k] !== base[k]) out[k] = g[k];
  return out;
}

export type Mode = "manual" | "semi" | "auto";
export const MODES: Mode[] = ["manual", "semi", "auto"];

export type AdIn = {
  id: string;
  name: string;
  adsetId: string;
  campaignId: string;
  active: boolean; // ad, its ad set and campaign are all on
  ageH: number;
  spend: number;
  impressions: number;
  clicks: number;
  freq: number | null;
  conv: number; // real orders (or the corrected Meta purchases)
  cpa: number | null;
  entryReason?: string;
  reviewReason?:string;
  landingWeak?: boolean; // people click but the page does not sell
  // Its own prices from the profit (more refused parcels = a lower price an order may cost); missing = the goals'.
  targetCpa?: number;
  maxCpa?: number;
};

export type BoxIn = {
  targetCpa?: number; maxCpa?: number; holdIncrease?: boolean;
  // Where the budget is: the ad set (ABO) or the campaign (CBO).
  id: string;
  level: "adset" | "campaign";
  name: string;
  active: boolean;
  budget: number | null; // daily, EUR
  lastUpAt: string | null; // the last increase (by anyone)
  spend: number;
  conv: number;
  value: number; // money expected to be taken (EUR)
};

export type AdsetIn = { id: string; name: string; active: boolean; activeAds: number };
export type DraftIn = { id: number; adsetId: string; name: string };

export type Verdict = "review" | "entry" | "learn" | "kill" | "fatigue" | "weak" | "win" | "watch" | "off";
export const VERDICTS: Record<Verdict, string> = {
  learn: "Учи се",
  kill: "Спри",
  fatigue: "Смени криейтива",
  weak: "Слаб криейтив",
  win: "Скалирай",
  entry: "Пази входа",
  review: "Провери проследяването",
  watch: "Наблюдавай",
  off: "Спряна",
};

export type Action = {
  key: string; // the same suggestion keeps its key, so it is not proposed twice
  kind: "pause" | "budget" | "launch_draft" | "swap" | "need_creatives";
  level: "ad" | "adset" | "campaign";
  id: string;
  name: string;
  from?: number | null;
  to?: number | null;
  draftId?: number;
  reason: string;
  verdict?: Verdict;
  priority: number; // smaller = more urgent
};

export type EngineIn = {
  goals: Goals;
  now: Date;
  days: number; // the days the numbers are for
  totalBudget: number; // sum of the active daily budgets, EUR
  ordersPerDay: number; // the account's real orders per day in the period
  ads: AdIn[];
  boxes: BoxIn[];
  adsets: AdsetIn[];
  drafts: DraftIn[];
};

const r2 = (n: number) => Math.round(n * 100) / 100;
const e = (n: number) => `${r2(n).toFixed(2).replace(".", ",")} €`;
const hoursSince = (iso: string | null, now: Date) => (iso ? (now.getTime() - Date.parse(iso)) / 3600e3 : Infinity);

/** One ad: what is it doing. */
export function judgeAd(a: AdIn, g0: Goals): { v: Verdict; why: string } {
  if (!a.active) return { v: "off", why: "" };
  if (a.entryReason) return { v:"entry",why:a.entryReason };
  if (a.reviewReason) {
    const raw=judgeAd({...a,reviewReason:undefined},g0);
    return ["kill","weak","fatigue"].includes(raw.v)?{v:"review",why:raw.why+". "+a.reviewReason}:raw;
  }
  const g = a.targetCpa != null && a.maxCpa != null ? { ...g0, targetCpa: a.targetCpa, maxCpa: a.maxCpa } : g0;
  const kill = g.killSpendX * g.targetCpa;
  const young = a.ageH < g.learningHours && a.spend < 2 * g.maxCpa;
  const ctr = a.impressions ? (a.clicks / a.impressions) * 100 : null;
  if (young) return { v: "learn", why: `нова (${Math.round(a.ageH)} ч) – Meta още я учи` };
  if (a.conv < 0.5 && a.spend >= kill) return { v: "kill", why: `${e(a.spend)} разход без поръчка (граница ${e(kill)})` };
  if (a.conv >= 0.5 && a.cpa != null && a.cpa > g.maxCpa && a.spend >= g.maxCpa * 1.5)
    return { v: "kill", why: `поръчка за ${e(a.cpa)} – над максимума ${e(g.maxCpa)}` };
  if (a.freq != null && a.freq >= g.maxFrequency && (a.cpa == null || a.cpa > g.targetCpa))
    return { v: "fatigue", why: `честота ${String(r2(a.freq)).replace(".", ",")} – хората са я видели много пъти` };
  if (ctr != null && a.impressions >= 3000 && ctr < g.minCtr && a.conv < 1)
    return { v: "weak", why: `CTR ${ctr.toFixed(2).replace(".", ",")}% (под ${String(g.minCtr).replace(".", ",")}%) – не спира погледа` };
  if (a.conv >= g.minOrdersToScale && a.cpa != null && a.cpa <= g.targetCpa) return { v: "win", why: `${r2(a.conv)} поръчки по ${e(a.cpa)} (цел ${e(g.targetCpa)})` };
  if (a.landingWeak) return { v: "watch", why: "кликват, но страницата не продава – виж лендинга" };
  return { v: "watch", why: a.conv ? `${r2(a.conv)} поръчки${a.cpa != null ? ` по ${e(a.cpa)}` : ""}` : `${e(a.spend)} разход, още без поръчка` };
}

/** All verdicts and the actions to reach the goals. The caller decides (by the mode) whether to show, propose or do them. */
export function decide(input: EngineIn) {
  const { goals: g, now } = input;
  const verdicts = new Map<string, { v: Verdict; why: string }>();
  const actions: Action[] = [];
  const killed = new Set<string>();

  // 1) Ads.
  for (const a of input.ads) {
    const j = judgeAd(a, g);
    verdicts.set(a.id, j);
    if (j.v === "kill" || (j.v === "weak" && a.spend >= g.killSpendX * (a.targetCpa ?? g.targetCpa) * 0.6)) {
      killed.add(a.id);
      actions.push({ key: `pause:${a.id}`, kind: "pause", level: "ad", id: a.id, name: a.name, reason: j.why, verdict: j.v, priority: 1 });
    }
  }

  // 2) Budgets (ad set for ABO, campaign for CBO).
  let total = input.totalBudget;
  const days = Math.max(1, input.days);
  const roas = (b: BoxIn) => (b.spend ? b.value / b.spend : 0);
  const boxCpa = (b: BoxIn) => (b.conv >= 0.5 ? b.spend / b.conv : null);
  const live = input.boxes.filter((b) => b.active && b.budget != null && b.budget > 0);
  const enoughOrders = !g.targetOrdersDay || input.ordersPerDay < g.targetOrdersDay;
  const ups: Action[] = [];
  for (const b of live) {
    const target = b.targetCpa ?? g.targetCpa, max = b.maxCpa ?? g.maxCpa;
    const kill = g.killSpendX * target;
    const cpa = boxCpa(b);
    const budget = b.budget as number;
    // Losing money: lower the budget (the bad ads are stopped above; this slows the rest).
    const losing = (cpa != null && cpa > max && b.spend >= max) || (b.conv < 0.5 && b.spend >= kill);
    if (losing && budget > g.minBudget) {
      const to = Math.max(g.minBudget, r2(budget * (1 - g.cutStep / 100)));
      if (budget - to >= 0.5)
        actions.push({
          key: `budget:${b.id}`,
          kind: "budget",
          level: b.level,
          id: b.id,
          name: b.name,
          from: budget,
          to,
          reason: cpa != null ? `цена на поръчка ${e(cpa)} за ${days} дни – над максимума ${e(max)}` : `${e(b.spend)} за ${days} дни без поръчка`,
          priority: 2,
        });
      continue;
    }
    // Winning: raise step by step, not more often than allowed, within the max per budget and the account's cap.
    const good = !b.holdIncrease && cpa != null && b.conv >= g.minOrdersToScale && cpa <= target && (!g.targetRoas || roas(b) >= g.targetRoas);
    if (good && enoughOrders && hoursSince(b.lastUpAt, now) >= g.scaleEveryHours && budget < g.maxBudget) {
      const to = Math.min(g.maxBudget, r2(budget * (1 + g.scaleStep / 100)));
      ups.push({
        key: `budget:${b.id}`,
        kind: "budget",
        level: b.level,
        id: b.id,
        name: b.name,
        from: budget,
        to,
        reason: `${r2(b.conv)} поръчки по ${e(cpa as number)} (цел ${e(target)})${g.targetRoas ? `, ROAS ${r2(roas(b))}` : ""} – вдигни с ${g.scaleStep}%`,
        verdict: "win",
        priority: 3,
      });
    }
  }
  // The best first, while the account's daily cap allows.
  const cpaOf = (id: string) => {
    const b = live.find((x) => x.id === id);
    return b ? (boxCpa(b) ?? Infinity) : Infinity;
  };
  ups.sort((a, b) => cpaOf(a.id) - cpaOf(b.id));
  for (const u of ups) {
    const room = g.dailyCap - total;
    const add = Math.min((u.to as number) - (u.from as number), room);
    if (add < 0.5) continue;
    u.to = r2((u.from as number) + add);
    total += add;
    actions.push(u);
  }

  // 3) Over the cap (raised by hand, or the cap was lowered): bring the worst down.
  const cuts = new Set(actions.filter((a) => a.kind === "budget" && (a.to as number) < (a.from as number)).map((a) => a.id));
  let over = r2(total - g.dailyCap);
  if (over >= 0.5) {
    const worst = live.filter((b) => !cuts.has(b.id) && !ups.some((u) => u.id === b.id)).sort((a, b) => (boxCpa(b) ?? 1e9) - (boxCpa(a) ?? 1e9));
    for (const b of worst) {
      if (over < 0.5) break;
      const budget = b.budget as number;
      const to = Math.max(g.minBudget, r2(budget - over));
      if (budget - to < 0.5) continue;
      over = r2(over - (budget - to));
      actions.push({ key: `budget:${b.id}`, kind: "budget", level: b.level, id: b.id, name: b.name, from: budget, to, reason: `общият дневен бюджет е над тавана ${e(g.dailyCap)}`, priority: 2 });
    }
  }

  // 4) Ad sets with too few working ads: launch the ready new ones, else ask for creatives.
  const used = new Set<number>();
  for (const s of input.adsets) {
    if (!s.active || !g.minActiveAds) continue;
    const working = s.activeAds - input.ads.filter((a) => a.adsetId === s.id && killed.has(a.id)).length;
    let missing = g.minActiveAds - working;
    if (missing <= 0) continue;
    for (const d of input.drafts) {
      if (missing <= 0) break;
      if (d.adsetId !== s.id || used.has(d.id)) continue;
      used.add(d.id);
      missing--;
      actions.push({ key: `launch:${d.id}`, kind: "launch_draft", level: "ad", id: s.id, name: d.name, draftId: d.id, reason: `в „${s.name}“ работят ${working} реклами – пускам готовата нова`, priority: 4 });
    }
    if (missing > 0)
      actions.push({
        key: `creatives:${s.id}`,
        kind: "need_creatives",
        level: "adset",
        id: s.id,
        name: s.name,
        reason: `работят ${Math.max(0, working)} реклами – добави още ${missing} различни (друг формат, сцена или ъгъл)`,
        priority: 5,
      });
  }

  // 5) Tired ads (high frequency, or a weak CTR not yet worth stopping) with a ready new ad in the same ad set:
  //    the new one goes in, the tired one out – one for one, so the ad set keeps its number of ads.
  for (const a of input.ads) {
    const j = verdicts.get(a.id);
    if (!a.active || killed.has(a.id) || (j?.v !== "fatigue" && j?.v !== "weak")) continue;
    const d = input.drafts.find((x) => x.adsetId === a.adsetId && !used.has(x.id));
    if (!d) continue;
    used.add(d.id);
    actions.push({ key: `swap:${a.id}:${d.id}`, kind: "swap", level: "ad", id: a.id, name: a.name, draftId: d.id, reason: `${j.why} – на нейно място влиза новата „${d.name}“`, verdict: j.v, priority: 4 });
  }

  actions.sort((a, b) => a.priority - b.priority);
  return { verdicts, actions };
}

/** Is it a time the automatic mode may act (Sofia hours)? */
export function inHours(g: Goals, now = new Date()) {
  const h = Number(new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Sofia", hour: "2-digit", hourCycle: "h23" }).format(now));
  return h >= g.hoursFrom && h < g.hoursTo;
}

/** Meta purchases → real orders in this account lately (0.3–1.5); 1 when there is too little to tell. */
export function purchaseRatio(realOrders: number, metaPurchases: number) {
  if (metaPurchases < 5 || realOrders < 1) return 1;
  return Math.min(1.5, Math.max(0.3, realOrders / metaPurchases));
}

/** The orders an ad brought: the real ones, or Meta's (corrected) where the ad's orders are not tracked. */
export const convOf = (real: number, metaPurchases: number, ratio: number) => Math.max(real, Math.round(metaPurchases * ratio * 10) / 10);
