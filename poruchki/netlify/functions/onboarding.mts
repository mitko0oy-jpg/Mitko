// Setup is admin-only. All signed-in roles can ask for support. No external keys.
import type {Config} from "@netlify/functions";
import {requireUser} from "../lib/auth.mts";
import {body,bad,env,forbidden,getCookie,handle,json,notFound,str,sub,tooMany} from "../lib/http.mts";
import {hit,setSetting} from "../lib/db.mts";
import {cleanDraft,connectService,connectShop,entry,guideKey,saveProgress,snapshot} from "../lib/onboarding.mts";
import {inspectStore} from "../lib/onboarding-site.mts";
import {answerSetup,helpQuestion} from "../lib/onboarding-ai.mts";
import {support} from "../lib/support.mts";

export default handle(async req=>{
  const [route,extra]=sub(req,"/api/onboarding");
  const user=await requireUser(req,route==="support"?["admin","staff","partner"]:["admin"]);
  if(!getCookie(req,"pr_s")||(user.shops&&route!=="support"))throw forbidden();
  if(extra)throw notFound();
  if(req.method==="GET"&&!route)return json(await snapshot(user));
  if(req.method==="GET"&&route==="entry")return json(await entry(user));
  if(req.method!=="POST")throw notFound();
  const b=await body(req,12000);
  if(!b||typeof b!=="object"||Array.isArray(b))throw bad("body","Провери полетата.");
  if(route==="support")return json(await support(user,b));
  if(route==="progress")return json({progress:await saveProgress(user,b)});
  if(route==="guide"){
    await setSetting(guideKey(user),true);
    return json({ok:true});
  }
  if(!await hit("setup-v1:"+user.company+":"+user.id+":"+route,(route==="inspect"||route==="help")?24:15,600))throw tooMany();
  switch(route){
    case "inspect":return json(await inspectStore(b.domain));
    case "store":{
      const origin=new URL(env("URL")||req.url).origin;
      return json(await connectShop(b,origin));
    }
    case "connect":return json(await connectService(user,b));
    case "help":{
      const question=helpQuestion(b.question);
      const s=await snapshot(user), d=cleanDraft({market:b.market,step:b.step,payment:b.payment});
      const shop=s.shops.find(x=>x.id===str(b.shop,20));
      return json(await answerSetup(question,d.step,d.market,{...s.statuses,bigarena:shop?.bigarena||"missing",store:shop?.failed?"error":shop?.keyed?"configured":"missing"},d.payment));
    }
    default:throw notFound();
  }
});
export const config:Config={path:["/api/onboarding","/api/onboarding/*"]};
