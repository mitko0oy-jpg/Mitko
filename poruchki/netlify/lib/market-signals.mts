// Reach is estimated, cumulative and EU-wide. A change to spend cannot be inferred.
type Observation = { day: string; seen_at: string; reach: string | number | null; headline: string; body: string; platforms: string };
const normalized = (s: string) => String(s || "").normalize("NFKC").replace(/\s+/gu, " ").trim();
const numbers = (s: string) => normalized(s).match(/\d+(?:[.,]\d+)?\s*(?:%|€|лв|Ft|zł|Kč|lei)?/gi)?.join("|") || "";
export function movement(history: Observation[]) {
  const rows = [...history].sort((a,b) => b.day.localeCompare(a.day));
  const [last, before] = rows;
  const speed = (a?: Observation,b?: Observation) => {
    if (!a || !b || a.reach == null || b.reach == null) return null;
    const days = (Date.parse(a.seen_at) - Date.parse(b.seen_at)) / 86400000;
    const growth = Number(a.reach) - Number(b.reach);
    return days >= 0.5 && days <= 7 && growth >= 0 ? growth / days : null;
  };
  const perDay = speed(last,before), prev = speed(before,rows[2]);
  const changes = [];
  if (last && before) {
    if (normalized(last.headline) !== normalized(before.headline)) changes.push("заглавие");
    if (normalized(last.body) !== normalized(before.body)) changes.push("текст");
    if (numbers(last.headline + " " + last.body) !== numbers(before.headline + " " + before.body)) changes.push("числа или цена");
    if (last.platforms !== before.platforms) changes.push("платформи");
  }
  return {
    daysSeen: rows.length, lastDay: last?.day, previousDay: before?.day,
    perDay: perDay == null ? null : Math.round(perDay),
    previousRate: prev == null ? null : Math.round(prev),
    trend: perDay == null || prev == null ? null : perDay > prev * 1.2 ? "up" : perDay < prev * 0.8 ? "down" : "steady",
    changes, before: changes.length ? { title: before.headline, body: before.body.slice(0,240) } : null,
  };
}

export function marketSignals(ads: any[], history: any[]) {
  const grouped = new Map<string, Observation[]>();
  for (const row of history) {
    const key = row.country + ":" + row.ad_id;
    if (!grouped.has(key)) grouped.set(key,[]);
    grouped.get(key)!.push(row);
  }
  const peers = new Map<string, number>();
  const variant = (a: any) => [a.country,a.page_id || a.page_name,normalized(a.titles?.[0] || a.bodies?.[0]).toLowerCase()].join("|");
  for (const a of ads) if (a.titles?.[0] || a.bodies?.[0]) peers.set(variant(a), (peers.get(variant(a)) || 0) + 1);
  return ads.map(a => ({
    id: a.id, page: a.page_name, country: a.country, title: a.titles?.[0] || "", body: String(a.bodies?.[0] || "").slice(0,240),
    reach: a.reach == null ? null : Number(a.reach), days: a.started_at ? a.days : null,
    similar: peers.get(variant(a)) || 1, ...movement(grouped.get(a.country + ":" + a.id) || []),
  })).sort((a,b) => (b.perDay ?? -1) - (a.perDay ?? -1) || b.changes.length - a.changes.length || (b.days || 0) - (a.days || 0));
}
