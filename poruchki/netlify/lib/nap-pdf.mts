// Одиторският файл по Н-18 като PDF за четене – за Митко и за счетоводителката. В НАП се подава XML-ът;
// PDF-ът показва същите числа (`NapFile.doc`, построен заедно с XML-а): обобщение, плащания по кодовете
// на НАП, ставки на ДДС, върнати суми и всяка поръчка с артикулите. Шрифтовете са тези на фактурите.
import { PDFDocument, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import fontkit from "@pdf-lib/fontkit";
import { BOLD, REGULAR } from "./invoice-fonts.mts";
import { bgDate, money, qtyText } from "./invoice-words.mts";
import { PAYM_LABEL, type NapDoc, type NapFile } from "./nap.mts";

const A4: [number, number] = [595.28, 841.89];
const L = 40;
const R = A4[0] - 40;
const W = R - L;
const TOP = A4[1] - 44;
const BOTTOM = 48;
const INK = rgb(0.12, 0.14, 0.17);
const GRAY = rgb(0.42, 0.45, 0.5);
const LINE = rgb(0.85, 0.87, 0.89);
const SHADE = rgb(0.93, 0.95, 0.97);
const ACCENT = rgb(0.11, 0.31, 0.54);

const MONTHS = ["януари", "февруари", "март", "април", "май", "юни", "юли", "август", "септември", "октомври", "ноември", "декември"];

// Same set of letters as the invoice fonts; anything else becomes "?" instead of an empty box.
const OK = /[ -~ -ſЀ-џ‐-‧‰‹›€№−×]/;
const safe = (s: unknown) =>
  [...String(s ?? "").replace(/[\t\r\n]+/g, " ")]
    .map((ch) => (OK.test(ch) ? ch : "?"))
    .join("");
const eur = (n: number) => `${money(n)} €`;
const payLabel = (code: number | string) => (PAYM_LABEL[Number(code)] || String(code)).replace(/^\d+ – /, "");

type Ctx = { doc: PDFDocument; page: PDFPage; reg: PDFFont; bold: PDFFont; y: number; pages: PDFPage[] };
type TOpt = { size?: number; bold?: boolean; color?: any; right?: boolean };

function text(c: Ctx, s: string, x: number, y: number, o: TOpt = {}) {
  const font = o.bold ? c.bold : c.reg;
  const size = o.size || 9;
  const t = safe(s);
  c.page.drawText(t, { x: o.right ? x - font.widthOfTextAtSize(t, size) : x, y, size, font, color: o.color || INK });
}

/** Lines no wider than `width` (long words are cut). */
function wrap(font: PDFFont, s: string, size: number, width: number): string[] {
  const fits = (t: string) => font.widthOfTextAtSize(t, size) <= width;
  const out: string[] = [];
  let cur = "";
  for (let w of safe(s).split(" ").filter(Boolean)) {
    while (!fits(w)) {
      let i = w.length - 1;
      while (i > 1 && !fits(w.slice(0, i))) i--;
      if (cur) out.push(cur), (cur = "");
      out.push(w.slice(0, i));
      w = w.slice(i);
    }
    const next = cur ? `${cur} ${w}` : w;
    if (fits(next)) cur = next;
    else out.push(cur), (cur = w);
  }
  if (cur) out.push(cur);
  return out.length ? out : [""];
}

function newPage(c: Ctx) {
  c.page = c.doc.addPage(A4);
  c.pages.push(c.page);
  c.y = TOP;
}
/** Room for `h` more points on this page – or a new page. */
function need(c: Ctx, h: number) {
  if (c.y - h < BOTTOM) {
    newPage(c);
    return true;
  }
  return false;
}

function heading(c: Ctx, s: string) {
  need(c, 40);
  c.y -= 18;
  text(c, s, L, c.y, { size: 11.5, bold: true, color: ACCENT });
  c.y -= 10;
}
function note(c: Ctx, s: string) {
  for (const ln of wrap(c.reg, s, 7.8, W)) {
    need(c, 11);
    c.y -= 10;
    text(c, ln, L, c.y, { size: 7.8, color: GRAY });
  }
}

type Col = { t: string; w: number; right?: boolean };
/** A small table: header, rows (the last one bold if `total`). */
function table(c: Ctx, cols: Col[], rows: string[][], o: { total?: boolean } = {}) {
  const free = W - cols.reduce((a, x) => a + x.w, 0);
  const ws = cols.map((x) => x.w || free);
  const xs: number[] = [];
  ws.reduce((x, w) => (xs.push(x), x + w), L);
  const cell = (i: number) => (cols[i].right ? xs[i] + ws[i] - 3 : xs[i] + 3);
  const head = () => {
    need(c, 34);
    c.y -= 13;
    cols.forEach((col, i) => text(c, col.t, cell(i), c.y, { size: 7.8, bold: true, right: col.right }));
    c.y -= 5;
    c.page.drawLine({ start: { x: L, y: c.y }, end: { x: R, y: c.y }, thickness: 0.8, color: INK });
  };
  head();
  rows.forEach((r, ri) => {
    const last = o.total && ri === rows.length - 1;
    if (need(c, 16)) head();
    c.y -= 12.5;
    r.forEach((v, i) => text(c, v, cell(i), c.y, { size: 8.3, bold: last, right: cols[i].right }));
    c.y -= 4;
    c.page.drawLine({ start: { x: L, y: c.y }, end: { x: R, y: c.y }, thickness: last ? 0 : 0.4, color: LINE });
  });
}

export async function napPdf(f: NapFile): Promise<Uint8Array> {
  const d = f.doc;
  if (!d) throw new Error("Няма файл за този месец.");
  const pdf = await PDFDocument.create();
  pdf.registerFontkit(fontkit);
  const reg = await pdf.embedFont(Buffer.from(REGULAR, "base64"), { subset: true });
  const bold = await pdf.embedFont(Buffer.from(BOLD, "base64"), { subset: true });
  const period = `${MONTHS[Number(d.mon) - 1] || d.mon} ${d.god}`;
  pdf.setTitle(safe(`Одиторски файл Н-18 – ${d.eShopN} – ${period}`));
  pdf.setAuthor(safe(d.company));
  pdf.setCreator("OrderDesk");
  pdf.setProducer("OrderDesk");
  const c: Ctx = { doc: pdf, page: pdf.addPage(A4), reg, bold, y: TOP, pages: [] };
  c.pages.push(c.page);

  // ---- totals (the same as the XML) ----
  const t1 = d.orders.reduce((a, o) => a + o.total1, 0);
  const disc = d.orders.reduce((a, o) => a + o.disc, 0);
  const vat = d.orders.reduce((a, o) => a + o.vat, 0);
  const t2 = d.orders.reduce((a, o) => a + o.total2, 0);
  const base = t1 - disc;
  const byPay = new Map<number, { n: number; sum: number }>();
  for (const o of d.orders) {
    const p = byPay.get(o.paym) || { n: 0, sum: 0 };
    p.n++;
    p.sum += o.total2;
    byPay.set(o.paym, p);
  }
  const byRate = new Map<number, { base: number; vat: number; sum: number }>();
  for (const o of d.orders)
    for (const l of o.lines) {
      const r = byRate.get(l.rate) || { base: 0, vat: 0, sum: 0 };
      r.base += l.sum - l.vat;
      r.vat += l.vat;
      r.sum += l.sum;
      byRate.set(l.rate, r);
    }

  // ---- header ----
  c.y -= 14;
  text(c, "Одиторски файл – Наредба Н-18", L, c.y, { size: 18, bold: true });
  c.y -= 16;
  text(c, `Справка за ${period} г. · четим вариант на XML файла за НАП, създаден на ${bgDate(d.created)}`, L, c.y, { size: 9.5, color: GRAY });
  c.y -= 12;
  const info: [string, string][] = [
    ["Фирма", [d.company, `ЕИК ${d.eik}`].filter(Boolean).join(", ")],
    ["Магазин", `${f.label} · № ${d.eShopN} · ${d.url} (вид на магазина: ${d.type})`],
    ["Период", `${period} г. (месец ${d.mon})`],
    ["Файл за НАП", f.fileName],
  ];
  for (const [k, v] of info) {
    const lines = wrap(reg, v, 9, W - 80);
    c.y -= 14;
    text(c, k, L, c.y, { size: 8.5, color: GRAY });
    lines.forEach((ln, i) => text(c, ln, L + 80, c.y - i * 11.5, { size: 9 }));
    c.y -= (lines.length - 1) * 11.5 + 4;
    c.page.drawLine({ start: { x: L, y: c.y }, end: { x: R, y: c.y }, thickness: 0.4, color: LINE });
  }

  // ---- summary ----
  heading(c, "Обобщение");
  const cards: [string, string][] = [
    ["Поръчки", String(d.orders.length)],
    ["Данъчна основа", eur(base)],
    ["ДДС", eur(vat)],
    ["С ДДС", eur(t2)],
  ];
  const cw = (W - 3 * 4) / 4;
  c.y -= 40;
  cards.forEach(([k, v], i) => {
    const x = L + i * (cw + 4);
    c.page.drawRectangle({ x, y: c.y, width: cw, height: 40, color: SHADE });
    text(c, k, x + 8, c.y + 26, { size: 7.8, color: GRAY });
    text(c, v, x + 8, c.y + 9, { size: 13, bold: true });
  });
  c.y -= 2;
  note(c, `Данъчната основа е след отстъпките (${eur(t1)} без ДДС преди отстъпки − ${eur(disc)} отстъпки). Върнати суми на клиенти: ${d.rOrd} бр. за ${eur(d.rTotal)}.`);

  heading(c, "По начин на плащане");
  table(
    c,
    [{ t: "Код", w: 34 }, { t: "Начин на плащане", w: 0 }, { t: "Поръчки", w: 60, right: true }, { t: "С ДДС", w: 90, right: true }],
    [...[...byPay].sort((a, b) => a[0] - b[0]).map(([k, v]) => [String(k), payLabel(k), String(v.n), eur(v.sum)]), ["", "Общо", String(d.orders.length), eur(t2)]],
    { total: true },
  );

  heading(c, "По ставка на ДДС");
  table(
    c,
    [{ t: "Ставка", w: 0 }, { t: "Данъчна основа", w: 100, right: true }, { t: "ДДС", w: 90, right: true }, { t: "С ДДС", w: 90, right: true }],
    [...byRate].sort((a, b) => b[0] - a[0]).map(([k, v]) => [`${k} %`, eur(v.base), eur(v.vat), eur(v.sum)]),
  );
  note(c, "Сбор от редовете на артикулите, след отстъпките.");

  if (d.refunds.length) {
    heading(c, `Върнати суми на клиенти (${d.refunds.length})`);
    table(
      c,
      [{ t: "Поръчка №", w: 0 }, { t: "Дата", w: 80 }, { t: "Код на плащане", w: 90, right: true }, { t: "Сума", w: 90, right: true }],
      [...d.refunds.map((r) => [r.order_no, bgDate(r.day), String(r.paym), eur(r.amount)]), ["Общо", "", "", eur(d.rTotal)]],
      { total: true },
    );
  }

  // ---- orders ----
  heading(c, `Поръчки (${d.orders.length})`);
  note(c, "„Цена без ДДС“ е единичната цена преди отстъпка; „ДДС“ и „Сума“ (с ДДС) са за реда и при поръчка с отстъпка са след нея.");
  const cols: Col[] = [
    { t: "Артикул", w: 0 },
    { t: "Кол.", w: 34, right: true },
    { t: "Цена без ДДС", w: 70, right: true },
    { t: "ДДС %", w: 40, right: true },
    { t: "ДДС", w: 58, right: true },
    { t: "Сума", w: 66, right: true },
  ];
  const free = W - cols.reduce((a, x) => a + x.w, 0);
  const ws = cols.map((x) => x.w || free);
  const xs: number[] = [];
  ws.reduce((x, w) => (xs.push(x), x + w), L);
  const cell = (i: number) => (cols[i].right ? xs[i] + ws[i] - 3 : xs[i] + 3);
  const colHead = () => {
    c.y -= 14;
    cols.forEach((col, i) => text(c, col.t, cell(i), c.y, { size: 7.8, bold: true, right: col.right }));
    c.y -= 5;
    c.page.drawLine({ start: { x: L, y: c.y }, end: { x: R, y: c.y }, thickness: 0.8, color: INK });
  };
  need(c, 60);
  colHead();
  const rowH = (o: NapDoc["orders"][number]) => o.lines.reduce((a, l) => a + wrap(reg, l.name, 8.3, free - 6).length * 10.5 + 3.5, 0);
  for (const o of d.orders) {
    const title = `Поръчка № ${o.ord_n} от ${bgDate(o.ord_d)} · документ № ${o.doc_n} от ${bgDate(o.doc_date)} · плащане ${o.paym}`;
    const full = 18 + rowH(o) + 20;
    // An order stays on one page unless it is longer than a page.
    if (c.y - full < BOTTOM && full < TOP - BOTTOM - 40) {
      newPage(c);
      colHead();
    }
    c.y -= 4;
    c.page.drawRectangle({ x: L, y: c.y - 14, width: W, height: 14, color: SHADE });
    text(c, title, L + 3, c.y - 10, { size: 8.3, bold: true });
    c.y -= 14;
    for (const l of o.lines) {
      const names = wrap(reg, l.name, 8.3, free - 6);
      const h = names.length * 10.5 + 3.5;
      if (c.y - h < BOTTOM) {
        newPage(c);
        colHead();
      }
      c.y -= 10.5;
      names.forEach((n, j) => text(c, n, cell(0), c.y - j * 10.5, { size: 8.3 }));
      const vals = [qtyText(l.qty), eur(l.price), String(l.rate), eur(l.vat), eur(l.sum)];
      vals.forEach((v, i) => text(c, v, cell(i + 1), c.y, { size: 8.3, right: true }));
      c.y -= (names.length - 1) * 10.5 + 3.5;
    }
    if (c.y - 18 < BOTTOM) {
      newPage(c);
      colHead();
    }
    c.page.drawLine({ start: { x: L, y: c.y }, end: { x: R, y: c.y }, thickness: 0.4, color: LINE });
    c.y -= 11;
    text(c, `Общо без ДДС ${eur(o.total1)}${o.disc ? ` · отстъпка ${eur(o.disc)}` : ""} · ДДС ${eur(o.vat)}`, cell(0), c.y, { size: 8.3 });
    text(c, eur(o.total2), cell(5), c.y, { size: 8.6, bold: true, right: true });
    c.y -= 5;
    c.page.drawLine({ start: { x: L, y: c.y }, end: { x: R, y: c.y }, thickness: 0.8, color: INK });
  }

  // ---- grand total ----
  need(c, 30);
  c.y -= 18;
  text(c, `Общо за ${d.orders.length} поръчки · данъчна основа ${eur(base)} · ДДС ${eur(vat)}`, L, c.y, { size: 9, bold: true });
  text(c, eur(t2), R - 3, c.y, { size: 10, bold: true, right: true });
  c.y -= 4;
  note(c, `Върнати суми на клиенти: ${d.rOrd} бр. за ${eur(d.rTotal)}.`);

  // ---- footer on every page ----
  const foot = safe(`${d.company || "OrderDesk"} · магазин ${d.eShopN} · ${period} · В НАП се подава XML файлът, не този PDF.`);
  c.pages.forEach((p, i) => {
    c.page = p;
    text(c, foot, L, 24, { size: 7, color: GRAY });
    text(c, `стр. ${i + 1} от ${c.pages.length}`, R, 24, { size: 7, color: GRAY, right: true });
  });
  return pdf.save();
}

