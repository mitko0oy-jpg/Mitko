// An observed first visit is a separate role. Never add these counts to
// purchases, CPA, profit or a decision to spend more.
import {q} from "./db.mts";
import {companyId} from "./tenant.mts";
import {addDays,sofiaDay} from "./dates.mts";
import {applicable,readBook} from "./business-memory.mts";
import {adTag,exactAd} from "./ad-source.mts";

type Ad={id:string;account_id:string;changed?:string;name:string;tags?:string;link?:string;active?:boolean};
function empty(){
  return {visits:0,checkout:0,filling:0,forms:0,paths:0,taken:0,refused:0,closed:0,both:0,middle:0,role:"unknown",repeated:false,first:0,assists:0,otherAd:0,otherChannel:0,unclear:0,delivered:0,returned:0,
    manual:false,hold:false,review:false,captured:0,single:0,tag:"",closers:[] as {id:string;name:string;orders:number}[]};
}
export type Entry=ReturnType<typeof empty>;

type Visit={u:any;lead?:any;visits:number;at:Date;checkout?:number;filling?:number};
export function entryRoles(ads:Ad[],account:string,orders:any[],locks:string[],visits:Visit[]=[]){
  const known=new Set(ads.map(a=>a.id));
  const own=new Map(ads.filter(a=>a.account_id===account).map(a=>[a.id,a]));
  const roles=new Map<string,Entry>();
  const row=(id:string)=>{
    if(!roles.has(id))roles.set(id,empty());
    return roles.get(id)!;
  };
  const eligible=(id:string,at:number)=>{
    const ad=own.get(id);
    return !!ad && (!ad.changed || sofiaDay(at)>ad.changed);
  };
  for(const id of locks) if(own.has(id))row(id).manual=true;
  const visitAd=(u:any)=>!u || u.later || u.conflict ? "" :
    exactAd({extra_id:u.aid,ad_id:u.id,ad:u.n,adset:u.t,campaign:u.c},known);
  for(const v of visits){
    const id=visitAd(v.u);
    if(!id||!eligible(id,new Date(v.at).getTime()))continue;
    const r=row(id);
    r.visits+=Number(v.visits);
    r.checkout+=Number(v.checkout||0);
    r.filling+=Number(v.filling||0);
    // One lead per (shop,sid). Count an actual match independently of
    // checkout pings: fast submits can reach the server before the next ping.
    if(visitAd(v.lead)===id)r.forms+=Number(v.visits);
  }
  const seen=new Set<string>();
  for(const o of orders){
    const src=o.src,first=src?.first;
    if(!o.id||seen.has(String(o.id))||!src||o.archived_at||
       ["abandoned","duplicate","canceled","archived"].includes(o.stage))continue;
    const end=new Date(o.ordered_at).getTime();
    if(!Number.isFinite(end))continue;
    seen.add(String(o.id));
    const time=Date.parse(first?.at);
    const valid=Number.isFinite(time)&&time<=end+1000&&end-time<=30*86400e3;
    const paid=(src.fine==="meta_ads"||(!src.fine&&src.channel==="meta"))&&!src.later;
    const last=paid?exactAd(src,known):"";
    const single=valid&&src.touches===1&&paid&&first.fine==="meta_ads";
    const u=o.legacy;
    const stored=u?{ad_id:u.id,extra_id:u.aid,ad:u.n,adset:u.t,campaign:first?.campaign}:first;
    let id=valid&&first.fine==="meta_ads"?exactAd(stored,known):"";
    if(single&&!first.captured&&!id && ![stored.extra_id,stored.ad_id,stored.ad,stored.adset,stored.campaign].some(x=>known.has(String(x||"").trim())))id=last;
    if(single&&last&&id&&id!==last)continue;

    // One order, one outcome per distinct ad. A → B → B → C gives B
    // one middle contact. A returning at checkout is not its own assist.
    const involved=new Set<string>();
    const touch=(key:string)=>{
      const r=row(key);
      if(!involved.has(key)){
        involved.add(key);r.paths++;
        if(o.stage==="delivered")r.taken++;
        if(o.stage==="returned")r.refused++;
      }
      return r;
    };
    if(last&&eligible(last,end))touch(last).closed++;
    if(valid&&id&&eligible(id,time)){
      const r=touch(id);
      r.first++;
      if(single)r.single++;
      if(first.captured)r.captured++;
      if(id===last)r.both++;
      if(src.touches>1&&last!==id){
        if(last){
          r.otherAd++;
          if(own.has(last)){
            const pair=r.closers.find(c=>c.id===last);
            if(pair)pair.orders++;
            else r.closers.push({id:last,name:own.get(last)!.name.slice(0,120),orders:1});
          }
        } else if(!paid && src.fine && !["unknown","before","meta_ads"].includes(src.fine)){
          r.otherChannel++;
        } else r.unclear++;
        if(last||(!paid&&src.fine&&!["unknown","before","meta_ads"].includes(src.fine))){
          r.assists++;
          if(o.stage==="delivered")r.delivered++;
          if(o.stage==="returned")r.returned++;
        }
      }
    }
    const route=src.ad_path;
    if(valid&&Array.isArray(route)&&route.length===src.touches&&route.length<=8){
      for(const path of route.slice(1,-1)){
        if(!Array.isArray(path?.ids)||!Number.isInteger(path.t))continue;
        const t=path.t*1000;
        if(t<time||t>end+1000)continue;
        const candidates=[...new Set<string>(path.ids.filter((key:string)=>known.has(key)))];
        const mid=candidates[0];
        if(candidates.length!==1||mid===id||mid===last||!eligible(mid,t)||involved.has(mid))continue;
        touch(mid).middle++;
      }
    }
  }
  for(const ad of own.values()){
    const tag=adTag(ad.id,ad.link,ad.tags,known);
    const check=!tag||(!["utm_id","ad_id","od_ad"].includes(tag)&&!roles.get(ad.id)?.captured);
    // Meta can move an edited ad out of ACTIVE during review. Keep a verified
    // ID parameter visible on its historical row even with no new visits.
    if(roles.has(ad.id) || ad.active || !check){
      const r=row(ad.id);
      r.tag=tag;
      r.review=check;
    }
  }
  for(const r of roles.values()){
    r.closers=r.closers.sort((a,b)=>b.orders-a.orders).slice(0,3);
    r.hold=r.manual || r.assists>0 || r.middle>0 || r.unclear>0;
    // Describe positions in observed paths. Never infer causality or add
    // role counts to revenue. Keep a single-observation label provisional.
    const opening=r.assists, closing=r.closed;
    r.role=opening+closing+r.middle===0?"unknown":
      r.middle>Math.max(opening,closing)?"warm":
      (r.both>0||opening>0)&&closing>0&&Math.min(opening+r.both,closing)*3>=Math.max(opening+r.both,closing)?"full":
      opening>closing?"open":"close";
    r.repeated=r.role==="open"?opening>=3:r.role==="warm"?r.middle>=3:
      r.role==="full"?Math.min(opening+r.both,closing)>=3:r.role==="close"&&closing>=3;
  }
  return roles;
}
export const checkEntry="Не е потвърден номерът при първото посещение. Провери проследяването и реши ръчно. Автоматичното спиране и замяна са блокирани.";
export function entryReason(r:Entry){
  if (!r.hold && r.review)return checkEntry;
  return [r.manual?"Ръчна защита.":"",r.assists?"Първи контакт при "+r.assists+" поръчки с друг финал за 30 дни. Взети "+r.delivered+", върнати "+r.returned+".":"",
    r.middle?"Междинно посещение при "+r.middle+" поръчки за 30 дни.":"",
    r.unclear?"Неясен последен контакт при "+r.unclear+" повторни посещения.":"",
    "Без автоматично спиране или замяна. Провери разхода и доставките."].filter(Boolean).join(" ");
}

export async function entryReport(account:string,today:string){
  const co=companyId();
  const [book,ads,orders,visits]=await Promise.all([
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
       AND o.ordered_at >= ($2::date::timestamp AT TIME ZONE 'Europe/Sofia')
       AND o.ordered_at < (($3::date + 1)::timestamp AT TIME ZONE 'Europe/Sofia')
       AND (o.src->'first'->>'fine'='meta_ads' OR o.src->>'channel'='meta' OR o.src ? 'ad_path')`,[co,addDays(today,-29),today]),
    q<Visit>(`SELECT v.utm AS u, l.utm AS lead, count(*)::int AS visits, max(v.first_at) AS at,
       count(*) FILTER (WHERE v.reached IN ('checkout','filling','ordered'))::int AS checkout,
       count(*) FILTER (WHERE v.reached IN ('filling','ordered'))::int AS filling
       FROM visits v JOIN shops sh ON sh.id=v.shop
       LEFT JOIN leads l ON l.shop=v.shop AND l.sid=v.sid AND NOT l.known
       WHERE sh.company_id=$1
       AND v.first_at>=now()-interval '24 hours' AND v.utm IS NOT NULL AND NOT (v.utm ? 'later')
       AND (v.source ~* 'facebook|instagram|^fb|^ig|meta' OR v.utm->>'ck'='fbclid' OR v.utm->>'s' ~* 'facebook|instagram|^fb|^ig|meta')
       GROUP BY v.utm, l.utm, (v.first_at AT TIME ZONE 'Europe/Sofia')::date`,[co]),
  ]);
  const locks=applicable(book,today).filter(e=>e.kind==="entry").map(e=>e.text);
  return entryRoles(ads,account,orders,locks,visits);
}
