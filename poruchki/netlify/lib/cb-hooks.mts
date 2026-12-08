// The ConvertBuilder webhook of one shop: every new or changed order comes to /api/hooks/cb/<shop> right away
// (otherwise only with the sync every 30 minutes). Used by Настройки → „Свържи магазините“ and when a shop is added.
import { randomBytes } from "node:crypto";
import { createWebhook, deleteWebhook, siteFor } from "./cb.mts";
import { one, q } from "./db.mts";

/** Only a real address can receive webhooks (and localhost for the tests). */
export const hookOrigin = (origin: string) => origin.startsWith("https://") || /^http:\/\/localhost(:\d+)?$/.test(origin);

/** (Re)connects the shop's webhook; throws with the shop's answer when it cannot. */
export async function connectHook(shopId: string, origin: string): Promise<void> {
  const site = await siteFor(shopId);
  if (!site) throw new Error("Няма ключ за магазина.");
  const shop = await one<{ hook_id: string | null }>("SELECT hook_id FROM shops WHERE id = $1", [shopId]);
  if (shop?.hook_id) await deleteWebhook(site, shop.hook_id).catch(() => null);
  const secret = randomBytes(24).toString("hex");
  const hook = await createWebhook(site, `${origin}/api/hooks/cb/${shopId}`, secret);
  const hookId = String(hook?.id || hook?.item?.id || "");
  await q("UPDATE shops SET hook_id = $2, hook_secret = $3, hook_at = now() WHERE id = $1", [shopId, hookId || "unknown", secret]);
}
