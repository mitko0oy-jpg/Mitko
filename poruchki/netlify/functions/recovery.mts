// Потвърждения на изоставени поръчки през Gmail. Само в сесията на собственика. Изпращане към BigArena само с изрично одобрение.
import type {Config} from "@netlify/functions";
import {requireUser} from "../lib/auth.mts";
import {handle,getCookie,sub,bad,body,forbidden,json,notFound} from "../lib/http.mts";
import {monthPreview,processMonth,savePlan,activate,approve,dismiss,recoveryDesk,runRecovery} from "../lib/recovery.mts";
import {startGoogle,finishGoogle,disableRecovery,unlink,verifyGmail,renewGoogle} from "../lib/recovery-mail.mts";

export default handle(async req=>{
  const user=await requireUser(req,["admin"]),session=getCookie(req,"pr_s");
  if(!user.owner||!session)throw forbidden("Нужен е вход като собственик.");
  const [route]=sub(req,"/api/recovery/");
  if(req.method==="GET"&&route==="callback"){
    let status="ok";
    try{await finishGoogle(new URL(req.url).searchParams,user.id,session);}
    catch{status="failed";}
    return new Response(null,{status:303,headers:{Location:"/nezavarsheni/?gmail="+status+"#recovery","Cache-Control":"no-store","Referrer-Policy":"no-referrer"}});
  }
  if(req.method==="GET"&&!route)return json(await recoveryDesk(),200,{"Cache-Control":"no-store"});
  if(req.method!=="POST")throw notFound();
  const b=await body(req);
  if(route==="connect")return json(await startGoogle(b,user.id,session));
  if(route==="renew")return json(await renewGoogle(user.id,session),200,{"Cache-Control":"no-store"});
  if(route==="verify")return json(await verifyGmail(),200,{"Cache-Control":"no-store"});
  if(route==="month-preview")return json(await monthPreview(b,session));
  if(route==="month-check")return json(await processMonth(b,session,false));
  if(route==="month-send")return json(await processMonth(b,session,true));
  if(route==="plan")await savePlan(b);
  else if(route==="on")await activate(b);
  else if(route==="off")await disableRecovery();
  else if(route==="unlink")await unlink();
  else if(route==="check")await runRecovery(Date.now()+18000,undefined,undefined,true);
  else if(route==="approve")return json(await approve(b,user));
  else if(route==="dismiss"&&Number.isSafeInteger(Number(b.id)))await dismiss(Number(b.id));
  else throw bad("action","Непознато действие.");
  return json({ok:true});
});
export const config:Config={path:["/api/recovery","/api/recovery/*"]};
