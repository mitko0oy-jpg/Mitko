// A page with the texts and the lines of Speedy's A6 label at the same places (measured on a real one on 30.12.2026),
// with made-up data. `fonts`: other font files, only for looking at it.
import { PDFDocument, rgb } from "pdf-lib";
import fontkit from "@pdf-lib/fontkit";
import { BOLD, REGULAR } from "../../netlify/lib/label-fonts.mts";

const LINES = `6 304.5 277 304.5;6 278.5 214 278.5;6 233.5 214 233.5;6 166.5 214 166.5;6 156.5 214 156.5;6 146.5 214 146.5;6 136.5 277 136.5;
6 113.5 277 113.5;6 57.5 277 57.5;215 285.5 277 285.5;215 275.5 277 275.5;215 262.5 277 262.5;215 240.5 277 240.5;215 209.5 277 209.5;
215 163.5 277 163.5;232.5 336 232.5 305;187.5 336 187.5 305;214.5 304 214.5 137;95.5 113 95.5 58;126.5 113 126.5 58;108.5 57 108.5 17;
5.95 336 277.05 336;6 336.05 6 16.95;5.95 17 277.05 17;277 336.05 277 16.95`;

/** pages: [{ no: "63892649715", cod: true, contents, ref }] */
export async function speedyPdf(pages, fonts = {}) {
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  const r = await doc.embedFont(fonts.regular || Buffer.from(REGULAR, "base64"), { subset: true });
  const b = await doc.embedFont(fonts.bold || Buffer.from(BOLD, "base64"), { subset: true });
  const big = fonts.big ? await doc.embedFont(fonts.big, { subset: true }) : b;
  for (const p of pages) {
    const page = doc.addPage([283, 417]);
    const t = (x, y, size, s, font = r) => page.drawText(s, { x, y, size, font, color: rgb(0, 0, 0) });
    const n = `${p.no[0]} ${p.no.slice(1, 4)} ${p.no.slice(4, 7)} ${p.no.slice(7, 10)} ${p.no.slice(10)}`;
    let x = 25;
    for (let i = 0; x < 256; i++) {
      const w = 1 + ((Number(p.no[i % 11]) + i) % 3);
      page.drawRectangle({ x, y: 356, width: w, height: 52, color: rgb(0, 0, 0) });
      x += w + 1 + (i % 2);
    }
    t(25.5, 340.9, 14, `1 - 000 ${n} - 147 000 510 04 1 3`);
    t(98.58, 327.58, 9, `1 от 1 на ${n}`);
    t(89, 318.52, 8, "Нал. платеж");
    t(89, 308.52, 8, "Обяв.ст.");
    if (p.cod) t(164.78, 318.58, 9, "****.**", b);
    else t(176.66, 318.58, 9, "---");
    t(176.66, 308.58, 9, "---");
    t(195.35, 328.52, 8, "взета на");
    t(189.49, 318.5, 8, "30.12.2026", b);
    t(199.27, 308.5, 8, "10:04", b);
    t(235.04, 328.52, 8, "доставка до");
    t(234.49, 318.5, 8, "04.01.2027", b);
    t(12, 313, 14, "speedy", big);
    t(7, 293.77, 12, "505 - СТАНДАРТ 24 ЧАСА", b);
    t(7, 269.91, 9, "подател");
    t(174.29, 269.91, 9, "!!! GDPR !!!");
    t(7, 261.52, 8, "ДД ДИМИТРОВ 26 ЕООД");
    t(7, 243.52, 8, "Офис 301 - СОФИЯ - ОДРИН (УЛ.)");
    t(7, 225.58, 9, "получател");
    t(7, 214.58, 9, "Примерен Клиент", b);
    t(7, 193.58, 9, "ДО ПОИСКВАНЕ В Офис 9000 - ПРИМЕР");
    t(7, 159.52, 8, "съдържание:");
    t(68.42, 159.52, 8, p.contents || "x");
    t(7, 149.52, 8, "вид опаковка:");
    t(120.34, 149.52, 8, "ENVELOPE");
    t(7, 139.52, 8, "Спиди опаковки:");
    t(7, 128.52, 8, "заб.:");
    t(7, 116.52, 8, "реф1:");
    t(27, 116.58, 9, p.ref || "1");
    t(145, 116.52, 8, "реф2:");
    t(165, 116.58, 9, "edubelbg");
    t(216, 270.52, 8, "калк.");
    t(216, 262.46, 8, "тегло");
    t(255.74, 264.58, 9, "1.0 кг");
    t(216, 233.52, 8, "КУ  [подат.]");
    t(216, 202.52, 8, "заявка за обр.");
    t(216, 154.52, 8, "ОПП [  ]  ТПП [X]");
    t(241, 142.52, 8, "до ет.");
    for (const [xx, yy, s] of [[9, 103.64, "Р.Ц."], [98, 103.64, "пр."], [128, 103.64, "офис ПРИМЕР - СКЛАД"], [111, 47.64, "тур"]]) t(xx, yy, 10, s);
    for (const [xx, yy, s] of [[42.66, 67.57, "1"], [98, 67.57, "1"], [150, 67.17, "147"], [43.16, 21.17, "4"], [147.31, 21.17, "35"], [211.31, 21.17, "10"]]) t(xx, yy, 48, s, big);
    t(8, 10.43, 7, "ЕКЗЕМПЛЯР НА ПОЛУЧАТЕЛ", b);
    for (const l of LINES.split(";")) {
      const [x1, y1, x2, y2] = l.trim().split(/\s+/).map(Number);
      page.drawLine({ start: { x: x1, y: y1 }, end: { x: x2, y: y2 }, thickness: 0.4 });
    }
  }
  return doc.save();
}
