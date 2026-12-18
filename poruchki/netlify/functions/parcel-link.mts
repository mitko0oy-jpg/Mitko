import type { Config } from "@netlify/functions";
import { createHash } from "node:crypto";
import { hit } from "../lib/db.mts";
import { clientIp } from "../lib/http.mts";
import { parcelDestination } from "../lib/parcel-link.mts";

// Public, read-only tracking. No session required and no analytics on redirects.
const headers = {
  "cache-control":"private, no-store, max-age=0",
  "referrer-policy":"no-referrer",
  "x-robots-tag":"noindex, nofollow, noarchive",
  "x-content-type-options":"nosniff",
  "content-type":"text/plain; charset=utf-8"
};
export default async function parcel(req:Request, ctx:any) {
  const answer=(status:number,message:string) => new Response(req.method==="HEAD"?null:message,{status,headers});
  const missing=()=>answer(404,"Линкът за проследяване е невалиден или е изтекъл. Свържете се с магазина.");
  if(req.method!=="GET"&&req.method!=="HEAD")return answer(405,"Неподдържана заявка.");
  const match=/^\/t\/([A-Za-z0-9]{12})\/?$/.exec(new URL(req.url).pathname);
  if(!match)return missing();
  try {
    const key=createHash("sha256").update(clientIp(req,ctx)).digest("hex").slice(0,24);
    if(!await hit("parcel-link:"+key,90,60))return answer(429,"Опитайте отново след минута.");
    const target=await parcelDestination(match[1]);
    if(!target)return missing();
    return new Response(null,{status:302,headers:{...headers,location:target}});
  } catch {
    return answer(503,"Проследяването временно не е достъпно. Опитайте отново след малко.");
  }
}
export const config:Config={path:"/t/*"};
