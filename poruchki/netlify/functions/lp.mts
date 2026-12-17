// Public, for the shop pages (Лендинги, lib/landing.mts):
//  GET /api/lp?h=<домейн>&p=<път>[&v=<преглед>] – какво да промени c.js на страницата (CDN ~1 мин);
//  GET /m/<ключ> – снимките и клиповете за страниците (от базата; клипът – на части, както го иска Safari).
import type { Config } from "@netlify/functions";
import { mediaPart, publicConfig } from "../lib/landing.mts";
import { dispatchNotice } from "../lib/service-sms.mts";

const CORS = { "access-control-allow-origin": "*", "cross-origin-resource-policy": "cross-origin" };

async function pageConfig(url: URL) {
  const host = String(url.searchParams.get("h") || "").slice(0, 120);
  const path = String(url.searchParams.get("p") || "/").slice(0, 300);
  const preview = String(url.searchParams.get("v") || "").slice(0, 40);
  const [out,notice] = await Promise.all([publicConfig(host, path, preview),dispatchNotice(host).catch(()=>null)]);
  if (out === null) return new Response("{}", { status: 404, headers: { ...CORS, "content-type": "application/json", "cache-control": "public, max-age=300" } });
  const headers: Record<string, string> = { ...CORS, "content-type": "application/json; charset=utf-8" };
  if (preview) headers["cache-control"] = "no-store";
  else {
    headers["cache-control"] = "public, max-age=30";
    headers["netlify-cdn-cache-control"] = "public, s-maxage=60, stale-while-revalidate=120";
  }
  return new Response(JSON.stringify(notice ? {...out,dispatch:notice} : out), { headers });
}

const PART = 4 * 1024 * 1024;

async function media(req: Request, key: string) {
  const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.get("range") || "");
  const head = await mediaPart(key, 0, 1);
  if (!head) return new Response("Not found", { status: 404, headers: { ...CORS, "cache-control": "public, max-age=60" } });
  const base = { ...CORS, "content-type": head.mime, "accept-ranges": "bytes", "cache-control": "public, max-age=31536000, immutable" };
  if (!range && head.size <= PART) {
    const all = await mediaPart(key);
    return new Response(req.method === "HEAD" ? null : new Uint8Array(all!.data), { headers: { ...base, "content-length": String(all!.size) } });
  }
  // A range (or a big file without one): at most 4 MB at a time.
  let start = range && range[1] !== "" ? Number(range[1]) : 0;
  let end = range && range[2] !== "" ? Number(range[2]) : head.size - 1;
  if (range && range[1] === "" && range[2] !== "") {
    start = Math.max(0, head.size - Number(range[2]));
    end = head.size - 1;
  }
  if (start >= head.size || end < start) return new Response(null, { status: 416, headers: { ...base, "content-range": `bytes */${head.size}` } });
  end = Math.min(end, head.size - 1, start + PART - 1);
  const part = await mediaPart(key, start, end - start + 1);
  return new Response(req.method === "HEAD" ? null : new Uint8Array(part!.data), {
    status: 206,
    headers: { ...base, "content-range": `bytes ${start}-${end}/${head.size}`, "content-length": String(end - start + 1) },
  });
}

export default async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: { ...CORS, "access-control-allow-methods": "GET", "access-control-max-age": "86400" } });
  if (req.method !== "GET" && req.method !== "HEAD") return new Response(null, { status: 405 });
  try {
    const url = new URL(req.url);
    if (url.pathname.startsWith("/m/")) return await media(req, url.pathname.slice(3));
    return await pageConfig(url);
  } catch (e) {
    console.error("lp failed", e);
    return new Response("{}", { status: 500, headers: { ...CORS, "content-type": "application/json", "cache-control": "no-store" } });
  }
};

export const config: Config = { path: ["/api/lp", "/m/*"] };
