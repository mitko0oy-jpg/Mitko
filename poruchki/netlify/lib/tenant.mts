// Companies: every person, shop, setting and order belongs to one company, and nobody sees another's.
// The company of the current request (or background step) travels with the async call chain, so the
// library code asks companyId() instead of taking a parameter everywhere. Without a company it throws –
// a missing filter fails loudly instead of showing someone else's orders.
import { als } from "./ctx.mts";
import { HttpError } from "./http.mts";

/** Run fn for one company (background jobs, webhooks, the phone agent). */
export function withCompany<T>(company: number, fn: () => Promise<T>): Promise<T> {
  if (!Number.isSafeInteger(company) || company <= 0) throw new Error("bad company");
  return als.run({ company }, fn);
}

/** From here on this request works for the company (called once the user is known). */
export function enterCompany(company: number) {
  if (!Number.isSafeInteger(company) || company <= 0) throw new Error("bad company");
  // The request's context object is shared by everything the request does, so filling it in here is
  // seen by the caller too (handle() starts it for every API request).
  const s = als.getStore();
  if (s) s.company = company;
  else als.enterWith({ company });
}

export function companyId(): number {
  const s = als.getStore();
  if (!s || !s.company) throw new Error("no company for this request");
  return s.company;
}

export const hasCompany = () => Boolean(als.getStore()?.company);

/** A shop id that is safe to write into SQL as a literal ('bg', 'zdravets', 'edubel-2'…). */
export const SHOP_ID = /^[a-z0-9_-]{1,20}$/i;

/**
 * Външна фирма: this request may see only these shops (filled in by requireUser). null = every shop of the company.
 * Never an empty list – a person with no shops sees nothing (see shopScopeSql).
 */
export function enterShops(shops: string[] | null) {
  const s = als.getStore();
  if (!s) throw new Error("no request context");
  s.shops = shops ? shops.filter((x) => SHOP_ID.test(x)) : null;
}
export const shopScope = (): string[] | null => als.getStore()?.shops ?? null;

/** SQL: " AND <col> IN ('a','b')" for a person limited to some shops, "" for everyone else. */
export function shopScopeSql(col: string): string {
  const shops = shopScope();
  if (!shops) return "";
  if (!shops.length) return " AND false";
  return ` AND ${col} IN (${shops.map((x) => `'${x}'`).join(", ")})`;
}

/** The same as a condition of its own ("<col> IN ('a','b')"), or "" when the person sees every shop. */
export const shopScopeCond = (col: string) => shopScopeSql(col).replace(/^ AND /, "");

/** Settings that belong to a company are stored as "<key>@<company>". */
export const cKey = (key: string) => `${key}@${companyId()}`;

/** The company the env configuration (CB_SITES, SPEEDY_*, ECONT_*, AGENT_TOKEN…) belongs to: Mitko's. */
export const ENV_COMPANY = 1;

/**
 * SQL condition: the row's shop belongs to the current company (the id is a checked integer, safe to inline)
 * – and, for a person limited to some shops, is one of them.
 */
export const inCompany = (col = "shop") => `${col} IN (SELECT id FROM shops WHERE company_id = ${companyId()})${shopScopeSql(col)}`;

/** Companies that have shops, for background jobs that go through all of them. */
export async function companiesWithShops(q: (t: string, p?: unknown[]) => Promise<any[]>): Promise<number[]> {
  const rows = await q("SELECT DISTINCT company_id FROM shops ORDER BY company_id");
  return rows.map((r) => Number(r.company_id));
}

/** 404 unless the order belongs to the current company (before any action on an order by its id). */
export async function ownOrder(one: (t: string, p?: unknown[]) => Promise<any>, id: number) {
  const r = await one(`SELECT o.id FROM orders o JOIN shops s ON s.id = o.shop WHERE o.id = $1 AND s.company_id = $2${shopScopeSql("o.shop")}`, [id, companyId()]);
  if (!r) throw new HttpError(404, "not_found", "Няма такава поръчка.");
}
