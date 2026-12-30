// Writing orders from ConvertBuilder into the database.
// The shop owns the order data; the waybill number is taken from the shop unless we made the waybill
// ourselves; the parcel status belongs to the courier and is only reset when the waybill number changes.
import { checkDuplicates } from "./duplicates.mts";
import { applyBlocked } from "./blocked.mts";
import { normalize } from "./cb.mts";
import { sofiaDay } from "./dates.mts";
import { one, q } from "./db.mts";
import { rateFor, type Rates } from "./fx.mts";

const COLS = [
  "shop", "cb_id", "order_no", "ordered_at", "day", "cb_status", "customer_name", "phone", "email", "country", "city", "zip",
  "address", "address2", "shipping_name", "delivery", "items", "currency", "sub_total", "shipping", "discount", "total", "fx",
  "total_eur", "paid", "payment_method", "courier", "tracking_no", "tracking_url", "tracking_source", "cb_shipped", "raw",
  "cb_items", "cb_sub_total", "cb_shipping", "cb_discount", "cb_total",
];
const OURS = "orders.edit IS NOT NULL";
const CONTACT = "orders.contact_edit IS NOT NULL";

// The shop's own amounts and products always go to cb_*; the shown ones follow the shop only while
// the order has no correction of ours (orders.edit).
// The courier's data for a parcel – forgotten when the shop starts showing a different waybill.
// A waybill we cancelled may still be in the shop (its API may not let us empty it): it never comes back from there.
const CANCELED_HERE = "(EXCLUDED.tracking_no IS NOT NULL AND EXCLUDED.tracking_no = orders.waybill->>'canceledNumber')";
// A store sync may report a second number during the MySpeedy handoff.
// Retain it for reconciliation without overwriting the reserved parcel.
const SPEEDY_HOLD = "coalesce(orders.waybill #>> '{transferPending,kind}' = 'myspeedy',false)";
const SPEEDY_LOCK = `(${SPEEDY_HOLD} OR coalesce(orders.waybill->>'speedyTransfer' = 'true',false))`;
const KEEP_OWN = `${SPEEDY_LOCK} OR orders.tracking_source = 'own' OR EXCLUDED.tracking_no IS NULL OR ${CANCELED_HERE}`;
const NEW_WAYBILL = `(NOT ${SPEEDY_LOCK} AND orders.tracking_source IS DISTINCT FROM 'own' AND EXCLUDED.tracking_no IS NOT NULL AND EXCLUDED.tracking_no IS DISTINCT FROM orders.tracking_no AND NOT ${CANCELED_HERE})`;
const SAME_CURRENCY = "orders.currency = EXCLUDED.currency";

const UPSERT_TAIL = `
ON CONFLICT (shop, cb_id) DO UPDATE SET
  order_no = EXCLUDED.order_no, ordered_at = EXCLUDED.ordered_at, day = EXCLUDED.day, cb_status = EXCLUDED.cb_status,
  customer_name = CASE WHEN ${CONTACT} THEN orders.customer_name ELSE EXCLUDED.customer_name END,
  phone = CASE WHEN ${CONTACT} THEN orders.phone ELSE EXCLUDED.phone END,
  email = CASE WHEN ${CONTACT} THEN orders.email ELSE EXCLUDED.email END,
  country = EXCLUDED.country,
  city = CASE WHEN ${CONTACT} THEN orders.city ELSE EXCLUDED.city END,
  zip = CASE WHEN ${CONTACT} THEN orders.zip ELSE EXCLUDED.zip END,
  address = CASE WHEN ${CONTACT} THEN orders.address ELSE EXCLUDED.address END,
  address2 = CASE WHEN ${CONTACT} THEN orders.address2 ELSE EXCLUDED.address2 END,
  delivery = CASE WHEN ${CONTACT} THEN orders.delivery ELSE EXCLUDED.delivery END,
  shipping_name = EXCLUDED.shipping_name, currency = EXCLUDED.currency,
  cb_items = EXCLUDED.cb_items, cb_sub_total = EXCLUDED.cb_sub_total, cb_shipping = EXCLUDED.cb_shipping,
  cb_discount = EXCLUDED.cb_discount, cb_total = EXCLUDED.cb_total,
  items = CASE WHEN ${OURS} THEN orders.items ELSE EXCLUDED.items END,
  sub_total = CASE WHEN ${OURS} THEN orders.sub_total ELSE EXCLUDED.sub_total END,
  shipping = CASE WHEN ${OURS} THEN orders.shipping ELSE EXCLUDED.shipping END,
  discount = CASE WHEN ${OURS} THEN orders.discount ELSE EXCLUDED.discount END,
  total = CASE WHEN ${OURS} THEN orders.total ELSE EXCLUDED.total END,
  fx = CASE WHEN ${SAME_CURRENCY} THEN orders.fx ELSE EXCLUDED.fx END,
  total_eur = round(CASE WHEN ${OURS} THEN orders.total ELSE EXCLUDED.total END / CASE WHEN ${SAME_CURRENCY} THEN orders.fx ELSE EXCLUDED.fx END, 2),
  paid = EXCLUDED.paid, payment_method = EXCLUDED.payment_method, raw = EXCLUDED.raw,
  waybill = CASE WHEN ${SPEEDY_HOLD} AND EXCLUDED.tracking_no IS NOT NULL
       AND EXCLUDED.tracking_no IS DISTINCT FROM orders.tracking_no
       AND orders.waybill #> '{transferPending,conflict}' IS NULL
    THEN jsonb_set(orders.waybill,'{transferPending,conflict}',
      jsonb_build_object('number',EXCLUDED.tracking_no,'via','cb','at',now()))
    ELSE orders.waybill END,
  cb_shipped = CASE WHEN ${SPEEDY_HOLD} AND EXCLUDED.tracking_no IS NOT NULL THEN orders.cb_shipped
    WHEN ${CANCELED_HERE} OR orders.waybill->>'speedyTransfer'='true' AND orders.waybill->>'redirectedTo' IS NOT NULL
    THEN false ELSE EXCLUDED.cb_shipped END,
  synced_at = now(),
  courier = CASE WHEN ${KEEP_OWN} THEN orders.courier ELSE EXCLUDED.courier END,
  tracking_url = CASE WHEN ${KEEP_OWN} THEN orders.tracking_url ELSE EXCLUDED.tracking_url END,
  tracking_source = CASE WHEN ${KEEP_OWN} THEN orders.tracking_source ELSE 'cb' END,
  tracking_no = CASE WHEN ${KEEP_OWN} THEN orders.tracking_no ELSE EXCLUDED.tracking_no END,
  parcel_status = CASE WHEN ${NEW_WAYBILL} THEN NULL ELSE orders.parcel_status END,
  parcel_text = CASE WHEN ${NEW_WAYBILL} THEN NULL ELSE orders.parcel_text END,
  parcel_at = CASE WHEN ${NEW_WAYBILL} THEN NULL ELSE orders.parcel_at END,
  parcel_final = CASE WHEN ${NEW_WAYBILL} THEN false ELSE orders.parcel_final END,
  parcel_events = CASE WHEN ${NEW_WAYBILL} THEN '[]'::jsonb ELSE orders.parcel_events END,
  tracked_at = CASE WHEN ${NEW_WAYBILL} THEN NULL ELSE orders.tracked_at END,
  office_since = CASE WHEN ${NEW_WAYBILL} THEN NULL ELSE orders.office_since END,
  delivered_at = CASE WHEN ${NEW_WAYBILL} THEN NULL ELSE orders.delivered_at END
RETURNING (xmax = 0) AS inserted`;

export async function upsertOrders(shop: { id: string; currency: string }, raws: any[], rates: Rates): Promise<{ inserted: number; updated: number }> {
  const seen = new Set<number>();
  const list = raws
    .filter((o) => o && Number.isFinite(Number(o.id)))
    .map((o) => ({ raw: o, n: normalize(o) }))
    .filter(({ n }) => !seen.has(n.cb_id) && !!seen.add(n.cb_id));
  let inserted = 0;
  let updated = 0;
  const fx = rateFor(shop.currency, rates);
  for (let i = 0; i < list.length; i += 100) {
    const chunk = list.slice(i, i + 100);
    const vals: unknown[] = [];
    const tuples = chunk.map(({ raw, n }, j) => {
      vals.push(
        shop.id, n.cb_id, n.order_no, n.ordered_at.toISOString(), sofiaDay(n.ordered_at), n.cb_status, n.customer_name, n.phone, n.email,
        n.country, n.city, n.zip, n.address, n.address2, n.shipping_name, JSON.stringify(n.delivery), JSON.stringify(n.items),
        shop.currency, n.sub_total, n.shipping, n.discount, n.total, fx, Math.round((n.total / fx) * 100) / 100, n.paid,
        n.payment_method, n.courier, n.tracking_no, n.tracking_url, n.tracking_no ? "cb" : null, n.cb_shipped, JSON.stringify(raw),
        JSON.stringify(n.items), n.sub_total, n.shipping, n.discount, n.total,
      );
      const b = j * COLS.length;
      return `(${COLS.map((_, k) => `$${b + k + 1}`).join(", ")})`;
    });
    const rows = await q<{ inserted: boolean }>(`INSERT INTO orders (${COLS.join(", ")}) VALUES ${tuples.join(", ")} ${UPSERT_TAIL}`, vals);
    for (const r of rows) r.inserted ? inserted++ : updated++;
  }
  // A blocked customer's order is refused and archived first – so it is nobody's duplicate either.
  if (inserted) {
    const s = await one<{ company_id: number }>("SELECT company_id FROM shops WHERE id = $1", [shop.id]);
    if (s) await applyBlocked(Number(s.company_id), { shop: shop.id }).catch((e) => console.error("blocked", e.message));
  }
  // A new order from a customer who just ordered is held as a duplicate before anyone calls or ships it.
  if (inserted) await checkDuplicates(shop.id).catch((e) => console.error("duplicates", e.message));
  return { inserted, updated };
}

export const STAGES = ["new", "duplicate", "prepared", "shipped", "at_office", "delivered", "returned", "canceled", "archived"] as const;
export type Stage = (typeof STAGES)[number];
