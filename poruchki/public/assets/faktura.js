// Фактури: прозорецът „Фактура“ / „Проформа“ (от поръчка или нова; фактура и от платена проформа),
// изпращане по имейл, кредитно известие, анулиране на проформа и карето „Фактури“ в страницата на поръчката.
import { api, esc, eur } from "./app.js";

export const invNo = (n) => String(n).padStart(10, "0");
export const bgDate = (d) => (/^\d{4}-\d{2}-\d{2}/.test(d || "") ? `${d.slice(8, 10)}.${d.slice(5, 7)}.${d.slice(0, 4)}` : d || "");
const r2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;
const numIn = (v) => Number(String(v ?? "").replace(/\s/g, "").replace(",", "."));
const pdfUrl = (id, dl) => `/api/invoices/${id}/pdf${dl ? "?dl=1" : ""}`;
const KIND = { invoice: "Фактура", credit: "Кредитно известие", proforma: "Проформа" };
const today = () => new Date().toLocaleDateString("en-CA", { timeZone: "Europe/Sofia" });

function dialog() {
  let d = document.getElementById("invDialog");
  if (!d) {
    d = document.createElement("dialog");
    d.id = "invDialog";
    d.className = "modal invmodal";
    document.body.append(d);
  }
  return d;
}

function errorView(d, msg) {
  d.innerHTML = `<div class="mb"><p class="err">${esc(msg)}</p></div><div class="mf"><button class="btn" data-close>Затвори</button></div>`;
  d.querySelector("[data-close]").onclick = () => d.close();
}

/** Same sums as the server: per rate, base = with VAT / (1 + rate), VAT = the rest. */
function totals(lines) {
  const by = new Map();
  for (const l of lines) by.set(l.rate, r2((by.get(l.rate) || 0) + (numIn(l.gross) || 0)));
  const rates = [...by.entries()].sort((a, b) => b[0] - a[0]).map(([rate, gross]) => {
    const base = r2(gross / (1 + rate / 100));
    return { rate, gross, base, vat: r2(gross - base) };
  });
  return { rates, net: r2(rates.reduce((a, r) => a + r.base, 0)), vat: r2(rates.reduce((a, r) => a + r.vat, 0)), total: r2(rates.reduce((a, r) => a + r.gross, 0)) };
}

/**
 * „Фактура“ / „Проформа“: from an order (its customer, products, delivery and discount, VAT by the rates in
 * Счетоводство) or a new one without an order (orderId = null). `opts.kind = "proforma"` opens it as a proforma;
 * `opts.proformaId` – the invoice for a paid proforma (its customer and lines). Resolves to the issued document, or null.
 */
export async function openInvoice(orderId = null, opts = {}) {
  const d = dialog();
  d.innerHTML = `<div class="mb"><div class="empty">Зареждам…</div></div>`;
  if (!d.open) d.showModal();
  const draftUrl = (pfId) => `/api/invoices/draft${pfId ? `?proforma=${pfId}` : orderId ? `?order=${orderId}` : ""}`;
  let data;
  try {
    data = await api(draftUrl(opts.proformaId));
  } catch (e) {
    errorView(d, e.message);
    return null;
  }
  if (data.settings.missing.length) {
    d.innerHTML = `<div class="mh"><h2>Фактура</h2><button class="iconbtn" data-close aria-label="Затвори">✕</button></div>
      <div class="mb"><p>Първо попълни данните на фирмата за фактурите: <b>${esc(data.settings.missing.join(", "))}</b>.</p>
        <p><a class="btn primary" href="/fakturi/#nastroiki">Към настройките на фактурите</a></p></div>`;
    d.querySelector("[data-close]").onclick = () => d.close();
    return null;
  }
  let kind = data.proforma ? "invoice" : opts.kind === "proforma" ? "proforma" : "invoice";
  let o, buyer, lines, meta;
  const take = () => {
    o = data.order;
    buyer = { ...data.buyer };
    lines = data.lines.map((l) => ({ ...l }));
    // sme – a sale to another EU state under the small-enterprise scheme (EX number): every line 0%, the number on the document
    meta = { issueDate: data.issueDate, taxDate: data.taxDate, dueDate: data.dueDate, payment: data.payment, note: data.note || "", vatNote: data.vatNote || "", sme: Boolean(data.sme?.on) };
    if (kind === "proforma" && /наложен/i.test(meta.payment)) meta.payment = "По банков път";
  };
  take();
  const rateOpts = [20, 9, 0];

  return new Promise((resolve) => {
    let result = null;
    d.onclose = () => resolve(result);
    const isPf = () => kind === "proforma";
    const nextNo = () => invNo(isPf() ? data.settings.proformaNext : data.settings.next);
    const word = () => (isPf() ? "проформа" : "фактура");

    const field = (k, label, extra = "") => `<label>${label}<input type="text" data-b="${k}" value="${esc(buyer[k] || "")}" ${extra}></label>`;
    function render() {
      const company = buyer.type === "company";
      const pf = data.proforma;
      const lastWarn = isPf()
        ? "Проформата не е данъчен документ и има своя номерация – номерата на фактурите не се пипат. Когато клиентът плати, натисни „→ Фактура“ при нея."
        : `${data.settings.lastDate ? `Последната фактура е от ${bgDate(data.settings.lastDate)}. ` : ""}Издадена фактура не се трие – грешка се поправя с кредитно известие.`;
      const title = pf
        ? `Фактура по проформа № ${esc(pf.no)}`
        : `${isPf() ? "Проформа" : "Фактура"}${o ? ` към поръчка № ${esc(o.order_no)}` : ""}`;
      const warns = [...data.warnings, ...(!isPf() && data.taxWarning ? [data.taxWarning] : [])];
      if (isPf() && !data.settings.seller?.iban && /банков/i.test(meta.payment)) warns.push("Във Фактури → Настройки няма IBAN – проформата е за плащане по банков път и клиентът няма да знае къде да плати.");
      d.innerHTML = `
        <div class="mh"><div><h2>${o || pf ? title : isPf() ? "Нова проформа" : "Нова фактура"}</h2>
          <div class="muted small">${o ? `${esc(o.shop)} · ${eur(o.total, true)} · ` : ""}${pf ? `от ${bgDate(pf.issue_date)} · ${eur(pf.total, true)} · ` : ""}ще бъде <b>№ ${nextNo()}</b>${meta.sme ? " · режим за малки предприятия в ЕС (без ДДС)" : data.registered ? "" : " · без ДДС (преди регистрацията)"}</div></div>
          <button class="iconbtn" data-close aria-label="Затвори">✕</button></div>
        <div class="mb">
          ${pf ? "" : `<div class="seg" id="kType" role="tablist" aria-label="Вид документ"><button type="button" data-k="invoice" class="${isPf() ? "" : "on"}">🧾 Фактура</button><button type="button" data-k="proforma" class="${isPf() ? "on" : ""}">Проформа</button></div>`}
          ${warns.map((w) => `<div class="note warnnote">⚠ ${esc(w)}</div>`).join("")}
          ${!isPf() && data.openProformas?.length ? data.openProformas.map((x) => `<div class="note">Има неплатена проформа № ${esc(x.no)} от ${bgDate(x.issue_date)} за ${eur(x.total, true)}. Ако клиентът я е платил, <button type="button" class="btn sm" data-frompf="${x.id}">издай фактурата по нея</button></div>`).join("") : ""}
          ${
            data.sme?.no
              ? `<div class="note"><label class="chk"><input type="checkbox" id="smeOn" ${meta.sme ? "checked" : ""}> Продажба в друга държава от ЕС по режима за малки предприятия – без ДДС, с № <b>${esc(data.sme.no)}</b></label>${
                  data.sme.on && meta.sme && data.sme.country ? `<div class="muted small">Включено само: поръчката е за ${esc(data.sme.country)}${data.sme.from ? `, режимът е от ${bgDate(data.sme.from)}` : ""}.</div>` : ""
                }</div>`
              : ""
          }
          ${data.existing.length ? `<div class="small">Издадени: ${data.existing.map((x) => `<a href="${pdfUrl(x.id)}" target="_blank" rel="noopener">${KIND[x.kind]} № ${x.no}</a>${x.voided_at ? " (анулирана)" : ""}`).join(", ")}</div>` : ""}
          <fieldset><legend>Получател</legend>
            <div class="row spread" style="margin-bottom:8px">
              <div class="seg" id="bType"><button type="button" data-t="person" class="${company ? "" : "on"}">Физическо лице</button><button type="button" data-t="company" class="${company ? "on" : ""}">Фирма</button></div>
              ${data.buyers?.length ? `<input type="search" id="bPick" list="invBuyers" placeholder="Клиент от стара фактура…" style="max-width:240px"><datalist id="invBuyers">${data.buyers.map((x, i) => `<option value="${esc(x.name)}${x.eik ? ` · ${esc(x.eik)}` : ""}" data-i="${i}"></option>`).join("")}</datalist>` : ""}
            </div>
            ${data.buyerFrom === "previous" ? `<p class="muted small" style="margin:0 0 6px">Данните са от последната фактура на този клиент – провери ги.</p>` : data.buyerFrom === "form" ? `<p class="muted small" style="margin:0 0 6px">Данните за фирмата са от формата за поръчка.</p>` : data.buyerFrom === "proforma" ? `<p class="muted small" style="margin:0 0 6px">Клиентът и редовете са от проформата.</p>` : ""}
            <div class="grid2">
              ${field("name", company ? "Фирма *" : "Име *")}
              ${field("eik", company ? "ЕИК *" : "ЕГН (по желание)", 'inputmode="numeric"')}
              ${company ? field("vatNo", "ДДС № (ако е регистрирана)", 'placeholder="BG…"') : ""}
              ${company ? field("mol", "МОЛ") : ""}
              ${field("address", company ? "Адрес по регистрация *" : "Адрес")}
              <label>Имейл (за изпращане)<input type="email" data-b="email" value="${esc(buyer.email || "")}"></label>
            </div>
          </fieldset>
          <fieldset><legend>Редове <span class="muted small">(сумите са с ДДС – както в магазина)</span></legend>
            <div class="scroll"><table class="tbl invlines"><thead><tr><th>Описание</th><th>Мярка</th><th class="r">Кол.</th><th class="r">Сума с ДДС</th>${data.registered ? `<th class="r">ДДС</th>` : ""}<th></th></tr></thead>
            <tbody>${lines
              .map(
                (l, i) => `<tr data-i="${i}">
                  <td><input type="text" data-l="name" value="${esc(l.name)}" style="min-width:220px;width:100%"></td>
                  <td><input type="text" data-l="unit" value="${esc(l.unit || "бр.")}" style="width:56px"></td>
                  <td class="r"><input type="text" inputmode="decimal" data-l="qty" value="${esc(String(l.qty).replace(".", ","))}" style="width:56px;text-align:right"></td>
                  <td class="r"><input type="text" inputmode="decimal" data-l="gross" value="${esc(Number(l.gross).toFixed(2).replace(".", ","))}" style="width:90px;text-align:right"></td>
                  ${data.registered ? `<td class="r"><select data-l="rate" ${meta.sme ? 'disabled title="По режима за малки предприятия – без ДДС"' : ""}>${[...new Set([...rateOpts, l.rate])].map((r) => `<option value="${r}" ${r === l.rate ? "selected" : ""}>${r}%</option>`).join("")}</select></td>` : ""}
                  <td><button type="button" class="iconbtn" data-del="${i}" title="Махни реда" aria-label="Махни реда">✕</button></td></tr>`,
              )
              .join("")}</tbody></table></div>
            <div class="row spread"><button type="button" class="btn sm" id="addLine">+ Ред</button><div class="small" id="invSums"></div></div>
          </fieldset>
          <div class="grid2">
            <label>Дата на издаване<input type="date" id="issueDate" value="${esc(meta.issueDate)}"></label>
            ${
              isPf()
                ? `<label>Платима до<input type="date" id="dueDate" value="${esc(meta.dueDate)}"></label>`
                : `<label>Дата на данъчното събитие${pf ? ` <span class="muted small">(денят на плащането)</span>` : ""}<input type="date" id="taxDate" value="${esc(meta.taxDate)}"></label>`
            }
            <label>Начин на плащане<input type="text" id="payment" list="invPays" value="${esc(meta.payment)}"><datalist id="invPays">${data.payments.map((p) => `<option value="${esc(p)}"></option>`).join("")}</datalist></label>
            <label id="vatNoteWrap" hidden>Основание за 0% ДДС<input type="text" id="vatNote" value="${esc(meta.vatNote)}" placeholder="напр. чл. 21, ал. 2 ЗДДС"></label>
          </div>
          <label>Бележка в${isPf() ? " проформата" : "ъв фактурата"} (по желание)<input type="text" id="note" value="${esc(meta.note)}" maxlength="500"></label>
          <p class="muted small" style="margin:0">${esc(lastWarn)}</p>
          <div class="err small" id="invErr"></div>
        </div>
        <div class="mf"><button class="btn" data-close>Откажи</button><button class="btn primary" id="invIssue">Издай ${word()} № ${nextNo()}</button></div>`;
      bind();
      sums();
    }

    function sums() {
      const t = totals(lines);
      const zero = data.registered && t.rates.some((r) => r.rate === 0 && Math.abs(r.gross) >= 0.01);
      d.querySelector("#vatNoteWrap").hidden = !(zero || meta.sme);
      const diff = o ? r2(t.total - o.total) : 0;
      d.querySelector("#invSums").innerHTML = `${
        data.registered ? t.rates.map((r) => `Основа ${r.rate}%: <b>${eur(r.base, true)}</b> · ДДС: <b>${eur(r.vat, true)}</b>`).join("<br>") + "<br>" : ""
      }За плащане: <b>${eur(t.total, true)}</b>${o && Math.abs(diff) >= 0.01 ? ` <span class="badc">(поръчката е ${eur(o.total, true)})</span>` : ""}`;
    }

    function bind() {
      d.querySelectorAll("[data-close]").forEach((b) => (b.onclick = () => d.close()));
      d.querySelectorAll("#kType button").forEach(
        (b) =>
          (b.onclick = () => {
            if (b.dataset.k === kind) return;
            kind = b.dataset.k;
            // A proforma is paid by bank transfer; back to an invoice – the payment from the order.
            if (isPf() && /наложен/i.test(meta.payment)) meta.payment = "По банков път";
            else if (!isPf()) meta.payment = data.payment;
            render();
          }),
      );
      d.querySelectorAll("[data-frompf]").forEach(
        (b) =>
          (b.onclick = async () => {
            b.disabled = true;
            try {
              data = await api(draftUrl(Number(b.dataset.frompf)));
              kind = "invoice";
              take();
              render();
            } catch (e) {
              d.querySelector("#invErr").textContent = e.message;
              b.disabled = false;
            }
          }),
      );
      d.querySelectorAll("#bType button").forEach(
        (b) =>
          (b.onclick = () => {
            buyer.type = b.dataset.t;
            render();
          }),
      );
      d.querySelectorAll("[data-b]").forEach((inp) => (inp.oninput = () => (buyer[inp.dataset.b] = inp.value)));
      const smeBox = d.querySelector("#smeOn");
      if (smeBox)
        smeBox.onchange = () => {
          meta.sme = smeBox.checked;
          if (meta.sme) {
            for (const l of lines) {
              l.usual = l.usual ?? l.rate;
              l.rate = 0;
            }
            if (!meta.vatNote) meta.vatNote = data.sme.note;
          } else {
            for (const l of lines) l.rate = data.registered ? (l.usual ?? 20) : 0;
            if (meta.vatNote === data.sme.note) meta.vatNote = "";
          }
          render();
        };
      const pick = d.querySelector("#bPick");
      if (pick)
        pick.onchange = () => {
          const v = pick.value;
          const i = [...d.querySelectorAll("#invBuyers option")].findIndex((op) => op.value === v);
          if (i < 0) return;
          Object.assign(buyer, data.buyers[i], { email: data.buyers[i].email || buyer.email });
          render();
        };
      d.querySelectorAll(".invlines tbody tr").forEach((tr) => {
        const l = lines[Number(tr.dataset.i)];
        tr.querySelectorAll("[data-l]").forEach((inp) => {
          inp.oninput = inp.onchange = () => {
            const k = inp.dataset.l;
            l[k] = k === "rate" ? Number(inp.value) : k === "qty" || k === "gross" ? inp.value : inp.value;
            sums();
          };
        });
      });
      d.querySelectorAll("[data-del]").forEach(
        (b) =>
          (b.onclick = () => {
            if (lines.length === 1) return;
            lines.splice(Number(b.dataset.del), 1);
            render();
          }),
      );
      d.querySelector("#addLine").onclick = () => {
        lines.push({ name: "", qty: 1, unit: "бр.", gross: 0, rate: data.registered && !meta.sme ? lines[0]?.rate ?? 20 : 0, usual: lines[0]?.usual });
        render();
        d.querySelector(`.invlines tbody tr:last-child [data-l="name"]`)?.focus();
      };
      for (const k of ["issueDate", "taxDate", "dueDate", "payment", "note", "vatNote"]) {
        const inp = d.querySelector(`#${k}`);
        if (inp) inp.oninput = inp.onchange = () => (meta[k] = inp.value);
      }
      d.querySelector("#invIssue").onclick = issue;
    }

    async function issue() {
      const btn = d.querySelector("#invIssue");
      const err = d.querySelector("#invErr");
      err.textContent = "";
      const t = totals(lines);
      const who = buyer.name || "клиента";
      const ask = isPf()
        ? `Да издам ли проформа № ${nextNo()} на ${who} за ${eur(t.total, true)}${meta.dueDate ? `, платима до ${bgDate(meta.dueDate)}` : ""}?`
        : `Да издам ли фактура № ${nextNo()} на ${who} за ${eur(t.total, true)}?\nИздадената фактура не може да се трие.`;
      if (!confirm(ask)) return;
      btn.disabled = true;
      btn.textContent = "Издавам…";
      const body = {
        orderId: o ? o.id : null,
        buyer,
        lines: lines.map((l) => ({ name: l.name, unit: l.unit, qty: numIn(l.qty), gross: numIn(l.gross), rate: l.rate })),
        issueDate: meta.issueDate,
        payment: meta.payment,
        note: meta.note,
        vatNote: meta.vatNote,
        sme: meta.sme,
      };
      if (isPf()) body.dueDate = meta.dueDate;
      else {
        body.taxDate = meta.taxDate;
        if (data.proforma) body.proformaId = data.proforma.id;
      }
      try {
        const inv = await api(isPf() ? "/api/invoices/proforma" : "/api/invoices", { method: "POST", body });
        result = inv;
        done(d, inv);
      } catch (e) {
        err.textContent = e.message;
        btn.disabled = false;
        btn.textContent = `Издай ${word()} № ${nextNo()}`;
      }
    }

    render();
  });
}

/** After issuing: open the PDF or send it at once. */
function done(d, inv) {
  const pf = inv.kind === "proforma";
  d.innerHTML = `<div class="mh"><div><h2>✓ ${KIND[inv.kind]} № ${inv.no} е издаден${inv.kind === "credit" ? "о" : "а"}</h2>
      <div class="muted small">${esc(inv.buyer.name)} · ${eur(inv.total, true)} · ${bgDate(inv.issue_date)}${pf && inv.due_date ? ` · платима до ${bgDate(inv.due_date)}` : ""}</div></div>
      <button class="iconbtn" data-close aria-label="Затвори">✕</button></div>
    <div class="mb"><p style="margin:0">${
      pf
        ? "Изпрати я на клиента по имейл – в писмото са IBAN-ът, BIC и основанието за плащане (PDF-ът е прикачен). Когато плати, издай фактурата с „→ Фактура“ при проформата."
        : "Можеш да я отвориш като PDF или да я изпратиш на клиента по имейл (PDF-ът е прикачен)."
    }</p></div>
    <div class="mf"><a class="btn" href="${pdfUrl(inv.id)}" target="_blank" rel="noopener">Отвори PDF</a><a class="btn" href="${pdfUrl(inv.id, true)}">Свали</a>
      <button class="btn primary" id="invSendNow">✉ Изпрати на имейл</button><button class="btn" data-close>Затвори</button></div>`;
  d.querySelectorAll("[data-close]").forEach((b) => (b.onclick = () => d.close()));
  d.querySelector("#invSendNow").onclick = () => sendView(d, inv.id);
}

/** „Изпрати“: to whom, the subject and the text (filled from the settings); the PDF goes as an attachment. */
async function sendView(d, id, onSent) {
  d.innerHTML = `<div class="mb"><div class="empty">Зареждам…</div></div>`;
  if (!d.open) d.showModal();
  let m;
  try {
    m = await api(`/api/invoices/${id}/email`);
  } catch (e) {
    errorView(d, e.message);
    return;
  }
  d.innerHTML = `<div class="mh"><h2>Изпрати по имейл</h2><button class="iconbtn" data-close aria-label="Затвори">✕</button></div>
    <div class="mb">
      <label>До (имейл)<input type="email" id="sTo" value="${esc(m.to)}" placeholder="klient@primer.bg"></label>
      <label>Тема<input type="text" id="sSubj" value="${esc(m.subject)}"></label>
      <label>Текст<textarea id="sText" rows="7" style="width:100%;font:inherit;border:1px solid var(--line);border-radius:10px;padding:8px 10px;background:var(--surface)">${esc(m.text)}</textarea></label>
      <label class="chk"><input type="checkbox" id="sMe"> Копие до мен</label>
      <p class="muted small" style="margin:0">Документът отива като прикачен PDF. Писмото тръгва през Brevo (същият подател като напомнянията).</p>
      <div class="err small" id="sErr"></div>
    </div>
    <div class="mf"><button class="btn" data-close>Откажи</button><button class="btn primary" id="sGo">Изпрати</button></div>`;
  d.querySelectorAll("[data-close]").forEach((b) => (b.onclick = () => d.close()));
  d.querySelector("#sGo").onclick = async () => {
    const b = d.querySelector("#sGo");
    b.disabled = true;
    b.textContent = "Изпращам…";
    try {
      const inv = await api(`/api/invoices/${id}/send`, {
        method: "POST",
        body: { to: d.querySelector("#sTo").value, subject: d.querySelector("#sSubj").value, text: d.querySelector("#sText").value, copyMe: d.querySelector("#sMe").checked },
      });
      d.innerHTML = `<div class="mh"><h2>✓ Изпратено</h2><button class="iconbtn" data-close aria-label="Затвори">✕</button></div>
        <div class="mb"><p style="margin:0">${KIND[inv.kind]} № ${inv.no} е изпратена на <b>${esc(inv.emailed_to)}</b>.</p></div>
        <div class="mf"><button class="btn primary" data-close>Добре</button></div>`;
      d.querySelectorAll("[data-close]").forEach((x) => (x.onclick = () => d.close()));
      onSent?.(inv);
    } catch (e) {
      d.querySelector("#sErr").textContent = e.message;
      b.disabled = false;
      b.textContent = "Изпрати";
    }
  };
}

/** Resolves when the window is closed; true if it was sent. */
export function openSend(id) {
  const d = dialog();
  return new Promise((resolve) => {
    let sent = false;
    d.onclose = () => resolve(sent);
    sendView(d, id, () => (sent = true));
  });
}

/** Кредитно известие for the whole invoice (returned parcel, wrong data). Resolves to it, or null. */
export async function openCredit(inv) {
  const d = dialog();
  return new Promise((resolve) => {
    let result = null;
    d.onclose = () => resolve(result);
    d.innerHTML = `<div class="mh"><div><h2>Кредитно известие</h2><div class="muted small">към фактура № ${invNo(inv.number)} · ${esc(inv.buyer?.name || "")} · ${eur(inv.total, true)}</div></div>
        <button class="iconbtn" data-close aria-label="Затвори">✕</button></div>
      <div class="mb">
        <p style="margin:0">Сторнира цялата фактура (същите редове с минус). Прави се, когато пратката е върната или фактурата е с грешни данни – после може да издадеш нова.</p>
        <label>Основание *<input type="text" id="cReason" list="cReasons" placeholder="Върната пратка"><datalist id="cReasons"><option value="Върната пратка"><option value="Отказана поръчка"><option value="Грешни данни на получателя"><option value="Грешка във фактурата"></datalist></label>
        <label>Дата<input type="date" id="cDate" value="${today()}"></label>
        <div class="err small" id="cErr"></div>
      </div>
      <div class="mf"><button class="btn" data-close>Откажи</button><button class="btn primary" id="cGo">Издай кредитно известие</button></div>`;
    if (!d.open) d.showModal();
    d.querySelectorAll("[data-close]").forEach((b) => (b.onclick = () => d.close()));
    d.querySelector("#cGo").onclick = async () => {
      const b = d.querySelector("#cGo");
      b.disabled = true;
      try {
        result = await api(`/api/invoices/${inv.id}/credit`, { method: "POST", body: { reason: d.querySelector("#cReason").value, issueDate: d.querySelector("#cDate").value } });
        done(d, result);
      } catch (e) {
        d.querySelector("#cErr").textContent = e.message;
        b.disabled = false;
      }
    };
  });
}

/** Annuls a proforma the customer will not pay. Resolves to it, or null. */
export async function openVoid(inv) {
  const d = dialog();
  return new Promise((resolve) => {
    let result = null;
    d.onclose = () => resolve(result);
    d.innerHTML = `<div class="mh"><div><h2>Анулирай проформата</h2><div class="muted small">№ ${invNo(inv.number)} · ${esc(inv.buyer?.name || "")} · ${eur(inv.total, true)}</div></div>
        <button class="iconbtn" data-close aria-label="Затвори">✕</button></div>
      <div class="mb">
        <p style="margin:0">Проформата не е данъчен документ – анулира се без кредитно известие. Остава в списъка като „анулирана“ и от нея не може да се издаде фактура.</p>
        <label>Защо<input type="text" id="vReason" list="vReasons" placeholder="Клиентът не плати"><datalist id="vReasons"><option value="Клиентът не плати"><option value="Клиентът се отказа"><option value="Грешни данни"><option value="Издадена по грешка"></datalist></label>
        <div class="err small" id="vErr"></div>
      </div>
      <div class="mf"><button class="btn" data-close>Откажи</button><button class="btn danger" id="vGo">Анулирай</button></div>`;
    if (!d.open) d.showModal();
    d.querySelectorAll("[data-close]").forEach((b) => (b.onclick = () => d.close()));
    d.querySelector("#vGo").onclick = async () => {
      const b = d.querySelector("#vGo");
      b.disabled = true;
      try {
        result = await api(`/api/invoices/${inv.id}/void`, { method: "POST", body: { reason: d.querySelector("#vReason").value } });
        d.close();
      } catch (e) {
        d.querySelector("#vErr").textContent = e.message;
        b.disabled = false;
      }
    };
  });
}

/** One row of actions for a document (PDF, send; credit note for an invoice; → invoice / annul for a proforma). */
export function invActions(x) {
  const open = x.kind === "proforma" && !x.voided_at && !x.invoice_id;
  return `<a class="btn sm" href="${pdfUrl(x.id)}" target="_blank" rel="noopener">PDF</a>
    ${x.voided_at ? "" : `<button class="btn sm" data-inv-send="${x.id}">${x.emailed_at ? "Изпрати пак" : "✉ Изпрати"}</button>`}
    ${x.kind === "invoice" && !x.credit_id ? `<button class="btn sm" data-inv-credit="${x.id}" title="Кредитно известие (сторно)">Кредитно</button>` : ""}
    ${open ? `<button class="btn sm primary" data-inv-make="${x.id}" title="Клиентът е платил – издай фактура по проформата">→ Фактура</button><button class="btn sm" data-inv-void="${x.id}" title="Клиентът няма да плати">Анулирай</button>` : ""}`;
}

/** The state of a proforma in words (for the lists). */
export function proformaState(x) {
  if (x.voided_at) return `<span class="pill kindc">анулирана</span>`;
  if (x.invoice_id) return `<span class="pill kindok">платена → фактура № ${invNo(x.invoice_number)}</span>`;
  if (x.due_date && x.due_date < today()) return `<span class="pill kindwarn">просрочена от ${bgDate(x.due_date)}</span>`;
  return `<span class="pill">чака плащане${x.due_date ? ` до ${bgDate(x.due_date)}` : ""}</span>`;
}

export function bindActions(root, rows, reload) {
  root.querySelectorAll("[data-inv-send]").forEach((b) => (b.onclick = async () => (await openSend(Number(b.dataset.invSend))) && reload()));
  root.querySelectorAll("[data-inv-credit]").forEach(
    (b) =>
      (b.onclick = async () => {
        const inv = rows.find((x) => x.id === Number(b.dataset.invCredit));
        if (inv && (await openCredit(inv))) reload();
      }),
  );
  root.querySelectorAll("[data-inv-make]").forEach((b) => (b.onclick = async () => (await openInvoice(null, { proformaId: Number(b.dataset.invMake) })) && reload()));
  root.querySelectorAll("[data-inv-void]").forEach(
    (b) =>
      (b.onclick = async () => {
        const inv = rows.find((x) => x.id === Number(b.dataset.invVoid));
        if (inv && (await openVoid(inv))) reload();
      }),
  );
}

/** The „Фактури“ card on the order page. */
export async function invoicesCard(el, order, onChange) {
  let rows = [];
  try {
    rows = (await api(`/api/invoices?order=${order.id}`)).invoices;
  } catch {
    rows = [];
  }
  const reload = () => invoicesCard(el, order, onChange);
  el.innerHTML = `<div class="row spread"><h2>Фактури</h2><div class="row"><button class="btn sm" id="pfNew" title="Проформа – за плащане по банков път преди изпращане">Проформа</button><button class="btn sm" id="invNew">🧾 ${rows.some((x) => x.kind === "invoice" && !x.credit_id) ? "Още една фактура" : "Издай фактура"}</button></div></div>
    ${
      rows.length
        ? `<div class="scroll"><table class="tbl invtbl"><tbody>${rows
            .map(
              (x) => `<tr class="${x.voided_at || x.credit_id ? "credited" : ""}"><td><b>${KIND[x.kind]} № ${x.no}</b>${x.ref_number ? `<div class="muted small">към № ${invNo(x.ref_number)}</div>` : ""}${x.credit_number ? `<div class="muted small">сторнирана с № ${invNo(x.credit_number)}</div>` : ""}${x.proforma_number ? `<div class="muted small">по проформа № ${invNo(x.proforma_number)}</div>` : ""}${x.kind === "proforma" ? `<div>${proformaState(x)}</div>` : ""}</td>
              <td>${bgDate(x.issue_date)}</td><td>${esc(x.buyer.name)}</td><td class="r">${eur(x.total, true)}</td>
              <td class="small">${x.emailed_at ? `✓ изпратена на ${esc(x.emailed_to)}` : `<span class="muted">не е изпращана</span>`}</td>
              <td class="r"><div class="row" style="justify-content:flex-end">${invActions(x)}</div></td></tr>`,
            )
            .join("")}</tbody></table></div>`
        : `<p class="muted small" style="margin:0">Няма издадена фактура. Ако клиентът поиска, натисни „Издай фактура“ – данните и сумите се попълват от поръчката. „Проформа“ е за клиент, който плаща по банков път преди изпращането.</p>`
    }`;
  const open = (kind) => async () => {
    if (await openInvoice(order.id, { kind })) {
      reload();
      onChange?.();
    }
  };
  el.querySelector("#invNew").onclick = open("invoice");
  el.querySelector("#pfNew").onclick = open("proforma");
  bindActions(el, rows, () => {
    reload();
    onChange?.();
  });
}
