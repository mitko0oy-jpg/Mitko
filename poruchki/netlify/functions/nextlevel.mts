// Next Level (фулфилмънтът за чужбина) в Куриери: връзка с App ID + Secret, състояние и „Обнови сега“.
import type { Config } from "@netlify/functions";
import { requireUser } from "../lib/auth.mts";
import { hit } from "../lib/db.mts";
import { bad, body, handle, json, notFound, str, sub } from "../lib/http.mts";
import { abroadNotFound, forgetNl, nlInfo, runNextLevel, saveNl } from "../lib/nextlevel.mts";
import { apply } from "../lib/track.mts";

async function info() {
  return { ...(await nlInfo()), waiting: (await abroadNotFound())?.n ?? 0 };
}

export default handle(async (req) => {
  const user = await requireUser(req);
  const [what = ""] = sub(req, "/api/nextlevel/");

  if (req.method === "GET" && (what === "" || what === "info")) return json(await info());
  if (req.method !== "POST") throw notFound();

  if (what === "connect" || what === "disconnect") {
    if (user.role !== "admin") throw bad("admin", "Само собственикът може да свързва Next Level.");
    if (what === "disconnect") await forgetNl();
    else {
      const b = await body(req);
      await saveNl(str(b.appId, 200), str(b.secret, 500));
    }
    return json(await info());
  }

  if (what === "run") {
    if (!(await hit(`nl-run:${user.id}`, 10, 600))) throw bad("rate", "Обновено е току-що. Изчакай няколко минути.");
    const r = await runNextLevel(Date.now() + 8000, apply);
    return json({ result: r, ...(await info()) });
  }
  throw notFound();
});

export const config: Config = { path: ["/api/nextlevel", "/api/nextlevel/*"] };
