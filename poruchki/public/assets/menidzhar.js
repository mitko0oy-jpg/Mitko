import {parseRoute, navMarkup, cancelFocus, viewFocus} from "./focus-dashboard.js";
import {financePanel} from "./ad-finance.js";
import {rolePill,controlDialog,roles} from "./pilot-desk.js";
// Рекламен мениджър: Meta рекламите в OrderDesk – табло с решенията, реклами (банерите като галерия), автопилот
// (нови реклами от kie.ai по плана на Claude – avtopilot.js), печалба (колко може да струва поръчка – pechalba.js), лендинги (тестове A/B на страниците – lendingi.js), цели и правила, нови реклами, дневник, AI анализ и
// връзката с Meta. Данните: /api/ads/* (functions/ads.mts).
import { api, esc, eur, num, shell, when, ago, qs, setQs } from "./app.js";
import { viewAvtopilot } from "./avtopilot.js";
import { viewLendingi } from "./lendingi.js";
import { viewPechalba } from "./pechalba.js";
import { viewSignal } from "./signal.js";

const $ = (id) => document.getElementById(id);
const me = await shell("menidzhar");
const admin = me.role === "admin";

const PERIODS = [
  [1, "Днес"],
  [3, "3 дни"],
  [7, "7 дни"],
  [14, "14 дни"],
  [30, "30 дни"],
];
const MODE = {
  manual: { t: "Ръчен", d: "Показва какво да се направи – ти натискаш бутоните." },
  semi: { t: "С одобрение", d: "Подготвя действията на всеки няколко часа – ти ги одобряваш с един клик. Известие в Telegram." },
  auto: { t: "Автономен", d: "Сам спира, пуска и сменя бюджетите няколко пъти на ден, за да стигне целите – в границите, които си задал. Действията се записват в Дневника." },
};
const KIND = { pause: "Спри", activate: "Пусни", budget: "Бюджет", launch_draft: "Нова реклама", swap: "Смяна на уморена", need_creatives: "Нужни криейтиви", copy: "Копие", rename: "Ново име", replace: "Нов банер" };
// Tabs that show the numbers of the report (the period buttons are shown for them).
const WITH_REPORT = ["otchet", "reklami"];
const CTA = [
  ["ORDER_NOW", "Поръчай сега"],
  ["SHOP_NOW", "Пазарувай"],
  ["BUY_NOW", "Купи сега"],
  ["GET_OFFER", "Вземи офертата"],
  ["LEARN_MORE", "Научи повече"],
];
const LANGS = [
  ["bg", "български"],
  ["sk", "словашки"],
  ["hu", "унгарски"],
  ["sl", "словенски"],
  ["cs", "чешки"],
  ["pl", "полски"],
  ["ro", "румънски"],
  ["el", "гръцки"],
  ["hr", "хърватски"],
  ["en", "английски"],
];

const st = {
  ...parseRoute(location.hash,admin),
  acc: qs().get("a") || localStorage.getItem("am-acc") || "",
  days: Number(qs().get("d")) || 3,
  onlyOn: localStorage.getItem("am-all") !== "1",
  open: new Set(JSON.parse(localStorage.getItem("am-open") || "[]")),
  ov: null,
  rep: null,
};

const f2 = (n) => (n == null ? "–" : String(Math.round(n * 100) / 100).replace(".", ","));
const money = (n) => (n == null ? "–" : eur(n, true));
const pctTxt = (n) => (n == null ? "–" : `${f2(n)}%`);
let toastT;
function toast(text, bad = false) {
  let t = document.querySelector(".wbtoast");
  if (!t) {
    t = document.createElement("div");
    t.className = "wbtoast";
    t.setAttribute("role", "status");
    document.body.append(t);
  }
  t.style.borderColor = bad ? "var(--bad)" : "";
  t.innerHTML = `<div class="msg">${esc(text)}</div><button class="iconbtn" type="button" aria-label="Затвори">✕</button>`;
  t.querySelector("button").onclick = () => t.remove();
  clearTimeout(toastT);
  toastT = setTimeout(() => t.remove(), bad ? 9000 : 4500);
}
async function busy(btn, fn) {
  const old = btn?.textContent;
  if (btn) {
    btn.disabled = true;
    btn.textContent = "…";
  }
  try {
    return await fn();
  } catch (e) {
    toast(e.message, true);
    return null;
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.textContent = old;
    }
  }
}
function dialog(html) {
  const d = document.createElement("dialog");
  d.className = "modal";
  d.innerHTML = html;
  document.body.append(d);
  d.addEventListener("close", () => d.remove());
  d.showModal();
  return d;
}

// ---------- head ----------

function renderTabs() {
  const {nav,trail} = navMarkup(st);
  $("tabs").innerHTML = nav;
  $("focusTrail").hidden = !trail;
  $("focusTrail").innerHTML = trail;
  $("app").dataset.focus = st.tab === "avtopilot" && st.pilotPanel !== "home" ? "panel" : st.tab;
}
window.addEventListener("hashchange", () => {
  const route = parseRoute(location.hash,admin);
  if (route.tab !== "avtopilot" || route.pilotPanel !== "audit") st.auditFocus = null;
  if (route.tab === st.tab && route.pilotPanel === st.pilotPanel) return;
  if (route.tab === "otchet" && st.tab === "tablo" && st.inboxDays) {
    st.days = st.inboxDays;
    setQs({d:st.days});
  }
  if (WITH_REPORT.includes(route.tab)) st.rep = null;
  Object.assign(st,route);
  render();
  window.scrollTo(0,0);
});

function renderHead() {
  const accs = st.ov?.accounts || [];
  const managed = accs.filter((a) => a.managed);
  const list = managed.length ? managed : accs;
  if (st.acc && !accs.some((a) => a.id === st.acc)) st.acc = "";
  if (!st.acc && list.length) st.acc = list[0].id;
  $("acc").hidden = !accs.length;
  $("acc").innerHTML = accs
    .map((a) => `<option value="${esc(a.id)}"${a.id === st.acc ? " selected" : ""}>${esc(a.name)}${a.managed ? "" : " (не се управлява)"}</option>`)
    .join("");
  $("period").hidden = !accs.length || !WITH_REPORT.includes(st.tab);
  $("period").innerHTML = PERIODS.map(([d, t]) => `<button type="button" data-d="${d}" class="${st.days === d ? "on" : ""}">${t}</button>`).join("");
  $("syncBtn").hidden = !accs.length || !admin || ["tablo","analizi","pregled"].includes(st.tab);
  const acc = accs.find((a) => a.id === st.acc);
  $("modeTag").hidden = !acc || ["tablo","analizi","nastroiki","pregled"].includes(st.tab);
  if (acc) {
    $("modeTag").className = `am-mode ${acc.mode}`;
    $("modeTag").textContent = MODE[acc.mode].t;
  }
}
$("acc").onchange = () => selectAccount($("acc").value);
function selectAccount(id) {
  if (id === st.acc || !st.ov.accounts.some(a=>a.id===id)) return;
  st.acc = id;
  st.inboxDays = null;
  st.auditFocus = null;
  st.nova = null;
  st.novaAi = null;
  st.newAdset = "";
  st.rk.sel.clear(); st.rk.camp="";
  localStorage.setItem("am-acc", st.acc);
  setQs({ a: st.acc });
  st.rep = null;
  render();
}
$("period").onclick = (e) => {
  const b = e.target.closest("button[data-d]");
  if (!b) return;
  st.days = Number(b.dataset.d);
  setQs({ d: st.days });
  renderHead();
  loadReport();
};
$("syncBtn").onclick = (e) => busy(e.currentTarget, sync);
async function sync() {
    if (!admin) return;
    const selected=st.acc;
    const r = await api("/api/ads/sync", { method: "POST", body: { account: selected } });
    const x = r[selected];
    if (!x || x.error || r.error) toast(x?.error||r.error||"Няма потвърдено обновяване. Провери връзката с Meta.", true);
    else toast(`Обновено от Meta: ${num(x?.ads || 0)} реклами, ${num(x?.stats || 0)} реда с числа.`);
    if (selected !== st.acc) return;
    st.freshInbox = true;
    st.rep = null;
    await loadOverview();
    await loadReport();
}

// ---------- data ----------

async function loadOverview() {
  st.ov = await api("/api/ads");
  renderHead();
}
/** The numbers of the account. `quiet`: the page stays as it is while they come (after a switch or a copy – the
 * place on the page is kept). */
let requestNumber=0;
function dataWarning(r){
  const at=Date.parse(r.account.synced_at||"");
  if(!r.account.last_error&&Number.isFinite(at)&&Date.now()-at<=10800000)return "";
  const time=Number.isFinite(at)?new Date(at).toLocaleString("bg-BG",{timeZone:"Europe/Sofia"}):"няма успешна синхронизация";
  return `<div role="alert" class="note err"><b>Непълни данни · печалбата е предварителна.</b> Последни данни от Meta · ${esc(time)} · ${esc(r.account.last_error||"Нужно е обновяване.")} Новите решения са задържани.</div>`;
}
async function loadReport(quiet = false) {
  if (!st.acc || !WITH_REPORT.includes(st.tab)) return render();
  if (!quiet) $("view").innerHTML = `<div class="loading muted">Зареждам…</div>`;
  const {acc:id,days}=st;
  const n=++requestNumber;
  const current=()=>n===requestNumber && st.acc===id && st.days===days && WITH_REPORT.includes(st.tab);
  try {
    const report = await api(`/api/ads/report?account=${encodeURIComponent(id)}&days=${days}`);
    if(!current())return;
    report.readDay=new Date().toLocaleDateString("en-CA",{timeZone:"Europe/Sofia"});
    st.rep=report;
  } catch (e) {
    if(!current())return;
    if(st.rep?.account?.id===id && st.rep.days===days && st.rep.readDay===new Date().toLocaleDateString("en-CA",{timeZone:"Europe/Sofia"})){
      st.rep={...st.rep,account:{...st.rep.account,last_error:"Грешка при четене на отчета. Виждаш последните налични данни."},actions:[],proposals:[]};
      return render();
    }
    st.rep = null;
    $("view").innerHTML = `<div class="card err">${esc(e.message)}</div>`;
    return;
  }
  render();
}

function render() {
  cancelFocus();
  renderTabs();
  renderHead();
  const ov = st.ov;
  if (!ov) return;
  if ((!ov.connected || !ov.accounts.length) && (st.tab !== "vruzka" || !admin)) {
    $("view").innerHTML = `<section class="card stack"><h2>${ov.connected ? "Няма достъпни рекламни профили" : "Свържи OrderDesk с Meta"}</h2>
      <p>${!admin ? "Помоли администратора да свърже рекламен профил." : ov.connected ? "Дай достъп до профила в Business Manager и обнови връзката." : "Свържи профила си, за да виждаш предложения и резултати тук."}</p>
      ${admin ? '<div><a class="btn primary" href="#vruzka">Връзка с Meta</a></div>' : ""}</section>`;
    return;
  }
  if (["tablo","analizi","nastroiki","pregled"].includes(st.tab))
    return viewFocus({st,admin,acc,dialog,toast,busy,money,render,selectAccount,sync,setMode,refreshControl});
  ({ otchet: viewTablo, pechalba: viewPf, reklami: viewReklami, avtopilot: viewAuto, lendingi: viewLp, nova: viewNova, celi: viewCeli, signal: viewSg, dnevnik: viewLog, analiz: viewAi, vruzka: viewConnect })[st.tab]();
}

// ---------- Автопилот (avtopilot.js) ----------

async function refreshControl(){
  st.rep=null;
  await loadOverview();
  render();
}

function viewAuto() {
  $("view").innerHTML = '<div class="loading muted" role="status">Зареждам…</div>';
  return viewAvtopilot({ st, admin, openPanel:key=>{location.hash="avtopilot/"+key}, refreshControl, toast, busy, dialog, money, f2, pctTxt, acc, lightbox });
}

// ---------- Печалба (pechalba.js) ----------

function viewPf() {
  return viewPechalba({ st, admin, toast, busy, money, f2, pctTxt, acc, saveGoals });
}
/** Change some goals of the account (the rest stay as they are). */
async function saveGoals(patch) {
  const p = typeof patch === "function" ? patch() : patch;
  st.ov = await api("/api/ads/settings", { method: "POST", body: { accounts: { [st.acc]: { goals: { ...acc().goals, ...p } } } } });
  st.rep = null;
}

// ---------- Сигнал към Meta (signal.js) ----------

function viewSg() {
  return viewSignal({ st, admin, toast, busy, acc });
}

// ---------- Лендинги (lendingi.js) ----------

function viewLp() {
  return viewLendingi({ st, admin, toast, busy, dialog, money, f2, pctTxt, acc });
}
/** From the landing cell (Табло → реклама): that page in Лендинги. */
function openLanding(key) {
  st.lpFocus = key;
  st.tab = "lendingi";
  history.replaceState(null, "", `${location.pathname}${location.search}#lendingi`);
  render();
}

// ---------- Табло ----------

function acc() {
  return st.ov.accounts.find((a) => a.id === st.acc);
}

function viewTablo() {
  const r = st.rep;
  if (!r || r.account.id !== st.acc) return loadReport();
  const a = acc();
  const g = r.goals;
  const t = r.totals;
  const v = $("view");
  const notManaged = !a.managed;
  const cpaCls = t.cpa == null ? "" : t.cpa <= g.targetCpa ? "ok" : t.cpa > g.maxCpa ? "err" : "";
  v.innerHTML = `
    ${notManaged ? `<div class="note">Този профил още не се управлява – данните се теглят само при „Обнови от Meta“. ${admin ? `<button class="btn sm" id="manageOn" type="button">Управлявай го</button>` : ""}</div>` : ""}
    ${dataWarning(r)}
    ${r.attribution30?.review?`<div class="note">${num(r.attribution30.review)} активни реклами са за проверка. <a id="goRoles" href="#avtopilot/flow">Виж ролите и проследяването</a></div>`:""}
    <section class="card am-modebar">
      <div class="am-modes" role="radiogroup" aria-label="Режим">${Object.entries(MODE)
        .map(([k, m]) => `<button type="button" role="radio" aria-checked="${r.mode === k}" data-mode="${k}" class="${r.mode === k ? "on " + k : ""}"${admin ? "" : " disabled"}><b>${m.t}</b></button>`)
        .join("")}</div>
      <div class="small muted am-modetxt">${esc(MODE[r.mode].d)}</div>
      ${admin && !dataWarning(r) ? `<button class="btn sm" id="runNow" type="button">${r.mode === "auto" ? "Провери и действай сега" : r.mode === "semi" ? "Подготви предложения сега" : "Преизчисли"}</button>` : ""}
    </section>
    <section class="tiles am-tiles">
      ${tile("Разход", money(t.spend), `${r.days === 1 ? "днес" : `${r.days} дни`} · ${money(r.totalBudget)}/ден бюджет · таван ${money(g.dailyCap)}`)}
      ${tile("Поръчки по модел", f2(t.conv), `${num(t.orders)} вързани в OrderDesk · Meta: ${f2(t.purchases)} · 1 покупка ≈ ${f2(r.ratio)} поръчки`)}
      ${tile("Цена по модел", `<span class="${cpaCls}">${money(t.cpa)}</span>`, `цел ${money(g.targetCpa)} · макс. ${money(g.maxCpa)}${r.profit?.on ? " (по печалба)" : ""}`)}
      ${tile("Очаквани взети пари", money(t.value), `ROAS ${f2(t.roas)}${g.targetRoas ? ` (цел ${f2(g.targetRoas)})` : ""} · взети пратки ${f2(r.collect)}% · ср. поръчка ${money(r.avgOrder)}`)}
      ${
        t.profit != null && !r.stale && r.finance && !r.finance.partial
          ? `<a class="tile" href="#pechalba"><div class="lbl">Моделна прогноза след реклама</div><div class="big ${t.profit >= 0 ? "ok" : "err"}">${money(t.profit)}</div><div class="sub">${esc(`поръчка може да струва до ${money(r.profit.be)} · ${f2(r.profit.takePct)}% взети`)}${r.profit.on ? "" : ` · <span class="${r.profit.be < g.maxCpa ? "err" : ""}">целите не са по печалба ›</span>`}</div></a>`
          : ""
      }
    </section>
    ${r.totals.unassigned?`<div class="note">${money(r.totals.unassigned)} от разхода са извън текущата структура. Сумата е включена в общия разход само веднъж.</div>`:""}
    ${r.finance?.partial?'<p class="pd-detail">При непълно проследяване скриваме прогнозата след реклама. Поръчките и цената по модел включват оценки от Meta.</p>':""}
    ${financePanel(r,admin)}
    ${r.cycle?`<section class="card stack"><strong>Преглед на 72 часа · ${esc(r.from)} – ${esc(r.to)}</strong><div>Три завършени дни по София. Пазим новите и входящите реклами и техните бюджети. При несигурно проследяване първо провери данните. Увеличение се предлага само при достатъчно приключили поръчки и положителен резултат при повече връщания.</div><div class="muted small">Промените изискват одобрение. Числата се обновяват отделно.</div></section>`:""}
    ${chart(r.daily)}
    ${r.blocked?.length ? `<details class="card"><summary>Задържани от правилата · ${num(r.blocked.length)}</summary>
      ${r.blocked.map(x=>`<p><b>${esc(x.name)}</b> · ${esc(x.reason)}</p>`).join("")}</details>` : ""}
    <details class="card"><summary>Подробни предложения и действия</summary><div id="todo" class="stack"></div></details>
    <section class="card stack">
      <div class="row spread"><h2>Кампании › ад сетове › реклами</h2>
        <label class="am-chk small"><input type="checkbox" id="onlyOn"${st.onlyOn ? " checked" : ""}> само работещите</label></div>
      <div class="scroll" id="tree"></div>
      <p class="muted small" style="margin:0">„Поръчки“ са реалните от OrderDesk (без отказани и дублирани), вързани с рекламата през utm параметрите; където рекламата няма такива, се ползват покупките от Meta × ${f2(r.ratio)} (колко реални поръчки е значела една покупка на Meta в този профил за 14 дни) – отбелязано с „≈“. Лендинг: % поръчали от хората от Meta (средно ${pctTxt(r.medianConv)}) и колко надолу скролват (Clarity).</p>
    </section>`;
  renderTodo();
  renderTree();
  v.querySelectorAll("[data-mode]").forEach((b) => (b.onclick = () => setMode(b.dataset.mode)));
  $("onlyOn").onchange = () => {
    st.onlyOn = $("onlyOn").checked;
    localStorage.setItem("am-all", st.onlyOn ? "0" : "1");
    renderTree();
  };
  if ($("runNow"))
    $("runNow").onclick = (e) =>
      busy(e.currentTarget, async () => {
        const x = await api("/api/ads/run", { method: "POST", body: { account: st.acc,expectedMode:r.mode } });
        if(x.skipped==="stale"){toast("Непълни данни. Изчакай успешно обновяване.",true);return loadReport()}
        toast(x.mode === "auto" ? `Направени: ${x.done}${x.failed ? `, неуспешни: ${x.failed}` : ""}.` : x.mode === "semi" ? `Нови предложения: ${x.proposed}.` : "Преизчислено.");
        await loadReport();
      });
  if ($("manageOn")) $("manageOn").onclick = (e) => busy(e.currentTarget, () => saveAccount({ managed: true }).then(loadReport));
}

const tile = (lbl, big, sub) => `<div class="tile" style="cursor:default"><div class="lbl">${lbl}</div><div class="big">${big}</div><div class="sub">${esc(sub)}</div></div>`;

function chart(daily) {
  if (!daily?.length) return "";
  const max = Math.max(...daily.map((d) => d.spend), 1);
  const bars = daily
    .map(
      (d) => `<div class="am-col" title="${esc(d.day)}: ${f2(d.spend)} € · покупки в Meta ${f2(d.purchases)}">
        <span class="am-cn">${d.purchases ? f2(d.purchases) : ""}</span><span class="am-cb" style="height:${Math.max(2, Math.round((d.spend / max) * 100))}%"></span>
        <span class="am-cd">${d.day.slice(8)}.${d.day.slice(5, 7)}</span></div>`,
    )
    .join("");
  return `<section class="card"><div class="row spread"><h2 style="margin:0">Разход по дни</h2><span class="muted small">до 14 дни · числото над стълба = покупки в Meta</span></div>
    <div class="am-chart" role="img" aria-label="Разход по дни">${bars}</div></section>`;
}

function renderTodo() {
  const r = st.rep;
  const box = $("todo");
  if (!admin || dataWarning(r)) {
    box.innerHTML = '<a class="btn" href="#tablo">Виж таблото</a>';
    return;
  }
  const props = r.proposals || [];
  const acts = r.actions || [];
  let html = "";
  if (r.mode === "semi") {
    html += `<div class="row spread"><h2>Чакат одобрение <span class="muted">${props.length || ""}</span></h2>${props.length && admin ? `<div class="row"><button class="btn sm" id="rejAll" type="button">Откажи всички</button><button class="btn sm primary" id="appAll" type="button">Одобри всички</button></div>` : ""}</div>`;
    html += props.length
      ? `<div class="am-acts">${props.map((p) => actRow({ ...p, from: p.before?.eur, to: p.after?.eur, name: p.object_name }, `<button class="btn sm" data-rej="${p.id}" type="button">Откажи</button><button class="btn sm primary" data-app="${p.id}" type="button">Одобри</button>`)).join("")}</div>`
      : `<div class="muted small">Няма чакащи предложения. Следващата проверка е на всеки ${f2(r.goals.checkEveryHours)} ч (между ${r.goals.hoursFrom} и ${r.goals.hoursTo} ч).</div>`;
    const extra = acts.filter((a) => a.kind === "need_creatives");
    if (extra.length) html += `<div class="am-acts">${extra.map((a) => actRow(a, `<a class="btn sm" href="#nova" data-newin="${esc(a.id)}">Нова реклама</a>`)).join("")}</div>`;
  } else {
    html += `<div class="row spread"><h2>${r.mode === "auto" ? "Възможни автоматични промени" : "Какво да се направи"} <span class="muted">${acts.length || ""}</span></h2>
      ${r.mode === "auto" ? `<span class="muted small">на всеки ${f2(r.goals.checkEveryHours)} ч, ${r.goals.hoursFrom}–${r.goals.hoursTo} ч</span>` : ""}</div>`;
    html += acts.length
      ? `<div class="am-acts">${acts
          .map((a, i) =>
            actRow(
              a,
              a.kind === "need_creatives"
                ? `<a class="btn sm" href="#nova" data-newin="${esc(a.id)}">Нова реклама</a>`
                : admin && r.mode === "manual"
                  ? `<button class="btn sm primary" data-do="${i}" type="button">Направи</button>`
                  : "",
            ),
          )
          .join("")}</div>`
      : `<div class="muted small">Всичко е според целите – няма какво да се променя сега.</div>`;
  }
  box.innerHTML = html;
  box.querySelectorAll("[data-app]").forEach((b) => (b.onclick = () => busy(b, () => api(`/api/ads/proposals/${b.dataset.app}/approve`, { method: "POST", body: {} }).then(() => toast("Направено.")).then(loadReport))));
  box.querySelectorAll("[data-rej]").forEach((b) => (b.onclick = () => busy(b, () => api(`/api/ads/proposals/${b.dataset.rej}/reject`, { method: "POST", body: {} }).then(loadReport))));
  if ($("appAll"))
    $("appAll").onclick = (e) =>
      busy(e.currentTarget, async () => {
        const x = await api("/api/ads/proposals/all", { method: "POST", body: { account: st.acc, approve: true } });
        const bad = x.results.filter((y) => y.error);
        toast(bad.length ? `Неуспешни: ${bad.length} – ${bad[0].error}` : "Всички са направени.", !!bad.length);
        await loadReport();
      });
  if ($("rejAll")) $("rejAll").onclick = (e) => busy(e.currentTarget, () => api("/api/ads/proposals/all", { method: "POST", body: { account: st.acc, approve: false } }).then(loadReport));
  box.querySelectorAll("[data-do]").forEach(
    (b) =>
      (b.onclick = () =>
        busy(b, async () => {
          const a = acts[Number(b.dataset.do)];
          if (a.kind === "launch_draft") await api(`/api/ads/drafts/${a.draftId}/launch`, { method: "POST", body: { status: "ACTIVE" } });
          else await api("/api/ads/do", { method: "POST", body: { account: st.acc, kind: a.kind, level: a.level, id: a.id, to: a.to, draftId: a.draftId, reason: a.reason, suggested:true } });
          toast("Направено.");
          await loadReport();
        })),
  );
  box.querySelectorAll("[data-newin]").forEach((b) => (b.onclick = () => (st.newAdset = b.dataset.newin)));
}

function actRow(a, buttons) {
  const what =
    a.kind === "budget"
      ? `<b>${Number(a.to) > Number(a.from) ? "⬆" : "⬇"} Бюджет</b> ${money(a.from)} → <b>${money(a.to)}</b>/ден`
      : a.kind === "pause"
        ? "<b>⏸ Спри</b>"
        : a.kind === "launch_draft"
          ? "<b>▶ Пусни нова реклама</b>"
          : a.kind === "swap"
            ? "<b>🔄 Смени уморената с нова</b>"
            : a.kind === "need_creatives"
            ? "<b>🖼 Нужни нови криейтиви</b>"
            : `<b>${esc(KIND[a.kind] || a.kind)}</b>`;
  return `<div class="am-act ${a.kind}"><div class="am-actmain"><div>${what} · ${esc(a.name || "")}</div><div class="muted small">${esc(a.reason || "")}</div></div><div class="row">${buttons}</div></div>`;
}

/** The on/off switch of a campaign, ad set or ad (Meta's own status; „работи“ also needs the parents on). */
const swHtml = (o) =>
  `<label class="am-sw" title="${o.status === "ACTIVE" ? "Пусната – натисни, за да спре" : "Спряна – натисни, за да тръгне"}"><input type="checkbox" data-sw="${esc(o.id)}" data-level="${o.level}" aria-label="${o.status === "ACTIVE" ? "Спри" : "Пусни"} ${esc(o.name)}"${o.status === "ACTIVE" ? " checked" : ""}${admin ? "" : " disabled"}><span></span></label>`;

function bindSwitches(root, after) {
  root.querySelectorAll("[data-sw]").forEach(
    (i) =>
      (i.onchange = async () => {
        const on = i.checked;
        i.disabled = true;
        try {
          await api("/api/ads/do", { method: "POST", body: { account: st.acc, kind: on ? "activate" : "pause", level: i.dataset.level, id: i.dataset.sw } });
          toast(on ? "Пусната." : "Спряна.");
          i.disabled = false;
          await (after ? after(on) : loadReport(true));
        } catch (e) {
          i.checked = !on;
          i.disabled = false;
          toast(e.message, true);
        }
      }),
  );
}

function renderTree() {
  const r = st.rep;
  const g = r.goals;
  const onlyOn = st.onlyOn;
  const cpaCls = (x) => (x.cpa == null ? "" : x.cpa <= g.targetCpa ? "ok" : x.cpa > g.maxCpa ? "err" : "");
  const sw = swHtml;
  const eff = (o) => (o.status === "ACTIVE" && !o.on ? `<span class="pill" title="${esc(o.effective)}">${esc(EFF[o.effective] || o.effective || "")}</span>` : "");
  const budget = (o) =>
    o.budget != null
      ? `<button class="linkbtn am-budget" data-budget="${esc(o.id)}" data-level="${o.level}" data-cur="${o.budget}" type="button"${admin ? "" : " disabled"}>${money(o.budget)}</button>`
      : o.lifetime != null
        ? `<span class="muted small">${money(o.lifetime)} общо</span>`
        : `<span class="muted small">${o.level === "adset" && o.cbo ? "CBO" : "–"}</span>`;
  const ordersCell = (o) =>
    `${o.estimated ? `<span title="оценка по покупките в Meta">≈</span>` : ""}<b>${f2(o.conv)}</b>${o.orders ? `<div class="muted small">${num(o.orders)} свързани${o.returned ? ` · ${num(o.returned)} върн.` : ""}</div>` : o.purchases ? `<div class="muted small">Meta ${f2(o.purchases)}</div>` : ""}`;
  const profitCell = (o) =>
    o.profit == null || st.rep.stale || !st.rep.finance || st.rep.finance.partial
      ? `<td class="r">–</td>`
      : `<td class="r ${o.profit >= 0 ? "ok" : "err"}" title="поръчки × какво оставя една поръчка − разходът (таб „Печалба“)">${money(o.profit)}${o.fate?.refusal != null ? `<div class="muted small" title="върнати пратки от поръчките ѝ за 30 дни">${pctTxt(o.fate.refusal)} върн. (${num(o.fate.taken + o.fate.returned)})</div>` : ""}</td>`;
  const cells = (o) => `<td class="r">${money(o.spend)}</td><td class="r">${ordersCell(o)}</td><td class="r ${cpaCls(o)}">${money(o.cpa)}</td>${profitCell(o)}
    <td class="r">${pctTxt(o.ctr)}</td><td class="r">${money(o.cpm)}</td>`;
  const menu = (o) =>
    admin
      ? `<button class="iconbtn" data-menu="${esc(o.id)}" data-level="${o.level}" type="button" aria-label="Още">⋮</button>`
      : "";
  const rows = [];
  for (const c of r.tree) {
    if (onlyOn && !c.on && !c.spend) continue;
    const open = st.open.has(c.id) || (!st.open.has("!" + c.id) && c.on);
    rows.push(`<tr class="am-c"><td><div class="am-name"><button class="am-tw" data-tw="${esc(c.id)}" type="button" aria-expanded="${open}">${open ? "▾" : "▸"}</button>${sw(c)}<div><b>${esc(c.name)}</b> ${eff(c)}<div class="muted small">кампания${c.budget != null || c.lifetime != null ? " · CBO" : ""}</div></div></div></td>
      <td class="r">${budget(c)}</td>${cells(c)}<td class="r">–</td><td></td><td></td><td class="r">${menu(c)}</td></tr>`);
    if (!open) continue;
    for (const s of c.adsets) {
      if (onlyOn && !s.on && !s.spend) continue;
      rows.push(`<tr class="am-s"><td><div class="am-name" style="padding-left:18px">${sw(s)}<div><b>${esc(s.name)}</b> ${eff(s)}${s.learning === "LEARNING" ? ` <span class="pill">учи се</span>` : s.learning === "FAIL" ? ` <span class="pill returned">ограничено учене</span>` : ""}
        <div class="muted small">ад сет · ${num(s.activeAds)} работещи реклами${s.activeAds < g.minActiveAds && s.on ? ` <span class="err">(цел ${g.minActiveAds})</span>` : ""}</div></div></div></td>
        <td class="r">${budget(s)}</td>${cells(s)}<td class="r">–</td><td></td><td></td><td class="r">${menu(s)}</td></tr>`);
      for (const ad of s.ads) {
        if (onlyOn && !ad.on && !ad.spend) continue;
        const lp = ad.landing;
        rows.push(`<tr class="am-a"><td><div class="am-name" style="padding-left:36px">${sw(ad)}${ad.thumb ? `<img class="am-thumb" src="${esc(ad.thumb)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : ""}<div><span>${esc(ad.name)}</span> ${eff(ad)}
          ${ad.verdict && ad.verdict.v !== "off" ? `<div><span class="am-v ${ad.verdict.v}">${esc(ad.verdict.label)}</span> <span class="muted small">${esc(ad.verdict.why)}</span></div>` : ""}</div></div></td>
          <td></td>${cells(ad)}<td class="r">${ad.freq != null ? f2(ad.freq) : "–"}</td>
          <td class="r small">${lp ? `<button type="button" class="am-lp" data-lp="${esc(`${lp.shop}|${lp.path}`)}" title="${esc(lp.path)} · хора от Meta: ${num(lp.people)} · отвори в Лендинги"><span>${lp.conv != null ? pctTxt(lp.conv) : `${num(lp.people)} души`}</span>${lp.scroll != null ? `<span class="muted">скрол ${pctTxt(lp.scroll)}</span>` : ""}${ad.landingWeak ? `<span class="err">слаб лендинг · подобри ›</span>` : ""}</button>` : "–"}</td>
          <td class="r">${menu(ad)}</td><td class="r"><button class="iconbtn" data-view="${esc(ad.id)}" type="button" aria-label="Виж рекламата">👁</button></td></tr>`);
      }
    }
  }
  $("tree").innerHTML = rows.length
    ? `<table class="tbl am-tbl"><thead><tr><th>Име</th><th class="r">Бюджет/ден</th><th class="r">Разход</th><th class="r">Поръчки</th><th class="r">Цена/поръчка</th><th class="r">Прогноза</th><th class="r">CTR</th><th class="r">CPM</th><th class="r">Честота</th><th class="r">Лендинг</th><th></th><th></th></tr></thead><tbody>${rows.join("")}</tbody></table>`
    : `<div class="muted">Няма ${onlyOn ? "работещи " : ""}кампании в този профил${st.rep.account.synced_at ? "" : " – натисни „Обнови от Meta“"}.</div>`;
  const tree = $("tree");
  tree.querySelectorAll("[data-tw]").forEach(
    (b) =>
      (b.onclick = () => {
        const id = b.dataset.tw;
        const open = b.getAttribute("aria-expanded") === "true";
        st.open.delete(open ? id : "!" + id);
        st.open.add(open ? "!" + id : id);
        localStorage.setItem("am-open", JSON.stringify([...st.open].slice(-300)));
        renderTree();
      }),
  );
  bindSwitches(tree);
  tree.querySelectorAll("[data-budget]").forEach((b) => (b.onclick = () => budgetDialog(b.dataset.budget, b.dataset.level, Number(b.dataset.cur))));
  tree.querySelectorAll("[data-menu]").forEach((b) => (b.onclick = () => objMenu(b, b.dataset.menu, b.dataset.level)));
  tree.querySelectorAll("[data-view]").forEach((b) => (b.onclick = () => viewAd(b.dataset.view)));
  tree.querySelectorAll("[data-lp]").forEach((b) => (b.onclick = () => openLanding(b.dataset.lp)));
}
const EFF = { CAMPAIGN_PAUSED: "кампанията е спряна", ADSET_PAUSED: "ад сетът е спрян", IN_PROCESS: "обработва се", PENDING_REVIEW: "преглед", DISAPPROVED: "отхвърлена", WITH_ISSUES: "проблем", PENDING_BILLING_INFO: "плащане", PREAPPROVED: "одобрена" };

function findObj(id) {
  for (const c of st.rep.tree) {
    if (c.id === id) return c;
    for (const s of c.adsets) {
      if (s.id === id) return s;
      for (const a of s.ads) if (a.id === id) return a;
    }
  }
  return null;
}

/** Every ad of the account with its ad set and campaign. */
function allAds() {
  const out = [];
  for (const c of st.rep?.tree || []) for (const s of c.adsets) for (const a of s.ads) out.push({ a, s, c });
  return out;
}
const parentsOf = (id) => allAds().find((x) => x.a.id === id) || { s: null, c: null };
/** Where the daily budget of an ad is: its ad set (ABO) or its campaign (CBO). */
const budgetOwner = (id) => {
  const { s, c } = parentsOf(id);
  return s?.budget != null ? s : c?.budget != null ? c : null;
};
const adsManagerUrl = (id) => `https://adsmanager.facebook.com/adsmanager/manage/ads?act=${encodeURIComponent(st.acc.replace(/^act_/, ""))}&selected_ad_ids=${encodeURIComponent(id)}`;

function renameDialog(id) {
  const o = findObj(id);
  if (!o) return;
  const what = o.level === "ad" ? "рекламата" : o.level === "adset" ? "ад сета" : "кампанията";
  const d = dialog(`<form method="dialog" class="mh"><h2>Ново име на ${what}</h2><button class="iconbtn" value="close" aria-label="Затвори">✕</button></form>
    <div class="mb"><label>Име<input type="text" id="rnName" maxlength="400" value="${esc(o.name)}"></label>
      ${o.level === "ad" ? `<p class="muted small" style="margin:0">Името влиза в utm_content – новите поръчки ще идват с новото име (старите остават вързани по номера на рекламата).</p>` : ""}</div>
    <div class="mf"><button class="btn" type="button" id="rnNo">Откажи</button><button class="btn primary" type="button" id="rnYes">Запази в Meta</button></div>`);
  const inp = d.querySelector("#rnName");
  inp.select();
  d.querySelector("#rnNo").onclick = () => d.close();
  const save = (e) =>
    busy(e.currentTarget || d.querySelector("#rnYes"), async () => {
      const name = inp.value.trim();
      if (!name || name === o.name) return d.close();
      await api("/api/ads/do", { method: "POST", body: { account: st.acc, kind: "rename", level: o.level, id, name } });
      d.close();
      toast("Името е сменено.");
      await loadReport(true);
    });
  d.querySelector("#rnYes").onclick = save;
  inp.onkeydown = (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      save({ currentTarget: d.querySelector("#rnYes") });
    }
  };
}

async function copyAd(id, btn) {
  await busy(btn, async () => {
    const x = await api("/api/ads/do", { method: "POST", body: { account: st.acc, kind: "copy", level: "ad", id } });
    toast(`Копието е готово и е на пауза в същия ад сет${x?.after?.id ? "" : " (ще се появи след „Обнови от Meta“)"} – смени му банера или текста в Ads Manager или го пусни оттук.`);
    if (st.rk && st.rk.show === "on") st.rk.show = "all";
    await loadReport(true);
  });
}

function budgetDialog(id, level, cur) {
  const g = st.rep.goals;
  const o = findObj(id);
  const d = dialog(`<form method="dialog" class="mh"><h2>Дневен бюджет</h2><button class="iconbtn" value="close" aria-label="Затвори">✕</button></form>
    <div class="mb"><div><b>${esc(o?.name || "")}</b><div class="muted small">${level === "campaign" ? "кампания (CBO)" : "ад сет"} · сега ${money(cur)}/ден</div></div>
      <label>Нов дневен бюджет (€)<input type="number" id="bNew" min="1" step="0.5" value="${cur}"></label>
      <div class="row">${[-g.cutStep, -10, 10, g.scaleStep, 50].map((p) => `<button class="btn sm" type="button" data-p="${p}">${p > 0 ? "+" : ""}${p}%</button>`).join("")}</div>
      <p class="muted small" style="margin:0">Meta препоръчва вдигане до ~20% наведнъж, за да не започва „ученето“ отначало. Таван на профила: ${money(g.dailyCap)}/ден, сега общо ${money(st.rep.totalBudget)}.</p></div>
    <div class="mf"><button class="btn" value="close" type="button" id="bCancel">Откажи</button><button class="btn primary" type="button" id="bSave">Запази в Meta</button></div>`);
  d.querySelectorAll("[data-p]").forEach((b) => (b.onclick = () => (d.querySelector("#bNew").value = Math.round(cur * (1 + Number(b.dataset.p) / 100) * 100) / 100)));
  d.querySelector("#bCancel").onclick = () => d.close();
  d.querySelector("#bSave").onclick = (e) =>
    busy(e.currentTarget, async () => {
      await api("/api/ads/do", { method: "POST", body: { account: st.acc, kind: "budget", level, id, to: Number(d.querySelector("#bNew").value) } });
      d.close();
      toast("Бюджетът е сменен.");
      await loadReport(true);
    });
}

function objMenu(btn, id, level) {
  document.querySelector(".am-pop")?.remove();
  const o = findObj(id);
  const pop = document.createElement("div");
  pop.className = "pop am-pop";
  const items = [];
  if (level === "ad") {
    items.push(["view", "👁 Преглед и текстове"]);
    if (o?.image || o?.thumb) items.push(["full", "⤢ Банерът в цял размер"]);
    items.push(["swap", "🖼 Подмени банера"]);
    items.push(["copy", "⧉ Копие на рекламата (на пауза)"]);
    const b = budgetOwner(id);
    if (b) items.push(["budget", `€ Бюджет на ${b.level === "adset" ? "ад сета" : "кампанията"} (${money(b.budget)}/ден)`]);
    items.push(["new", "＋ Нова реклама в този ад сет"]);
  }
  if (level === "adset") items.push(["new", "＋ Нова реклама тук"]);
  if (level === "adset" || level === "campaign") items.push(["copy", level === "adset" ? "Копие на ад сета (на пауза)" : "Копие на кампанията (на пауза)"]);
  items.push(["rename", "✎ Преименувай"]);
  items.push([o?.status === "ACTIVE" ? "pause" : "activate", o?.status === "ACTIVE" ? "⏸ Спри" : "▶ Пусни"]);
  if (level === "ad") items.push(["am", "↗ Отвори в Ads Manager"]);
  pop.innerHTML = items.map(([k, t]) => `<button type="button" data-k="${k}">${esc(t)}</button>`).join("");
  document.body.append(pop);
  const r = btn.getBoundingClientRect();
  const top = Math.min(r.bottom + 4, window.innerHeight - items.length * 38 - 20);
  pop.style.cssText = `position:fixed;top:${Math.max(8, top)}px;left:${Math.max(8, r.right - 260)}px;width:260px;z-index:50;display:grid`;
  const close = (e) => {
    if (!pop.contains(e.target)) {
      pop.remove();
      document.removeEventListener("pointerdown", close, true);
    }
  };
  setTimeout(() => document.addEventListener("pointerdown", close, true));
  pop.onclick = (e) => {
    const k = e.target.closest("button")?.dataset.k;
    if (!k) return;
    pop.remove();
    document.removeEventListener("pointerdown", close, true);
    if (k === "new") {
      st.newAdset = level === "ad" ? parentsOf(id).s?.id || "" : id;
      location.hash = "nova";
      return;
    }
    if (k === "view") return viewAd(id);
    if (k === "full") return fullBanner(id);
    if (k === "swap") return swapDialog(id);
    if (k === "rename") return renameDialog(id);
    if (k === "am") return window.open(adsManagerUrl(id), "_blank", "noopener");
    if (k === "budget") {
      const b = budgetOwner(id);
      return b && budgetDialog(b.id, b.level, b.budget);
    }
    if (k === "copy" && level === "ad") return copyAd(id, null);
    busy(null, async () => {
      await api("/api/ads/do", { method: "POST", body: { account: st.acc, kind: k, level, id } });
      toast(k === "copy" ? "Копието е направено и е на пауза – смени името и бюджета му и го пусни." : "Направено.");
      await loadReport(true);
    });
  };
}

const PREVIEWS = [
  ["", "Банер"],
  ["MOBILE_FEED_STANDARD", "Facebook"],
  ["INSTAGRAM_STANDARD", "Instagram"],
  ["INSTAGRAM_STORY", "Stories"],
];
const CTA_TXT = Object.fromEntries([...CTA, ["SIGN_UP", "Регистрирай се"], ["CONTACT_US", "Свържи се"], ["SEE_MORE", "Виж още"], ["NO_BUTTON", "без бутон"]]);

/** One ad: the banner big (or how Facebook / Instagram show it), its texts, its numbers and what can be done with it. */
function viewAd(id) {
  const a = findObj(id);
  if (!a) return;
  const { s, c } = parentsOf(id);
  const img = a.image || a.thumb;
  const g = st.rep.goals;
  const cpaCls = a.cpa == null ? "" : a.cpa <= g.targetCpa ? "ok" : a.cpa > g.maxCpa ? "err" : "";
  const b = budgetOwner(id);
  const state = (x) => (x.on ? `<span class="ok">Работи</span>` : x.status !== "ACTIVE" ? "Спряна" : esc(EFF[x.effective] || x.effective || "не работи"));
  const d = dialog(`<form method="dialog" class="mh"><div style="min-width:0"><h2 style="margin:0;overflow-wrap:anywhere">${esc(a.name)}</h2>
      <div class="muted small">${esc(c?.name || "")} › ${esc(s?.name || "")}</div></div><button class="iconbtn" value="close" aria-label="Затвори">✕</button></form>
    <div class="mb am-adv">
      <div class="am-advl">
        <div class="seg" id="pvSeg">${PREVIEWS.map(([f, t], i) => `<button type="button" data-f="${f}" class="${i ? "" : "on"}">${t}</button>`).join("")}</div>
        <div class="am-pv" id="pvBox">${img ? `<img src="${esc(img)}" alt="Банерът на рекламата" referrerpolicy="no-referrer">` : `<div class="am-noimg">Няма снимка – виж я като Facebook или Instagram</div>`}</div>
        ${img ? `<button class="btn sm" type="button" id="avFull">⤢ Банерът в цял размер</button>` : ""}
        ${a.video ? `<div class="muted small">Видео реклама – отгоре е корицата; пусни я в „Facebook“.</div>` : a.cards > 1 ? `<div class="muted small">Карусел с ${num(a.cards)} карти – отгоре е първата.</div>` : a.variants > 1 ? `<div class="muted small">${num(a.variants)} банера (Meta ги редува) – отгоре е първият.</div>` : ""}
      </div>
      <div class="am-advr">
        <div class="row" style="gap:10px">${swHtml(a)}<b id="adState">${state(a)}</b>${a.verdict && a.verdict.v !== "off" ? `<span class="am-v ${a.verdict.v}" title="${esc(a.verdict.why || "")}">${esc(a.verdict.label)}</span>` : ""}</div>
        ${a.verdict?.why && a.verdict.v !== "off" ? `<div class="muted small">${esc(a.verdict.why)}</div>` : ""}
        <dl class="am-cnum am-cnum-big">
          <div><dt>Разход</dt><dd>${money(a.spend)}</dd></div>
          <div><dt>Поръчки</dt><dd>${a.estimated ? "≈" : ""}${f2(a.conv)}</dd></div>
          <div><dt>€/поръчка</dt><dd class="${cpaCls}">${money(a.cpa)}</dd></div>
          <div><dt>CTR</dt><dd>${pctTxt(a.ctr)}</dd></div>
          <div><dt>CPC</dt><dd>${money(a.cpc)}</dd></div>
          <div><dt>Честота 7 д.</dt><dd>${a.freq != null ? f2(a.freq) : "–"}</dd></div>
        </dl>
        <div class="kv small"><dt>Поръчки</dt><dd>${num(a.orders)} реални · Meta ${f2(a.purchases)}</dd>
          <dt>Взети / върнати</dt><dd>${num(a.delivered)} / ${num(a.returned)} · ${money(a.taken)}</dd>
          <dt>Показвания · CPM</dt><dd>${num(a.impressions)} · ${money(a.cpm)}</dd>
          <dt>Възраст</dt><dd>${a.ageH < 48 ? `${Math.round(a.ageH)} ч` : `${Math.round(a.ageH / 24)} дни`}</dd>
          ${b ? `<dt>Бюджет</dt><dd>${money(b.budget)}/ден на ${b.level === "adset" ? "ад сета" : "кампанията"}</dd>` : ""}</div>
        <div class="am-texts">
          ${a.title ? `<div><div class="muted small">Заглавие</div><b>${esc(a.title)}</b></div>` : ""}
          ${a.body ? `<div><div class="muted small">Основен текст</div><div class="am-pre small">${esc(a.body)}</div></div>` : ""}
          ${a.link ? `<div><div class="muted small">Линк${a.cta ? ` · бутон „${esc(CTA_TXT[a.cta] || a.cta)}“` : ""}</div><a class="small" href="${esc(a.link)}" target="_blank" rel="noopener" style="overflow-wrap:anywhere">${esc(a.link)}</a></div>` : ""}
        </div>
      </div>
    </div>
    <div class="mf">${admin ? `<button class="btn primary" type="button" id="avSwap">🖼 Подмени банера</button><button class="btn" type="button" id="avCopy">⧉ Копие</button><button class="btn" type="button" id="avName">✎ Име</button>${b ? `<button class="btn" type="button" id="avBudget">€ Бюджет</button>` : ""}` : ""}
      <a class="btn" href="${esc(adsManagerUrl(id))}" target="_blank" rel="noopener">↗ Ads Manager</a></div>`);
  d.classList.add("am-wide");
  bindSwitches(d, async (on) => {
    a.status = on ? "ACTIVE" : "PAUSED";
    d.querySelector("#adState").innerHTML = on ? "Пусната" : "Спряна";
    await loadReport(true);
  });
  const box = d.querySelector("#pvBox");
  const cache = new Map();
  d.querySelector("#pvSeg").onclick = async (e) => {
    const btn = e.target.closest("button[data-f]");
    if (!btn) return;
    d.querySelectorAll("#pvSeg button").forEach((x) => x.classList.toggle("on", x === btn));
    const f = btn.dataset.f;
    if (!f) {
      box.innerHTML = img ? `<img src="${esc(img)}" alt="Банерът на рекламата" referrerpolicy="no-referrer">` : `<div class="am-noimg">Няма снимка</div>`;
      return;
    }
    box.innerHTML = `<div class="muted small">Питам Meta…</div>`;
    try {
      if (!cache.has(f)) cache.set(f, await api(`/api/ads/preview?account=${encodeURIComponent(st.acc)}&id=${encodeURIComponent(id)}&format=${f}`));
      const p = cache.get(f);
      if (!btn.classList.contains("on")) return;
      box.innerHTML = p.src
        ? `<iframe src="${esc(p.src)}" width="${p.width || 320}" height="${Math.min(p.height || 560, 760)}" title="Как изглежда в ${esc(btn.textContent)}" loading="lazy"></iframe>`
        : `<div class="muted small">Meta не даде преглед за това място.</div>`;
    } catch (err) {
      box.innerHTML = `<div class="err small">${esc(err.message)}</div>`;
    }
  };
  if (d.querySelector("#avFull")) d.querySelector("#avFull").onclick = () => fullBanner(id);
  box.addEventListener("click", (e) => {
    if (e.target instanceof HTMLImageElement) fullBanner(id);
  });
  if (d.querySelector("#avSwap"))
    d.querySelector("#avSwap").onclick = () => {
      d.close();
      swapDialog(id);
    };
  if (d.querySelector("#avCopy")) d.querySelector("#avCopy").onclick = (e) => copyAd(id, e.currentTarget).then(() => d.close());
  if (d.querySelector("#avName"))
    d.querySelector("#avName").onclick = () => {
      d.close();
      renameDialog(id);
    };
  if (d.querySelector("#avBudget"))
    d.querySelector("#avBudget").onclick = () => {
      d.close();
      budgetDialog(b.id, b.level, b.budget);
    };
}

/** The banner on the whole screen; a click on it shows it in its real size (pixel for pixel). */
function fullBanner(id) {
  const a = findObj(id);
  const url = a?.image || a?.thumb;
  if (url) lightbox(url, a.name);
}

/** A picture on the whole screen; a click = its real size in pixels. */
function lightbox(url, name) {
  const a = { name };
  const d = document.createElement("dialog");
  d.className = "am-light";
  d.innerHTML = `<div class="am-lbar"><b>${esc(a.name)}</b><span class="muted small" id="lbSize"></span><span style="flex:1"></span>
      <a class="btn sm" href="${esc(url)}" target="_blank" rel="noopener noreferrer">Отвори в нов таб ↗</a><button class="btn sm" type="button" id="lbX">✕ Затвори</button></div>
    <div class="am-lbox" id="lbBox"><img src="${esc(url)}" alt="Банерът на ${esc(a.name)}" referrerpolicy="no-referrer" title="Натисни за реален размер"></div>`;
  document.body.append(d);
  d.addEventListener("close", () => d.remove());
  d.showModal();
  const im = d.querySelector("img");
  im.onload = () => {
    d.querySelector("#lbSize").textContent = `${im.naturalWidth} × ${im.naturalHeight} px${im.naturalWidth < 400 ? " – Meta дава само малка снимка на тази реклама" : ""}`;
  };
  im.onclick = (e) => {
    e.stopPropagation();
    d.querySelector("#lbBox").classList.toggle("real");
    im.title = d.querySelector("#lbBox").classList.contains("real") ? "Натисни, за да се събере на екрана" : "Натисни за реален размер";
  };
  d.querySelector("#lbX").onclick = () => d.close();
  d.querySelector("#lbBox").onclick = (e) => {
    if (e.target === e.currentTarget) d.close();
  };
}

/** A new banner for an ad: the texts, the link and the button stay; a new ad with it (the old one stops) or the same ad. */
function swapDialog(id) {
  const a = findObj(id);
  if (!a) return;
  const old = a.image || a.thumb;
  const cant = a.video ? "Това е видео реклама – тук се подменя само банер." : a.cards > 1 ? "Това е карусел – картите му се сменят в Ads Manager." : a.variants > 1 ? "Това е гъвкава реклама с няколко банера – подмени ги в Ads Manager." : "";
  const d = dialog(`<form method="dialog" class="mh"><div style="min-width:0"><h2 style="margin:0">Подмени банера</h2><div class="muted small" style="overflow-wrap:anywhere">${esc(a.name)}</div></div><button class="iconbtn" value="close" aria-label="Затвори">✕</button></form>
    <div class="mb">${
      cant
        ? `<div class="note">${esc(cant)}</div>`
        : `<div class="am-swap">
          <figure>${old ? `<img src="${esc(old)}" alt="Сегашният банер" referrerpolicy="no-referrer">` : `<span class="am-noimg">няма снимка</span>`}<figcaption>Сега</figcaption></figure>
          <span class="am-swaparr" aria-hidden="true">→</span>
          <figure><label class="am-swapbox" id="swBox"><input type="file" id="swFile" accept="image/jpeg,image/png,image/webp" hidden><span>＋ Избери нов банер</span></label><figcaption id="swCap">Нов</figcaption></figure>
        </div>
        <p class="muted small" style="margin:0">Квадрат 1080×1080 или 4:5 (1080×1350). Основният текст, заглавието, линкът, бутонът и utm параметрите остават същите.</p>
        <div class="am-swmode">
          <label class="chk"><input type="radio" name="swMode" value="new" checked><span><b>Нова реклама с новия банер, старата спира</b> (препоръчително)<br><span class="muted small">Числата на стария и новия банер не се смесват. Старата остава на пауза – може да я пуснеш пак.</span></span></label>
          <label class="chk"><input type="radio" name="swMode" value="same"><span><b>В същата реклама</b><br><span class="muted small">Запазва името и историята, но Meta я преглежда пак и ученето почва отначало.</span></span></label>
        </div>`
    }</div>
    <div class="mf"><button class="btn" type="button" id="swNo">Откажи</button>${cant ? `<a class="btn" href="${esc(adsManagerUrl(id))}" target="_blank" rel="noopener">↗ Ads Manager</a>` : `<button class="btn primary" type="button" id="swGo" disabled>Подмени</button>`}</div>`);
  d.querySelector("#swNo").onclick = () => d.close();
  if (cant) return;
  let up = null;
  const file = d.querySelector("#swFile");
  file.onchange = async () => {
    const f = file.files[0];
    file.value = "";
    if (!f) return;
    up = null;
    d.querySelector("#swGo").disabled = true;
    const box = d.querySelector("#swBox");
    try {
      const data = await shrink(f);
      box.innerHTML = `<img src="${data}" alt="Новият банер">`;
      box.append(file);
      d.querySelector("#swCap").textContent = "Качвам в Meta…";
      const r = await api("/api/ads/upload", { method: "POST", body: { account: st.acc, name: f.name.replace(/\.[^.]+$/, "") + ".jpg", data } });
      up = r;
      d.querySelector("#swCap").textContent = "Нов – натисни, за да избереш друг";
      d.querySelector("#swGo").disabled = false;
    } catch (e) {
      d.querySelector("#swCap").textContent = "Нов";
      toast(`${f.name}: ${e.message}`, true);
    }
  };
  d.querySelector("#swGo").onclick = (e) =>
    busy(e.currentTarget, async () => {
      if (!up) return toast("Избери новия банер.", true);
      const mode = d.querySelector('input[name="swMode"]:checked').value;
      await api("/api/ads/do", { method: "POST", body: { account: st.acc, kind: "replace", level: "ad", id, hash: up.hash, image_url: up.url, mode } });
      d.close();
      toast(mode === "new" ? "Новата реклама с новия банер е пусната, старата е спряна. Meta я преглежда преди да тръгне." : "Банерът е подменен. Meta преглежда рекламата пак преди да тръгне.");
      await loadReport(true);
    });
}

// ---------- Реклами: банерите като галерия ----------

const RK_SHOW = [
  ["on", "Работещи"],
  ["off", "Не работят"],
  ["all", "Всички"],
];
const RK_SORT = [
  ["spend", "Най-голям разход"],
  ["conv", "Най-много поръчки"],
  ["cpa", "Най-ниска цена на поръчка"],
  ["ctr", "Най-висок CTR"],
  ["new", "Най-новите"],
  ["name", "По име"],
];
st.rk = { show: localStorage.getItem("am-rk-show") || "on", sort: localStorage.getItem("am-rk-sort") || "spend", camp: "", q: "", sel: new Set() };

function viewReklami() {
  const r = st.rep;
  if (!r || r.account.id !== st.acc) return loadReport();
  const rk = st.rk;
  const list = allAds();
  if (rk.camp && !r.tree.some((c) => c.id === rk.camp)) rk.camp = "";
  const cnt = { on: list.filter((x) => x.a.on).length, off: list.filter((x) => !x.a.on).length, all: list.length };
  const camps = r.tree.filter((c) => c.adsets.some((s) => s.ads.length));
  const v = $("view");
  v.innerHTML = `
    ${dataWarning(r)}
    <section class="card am-rkbar">
      <div class="seg" id="rkShow" role="radiogroup" aria-label="Кои реклами">${RK_SHOW.map(([k, t]) => `<button type="button" role="radio" aria-checked="${rk.show === k}" data-k="${k}" class="${rk.show === k ? "on" : ""}">${t} <span class="muted">${num(cnt[k])}</span></button>`).join("")}</div>
      <select id="rkCamp" aria-label="Кампания"><option value="">Всички кампании</option>${camps.map((c) => `<option value="${esc(c.id)}"${rk.camp === c.id ? " selected" : ""}>${c.on ? "● " : "○ "}${esc(c.name)}</option>`).join("")}</select>
      <input type="search" id="rkQ" placeholder="Търси по име или текст…" aria-label="Търси реклама" value="${esc(rk.q)}">
      <select id="rkRole" aria-label="Роля за 30 дни"><option value="">Всички роли · 30 дни</option>${Object.entries(roles).map(([k,[name]])=>`<option value="${k}"${rk.role===k?" selected":""}>${name}</option>`).join("")}</select>
      <select id="rkSort" aria-label="Подреди">${RK_SORT.map(([k, t]) => `<option value="${k}"${rk.sort === k ? " selected" : ""}>${t}</option>`).join("")}</select>
      ${admin ? `<a class="btn sm primary" href="#nova">＋ Нова реклама</a>` : ""}
    </section>
    <div class="am-bulk" id="rkBulk" hidden></div>
    <div class="am-gal" id="rkGal"></div>
    <p class="muted small" style="margin:0">Числата са за ${r.days === 1 ? "днес" : `последните ${r.days} дни`} (смени ги горе вдясно). Ключето спира или пуска рекламата в Meta; всяка промяна е в „Дневник“ и може да се върне. Натисни банера за преглед как изглежда във Facebook и Instagram.</p>`;
  $("rkShow").onclick = (e) => {
    const b = e.target.closest("button[data-k]");
    if (!b) return;
    rk.show = b.dataset.k;
    localStorage.setItem("am-rk-show", rk.show);
    v.querySelectorAll("#rkShow button").forEach((x) => {
      x.classList.toggle("on", x === b);
      x.setAttribute("aria-checked", String(x === b));
    });
    renderGal();
  };
  $("rkCamp").onchange = () => {
    rk.camp = $("rkCamp").value;
    renderGal();
  };
  $("rkQ").oninput = () => {
    rk.q = $("rkQ").value;
    renderGal();
  };
  $("rkRole").onchange=()=>{rk.role=$("rkRole").value;rk.sel.clear();renderGal()};
  $("rkSort").onchange = () => {
    rk.sort = $("rkSort").value;
    localStorage.setItem("am-rk-sort", rk.sort);
    renderGal();
  };
  // A banner that does not load (Meta's addresses expire after some days): the small picture, then nothing.
  $("rkGal").addEventListener(
    "error",
    (e) => {
      const im = e.target;
      if (!(im instanceof HTMLImageElement)) return;
      if (im.dataset.small && im.src !== im.dataset.small) im.src = im.dataset.small;
      else im.replaceWith(Object.assign(document.createElement("span"), { className: "am-noimg", textContent: "няма банер" }));
    },
    true,
  );
  renderGal();
}

function shownAds() {
  const rk = st.rk;
  const q = rk.q.trim().toLowerCase();
  const nul = (x, big) => (x == null ? big : x);
  const by = {
    spend: (x, y) => y.a.spend - x.a.spend,
    conv: (x, y) => y.a.conv - x.a.conv || y.a.spend - x.a.spend,
    cpa: (x, y) => nul(x.a.cpa, 1e9) - nul(y.a.cpa, 1e9) || y.a.spend - x.a.spend,
    ctr: (x, y) => nul(y.a.ctr, -1) - nul(x.a.ctr, -1),
    new: (x, y) => x.a.ageH - y.a.ageH,
    name: (x, y) => x.a.name.localeCompare(y.a.name, "bg", { numeric: true }),
  }[rk.sort];
  return allAds()
    .filter(x=>!rk.role||rk.role===(x.a.entry?.role||"unknown"))
    .filter((x) => (rk.show === "on" ? x.a.on : rk.show === "off" ? !x.a.on : true))
    .filter((x) => !rk.camp || x.c.id === rk.camp)
    .filter((x) => !q || `${x.a.name} ${x.s.name} ${x.c.name} ${x.a.title} ${x.a.body}`.toLowerCase().includes(q))
    .sort(by);
}

function adCard({ a, s, c }) {
  const g = st.rep.goals;
  const img = a.image || a.thumb;
  const cpaCls = a.cpa == null ? "" : a.cpa <= g.targetCpa ? "ok" : a.cpa > g.maxCpa ? "err" : "";
  const kind = a.video ? "▶ видео" : a.cards > 1 ? `карусел · ${num(a.cards)}` : a.variants > 1 ? `${num(a.variants)} банера` : "";
  const why = a.on ? "" : a.status !== "ACTIVE" ? "спряна" : EFF[a.effective] || (s.on ? "" : "ад сетът е спрян") || a.effective || "";
  const sel = st.rk.sel.has(a.id);
  return `<article class="am-card${a.on ? "" : " off"}${sel ? " sel" : ""}" data-id="${esc(a.id)}">
    <div class="am-cimg">
      <button class="am-cimgbtn" type="button" data-open="${esc(a.id)}" aria-label="Преглед на ${esc(a.name)}">
        ${img ? `<img src="${esc(img)}" data-small="${esc(a.thumb || "")}" alt="" loading="lazy" referrerpolicy="no-referrer">` : `<span class="am-noimg">няма банер</span>`}</button>
      ${kind ? `<span class="am-ckind">${kind}</span>` : ""}
      ${a.verdict && a.verdict.v !== "off" ? `<span class="am-cvw"><span class="am-v ${a.verdict.v}">${esc(a.verdict.label)}</span></span>` : ""}
      ${img ? `<button class="am-cfull" type="button" data-full="${esc(a.id)}" title="Банерът в цял размер" aria-label="Банерът в цял размер">⤢</button>` : ""}
    </div>
    ${admin ? `<label class="am-csel" title="Избери за масово спиране или пускане"><input type="checkbox" data-sel="${esc(a.id)}" aria-label="Избери ${esc(a.name)}"${sel ? " checked" : ""}></label>` : ""}
    <div class="am-cbody">
      <div class="am-ctop"><b class="am-cname" title="${esc(a.name)}">${esc(a.name)}</b>${swHtml(a)}</div>
      <div class="muted small am-cpath" title="${esc(c.name)} › ${esc(s.name)}">${esc(s.name)}</div>
      ${rolePill(a.entry)}
      ${why ? `<div><span class="pill">${esc(why)}</span></div>` : ""}
      <dl class="am-cnum">
        <div><dt>Разход</dt><dd>${money(a.spend)}</dd></div>
        <div><dt>Поръчки</dt><dd>${a.estimated ? `<span title="оценка по покупките в Meta">≈</span>` : ""}${f2(a.conv)}</dd></div>
        <div><dt>€/поръчка</dt><dd class="${cpaCls}">${money(a.cpa)}</dd></div>
        <div><dt>CTR</dt><dd>${pctTxt(a.ctr)}</dd></div>
        <div><dt>CPM</dt><dd>${money(a.cpm)}</dd></div>
        <div><dt>Честота</dt><dd>${a.freq != null ? f2(a.freq) : "–"}</dd></div>
      </dl>
      ${a.verdict?.why && a.verdict.v !== "off" ? `<div class="muted small am-cwhy">${esc(a.verdict.why)}</div>` : ""}
      <div class="am-cact"><button class="btn sm" data-open="${esc(a.id)}" type="button">👁 Преглед</button>${
        admin ? `<button class="btn sm" data-copy="${esc(a.id)}" type="button" title="Копие на рекламата в същия ад сет, на пауза">⧉ Копие</button><button class="iconbtn" data-menu="${esc(a.id)}" data-level="ad" type="button" aria-label="Още за ${esc(a.name)}">⋮</button>` : ""
      }</div>
    </div>
  </article>`;
}

function renderGal() {
  const rk = st.rk;
  const gal = $("rkGal");
  if (!gal) return;
  const list = shownAds();
  gal.innerHTML = list.length
    ? list.map(adCard).join("")
    : `<div class="card empty" style="grid-column:1/-1">${rk.q || rk.camp ? "Няма реклами по това търсене." : rk.show === "on" ? "Няма работещи реклами в този профил." : "Няма реклами тук."}${st.rep.account.synced_at ? "" : " Натисни „Обнови от Meta“."}</div>`;
  bindSwitches(gal);
  gal.querySelectorAll("[data-open]").forEach((b) => (b.onclick = () => viewAd(b.dataset.open)));
  gal.querySelectorAll("[data-full]").forEach((b) => (b.onclick = () => fullBanner(b.dataset.full)));
  gal.querySelectorAll("[data-copy]").forEach((b) => (b.onclick = () => copyAd(b.dataset.copy, b)));
  gal.querySelectorAll("[data-menu]").forEach((b) => (b.onclick = () => objMenu(b, b.dataset.menu, "ad")));
  gal.querySelectorAll("[data-sel]").forEach(
    (i) =>
      (i.onchange = () => {
        if (i.checked) rk.sel.add(i.dataset.sel);
        else rk.sel.delete(i.dataset.sel);
        i.closest(".am-card").classList.toggle("sel", i.checked);
        renderBulk();
      }),
  );
  renderBulk();
}

function renderBulk() {
  const rk = st.rk;
  const bar = $("rkBulk");
  if (!bar) return;
  // Only what still exists in the account counts.
  for (const id of rk.sel) if (!findObj(id)) rk.sel.delete(id);
  bar.hidden = !rk.sel.size;
  if (!rk.sel.size) return (bar.innerHTML = "");
  const shown = shownAds();
  const sel = [...rk.sel].map(findObj);
  const on = sel.filter((o) => o.status === "ACTIVE").length;
  bar.innerHTML = `<b>Избрани: ${num(rk.sel.size)}</b>
    <button class="btn sm" type="button" id="bkPause"${on ? "" : " disabled"}>⏸ Спри (${num(on)})</button>
    <button class="btn sm" type="button" id="bkGo"${sel.length - on ? "" : " disabled"}>▶ Пусни (${num(sel.length - on)})</button>
    <span class="am-bulksp"></span>
    ${shown.some((x) => !rk.sel.has(x.a.id)) ? `<button class="btn sm link" type="button" id="bkAll">Избери всички показани (${num(shown.length)})</button>` : ""}
    <button class="btn sm link" type="button" id="bkNone">Откажи избора</button>`;
  $("bkPause").onclick = (e) => bulk("pause", e.currentTarget);
  $("bkGo").onclick = (e) => bulk("activate", e.currentTarget);
  if ($("bkAll"))
    $("bkAll").onclick = () => {
      for (const x of shown) rk.sel.add(x.a.id);
      renderGal();
    };
  $("bkNone").onclick = () => {
    rk.sel.clear();
    renderGal();
  };
}

async function bulk(kind, btn) {
  const rk = st.rk;
  const todo = [...rk.sel].map(findObj).filter((o) => o && (kind === "pause" ? o.status === "ACTIVE" : o.status !== "ACTIVE"));
  if (!todo.length) return;
  const bar = $("rkBulk");
  bar.querySelectorAll("button").forEach((b) => (b.disabled = true));
  let ok = 0;
  const bad = [];
  for (const [i, o] of todo.entries()) {
    btn.textContent = `${kind === "pause" ? "Спирам" : "Пускам"} ${i + 1} от ${todo.length}…`;
    try {
      await api("/api/ads/do", { method: "POST", body: { account: st.acc, kind, level: "ad", id: o.id, reason: "ръчно, няколко наведнъж" } });
      ok++;
    } catch (e) {
      bad.push(`${o.name}: ${e.message}`);
    }
  }
  toast(`${kind === "pause" ? "Спрени" : "Пуснати"}: ${num(ok)}${bad.length ? `. Неуспешни ${bad.length} – ${bad[0]}` : "."}`, !!bad.length);
  rk.sel.clear();
  await loadReport(true);
}

async function setMode(mode){
  const id=st.acc;
  await busy(null,async()=>{
    const ov=await api("/api/ads/auto?account="+encodeURIComponent(id));
    if(st.acc===id && ["otchet","nastroiki"].includes(st.tab))controlDialog(ov,{admin,st,acc,dialog,toast},mode,refreshControl);
  });
}

async function saveAccount(patch) {
  st.ov = await api("/api/ads/settings", { method: "POST", body: { accounts: { [st.acc]: patch } } });
  renderHead();
}

// ---------- Нова реклама ----------

let novaKeep = null;
async function viewNova() {
  const v = $("view");
  if (!st.acc) return;
  if (!st.rep || st.rep.account.id !== st.acc) {
    v.innerHTML = `<div class="loading muted">Зареждам…</div>`;
    const selected = st.acc;
    const report = await api(`/api/ads/report?account=${encodeURIComponent(selected)}&days=${st.days}`).catch(() => null);
    if (st.tab !== "nova" || selected !== st.acc) return;
    st.rep = report;
    if (!st.rep) return (v.innerHTML = `<div class="card err">Не мога да заредя профила.</div>`);
  }
  const sets = [];
  for (const c of st.rep.tree) for (const s of c.adsets) sets.push({ ...s, camp: c.name, campOn: c.on });
  sets.sort((a, b) => Number(b.on) - Number(a.on));
  const pick = st.newAdset && sets.some((s) => s.id === st.newAdset) ? st.newAdset : sets.find((s) => s.on)?.id || sets[0]?.id || "";
  const n = (st.nova ||= { images: [], variants: [], texts: { primary: "", headline: "", description: "" } });
  v.innerHTML = `
    <section class="card stack">
      <h2>1. Къде</h2>
      <label class="am-f">Ад сет<select id="nAdset">${sets
        .map((s) => `<option value="${esc(s.id)}"${s.id === pick ? " selected" : ""}>${s.on ? "● " : "○ "}${esc(s.camp)} › ${esc(s.name)}</option>`)
        .join("")}</select></label>
      <div class="am-grid">
        <label class="am-f">Линк към страницата<input type="text" inputmode="url" id="nLink" placeholder="https://…" value="${esc(n.link || "")}"></label>
        <label class="am-f">Бутон<select id="nCta">${CTA.map(([k, t]) => `<option value="${k}"${(n.cta || "ORDER_NOW") === k ? " selected" : ""}>${t}</option>`).join("")}</select></label>
        <label class="am-f">Страница във Facebook (ID)<input type="text" id="nPage" inputmode="numeric" value="${esc(n.page || "")}"></label>
      </div>
      <div class="muted small" id="nInfo"></div>
    </section>
    <section class="card stack">
      <h2>2. Банери</h2>
      <p class="muted small" style="margin:0">Квадрат 1080×1080 или 4:5 (1080×1350). Всеки банер става отделна реклама. Качват се направо в библиотеката на профила в Meta.</p>
      <div class="row"><label class="btn"><input type="file" id="nFiles" accept="image/jpeg,image/png,image/webp" multiple hidden>＋ Избери банери</label>${admin ? `<button class="btn" id="nGen" type="button">✨ Направи банери с AI</button>` : ""}<span class="muted small" id="nUp"></span></div>
      <div class="am-gen" id="nGenBox" hidden></div>
      <div class="am-imgs" id="nImgs"></div>
    </section>
    <section class="card stack">
      <h2>3. Текст</h2>
      <label class="am-f">Какво да пише AI (ъгъл, оферта, за кого) – по желание<textarea id="nBrief" rows="3" placeholder="напр. зимна кука: студът връща болката в коленете; оферта 5 гела + 36 пластира подарък за 34,90 €">${esc(n.brief || "")}</textarea></label>
      <div class="row"><button class="btn" id="nAi" type="button">✨ Напиши 3 варианта с AI</button><span class="muted small">по правилата от „Цели и правила“, на езика на профила</span></div>
      <div class="am-vars" id="nVars"></div>
      <label class="chk am-own" id="nOwnRow" hidden><input type="checkbox" id="nOwn"${n.own === false ? "" : " checked"}> <span>✨ AI банерите тръгват всеки със <b>своя текст</b> (AI го написа за него – виж и промени с ✎ на банера). Полетата долу са за останалите банери.</span></label>
      <label class="am-f">Основен текст<textarea id="tPrimary" rows="6">${esc(n.texts.primary)}</textarea></label>
      <div class="am-grid"><label class="am-f">Заглавие<input type="text" id="tHead" maxlength="255" value="${esc(n.texts.headline)}"></label>
        <label class="am-f">Описание<input type="text" id="tDesc" maxlength="255" value="${esc(n.texts.description)}"></label></div>
      <label class="am-f">Име на рекламата (за теб)<input type="text" id="nName" value="${esc(n.name || "")}" placeholder="напр. Банер | Зимна кука | 29.11"></label>
    </section>
    <section class="card stack">
      <h2>4. Пусни</h2>
      <div class="row">${admin ? `<button class="btn primary" id="goActive" type="button">▶ Пусни сега</button><button class="btn" id="goPaused" type="button">Създай на пауза</button><button class="btn" id="goReady" type="button">В опашката (за автоматичния)</button>` : `<span class="muted">Само собственикът пуска реклами.</span>`}</div>
      <p class="muted small" style="margin:0">„В опашката“: готова реклама, която автоматичният режим пуска сам, когато в този ад сет останат по-малко от ${st.rep.goals.minActiveAds} работещи реклами. Новите реклами получават utm параметрите сами – поръчките им се виждат тук.</p>
    </section>
    <section class="card stack"><h2>Опашка и последни</h2><div id="nDrafts" class="muted">Зареждам…</div></section>`;

  const fill = async () => {
    const id = $("nAdset").value;
    if (!id) return;
    const d = await api(`/api/ads/adset?account=${encodeURIComponent(st.acc)}&id=${id}`).catch(() => null);
    if (!d) return;
    if (!$("nLink").value) $("nLink").value = d.link || "";
    if (!$("nPage").value) $("nPage").value = d.page_id || "";
    n.instagram = d.instagram_id || "";
    if (d.cta && !n.cta) $("nCta").value = d.cta;
    $("nInfo").textContent = d.examples.length ? `${d.examples.length} реклами в кампанията – AI ги ползва за продукта и офертата.` : "В кампанията няма реклами с текст – напиши задачата по-подробно.";
  };
  $("nAdset").onchange = () => {
    st.newAdset = $("nAdset").value;
    $("nLink").value = "";
    $("nPage").value = "";
    fill();
  };
  fill();

  const imgs = () => {
    const drawing = (ai().ideas || []).filter((i) => DRAWING.includes(i.status) && !i.error);
    $("nImgs").innerHTML =
      n.images
        .map(
          (im, i) => `<figure class="am-img${im.idea ? " ai" : ""}"><img src="${esc(im.preview || im.url)}" alt="${esc(im.name)}" referrerpolicy="no-referrer" data-zoom="${i}" title="Виж го голям">
            <figcaption title="${esc(im.why || im.name)}">${im.idea ? "✨ " : ""}${esc(im.name)}</figcaption>${im.idea ? `<button class="iconbtn am-ed" data-ed="${i}" type="button" aria-label="Текстът на банера ${esc(im.name)}" title="Текстът на банера">✎</button>` : ""}<button class="iconbtn" data-rm="${i}" type="button" aria-label="Махни">✕</button></figure>`,
        )
        .join("") +
      drawing.map((i) => `<figure class="am-img wait"><div class="am-ph"><span class="am-spin" aria-hidden="true"></span><span>рисува…</span></div><figcaption>✨ ${esc(i.angle || "…")}</figcaption></figure>`).join("");
    $("nOwnRow").hidden = !n.images.some((im) => im.texts?.primary);
  };
  imgs();
  $("nImgs").onclick = (e) => {
    const z = e.target.closest("[data-zoom]");
    if (z) {
      const im = n.images[Number(z.dataset.zoom)];
      return im && lightbox(im.preview || im.url, im.name);
    }
    const ed = e.target.closest("[data-ed]");
    if (ed) return aiTextDialog(Number(ed.dataset.ed));
    const b = e.target.closest("[data-rm]");
    if (!b) return;
    const [im] = n.images.splice(Number(b.dataset.rm), 1);
    // An AI banner taken out does not come back (the idea is refused; the plans learn from it).
    if (im?.idea) api(`/api/ads/ideas/${im.idea}/reject`, { method: "POST", body: {} }).catch(() => {});
    imgs();
  };

  // ---- ✨ Banners with AI (lib/ads-auto.mts novaStart): built on what has worked, they come here when ready ----
  const DRAWING = ["idea", "generating", "finishing"];
  function ai() {
    return st.novaAi?.acc === st.acc ? st.novaAi : { ideas: [], job: null };
  }
  const jobBusy = (j) => j && (j.status === "waiting" || j.status === "running");
  const aiBusy = (x) => jobBusy(x.job) || (x.ideas || []).some((i) => DRAWING.includes(i.status) && !i.error);
  /** A finished banner into the list (once); the ones with problems wait in the box above. */
  const takeReady = () => {
    const have = new Set(n.images.map((im) => im.idea).filter(Boolean));
    for (const i of ai().ideas || []) {
      if (have.has(i.id) || !i.image_hash || !(i.status === "ready" || (i.status === "review" && i.take))) continue;
      const t = i.texts || {};
      n.images.push({
        hash: i.image_hash,
        url: i.meta_url || i.image_url,
        preview: i.meta_url || i.image_url,
        name: i.angle || `AI банер ${i.id}`,
        idea: i.id,
        why: i.why || "",
        qa: i.qa || null,
        texts: { primary: t.primary || "", headline: t.headline || "", description: t.description || "" },
      });
    }
  };
  const genBox = () => {
    const x = ai();
    const box = $("nGenBox");
    const lines = [];
    const drawing = (x.ideas || []).filter((i) => DRAWING.includes(i.status) && !i.error);
    const done = (x.ideas || []).filter((i) => i.status === "ready" || i.status === "review").length;
    if (jobBusy(x.job))
      lines.push(`<div class="am-gen-st"><span class="am-spin" aria-hidden="true"></span><span>🧠 AI гледа кои реклами са донесли поръчки и измисля ${num(x.job.params?.n || 4)} банера с текст… <span class="muted">(1–3 мин; може да продължиш с другото)</span></span></div>`);
    else if (drawing.length)
      lines.push(`<div class="am-gen-st"><span class="am-spin" aria-hidden="true"></span><span>🎨 Рисува банерите: ${num(done)} от ${num(done + drawing.length)} готови… <span class="muted">(всеки се проверява – правопис, продукт, правила)</span></span></div>`);
    const recent = (t) => t && Date.now() - Date.parse(t) < 3600e3;
    if (x.job?.status === "failed" && recent(x.job.finished_at)) lines.push(`<div class="err small">AI не направи плана: ${esc(x.job.error || "грешка")}</div>`);
    else if (x.job?.result?.error && recent(x.job.finished_at) && !drawing.length) lines.push(`<div class="err small">${esc(x.job.result.error)}</div>`);
    for (const i of (x.ideas || []).filter((i) => i.status === "review" && !i.take)) {
      const pr = (i.qa?.problems || []).slice(0, 3).join("; ") || "ниска оценка";
      lines.push(`<div class="am-gen-it"><img src="${esc(i.meta_url || i.image_url || "")}" alt="${esc(i.angle)}" referrerpolicy="no-referrer" data-gz="${i.id}" title="Виж го голям">
        <div><b>✨ ${esc(i.angle)}</b><div class="small warn">⚠ AI проверката: ${esc(pr)}${i.qa?.score ? ` (оценка ${i.qa.score}/10)` : ""}</div>
        <div class="row"><button class="btn sm" type="button" data-take="${i.id}">＋ Добави въпреки това</button><button class="btn sm" type="button" data-again="${i.id}">↻ Нов банер</button><button class="btn sm" type="button" data-drop="${i.id}">✕ Махни</button></div></div></div>`);
    }
    for (const i of (x.ideas || []).filter((i) => i.status === "failed" || (i.status === "idea" && i.error)))
      lines.push(`<div class="am-gen-it bad"><div><b>✨ ${esc(i.angle)}</b> – <span class="err small">${esc(i.error || "не стана")}</span>
        <div class="row"><button class="btn sm" type="button" data-again="${i.id}">↻ Опитай пак</button><button class="btn sm" type="button" data-drop="${i.id}">✕ Махни</button></div></div></div>`);
    box.innerHTML = lines.join("");
    box.hidden = !lines.length;
  };
  let lastKick = Date.now();
  const loadAi = async () => {
    const acc = st.acc;
    const r = await api(`/api/ads/nova?account=${encodeURIComponent(acc)}`).catch(() => null);
    if (!r || st.tab !== "nova" || st.acc !== acc || !$("nImgs")) return;
    const took = new Set((ai().ideas || []).filter((i) => i.take).map((i) => i.id));
    // The ids come as text (bigint); here they are numbers everywhere.
    st.novaAi = { ...r, acc, ideas: r.ideas.map((i) => ({ ...i, id: Number(i.id), take: took.has(Number(i.id)) })) };
    takeReady();
    imgs();
    genBox();
    // One timer for the page (a redrawn tab replaces the old one).
    clearTimeout(st.novaPoll);
    if (aiBusy(st.novaAi))
      st.novaPoll = setTimeout(() => {
        if (document.hidden || st.tab !== "nova") return;
        // The background function does the work; if it stopped, the page asks for it again.
        if (admin && Date.now() - lastKick > 90_000) {
          lastKick = Date.now();
          api("/api/ads/auto/kick", { method: "POST", body: {} }).catch(() => {});
        }
        loadAi();
      }, 6000);
  };
  st.novaLoad = loadAi;
  loadAi();
  if (!st.novaVis) {
    st.novaVis = true;
    document.addEventListener("visibilitychange", () => {
      if (!document.hidden && st.tab === "nova" && st.novaAi && aiBusy(st.novaAi)) st.novaLoad?.();
    });
  }
  $("nGenBox").onclick = (e) => {
    const z = e.target.closest("[data-gz]");
    if (z) return lightbox(z.src, z.alt);
    const take = e.target.closest("[data-take]");
    if (take) {
      const i = ai().ideas.find((x) => x.id === Number(take.dataset.take));
      if (i) i.take = true;
      takeReady();
      imgs();
      return genBox();
    }
    const again = e.target.closest("[data-again]");
    if (again) return aiAgain(Number(again.dataset.again), "", again);
    const drop = e.target.closest("[data-drop]");
    if (drop)
      busy(drop, async () => {
        await api(`/api/ads/ideas/${drop.dataset.drop}/reject`, { method: "POST", body: {} });
        await loadAi();
      });
  };
  /** A new picture for an AI banner (with what to change); it comes back to the list when ready. */
  const aiAgain = (id, fix, btn) =>
    busy(btn, async () => {
      await api(`/api/ads/ideas/${id}/generate`, { method: "POST", body: fix ? { fix } : {} });
      const k = n.images.findIndex((im) => im.idea === id);
      if (k >= 0) n.images.splice(k, 1);
      const i = ai().ideas.find((x) => x.id === id);
      if (i) i.take = false;
      toast("Прави се нов банер – идва тук след минута-две.");
      await loadAi();
    });
  function aiTextDialog(k) {
    const im = n.images[k];
    if (!im) return;
    const t = im.texts || {};
    const pr = im.qa?.problems?.length ? `<div class="small warn">⚠ AI проверката: ${esc(im.qa.problems.slice(0, 3).join("; "))}</div>` : "";
    const d = dialog(`<form method="dialog" class="mh"><h2>✨ ${esc(im.name)}</h2><button class="iconbtn" value="close" aria-label="Затвори">✕</button></form>
      <form class="mb stack" id="aiTForm">
        <div class="am-ai-ed"><img src="${esc(im.preview || im.url)}" alt="${esc(im.name)}" referrerpolicy="no-referrer"><div class="small stack">${im.why ? `<div><b>Защо тази идея:</b> ${esc(im.why)}</div>` : ""}${pr}</div></div>
        <label class="am-f">Основен текст<textarea data-f="primary" rows="7">${esc(t.primary || "")}</textarea></label>
        <div class="am-grid"><label class="am-f">Заглавие<input type="text" data-f="headline" maxlength="255" value="${esc(t.headline || "")}"></label>
          <label class="am-f">Описание<input type="text" data-f="description" maxlength="255" value="${esc(t.description || "")}"></label></div>
        <label class="am-f">Нов банер – какво да е различно (по желание)<input type="text" data-f="fix" placeholder="напр. по-едър текст; детето да е по-голямо; без хора"></label>
      </form>
      <div class="mf"><button class="btn mfleft" type="button" id="aiTNew">↻ Нов банер</button><button class="btn" type="button" id="aiTCancel">Отказ</button><button class="btn primary" type="submit" form="aiTForm">Запази текста</button></div>`);
    const f = (x) => d.querySelector(`[data-f="${x}"]`).value.trim();
    d.querySelector("#aiTCancel").onclick = () => d.close();
    d.querySelector("#aiTForm").onsubmit = (e) => {
      e.preventDefault();
      im.texts = { primary: f("primary"), headline: f("headline"), description: f("description") };
      d.close();
      imgs();
    };
    d.querySelector("#aiTNew").onclick = (e) => {
      d.close();
      aiAgain(im.idea, f("fix"), e.currentTarget);
    };
  }
  if ($("nGen"))
    $("nGen").onclick = () => {
      const x = ai();
      const setName = $("nAdset").selectedOptions[0]?.textContent.replace(/^[●○]\s*/, "") || "";
      const fmt = x.format || "4:5";
      const d = dialog(`<form method="dialog" class="mh"><h2>✨ Банери с AI</h2><button class="iconbtn" value="close" aria-label="Затвори">✕</button></form>
        <form class="mb stack" id="aiGForm">
          ${st.novaAi?.acc === st.acc && !x.kie ? `<div class="err small">Няма връзка с kie.ai (там се рисуват банерите). Свържи я в таб „Автопилот“ → „Настройки на автопилота“.</div>` : ""}
          <p class="muted small" style="margin:0">AI гледа кои реклами в профила са донесли поръчки на добра цена – ъглите, сцените и думите им – и прави нови банери в същия дух за <b>${esc(setName)}</b>: всеки с различна идея и със свой текст. Всеки банер се проверява (правопис, продукт, правила), преди да дойде тук. Отнема 2–5 минути – може да продължиш с другото междувременно.</p>
          <div class="am-grid">
            <label class="am-f">Колко банера<select data-f="n">${[2, 3, 4, 6].map((k) => `<option${k === 4 ? " selected" : ""}>${k}</option>`).join("")}</select></label>
            <label class="am-f">Формат<select data-f="format">${[["4:5", "4:5 – фийд (1080×1350)"], ["1:1", "1:1 – квадрат"], ["9:16", "9:16 – Stories и Reels"]].map(([k, l]) => `<option value="${k}"${k === fmt ? " selected" : ""}>${l}</option>`).join("")}</select></label>
          </div>
          <label class="am-f">Какво да покажат – по желание<textarea data-f="brief" rows="3" placeholder="напр. детето решава задачи с картите вкъщи; акцент: спокойствие преди НВО по математика"></textarea></label>
          <p class="muted small" style="margin:0">Рисува ${esc(x.model || "моделът от Автопилота")} в kie.ai (плаща се там, по банер); лош банер се прави наново веднъж.</p>
        </form>
        <div class="mf"><button class="btn" type="button" id="aiGCancel">Отказ</button><button class="btn primary" type="submit" form="aiGForm" id="aiGGo">✨ Направи банерите</button></div>`);
      const f = (k) => d.querySelector(`[data-f="${k}"]`).value;
      d.querySelector("#aiGCancel").onclick = () => d.close();
      d.querySelector("#aiGForm").onsubmit = (e) => {
        e.preventDefault();
        busy(d.querySelector("#aiGGo"), async () => {
          const r = await api("/api/ads/nova", { method: "POST", body: { account: st.acc, adset: $("nAdset").value, n: Number(f("n")), format: f("format"), brief: f("brief").trim(), link: $("nLink").value.trim() } });
          d.close();
          st.novaAi = { ...ai(), acc: st.acc, job: r.job };
          genBox();
          lastKick = Date.now();
          await loadAi();
        });
      };
    };
  $("nFiles").onchange = async () => {
    const files = [...$("nFiles").files];
    $("nFiles").value = "";
    for (const [i, f] of files.entries()) {
      $("nUp").textContent = `Качвам ${i + 1} от ${files.length}…`;
      try {
        const data = await shrink(f);
        const r = await api("/api/ads/upload", { method: "POST", body: { account: st.acc, name: f.name.replace(/\.[^.]+$/, "") + ".jpg", data } });
        n.images.push({ hash: r.hash, url: r.url, preview: data, name: f.name.replace(/\.[^.]+$/, "") });
        imgs();
      } catch (e) {
        toast(`${f.name}: ${e.message}`, true);
      }
    }
    $("nUp").textContent = "";
  };

  const vars = () =>
    ($("nVars").innerHTML = n.variants
      .map((x, i) => `<div class="am-var"><div class="row spread"><b>${esc(x.angle || `Вариант ${i + 1}`)}</b><button class="btn sm" data-use="${i}" type="button">Използвай</button></div>
        <div class="small"><b>${esc(x.headline)}</b>${x.description ? ` · ${esc(x.description)}` : ""}</div><div class="small am-pre">${esc(x.primary)}</div></div>`)
      .join(""));
  vars();
  $("nVars").onclick = (e) => {
    const b = e.target.closest("[data-use]");
    if (!b) return;
    const x = n.variants[Number(b.dataset.use)];
    $("tPrimary").value = x.primary;
    $("tHead").value = x.headline;
    $("tDesc").value = x.description || "";
    if (!$("nName").value) $("nName").value = `${x.angle} | ${new Date().toLocaleDateString("bg-BG", { day: "2-digit", month: "2-digit" })}`;
  };
  $("nAi").onclick = (e) =>
    busy(e.currentTarget, async () => {
      n.brief = $("nBrief").value;
      const r = await api("/api/ads/texts", { method: "POST", body: { account: st.acc, adset: $("nAdset").value, link: $("nLink").value, brief: n.brief, n: 3 } });
      n.variants = r.variants;
      vars();
    });
  const keep = () => {
    // The listener stays on the view after another tab is opened – there the fields of „Нова реклама“ are gone.
    if (!$("nLink")) return;
    n.link = $("nLink").value.trim();
    n.cta = $("nCta").value;
    n.page = $("nPage").value.trim();
    n.brief = $("nBrief").value;
    n.name = $("nName").value.trim();
    n.texts = { primary: $("tPrimary").value.trim(), headline: $("tHead").value.trim(), description: $("tDesc").value.trim() };
  };
  // One listener only: every visit to „Нова реклама“ used to add one more to #view.
  if (novaKeep) v.removeEventListener("input", novaKeep);
  novaKeep = keep;
  v.addEventListener("input", keep);
  $("nOwn").onchange = () => (n.own = $("nOwn").checked);
  const go = (mode) => async (e) => {
    keep();
    if (!n.images.length) return toast("Качи поне един банер.", true);
    // An AI banner goes with its own text (if that is on); the others with the fields of step 3.
    const own = n.own !== false;
    const textsOf = (im) => (own && im.texts?.primary && im.texts?.headline ? im.texts : n.texts);
    if (n.images.some((im) => textsOf(im) === n.texts) && (!n.texts.primary || !n.texts.headline)) return toast("Напиши основен текст и заглавие.", true);
    if (!/^https:\/\//.test(n.link)) return toast("Линкът трябва да започва с https://", true);
    if (!n.page) return toast("Липсва страницата във Facebook (ID).", true);
    await busy(e.currentTarget, async () => {
      let ok = 0;
      for (const [i, im] of n.images.entries()) {
        const texts = textsOf(im);
        const base = n.name || texts.headline;
        const tag = im.name || String(i + 1);
        const name = n.images.length > 1 && tag !== base ? `${base} | ${tag}` : base;
        const d = await api("/api/ads/drafts", {
          method: "POST",
          body: { account: st.acc, adset_id: $("nAdset").value, name, image_hash: im.hash, image_url: im.url, link: n.link, page_id: n.page, texts, cta: n.cta, status: mode === "ready" ? "ready" : "draft", idea_id: im.idea || undefined },
        });
        if (mode !== "ready") await api(`/api/ads/drafts/${d.id}/launch`, { method: "POST", body: { status: mode === "active" ? "ACTIVE" : "PAUSED" } });
        ok++;
      }
      toast(mode === "ready" ? `${ok} реклами са в опашката.` : `${ok} реклами са създадени в Meta${mode === "active" ? " и тръгват след одобрението на Meta" : " (на пауза)"}.`);
      n.images = [];
      imgs();
      loadDrafts();
      st.rep = null;
    });
  };
  if ($("goActive")) {
    $("goActive").onclick = go("active");
    $("goPaused").onclick = go("paused");
    $("goReady").onclick = go("ready");
  }
  loadDrafts();
}

async function loadDrafts() {
  const box = $("nDrafts");
  if (!box) return;
  const { drafts } = await api(`/api/ads/drafts?account=${encodeURIComponent(st.acc)}`).catch(() => ({ drafts: [] }));
  const ST = { draft: "чернова", ready: "в опашката", launched: "пусната", failed: "грешка" };
  box.className = "";
  box.innerHTML = drafts.length
    ? `<div class="scroll"><table class="tbl"><thead><tr><th></th><th>Реклама</th><th>Ад сет</th><th>Статус</th><th></th></tr></thead><tbody>${drafts
        .map(
          (d) => `<tr><td>${d.image_url ? `<img class="am-thumb" src="${esc(d.image_url)}" alt="" referrerpolicy="no-referrer">` : ""}</td><td><b>${esc(d.name)}</b><div class="muted small">${esc(d.texts?.headline || "")}</div></td>
          <td class="small">${esc(d.adset_name || "–")}</td><td><span class="pill ${d.status === "launched" ? "delivered" : d.status === "failed" ? "returned" : ""}">${ST[d.status] || d.status}</span>${d.error ? `<div class="err small">${esc(d.error)}</div>` : ""}<div class="muted small">${when(d.launched_at || d.created_at)}</div></td>
          <td class="r">${admin && d.status !== "launched" ? `<button class="btn sm" data-launch="${d.id}" type="button">Пусни</button> <button class="iconbtn" data-del="${d.id}" type="button" aria-label="Изтрий">✕</button>` : ""}</td></tr>`,
        )
        .join("")}</tbody></table></div>`
    : `<div class="muted">Няма чернови.</div>`;
  box.querySelectorAll("[data-launch]").forEach((b) => (b.onclick = () => busy(b, () => api(`/api/ads/drafts/${b.dataset.launch}/launch`, { method: "POST", body: { status: "ACTIVE" } }).then(() => toast("Пусната.")).then(loadDrafts))));
  box.querySelectorAll("[data-del]").forEach((b) => (b.onclick = () => busy(b, () => api(`/api/ads/drafts/${b.dataset.del}/delete`, { method: "POST", body: {} }).then(loadDrafts))));
}

/** A picture → JPEG, at most 1440 px on the long side (a lighter upload; Meta shows 1080). */
function shrink(file) {
  return new Promise((ok, fail) => {
    const img = new Image();
    img.onload = () => {
      const k = Math.min(1, 1440 / Math.max(img.width, img.height));
      const c = document.createElement("canvas");
      c.width = Math.round(img.width * k);
      c.height = Math.round(img.height * k);
      const x = c.getContext("2d");
      x.fillStyle = "#fff";
      x.fillRect(0, 0, c.width, c.height);
      x.drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(img.src);
      ok(c.toDataURL("image/jpeg", 0.92));
    };
    img.onerror = () => fail(new Error("не е снимка"));
    img.src = URL.createObjectURL(file);
  });
}

// ---------- Цели и правила ----------

const FIELDS = [
  ["Цели", [
    ["targetCpa", "Целева цена на поръчка", "€", "до нея рекламата е печеливша и се скалира"],
    ["maxCpa", "Максимална цена на поръчка", "€", "над нея рекламата се спира"],
    ["targetRoas", "Целеви ROAS (взети пари / разход)", "", "0 = не се гледа"],
    ["targetOrdersDay", "Цел поръчки на ден", "", "0 = без цел; при достигната не вдига бюджета"],
    ["profitKeep", "Остава за фирмата (цени по печалба)", "%", "целева = рентабилната цена без този %"],
  ]],
  ["Бюджет", [
    ["dailyCap", "Дневен таван за профила", "€", "автоматичният никога не минава общо над него"],
    ["minBudget", "Най-малък бюджет на ад сет", "€/ден", ""],
    ["maxBudget", "Най-голям бюджет на ад сет", "€/ден", ""],
    ["scaleStep", "Вдигане с", "%", "Meta препоръчва до ~20%"],
    ["cutStep", "Сваляне с", "%", ""],
    ["scaleEveryHours", "Вдигане не по-често от", "часа", "за един и същ бюджет"],
  ]],
  ["Кога се спира и скалира", [
    ["killSpendX", "Спри реклама без поръчка след разход", "× целевата", ""],
    ["minOrdersToScale", "Поръчки, за да се скалира", "", ""],
    ["lookbackDays", "Дни, по които се съди", "дни", "при тридневен преглед с одобрение днес се изключва"],
    ["maxFrequency", "Максимална честота (7 дни)", "", "над нея – смени криейтива"],
    ["minCtr", "Минимален CTR", "%", "под него при 3000+ показа – слаб криейтив"],
    ["learningHours", "Нова реклама не се пипа", "часа", "освен ако харчи над 2 × макс. цена"],
    ["minActiveAds", "Работещи реклами в ад сет", "", "Andromeda: 3–5 различни концепции"],
  ]],
  ["Автоматика", [
    ["checkEveryHours", "Проверка на всеки", "часа", "При 72 ч с одобрение анализът е за 3 завършени дни, ако периодът е 3 дни"],
    ["hoursFrom", "Действа от", "ч", ""],
    ["hoursTo", "до", "ч", ""],
    ["collectRate", "% взети пратки", "%", "0 = от поръчките в OrderDesk"],
  ]],
];
const ALLOW = [
  ["allowPause", "Да спира губещите реклами"],
  ["allowBudgetUp", "Да вдига бюджета на печелившите"],
  ["allowBudgetDown", "Да сваля бюджета на губещите"],
  ["allowLaunch", "Да пуска готовите нови реклами от опашката"],
  ["allowReplace", "Да сменя уморените реклами с готова нова от опашката (новата влиза, уморената спира)"],
];

function viewCeli() {
  const a = acc();
  const s = st.ov.settings;
  const g = a.goals;
  const own = a.ownGoals || {};
  const dis = admin ? "" : " disabled";
  $("view").innerHTML = `
    <section class="card stack">
      <div class="row spread"><h2>${esc(a.name)}</h2><span class="muted small">${esc(a.id)} · ${esc(a.currency)}</span></div>
      <div class="am-grid">
        <label class="am-f am-chk"><input type="checkbox" id="cManaged"${a.managed ? " checked" : ""}${dis}> Управлявай този профил (тегли числата на 30 мин)</label>
        <label class="am-f">Магазин<select id="cShop"${dis}><option value="">– по поръчките –</option>${st.ov.shops.map((x) => `<option value="${esc(x.id)}"${a.shop === x.id ? " selected" : ""}>${esc(x.label)}</option>`).join("")}</select></label>
        <label class="am-f">Език на рекламите<select id="cLang"${dis}>${LANGS.map(([k, t]) => `<option value="${k}"${a.lang === k ? " selected" : ""}>${t}</option>`).join("")}</select></label>
        <div class="am-f">Режим на профила<a href="#nastroiki">${MODE[a.mode].t} · Управление</a></div>
      </div>
    </section>
    ${FIELDS.map(
      ([title, list]) => `<section class="card stack"><h2>${title}</h2><div class="am-goals">${list
        .map(
          ([k, label, unit, hint]) => `<label class="am-f"><span>${label}${own[k] != null ? ` <span class="pill" title="само за този профил">свое</span>` : ""}</span>
          <span class="am-in"><input type="number" step="any" data-g="${k}" value="${g[k]}"${dis}>${unit ? `<span class="muted small">${unit}</span>` : ""}</span>
          <span class="muted small">${g.profitGoals && (k === "targetCpa" || k === "maxCpa") ? "резерва – сега се смята от печалбата (таб „Печалба“)" : esc(hint)}${k === "killSpendX" ? ` = ${money(g.killSpendX * g.targetCpa)}` : ""}</span></label>`,
        )
        .join("")}</div>${title === "Цели" ? `<div class="am-allow"><label class="am-chk"><input type="checkbox" data-a="profitGoals"${g.profitGoals ? " checked" : ""}${dis}> Цените по печалба: целевата и максималната цена на поръчка се смятат сами от реалните поръчки (ДДС, стока, куриер, върнати пратки) – виж таб „Печалба“</label></div>` : ""}${title === "Автоматика" ? `<div class="am-allow">${ALLOW.map(([k, t]) => `<label class="am-chk"><input type="checkbox" data-a="${k}"${g[k] ? " checked" : ""}${dis}> ${t}</label>`).join("")}</div>` : ""}</section>`,
    ).join("")}
    ${admin ? `<div class="row"><button class="btn primary" id="gSave" type="button">Запази за ${esc(a.name)}</button><button class="btn" id="gAll" type="button">Запази като общи (за всички профили)</button><button class="btn link" id="gReset" type="button">Върни общите за този профил</button></div>` : ""}
    <section class="card stack">
      <h2>Общи</h2>
      ${admin?`<details><summary style="cursor:pointer">Настрой преглед на 72 часа</summary>
      <p>Три завършени дни, 72 часа обучение и интервал за увеличение. Само с одобрение. Старите предложения изтичат. Автоматичното създаване на нови реклами се изключва. Запазват се сумите и целите на всеки профил.</p>
      ${st.ov.accounts.filter(x=>x.managed&&x.mode!=="auto").map(x=>`<label class="row"><input type="checkbox" data-review-profile="${esc(x.id)}"> ${esc(x.name)} · ${esc(MODE[x.mode].t)} · ${x.goals.checkEveryHours} ч</label>`).join("")}
      <button class="btn" type="button" id="cycleApply">Приложи за избраните профили</button></details>`:""}
      <div class="am-grid">
        <div class="am-f">Общ режим за профили без настройка<b>${MODE[s.mode].t}</b>Избери режим за всеки профил в „Автопилот“.</div>
        <label class="am-f am-chk"><input type="checkbox" id="sNotify"${s.notify ? " checked" : ""}${dis}> Известия в Telegram (предложения и какво е направено)</label>
        <label class="am-f am-chk"><input type="checkbox" id="sAi"${s.aiDaily ? " checked" : ""}${dis}> AI анализ всяка сутрин (след 8 ч, за всеки управляван профил – ползва AI кредити)</label>
      </div>
      <label class="am-f">Правила за текстовете (AI ги спазва винаги)<textarea id="sRules" rows="8"${dis}>${esc(s.copyRules)}</textarea></label>
      ${admin ? `<div class="row"><button class="btn primary" id="sSave" type="button">Запази общите</button><button class="btn link" id="sRulesReset" type="button">Върни правилата по подразбиране</button></div>` : ""}
    </section>`;
  if (!admin) return;
  $("cycleApply").onclick=e=>busy(e.currentTarget,async()=>{
    const reviewProfiles=Array.from(document.querySelectorAll("[data-review-profile]:checked"),el=>el.dataset.reviewProfile);
    if(!reviewProfiles.length)return toast("Избери профили.");
    st.ov=await api("/api/ads/settings",{method:"POST",body:{reviewProfiles}});
    st.rep=null;
    renderHead();viewCeli();toast("Запазено с одобрение.");
  });
  const read = () => {
    const goals = {};
    document.querySelectorAll("[data-g]").forEach((i) => (goals[i.dataset.g] = i.value));
    document.querySelectorAll("[data-a]").forEach((i) => (goals[i.dataset.a] = i.checked));
    return goals;
  };
  const accPatch = () => ({ managed: $("cManaged").checked, shop: $("cShop").value, lang: $("cLang").value });
  $("gSave").onclick = (e) =>
    busy(e.currentTarget, async () => {
      st.ov = await api("/api/ads/settings", { method: "POST", body: { accounts: { [st.acc]: { ...accPatch(), goals: read() } } } });
      st.rep = null;
      toast("Запазено.");
      viewCeli();
    });
  $("gAll").onclick = (e) =>
    busy(e.currentTarget, async () => {
      st.ov = await api("/api/ads/settings", { method: "POST", body: { defaults: read(), accounts: { [st.acc]: { ...accPatch(), goals: {} } } } });
      st.rep = null;
      toast("Запазено като общи.");
      viewCeli();
    });
  $("gReset").onclick = (e) =>
    busy(e.currentTarget, async () => {
      st.ov = await api("/api/ads/settings", { method: "POST", body: { accounts: { [st.acc]: { goals: {} } } } });
      st.rep = null;
      viewCeli();
    });
  $("sSave").onclick = (e) =>
    busy(e.currentTarget, async () => {
      st.ov = await api("/api/ads/settings", { method: "POST", body: { notify: $("sNotify").checked, aiDaily: $("sAi").checked, copyRules: $("sRules").value } });
      st.rep = null;
      toast("Запазено.");
      viewCeli();
    });
  $("sRulesReset").onclick = () => ($("sRules").value = st.ov.defaultRules);
}

// ---------- Дневник ----------

async function viewLog() {
  const v = $("view");
  v.innerHTML = `<div class="loading muted">Зареждам…</div>`;
  const selected = st.acc;
  const { log } = await api(`/api/ads/log?account=${encodeURIComponent(st.acc)}`);
  if (selected !== st.acc || st.tab !== "dnevnik") return;
  const BY = (b) => (b === "auto" ? "🤖 Автоматичен" : b.startsWith("user:") ? "Ръчно" : "Одобрено");
  const ST = { done: ["направено", "delivered"], failed: ["неуспешно", "returned"], rejected: ["отказано", "canceled"], expired: ["остаряло", "canceled"], undone: ["върнато", "at_office"], noted: ["бележка", ""] };
  const ch = (x) =>
    x.kind === "budget" ? `${money(x.before?.eur)} → <b>${money(x.after?.eur)}</b>` : x.kind === "pause" ? "⏸ спряна" : x.kind === "activate" ? "▶ пусната" : x.kind === "launch_draft" ? "▶ нова реклама" : x.kind === "swap" ? `🔄 смяна: новата „${esc(x.after?.name || "")}“ пусната, тази спряна` : x.kind === "copy" ? "копие" : x.kind === "rename" ? `✎ ново име: <b>${esc(x.after?.name || "")}</b>` : x.kind === "replace" ? `🖼 нов банер${x.after?.mode === "same" ? "" : " (нова реклама, старата спряна)"}` : esc(KIND[x.kind] || x.kind);
  v.innerHTML = `<section class="card stack"><h2>Дневник</h2>${
    log.length
      ? `<div class="scroll"><table class="tbl"><thead><tr><th>Кога</th><th>Кой</th><th>Какво</th><th>Обект</th><th>Причина</th><th>Статус</th><th></th></tr></thead><tbody>${log
          .map(
            (x) => `<tr><td class="small" title="${esc(when(x.created_at))}">${esc(ago(x.created_at))}</td><td class="small">${BY(x.by)}</td><td>${ch(x)}</td><td class="small">${esc(x.object_name)}</td>
            <td class="small">${esc(x.reason)}${x.error ? `<div class="err">${esc(x.error)}</div>` : ""}</td><td><span class="pill ${ST[x.status]?.[1] || ""}">${ST[x.status]?.[0] || x.status}</span></td>
            <td class="r">${admin && x.status === "done" && ["pause", "activate", "budget", "launch_draft", "swap", "rename"].includes(x.kind) ? `<button class="btn sm" data-undo="${x.id}" type="button">Върни</button>` : ""}</td></tr>`,
          )
          .join("")}</tbody></table></div>`
      : `<div class="muted">Още няма действия.</div>`
  }</section>`;
  v.querySelectorAll("[data-undo]").forEach((b) => (b.onclick = () => busy(b, () => api(`/api/ads/undo/${b.dataset.undo}`, { method: "POST", body: {} }).then(() => toast("Върнато.")).then(viewLog))));
}

// ---------- AI анализ ----------

async function viewAi() {
  const v = $("view");
  v.innerHTML = `<div class="loading muted">Зареждам…</div>`;
  const selected = st.acc;
  const { notes } = await api(`/api/ads/notes?account=${encodeURIComponent(st.acc)}`);
  if (selected !== st.acc || st.tab !== "analiz") return;
  v.innerHTML = `<section class="card stack"><div class="row spread"><h2>AI анализ и план</h2>${admin ? `<button class="btn primary" id="aiGo" type="button">✨ Направи анализ сега</button>` : ""}</div>
    <p class="muted small" style="margin:0">Claude чете 3 дни при преглед на 72 часа и 7 дни при останалите настройки на профила: разход от Meta, реалните поръчки и взетите пари от OrderDesk, лендингите (Clarity) и пътя на клиента, и пише какво става и какво да се направи днес. Около минута.</p>
    ${notes.length ? notes.map((n, i) => `<details class="am-note"${i === 0 ? " open" : ""}><summary><b>${esc(when(n.created_at))}</b></summary><div class="am-pre">${esc(n.text)}</div></details>`).join("") : `<div class="muted">Още няма анализ.</div>`}</section>`;
  if ($("aiGo"))
    $("aiGo").onclick = (e) =>
      busy(e.currentTarget, async () => {
        await api("/api/ads/analyze", { method: "POST", body: { account: st.acc } });
        await viewAi();
      });
}

// ---------- Връзка с Meta ----------

function viewConnect() {
  const ov = st.ov;
  const v = $("view");
  v.innerHTML = `
    <section class="card stack">
      <h2>Връзка с Meta</h2>
      ${
        ov.connected
          ? `<div class="note">Свързан${ov.me?.name ? ` като <b>${esc(ov.me.name)}</b>` : ""} от ${esc(when(ov.addedAt))}.${ov.lastError ? `<div class="err">Последна грешка: ${esc(ov.lastError)}</div>` : ""}</div>`
          : `<p style="margin:0">Постави токена на System User от Business Manager. Пази се криптиран; само OrderDesk го ползва.</p>`
      }
      ${admin ? `<label class="am-f">${ov.connected ? "Нов токен (смяна)" : "Токен"}<input type="password" id="tok" autocomplete="off" spellcheck="false" placeholder="EAA…"></label>
      <div class="row"><button class="btn primary" id="tokGo" type="button">Свържи</button>${ov.connected ? `<button class="btn danger" id="tokOff" type="button">Прекъсни връзката</button>` : ""}</div>` : ""}
      <details><summary class="small">Откъде е токенът</summary><ol class="small" style="margin:6px 0 0;padding-left:18px">
        <li>business.facebook.com → Настройки на бизнес портфолиото → <b>System users</b> → избери потребителя (напр. „Tablo App“).</li>
        <li><b>Generate token</b> → приложение (напр. beevenom) → Expiration: <b>Never</b>.</li>
        <li>Права: <b>ads_management</b>, <b>ads_read</b>, <b>business_management</b>, <b>pages_show_list</b>, <b>pages_read_engagement</b>.</li>
        <li>Копирай токена и го постави тук. Системният потребител трябва да има достъп до рекламните профили (Assign assets).</li></ol></details>
    </section>
    ${
      ov.accounts.length
        ? `<section class="card stack"><h2>Рекламни профили</h2><div class="scroll"><table class="tbl"><thead><tr><th>Управлявай</th><th>Профил</th><th>Магазин</th><th>Режим</th><th>Обновен</th></tr></thead><tbody>${ov.accounts
            .map(
              (a) => `<tr><td><label class="am-sw"><input type="checkbox" data-man="${esc(a.id)}"${a.managed ? " checked" : ""}${admin ? "" : " disabled"}><span></span></label></td>
              <td><b>${esc(a.name)}</b><div class="muted small">${esc(a.id)} · ${esc(a.currency)}${a.status && a.status !== 1 ? ` · <span class="err">неактивен в Meta</span>` : ""}</div>${a.last_error ? `<div class="err small">${esc(a.last_error)}</div>` : ""}</td>
              <td><select data-shop="${esc(a.id)}"${admin ? "" : " disabled"}><option value="">–</option>${ov.shops.map((x) => `<option value="${esc(x.id)}"${a.shop === x.id ? " selected" : ""}>${esc(x.label)}</option>`).join("")}</select></td>
              <td>${MODE[a.mode].t}</td><td class="small">${a.synced_at ? esc(ago(a.synced_at)) : "–"}</td></tr>`,
            )
            .join("")}</tbody></table></div>
            <p class="muted small" style="margin:0">Управляваните профили се обновяват на 30 минути; с тях работи полуавтоматичният и автоматичният режим.</p></section>`
        : ""
    }
    <section class="card stack"><h2>Поръчките по реклама</h2>
      <p class="small" style="margin:0">Новите реклами от OrderDesk получават utm параметрите сами. За старите: в Ads Manager → реклама → „Проследяване“ → „Параметри на URL адреса“ постави:</p>
      <div class="row"><input type="text" readonly value="${esc(ov.utm)}" style="flex:1;font-family:ui-monospace,monospace;font-size:13px" id="utm"><button class="btn sm" id="utmCopy" type="button">Копирай</button></div></section>`;
  if ($("utmCopy")) $("utmCopy").onclick = () => navigator.clipboard.writeText($("utm").value).then(() => toast("Копирано."));
  if (!admin) return;
  $("tokGo").onclick = (e) =>
    busy(e.currentTarget, async () => {
      const token = $("tok").value.trim();
      if (!token) return toast("Постави токена.", true);
      const r = await api("/api/ads/connect", { method: "POST", body: { token } });
      $("tok").value = "";
      st.ov = r.overview;
      toast(`Свързано! Виждам ${r.accounts} рекламни профила. Избери кои да се управляват.`);
      render();
    });
  if ($("tokOff"))
    $("tokOff").onclick = (e) =>
      busy(e.currentTarget, async () => {
        await api("/api/ads/disconnect", { method: "POST", body: {} });
        await loadOverview();
        render();
      });
  v.querySelectorAll("[data-man]").forEach(
    (i) =>
      (i.onchange = () =>
        busy(null, async () => {
          st.ov = await api("/api/ads/settings", { method: "POST", body: { accounts: { [i.dataset.man]: { managed: i.checked } } } });
          if (i.checked) {
            st.acc = i.dataset.man;
            toast("Тегля рекламите от Meta…");
            await api("/api/ads/sync", { method: "POST", body: { account: st.acc } }).catch((e) => toast(e.message, true));
            st.ov = await api("/api/ads");
          }
          render();
        })),
  );
  v.querySelectorAll("[data-shop]").forEach((s) => (s.onchange = () => busy(null, async () => (st.ov = await api("/api/ads/settings", { method: "POST", body: { accounts: { [s.dataset.shop]: { shop: s.value } } } })))));
}

async function startManager() {
  try {
    await loadOverview();
    render();
  } catch (e) {
    $("view").innerHTML = `<section class="card stack"><strong>Не успях да заредя профилите.</strong><div>${esc(e.message)}</div><button class="btn" type="button" id="amRetry">Опитай отново</button></section>`;
    $("amRetry").onclick = startManager;
  }
}
await startManager();

import { managerChat } from "./manager-chat.js";
managerChat({user:me,api,scope:()=>({
  label:($("acc").selectedOptions[0]?.textContent || "Без профил")+" · "+(st.tab==="tablo" && st.inboxDays ? st.inboxDays+" дни" : PERIODS.find(([d])=>d===st.days)?.[1] || ""),
  valid:!!st.acc,params:{area:"ads",account:st.acc,days:st.tab==="tablo" && st.inboxDays || st.days}
})});

const chatButton = document.querySelector(".pagehead h1").parentElement.querySelector("button");
if (chatButton) {
  chatButton.removeAttribute("style");
  chatButton.setAttribute("aria-label",chatButton.textContent);
  chatButton.title = chatButton.textContent;
  chatButton.textContent = "Чат";
  chatButton.classList.add("fd-chat");
}
