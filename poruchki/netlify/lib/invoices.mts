// Фактури към клиентите: настройки на доставчика, чернова от поръчка, издаване с поредна номерация,
// кредитно известие, проформа, PDF и изпращане по имейл (Brevo).
// Правила: една поредица номера за фирмата (фактури и известия заедно), без пропуски и без връщане назад;
// датите вървят с номерата (нова фактура не може да е с по-ранна дата от последната); издаденото не се трие.
// Проформата не е данъчен документ: своя поредица номера, срок за плащане, може да се анулира,
// а след плащането от нея се издава фактура (една на проформа).
import { getSetting, one, q, setSetting, tx } from "./db.mts";
import { bad, env, HttpError, notFound } from "./http.mts";
import { addDays, isDay, sofiaDay } from "./dates.mts";
import { cKey, companyId, ENV_COMPANY, ownOrder } from "./tenant.mts";
import { sendEmail, validEmail } from "./email.mts";
import { addEvent } from "./edit.mts";
import { accSettings, companyShops, DELIVERED_AT, payKind, r2, smeCovers, splitOrder } from "./sales.mts";
import { saveSettings as saveAccSettings } from "./acc.mts";
import { invoicePdf, type PdfInvoice } from "./invoice-pdf.mts";
import { bgDate, invoiceNo, money } from "./invoice-words.mts";

export type Seller = { name: string; eik: string; vatNo: string; address: string; mol: string; phone: string; email: string; iban: string; bank: string; bic: string };
// On an issued document the seller also has `registered` and, for a sale under the EU small-enterprise scheme, `exNo` (BG…-EX).
export type Buyer = { type: "company" | "person"; name: string; eik: string; vatNo: string; address: string; mol: string; phone: string; email: string };
export type InvSettings = {
  seller: Seller;
  place: string; // място на издаване
  compiler: string; // съставил
  nextNumber: number; // от кой номер да продължи (номерата преди OrderDesk)
  prevDate: string; // датата на последната фактура извън OrderDesk – новите не може да са по-рано
  emailSubject: string;
  emailText: string;
  proformaNext: number; // от кой номер да продължат проформите (отделна поредица)
  proformaDays: number; // срок за плащане по подразбиране (дни)
  proformaSubject: string;
  proformaText: string;
};

const EMPTY_SELLER: Seller = { name: "", eik: "", vatNo: "", address: "", mol: "", phone: "", email: "", iban: "", bank: "", bic: "" };
export const DEFAULT_SUBJECT = "Фактура № {номер} от {фирма}";
export const DEFAULT_TEXT = "Здравейте, {име}!\n\nИзпращаме Ви фактура № {номер} от {дата} на стойност {сума} (поръчка № {поръчка}). Фактурата е прикачена към писмото.\n\nБлагодарим Ви за поръчката!\n{фирма}";
export const PROFORMA_SUBJECT = "Проформа фактура № {номер} от {фирма}";
export const PROFORMA_TEXT =
  "Здравейте, {име}!\n\nИзпращаме Ви проформа фактура № {номер} от {дата} на стойност {сума}. Може да я платите по банков път до {срок}:\n\nПолучател: {фирма}\nIBAN: {iban}\nBIC: {bic}\nБанка: {банка}\nОснование: Проформа № {номер}\n\nСлед плащането ще Ви изпратим фактура.\n\nПоздрави,\n{фирма}";
const PROFORMA_DAYS = 7;
const NOT_REGISTERED = "Доставчикът не е регистриран по ЗДДС – не се начислява ДДС.";
// A sale to another EU state under the EU small-enterprise scheme (the EX number): no VAT, with this basis.
export const SME_NOTE = "Освободена доставка по режима за малки предприятия в ЕС – чл. 284, пар. 2 от Директива 2006/112/ЕО.";
export const PAYMENTS = ["Наложен платеж", "По банков път", "С карта", "В брой", "Платено онлайн"];

const s = (v: unknown, max = 200) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : typeof v === "number" ? String(v) : "");
const fail = (m: string) => new HttpError(400, "invoice", m);
const euro = (n: number) => `${money(n)} €`;

/** The defaults of company 1 from Netlify (INVOICE_DEFAULTS, JSON) – like the other env settings of company 1. */
function envDefaults(): Partial<InvSettings> & { seller?: Partial<Seller> } {
  if (companyId() !== ENV_COMPANY) return {};
  try {
    const d = JSON.parse(env("INVOICE_DEFAULTS") || "{}");
    return d && typeof d === "object" ? d : {};
  } catch {
    return {};
  }
}

/** The invoices and credit notes (one series) – or, with `proforma`, the proformas (a series of their own). */
async function usedNumbers(proforma = false) {
  const r = await one<{ n: string | null; d: string | null; c: string }>(
    `SELECT max(number)::text AS n, max(issue_date)::text AS d, count(*)::text AS c FROM invoices WHERE company_id = $1 AND ${proforma ? "kind = 'proforma'" : "kind <> 'proforma'"}`,
    [companyId()],
  );
  return { max: Number(r?.n || 0), lastDate: r?.d || "", count: Number(r?.c || 0) };
}

/** The settings as they work now: saved → Netlify defaults (company 1) → what Счетоводство knows (company, ЕИК). */
export async function invoiceSettings(): Promise<
  InvSettings & { next: number; lastDate: string; count: number; proformaNextNo: number; proformaCount: number; vatFrom: string; sme: { no: string; from: string }; missing: string[] }
> {
  const [saved, acc, used, usedPf] = await Promise.all([getSetting<any>(cKey("invoice")), accSettings(), usedNumbers(), usedNumbers(true)]);
  const sv = saved || {};
  const ed = envDefaults();
  const fromAcc: Partial<Seller> = { name: acc.companyName || "", eik: acc.eik || "", vatNo: acc.vatFrom && acc.eik ? `BG${acc.eik}` : "" };
  const seller: Seller = { ...EMPTY_SELLER };
  for (const k of Object.keys(EMPTY_SELLER) as (keyof Seller)[]) {
    const v = sv.seller?.[k] ?? ed.seller?.[k] ?? fromAcc[k] ?? "";
    seller[k] = String(v);
  }
  const set: InvSettings = {
    seller,
    place: String(sv.place ?? ed.place ?? ""),
    compiler: String(sv.compiler ?? ed.compiler ?? seller.mol ?? ""),
    nextNumber: Number(sv.nextNumber ?? ed.nextNumber ?? 1) || 1,
    prevDate: String(sv.prevDate ?? ed.prevDate ?? ""),
    emailSubject: String(sv.emailSubject || DEFAULT_SUBJECT),
    emailText: String(sv.emailText || DEFAULT_TEXT),
    proformaNext: Number(sv.proformaNext ?? ed.proformaNext ?? 1) || 1,
    proformaDays: Number(sv.proformaDays ?? ed.proformaDays ?? PROFORMA_DAYS) || PROFORMA_DAYS,
    proformaSubject: String(sv.proformaSubject || PROFORMA_SUBJECT),
    proformaText: String(sv.proformaText || PROFORMA_TEXT),
  };
  const missing = [
    !seller.name && "име на фирмата",
    !seller.eik && "ЕИК",
    !seller.address && "адрес",
  ].filter(Boolean) as string[];
  const lastDate = [used.lastDate, set.prevDate].filter(Boolean).sort().pop() || "";
  return {
    ...set,
    next: Math.max(used.max + 1, set.nextNumber),
    lastDate,
    count: used.count,
    proformaNextNo: Math.max(usedPf.max + 1, set.proformaNext),
    proformaCount: usedPf.count,
    vatFrom: acc.vatFrom || "",
    // The EX number lives in Счетоводство → Настройки (one value); Фактури → Настройки shows and changes the same.
    sme: { ...acc.sme },
    missing,
  };
}

export async function saveInvoiceSettings(input: any) {
  const cur = await invoiceSettings();
  const next: InvSettings = {
    seller: { ...cur.seller },
    place: cur.place,
    compiler: cur.compiler,
    nextNumber: cur.nextNumber,
    prevDate: cur.prevDate,
    emailSubject: cur.emailSubject,
    emailText: cur.emailText,
    proformaNext: cur.proformaNext,
    proformaDays: cur.proformaDays,
    proformaSubject: cur.proformaSubject,
    proformaText: cur.proformaText,
  };
  const sl = input?.seller;
  if (sl && typeof sl === "object") {
    if (sl.name !== undefined) next.seller.name = s(sl.name, 120);
    if (sl.eik !== undefined) {
      const e = s(sl.eik, 20).replace(/\D/g, "");
      if (e && !/^\d{9}(\d{4})?$/.test(e)) throw fail("ЕИК е 9 или 13 цифри.");
      next.seller.eik = e;
    }
    if (sl.vatNo !== undefined) {
      const v = s(sl.vatNo, 20).replace(/[\s.-]/g, "").toUpperCase();
      if (v && !/^[A-Z]{2}[0-9A-Z]{2,13}$/.test(v)) throw fail("ДДС номерът е като BG208651506.");
      next.seller.vatNo = v;
    }
    if (sl.address !== undefined) next.seller.address = s(sl.address, 200);
    if (sl.mol !== undefined) next.seller.mol = s(sl.mol, 80);
    if (sl.phone !== undefined) next.seller.phone = s(sl.phone, 40);
    if (sl.email !== undefined) {
      const e = s(sl.email, 200).toLowerCase();
      if (e && !validEmail(e)) throw fail("Провери имейла на фирмата.");
      next.seller.email = e;
    }
    if (sl.iban !== undefined) {
      const i = s(sl.iban, 50).replace(/\s/g, "").toUpperCase();
      if (i && !/^[A-Z]{2}\d{2}[A-Z0-9]{10,30}$/.test(i)) throw fail("Провери IBAN-а (напр. BG80BNBG96611020345678).");
      next.seller.iban = i.replace(/(.{4})/g, "$1 ").trim();
    }
    if (sl.bank !== undefined) next.seller.bank = s(sl.bank, 80);
    if (sl.bic !== undefined) {
      const b = s(sl.bic, 20).replace(/\s/g, "").toUpperCase();
      if (b && !/^[A-Z0-9]{8}([A-Z0-9]{3})?$/.test(b)) throw fail("BIC е 8 или 11 знака.");
      next.seller.bic = b;
    }
  }
  if (input?.place !== undefined) next.place = s(input.place, 60);
  if (input?.compiler !== undefined) next.compiler = s(input.compiler, 80);
  if (input?.nextNumber !== undefined && input.nextNumber !== null && input.nextNumber !== "") {
    const n = Number(String(input.nextNumber).replace(/\D/g, ""));
    if (!Number.isSafeInteger(n) || n < 1 || n > 9_999_999_999) throw fail("Номерът е от 1 до 9999999999.");
    const used = await usedNumbers();
    if (n <= used.max) throw fail(`В OrderDesk вече има фактура № ${invoiceNo(used.max)} – следващият номер трябва да е поне ${used.max + 1}.`);
    next.nextNumber = n;
  }
  if (input?.prevDate !== undefined) {
    const d = s(input.prevDate, 10);
    if (d && !isDay(d)) throw fail("Провери датата на последната фактура (ГГГГ-ММ-ДД).");
    next.prevDate = d;
  }
  if (input?.emailSubject !== undefined) next.emailSubject = s(input.emailSubject, 200) || DEFAULT_SUBJECT;
  if (input?.emailText !== undefined) next.emailText = (typeof input.emailText === "string" ? input.emailText.trim().slice(0, 3000) : "") || DEFAULT_TEXT;
  if (input?.proformaNext !== undefined && input.proformaNext !== null && input.proformaNext !== "") {
    const n = Number(String(input.proformaNext).replace(/\D/g, ""));
    if (!Number.isSafeInteger(n) || n < 1 || n > 9_999_999_999) throw fail("Номерът на проформата е от 1 до 9999999999.");
    const used = await usedNumbers(true);
    if (n <= used.max) throw fail(`В OrderDesk вече има проформа № ${invoiceNo(used.max)} – следващият номер трябва да е поне ${used.max + 1}.`);
    next.proformaNext = n;
  }
  if (input?.proformaDays !== undefined && input.proformaDays !== null && input.proformaDays !== "") {
    const n = Number(input.proformaDays);
    if (!Number.isInteger(n) || n < 1 || n > 90) throw fail("Срокът за плащане е от 1 до 90 дни.");
    next.proformaDays = n;
  }
  if (input?.proformaSubject !== undefined) next.proformaSubject = s(input.proformaSubject, 200) || PROFORMA_SUBJECT;
  if (input?.proformaText !== undefined) next.proformaText = (typeof input.proformaText === "string" ? input.proformaText.trim().slice(0, 3000) : "") || PROFORMA_TEXT;
  // Everything above is checked; a wrong EX number stops here, before anything is saved.
  if (input?.sme && typeof input.sme === "object") await saveAccSettings({ sme: { no: input.sme.no, from: input.sme.from } });
  await setSetting(cKey("invoice"), next);
  return invoiceSettings();
}

/** Registered for VAT on that day (Счетоводство → Настройки → „Регистрация по ДДС от“). Without it – yes. */
const registeredOn = (vatFrom: string, day: string) => !vatFrom || day.slice(0, 7) >= vatFrom;

// ---- money of an invoice ----
export type InLine = { name: string; qty: number; unit: string; gross: number; rate: number };
export type OutLine = InLine & { net: number; price: number; priceGross: number };

/**
 * The lines are given with VAT (as the shop sells). Per rate: base = sum with VAT / (1 + rate), VAT = the rest –
 * so the invoice total is exactly what the customer paid. The lines' values without VAT add up to the base.
 */
export function compute(input: InLine[]) {
  const groups = new Map<number, InLine[]>();
  for (const l of input) groups.set(l.rate, [...(groups.get(l.rate) || []), l]);
  const lines = new Map<InLine, OutLine>();
  const rates: { rate: number; base: number; vat: number; gross: number }[] = [];
  for (const [rate, ls] of [...groups.entries()].sort((a, b) => b[0] - a[0])) {
    const f = 1 + rate / 100;
    const gross = r2(ls.reduce((a, l) => a + l.gross, 0));
    const base = r2(gross / f);
    const vat = r2(gross - base);
    const outs = ls.map((l) => ({ ...l, gross: r2(l.gross), net: r2(l.gross / f), price: 0, priceGross: 0 }));
    const diff = r2(base - outs.reduce((a, l) => a + l.net, 0));
    if (Math.abs(diff) >= 0.005 && outs.length) {
      const big = outs.reduce((a, l) => (Math.abs(l.gross) > Math.abs(a.gross) ? l : a), outs[0]);
      big.net = r2(big.net + diff);
    }
    ls.forEach((l, i) => lines.set(l, outs[i]));
    rates.push({ rate, base, vat, gross });
  }
  // Unit prices: with VAT as sold; without VAT = that / (1 + rate), like Митко's Excel (4,90 € → 4,0833 €) –
  // 2 decimals when they make the value exactly, else 4.
  const unit = (total: number, exact: number, qty: number) => {
    const p2 = r2(exact);
    return Math.abs(p2 * qty - total) < 0.005 ? p2 : Math.round(exact * 10000) / 10000;
  };
  const out = input.map((l) => {
    const o = lines.get(l)!;
    o.priceGross = unit(o.gross, o.gross / o.qty, o.qty);
    o.price = unit(o.net, o.priceGross / (1 + o.rate / 100), o.qty);
    return o;
  });
  return {
    lines: out,
    rates,
    net: r2(rates.reduce((a, r) => a + r.base, 0)),
    vat: r2(rates.reduce((a, r) => a + r.vat, 0)),
    total: r2(rates.reduce((a, r) => a + r.gross, 0)),
  };
}

function cleanLines(input: unknown, registered: boolean): InLine[] {
  if (!Array.isArray(input) || !input.length) throw fail("Фактурата трябва да има поне един ред.");
  if (input.length > 60) throw fail("Твърде много редове (до 60).");
  return input.map((raw: any, i: number) => {
    const name = s(raw?.name, 200);
    const qty = Number(String(raw?.qty ?? "").replace(",", "."));
    const gross = Number(String(raw?.gross ?? "").replace(/\s/g, "").replace(",", "."));
    const rate = Number(raw?.rate ?? 20);
    if (!name) throw fail(`Ред ${i + 1}: напиши какво е.`);
    if (!(qty > 0 && qty <= 100000)) throw fail(`Провери количеството на „${name}“.`);
    if (!Number.isFinite(gross) || Math.abs(gross) > 1_000_000) throw fail(`Провери сумата на „${name}“.`);
    if (!Number.isInteger(rate) || rate < 0 || rate > 50) throw fail(`Провери ставката на ДДС на „${name}“.`);
    return { name, qty: Math.round(qty * 1000) / 1000, unit: s(raw?.unit, 12) || "бр.", gross: r2(gross), rate: registered ? rate : 0 };
  });
}

function cleanBuyer(b: any): Buyer {
  const type = b?.type === "company" ? "company" : "person";
  const buyer: Buyer = {
    type,
    name: s(b?.name, 150),
    eik: s(b?.eik, 20).replace(/\s/g, ""),
    vatNo: s(b?.vatNo, 20).replace(/[\s.-]/g, "").toUpperCase(),
    address: s(b?.address, 200),
    mol: s(b?.mol, 80),
    phone: s(b?.phone, 40),
    email: s(b?.email, 200).toLowerCase(),
  };
  if (!buyer.name) throw fail(type === "company" ? "Напиши името на фирмата." : "Напиши името на клиента.");
  if (type === "company") {
    if (!buyer.eik) throw fail("Напиши ЕИК на фирмата.");
    if (/^\d+$/.test(buyer.eik) && !/^\d{9}(\d{4})?$/.test(buyer.eik)) throw fail("ЕИК е 9 или 13 цифри.");
    if (!buyer.address) throw fail("Напиши адреса на фирмата (както е регистрирана).");
  }
  if (buyer.vatNo && !/^[A-Z]{2}[0-9A-Z]{2,13}$/.test(buyer.vatNo)) throw fail("ДДС номерът на получателя е като BG123456789.");
  if (buyer.email && !validEmail(buyer.email)) throw fail("Провери имейла на получателя.");
  if (type === "person") buyer.vatNo = buyer.vatNo || "";
  return buyer;
}

// ---- draft from an order ----
const PAY_TEXT: Record<string, string> = { cod_econt: "Наложен платеж", cod_speedy: "Наложен платеж", cod_other: "Наложен платеж", bank: "По банков път", card: "С карта", other: "Платено онлайн" };
const phone9 = (p: string) => String(p || "").replace(/\D/g, "").slice(-9);

/** Fields from the shop's order form that look like invoice data (Фирма, ЕИК, МОЛ, ДДС №…). */
function fromFormFields(raw: any): Partial<Buyer> {
  const f: Partial<Buyer> = {};
  for (const x of Array.isArray(raw?.additionalFields) ? raw.additionalFields : []) {
    const k = String(x?.field || "").toLowerCase();
    const v = s(x?.value, 200);
    if (!v) continue;
    if (/еик|булстат|eik|bulstat|ico|ičo/.test(k)) f.eik = v;
    else if (/ддс|vat|dds|dič|dic/.test(k)) f.vatNo = v;
    else if (/мол\b|^мол|mol\b|отговорно/.test(k)) f.mol = v;
    else if (/фирм|company|firma|дружеств/.test(k)) f.name = v;
    else if (/адрес.*(фирм|регистр|седалищ)|fakt|invoice address/.test(k)) f.address = v;
  }
  return f;
}

export async function draftFor(orderId: number) {
  await ownOrder(one, orderId);
  const o = await one<any>(
    `SELECT o.*, o.day::text AS day, s.label AS shop_label,
            CASE WHEN o.stage = 'delivered' THEN to_char(${DELIVERED_AT} AT TIME ZONE 'Europe/Sofia', 'YYYY-MM-DD') END AS delivered_day
       FROM orders o JOIN shops s ON s.id = o.shop WHERE o.id = $1`,
    [orderId],
  );
  if (!o) throw notFound("Няма такава поръчка.");
  const [set, acc, shops, existing, buyers] = await Promise.all([invoiceSettings(), accSettings(), companyShops(), list({ order: orderId }), knownBuyers()]);
  const shop = shops.find((x) => x.id === o.shop);
  if (!shop) throw notFound("Няма такава поръчка.");
  const today = sofiaDay(new Date());
  const taxDate = o.delivered_day && o.delivered_day <= today ? o.delivered_day : today;
  const registered = registeredOn(acc.vatFrom, taxDate);
  const sale = splitOrder({ ...o, delivered_day: taxDate }, acc, shop);
  // A sale to another EU state from the start of the small-enterprise scheme: no VAT, the EX number on the invoice.
  const smeOn = smeCovers(acc, sale.country, taxDate);
  // The shop's own rates (as without the scheme) – for when the scheme is switched off in the editor.
  const own = smeOn ? splitOrder({ ...o, delivered_day: taxDate }, { ...acc, sme: { no: "", from: "" } }, shop) : sale;

  // The customer: the invoice data they had last time (same phone), else from the order form, else the order.
  const p9 = phone9(o.phone);
  const prev = p9
    ? await one<any>(
        `SELECT i.buyer FROM invoices i JOIN orders x ON x.id = i.order_id
          WHERE i.company_id = $1 AND i.kind IN ('invoice', 'proforma') AND right(regexp_replace(x.phone, '\\D', '', 'g'), 9) = $2
          ORDER BY i.id DESC LIMIT 1`,
        [companyId(), p9],
      )
    : null;
  const form = fromFormFields(o.raw);
  const office = /^\s*До (офис|автомат)/i.test(o.address || "") || ["office", "automat"].includes(o.delivery?.type);
  const city = s(o.city, 80);
  const street = [o.address, o.address2].map((x: string) => s(x, 200)).filter((x: string) => x && !/^\s*До (офис|автомат)/i.test(x)).join(", ");
  const email = /@no\.email$/i.test(o.email || "") ? "" : s(o.email, 200);
  const fromOrder: Buyer = {
    type: form.eik || form.name ? "company" : "person",
    name: form.name || s(o.customer_name, 150),
    eik: form.eik || "",
    vatNo: form.vatNo || "",
    address: form.address || (city ? `гр. ${city.replace(/^(гр\.|с\.)\s*/i, "")}${!office && street ? `, ${street}` : ""}` : street),
    mol: form.mol || (form.name ? s(o.customer_name, 80) : ""),
    phone: s(o.phone, 40),
    email,
  };
  const buyer: Buyer = prev?.buyer ? { ...fromOrder, ...prev.buyer, phone: fromOrder.phone, email: fromOrder.email || prev.buyer.email || "" } : fromOrder;

  const warnings: string[] = [];
  const live = existing.filter((x) => x.kind === "invoice" && !x.credit_id);
  if (live.length) warnings.push(`Към тази поръчка вече има фактура № ${live.map((x) => invoiceNo(x.number)).join(", ")}.`);
  if (["returned", "canceled"].includes(o.stage)) warnings.push("Поръчката е върната/отказана – сигурен ли си, че трябва фактура?");
  if ((o.currency || "EUR") !== "EUR") warnings.push(`Поръчката е в ${o.currency} – във фактурата сумите са в евро по курса от деня на поръчката.`);
  if (sale.fixed) warnings.push(`Редовете на поръчката не дават сумата ѝ – ${sale.fixed}. Провери редовете.`);
  // Only for an invoice – a proforma has no tax event.
  const taxWarning = taxDate < addDays(today, -5) ? `Пратката е взета на ${bgDate(taxDate)} – фактурата се издава до 5 дни след данъчното събитие.` : "";

  return {
    order: { id: Number(o.id), order_no: o.order_no, shop: o.shop_label, stage: o.stage, total: Number(o.total_eur), currency: o.currency, delivered_day: o.delivered_day, day: o.day },
    buyer,
    buyerFrom: prev?.buyer ? "previous" : form.eik || form.name ? "form" : "order",
    // `usual` – the rate from Счетоводство, for when the scheme is switched off in the editor
    lines: sale.lines.map((l, i) => ({ name: l.name, qty: l.qty, unit: "бр.", gross: l.gross, rate: registered && !smeOn ? l.rate : 0, usual: registered ? own.lines[i]?.rate ?? l.rate : 0 })),
    issueDate: today,
    taxDate,
    dueDate: addDays(today, set.proformaDays),
    payment: PAY_TEXT[payKind(o)] || "Наложен платеж",
    registered,
    sme: smeInfo(set, smeOn, sale.country),
    vatNote: smeOn ? SME_NOTE : "",
    payments: PAYMENTS,
    existing,
    openProformas: openProformasOf(existing),
    proforma: null,
    buyers,
    warnings,
    taxWarning,
    settings: settingsBrief(set),
  };
}

type Settings = Awaited<ReturnType<typeof invoiceSettings>>;
/** For the editor: the EX number, from when, whether it is on for this document and the country of the order. */
const smeInfo = (set: Settings, on: boolean, country = "") => ({ no: set.sme.no, from: set.sme.from, on, country, note: SME_NOTE });
const settingsBrief = (set: Settings) => ({
  next: set.next,
  proformaNext: set.proformaNextNo,
  proformaDays: set.proformaDays,
  lastDate: set.lastDate,
  missing: set.missing,
  seller: set.seller,
  vatFrom: set.vatFrom,
});

/** Proformas of the order still waiting for the payment (not annulled, no invoice yet). */
const openProformasOf = (rows: Awaited<ReturnType<typeof list>>) =>
  rows.filter((x) => x.kind === "proforma" && !x.voided_at && !x.invoice_id).map((x) => ({ id: x.id, no: x.no, total: x.total, issue_date: x.issue_date, due_date: x.due_date }));

/** The customers who already got an invoice (the last data of each), to pick from in a new invoice. */
export async function knownBuyers() {
  const rows = await q<any>(
    `SELECT DISTINCT ON (lower(buyer->>'name'), coalesce(buyer->>'eik', '')) buyer, issue_date::text AS day
       FROM invoices WHERE company_id = $1 AND kind IN ('invoice', 'proforma')
      ORDER BY lower(buyer->>'name'), coalesce(buyer->>'eik', ''), id DESC`,
    [companyId()],
  );
  return rows.sort((a, b) => (a.day < b.day ? 1 : -1)).slice(0, 200).map((r) => r.buyer as Buyer);
}

/** „Нова фактура“ without an order (a sale by bank transfer, to a company…). */
export async function blankDraft() {
  const [set, acc, buyers] = await Promise.all([invoiceSettings(), accSettings(), knownBuyers()]);
  const today = sofiaDay(new Date());
  const registered = registeredOn(acc.vatFrom, today);
  return {
    order: null,
    buyer: { type: "company", name: "", eik: "", vatNo: "", address: "", mol: "", phone: "", email: "" } as Buyer,
    buyerFrom: "new",
    lines: [{ name: "", qty: 1, unit: "бр.", gross: 0, rate: registered ? acc.vat.physical : 0 }],
    issueDate: today,
    taxDate: today,
    dueDate: addDays(today, set.proformaDays),
    payment: "По банков път",
    registered,
    sme: smeInfo(set, false),
    payments: PAYMENTS,
    existing: [],
    openProformas: [],
    proforma: null,
    buyers,
    warnings: [] as string[],
    taxWarning: "",
    settings: settingsBrief(set),
  };
}

/**
 * The invoice for a paid proforma: its customer and lines; the tax event is the day of the payment
 * (today, can be changed). The order, if the proforma had one.
 */
export async function draftFromProforma(proformaId: number) {
  const pf = await getInvoice(proformaId);
  if (pf.kind !== "proforma") throw fail("Това не е проформа.");
  if (pf.voided_at) throw fail(`Проформа № ${pf.no} е анулирана.`);
  if (pf.invoice) throw fail(`От проформа № ${pf.no} вече има фактура № ${invoiceNo(pf.invoice.number)}.`);
  const [set, acc, buyers, existing] = await Promise.all([invoiceSettings(), accSettings(), knownBuyers(), pf.order_id ? list({ order: pf.order_id }) : Promise.resolve([])]);
  const today = sofiaDay(new Date());
  const registered = registeredOn(acc.vatFrom, today);
  const smeOn = Boolean(pf.seller?.exNo);
  const o = pf.order_id
    ? await one<any>("SELECT o.id, o.order_no, o.stage, o.total_eur, o.currency, o.day::text AS day, s.label AS shop_label FROM orders o JOIN shops s ON s.id = o.shop WHERE o.id = $1", [pf.order_id])
    : null;
  const warnings: string[] = [];
  const live = existing.filter((x) => x.kind === "invoice" && !x.credit_id);
  if (live.length) warnings.push(`Към поръчката вече има фактура № ${live.map((x) => invoiceNo(x.number)).join(", ")}.`);
  return {
    order: o ? { id: Number(o.id), order_no: o.order_no, shop: o.shop_label, stage: o.stage, total: Number(o.total_eur), currency: o.currency, delivered_day: null, day: o.day } : null,
    buyer: pf.buyer as Buyer,
    buyerFrom: "proforma",
    // Same sums with VAT; the rate as in the proforma (made before the VAT registration and invoiced after it → the usual rate).
    lines: (pf.lines as OutLine[]).map((l) => ({ name: l.name, qty: l.qty, unit: l.unit || "бр.", gross: l.gross, rate: registered && !smeOn ? (pf.seller?.registered === false ? acc.vat.physical : l.rate) : 0 })),
    issueDate: today,
    taxDate: today,
    dueDate: "",
    payment: pf.payment || "По банков път",
    registered,
    payments: PAYMENTS,
    existing,
    openProformas: [],
    proforma: { id: pf.id, no: pf.no, total: pf.total, issue_date: pf.issue_date },
    buyers,
    warnings,
    taxWarning: "",
    note: pf.note || "",
    vatNote: smeOn ? pf.vat_note || SME_NOTE : registered && pf.seller?.registered !== false ? pf.vat_note || "" : "",
    sme: smeInfo(set, smeOn),
    settings: settingsBrief(set),
  };
}

// ---- issue ----
type User = { id: number; name: string; email: string };

/** What an invoice and a proforma check alike: the order, the customer, the lines and the VAT on `vatDay`. */
async function prepare(input: any, set: Settings, vatDay: string, orderId: number | null) {
  if (set.missing.length) throw fail(`Първо попълни данните на фирмата във Фактури → Настройки (${set.missing.join(", ")}).`);
  if (orderId !== null) {
    if (!Number.isSafeInteger(orderId)) throw notFound("Няма такава поръчка.");
    await ownOrder(one, orderId);
  }
  const registered = registeredOn(set.vatFrom, vatDay);
  // The EU small-enterprise scheme: the EX number must be set and the day must be from its start; every line is 0%.
  const sme = input?.sme === true;
  if (sme && !set.sme.no) throw fail("Няма номер по режима за малки предприятия – напиши го във Фактури → Настройки.");
  if (sme && set.sme.from && vatDay < set.sme.from) throw fail(`Режимът за малки предприятия е от ${bgDate(set.sme.from)} – документът е с по-ранна дата.`);
  const buyer = cleanBuyer(input?.buyer);
  const lines = cleanLines(input?.lines, registered && !sme);
  const calc = compute(lines);
  if (calc.total <= 0) throw fail("Сумата за плащане трябва да е над 0.");
  const zero = calc.rates.some((r) => r.rate === 0 && Math.abs(r.gross) >= 0.01);
  const vatNote = sme ? s(input?.vatNote, 200) || SME_NOTE : registered ? s(input?.vatNote, 200) : NOT_REGISTERED;
  if (registered && zero && !vatNote) throw fail("Има ред с 0% ДДС – напиши основанието (членът от ЗДДС).");
  const seller = { ...set.seller, vatNo: registered ? set.seller.vatNo : "", registered, ...(sme ? { exNo: set.sme.no } : {}) };
  if (registered && !seller.vatNo) throw fail("Напиши ДДС номера на фирмата във Фактури → Настройки.");
  return { buyer, calc, vatNote, seller };
}

const orderIdOf = (v: unknown) => (v == null || v === "" ? null : Number(v));

export async function issueInvoice(input: any, user: User) {
  const set = await invoiceSettings();
  // From a paid proforma: its order, and only one invoice per proforma.
  let pf: Awaited<ReturnType<typeof getInvoice>> | null = null;
  if (input?.proformaId != null && input.proformaId !== "") {
    const pid = Number(input.proformaId);
    if (!Number.isSafeInteger(pid)) throw notFound("Няма такава проформа.");
    pf = await getInvoice(pid);
    if (pf.kind !== "proforma") throw fail("Това не е проформа.");
    if (pf.voided_at) throw fail(`Проформа № ${pf.no} е анулирана.`);
    if (pf.invoice) throw fail(`От проформа № ${pf.no} вече има фактура № ${invoiceNo(pf.invoice.number)}.`);
  }
  const orderId = orderIdOf(input?.orderId) ?? pf?.order_id ?? null;
  const today = sofiaDay(new Date());
  const issueDate = s(input?.issueDate, 10) || today;
  const taxDate = s(input?.taxDate, 10) || issueDate;
  if (!isDay(issueDate) || !isDay(taxDate)) throw fail("Провери датите (ГГГГ-ММ-ДД).");
  if (issueDate > today) throw fail("Датата на издаване не може да е в бъдещето.");
  if (taxDate > addDays(issueDate, 31) || taxDate < addDays(issueDate, -366)) throw fail("Провери датата на данъчното събитие.");
  const { buyer, calc, vatNote, seller } = await prepare(input, set, taxDate, orderId);

  const row = await tx(async (tq) => {
    await tq("SELECT pg_advisory_xact_lock(7262, $1)", [companyId()]);
    const [m] = await tq<any>("SELECT max(number)::text AS n, max(issue_date)::text AS d FROM invoices WHERE company_id = $1 AND kind <> 'proforma'", [companyId()]);
    const last = [m?.d || "", set.prevDate].filter(Boolean).sort().pop() || "";
    if (last && issueDate < last) throw fail(`Последната фактура е от ${bgDate(last)} – новата не може да е с по-ранна дата.`);
    if (pf) {
      const [taken] = await tq<any>("SELECT number FROM invoices WHERE proforma_id = $1 AND kind = 'invoice'", [pf.id]);
      if (taken) throw fail(`От проформа № ${pf.no} вече има фактура № ${invoiceNo(taken.number)}.`);
    }
    const number = Math.max(Number(m?.n || 0) + 1, set.nextNumber);
    const [r] = await tq<any>(
      `INSERT INTO invoices (company_id, number, kind, order_id, issue_date, tax_date, place, seller, buyer, lines, rates, net, vat, total, currency,
                             payment, vat_note, note, compiler, created_by, who, proforma_id)
       VALUES ($1, $2, 'invoice', $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, 'EUR', $14, $15, $16, $17, $18, $19, $20) RETURNING id, number`,
      [
        companyId(), number, orderId, issueDate, taxDate, set.place, JSON.stringify(seller), JSON.stringify(buyer), JSON.stringify(calc.lines), JSON.stringify(calc.rates),
        calc.net, calc.vat, calc.total, s(input?.payment, 60) || "Наложен платеж", vatNote, s(input?.note, 500), set.compiler || user.name || "", user.id, user.name || user.email,
        pf ? pf.id : null,
      ],
    );
    return r;
  });
  if (orderId !== null)
    await addEvent(orderId, "invoice", `Фактура № ${invoiceNo(row.number)} – ${euro(calc.total)} (${buyer.name})${pf ? ` – от проформа № ${pf.no}` : ""}`, { invoice: Number(row.id) }, user.id);
  return getInvoice(Number(row.id));
}

/**
 * Проформа фактура: the same customer and lines as an invoice, VAT as on the day of issue, a due date
 * and a number from its own series (the invoices keep theirs without gaps). Not a tax document.
 */
export async function issueProforma(input: any, user: User) {
  const set = await invoiceSettings();
  const orderId = orderIdOf(input?.orderId);
  const today = sofiaDay(new Date());
  const issueDate = s(input?.issueDate, 10) || today;
  const dueDate = s(input?.dueDate, 10) || addDays(issueDate, set.proformaDays);
  if (!isDay(issueDate) || !isDay(dueDate)) throw fail("Провери датите (ГГГГ-ММ-ДД).");
  if (issueDate > today) throw fail("Датата на издаване не може да е в бъдещето.");
  if (dueDate < issueDate) throw fail("Срокът за плащане не може да е преди датата на проформата.");
  if (dueDate > addDays(issueDate, 366)) throw fail("Срокът за плащане е до една година.");
  const payment = s(input?.payment, 60) || "По банков път";
  const { buyer, calc, vatNote, seller } = await prepare(input, set, issueDate, orderId);
  if (/банков/i.test(payment) && !seller.iban) throw fail("Напиши IBAN-а на фирмата във Фактури → Настройки – по него клиентът ще плати проформата.");

  const row = await tx(async (tq) => {
    await tq("SELECT pg_advisory_xact_lock(7263, $1)", [companyId()]);
    const [m] = await tq<any>("SELECT max(number)::text AS n FROM invoices WHERE company_id = $1 AND kind = 'proforma'", [companyId()]);
    const number = Math.max(Number(m?.n || 0) + 1, set.proformaNext);
    const [r] = await tq<any>(
      `INSERT INTO invoices (company_id, number, kind, order_id, issue_date, tax_date, due_date, place, seller, buyer, lines, rates, net, vat, total, currency,
                             payment, vat_note, note, compiler, created_by, who)
       VALUES ($1, $2, 'proforma', $3, $4, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, 'EUR', $14, $15, $16, $17, $18, $19) RETURNING id, number`,
      [
        companyId(), number, orderId, issueDate, dueDate, set.place, JSON.stringify(seller), JSON.stringify(buyer), JSON.stringify(calc.lines), JSON.stringify(calc.rates),
        calc.net, calc.vat, calc.total, payment, vatNote, s(input?.note, 500), set.compiler || user.name || "", user.id, user.name || user.email,
      ],
    );
    return r;
  });
  if (orderId !== null)
    await addEvent(orderId, "invoice", `Проформа № ${invoiceNo(row.number)} – ${euro(calc.total)} (${buyer.name}), платима до ${bgDate(dueDate)}`, { invoice: Number(row.id) }, user.id);
  return getInvoice(Number(row.id));
}

/** Annuls a proforma that will not be paid (it is not a tax document – nothing to credit). */
export async function voidProforma(id: number, input: any, user: User) {
  const pf = await getInvoice(id);
  if (pf.kind !== "proforma") throw fail("Анулира се само проформа – фактура се поправя с кредитно известие.");
  if (pf.voided_at) throw fail(`Проформа № ${pf.no} вече е анулирана.`);
  if (pf.invoice) throw fail(`От проформа № ${pf.no} вече има фактура № ${invoiceNo(pf.invoice.number)} – анулирай фактурата с кредитно известие.`);
  const reason = s(input?.reason, 200) || "Анулирана";
  await q("UPDATE invoices SET voided_at = now(), void_reason = $2 WHERE id = $1 AND kind = 'proforma' AND voided_at IS NULL", [id, reason]);
  if (pf.order_id) await addEvent(pf.order_id, "invoice", `Проформа № ${pf.no} е анулирана – ${reason}`, { invoice: id }, user.id);
  return getInvoice(id);
}

/** A credit note for the whole invoice (returned parcel, invoice issued by mistake): the same lines with a minus. */
export async function creditNote(id: number, input: any, user: User) {
  const inv = await getInvoice(id);
  if (inv.kind !== "invoice") throw fail("Кредитно известие се прави към фактура.");
  if (inv.credit) throw fail(`Към тази фактура вече има кредитно известие № ${invoiceNo(inv.credit.number)}.`);
  const reason = s(input?.reason, 200);
  if (!reason) throw fail("Напиши основанието (напр. „Върната пратка“ или „Грешни данни на получателя“).");
  const set = await invoiceSettings();
  const today = sofiaDay(new Date());
  const issueDate = s(input?.issueDate, 10) || today;
  if (!isDay(issueDate) || issueDate > today) throw fail("Провери датата.");
  if (issueDate < inv.issue_date) throw fail("Известието не може да е с дата преди фактурата.");
  const neg = (n: number) => (n ? -n : 0);
  const lines = inv.lines.map((l: OutLine) => ({ ...l, qty: neg(l.qty), net: neg(l.net), gross: neg(l.gross) }));
  const rates = inv.rates.map((r: any) => ({ rate: r.rate, base: neg(r.base), vat: neg(r.vat), gross: neg(r.gross) }));
  const row = await tx(async (tq) => {
    await tq("SELECT pg_advisory_xact_lock(7262, $1)", [companyId()]);
    const [m] = await tq<any>("SELECT max(number)::text AS n, max(issue_date)::text AS d FROM invoices WHERE company_id = $1 AND kind <> 'proforma'", [companyId()]);
    const last = [m?.d || "", set.prevDate].filter(Boolean).sort().pop() || "";
    if (last && issueDate < last) throw fail(`Последният документ е от ${bgDate(last)} – известието не може да е с по-ранна дата.`);
    const number = Math.max(Number(m?.n || 0) + 1, set.nextNumber);
    const [r] = await tq<any>(
      `INSERT INTO invoices (company_id, number, kind, order_id, ref_id, issue_date, tax_date, place, seller, buyer, lines, rates, net, vat, total, currency,
                             payment, vat_note, reason, compiler, created_by, who)
       VALUES ($1, $2, 'credit', $3, $4, $5, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20) RETURNING id, number`,
      [
        companyId(), number, inv.order_id, inv.id, issueDate, set.place || inv.place, JSON.stringify(inv.seller), JSON.stringify(inv.buyer), JSON.stringify(lines), JSON.stringify(rates),
        neg(inv.net), neg(inv.vat), neg(inv.total), inv.currency, s(input?.payment, 60), inv.vat_note, reason, set.compiler || user.name || "", user.id, user.name || user.email,
      ],
    );
    return r;
  });
  if (inv.order_id) await addEvent(inv.order_id, "invoice", `Кредитно известие № ${invoiceNo(row.number)} към фактура № ${invoiceNo(inv.number)} – ${reason}`, { invoice: Number(row.id) }, user.id);
  return getInvoice(Number(row.id));
}

// ---- read ----
const num = (v: any) => (v == null ? 0 : Number(v));

export async function getInvoice(id: number) {
  const r = await one<any>(
    `SELECT i.*, i.issue_date::text AS issue_date, i.tax_date::text AS tax_date, i.due_date::text AS due_date, o.order_no, s.label AS shop_label,
            ref.number AS ref_number, ref.issue_date::text AS ref_date, cr.id AS credit_id, cr.number AS credit_number, cr.issue_date::text AS credit_date,
            pf.number AS pf_number, pf.issue_date::text AS pf_date, fi.id AS fi_id, fi.number AS fi_number, fi.issue_date::text AS fi_date
       FROM invoices i
       LEFT JOIN orders o ON o.id = i.order_id LEFT JOIN shops s ON s.id = o.shop
       LEFT JOIN invoices ref ON ref.id = i.ref_id
       LEFT JOIN invoices cr ON cr.ref_id = i.id AND cr.kind = 'credit'
       LEFT JOIN invoices pf ON pf.id = i.proforma_id
       LEFT JOIN invoices fi ON fi.proforma_id = i.id AND fi.kind = 'invoice'
      WHERE i.id = $1 AND i.company_id = $2`,
    [id, companyId()],
  );
  if (!r) throw notFound("Няма такава фактура.");
  return {
    id: Number(r.id),
    number: Number(r.number),
    no: invoiceNo(r.number),
    kind: r.kind as "invoice" | "credit" | "proforma",
    order_id: r.order_id == null ? null : Number(r.order_id),
    order_no: r.order_no || null,
    shop_label: r.shop_label || null,
    issue_date: r.issue_date,
    tax_date: r.tax_date,
    place: r.place,
    seller: r.seller,
    buyer: r.buyer,
    lines: r.lines,
    rates: r.rates,
    net: num(r.net),
    vat: num(r.vat),
    total: num(r.total),
    currency: r.currency,
    payment: r.payment,
    vat_note: r.vat_note,
    reason: r.reason,
    note: r.note,
    compiler: r.compiler,
    emailed_at: r.emailed_at,
    emailed_to: r.emailed_to,
    who: r.who,
    created_at: r.created_at,
    ref: r.ref_id ? { id: Number(r.ref_id), number: Number(r.ref_number), issue_date: r.ref_date } : null,
    credit: r.credit_id ? { id: Number(r.credit_id), number: Number(r.credit_number), issue_date: r.credit_date } : null,
    due_date: r.due_date || null,
    voided_at: r.voided_at || null,
    void_reason: r.void_reason || "",
    // an invoice: the proforma it was issued from; a proforma: the invoice issued from it
    proforma: r.proforma_id ? { id: Number(r.proforma_id), number: Number(r.pf_number), issue_date: r.pf_date } : null,
    invoice: r.fi_id ? { id: Number(r.fi_id), number: Number(r.fi_number), issue_date: r.fi_date } : null,
  };
}

/** `docs` – invoices and credit notes (the tax documents), `proforma` – the proformas, nothing – all. */
type ListType = "docs" | "proforma" | undefined;
const typeWhere = (t: ListType) => (t === "proforma" ? "i.kind = 'proforma'" : t === "docs" ? "i.kind <> 'proforma'" : "");

export async function list(f: { month?: string; q?: string; order?: number; type?: ListType } = {}) {
  const params: unknown[] = [companyId()];
  const where = ["i.company_id = $1"];
  if (typeWhere(f.type)) where.push(typeWhere(f.type));
  if (f.order) {
    params.push(f.order);
    where.push(`i.order_id = $${params.length}`);
  }
  if (f.month && /^\d{4}-\d{2}$/.test(f.month)) {
    params.push(f.month);
    where.push(`to_char(i.issue_date, 'YYYY-MM') = $${params.length}`);
  }
  const text = s(f.q, 80);
  if (text) {
    params.push(`%${text.replace(/[%_\\]/g, (m) => `\\${m}`)}%`);
    const p = `$${params.length}`;
    where.push(`(i.buyer->>'name' ILIKE ${p} OR i.buyer->>'eik' ILIKE ${p} OR lpad(i.number::text, 10, '0') LIKE ${p} OR o.order_no ILIKE ${p} OR i.buyer->>'email' ILIKE ${p})`);
  }
  const rows = await q<any>(
    `SELECT i.id, i.number, i.kind, i.issue_date::text AS issue_date, i.tax_date::text AS tax_date, i.due_date::text AS due_date, i.buyer, i.net, i.vat, i.total, i.payment,
            i.order_id, o.order_no, s.label AS shop_label, i.emailed_at, i.emailed_to, i.who, i.voided_at, i.void_reason,
            ref.number AS ref_number, cr.id AS credit_id, cr.number AS credit_number,
            pf.number AS proforma_number, fi.id AS invoice_id, fi.number AS invoice_number
       FROM invoices i
       LEFT JOIN orders o ON o.id = i.order_id LEFT JOIN shops s ON s.id = o.shop
       LEFT JOIN invoices ref ON ref.id = i.ref_id
       LEFT JOIN invoices cr ON cr.ref_id = i.id AND cr.kind = 'credit'
       LEFT JOIN invoices pf ON pf.id = i.proforma_id
       LEFT JOIN invoices fi ON fi.proforma_id = i.id AND fi.kind = 'invoice'
      WHERE ${where.join(" AND ")}
      ORDER BY (i.kind = 'proforma'), i.number DESC, i.id DESC LIMIT 500`,
    params,
  );
  return rows.map((r) => ({
    id: Number(r.id),
    number: Number(r.number),
    no: invoiceNo(r.number),
    kind: r.kind,
    issue_date: r.issue_date,
    tax_date: r.tax_date,
    buyer: { name: r.buyer?.name || "", eik: r.buyer?.eik || "", type: r.buyer?.type || "person", email: r.buyer?.email || "" },
    net: num(r.net),
    vat: num(r.vat),
    total: num(r.total),
    payment: r.payment,
    order_id: r.order_id == null ? null : Number(r.order_id),
    order_no: r.order_no || null,
    shop_label: r.shop_label || null,
    emailed_at: r.emailed_at,
    emailed_to: r.emailed_to,
    who: r.who,
    ref_number: r.ref_number == null ? null : Number(r.ref_number),
    credit_id: r.credit_id == null ? null : Number(r.credit_id),
    credit_number: r.credit_number == null ? null : Number(r.credit_number),
    due_date: r.due_date || null,
    voided_at: r.voided_at || null,
    void_reason: r.void_reason || "",
    proforma_number: r.proforma_number == null ? null : Number(r.proforma_number),
    invoice_id: r.invoice_id == null ? null : Number(r.invoice_id),
    invoice_number: r.invoice_number == null ? null : Number(r.invoice_number),
  }));
}

export async function months(type?: ListType) {
  const w = typeWhere(type).replace(/^i\./, "");
  const rows = await q<any>(`SELECT DISTINCT to_char(issue_date, 'YYYY-MM') AS m FROM invoices WHERE company_id = $1${w ? ` AND ${w}` : ""} ORDER BY m DESC`, [companyId()]);
  return rows.map((r) => r.m as string);
}

// ---- PDF, Excel, e-mail ----
const FILE = { invoice: "faktura", credit: "kreditno-izvestie", proforma: "proforma" } as const;

export async function pdfOf(id: number) {
  const inv = await getInvoice(id);
  const bytes = await invoicePdf({ ...(inv as any), ref: inv.ref } as PdfInvoice);
  return { bytes, fileName: `${FILE[inv.kind]}-${inv.no}.pdf`, inv };
}

const csvCell = (v: unknown) => {
  const t = String(v ?? "");
  return /[;"\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
};
const dec = (n: number) => n.toFixed(2).replace(".", ",");

/** The month's invoices for Excel (for the accountant): one row per document. */
export async function exportCsv(month: string) {
  const rows = await list({ month, type: "docs" }); // proformas are not tax documents – not for the accountant
  const head = ["Вид", "Номер", "Дата", "Данъчно събитие", "Получател", "ЕИК/ЕГН", "ДДС №", "Данъчна основа", "ДДС", "Общо", "Плащане", "Поръчка", "Към фактура"];
  const full = await Promise.all(rows.map((r) => getInvoice(r.id)));
  const lines = full
    .sort((a, b) => a.number - b.number)
    .map((i) =>
      [
        i.kind === "credit" ? "Кредитно известие" : "Фактура",
        i.no,
        bgDate(i.issue_date),
        bgDate(i.tax_date),
        i.buyer?.name,
        i.buyer?.eik,
        i.buyer?.vatNo,
        dec(i.net),
        dec(i.vat),
        dec(i.total),
        i.payment,
        i.order_no || "",
        i.ref ? invoiceNo(i.ref.number) : "",
      ]
        .map(csvCell)
        .join(";"),
    );
  return "﻿" + [head.join(";"), ...lines].join("\r\n") + "\r\n";
}

const fill = (t: string, v: Record<string, string>) => t.replace(/\{([^{}]+)\}/g, (m, k) => (k in v ? v[k] : m));

export async function emailDraft(id: number) {
  const [inv, set] = await Promise.all([getInvoice(id), invoiceSettings()]);
  const sl = inv.seller || {};
  const v = {
    име: inv.buyer?.mol || inv.buyer?.name || "",
    номер: inv.no,
    дата: bgDate(inv.issue_date),
    сума: euro(inv.total),
    поръчка: inv.order_no || "",
    фирма: sl.name || set.seller.name,
    срок: inv.due_date ? bgDate(inv.due_date) : "",
    iban: sl.iban || set.seller.iban || "",
    bic: sl.bic || set.seller.bic || "",
    банка: sl.bank || set.seller.bank || "",
  };
  if (inv.kind === "proforma") {
    // A line „Етикет: {поле}“ with an empty value (no BIC in the settings) is left out; „до {срок}“ without a date too.
    const tpl = set.proformaText
      .split("\n")
      .filter((ln) => {
        const m = /^\s*[^:{}\n]{1,40}:\s*\{([^{}]+)\}\s*$/.exec(ln);
        return !(m && m[1] in v && !(v as Record<string, string>)[m[1]]);
      })
      .join("\n")
      .replace(/ до \{срок\}/g, v.срок ? " до {срок}" : "");
    const text = fill(tpl, v).replace(/\s*\(поръчка № \)/g, "");
    return { to: inv.buyer?.email || "", subject: fill(set.proformaSubject, v), text };
  }
  const credit = inv.kind === "credit";
  let subject = fill(set.emailSubject, v);
  let text = fill(set.emailText, v).replace(/\s*\(поръчка № \)/g, "");
  if (credit) {
    subject = subject.replace(/^Фактура/, "Кредитно известие");
    text = text.replace(/фактура №/i, "кредитно известие №");
  }
  return { to: inv.buyer?.email || "", subject, text };
}

export async function sendInvoice(id: number, input: any, user: User) {
  const cur = await getInvoice(id);
  if (cur.voided_at) throw fail(`Проформа № ${cur.no} е анулирана – не се изпраща.`);
  const draft = await emailDraft(id);
  const to = s(input?.to, 200).toLowerCase() || draft.to;
  if (!to || !validEmail(to)) throw fail("Напиши имейла на получателя.");
  const subject = s(input?.subject, 200) || draft.subject;
  const text = (typeof input?.text === "string" && input.text.trim() ? input.text.trim().slice(0, 4000) : "") || draft.text;
  const { bytes, fileName, inv } = await pdfOf(id);
  const cc = input?.copyMe && user.email ? [user.email] : [];
  try {
    await sendEmail({ to, name: inv.buyer?.name, subject, text, cc, attachments: [{ name: fileName, content: Buffer.from(bytes).toString("base64") }] });
  } catch (e: any) {
    throw fail(e.message || "Имейлът не тръгна.");
  }
  await q("UPDATE invoices SET emailed_at = now(), emailed_to = $2 WHERE id = $1", [id, to]);
  const what = { invoice: "Фактурата", credit: "Кредитното известие", proforma: "Проформата" }[inv.kind];
  if (inv.order_id) await addEvent(inv.order_id, "invoice", `${what} № ${inv.no} е изпратена на ${to}`, { invoice: id, to }, user.id);
  return getInvoice(id);
}
