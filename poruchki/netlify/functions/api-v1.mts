// Публичното API за външни фирми (от 07.12.2026): с API ключ (Потребители → API ключове) една външна фирма – напр.
// кол център с своя система – чете поръчките на своите магазини и ги потвърждава, отказва, пише бележки и коригира
// клиента, доставката и продуктите. С правото waybill (от 15.12.2026) потвърждението може да пусне и товарителницата
// (за Google таблицата на кол центъра). Нищо друго: без SMS, статуси на ръка и другите магазини.
// Описанието за техния програмист е на /api-docs/.
import type { Config } from "@netlify/functions";
import { apiError, keyWho, needPerm, PERM_NAME, requireApiKey, type ApiKey } from "../lib/apikeys.mts";
import { trackingUrl } from "../lib/couriers.mts";
import { isDay } from "../lib/dates.mts";
import { one, q } from "../lib/db.mts";
import { editOrder } from "../lib/edit.mts";
import { body, clientIp, handle, json, str, sub } from "../lib/http.mts";
import { addNote, cancelOrder, clearNote, confirmOrder, editContact, uncancelOrder, unconfirmOrder } from "../lib/manage.mts";
import { STAGES } from "../lib/orders.mts";
import { phoneKey } from "../lib/match.mts";
import { phoneCheck } from "../lib/nekorekten.mts";
import { catalog } from "../lib/products.mts";
import { createFor } from "../lib/waybills.mts";
import { companyId, ownOrder, shopScopeSql } from "../lib/tenant.mts";

const ALL_STAGES = ["abandoned", ...STAGES] as string[];
const STAGE_BG: Record<string, string> = {
  abandoned: "Изоставена количка", new: "Нова", duplicate: "Дублирана", prepared: "Изготвена", shipped: "Изпратена", at_office: "В офис",
  delivered: "Взета", returned: "Върната", canceled: "Отказана", archived: "Архивирана",
};
const n2 = (x: unknown) => Math.round((Number(x) || 0) * 100) / 100;
const iso = (d: unknown) => (d ? new Date(d as string).toISOString() : null);

const COLS = `o.id, o.order_no, o.shop, s.label AS shop_label, s.region, o.ordered_at, o.stage, o.confirmed_at, o.confirmed_by,
  o.canceled_at, o.cancel_reason, o.customer_name, o.phone, o.email, o.city, o.zip, o.address, o.address2, o.delivery, o.items,
  o.currency, o.sub_total, o.shipping, o.discount, o.total, o.total_eur, o.payment_method, o.note, o.courier, o.tracking_no,
  o.tracking_url, o.parcel_status, o.parcel_text, o.parcel_at, o.cb_shipped, o.archived_at, o.dup_of, o.edit IS NOT NULL AS edited`;

/** Not sent yet: the customer, the delivery and the products can still change (after the waybill they cannot). */
const isOpen = (o: any) => !o.tracking_no && !o.cb_shipped && !o.parcel_status && ["new", "duplicate", "abandoned"].includes(o.stage);

/** One order as the API gives it – the same shape in the list and alone. */
function apiOrder(o: any) {
  const d = o.delivery || {};
  return {
    id: Number(o.id),
    number: o.order_no,
    shop: { id: o.shop, name: o.shop_label, abroad: o.region === "abroad" },
    created_at: iso(o.ordered_at),
    status: o.stage,
    status_text: STAGE_BG[o.stage] || o.stage,
    confirmed: Boolean(o.confirmed_at),
    confirmed_at: iso(o.confirmed_at),
    confirmed_by: o.confirmed_by || null,
    canceled_at: iso(o.canceled_at),
    cancel_reason: o.cancel_reason || null,
    duplicate_of: o.dup_of == null ? null : Number(o.dup_of),
    customer: {
      name: o.customer_name || "",
      phone: o.phone || "",
      email: o.email && !/@no\.email$/i.test(o.email) ? o.email : null,
      city: o.city || "",
      zip: o.zip || "",
      address: [o.address, o.address2].filter(Boolean).join(", "),
    },
    delivery: {
      type: ["office", "automat", "address"].includes(d.type) ? d.type : null,
      courier: d.courier || o.courier || null,
      office_id: d.officeId ? String(d.officeId) : null,
      office_name: d.officeName || null,
      before: d.before || null,
    },
    items: (Array.isArray(o.items) ? o.items : []).map((i: any) => {
      const qty = Number(i.qty) || 1;
      return { name: String(i.name || ""), qty, price: n2(Number(i.total) / qty), total: n2(i.total), sku: i.sku || null, digital: Boolean(i.digital) };
    }),
    currency: o.currency,
    subtotal: n2(o.sub_total),
    shipping: n2(o.shipping),
    discount: n2(o.discount),
    total: n2(o.total),
    total_eur: n2(o.total_eur),
    payment: o.payment_method || null,
    edited: Boolean(o.edited),
    note: o.note || null,
    tracking: o.tracking_no
      ? { courier: o.courier || null, number: o.tracking_no, url: o.tracking_url || trackingUrl(o.courier, o.tracking_no), status_text: o.parcel_text || null, updated_at: iso(o.parcel_at) }
      : null,
    archived: Boolean(o.archived_at),
    can_edit: isOpen(o),
  };
}

async function load(id: number) {
  const o = await one<any>(`SELECT ${COLS} FROM orders o JOIN shops s ON s.id = o.shop WHERE o.id = $1 AND s.company_id = $2${shopScopeSql("o.shop")}`, [id, companyId()]);
  if (!o) throw apiError(404, "not_found", "Няма такава поръчка.");
  return o;
}

async function full(id: number) {
  const o = apiOrder(await load(id));
  const history = await q<any>(
    `SELECT e.at, e.kind, e.text, coalesce(u.name, e.who) AS who FROM order_events e LEFT JOIN users u ON u.id = e.user_id WHERE e.order_id = $1 ORDER BY e.at, e.id`,
    [id],
  );
  return { ...o, history: history.map((h) => ({ at: iso(h.at), kind: h.kind, text: h.text, by: h.who || null })) };
}

async function list(u: URLSearchParams) {
  const per = Math.max(1, Math.min(100, Math.trunc(Number(u.get("per"))) || 50));
  const page = Math.max(1, Math.min(10000, Math.trunc(Number(u.get("page"))) || 1));
  const params: unknown[] = [companyId()];
  const parts = ["s.company_id = $1", "s.active"];
  const add = (sql: string, v: unknown) => {
    params.push(v);
    parts.push(sql.replaceAll("?", `$${params.length}`));
  };
  const statuses = str(u.get("status"), 200).split(",").map((x) => x.trim()).filter(Boolean);
  const bad = statuses.filter((x) => !ALL_STAGES.includes(x));
  if (bad.length) throw apiError(400, "status", `Непознат статус: ${bad.join(", ")}. Може: ${ALL_STAGES.join(", ")}.`);
  if (statuses.length) add("o.stage = ANY(?)", statuses);
  const confirmed = u.get("confirmed");
  if (confirmed === "yes") parts.push("o.confirmed_at IS NOT NULL");
  if (confirmed === "no") parts.push("o.confirmed_at IS NULL");
  const shop = str(u.get("shop"), 20);
  if (shop) add("o.shop = ?", shop);
  const from = u.get("from");
  const to = u.get("to");
  if (from && !isDay(from)) throw apiError(400, "from", "from е дата ГГГГ-ММ-ДД.");
  if (to && !isDay(to)) throw apiError(400, "to", "to е дата ГГГГ-ММ-ДД.");
  if (from) add("o.day >= ?", from);
  if (to) add("o.day <= ?", to);
  const since = u.get("since");
  if (since) {
    const t = new Date(since);
    if (Number.isNaN(t.getTime())) throw apiError(400, "since", "since е дата и час (ISO 8601), напр. 2026-12-07T10:00:00Z.");
    add("o.ordered_at >= ?", t.toISOString());
  }
  const search = str(u.get("q"), 60);
  if (search) {
    const digits = search.replace(/\D/g, "");
    const no = search.replace(/^[#№\s]+/, "");
    if (digits.length >= 6 && digits.length === search.replace(/[\s+()-]/g, "").length) add("right(regexp_replace(o.phone, '\\D', '', 'g'), 9) = ?", digits.slice(-9));
    else add("o.order_no = ?", no);
  }
  if (u.get("archived") !== "1") parts.push("o.archived_at IS NULL");
  const where = `${parts.join(" AND ")}${shopScopeSql("o.shop")}`;
  const order = u.get("sort") === "old" ? "o.ordered_at ASC, o.id ASC" : "o.ordered_at DESC, o.id DESC";
  const [rows, count] = await Promise.all([
    q<any>(`SELECT ${COLS} FROM orders o JOIN shops s ON s.id = o.shop WHERE ${where} ORDER BY ${order} LIMIT ${per} OFFSET ${(page - 1) * per}`, params),
    one<any>(`SELECT count(*)::int AS n FROM orders o JOIN shops s ON s.id = o.shop WHERE ${where}`, params),
  ]);
  const total = count?.n || 0;
  return { page, per, total, pages: Math.ceil(total / per), orders: rows.map(apiOrder) };
}

async function me(k: ApiKey) {
  const shops = await q<any>("SELECT id, label, domain, region, currency FROM shops WHERE company_id = $1 AND id = ANY($2) ORDER BY position, label", [companyId(), k.shops]);
  return {
    name: k.name,
    shops: shops.map((s) => ({ id: s.id, name: s.label, domain: s.domain, abroad: s.region === "abroad", currency: s.currency })),
    permissions: ["read", ...k.perms],
    permissions_text: ["чете поръчките", ...k.perms.map((p) => PERM_NAME[p])],
    limits: { per_minute: 120, per_hour: 3000 },
  };
}

/** For a changed order abroad: the warehouse there (BigArena) takes the order straight from the shop. */
const ABROAD_NOTE =
  "Поръчката е за чужбина: складът (BigArena) я взима направо от магазина. Промяната е записана в OrderDesk, но там трябва да се направи и при тях.";

function mustBeOpen(o: any) {
  if (!isOpen(o)) throw apiError(409, "already_sent", "Поръчката вече е изпратена, има товарителница или не е нова – тя не може да се променя оттук.");
}

/** The fields of the API (snake_case, delivery.office_id) as the contact form of OrderDesk takes them. */
function contactInput(b: any) {
  const c: any = {};
  for (const k of ["name", "phone", "email", "city", "zip", "address"]) if (b?.[k] !== undefined) c[k] = typeof b[k] === "string" ? b[k] : String(b[k] ?? "");
  const d = b?.delivery;
  if (d && typeof d === "object") {
    c.delivery = {};
    if (d.type !== undefined) c.delivery.type = d.type;
    if (d.courier !== undefined) c.delivery.courier = d.courier;
    if (d.office_id !== undefined) c.delivery.officeId = d.office_id == null ? "" : String(d.office_id);
    if (d.office_name !== undefined) c.delivery.officeName = d.office_name == null ? "" : String(d.office_name);
    if (d.before !== undefined) c.delivery.before = d.before == null ? "" : String(d.before);
  }
  return c;
}

const STOP_STAGE: Record<string, string> = {
  canceled: "отказана", duplicate: "задържана като дублирана", abandoned: "изоставена количка", returned: "върната", delivered: "вече е взета", archived: "архивирана",
};

/**
 * „Потвърди и прати“ (право waybill): the call centre says yes → the order is confirmed and its waybill made, like after
 * a „да“ to the AI agent. Nothing is done when the order is not one to send now (wrong phone, canceled, a held duplicate,
 * an abandoned cart, abroad); the waybill is skipped – with the reason – when nekorekten has reports on the phone or the
 * courier refuses. Again for the same order: nothing new, the same waybill back.
 */
async function confirmAndShip(id: number, key: ApiKey, b: any) {
  needPerm(key, "waybill");
  const who = keyWho(key);
  const o = await load(id);
  const phone = str(b.phone, 40);
  if (phone && phoneKey(phone) !== phoneKey(o.phone || "")) throw apiError(409, "phone_mismatch", "Телефонът не съвпада с поръчката – нищо не е направено.");
  const shipped = (extra: Record<string, unknown> = {}) => ({ created: false, courier: o.courier || null, number: o.tracking_no, ...extra });
  if (o.tracking_no || o.cb_shipped || o.parcel_status) {
    return { ok: true, warning: null, waybill: o.tracking_no ? shipped({ note: "Вече има товарителница." }) : { created: false, error: "Поръчката вече е изпратена." }, order: await full(id) };
  }
  const stage = o.archived_at ? "archived" : o.stage;
  if (STOP_STAGE[stage]) throw apiError(409, "not_new", `Поръчката е ${STOP_STAGE[stage]} – не е потвърдена и не е пратена.`);
  if (o.region === "abroad") throw apiError(409, "abroad", "Поръчката е за чужбина – там праща складът (BigArena); тук не правим товарителница.");

  const note = str(b.note, 1000);
  if (note) await addNote(id, note, null, who);
  if (!o.confirmed_at) await confirmOrder(id, who, null, who);
  const fail = async (error: string) => {
    await addNote(id, `⚠ Потвърдена от ${who}, но товарителницата не е пусната: ${error}`, null, who);
    return { created: false, error };
  };
  let waybill: Record<string, unknown>;
  const checked = await phoneCheck(o.phone || "").catch(() => null);
  if (Number(checked?.count) > 0) waybill = await fail(`клиентът има ${checked.count} сигнала в nekorekten – провери и я пусни на ръка.`);
  else {
    try {
      const made = await createFor(id, undefined, null);
      waybill = { created: true, courier: made.courier, number: made.number };
    } catch (e: any) {
      // Two calls at once: the other one is making it – not an error.
      const again = await one<any>("SELECT tracking_no, courier FROM orders WHERE id = $1", [id]);
      waybill = again?.tracking_no ? { created: false, courier: again.courier, number: again.tracking_no, note: "Вече има товарителница." } : await fail(String(e?.message || e).slice(0, 300));
    }
  }
  return { ok: true, warning: null, waybill, order: await full(id) };
}

export default handle(async (req, ctx) => {
  const key = await requireApiKey(req, clientIp(req, ctx));
  const who = keyWho(key);
  const [what, idStr, action, ...rest] = sub(req, "/api/v1");
  const u = new URL(req.url).searchParams;
  if (rest.length) throw apiError(404, "not_found", "Няма такъв адрес. Виж /api-docs/.");

  if (req.method === "GET" && what === "me" && !idStr) return json(await me(key));
  if (req.method === "GET" && what === "products" && !idStr) {
    const shop = str(u.get("shop"), 20);
    if (!shop || !key.shops.includes(shop)) throw apiError(400, "shop", `Посочи магазин: shop=${key.shops.join(" или ")}.`);
    return json({ shop, products: (await catalog(shop, str(u.get("q"), 60))).map((p) => ({ name: p.name, price: n2(p.price), sku: p.sku || null, image: p.image || null })) });
  }
  if (what !== "orders") throw apiError(404, "not_found", "Няма такъв адрес. Виж /api-docs/.");
  if (req.method === "GET" && !idStr) return json(await list(u));

  const id = Number(idStr);
  if (!/^\d+$/.test(String(idStr)) || !Number.isSafeInteger(id) || id <= 0) throw apiError(404, "not_found", "Няма такава поръчка.");
  await ownOrder(one, id); // another shop's order is simply not there (404)
  if (req.method === "GET" && !action) return json(await full(id));
  if (req.method !== "POST") throw apiError(405, "method", "Този адрес приема GET (четене) или POST (промяна).");
  const b = await body(req);
  let warning: string | null = null;

  switch (action) {
    case "confirm": {
      needPerm(key, "confirm");
      if (b.waybill === true) return json(await confirmAndShip(id, key, b));
      const note = str(b.note, 1000);
      if (note) await addNote(id, note, null, who);
      await confirmOrder(id, who, null, who);
      break;
    }
    case "unconfirm":
      needPerm(key, "confirm");
      await unconfirmOrder(id, null, who);
      break;
    case "cancel":
      needPerm(key, "confirm");
      await cancelOrder(id, str(b.reason, 300), null, { who });
      break;
    case "uncancel":
      needPerm(key, "confirm");
      await uncancelOrder(id, null, { who });
      break;
    case "note": {
      needPerm(key, "confirm");
      const text = str(b.text, 1000);
      if (text) await addNote(id, text, null, who);
      else await clearNote(id, null, who);
      break;
    }
    case "customer": {
      needPerm(key, "contact");
      const o = await load(id);
      mustBeOpen(o);
      await editContact(id, contactInput(b), null, who);
      if (o.region === "abroad") warning = ABROAD_NOTE;
      break;
    }
    case "items": {
      needPerm(key, "items");
      const o = await load(id);
      mustBeOpen(o);
      const items = Array.isArray(b.items) ? b.items.map((i: any) => ({ name: i?.name, qty: i?.qty, price: i?.price, sku: i?.sku })) : b.items;
      const r = await editOrder(id, { items, shipping: b.shipping ?? Number(o.shipping), discount: b.discount ?? Number(o.discount) }, null, who);
      warning = r.warning || (o.region === "abroad" ? ABROAD_NOTE : null);
      break;
    }
    default:
      throw apiError(404, "not_found", "Няма такова действие. Може: confirm, unconfirm, cancel, uncancel, note, customer, items.");
  }
  return json({ ok: true, warning, order: await full(id) });
});

export const config: Config = { path: ["/api/v1", "/api/v1/*"] };
