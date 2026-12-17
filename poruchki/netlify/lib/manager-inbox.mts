// One compact, company-scoped read model. Only the existing ad manager can create
// proposals, contact Meta or execute a decision. A cold read uses the local DB.
import { createHash } from "node:crypto";
import { accountReport, accountsList, getState, sofiaDay } from "./ads.mts";
import { reviewTime } from "./ad-diagnostics.mts";
import { adTrends } from "./ad-trends.mts";
import { staleAds } from "./creative-strategy.mts";
import { one, q, setSetting } from "./db.mts";
import { HttpError, notFound } from "./http.mts";
import { outdated } from "./reliable-read.mts";
import { buildReview } from "./strategy-review.mts";
import { cKey, companyId } from "./tenant.mts";

type Account = Awaited<ReturnType<typeof accountsList>>[number];
type Report = Awaited<ReturnType<typeof accountReport>>;
const cacheKey = (id: string) => cKey("manager-inbox-v2:" + id);
const maxAge = 30 * 60_000;

function summarize(rep: Report, managed: boolean, trends: Awaited<ReturnType<typeof adTrends>> | null) {
  const { mode, from, to, days, cycle, finance, metaError, totalBudget } = rep;
  const { targetCpa, maxCpa, dailyCap, checkEveryHours } = rep.goals;
  const { spend, purchases, orders } = rep.totals;
  const stale = rep.stale || staleAds(rep);
  const { items, counts, budget } = buildReview({ ...rep, stale }, trends);
  const issues = [];
  const seen = new Set<string>();
  for (const { code, id, name, why, action } of items) {
    if (stale || seen.has(code) || ["wait", "stable", "protected", "learning"].includes(code)) continue;
    seen.add(code);
    issues.push({ code, id, name, why, action, count: counts[code] });
  }
  const current = new Map(rep.actions.map(a => [a.key, a]));
  // The key alone is insufficient: never offer an old budget under a new amount.
  const proposals = [];
  if (managed && mode === "semi" && !stale) for (const p of rep.proposals) {
    const a = current.get(p.key);
    if (!a || a.kind === "need_creatives" || a.kind !== p.kind || a.id !== p.object_id || a.level !== p.level) continue;
    if (a.kind === "budget" && (Number(p.before?.eur) !== a.from || Number(p.after?.eur) !== a.to)) continue;
    proposals.push({
      id: String(p.id), key: a.key, kind: a.kind, object_id: a.id, object_name: a.name, level: a.level,
      reason: a.reason, before: { eur: a.from ?? null }, after: { eur: a.to ?? null },
    });
  }
  const actions = stale ? [] : rep.actions
    .filter(a => mode !== "semi" || a.kind === "need_creatives")
    .map(({ id, key, kind, name, level, from, to, reason, draftId }) =>
      ({ id, key, kind, name, level, from, to, reason, draftId }));
  return {
    account: rep.account.id, mode, managed, from, to, days, cycle,
    syncedAt: rep.account.synced_at ? new Date(rep.account.synced_at).toISOString() : null,
    analyzedAt: new Date().toISOString(), stale, metaError, shopsPending: rep.shopsPending.length,
    partial: !!(stale || !finance || finance.partial || rep.profit?.incompleteOrders),
    goals: { targetCpa, maxCpa, dailyCap, checkEveryHours },
    totals: {
      spend, purchases, orders, exact: finance?.orders ?? null, delivered: finance?.taken ?? null,
      returned: finance?.returned ?? null, active: items.length, totalBudget,
    },
    proposals, actions, blocked: rep.blocked.length, counts, issues,
    ...(!stale && { held: rep.blocked.slice(0, 10).map(({ name, reason, kind }) => ({ name, reason, kind })) }),
    budget: { reason: budget.reason, eligible: budget.eligible },
  };
}

type Snapshot = { version: string; summary: ReturnType<typeof summarize> };

// Keep the fast path independent of order history, individual ads' statistics
// and creative payloads. PostgreSQL xmin changes even on in-place edits such
// as an updated amount, a paused ad, a changed draft or a manual protection.
async function sources(account: string) {
  const [accounts, shops, pending, row] = await Promise.all([
    accountsList(),
    q("SELECT id, synced_at, last_error FROM shops WHERE company_id=$1 AND active ORDER BY id", [companyId()]),
    q(`SELECT account_id, count(*)::int AS n, md5(string_agg(id || ':' || xmin::text, ',' ORDER BY id)) AS revision
       FROM ads_actions WHERE company_id=$1 AND status='proposed' GROUP BY account_id`, [companyId()]),
    one<{ cache: Snapshot | null; objects: string; drafts: string; rules: string }>(`
      SELECT (SELECT value FROM settings WHERE key=$3) AS cache,
        (SELECT md5(string_agg(id || ':' || xmin::text, ',' ORDER BY id)) FROM meta_objects
          WHERE company_id=$1 AND account_id=$2) AS objects,
        (SELECT md5(string_agg(id || ':' || xmin::text, ',' ORDER BY id)) FROM ads_drafts
          WHERE company_id=$1 AND account_id=$2 AND status='ready') AS drafts,
        (SELECT md5(string_agg(key || ':' || xmin::text, ',' ORDER BY key)) FROM settings
          WHERE key=ANY($4::text[])) AS rules`,
      [companyId(), account, cacheKey(account), [cKey("creative-memory:" + account), cKey("profit"), cKey("acc"), "fx"]]),
  ]);
  const selected = accounts.find(a => a.id === account);
  if (!selected) throw notFound("Няма такъв рекламен профил.");
  const byId = new Map(pending.map(p => [p.account_id, p]));
  const managed = accounts.filter(a => a.managed);
  const otherAccounts = managed.filter(a => a.id !== account).map(a => a.id);
  const pendingByAccount = Object.fromEntries(managed.filter(a => a.mode === "semi")
    .map(a => [a.id, byId.get(a.id)?.n ?? 0]));
  const version = createHash("sha256").update(JSON.stringify([
    companyId(), selected, sofiaDay(), staleAds({ account: selected }),
    shops.map(s => [s.id, s.synced_at, outdated(s)]),
    byId.get(account)?.revision, row?.objects, row?.drafts, row?.rules,
  ])).digest("hex");
  return { selected, pendingByAccount, otherAccounts, version, cache: row?.cache };
}

async function analyze(a: Account) {
  const now = new Date();
  const [rep, trends] = await Promise.all([
    accountReport(a.id, a.goals.lookbackDays, now),
    adTrends(a.id, now.getTime()).catch(() => null),
  ]);
  return summarize(rep, a.managed, trends);
}

async function readSummary(account: string, refresh = false) {
  const { selected, pendingByAccount, otherAccounts, version, cache } = await sources(account);
  if (!refresh && cache?.version === version && cache.summary?.account === account &&
      Date.now() - Date.parse(cache.summary.analyzedAt) < maxAge) {
    return { selected, pendingByAccount, otherAccounts, summary: cache.summary, cached: true };
  }
  const summary = await analyze(selected);
  // A decision or sync may have landed during the analysis. Do not publish a
  // mixed snapshot or overwrite an up-to-date cache with an obsolete one.
  const latest = await sources(account);
  if (version !== latest.version) throw new HttpError(409, "changed", "Данните се обновиха. Зареди таблото отново.");
  await setSetting(cacheKey(account), { version, summary }).catch(() => {});
  return { selected, pendingByAccount: latest.pendingByAccount, otherAccounts: latest.otherAccounts, summary, cached: false };
}

async function ideaCounts(account: string, otherAccounts: string[]) {
  // Match Автопилот's look/queue filters *after* taking the 80 visible ideas
  // per profile. A ready banner can still be waiting for its draft's approval.
  const rows = await q<{ id: string; ready: number; review: number }>(`
    SELECT a.id,
      count(*) FILTER (WHERE i.status='ready' AND d.status IS DISTINCT FROM 'draft')::int AS ready,
      count(*) FILTER (WHERE i.status='review' OR (i.status='ready' AND d.status='draft'))::int AS review
    FROM unnest($2::text[]) a(id)
    LEFT JOIN LATERAL (
      SELECT status, draft_id FROM ads_ideas WHERE company_id=$1 AND account_id=a.id
        AND (status NOT IN ('rejected','failed') OR updated_at > now() - interval '7 days')
        AND (NOT nova OR draft_id IS NOT NULL) ORDER BY created_at DESC LIMIT 80
    ) i ON true
    LEFT JOIN ads_drafts d ON d.company_id=$1 AND d.id=i.draft_id
    GROUP BY a.id`, [companyId(), [account, ...otherAccounts]]);
  const { ready, review } = rows.find(row => row.id === account)!;
  const reviewByAccount = Object.fromEntries(rows.filter(row => row.id !== account).map(row => [row.id, row.review]));
  return { ideas: { ready, review }, reviewByAccount };
}

export async function managerInbox(account: string, refresh = false) {
  const { selected, summary, cached, pendingByAccount, otherAccounts } = await readSummary(account, refresh);
  const [state, { ideas, reviewByAccount }] = await Promise.all([getState(), ideaCounts(account, otherAccounts)]);
  const review = selected.managed && selected.mode !== "manual"
    ? reviewTime(state.lastEval?.[account], selected.goals) : null;
  if (account in pendingByAccount) pendingByAccount[account] = summary.proposals.length;
  return { ...summary, cached, review, ideas, pendingByAccount, reviewByAccount };
}

// Scheduled sync runs this last. Prioritize profiles without a snapshot and
// then the oldest ones so short runs do not repeatedly skip the same profile.
export async function refreshManagerInboxes(deadline: number) {
  if (Date.now() + 4000 >= deadline) return;
  const managed = (await accountsList()).filter(a => a.managed);
  if (!managed.length) return;
  const rows = await q("SELECT key, updated_at FROM settings WHERE key=ANY($1::text[])",
    [managed.map(a => cacheKey(a.id))]);
  const times = new Map(rows.map(r => [r.key, Date.parse(r.updated_at)]));
  const updated = (a: Account) => times.get(cacheKey(a.id)) || 0;
  for (const a of managed.sort((a, b) => updated(a) - updated(b))) {
    if (Date.now() + 4000 >= deadline) break;
    await readSummary(a.id).catch(() => {});
  }
}
