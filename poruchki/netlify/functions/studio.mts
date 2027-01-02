import type {Config} from "@netlify/functions";
import {randomBytes} from "node:crypto";
import {requireUser} from "../lib/auth.mts";
import {handle,bad,forbidden,HttpError,json,body,getCookie,unauthorized,env} from "../lib/http.mts";
import {getSetting,one,q} from "../lib/db.mts";
import {companyId,cKey,ENV_COMPANY} from "../lib/tenant.mts";
import {soleOwner} from "../lib/priority-trial.mts";
import {acceptsOwner} from "../lib/priority-rules.mts";
import {studioResults} from "../lib/studio-results.mts";
import {languages,brands,readBrief,template,copyPlan,bind,organicLink,type Shelf} from "../lib/studio.mts";
import {studioModel,claudePlan} from "../lib/studio-ai.mts";
import {headlines} from "../lib/studio-news.mts";

const conflict=()=>new HttpError(409,"edition","Има по-нова версия. Изтегли черновата и презареди страницата.");
const view=(s:Shelf)=>({revision:s.revision,versions:s.versions.map(v=>({...v,
  organic:Object.fromEntries(["instagram","facebook","tiktok"].map(c=>[c,organicLink(v.brief,v.id,c)]))}))});
export default handle(async req=>{
  // A real authenticated owner session only, never the automation/master channel.
  if(!getCookie(req,"pr_s"))throw unauthorized();
  const me=await requireUser(req,["admin"]);
  if(!acceptsOwner(me,ENV_COMPANY,await soleOwner()))throw forbidden();
  const url=new URL(req.url);
  if(req.method!=="GET"&&req.method!=="POST")throw new HttpError(405,"method","Непозволен метод.");
  if(req.method==="POST"&&(req.headers.get("sec-fetch-site")!=="same-origin"||
    (req.headers.has("origin")&&req.headers.get("origin")!==url.origin)))throw forbidden();
  const key=cKey("owner-studio-v1");
  const prev=await getSetting<Shelf>(key);
  if(prev&&prev.owner!==me.id)throw forbidden();
  const shelf=prev??{owner:me.id,revision:0,versions:[]};
  const now=new Date();
  if(req.method==="GET"){
    switch(url.searchParams.get("view")){
      case null:return json({...view(shelf),brands,languages,model:env("ANTHROPIC_API_KEY")?studioModel():null});
      case "results":return json(await studioResults(now));
      case "organic":{
        const v=shelf.versions.find(x=>x.id===url.searchParams.get("id"));
        if(!v||!v.brief.link)throw bad("version","Избери записана версия с линк.");
        const rows=await q(`SELECT o.src->>'utm_source' AS channel, count(*)::int AS real,
             count(*) FILTER(WHERE o.stage='delivered')::int AS delivered,
             count(*) FILTER(WHERE o.stage='returned')::int AS returned
           FROM orders o JOIN shops s ON s.id=o.shop
           WHERE s.company_id=$1 AND o.ordered_at>=$2 AND o.ordered_at<=$3
           AND o.src->>'medium'=$4 AND o.src->>'utm_source' IN ('instagram','facebook','tiktok')
           AND o.src->>'fine' IN ('meta_org','tiktok_org')
           AND NOT (o.src ?| ARRAY['later','ad_conflict','ad','ad_id','extra_id','campaign','adset'])
           AND o.canceled_at IS NULL AND o.archived_at IS NULL AND o.block_state IS DISTINCT FROM 'blocked'
           AND o.dup_state IS DISTINCT FROM 'held' AND o.stage NOT IN ('canceled','abandoned','archived','duplicate')
           GROUP BY 1`,[companyId(),v.when,now,"organic_od"+v.id]);
        return json({from:v.when,to:now.toISOString(),rows});
      }
      default:throw bad("view","Непозната справка.");
    }
  }
  const input=await body(req,40000);
  if(input?.action==="news"){
    if(typeof input.brand!=="string"||!Object.hasOwn(brands,input.brand))throw bad("brand","Избери марка.");
    return json(await headlines(brands[input.brand as keyof typeof brands].search,now));
  }
  if(input?.action==="plan")return json({plan:template(readBrief(input.brief),input.wolf===true)});
  if(input?.action==="claude")return json({plan:await claudePlan(readBrief(input.brief),input.consent)});
  if(input?.revision!==shelf.revision)throw conflict();
  const next:Shelf={...shelf,revision:shelf.revision+1};
  if(input.action==="save"){
    const brief=readBrief(input.brief);
    const plan=copyPlan(brief,input.plan);
    if(shelf.versions.length>=50)throw bad("limit","Има 50 версии. Изтегли черновата преди да продължиш.");
    const version={id:randomBytes(8).toString("hex"),when:now.toISOString(),brief,plan,ad:null};
    next.versions=[version,...shelf.versions];
  }else if(input.action==="bind"){
    const ads=input.key===null?[]:(await studioResults(now)).ads;
    next.versions=bind(shelf,input.id,input.key,ads);
  }else throw bad("action","Непознато действие.");
  const updated=JSON.stringify(next);
  const saved=prev
    ?await one("UPDATE settings SET value=$3::jsonb,updated_at=now() WHERE key=$1 AND value::jsonb=$2::jsonb RETURNING key",
      [key,JSON.stringify(prev),updated])
    :await one("INSERT INTO settings (key,value,updated_at) VALUES ($1,$2::jsonb,now()) ON CONFLICT (key) DO NOTHING RETURNING key",[key,updated]);
  if(!saved)throw conflict();
  return json(view(next));
});
export const config:Config={path:"/api/studio"};
