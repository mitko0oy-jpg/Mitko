// What Speedy's own A6 label leaves out: it prints the cash on delivery as „****.**“ (no option of its API shows it) and only
// the first line of the contents. Both are written on the label here, from the order: the amount in its own field and every
// product of the parcel, in the size that fits. Speedy gives the pages in its own order, not in ours, so the parcel is read
// from the page itself. A page we do not recognise stays exactly as Speedy gave it.
import { PDFArray, PDFDict, PDFDocument, PDFName, PDFRawStream, decodePDFRawStream, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import fontkit from "@pdf-lib/fontkit";
import { BOLD, REGULAR } from "./label-fonts.mts";

export type PackLine = { qty: number; name: string; short: string };
/** cod: null = we do not know it (a waybill made elsewhere) – Speedy's asterisks stay. */
export type LabelInfo = { cod: number | null; items: PackLine[] };
export type Piece = { x: number; y: number; text: string };

// ---------------- reading the page ----------------

/** ToUnicode of a font: glyph code → text. */
export function cmapOf(src: string): Map<number, string> {
  const map = new Map<number, string>();
  const uni = (hex: string) => (hex.match(/.{4}/g) || []).map((h) => String.fromCharCode(parseInt(h, 16))).join("");
  for (const [, block] of src.matchAll(/beginbfchar([\s\S]*?)endbfchar/g))
    for (const [, a, b] of block.matchAll(/<([\da-f]+)>\s*<([\da-f]+)>/gi)) map.set(parseInt(a, 16), uni(b));
  for (const [, block] of src.matchAll(/beginbfrange([\s\S]*?)endbfrange/g))
    for (const [, a, b, to, list] of block.matchAll(/<([\da-f]+)>\s*<([\da-f]+)>\s*(?:<([\da-f]+)>|\[([^\]]*)\])/gi)) {
      const from = parseInt(a, 16);
      const n = Math.min(parseInt(b, 16) - from, 0xffff);
      const each = list ? [...list.matchAll(/<([\da-f]+)>/gi)].map((m) => uni(m[1])) : null;
      for (let i = 0; i <= n; i++) map.set(from + i, each ? each[i] || "" : uni(to.slice(0, -4)) + String.fromCharCode(parseInt(to.slice(-4), 16) + i));
    }
  return map;
}

/** Every text of a page with its place. `content` is the content stream, one character per byte; fonts: name → cmapOf(). */
export function pageText(content: string, fonts: Map<string, Map<number, string>>): Piece[] {
  const out: Piece[] = [];
  const ESC: Record<string, string> = { n: "\n", r: "\r", t: "\t", b: "\b", f: "\f" };
  let args: (number | string)[] = [];
  let strings: string[] = [];
  let font = new Map<number, string>();
  let x = 0;
  let y = 0;
  const show = () => {
    let text = "";
    for (const s of strings) for (let i = 0; i + 1 < s.length; i += 2) text += font.get(s.charCodeAt(i) * 256 + s.charCodeAt(i + 1)) ?? "";
    if (text.trim()) out.push({ x, y, text });
  };
  for (let i = 0; i < content.length; ) {
    const ch = content[i];
    if (ch === "(") {
      let s = "";
      let depth = 1;
      for (i++; i < content.length; i++) {
        const c = content[i];
        if (c === "\\") {
          const oct = /^[0-7]{1,3}/.exec(content.slice(i + 1, i + 4));
          if (oct) {
            s += String.fromCharCode(parseInt(oct[0], 8) & 255);
            i += oct[0].length;
          } else {
            const n = content[++i];
            if (n === "\r" && content[i + 1] === "\n") i++;
            else if (n !== "\n" && n !== "\r") s += ESC[n] ?? n;
          }
          continue;
        }
        if (c === "(") depth++;
        if (c === ")" && --depth === 0) break;
        s += c;
      }
      i++;
      strings.push(s);
    } else if (ch === "<" && content[i + 1] !== "<") {
      const end = content.indexOf(">", i);
      if (end < 0) break;
      strings.push((content.slice(i + 1, end).replace(/\s/g, "").match(/../g) || []).map((h) => String.fromCharCode(parseInt(h, 16))).join(""));
      i = end + 1;
    } else if (/[\s[\]<>{}]/.test(ch)) i++;
    else {
      const w = /^\/?[^\s()<>[\]{}/]*/.exec(content.slice(i, i + 200))![0] || ch;
      i += w.length;
      if (/^[+-]?[\d.]+$/.test(w)) args.push(Number(w));
      else if (w[0] === "/") args.push(w.slice(1));
      else {
        const n = args.map(Number);
        if (w === "BT") x = y = 0;
        else if (w === "Tm" && n.length >= 6) [x, y] = n.slice(-2);
        else if ((w === "Td" || w === "TD") && n.length >= 2) [x, y] = [x + n[n.length - 2], y + n[n.length - 1]];
        else if (w === "Tf") font = fonts.get(String(args[args.length - 2])) || new Map();
        else if (w === "Tj" || w === "TJ" || w === "'") show();
        args = [];
        strings = [];
      }
    }
  }
  return out;
}

const latin1 = (b: Uint8Array) => Buffer.from(b).toString("latin1");

function readPage(page: PDFPage): Piece[] {
  const ctx = page.doc.context;
  const stream = (s: unknown) => (s instanceof PDFRawStream ? latin1(decodePDFRawStream(s).decode()) : "");
  const c = page.node.Contents();
  const content = c instanceof PDFArray ? c.asArray().map((r) => stream(ctx.lookup(r))).join("\n") : stream(c);
  const fonts = new Map<string, Map<number, string>>();
  const dict = page.node.Resources()?.lookupMaybe(PDFName.of("Font"), PDFDict);
  for (const [name, ref] of dict?.entries() || []) {
    const f = ctx.lookup(ref);
    const src = f instanceof PDFDict ? stream(f.lookup(PDFName.of("ToUnicode"))) : "";
    if (src) fonts.set(name.decodeText(), cmapOf(src));
  }
  return pageText(content, fonts);
}

/** Where things are on the page; null = not the label we know. */
export function labelPlaces(pieces: Piece[]) {
  const find = (re: RegExp) => pieces.find((p) => re.test(p.text.trim()));
  // „1 от 1 на 6 389 264 971 5“
  const number = (/^\d+ от \d+ на ([\d ]+)$/.exec(find(/^\d+ от \d+ на [\d ]+$/)?.text.trim() || "")?.[1] || "").replace(/ /g, "");
  const contents = find(/^съдържание:$/i);
  const packs = find(/^Спиди опаковки:$/i);
  const note = find(/^заб\.:$/i);
  if (!number || !contents || !packs || !note) return null;
  const gap = contents.y - note.y;
  // The three rows and the note under them, one below the other from the same left edge.
  if (gap < 28 || gap > 34 || packs.y >= contents.y || packs.y <= note.y || Math.abs(contents.x - note.x) > 1 || Math.abs(contents.x - 7) > 2) return null;
  const pack = find(/^вид опаковка:$/i);
  return {
    number,
    left: contents.x - 0.4,
    right: contents.x + 206.9, // the line of the right column is at 214.5
    edge: contents.x + 269.4,
    top: contents.y + 6.4,
    bottom: note.y + 8.6,
    noteY: note.y,
    packing: (pack && pieces.find((p) => Math.abs(p.y - pack.y) < 0.5 && p.x > pack.x + 20)?.text.trim()) || "",
    masked: find(/^\*+[.,]\*+$/) || null,
  };
}

// ---------------- writing on it ----------------

const OK = /[ -~ -ſЀ-џ‐-‧‰‹›€№−×½]/;
const safe = (s: string) => [...s.replace(/\s+/g, " ").trim()].map((ch) => (OK.test(ch) ? ch : "")).join("");
const LEAD = 1.13;

type Word = { t: string; bold: boolean };
type Row = Word[];
const DOT = "• ";

/** Rows of whole words no wider than `width`; a next row of the same product starts under its name. */
function rows(font: PDFFont, bold: PDFFont, words: Word[], size: number, width: number, indent: number): Row[] {
  const w = (x: Word) => (x.bold ? bold : font).widthOfTextAtSize(x.t, size);
  const space = font.widthOfTextAtSize(" ", size);
  const out: Row[] = [];
  let cur: Row = [];
  let used = 0;
  for (const x of words) {
    const more = w(x) + (cur.length ? space : 0);
    if (cur.length && used + more > width - (out.length ? indent : 0)) {
      out.push(cur);
      cur = [x];
      used = w(x);
    } else {
      cur.push(x);
      used += more;
    }
  }
  if (cur.length) out.push(cur);
  return out;
}

const wordsOf = (i: PackLine, short: boolean): Word[] => [
  ...(i.qty > 1 ? [{ t: `${i.qty} ×`, bold: true }] : []),
  ...safe(short ? i.short : i.name).split(" ").filter(Boolean).map((t) => ({ t, bold: false })),
];

type Laid = { size: number; rows: { row: Row; indent: number; dot: boolean }[]; lost: number };

/** Every product on a row of its own, as big as fits; the short names only when the whole ones would be too small. */
export function layProducts(font: PDFFont, bold: PDFFont, items: PackLine[], width: number, height: number): Laid | null {
  for (const [short, from, to] of [[false, 10, 6.75], [true, 9, 6]] as const)
    for (let size = from; size >= to; size -= 0.25) {
      const indent = font.widthOfTextAtSize(DOT, size);
      const all = items.flatMap((i) => rows(font, bold, wordsOf(i, short), size, width - indent, 0).map((row, n) => ({ row, indent, dot: n === 0 })));
      const wide = all.some(({ row }) => row.length === 1 && (row[0].bold ? bold : font).widthOfTextAtSize(row[0].t, size) > width - indent);
      if (!wide && all.length * size * LEAD <= height) return { size, rows: all, lost: 0 };
    }
  return null;
}

/** Too many for a row each: one after another, and if even so they do not fit, how many are left out – never silently. */
export function flowProducts(font: PDFFont, bold: PDFFont, items: PackLine[], width: number, height: number): Laid {
  const lay = (list: PackLine[], size: number, lost: number) => {
    const words = list.flatMap((i, n) => [{ t: "•", bold: true }, ...wordsOf(i, true)]);
    if (lost) words.push({ t: `+ ОЩЕ ${lost} – ВИЖ ПОРЪЧКАТА`, bold: true });
    return rows(font, bold, words, size, width, 0).map((row) => ({ row, indent: 0, dot: false }));
  };
  const SMALL = 5.5;
  for (let size = 7; size >= SMALL; size -= 0.25) {
    const all = lay(items, size, 0);
    if (all.length * size * LEAD <= height) return { size, rows: all, lost: 0 };
  }
  for (let n = items.length - 1; n > 0; n--) {
    const all = lay(items.slice(0, n), SMALL, items.length - n);
    if (all.length * SMALL * LEAD <= height) return { size: SMALL, rows: all, lost: items.length - n };
  }
  return { size: SMALL, rows: lay([], SMALL, items.length), lost: items.length };
}

const money = (n: number) => `${n.toFixed(2).replace(".", ",").replace(/\B(?=(\d{3})+(?=,))/g, " ")} €`;

function stamp(page: PDFPage, info: LabelInfo, at: NonNullable<ReturnType<typeof labelPlaces>>, font: PDFFont, bold: PDFFont) {
  const WHITE = rgb(1, 1, 1);
  const INK = rgb(0, 0, 0);
  if (at.masked && info.cod && info.cod > 0) {
    // In Speedy's own field „Нал. платеж“, over the asterisks. The rows of the header are 10 pt apart.
    const t = money(info.cod);
    const right = at.left + 178.5; // the line after it is at 187.5
    let size = 11;
    while (size > 7 && bold.widthOfTextAtSize(t, size) > 56) size -= 0.5;
    page.drawRectangle({ x: at.masked.x - 2, y: at.masked.y - 1.6, width: right - at.masked.x + 3.3, height: 10.2, color: WHITE });
    page.drawText(t, { x: right - bold.widthOfTextAtSize(t, size), y: at.masked.y - 0.4, size, font: bold, color: INK });
  }
  if (!info.items.length) return;
  const width = at.right - at.left - 3;
  // First the three rows of the contents; when the text there would be small – the row of the note too.
  let bottom = at.bottom;
  let laid = layProducts(font, bold, info.items, width, at.top - bottom);
  if (!laid || laid.size < 7) {
    bottom = at.noteY - 2.4;
    laid = layProducts(font, bold, info.items, width, at.top - bottom) || flowProducts(font, bold, info.items, width, at.top - bottom);
  }
  page.drawRectangle({ x: at.left - 0.3, y: bottom, width: at.right - at.left + 0.2, height: at.top - bottom, color: WHITE });
  const step = laid.size * LEAD;
  let y = at.top - (at.top - bottom - laid.rows.length * step) / 2 - laid.size * 0.88;
  for (const { row, indent, dot } of laid.rows) {
    let x = at.left + 1;
    if (dot) page.drawText("•", { x, y, size: laid.size, font: bold, color: INK });
    x += indent;
    for (const w of row) {
      const f = w.bold ? bold : font;
      page.drawText(w.t, { x, y, size: laid.size, font: f, color: INK });
      x += f.widthOfTextAtSize(w.t, laid.size) + font.widthOfTextAtSize(" ", laid.size);
    }
    y -= step;
  }
  // How many different products to look for, at the end of the row of the note; the kind of packing keeps its place on the label.
  if (info.items.length > 1) {
    const t = `${info.items.length} вида`;
    page.drawText(t, { x: at.edge - 2 - bold.widthOfTextAtSize(t, 9), y: at.noteY, size: 9, font: bold, color: INK });
  }
  if (bottom === at.bottom && at.packing) page.drawText(safe(`вид опаковка: ${at.packing}`), { x: at.left + 24, y: at.noteY, size: 7, font, color: INK });
}

/** Speedy's A6 labels with the amount and every product written on them. `infos`: number of the parcel → what is in it. */
export async function completeSpeedyLabels(pdf: Uint8Array, infos: Map<string, LabelInfo>): Promise<Uint8Array> {
  try {
    const doc = await PDFDocument.load(pdf);
    const known = doc.getPages().flatMap((page) => {
      const at = labelPlaces(readPage(page));
      const info = at && infos.get(at.number);
      return at && info ? [{ page, at, info }] : [];
    });
    if (known.length < doc.getPageCount()) console.warn(`speedy label: ${doc.getPageCount() - known.length} of ${doc.getPageCount()} pages left as they are`);
    if (!known.length) return pdf;
    doc.registerFontkit(fontkit);
    const font = await doc.embedFont(Buffer.from(REGULAR, "base64"), { subset: true });
    const bold = await doc.embedFont(Buffer.from(BOLD, "base64"), { subset: true });
    for (const { page, at, info } of known) stamp(page, info, at, font, bold);
    return await doc.save();
  } catch (e: any) {
    // The parcel must go out: Speedy's label as it is, rather than none.
    console.error("speedy label:", e?.message || e);
    return pdf;
  }
}
