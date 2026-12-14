import { apiLevel, describePlan } from "./plan-policy.mts";
import { planFor } from "./plans.mts";
import { createHash, randomBytes, scrypt as scryptCb, timingSafeEqual } from "node:crypto";
import { one, q } from "./db.mts";
import { enterCompany, enterShops } from "./tenant.mts";
import { cookieHeader, forbidden, getCookie, unauthorized } from "./http.mts";
import { MASTER_HEADER, userForMaster } from "./master-key.mts";

const COOKIE = "pr_s";
const SESSION_DAYS = 60;

function scrypt(password: string, salt: Buffer, keylen: number): Promise<Buffer> {
  return new Promise((resolve, reject) =>
    scryptCb(password.normalize("NFKC"), salt, keylen, { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 }, (err, key) => (err ? reject(err) : resolve(key))),
  );
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await scrypt(password, salt, 32);
  return `scrypt$${salt.toString("base64url")}$${key.toString("base64url")}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [alg, saltB64, keyB64] = stored.split("$");
  if (alg !== "scrypt" || !saltB64 || !keyB64) return false;
  const expected = Buffer.from(keyB64, "base64url");
  const key = await scrypt(password, Buffer.from(saltB64, "base64url"), expected.length);
  return key.length === expected.length && timingSafeEqual(key, expected);
}

// Keeps login timing similar whether or not the account exists.
const DUMMY_HASH = "scrypt$AAAAAAAAAAAAAAAAAAAAAA$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA";
export const burnPasswordCheck = (password: string) => verifyPassword(password, DUMMY_HASH);

const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");

export function newSession(req: Request) {
  const token = randomBytes(32).toString("base64url");
  return {
    hash: sha256(token), days: SESSION_DAYS,
    cookie: cookieHeader(COOKIE, token, SESSION_DAYS * 86400, new URL(req.url).protocol === "https:")
  };
}

export async function createSession(req: Request, userId: number): Promise<string> {
  const session = newSession(req);
  await q("INSERT INTO sessions (token_hash, user_id, expires_at) VALUES ($1, $2, now() + make_interval(days => $3))", [session.hash, userId, session.days]);
  if (Math.random() < 0.05) await q("DELETE FROM sessions WHERE expires_at < now()");
  return session.cookie;
}

export async function destroySession(req: Request): Promise<string> {
  const token = getCookie(req, COOKIE);
  if (token) await q("DELETE FROM sessions WHERE token_hash = $1", [sha256(token)]);
  return cookieHeader(COOKIE, "", 0, new URL(req.url).protocol === "https:");
}

/**
 * Roles: admin = собственик, staff = служител, partner = външна фирма (e.g. a call centre that confirms orders):
 * sees only the orders of its shops (`shops`) and may only confirm, cancel and write notes – see PARTNER in orders.mts.
 */
export type Role = "admin" | "staff" | "partner";
export type User = { plan: ReturnType<typeof describePlan>; id: number; email: string; name: string; role: Role; company: number; companyName: string; owner: boolean; shops: string[] | null };
export const ROLES: Role[] = ["admin", "staff", "partner"];

export async function getUser(req: Request): Promise<User | null> {
  const token = getCookie(req, COOKIE);
  // Мастър достъп (lib/master-key.mts): the master MCP server calls the API with the owner's rights, without a cookie.
  const master = !token ? req.headers.get(MASTER_HEADER) : null;
  if (master) {
    const row = await userForMaster(master);
    if(!row) return null;
    const plan=await planFor(Number(row.company_id));
    return plan.level===4 ? {...toUser(row," (мастър ключ)"),plan} : null;
  }
  if (!token || token.length > 100) return null;
  const row = await one<any>(
    `SELECT u.id, u.email, u.name, u.role, u.company_id, u.is_owner, u.shops, c.name AS company_name, (SELECT value FROM settings WHERE key='tier@'||c.id) AS tier
       FROM sessions s JOIN users u ON u.id = s.user_id JOIN companies c ON c.id = u.company_id
      WHERE s.token_hash = $1 AND s.expires_at > now() AND c.archived_at IS NULL`,
    [sha256(token)],
  );
  return row ? toUser(row) : null;
}

function toUser(row: any, suffix = ""): User {
  return {
    plan: describePlan(row.tier),
    id: Number(row.id),
    email: row.email,
    name: suffix ? (row.name || "Собственик") + suffix : row.name,
    role: row.role,
    company: Number(row.company_id),
    companyName: row.company_name,
    owner: Boolean(row.is_owner),
    // Only a partner is limited to some shops; for the others the column is empty (a DB check keeps it so).
    shops: row.role === "partner" ? (Array.isArray(row.shops) ? row.shops.map(String) : []) : null,
  };
}

/**
 * The person behind the request, or 401/403. By default owners and staff only: a page or action that a partner
 * (външна фирма) may use asks for it by name – so everything new stays closed to them unless opened on purpose.
 */
export async function requireUser(req: Request, roles: Role[] = ["admin", "staff"]): Promise<User> {
  const user = await getUser(req);
  if (!user) throw unauthorized();
  if (!roles.includes(user.role)) throw forbidden(user.role === "partner" ? "Нямаш достъп до това." : "Само собственикът може да прави това.");
  if (user.plan.level < apiLevel(new URL(req.url).pathname)) throw forbidden("Тази функция изисква по-висок абонаментен план.");
  // Everything after this works only with this person's company – and, for a partner, only with its shops.
  enterCompany(user.company);
  enterShops(user.shops);
  return user;
}

export const validEmail = (s: string) => /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,}$/.test(s);
/** A login name without @ (for people without a work e-mail, e.g. an outside call centre): 3–40 letters, digits, . _ - */
export const validUsername = (s: string) => /^[a-z0-9][a-z0-9._-]{2,39}$/.test(s);
