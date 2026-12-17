import { accountsList } from "./ads.mts";
import { q } from "./db.mts";
import { HttpError, notFound } from "./http.mts";
import { graph, metaToken } from "./meta.mts";
import { companyId } from "./tenant.mts";

function cdnUrl(value: unknown): string | null {
  if (typeof value !== "string") return null;
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.port || url.username || url.password ||
        !/(^|\.)(fbcdn\.net|cdninstagram\.com)$/.test(url.hostname) ||
        url.searchParams.has("access_token")) return null;
    return url.href;
  } catch { return null; }
}

// Resolve only the hashes already in this company's review gallery. Match
// autoLight's 80-row window before filtering for ideas awaiting approval.
export async function reviewImages(account: string) {
  const linked = (await accountsList()).some(a => a.id === account && a.managed);
  if (!linked) throw notFound("Няма такъв управляван профил.");
  const rows = await q<{ image_hash: string }>(`
    SELECT DISTINCT i.image_hash
    FROM (
      SELECT image_hash, status, draft_id FROM ads_ideas
      WHERE company_id=$1 AND account_id=$2
        AND (status NOT IN ('rejected','failed') OR updated_at > now() - interval '7 days')
        AND (NOT nova OR draft_id IS NOT NULL)
      ORDER BY created_at DESC LIMIT 80
    ) i
    LEFT JOIN ads_drafts d ON d.id=i.draft_id AND d.company_id=$1 AND d.account_id=$2
    WHERE (i.status='review' OR (i.status='ready' AND d.status='draft' AND d.image_hash=i.image_hash))
      AND i.image_hash ~ '^[A-Za-z0-9][A-Za-z0-9_-]{0,99}$'`, [companyId(), account]);
  const hashes = new Set(rows.map(r => r.image_hash));
  const images: Record<string, string> = Object.create(null);
  if (!hashes.size) return { account, images };
  const token = await metaToken();
  if (!token) throw notFound("Няма активна връзка с Meta.");
  const result = await graph<{ data: { hash: string; url: string }[] }>(
    token, "GET", account + "/adimages", { hashes: [...hashes], fields: "hash,url", limit: 80 }, 10000,
  ).catch(() => null);
  if (!Array.isArray(result?.data))
    throw new HttpError(502, "images", "Банерите от Meta не се заредиха.");
  for (const image of result.data) {
    if (!hashes.has(image?.hash)) continue;
    const url = cdnUrl(image.url);
    if (url) images[image.hash] = url;
  }
  return { account, images };
}
