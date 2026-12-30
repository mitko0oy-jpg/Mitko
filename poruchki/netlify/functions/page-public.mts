// Публично: пуснатата страница от „Страници“. /s/<адрес> – цялата страница; /s/<адрес>.js – същата страница като
// един ред за страница в магазина (ConvertBuilder), където са пикселът и касата. Без вход, без бисквитки, без скриптове
// в самата страница. Показва се само публикуваното (не черновата).
import type { Config } from "@netlify/functions";
import { env } from "../lib/http.mts";
import { pageEmbed, pageHtml } from "../lib/page-kit.mts";
import { publicPage } from "../lib/pages.mts";

const site = () => (env("URL") || "https://mitko-poruchki.netlify.app").replace(/\/$/, "");
const GONE = `<!doctype html><html lang="bg"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Няма такава страница</title><body style="font:18px/1.5 system-ui,sans-serif;text-align:center;padding:60px 20px">Тази страница не е намерена или вече не е активна.</body></html>`;

export default async (req: Request) => {
  if (req.method !== "GET" && req.method !== "HEAD") return new Response(null, { status: 405 });
  const url = new URL(req.url);
  const m = /^\/s\/([a-z0-9][a-z0-9-]{2,59})(\.js)?\/?$/.exec(url.pathname);
  const head = req.method === "HEAD";
  try {
    const doc = m ? await publicPage(m[1]) : null;
    if (m?.[2]) {
      // A missing page must not break the shop's page: an empty script, not an error.
      const js = doc ? pageEmbed(doc, site()) : "/* няма такава страница */";
      return new Response(head ? null : js, { status: doc ? 200 : 404, headers: { "content-type": "text/javascript; charset=utf-8", "cache-control": "public, max-age=60", "x-content-type-options": "nosniff" } });
    }
    if (!doc) return new Response(head ? null : GONE, { status: 404, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "public, max-age=60", "x-robots-tag": "noindex" } });
    return new Response(head ? null : pageHtml(doc, { query: url.searchParams }), {
      headers: {
        "content-type": "text/html; charset=utf-8",
        "cache-control": "public, max-age=60",
        "content-security-policy": "default-src 'none'; img-src https: data: 'self'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
        "x-content-type-options": "nosniff",
        "referrer-policy": "strict-origin-when-cross-origin",
      },
    });
  } catch {
    return new Response(head ? null : "Опитай пак след малко.", { status: 503, headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" } });
  }
};

export const config: Config = { path: "/s/*" };
