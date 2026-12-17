import type {Config} from "@netlify/functions";
import {requireUser} from "../lib/auth.mts";
import {bad,handle,HttpError,json} from "../lib/http.mts";
import {orderTrace} from "../lib/order-trace.mts";

export default handle(async req=>{
  await requireUser(req);
  if(req.method!=="GET")throw new HttpError(405,"method","Справката е само за преглед.");
  const params=new URL(req.url).searchParams;
  const account=params.get("account");
  if(!account||!/^act_[0-9]{3,30}$/.test(account))throw bad("account","Избери рекламен профил.");
  return json(await orderTrace(account,Number(params.get("days")??3)));
});
export const config:Config={path:"/api/order-trace"};
