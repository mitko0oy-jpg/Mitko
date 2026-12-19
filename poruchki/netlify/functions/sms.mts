import { serviceAdmin, serviceSend, serviceSettings, serviceDraft } from "../lib/service-sms.mts";
import type { Config } from "@netlify/functions";
import { requireUser } from "../lib/auth.mts";
import { companyId } from "../lib/tenant.mts";
import { hit, one } from "../lib/db.mts";
import { addEvent } from "../lib/edit.mts";
import { mobicaAdmin } from "../lib/mobica.mts";
import { bad, body, handle, json, notFound, str, sub, getCookie, forbidden } from "../lib/http.mts";
import { fillTemplate, PRICE_PER_PART, saveSmsSettings, sendSms, smsParts, smsProfile, smsSettings, toLatin } from "../lib/sms.mts";

async function order(id: unknown) {
  const n = Number(id);
  if (!Number.isSafeInteger(n) || n <= 0) throw bad("order", "Няма такава поръчка.");
  const o = await one<any>("SELECT o.*, s.label AS shop_label, s.domain AS shop_domain, s.region AS shop_region, s.active AS shop_active FROM orders o JOIN shops s ON s.id = o.shop WHERE o.id = $1 AND s.company_id = $2", [n, companyId()]);
  if (!o) throw notFound("Няма такава поръчка.");
  o.total = Number(o.total);
  return o;
}

const publicSettings = (s: Awaited<ReturnType<typeof smsSettings>>) => ({ configured: !!s.token, disconnected: s.disconnected, source: s.source, sender: s.sender, templates: s.templates, latin: s.latin, office: s.office, shippedAuto: s.shippedAuto, reorder: s.reorder, pricePerPart: PRICE_PER_PART });

export default handle(async (req) => {
  const user = await requireUser(req);
  const [what] = sub(req, "/api/sms/");
  const u = new URL(req.url).searchParams;

  if (what?.startsWith("mobica-")) {
    // Credentials and live tests require the owner's interactive session.
    if (!getCookie(req, "pr_s") || user.role !== "admin" || !user.owner) throw forbidden();
    if (what === "mobica-status" && req.method === "GET") return json(await mobicaAdmin(user, what, {}));
    if (req.method !== "POST" || !["mobica-connect","mobica-test","mobica-disconnect","mobica-check",
      "mobica-card-preview","mobica-card-test","mobica-card-check"].includes(what)) throw notFound();
    return json(await mobicaAdmin(user, what, await body(req, 4096)));
  }

  if (req.method === "GET") {
    if (what === "service-status") return json(await serviceAdmin(user, what, {}));
    // The SMS window: every template already filled in for this order.
    if (what === "draft") {
      const o = await order(u.get("order"));
      const draft = await serviceDraft(o);
      if (draft) return json(draft);
      const s = await smsSettings();
      const filled = Object.fromEntries(Object.entries(s.templates).map(([k, t]) => [k, fillTemplate(t.text, o)]));
      const suggested = o.stage === "at_office" ? "office" : o.tracking_no ? "shipped" : "confirm";
      return json({ ...publicSettings(s), phone: o.phone, name: o.customer_name, filled, suggested });
    }
    if (what === "settings") {
      const s = await smsSettings();
      let account = null;
      if (s.token && u.get("check") === "1") account = await smsProfile(s.token).catch((e) => ({ error: e.message }));
      return json({ ...publicSettings(s), account, service: await serviceSettings(user) });
    }
    if (what === "count") {
      const text = String(u.get("text") || "");
      return json(smsParts(u.get("latin") === "1" ? toLatin(text) : text));
    }
    throw notFound();
  }

  if (req.method !== "POST") throw notFound();
  const b = await body(req);

  if (what === "service-provider" && !getCookie(req, "pr_s")) throw forbidden();
  if (["service-provider","service-enable","service-routes","service-test","service-shipped","service-style"].includes(what)) return json(await serviceAdmin(user, what, b));

  if (what === "service-send") {
    if (!(await hit(`sms:${user.id}`, 40, 600))) throw bad("rate", "Твърде много SMS за кратко време. Изчакай малко.");
    return json(await serviceSend(user, await order(b.orderId), b));
  }

  if (what === "send") {
    if ((await serviceSettings(user))?.enabled) throw bad("stale","Отвори SMS прозореца отново за актуалния текст.");
    if (!(await hit(`sms:${user.id}`, 40, 600))) throw bad("rate", "Твърде много SMS за кратко време. Изчакай малко.");
    const o = await order(b.orderId);
    const raw = str(b.text, 700);
    const text = b.latin === true ? toLatin(raw) : raw;
    const phone = str(b.phone, 30) || o.phone;
    const r = await sendSms(phone, text);
    await addEvent(o.id, "sms", `SMS до ${phone}: ${text}`, { parts: r.parts, points: r.points, id: r.id, status: r.status }, user.id);
    return json({ ok: true, ...r });
  }

  if (what === "settings") {
    if (user.role !== "admin") throw bad("admin", "Само собственикът може да променя SMS настройките.");
    if (b?.removeToken === true && !user.owner) throw bad("owner", "Само собственикът може да изключи SMSAPI.");
    const s = await saveSmsSettings(b);
    let account = null;
    if (s.token) account = await smsProfile(s.token).catch((e) => ({ error: e.message }));
    return json({ ...publicSettings(s), account, service: await serviceSettings(user) });
  }

  // A real SMS to a number of your choice, to see how it arrives.
  if (what === "test") {
    if (user.role !== "admin") throw bad("admin", "Само собственикът може да праща пробен SMS.");
    const r = await sendSms(str(b.phone, 30), str(b.text, 300) || "Пробен SMS от платформата Поръчки.");
    return json({ ok: true, ...r });
  }

  throw notFound();
});

export const config: Config = { path: "/api/sms/*" };
