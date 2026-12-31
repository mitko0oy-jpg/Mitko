// „Имейли до клиента“ за екипа: настройките на двете писма („Поръчката е изпратена“ и поканата за отзив),
// магазините с езика им, готовите текстове и числата за 30 дни. Променя само собственикът.
import type { Config } from "@netlify/functions";
import { requireUser } from "../lib/auth.mts";
import { MAIL_TEXTS, mailSettings, mailShops, mailStats, saveMailSettings, sendTestMail } from "../lib/customer-mails.mts";
import { emailSettings } from "../lib/email.mts";
import { bad, body, handle, json, notFound } from "../lib/http.mts";

const view = async () => ({ settings: await mailSettings(), shops: await mailShops(), email: { configured: (await emailSettings()).configured }, stats: await mailStats(30), texts: MAIL_TEXTS });

export default handle(async (req) => {
  const user = await requireUser(req);
  if (req.method === "GET") return json(await view());
  if (req.method !== "POST") throw notFound();
  if (user.role !== "admin") throw bad("admin", "Само собственикът може да променя настройките.");
  const b = await body(req);
  // „Изпрати проба“ – to the owner's own address, with a made-up order; the settings are not touched.
  if (b?.test) return json(await sendTestMail(b.test, b.shop, String(user.email || "")));
  await saveMailSettings(b);
  return json(await view());
});

export const config: Config = { path: "/api/customer-mails" };
