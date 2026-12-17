import type { Config } from "@netlify/functions";
import { requireUser } from "../lib/auth.mts";
import { body, handle, HttpError, json } from "../lib/http.mts";
import { checkParcel, watchList } from "../lib/pickup-watch.mts";

export default handle(async req=>{
  await requireUser(req,["admin","staff"]);
  if(req.method==="GET") return json(await watchList());
  if(req.method==="POST") return json(await checkParcel(await body(req,2048)));
  throw new HttpError(405,"method","Неподдържана заявка.");
});
export const config:Config={path:"/api/pickup-watch"};
