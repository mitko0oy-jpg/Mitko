// Speedy's label with the cash on delivery and every product on it (Speedy itself prints „****.**“ and one line of contents).
import test from "node:test";
import assert from "node:assert/strict";
import { PDFArray, PDFDict, PDFDocument, PDFName, PDFRawStream, decodePDFRawStream } from "pdf-lib";
import { cmapOf, completeSpeedyLabels, labelPlaces, pageText } from "../netlify/lib/speedy-label.mts";
import { packLines, parcelContents, typedContents } from "../netlify/lib/waybills.mts";
import { speedyPdf } from "./fixtures/speedy-page.mjs";

/** Every text of every page, as whoever reads the label sees it (what is under the white is still there: `new` = only ours). */
async function texts(bytes) {
  const doc = await PDFDocument.load(bytes);
  const s = (x) => Buffer.from(decodePDFRawStream(x).decode()).toString("latin1");
  return doc.getPages().map((page) => {
    const c = page.node.Contents();
    const parts = c instanceof PDFArray ? c.asArray().map((r) => doc.context.lookup(r)) : [c];
    const fonts = new Map();
    for (const [k, r] of page.node.Resources().lookup(PDFName.of("Font"), PDFDict).entries()) fonts.set(k.decodeText(), cmapOf(s(doc.context.lookup(r).lookup(PDFName.of("ToUnicode"), PDFRawStream))));
    return pageText(parts.filter((p) => p instanceof PDFRawStream).map(s).join("\n"), fonts);
  });
}
const ours = async (raw, infos) => {
  const before = await texts(raw);
  const after = await texts(await completeSpeedyLabels(raw, infos));
  return after.map((p, i) => p.slice(before[i].length));
};
const joined = (pieces) => pieces.map((p) => p.text).join(" ");
const item = (name, total = 9.9, qty = 1, extra = {}) => ({ name, total, qty, ...extra });
const DECKS = item("Литература + Български език + Математика", 49.8);
const TESTS = item("10 пробни изпита по БЕЛ за 7. клас – печатно издание (с картите)");
const BOOK = item("Книга-игра „Литературни досиета“ – черно-бяла, спирала");
const PDFS = [item("Ключ с верните отговори", 0, 1, { digital: true }), item("Пробна матура за НВО - дигитален формат", 0), item("600 въпроса и задачи – интерактивно PDF приложение", 0)];

test("the amount instead of the asterisks and every product, the last one too", async () => {
  const raw = await speedyPdf([{ no: "63892649715", cod: true }]);
  const [p] = await ours(raw, new Map([["63892649715", { cod: 69.6, items: packLines([DECKS, ...PDFS, TESTS, BOOK]) }]]));
  const t = joined(p);
  assert.match(t, /69,60 €/);
  assert.match(t, /Литература \+ Български език \+ Математика • 10 пробни изпита по БЕЛ за 7\. клас • Книга-игра „Литературни досиета“ 3 вида/);
  assert.doesNotMatch(t, /дигитал|PDF|Ключ|печатно|картите/i);
  for (const x of p) assert.ok(x.x >= 6 && x.x < 277 && x.y > 126 && x.y < 327, `${x.text} ${x.x},${x.y}`);
});

test("Speedy gives the pages in its own order: each gets the amount and the products of its own parcel", async () => {
  const nos = ["63892318175", "63892649715", "63892590563"];
  const raw = await speedyPdf(nos.map((no) => ({ no, cod: true })));
  const infos = new Map([[nos[2], { cod: 30, items: packLines([item("Трети")]) }], [nos[0], { cod: 10, items: packLines([item("Първи")]) }], [nos[1], { cod: 20, items: packLines([item("Втори")]) }]]);
  const got = (await ours(raw, infos)).map(joined);
  assert.match(got[0], /10,00 €.*Първи/);
  assert.match(got[1], /20,00 €.*Втори/);
  assert.match(got[2], /30,00 €.*Трети/);
});

test("no amount where Speedy has none or we do not know it; a parcel of nobody's order stays as it is", async () => {
  const raw = await speedyPdf([{ no: "63892649715", cod: false }, { no: "63892649716", cod: true }, { no: "63892649717", cod: true }]);
  const items = packLines([BOOK]);
  const got = (await ours(raw, new Map([["63892649715", { cod: 20, items }], ["63892649716", { cod: null, items }]]))).map(joined);
  assert.doesNotMatch(got[0] + got[1], /€/);
  assert.match(got[1], /Литературни досиета/);
  assert.equal(got[2], "");
});

test("what is not Speedy's label comes back byte for byte: the parcel must go out", async () => {
  const other = await PDFDocument.create();
  other.addPage([283, 417]);
  const bytes = await other.save();
  assert.equal(await completeSpeedyLabels(bytes, new Map([["63892649715", { cod: 1, items: [] }]])), bytes);
  const broken = new TextEncoder().encode("not a pdf");
  assert.equal(await completeSpeedyLabels(broken, new Map()), broken);
});

test("many products: all of them while they can be read, otherwise it says how many are missing", async () => {
  const raw = await speedyPdf([{ no: "63892649715", cod: true }]);
  const show = async (n) => joined((await ours(raw, new Map([["63892649715", { cod: 1234.5, items: packLines(Array.from({ length: n }, (_, i) => item(`Продукт с доста дълго име номер ${i + 1}`, 5, 2))) }]])))[0]);
  const nine = await show(9);
  for (let i = 1; i <= 9; i++) assert.match(nine, new RegExp(`2 × Продукт с доста дълго име номер ${i}(?!\\d)`));
  assert.match(nine, /1 234,50 €/);
  const lots = await show(30);
  const left = Number(/\+ ОЩЕ (\d+) – ВИЖ ПОРЪЧКАТА/.exec(lots)?.[1]);
  assert.equal(left + (lots.match(/Продукт/g) || []).length, 30);
  assert.match(lots, /30 вида/);
});

test("text in brackets with escapes, as Speedy writes it", () => {
  const fonts = new Map([["F2", cmapOf("1 beginbfrange\n<0028><005d><0041>\nendbfrange\n1 beginbfchar\n<000a><0436>\nendbfchar")]]);
  // 0x28 = "(", 0x29 = ")", 0x5c = "\\" as glyph codes are escaped; \n is the byte 0x0a.
  const p = pageText("q BT 1 0 0 1 7 159.52 Tm /F2 8 Tf 0 0 0 rg (\0\\(\0\\)\0\\\\\0\\n)Tj 0 g ET Q", fonts);
  assert.deepEqual(p, [{ x: 7, y: 159.52, text: "ABuж" }]);
  assert.equal(labelPlaces(p), null);
});

test("names for whoever packs: without the shop's offer words", () => {
  const names = (list) => packLines(list).map((i) => i.name);
  assert.deepEqual(names([item("Bee Venom пластири с пчелна отрова – −50% към поръчка над 34,90 €"), item("Хиалуронов крем за стави – ½ цена към поръчка над 34,90 €"), item("Лепенки с берберин (в комплект)", 9, 3)]), ["Bee Venom пластири с пчелна отрова", "Хиалуронов крем за стави", "Лепенки с берберин"]);
  assert.deepEqual(names([item("Литературни досиета – цветно (спирала)"), item("Подарък: 12 пластира за стави и мускули", 0)]), ["Литературни досиета – цветно (спирала)", "12 пластира за стави и мускули"]);
  // Only files: then they are shown, as before.
  assert.deepEqual(names([item("Дигитална книга PDF: Как да си продадеш колата")]), ["Дигитална книга PDF: Как да си продадеш колата"]);
  // №363: the book was „и още 1“.
  assert.equal(parcelContents([DECKS, ...PDFS, TESTS, BOOK], 100, 45), "Лит. + Бълг. език + Мат., 10 пробни изпита по БЕЛ 7. клас, Книга Лит. досиета");
});

test("a text written by hand in the waybill window is told from ours", () => {
  const o = { order_no: "1", items: [DECKS, TESTS, BOOK] };
  for (const line of [45, 0]) assert.equal(typedContents(parcelContents(o.items, line ? 100 : 200, line), o), false);
  assert.equal(typedContents(parcelContents(o.items, 200, 0).slice(0, 100).trim(), o), false, "Econt's text cut when the courier was changed");
  assert.equal(typedContents("Само книгата, картите утре", o), true);
});
