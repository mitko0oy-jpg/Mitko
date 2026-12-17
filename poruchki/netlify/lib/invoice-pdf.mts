// PDF на фактура / кредитно известие (A4), подредено като шаблона на Митко в Excel:
// ФАКТУРА + ОРИГИНАЛ, номер и дати вдясно, ДОСТАВЧИК | ПОЛУЧАТЕЛ, редовете с ед. цена с и без ДДС,
// данъчна основа, ДДС, сума за плащане, словом, начин на плащане, съставил / получил.
import { PDFDocument, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import fontkit from "@pdf-lib/fontkit";
import { BOLD, REGULAR } from "./invoice-fonts.mts";
import { amountWords, bgDate, invoiceNo, money, price, qtyText } from "./invoice-words.mts";

export type PdfParty = { name?: string; eik?: string; vatNo?: string; exNo?: string; address?: string; mol?: string; phone?: string; email?: string; iban?: string; bank?: string; bic?: string };
export type PdfInvoice = {
  number: number;
  kind: "invoice" | "credit" | "proforma";
  issue_date: string;
  tax_date: string;
  due_date?: string | null; // проформа: платима до
  voided_at?: string | null; // проформа: анулирана
  proforma?: { number: number; issue_date: string } | null; // фактура, издадена от проформа
  place: string;
  seller: PdfParty & { registered?: boolean };
  buyer: PdfParty & { type?: string };
  lines: { name: string; qty: number; unit: string; price: number; priceGross: number; net: number; gross: number; rate: number }[];
  rates: { rate: number; base: number; vat: number; gross: number }[];
  net: number;
  vat: number;
  total: number;
  currency: string;
  payment: string;
  vat_note: string;
  reason: string;
  note: string;
  compiler: string;
  order_no?: string | null;
  ref?: { number: number; issue_date: string } | null;
};

const A4: [number, number] = [595.28, 841.89];
const L = 40;
const R = A4[0] - 40;
const W = R - L;
const INK = rgb(0.12, 0.14, 0.17);
const GRAY = rgb(0.42, 0.45, 0.5);
const LINE = rgb(0.8, 0.82, 0.85);
const SHADE = rgb(0.94, 0.95, 0.96);
const RED = rgb(0.75, 0.13, 0.13);

// The fonts have Latin, Cyrillic and the usual signs; anything else becomes "?" instead of an empty box.
const OK = /[ -~ -ſЀ-џ‐-‧‰‹›€№−×]/;
const safe = (s: unknown) =>
  [...String(s ?? "").replace(/[\t\r\n]+/g, " ")]
    .map((ch) => (OK.test(ch) ? ch : "?"))
    .join("");

type Ctx = { doc: PDFDocument; page: PDFPage; reg: PDFFont; bold: PDFFont; y: number; pages: PDFPage[] };

function text(c: Ctx, s: string, x: number, y: number, o: { size?: number; bold?: boolean; color?: any; right?: boolean; center?: boolean } = {}) {
  const font = o.bold ? c.bold : c.reg;
  const size = o.size || 9;
  const t = safe(s);
  const w = font.widthOfTextAtSize(t, size);
  const xx = o.right ? x - w : o.center ? x - w / 2 : x;
  c.page.drawText(t, { x: xx, y, size, font, color: o.color || INK });
}

/** Splits the text into lines no wider than `width` (long words are cut). */
function wrap(font: PDFFont, s: string, size: number, width: number): string[] {
  const words = safe(s).split(" ").filter((w) => w.length);
  const out: string[] = [];
  let cur = "";
  const fits = (t: string) => font.widthOfTextAtSize(t, size) <= width;
  for (let w of words) {
    while (!fits(w)) {
      let i = w.length - 1;
      while (i > 1 && !fits(w.slice(0, i))) i--;
      if (cur) {
        out.push(cur);
        cur = "";
      }
      out.push(w.slice(0, i));
      w = w.slice(i);
    }
    const next = cur ? `${cur} ${w}` : w;
    if (fits(next)) cur = next;
    else {
      out.push(cur);
      cur = w;
    }
  }
  if (cur) out.push(cur);
  return out.length ? out : [""];
}

function newPage(c: Ctx) {
  c.page = c.doc.addPage(A4);
  c.pages.push(c.page);
  c.y = A4[1] - 50;
}

const eur = (n: number, cur: string) => `${money(n)} ${cur === "EUR" ? "€" : cur}`;

/** One party box: a title bar and label / value rows. Returns the height used. */
function partyBox(c: Ctx, x: number, y: number, width: number, title: string, rows: [string, string, boolean?][], dryRun = false): number {
  const LABEL = 74;
  const size = 9;
  let h = 18;
  if (!dryRun) {
    c.page.drawRectangle({ x, y: y - 16, width, height: 16, color: SHADE });
    text(c, title, x + 6, y - 11.5, { size: 8.5, bold: true });
  }
  let yy = y - 16 - 13;
  for (const [label, value, strong] of rows) {
    const lines = wrap(strong ? c.bold : c.reg, value || "", size, width - LABEL - 8);
    if (!dryRun) {
      text(c, label, x + 6, yy, { size: 8, color: GRAY });
      lines.forEach((ln, i) => text(c, ln, x + LABEL, yy - i * 11.5, { size, bold: strong }));
    }
    yy -= lines.length * 11.5 + 3;
    h += lines.length * 11.5 + 3;
  }
  return h + 6;
}

export async function invoicePdf(inv: PdfInvoice): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  const reg = await doc.embedFont(Buffer.from(REGULAR, "base64"), { subset: true });
  const bold = await doc.embedFont(Buffer.from(BOLD, "base64"), { subset: true });
  const credit = inv.kind === "credit";
  const proforma = inv.kind === "proforma";
  const registered = inv.seller.registered !== false;
  const cur = inv.currency || "EUR";
  const no = invoiceNo(inv.number);
  const name = proforma ? "Проформа фактура" : credit ? "Кредитно известие" : "Фактура";
  doc.setTitle(`${name} № ${no}`);
  doc.setAuthor(safe(inv.seller.name || ""));
  doc.setCreator("OrderDesk");
  doc.setProducer("OrderDesk");
  const c: Ctx = { doc, page: doc.addPage(A4), reg, bold, y: 0, pages: [] };
  c.pages.push(c.page);

  // ---- header ----
  let y = A4[1] - 58;
  text(c, name.toUpperCase(), L, y, { size: credit || proforma ? 20 : 24, bold: true });
  // A proforma is not a tax document – no „ОРИГИНАЛ“; an annulled one says so in red.
  const stamp = proforma ? (inv.voided_at ? "АНУЛИРАНА" : "") : "ОРИГИНАЛ";
  if (stamp) {
    const color = inv.voided_at ? RED : INK;
    const ow = bold.widthOfTextAtSize(stamp, 10) + 16;
    c.page.drawRectangle({ x: R - ow, y: y - 4, width: ow, height: 20, borderColor: color, borderWidth: 1 });
    text(c, stamp, R - ow / 2, y + 2.5, { size: 10, bold: true, center: true, color });
  }
  if (proforma) text(c, "Не е данъчен документ", L, y - 15, { size: 8.5, color: GRAY });

  y -= 34;
  const meta: [string, string, boolean?][] = proforma
    ? [
        ["Проформа №", no, true],
        ["Дата на издаване", bgDate(inv.issue_date)],
        ...(inv.due_date ? ([["Платима до", bgDate(inv.due_date), true]] as [string, string, boolean][]) : []),
        ["Място на издаване", inv.place || ""],
      ]
    : [
        [credit ? "Кредитно известие №" : "Фактура №", no, true],
        ["Дата на издаване", bgDate(inv.issue_date)],
        ["Дата на данъчно събитие", bgDate(inv.tax_date)],
        ["Място на издаване", inv.place || ""],
      ];
  if (credit && inv.ref) meta.push(["Към фактура №", `${invoiceNo(inv.ref.number)} от ${bgDate(inv.ref.issue_date)}`, true]);
  if (!proforma && !credit && inv.proforma) meta.push(["По проформа №", `${invoiceNo(inv.proforma.number)} от ${bgDate(inv.proforma.issue_date)}`]);
  const valW = Math.max(110, ...meta.map(([, v, strong]) => (strong ? bold : reg).widthOfTextAtSize(safe(v), strong ? 11 : 9.5)));
  for (const [i, [k, v, strong]] of meta.entries()) {
    if (strong && i > 0) y -= 2; // a bold row in the middle („Платима до“) needs a bit more room above
    text(c, k, R - valW - 16, y, { size: 9, color: GRAY, right: true });
    text(c, v, R, y, { size: strong ? 11 : 9.5, bold: strong, right: true });
    y -= strong ? 16 : 14;
  }

  // ---- parties ----
  y -= 10;
  const half = (W - 14) / 2;
  const s = inv.seller;
  const b = inv.buyer;
  const sellerRows: [string, string, boolean?][] = [
    ["Фирма / Име", s.name || "", true],
    ["ЕИК", s.eik || ""],
    ["ДДС №", registered ? s.vatNo || "" : "не е регистриран по ЗДДС"],
    // a sale to another EU state under the small-enterprise scheme: the number with „-EX“
    ...(s.exNo ? ([["Идент. № EX", s.exNo]] as [string, string][]) : []),
    ["Адрес", s.address || ""],
    ["МОЛ", s.mol || ""],
    ["Тел. / Имейл", [s.phone, s.email].filter(Boolean).join(" / ")],
  ];
  const buyerRows: [string, string, boolean?][] = [
    ["Фирма / Име", b.name || "", true],
    ["ЕИК / ЕГН", b.eik || ""],
    ["ДДС №", b.vatNo || ""],
    ["Адрес", b.address || ""],
    ["МОЛ", b.mol || ""],
    ["Тел. / Имейл", [b.phone, b.email].filter(Boolean).join(" / ")],
  ];
  const hS = partyBox(c, L, y, half, "ДОСТАВЧИК", sellerRows, true);
  const hB = partyBox(c, L + half + 14, y, half, "ПОЛУЧАТЕЛ", buyerRows, true);
  const hBox = Math.max(hS, hB);
  for (const [x, title, rows] of [
    [L, "ДОСТАВЧИК", sellerRows],
    [L + half + 14, "ПОЛУЧАТЕЛ", buyerRows],
  ] as const) {
    c.page.drawRectangle({ x, y: y - hBox, width: half, height: hBox, borderColor: LINE, borderWidth: 0.8 });
    partyBox(c, x, y, half, title, rows as any);
  }
  y -= hBox + 18;

  // ---- lines ----
  // № | Описание | Мярка | Кол. | Ед. цена с ДДС | Ед. цена без ДДС | ДДС | Стойност без ДДС  (без ДДС колоните преди регистрацията)
  const cols = registered
    ? [
        { k: "n", t: "№", w: 20, a: "c" },
        { k: "name", t: "Описание на стоката / услугата", w: 0, a: "l" },
        { k: "unit", t: "Мярка", w: 36, a: "c" },
        { k: "qty", t: "Кол.", w: 34, a: "r" },
        { k: "pg", t: "Ед. цена|с ДДС", w: 62, a: "r" },
        { k: "p", t: "Ед. цена|без ДДС", w: 62, a: "r" },
        { k: "rate", t: "ДДС", w: 32, a: "r" },
        { k: "net", t: "Стойност|без ДДС", w: 70, a: "r" },
      ]
    : [
        { k: "n", t: "№", w: 20, a: "c" },
        { k: "name", t: "Описание на стоката / услугата", w: 0, a: "l" },
        { k: "unit", t: "Мярка", w: 40, a: "c" },
        { k: "qty", t: "Кол.", w: 40, a: "r" },
        { k: "pg", t: "Ед. цена", w: 75, a: "r" },
        { k: "gross", t: "Стойност", w: 80, a: "r" },
      ];
  const fixed = cols.reduce((a, x) => a + x.w, 0);
  cols[1].w = W - fixed;
  const xs: number[] = [];
  cols.reduce((x, col) => (xs.push(x), x + col.w), L);
  const PAD = 4;
  const cellX = (i: number) => (cols[i].a === "r" ? xs[i] + cols[i].w - PAD : cols[i].a === "c" ? xs[i] + cols[i].w / 2 : xs[i] + PAD);
  const header = () => {
    const h = 26;
    c.page.drawRectangle({ x: L, y: y - h, width: W, height: h, color: SHADE });
    cols.forEach((col, i) => {
      const parts = col.t.split("|");
      parts.forEach((p, j) => text(c, p, cellX(i), y - (parts.length === 1 ? 16 : 11 + j * 9.5), { size: 7.8, bold: true, right: col.a === "r", center: col.a === "c" }));
    });
    y -= h;
  };
  c.y = y;
  header();
  inv.lines.forEach((ln, idx) => {
    const nameLines = wrap(reg, ln.name, 9, cols[1].w - PAD * 2);
    const h = Math.max(1, nameLines.length) * 11.5 + 8;
    if (y - h < 60) {
      newPage(c);
      y = c.y;
      header();
    }
    const base = y - 13;
    const vals: Record<string, string> = {
      n: String(idx + 1),
      unit: ln.unit || "",
      qty: qtyText(ln.qty),
      pg: `${price(ln.priceGross)} €`,
      p: `${price(ln.price)} €`,
      rate: `${ln.rate}%`,
      net: `${money(ln.net)} €`,
      gross: `${money(ln.gross)} €`,
    };
    cols.forEach((col, i) => {
      if (col.k === "name") nameLines.forEach((t, j) => text(c, t, cellX(i), base - j * 11.5, { size: 9 }));
      else text(c, vals[col.k] ?? "", cellX(i), base, { size: 9, right: col.a === "r", center: col.a === "c" });
    });
    y -= h;
    c.page.drawLine({ start: { x: L, y }, end: { x: R, y }, thickness: 0.5, color: LINE });
  });

  // ---- totals (right) and payment (left) ----
  const sums: [string, string, boolean?][] = [];
  if (registered) {
    for (const r of inv.rates) {
      sums.push([`Данъчна основа${inv.rates.length > 1 || r.rate !== 20 ? ` ${r.rate}%` : ""}`, eur(r.base, cur)]);
      sums.push([`ДДС ${r.rate}%`, eur(r.vat, cur)]);
    }
  } else sums.push(["Общо", eur(inv.total, cur)]);
  sums.push(["Сума за плащане", eur(inv.total, cur), true]);

  const left: [string, string][] = [["Начин на плащане", inv.payment || ""]];
  if (s.iban) left.push(["IBAN", s.iban]);
  if (s.bank || s.bic) left.push(["Банка / BIC", [s.bank, s.bic].filter(Boolean).join(" / ")]);
  if (proforma && s.iban) left.push(["Основание", `Проформа № ${no}`]);
  if (inv.order_no) left.push(["Поръчка №", inv.order_no]);

  const blockH = Math.max(sums.length * 15, left.length * 14) + 8;
  if (y - blockH - 120 < 40) {
    newPage(c);
    y = c.y;
  }
  y -= 18;
  let ys = y;
  for (const [k, v, strong] of sums) {
    if (strong) {
      c.page.drawLine({ start: { x: R - 230, y: ys + 11 }, end: { x: R, y: ys + 11 }, thickness: 0.8, color: INK });
      ys -= 3;
    }
    text(c, k, R - 100, ys, { size: strong ? 10.5 : 9, bold: strong, right: true, color: strong ? INK : GRAY });
    text(c, v, R, ys, { size: strong ? 11 : 9.5, bold: strong, right: true });
    ys -= 15;
  }
  let yl = y;
  for (const [k, v] of left) {
    text(c, k, L, yl, { size: 8.5, color: GRAY });
    wrap(reg, v, 9, 175).forEach((t, i) => text(c, t, L + 92, yl - i * 11.5, { size: 9 }));
    yl -= 14;
  }
  y = Math.min(ys, yl) - 10;

  // ---- words, notes ----
  const para = (label: string, value: string, size = 9) => {
    if (!value) return;
    const lines = wrap(label === "Словом:" ? bold : reg, value, size, W - 92);
    if (y - lines.length * 12 < 70) {
      newPage(c);
      y = c.y;
    }
    text(c, label, L, y, { size: 8.5, color: GRAY });
    lines.forEach((t, i) => text(c, t, L + 92, y - i * 12, { size, bold: label === "Словом:" }));
    y -= lines.length * 12 + 6;
  };
  para("Словом:", amountWords(inv.total, cur));
  if (credit) para("Основание:", inv.reason);
  if (!registered) para("Забележка:", "Документът е издаден от лице, което не е регистрирано по ЗДДС – не се начислява ДДС.");
  // the scheme's basis is long – a short label, so it does not run into the text
  if (inv.seller.exNo) para("Без ДДС:", inv.vat_note);
  else if (registered) para("Основание за 0% ДДС:", inv.vat_note);
  if (proforma) para("Важно:", `Проформа фактурата не е данъчен документ. Фактурата се издава след получаване на плащането${inv.due_date ? `, което се очаква до ${bgDate(inv.due_date)}` : ""}.`);
  para("Бележка:", inv.note);

  // ---- signatures ----
  if (y < 110) {
    newPage(c);
    y = c.y;
  }
  y -= 26;
  text(c, "Съставил:", L, y, { size: 8.5, color: GRAY });
  text(c, inv.compiler || "", L + 92, y, { size: 9.5 });
  if (!proforma) {
    text(c, "Получил:", L + half + 14, y, { size: 8.5, color: GRAY });
    text(c, b.mol || (b.type === "person" ? b.name || "" : ""), L + half + 14 + 60, y, { size: 9.5 });
  }
  y -= 26;
  text(c, "Подпис:", L, y, { size: 8.5, color: GRAY });
  c.page.drawLine({ start: { x: L + 92, y: y - 2 }, end: { x: L + half - 10, y: y - 2 }, thickness: 0.5, color: LINE });
  if (!proforma) {
    text(c, "Подпис:", L + half + 14, y, { size: 8.5, color: GRAY });
    c.page.drawLine({ start: { x: L + half + 14 + 60, y: y - 2 }, end: { x: R, y: y - 2 }, thickness: 0.5, color: LINE });
  }

  // ---- page numbers ----
  if (c.pages.length > 1)
    c.pages.forEach((p, i) => {
      c.page = p;
      text(c, `${name} № ${no} · страница ${i + 1} от ${c.pages.length}`, R, 24, { size: 7.5, color: GRAY, right: true });
    });
  return doc.save();
}
