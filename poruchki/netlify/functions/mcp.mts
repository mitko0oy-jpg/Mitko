import { planFor } from "../lib/plans.mts";
// Връзка с Claude: the MCP server at /mcp/<company>.<token> (read only), and its settings at /api/mcp (owner only).
// Мастър достъп (от 12.12.2026): /mcp/m/<company>.<key> – full rights + the code (lib/master.mts, lib/master-key.mts);
// its settings at /api/mcp/master and the last actions at /api/mcp/master/log (owner only).
import type { Config } from "@netlify/functions";
import { requireUser } from "../lib/auth.mts";
import { hit } from "../lib/db.mts";
import { bad, body, clientIp, handle, json, notFound } from "../lib/http.mts";
import { masterServer } from "../lib/master.mts";
import { companyForMaster, MASTER_HEADER, masterGuard, masterLog, masterSettings, setMaster } from "../lib/master-key.mts";
import { companyForToken, handleRpc, mcpSettings, type Server, setMcp } from "../lib/mcp.mts";
import { withCompany } from "../lib/tenant.mts";

const settings = handle(async (req) => {
  const user = await requireUser(req, ["admin"]);
  const path = new URL(req.url).pathname.replace(/\/+$/, "");
  if (path === "/api/mcp/master/log") return json({ log: await masterLog(user.company) });
  if (path === "/api/mcp/master") {
    if (req.method === "GET") return json(await masterSettings(user.company));
    if (req.method !== "POST") throw notFound();
    // The master key itself may not make, change or stop master links – only Mitko, logged in.
    if (req.headers.get(MASTER_HEADER)) throw bad("master", "Това става само в OrderDesk.");
    const b = await body(req);
    if (b.action !== "new" && b.action !== "off") throw bad("action", "Избери „нов линк“ или „изключи“.");
    return json(await setMaster(user.company, b.action, user.name));
  }
  if (path !== "/api/mcp") throw notFound();
  if (req.method === "GET") return json(await mcpSettings());
  if (req.method !== "POST") throw notFound();
  const b = await body(req);
  if (b.action !== "new" && b.action !== "off") throw bad("action", "Избери „нов линк“ или „изключи“.");
  return json(await setMcp(b.action));
});

const rpcHeaders = { "content-type": "application/json", "cache-control": "no-store" };
const rpcError = (status: number, code: number, message: string) => new Response(JSON.stringify({ jsonrpc: "2.0", id: null, error: { code, message } }), { status, headers: rpcHeaders });

async function serve(req: Request, company: number, server?: Server): Promise<Response> {
  let msg: any;
  try {
    const text = await req.text();
    if (text.length > 100_000) return new Response(null, { status: 413 });
    msg = JSON.parse(text);
  } catch {
    return rpcError(400, -32700, "Parse error");
  }
  if((await planFor(company)).level<4) return rpcError(403,-32001,"Този план не включва MCP.");
  return withCompany(company, async () => {
    if (Array.isArray(msg)) {
      const out = (await Promise.all(msg.map((m) => handleRpc(m, server)))).filter(Boolean);
      return out.length ? new Response(JSON.stringify(out), { headers: rpcHeaders }) : new Response(null, { status: 202 });
    }
    const out = await handleRpc(msg, server);
    return out ? new Response(JSON.stringify(out), { headers: rpcHeaders }) : new Response(null, { status: 202 });
  });
}

export default async (req: Request, ctx: any) => {
  const url = new URL(req.url);
  if (url.pathname === "/api/mcp" || url.pathname.startsWith("/api/mcp/")) return settings(req, ctx);
  const rest = decodeURIComponent(url.pathname.replace(/^\/mcp\/?/, "").replace(/\/+$/, ""));
  // No server-to-client stream (GET) and no sessions to end (DELETE).
  if (req.method !== "POST") return new Response(null, { status: 405, headers: { allow: "POST" } });

  if (rest.startsWith("m/")) {
    const raw = rest.slice(2);
    const ip = clientIp(req, ctx);
    const company = await companyForMaster(raw);
    if (!company) {
      // Wrong keys are counted per IP (the key is 43 random characters – this only keeps guessers busy).
      if (!(await masterGuard(ip))) return rpcError(429, -32002, "Твърде много грешни опити. Опитай след 10 минути.");
      return rpcError(404, -32001, "Линкът не е валиден или е сменен.");
    }
    if (!(await hit(`mcpm:${company}`, 1500, 3600))) return rpcError(429, -32002, "Твърде много заявки. Опитай след малко.");
    return serve(req, company, masterServer({ company, raw, origin: url.origin }));
  }

  const company = await companyForToken(rest);
  if (!company) return rpcError(404, -32001, "Линкът не е валиден или е сменен.");
  if (!(await hit(`mcp:${company}`, 600, 3600))) return rpcError(429, -32002, "Твърде много заявки. Опитай след малко.");
  return serve(req, company);
};

export const config: Config = { path: ["/mcp/*", "/api/mcp", "/api/mcp/*"] };
