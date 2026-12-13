// Some shops put campaign.id in utm_id and ad.id in utm_content or utm_term.
// Only accept one distinct known ad across the company. Never match a name.
export function exactAd(src: any, known: Set<string>) {
  const ids = new Set([src?.extra_id, src?.ad_id, src?.ad, src?.adset, src?.campaign]
    .map(v => String(v ?? "").trim()).filter(v => /^\d{3,}$/.test(v) && known.has(v)));
  return ids.size === 1 ? [...ids][0] : "";
}

// Mirror the parameters the storefront actually reads. Some accounts use
// utm_id for campaigns and put the ad ID in utm_content or utm_term.
export function adTag(id:string,link="",tags=""){
  const url=String(link||"").split("#")[0];
  const query=new URLSearchParams([url.includes("?")?url.slice(url.indexOf("?")+1):"",String(tags||"").replace(/^[?&]/,"")].join("&"));
  const names=["od_ad",query.get("utm_id")?"utm_id":"ad_id","utm_content","utm_term","utm_campaign"];
  for(const name of names){
    const values=query.getAll(name);
    if(values.length && values.every(v=>v==="{{ad.id}}" || v===id))return name;
  }
  return "";
}
