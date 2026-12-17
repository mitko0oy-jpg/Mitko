// Кол център: the AI agents' calls (outgoing and incoming), what came of them, the SMS to customers,
// upsell, repeat orders and the quality of the conversations. Data: /api/calls/* (lib/calls.mts).
import {officeController,officeTabs} from "./call-office.js";
import { mountTraining } from "./call-training.js";
import { supervisorView } from "./call-supervisor.js";
import { api, dayLabel, esc, eur, num, ONE, periods, qs, rangeLabel, setQs, shell, when } from "./app.js";

const $ = (id) => document.getElementById(id);
const user = await shell("kolcentar");
const P = periods();
const TABS = [...officeTabs, "pregled", "supervisor", "obazhdaniya", "sms", "upsel", "povtorni", "kachestvo", "namesa"];
const st = {
  tab: TABS.includes(location.hash.slice(1)) ? location.hash.slice(1) : "pregled",
  from: qs().get("from") || P.d30.from,
  to: qs().get("to") || P.d30.to,
  shop: qs().get("shop") || "",
  // the call list
  q: "",
  kind: qs().get("kind") || "",
  dir: "",
  res: "",
  persona: "",
  page: 0,
  // the SMS list
  smsType: "",
  smsQ: "",
  smsPage: 0,
};
let stats = null;
let attention = null; // calls that wait for a person, last 30 days (the bell and the tab)
const shopLabel = {};
const office=officeController($("coOffice"),{go,attention:()=>attention,refreshAttention});
let canOperate=false,initialTab=!location.hash&&!qs().get("kind")&&!qs().get("from")&&!qs().get("shop");
function layout(){
  const active=canOperate && officeTabs.includes(st.tab);
  $("coTab").hidden=!canOperate;
  $("view").hidden=active;
  document.querySelector(".pagehead").classList.toggle("co-simple",active);
  const tabs=$("tabs");
  tabs.classList.toggle("co-compact",canOperate);
  tabs.classList.toggle("co-report",["pregled","upsel","povtorni","kachestvo"].includes(st.tab));
  tabs.querySelector('[data-tab="pregled"]').textContent=canOperate?"Отчети":"Преглед";
  for(const b of tabs.querySelectorAll("button")) b.classList.toggle("on",b.dataset.tab===st.tab||(active&&b.dataset.tab==="rabota"));
  if(!active)office.hide();
  return active;
}

// ---------- words ----------
const KIND = { confirm: "Потвърждение", inbound: "Входящо", feedback: "Обратна връзка", pickup: "Невзета пратка", test: "Тест", other: "Друго" };
const PERSONA = { elena: "Елена", aleksandra: "Александра", nikolay: "Николай", stela: "Стела", "—": "–" };
const OUT = {
  // order confirmation
  confirmed: ["Потвърди", "good"], canceled: ["Отказа", "bad"], change_requested: ["Иска промяна", "warn"], needs_human: ["Иска човек", "warn"], callback_later: ["По-късно", "warn"],
  wrong_person: ["Друг човек", "mute"], wrong_number: ["Грешен номер", "bad"], gave_up: ["Не вдига", "mute"], bad_phone: ["Невалиден номер", "bad"],
  "no-answer": ["Не вдигна", "mute"], no_answer: ["Не вдигна", "mute"], voicemail: ["Гласова поща", "mute"], no_conversation: ["Без разговор", "mute"], busy: ["Зает", "mute"], unknown: ["Неясно", "warn"],
  // feedback / repeat order
  reorder: ["Поръча отново", "good"], later: ["Иска по-късно", "warn"], declined: ["Не иска сега", "mute"], not_using: ["Още не ползва", "mute"], unhappy: ["Недоволен", "bad"],
  side_effect: ["Нежелана реакция", "bad"], do_not_call: ["Без обаждания", "bad"], unclear_order: ["Може би поръчка", "warn"],
  // parcel waiting at the office
  will_pickup: ["Ще я вземе", "good"], someone_else: ["Друг ще я вземе", "good"], redirect: ["Друг офис/адрес", "warn"], already_picked: ["Вече я е взел", "warn"], refuse: ["Не я иска", "bad"],
  // incoming line
  order_placed: ["Поръча", "good"], order_status: ["Пита за пратка", "blue"], question: ["Въпрос", "blue"], complaint: ["Оплакване", "bad"], other: ["Друго", "mute"],
};
const outcome = (o) => OUT[o] || [o ? o.replace(/_/g, " ") : "–", "mute"];
const chip = (o) => {
  const [t, c] = outcome(o);
  return `<span class="kc-chip ${c}">${esc(t)}</span>`;
};
const ISSUE = { privacy: "разкрити данни", unconfirmed: "неясно потвърждение", unwanted_callback: "обаждане без уговорка", robotic: "звучи като робот", repetition: "повтаря се", too_long: "твърде дълго", misunderstood: "не разбра клиента", wrong_fact: "грешен факт", health_claim: "здравно твърдение", pushy: "натиска", missed_step: "пропусна стъпка", english: "английски думи", other: "друго" };
const FIELD = {
  cancel_reason: "Защо отказа", delivery_change: "Промяна на доставката", order_change: "Промяна на поръчката", callback_when: "Кога да звъннем", questions: "Въпроси",
  allergy_or_health: "Здраве / алергия", upsell: "Ъпсел", intent: "Тема", needs_human: "Иска човек", uses_product: "Ползва ли продукта", satisfaction: "Оценка (1–5)",
  feedback: "Какво каза", usage: "Как го ползва", reorder_pack: "Пакет", extras: "Добавки", decline_reason: "Защо не", side_effect: "Нежелана реакция", do_not_call: "Без обаждания",
  when: "Кога", new_place: "Ново място", reason: "Причина", outcome: "Резултат",
};
// Voice directions in the agent's lines („[warmly]“) are not said aloud – not shown either.
const spoken = (t) => String(t || "").replace(/\[[a-z][a-z ,'-]{0,30}\]\s*/gi, "").trim();
const fieldName = (k) => FIELD[k.replace(/^(fb|pk)_/, "")] || k.replace(/^(fb|pk)_/, "").replace(/_/g, " ");
const ICON = {
  out: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M7 17L17 7M9 7h8v8"/></svg>`,
  in: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M17 7L7 17M15 17H7V9"/></svg>`,
  miss: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>`,
  play: `<svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor"><path d="M8 5v14l11-7z"/></svg>`,
};
const dirIcon = (c) => (c.direction === "in" ? `<span class="kc-dir in" title="Входящо">${ICON.in}</span>` : c.talked ? `<span class="kc-dir out" title="Изходящо">${ICON.out}</span>` : `<span class="kc-dir miss" title="Без разговор">${ICON.miss}</span>`);
const secs = (n) => (n == null ? "–" : `${Math.floor(n / 60)}:${String(Math.round(n % 60)).padStart(2, "0")}`);
const pctTxt = (x) => (x == null ? "–" : `${String(x).replace(".", ",")}%`);
const share = (a, b) => (b ? Math.round((1000 * a) / b) / 10 : null);
const personaName = (p) => PERSONA[p] || p || "–";
const avg = (x) => (x == null ? "–" : String(x).replace(".", ","));

function bars(entries, { total, cls = () => "", label = (k) => k, max } = {}) {
  const top = max || Math.max(1, ...entries.map(([, v]) => v));
  if (!entries.length) return `<div class="muted small">Няма данни за периода.</div>`;
  return `<div class="kc-bars">${entries
    .map(([k, v]) => `<div class="kc-bar"><span>${label(k)}</span><span class="track"><span class="fill ${cls(k)}" style="width:${Math.max(1, (100 * v) / top)}%"></span></span><span class="n">${num(v)}${total ? ` <small>${pctTxt(share(v, total))}</small>` : ""}</span></div>`)
    .join("")}</div>`;
}
const tile = (lbl, big, sub = "", go = "") =>
  `<${go ? `button type="button" data-go="${esc(go)}"` : "div"} class="tile"><div class="lbl">${esc(lbl)}</div><div class="big">${big}</div>${sub ? `<div class="sub">${sub}</div>` : ""}</${go ? "button" : "div"}>`;

// ---------- controls ----------
const PRESETS = ["today", "yesterday", "week", "d30", "month", "lastMonth"];
$("presets").innerHTML = PRESETS.map((k) => `<button type="button" data-k="${k}">${P[k].label}</button>`).join("");
$("presets").onclick = (e) => {
  const b = e.target.closest("button");
  if (b) setPeriod(P[b.dataset.k].from, P[b.dataset.k].to);
};
$("from").onchange = () => $("from").value && setPeriod($("from").value, $("to").value < $("from").value ? $("from").value : $("to").value);
$("to").onchange = () => $("to").value && setPeriod($("from").value > $("to").value ? $("to").value : $("from").value, $("to").value);
$("shop").onchange = () => {
  st.shop = $("shop").value;
  st.page = 0;
  st.smsPage = 0;
  loadAll();
};
$("reload").onclick = () => loadAll();
$("tabs").onclick = (e) => {
  const b = e.target.closest("button[data-tab]");
  if (b) go(b.dataset.tab);
};
addEventListener("hashchange", () => {
  const t = location.hash.slice(1);
  if (TABS.includes(t) && t !== st.tab) go(t);
  if(!t&&canOperate&&st.tab!=="rabota")go("rabota");
});
function go(tab) {
  initialTab=false;
  st.tab = tab;
  if (location.hash.slice(1) !== tab) history.replaceState(null, "", `${location.pathname}${location.search}#${tab}`);
  for (const b of $("tabs").querySelectorAll("button")) b.classList.toggle("on", b.dataset.tab === tab);
  render();
}
function setPeriod(from, to) {
  st.from = from;
  st.to = to;
  st.page = 0;
  st.smsPage = 0;
  loadAll();
}
function markPeriod() {
  $("from").value = st.from;
  $("to").value = st.to;
  $("range").textContent = rangeLabel(st.from, st.to);
  for (const b of $("presets").querySelectorAll("button")) b.classList.toggle("on", P[b.dataset.k].from === st.from && P[b.dataset.k].to === st.to);
  setQs({ from: st.from === P.d30.from ? "" : st.from, to: st.to === P.d30.to ? "" : st.to, shop: st.shop });
}
const params = (extra = {}) => new URLSearchParams(Object.entries({ from: st.from, to: st.to, shop: st.shop, ...extra }).filter(([, v]) => v !== "" && v != null)).toString();

async function loadShops() {
  try {
    const s = await api("/api/settings");
    for (const x of s.shops) shopLabel[x.id] = x.label;
    $("shop").innerHTML = `<option value="">Всички магазини</option>` + s.shops.filter((x) => x.active).map((x) => `<option value="${esc(x.id)}">${esc(x.label)}</option>`).join("");
    $("shop").value = st.shop;
  } catch {
    /* the list is optional */
  }
}

let loadingSequence = 0;
async function loadAll() {
  const requestId = ++loadingSequence;
  markPeriod();
  $("view").classList.add("loading");
  try {
    const result = await api(`/api/calls/stats?${params()}`);
    if (requestId !== loadingSequence) return;
    stats = result;
    canOperate=user.role==="admin"&&stats.agent===true;
    if(canOperate&&initialTab)st.tab="rabota";
    if(!canOperate&&officeTabs.includes(st.tab))st.tab="pregled";
    initialTab=false;
    const listed = stats.total.calls + (stats.tests || 0);
    $("nCalls").textContent = listed ? num(listed) : "";
    // Calls that need a person (last 30 days, whatever the period): the same number as the bell.
    await refreshAttention();
    $("history").hidden = !(user.role === "admin" && stats.agent);
    $("banner").hidden = true;
    if (!stats.agent) {
      $("banner").hidden = false;
      $("banner").innerHTML = "Агентът за обаждания не е свързан с тази фирма – тук ще се виждат само SMS-ите.";
    }
  } catch (e) {
    if (requestId !== loadingSequence) return;
    stats = null;
    $("view").innerHTML = `<div class="card err">${esc(e.message)}</div>`;
  }
  if (requestId !== loadingSequence) return;
  $("view").classList.remove("loading");
  render();
}

function render() {
  if (layout())return office.show(st.tab);
  if (!stats || officeTabs.includes(st.tab)) return;
  const r = { pregled: renderOverview, supervisor: renderSupervisor, obazhdaniya: renderCalls, sms: renderSms, upsel: renderUpsell, povtorni: renderRepeat, kachestvo: renderQuality, namesa: renderAttention }[st.tab];
  const tab = st.tab, seq = loadingSequence;
  r().catch((e) => {
    if (st.tab === tab && seq === loadingSequence) $("view").innerHTML = `<div class="card err">${esc(e.message)}</div>`;
  });
}

let supervisorSequence = 0;
async function renderSupervisor() {
  const requestId = ++supervisorSequence;
  const query = params();
  const current = () => st.tab === "supervisor" && params() === query && requestId === supervisorSequence;
  $("view").innerHTML = '<div class="card muted" role="status">Сравнявам разговорите и поръчките…</div>';
  try {
    const d = await api(`/api/calls/supervisor?${query}`);
    if (!current()) return;
    $("view").innerHTML = supervisorView(d, {esc,num,eur,when,rangeLabel,pctTxt,personaName,kinds:KIND});
    if(user.role==="admin" && stats?.agent) mountTraining($("view"),d,{api,esc,when});
    for (const b of $("view").querySelectorAll("[data-evidence]"))
      b.onclick = () => openCall(Number(b.dataset.evidence));
  } catch(e) {
    if (current()) $("view").innerHTML = `<div class="card err">${esc(e.message)}</div>`;
  }
}

// ---------- Преглед ----------
async function renderOverview() {
  const s = stats;
  const t = s.total;
  const sms = await smsMini();
  if (st.tab !== "pregled" || stats !== s) return;
  if (!t.calls) {
    $("view").innerHTML = `<section class="card kc-empty"><b>Няма обаждания за ${esc(rangeLabel(st.from, st.to))}</b>${s.tests ? `<span>(само ${num(s.tests)} тестови – в „Обаждания“)</span><br>` : ""}
      ${s.agent ? `Всеки разговор на Елена, Александра, Николай и Стела идва тук сам, щом приключи.${user.role === "admin" ? `<br><br><button class="btn primary" id="history2">Изтегли историята от ElevenLabs (60 дни)</button>` : ""}` : "Агентът за обаждания не е свързан с тази фирма."}</section>
      ${sms}`;
    $("history2")?.addEventListener("click", pullHistory);
    return;
  }
  const c = s.confirm;
  const f = s.feedback;
  const u = s.upsell;
  const salesEur = t.sale + t.upsell;
  $("view").innerHTML = `
    <section class="kc-tiles">
      ${tile("Обаждания", num(t.calls), `<b>${num(t.out)}</b> изходящи · <b>${num(t.in)}</b> входящи`, "obazhdaniya")}
      ${tile("Проведени разговори", num(t.talked), `${pctTxt(t.talkRate)} от обажданията · средно <b>${secs(t.avgTalkSecs)}</b> мин`)}
      ${tile("Потвърдени от AI", num(c.confirmed), c.orders ? `${pctTxt(c.confirmRate)} от ${num(c.orders)} поръчки${c.takeRate != null ? ` · взети <b>${pctTxt(c.takeRate)}</b>` : ""}` : "няма обаждания за потвърждение")}
      ${tile("Ъпсел", u.accepted ? `+${eur(u.eur)}` : "–", u.offered ? `приет ${num(u.accepted)} от ${num(u.offered)} пъти (${pctTxt(u.acceptRate)})` : "не е предлаган", "upsel")}
      ${tile("Продажби по телефона", salesEur ? eur(salesEur) : "–", `повторни ${num(f.reorders)} · входящи ${num(s.inbound.orders)}${t.upsell ? ` · ъпсел ${eur(t.upsell)}` : ""}`, "povtorni")}
      ${tile("Нужна намеса", num(attention), attention ? "чакат човек (последните 30 дни)" : "няма нищо за преглед", "namesa")}
    </section>
    <section class="card"><div class="row spread"><h2>Обаждания по дни</h2><div class="kc-legend"><span><i style="background:var(--bar)"></i>изходящи с разговор</span><span><i style="background:var(--bar-soft)"></i>без разговор</span><span><i style="background:var(--good)"></i>входящи</span></div></div><div class="kc-chart" id="daysChart"></div></section>
    <div class="kc-grid">
      <section class="card stack">
        <h2>Потвърждения с наложен платеж</h2>
        ${confirmFunnel(c)}
      </section>
      <section class="card">
        <h2>Гласове</h2>
        ${personaTable(s.personas)}
        <p class="muted small" style="margin:8px 0 0">„Потвърди“ се смята от разговорите, в които клиентът е говорил. За сигурен извод трябват поне 30 разговора на глас.</p>
      </section>
      <section class="card">
        <h2>Кога вдигат</h2>
        ${heatmap(s.hours)}
      </section>
      <section class="card">
        <h2>По вид обаждане</h2>
        ${kindsTable(s)}
      </section>
    </div>
    ${sms}`;
  bindGo();
  drawDays(s.days);
}

function confirmFunnel(c) {
  if (!c.orders) return `<div class="muted small">Няма обаждания за потвърждение в периода.</div>`;
  const st2 = c.stages;
  const inProgress = (st2.new || 0) + (st2.prepared || 0) + (st2.shipped || 0) + (st2.at_office || 0);
  const human = c.human;
  return `<div class="kc-funnel">
      <div class="st"><b>${num(c.orders)}</b><small>поръчки за обаждане</small></div>
      <div class="st"><b>${num(c.reached)}</b><small>говорили (${pctTxt(c.reachRate)})</small></div>
      <div class="st"><b>${num(c.confirmed)}</b><small>потвърдени (${pctTxt(c.confirmRate)})</small></div>
      <div class="st"><b>${num(st2.delivered || 0)}</b><small>взети · върнати ${num(st2.returned || 0)}</small></div>
    </div>
    ${bars(
      [["Взети", st2.delivered || 0], ["Върнати", st2.returned || 0], ["На път / в офис", inProgress], ["Отказани после", st2.canceled || 0]].filter(([, v]) => v),
      { total: c.confirmed, cls: (k) => (k === "Взети" ? "good" : k === "Върнати" ? "bad" : "") },
    )}
    <p class="small" style="margin:0">Взети от потвърдените от AI: <b>${pctTxt(c.takeRate)}</b>${human.confirmed ? ` · от потвърдените на ръка в същия период: <b>${pctTxt(human.takeRate)}</b> (${num(human.confirmed)} поръчки)` : ""}.
      <span class="muted">Не вдигнаха ${num(c.unreached)} · отказаха ${num(c.canceled)}${c.manualCalls ? ` · „📞 Обади се“ ${num(c.manualCalls)} пъти` : ""}.</span></p>`;
}

function personaTable(ps) {
  const rows = Object.entries(ps).filter(([k]) => k !== "—").sort((a, b) => b[1].n - a[1].n);
  if (!rows.length) return `<div class="muted small">Няма данни.</div>`;
  return `<div class="scroll"><table class="tbl"><thead><tr><th>Глас</th><th class="r">Обаждания</th><th class="r">Разговори</th><th class="r" title="от разговорите за потвърждение">Потвърди</th><th class="r" title="приет от предложените">Ъпсел</th><th class="r" title="поръчали отново от говорилите">Повторни</th><th class="r" title="средна оценка на разговора 1–5">Оценка</th><th class="r">Продажби</th></tr></thead><tbody>
    ${rows
      .map(([k, v]) => `<tr><td><b>${esc(personaName(k))}</b></td><td class="r">${num(v.n)}</td><td class="r">${pctTxt(v.talkRate)}</td><td class="r">${v.confirmTalked ? pctTxt(v.confirmRate) : "–"}</td><td class="r">${v.upsellOffered ? pctTxt(v.upsellRate) : "–"}</td><td class="r">${v.feedbackTalked ? pctTxt(v.reorderRate) : "–"}</td><td class="r">${v.score ? avg(v.score) : "–"}</td><td class="r">${v.saleEur + v.upsellEur ? eur(v.saleEur + v.upsellEur) : "–"}</td></tr>`)
      .join("")}</tbody></table></div>`;
}

function heatmap(h) {
  // Calling hours are 10–19: show 10..18 plus any other hour that has calls.
  const used = new Set();
  h.forEach((row) => row.forEach((c, hr) => c.n && used.add(hr)));
  for (let x = 10; x < 19; x++) used.add(x);
  const hrs = [...used].sort((a, b) => a - b);
  const D = ["пн", "вт", "ср", "чт", "пт", "сб", "нд"];
  let any = 0;
  h.forEach((r) => r.forEach((c) => (any += c.n)));
  if (!any) return `<div class="muted small">Няма изходящи обаждания в периода.</div>`;
  const cell = (c) => {
    if (!c.n) return `<div class="c e"></div>`;
    const rate = c.talked / c.n;
    const bg = `color-mix(in srgb, var(--good) ${Math.round(12 + rate * 70)}%, var(--surface-2))`;
    return `<div class="c${rate >= 0.6 ? " hi" : ""}" style="background:${bg}" title="${num(c.talked)} от ${num(c.n)} вдигнати (${Math.round(rate * 100)}%)">${Math.round(rate * 100)}</div>`;
  };
  return `<div class="scroll"><div class="kc-heat" style="--cols:${hrs.length}"><div></div>${hrs.map((x) => `<div class="h">${x}</div>`).join("")}
    ${D.map((d, i) => `<div class="d">${d}</div>${hrs.map((x) => cell(h[i][x])).join("")}`).join("")}</div></div>
    <p class="muted small" style="margin:8px 0 0">Процент вдигнати по ден и час (София). По-тъмно зелено = вдигат по-често. Задръж мишката за броя.</p>`;
}

function kindsTable(s) {
  const rows = Object.entries(s.kinds).sort((a, b) => b[1].n - a[1].n);
  const best = (o) =>
    Object.entries(o)
      .filter(([k]) => !["no_conversation", "no-answer", "no_answer", "voicemail", "busy", "", "—"].includes(k))
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3)
      .map(([k, v]) => `${chip(k)} <small class="muted">${num(v)}</small>`)
      .join(" ");
  const extra = [];
  if (s.inbound.calls) extra.push(`Входящи (Стела): ${num(s.inbound.calls)} обаждания, поръчали ${num(s.inbound.orders)}${s.inbound.saleEur ? ` за ${eur(s.inbound.saleEur)}` : ""}${s.inbound.needsHuman ? `, ${num(s.inbound.needsHuman)} искат човек` : ""}.`);
  if (s.tests) extra.push(`Тестови обаждания: ${num(s.tests)} – виждат се в „Обаждания“, но не влизат в числата.`);
  if (s.pickup.calls) extra.push(`Невзети пратки: ${num(s.pickup.calls)} обаждания, обещаха да вземат ${num(s.pickup.promised)} – взети ${num(s.pickup.promisedTaken)}, върнати ${num(s.pickup.promisedReturned)}${s.pickup.keptRate != null ? ` (${pctTxt(s.pickup.keptRate)} удържаха)` : ""}.`);
  return `<div class="scroll"><table class="tbl"><thead><tr><th>Вид</th><th class="r">Обаждания</th><th class="r">Разговори</th><th class="r">Средно</th><th>Най-чести резултати</th></tr></thead><tbody>
    ${rows.map(([k, v]) => `<tr class="click" data-kind="${esc(k)}"><td><b>${esc(KIND[k] || k)}</b></td><td class="r">${num(v.n)}</td><td class="r">${num(v.talked)}</td><td class="r">${v.talked ? secs(v.talkSecs / v.talked) : "–"}</td><td>${best(v.outcomes) || "–"}</td></tr>`).join("")}
    </tbody></table></div>${extra.length ? `<p class="small" style="margin:10px 0 0">${extra.map(esc).join("<br>")}</p>` : ""}`;
}

async function smsMini() {
  try {
    const d = await api(`/api/calls/sms?${params()}`);
    $("nSms").textContent = d.totals.sent ? num(d.totals.sent) : "";
    if (!d.totals.sent && !d.totals.failed) return "";
    return `<section class="card"><div class="row spread"><h2>SMS до клиентите</h2><a href="#sms">Всички SMS →</a></div>
      <div class="row" style="gap:24px"><div><b style="font-size:22px">${num(d.totals.sent)}</b> <span class="muted">изпратени</span></div><div><b style="font-size:22px">${num(d.totals.failed)}</b> <span class="muted">неуспешни</span></div><div><b style="font-size:22px">${eur(d.totals.cost, true)}</b> <span class="muted">≈ цена (${num(d.totals.parts)} части)</span></div></div></section>`;
  } catch {
    return "";
  }
}

function bindGo() {
  $("view").querySelectorAll("[data-go]").forEach((b) => (b.onclick = () => go(b.dataset.go)));
  $("view").querySelectorAll("tr[data-kind]").forEach((tr) =>
    tr.addEventListener("click", () => {
      st.kind = tr.dataset.kind;
      st.page = 0;
      go("obazhdaniya");
    }),
  );
}

function drawDays(days) {
  const box = $("daysChart");
  if (!box) return;
  const W = Math.max(300, box.clientWidth || 700);
  const H = 190;
  const m = { l: 34, r: 4, t: 8, b: 24 };
  const iw = W - m.l - m.r;
  const ih = H - m.t - m.b;
  const top = Math.max(4, ...days.map((d) => d.out + d.in));
  const nice = top <= 5 ? 5 : top <= 10 ? 10 : Math.ceil(top / 10) * 10;
  const step = iw / days.length;
  const gap = Math.max(1, Math.min(6, step * 0.25));
  const bw = Math.max(2, step - gap);
  const y = (v) => m.t + ih - (v / nice) * ih;
  const every = Math.ceil(46 / step);
  let svg = `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="Обаждания по дни">`;
  svg += `<g class="grid">${[0, nice / 2, nice].map((v) => `<line x1="${m.l}" x2="${W - m.r}" y1="${y(v)}" y2="${y(v)}"/>`).join("")}</g>`;
  svg += `<g class="axis">${[0, nice / 2, nice].map((v) => `<text x="${m.l - 6}" y="${y(v) + 4}" text-anchor="end">${num(Math.round(v))}</text>`).join("")}`;
  days.forEach((d, i) => (days.length - 1 - i) % every === 0 && (svg += `<text x="${m.l + i * step + step / 2}" y="${H - 6}" text-anchor="middle">${dayLabel(d.day)}</text>`));
  svg += `</g>`;
  days.forEach((d, i) => {
    const x = m.l + i * step + gap / 2;
    const outTalked = d.talkedOut;
    const parts = [
      [outTalked, "var(--bar)"],
      [Math.max(0, d.out - outTalked), "var(--bar-soft)"],
      [d.in, "var(--good)"],
    ];
    let base = 0;
    for (const [v, color] of parts) {
      if (!v) continue;
      svg += `<rect x="${x}" y="${y(base + v)}" width="${bw}" height="${Math.max(0.5, y(base) - y(base + v))}" fill="${color}" rx="${Math.min(3, bw / 3)}"><title>${esc(dayLabel(d.day))}: ${d.out} изходящи (${outTalked} с разговор), ${d.in} входящи</title></rect>`;
      base += v;
    }
  });
  box.innerHTML = svg + `</svg>`;
}
let resizeT;
addEventListener("resize", () => {
  clearTimeout(resizeT);
  resizeT = setTimeout(() => stats && st.tab === "pregled" && drawDays(stats.days), 150);
});

// ---------- Обаждания ----------
async function renderCalls() {
  const s = stats;
  const kinds = Object.keys(s.kinds);
  const personas = Object.keys(s.personas).filter((k) => k !== "—");
  if (!$("callsBox")) {
    $("view").innerHTML = `<section class="card stack" id="callsBox">
      <div class="filters">
        <input type="search" id="cq" placeholder="Име, телефон, № на поръчка или дума от резюмето" style="flex:1 1 260px">
        <div class="seg" id="cdir"><button type="button" data-v="" class="on">Всички</button><button type="button" data-v="out">Изходящи</button><button type="button" data-v="in">Входящи</button></div>
        <select id="ckind" aria-label="Вид"><option value="">Всеки вид</option></select>
        <select id="cres" aria-label="Резултат"><option value="">Всеки резултат</option><option value="talked">С разговор</option><option value="noanswer">Без разговор</option><option value="sale">С продажба</option><option value="upsell">С ъпсел</option></select>
        <select id="cpersona" aria-label="Глас"><option value="">Всеки глас</option></select>
      </div>
      <div id="clist"></div>
    </section>`;
    $("cq").value = st.q;
    let t;
    $("cq").oninput = () => {
      clearTimeout(t);
      t = setTimeout(() => ((st.q = $("cq").value.trim()), (st.page = 0), loadCalls()), 300);
    };
    $("cdir").onclick = (e) => {
      const b = e.target.closest("button");
      if (!b) return;
      st.dir = b.dataset.v;
      st.page = 0;
      loadCalls();
    };
    $("ckind").onchange = () => ((st.kind = $("ckind").value), (st.page = 0), loadCalls());
    $("cres").onchange = () => ((st.res = $("cres").value), (st.page = 0), loadCalls());
    $("cpersona").onchange = () => ((st.persona = $("cpersona").value), (st.page = 0), loadCalls());
  }
  $("ckind").innerHTML = `<option value="">Всеки вид</option>` + Object.entries(KIND).filter(([k]) => kinds.includes(k) || k === st.kind).map(([k, v]) => `<option value="${k}">${v}</option>`).join("");
  $("cpersona").innerHTML = `<option value="">Всеки глас</option>` + personas.map((k) => `<option value="${esc(k)}">${esc(personaName(k))}</option>`).join("");
  $("ckind").value = st.kind;
  $("cres").value = st.res;
  $("cpersona").value = st.persona;
  for (const b of $("cdir").querySelectorAll("button")) b.classList.toggle("on", b.dataset.v === st.dir);
  await loadCalls();
}

async function loadCalls() {
  for (const b of $("cdir").querySelectorAll("button")) b.classList.toggle("on", b.dataset.v === st.dir);
  const seq = loadingSequence;
  const d = await api(`/api/calls?${params({ q: st.q, kind: st.kind, dir: st.dir, res: st.res, persona: st.persona, page: st.page })}`);
  if (st.tab !== "obazhdaniya" || seq !== loadingSequence) return;
  $("clist").innerHTML = callTable(d.calls, { empty: "Няма обаждания по тези филтри." }) + pager(d, (p) => ((st.page = p), loadCalls()));
  bindRows($("clist"));
  bindPager($("clist"), d, (p) => ((st.page = p), loadCalls()));
}

function callTable(list, { empty, handled = false } = {}) {
  if (!list.length) return `<div class="kc-empty">${esc(empty)}</div>`;
  return `<div class="scroll"><table class="tbl kc-tbl"><thead><tr><th>Кога</th><th>Вид</th><th>Клиент</th><th>Поръчка</th><th>Глас</th><th class="r">Време</th><th>Резултат</th><th class="r">Продажба</th><th class="r" title="оценка на разговора от AI (1–5)">Оценка</th>${handled ? "<th></th>" : ""}</tr></thead><tbody>
    ${list
      .map((c) => {
        const rv = c.review;
        const score = rv ? Math.min(rv.natural ?? 5, rv.clear ?? 5, rv.correct ?? 5) : null;
        const money = (c.sale_eur || 0) + (c.upsell_eur || 0);
        return `<tr class="click" data-id="${c.id}">
          <td style="white-space:nowrap">${esc(when(c.started_at))}${c.attempt > 1 ? `<div class="muted small">опит ${c.attempt}</div>` : ""}</td>
          <td><div class="kc-who">${dirIcon(c)}<span>${esc(KIND[c.kind] || c.kind)}${c.manual ? ` <span class="kc-chip blue" title="„📞 Обади се“ от OrderDesk">ръчно</span>` : ""}</span></div></td>
          <td><b>${esc(c.name || "–")}</b><div class="muted small">${esc(c.phone || "")}</div>${c.summary ? `<div class="sum">${esc(c.summary)}</div>` : ""}${c.reasons?.length ? `<div class="why">⚠ ${esc(c.reasons.join(" · "))}</div>` : ""}</td>
          <td>${c.order_id ? `<a href="/poruchka/?id=${c.order_id}" onclick="event.stopPropagation()">№ ${esc(c.order_no || c.order_id)}</a>${c.order_stage ? `<div class="muted small">${esc(ONE[c.order_stage] || c.order_stage)}</div>` : ""}` : c.order_no ? `№ ${esc(c.order_no)}` : "–"}</td>
          <td>${esc(personaName(c.persona))}</td>
          <td class="r">${c.talked ? secs(c.duration_secs) : "–"}${c.has_audio ? `<div class="muted small" title="има запис">${ICON.play}</div>` : ""}</td>
          <td>${chip(c.outcome)}</td>
          <td class="r">${money ? `<b>${eur(money)}</b>${c.upsell_eur ? `<div class="muted small">ъпсел</div>` : ""}` : "–"}</td>
          <td class="r">${score ? `<span class="kc-chip ${score <= 2 ? "bad" : score === 3 ? "warn" : "good"}">${score}</span>` : "–"}</td>
          ${handled ? `<td><button class="btn sm" data-done="${c.id}">Готово</button></td>` : ""}
        </tr>`;
      })
      .join("")}</tbody></table></div>`;
}

function pager(d) {
  const pages = Math.ceil(d.total / d.per);
  if (pages <= 1) return d.total ? `<p class="muted small" style="margin:8px 0 0">${num(d.total)} обаждания</p>` : "";
  return `<div class="row spread small" style="margin-top:8px"><span class="muted">${num(d.total)} обаждания · страница ${d.page + 1} от ${pages}</span><span class="row" style="gap:6px"><button class="btn sm" data-p="${d.page - 1}" ${d.page ? "" : "disabled"}>‹ Назад</button><button class="btn sm" data-p="${d.page + 1}" ${d.page + 1 < pages ? "" : "disabled"}>Напред ›</button></span></div>`;
}
function bindPager(box, d, goPage) {
  box.querySelectorAll("button[data-p]").forEach((b) => (b.onclick = () => goPage(Number(b.dataset.p))));
}
function bindRows(box) {
  box.querySelectorAll("tr[data-id]").forEach((tr) => tr.addEventListener("click", (e) => !e.target.closest("button, a") && openCall(Number(tr.dataset.id))));
  box.querySelectorAll("button[data-done]").forEach(
    (b) =>
      (b.onclick = async () => {
        b.disabled = true;
        try { await api(`/api/calls/${b.dataset.done}/handled`, { method: "POST", body: { handled: true } }); }
        catch (e) { b.disabled = false; alert(e.message); return; }
        b.closest("tr").remove();
        refreshAttention();
      }),
  );
}
async function refreshAttention() {
  const a = await api("/api/stats/alerts").catch(() => null);
  attention = a?.calls ?? null;
  $("nAttention").hidden = !attention;
  $("nAttention").textContent = attention ? num(attention) : "";
}

// ---------- one call ----------
async function openCall(id) {
  const dlg = $("dlg");
  dlg.innerHTML = `<div class="mh"><h2>Разговор</h2><button class="btn" data-close>✕</button></div><div class="mb" style="display:block"><div class="muted">Зареждам…</div></div>`;
  dlg.querySelector("[data-close]").onclick = () => dlg.close();
  if (!dlg.open) dlg.showModal();
  let d;
  try {
    d = await api(`/api/calls/${id}`);
  } catch (e) {
    dlg.querySelector(".mb").innerHTML = `<div class="err">${esc(e.message)}</div>`;
    return;
  }
  const c = d.call;
  const fields = Object.entries(c.fields || {}).filter(([k, v]) => !/summary$/.test(k) && v !== "" && v !== false && k !== "outcome" && k !== "fb_outcome" && k !== "pk_outcome");
  const rv = c.review;
  const scoreRow = (lbl, v) => (v ? `<div class="kc-score"><span>${lbl}</span><span class="track"><span class="fill ${v <= 2 ? "low" : v === 3 ? "mid" : ""}" style="width:${v * 20}%"></span></span><b>${v}</b></div>` : "");
  const timeline = [
    ...d.calls.map((x) => ({ at: x.started_at, html: `${x.direction === "in" ? "☎ входящо" : "☎"} ${esc(KIND[x.kind] || x.kind)} · ${esc(personaName(x.persona))} · ${chip(x.outcome)}${x.talked ? ` · ${secs(x.duration_secs)}` : ""}`, id: x.id })),
    ...d.sms.map((x) => ({ at: x.at, html: `✉ SMS (${esc(x.label)})${x.ok ? "" : ` <span class="kc-chip bad">не е изпратен</span>`}: <span class="muted">${esc(x.text.slice(0, 140))}${x.text.length > 140 ? "…" : ""}</span>` })),
  ].sort((a, b) => String(b.at).localeCompare(String(a.at)));
  const tr = c.transcript || [];
  dlg.innerHTML = `<div class="mh"><div><h2 style="display:flex;gap:8px;align-items:center">${dirIcon(c)} ${esc(KIND[c.kind] || c.kind)} · ${esc(personaName(c.persona))} ${chip(c.outcome)}</h2>
      <div class="muted small">${esc(when(c.started_at))}${c.talked ? ` · ${secs(c.duration_secs)} мин` : " · без разговор"}${c.attempt ? ` · опит ${c.attempt}` : ""}${c.manual ? " · „📞 Обади се“" : ""}</div></div>
      <div class="row" style="gap:6px">${c.attention ? `<button class="btn" id="cDone">✓ Готово</button>` : c.handled_at ? `<span class="kc-chip good" title="${esc(c.handled_by || "")}">прегледан</span>` : ""}<button class="btn" data-close>✕</button></div></div>
    <div class="mb">
      <div class="col">
        ${c.reasons?.length ? `<div class="note warnnote">⚠ ${esc(c.reasons.join(" · "))}</div>` : ""}
        ${c.audio ? `<audio controls preload="none" id="cAudio" src="/api/calls/${c.id}/audio"></audio>` : c.talked ? `<div class="muted small">${c.has_audio ? "Записът се пуска през агента – той не е свързан." : "Няма запис – ElevenLabs не е запазил звука на този разговор."}</div>` : ""}
        ${c.summary ? `<div><div class="kc-sub">Резюме</div><div>${esc(c.summary)}</div></div>` : ""}
        <div><div class="kc-sub">Разговорът${tr.length ? ` <span class="muted">(${num(tr.length)} реплики${c.audio ? " · клик върху реплика пуска записа оттам" : ""})</span>` : ""}</div>
          ${tr.length ? `<div class="kc-tr" id="cTr">${tr.map((m, i) => `<div class="kc-msg ${m.r === "c" ? "c" : "a"}${c.audio && m.s != null ? " seek" : ""}" data-i="${i}" data-s="${m.s ?? ""}"><div class="w">${m.r === "c" ? "Клиент" : esc(personaName(c.persona))}${m.s != null ? ` · ${secs(m.s)}` : ""}</div><div class="t">${esc(spoken(m.t))}</div></div>`).join("")}</div>` : `<div class="muted small">${c.talked ? "Стенограмата не е запазена (пазят се 90 дни)." : "Клиентът не вдигна – няма разговор."}</div>`}
        </div>
      </div>
      <div class="col">
        <div><div class="kc-sub">Клиент и поръчка</div><dl class="kc-facts">
          <dt>Клиент</dt><dd>${esc(c.name || "–")}</dd>
          <dt>Телефон</dt><dd>${c.phone ? `<a href="tel:${esc(c.phone)}">${esc(c.phone)}</a>` : "–"}</dd>
          ${c.order_id ? `<dt>Поръчка</dt><dd><a href="/poruchka/?id=${c.order_id}">№ ${esc(c.o_no || c.order_no)}</a> · ${esc(ONE[c.o_stage] || c.o_stage || "")}${c.o_total ? ` · ${eur(c.o_total)}` : ""}</dd>` : c.order_no ? `<dt>Поръчка</dt><dd>№ ${esc(c.order_no)}</dd>` : ""}
          ${c.shop_label || c.shop ? `<dt>Магазин</dt><dd>${esc(c.shop_label || c.shop)}</dd>` : ""}
          ${c.upsell ? `<dt>Ъпсел</dt><dd>${esc({ one_box: "1 кутия лепенки", two_boxes: "2 кутии лепенки", declined: "предложен, отказан", none: "не е предлаган" }[c.upsell] || c.upsell)}${c.upsell_eur ? ` · <b>+${eur(c.upsell_eur)}</b>` : ""}</dd>` : ""}
          ${c.sale_eur ? `<dt>Продажба</dt><dd><b>${eur(c.sale_eur)}</b>${c.sale?.kind === "phone_order" ? " (поръчка по телефона)" : c.sale?.pack ? ` (${esc(c.sale.text || `пакет ${c.sale.pack}`)})` : ""}</dd>` : ""}
          ${c.flags?.callback_due ? `<dt>Да звъннем</dt><dd>${esc(when(c.flags.callback_due))}</dd>` : ""}
          ${c.cost ? `<dt>Цена</dt><dd>${num(Math.round(c.cost))} кредита ElevenLabs</dd>` : ""}
        </dl></div>
        ${fields.length ? `<div><div class="kc-sub">Какво записа агентът</div><dl class="kc-facts">${fields.map(([k, v]) => `<dt>${esc(fieldName(k))}</dt><dd>${esc(v === true ? "да" : String(v))}</dd>`).join("")}</dl></div>` : ""}
        ${rv ? `<div><div class="kc-sub">Оценка на разговора (AI)</div>${scoreRow("Естествено", rv.natural)}${scoreRow("Ясно", rv.clear)}${scoreRow("Вярно", rv.correct)}
            ${(rv.issues || []).map((i) => `<div class="kc-issue" style="margin-top:6px"><span class="kc-chip warn">${esc(ISSUE[i.kind] || i.kind)}</span> ${i.quote ? `<q>${esc(i.quote)}</q>` : ""}${i.fix ? `<div class="fix">→ ${esc(i.fix)}</div>` : ""}</div>`).join("")}
            ${(rv.good || []).map((g) => `<div class="small ok" style="margin-top:4px">✓ ${esc(g)}</div>`).join("")}</div>` : ""}
        ${timeline.length ? `<div><div class="kc-sub">Други обаждания и SMS до този клиент</div><ul class="kc-timeline">${timeline.slice(0, 20).map((x) => `<li${x.id ? ` data-open="${x.id}" style="cursor:pointer"` : ""}><span class="at">${esc(when(x.at))}</span><span>${x.html}</span></li>`).join("")}</ul></div>` : ""}
      </div>
    </div>`;
  dlg.querySelector("[data-close]").onclick = () => dlg.close();
  dlg.querySelectorAll("[data-open]").forEach((li) => (li.onclick = () => openCall(Number(li.dataset.open))));
  $("cDone")?.addEventListener("click", async () => {
    try { await api(`/api/calls/${c.id}/handled`, { method: "POST", body: { handled: true } }); }
    catch (e) { alert(e.message); return; }
    dlg.close();
    if (st.tab === "supervisor") return loadAll();
    refreshAttention();
    if (st.tab === "namesa") render();
  });
  // The recording follows the transcript: a click on a line plays from there, the line being said is marked.
  const audio = $("cAudio");
  if (audio && tr.length) {
    const box = $("cTr");
    box.querySelectorAll(".kc-msg.seek").forEach((el) =>
      el.addEventListener("click", () => {
        audio.currentTime = Math.max(0, Number(el.dataset.s) - 0.3);
        audio.play().catch(() => {});
      }),
    );
    let cur = -1;
    audio.addEventListener("timeupdate", () => {
      const t = audio.currentTime;
      let i = -1;
      tr.forEach((m, k) => m.s != null && m.s <= t + 0.2 && (i = k));
      if (i === cur) return;
      box.querySelector(".kc-msg.now")?.classList.remove("now");
      cur = i;
      const el = box.querySelector(`.kc-msg[data-i="${i}"]`);
      if (el) {
        el.classList.add("now");
        el.scrollIntoView({ block: "nearest" });
      }
    });
    audio.addEventListener("error", () => audio.replaceWith(Object.assign(document.createElement("div"), { className: "muted small", textContent: "Записът не е наличен (ElevenLabs пази записите ограничено време)." })));
  }
}

// ---------- SMS ----------
async function renderSms() {
  if (!$("smsBox")) {
    $("view").innerHTML = `<section class="kc-tiles" id="smsTiles"></section>
      <section class="card stack" id="smsBox">
        <div class="filters">
          <input type="search" id="sq" placeholder="Име, телефон, № на поръчка или текст" style="flex:1 1 260px">
          <div class="seg" id="stype"><button type="button" data-v="" class="on">Всички</button><button type="button" data-v="auto">Автоматични</button><button type="button" data-v="manual">Ръчни</button><button type="button" data-v="cart">Колички</button></div>
        </div>
        <div id="slist"></div>
        <p class="muted small" style="margin:0">Тук се вижда историята на изходящите SMS от OrderDesk. Известията от BigArena се отчитат отделно.</p>
      </section>`;
    $("sq").value = st.smsQ;
    let t;
    $("sq").oninput = () => {
      clearTimeout(t);
      t = setTimeout(() => ((st.smsQ = $("sq").value.trim()), (st.smsPage = 0), loadSms()), 300);
    };
    $("stype").onclick = (e) => {
      const b = e.target.closest("button");
      if (!b) return;
      st.smsType = b.dataset.v;
      st.smsPage = 0;
      loadSms();
    };
  }
  await loadSms();
}

async function loadSms() {
  for (const b of $("stype").querySelectorAll("button")) b.classList.toggle("on", b.dataset.v === st.smsType);
  const seq = loadingSequence;
  const d = await api(`/api/calls/sms?${params({ type: st.smsType, q: st.smsQ, page: st.smsPage })}`);
  if (st.tab !== "sms" || seq !== loadingSequence) return;
  $("nSms").textContent = d.totals.sent ? num(d.totals.sent) : "";
  const types = Object.entries(d.byType).sort((a, b) => b[1].n - a[1].n);
  $("smsTiles").innerHTML = [
    tile("Изпратени", num(d.totals.sent), `${num(d.totals.parts)} части`),
    tile("Неуспешни", num(d.totals.failed), d.totals.failed ? "виж причината в списъка" : "всички са тръгнали"),
    tile("Цена ≈", eur(d.totals.cost, true), `Mobica и SMSAPI по тарифа · Zadarma по отчет`),
    tile("По вид", types.length ? types.slice(0, 3).map(([, v]) => `${esc(v.label)} <b>${num(v.n)}</b>`).join("<br>") : "–"),
  ].join("");
  const list = d.sms;
  $("slist").innerHTML = list.length
    ? `<div class="scroll"><table class="tbl kc-tbl"><thead><tr><th>Кога</th><th>Вид</th><th>Клиент</th><th>Поръчка</th><th>Текст</th><th class="r">Части</th><th>Статус</th></tr></thead><tbody>
      ${list
        .map(
          (x) => `<tr><td style="white-space:nowrap">${esc(when(x.at))}<div class="muted small">${esc(x.who || "")}</div></td>
          <td><span class="kc-chip ${x.type === "manual" ? "" : x.type.startsWith("cart") ? "warn" : "blue"}">${esc(x.label)}</span></td>
          <td><b>${esc(x.name || "–")}</b><div class="muted small">${esc(x.phone)}</div></td>
          <td>${x.order_id ? `<a href="/poruchka/?id=${x.order_id}">№ ${esc(x.order_no || x.order_id)}</a>` : "–"}</td>
          <td><div class="kc-smstext">${esc(x.text)}</div></td>
          <td class="r">${x.ok ? num(x.parts) : "–"}</td>
          <td>${x.provider==="mobica" && x.status==="unknown" ? '<span class="kc-chip warn">Провери в Mobica</span>' :
            x.provider==="mobica" && x.ok ? `<span class="kc-chip good">Приет от Mobica</span><div class="muted small">≈ ${Number(x.cost).toFixed(3).replace(".",",")} €</div>` :
            x.provider==="zadarma" && x.status==="unknown" ? '<span class="kc-chip warn">Провери в Zadarma</span>' : x.ok ? (x.provider==="zadarma" ? `<span class="kc-chip good">Приет от Zadarma</span><div class="muted small">${eur(x.cost,true)}</div>` : `<span class="kc-chip good">изпратен</span>`) : `<span class="kc-chip bad" title="${esc(x.error)}">не е изпратен</span><div class="muted small">${esc(x.error.slice(0, 120))}</div>`}</td></tr>`,
        )
        .join("")}</tbody></table></div>
      <div class="row spread small" style="margin-top:8px"><span class="muted">страница ${d.page + 1}</span><span class="row" style="gap:6px"><button class="btn sm" id="sPrev" ${d.page ? "" : "disabled"}>‹ Назад</button><button class="btn sm" id="sNext" ${list.length === 50 ? "" : "disabled"}>Напред ›</button></span></div>`
    : `<div class="kc-empty">Няма SMS за периода${st.smsType || st.smsQ ? " по тези филтри" : ""}.</div>`;
  $("sPrev") && ($("sPrev").onclick = () => ((st.smsPage = Math.max(0, st.smsPage - 1)), loadSms()));
  $("sNext") && ($("sNext").onclick = () => ((st.smsPage += 1), loadSms()));
}

// ---------- Ъпсел ----------
async function renderUpsell() {
  const u = stats.upsell;
  const byP = Object.entries(u.byPersona).filter(([, v]) => v.offered || v.calls);
  const byS = Object.entries(u.byShop).filter(([, v]) => v.offered);
  const seq = loadingSequence;
  const list = await api(`/api/calls?${params({ res: "upsell" })}`);
  if (st.tab !== "upsel" || seq !== loadingSequence) return;
  $("view").innerHTML = `
    <section class="kc-tiles">
      ${tile("Предложен", num(u.offered), "в разговорите, в които клиентът говори")}
      ${tile("Приет", num(u.accepted), `${pctTxt(u.acceptRate)} от предложените`)}
      ${tile("Донесе", u.eur ? `+${eur(u.eur)}` : "–", "отгоре на поръчките")}
      ${tile("От потвърдените", pctTxt(u.attachRate), `${num(u.byKind.confirm?.accepted || 0)} от ${num(u.confirmedCalls)} потвърдени поръчки са с ъпсел`)}
    </section>
    <div class="kc-grid">
      <section class="card"><h2>По глас</h2>${
        byP.length
          ? `<table class="tbl"><thead><tr><th>Глас</th><th class="r">Предложен</th><th class="r">Приет</th><th class="r">%</th><th class="r">Донесе</th></tr></thead><tbody>${byP
              .map(([k, v]) => `<tr><td><b>${esc(personaName(k))}</b></td><td class="r">${num(v.offered)}</td><td class="r">${num(v.accepted)}</td><td class="r">${pctTxt(share(v.accepted, v.offered))}</td><td class="r">${v.eur ? eur(v.eur) : "–"}</td></tr>`)
              .join("")}</tbody></table>`
          : `<div class="muted small">Няма данни.</div>`
      }</section>
      <section class="card"><h2>По магазин</h2>${
        byS.length
          ? `<table class="tbl"><thead><tr><th>Магазин</th><th class="r">Предложен</th><th class="r">Приет</th><th class="r">%</th><th class="r">Донесе</th></tr></thead><tbody>${byS
              .map(([k, v]) => `<tr><td><b>${esc(shopLabel[k] || k)}</b></td><td class="r">${num(v.offered)}</td><td class="r">${num(v.accepted)}</td><td class="r">${pctTxt(share(v.accepted, v.offered))}</td><td class="r">${v.eur ? eur(v.eur) : "–"}</td></tr>`)
              .join("")}</tbody></table>`
          : `<div class="muted small">Няма данни.</div>`
      }</section>
    </div>
    <section class="card stack"><h2>Разговорите с ъпсел</h2>${callTable(list.calls, { empty: "Няма приет ъпсел в периода." })}</section>
    <p class="muted small">Ъпселът при потвърждение е кутия билкови лепенки (цената е от ценоразписа на агента, не от AI). „Предложен“ се брои, когато агентът го е предложил или клиентът е отказал; ако клиентът вече има лепенки в поръчката, агентът не предлага.</p>`;
  bindRows($("view"));
}

// ---------- Повторни поръчки ----------
async function renderRepeat() {
  const f = stats.feedback;
  const seq = loadingSequence;
  const list = await api(`/api/calls?${params({ kind: "feedback", res: "talked" })}`);
  if (st.tab !== "povtorni" || seq !== loadingSequence) return;
  const conv = f.conversion ?? 0;
  const [g1, g2] = f.goal;
  const scale = Math.max(40, g2 + 10, conv + 5);
  const satBars = f.satDist.map((n, i) => [`${"★".repeat(i + 1)}`, n]).reverse();
  const outcomes = Object.entries(f.outcomes).filter(([k]) => k !== "—").sort((a, b) => b[1] - a[1]);
  $("view").innerHTML = `
    <section class="kc-tiles">
      ${tile("Обаждания", num(f.calls), `говорили ${num(f.talked)}`)}
      ${tile("Поръчаха отново", num(f.reorders), f.saleEur ? `за <b>${eur(f.saleEur)}</b>` : "")}
      ${tile("Конверсия", pctTxt(f.conversion), `от ${num(f.reachable)} разговора с клиента · цел ${g1}–${g2}%`)}
      ${tile("Доволни", f.satisfaction ? `${avg(f.satisfaction)} / 5` : "–", f.satN ? `от ${num(f.satN)} оценки` : "няма оценки")}
      ${tile("Не искат обаждания", num(f.doNotCall), f.sideEffects ? `<span class="err">нежелана реакция: ${num(f.sideEffects)}</span>` : "")}
    </section>
    <section class="card"><h2>Спрямо целта</h2>
      <div class="kc-goal"><span class="fill" style="width:${(100 * conv) / scale}%"></span><span class="band" style="left:${(100 * g1) / scale}%;width:${(100 * (g2 - g1)) / scale}%"></span></div>
      <div class="row spread small muted"><span>0%</span><span>цел ${g1}–${g2}%</span><span>${Math.round(scale)}%</span></div>
      <p class="small" style="margin:8px 0 0">${f.reachable ? (conv >= g1 ? `<span class="ok">Целта е стигната: ${pctTxt(conv)} от разговорите завършват с поръчка.</span>` : `${pctTxt(conv)} от разговорите завършват с поръчка – още ${Math.max(0, Math.ceil(((g1 / 100) * f.reachable - f.reorders)))} поръчки до ${g1}%.`) : "Няма разговори с клиенти в периода."}</p>
    </section>
    <div class="kc-grid">
      <section class="card"><h2>Резултати</h2>${bars(outcomes, { total: f.calls, label: (k) => chip(k), cls: (k) => outcome(k)[1] })}</section>
      <section class="card"><h2>Колко са доволни</h2>${f.satN ? bars(satBars, { total: f.satN, cls: (k) => (k.length >= 4 ? "good" : k.length <= 2 ? "bad" : "warn") }) : `<div class="muted small">Няма оценки.</div>`}
        ${f.reasons.length ? `<h2 style="margin-top:16px">Защо не поръчват</h2><ul class="small" style="margin:0;padding-left:18px">${f.reasons.map(([r, n]) => `<li>${esc(r)}${n > 1 ? ` <span class="muted">×${n}</span>` : ""}</li>`).join("")}</ul>` : ""}</section>
    </div>
    <section class="card"><h2>Обещани обаждания</h2>${
      f.callbacks.length
        ? `<table class="tbl kc-tbl"><thead><tr><th>Кога</th><th>Клиент</th><th>Поръчка</th><th>Какво каза</th><th>Глас</th></tr></thead><tbody>${f.callbacks
            .map((x) => `<tr class="click" data-id="${x.id}"><td style="white-space:nowrap"><b>${esc(when(x.due))}</b></td><td>${esc(x.name || "–")}</td><td>${x.order_no ? `№ ${esc(x.order_no)}` : "–"}</td><td>${esc(x.said || "–")}</td><td>${esc(personaName(x.persona))}</td></tr>`)
            .join("")}</tbody></table><p class="muted small" style="margin:8px 0 0">В този ден агентът звъни сам, в часовете за обратна връзка.</p>`
        : `<div class="muted small">Няма обещани обаждания напред.</div>`
    }</section>
    <section class="card stack"><h2>Разговорите</h2>${callTable(list.calls, { empty: "Няма разговори за обратна връзка в периода." })}</section>`;
  bindRows($("view"));
}

// ---------- Качество ----------
async function renderQuality() {
  const qy = stats.quality;
  const seq = loadingSequence;
  const low = await api(`/api/calls?${params({ reviewed: "low" })}`);
  if (st.tab !== "kachestvo" || seq !== loadingSequence) return;
  $("view").innerHTML = `
    <section class="kc-tiles">
      ${tile("Оценени разговори", num(qy.reviewed), "оценява ги Claude след всеки разговор")}
      ${tile("Естествено", qy.natural ? `${avg(qy.natural)} / 5` : "–", "звучи ли като жив човек")}
      ${tile("Ясно", qy.clear ? `${avg(qy.clear)} / 5` : "–", "по едно нещо, без излишни думи")}
      ${tile("Вярно", qy.correct ? `${avg(qy.correct)} / 5` : "–", "факти, суми и правила")}
      ${tile("За преглед", num(stats.total.attention), "Отворени сигнали за този период", "supervisor")}
    </section>
    <div class="kc-grid">
      <section class="card"><h2>Най-чести грешки</h2>${bars(qy.issues, { label: (k) => esc(ISSUE[k] || k), cls: (k) => (["wrong_fact", "health_claim", "pushy"].includes(k) ? "bad" : "warn") })}
        <p class="muted small" style="margin:10px 0 0">Правилата се одобряват в Telegram. За потвърждение се използва /urok_N, а за обратна връзка /da_N.</p></section>
      <section class="card"><h2>Примери: какво каза и как трябваше</h2>${
        qy.examples.length
          ? qy.examples.map((x) => `<div class="kc-issue" data-id="${x.id}" style="cursor:pointer;margin-bottom:8px"><span class="kc-chip warn">${esc(ISSUE[x.kind] || x.kind)}</span> <span class="muted small">${esc(personaName(x.persona))} · ${esc(when(x.at))}</span>${x.quote ? `<div><q>${esc(x.quote)}</q></div>` : ""}${x.fix ? `<div class="fix">→ ${esc(x.fix)}</div>` : ""}</div>`).join("")
          : `<div class="muted small">Няма грешки в периода.</div>`
      }</section>
    </div>
    <section class="card stack"><h2>Разговори с оценка 3 или по-ниска</h2>${callTable(low.calls, { empty: "Няма разговори с ниска оценка." })}</section>`;
  bindGo();
  bindRows($("view"));
  $("view").querySelectorAll(".kc-issue[data-id]").forEach((el) => (el.onclick = () => openCall(Number(el.dataset.id))));
}

// ---------- Нужна намеса ----------
async function renderAttention() {
  // The last 30 days, whatever the period above: these wait for a person.
  const seq = loadingSequence;
  const d = await api(`/api/calls?${new URLSearchParams({ attention: "1", from: P.d30.from, to: P.d30.to, ...(st.shop ? { shop: st.shop } : {}) })}`);
  if (st.tab !== "namesa" || seq !== loadingSequence) return;
  $("view").innerHTML = `<section class="card stack"><div class="row spread"><h2>Разговори, които чакат човек</h2><span class="muted small">последните 30 дни</span></div>
    <p class="muted small" style="margin:0">Тук идват разговорите, в които клиентът иска човек, спомена нежелана реакция или оплакване, резултатът не е ясен, агентът може да е нарушил правило или разговорът е с ниска оценка. „Готово“ го маха от списъка и от звънчето.</p>
    ${callTable(d.calls, { empty: "Няма нищо за преглед. 👍", handled: true })}</section>`;
  bindRows($("view"));
}

// ---------- the history from ElevenLabs ----------
async function pullHistory() {
  const btns = [$("history"), $("history2")].filter(Boolean);
  btns.forEach((b) => ((b.disabled = true), (b.textContent = "Тегля…")));
  let cursor = null;
  let saved = 0;
  let added = 0;
  try {
    for (let i = 0; i < 60; i++) {
      const r = await api("/api/calls/history", { method: "POST", body: { cursor, days: 60 } });
      saved += r.saved;
      added += r.added;
      btns.forEach((b) => (b.textContent = `Тегля… ${num(saved)}`));
      if (r.done) break;
      cursor = r.next_cursor;
    }
    alert(`Готово: ${num(saved)} разговора, ${num(added)} нови.`);
  } catch (e) {
    alert(e.message);
  }
  btns.forEach((b) => ((b.disabled = false), (b.textContent = "Изтегли историята")));
  loadAll();
}
$("history").onclick = pullHistory;

for (const b of $("tabs").querySelectorAll("button")) b.classList.toggle("on", b.dataset.tab === st.tab);
await loadShops();
await loadAll();

import { managerChat } from "./manager-chat.js";
managerChat({user,api,openCall,scope:()=>({
  label:($("shop").selectedOptions[0]?.textContent || "Всички магазини")+" · "+rangeLabel(st.from,st.to),
  params:{area:"calls",shop:st.shop,from:st.from,to:st.to}
})});
