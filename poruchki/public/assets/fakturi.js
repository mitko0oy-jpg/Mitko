// /fakturi/ – издадените фактури и кредитни известия, и настройките на фирмата за тях.
import { api, esc, eur, num, qs, setQs, shell } from "./app.js";
import { bgDate, bindActions, invActions, invNo, openInvoice } from "./faktura.js";

const $ = (id) => document.getElementById(id);
const me = await shell("fakturi");
const KIND = { invoice: "Фактура", credit: "Кредитно известие" };
const MONTHS = ["януари", "февруари", "март", "април", "май", "юни", "юли", "август", "септември", "октомври", "ноември", "декември"];
const monthName = (m) => `${MONTHS[Number(m.slice(5, 7)) - 1]} ${m.slice(0, 4)}`;

let rows = [];
let timer;

async function loadList() {
  const p = { month: $("month").value, q: $("q").value.trim() };
  setQs({ m: p.month, q: p.q });
  try {
    const d = await api(`/api/invoices?${new URLSearchParams(p)}`);
    rows = d.invoices;
    const cur = $("month").value;
    $("month").innerHTML = `<option value="">Всички месеци</option>${d.months.map((m) => `<option value="${m}" ${m === cur ? "selected" : ""}>${monthName(m)}</option>`).join("")}`;
    $("excel").hidden = !cur;
    $("excel").href = cur ? `/api/invoices/export?month=${cur}` : "#";
    const credits = rows.filter((x) => x.kind === "credit").length;
    $("tiles").innerHTML = `
      <div class="tile"><div class="lbl">Документи</div><div class="big">${num(d.totals.count)}</div><div class="sub">${credits ? `${num(credits)} кредитни известия` : cur ? monthName(cur) : "всички"}</div></div>
      <div class="tile"><div class="lbl">Данъчна основа</div><div class="big">${eur(d.totals.net)}</div><div class="sub">ДДС <b>${eur(d.totals.vat, true)}</b></div></div>
      <div class="tile"><div class="lbl">Общо с ДДС</div><div class="big">${eur(d.totals.total)}</div><div class="sub">${p.q ? "по търсенето" : "кредитните са с минус"}</div></div>`;
    $("list").innerHTML = rows.length
      ? `<table class="tbl invtbl"><thead><tr><th>№</th><th>Дата</th><th>Получател</th><th class="r">Основа</th><th class="r">ДДС</th><th class="r">Общо</th><th>Поръчка</th><th>Имейл</th><th></th></tr></thead><tbody>${rows
          .map(
            (x) => `<tr class="${x.credit_id ? "credited" : ""}">
            <td><b>${x.no}</b>${x.kind === "credit" ? `<div><span class="pill kindc">кредитно към № ${invNo(x.ref_number)}</span></div>` : x.credit_number ? `<div class="muted small">сторно № ${invNo(x.credit_number)}</div>` : ""}</td>
            <td>${bgDate(x.issue_date)}${x.tax_date !== x.issue_date ? `<div class="muted small">д.с. ${bgDate(x.tax_date)}</div>` : ""}</td>
            <td>${esc(x.buyer.name)}${x.buyer.eik ? `<div class="muted small">${x.buyer.type === "company" ? "ЕИК" : "ЕГН"} ${esc(x.buyer.eik)}</div>` : ""}</td>
            <td class="r">${eur(x.net, true)}</td><td class="r">${eur(x.vat, true)}</td><td class="r"><b>${eur(x.total, true)}</b><div class="muted small">${esc(x.payment || "")}</div></td>
            <td>${x.order_id ? `<a href="/poruchka/?id=${x.order_id}">№ ${esc(x.order_no || "")}</a><div class="muted small">${esc(x.shop_label || "")}</div>` : `<span class="muted">–</span>`}</td>
            <td class="small">${x.emailed_at ? `✓ ${esc(x.emailed_to)}` : `<span class="muted">не е изпращана</span>`}</td>
            <td class="r"><div class="row" style="justify-content:flex-end;flex-wrap:nowrap">${invActions(x)}</div></td></tr>`,
          )
          .join("")}</tbody></table>`
      : `<div class="empty">${p.q || cur ? "Няма фактури по това търсене." : "Още няма фактури, издадени от OrderDesk."}</div>`;
    bindActions($("list"), rows, loadList);
  } catch (e) {
    $("list").innerHTML = `<div class="empty err">${esc(e.message)}</div>`;
  }
}

// ---- settings ----
async function loadSettings() {
  const v = $("setView");
  v.innerHTML = `<div class="empty">Зареждам…</div>`;
  let d;
  try {
    d = await api("/api/invoices/settings");
  } catch (e) {
    v.innerHTML = `<p class="err">${esc(e.message)}</p>`;
    return;
  }
  const st = d.settings;
  const s = st.seller;
  const ro = d.canEdit ? "" : "disabled";
  const f = (k, label, val, extra = "") => `<label>${label}<input type="text" data-s="${k}" value="${esc(val || "")}" ${ro} ${extra}></label>`;
  v.innerHTML = `
    <div class="row spread"><h2>Данни на фирмата във фактурите</h2>${d.canEdit ? "" : `<span class="muted small">Само собственикът може да ги сменя.</span>`}</div>
    <div class="grid2">
      ${f("name", "Фирма *", s.name)}
      ${f("eik", "ЕИК *", s.eik, 'inputmode="numeric"')}
      ${f("vatNo", "ДДС №", s.vatNo, 'placeholder="BG…"')}
      ${f("mol", "МОЛ", s.mol)}
      ${f("address", "Адрес (както във фактурите) *", s.address)}
      ${f("phone", "Телефон", s.phone)}
      ${f("email", "Имейл (по желание, печата се във фактурата)", s.email)}
      ${f("iban", "IBAN (за плащане по банков път)", s.iban)}
      ${f("bank", "Банка", s.bank)}
      ${f("bic", "BIC", s.bic)}
      <label>Място на издаване<input type="text" id="sPlace" value="${esc(st.place)}" ${ro}></label>
      <label>Съставил<input type="text" id="sCompiler" value="${esc(st.compiler)}" ${ro}></label>
    </div>
    <p class="muted small" style="margin:0">${st.vatFrom ? `Регистрация по ДДС от ${esc(st.vatFrom)} (от Счетоводство → Настройки): фактурите с данъчно събитие преди това излизат без ДДС и с „не е регистриран по ЗДДС“.` : `В Счетоводство → Настройки няма дата на регистрацията по ДДС – всички фактури са с ДДС.`}</p>
    <h2 style="margin-top:8px">Номерация</h2>
    <div class="row" style="gap:18px;align-items:flex-end;flex-wrap:wrap">
      <div><div class="muted small">Следващата фактура ще бъде</div><div class="nextno">№ ${invNo(st.next)}</div></div>
      <label style="max-width:220px">Продължи от номер<input type="text" id="sNext" inputmode="numeric" placeholder="${st.next}" ${ro}></label>
      <label style="max-width:220px">Дата на последната фактура извън OrderDesk<input type="date" id="sPrev" value="${esc(st.prevDate)}" ${ro}></label>
    </div>
    <p class="muted small" style="margin:0">Една поредица за фактури и кредитни известия, без пропуски. Ако си издавал фактури другаде (Excel, програма), напиши номера след последната и нейната дата – OrderDesk продължава оттам и не допуска фактура с по-ранна дата. ${st.count ? `В OrderDesk има ${num(st.count)} документа – номерът не може да е по-малък от следващия.` : ""}</p>
    <h2 style="margin-top:8px">Имейл до клиента</h2>
    <label>Тема<input type="text" id="sSubj" value="${esc(st.emailSubject)}" ${ro}></label>
    <label>Текст<textarea id="sText" rows="7" ${ro}>${esc(st.emailText)}</textarea></label>
    <p class="muted small" style="margin:0">Може да ползваш {име} {номер} {дата} {сума} {поръчка} {фирма}. PDF-ът на фактурата е прикачен. Имейлът тръгва през Brevo (ключът и подателят са в Незавършени → Напомняния).</p>
    <div class="err small" id="sErr"></div>
    ${d.canEdit ? `<div class="row"><button class="btn primary" id="sSave">Запази</button><span class="small" id="sOk"></span></div>` : ""}`;
  if (!d.canEdit) return;
  $("sSave").onclick = async () => {
    const b = $("sSave");
    $("sErr").textContent = "";
    $("sOk").textContent = "";
    const seller = {};
    v.querySelectorAll("[data-s]").forEach((i) => (seller[i.dataset.s] = i.value));
    const body = { seller, place: $("sPlace").value, compiler: $("sCompiler").value, prevDate: $("sPrev").value, emailSubject: $("sSubj").value, emailText: $("sText").value };
    if ($("sNext").value.trim()) body.nextNumber = $("sNext").value.trim();
    b.disabled = true;
    try {
      await api("/api/invoices/settings", { method: "POST", body });
      await loadSettings();
      $("sOk").textContent = "✓ Запазено";
    } catch (e) {
      $("sErr").textContent = e.message;
      b.disabled = false;
    }
  };
}

function tab(t) {
  const set = t === "nastroiki";
  $("tabs").querySelectorAll("button").forEach((b) => b.classList.toggle("on", b.dataset.tab === t));
  $("listView").hidden = set;
  $("listTools").style.visibility = set ? "hidden" : "";
  $("setView").hidden = !set;
  history.replaceState(null, "", location.pathname + location.search + (set ? "#nastroiki" : ""));
  if (set) loadSettings();
  else loadList();
}

$("tabs").querySelectorAll("button").forEach((b) => (b.onclick = () => tab(b.dataset.tab)));
$("q").value = qs().get("q") || "";
if (qs().get("m")) $("month").innerHTML += `<option value="${esc(qs().get("m"))}" selected>${esc(qs().get("m"))}</option>`;
$("q").oninput = () => {
  clearTimeout(timer);
  timer = setTimeout(loadList, 300);
};
$("month").onchange = loadList;
$("newInv").onclick = async () => {
  if (await openInvoice(null)) loadList();
};

// Data of the company not filled in yet → say so above the list.
api("/api/invoices/settings")
  .then((d) => {
    if (!d.settings.missing.length) return;
    $("setupNote").hidden = false;
    $("setupNote").innerHTML = `Преди първата фактура попълни данните на фирмата (${esc(d.settings.missing.join(", "))}) в <a href="#nastroiki" id="toSet">Настройки</a>.`;
    $("toSet").onclick = (e) => {
      e.preventDefault();
      tab("nastroiki");
    };
  })
  .catch(() => {});
void me;
tab(location.hash === "#nastroiki" ? "nastroiki" : "list");
