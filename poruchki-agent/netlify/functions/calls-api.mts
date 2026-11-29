// For OrderDesk's Кол център (/kol-centar/): the ElevenLabs key stays here, OrderDesk asks through us.
//   GET  /api/audio/<conversation id>   the call's recording (mp3)
//   POST /api/history  {cursor, days}   one page of past calls in OrderDesk's words → {calls, next_cursor, scanned}
// Authorization: Bearer <PLATFORM_TOKEN> (= OrderDesk's AGENT_TOKEN); anything else gets 404.
import type { Config } from "@netlify/functions";
import { timingSafeEqual } from "node:crypto";
import { env } from "../../lib/config.mjs";
import { openStore } from "../../lib/store.mjs";
import { audioOf, historyPage } from "../../lib/calls-push.mjs";

export default async (req: Request) => {
  const want = env("PLATFORM_TOKEN") || "";
  const got = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  if (want.length < 32 || got.length !== want.length || !timingSafeEqual(Buffer.from(got), Buffer.from(want))) {
    return new Response("not found", { status: 404 });
  }
  const path = new URL(req.url).pathname;
  try {
    if (req.method === "GET" && path.startsWith("/api/audio/")) {
      const id = decodeURIComponent(path.slice("/api/audio/".length));
      if (!/^[\w-]{5,80}$/.test(id)) return Response.json({ error: "bad id" }, { status: 400 });
      const res = await audioOf({ env }, id);
      if (!res.ok || !res.body) return Response.json({ error: `ElevenLabs ${res.status}` }, { status: 404 });
      return new Response(res.body, { headers: { "content-type": res.headers.get("content-type") || "audio/mpeg", "cache-control": "private, max-age=3600" } });
    }
    if (req.method === "POST" && path === "/api/history") {
      const b = await req.json().catch(() => ({}));
      const cursor = typeof b?.cursor === "string" ? b.cursor.slice(0, 500) : null;
      return Response.json(await historyPage({ store: openStore(), env }, { cursor, days: Number(b?.days) || 60 }));
    }
    return new Response("not found", { status: 404 });
  } catch (err) {
    console.error("calls-api", err);
    return Response.json({ error: String((err as Error).message).slice(0, 200) }, { status: 502 });
  }
};

export const config: Config = { path: ["/api/audio/*", "/api/history"] };
