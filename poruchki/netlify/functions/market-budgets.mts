import type { Config } from "@netlify/functions";
import { requireUser } from "../lib/auth.mts";
import { bad, handle, HttpError, json } from "../lib/http.mts";
import { marketReport } from "../lib/market-budgets.mts";

// Dedicated read-only report. Account ownership and access to a second
// profile are checked against the signed-in user's company by marketReport.
function account(id:string|null){
  if(!id||!/^act_[0-9]{3,30}$/.test(id))throw bad("account","Избери рекламен профил.");
  return id;
}
export default handle(async req=>{
  const user=await requireUser(req);
  if(req.method!=="GET")throw new HttpError(405,"method","Справката е само за преглед.");
  const params=new URL(req.url).searchParams;
  const peer=params.get("peer");
  return json(await marketReport(account(params.get("account")),peer?account(peer):"",user.role==="admin"));
});
export const config:Config={path:"/api/market-budgets"};
