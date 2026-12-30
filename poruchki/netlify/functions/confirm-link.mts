// „Потвърждение с линк“ for the team: the settings, the link of one order (to paste in Viber or an SMS) and the reasons for refusals.
import type { Config } from "@netlify/functions";
import { requireUser } from "../lib/auth.mts";
import { confirmLink, confirmSettings, confirmShops, refusals, saveConfirmSettings } from "../lib/confirm-link.mts";
import { one } from "../lib/db.mts";
import { emailSettings } from "../lib/email.mts";
import { bad, body, handle, json, notFound, sub } from "../lib/http.mts";
import { ownOrder } from "../lib/tenant.mts";

const view = async () => ({ settings: await confirmSettings(), shops: await confirmShops(), email: (await emailSettings()).configured, report: await refusals(30) });

export default handle(async (req) => {
  const user = await requireUser(req);
  const [what, arg] = sub(req, "/api/confirm-link");
  if (req.method === "GET" && !what) return json(await view());
  if (req.method !== "POST") throw notFound();
  if (what === "order") {
    const id = Number(arg);
    if (!Number.isSafeInteger(id) || id <= 0) throw notFound();
    await ownOrder(one, id);
    return json({ url: await confirmLink(id) });
  }
  if (what) throw notFound();
  if (user.role !== "admin") throw bad("admin", "Само собственикът може да променя настройките.");
  await saveConfirmSettings(await body(req));
  return json(await view());
});

export const config: Config = { path: ["/api/confirm-link", "/api/confirm-link/*"] };
