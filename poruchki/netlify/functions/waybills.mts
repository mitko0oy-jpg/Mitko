import type { Config } from "@netlify/functions";
import { confirmEduSheet, listEduSheets, openEduSheet, prepareAfterLabel } from "../lib/edu-sheets.mts";
import { ENV_COMPANY } from "../lib/tenant.mts";
import { requireUser } from "../lib/auth.mts";
import { courierInfo } from "../lib/track.mts";
import { bad, body, forbidden, getCookie, handle, json, notFound, str, sub } from "../lib/http.mts";
import { alternatives, transferRecipient, cancelFor, clientsFor, createFor, draftForOrder, getDefaults, labelsFor, markPrintedPublic, officesFor, priceFor, printQueue, redirectFor, redirectInfo, saveDefaults } from "../lib/waybills.mts";
import { MAX_LABELS } from "../lib/label-pdf.mts";
import { getAutomation, saveAutomation } from "../lib/agent.mts";

const orderId = (v: unknown) => {
  const id = Number(v);
  if (!Number.isSafeInteger(id) || id <= 0) throw bad("order", "Няма такава поръчка.");
  return id;
};

export default handle(async (req, context) => {
  const user = await requireUser(req);
  const [what] = sub(req, "/api/waybills/");
  const u = new URL(req.url).searchParams;
  if (["edu-sheets","edu-sheet","edu-printed"].includes(what)) {
    const allowed = user.company===ENV_COMPANY && !!getCookie(req,"pr_s") &&
      context?.deploy?.context==="production" && context.deploy.published;
    if (what==="edu-sheets" && req.method==="GET") return json({sheets:allowed ? await listEduSheets() : null});
    if (!allowed) throw forbidden();
    if (req.method!=="POST") throw notFound();
    const data=await body(req);
    if (what==="edu-sheet") return json(await openEduSheet(orderId(data.orderId),user.id));
    if (what==="edu-printed") {
      await confirmEduSheet(orderId(data.orderId),str(data.tracking,24),user.id);
      return json({ok:true});
    }
    throw notFound();
  }

  if (req.method === "GET") {
    // Everything the waybill window needs, filled in from the order.
    if (what === "draft") {
      const { order: o, draft, defaults } = await draftForOrder(orderId(u.get("order")));
      return json({
        draft,
        defaults,
        couriers: await courierInfo(),
        order: {
          id: o.id, shop: o.shop_label, order_no: o.order_no, ordered_at: o.ordered_at, total: o.total, currency: o.currency, paid: o.paid,
          payment_method: o.payment_method, shipping_name: o.shipping_name, items: o.items, tracking_no: o.tracking_no,
          tracking_source: o.tracking_source, courier: o.courier, region: o.region,
        },
      });
    }
    if (what === "offices") return json({ offices: await officesFor(str(u.get("courier"), 10), str(u.get("q"), 60)) });
    // Redirecting a parcel on its way / at the office: where it goes now and what the courier allows.
    if (what === "recipients") return json(await alternatives(orderId(u.get("order")),u.has("target")?orderId(u.get("target")):0));
    if (what === "redirect") return json(await redirectInfo(orderId(u.get("order"))));
    if (what === "clients") return json({ clients: await clientsFor(str(u.get("courier"), 10)) });
    if (what === "label") {
      const ids = String(u.get("ids") || "").split(",").map(Number).filter((n) => Number.isSafeInteger(n) && n > 0);
      if (!ids.length) throw bad("ids", "Няма избрани поръчки.");
      if (ids.length > MAX_LABELS) throw bad("ids", `Наведнъж се печатат до ${MAX_LABELS} етикета, а са избрани ${ids.length}.`);
      const pdf = await labelsFor(ids);
      return new Response(pdf, { headers: { "content-type": "application/pdf", "content-disposition": `inline; filename="etiketi-${ids.length}.pdf"`, "cache-control": "no-store" } });
    }
    if (what === "settings") return json({ defaults: await getDefaults(), automation: await getAutomation() });
    if (what === "queue") return json({ queue: await printQueue() });
    throw notFound();
  }

  if (req.method !== "POST") throw notFound();
  const b = await body(req);
  if (what === "price") return json(await priceFor(orderId(b.orderId), b.draft));
  if (what === "create") {
    const id=orderId(b.orderId);
    const label=await createFor(id, b.draft, user.id);
    // Do not hold up the courier response. The scheduled job also picks up automatic labels and missed runs.
    if (label.eduSheet && context?.deploy?.context==="production" && context.deploy.published && context.waitUntil) {
      try { context.waitUntil(prepareAfterLabel(id).catch(()=>{})); } catch { /* queued by the label itself */ }
    }
    return json(label);
  }
  if (what === "cancel") return json(await cancelFor(orderId(b.orderId), user.id));
  if (what === "recipient") return json(await transferRecipient(orderId(b.orderId),orderId(b.target),b,user.id));
  if (what === "redirect") return json(await redirectFor(orderId(b.orderId), b, user.id));
  if (what === "settings") {
    if (user.role !== "admin") throw bad("admin", "Само собственикът може да променя подателя.");
    const automation = b.automation ? await saveAutomation(b.automation) : await getAutomation();
    return json({ defaults: b.speedy || b.econt ? await saveDefaults(b) : await getDefaults(), automation });
  }
  if (what === "printed") {
    const ids = (Array.isArray(b.ids) ? b.ids : []).map(Number).filter((n: number) => Number.isSafeInteger(n) && n > 0).slice(0, 100);
    await markPrintedPublic(ids);
    return json({ ok: true });
  }
  throw notFound();
});

export const config: Config = { path: "/api/waybills/*" };
