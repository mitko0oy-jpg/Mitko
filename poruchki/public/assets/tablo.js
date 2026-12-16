import { COUNTRY_NAMES } from "./countries.js";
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
let dayData=null, marketRun=0, sortKey="orders",sortDir=-1;
const view=()=>["#abroad","#delivery"].includes(location.hash)?location.hash.slice(1):"overview";

// ---------- small pieces ----------

const eurx = (n) => eur(n, true);
const COUNTRY = { BG: "България", SK: "Словакия", SI: "Словения", HU: "Унгария", RO: "Румъния", GR: "Гърция", CZ: "Чехия", PL: "Полша", HR: "Хърватия", DE: "Германия", AT: "Австрия" };
const countryName = (c) => COUNTRY_NAMES[c] || COUNTRY[c] || (c==="?"?"Без държава":c);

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
  dayData=s.periods.today;
  renderDay(s);
  renderFlow();
  renderOrders(s);
  fillShopChoices();
  shownTop=topQuery()+"|"+s.today;
  }catch(e){if(request===topRun)showTopError(e)}
}

const average = p => p.orders ? eurx(p.sum/p.orders) : "—";
function renderDay({periods:{today:t}}) {
  const got = t.happened.got;
  const metric = (label,value,note) => `<div class="od-metric"><span>${label}</span><strong>${value}</strong><small>${note}</small></div>`;
  const m=t.money;
  $("dayCard").innerHTML =
    metric("Поръчки", num(t.orders), `${chg(t.orders,t.prev.orders)} вчера · ${num(t.prev.orders)}`) +
    metric("Оборот", eurx(t.sum), `${chg(t.sum,t.prev.sum)} средно ${average(t)}`) +
    (m?metric("Реклама · Meta",m.ads==null?"—":eurx(m.ads),m.scoped?"Само за всички магазини":m.ads==null?"Няма данни":t.orders?eurx(m.ads/t.orders)+" на поръчка":"Без поръчки")+
      metric("Прогнозна печалба",m.profit==null?"—":eurx(m.profit),m.error?"Няма данни":(m.partial?"Непълни разходи · ":"")+m.rate+"% получаване"):
      metric("Средна поръчка", average(t), `${num(t.items)} бр. продукти`)+metric("Получени пратки",eurx(got.sum),num(got.n)+" получени днес"));
}

function renderFlow(){
  const t=dayData,d=last;
  if(!t||!d||view()!=="overview")return;
  const {office=[],bank,scoped}=d.monitor||{};
  const val=c=>c?`<b>${num(c.n)} <small>бр.</small></b><span>${eurx(c.sum)}</span>`:"—";
  const amount=v=>v==null?"—":eurx(v);
  const rows=[
    ["Общо изпратени",val(t.happened.shipped),val(d.happened.shipped)],
    ["НП при куриера",val(t.happened.cod),val(d.happened.cod)],
    ...(bank?[["Изплатени по банка",amount(bank.today),amount(bank.period)]]:[]),
    ["Отказани",val({n:t.canceled,sum:t.canceledSum}),val(d.stages.canceled)],
    ["Върнати",val(t.happened.back),val(d.happened.back)]
  ];
  const day=n=>{
    const row=office.find(o=>Number(o.day)===n)||{n:0,sum:0};
    return `<a class="od-wait" href="${scopeLink({stage:"at_office",officeDay:n})}"><span>${n}-и ден</span><strong>${num(row.n)}</strong><small>${eurx(row.sum)} ↗</small></a>`;
  };
  $("flow").innerHTML=`<div class="card od-totals"><table><thead><tr><th>Движение</th><th>Днес</th><th>${dayLabel(state.from)} – ${dayLabel(state.to)}</th></tr></thead>
  <tbody>${rows.map(([label,now,total])=>`<tr><th>${label}</th><td>${now}</td><td>${total}</td></tr>`).join("")}</tbody></table>
  <div class="small muted">В изпратените влизат и получените, и върнатите. НП е сумата, платена от клиентите при доставка. ${scoped?"Банковите постъпления са само за цялата фирма.":bank?"Банката показва само отчетените преводи в евро.":""}</div></div>
  <div class="card od-office"><h2>Чакат в офис сега</h2><div class="muted small">Ден 1 е денят на пристигане.</div>${day(6)}${day(7)}<small class="muted">Избери ден, за да видиш поръчките.</small></div>`;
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
        <td>${average(p)}</td><td>${num(h.sent)}<small>${eurx(h.shipped.sum)}</small></td>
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
  const international=view()==="abroad";
  const countries = [...new Set(shopsList.map((x) => x.country).filter(Boolean))].sort((a, b) => (a === "BG" ? -1 : b === "BG" ? 1 : a.localeCompare(b)));
  const abroad = countries.filter((c) => c !== "BG");
  $("country").innerHTML =
    international?`<option value="">Всички без България</option>${abroad.map(c=>`<option value="${esc(c)}">${esc(countryName(c))}</option>`).join("")}`:`<option value="">Всички държави</option><option value="bg">България</option>` +
    (abroad.length ? `<option value="abroad">Чужбина (всички)</option>${abroad.length > 0 ? abroad.map((c) => `<option value="${esc(c)}">${esc(countryName(c))}</option>`).join("") : ""}` : "");
  $("country").value = state.region;
  if ($("country").value !== state.region) $("country").value = "";
  const byMarket = shopsList.filter(s => (!international||s.country!=="BG")&&(!state.region || s.region === state.region || s.country === state.region)).sort((a, b) => (a.region === b.region ? a.label.localeCompare(b.label, "bg") : a.region === "bg" ? -1 : 1));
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
  if(view()!=="overview")return loadMarket();
  ++marketRun;
  if(shownPeriod!==key){last=null;$("flow").textContent="Зареждам пратките…";}
  document.getElementById("app").classList.add("loading");
  try {
    const d = await api(`/api/stats?from=${encodeURIComponent(state.from)}&to=${encodeURIComponent(state.to)}&${topQuery()}`);
    if(request!==periodRun)return;
    shownPeriod=key;
    last = d;
    renderFlow();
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
      last=null;$("flow").textContent="Няма потвърдени данни за периода.";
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
    dayData=null;
    $("dayCard").textContent = "Зареждам днешните поръчки…";
    $("ordersCard").replaceChildren();
  }
  return Promise.all([loadTop(), loadPeriod()]);
}


const timeText=h=>{
  if(h==null)return "—";
  if(h<1)return Math.max(1,Math.round(h*60))+" мин";
  if(h<24)return num(Math.round(h))+" ч";
  const hours=Math.round(h);
  return Math.floor(hours/24)+" д"+(hours%24?" "+hours%24+" ч":"");
};
function showMarket(data){
  const international=view()==="abroad",rows=data.rows;
  const money=n=>n==null?"—":eurx(n);
  const flag=code=>/^[A-Z]{2}$/.test(code)?String.fromCodePoint(...[...code].map(c=>127397+c.charCodeAt(0))):"";
  const name=c=>esc(countryName(c));
  const pctOf=(n,d)=>d?(Math.round(1000*n/d)/10).toLocaleString("bg-BG")+"%":"—";
  const duration=m=>`<b>${timeText(m.hours)}</b><small>${m.n?num(m.n)+" пратки":"Няма данни"}</small>`;
  const rate=r=>r.orders+r.canceled?r.canceled/(r.orders+r.canceled):null;
  const cols=[
    ["code","Държава",r=>countryName(r.code),r=>`<span class="od-country">${flag(r.code)} ${name(r.code)}</span>`],
    ...(international?[
      ["orders","Поръчки",r=>r.orders,r=>`<b>${num(r.orders)}</b><small>${num(r.received)} получени</small>`],
      ["turnover","Оборот",r=>r.turnover,r=>money(r.turnover)],
      ["canceled","Отказани",rate,r=>`<b>${num(r.canceled)}</b><small>${pctOf(r.canceled,r.orders+r.canceled)} отказ</small>`],
      ["returned","Върнати",r=>r.returned,r=>num(r.returned)],
      ["cod","Събрани НП",r=>r.cod,r=>`${money(r.cod)}<small>${r.codCount} пратки</small>`],
      ...(data.bankVisible?[["bank","Изплатени НП",r=>r.bank,r=>money(r.bank)]]:[]),
      ...(data.finance?[
        ["cost","Разходи",r=>r.cost,r=>money(r.cost)],
        ["profit","Печалба",r=>r.profit,r=>`<b class="${r.profit<0?"od-loss":""}">${money(r.profit)}</b><small>${r.issues.length?"Междинна сума":"По получени"}</small>`]
      ]:[])
    ]:[["sent","Изпратени",r=>r.sent,r=>num(r.sent)]]),
    ["dispatch","До изпращане",r=>r.time.dispatch.hours,r=>duration(r.time.dispatch)],
    ["office","До офис",r=>r.time.office.hours,r=>duration(r.time.office)],
    ["delivery","До клиент",r=>r.time.delivery.hours,r=>duration(r.time.delivery)],
    ...(!international?[["full","Целият срок",r=>r.time.full.hours,r=>duration(r.time.full)]]:[])
  ];
  const active=cols.find(c=>c[0]===sortKey)||cols[1];
  function compare(a,b){
    const x=active[2](a),y=active[2](b);
    if(x==null||y==null)return Number(x==null)-Number(y==null);
    return sortDir*(typeof x==="string"?x.localeCompare(y,"bg"):x-y);
  }
  const highlights=[];
  function max(label,metric,render){
    const row=rows.filter(r=>metric(r)!=null).sort((a,b)=>metric(b)-metric(a))[0];
    if(row&&metric(row)>0)highlights.push(`<div><small>${label}</small><b>${name(row.code)} · ${render(row)}</b></div>`);
  }
  if(international){
    max("Най-висок дял откази",rate,r=>pctOf(r.canceled,r.canceled+r.orders)+" · "+num(r.canceled)+" от "+num(r.canceled+r.orders));
    max("Най-много върнати",r=>r.returned,r=>num(r.returned)+" бр.");
  }else{
    max("Най-бавно изпращане",r=>r.time.dispatch.hours,r=>timeText(r.time.dispatch.hours));
    max("Най-дълго до офис",r=>r.time.office.hours,r=>timeText(r.time.office.hours));
  }
  if(international&&!rows.some(r=>r.time.delivery.n))max("От поръчка до получаване",r=>r.time.full.hours,r=>timeText(r.time.full.hours)+" · "+num(r.time.full.n)+" бр.");
  max("Най-дълго до клиент",r=>r.time.delivery.hours,r=>timeText(r.time.delivery.hours)+" · "+num(r.time.delivery.n)+" бр.");
  const detail=r=>{
    const d=r.detail;
    if(!d)return "";
    const entries=[["Получени без начисления ДДС",d.net],["Стока",d.goods],["Доставка и връщане",d.shipping],["Обработка",d.handling],["Други",d.other],["Корекции",d.adjust],["Реклама",d.ads]];
    return `<tr class="od-detail" id="detail-${esc(r.code)}" hidden><td colspan="${cols.length}"><div>${entries.map(([key,val])=>`<span>${key} <b>${money(val)}</b></span>`).join("")}</div>
       ${r.open?`<p>${r.open} поръчки още нямат краен статус. Приходът от тях не влиза в печалбата.</p>`:""}
       ${d.estimate?`<p>Доставка по зададена цена за ${d.estimate} пратки.</p>`:""}
       ${r.issues.length?`<p class="od-loss">${r.issues.map(esc).join(" · ")}</p>`:""}</td></tr>`;
  };
  if(!rows.length){$("markets").innerHTML='<div class="empty">Няма данни за този период и избраните филтри.</div>';return}
  const notices=[
    data.bankOther?"НП без държава · "+money(data.bankOther):"",
    data.bankNoRate?data.bankNoRate+" банкови превода в друга валута извън сумата":"",
    data.adsOther?"Неразпределена реклама за фирмата · "+money(data.adsOther):"",
    data.adsNoRate?data.adsNoRate+" рекламни профила без курс":""
  ].filter(Boolean);
  $("markets").innerHTML=`<div class="od-highlights">${highlights.join("")}</div>
    <div class="small muted od-caption">${international?"Подреди по колона."+(data.finance?" Избери държава за разбивка на разходите. Междинната сума е преди липсващите разходи.":""):"Средно време за пратките, изпратени през периода. Под всяка стойност е броят пратки с двете дати."}</div>
    <div class="od-scroll" tabindex="0"><table class="od-market"><thead><tr>${cols.map(([key,label])=>`<th scope="col" aria-sort="${active[0]===key?(sortDir===1?"ascending":"descending"):"none"}"><button data-sort="${key}">${label} ${active[0]===key?(sortDir===1?"↑":"↓"):""}</button></th>`).join("")}</tr></thead>
    <tbody>${rows.slice().sort(compare).map(r=>`<tr>${cols.map(([key,,,render],i)=>i===0?`<th scope="row">${data.finance?`<button data-code="${esc(r.code)}" aria-expanded="false">${render(r)} <span>＋</span></button>`:render(r)}</th>`:`<td>${render(r)}</td>`).join("")}</tr>${detail(r)}`).join("")}</tbody></table></div>
    ${notices.length?`<div class="note">${notices.join(" · ")}</div>`:""}
    <div class="small muted od-caption">До изпращане се брои от поръчката. До офис и до клиент се брои от записаното изпращане, което при някои куриери е датата на товарителницата, а за BigArena – предаването на куриера (офисът и доставката там са по събитията на куриера). Доставките до адрес са извън средното до офис. Липсващите дати се пропускат. ${international?"":"Целият срок е от поръчката до получаването за доставените през периода."}</div>
    ${international?`<details class="od-why"><summary>Как се изчисляват сумите</summary><p>Поръчките и оборотът са по дата на поръчката, без изоставени, дублирани и отказани. Върнатите са отделно отбелязани в този брой. Процентът откази е спрямо всички валидни и отказани поръчки.</p>
    <p>Събраните НП са по дата на получаване от клиента. ${data.bankVisible?"Изплатените са положителни банкови преводи в евро от категория „Наложени платежи – чужбина“. В бележката към превода добави кода на държавата, например #SK. Тире означава липса на разпределен превод.":""}</p>
    ${data.finance?"<p>Печалбата е приходът от получените поръчки без начисления ДДС минус известните разходи. Рекламата се свързва с магазин по точния домейн на рекламната връзка или по зададения рекламен профил. При липси виж разбивката за страната.</p>":""}</details>`:""}`;
  const box=$("markets");
  box.querySelectorAll("[data-code]").forEach(b=>b.onclick=()=>{
    const tr=$("detail-"+b.dataset.code);
    tr.hidden=!tr.hidden;b.setAttribute("aria-expanded",String(!tr.hidden));b.querySelector("span:last-child").textContent=tr.hidden?"＋":"−";
  });
  box.querySelectorAll("[data-sort]").forEach(b=>b.onclick=()=>{
    const x=box.querySelector(".od-scroll").scrollLeft;
    sortDir=sortKey===b.dataset.sort?-sortDir:b.dataset.sort==="code"?1:-1;sortKey=b.dataset.sort;
    showMarket(data);box.querySelector(".od-scroll").scrollLeft=x;
    box.querySelector(`[data-sort="${sortKey}"]`)?.focus({preventScroll:true});
  });
}
async function loadMarket(){
  const req=++marketRun;
  $("app").classList.remove("loading");
  $("markets").textContent="Изчислявам по държави…";
  try{
    const r=await api("/api/stats/markets?"+new URLSearchParams({from:state.from,to:state.to,mode:view()})+"&"+topQuery());
    if(req===marketRun)showMarket(r);
  }catch(e){if(req===marketRun)$("markets").textContent="Справката не се зареди. "+e.message;}
}
function selectView(){
  const page=view(),home=page==="overview",foreign=page==="abroad";
  if(foreign&&(["BG","bg","abroad"].includes(state.region)||shopsList.some(x=>x.id===state.shop&&x.country==="BG"))){
    state.region="";state.shop="";
  }
  $("title").textContent=home?`Днес · ${longDate.format(new Date(P.today.from+"T12:00Z")).replace(/\s*г\.$/,"")}`:foreign?"Чужбина":"Срокове по държави";
  $("periodTitle").textContent=home?"Пратки и плащания":foreign?"Резултати по държави":"Средно време за доставка";
  $("dayCard").hidden=$("general").hidden=!home;$("markets").hidden=home;
  document.querySelectorAll(".od-tabs a").forEach(a=>a.setAttribute("aria-current",a.hash==="#"+page?"page":"false"));
  sortKey=foreign?"orders":"delivery";sortDir=-1;
  loadAll();
}
window.addEventListener("hashchange",selectView);
selectView();
