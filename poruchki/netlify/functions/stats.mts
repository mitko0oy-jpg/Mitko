import type { Config } from "@netlify/functions";
import { requireUser } from "../lib/auth.mts";
import { daysBetween, isDay } from "../lib/dates.mts";
import { bad, handle, json, notFound, str, sub } from "../lib/http.mts";
import { alerts, dashboard, summary } from "../lib/stats.mts";

export default handle(async (req) => {
  await requireUser(req);
  if (req.method !== "GET") throw notFound();
  const [what] = sub(req, "/api/stats");
  const u = new URL(req.url).searchParams;
  // A market (bg / abroad) or a country („SK“ – its shops).
  const r = u.get("region") || "";
  const region = ["bg", "abroad"].includes(r) || /^[A-Z]{2}$/.test(r) ? r : "";
  const courier = ["speedy", "econt", "other"].includes(u.get("courier") || "") ? String(u.get("courier")) : "";

  if (what === "summary") return json(await summary({ region, shop: str(u.get("shop"), 20) }));
  // The bell in the top bar: what is waiting for someone.
  if (what === "alerts") return json(await alerts());

  const from = u.get("from") || "";
  const to = u.get("to") || "";
  if (!isDay(from) || !isDay(to) || from > to) throw bad("period", "Избери период.");
  if (daysBetween(from, to) > 400) throw bad("period", "Периодът е твърде дълъг (до 400 дни).");
  return json(await dashboard({ from, to, region, shop: str(u.get("shop"), 20), courier }));
});

export const config: Config = { path: ["/api/stats", "/api/stats/*"] };
