// „Чекаут настройки“ на магазин (като в Middleware): кои куриери показва нашият скрипт /k.js в касата
// на ConvertBuilder, с какви надписи, с автомати или без, и дали скриптът е бил видян на сайта.
// Пазят се в settings като kasa:<магазин> (номерата на магазините са уникални за всички фирми).
import { createHash } from "node:crypto";
import { isShippingCode } from "./ba-points.mts";
import { MARKETS, shopCountry } from "./countries.mts";
import { getSetting, setSetting } from "./db.mts";

/** A shop abroad (BigArena): its country and the language of its checkout; null for a shop in Bulgaria. */
export function abroadOf(shop: any): { country: string; lang: string } | null {
  if (!shop || shop.region !== "abroad") return null;
  const country = shopCountry(shop);
  return { country, lang: MARKETS[country]?.lang || "en" };
}

export const KINDS = ["econt-office", "speedy-office", "speedy-address", "econt-address"] as const;
export type Kind = (typeof KINDS)[number];

export type KasaCourier = {
  kind: Kind;
  on: boolean;
  /** Името на метода за доставка в ConvertBuilder; празно = познава го сам по думите (Еконт/Спиди + офис/адрес). */
  title: string;
  /** Показва и автоматите (Еконтомат, АПС на Спиди) в списъка с офиси. */
  automats: boolean;
  /** Кратък текст под избора, напр. „Пратката пристига за 1–2 дни“. */
  text: string;
};

/**
 * Магазин в чужбина (BigArena, от 07.12.2026): един метод „до офис / автомат“ с точките на избраните услуги на BigArena
 * (напр. packeta.packeta_sk_zbox). Изборът се записва в адреса като „Výdajné miesto packeta[1234]: име, адрес“ –
 * така BigArena го взима от поръчката в ConvertBuilder. По подразбиране е изключено.
 */
export type KasaAbroad = {
  on: boolean;
  /** Името на метода за доставка в ConvertBuilder; празно = познава го по думите (výdajné miesto, box, pobočka…). */
  title: string;
  /** shipping_code на услугите на BigArena с офиси/автомати. */
  services: string[];
  automats: boolean;
  text: string;
};

export type KasaSettings = {
  active: boolean;
  couriers: KasaCourier[];
  /** Текст над търсачката на офисите. */
  note: string;
  abroad: KasaAbroad;
};

export type KasaSeen = { at: string; page: string } | null;

export const DEFAULTS: KasaSettings = {
  active: true,
  couriers: [
    { kind: "econt-office", on: true, title: "", automats: false, text: "" },
    { kind: "speedy-office", on: true, title: "", automats: false, text: "" },
    { kind: "speedy-address", on: true, title: "", automats: false, text: "" },
    { kind: "econt-address", on: true, title: "", automats: false, text: "" },
  ],
  note: "",
  abroad: { on: false, title: "", services: [], automats: true, text: "" },
};

const clean = (v: unknown, max: number) =>
  typeof v === "string" ? v.replace(/[\u0000-\u001f\u007f<>]+/g, " ").replace(/\s+/g, " ").trim().slice(0, max) : "";

/** Какво е пратено от страницата с настройките, изчистено; липсващото е по подразбиране. */
export function cleanSettings(input: any): KasaSettings {
  const byKind = new Map<string, any>((Array.isArray(input?.couriers) ? input.couriers : []).map((c: any) => [c?.kind, c]));
  return {
    active: input?.active !== false,
    couriers: DEFAULTS.couriers.map((d) => {
      const c = byKind.get(d.kind) || {};
      return {
        kind: d.kind,
        on: typeof c.on === "boolean" ? c.on : d.on,
        title: clean(c.title, 80),
        automats: d.kind.endsWith("-office") && c.automats === true,
        text: clean(c.text, 200),
      };
    }),
    note: clean(input?.note, 200),
    abroad: cleanAbroad(input?.abroad),
  };
}

function cleanAbroad(a: any): KasaAbroad {
  const services = (Array.isArray(a?.services) ? a.services : []).map((x: unknown) => String(x || "").toLowerCase()).filter(isShippingCode);
  return {
    on: a?.on === true,
    title: clean(a?.title, 80),
    services: [...new Set<string>(services)].slice(0, 8),
    automats: a?.automats !== false,
    text: clean(a?.text, 200),
  };
}

export async function kasaSettings(shop: string): Promise<KasaSettings> {
  const s = await getSetting<KasaSettings>(`kasa:${shop}`);
  return s ? cleanSettings(s) : DEFAULTS;
}

export async function saveKasa(shop: string, s: KasaSettings) {
  await setSetting(`kasa:${shop}`, s);
}

export async function kasaSeen(shop: string): Promise<KasaSeen> {
  return getSetting<KasaSeen>(`kasa_seen:${shop}`);
}

/** Скриптът се е обадил от сайта на магазина: пазим кога и от коя страница (най-много веднъж на 10 минути). */
export async function markSeen(shop: string, page: string) {
  const old = await kasaSeen(shop);
  if (old && Date.now() - Date.parse(old.at) < 10 * 60000) return;
  await setSetting(`kasa_seen:${shop}`, { at: new Date().toISOString(), page: clean(page, 200) });
}

/**
 * Какво получава скриптът /k.js: само включеното, без нищо тайно. Магазин в чужбина (`abroad` = езикът на касата)
 * няма Еконт и Спиди – само точките на BigArena, ако са включени и има избрана услуга.
 */
export function publicKasa(s: KasaSettings, abroad?: { lang: string } | null) {
  if (abroad) {
    const a = s.abroad;
    return {
      active: s.active,
      note: s.note,
      couriers: [],
      // v changes with the services, so the list the CDN keeps a day is asked anew after a change
      abroad: a.on && a.services.length
        ? { title: a.title, automats: a.automats, text: a.text, lang: abroad.lang, v: createHash("sha256").update(`${a.services.join(",")}|${a.automats}`).digest("hex").slice(0, 8) }
        : null,
    };
  }
  return {
    active: s.active,
    note: s.note,
    couriers: s.couriers.filter((c) => c.on).map(({ kind, title, automats, text }) => ({ kind, title, automats, text })),
  };
}
