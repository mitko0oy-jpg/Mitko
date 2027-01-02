import type { Config } from "@netlify/functions";
import { requireUser } from "../lib/auth.mts";
import { body, forbidden, getCookie, handle, HttpError, json, unauthorized } from "../lib/http.mts";
import { ENV_COMPANY } from "../lib/tenant.mts";
import { acceptsOwner } from "../lib/priority-rules.mts";
import { ownerView, soleOwner } from "../lib/priority-trial.mts";

export default handle(async req=>{
  // The owner feature is available only through the browser session.
  if(!getCookie(req,"pr_s"))throw unauthorized();
  const u=await requireUser(req,["admin"]);
  if(!acceptsOwner(u,ENV_COMPANY,await soleOwner()))throw forbidden();
  if(req.method==="GET")return json(await ownerView(u.id));
  if(req.method!=="POST")throw new HttpError(405,"method","Неподдържана заявка.");
  if(req.headers.get("sec-fetch-site")!=="same-origin" ||
     (req.headers.has("origin")&&req.headers.get("origin")!==new URL(req.url).origin)) throw forbidden();
  return json(await ownerView(u.id,await body(req,1024)));
});
export const config:Config={path:"/api/pickup-priorities"};
