// Some shops put campaign.id in utm_id and ad.id in utm_content or utm_term.
// Only accept one distinct known ad across the company. Never match a name.
export function exactAd(src: any, known: Set<string>) {
  const ids = new Set([src?.ad_id, src?.ad, src?.adset, src?.campaign]
    .map(v => String(v ?? "").trim()).filter(v => /^\d{3,}$/.test(v) && known.has(v)));
  return ids.size === 1 ? [...ids][0] : "";
}
