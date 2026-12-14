import type { Config } from "@netlify/functions";
import {requireUser} from "../lib/auth.mts";
import {getSetting,q} from "../lib/db.mts";
import {body,forbidden,getCookie,handle,json,notFound} from "../lib/http.mts";
import {tiers,packages} from "../lib/plan-policy.mts";
import {activeCount,planFor,requestPlan} from "../lib/plans.mts";

export default handle(async req=>{
  const u=await requireUser(req,["admin"]);
  if(req.method==="POST") {
    if(!getCookie(req,"pr_s") || u.owner) throw forbidden();
    const b=await body(req);
    await requestPlan(u.company,b.plan,u.id);
  } else if(req.method!=="GET") throw notFound();
  const [current,active,pending]=await Promise.all([
    planFor(u.company),activeCount(q,u.company),getSetting("tier_request@"+u.company)
  ]);
  return json({current,active,pending,tiers,packages});
});
export const config:Config={path:"/api/plans"};
