import type { Config } from "@netlify/functions";
import { requireUser } from "../lib/auth.mts";
import { bad, body, forbidden, handle, json, notFound, sub } from "../lib/http.mts";
import {
  blankDraft, creditNote, draftFor, draftFromProforma, emailDraft, exportCsv, getInvoice, invoiceSettings, issueInvoice, issueProforma, list, months, pdfOf, PAYMENTS,
  saveInvoiceSettings, sendInvoice, voidProforma,
} from "../lib/invoices.mts";

// Фактури към клиентите (собственикът и служителите; настройките – само собственикът).
// GET  /api/invoices?month=2026-11&q=&order=&type=docs|proforma – списък (type: фактури и известия / проформи; без него – всичко)
// GET  /api/invoices/settings | POST /api/invoices/settings
// GET  /api/invoices/draft?order=ID                – чернова от поръчка (без order – празна, „Нова фактура“)
// GET  /api/invoices/draft?proforma=ID             – фактура от платена проформа
// GET  /api/invoices/export?month=                 – Excel (CSV) за месеца (без проформите)
// POST /api/invoices                               – издаване { orderId?, proformaId?, buyer, lines, issueDate, taxDate, payment, note, vatNote }
// POST /api/invoices/proforma                      – проформа { orderId?, buyer, lines, issueDate, dueDate, payment, note, vatNote }
// GET  /api/invoices/:id | GET /api/invoices/:id/pdf | GET /api/invoices/:id/email
// POST /api/invoices/:id/send { to, subject?, text?, copyMe? } | POST /api/invoices/:id/credit { reason, issueDate? }
// POST /api/invoices/:id/void { reason }           – анулира проформа
const listType = (v: string | null) => (v === "proforma" || v === "docs" ? v : undefined);

export default handle(async (req) => {
  const user = await requireUser(req);
  const url = new URL(req.url);
  const [a, b] = sub(req, "/api/invoices");

  if (req.method === "GET") {
    if (!a) {
      const order = Number(url.searchParams.get("order") || 0);
      const month = url.searchParams.get("month") || "";
      const type = listType(url.searchParams.get("type"));
      const [invoices, ms] = await Promise.all([
        list({ month, q: url.searchParams.get("q") || "", order: Number.isSafeInteger(order) && order > 0 ? order : undefined, type }),
        months(type),
      ]);
      // An annulled proforma is not counted.
      const counted = invoices.filter((i) => !i.voided_at);
      const sum = (k: "net" | "vat" | "total") => Math.round(counted.reduce((x, i) => x + i[k], 0) * 100) / 100;
      return json({ invoices, months: ms, totals: { count: invoices.length, net: sum("net"), vat: sum("vat"), total: sum("total") } });
    }
    if (a === "settings") return json({ settings: await invoiceSettings(), payments: PAYMENTS, canEdit: user.role === "admin" });
    if (a === "draft") {
      if (url.searchParams.get("proforma")) {
        const id = Number(url.searchParams.get("proforma"));
        if (!Number.isSafeInteger(id) || id <= 0) throw notFound("Няма такава проформа.");
        return json(await draftFromProforma(id));
      }
      if (!url.searchParams.get("order")) return json(await blankDraft());
      const id = Number(url.searchParams.get("order"));
      if (!Number.isSafeInteger(id) || id <= 0) throw notFound("Няма такава поръчка.");
      return json(await draftFor(id));
    }
    if (a === "export") {
      const m = url.searchParams.get("month") || "";
      if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(m)) throw bad("month", "Избери месец.");
      return new Response(await exportCsv(m), {
        headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="fakturi_${m}.csv"`, "cache-control": "no-store" },
      });
    }
    const id = Number(a);
    if (!Number.isSafeInteger(id)) throw notFound();
    if (!b) return json(await getInvoice(id));
    if (b === "pdf") {
      const { bytes, fileName } = await pdfOf(id);
      const download = url.searchParams.get("dl") === "1";
      return new Response(new Uint8Array(bytes), {
        headers: { "content-type": "application/pdf", "content-disposition": `${download ? "attachment" : "inline"}; filename="${fileName}"`, "cache-control": "no-store" },
      });
    }
    if (b === "email") return json(await emailDraft(id));
    throw notFound();
  }

  if (req.method !== "POST") throw notFound();
  const data = await body(req, 200_000);
  if (a === "settings") {
    if (user.role !== "admin") throw forbidden("Само собственикът може да сменя данните на фирмата.");
    return json({ settings: await saveInvoiceSettings(data), payments: PAYMENTS, canEdit: true });
  }
  if (!a) return json(await issueInvoice(data, user));
  if (a === "proforma") return json(await issueProforma(data, user));
  const id = Number(a);
  if (!Number.isSafeInteger(id)) throw notFound();
  if (b === "send") return json(await sendInvoice(id, data, user));
  if (b === "credit") return json(await creditNote(id, data, user));
  if (b === "void") return json(await voidProforma(id, data, user));
  throw notFound();
});

export const config: Config = { path: ["/api/invoices", "/api/invoices/*"] };
