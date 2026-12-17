// Explain the manager's linked orders, day for day. Only the stored source
// can confirm a sale. Supplemental evidence never enters attribution or CPA.
import {matcher} from "./ads.mts";
import {adTag,exactAd} from "./ad-source.mts";
import {q,one} from "./db.mts";
import {companyId,shopScopeSql} from "./tenant.mts";
import {HttpError} from "./http.mts";
import {sofiaDay,addDays} from "./dates.mts";
import {srcOf} from "./attribution.mts";
import {getRates,rateFor} from "./fx.mts";

type Obj=Parameters<typeof matcher>[0][number]&{status:string;effective_status:string};
type Sale={day:string;shop:string;order_no:string;src:any;recorded?:string[];forms?:any[]};
type Stat={ad_id:string;spend:number};
const numberId=(v:unknown)=>typeof v==="string"&&/^\d{3,30}$/.test(v);
const trackingKeys=["od_ad","ad_id","utm_id","utm_content","utm_term","utm_campaign"];
const parts=["extra_id","ad_id","ad","adset","campaign"];
const num=(n:number)=>Math.round(n*100)/100;

export function tracePeriod(days:number,now=Date.now()){
  if(![3,7,30].includes(days))throw new HttpError(400,"days","Избери 3, 7 или 30 дни.");
  const to=addDays(sofiaDay(now),-1);
  return {from:addDays(to,1-days),to};
}

// Never export query strings. The only copyable value is a constant suffix
// for the URL parameters field. Do not repair fixed or conflicting IDs by appending.
export function checkParams(ad:Obj,known:Set<string>){
  const tags=String(ad.tags||"").replace(/^[?&]/,""), base=String(ad.link||"").split("#")[0];
  const qs=new URLSearchParams([base.includes("?")?base.slice(base.indexOf("?")+1):"",tags].join("&"));
  const tag=adTag(ad.id,ad.link,ad.tags,known);
  const review={state:"review",suffix:"",field:""};
  if([...qs.keys()].some(k=>trackingKeys.includes(k.toLowerCase())&&k!==k.toLowerCase()))return review;
  for(const key of [...trackingKeys,"utm_source","utm_medium"]){
    const values=qs.getAll(key).map(v=>v.trim());
    if(new Set(values).size>1||values.length>1)return review;
    if((key==="od_ad"||key==="ad_id")&&values.length&&!["{{ad.id}}",ad.id].includes(values[0]))return review;
    if(trackingKeys.includes(key)&&values.some(v=>known.has(v)&&v!==ad.id))return review;
  }
  const source=(qs.get("utm_source")||"").trim();
  if(!/^https?:\/\//i.test(base)||tags.includes("#")||tags.includes("?")||
    (qs.has("utm_source")&&!/^(?:(?:facebook|meta|fb|instagram|ig)(?:$|[ _/-])|\{\{site_source_name\}\}$)/i.test(source))||
    qs.has("gclid")||qs.has("ttclid"))return review;
  if(tag)return {state:"tagged",suffix:"",field:tag};
  if([...qs.values()].some(v=>/\{\{\s*ad\.id\s*\}\}/i.test(v)))return review;
  return {state:"missing",suffix:(tags&&!tags.endsWith("&")?"&":"")+"od_ad={{ad.id}}",field:""};
}

function extraEvidence(o:Sale,object:Obj,objects:Map<string,Obj>,known:Set<string>){
  // No matching by phone, email, first touch, previous visits or a repeated ad name.
  const ids=new Set<string>();
  const add=(id:string)=>{if(known.has(id))ids.add(id)};
  for(const id of o.recorded||[])add(id);
  const forms=o.forms||[];
  if(forms.length>1)return {kind:"ambiguous",id:""};
  if(forms.length){
    const form=srcOf(forms[0]);
    if(form.ad_conflict||form.later||form.channel!=="meta"||form.fine!=="meta_ads")return {kind:"ambiguous",id:""};
    for(const key of parts)add(String(form[key]||"").trim());
  }
  if(!ids.size)return {kind:"none",id:""};
  if(ids.size!==1)return {kind:"ambiguous",id:""};
  const id=[...ids][0],ad=objects.get(id)!;
  const matches=(target:Obj)=>target.account_id===ad.account_id&&
    (target.level==="ad"?target.id===id:target.level==="adset"?target.id===ad.adset_id:target.id===ad.campaign_id);
  if(!matches(object)||ad.status==="ARCHIVED")return {kind:"ambiguous",id:""};
  for(const key of parts){
    const other=objects.get(String(o.src[key]||"").trim());
    if(other&&!matches(other))return {kind:"ambiguous",id:""};
  }
  return {kind:o.recorded?.includes(id)?"store":"form",id};
}

export function traceOrders(account:string,all:Obj[],sales:Sale[],stats:Stat[],rate:number|null){
  const objects=new Map(all.map(a=>[a.id,a]));
  const known=new Set(all.filter(a=>a.level==="ad").map(a=>a.id));
  const match=matcher(all);
  const own=(obj?:Obj)=>!!obj&&obj.account_id===account;
  const represented=(obj:Obj)=>{
    const current=(o:Obj|undefined,level:string)=>own(o)&&o?.level===level&&o?.status!=="ARCHIVED";
    if(!current(obj,obj.level))return false;
    const set=obj.level==="ad"?objects.get(obj.adset_id):obj;
    return obj.level==="campaign"||!!set&&current(set,"adset")&&current(objects.get(set.campaign_id),"campaign");
  };
  const counts={exact:0,label:0,adset:0,campaign:0};
  const excluded={conflict:0,older:0,archived:0};
  const evidence={store:0,form:0,ambiguous:0,none:0};
  const signals=new Map<string,number>(),partial=new Map<string,number>();
  const orders=[];
  for(const o of sales){
    const src=o.src;
    if(src?.channel!=="meta")continue;
    const direct=new Set(parts.map(k=>String(src[k]||"").trim()).filter(id=>known.has(id)));
    if(src.ad_conflict||direct.size>1||src.later||src.fine&&src.fine!=="meta_ads"){
      if([...direct].some(id=>own(objects.get(id))))excluded[src.ad_conflict||direct.size>1?"conflict":"older"]++;
      continue;
    }
    const hit=match(src);
    const obj=hit?.ad||hit?.adset||hit?.campaign;
    if(!obj||!own(obj))continue;
    if(!represented(obj as Obj)){excluded.archived++;continue}
    const kind=hit?.ad?(exactAd(src,known)===obj.id?"exact":"label"):hit?.adset?"adset":"campaign";
    counts[kind]++;
    const extra=kind==="exact"?{kind:"direct",id:""}:extraEvidence(o,obj as Obj,objects,known);
    if(kind!=="exact"){
      evidence[extra.kind as keyof typeof evidence]++;
      partial.set(obj.id,(partial.get(obj.id)||0)+1);
    }
    const status=kind==="exact"?"direct":kind==="label"?(
      String(src.ad||"").trim().toLowerCase()===obj.name.trim().toLowerCase()?"name":"label"
    ):kind;
    signals.set(status,(signals.get(status)||0)+1);
    orders.push({day:o.day,shop:o.shop,number:o.order_no,kind:status,name:obj.name,id:obj.id,evidence:extra.kind,candidate:extra.id});
  }
  const spend=new Map(stats.map(s=>[s.ad_id,s.spend]));
  const active=all.filter(a=>own(a)&&a.level==="ad"&&a.effective_status==="ACTIVE"&&represented(a));
  const repairs=active.map(a=>({id:a.id,name:a.name,group:objects.get(a.adset_id)?.name||"",
    related:partial.get(a.id)||0,spend:rate?num((spend.get(a.id)||0)/rate):null,
    ...checkParams(a,known)}))
    .filter(x=>x.state!=="tagged"||x.related)
    .sort((a,b)=>b.related-a.related||(b.spend||0)-(a.spend||0)||a.id.localeCompare(b.id));
  return {counts,excluded,evidence,linked:orders.length,active:active.length,byName:signals.get("name")||0,
    byLabel:signals.get("label")||0,repairs,orders:orders.sort((a,b)=>Number(a.kind==="direct")-Number(b.kind==="direct"))};
}

// Only allowlisted numeric fields from a store order. Never select its raw data.
const numericFields=trackingKeys.flatMap(key=>["o.raw","(o.raw->'utm')"].map(json=>
  `CASE WHEN jsonb_typeof(${json}->'${key}')='string' AND ${json}->>'${key}' ~ '^[0-9]{3,30}$' THEN ${json}->>'${key}' END`)).join(",");
export async function orderTrace(account:string,days:number,now=Date.now()){
  const co=companyId(),{from,to}=tracePeriod(days,now);
  const acc=await one<any>("SELECT id,name,currency,synced_at,last_error FROM meta_accounts WHERE company_id=$1 AND id=$2",[co,account]);
  if(!acc)throw new HttpError(404,"account","Профилът не е намерен.");
  const [all,sales,stats,fx]=await Promise.all([
    q<Obj>(`SELECT id,level,account_id,name,status,effective_status,coalesce(adset_id,'') AS adset_id,
        coalesce(campaign_id,'') AS campaign_id,coalesce(info->>'link','') AS link,coalesce(info->>'url_tags','') AS tags
        FROM meta_objects WHERE company_id=$1`,[co]),
    q<Sale>(`WITH cohort AS (
        SELECT o.id,o.ordered_at,o.shop,o.order_no,o.lead_id,o.source,o.mk,
          o.src - ARRAY['first','trail','ad_path','page','path'] AS src,
          array_remove(ARRAY[${numericFields}],NULL) AS recorded
        FROM orders o JOIN shops sh ON sh.id=o.shop
        WHERE sh.company_id=$1 ${shopScopeSql("o.shop")} AND o.src->>'channel'='meta'
          AND o.archived_at IS NULL AND o.stage NOT IN ('canceled','abandoned','duplicate','archived')
          AND o.ordered_at>=($2::date::timestamp AT TIME ZONE 'Europe/Sofia')
          AND o.ordered_at<(($3::date+1)::timestamp AT TIME ZONE 'Europe/Sofia')
      ), forms AS (
        SELECT o.id,l.id AS lid,l.shop,l.sid,l.utm,count(*) OVER(PARTITION BY l.id) AS uses
        FROM cohort o JOIN leads l ON l.shop=o.shop AND NOT l.known AND
          (l.id=o.lead_id OR l.order_id=o.id OR
            (o.source='shop' AND o.mk ? 'at' AND (o.mk ? 'fbp' OR o.mk ? 'fbc') AND l.mk=o.mk
             AND l.first_at BETWEEN o.ordered_at-interval '1 day' AND o.ordered_at+interval '10 minutes'
             AND l.last_at<=o.ordered_at+interval '10 minutes'))
      ), details AS (
        SELECT f.id,jsonb_agg(CASE WHEN f.uses=1 THEN jsonb_build_object('utm',f.utm,
          'vutm',v.utm,'vsource',v.source) ELSE '{"utm":{"conflict":true}}'::jsonb END) AS forms
        FROM forms f LEFT JOIN visits v ON v.shop=f.shop AND v.sid=f.sid GROUP BY f.id
      )
      SELECT o.shop,o.order_no,(o.ordered_at AT TIME ZONE 'Europe/Sofia')::date::text AS day,
        o.src,o.recorded,d.forms FROM cohort o LEFT JOIN details d ON d.id=o.id ORDER BY o.ordered_at DESC,o.id DESC`,[co,from,to]),
    q<Stat>(`SELECT ad_id,sum(spend)::float AS spend FROM meta_stats
      WHERE company_id=$1 AND account_id=$2 AND day BETWEEN $3::date AND $4::date GROUP BY ad_id`,[co,account,from,to]),
    getRates()
  ]);
  const currency=String(acc.currency||"").toUpperCase();
  const valid=currency==="EUR"||(Number(fx.rates[currency])>0&&fx.date&&fx.date>=addDays(sofiaDay(now),-7));
  const stale=!!acc.last_error||!acc.synced_at||now-Date.parse(acc.synced_at)>3*3600000;
  return {account,name:acc.name,from,to,days,stale,...traceOrders(account,all,sales,stats,valid&&!stale?rateFor(currency,fx):null)};
}
