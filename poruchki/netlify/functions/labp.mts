// Public, for the test pages of Лаборатория (lib/lab-test.mts, lib/lab-page.mts):
//  GET  /p/<адрес>            – продажбената страница на теста (HTML), на адреса на OrderDesk или на домейна на държавата;
//  GET  /api/labp?ping=1      – „тук ли е OrderDesk“ (проверката на домейна при „Създай“);
//  POST /api/labp {t:"v", s}  – посещение (веднъж на таб, само докато тестът върви);
//  POST /api/labp {t:"o", s, name, phone, city|email, qty, offers, consent, utm, fbc, fbp, vid} – предварителна поръчка.
// Само от същия адрес (Origin), лимит по IP.
import type { Config } from "@netlify/functions";
import { hit, one } from "../lib/db.mts";
import { clientIp, HttpError } from "../lib/http.mts";
import { withCompany } from "../lib/tenant.mts";
import { countView, publicTest, saveSignup } from "../lib/lab-test.mts";
import { renderLabPage } from "../lib/lab-page.mts";
import { labSettings } from "../lib/lab.mts";
import { invoiceSettings } from "../lib/invoices.mts";

const CSP = [
  "default-src 'self'",
  "script-src 'self' https://connect.facebook.net",
  "img-src 'self' data: https://www.facebook.com",
  "connect-src 'self' https://www.facebook.com https://connect.facebook.net",
  "style-src 'unsafe-inline'",
  "frame-src https://www.facebook.com",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'self'",
  "frame-ancestors 'self'",
].join("; ");

const plain = (status: number, text = "") => new Response(status === 204 ? null : text, { status, headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" } });
const jsonRes = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });

const NOT_FOUND = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>404</title></head><body style="font:18px/1.5 system-ui,sans-serif;display:grid;place-items:center;min-height:90vh;margin:0;color:#444"><p>404</p></body></html>`;

async function page(req: Request, slug: string) {
  const t = await publicTest(slug);
  if (!t) return new Response(NOT_FOUND, { status: 404, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "public, max-age=60", "x-robots-tag": "noindex" } });
  const html = await withCompany(Number(t.company_id), async () => {
    const [s, inv, idea] = await Promise.all([labSettings(), invoiceSettings(), one<any>("SELECT kind FROM lab_ideas WHERE id = $1", [t.idea_id])]);
    const origin = new URL(req.url).origin.replace(/^http:\/\/(?!localhost)/, "https://");
    return renderLabPage({ test: t, kind: idea?.kind || "book", seller: inv.seller, publisher: s.publishers[t.country] || "", origin });
  });
  return new Response(req.method === "HEAD" ? null : html, {
    headers: {
      "content-type": "text/html; charset=utf-8",
      "content-security-policy": CSP,
      "x-content-type-options": "nosniff",
      "referrer-policy": "strict-origin-when-cross-origin",
      "x-robots-tag": "noindex, nofollow",
      // A short time in the browser and on the CDN: „Пусни“/„Спри“ and the end of the test show within minutes.
      "cache-control": "public, max-age=0, must-revalidate",
      "netlify-cdn-cache-control": "public, s-maxage=120, stale-while-revalidate=60",
    },
  });
}

/** The request must come from the page itself (same host). */
function sameOrigin(req: Request) {
  const o = req.headers.get("origin");
  if (!o) return false;
  try {
    return new URL(o).host === new URL(req.url).host;
  } catch {
    return false;
  }
}

async function post(req: Request, ctx: any) {
  if (!sameOrigin(req)) return plain(403);
  const raw = await req.text();
  if (raw.length > 6000) return plain(413);
  let d: any;
  try {
    d = JSON.parse(raw);
  } catch {
    return plain(400);
  }
  const ip = clientIp(req, ctx);
  const slug = String(d?.s || "").slice(0, 60);
  if (d?.t === "v") {
    if (!(await hit(`labpv:${ip}`, 300, 3600))) return plain(429);
    await countView(slug);
    return plain(204);
  }
  if (d?.t !== "o") return plain(400);
  if (!(await hit(`labpo:${ip}`, 12, 3600))) return jsonRes({ error: "limit" }, 429);
  const t = await publicTest(slug);
  if (!t || !["ready", "live"].includes(t.status)) return jsonRes({ error: "closed" }, 410);
  try {
    const r = await withCompany(Number(t.company_id), () =>
      saveSignup(t, d, { ip: ip === "local" ? "" : ip, ua: String(req.headers.get("user-agent") || "").slice(0, 400), url: req.headers.get("referer") || new URL(req.url).origin + `/p/${slug}` }),
    );
    // The Conversions API call and the Telegram note go on after the answer (the customer does not wait for them).
    if (r.later) {
      if (typeof ctx?.waitUntil === "function") ctx.waitUntil(r.later);
      else await r.later;
    }
    return jsonRes({ ok: true, id: r.eventId });
  } catch (e: any) {
    if (e instanceof HttpError && e.status === 400) return jsonRes({ error: e.message }, 400);
    throw e;
  }
}

export default async (req: Request, ctx: any) => {
  try {
    const url = new URL(req.url);
    if (url.pathname.startsWith("/p/")) {
      if (req.method !== "GET" && req.method !== "HEAD") return plain(405);
      return await page(req, decodeURIComponent(url.pathname.slice(3)).replace(/\/+$/, "").toLowerCase());
    }
    if (req.method === "GET") return jsonRes(url.searchParams.has("ping") ? { od: 1 } : {}, 200);
    if (req.method === "POST") return await post(req, ctx);
    return plain(405);
  } catch (e) {
    console.error("labp failed", e);
    return plain(500);
  }
};

export const config: Config = { path: ["/p/*", "/api/labp"] };
