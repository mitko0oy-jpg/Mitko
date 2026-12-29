// Printing Speedy and Econt labels together: one window with one PDF (a browser lets one click open only one window).
import test from "node:test";
import assert from "node:assert/strict";
import { PDFDocument, StandardFonts } from "pdf-lib";
import { mergeLabels } from "../netlify/lib/label-pdf.mts";
globalThis.addEventListener ||= () => {};
const { openLabelsFor } = await import("../public/assets/waybill.js");

const pdf = async (sizes) => {
  const d = await PDFDocument.create();
  const font = await d.embedFont(StandardFonts.Helvetica);
  for (const s of sizes) d.addPage(s).drawText("label", { x: 20, y: s[1] - 40, size: 10, font });
  return d.save();
};
const A6 = [283, 417];
const ECONT = [841.89, 595.28]; // Econt gives its 100 × 90 mm label in the corner of an A4 sheet
const sizes = async (bytes) => (await PDFDocument.load(bytes)).getPages().map((p) => [Math.round(p.getWidth()), Math.round(p.getHeight())]);

test("the bulk print opens one window with every label, Speedy and Econt", (t) => {
  const opened = [];
  globalThis.window = { open: (url) => opened.push(url) };
  t.after(() => delete globalThis.window);
  openLabelsFor([{ id: 1, courier: "speedy" }, { id: 2, courier: "econt" }, { id: 3, courier: "speedy" }, { id: 4, courier: "econt" }]);
  assert.deepEqual(opened, ["/api/waybills/label?ids=1,2,3,4"]);
});

test("more labels than one print takes: says so and opens nothing", (t) => {
  const opened = [], said = [];
  globalThis.window = { open: (url) => opened.push(url) };
  globalThis.alert = (m) => said.push(m);
  t.after(() => { delete globalThis.window; delete globalThis.alert; });
  openLabelsFor(Array.from({ length: 41 }, (_, i) => ({ id: i + 1, courier: "econt" })));
  assert.equal(opened.length, 0);
  assert.match(said[0], /до 40.*41/);
});

test("on A6 every page is the same size, Econt's too, and none is lost", async () => {
  const out = await mergeLabels([await pdf([A6, A6]), await pdf([ECONT]), await pdf([ECONT]), await pdf([ECONT])], "A6");
  assert.deepEqual(await sizes(out), [A6, A6, A6, A6, A6]);
});

test("on A4 Econt's sheets stay as they are; a sheet of another size is not cut", async () => {
  assert.deepEqual(await sizes(await mergeLabels([await pdf([[595, 842]]), await pdf([ECONT])], "A4")), [[595, 842], [842, 595]]);
  assert.deepEqual(await sizes(await mergeLabels([await pdf([A6]), await pdf([[300, 300]])], "A6")), [A6, [300, 300]]);
});

test("one label comes out exactly as the courier gave it", async () => {
  const one = new TextEncoder().encode("%PDF-1.4 fake label");
  assert.equal(await mergeLabels([one], "A6"), one);
});
