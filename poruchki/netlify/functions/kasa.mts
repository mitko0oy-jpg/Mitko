// „Чекаут настройки“ (като в Middleware) – падащото меню с офисите на Еконт и Спиди в касата на магазина,
// а за магазините в чужбина (BigArena) – офисите и автоматите на услугите на BigArena.
//   GET  /api/kasa/:shop            – публично: настройките за скрипта /k.js (от сайта на магазина)
//   GET  /api/kasa/:shop/settings   – настройките, линкът за връзка и кога скриптът е видян (вход)
//   POST /api/kasa/:shop/settings   – запис (собственикът на фирмата)
//   GET  /api/kasa/:shop/services   – чужбина: услугите на BigArena с офиси/автомати за държавата на магазина (вход)
//   GET  /api/kasa/:shop/points     – чужбина: колко точки ще излязат в касата с избраните услуги (вход)
import type { Config } from "@netlify/functions";
import { requireUser } from "../lib/auth.mts";
import { baServices, isShippingCode, pointsForShop } from "../lib/ba-points.mts";
import { baToken } from "../lib/bigarena.mts";
import { MARKETS } from "../lib/countries.mts";
import { hit, one } from "../lib/db.mts";
import { bad, body, handle, json, notFound, sub } from "../lib/http.mts";
import { abroadOf, cleanSettings, kasaSeen, kasaSettings, markSeen, publicKasa, saveKasa } from "../lib/kasa.mts";
import { companyId } from "../lib/tenant.mts";

const host = (u: string | null) => {
  try {
    return u ? new URL(u).host.toLowerCase().replace(/^www\./, "") : "";
  } catch {
    return "";
  }
};

export default handle(async (req) => {
  const [shopId, action] = sub(req, "/api/kasa/");
  if (!shopId || !/^[a-z0-9-]{1,40}$/i.test(shopId)) throw notFound();

  if (!action) {
    // Публично: само за скрипта на сайта на магазина (нищо тайно в отговора).
    if (req.method !== "GET") throw notFound();
    const shop = await one<any>("SELECT id, label, domain, currency, region, active FROM shops WHERE id = $1", [shopId]);
    if (!shop) throw notFound();
    const origin = req.headers.get("origin");
    const fromShop = host(origin) && host(origin) === String(shop.domain).toLowerCase().replace(/^www\./, "");
    if (fromShop) await markSeen(shop.id, new URL(req.url).searchParams.get("p") || "").catch(() => null);
    const s = await kasaSettings(shop.id);
    return json(shop.active ? publicKasa(s, abroadOf(shop)) : { active: false, couriers: [], note: "" }, 200, {
      "access-control-allow-origin": origin || "*",
      vary: "origin",
      "cache-control": "public, max-age=60",
    });
  }

  const user = await requireUser(req);
  const shop = await one<any>("SELECT id, label, domain, currency, region FROM shops WHERE id = $1 AND company_id = $2", [shopId, companyId()]);
  if (!shop) throw notFound("Няма такъв магазин.");
  const abroad = abroadOf(shop);

  if (action === "services" || action === "points") {
    if (req.method !== "GET") throw notFound();
    if (!abroad) throw bad("abroad", "Това е само за магазините в чужбина (BigArena).");
    if (!abroad.country) throw bad("abroad", "Не познавам държавата на магазина – сложи я в името (напр. „BeeVenom SK“).");
    const token = await baToken(shop.id);
    if (!token) throw bad("bigarena", "Магазинът няма токен на BigArena – сложи го в Куриери → BigArena.");
    if (!(await hit(`kasa-ba:${user.id}`, 30, 600))) throw bad("rate", "Много проверки за кратко. Изчакай няколко минути.");
    if (action === "services") {
      const list = await baServices(token);
      const services = list.map((s) => {
        const here = s.countries.find((c) => c.country === abroad.country);
        return { shippingCode: s.shippingCode, courier: s.courier, code: s.code, type: s.type, here: Boolean(here), cod: here ? here.cod : null };
      });
      return json({ country: abroad.country, services });
    }
    // points: the saved services, or the ones being chosen right now (?services=a.b,c.d)
    const s = await kasaSettings(shop.id);
    const asked = (new URL(req.url).searchParams.get("services") || "").split(",").map((x) => x.trim().toLowerCase()).filter(isShippingCode);
    const chosen = asked.length ? asked : s.abroad.services;
    if (!chosen.length) throw bad("abroad", "Избери поне една услуга с офиси или автомати.");
    const automats = new URL(req.url).searchParams.has("automats") ? new URL(req.url).searchParams.get("automats") === "1" : s.abroad.automats;
    const { offices, missing } = await pointsForShop(token, abroad.country, chosen, automats);
    const byCourier: Record<string, { offices: number; automats: number }> = {};
    for (const o of offices) {
      const c = (byCourier[o[5]] ||= { offices: 0, automats: 0 });
      if (o[4] === "a") c.automats++;
      else c.offices++;
    }
    return json({ country: abroad.country, count: offices.length, byCourier, sample: offices.slice(0, 5), missing });
  }

  if (action !== "settings") throw notFound();
  const reply = async () => ({
    shop: { id: shop.id, label: shop.label, domain: shop.domain },
    settings: await kasaSettings(shop.id),
    seen: await kasaSeen(shop.id),
    abroad: abroad ? { ...abroad, countryName: MARKETS[abroad.country]?.name || "", token: Boolean(await baToken(shop.id)) } : null,
  });
  if (req.method === "GET") return json(await reply());
  if (req.method !== "POST") throw notFound();
  if (user.role !== "admin") throw bad("admin", "Само собственикът на фирмата променя чекаута.");
  await saveKasa(shop.id, cleanSettings(await body(req)));
  return json(await reply());
});

export const config: Config = { path: "/api/kasa/*" };
