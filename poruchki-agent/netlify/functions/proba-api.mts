// The browser test page (/proba/, lib/proba.mjs). Every request needs the key from the Telegram link
// (/proba): Authorization: Bearer <key>. Anything else gets 404.
//   GET  /api/proba/options          products, deliveries, voices, the sample order
//   POST /api/proba/preview  {order} what the agent will say for this order
//   POST /api/proba/start    {order} a WebRTC token + the same script, sentences and voice as a real call
//   POST /api/proba/started  {conversationId, persona, label}
//   GET  /api/proba/calls            the last test conversations
//   GET  /api/proba/audio/<id>       a test conversation's recording
import type { Config } from "@netlify/functions";
import { env } from "../../lib/config.mjs";
import { openStore, getSettings } from "../../lib/store.mjs";
import { startData, outboundScriptLoader } from "../../lib/callback.mjs";
import { getLessons } from "../../lib/coach.mjs";
import { audioOf } from "../../lib/calls-push.mjs";
import {
  checkProbaKey,
  probaOptions,
  probaOrder,
  probaPreview,
  probaAllowed,
  countProba,
  rememberProba,
  probaIds,
  probaCall,
  conversation,
  conversationToken,
  sdkOverrides,
} from "../../lib/proba.mjs";

let loader: ReturnType<typeof outboundScriptLoader> | null = null;
const json = (data: unknown, status = 200) => Response.json(data, { status, headers: { "cache-control": "no-store" } });

export default async (req: Request) => {
  const key = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  if (!checkProbaKey(env("TOOLS_SECRET"), key)) return new Response("not found", { status: 404 });
  const path = new URL(req.url).pathname.replace(/\/$/, "");
  const store = openStore();
  const apiKey = env("ELEVENLABS_API_KEY") || "";
  loader ??= outboundScriptLoader({ apiKey, agentId: env("EL_AGENT_ID"), store });
  const opts = { shopName: env("SHOP_NAME") || undefined, deliveryDays: env("DELIVERY_DAYS") || undefined };
  try {
    if (req.method === "GET" && path === "/api/proba/options") return json(probaOptions());

    if (req.method === "POST" && (path === "/api/proba/preview" || path === "/api/proba/start")) {
      const body = await req.json().catch(() => ({}));
      const { variables } = probaOrder(body?.order || {}, opts);
      const script = await loader().catch(() => null);
      if (path === "/api/proba/preview") return json(probaPreview(variables, script?.firstMessage || ""));

      const blocked = await probaAllowed(store);
      if (blocked) return json({ error: blocked }, 429);
      const inboundAgentId = env("EL_INBOUND_AGENT_ID");
      if (!apiKey || !inboundAgentId) return json({ error: "Липсва ключът или входящият агент на ElevenLabs." }, 500);
      const settings = await getSettings(store).catch(() => ({}) as Record<string, string>);
      const aleksandraVoiceId = (settings as { aleksandraVoiceId?: string }).aleksandraVoiceId ?? env("ALEKSANDRA_VOICE_ID") ?? "";
      if (variables.persona === "aleksandra" && !aleksandraVoiceId) return json({ error: "Александра няма избран глас (/aleksandra в Telegram)." }, 400);
      // Exactly what a real order-confirmation call gets through the Zadarma callback.
      const start = await startData({
        pending: { variables, agentId: "", script: "" },
        pickKey: "proba",
        outboundScript: loader,
        lessons: await getLessons(store).catch(() => []),
        aleksandraVoiceId,
      });
      if (!start.conversation_config_override?.agent) return json({ error: "Сценарият на Елена не можа да се прочете от ElevenLabs." }, 502);
      const token = await conversationToken({ apiKey, agentId: inboundAgentId });
      await countProba(store);
      return json({ token, overrides: sdkOverrides(start), dynamicVariables: start.dynamic_variables, persona: start.dynamic_variables.persona });
    }

    if (req.method === "POST" && path === "/api/proba/started") {
      const b = await req.json().catch(() => ({}));
      return json({ ok: await rememberProba(store, b || {}) });
    }

    if (req.method === "GET" && path === "/api/proba/calls") {
      const recs = await probaIds(store);
      const calls = await Promise.all(recs.map(async (r) => probaCall(r, await conversation({ apiKey, id: r.id }).catch(() => null))));
      return json({ calls });
    }

    if (req.method === "GET" && path.startsWith("/api/proba/audio/")) {
      const id = decodeURIComponent(path.slice("/api/proba/audio/".length));
      // Only our own test conversations.
      if (!(await probaIds(store, 50)).some((r) => r.id === id)) return new Response("not found", { status: 404 });
      const res = await audioOf({ env }, id);
      if (!res.ok || !res.body) return json({ error: `ElevenLabs ${res.status}` }, 404);
      return new Response(res.body, { headers: { "content-type": res.headers.get("content-type") || "audio/mpeg", "cache-control": "private, max-age=3600" } });
    }
    return new Response("not found", { status: 404 });
  } catch (err) {
    console.error("proba-api", err);
    return json({ error: String((err as Error).message).slice(0, 200) }, 502);
  }
};

export const config: Config = { path: ["/api/proba/*"] };
