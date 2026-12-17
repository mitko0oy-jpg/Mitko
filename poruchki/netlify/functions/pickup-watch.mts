import type { Config } from "@netlify/functions";
import { requireUser } from "../lib/auth.mts";
import { body, handle, HttpError, json } from "../lib/http.mts";
import { agentReady } from "../lib/calls.mts";
import { pilot } from "../lib/pickup-pilot.mts";
import { checkParcel, watchList } from "../lib/pickup-watch.mts";

export default handle(async req=>{
  const user=await requireUser(req,["admin","staff"]);
  if(req.method==="GET") return json({...await watchList(),canTest:user.role==="admin"&&agentReady()});
  if(req.method==="POST") {
    const input=await body(req,2048);
    if(["testPreview","testDial","demoPreview","demoDial"].includes(input?.action)){
      if(req.headers.get("sec-fetch-site")==="cross-site")throw new HttpError(403,"origin","Влез през OrderDesk.");
      return json(await pilot(input,user));
    }
    return json(await checkParcel(input));
  }
  throw new HttpError(405,"method","Неподдържана заявка.");
});
export const config:Config={path:"/api/pickup-watch"};
