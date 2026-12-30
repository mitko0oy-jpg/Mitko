// BigArena в Куриери: токен за всеки магазин (криптиран, не се връща към браузъра).
//   GET  /api/bigarena          – магазините и кой има токен (само последните 4 знака)
//   POST /api/bigarena/token    – { shop, token } (собственикът)
//   POST /api/bigarena/remove   – { shop, old? } (собственикът; old – само стария токен)
//   POST /api/bigarena/run      – „Обнови сега“
import type { Config } from "@netlify/functions";
import { requireUser } from "../lib/auth.mts";
import { baInfo, removeBaToken, runBigArena, saveBaToken } from "../lib/bigarena.mts";
import { hit } from "../lib/db.mts";
import { bad, body, handle, json, notFound, str, sub } from "../lib/http.mts";
import { apply } from "../lib/track.mts";

export default handle(async (req) => {
  const user = await requireUser(req);
  const [what = ""] = sub(req, "/api/bigarena/");

  if (req.method === "GET" && (what === "" || what === "info")) return json(await baInfo());
  if (req.method !== "POST") throw notFound();
  if (what === "run") {
    if (!(await hit(`ba-run:${user.id}`, 10, 600))) throw bad("rate", "Обновено е току-що. Изчакай няколко минути.");
    const result = await runBigArena(Date.now() + 8000, apply);
    return json({ result, ...(await baInfo()) });
  }
  if (what !== "token" && what !== "remove") throw notFound();
  if (user.role !== "admin") throw bad("admin", "Само собственикът може да слага токени на BigArena.");

  const b = await body(req);
  const shop = str(b.shop, 40);
  if (what === "token") await saveBaToken(shop, str(b.token, 2000));
  else await removeBaToken(shop, b.old === true);
  return json(await baInfo());
});

export const config: Config = { path: ["/api/bigarena", "/api/bigarena/*"] };
