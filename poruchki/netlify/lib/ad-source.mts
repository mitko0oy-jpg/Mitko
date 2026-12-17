// Some shops put campaign.id in utm_id and ad.id in utm_content or utm_term.
// Only accept one distinct known ad across the company. Never match a name.
export function exactAd(src: any, known: Set<string>) {
  // A seven-day remembered click can explain a previous visit, not this sale.
  if (!src || src.later || src.ad_conflict || (src.channel && src.channel !== "meta") ||
      (src.fine && src.fine !== "meta_ads")) return "";
  const ids = new Set([src.extra_id, src.ad_id, src.ad, src.adset, src.campaign]
    .map(v => String(v ?? "").trim()).filter(v => /^\d{3,30}$/.test(v) && known.has(v)));
  return ids.size === 1 ? [...ids][0] : "";
}

// Mirror the parameters the storefront actually reads. Some accounts use
// utm_id for campaigns and put the ad ID in ad_id, utm_content or utm_term.
export function adTag(id: string, link = "", tags = "", known?: Set<string>) {
  const url = String(link || "").split("#")[0];
  const query = new URLSearchParams([url.includes("?") ? url.slice(url.indexOf("?") + 1) : "",
    String(tags || "").replace(/^[?&]/, "")].join("&"));
  const names = ["od_ad", "utm_id", "ad_id", "utm_content", "utm_term", "utm_campaign"];
  const value = (v: string) => v.trim() === "{{ad.id}}" ? id : v.trim();
  // Do not approve the first occurrence when a fixed link and Meta's URL
  // parameters disagree. ad_id and od_ad both designate an ad, unlike utm_id.
  for (const name of [...names, "utm_source", "utm_medium"]) {
    const values = query.getAll(name).map(value);
    if (new Set(values).size > 1 || (known?.has(values[0]) && values[0] !== id)) return "";
  }
  for (const name of ["od_ad", "ad_id"]) {
    const v = value(query.get(name) || "");
    if (/^\d{3,30}$/.test(v) && v !== id) return "";
  }
  return names.find(name => query.has(name) && value(query.get(name)!) === id) || "";
}
