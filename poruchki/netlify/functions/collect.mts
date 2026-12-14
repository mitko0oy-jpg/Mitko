import { one } from "../lib/db.mts";
import { describePlan } from "../lib/plan-policy.mts";
// Public: what a customer typed in a shop's order form (sent by /c.js on the shop pages).
// Plain text body (no preflight), accepted only from the shops' own domains, rate-limited per IP.
import type { Config } from "@netlify/functions";
import { hit } from "../lib/db.mts";
import { clientIp } from "../lib/http.mts";
import { cleanLead, saveLead, shopForOrigin } from "../lib/leads.mts";
import { cleanPing, savePing } from "../lib/visits.mts";
import { saveMiss, saveSnap } from "../lib/landing.mts";

const done = (status = 204) => new Response(null, { status, headers: { "cache-control": "no-store" } });

export default async (req: Request, ctx: any) => {
  if (req.method !== "POST") return done(405);
  try {
    const shop = await shopForOrigin(req.headers.get("origin"));
    if (!shop) return done(403);
    const text = await req.text();
    // What is on the page (Лендинги, only when OrderDesk asked for it) is bigger than the rest.
    if (text.length > (text.startsWith('{"t":"snap"') ? 90000 : 7000)) return done(413);
    let data: any;
    try {
      data = JSON.parse(text);
    } catch {
      return done(400);
    }
    const scope=await one("SELECT (SELECT value FROM settings WHERE key='tier@'||s.company_id) AS tier FROM shops s WHERE id=$1 AND active",[shop]);
    if(!scope || describePlan(scope.tier).level < (["ping","snap","lpm"].includes(data?.t) ? 4 : 2)) return done(204);
    // A sign of life of an open page (Сега в сайтовете): every ~30 s per tab, so its own, higher limit.
    if (data?.t === "ping") {
      if (!(await hit(`ping:${clientIp(req, ctx)}`, 600, 3600))) return done(429);
      const ping = cleanPing(data);
      if (ping) await savePing(shop, ping, { country: ctx?.geo?.country?.code, city: ctx?.geo?.city });
      return done(204);
    }
    if (data?.t === "snap" || data?.t === "lpm") {
      if (!(await hit(`lp:${clientIp(req, ctx)}`, 20, 3600))) return done(429);
      if (data.t === "snap") await saveSnap(shop, data);
      else await saveMiss(shop, data);
      return done(204);
    }
    if (!(await hit(`collect:${clientIp(req, ctx)}`, 150, 3600))) return done(429);
    const lead = cleanLead(data);
    if (lead) await saveLead(shop, lead, { ip: clientIp(req, ctx), ua: req.headers.get("user-agent") || "" });
    return done(204);
  } catch (e) {
    console.error("collect failed", e);
    return done(500);
  }
};

export const config: Config = { path: "/api/collect" };
