import {graphAll, MetaError, metaToken} from "./meta.mts";

const NOT_GONE = [{ field: "effective_status", operator: "NOT_IN", value: ["DELETED", "ARCHIVED"] }];

// Keep only country codes. A city, country group, radius, unknown selector
// or multiple countries cannot identify one market. Each read is scoped to the
// current report and the original audience is never returned or stored.
export function adsetScope(row:any){
  const locations=row.targeting?.geo_locations;
  const source=Array.isArray(locations?.countries)?locations.countries:[];
  const clean=source.map((x:unknown)=>typeof x==="string"?x.trim().toUpperCase():"");
  const codes:string[]=clean.filter((x:string)=>/^[A-Z]{2}$/.test(x));
  const geo=[...new Set(codes)].sort();
  const extra=Object.entries(locations||{}).some(([k,v])=>k!=="countries"&&k!=="location_types"&&
    v!=null&&v!==false&&v!==""&&(!Array.isArray(v)||v.length>0));
  const geoMixed=extra||geo.length!==1||codes.length!==source.length;
  const when=(v:unknown)=>typeof v==="string"&&/^\d{4}-\d{2}-\d{2}T.*(?:Z|[+-]\d{2}:?\d{2})$/.test(v)&&Number.isFinite(Date.parse(v))?new Date(v).toISOString():null;
  const starts=when(row.start_time), ends=when(row.end_time);
  return {geo,geoMixed,starts,ends,windowInvalid:!!((row.start_time&&!starts)||(row.end_time&&!ends))};
}

// Request only the fields needed to reconcile the signed-in company's current
// snapshot. Old versions of Graph may require the targeting field as a whole.
export async function listScopes(token:string,account:string,deadline=Date.now()+8000){
  const read=(geo:string)=>graphAll<any>(token,account+"/adsets",{
    fields:"id,campaign_id,effective_status,start_time,end_time,updated_time,"+geo,
    filtering:NOT_GONE,limit:200
  },5000,deadline,6000);
  let rows;
  try { rows=await read("targeting{geo_locations}"); }
  catch(e){
    if(!(e instanceof MetaError)||e.code!==100)throw e;
    rows=await read("targeting");
  }
  return rows.map(row=>({id:String(row.id),campaign:String(row.campaign_id),active:row.effective_status==="ACTIVE",
    updated:row.updated_time, ...adsetScope(row)}));
}

export async function currentScopes(account:string){
  const token=await metaToken();
  return token?listScopes(token,account):null;
}

// Never overwrite a budget or status returned by the regular sync. Withhold
// proposals if groups changed, or the two sources cannot be matched safely.
export function matchScopes(rep:any,rows:Awaited<ReturnType<typeof currentScopes>>){
  if(!rows)return "Насочването в Meta не се зареди. Провери връзката на профила.";
  const scopes=new Map(rows.map(s=>[s.id,s]));
  let invalid=false;
  for(const c of rep.tree)for(const set of c.adsets){
    const row=scopes.get(set.id);
    if(!row||row.campaign!==c.id||row.active!==set.on){
      if(set.on||row?.active)invalid=true;
      continue;
    }
    scopes.delete(set.id);
    const {geo,geoMixed,starts,ends,windowInvalid,updated}=row;
    Object.assign(set,{geo,geoMixed,starts,ends,windowInvalid,scopeUpdated:updated});
  }
  if(invalid||[...scopes.values()].some(s=>s.active))return "Има разлика между групите и последната синхронизация. Избери „Обнови от Meta“.";
  return "";
}
