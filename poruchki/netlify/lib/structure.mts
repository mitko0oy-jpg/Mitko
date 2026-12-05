// Рекламен мениджър → Структура (етап 3): подредени ли са кампаниите така, както подхожда на бюджета и цената на
// поръчка, и какво да се направи.
//  - structureView(): седмичните поръчки W = бюджет/ден × 7 ÷ цена на поръчка (за профила и за всяка кампания),
//    лентата (малка < 50, средна 50–150, голяма > 150) и какво подхожда за нея; проблемите на всяка кампания
//    (разделен бюджет, ограничено обучение, малко идеи, стари Advantage+ shopping, смесени държави, ретаргетинг под
//    100 €/ден, неизключени върнали пратка, цел различна от поръчка) и предложенията с готов план (plans.mts).
//  - refusalRegions(): областите в България с много отказани пратки (180 дни) → правило за стойност −20/−30 % в Meta.
import { q } from "./db.mts";
import { companyId } from "./tenant.mts";
import { accountReport } from "./ads.mts";
import { capiSetups, confirmedSent, pixelsOf } from "./capi.mts";
import { companyShops, countryCode } from "./sales.mts";
import { shopCountry } from "./countries.mts";
import { publicPlaces } from "./waybills.mts";

export const W_SMALL = 50;
export const W_LARGE = 150;
export const bandOf = (w: number | null) => (w == null ? "" : w < W_SMALL ? "small" : w <= W_LARGE ? "mid" : "large");
export const BAND_TEXT: Record<string, { name: string; text: string }> = {
  small: {
    name: "малък (под 50 поръчки седмично)",
    text: "Една кампания за продажби на държава × продукт, един ад сет с широка аудитория (Advantage+: само държава и възраст), 3–6 различни идеи. Нови идеи веднъж седмично, наведнъж. Без отделни тестови и ретаргетинг кампании – всяко делене на бюджета забавя обучението.",
  },
  mid: {
    name: "среден (50–150 поръчки седмично)",
    text: "Една кампания с бюджет на ниво кампания (CBO) с 1–2 доказани ад сета + тестова лента 10–20 % от бюджета (ад сет с таван). По желание ад сет за стари клиенти с таван 5–10 %.",
  },
  large: {
    name: "голям (над 150 поръчки седмично)",
    text: "Може повече ад сетове и отделна тестова кампания. Ретаргетинг 5–10 % за „започнали, но не поръчали“, ад сет за стари клиенти с таван.",
  },
};

const r1 = (n: number) => Math.round(n * 10) / 10;
const r2 = (n: number) => Math.round(n * 100) / 100;
const isLab = (name: string) => /·\s*L\d+\b/.test(name || "");
const host = (link: string) => {
  try {
    return new URL(link).hostname.replace(/^www\./, "").toLowerCase();
  } catch {
    return "";
  }
};

export type Issue = { k: string; sev: "bad" | "warn" | "info"; text: string; adset?: string; audience?: string };
export type Suggestion = { k: string; title: string; text: string; spec?: any; adset?: string; audience?: string };

/** The whole tab: numbers, the campaigns with their problems, the suggestions, the plans, the regions. */
export async function structureView(account: string) {
  const co = companyId();
  const rep: any = await accountReport(account, 14);
  const [objs, shops, setups, sent, pixels, angles, plans] = await Promise.all([
    q<any>("SELECT id, level, campaign_id, adset_id, name, status, effective_status, daily_budget, info FROM meta_objects WHERE company_id = $1 AND account_id = $2 AND status <> 'ARCHIVED'", [co, account]),
    companyShops(),
    capiSetups(),
    confirmedSent(7),
    pixelsOf().catch(() => ({}) as Record<string, string | null>),
    q<any>("SELECT ad_id, angle FROM ads_angles WHERE company_id = $1 AND account_id = $2", [co, account]),
    q<any>("SELECT id, kind, status, spec FROM ads_plans WHERE company_id = $1 AND account_id = $2 AND status <> 'deleted'", [co, account]),
  ]);
  const info = new Map(objs.map((o) => [o.id, o.info || {}]));
  const angleOf = new Map(angles.map((a: any) => [a.ad_id, String(a.angle || "").toLowerCase().trim()]));
  const shopByHost = new Map(shops.filter((s) => s.domain).map((s) => [String(s.domain).replace(/^www\./, "").split("/")[0].toLowerCase(), s]));
  const shopOf = (link: string) => shopByHost.get(host(link)) || null;
  const g = rep.goals;
  const pageOf = (adIds: string[]) => String(adIds.map((id) => info.get(id)?.page_id).find(Boolean) || "");
  const cpaOf = (conv: number, cpa: number | null) => (conv >= 5 && cpa ? { cpa, from: "real" } : { cpa: g.targetCpa, from: "goal" });

  // The account as a whole.
  const accCpa = cpaOf(rep.totals.conv, rep.totals.cpa);
  const accW = rep.totalBudget && accCpa.cpa ? r1((rep.totalBudget * 7) / accCpa.cpa) : null;
  const accBand = bandOf(accW);
  const retargetOk = rep.totalBudget >= 100;

  // The audiences OrderDesk made in Meta (Сигнал към Meta), for this account.
  const mine = Object.entries<any>(setups).filter(([, v]) => v?.account === account);
  const returnedIds = new Set(mine.map(([, v]) => v?.returned?.id).filter(Boolean).map(String));
  const deliveredIds = new Set(mine.map(([, v]) => v?.delivered?.id).filter(Boolean).map(String));
  const setupOfPixel = (pixel: string) => (pixel ? setups[pixel] && setups[pixel].account === account ? setups[pixel] : null : null);
  const planFor = (k: string, id: string) => plans.some((p: any) => p.spec?.[k] === id && !["deleted", "failed"].includes(p.status));

  const issues: Issue[] = [];
  const suggestions: Suggestion[] = [];
  const campaigns = [];
  for (const c of rep.tree as any[]) {
    const ci = info.get(c.id) || {};
    const sets = (c.adsets as any[]).filter((x) => !isLab(x.name));
    const onSets = sets.filter((x) => x.on);
    const asc = ci.smart === "AUTOMATED_SHOPPING_ADS";
    if (!c.on && c.spend < 1 && !asc) continue;
    const cbo = c.budget != null || c.lifetime != null;
    const budget = c.budget != null ? c.budget : !cbo ? r2(onSets.reduce((a, x) => a + (x.budget || 0), 0)) || null : null;
    const cc = cpaOf(c.conv, c.cpa);
    const w = budget && cc.cpa ? r1((budget * 7) / cc.cpa) : null;
    const band = bandOf(w);
    const ads = sets.flatMap((x) => x.ads as any[]);
    const onAds = ads.filter((a) => a.on);
    const geo = [...new Set(onSets.flatMap((x) => (info.get(x.id)?.geo as string[]) || []))];
    const linkShops = [...new Set(onAds.map((a) => shopOf(a.link)?.id).filter(Boolean))] as string[];
    const shop = linkShops[0] || [...new Set(ads.map((a) => shopOf(a.link)?.id).filter(Boolean))][0] || "";
    const pixel = String(onSets.map((x) => info.get(x.id)?.po?.pixel).find(Boolean) || (shop ? pixels[shop] || "" : ""));
    const its: Issue[] = [];
    if (c.on) {
      if (asc)
        its.push({ k: "asc", sev: "bad", text: "Стара Advantage+ shopping кампания: от 19.05.2026 не се правят и не се променят през API, а с новата версия спират. Направи нова кампания за продажби на нейно място (бутонът долу) и спри тази, когато новата тръгне." });
      if (band === "small" && onSets.length >= 2)
        its.push({ k: "split", sev: "warn", text: `Бюджетът е разделен на ${onSets.length} ад сета при около ${w} поръчки седмично – Meta учи по-бавно във всеки. Остави един (най-добрия), другите спри или ги събери с „Копие“ в него.` });
      if (geo.length > 1)
        its.push({ k: "mixed", sev: "warn", text: `Една кампания за ${geo.length} държави (${geo.join(", ")}) – цените, езикът и цената на поръчка са различни. По една кампания на държава.` });
      for (const x of onSets) {
        const xi = info.get(x.id) || {};
        if (x.learning === "FAIL")
          its.push({ k: "learning", sev: "warn", adset: x.id, text: `„${x.name}“ е с ограничено обучение (под ~50 събития седмично). Събери бюджета в по-малко ад сетове или смени целта на „Потвърдена поръчка“.` });
        if (x.goal && x.goal !== "OFFSITE_CONVERSIONS" && x.goal !== "VALUE")
          its.push({ k: "goal", sev: "warn", adset: x.id, text: `„${x.name}“ учи за ${x.goal === "LINK_CLICKS" ? "кликове" : x.goal === "LANDING_PAGE_VIEWS" ? "посещения на страницата" : x.goal}, не за поръчки – Meta ще носи хора, които кликат, но не купуват.` });
        if (band === "small" && x.activeAds > 8)
          its.push({ k: "many_ads", sev: "warn", adset: x.id, text: `${x.activeAds} активни реклами в „${x.name}“ при този бюджет – Meta не успява да ги изпробва. Остави 3–6 най-добрите.` });
        const aud: string[] = xi.aud || [];
        const xaud: string[] = xi.xaud || [];
        if (aud.length && !retargetOk)
          its.push({ k: "retarget", sev: "info", adset: x.id, text: `„${x.name}“ е за избрана аудитория (ретаргетинг / стари клиенти). Под 100 €/ден общ бюджет това обикновено само взема от широката аудитория – спри го или му сложи таван 5–10 %.` });
        const ret = [...returnedIds].find((id) => !xaud.includes(id));
        const pxSetup = setupOfPixel(String(xi.po?.pixel || pixel));
        const retId = pxSetup?.returned?.id ? String(pxSetup.returned.id) : ret;
        if (!aud.length && retId && !xaud.includes(retId))
          its.push({ k: "returners", sev: "info", adset: x.id, audience: retId, text: `„${x.name}“ показва рекламите и на хора, които са върнали пратка (180 дни). Изключи ги – по-малко откази.` });
      }
      const known = onAds.filter((a) => angleOf.get(a.id));
      const distinct = new Set(known.map((a) => angleOf.get(a.id)));
      if (onAds.length && onAds.length < 3) its.push({ k: "few_ads", sev: "warn", text: `Само ${onAds.length} активн${onAds.length === 1 ? "а реклама" : "и реклами"} – Meta има малко избор. Добави 3–6 различни идеи (таб „Автопилот“ или „Нова реклама“).` });
      else if (known.length >= Math.max(3, onAds.length / 2) && distinct.size < 3)
        its.push({ k: "angles", sev: "info", text: `Рекламите са по ${distinct.size === 1 ? "един ъгъл" : "само 2 ъгъла"} – Meta ги приема за една и съща реклама. Добави различни идеи (болка, резултат, доказателство, оферта).` });
    }
    issues.push(...its.map((i) => ({ ...i, campaign: c.id }) as any));

    // Suggestions with a ready plan.
    if (c.on && !asc) {
      for (const x of onSets) {
        const xi = info.get(x.id) || {};
        const px = String(xi.po?.pixel || "");
        const st = setupOfPixel(px);
        // Only a prospecting ad set that has run for a week (not a retargeting one, not one still learning from a plan).
        const age = xi.created ? (Date.now() - Date.parse(xi.created)) / 86400e3 : 99;
        if (xi.po?.event === "PURCHASE" && !xi.po?.cc && !(xi.aud || []).length && age >= 7 && st?.conv?.id && (sent[px] || 0) >= 10 && !planFor("copyAdset", x.id))
          suggestions.push({
            k: "convert",
            adset: x.id,
            title: `„${x.name}“ → цел „Потвърдена поръчка“`,
            text: `Ад сетът учи от покупките на сайта – и от поръчките, които после се отказват. За 7 дни ${sent[px]} потвърдени поръчки са стигнали до Meta – достатъчно. Копие със същата аудитория и бюджет, но с цел „Потвърдена поръчка“, ще търси хора, които наистина взимат пратката. Старият ад сет спира, когато новият тръгне.`,
            spec: { kind: "convert", copyAdset: x.id, campaignId: c.id, name: `${x.name} · Потвърдена (OD)`.slice(0, 200), event: "confirmed", pixelId: px, ccId: String(st.conv.id) },
          });
      }
    }
    if (asc && (c.on || c.spend >= 1) && !planFor("replaces", c.id)) {
      const best = ads.filter((a) => a.on || a.conv > 0).sort((a, b) => b.conv - a.conv || b.spend - a.spend).slice(0, 6);
      suggestions.push({
        k: "asc_replace",
        title: `Нова кампания на мястото на „${c.name}“`,
        text: "Старите Advantage+ shopping кампании спират с новата версия на Meta API. Новата е обикновена кампания за продажби с широка аудитория (Advantage+) и същите реклами – на пауза, докато я одобриш.",
        spec: {
          kind: "campaign",
          replaces: c.id,
          name: `${c.name.replace(/\s*·\s*ASC\b/i, "")} · нова`.slice(0, 200),
          country: geo[0] || shopCountry(shops.find((s) => s.id === shop)) || "BG",
          shop,
          link: onAds[0]?.link || ads[0]?.link || "",
          pageId: pageOf(best.map((a) => a.id)),
          pixelId: pixel,
          level: "cbo",
          budget: budget || g.minBudget || 10,
          ads: best.map((a) => ({ from: "ad", id: a.id })),
        },
      });
    }
    campaigns.push({
      id: c.id,
      name: c.name,
      on: c.on,
      asc,
      cbo,
      budget,
      lifetime: c.lifetime,
      spend: c.spend,
      conv: c.conv,
      cpa: c.cpa,
      cpaUsed: cc.cpa,
      cpaFrom: cc.from,
      profit: c.profit ?? null,
      w,
      band,
      geo,
      shop,
      pixel,
      adsets: sets.map((x) => {
        const xi = info.get(x.id) || {};
        return {
          id: x.id, name: x.name, on: x.on, budget: x.budget, learning: x.learning, goal: x.goal, activeAds: x.activeAds, conv: x.conv, cpa: x.cpa, spend: x.spend,
          geo: xi.geo || [], age: xi.age || null, adv: xi.adv ?? null, aud: (xi.aud || []).length, xaud: xi.xaud || [], cap: xi.cap ?? null,
          confirmed: !!xi.po?.cc, event: xi.po?.event || "",
        };
      }),
      ads: onAds.length,
      issues: its,
    });
  }

  // Shops this account advertised that have orders but no running ad here → a new campaign.
  const recent = await q<any>(
    `SELECT o.shop, count(*)::int AS n FROM orders o JOIN shops sh ON sh.id = o.shop
      WHERE sh.company_id = $1 AND o.stage NOT IN ('abandoned', 'duplicate', 'archived', 'canceled') AND o.ordered_at >= now() - interval '30 days' GROUP BY 1`,
    [co],
  );
  const ordersOf = new Map(recent.map((r: any) => [r.shop, r.n]));
  const allAds = objs.filter((o) => o.level === "ad" && o.info?.link);
  const running = new Set(allAds.filter((a) => a.effective_status === "ACTIVE").map((a) => shopOf(a.info.link)?.id).filter(Boolean));
  const advertised = new Map<string, any[]>();
  for (const a of allAds) {
    const s = shopOf(a.info.link);
    if (s && !running.has(s.id)) advertised.set(s.id, [...(advertised.get(s.id) || []), a]);
  }
  for (const [shopId, list] of advertised) {
    const n = ordersOf.get(shopId) || 0;
    if (n < 5 || plans.some((p: any) => p.spec?.shop === shopId && ["draft", "building", "ready"].includes(p.status))) continue;
    const s = shops.find((x) => x.id === shopId);
    const newest = list.sort((a, b) => String(b.info?.created || "").localeCompare(String(a.info?.created || "")));
    suggestions.push({
      k: "new_campaign",
      title: `${s?.label || shopId}: няма активна реклама в този профил`,
      text: `Магазинът има ${n} поръчки за 30 дни, а тук няма пусната реклама за него. Нова кампания с широка аудитория и последните му реклами – на пауза, докато я одобриш.`,
      spec: {
        kind: "campaign",
        shop: shopId,
        name: `${s?.label || shopId} · Продажби`.slice(0, 200),
        country: shopCountry(s) || "BG",
        link: newest[0]?.info?.link || "",
        pageId: String(newest.map((a) => a.info?.page_id).find(Boolean) || ""),
        pixelId: pixels[shopId] || "",
        level: "cbo",
        budget: g.minBudget || 10,
        ads: newest.slice(0, 4).map((a) => ({ from: "ad", id: a.id })),
      },
    });
  }

  // Existing customers: only with ≥ 100 €/day, when the audience of who took a parcel exists and nobody uses it yet.
  if (retargetOk && deliveredIds.size) {
    const used = new Set(objs.filter((o) => o.level === "adset" && o.effective_status === "ACTIVE").flatMap((o) => o.info?.aud || []));
    const main = campaigns.filter((c) => c.on && !c.asc && c.cbo && c.budget).sort((a, b) => (b.budget || 0) - (a.budget || 0))[0];
    const st = main ? setupOfPixel(main.pixel) : null;
    const dId = st?.delivered?.id ? String(st.delivered.id) : [...deliveredIds][0];
    if (main && dId && !used.has(dId) && !plans.some((p: any) => p.spec?.adsets?.some((x: any) => x.role === "existing") && ["draft", "building", "ready"].includes(p.status))) {
      const mainSet = main.adsets.find((x: any) => x.on);
      const mainAds = (rep.tree.find((c: any) => c.id === main.id)?.adsets || []).flatMap((x: any) => x.ads).filter((a: any) => a.on).slice(0, 4);
      suggestions.push({
        k: "existing",
        title: `Стари клиенти в „${main.name}“ (с таван)`,
        text: `Хора, които са взели пратка през последните 180 дни, без купилите през последните 30. Таван ${Math.max(1, Math.round((main.budget || 0) * 0.1))} €/ден (10 % от кампанията), за да не изяжда бюджета на новите клиенти.`,
        spec: {
          kind: "adset",
          campaignId: main.id,
          name: "Стари клиенти · таван 10 %",
          country: main.geo[0] || "BG",
          shop: main.shop,
          link: mainAds[0]?.link || "",
          pageId: pageOf(mainAds.map((a: any) => a.id)),
          pixelId: main.pixel,
          adsets: [{ role: "existing", name: "Стари клиенти · таван 10 %", cap: Math.max(1, Math.round((main.budget || 0) * 0.1)), ageMin: mainSet?.age?.[0] || 18, ageMax: mainSet?.age?.[1] || 65, advantage: false, include: [dId], exclude: [] }],
          ads: mainAds.map((a: any) => ({ from: "ad", id: a.id })),
        },
      });
    }
  }

  // Account-wide.
  const accIssues: Issue[] = [];
  const onCamps = campaigns.filter((c) => c.on);
  if (accBand === "small" && onCamps.length > Math.max(1, new Set(onCamps.map((c) => `${c.geo.join(",")}|${c.shop}`)).size))
    accIssues.push({ k: "camps", sev: "warn", text: `${onCamps.length} активни кампании за едни и същи държава и магазин при около ${accW} поръчки седмично. По една кампания на държава × продукт.` });

  return {
    account: rep.account,
    goals: { targetCpa: g.targetCpa, maxCpa: g.maxCpa, dailyCap: g.dailyCap, minBudget: g.minBudget, maxBudget: g.maxBudget },
    profitOn: !!rep.profit?.on,
    budget: rep.totalBudget,
    conv: rep.totals.conv,
    spend: rep.totals.spend,
    cpa: rep.totals.cpa,
    cpaUsed: accCpa.cpa,
    cpaFrom: accCpa.from,
    w: accW,
    band: accBand,
    bandText: BAND_TEXT[accBand] || null,
    retargetOk,
    campaigns,
    issues: accIssues,
    suggestions,
    audiences: mine.flatMap(([px, v]) =>
      [["delivered", "Взели пратка – 180 дни"], ["returned", "Върнали пратка – 180 дни"]]
        .filter(([k]) => v?.[k]?.id)
        .map(([k, label]) => ({ id: String(v[k].id), name: label, kind: k, pixel: px })),
    ),
    conversions: mine.filter(([, v]) => v?.conv?.id).map(([px, v]) => ({ pixel: px, id: String(v.conv.id), name: v.conv.name, sent7: sent[px] || 0 })),
  };
}

// ---------- the regions of Bulgaria with many refused parcels ----------

/** Delivered / returned parcels in Bulgaria for 180 days by oblast (the postcode, else the town, → the oblast from
 *  the couriers' list). An oblast with ≥ 25 parcels and a refusal rate ≥ 8 points above the whole country gets a
 *  value rule: Meta bids 20 % less there (30 % when it is twice the country's rate). */
export async function refusalRegions() {
  const co = companyId();
  const [rows, shops] = await Promise.all([
    q<any>(
      `SELECT o.shop, o.city, o.zip, o.country, o.stage FROM orders o JOIN shops sh ON sh.id = o.shop
        WHERE sh.company_id = $1 AND o.stage IN ('delivered', 'returned') AND o.ordered_at >= now() - interval '180 days'`,
      [co],
    ),
    companyShops(),
  ]);
  const shopCc = new Map(shops.map((s) => [s.id, shopCountry(s) || "BG"]));
  const bg = rows.filter((r) => (countryCode(r.country) || shopCc.get(r.shop) || "BG") === "BG");
  if (bg.length < 50) return { total: bg.length, rate: null, regions: [], flagged: [], note: "Още са малко пратките в България (нужни са поне 50 за 180 дни)." };
  const places = await publicPlaces().catch(() => [] as string[][]);
  const byZip = new Map<string, string>();
  const byName = new Map<string, string>();
  for (const [name, code, region] of places) {
    if (!region) continue;
    if (!byZip.has(code)) byZip.set(code, region);
    const k = String(name).toUpperCase().replace(/^(ГР|С)\.\s*/, "").trim();
    if (!byName.has(k)) byName.set(k, region);
  }
  const regionOf = (r: any) => {
    const zip = String(r.zip || "").replace(/\D/g, "").slice(0, 4);
    if (zip.length === 4 && byZip.has(zip)) return byZip.get(zip)!;
    const k = String(r.city || "").toUpperCase().replace(/^(ГР|С)\.\s*/, "").trim();
    return byName.get(k) || "";
  };
  const per = new Map<string, { n: number; r: number }>();
  let n = 0;
  let ret = 0;
  for (const r of bg) {
    const reg = regionOf(r);
    n++;
    if (r.stage === "returned") ret++;
    if (!reg) continue;
    const p = per.get(reg) || (per.set(reg, { n: 0, r: 0 }), per.get(reg)!);
    p.n++;
    if (r.stage === "returned") p.r++;
  }
  const rate = ret / n;
  const regions = [...per.entries()]
    .map(([name, p]) => {
      const pr = p.r / p.n;
      const flag = p.n >= 25 && pr >= rate + 0.08;
      return { name, n: p.n, returned: p.r, rate: r1(pr * 100), flag, adjust: flag ? (pr >= rate * 2 ? -30 : -20) : 0 };
    })
    .sort((a, b) => b.rate - a.rate);
  return { total: n, rate: r1(rate * 100), regions, flagged: regions.filter((r) => r.flag), note: "" };
}
