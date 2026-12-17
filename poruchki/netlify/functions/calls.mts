// Кол център (/kol-centar/): the AI agents' calls and the SMS to customers. See lib/calls.mts.
import { callControl } from "../lib/call-control.mts";
import type { Config } from "@netlify/functions";
import { requireUser } from "../lib/auth.mts";
import { training, callAudio, callDetail, callStats, listCalls, pullHistory, setHandled, smsList, supervisorReport } from "../lib/calls.mts";
import { bad, body, forbidden, handle, json, notFound, sub } from "../lib/http.mts";

const idOf = (v: unknown) => {
  const n = Number(v);
  if (!Number.isSafeInteger(n) || n <= 0) throw bad("id", "Няма такъв разговор.");
  return n;
};

export default handle(async (req) => {
  const user = await requireUser(req);
  const [what, action] = sub(req, "/api/calls/");
  const u = new URL(req.url).searchParams;

  if (what === "control" && !action) {
    if(req.method!=="POST")throw notFound();
    if(req.headers.get("sec-fetch-site")==="cross-site" || user.role!=="admin")throw forbidden();
    return json(await callControl(user,await body(req,2048)));
  }
  if (what === "training" && !action) {
    if(user.role!=="admin") throw bad("admin","Само собственикът може да провежда тестове.");
    if(req.method==="GET") return json(await training());
    if(req.method==="POST") return json(await training(await body(req)));
    throw notFound();
  }
  if (req.method === "GET") {
    if (!what) return json(await listCalls(u));
    if (what === "supervisor" && !action) return json(await supervisorReport(u));
    if (what === "stats") return json(await callStats(u));
    if (what === "sms") return json(await smsList(u));
    const id = idOf(what);
    if (action === "audio") return callAudio(id, req.headers.get("range"));
    if (!action) return json(await callDetail(id));
    throw notFound();
  }

  if (req.method !== "POST") throw notFound();
  const b = await body(req);
  // The history from ElevenLabs, one page at a time (the page keeps asking while `next_cursor` comes back).
  if (what === "history") {
    if (user.role !== "admin") throw bad("admin", "Само собственикът може да тегли историята.");
    return json(await pullHistory(b));
  }
  const id = idOf(what);
  if (action === "handled") return json(await setHandled(id, b.handled !== false, user.name || user.email));
  throw notFound();
});

export const config: Config = { path: ["/api/calls", "/api/calls/*"] };
