import type {Config} from "@netlify/functions";
import {requireUser} from "../lib/auth.mts";
import {bad,body,handle,HttpError,json} from "../lib/http.mts";
import {visualReview} from "../lib/visual-review.mts";

export default handle(async req=>{
  const generate=req.method==="POST";
  const user=await requireUser(req,generate?["admin"]:["admin","staff"]);
  if(!generate&&req.method!=="GET")throw new HttpError(405,"method","Неподдържана заявка.");
  const params=generate?await body(req,512):Object.fromEntries(new URL(req.url).searchParams);
  if(!params||typeof params!=="object"||Object.keys(params).some(k=>k!=="account"&&k!=="ad"))
    throw bad("request","Избери само профил и реклама.");
  return json(await visualReview(params.account,params.ad,generate,user.role==="admin"));
});
export const config:Config={path:"/api/visual-review"};
