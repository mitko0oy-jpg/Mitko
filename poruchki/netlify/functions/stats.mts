import type { Config } from "@netlify/functions";
import { requireUser } from "../lib/auth.mts";
import { daysBetween, isDay } from "../lib/dates.mts";
import { bad, handle, json, notFound, str, sub } from "../lib/http.mts";
import { marketReport } from "../lib/market-report.mts";
import { alerts, dashboard, summary } from "../lib/stats.mts";

export default handle(async (req) => {
  const {plan,role}=await requireUser(req);
  if (req.method !== "GET") throw notFound();
  const [what] = sub(req, "/api/stats");
  const u = new URL(req.url).searchParams;
  // A market (bg / abroad) or a country („SK“ – its shops).
  const r = u.get("region") || "";
  const region = ["bg", "abroad"].includes(r) || /^[A-Z]{2}$/.test(r) ? r : "";
  const courier = ["speedy", "econt", "other"].includes(u.get("courier") || "") ? String(u.get("courier")) : "";

  if (what === "summary") return json(await summary({ region, courier, shop: str(u.get("shop"), 20) },plan.level>=3));
  // The bell in the top bar: what is waiting for someone.
  if (what === "alerts") {
    const data=await alerts();
    for(const group of [data,data.day]){
      if(plan.level<4) Object.assign(group,{ai:0,calls:0,chats:0});
      if(plan.level<2) Object.assign(group,{leads:0});
    }
    return json(data);
  }

  const from = u.get("from") || "";
  const to = u.get("to") || "";
  if (!isDay(from) || !isDay(to) || from > to) throw bad("period", "Избери период.");
  if (daysBetween(from, to) > 400) throw bad("period", "Периодът е твърде дълъг (до 400 дни).");
  const filter={ from, to, region, shop: str(u.get("shop"), 20), courier };
  const bank=plan.level>=3 && role==="admin";
  if(what==="markets")return json(await marketReport(filter,plan.level>=3,bank,u.get("mode")==="abroad"));
  const data=await dashboard(filter,bank);
  if(plan.level<3) return json({...data, sources:{...data.sources,meta:[]}, profit:undefined,costs:undefined,prev:{...data.prev,costs:undefined}});
  return json(data);
});

export const config: Config = { path: ["/api/stats", "/api/stats/*"] };
