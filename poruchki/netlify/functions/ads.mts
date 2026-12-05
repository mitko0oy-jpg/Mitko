// Рекламен мениджър: /api/ads/* – връзката с Meta, целите и режимите, отчетът, действията, предложенията,
// новите реклами и AI анализът. Четенето – собственик и служител; промените – само собственикът на фирмата.
import type { Config } from "@netlify/functions";
import { requireUser } from "../lib/auth.mts";
import { bad, body, handle, HttpError, json, notFound, str, sub } from "../lib/http.mts";
import { one } from "../lib/db.mts";
import { companyId } from "../lib/tenant.mts";
import { forgetToken, listAdAccounts, metaConf, metaToken, saveToken, uploadImage, whoAmI, MetaError } from "../lib/meta.mts";
import {
  accountReport,
  accountsList,
  actionLog,
  adsetDefaults,
  adsSettings,
  decideProposal,
  doAction,
  evaluateAccount,
  launchDraft,
  listDrafts,
  previewAd,
  saveAdsSettings,
  saveDraft,
  syncAccounts,
  syncMeta,
  undo,
  UTM_TAGS,
  DEFAULT_RULES,
} from "../lib/ads.mts";
import { analyzeAccount, notes, writeTexts } from "../lib/ads-ai.mts";
import { DEFAULT_GOALS, GOAL_LIMITS, VERDICTS } from "../lib/ads-engine.mts";
import { q } from "../lib/db.mts";
import { startJob } from "../lib/jobs.mts";
import { KieError, forgetKieKey, kieCredits, kieKey, noteKie, saveKieKey } from "../lib/kie.mts";
import { checkLibToken, saveLibToken } from "../lib/ads-market.mts";
import { capiCheck, capiSetup, capiView, findPixels, runCapi, saveCapiSettings } from "../lib/capi.mts";
import { attributeOrders } from "../lib/attribution.mts";
import {
  addIdea,
  againIdea,
  approveIdea,
  autoLight,
  autoOverview,
  editIdea,
  enqueuePlan,
  generateIdea,
  ownBanner,
  novaStart,
  novaView,
  rejectIdea,
  runAdsJob,
  runAutopilot,
  saveAutoSettings,
  scanNow,
  importMarketNow,
  useIdea,
} from "../lib/ads-auto.mts";
import { profitView, saveProfitSettings } from "../lib/profit.mts";
import { refusalRegions, structureView } from "../lib/structure.mts";
import { buildPlan, checkPlan, createPlan, deletePlan, editPlan, launchPlan, listPlans, planChoices } from "../lib/plans.mts";
import { approveTest, editTest, endTest, lpLight, lpOverview, pausePage, regenMedia, rejectTest, removeBase, requestPlan, resnapPage, runLanding, saveLpSettings } from "../lib/landing.mts";

const ACC = /^act_\d{3,30}$/;
const ID = /^\d{3,30}$/;
const account = (v: unknown) => {
  const a = str(v, 40);
  if (!ACC.test(a)) throw bad("account", "Избери рекламен профил.");
  return a;
};

async function overview() {
  const conf = await metaConf();
  const s = await adsSettings();
  const shops = await q<any>("SELECT id, label FROM shops WHERE company_id = $1 ORDER BY position, id", [companyId()]);
  return {
    connected: Boolean(conf?.sealed),
    me: conf?.me || null,
    addedAt: conf?.added_at || null,
    lastOk: conf?.last_ok || null,
    lastError: conf?.last_error || null,
    accounts: conf?.sealed ? await accountsList() : [],
    settings: { mode: s.mode, defaults: s.defaults, copyRules: s.copyRules, notify: s.notify, aiDaily: s.aiDaily },
    defaultRules: DEFAULT_RULES,
    baseGoals: DEFAULT_GOALS,
    limits: GOAL_LIMITS,
    verdicts: VERDICTS,
    shops,
    utm: UTM_TAGS,
  };
}

/** Таб „Печалба“: магазините и офертите на фирмата + профилът (рентабилна цена, целите, рекламите по печалба). */
async function profitTab(acc: string) {
  const rep: any = await accountReport(acc, 14);
  const flat = rep.tree.flatMap((c: any) => c.adsets.flatMap((x: any) => x.ads.map((a: any) => ({ ...a, adset: x.name, campaign: c.name }))));
  const ads = flat
    .filter((a: any) => a.spend > 0)
    .map((a: any) => ({ id: a.id, name: a.name, adset: a.adset, campaign: a.campaign, on: a.on, thumb: a.thumb, spend: a.spend, conv: a.conv, estimated: a.estimated, cpa: a.cpa, fate: a.fate, be: a.be, profit: a.profit, verdict: a.verdict }))
    .sort((a: any, b: any) => (a.profit ?? 0) - (b.profit ?? 0));
  const view = await profitView(rep.profit.keep);
  return {
    ...view,
    account: { id: rep.account.id, name: rep.account.name, from: rep.from, to: rep.to, profit: rep.profit, goals: rep.goals, manual: rep.manualGoals, totals: rep.totals, ads },
  };
}

/** The autopilot's slow work (a plan, the banners): the background function; without one (the local server, the
 * tests) – right here, for a while. */
async function kick(ctx: any) {
  if (await startJob("ads", ctx?.site?.url)) return { background: true };
  return { inline: await runAdsJob(Date.now() + 25_000, 300) };
}

export default handle(async (req, ctx) => {
  const u = await requireUser(req);
  const isAdmin = u.role === "admin";
  const parts = sub(req, "/api/ads/");
  const [what, idPart, verb] = parts;
  const sp = new URL(req.url).searchParams;
  const by = `user:${u.id}`;
  const owner = () => {
    if (!isAdmin) throw new HttpError(403, "forbidden", "Само собственикът на фирмата може да променя рекламите.");
  };

  if (req.method === "GET") {
    if (!what) return json(await overview());
    if (what === "report") {
      const days = Math.min(30, Math.max(1, Number(sp.get("days")) || 7));
      return json(await accountReport(account(sp.get("account")), days));
    }
    if (what === "log") return json({ log: await actionLog(account(sp.get("account"))) });
    if (what === "drafts") return json({ drafts: await listDrafts(account(sp.get("account"))) });
    if (what === "notes") return json({ notes: await notes(account(sp.get("account"))) });
    if (what === "preview") {
      const id = str(sp.get("id"), 30);
      if (!ID.test(id)) throw bad("id", "Невалидна реклама.");
      return json(await previewAd(account(sp.get("account")), id, str(sp.get("format"), 40)));
    }
    if (what === "auto") {
      const acc = account(sp.get("account"));
      return json(idPart === "light" ? await autoLight(acc) : await autoOverview(acc));
    }
    if (what === "lp") return json(idPart === "light" ? await lpLight() : await lpOverview(account(sp.get("account"))));
    if (what === "nova") return json(await novaView(account(sp.get("account"))));
    if (what === "profit") return json(await profitTab(account(sp.get("account"))));
    if (what === "capi") return json(await capiView());
    if (what === "structure") {
      if (idPart === "regions") return json(await refusalRegions());
      const acc = account(sp.get("account"));
      if (idPart === "choices") return json(await planChoices(acc));
      const [view, plans] = await Promise.all([structureView(acc), listPlans(acc)]);
      return json({ ...view, plans });
    }
    if (what === "adset") {
      const id = str(sp.get("id"), 30);
      if (!ID.test(id)) throw bad("adset", "Избери ад сет.");
      return json(await adsetDefaults(account(sp.get("account")), id));
    }
    throw notFound();
  }

  owner();
  // Upload: the picture is up to ~6 MB as text (also „⬆ Качи банер“ on an idea).
  const b: any = await body(req, what === "upload" || (what === "ideas" && verb === "banner") ? 7_000_000 : 200_000);

  switch (what) {
    case "capi": {
      // Сигнал към Meta: the switches and pixels; find the pixels on the shops' pages; send what is waiting now.
      if (idPart === "settings") {
        try {
          await saveCapiSettings(b);
        } catch (e: any) {
          if (e?.status === 400) throw bad("capi", e.message);
          throw e;
        }
        return json(await capiView());
      }
      if (idPart === "find") {
        await findPixels(true);
        return json(await capiView());
      }
      if (idPart === "run") {
        // The newest orders tied to their order form first – so they carry the keys of the click.
        await attributeOrders(Date.now() + 6_000).catch(() => null);
        const sent = await runCapi(Date.now() + 20_000);
        return json({ ...(await capiView()), sent });
      }
      if (idPart === "setup") {
        try {
          const r = await capiSetup(str(b.pixel, 30), account(b.account));
          return json({ ...(await capiView()), done: r });
        } catch (e: any) {
          if (e?.status === 400) throw bad("capi", e.message);
          throw e;
        }
      }
      if (idPart === "check") {
        await capiCheck(true);
        return json(await capiView());
      }
      throw notFound();
    }
    case "profit": {
      if (idPart !== "settings") throw notFound();
      return json({ settings: await saveProfitSettings(b) });
    }
    case "connect": {
      const token = str(b.token, 1000).replace(/\s+/g, "");
      if (token.length < 50) throw bad("token", "Това не прилича на токен от Meta – копирай го целия.");
      let me;
      let accounts;
      try {
        me = await whoAmI(token);
        accounts = await listAdAccounts(token);
      } catch (e: any) {
        throw bad("token", e instanceof MetaError ? e.message : "Meta не прие токена.");
      }
      await saveToken(token, { id: String(me.id), name: String(me.name || "") });
      await syncAccounts(token);
      // Fill in the numbers in the background (35 days), so the page is not empty for long.
      startJob("sync", ctx?.site?.url).catch(() => false);
      return json({ ok: true, me, accounts: accounts.length, overview: await overview() });
    }
    case "disconnect":
      await forgetToken();
      return json({ ok: true });
    case "settings": {
      const before = await adsSettings();
      const s = await saveAdsSettings(b);
      // Newly managed profiles: their numbers come with the background sync, started now.
      if (Object.entries(s.accounts).some(([id, a]) => a.managed && !before.accounts[id]?.managed)) startJob("sync", ctx?.site?.url).catch(() => false);
      return json(await overview());
    }
    case "sync": {
      if (!(await metaToken())) throw bad("not_connected", "Първо свържи OrderDesk с Meta.");
      const only = b.account ? account(b.account) : "*";
      const r = await syncMeta(Date.now() + 18000, only, true);
      // A profile that has never had its 35 days: they come with the background sync, started now.
      if (Object.values(r).some((x: any) => x && x.never)) startJob("sync", ctx?.site?.url).catch(() => false);
      return json(r);
    }
    case "do": {
      const kind = str(b.kind, 20);
      if (!["pause", "activate", "budget", "copy", "rename", "replace", "swap"].includes(kind)) throw bad("kind", "Непознато действие.");
      const id = str(b.id, 30);
      if (!ID.test(id)) throw bad("id", "Невалиден обект.");
      return json(
        await doAction(
          { account: account(b.account), kind, level: str(b.level, 10), id, to: b.to != null ? Number(b.to) : undefined, newName: str(b.name, 400), hash: str(b.hash, 100), imageUrl: str(b.image_url, 1000), mode: str(b.mode, 10), draftId: Number(b.draftId) || undefined, reason: str(b.reason, 300) || "ръчно" },
          by,
        ),
      );
    }
    case "run":
      return json(await evaluateAccount(account(b.account), { force: true, by }));
    case "proposals": {
      if (idPart === "all") {
        const acc = account(b.account);
        const open = await q<any>("SELECT id FROM ads_actions WHERE company_id = $1 AND account_id = $2 AND status = 'proposed' ORDER BY created_at", [companyId(), acc]);
        const out = [];
        for (const p of open) out.push(await decideProposal(Number(p.id), b.approve !== false, by).catch((e) => ({ id: p.id, error: e.message })));
        return json({ results: out });
      }
      const id = Number(idPart);
      if (!Number.isSafeInteger(id) || !["approve", "reject"].includes(verb)) throw notFound();
      return json(await decideProposal(id, verb === "approve", by));
    }
    case "structure": {
      // Структура: изключи аудитория (върналите пратка) от ад сет – в Дневника, с „Върни“.
      if (idPart !== "exclude") throw notFound();
      const id = str(b.adset, 30);
      const aud = str(b.audience, 30);
      if (!ID.test(id) || !ID.test(aud)) throw bad("adset", "Избери ад сет и аудитория.");
      return json(await doAction({ account: account(b.account), kind: "exclude", level: "adset", id, audience: aud, reason: str(b.reason, 300) || "Структура: без върналите пратка" }, by));
    }
    case "plans": {
      // Структура: нова кампания / ад сет – проверка, направа на пауза, пускане след одобрение, триене.
      if (!idPart) return json(await createPlan(account(b.account), b.spec || {}, by));
      const id = Number(idPart);
      if (!Number.isSafeInteger(id)) throw notFound();
      if (verb === "check") return json(await checkPlan(id));
      if (verb === "edit") return json(await editPlan(id, b.spec || {}));
      if (verb === "build") return json(await buildPlan(id, by));
      if (verb === "launch") return json(await launchPlan(id, by));
      if (verb === "delete") return json(await deletePlan(id));
      throw notFound();
    }
    case "undo": {
      const id = Number(idPart);
      if (!Number.isSafeInteger(id)) throw notFound();
      return json(await undo(id, by));
    }
    case "upload": {
      const token = await metaToken();
      if (!token) throw bad("not_connected", "Първо свържи OrderDesk с Meta.");
      const acc = account(b.account);
      const data = String(b.data || "").replace(/^data:image\/[a-z+]+;base64,/i, "");
      if (data.length < 100 || !/^[A-Za-z0-9+/=]+$/.test(data)) throw bad("image", "Невалидна снимка.");
      try {
        return json(await uploadImage(token, acc, data, str(b.name, 100) || "banner.jpg"));
      } catch (e: any) {
        throw new HttpError(502, "meta", e.message);
      }
    }
    case "texts": {
      const adset = str(b.adset, 30);
      return json(await writeTexts(account(b.account), ID.test(adset) ? adset : "", { brief: str(b.brief, 2000), link: str(b.link, 500), n: Number(b.n) || 3 }));
    }
    case "drafts": {
      if (!idPart) {
        const d = await saveDraft(b);
        // A banner made with AI in „Нова реклама“: it leaves the page's list and its idea follows the ad.
        if (b.idea_id) await useIdea(Number(b.idea_id), d);
        return json(d);
      }
      const id = Number(idPart);
      if (!Number.isSafeInteger(id)) throw notFound();
      if (verb === "launch") return json(await launchDraft(id, b.status === "PAUSED" ? "PAUSED" : "ACTIVE", by));
      if (verb === "delete") {
        const r = await one<any>("DELETE FROM ads_drafts WHERE id = $1 AND company_id = $2 AND status <> 'launched' RETURNING id", [id, companyId()]);
        if (!r) throw notFound("Няма такава чернова.");
        await q("UPDATE ads_ideas SET status = 'rejected', draft_id = NULL, updated_at = now() WHERE company_id = $1 AND draft_id = $2 AND status <> 'launched'", [companyId(), id]);
        return json({ ok: true });
      }
      throw notFound();
    }
    case "analyze":
      return json(await analyzeAccount(account(b.account)));
    // Нова реклама → „✨ Банери с AI“ (lib/ads-auto.mts novaStart): the plan and the banners go in the background.
    case "nova": {
      const adset = str(b.adset, 30);
      if (!ID.test(adset)) throw bad("adset", "Избери ад сет.");
      const job = await novaStart(account(b.account), { adset, n: Number(b.n) || 4, brief: str(b.brief, 2000), link: str(b.link, 500), format: str(b.format, 5) }, by);
      return json({ job, run: await kick(ctx) });
    }
    case "auto":
      switch (idPart) {
        case "settings":
          return json({ settings: await saveAutoSettings(b) });
        case "kie": {
          const key = str(b.key, 300).replace(/\s+/g, "");
          if (key.length < 16) throw bad("key", "Това не прилича на ключ от kie.ai – копирай го целия (kie.ai → API Key).");
          let credits: number;
          try {
            credits = await kieCredits(key);
          } catch (e: any) {
            throw bad("key", e instanceof KieError ? e.message : "kie.ai не прие ключа.");
          }
          await saveKieKey(key, credits);
          return json({ ok: true, credits });
        }
        case "kie-off":
          await forgetKieKey();
          return json({ ok: true });
        case "kie-credits": {
          const key = await kieKey();
          if (!key) throw bad("no_kie", "Свържи kie.ai.");
          try {
            const credits = await kieCredits(key);
            await noteKie({ error: null, credits });
            return json({ credits });
          } catch (e: any) {
            await noteKie({ error: e.message });
            throw new HttpError(502, "kie", e.message);
          }
        }
        case "lib": {
          const token = str(b.token, 1000).replace(/\s+/g, "");
          if (token.length < 50) throw bad("token", "Това не прилича на токен от Meta – копирай го целия.");
          await checkLibToken(token);
          await saveLibToken(token);
          return json({ ok: true });
        }
        case "lib-off":
          await saveLibToken(null);
          return json({ ok: true });
        case "plan": {
          const acc = account(b.account);
          const adset = str(b.adset, 30);
          const job = await enqueuePlan(acc, { n: Number(b.n) || 4, adsetId: ID.test(adset) ? adset : undefined, brief: str(b.brief, 2000) || undefined, auto: b.auto === true }, by);
          return json({ job, run: await kick(ctx) });
        }
        case "scan":
          return json(await scanNow(account(b.account), Date.now() + 20_000));
        case "market-import": {
          const ads = Array.isArray(b.ads) ? b.ads : [];
          const remove = Array.isArray(b.remove) ? b.remove : [];
          const removePages = Array.isArray(b.remove_pages) ? b.remove_pages : [];
          if (!ads.length && !remove.length && !removePages.length) throw bad("ads", "Няма реклами за внасяне.");
          return json(await importMarketNow(account(b.account), ads, remove, removePages));
        }
        case "run": {
          const acc = account(b.account);
          const r = await runAutopilot(Date.now() + 20_000, { force: true, only: acc });
          return json({ ...r, run: (r as any).job ? { background: true } : await kick(ctx) });
        }
        case "kick":
          return json(await kick(ctx));
        default:
          throw notFound();
      }
    // Лендинги (lib/landing.mts): /api/ads/lp/{settings, analyze, tests/:id/<verb>, pages/:id/<verb>}
    case "lp": {
      if (idPart === "settings") return json({ settings: await saveLpSettings(b) });
      // „↻ Провери сега“: the same as the sync's step (numbers, decided tests, finished pictures, a new test).
      if (idPart === "run") {
        const r: any = await runLanding(Date.now() + 22_000, { force: true });
        return json({ ...r, run: r.job ? await kick(ctx) : null });
      }
      if (idPart === "analyze") {
        const r = await requestPlan({ account: account(b.account), shop: str(b.shop, 60), path: str(b.path, 300), url: str(b.url, 600), note: str(b.note, 1000), by });
        return json({ ...r, run: (r as any).job ? await kick(ctx) : null });
      }
      const [, , id, act] = parts;
      const n = Number(id);
      if (!Number.isSafeInteger(n)) throw notFound();
      if (idPart === "tests") {
        if (act === "approve") return json(await approveTest(n));
        if (act === "reject") return json(await rejectTest(n));
        if (act === "stop") return json(await endTest(n, false, by));
        if (act === "win") return json(await endTest(n, true, by));
        if (act === "edit") return json(await editTest(n, b));
        if (act === "regen") return json({ test: await regenMedia(n, Number(b.i), str(b.fix, 500)), run: await kick(ctx) });
      }
      if (idPart === "pages") {
        if (act === "pause") return json(await pausePage(n, b.paused !== false));
        if (act === "base-remove") return json(await removeBase(n, Number(b.i)));
        if (act === "resnap") return json(await resnapPage(n));
      }
      throw notFound();
    }
    case "ideas": {
      if (!idPart) return json(await addIdea(account(b.account), b, by));
      const id = Number(idPart);
      if (!Number.isSafeInteger(id)) throw notFound();
      if (verb === "generate") {
        const r = await generateIdea(id, { by, fix: str(b.fix, 1200) || undefined });
        return json({ idea: r, run: await kick(ctx) });
      }
      if (verb === "again") return json({ idea: await againIdea(id, b, by), run: await kick(ctx) });
      if (verb === "banner") {
        const data = String(b.data || "").replace(/^data:image\/[a-z+]+;base64,/i, "");
        if (data.length < 100 || !/^[A-Za-z0-9+/=]+$/.test(data)) throw bad("image", "Невалидна снимка.");
        return json({ idea: await ownBanner(id, data, by) });
      }
      if (verb === "approve") return json(await approveIdea(id, b.launch === true, by));
      if (verb === "reject") return json(await rejectIdea(id));
      if (verb === "edit") return json(await editIdea(id, b));
      throw notFound();
    }
    default:
      throw notFound();
  }
});

export const config: Config = { path: ["/api/ads", "/api/ads/*"] };
