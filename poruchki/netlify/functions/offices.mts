// Public: the Econt and Speedy offices for the office picker on the shops' order forms (zdravets.eu …),
// and /api/offices/places – the towns and villages with their post codes for delivery to an address.
// Offices as [id, city, name, address] (with ?apt=1 also the automats, marked "a"). Public data, so any shop may read it;
// Netlify's CDN keeps the answer a day, so the function itself (and the courier API) runs rarely.
// /api/offices/ba/<shop> – a shop abroad: the offices and automats of its BigArena services in its country
// ([id, city, name, address, "a" | "", courier, post code]; BigArena wants its lists downloaded and kept, not asked from checkouts).
import type { Config } from "@netlify/functions";
import { pointsForShop } from "../lib/ba-points.mts";
import { baToken } from "../lib/bigarena.mts";
import { one } from "../lib/db.mts";
import { handle, json, notFound, sub } from "../lib/http.mts";
import { abroadOf, kasaSettings } from "../lib/kasa.mts";
import { enterCompany, ENV_COMPANY } from "../lib/tenant.mts";
import { publicOffices, publicPlaces } from "../lib/waybills.mts";

const CORS = { "access-control-allow-origin": "*" };
const NONE = (why: string) => json({ courier: "ba", offices: [], why }, 200, { ...CORS, "cache-control": "public, max-age=300", "netlify-cdn-cache-control": "no-store" });

export default handle(async (req) => {
  const [courier, shopId] = sub(req, "/api/offices/");
  if (courier === "ba") {
    if (!shopId || !/^[a-z0-9-]{1,40}$/i.test(shopId)) throw notFound();
    const shop = await one<any>("SELECT id, label, domain, currency, region, active, company_id FROM shops WHERE id = $1", [shopId]);
    const abroad = abroadOf(shop);
    if (!shop || !shop.active || !abroad?.country) throw notFound();
    enterCompany(Number(shop.company_id));
    const s = (await kasaSettings(shop.id)).abroad;
    if (!s.on || !s.services.length) return NONE("off");
    const token = await baToken(shop.id);
    if (!token) return NONE("token");
    let offices: string[][] = [];
    try {
      offices = (await pointsForShop(token, abroad.country, s.services, s.automats)).offices;
    } catch (e: any) {
      console.error("ba offices", shop.id, e?.message);
      return NONE("bigarena");
    }
    return json({ courier: "ba", country: abroad.country, offices }, 200, {
      ...CORS,
      "cache-control": "public, max-age=3600",
      "netlify-cdn-cache-control": offices.length ? "public, durable, s-maxage=86400, stale-while-revalidate=604800" : "no-store",
    });
  }
  if (courier !== "econt" && courier !== "speedy" && courier !== "places") throw notFound();
  // The couriers' access of the company whose Netlify settings these are (Митко's).
  enterCompany(ENV_COMPANY);
  // /api/offices/places – the towns and villages with their post codes, for "до адрес" ([name, post code, region])
  if (courier === "places") {
    const places = await publicPlaces();
    return json({ places }, 200, {
      ...CORS,
      "cache-control": "public, max-age=86400",
      "netlify-cdn-cache-control": places.length ? "public, durable, s-maxage=604800, stale-while-revalidate=604800" : "no-store",
    });
  }
  // ?apt=1 – also the automats (Еконтомат, АПС на Спиди), for shops that offer them
  const offices = await publicOffices(courier, new URL(req.url).searchParams.get("apt") === "1");
  return json({ courier, offices }, 200, {
    ...CORS,
    "cache-control": "public, max-age=3600",
    "netlify-cdn-cache-control": offices.length ? "public, durable, s-maxage=86400, stale-while-revalidate=604800" : "no-store",
  });
});

export const config: Config = { path: "/api/offices/*", method: ["GET"] };
