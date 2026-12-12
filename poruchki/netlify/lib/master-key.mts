// Мастър достъп (от 12.12.2026, по молба на Митко – за ChatGPT / Claude): един таен линк /mcp/m/<фирма>.<ключ>,
// с който AI-ят работи като собственика на фирмата – чете и променя всичко, включително настройките – и чете кода.
// Тук: пазенето на ключа (криптиран в settings `mcp_master@<фирма>`), проверката му и потребителят зад него.
// Малък модул без тежки зависимости, защото auth.mts го ползва при всяка заявка с хедъра.
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { getSetting, hit, one, q, setSetting } from "./db.mts";
import { env } from "./http.mts";
import { seal, unseal } from "./secret.mts";

type Stored = { sealed?: string; on?: boolean; at?: string; by?: string };
/** The header the master MCP server sends with its calls to the app's own API: "<company>.<key>". */
export const MASTER_HEADER = "x-orderdesk-master";
const site = () => env("URL") || "https://mitko-poruchki.netlify.app";
const settingKey = (company: number) => `mcp_master@${company}`;

export async function masterSettings(company: number) {
  const s = (await getSetting<Stored>(settingKey(company))) || {};
  let url = "";
  if (s.on && s.sealed) {
    try {
      url = `${site()}/mcp/m/${company}.${unseal<string>(s.sealed)}`;
    } catch {
      /* broken key: shown as off */
    }
  }
  const used = await one<any>("SELECT count(*)::int AS n, max(at) AS last FROM master_log WHERE company_id = $1 AND at > now() - interval '30 days'", [company]);
  return { on: Boolean(url), url, at: s.at || null, by: s.by || null, calls30: used?.n || 0, lastUsed: used?.last || null };
}

/** A new link (the old one stops at once), or off. */
export async function setMaster(company: number, action: "new" | "off", by: string) {
  const at = new Date().toISOString();
  if (action === "off") await setSetting(settingKey(company), { on: false, at, by });
  else await setSetting(settingKey(company), { on: true, sealed: seal(randomBytes(32).toString("base64url")), at, by });
  return masterSettings(company);
}

/** The company of a master key "<company>.<key>", or null (wrong, changed, off, or the company is stopped). Constant time. */
export async function companyForMaster(raw: string | null | undefined): Promise<number | null> {
  const m = /^(\d{1,9})\.([A-Za-z0-9_-]{30,64})$/.exec(String(raw || ""));
  if (!m) return null;
  const company = Number(m[1]);
  const s = await getSetting<Stored>(settingKey(company));
  if (!s?.on || !s.sealed) return null;
  let want = "";
  try {
    want = unseal<string>(s.sealed);
  } catch {
    return null;
  }
  const a = createHash("sha256").update(m[2]).digest();
  const b = createHash("sha256").update(want).digest();
  if (!timingSafeEqual(a, b)) return null;
  const active = await one("SELECT 1 FROM companies WHERE id = $1 AND archived_at IS NULL", [company]);
  return active ? company : null;
}

/** Wrong keys from one place: true while under 30 in 10 minutes (after that the link answers 429 to that place). */
export const masterGuard = (ip: string) => hit(`master-bad:${ip}`, 30, 600);

/**
 * The person a master key stands for: the company's owner (admin; the platform owner first, then the oldest),
 * with " (мастър ключ)" after the name – so the history of an order shows who really did it.
 */
export async function userForMaster(raw: string | null): Promise<any | null> {
  const company = await companyForMaster(raw);
  if (!company) return null;
  return one<any>(
    `SELECT u.id, u.email, u.name, u.role, u.company_id, u.is_owner, u.shops, c.name AS company_name
       FROM users u JOIN companies c ON c.id = u.company_id
      WHERE u.company_id = $1 AND u.role = 'admin' AND c.archived_at IS NULL
      ORDER BY u.is_owner DESC, u.id LIMIT 1`,
    [company],
  );
}

/** What the AI did (Настройки → Мастър достъп → „Последни действия“); kept 90 days. */
export async function logMaster(company: number, tool: string, method: string, path: string, status: number) {
  try {
    await q("INSERT INTO master_log (company_id, tool, method, path, status) VALUES ($1, $2, $3, $4, $5)", [company, tool.slice(0, 40), method.slice(0, 10), path.slice(0, 300), status]);
    if (Math.random() < 0.02) await q("DELETE FROM master_log WHERE at < now() - interval '90 days'");
  } catch (e: any) {
    console.error("master log", e?.message);
  }
}

export async function masterLog(company: number, limit = 40) {
  return q<any>("SELECT at, tool, method, path, status FROM master_log WHERE company_id = $1 ORDER BY at DESC, id DESC LIMIT $2", [company, limit]);
}
