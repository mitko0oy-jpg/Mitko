// Рекламен мениджър → таб „Печалба“: колко най-много може да струва една поръчка от реклама, за да носи пари –
// за профила (и дали рекламният мениджър ползва тези цени), рекламите му по печалба, магазините и офертите на
// фирмата, и разходите, които API-тата не дават (по държави). Данните: /api/ads/profit (lib/profit.mts).
import { api, esc, num } from "./app.js";
import { COUNTRY_NAMES as COUNTRY } from "./countries.js";

const $ = (id) => document.getElementById(id);

let E; // from menidzhar.js: st, admin, toast, busy, money, f2, pctTxt, acc, saveGoals
let pv = null;
let loadedFor = "";

export async function viewPechalba(env) {
  E = env;
  const v = $("view");
  if (loadedFor !== E.st.acc || !pv) v.innerHTML = `<div class="loading muted">Смятам печалбата…</div>`;
  try {
    pv = await api(`/api/ads/profit?account=${encodeURIComponent(E.st.acc)}`);
    loadedFor = E.st.acc;
  } catch (e) {
    v.innerHTML = `<div class="card err">${esc(e.message)}</div>`;
    return;
  }
  render();
}

const m = (n) => E.money(n);
const cls = (n) => (n == null ? "" : n >= 0 ? "ok" : "err");

function render() {
  const a = pv.account;
  $("view").innerHTML = `${accountCard(a)}${adsCard(a)}${shopsCard()}${costsCard()}`;
  bind();
}

/** The account: its break-even price, how it is made, and whether the ad manager uses it. */
function accountCard(a) {
  const p = a.profit || {};
  const g = a.goals;
  const goalsNow = a.manual || { targetCpa: g.targetCpa, maxCpa: g.maxCpa };
  if (p.be == null)
    return `<section class="card stack"><h2>${esc(a.name)}</h2><div class="note">Още няма поръчки, вързани с този профил${p.shops?.length ? "" : " – избери магазина му в „Цели и правила“"}. Щом има, тук излиза колко най-много може да струва една поръчка.</div></section>`;
  const incomplete=!!(p.incompleteOrders||p.invalidValues||p.missing?.length);
  const lose = !incomplete && p.be <= 0;
  const keepEur = p.be - p.target;
  const t = {...a.totals};
  if(a.partial||incomplete)t.profit=null;
  return `<section class="card stack am-pf">
    <div class="row spread"><h2>Колко може да струва една поръчка – ${esc(a.name)}</h2><span class="muted small">поръчките от последните ${num(pv.days)} дни · ${esc((p.shops || []).join(", "))}</span></div>
    ${a.goalReason && !p.wanted?`<div class="note">Целта по печалба не се прилага. ${esc(a.goalReason)}</div>`:""}
    ${a.partial?'<div class="note">Прогнозата е скрита заради непълни или неактуални данни. <a href="#avtopilot">Виж Автопилот</a></div>':""}
    ${lose ? `<div class="note err"><b>Тези поръчки губят пари и без реклама</b> – след ДДС, стоката, куриера и върнатите пратки не остава нищо. Провери цените на офертите и себестойността в Склад.</div>` : ""}
    <div class="tiles am-tiles">
      <div class="tile" style="cursor:default"><div class="lbl">Рентабилна цена на поръчка</div><div class="big ${lose ? "err" : ""}">${incomplete?"—":m(p.be)}</div><div class="sub">среден праг по данни на магазина</div></div>
      <div class="tile" style="cursor:default"><div class="lbl">Целева цена</div><div class="big">${incomplete?"—":m(p.target)}</div><div class="sub">резерв ${E.f2(p.keep)}% ${incomplete?"":"("+m(keepEur)+")"}</div></div>
      <div class="tile" style="cursor:default"><div class="lbl">Взети пратки</div><div class="big">${E.pctTxt(p.takePct)}</div><div class="sub">${p.takeRaw != null ? `от ${num(p.finished)} приключили: ${E.pctTxt(p.takeRaw)}` : "още няма приключили"}${p.few ? " · малко данни, дърпа се към обичайното" : ""}</div></div>
      <div class="tile" style="cursor:default"><div class="lbl">Прогноза след реклама</div><div class="big ${cls(t.profit)}">${m(t.profit)}</div><div class="sub">${esc(dm(a.from))}–${esc(dm(a.to))} · разход ${m(t.spend)} · ${E.f2(t.conv)} поръчки по модел · ${m(t.cpa)}</div></div>
    </div>
    ${incomplete?"":`<div class="am-pf-math small">
      <div><b>От взета поръчка:</b> средна поръчка ${m(p.gross)}${p.net !== p.gross ? ` → без ДДС ${m(p.net)}` : " (без ДДС – фирмата не е регистрирана за тези месеци)"} − стока ${m(p.cogs)} − куриер ${m(p.courier)}${p.fulfil ? ` − фулфилмънт ${m(p.fulfil)}` : ""} − други ${m(p.other)} = <b>${m(p.perTaken)}</b></div>
      <div><b>Върната пратка струва:</b> ${m(p.perReturned)} (доставка, пътят обратно${p.fulfil ? ", фулфилмънт" : ""} и другите; стоката се връща в склада)</div>
      <div><b>Рентабилна цена:</b> ${E.pctTxt(p.takePct)} × ${m(p.perTaken)} − ${E.pctTxt(Math.round((100 - p.takePct) * 100) / 100)} × ${m(p.perReturned)} = <b>${m(p.be)}</b>${p.roasBe ? ` · ROAS (взети пари / разход) на нула: ${E.f2(p.roasBe)}` : ""}</div>
    </div>`}
    ${p.missing?.length ? `<div class="note small">Липсва себестойност в склада за: ${p.missing.slice(0, 8).map(esc).join(", ")}${p.missing.length > 8 ? ` и още ${p.missing.length - 8}` : ""}. <a href="/sklad/">Свържи ги в Склад ›</a></div>` : ""}
    ${p.courierGuess > p.orders * 0.3 ? `<div class="note small">За ${num(p.courierGuess)} от ${num(p.orders)} поръчки куриерът още не е дал цена – взета е от „Разходи по държави“ долу или средната. Попълни там цената на пратка за чужбина.</div>` : ""}
    <div class="am-pf-use ${p.on ? "on" : ""}">
      ${
        p.on
          ? `<div><b>✓ Рекламният мениджър ползва тези цени</b> – спира реклама над ${m(g.maxCpa)} на поръчка и скалира до ${m(g.targetCpa)}. Реклама с повече върнати пратки получава по-ниска граница. <span class="muted">(В „Цели“ бяха целева ${m(goalsNow.targetCpa)}, макс. ${m(goalsNow.maxCpa)}.)</span></div>`
          : `<div>${p.wanted ? `<b>Включено, но още не се ползва</b> – ${esc(a.goalReason || "изчакват се данни")}. ` : ""}Сега рекламният мениджър съди по целите от „Цели“: целева <b>${m(goalsNow.targetCpa)}</b>, макс. <b>${m(goalsNow.maxCpa)}</b>${goalsNow.maxCpa > p.be && !lose && !incomplete ? ` – <span class="err">максимумът е над рентабилната цена с ${m(goalsNow.maxCpa - p.be)}: поръчки между ${m(p.be)} и ${m(goalsNow.maxCpa)} губят пари</span>` : ""}.</div>`
      }
      ${
        E.admin
          ? `<div class="row"><label class="am-f am-inline small">Остава за фирмата <span class="am-in"><input type="number" id="pfKeep" min="0" max="80" step="1" value="${E.f2(p.keep).replace(",", ".")}"><span class="muted">%</span></span></label>
              ${p.wanted ? `<button class="btn sm" id="pfSave" type="button">Запази %</button><button class="btn sm" id="pfOff" type="button">Върни целите от „Цели“</button>` : `<button class="btn sm primary" id="pfOn" type="button">Ползвай цените по печалба</button>`}</div>`
          : ""
      }
    </div>
  </section>`;
}

const dm = (d) => (d ? `${d.slice(8)}.${d.slice(5, 7)}` : "");

/** The ads of the account by the money they leave (14 days). */
function adsCard(a) {
  if (!a.ads?.length || a.partial || a.profit?.incompleteOrders || a.profit?.be == null) return "";
  const rows = a.ads
    .map((x) => {
      const f = x.fate;
      return `<tr><td><div class="am-name">${x.thumb ? `<img class="am-thumb" src="${esc(x.thumb)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : ""}<div><span>${esc(x.name)}</span>${x.on ? "" : ` <span class="pill">спряна</span>`}<div class="muted small">${esc(x.adset)}</div></div></div></td>
        <td class="r">${m(x.spend)}</td><td class="r">${x.estimated ? "≈" : ""}${E.f2(x.conv)}</td><td class="r">${m(x.cpa)}</td>
        <td class="r">${f && f.refusal != null ? `${E.pctTxt(f.refusal)} <span class="muted small">(${num(f.taken + f.returned)})</span>` : "–"}</td>
        <td class="r">${m(x.be)}</td><td class="r ${cls(x.profit)}"><b>${m(x.profit)}</b></td>
        <td class="small">${x.verdict && x.verdict.v !== "off" ? `<span class="am-v ${x.verdict.v}">${esc(x.verdict.label)}</span>` : ""}</td></tr>`;
    })
    .join("");
  return `<section class="card stack"><h2>Прогноза по реклами <span class="muted small">${esc(dm(a.from))}–${esc(dm(a.to))}, от най-ниска към най-висока</span></h2>
    <div class="scroll"><table class="tbl am-tbl"><thead><tr><th>Реклама</th><th class="r">Разход</th><th class="r">Поръчки</th><th class="r">Цена/поръчка</th>
      <th class="r" title="върнати и отказани пратки от поръчките ѝ за 30 дни (от колко приключили)">% върнати</th>
      <th class="r" title="рентабилната цена за тази реклама – по нейния % върнати пратки (докато са малко – по профила)">Може до</th>
      <th class="r" title="поръчки × какво оставя една поръчка − разходът">Прогноза</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>
    <p class="muted small" style="margin:0">Прогноза = поръчките × какво оставя една поръчка (с ДДС, стоката, куриера и върнатите пратки) − разходът за рекламата. Реклама с много върнати пратки може да губи, дори поръчката ѝ да е евтина.</p></section>`;
}

/** Every shop of the company and its offers (the most expensive line of the order). */
function shopsCard() {
  if (!pv.shops.length) return "";
  const row = (x, shop) => `<tr class="${shop ? "am-s" : ""}"><td>${shop ? `<b>${esc(x.label)}</b> <span class="muted small">${esc(COUNTRY[x.country] || x.country)}</span>` : `<span style="padding-left:14px;display:inline-block">${esc(x.name)}</span>`}</td>
      <td class="r">${num(x.orders)}${x.canceled ? `<div class="muted small">+${num(x.canceled)} отказ.</div>` : ""}</td>
      <td class="r">${E.pctTxt(x.takePct)}${x.finished ? `<div class="muted small">от ${num(x.finished)}</div>` : ""}</td>
      <td class="r">${m(x.gross)}</td><td class="r">${m(x.cogs)}</td><td class="r">${m(x.courier)}</td>
      ${x.incompleteOrders?`<td colspan="4" class="pd-caution">Провери разходите за ${num(x.incompleteOrders)} поръчки</td>`:`<td class="r">${m(x.perTaken)}</td><td class="r">${m(x.perReturned)}</td>
      <td class="r ${x.be < 0.5 ? "err" : ""}"><b>${m(x.be)}</b></td><td class="r">${m(x.target)}</td>`}</tr>`;
  const body = pv.shops.map((s) => row(s, true) + (s.offers.length > 1 ? s.offers.map((o) => row(o, false)).join("") : "")).join("");
  return `<section class="card stack"><h2>По магазини и оферти <span class="muted small">последните ${num(pv.days)} дни</span></h2>
    <p class="muted small" style="margin:0">Офертата е най-скъпият ред в поръчката. „Рентабилна“ – колко най-много може да струва една поръчка от реклама за тази оферта; „целева“ оставя ${E.f2(pv.keep)}% за фирмата. Ако една оферта има много по-ниска рентабилна цена, рекламата ѝ трябва отделен ад сет или по-висока цена.</p>
    <div class="scroll"><table class="tbl am-pf-tbl"><thead><tr><th>Магазин / оферта</th><th class="r">Поръчки</th><th class="r">% взети</th><th class="r">Ср. поръчка</th><th class="r">Стока</th><th class="r">Куриер</th>
      <th class="r">От взета</th><th class="r">Върната</th><th class="r">Рентабилна</th><th class="r">Целева</th></tr></thead><tbody>${body}</tbody></table></div></section>`;
}

/** What the APIs do not tell: per country. */
function costsCard() {
  const dis = E.admin ? "" : " disabled";
  const val = (v) => (v == null ? "" : String(v));
  const rows = pv.countries
    .map((c) => {
      const k = c.cost || {};
      return `<tr data-c="${esc(c.country)}"><td><b>${esc(COUNTRY[c.country] || c.country)}</b><div class="muted small">${num(c.orders)} поръчки${c.courierKnown ? ` · куриер средно ${m(c.courierAvg)}` : ""}${c.guessed ? ` · <span class="${c.courierKnown ? "" : "err"}">${num(c.guessed)} без цена от куриера</span>` : ""}</div></td>
        <td><input type="number" step="0.01" min="0" data-k="ship" value="${val(k.ship)}" placeholder="${c.courierKnown ? "от куриера" : "въведи"}"${dis}></td>
        <td><input type="number" step="0.01" min="0" data-k="fulfil" value="${val(k.fulfil ?? 0)}"${dis}></td>
        <td><input type="number" step="0.01" min="0" data-k="ret" value="${val(k.ret)}" placeholder="= доставката"${dis}></td>
        <td><input type="number" step="0.01" min="0" data-k="other" value="${val(k.other ?? 0.5)}"${dis}></td></tr>`;
    })
    .join("");
  return `<section class="card stack"><h2>Разходи по държави</h2>
    <p class="muted small" style="margin:0">Куриерите в България дават цената на всяка пратка сами. BigArena и Next Level не я дават – попълни колко ти струва една пратка там. Всичко е в евро, на пратка или поръчка.</p>
    <div class="scroll"><table class="tbl am-pf-cost"><thead><tr><th>Държава</th><th>Доставка на пратка<div class="muted small">ако куриерът не я дава</div></th><th>Фулфилмънт<div class="muted small">на изпратена пратка</div></th>
      <th>Върната пратка<div class="muted small">допълнително – пътят обратно</div></th><th>Други на поръчка<div class="muted small">опаковка, SMS, обаждане</div></th></tr></thead><tbody>${rows}</tbody></table></div>
    ${E.admin ? `<div class="row"><label class="am-f am-inline small">Поръчки от последните <span class="am-in"><input type="number" id="pfDays" min="30" max="180" step="1" value="${pv.days}"><span class="muted">дни</span></span></label><button class="btn primary" id="pfCosts" type="button">Запази разходите</button></div>` : ""}</section>`;
}

function bind() {
  if (!E.admin) return;
  const keep = () => Math.min(80, Math.max(0, Number($("pfKeep")?.value) || 0));
  const save = (patch, msg) => async (e) =>
    E.busy(e.currentTarget, async () => {
      await E.saveGoals(patch);
      E.toast(msg);
      await viewPechalba(E);
    });
  if ($("pfOn")) $("pfOn").onclick = save(() => ({ profitGoals: true, profitKeep: keep() }), "Запазено. Целта се прилага при достатъчно данни.");
  if ($("pfOff")) $("pfOff").onclick = save(() => ({ profitGoals: false, profitKeep: keep() }), "Пак ползва целите от „Цели“.");
  if ($("pfSave")) $("pfSave").onclick = save(() => ({ profitKeep: keep() }), "Запазено.");
  if ($("pfCosts"))
    $("pfCosts").onclick = (e) =>
      E.busy(e.currentTarget, async () => {
        const countries = {};
        document.querySelectorAll("tr[data-c]").forEach((tr) => {
          const c = {};
          tr.querySelectorAll("[data-k]").forEach((i) => (c[i.dataset.k] = i.value === "" ? null : i.value));
          countries[tr.dataset.c] = c;
        });
        await api("/api/ads/profit/settings", { method: "POST", body: { countries, days: $("pfDays").value } });
        E.st.rep = null;
        E.toast("Разходите са запазени – цените са сметнати наново.");
        await viewPechalba(E);
      });
}
