import { planFor } from "./plans.mts";
// Pulling orders from the shops.
// Every run: the last 3 days of every shop. Then, with the time left, a deeper pass:
// the daily re-read of the last 60 days (statuses change on older orders) or the history import.
// Webhooks (order_created / order_updated) bring changes in between runs.
import { runShopPush } from "./shop-push.mts";
import { allSites, listOrders, PAGE, type Site } from "./cb.mts";
import { q, logJob } from "./db.mts";
import { companyId, withCompany, ENV_COMPANY } from "./tenant.mts";
import { getRates, refreshRates, type Rates } from "./fx.mts";
import { pullMiddleware } from "./mw.mts";
import { syncAllProducts } from "./products.mts";
import { purgeLeads } from "./leads.mts";
import { purgeCallTexts } from "./calls.mts";
import { purgeVisits } from "./visits.mts";
import { runCartReminders } from "./reminders.mts";
import { runConfirmLinks } from "./confirm-link.mts";
import { runCustomerMails } from "./customer-mails.mts";
import { runOfficeReminders, runReorderReminders, runShippedSms } from "./auto-sms.mts";
import { attributeOrders, rollupVisits } from "./attribution.mts";
import { runClarity } from "./clarity.mts";
import { checkDuplicates } from "./duplicates.mts";
import { applyBlocked } from "./blocked.mts";
import { runRecovery } from "./recovery.mts";
import { syncAbandoned } from "./abandoned.mts";
import { runMonthlyMail } from "./accmail.mts";
import { runNekChecks } from "./nekorekten.mts";
import { upsertOrders } from "./orders.mts";
import { runAds } from "./ads.mts";
import { dailyPriorities } from "./priority-trial.mts";
import { refreshPickupDeadlines } from "./pickup-watch.mts";
import { refreshManagerInboxes } from "./manager-inbox.mts";
import { runDailyAi } from "./ads-ai.mts";
import { runAutopilot } from "./ads-auto.mts";
import { runLanding } from "./landing.mts";
import { capiCheck, runCapi } from "./capi.mts";
import { runLabTests } from "./lab-test.mts";
import { ensureShops, shopError, type Shop } from "./shops.mts";

const DAY = 86400;
const WINDOW = 7 * DAY;

type Counts = { pages: number; inserted: number; updated: number };

/** Reads orders created in [from, to] page by page. Returns how far it got. */
async function pullRange(shop: Shop, site: Site, from: number, to: number, skip: number, deadline: number, rates: Rates, c: Counts) {
  for (;;) {
    if (Date.now() > deadline) return { done: false, skip };
    const page = await listOrders(site, from, to, skip);
    c.pages++;
    const r = await upsertOrders(shop, page.items, rates);
    c.inserted += r.inserted;
    c.updated += r.updated;
    skip += PAGE;
    if (!page.items.length || skip >= page.totalCount) return { done: true, skip };
  }
}

/** One step of a long pass, newest week first, so the dashboard fills from today backwards. */
async function deepStep(shop: Shop, site: Site, deadline: number, rates: Rates, c: Counts) {
  let b = shop.backfill;
  while (b && Date.now() < deadline) {
    const wFrom = Math.max(b.from, b.to - WINDOW + 1);
    const r = await pullRange(shop, site, wFrom, b.to, b.skip, deadline, rates, c);
    if (!r.done) {
      b = { ...b, skip: r.skip };
      break;
    }
    b = wFrom <= b.from ? null : { ...b, to: wFrom - 1, skip: 0 };
  }
  if (b) await q("UPDATE shops SET backfill = $2 WHERE id = $1", [shop.id, JSON.stringify(b)]);
  else await q("UPDATE shops SET backfill = NULL, full_sync_at = now() WHERE id = $1", [shop.id]);
  shop.backfill = b;
}

export async function runSync(opts: { deadline: number; job?: string; onlyShop?: string }) {
  const { deadline } = opts;
  const shops = (await ensureShops()).filter((s) => s.active && (!opts.onlyShop || s.id === opts.onlyShop));
  const sites = new Map((await allSites()).map((s) => [s.id, s]));
  const rates = (await refreshRates()) || (await getRates());
  const now = Math.floor(Date.now() / 1000);
  const c: Counts = { pages: 0, inserted: 0, updated: 0 };
  const errors: Record<string, string> = {};

  // 1) Recent orders of every shop.
  for (const shop of shops) {
    const site = sites.get(shop.id);
    if (!site) {
      errors[shop.id] = "няма API ключ";
      await shopError(shop.id, "Липсва API ключ за този магазин.");
      continue;
    }
    try {
      const r = await pullRange(shop, site, now - 3 * DAY, now + 60, 0, deadline, rates, c);
      if (r.done) await q("UPDATE shops SET synced_at = now(), last_error = NULL, error_at = NULL WHERE id = $1", [shop.id]);
    } catch (e: any) {
      errors[shop.id] = e.message;
      await shopError(shop.id, e.message);
    }
  }

  // 2) Deeper pass with the time left: running history imports first, then the daily 60-day re-read.
  const order = [...shops].sort((a, b) => Number(!!b.backfill) - Number(!!a.backfill) || String(a.full_sync_at || "").localeCompare(String(b.full_sync_at || "")));
  for (const shop of order) {
    if (Date.now() > deadline - 3000) break;
    const site = sites.get(shop.id);
    if (!site || errors[shop.id]) continue;
    const stale = !shop.full_sync_at || Date.now() - Date.parse(shop.full_sync_at) > 20 * 3600 * 1000;
    if (!shop.backfill && stale) shop.backfill = { from: now - 60 * DAY, to: now, skip: 0 };
    if (!shop.backfill) continue;
    try {
      await deepStep(shop, site, deadline - 2000, rates, c);
    } catch (e: any) {
      errors[shop.id] = e.message;
      await shopError(shop.id, e.message);
    }
  }

  // 2a) Blocked customers: their open orders are refused and archived, their carts hidden (before the abandoned rows and reminders).
  const blocked: Record<number, unknown> = {};
  for (const company of new Set(shops.map((s) => Number(s.company_id)))) blocked[company] = await applyBlocked(company).catch((e) => ({ error: e.message }));

  // 2b) Duplicate orders: anything not looked at yet (the webhook and the import above already check their shop).
  const duplicates = await checkDuplicates().catch((e) => ({ error: e.message }));

  // 2c) OrderDesk → the shops' orders (status, waybill, paid): what is waiting, with a slice of the time of its own.
  const shopPush: Record<number, unknown> = {};
  for (const company of [...new Set(shops.map((s) => Number(s.company_id)))]) {
    if (Date.now() > deadline - 2500) break;
    shopPush[company] = await withCompany(company, () => runShopPush(Math.min(deadline - 2000, Date.now() + 2500))).catch((e) => ({ error: e.message }));
  }

  // 3) Products of the shops, once a day (to add to orders).
  let products: Record<string, unknown> = {};
  if (!opts.onlyShop && Date.now() < deadline - 5000) products = await syncAllProducts(deadline - 3000).catch((e) => ({ error: e.message }));

  // Unfinished orders are kept 30 days.
  await purgeLeads().catch((e) => console.error("purge leads", e.message));
  await purgeVisits().catch((e) => console.error("purge visits", e.message));
  // Кол център: transcripts and summaries go after 90 days (the numbers stay).
  await purgeCallTexts().catch((e) => console.error("purge calls", e.message));

  const companies = [...new Set(shops.map((s) => Number(s.company_id)))];

  // 4) Middleware (company 1's), while it still makes the waybills.
  const mw =
    companies.includes(ENV_COMPANY) && Date.now() < deadline - 2000 ? await withCompany(ENV_COMPANY, () => pullMiddleware(deadline - 1000)) : { enabled: true, skipped: true };

  // 5) nekorekten.com for the new Bulgarian phones (a few per run), with each company's own key.
  const nekorekten: Record<number, unknown> = {};
  for (const company of companies) {
    if (Date.now() > deadline - 2000) break;
    nekorekten[company] = await withCompany(company, () => runNekChecks(deadline - 1000)).catch((e) => ({ error: e.message }));
  }

  const levels=new Map(await Promise.all(companies.map(async company=>[company,(await planFor(company)).level] as const)));
  if (!opts.onlyShop && opts.job==="sync") {
    for (const company of companies) if (levels.get(company)===4 && deadline>Date.now()+15000)
      await withCompany(company,()=>refreshPickupDeadlines(Math.min(deadline-3000, Date.now()+30000))).catch(()=>{});
  }
  // 6) Abandoned carts into the orders list, then reminders to unfinished orders (each company that switched them on).
  const reminders: Record<number, unknown> = {};
  const abandoned: Record<number, unknown> = {};
  const confirmLinks: Record<number, unknown> = {};
  const customerMails: Record<number, unknown> = {};
  const office: Record<number, unknown> = {}; // 6b) automatic SMS: parcel at the office, parcel on its way, time for a new order
  const sources: Record<number, unknown> = {}; // 6c) where the new orders came from, and the visits of the day by page
  for (const company of companies) {
    if (Date.now() > deadline - 1500) break;
    if((levels.get(company) ?? 1)<2) continue;
    abandoned[company] = await withCompany(company, () => syncAbandoned()).catch((e) => ({ error: e.message }));
    if(Date.now()<deadline-5000)await withCompany(company,()=>runRecovery(deadline-2500)).catch(()=>{});
    if(levels.get(company)===4) sources[company] = await withCompany(company, async () => ({
      orders: await attributeOrders(deadline - 1200).catch((e) => ({ error: e.message })),
      // Сигнал към Meta: the confirmed, delivered and returned orders to the shops' pixels (Conversions API).
      capi: Date.now() < deadline - 3000 ? await runCapi(deadline - 1500).catch((e) => ({ error: e.message })) : { skipped: "time" },
      capiCheck: Date.now() < deadline - 2500 ? await capiCheck(false).catch((e) => ({ error: e.message })) : { skipped: "time" },
      pages: await rollupVisits().catch((e) => ({ error: e.message })),
      // Microsoft Clarity: once a day per connected shop (Път на клиента).
      clarity: Date.now() < deadline - 2500 ? await runClarity(deadline - 2000).catch((e) => ({ error: e.message })) : { skipped: "time" },
    }));
    reminders[company] = await withCompany(company, () => runCartReminders(deadline - 1000)).catch((e) => ({ error: e.message }));
    // „Потвърждение с линк“: the links to the new orders, the reminders and the automatic refusals.
    if (Date.now() < deadline - 2000) confirmLinks[company] = await withCompany(company, () => runConfirmLinks(deadline - 1200)).catch((e) => ({ error: e.message }));
    // „Имейли до клиента“: „Поръчката е изпратена“ and the invitations to leave a review.
    if (Date.now() < deadline - 2000) customerMails[company] = await withCompany(company, () => runCustomerMails(deadline - 1200)).catch((e) => ({ error: e.message }));
    if (Date.now() > deadline - 1200) continue;
    office[company] = await withCompany(company, async () => ({
      office: await runOfficeReminders(deadline - 800).catch((e) => ({ error: e.message })),
      shipped: Date.now() < deadline - 1000 ? await runShippedSms(deadline - 800).catch((e) => ({ error: e.message })) : { skipped: "time" },
      reorder: Date.now() < deadline - 1000 ? await runReorderReminders(deadline - 800).catch((e) => ({ error: e.message })) : { skipped: "time" },
    }));
  }

  // 7) The monthly letter to the accountant (sales by country and shop + the NAP audit files) – on the chosen day.
  const accountant: Record<number, unknown> = {};
  for (const company of companies) {
    if (Date.now() > deadline - 1000) break;
    if((levels.get(company) ?? 1)<3) continue;
    accountant[company] = await withCompany(company, () => runMonthlyMail()).catch((e) => ({ error: e.message }));
  }

  // 8) Рекламен мениджър: fresh numbers from Meta, then the semi-automatic / automatic accounts whose time has come,
  //    the morning AI analysis, the autopilot (new creatives) and the landing pages (Лендинги).
  const ads: Record<number, unknown> = {};
  for (const company of opts.onlyShop || opts.job === "sync-manual" ? [] : companies) {
    if (Date.now() > deadline - 4000) break;
    if((levels.get(company) ?? 1)<4) continue;
    ads[company] = await withCompany(company, async () => ({
      run: await runAds(deadline - 2000).catch((e) => ({ error: e.message })),
      ai: Date.now() < deadline - 20000 ? await runDailyAi(deadline - 2000).catch((e) => ({ error: e.message })) : { skipped: "time" },
      // The autopilot: finished banners → Meta, new banners where the ad sets need them, a new plan when the ideas run out.
      autopilot: Date.now() < deadline - 8000 ? await runAutopilot(deadline - 2000).catch((e) => ({ error: e.message })) : { skipped: "time" },
      // Лендинги: the A/B numbers, the decided tests, the finished pictures/clips and a new test for a weak landing.
      landing: Date.now() < deadline - 6000 ? await runLanding(deadline - 2000).catch((e) => ({ error: e.message })) : { skipped: "time" },
      // Лаборатория: the live tests – the spend from Meta, the pre-orders, the early stop and the verdict.
      lab: Date.now() < deadline - 2500 ? await runLabTests(deadline - 1500).catch((e) => ({ error: e.message })) : { skipped: "time" },
    }));
  }

  // Warm the dashboard only after the regular jobs for every company.
  for (const id of Object.keys(ads)) {
    if (Date.now() + 6000 >= deadline) break;
    await withCompany(Number(id), () => refreshManagerInboxes(deadline - 2000)).catch(() => {});
  }

  // Private comparison only, after normal work. No new scheduled function or external calls.
  if (!opts.onlyShop && opts.job==="sync" && companies.includes(ENV_COMPANY) && deadline>Date.now()+8000) {
    await withCompany(ENV_COMPANY,()=>dailyPriorities()).catch(()=>console.warn("Pickup comparison skipped"));
  }

  const info = { ...c, shops: shops.length, errors, blocked, duplicates, mw, products, nekorekten, abandoned, sources, reminders, confirmLinks, customerMails, office, shopPush, accountant, ads };
  await logJob(opts.job || "sync", Object.keys(errors).length === 0 && !(mw as any).error, info);
  return info;
}

/** Starts (or restarts) the import of older orders for the given months. */
export async function startHistory(months: number) {
  const now = Math.floor(Date.now() / 1000);
  const from = now - Math.max(1, Math.min(36, months)) * 30 * DAY;
  await q("UPDATE shops SET backfill = $1 WHERE active AND company_id = $2", [JSON.stringify({ from, to: now, skip: 0 }), companyId()]);
}
