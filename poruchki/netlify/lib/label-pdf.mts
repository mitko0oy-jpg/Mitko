// The labels of several waybills in one PDF: one click in the browser may open only one window,
// so Speedy's file and Econt's (one per waybill) are put together here.
import { PDFDocument } from "pdf-lib";

/** The most labels in one print (Netlify gives back up to 6 MB; an Econt label is about 65 KB). */
export const MAX_LABELS = 40;

const A6: [number, number] = [283, 417]; // the page Speedy gives for A6
// Econt gives an A4 sheet on its side with the label (100 × 90 mm) in the top left corner: from 8.5 to 292 pt
// across and from 320.3 to 575.4 pt up (the same on every label checked on 29.12.2026).
const ECONT_SHEET = { width: 841.89, height: 595.28 };
const ECONT_LEFT = 8.75;
const ECONT_TOP = 583.4; // 8 pt of white above the label
const near = (a: number, b: number) => Math.abs(a - b) < 2;

/** One PDF of them all, in this order. On A6 Econt's sheet becomes an A6 page with the label in its real size. */
export async function mergeLabels(pdfs: Uint8Array[], paper: "A6" | "A4"): Promise<Uint8Array> {
  if (pdfs.length === 1) return pdfs[0];
  const out = await PDFDocument.create();
  for (const bytes of pdfs) {
    const src = await PDFDocument.load(bytes);
    for (const i of src.getPageIndices()) {
      const { width, height } = src.getPage(i).getSize();
      if (paper === "A6" && near(width, ECONT_SHEET.width) && near(height, ECONT_SHEET.height)) {
        const label = await out.embedPage(src.getPage(i), { left: ECONT_LEFT, right: ECONT_LEFT + A6[0], top: ECONT_TOP, bottom: ECONT_TOP - A6[1] });
        out.addPage(A6).drawPage(label, { x: 0, y: 0 });
      } else {
        const [page] = await out.copyPages(src, [i]);
        out.addPage(page);
      }
    }
  }
  return out.save();
}
