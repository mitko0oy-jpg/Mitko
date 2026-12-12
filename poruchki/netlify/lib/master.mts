// Мастър достъп – MCP сървърът на /mcp/m/<фирма>.<ключ> (от 12.12.2026, по молба на Митко, за ChatGPT / Claude):
// инструментите за четене от „Връзка с Claude“ + целият API на OrderDesk с правата на собственика (api_endpoints,
// api_call – включително настройките) + четене на кода от GitHub (code_tree, code_read, code_search).
// Ключът и потребителят зад него – lib/master-key.mts. Всяко извикване се записва в master_log.
import { getSetting, setSetting } from "./db.mts";
import { env } from "./http.mts";
import { CATALOG } from "./master-catalog.mts";
import { logMaster, MASTER_HEADER } from "./master-key.mts";
import { TOOLS as READ_TOOLS, type Server, type Tool } from "./mcp.mts";

export type MasterCtx = { company: number; raw: string; origin: string };

const REPO = () => env("CODE_REPO") || "mitko0oy-jpg/Mitko";
const BRANCH = () => env("CODE_BRANCH") || "claude/sklad-live";
const GH_API = () => (env("CODE_API_URL") || "https://api.github.com").replace(/\/$/, "");
const GH_RAW = () => (env("CODE_RAW_URL") || "https://raw.githubusercontent.com").replace(/\/$/, "");
const ghHeaders = (): Record<string, string> => {
  const h: Record<string, string> = { accept: "application/vnd.github+json", "user-agent": "orderdesk-master" };
  const t = env("GITHUB_TOKEN");
  if (t) h.authorization = `Bearer ${t}`;
  return h;
};

// ---- API ----

/** Paths the master key may not call: the links themselves (it would show / change its own key) and the login. */
const BLOCKED = [/^\/api\/mcp(\/|$)/, /^\/api\/auth\/(login|logout|setup)(\/|$)/];
const METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE"];
const MAX_TEXT = 90_000;

export function cleanApiPath(raw: unknown): string {
  const p = typeof raw === "string" ? raw.trim() : "";
  if (!/^\/api\/[A-Za-z0-9_\-/.:%@]*$/.test(p) || p.includes("..") || p.includes("//")) throw new Error("path трябва да започва с /api/ (напр. /api/orders/123). Виж api_endpoints.");
  if (BLOCKED.some((r) => r.test(p))) throw new Error("Този път не е позволен с мастър ключа (входът и самите линкове се управляват само от Митко в OrderDesk).");
  return p;
}

async function apiCall(a: any, ctx: MasterCtx) {
  const method = String(a.method || "GET").toUpperCase();
  if (!METHODS.includes(method)) throw new Error("method: GET, POST, PUT, PATCH или DELETE.");
  const path = cleanApiPath(a.path);
  const qs = new URLSearchParams();
  if (a.query && typeof a.query === "object") for (const [k, v] of Object.entries(a.query)) if (v !== undefined && v !== null && v !== "") qs.set(k, String(v));
  const url = `${ctx.origin}${path}${qs.size ? `?${qs}` : ""}`;
  const init: RequestInit = {
    method,
    headers: { [MASTER_HEADER]: ctx.raw, accept: "application/json", "content-type": "application/json" },
    signal: AbortSignal.timeout(24_000),
  };
  if (method !== "GET") init.body = JSON.stringify(a.body && typeof a.body === "object" ? a.body : {});
  let r: Response;
  try {
    r = await fetch(url, init);
  } catch (e: any) {
    await logMaster(ctx.company, "api_call", method, path, 0);
    throw new Error(`Няма отговор от OrderDesk: ${e?.message || e}`);
  }
  await logMaster(ctx.company, "api_call", method, path + (qs.size ? `?${qs}` : ""), r.status);
  const type = r.headers.get("content-type") || "";
  if (/json|text|csv|xml|html/.test(type)) {
    let text = await r.text();
    const cut = text.length > MAX_TEXT;
    if (cut) text = text.slice(0, MAX_TEXT);
    let data: unknown = text;
    if (type.includes("json") && !cut) {
      try {
        data = JSON.parse(text);
      } catch {
        /* keep the text */
      }
    }
    return { status: r.status, ok: r.ok, content_type: type, ...(cut ? { truncated: `първите ${MAX_TEXT} знака – стесни заявката (филтри, page, per)` } : {}), data };
  }
  const bytes = (await r.arrayBuffer()).byteLength;
  return { status: r.status, ok: r.ok, content_type: type, bytes, note: "Файл (напр. PDF) – не се показва тук; отвори го в OrderDesk." };
}

function endpoints(a: any) {
  const want = typeof a.q === "string" ? a.q.trim().toLowerCase() : "";
  const list = CATALOG.filter((c) => !want || JSON.stringify(c).toLowerCase().includes(want));
  return {
    how: "Всяка функция е файл poruchki/netlify/functions/<fn>.mts – точните пътища, методи и полета са в кода (code_read). „routes“ са адресите, които страниците на OrderDesk викат (:x = id или друга стойност). Заявките с промяна са POST с JSON.",
    functions: list,
  };
}

// ---- code (the public GitHub repository) ----

type TreeFile = { p: string; s: number };
let treeMem: { at: number; files: TreeFile[] } | null = null;

async function codeTree(): Promise<TreeFile[]> {
  const fresh = (t: { at: number } | null) => t && Date.now() - t.at < 10 * 60_000;
  if (fresh(treeMem)) return treeMem!.files;
  const saved = await getSetting<{ at: number; files: TreeFile[]; ref: string }>("code_tree");
  if (saved && saved.ref === `${REPO()}@${BRANCH()}` && fresh(saved)) return (treeMem = saved).files;
  const r = await fetch(`${GH_API()}/repos/${REPO()}/git/trees/${encodeURIComponent(BRANCH())}?recursive=1`, { headers: ghHeaders(), signal: AbortSignal.timeout(8000) });
  if (!r.ok) {
    if (saved?.files?.length) return saved.files; // GitHub's limit (60 an hour without a token) – yesterday's list is fine
    throw new Error(`GitHub не върна списъка с файлове (${r.status}).`);
  }
  const j: any = await r.json();
  const files: TreeFile[] = (j.tree || []).filter((t: any) => t.type === "blob").map((t: any) => ({ p: t.path, s: Number(t.size) || 0 }));
  treeMem = { at: Date.now(), files };
  await setSetting("code_tree", { at: treeMem.at, files, ref: `${REPO()}@${BRANCH()}` });
  return files;
}

const cleanCodePath = (raw: unknown, def = "") => {
  const p = (typeof raw === "string" ? raw.trim() : def).replace(/^\/+/, "");
  if (p.includes("..") || !/^[\w\-./@+ ]*$/.test(p)) throw new Error("Невалиден път на файл.");
  return p;
};

async function rawFile(path: string): Promise<string> {
  const r = await fetch(`${GH_RAW()}/${REPO()}/${BRANCH()}/${path.split("/").map(encodeURIComponent).join("/")}`, { headers: { "user-agent": "orderdesk-master" }, signal: AbortSignal.timeout(8000) });
  if (r.status === 404) throw new Error(`Няма такъв файл: ${path}`);
  if (!r.ok) throw new Error(`GitHub не върна файла (${r.status}).`);
  return r.text();
}

async function codeList(a: any) {
  const prefix = cleanCodePath(a.path, "poruchki/");
  const files = (await codeTree()).filter((f) => f.p.startsWith(prefix));
  const shown = files.slice(0, 500);
  return { repo: REPO(), branch: BRANCH(), path: prefix, count: files.length, files: shown.map((f) => `${f.p} (${f.s} B)`), ...(files.length > shown.length ? { more: files.length - shown.length } : {}) };
}

async function codeRead(a: any) {
  const path = cleanCodePath(a.path);
  if (!path) throw new Error("Дай path, напр. poruchki/netlify/functions/orders.mts");
  const lines = (await rawFile(path)).split("\n");
  const from = Math.max(1, Math.trunc(Number(a.from)) || 1);
  const to = Math.min(lines.length, Math.trunc(Number(a.to)) || from + 599, from + 799);
  let out = "";
  for (let i = from; i <= to; i++) {
    const row = `${i}\t${lines[i - 1]}\n`;
    if (out.length + row.length > MAX_TEXT) return `${path} (${lines.length} реда) – редове ${from}–${i - 1} (останалото: from=${i})\n${out}`;
    out += row;
  }
  return `${path} (${lines.length} реда) – редове ${from}–${to}${to < lines.length ? ` (следва: from=${to + 1})` : ""}\n${out}`;
}

const TEXT_FILES = /\.(mts|ts|mjs|js|html|css|sql|md|json|toml|txt|py|svg)$/;

async function codeSearch(a: any) {
  const text = typeof a.text === "string" ? a.text : "";
  if (text.trim().length < 2) throw new Error("Дай text – поне 2 знака.");
  const prefix = cleanCodePath(a.path, "poruchki/netlify/");
  const files = (await codeTree()).filter((f) => f.p.startsWith(prefix) && TEXT_FILES.test(f.p) && f.s < 600_000 && !f.p.includes("node_modules/"));
  if (files.length > 120) throw new Error(`${files.length} файла под ${prefix} – стесни path (напр. poruchki/netlify/lib/ или poruchki/public/assets/).`);
  const needle = text.toLowerCase();
  const matches: { path: string; line: number; text: string }[] = [];
  const deadline = Date.now() + 7500;
  let read = 0;
  for (let i = 0; i < files.length && matches.length < 80 && Date.now() < deadline; i += 12) {
    const batch = await Promise.all(files.slice(i, i + 12).map((f) => rawFile(f.p).then((t) => [f.p, t] as const).catch(() => [f.p, ""] as const)));
    for (const [p, t] of batch) {
      read++;
      t.split("\n").forEach((l, n) => {
        if (matches.length < 80 && l.toLowerCase().includes(needle)) matches.push({ path: p, line: n + 1, text: l.trim().slice(0, 220) });
      });
    }
  }
  return { text, path: prefix, files: files.length, read, matches, ...(read < files.length ? { partial: `прочетени ${read} от ${files.length} – стесни path` } : {}) };
}

// ---- the server ----

const WRITE = { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: false };
const CODE = { readOnlyHint: true, openWorldHint: true };

export const MASTER_TOOLS: Tool[] = [
  ...(READ_TOOLS as Tool[]),
  {
    name: "api_endpoints",
    title: "API на OrderDesk",
    description: "The list of OrderDesk's API (every function with its paths, what it does and the routes the pages call). Search with q (e.g. 'waybill', 'sms', 'stock', 'settings', 'invoice'). Then read the function's source with code_read to see the exact methods and fields, and call it with api_call.",
    inputSchema: { type: "object", properties: { q: { type: "string", description: "A word to filter by" } } },
    run: endpoints,
  },
  {
    name: "api_call",
    title: "Заявка към OrderDesk (пълни права)",
    description:
      "Call any OrderDesk API route with the rights of the company owner – read or CHANGE anything: orders (confirm, edit, status, cancel, archive), waybills (create / cancel – real parcels and money), SMS (real messages that cost money), customers, warehouse, invoices, accounting, Meta ads (real budgets), shops, couriers, users and all settings. Changes are real and logged. Say what you will change and get Mitko's clear yes first; no SMS to customers between 21:00 and 09:00 Sofia time. Changing requests are POST with a JSON body.",
    inputSchema: {
      type: "object",
      properties: {
        method: { type: "string", enum: METHODS, default: "GET" },
        path: { type: "string", description: "Starts with /api/, e.g. /api/orders/48211 or /api/stats/alerts" },
        query: { type: "object", description: "URL parameters, e.g. {\"stage\": \"new\", \"per\": 50}", additionalProperties: true },
        body: { type: "object", description: "JSON body for POST/PUT/PATCH/DELETE", additionalProperties: true },
      },
      required: ["path"],
    },
    annotations: WRITE,
    run: apiCall,
  },
  {
    name: "code_tree",
    title: "Кодът: файлове",
    description: "The files of OrderDesk's code in the public GitHub repository mitko0oy-jpg/Mitko (branch claude/sklad-live = what is live). OrderDesk is the folder poruchki/: netlify/functions (the API), netlify/lib (the logic), netlify/database/migrations (the database), public (the pages), test, CLAUDE.md (how everything works – read it first).",
    inputSchema: { type: "object", properties: { path: { type: "string", description: "Folder prefix, default poruchki/" } } },
    annotations: CODE,
    run: codeList,
  },
  {
    name: "code_read",
    title: "Кодът: прочети файл",
    description: "Read a file of the code with line numbers (up to 800 lines at a time; continue with from).",
    inputSchema: { type: "object", properties: { path: { type: "string", description: "e.g. poruchki/netlify/functions/orders.mts" }, from: { type: "integer", minimum: 1 }, to: { type: "integer", minimum: 1 } }, required: ["path"] },
    annotations: CODE,
    run: codeRead,
  },
  {
    name: "code_search",
    title: "Кодът: търси",
    description: "Find a text in the code (case-insensitive) under a folder – default poruchki/netlify/ (up to 120 files; narrow the path for more).",
    inputSchema: { type: "object", properties: { text: { type: "string" }, path: { type: "string", description: "Folder prefix, e.g. poruchki/netlify/lib/ or poruchki/public/assets/" } }, required: ["text"] },
    annotations: CODE,
    run: codeSearch,
  },
];

export const MASTER_INSTRUCTIONS = `OrderDesk – MASTER access: the full rights of the company owner (Mitko), including all settings and keys.
OrderDesk is Mitko's own order platform for his shops (ConvertBuilder; BeeVenom / Здравец Натура in Bulgaria and abroad, Vcelijed SK, Еду БЕЛ), cash on delivery with Speedy and Econt, BigArena abroad, SMS (SMSAPI), AI phone agents, invoices, accounting, Meta ads manager.
How to work: use the read tools (search_orders, get_order, sales_dashboard …) for quick answers; for anything else find the route with api_endpoints, read the function's code with code_read (poruchki/netlify/functions/<fn>.mts) to see the exact methods and fields, then api_call.
Every change is real and logged: waybills create real parcels and cost money, SMS reach real customers and cost money, Meta changes spend real ad money, cancelling/archiving affects customers, settings changes affect everything. Before a change say exactly what you will do and wait for Mitko's clear yes. No SMS to customers between 21:00 and 09:00 Sofia time.
Code: public GitHub repository mitko0oy-jpg/Mitko, folder poruchki/ (read poruchki/CLAUDE.md first – it explains everything). Branch claude/sklad-live is live: every push there deploys to production. Read the code with code_tree / code_read / code_search. To change code use Codex or the GitHub connector: work on a new branch, run the tests (cd poruchki && npm test), open a pull request into claude/sklad-live and let Mitko merge it. Never put keys, passwords or personal data in git – the repository is public.
Days are Sofia time, money in euro (total_eur). Answer in Bulgarian, simply – Mitko is not a programmer.`;

export function masterServer(ctx: MasterCtx): Server {
  return {
    tools: MASTER_TOOLS,
    instructions: MASTER_INSTRUCTIONS,
    title: "OrderDesk (мастър)",
    version: "1.0.0",
    ctx,
    // api_call logs itself (with the answer's status); the others only their name and what they looked at.
    onCall: async (tool, args, ok) => {
      if (tool === "api_call") return;
      const what = typeof args?.path === "string" ? args.path : typeof args?.q === "string" ? args.q : typeof args?.text === "string" ? args.text : "";
      await logMaster(ctx.company, tool, "", String(what).slice(0, 200), ok ? 200 : 400);
    },
  };
}
