// OrderDesk → ConvertBuilder: what happens here is written back to the shop's order (like Middleware did).
// Our waybill, a status changed by hand, „✕ Откажи“ and the courier's news become the shop's status, waybill and
// „платена“ – `PUT /orders/{id}` of the shop's API (PENDING / SHIPPED / COMPLETED / CANCELED, fulfillment, paid).
//
// Every change only marks the order (`cb_push_due`); the person's own action pushes at once, the rest (the courier's
// news, retries) goes with the sync. `cb_push` keeps what was last sent, so the same thing is never sent twice and a
// shop that refuses is not asked forever. The customer is never notified by the shop (`notifyCustomer: false`).
import { cb, CbError, normalize, siteFor } from "./cb.mts";
import { trackingUrl } from "./couriers.mts";
import { one, q } from "./db.mts";
import { addEvent } from "./edit.mts";
import { inCompany } from "./tenant.mts";

export type ShopWant = {
  status: "PENDING" | "SHIPPED" | "COMPLETED" | "CANCELED";
  paid?: true;
  fulfillment?: { courier: string; trackingNo: string; trackingUrl: string };
  /** The shop still shows a waybill we cancelled: send it empty. */
  clear?: true;
};

const LABEL: Record<string, string> = { speedy: "Speedy", econt: "Econt", gls: "GLS", boxnow: "BOX NOW", sameday: "Sameday" };
/** Not real shop orders (yet): a held duplicate, an abandoned cart, an archived one (but a blocked customer's refusal still goes out). */
const SKIP = new Set(["duplicate", "abandoned", "archived"]);
/** After this many failed tries of the same change we stop (the order's history says so). */
export const MAX_TRIES = 4;

/** What the shop should show for the order's stage here; null = leave the shop alone. */
export function wantFor(o: any): ShopWant | null {
  if (!(Number(o.cb_id) > 0) || (o.archived_at && o.block_state !== "blocked") || SKIP.has(o.stage)) return null;
  // A waybill we cancelled that the shop knows about (we told it, or it still shows the number).
  const showsCanceled = !!o.canceled_no && !o.tracking_no && (o.shop_tracking === o.canceled_no || o.shop_number === o.canceled_no);
  let stage = o.stage;
  // The shop's status is only our own echo (we sent it, nothing here backs it any more – the cancel or the status by
  // hand was taken back): for us the order waits again.
  const shopOnly = !o.manual_stage && !o.canceled_at && !o.parcel_status && !o.tracking_no && !o.mw_status;
  if (shopOnly && echoOf(o) && ["shipped", "delivered", "returned", "canceled"].includes(stage)) stage = "new";
  // „shipped“ only because the shop still says so after our cancelled waybill: the same.
  if (stage === "shipped" && showsCanceled && !o.parcel_status && !o.manual_stage) stage = "new";
  const f = o.tracking_no
    ? {
        courier: LABEL[o.courier] || String(o.courier || ""),
        trackingNo: String(o.tracking_no),
        trackingUrl: o.tracking_url || trackingUrl(o.courier, o.tracking_no) || "",
      }
    : undefined;
  switch (stage) {
    case "new":
      return { status: "PENDING", ...(showsCanceled ? { clear: true as const } : {}) };
    case "prepared":
    case "shipped":
    case "at_office":
      return { status: "SHIPPED", ...(f ? { fulfillment: f } : {}) };
    case "delivered":
      return { status: "COMPLETED", paid: true, ...(f ? { fulfillment: f } : {}) };
    case "returned":
    case "canceled":
      return { status: "CANCELED" };
    default:
      return null;
  }
}

/** The shop's status is the one we sent last (not one it had by itself). */
function echoOf(o: any): boolean {
  const p = o.cb_push;
  if (!p || !p.ok || p.same || typeof p.want !== "string") return false;
  try {
    return String(JSON.parse(p.want).status || "").toLowerCase() === String(o.cb_status || "").toLowerCase();
  } catch {
    return false;
  }
}

/** Does the shop already show it (from the last read of the order)? */
export function shopHas(o: any, w: ShopWant): boolean {
  if (String(o.cb_status || "").toUpperCase() !== w.status) return false;
  if (w.paid && !o.paid) return false;
  if (w.fulfillment && (o.shop_tracking || null) !== w.fulfillment.trackingNo) return false;
  // A waybill we cancelled is (or may be) still shown by the shop: it has to go.
  if (w.clear) return false;
  return true;
}

/** Something changed here that the shop should hear about. */
export async function markShopDue(id: number) {
  await q("UPDATE orders SET cb_push_due = now() WHERE id = $1 AND cb_id > 0", [id]);
}

const ROW = `SELECT o.id, o.shop, o.cb_id, o.stage, o.cb_status, o.paid, o.courier, o.tracking_no, o.tracking_url, o.archived_at, o.block_state,
       o.parcel_status, o.manual_stage, o.canceled_at, o.mw_status, o.cb_push, o.waybill->>'canceledNumber' AS canceled_no, o.waybill->>'shopNumber' AS shop_number,
       coalesce(o.raw->'fulfillment'->>'trackingNo', o.raw->'fulfillment'->>'tracking_no', o.raw->'fulfillment'->>'trackingNumber') AS shop_tracking
  FROM orders o WHERE o.id = $1`;

export type PushResult = "sent" | "same" | "skip" | "failed" | "gave_up" | "wait";

/**
 * Sends the order's state to its shop if the shop does not show it yet.
 * Never throws: a refusal is kept in `cb_push` (and once in the order's history) and tried again later.
 */
export async function pushToShop(id: number): Promise<PushResult> {
  const o = await one<any>(ROW, [id]);
  if (!o) return "skip";
  const w = wantFor(o);
  const done = async (r: PushResult, extra: Record<string, unknown> = {}) => {
    await q("UPDATE orders SET cb_push_due = NULL, cb_push = coalesce(cb_push, '{}'::jsonb) || $2 WHERE id = $1", [id, JSON.stringify(extra)]);
    return r;
  };
  if (!w) return done("skip");
  const want = JSON.stringify(w);
  const last = o.cb_push && o.cb_push.want === want ? o.cb_push : null;
  if (shopHas(o, w)) return done("same", { want, ok: true, at: new Date().toISOString(), same: true });
  if (last?.ok) return done("same");
  if (last && Number(last.tries) >= MAX_TRIES) return done("gave_up");
  const site = await siteFor(o.shop);
  if (!site) return done("skip");

  const clear = Boolean(w.clear);
  const body: Record<string, unknown> = { status: w.status, notifyCustomer: false };
  if (w.paid) body.paid = true;
  if (w.fulfillment) body.fulfillment = w.fulfillment;
  else if (clear) body.fulfillment = { courier: "", trackingNo: "", trackingUrl: "" };
  const path = `/orders/${encodeURIComponent(String(o.cb_id))}`;
  try {
    let d: any;
    try {
      d = await cb(site, path, { method: "PUT", body, timeoutMs: 8000 });
    } catch (e) {
      // The shop may not take an empty waybill: the status alone is still worth sending.
      if (!(clear && e instanceof CbError && e.status >= 400 && e.status < 500 && e.status !== 404)) throw e;
      delete body.fulfillment;
      d = await cb(site, path, { method: "PUT", body, timeoutMs: 8000 });
    }
    const item = d?.item && d.item.id ? d.item : d;
    const n = item && item.id ? normalize(item) : null;
    // The shop's answer is kept at once (the webhook brings the rest); our waybill is marked as known to the shop.
    await q(
      `UPDATE orders SET cb_push_due = NULL, cb_push = $2,
              cb_status = coalesce($3, cb_status), paid = coalesce($4, paid),
              cb_shipped = CASE WHEN $5::boolean IS NULL THEN cb_shipped
                                WHEN $6::text IS NOT NULL AND $6 = waybill->>'canceledNumber' THEN false ELSE $5 END,
              waybill = CASE WHEN $7::text IS NOT NULL AND waybill->>'number' = $7 THEN waybill || jsonb_build_object('shopNumber', $7::text) ELSE waybill END
        WHERE id = $1`,
      [
        id,
        JSON.stringify({ want, ok: true, at: new Date().toISOString(), tries: (Number(last?.tries) || 0) + 1 }),
        n?.cb_status || null,
        n ? n.paid : null,
        n ? n.cb_shipped : null,
        n?.tracking_no || null,
        w.fulfillment?.trackingNo || null,
      ],
    );
    return "sent";
  } catch (e: any) {
    const tries = (Number(last?.tries) || 0) + 1;
    const gone = e instanceof CbError && e.status === 404; // the shop no longer has the order
    const stop = gone || tries >= MAX_TRIES;
    await q(
      `UPDATE orders SET cb_push = $2, cb_push_due = CASE WHEN $3::boolean THEN NULL ELSE now() + ($4::text || ' minutes')::interval END WHERE id = $1`,
      [id, JSON.stringify({ want, ok: false, at: new Date().toISOString(), tries: gone ? MAX_TRIES : tries, error: String(e?.message || e).slice(0, 300) }), stop, String(20 * tries)],
    );
    if (tries === 1 || stop)
      await addEvent(
        id,
        "shop",
        stop
          ? `Магазинът (ConvertBuilder) не прие промяната и спряхме да опитваме: ${String(e?.message || e).slice(0, 200)}`
          : `Магазинът (ConvertBuilder) не прие промяната – ще опитаме пак: ${String(e?.message || e).slice(0, 200)}`,
      ).catch(() => null);
    return stop ? "gave_up" : "failed";
  }
}

/** Right after a person's action: mark it and push now (a slow shop never fails the action itself). */
export async function syncShopNow(id: number) {
  try {
    await markShopDue(id);
    return await pushToShop(id);
  } catch (e: any) {
    console.error("shop push", id, e?.message || e);
    return "failed" as PushResult;
  }
}

/** The waiting ones of the company (the courier's news, retries) – from the sync and the tracking job. */
export async function runShopPush(deadline: number) {
  const out: Record<string, number> = {};
  const rows = await q<{ id: number }>(
    `SELECT id FROM orders WHERE cb_push_due IS NOT NULL AND cb_push_due <= now() AND ${inCompany()} ORDER BY cb_push_due LIMIT 60`,
  );
  for (const r of rows) {
    if (Date.now() > deadline) break;
    const res = await pushToShop(r.id).catch(() => "failed" as PushResult);
    out[res] = (out[res] || 0) + 1;
  }
  return { due: rows.length, ...out };
}
