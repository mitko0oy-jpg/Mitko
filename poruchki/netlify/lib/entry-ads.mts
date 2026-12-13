// An observed first visit is a separate role. Never add these counts to
// purchases, CPA, profit or a decision to spend more.
import {q} from "./db.mts";
import {companyId} from "./tenant.mts";
import {addDays,sofiaDay} from "./dates.mts";
import {applicable,readBook} from "./business-memory.mts";
import {adTag,exactAd} from "./ad-source.mts";

type Ad={id:string;account_id:string;changed?:string;name:string;tags?:string;link?:string;active?:boolean};
function empty(){
  return {first:0,assists:0,otherAd:0,otherChannel:0,unclear:0,delivered:0,returned:0,
    manual:false,hold:false,review:false,captured:0,single:0,tag:"",closers:[] as {id:string;name:string;orders:number}[]};
}
export type Entry=ReturnType<typeof empty>;

export function entryRoles(ads:Ad[],account:string,orders:any[],locks:string[]){
  const known=new Set(ads.map(a=>a.id));
  const own=new Map(ads.filter(a=>a.account_id===account).map(a=>[a.id,a]));
  const roles=new Map<string,Entry>();
  const row=(id:string)=>{
    if(!roles.has(id))roles.set(id,empty());
    return roles.get(id)!;
  };
  for(const id of locks) if(own.has(id))row(id).manual=true;
  const seen=new Set<string>();
  for(const o of orders){
    const src=o.src,first=src?.first;
    if(!o.id||seen.has(String(o.id))||first?.fine!=="meta_ads"||o.archived_at||
       ["abandoned","duplicate","canceled","archived"].includes(o.stage))continue;
    const time=Date.parse(first.at),end=new Date(o.ordered_at).getTime();
    if(!Number.isFinite(time)||!Number.isFinite(end)||time>end||end-time>30*86400e3)continue;
    // Older orders kept only the campaign. Recover the ID only from a single
    // unambiguous original form trail with the same first-visit timestamp.
    const u=o.legacy;
    const stored=u?{ad_id:u.id,ad:u.n,adset:u.t,campaign:first.campaign}:first;
    let id=exactAd(stored,known);
    // On older one-visit orders the same session opened and closed the sale.
    // Never use this inference when there are two visits or a carried-over tag.
    const single=src.touches===1 && src.fine==="meta_ads" && !src.later;
    if(single&&!first.captured&&!id && ![stored.ad_id,stored.ad,stored.adset,stored.campaign].some(x=>known.has(String(x||"").trim())))
      id=exactAd(src,known);
    if(single&&exactAd(src,known)&&id!==exactAd(src,known))continue;
    const ad=own.get(id);
    if(!ad||ad.changed&&sofiaDay(time)<=ad.changed)continue;
    seen.add(String(o.id));
    const r=row(id);
    r.first++;
    if(single)r.single++;
    if(first.captured)r.captured++;
    if(!(Number(src.touches)>1))continue;
    const paid=src.fine==="meta_ads" && !src.later;
    const last=paid?exactAd(src,known):"";
    if(last===id)continue;
    if(last){
      r.otherAd++;
      if(own.has(last)){
        const pair=r.closers.find(c=>c.id===last);
        if(pair)pair.orders++;
        else r.closers.push({id:last,name:own.get(last)!.name.slice(0,120),orders:1});
      }
    } else if(!paid && src.fine && !["unknown","before","meta_ads"].includes(src.fine)){
      r.otherChannel++;
    } else {
      r.unclear++;
      continue;
    }
    r.assists++;
    if(o.stage==="delivered")r.delivered++;
    if(o.stage==="returned")r.returned++;
  }
  for(const ad of own.values()){
    const tag=adTag(ad.id,ad.link,ad.tags);
    // Missing tags or alternate tags that the first-visit trail has not
    // observed yet require manual review, not credit as an assisting ad.
    const check=!tag||(!["utm_id","ad_id"].includes(tag)&&!roles.get(ad.id)?.captured);
    if(roles.has(ad.id) || ad.active){
      const r=row(ad.id);
      r.tag=tag;
      r.review=check;
    }
  }
  for(const r of roles.values()){
    r.closers=r.closers.sort((a,b)=>b.orders-a.orders).slice(0,3);
    // One observed hand-off is enough to require human review, never enough
    // to declare incremental profit. Unclear exits are reported separately.
    r.hold=r.manual || r.assists>0 || r.unclear>0;
  }
  return roles;
}

export const checkEntry="Не е потвърден номерът при първото посещение. Провери проследяването и реши ръчно. Автоматичното спиране и замяна са блокирани.";
export function entryReason(r:Entry){
  if (!r.hold && r.review)return checkEntry;
  return [r.manual?"Ръчна защита.":"",r.assists?"Първи контакт при "+r.assists+" поръчки с друг финал за 30 дни. Взети "+r.delivered+", върнати "+r.returned+".":"",
    r.unclear?"Неясен последен контакт при "+r.unclear+" повторни посещения.":"",
    "Без автоматично спиране или замяна. Провери разхода и доставките."].filter(Boolean).join(" ");
}

export async function entryReport(account:string,today:string){
  const co=companyId();
  const [book,ads,orders]=await Promise.all([
    readBook(account),
    q<Ad>(`SELECT a.id,a.account_id,a.name,a.effective_status='ACTIVE' AS active,
       a.info->>'url_tags' AS tags,a.info->>'link' AS link,
       greatest(a.info->>'banner_changed_on',w.changed) AS changed
       FROM meta_objects a LEFT JOIN (
         SELECT object_id,max((coalesce(decided_at,created_at) AT TIME ZONE 'Europe/Sofia')::date)::text AS changed
         FROM ads_actions WHERE company_id=$1 AND account_id=$2 AND kind='replace'
           AND after->>'mode'='same' AND status='done' GROUP BY object_id
       ) w ON w.object_id=a.id WHERE a.company_id=$1 AND a.level='ad'`,[co,account]),
    q<any>(`SELECT o.id,o.stage,o.ordered_at,o.src,
       CASE WHEN NOT (o.src->'first' ? 'captured') AND o.src->>'touches'<>'1' THEN (
         SELECT CASE WHEN count(DISTINCT l.trail->0->'u')=1 THEN (jsonb_agg(l.trail->0->'u')->0) END
         FROM leads l WHERE l.shop=o.shop AND l.trail->0->'u' IS NOT NULL
           AND l.trail->0->>'t'=floor(extract(epoch FROM (o.src->'first'->>'at')::timestamptz))::bigint::text
           AND ((o.lead_id IS NOT NULL AND l.id=o.lead_id) OR
             (l.first_at BETWEEN o.ordered_at - interval '1 day' AND o.ordered_at + interval '10 minutes'
              AND ((o.phone<>'' AND l.phone=o.phone) OR (o.email<>'' AND l.email=lower(o.email)))))
       ) END AS legacy
       FROM orders o JOIN shops sh ON sh.id=o.shop WHERE sh.company_id=$1
       AND o.archived_at IS NULL AND o.stage NOT IN ('canceled','abandoned','duplicate','archived')
       AND o.ordered_at >= ($2::date AT TIME ZONE 'Europe/Sofia')
       AND o.ordered_at < (($3::date + 1) AT TIME ZONE 'Europe/Sofia')
       AND o.src->'first'->>'fine'='meta_ads'`,[co,addDays(today,-29),today]),
  ]);
  const locks=applicable(book,today).filter(e=>e.kind==="entry").map(e=>e.text);
  return entryRoles(ads,account,orders,locks);
}
