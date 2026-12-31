// The look of every letter to a customer. The model is velik.ai's letters (30.12.2026: a band with the shop's name, the
// letter, the order in a box, one button, „Имате въпроси? Пишете ни на …“ below) – the HTML is written here, not copied.
// What is ours: larger letters (the buyers of the gels are often elderly and read on a phone), a route line
// (received → shipped → delivered) and the money to pay in its own strip. No pictures from outside, tables and inline
// styles only – that is what mail programs show the same way.

export type CardItem = { name: string; qty?: number; sum?: string };
export type MailCard = {
  /** The shop – in the band on top. */
  brand: string;
  /** The language of the labels (bg, sk, sl, hu, cs, pl, ro, el, hr); unknown → bg. */
  lang?: string;
  /** Where the order is: 1 received, 2 shipped, 3 delivered. Left out – no route line. */
  step?: 1 | 2 | 3;
  /** The order in a box; it takes the place of the „• product × 2“ lines of the letter. */
  order?: { items: CardItem[]; total?: string; pay?: string; no?: string };
  /** The one thing to do; the line of the letter that carries this link becomes the button. */
  button?: { label: string; url: string };
};

type Labels = { product: string; total: string; orderNo: string; questions: string; steps: [string, string, string]; track: string; review: string; cart: string; confirm: string };
const L: Record<string, Labels> = {
  bg: { product: "Продукт", total: "Общо", orderNo: "Поръчка №", questions: "Имате въпроси? Пишете ни на", steps: ["Получена", "Изпратена", "Доставена"], track: "Проследи пратката", review: "Остави отзив", cart: "Завърши поръчката", confirm: "Потвърждавам поръчката" },
  sk: { product: "Produkt", total: "Spolu", orderNo: "Objednávka č.", questions: "Máte otázky? Napíšte nám na", steps: ["Prijatá", "Odoslaná", "Doručená"], track: "Sledovať zásielku", review: "Napísať recenziu", cart: "Dokončiť objednávku", confirm: "Potvrdzujem objednávku" },
  sl: { product: "Izdelek", total: "Skupaj", orderNo: "Naročilo št.", questions: "Imate vprašanja? Pišite nam na", steps: ["Prejeto", "Poslano", "Dostavljeno"], track: "Sledi pošiljki", review: "Oddaj mnenje", cart: "Zaključi naročilo", confirm: "Potrjujem naročilo" },
  hu: { product: "Termék", total: "Összesen", orderNo: "Rendelésszám", questions: "Kérdése van? Írjon nekünk:", steps: ["Fogadva", "Feladva", "Kézbesítve"], track: "Csomag követése", review: "Vélemény írása", cart: "Rendelés befejezése", confirm: "Megerősítem a rendelést" },
  cs: { product: "Produkt", total: "Celkem", orderNo: "Objednávka č.", questions: "Máte dotazy? Napište nám na", steps: ["Přijata", "Odeslána", "Doručena"], track: "Sledovat zásilku", review: "Napsat recenzi", cart: "Dokončit objednávku", confirm: "Potvrzuji objednávku" },
  pl: { product: "Produkt", total: "Razem", orderNo: "Zamówienie nr", questions: "Masz pytania? Napisz do nas:", steps: ["Przyjęte", "Wysłane", "Doręczone"], track: "Śledź przesyłkę", review: "Wystaw opinię", cart: "Dokończ zamówienie", confirm: "Potwierdzam zamówienie" },
  ro: { product: "Produs", total: "Total", orderNo: "Comanda nr.", questions: "Aveți întrebări? Scrieți-ne la", steps: ["Primită", "Expediată", "Livrată"], track: "Urmărește coletul", review: "Lasă o recenzie", cart: "Finalizează comanda", confirm: "Confirm comanda" },
  el: { product: "Προϊόν", total: "Σύνολο", orderNo: "Αρ. παραγγελίας", questions: "Έχετε ερωτήσεις; Γράψτε μας στο", steps: ["Ελήφθη", "Εστάλη", "Παραδόθηκε"], track: "Παρακολούθηση δέματος", review: "Γράψτε κριτική", cart: "Ολοκλήρωση παραγγελίας", confirm: "Επιβεβαιώνω την παραγγελία" },
  hr: { product: "Proizvod", total: "Ukupno", orderNo: "Narudžba br.", questions: "Imate pitanja? Pišite nam na", steps: ["Zaprimljena", "Poslana", "Dostavljena"], track: "Prati pošiljku", review: "Ostavi recenziju", cart: "Dovrši narudžbu", confirm: "Potvrđujem narudžbu" },
};
export const cardLabels = (lang?: string): Labels => L[String(lang || "bg")] || L.bg;

// The colours: a dark blue band, pine green for what is done and for the button, a pale yellow strip for the money.
const C = { band: "#12355B", go: "#0E7C66", ink: "#14181F", soft: "#5B6472", line: "#D9DEE5", mist: "#EEF1F4", pay: "#FFF4D6", paper: "#FFFFFF" };
const SANS = "Arial,Helvetica,sans-serif";
const SERIF = "Georgia,'Times New Roman',serif";

const esc = (s: unknown) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const URL_RE = /(https?:\/\/[^\s<]+)/g;
const linked = (s: string) => esc(s).replace(URL_RE, (u) => `<a href="${u}" style="color:${C.go};">${u}</a>`);
const okUrl = (u: unknown) => /^https?:\/\/[^\s<>"]+$/.test(String(u || ""));

type Block = { kind: "p"; lines: string[] } | { kind: "list"; items: string[] } | { kind: "button" };

/** The letter's text as blocks: paragraphs, „• …“ lists and the place of the button. */
function blocks(text: string, card: MailCard): Block[] {
  const out: Block[] = [];
  const url = card.button && okUrl(card.button.url) ? card.button.url : "";
  let placed = false;
  let cur: Block | null = null;
  const flush = () => {
    if (cur && (cur.kind !== "p" || cur.lines.length)) out.push(cur);
    cur = null;
  };
  for (const raw of String(text || "").split("\n")) {
    let line = raw.trimEnd();
    if (!line.trim()) {
      flush();
      continue;
    }
    if (url && line.includes(url)) {
      // „Проследете пратката тук: https://…“ → the button says it; words that are more than a lead-in stay.
      const rest = line.split(url).join("").trim();
      const leadIn = !rest || (/[:：]$/.test(rest) && rest.length <= 60);
      flush();
      if (!leadIn) out.push({ kind: "p", lines: [rest] });
      if (!placed) out.push({ kind: "button" });
      placed = true;
      continue;
    }
    if (card.order?.pay && line.trim() === card.order.pay.trim()) continue; // shown in the yellow strip
    if (/^\s*[•\-–]\s+/.test(line)) {
      line = line.replace(/^\s*[•\-–]\s+/, "");
      if (!cur || cur.kind !== "list") {
        flush();
        cur = { kind: "list", items: [] };
      }
      cur.items.push(line);
      continue;
    }
    if (!cur || cur.kind !== "p") {
      flush();
      cur = { kind: "p", lines: [] };
    }
    cur.lines.push(line);
  }
  flush();
  if (url && !placed) out.push({ kind: "button" });
  return out;
}

const row = (left: string, right: string, style: string) =>
  `<tr><td style="padding:6px 0;${style}">${left}</td><td align="right" width="1%" style="padding:6px 0 6px 12px;white-space:nowrap;${style}">${right}</td></tr>`;

function orderBox(o: NonNullable<MailCard["order"]>, l: Labels): string {
  const items = (o.items || []).filter((i) => i && String(i.name || "").trim()).slice(0, 12);
  if (!items.length && !o.total) return "";
  const rows = items
    .map((i) => row(esc(i.name), i.sum ? esc(i.sum) : `× ${Number(i.qty) || 1}`, `font:16px/1.4 ${SANS};color:${C.ink};border-bottom:1px solid ${C.line};`))
    .join("");
  const total = o.total ? row(esc(l.total), esc(o.total), `font:bold 18px/1.4 ${SANS};color:${C.ink};`) : "";
  const no = o.no ? row(esc(l.orderNo), esc(o.no), `font:14px/1.4 ${SANS};color:${C.soft};`) : "";
  const pay = o.pay
    ? `<tr><td style="padding:14px 18px;background:${C.pay};border-radius:0 0 10px 10px;font:bold 16px/1.4 ${SANS};color:${C.ink};">${esc(o.pay)}</td></tr>`
    : "";
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:20px 0;border:1px solid ${C.line};border-radius:10px;border-collapse:separate;">
<tr><td style="padding:12px 18px 10px;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0">${rows}${total}${no}</table></td></tr>${pay}</table>`;
}

function route(step: number, l: Labels): string {
  const cell = (i: number) => {
    const done = i + 1 <= step;
    const now = i + 1 === step;
    return `<td width="33%" valign="top" style="padding:0 ${i < 2 ? 6 : 0}px 0 0;"><div style="height:6px;border-radius:3px;background:${done ? C.go : C.line};font-size:0;line-height:0;">&nbsp;</div>
<div style="padding-top:8px;font:${now ? "bold " : ""}14px/1.3 ${SANS};color:${done ? C.ink : C.soft};">${esc(l.steps[i])}</div></td>`;
  };
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 26px;"><tr>${[0, 1, 2].map(cell).join("")}</tr></table>`;
}

const buttonHtml = (b: NonNullable<MailCard["button"]>) =>
  `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:22px 0;"><tr><td style="border-radius:10px;background:${C.go};">
<a href="${esc(b.url)}" style="display:inline-block;padding:15px 28px;font:bold 17px/1.2 ${SANS};color:#FFFFFF;text-decoration:none;border-radius:10px;">${esc(b.label)}</a></td></tr></table>`;

/**
 * The whole letter as HTML. `text` is the same text that goes as plain text: its first short line is the heading, the
 * „• …“ lines give way to the order box, the line with the button's link becomes the button.
 */
export function cardHtml(text: string, card: MailCard, opt: { footer?: string; contact?: string; pixel?: string } = {}): string {
  const l = cardLabels(card.lang);
  const bl = blocks(text, card);
  const first = bl[0];
  const heading = first && first.kind === "p" && first.lines.length === 1 && first.lines[0].length <= 70 ? first.lines[0] : "";
  const body = heading ? bl.slice(1) : bl;
  const box = card.order ? orderBox(card.order, l) : "";
  let boxPlaced = !box;
  const parts: string[] = [];
  for (const b of body) {
    if (b.kind === "button") {
      if (card.button) parts.push(buttonHtml(card.button));
    } else if (b.kind === "list") {
      if (!boxPlaced) {
        parts.push(box);
        boxPlaced = true;
      } else if (!card.order) {
        parts.push(`<ul style="margin:0 0 16px;padding:0 0 0 22px;font:16px/1.55 ${SANS};color:${C.ink};">${b.items.map((i) => `<li style="margin:0 0 4px;">${linked(i)}</li>`).join("")}</ul>`);
      }
    } else {
      parts.push(`<p style="margin:0 0 16px;font:16px/1.55 ${SANS};color:${C.ink};">${b.lines.map(linked).join("<br>")}</p>`);
    }
  }
  if (!boxPlaced) {
    // The letter has no product lines: the box goes before the button (or at the end).
    const at = parts.findIndex((p) => p.includes(`href="${esc(card.button?.url || "\u0000")}"`));
    parts.splice(at < 0 ? parts.length : at, 0, box);
  }
  const lead = body.find((b) => b.kind === "p") as { kind: "p"; lines: string[] } | undefined;
  const preview = (lead ? lead.lines.join(" ") : heading).slice(0, 110);
  const contact = opt.contact ? `<p style="margin:0;font:15px/1.5 ${SANS};color:${C.soft};">${esc(l.questions)} <a href="mailto:${esc(opt.contact)}" style="color:${C.go};font-weight:bold;">${esc(opt.contact)}</a></p>` : "";
  // „Не искате такива писма? Отпишете се: https://…“ → the words are the link, the long address is not shown.
  const fm = /^(.*?)[:：]?\s*(https?:\/\/\S+)\s*$/s.exec(opt.footer || "");
  const footInner = fm && fm[1].trim() ? `<a href="${esc(fm[2])}" style="color:${C.soft};">${esc(fm[1].trim())}</a>` : linked(opt.footer || "").replace(new RegExp(`color:${C.go};`, "g"), `color:${C.soft};`);
  const foot = opt.footer ? `<p style="margin:${contact ? 10 : 0}px 0 0;font:12px/1.5 ${SANS};color:${C.soft};">${footInner}</p>` : "";
  const pixel = opt.pixel && /^https?:\/\/[A-Za-z0-9.:\/_-]+$/.test(opt.pixel) ? `<img src="${opt.pixel}" width="1" height="1" alt="" style="border:0;width:1px;height:1px">` : "";
  return `<!DOCTYPE html><html lang="${esc(card.lang || "bg")}"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"><meta name="color-scheme" content="light only"><title>${esc(card.brand)}</title></head>
<body style="margin:0;padding:0;background:${C.mist};">
<div style="display:none;max-height:0;overflow:hidden;font-size:1px;line-height:1px;color:${C.mist};">${esc(preview)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${C.mist};"><tr><td align="center" style="padding:24px 12px;">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="width:100%;max-width:600px;background:${C.paper};border-radius:14px;overflow:hidden;">
<tr><td style="background:${C.band};padding:20px 28px;font:bold 20px/1.2 ${SANS};color:#FFFFFF;">${esc(card.brand)}</td></tr>
<tr><td style="padding:28px 28px 12px;">
${card.step ? route(card.step, l) : ""}${heading ? `<h1 style="margin:0 0 14px;font:bold 26px/1.2 ${SERIF};color:${C.ink};">${esc(heading)}</h1>` : ""}
${parts.join("\n")}
</td></tr>
${contact || foot ? `<tr><td style="padding:18px 28px 22px;border-top:1px solid ${C.line};background:${C.paper};">${contact}${foot}</td></tr>` : ""}
</table></td></tr></table>${pixel}
</body></html>`;
}
