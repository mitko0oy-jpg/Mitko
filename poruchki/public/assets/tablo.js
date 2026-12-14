import { ago, api, eur0, dayLabel, dayLong, esc, eur, num, pct, periods, qs, setQs, shell, STAGE_ORDER, STAGES } from "./app.js";


const $ = (id) => document.getElementById(id);
const P = periods();
const state = {
  region: qs().get("region") || "",
  courier: qs().get("courier") || "",
  shop: qs().get("shop") || "",
  from: qs().get("from") || P.d30.from,
  to: qs().get("to") || P.d30.to,
};
let last = null;
let shopsList = [];

await shell("tablo");

// ---------- small pieces ----------

const eurx = (n) => eur(n, true);
const COUNTRY = { BG: "България", SK: "Словакия", SI: "Словения", HU: "Унгария", RO: "Румъния", GR: "Гърция", CZ: "Чехия", PL: "Полша", HR: "Хърватия", DE: "Германия", AT: "Австрия" };
const countryName = (c) => COUNTRY[c] || c;

/** ↑ 12% / ↓ 30%: the change against the period before. `kind` = "cost" – a neutral colour (more costs are not good or bad by themselves). */
function chg(cur, prev, kind = "") {
  if (!prev) return cur ? `<span class="chg flat" title="Няма поръчки в периода преди – няма с какво да се сравни">ново</span>` : `<span class="chg flat">–</span>`;
  const p = Math.round(((cur - prev) / prev) * 100);
  const cls = kind === "cost" ? "flat" : p > 0 ? "up" : p < 0 ? "down" : "flat";
  return `<span class="chg ${cls}">${p > 0 ? "↑" : p < 0 ? "↓" : "→"} ${p > 0 ? "" : p < 0 ? "−" : ""}${Math.abs(p)}%</span>`;
}

const BASKET = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 9h14l-1.4 9.1a2 2 0 0 1-2 1.7H8.4a2 2 0 0 1-2-1.7L5 9Z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M9 9 11 4M15 9l-2-5M9.5 13v3M14.5 13v3" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>`;
const INFO = (t) => `<span class="info" tabindex="0" title="${esc(t)}" aria-label="${esc(t)}">i</span>`;

const scopeLink = (extra = {}) => {
  // The same choice for the orders list: the market, the shops of the country, the shop, the courier.
  const p = new URLSearchParams();
  const f = last?.filter || {};
  if (state.region === "bg" || state.region === "abroad") p.set("region", state.region);
  if (state.shop) p.set("shop", state.shop);
  else if (f.shops) p.set("shop", f.shops.join(",") || "none");
  if (state.courier) p.set("courier", state.courier);
  for (const [k, v] of Object.entries(extra)) if (v !== "" && v != null) p.set(k, v);
  return `/poruchki/?${p}`;
};

// ---------- controls ----------
const PRESETS = ["today", "yesterday", "week", "lastWeek", "month", "lastMonth", "d30"];
$("preset").innerHTML = PRESETS.map((k) => `<option value="${k}">${P[k].label}</option>`).join("") + `<option value="custom" hidden>Избран период</option>`;
$("preset").onchange = () => {
  const k = $("preset").value;
  if (P[k]) setPeriod(P[k].from, P[k].to);
};
function setPeriod(from, to) {
  state.from = from;
  state.to = to;
  loadPeriod();
}
$("from").onchange = () => $("from").value && setPeriod($("from").value, $("to").value < $("from").value ? $("from").value : $("to").value);
$("to").onchange = () => $("to").value && setPeriod($("from").value > $("to").value ? $("to").value : $("from").value, $("to").value);
$("shop").onchange = () => { state.shop = $("shop").value; loadAll(); };
$("country").onchange = () => { state.region = $("country").value; state.shop = ""; loadAll(); };
$("courier").onchange = () => { state.courier = $("courier").value; loadAll(); };
$("clearScope").onclick = () => { state.shop = state.region = state.courier = ""; loadAll(); };
$("daysToggle").onclick = () => {
  const t = $("daysTable");
  t.hidden = !t.hidden;
  $("chart").hidden = !t.hidden;
  $("daysToggle").textContent = t.hidden ? "Покажи като таблица" : "Покажи като графика";
};
$("refresh").onclick = async () => {
  const b = $("refresh");
  b.disabled = true;
  b.textContent = "Обновявам…";
  try {
    await api("/api/settings/sync", { method: "POST", body: {} });
    await api("/api/settings/track", { method: "POST", body: {} }).catch(() => null);
  } catch (e) {
    alert(e.message);
  }
  b.disabled = false;
  b.textContent = "Обнови сега";
  loadAll();
};

const longDate = new Intl.DateTimeFormat("bg-BG", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
$("title").textContent = `Днес – ${longDate.format(new Date(P.today.from + "T12:00:00Z")).replace(/\s*г\.$/, "")}`;

// ---------- top: today's money and the periods ----------
function topQuery() {
  const {region,shop,courier} = state;
  return new URLSearchParams({region,shop,courier}).toString();
}

let topRun=0,periodRun=0,shownTop="",shownPeriod="";
function sourceText(h){
  const list=rows=>rows.map(r=>r.label+" ("+(r.at?ago(r.at):"без потвърдено обновяване")+")").join(", ");
  return [h?.orders?.length?"Поръчки • "+list(h.orders):"",h?.meta?.length?"Meta • "+list(h.meta):""].filter(Boolean).join(" · ");
}
async function loadTop() {
  const request=++topRun;
  try {
  const s = await api(`/api/stats/summary?${topQuery()}`);
  if(request!==topRun)return;
  shopsList = s.shops || [];
  const issues=sourceText(s.sources);
  $("synced").textContent = issues?"Непълни данни · "+issues:"Обновено "+ago(s.syncedAt);
  $("synced").classList.toggle("err",!!issues);
  renderDay(s);
  renderOrders(s);
  fillShopChoices();
  shownTop=topQuery()+"|"+s.today;
  }catch(e){if(request===topRun)showTopError(e)}
}

const average = p => p.orders ? eurx(p.sum/p.orders) : "—";
function renderDay({periods:{today:t}}) {
  const got = t.happened.got;
  const metric = (label,value,note) => `<div class="od-metric"><span>${label}</span><strong>${value}</strong><small>${note}</small></div>`;
  $("dayCard").innerHTML =
    metric("Стойност на поръчките", eurx(t.sum), `${chg(t.sum,t.prev.sum)} вчера до този час · ${eurx(t.prev.sum)}`) +
    metric("Валидни поръчки", num(t.orders), `${chg(t.orders,t.prev.orders)} вчера · ${num(t.prev.orders)}`) +
    metric("Средна поръчка", average(t), `${num(t.items)} бр. продукти`) +
    metric("Получени пратки", eurx(got.sum), `${num(got.n)} получени днес`);
}

function markPeriod() {
  document.querySelectorAll("#ordersCard button").forEach(b =>
    b.setAttribute("aria-pressed",String(b.dataset.from === state.from && b.dataset.to === state.to)));
}
function renderOrders(s) {
  const rows = [["today","Днес"],["yesterday","Вчера"],["week","Тази седмица"],["month","Този месец"],["lastMonth","Миналия месец"]];
  $("ordersCard").innerHTML = `<table class="od-matrix"><thead><tr>
    <th scope="col">Период</th><th scope="col">Поръчки</th><th scope="col">Стойност</th><th scope="col">Средно</th>
    <th scope="col">Изпратени</th><th scope="col">Получени</th><th scope="col">Върнати</th><th scope="col">Отказани</th>
    </tr></thead><tbody>${rows.map(([key,title]) => {
      const p = s.periods[key], h = p.happened;
      const prev = `${dayLabel(p.prev.from)} – ${dayLabel(p.prev.to)}${p.prev.sameMoment?", до същия час":""} · ${num(p.prev.orders)} поръчки за ${eurx(p.prev.sum)}`;
      return `<tr><th scope="row"><button type="button" data-from="${p.from}" data-to="${p.to}">${title}</button></th>
        <td title="${esc(prev)}"><b>${num(p.orders)}</b> ${chg(p.orders,p.prev.orders)}</td>
        <td title="${esc(prev)}"><b>${eurx(p.sum)}</b> ${chg(p.sum,p.prev.sum)}</td>
        <td>${average(p)}</td><td>${num(h.sent)}</td>
        <td>${num(h.got.n)}<small>${eurx(h.got.sum)}</small></td>
        <td>${num(h.back.n)}<small>${h.back.n ? eurx(h.back.sum) : ""}</small></td>
        <td class="od-excluded">${num(p.canceled)}</td></tr>`;
    }).join("")}</tbody></table>`;
  for (const tr of $("ordersCard").querySelectorAll("tbody tr")) {
    tr.onclick = () => {
      const {from,to} = tr.querySelector("button").dataset;
      setPeriod(from,to);
      $("detail").scrollIntoView({block:"start"});
    };
  }
  markPeriod();
}

function showTopError(e) {
  $("synced").textContent="Обновяването не успя. "+e.message;
  $("synced").classList.add("err");
  if(shownTop!==topQuery()+"|"+periods().today.from){
    $("dayCard").textContent="Няма потвърдени данни за този избор.";
    $("ordersCard").textContent="Обнови отново.";shownTop="";
  }else $("synced").textContent+=" Показани са последните запазени поръчки.";
}

// The choices below: countries and shops come with the summary.
function fillShopChoices() {
  const countries = [...new Set(shopsList.map((x) => x.country).filter(Boolean))].sort((a, b) => (a === "BG" ? -1 : b === "BG" ? 1 : a.localeCompare(b)));
  const abroad = countries.filter((c) => c !== "BG");
  $("country").innerHTML =
    `<option value="">Всички държави</option><option value="bg">България</option>` +
    (abroad.length ? `<option value="abroad">Чужбина (всички)</option>${abroad.length > 0 ? abroad.map((c) => `<option value="${esc(c)}">${esc(countryName(c))}</option>`).join("") : ""}` : "");
  $("country").value = state.region;
  if ($("country").value !== state.region) $("country").value = "";
  const byMarket = shopsList.filter(s => !state.region || s.region === state.region || s.country === state.region).sort((a, b) => (a.region === b.region ? a.label.localeCompare(b.label, "bg") : a.region === "bg" ? -1 : 1));
  $("shop").innerHTML = `<option value="">Всички магазини</option>` + byMarket.map((x) => `<option value="${esc(x.id)}">${esc(x.label)}</option>`).join("");
  $("shop").value = state.shop;
  $("courier").value = state.courier;
}

// ---------- the chosen period ----------
async function loadPeriod() {
  markPeriod();
  const request=++periodRun;
  const key=JSON.stringify([state.from,state.to,state.region,state.courier,state.shop]);
  setQs({ top:"", region: state.region, courier: state.courier, from: state.from, to: state.to, shop: state.shop });
  $("from").value = state.from;
  $("to").value = state.to;
  const k = PRESETS.find((k) => P[k].from === state.from && P[k].to === state.to);
  $("preset").value = k || "custom";
  document.getElementById("app").classList.add("loading");
  try {
    const d = await api(`/api/stats?from=${encodeURIComponent(state.from)}&to=${encodeURIComponent(state.to)}&${topQuery()}`);
    if(request!==periodRun)return;
    shownPeriod=key;
    last = d;
    renderCards(d);
    renderStages(d);
    renderDays(d);
    renderShops(d);
    renderProducts(d);
  } catch (e) {
    if(request!==periodRun)return;
    if(last&&shownPeriod===key){
      renderCards(last);
      $("cards3").insertAdjacentHTML("afterbegin",'<div class="note err">Обновяването не успя. Виждаш запазени данни. Печалбата е предварителна.</div>');
    }else{
      $("cards3").innerHTML = `<div class="err">Няма потвърдени данни за периода. ${esc(e.message)}</div>`;
      last=null;
      for(const id of ["stages","daysTable","chart","shops","products","happened"])if($(id))$(id).replaceChildren();
    }
  } finally {
    if(request===periodRun)document.getElementById("app").classList.remove("loading");
  }
}

function renderCards(d) {
  const st = d.stages;
  const L = d.lines;
  const prevTxt = `${dayLabel(d.prev.from)} – ${dayLabel(d.prev.to)}${d.prev.sameMoment ? ", до същия момент" : ""}`;
  const line = (label, cell, href, cls = "") =>
    cell.n || cell.sum
      ? `<a class="cl ${cls}" href="${href}"><span>${label} <small>${num(cell.n)}</small></span><b>${eurx(cell.sum)}</b></a>`
      : `<div class="cl ${cls} zero"><span>${label}</span><b>${eurx(0)}</b></div>`;
  const idle = d.open || { stale: { n: 0, sum: 0 } };
  const staleLink = scopeLink({ stale: 1 });
  const from = state.from;
  const to = state.to;

  // Стойност на поръчките: the money of the orders made in the period, by where it is now.
  const income = `<div class="tcard inc">
    <div class="lbl">Стойност на поръчките ${INFO(`Сумата на поръчките, направени в периода, разделена според това къде са сега. Стрелката: спрямо ${prevTxt}.`)}</div>
    <div class="hero">${eurx(d.sum)}</div>
    <div class="vs">${chg(d.sum, d.prev.sum)}</div>
    <div class="clines">
      ${line("Получени с наложен платеж", L.taken, scopeLink({ stage: "delivered", from, to }), "good")}
      ${line("На път и в офис", L.transit, scopeLink({ stage: "shipped,at_office", from, to }))}
      ${line("С готова товарителница", L.prepared, scopeLink({ stage: "prepared", from, to }))}
      ${line("Нови, без пратка", L.fresh, scopeLink({ stage: "new", from, to }))}
      ${line("Върнати", L.returned, scopeLink({ stage: "returned", from, to }), "bad")}
      ${line("Предплатени (карта, банка)", L.prepaid, scopeLink({ from, to }))}
      ${L.archived.n ? line("Архивирани", L.archived, scopeLink({ stage: "archived", from, to })) : ""}
    </div>
    ${idle.stale.n ? `<a class="stalelink" href="${staleLink}" title="Нови без товарителница от ${idle.staleDays?.new || 14}+ дни или на път без новини ${idle.staleDays?.shipped || 21}+ дни. Отвори ги и ги архивирай, ако са приключени.">без движение: ${num(idle.stale.n)} за ${eurx(idle.stale.sum)} ›</a>` : ""}
  </div>`;

  // Валидни поръчки
  const aov = d.orders ? d.sum / d.orders : 0;
  const basket = d.orders ? Math.round((d.items / d.orders) * 10) / 10 : 0;
  const orders = `<div class="tcard ord">
    <div class="lbl">Валидни поръчки</div>
    <div class="hero">${num(d.orders)}</div>
    <div class="vs">${chg(d.orders, d.prev.orders)} <span>Средно ${eurx(aov)}</span> <span class="bk" title="Средно бройки в поръчка">${BASKET}${String(basket).replace(".", ",")}</span></div>
    <div class="clines">
      <div class="cl"><span>С наложен платеж</span><b>${num(d.cod.n)}</b></div>
      <div class="cl"><span>Без наложен платеж</span><b>${num(d.cod.no)}</b></div>
      <div class="cl"><span title="Без тези без движение и архивираните">Още не са приключили</span><b>${num(d.openNow.n)}</b></div>
      <div class="cl good"><span title="От пратките, които вече имат изход (взети или върнати)">Взети от приключилите</span><b>${pct(d.takenRate)}</b></div>
      <div class="cl"><span>Върнати${d.refused ? ` <small>отказани на място ${num(d.refused)}</small>` : ""}</span><b>${num(st.returned.n)}</b></div>
      ${line("Извън общия брой · отказани", L.canceled, scopeLink({ stage: "canceled", from, to }), "od-excluded")}
    </div>
  </div>`;

  // Разходи and what is left.
  const c = d.costs;
  const pr = d.profit;
  const costLine = (label, v, note = "") => `<div class="cl"><span>${label}${note ? ` <small>${note}</small>` : ""}</span><b>${eurx(v)}</b></div>`;
  const adsLine =
    c?.ads != null
      ? costLine("Реклама Meta", c.ads, "всички профили")
      : c?.adsScoped
        ? `<div class="cl zero" title="Рекламните профили не са по магазини – разходът е само при „всички“"><span>Реклама Meta</span><b>само за всички</b></div>`
        : "";
  const issues=sourceText(d.sources);
  const costs = !c || !pr ? "" : `<div class="tcard cost">
    ${issues?`<div role="alert" class="note err">Непълни данни · ${esc(issues)}. Печалбата е предварителна.</div>`:""}
    <div class="lbl">Разходи ${INFO(`Куриерите и стоката са за поръчките от периода (стоката – за взетите и тези в процес, по доставната цена от Склад). Рекламата и SMS-ите – за дните на периода. Стрелката: спрямо ${prevTxt}.`)}</div>
    <div class="hero">${eurx(c.total)}</div>
    <div class="vs">${chg(c.total, d.prev.costs, "cost")}</div>
    <div class="clines">
      ${costLine("Куриерски такси", c.courier.sum, c.courier.missing ? `още без цена: ${num(c.courier.missing)}` : c.courier.n ? `${num(c.courier.n)} пратки` : "")}
      ${costLine("Себестойност на стоката", c.cogs.taken + c.cogs.open, c.cogs.missing ? `<a href="/sklad/">${num(c.cogs.missing)} ${c.cogs.missing === 1 ? "продукт" : "продукта"} без цена ›</a>` : "")}
      ${adsLine}
      ${c.sms ? costLine("SMS", c.sms.cost, `${num(c.sms.sent)} бр.`) : ""}
      ${c.calls && c.calls.n ? `<div class="cl aside" title="ElevenLabs кредитите не са в евро и не са в сумата"><span>AI обаждания <small>${num(c.calls.talked)} разговора</small></span><b>${num(c.calls.credits)} кредита</b></div>` : ""}
    </div>
    <div class="profit ${pr.all < 0 ? "neg" : ""}">
      <div class="cl"><span>${issues?"Предварителна печалба":"Прогнозна печалба"} ${INFO("Взетите + тези, които още са в процес (без тези без движение), минус разходите горе. Ако всичко в процес бъде взето.")}</span><b>${eurx(pr.all)}</b></div>
      <div class="cl sub"><span>при ${pr.rate}% взети${pr.rateGuess ? " (обичайно)" : ""}</span><b>≈ ${eurx(pr.likely)}</b></div>
    </div>
  </div>`;

  $("cards3").classList.toggle("two",!costs);
  $("cards3").innerHTML = income + orders + costs;

  // In the period itself: what happened (whenever the orders were made).
  const h = d.happened;
  $("happened").hidden = !h;
  if (h)
    $("happened").innerHTML = `<span title="Горе са поръчките, направени в периода. Тук е какво се случи в самия период, без значение кога е поръчано."><b>В периода:</b></span>
      <span class="got">получени <b>${num(h.got.n)}</b> пратки за <b>${eurx(h.got.sum)}</b></span>
      <span>изпратени <b>${num(h.sent)}</b></span>
      <span class="back">върнати <b>${num(h.back.n)}</b> за ${eurx(h.back.sum)}</span>`;
}

function renderStages(d) {
  // Abandoned carts are not orders: not on the dashboard.
  const ORDER = STAGE_ORDER.filter((k) => d.stages[k] && !["canceled","abandoned","duplicate"].includes(k));
  const max = Math.max(1, ...ORDER.map((k) => d.stages[k].n));
  $("stages").innerHTML = ORDER.filter((k) => k !== "archived" || d.stages[k].n)
    .map((k) => {
      const c = d.stages[k];
      const share = d.orders ? Math.round((c.n / d.orders) * 100) : 0;
      return `<a class="stage" href="${scopeLink({ stage: k, from: state.from, to: state.to })}">
        <span class="name">${STAGES[k].label}<small>${STAGES[k].hint}</small></span>
        <span class="track" aria-hidden="true"><span class="fill" style="width:${c.n ? Math.max(1, (c.n / max) * 100) : 0}%"></span></span>
        <span class="n" title="${share}% от поръчките">${num(c.n)}</span>
        <span class="s">${eur(c.sum)}</span>
      </a>`;
    })
    .join("");
}

// ---------- chart: one series, sum of orders per day ----------
function niceMax(v) {
  if (v <= 0) return 10;
  const p = 10 ** Math.floor(Math.log10(v));
  for (const m of [1, 1.2, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10]) if (m * p >= v) return m * p;
  return 10 * p;
}

function renderDays(d) {
  const days = d.days;
  $("daysCard").hidden = days.length < 2;
  if (days.length < 2) return;
  // table view
  // Left: the orders made that day and what became of them. Right: what happened on the day itself.
  $("daysTable").innerHTML = `<table class="tbl"><thead><tr><th>Ден</th><th class="r">Поръчки</th><th class="r">Сума</th><th class="r" title="от поръчките на този ден">Взети</th><th class="r" title="от поръчките на този ден">Върнати</th><th class="r">Отказани</th>
      <th class="r got" title="пратки, взети от клиентите в този ден">Получени в деня</th><th class="r" title="пратки, предадени на куриер в този ден">Изпратени</th><th class="r" title="пратки, върнати в този ден">Върнати в деня</th></tr></thead><tbody>
    ${[...days]
      .reverse()
      .map((x) => {
        const h = x.happened || { got: { n: 0, sum: 0 }, back: { n: 0, sum: 0 }, sent: 0 };
        return `<tr><td>${dayLong(x.day)}</td><td class="r">${num(x.orders)}</td><td class="r">${eur(x.sum)}</td><td class="r">${num(x.stages.delivered.n)}</td><td class="r">${num(x.stages.returned.n)}</td><td class="r">${num(x.stages.canceled.n)}</td>
          <td class="r got"><b>${eur(h.got.sum)}</b><div class="muted small">${num(h.got.n)}</div></td><td class="r">${num(h.sent)}</td><td class="r">${num(h.back.n)}</td></tr>`;
      })
      .join("")}
  </tbody></table>`;
  drawChart(days);
}

function drawChart(days) {
  const box = $("chart");
  const W = Math.max(300, box.clientWidth || 600);
  const H = 220;
  const m = { l: 52, r: 4, t: 10, b: 26 };
  const iw = W - m.l - m.r;
  const ih = H - m.t - m.b;
  const top = niceMax(Math.max(...days.map((x) => x.sum)));
  const step = iw / days.length;
  const gap = Math.max(2, Math.min(8, step * 0.25));
  const bw = Math.max(2, step - gap);
  const y = (v) => m.t + ih - (v / top) * ih;
  const ticks = [0, top / 2, top];
  const labelEvery = Math.ceil(46 / step);
  const today = days[days.length - 1].day;
  let svg = `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="Сума на поръчките по дни">`;
  svg += `<g class="grid">${ticks.map((t) => `<line x1="${m.l}" x2="${W - m.r}" y1="${y(t)}" y2="${y(t)}"/>`).join("")}</g>`;
  svg += `<g class="axis">${ticks.map((t) => `<text x="${m.l - 8}" y="${y(t) + 4}" text-anchor="end">${eur0(t)}</text>`).join("")}`;
  days.forEach((x, i) => {
    if ((days.length - 1 - i) % labelEvery === 0) svg += `<text x="${m.l + i * step + step / 2}" y="${H - 8}" text-anchor="middle">${dayLabel(x.day)}</text>`;
  });
  svg += `</g><g>`;
  days.forEach((x, i) => {
    const bx = m.l + i * step + gap / 2;
    const h = Math.max(0, (x.sum / top) * ih);
    const r = Math.min(4, bw / 2, h);
    const by = m.t + ih - h;
    // rounded data end, square at the baseline
    const path = h > 0 ? `M${bx},${m.t + ih}V${by + r}Q${bx},${by} ${bx + r},${by}H${bx + bw - r}Q${bx + bw},${by} ${bx + bw},${by + r}V${m.t + ih}Z` : "";
    svg += `<rect class="hit" data-i="${i}" x="${m.l + i * step}" y="${m.t}" width="${step}" height="${ih}"/>`;
    svg += path ? `<path class="bar${x.day === today && state.to === today ? " dim" : ""}" data-i="${i}" d="${path}"/>` : "";
  });
  svg += `</g></svg><div class="tip" hidden></div>`;
  box.innerHTML = svg;
  const tip = box.querySelector(".tip");
  const bars = box.querySelectorAll(".bar");
  const show = (i) => {
    const x = days[i];
    const st = x.stages;
    tip.innerHTML = `<div class="t">${dayLong(x.day)}${x.day === today && state.to === today ? " · денят не е свършил" : ""}</div>
      ${num(x.orders)} поръчки за <b>${eur(x.sum)}</b><br>
      взети ${num(st.delivered.n)} · върнати ${num(st.returned.n)} · отказани ${num(st.canceled.n)}<br>
      <span class="muted">още в процес ${num(st.new.n + st.prepared.n + st.shipped.n + st.at_office.n)}</span>`;
    tip.hidden = false;
    const rect = box.getBoundingClientRect();
    const cx = m.l + i * step + step / 2;
    const left = Math.min(Math.max(0, cx - tip.offsetWidth / 2), rect.width - tip.offsetWidth);
    tip.style.left = `${left}px`;
    tip.style.top = `${Math.max(0, y(x.sum) - tip.offsetHeight - 10)}px`;
    bars.forEach((b) => b.classList.toggle("hl", Number(b.dataset.i) === i));
  };
  box.querySelectorAll(".hit").forEach((h) => {
    h.addEventListener("pointerenter", () => show(Number(h.dataset.i)));
    h.addEventListener("click", () => {
      const x = days[Number(h.dataset.i)];
      setPeriod(x.day, x.day);
    });
  });
  box.querySelector("svg").addEventListener("pointerleave", () => {
    tip.hidden = true;
    bars.forEach((b) => b.classList.remove("hl"));
  });
}
let resizeT;
addEventListener("resize", () => {
  clearTimeout(resizeT);
  resizeT = setTimeout(() => last && last.days.length > 1 && drawChart(last.days), 150);
});

function renderShops(d) {
  if (!d.shops.length) {
    $("shops").innerHTML = `<div class="empty">Няма поръчки за този период.</div>`;
    return;
  }
  $("shops").innerHTML = `<table class="tbl"><thead><tr>
      <th>Магазин</th><th class="r">Поръчки</th><th class="r">Сума</th><th class="r">Взети</th><th class="r hide-sm">В процес</th><th class="r">Върнати</th><th class="r hide-sm">Отказани</th><th class="r">% взети</th>
    </tr></thead><tbody>
    ${d.shops
      .map((s) => {
        const st = s.stages;
        return `<tr class="click" data-shop="${esc(s.id)}">
          <td>${esc(s.label)}${s.region === "abroad" ? ` <span class="muted small">чужбина</span>` : ""}</td>
          <td class="r">${num(s.orders)}</td><td class="r">${eur(s.sum)}</td>
          <td class="r">${eur(st.delivered.sum)}<div class="muted small">${num(st.delivered.n)}</div></td>
          <td class="r hide-sm">${num(st.new.n + st.prepared.n + st.shipped.n + st.at_office.n)}</td>
          <td class="r">${num(st.returned.n)}</td><td class="r hide-sm">${num(st.canceled.n)}</td>
          <td class="r">${pct(s.takenRate)}</td></tr>`;
      })
      .join("")}
    </tbody></table>`;
  $("shops").querySelectorAll("tr.click").forEach((tr) => {
    tr.onclick = () => {
      state.shop = tr.dataset.shop;
      $("shop").value = state.shop;
      loadAll();
      $("cards3").scrollIntoView({ behavior: "smooth", block: "start" });
    };
  });
}

function renderProducts(d) {
  if (!d.products.length) {
    $("products").innerHTML = `<div class="empty">Няма продадени продукти за този период.</div>`;
    return;
  }
  $("products").innerHTML = `<table class="tbl"><thead><tr><th>Продукт</th><th class="r">Бройки</th><th class="r">Сума</th></tr></thead><tbody>
    ${d.products.map((p) => `<tr><td>${esc(p.name)}</td><td class="r">${num(p.qty)}</td><td class="r">${eur(p.sum)}</td></tr>`).join("")}
  </tbody></table><p class="muted small">Без отказаните поръчки. Подаръците са с нулева сума.</p>`;
}

function loadAll() {
  $("clearScope").hidden = !(state.region || state.shop || state.courier);
  if (shopsList.length) fillShopChoices();
  if (!shownTop.startsWith(topQuery()+"|")) {
    $("dayCard").textContent = "Зареждам днешните поръчки…";
    $("ordersCard").replaceChildren();
  }
  return Promise.all([loadTop(), loadPeriod()]);
}

loadAll();
