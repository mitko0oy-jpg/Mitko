// Read-only suggestions. An identical basket does not mean the courier has
// authorized a change of recipient. No reservation or courier request here.
import { courierOf } from "./cb.mts";
import { q } from "./db.mts";
import { bad, HttpError, notFound } from "./http.mts";
import { clean, nonCash, phoneKey, pickupBasket, recipientMatch } from "./redirect-match.mts";
import { companyId, shopScopeSql } from "./tenant.mts";

type Courier = "econt" | "speedy";
type Match = {
  id: number; number: string; shop: string; city: string;
  destination: string; total: number; lines: string[];
};

// Manual statuses can mask cancelled, shipped or duplicate orders.
export const pickupAvailable = (o: any) =>
  o.active && o.region === "bg" && (!o.country || /^(bg|bgr|bulgaria|българия)$/i.test(clean(o.country))) &&
  !o.archived_at && !o.canceled_at && !o.parcel_final && !o.delivered_at && o.dup_state !== "held" &&
  !["canceled", "cancelled", "completed", "archived", "abandoned", "returned"].includes(o.cb_status) &&
  !["canceled", "cancelled", "completed", "returned"].includes(o.mw_status) &&
  !o.waybill?.pending && !o.waybill?.transferPending &&
  (!o.waybill?.currency || o.waybill.currency === "EUR") &&
  !["calling","requested"].includes(o.call?.state) &&
  o.currency === "EUR" && !nonCash(o) && Number(o.total) > 0 &&
  (!clean(o.payment_method) || /cod|cash|налож|delivery/.test(clean(o.payment_method))) &&
  phoneKey(o.phone).length === 9 && !!clean(o.customer_name);

export async function pickupMatches(orderId: number) {
  if (!Number.isSafeInteger(orderId) || orderId < 1) throw bad("order", "Невалиден номер на поръчка.");
  // One snapshot for the parcel and candidates. Scope applies to BOTH sides.
  const rows = await q(`SELECT o.id, o.order_no, o.stage, o.courier, o.shipping_name, o.delivery,
      o.city, o.address, o.address2, o.country, o.phone, o.email, o.customer_name,
      o.tracking_no, o.waybill - 'pdf' AS waybill, o.parcel_status, o.parcel_final, o.office_since, o.track_error,
      o.confirmed_at, o.canceled_at, o.archived_at, o.delivered_at, o.cb_shipped, o.call,
      o.cb_status, o.mw_status, o.dup_state, o.items, o.currency, o.total, o.payment_method, o.paid,
      s.label AS shop_label, s.active, s.region
    FROM orders o JOIN shops s ON s.id = o.shop
    WHERE s.company_id = $1 ${shopScopeSql("o.shop")} AND (o.id = $2 OR
      (s.active AND s.region = 'bg' AND o.stage = 'new' AND o.confirmed_at IS NOT NULL
       AND o.tracking_no IS NULL AND o.parcel_status IS NULL AND NOT o.cb_shipped
       AND o.canceled_at IS NULL AND o.archived_at IS NULL AND NOT o.paid AND o.currency = 'EUR'))
    ORDER BY o.confirmed_at, o.ordered_at, o.id`, [companyId(), orderId]);
  const source = rows.find(row => Number(row.id) === orderId);
  if (!source) throw notFound("Не е намерена такава поръчка.");
  const courier: Courier = source.courier;
  const cod = Number(source.waybill?.cod ?? source.total);
  const parcel = pickupBasket(source.items);
  if (!pickupAvailable(source) || source.stage !== "at_office" || source.parcel_status !== "at_office" ||
      !source.office_since || source.track_error || !clean(source.tracking_no) ||
      (courier !== "econt" && courier !== "speedy") ||
      (source.waybill?.courier && source.waybill.courier !== courier) ||
      (source.waybill?.number && String(source.waybill.number) !== source.tracking_no) ||
      !Number.isFinite(cod) || cod <= 0 || cod !== Number(source.total) || !parcel.valid || !parcel.names.size)
    throw new HttpError(409, "unavailable", "Провери статуса, получателя, съдържанието и наложения платеж на пратката.");

  const matches: Match[] = [];
  for (const target of rows) {
    const match = pickupCandidate(source,target,courier);
    if (!match) continue;
    const d = target.delivery || {};
    // Do not put personal names, phones, full addresses or free-form office
    // descriptions into the suggestion list. Details belong on the order page.
    const destination = d.type === "address" ? "Адрес" :
      (d.type === "automat" ? "Автомат № " : "Офис № ") + d.officeId;
    matches.push({ id: match.id, number: match.number, shop: match.shop, city: match.city || "",
      destination, total: match.total, lines: match.lines });
  }
  return { courier, orderNo: String(source.order_no), trackingNo: String(source.tracking_no),
    lines: parcel.lines, cod, matches };
}


// Same checks for a suggestion and a locked pair. The list query already
// applies these conditions, but a reservation must recheck the selected row.
export function pickupCandidate(source:any,target:any,courier:Courier) {
    if (!target || target.stage!=="new" || target.tracking_no != null || target.parcel_status != null ||
        target.cb_shipped || target.waybill?.redirectedTo || !target.confirmed_at) return null;
    const cod = Number(source.waybill?.cod ?? source.total);
    if (target === source || !pickupAvailable(target) || clean(target.customer_name) === clean(source.customer_name) ||
        target.cb_status === "shipped" || ["shipped","redirected"].includes(target.mw_status) ||
        target.waybill?.number || (target.waybill?.cod != null && Number(target.waybill.cod) !== cod)) return null;
    const d = target.delivery || {};
    const shipVia = d.courier || target.courier || courierOf(target.shipping_name);
    if ((target.courier && target.courier !== shipVia) ||
        (target.waybill?.courier && target.waybill.courier !== shipVia)) return null;
    const match = recipientMatch(source, { ...target, shipVia }, courier, true);
    if (!match?.eligible || !Number.isSafeInteger(match.id)) return null;
    return match;
}
