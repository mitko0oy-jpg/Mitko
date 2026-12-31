// The look of every letter to a customer. Митко showed velik.ai's letter „Нова поръчка“ (31.12.2026) and said „това да бъде
// структурата“: a black band with the shop's name, the title and a small line under it, the order in a grey box (Продукт /
// Сума, each product with its picture and sum, „Доставка — Еконт“, Общо, Метод на плащане, Поръчка №), a second grey box
// with the person and the address, and „Имате въпроси? Пишете ни на …“ below. The HTML is written here, not copied.
// Ours: larger letters (the buyers of the gels are often elderly and read on a phone) and one big button. Tables and
// inline styles only – that is what mail programs show the same way.

export type CardItem = { name: string; qty?: number; sum?: string; img?: string };
export type MailCard = {
  /** The shop – in the band on top. */
  brand: string;
  /** The language of the labels (bg, sk, sl, hu, cs, pl, ro, el, hr); unknown → bg. */
  lang?: string;
  /** The big line under the band; left out – the first short line of the letter (its greeting). */
  title?: string;
  /**
   * The title only for a letter that does not start with a short line. A customer letter must not say the same thing
   * twice („Мария, поръчката Ви не е завършена“ and then „Видяхме, че не завършихте поръчката си“ – Митко, 01.01.2027),
   * so its title is its own greeting and the subject is used only when there is none.
   */
  titleIfNone?: string;
  /** The small grey line under the title (the date of the order). */
  sub?: string;
  /** The order in a grey box; it takes the place of the „• product × 2“ lines of the letter. */
  order?: { items: CardItem[]; shipping?: { name?: string; sum: string }; total?: string; method?: string; no?: string; pay?: string };
  /** The second grey box: who gets the parcel and where. */
  box?: { title: string; name?: string; phone?: string; place?: string };
  /** The one thing to do; the line of the letter that carries this link becomes the button. */
  button?: { label: string; url: string };
};

type Labels = {
  product: string; sum: string; shipping: string; total: string; method: string; cod: string; paid: string; orderNo: string; shipTo: string;
  questions: string; track: string; review: string; cart: string; confirm: string;
};
const L: Record<string, Labels> = {
  bg: { product: "Продукт", sum: "Сума", shipping: "Доставка", total: "Общо", method: "Метод на плащане", cod: "Наложен платеж", paid: "Платена", orderNo: "Поръчка №", shipTo: "Доставка до", questions: "Имате въпроси? Пишете ни на", track: "Проследи пратката", review: "Остави отзив", cart: "Завърши поръчката", confirm: "Потвърждавам поръчката" },
  sk: { product: "Produkt", sum: "Suma", shipping: "Doprava", total: "Spolu", method: "Spôsob platby", cod: "Dobierka", paid: "Zaplatená", orderNo: "Objednávka č.", shipTo: "Adresa doručenia", questions: "Máte otázky? Napíšte nám na", track: "Sledovať zásielku", review: "Napísať recenziu", cart: "Dokončiť objednávku", confirm: "Potvrdzujem objednávku" },
  sl: { product: "Izdelek", sum: "Znesek", shipping: "Dostava", total: "Skupaj", method: "Način plačila", cod: "Po povzetju", paid: "Plačano", orderNo: "Naročilo št.", shipTo: "Naslov za dostavo", questions: "Imate vprašanja? Pišite nam na", track: "Sledi pošiljki", review: "Oddaj mnenje", cart: "Zaključi naročilo", confirm: "Potrjujem naročilo" },
  hu: { product: "Termék", sum: "Összeg", shipping: "Szállítás", total: "Összesen", method: "Fizetési mód", cod: "Utánvét", paid: "Kifizetve", orderNo: "Rendelésszám", shipTo: "Szállítási cím", questions: "Kérdése van? Írjon nekünk:", track: "Csomag követése", review: "Vélemény írása", cart: "Rendelés befejezése", confirm: "Megerősítem a rendelést" },
  cs: { product: "Produkt", sum: "Částka", shipping: "Doprava", total: "Celkem", method: "Způsob platby", cod: "Dobírka", paid: "Zaplaceno", orderNo: "Objednávka č.", shipTo: "Doručovací adresa", questions: "Máte dotazy? Napište nám na", track: "Sledovat zásilku", review: "Napsat recenzi", cart: "Dokončit objednávku", confirm: "Potvrzuji objednávku" },
  pl: { product: "Produkt", sum: "Kwota", shipping: "Dostawa", total: "Razem", method: "Metoda płatności", cod: "Za pobraniem", paid: "Opłacone", orderNo: "Zamówienie nr", shipTo: "Adres dostawy", questions: "Masz pytania? Napisz do nas:", track: "Śledź przesyłkę", review: "Wystaw opinię", cart: "Dokończ zamówienie", confirm: "Potwierdzam zamówienie" },
  ro: { product: "Produs", sum: "Sumă", shipping: "Livrare", total: "Total", method: "Metodă de plată", cod: "Ramburs", paid: "Plătită", orderNo: "Comanda nr.", shipTo: "Adresa de livrare", questions: "Aveți întrebări? Scrieți-ne la", track: "Urmărește coletul", review: "Lasă o recenzie", cart: "Finalizează comanda", confirm: "Confirm comanda" },
  el: { product: "Προϊόν", sum: "Ποσό", shipping: "Αποστολή", total: "Σύνολο", method: "Τρόπος πληρωμής", cod: "Αντικαταβολή", paid: "Πληρωμένη", orderNo: "Αρ. παραγγελίας", shipTo: "Διεύθυνση παράδοσης", questions: "Έχετε ερωτήσεις; Γράψτε μας στο", track: "Παρακολούθηση δέματος", review: "Γράψτε κριτική", cart: "Ολοκλήρωση παραγγελίας", confirm: "Επιβεβαιώνω την παραγγελία" },
  hr: { product: "Proizvod", sum: "Iznos", shipping: "Dostava", total: "Ukupno", method: "Način plaćanja", cod: "Pouzeće", paid: "Plaćeno", orderNo: "Narudžba br.", shipTo: "Adresa dostave", questions: "Imate pitanja? Pišite nam na", track: "Prati pošiljku", review: "Ostavi recenziju", cart: "Dovrši narudžbu", confirm: "Potvrđujem narudžbu" },
};
export const cardLabels = (lang?: string): Labels => L[String(lang || "bg")] || L.bg;

// velik's own palette: a black band, grey boxes on white, blue for the button and the links.
const C = { band: "#0A0A0A", go: "#1F45D8", ink: "#0A0A0A", soft: "#6B6B6B", line: "#E5E5E5", mist: "#F5F5F5", paper: "#FFFFFF" };
const SANS = "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,'Helvetica Neue',Arial,sans-serif";

const esc = (s: unknown) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const URL_RE = /(https?:\/\/[^\s<]+)/g;
const linked = (s: string) => esc(s).replace(URL_RE, (u) => `<a href="${u}" style="color:${C.go};">${u}</a>`);
const okUrl = (u: unknown) => /^https?:\/\/[^\s<>"]+$/.test(String(u || ""));
const okImg = (u: unknown) => /^https:\/\/[^\s<>"']+$/.test(String(u || ""));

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
      // „Моля, потвърдете я тук:“ on the line before a bare link is the same lead-in – the button says it.
      if (!rest && cur && cur.kind === "p" && cur.lines.length && /[:：]$/.test(cur.lines[cur.lines.length - 1]) && cur.lines[cur.lines.length - 1].length <= 60) cur.lines.pop();
      flush();
      if (!leadIn) out.push({ kind: "p", lines: [rest] });
      if (!placed) out.push({ kind: "button" });
      placed = true;
      continue;
    }
    if (card.order?.pay && line.trim() === card.order.pay.trim()) continue; // shown in its own strip
    // „Общо: 12,90 €“ under the products: the box already has its „Общо“ row.
    if (card.order?.total && line.trim().endsWith(card.order.total.trim()) && line.trim().length <= card.order.total.trim().length + 20) continue;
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

const GREY_BOX = `background:${C.mist};border-radius:8px;`;
const pair = (left: string, right: string, l: string, r: string) =>
  `<tr><td style="${l}">${left}</td><td align="right" width="1%" style="white-space:nowrap;padding-left:12px;${r}">${right}</td></tr>`;

/** Продукт / Сума, the products with their pictures, „Доставка — Еконт“, Общо, Метод на плащане, Поръчка №. */
function orderBox(o: NonNullable<MailCard["order"]>, l: Labels): string {
  const items = (o.items || []).filter((i) => i && String(i.name || "").trim()).slice(0, 12);
  if (!items.length && !o.total) return "";
  const small = `font:14px/1.4 ${SANS};color:${C.soft};`;
  const head = pair(esc(l.product), esc(l.sum), `${small}padding-bottom:10px;`, `${small}padding-bottom:10px;`);
  const rows = items
    .map((i) => {
      const qty = Number(i.qty) || 1;
      const name = esc(i.name) + (qty > 1 && i.sum ? ` <span style="color:${C.soft};font-weight:normal;">× ${qty}</span>` : "");
      // The picture stands to the left and a long name runs beside and under it – on a phone the name keeps the whole width.
      const pic = okImg(i.img)
        ? `<img src="${esc(i.img)}" width="48" height="48" align="left" alt="" style="float:left;width:48px;height:48px;margin:0 12px 2px 0;border-radius:6px;border:1px solid ${C.line};object-fit:cover;background:${C.paper};">${name}`
        : name;
      return pair(pic, i.sum ? esc(i.sum) : i.qty ? `× ${qty}` : "", `font:600 16px/1.35 ${SANS};color:${C.ink};padding-bottom:10px;`, `font:bold 16px/1.35 ${SANS};color:${C.ink};padding-bottom:10px;`);
    })
    .join("");
  const ship = o.shipping
    ? pair(`${esc(l.shipping)}${o.shipping.name ? ` <span style="font-size:13px;color:${C.soft};">— ${esc(o.shipping.name)}</span>` : ""}`, esc(o.shipping.sum), `font:15px/1.4 ${SANS};color:${C.ink};padding-bottom:10px;`, `font:bold 15px/1.4 ${SANS};color:${C.ink};padding-bottom:10px;`)
    : "";
  // Two tables: „Наложен платеж“ in the lower one must not widen the column of the sums and squeeze the products' names.
  const rule = `</table><div style="border-top:1px solid ${C.line};margin:0 0 10px;font-size:0;line-height:0;">&nbsp;</div><table role="presentation" width="100%" cellpadding="0" cellspacing="0">`;
  const total = o.total ? pair(esc(l.total), esc(o.total), `font:600 15px/1.4 ${SANS};color:${C.soft};`, `font:bold 19px/1.3 ${SANS};color:${C.ink};`) : "";
  const method = o.method ? pair(esc(l.method), esc(o.method), `${small}padding-top:6px;`, `font:600 14px/1.4 ${SANS};color:${C.ink};padding-top:6px;`) : "";
  const no = o.no ? pair(esc(l.orderNo), esc(o.no), `${small}padding-top:6px;`, `font:600 14px/1.4 ${SANS};color:${C.ink};padding-top:6px;`) : "";
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:20px 0;${GREY_BOX}"><tr><td style="padding:16px 16px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0">${head}${rows}${ship}${rule}${total}${method}${no}</table></td></tr></table>`;
}

/** The second grey box, as „КЛИЕНТ“ in velik's letter: the name, the phone, the place. */
function personBox(b: NonNullable<MailCard["box"]>): string {
  const lines = [b.phone ? `📞 ${esc(b.phone)}` : "", b.place ? `📍 ${esc(b.place)}` : ""].filter(Boolean);
  if (!b.name && !lines.length) return "";
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:20px 0;${GREY_BOX}"><tr><td style="padding:16px 16px;">
<p style="margin:0 0 8px;font:bold 12px/1.3 ${SANS};color:${C.ink};text-transform:uppercase;letter-spacing:1.5px;">${esc(b.title)}</p>
${b.name ? `<p style="margin:0;font:bold 16px/1.4 ${SANS};color:${C.ink};">${esc(b.name)}</p>` : ""}
${lines.map((x) => `<p style="margin:5px 0 0;font:15px/1.4 ${SANS};color:${C.soft};">${x}</p>`).join("")}</td></tr></table>`;
}

const buttonHtml = (b: NonNullable<MailCard["button"]>) =>
  `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:22px 0;"><tr><td style="border-radius:8px;background:${C.go};">
<a href="${esc(b.url)}" style="display:inline-block;padding:14px 26px;font:bold 17px/1.2 ${SANS};color:#FFFFFF;text-decoration:none;border-radius:8px;">${esc(b.label)}</a></td></tr></table>`;

// „Ако имате въпрос, отговорете на този имейл.“ in the nine languages of the letters: with the contact address shown below
// („Имате въпроси? Пишете ни на …“) it would be said twice, so the card leaves that one line out.
const REPLY_RE = /отговорете|odpoveda|odpovedz|odpovědět|odpovězte|odgovorite|válaszolj|odpowied|răspundeți|απαντήστε/i;
const replyLine = (b: Block) => b.kind === "p" && b.lines.length === 1 && b.lines[0].length <= 110 && REPLY_RE.test(b.lines[0]);

/**
 * The whole letter as HTML. `text` is the same text that goes as plain text: the „• …“ lines give way to the order box
 * (with the person's box and the money strip after it), the line with the button's link becomes the button.
 */
export function cardHtml(text: string, card: MailCard, opt: { footer?: string; contact?: string; pixel?: string } = {}): string {
  const l = cardLabels(card.lang);
  const bl = blocks(text, card).filter((b) => !(opt.contact && replyLine(b)));
  const first = bl[0];
  const own = !card.title && first && first.kind === "p" && first.lines.length === 1 && first.lines[0].length <= 70 ? first.lines[0] : "";
  const heading = card.title || own || card.titleIfNone || "";
  const body = own ? bl.slice(1) : bl;
  // „24,90 €“ stays on one line.
  const strip = card.order?.pay ? `<p style="margin:20px 0;padding:14px 16px;${GREY_BOX}font:16px/1.4 ${SANS};color:${C.ink};">💳 <strong>${esc(card.order.pay).replace(/(\d)\s(€|[A-Z]{3}\b)/g, "$1&nbsp;$2")}</strong></p>` : "";
  const box = (card.order ? orderBox(card.order, l) : "") + (card.box ? personBox(card.box) : "") + strip;
  let boxPlaced = !box;
  const parts: string[] = [];
  for (const b of body) {
    if (b.kind === "button") {
      if (card.button) parts.push(buttonHtml(card.button));
    } else if (b.kind === "list") {
      if (!boxPlaced && card.order) {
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
    // The letter has no product lines: the boxes go before the button (or at the end).
    const at = parts.findIndex((p) => p.includes(`href="${esc(card.button?.url || "\u0000")}"`));
    parts.splice(at < 0 ? parts.length : at, 0, box);
  }
  const lead = body.find((b) => b.kind === "p") as { kind: "p"; lines: string[] } | undefined;
  const preview = (lead ? lead.lines.join(" ") : heading).slice(0, 110);
  const contact = opt.contact ? `<p style="margin:0;font:14px/1.5 ${SANS};color:${C.soft};">${esc(l.questions)} <a href="mailto:${esc(opt.contact)}" style="color:${C.go};">${esc(opt.contact)}</a></p>` : "";
  // „Не искате такива писма? Отпишете се: https://…“ → the words are the link, the long address is not shown.
  const fm = /^(.*?)[:：]?\s*(https?:\/\/\S+)\s*$/s.exec(opt.footer || "");
  const footInner = fm && fm[1].trim() ? `<a href="${esc(fm[2])}" style="color:${C.soft};">${esc(fm[1].trim())}</a>` : linked(opt.footer || "").replace(new RegExp(`color:${C.go};`, "g"), `color:${C.soft};`);
  const foot = opt.footer ? `<p style="margin:${contact ? 8 : 0}px 0 0;font:12px/1.5 ${SANS};color:${C.soft};">${footInner}</p>` : "";
  const pixel = opt.pixel && /^https?:\/\/[A-Za-z0-9.:\/_-]+$/.test(opt.pixel) ? `<img src="${opt.pixel}" width="1" height="1" alt="" style="border:0;width:1px;height:1px">` : "";
  return `<!DOCTYPE html><html lang="${esc(card.lang || "bg")}"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"><meta name="color-scheme" content="light only"><title>${esc(card.brand)}</title></head>
<body style="margin:0;padding:0;background:${C.mist};">
<div style="display:none;max-height:0;overflow:hidden;font-size:1px;line-height:1px;color:${C.mist};">${esc(preview)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${C.mist};"><tr><td align="center" style="padding:24px 12px;">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="width:100%;max-width:600px;background:${C.paper};border-radius:12px;overflow:hidden;border:1px solid ${C.line};">
<tr><td align="center" style="background:${C.band};padding:22px 28px;font:bold 21px/1.2 ${SANS};color:#FFFFFF;">${esc(card.brand)}</td></tr>
<tr><td style="padding:28px 24px 14px;">
${heading ? `<h1 style="margin:0 0 ${card.sub ? 6 : 16}px;font:bold 25px/1.25 ${SANS};color:${C.ink};">${esc(heading)}</h1>` : ""}${card.sub ? `<p style="margin:0 0 20px;font:16px/1.4 ${SANS};color:${C.soft};">${esc(card.sub)}</p>` : ""}
${parts.join("\n")}
</td></tr>
${contact || foot ? `<tr><td align="center" style="padding:18px 28px 20px;border-top:1px solid ${C.line};background:${C.mist};">${contact}${foot}</td></tr>` : ""}
</table></td></tr></table>${pixel}
</body></html>`;
}
