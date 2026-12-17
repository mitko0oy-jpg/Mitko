import type {Config} from "@netlify/functions";
import {requireUser} from "../lib/auth.mts";
import {body,forbidden,getCookie,handle,json,notFound,sub} from "../lib/http.mts";
import {enterCompany,ENV_COMPANY} from "../lib/tenant.mts";
import {hlrSettings,manualCheck,hlrResult} from "../lib/phone-check.mts";

export default handle(async req=>{
  const parts=sub(req,"/api/phone-check");
  if(parts[0]==="result" && parts.length===2 && req.method==="GET"){
    enterCompany(ENV_COMPANY);
    return json(await hlrResult(parts[1],new URL(req.url).searchParams));
  }
  const user=await requireUser(req,["admin"]);
  if(!user.owner||!getCookie(req,"pr_s"))throw forbidden();
  if(parts.length===1 && parts[0]==="settings"){
    if(req.method==="GET")return json(await hlrSettings(user));
    if(req.method==="POST")return json(await hlrSettings(user,await body(req,1024)));
  }
  if(!parts.length && req.method==="POST")return json(await manualCheck(user,await body(req,1024)));
  throw notFound();
});
export const config:Config={path:["/api/phone-check","/api/phone-check/*"]};
