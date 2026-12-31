// „Потвърждение с линк“ (идея от velik.ai): the customer of a new cash-on-delivery order gets a personal link by e-mail
// and presses „Потвърждавам“ or „Отказвам поръчката“ alone. If wanted, an order nobody confirmed is refused by itself
// after N days, with a reminder the day before.
//  - Off by default; only the chosen shops in Bulgaria (abroad the warehouse takes the orders straight from the shop).
//  - Only orders that came after it was switched on, so old ones never get a letter or a refusal.
//  - The automatic refusal touches only orders whose link and reminder really went out, and never one with a waybill,
//    a note from the team, a confirmation or a payment.
//  - Opening the link changes nothing (mail programs open links by themselves) – only the button on the page does.
import { randomInt } from "node:crypto";
import { quietNow } from "./auto-sms.mts";
import { getSetting, one, q, setSetting } from "./db.mts";
import { addEvent } from "./edit.mts";
import { emailSettings, sendEmail, validEmail } from "./email.mts";
import { env, HttpError } from "./http.mts";
import { cancelOrder, confirmOrder } from "./manage.mts";
import { orderCard } from "./customer-mails.mts";
import { cardLabels, type MailCard } from "./mail-card.mts";
import { fillTemplate, shopName } from "./sms.mts";
import { cKey, inCompany, withCompany } from "./tenant.mts";

const fail = (m: string) => new HttpError(400, "confirm_link", m);
const CLIENT = "Клиентът (линк)";
export const NOT_CONFIRMED = "Непотвърдена от клиента";
/** The reasons to choose from – on the customer's page and in „✕ Откажи“ (public/assets/cancel-reason.js has the team's list). */
export const CLIENT_REASONS = ["Поръчах два пъти", "Промених решението си", "Намерих по-изгодно", "Сгреших поръчката", "Не съм поръчвал/а"];

export type ConfirmSettings = {
  on: boolean;
  onAt: string | null; // orders before this moment are never touched
  shops: string[];
  after: number; // minutes after the order
  cancelOn: boolean;
  cancelDays: number;
};
export const CONFIRM_DEFAULTS: ConfirmSettings = { on: false, onAt: null, shops: [], after: 10, cancelOn: false, cancelDays: 3 };

export async function confirmSettings(): Promise<ConfirmSettings> {
  return { ...CONFIRM_DEFAULTS, ...((await getSetting<Partial<ConfirmSettings>>(cKey("confirm_link"))) || {}) };
}

/** The shops that can use it: the company's active ones in Bulgaria. */
export const confirmShops = () =>
  q<{ id: string; label: string }>(`SELECT id, label FROM shops WHERE ${inCompany("id")} AND active AND region = 'bg' ORDER BY position, label`);

export async function saveConfirmSettings(input: any): Promise<ConfirmSettings> {
  const cur = await confirmSettings();
  const int = (v: unknown, min: number, max: number, d: number) => (v === undefined || v === "" || !Number.isFinite(Number(v)) ? d : Math.max(min, Math.min(max, Math.round(Number(v)))));
  const allowed = new Set((await confirmShops()).map((s) => s.id));
  const next: ConfirmSettings = {
    on: typeof input?.on === "boolean" ? input.on : cur.on,
    onAt: cur.onAt,
    shops: Array.isArray(input?.shops) ? [...new Set<string>(input.shops.map(String))].filter((s) => allowed.has(s)) : cur.shops.filter((s) => allowed.has(s)),
    after: int(input?.after, 0, 1440, cur.after),
    cancelOn: typeof input?.cancelOn === "boolean" ? input.cancelOn : cur.cancelOn,
    cancelDays: int(input?.cancelDays, 2, 13, cur.cancelDays),
  };
  if (next.on && !next.shops.length) throw fail("Избери поне един магазин.");
  if (next.on && !(await emailSettings()).configured) throw fail("Линкът се праща по имейл, а имейлът още не е свързан. Добави ключ от Brevo в Незавършени → Напомняния.");
  // Switched on now, or for a new shop: only the orders from here on.
  const newShop = next.shops.some((s) => !cur.shops.includes(s));
  if (next.on && (!cur.on || newShop || !cur.onAt)) next.onAt = new Date().toISOString();
  await setSetting(cKey("confirm_link"), next);
  return next;
}

// ---- the link ----
const CHARS = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
const newToken = () => Array.from({ length: 16 }, () => CHARS[randomInt(CHARS.length)]).join("");
const linkOf = (token: string) => `${env("URL") || "https://mitko-poruchki.netlify.app"}/o/${token}`;

/** Waiting for the customer: new, not confirmed, not sent, not paid, not archived. */
const OPEN = `o.stage = 'new' AND o.confirmed_at IS NULL AND o.canceled_at IS NULL AND o.tracking_no IS NULL AND NOT o.cb_shipped
  AND o.archived_at IS NULL AND NOT coalesce(o.paid, false)`;

/** The order's link: the same one while it is valid, otherwise a new one. The caller has checked the order is the company's. */
export async function confirmLink(orderId: number): Promise<string> {
  const o = await one<any>(`SELECT o.id FROM orders o JOIN shops s ON s.id = o.shop WHERE o.id = $1 AND s.region = 'bg' AND ${inCompany("o.shop")} AND ${OPEN}`, [orderId]);
  if (!o) throw fail("Линк има само за нова, непотвърдена поръчка в България без товарителница.");
  const r = await one<{ token: string }>(
    `INSERT INTO order_confirm_links AS l (order_id, token) VALUES ($1, $2)
     ON CONFLICT (order_id) DO UPDATE SET
       token = CASE WHEN l.expires_at > now() AND l.answer IS NULL THEN l.token ELSE EXCLUDED.token END,
       expires_at = CASE WHEN l.expires_at > now() AND l.answer IS NULL THEN l.expires_at ELSE EXCLUDED.expires_at END,
       answer = NULL, answered_at = NULL
     RETURNING token`,
    [orderId, newToken()],
  );
  return linkOf(r!.token);
}

export type PublicOrder = { state: "open" | "confirmed" | "canceled" | "sent" | "gone"; id: number; company: number; no: string; name: string; shop: string; total: string; items: { name: string; qty: number }[] };

const euroOrder = (o: any) => fillTemplate("{сума}", { ...o, total: Number(o.total) });

/** What the customer sees by the token – only the first name, the products and the amount; no phone, address or e-mail. */
export async function publicOrder(token: string): Promise<PublicOrder | null> {
  if (!/^[A-Za-z0-9]{16}$/.test(token)) return null;
  const o = await one<any>(
    `SELECT o.*, s.company_id, s.label AS shop_label, s.domain AS shop_domain, (${OPEN}) AS open
       FROM order_confirm_links l JOIN orders o ON o.id = l.order_id JOIN shops s ON s.id = o.shop
      WHERE l.token = $1 AND l.expires_at > now()`,
    [token],
  );
  if (!o) return null;
  const state = o.open ? "open" : o.canceled_at || o.stage === "canceled" ? "canceled" : o.tracking_no || o.cb_shipped || !["new", "duplicate"].includes(o.stage) ? "sent" : o.confirmed_at ? "confirmed" : "gone";
  return {
    state,
    id: Number(o.id),
    company: Number(o.company_id),
    no: String(o.order_no),
    name: fillTemplate("{име}", o),
    shop: fillTemplate("{магазин}", o),
    total: euroOrder(o),
    items: (Array.isArray(o.items) ? o.items : []).slice(0, 20).map((i: any) => ({ name: String(i?.name || "").slice(0, 160), qty: Number(i?.qty) || 1 })),
  };
}

export const markOpened = (token: string) => q("UPDATE order_confirm_links SET opened_at = now() WHERE token = $1 AND opened_at IS NULL", [token]);

/** The button on the page. One answer per link, and only while the order still waits. */
export async function answerLink(token: string, answer: "yes" | "no", reason = ""): Promise<PublicOrder | null> {
  const p = await publicOrder(token);
  if (!p || p.state !== "open") return p;
  const won = await one(
    `UPDATE order_confirm_links l SET answer = $2, answered_at = now() FROM orders o
      WHERE l.token = $1 AND l.answer IS NULL AND l.expires_at > now() AND o.id = l.order_id AND ${OPEN} RETURNING l.order_id`,
    [token, answer],
  );
  if (won)
    await withCompany(p.company, async () => {
      if (answer === "yes") return confirmOrder(p.id, "клиентът", null, CLIENT);
      const why = CLIENT_REASONS.includes(reason) ? reason : "";
      return cancelOrder(p.id, `Отказана от клиента${why ? `: ${why}` : ""}`, null, { who: CLIENT });
    });
  return publicOrder(token);
}

// ---- the letters and the automatic refusal (from the sync, every 30 minutes) ----
const day = (d: Date) => new Intl.DateTimeFormat("bg-BG", { timeZone: "Europe/Sofia", day: "numeric", month: "long" }).format(d);

export function letter(kind: "first" | "reminder", o: any, link: string, cancelDay: string | null) {
  const f = (t: string) => fillTemplate(t, { ...o, total: Number(o.total) }).replace(/^Здравейте,\s*!/, "Здравейте!");
  const auto = cancelDay ? `\n\nАко не я потвърдите до ${cancelDay}, поръчката ще бъде отказана автоматично.` : "";
  const brand = shopName(o.shop_label, o.shop_domain);
  // velik's structure: the greeting as the title, the order box and who gets it; the link is the button.
  const oc = orderCard(o, "bg");
  const cardOf = (title: string): MailCard => ({ brand, lang: "bg", titleIfNone: title, order: oc.order, box: oc.box, button: { label: cardLabels("bg").confirm, url: link } });
  const from = brand ? { fromName: brand } : {};
  return kind === "first"
    ? {
        card: cardOf(f("Потвърдете поръчката си от {магазин}")), ...from,
        subject: f("Потвърдете поръчката си от {магазин}"),
        text: f("Здравейте, {име}!\n\nПолучихме поръчка № {номер} от {магазин} за {сума}. Плащате при получаване.\n\nМоля, потвърдете я тук:") + "\n" + link + `\n\nНа същата страница може и да я откажете.${auto}`,
      }
    : {
        card: cardOf(f("Поръчката Ви от {магазин} чака потвърждение")), ...from,
        subject: f("Напомняне: поръчката Ви от {магазин} чака потвърждение"),
        text: f("Здравейте, {име}!\n\nПоръчка № {номер} от {магазин} за {сума} още не е потвърдена.\n\nПотвърдете я тук:") + "\n" + link + auto,
      };
}

export async function runConfirmLinks(deadline: number) {
  const cfg = await confirmSettings();
  if (!cfg.on || !cfg.shops.length || !cfg.onAt) return { skipped: "off" };
  if (quietNow()) return { skipped: "night" };
  if (!(await emailSettings()).configured) return { skipped: "no email" };
  const out = { sent: 0, reminded: 0, canceled: 0, failed: 0 };
  const FROM = `FROM orders o JOIN shops s ON s.id = o.shop LEFT JOIN order_confirm_links l ON l.order_id = o.id
     WHERE ${inCompany("o.shop")} AND s.region = 'bg' AND s.active AND o.shop = ANY($1) AND o.source = 'shop' AND o.ordered_at >= $2 AND ${OPEN}`;
  const COLS = "o.*, s.label AS shop_label, s.domain AS shop_domain, l.sent_at";
  const base = [cfg.shops, cfg.onAt];
  const cancelDay = (sent: Date) => (cfg.cancelOn ? day(new Date(sent.getTime() + cfg.cancelDays * 86400e3)) : null);

  // 1) The link, a few minutes after the order.
  for (const o of await q<any>(`SELECT ${COLS} ${FROM} AND o.ordered_at < now() - make_interval(mins => $3) AND o.ordered_at > now() - interval '2 days'
      AND l.sent_at IS NULL AND l.error IS NULL AND coalesce(o.email, '') <> '' AND o.email NOT ILIKE '%@no.email' ORDER BY o.ordered_at LIMIT 20`, [...base, cfg.after])) {
    if (Date.now() > deadline) return out;
    if (!validEmail(o.email)) continue;
    const link = await confirmLink(Number(o.id));
    try {
      const m = letter("first", o, link, cancelDay(new Date()));
      await sendEmail({ to: o.email, name: o.customer_name || undefined, ...m });
      await q("UPDATE order_confirm_links SET sent_at = now() WHERE order_id = $1", [o.id]);
      await addEvent(Number(o.id), "confirm", `Изпратен линк за потвърждение до ${o.email}`, { auto: "confirm_link" }, null, "OrderDesk");
      out.sent++;
    } catch (e: any) {
      // Kept, so it is not tried on every run – and an order whose letter failed is never refused by itself.
      await q("UPDATE order_confirm_links SET error = $2 WHERE order_id = $1", [o.id, String(e.message).slice(0, 300)]);
      await addEvent(Number(o.id), "confirm", `Линкът за потвърждение не е изпратен: ${String(e.message).slice(0, 200)}`, { auto: "confirm_link", ok: false }, null, "OrderDesk");
      out.failed++;
    }
  }
  if (!cfg.cancelOn) return out;

  // 2) The reminder, the day before the refusal.
  for (const o of await q<any>(`SELECT ${COLS} ${FROM} AND l.answer IS NULL AND l.sent_at < now() - make_interval(days => $3) AND l.reminded_at IS NULL AND l.error IS NULL
      AND coalesce(o.note, '') = '' ORDER BY l.sent_at LIMIT 20`, [...base, cfg.cancelDays - 1])) {
    if (Date.now() > deadline) return out;
    try {
      const m = letter("reminder", o, await confirmLink(Number(o.id)), day(new Date(Date.now() + 86400e3)));
      await sendEmail({ to: o.email, name: o.customer_name || undefined, ...m });
      await q("UPDATE order_confirm_links SET reminded_at = now() WHERE order_id = $1", [o.id]);
      await addEvent(Number(o.id), "confirm", `Напомняне за потвърждение до ${o.email}`, { auto: "confirm_reminder" }, null, "OrderDesk");
      out.reminded++;
    } catch (e: any) {
      await q("UPDATE order_confirm_links SET error = $2 WHERE order_id = $1", [o.id, String(e.message).slice(0, 300)]);
      out.failed++;
    }
  }

  // 3) A full day after the reminder and still nothing: refused (it can be taken back with „Махни отказа“).
  for (const o of await q<any>(`SELECT o.id ${FROM} AND l.answer IS NULL AND l.error IS NULL AND l.reminded_at < now() - interval '24 hours' AND l.sent_at < now() - make_interval(days => $3)
      AND coalesce(o.note, '') = '' ORDER BY l.sent_at LIMIT 20`, [...base, cfg.cancelDays])) {
    if (Date.now() > deadline) return out;
    await cancelOrder(Number(o.id), NOT_CONFIRMED, null, { who: "OrderDesk" });
    out.canceled++;
  }
  return out;
}

/** „Защо се отказват поръчките“: the reasons of the last days, and what the links did. */
export async function refusals(days = 30) {
  const reasons = await q<any>(
    `SELECT coalesce(nullif(trim(o.cancel_reason), ''), 'Без причина') AS reason, count(*)::int AS n, round(coalesce(sum(o.total_eur), 0), 2)::float AS sum
       FROM orders o WHERE ${inCompany("o.shop")} AND o.canceled_at > now() - make_interval(days => $1) AND o.cb_status <> 'abandoned'
      GROUP BY 1 ORDER BY n DESC, reason LIMIT 15`,
    [days],
  );
  const links = await one<any>(
    `SELECT count(*)::int AS sent, count(l.opened_at)::int AS opened, count(*) FILTER (WHERE l.answer = 'yes')::int AS yes, count(*) FILTER (WHERE l.answer = 'no')::int AS no,
            count(*) FILTER (WHERE o.cancel_reason = $2)::int AS auto
       FROM order_confirm_links l JOIN orders o ON o.id = l.order_id WHERE ${inCompany("o.shop")} AND l.sent_at > now() - make_interval(days => $1)`,
    [days, NOT_CONFIRMED],
  );
  return { days, reasons, links };
}
