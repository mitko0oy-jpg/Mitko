// API ключове за външни фирми (от 07.12.2026 – кол центърът, който потвърждава поръчките на Здравец Натура и
// Vcelijed SK от своята система): един ключ = име, магазините, които вижда, и какво може да променя.
// The key is shown once when made; only its SHA-256 is kept, so a leaked database does not leak keys.
// A request with a key works like a request of a partner (външна фирма): its company and only its shops
// (enterCompany + enterShops), so inCompany(), ownOrder() and shopScopeSql() cut by them everywhere.
import { createHash, randomBytes } from "node:crypto";
import { hit, one, q } from "./db.mts";
import { HttpError, bad, notFound, str } from "./http.mts";
import { companyId, enterCompany, enterShops } from "./tenant.mts";

export const PERMS = ["confirm", "contact", "items", "waybill"] as const;
export type Perm = (typeof PERMS)[number];
export const PERM_NAME: Record<Perm, string> = {
  confirm: "потвърждава, отказва и пише бележки",
  contact: "променя данните на клиента и доставката",
  items: "променя продуктите, бройките и цените",
  waybill: "потвърдената поръчка тръгва веднага (товарителница)",
};

export type ApiKey = { id: number; name: string; company: number; shops: string[]; perms: Perm[] };

const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");
const KEY_RE = /^odk_[A-Za-z0-9_-]{43}$/;

/** The key from „Authorization: Bearer odk_…“ or „X-Api-Key: odk_…“. */
function keyOf(req: Request): string {
  const auth = req.headers.get("authorization") || "";
  const m = /^Bearer\s+(\S+)$/i.exec(auth.trim());
  return (m ? m[1] : req.headers.get("x-api-key") || "").trim();
}

export const apiError = (status: number, code: string, message: string) => new HttpError(status, code, message);

/**
 * The key behind the request, or 401. From here on the request works for the key's company and only its shops.
 * Limits: 120 requests a minute and 3000 an hour per key; 30 wrong keys in 10 minutes per IP.
 */
export async function requireApiKey(req: Request, ip: string): Promise<ApiKey> {
  const raw = keyOf(req);
  if (!KEY_RE.test(raw)) {
    if (!(await hit(`apibad:${ip}`, 30, 600))) throw apiError(429, "rate_limited", "Твърде много заявки с грешен ключ. Изчакай 10 минути.");
    throw apiError(401, "unauthorized", "Липсва или е грешен API ключът (хедър Authorization: Bearer odk_…).");
  }
  const row = await one<any>(
    `SELECT k.id, k.name, k.company_id, k.shops, k.perms FROM api_keys k JOIN companies c ON c.id = k.company_id
      WHERE k.key_hash = $1 AND k.revoked_at IS NULL AND c.archived_at IS NULL`,
    [sha256(raw)],
  );
  if (!row) {
    if (!(await hit(`apibad:${ip}`, 30, 600))) throw apiError(429, "rate_limited", "Твърде много заявки с грешен ключ. Изчакай 10 минути.");
    throw apiError(401, "unauthorized", "Този API ключ не е валиден или е спрян.");
  }
  const id = Number(row.id);
  if (!(await hit(`api:${id}:m`, 120, 60)) || !(await hit(`api:${id}:h`, 3000, 3600)))
    throw apiError(429, "rate_limited", "Твърде много заявки: до 120 в минута и 3000 на час. Опитай пак след минута.");
  enterCompany(Number(row.company_id));
  enterShops((row.shops || []).map(String));
  await q("UPDATE api_keys SET last_used_at = now(), uses = uses + 1 WHERE id = $1", [id]);
  return { id, name: row.name, company: Number(row.company_id), shops: (row.shops || []).map(String), perms: (row.perms || []).filter((p: string) => (PERMS as readonly string[]).includes(p)) };
}

export function needPerm(key: ApiKey, perm: Perm) {
  if (!key.perms.includes(perm)) throw apiError(403, "forbidden", `Този ключ няма право на това („${PERM_NAME[perm]}“) – питай собственика на магазина.`);
}

/** Who did it, for the history of the order and „потвърдена от“. */
export const keyWho = (k: { name: string }) => `${k.name} (API)`;

// ---- managing the keys (Потребители → API ключове, owner only) ----

async function cleanShops(v: unknown): Promise<string[]> {
  const ids = [...new Set((Array.isArray(v) ? v : []).map((x) => str(x, 20)).filter(Boolean))];
  const own = ids.length ? await q<any>("SELECT id FROM shops WHERE company_id = $1 AND id = ANY($2)", [companyId(), ids]) : [];
  if (!own.length || own.length !== ids.length) throw bad("shops", "Избери поне един магазин, който ключът да вижда.");
  return own.map((r) => String(r.id));
}
const cleanPerms = (v: unknown): Perm[] => [...new Set((Array.isArray(v) ? v : []).filter((p): p is Perm => (PERMS as readonly string[]).includes(p)))];
function cleanName(v: unknown): string {
  const name = str(v, 80);
  if (name.length < 2) throw bad("name", "Дай име на ключа (напр. името на фирмата).");
  return name;
}

export async function listKeys() {
  const rows = await q<any>(
    `SELECT id, name, last4, shops, perms, created_at, last_used_at, uses::int AS uses, revoked_at
       FROM api_keys WHERE company_id = $1 ORDER BY revoked_at IS NOT NULL, id DESC`,
    [companyId()],
  );
  return rows.map((r) => ({ ...r, id: Number(r.id) }));
}

/** A new key – the only time it is returned whole. */
export async function createKey(input: any, userId: number) {
  const name = cleanName(input?.name);
  const shops = await cleanShops(input?.shops);
  const perms = cleanPerms(input?.perms);
  const open = await one<any>("SELECT count(*)::int AS n FROM api_keys WHERE company_id = $1 AND revoked_at IS NULL", [companyId()]);
  if ((open?.n || 0) >= 20) throw bad("too_many", "Има вече 20 работещи ключа – спри някой стар.");
  const key = `odk_${randomBytes(32).toString("base64url")}`;
  const row = await one<any>(
    "INSERT INTO api_keys (company_id, name, key_hash, last4, shops, perms, created_by) VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id",
    [companyId(), name, sha256(key), key.slice(-4), shops, perms, userId],
  );
  return { id: Number(row.id), key, keys: await listKeys() };
}

/** Name, shops and rights can change; the key itself stays the same. */
export async function changeKey(id: number, input: any) {
  const k = await one<any>("SELECT id FROM api_keys WHERE id = $1 AND company_id = $2 AND revoked_at IS NULL", [id, companyId()]);
  if (!k) throw notFound("Няма такъв работещ ключ.");
  const name = input?.name !== undefined ? cleanName(input.name) : null;
  const shops = input?.shops !== undefined ? await cleanShops(input.shops) : null;
  const perms = input?.perms !== undefined ? cleanPerms(input.perms) : null;
  await q("UPDATE api_keys SET name = coalesce($2, name), shops = coalesce($3, shops), perms = coalesce($4, perms) WHERE id = $1", [id, name, shops, perms]);
  return { keys: await listKeys() };
}

/** Switched off at once and for good (a new key is made instead). */
export async function revokeKey(id: number) {
  await q("UPDATE api_keys SET revoked_at = now() WHERE id = $1 AND company_id = $2 AND revoked_at IS NULL", [id, companyId()]);
  return { keys: await listKeys() };
}
