// Рекламен мениджър: Meta рекламите в OrderDesk – табло с решенията, цели и правила, нови реклами, дневник,
// AI анализ и връзката с Meta. Данните: /api/ads/* (functions/ads.mts).
import { api, esc, eur, num, shell, when, ago, qs, setQs } from "./app.js";

const $ = (id) => document.getElementById(id);
const me = await shell("menidzhar");
const admin = me.role === "admin";

const TABS = [
  ["tablo", "Табло"],
  ["nova", "Нова реклама"],
  ["celi", "Цели и правила"],
  ["dnevnik", "Дневник"],
  ["analiz", "AI анализ"],
  ["vruzka", "Връзка с Meta"],
];
const PERIODS = [
  [1, "Днес"],
  [3, "3 дни"],
  [7, "7 дни"],
  [14, "14 дни"],
  [30, "30 дни"],
];
const MODE = {
  manual: { t: "Ръчен", d: "Показва какво да се направи – ти натискаш бутоните." },
  semi: { t: "Полуавтоматичен", d: "Подготвя действията на всеки няколко часа – ти ги одобряваш с един клик. Известие в Telegram." },
  auto: { t: "Автоматичен", d: "Сам спира, пуска и сменя бюджетите няколко пъти на ден, за да стигне целите – в границите, които си задал. Всичко е в Дневника и може да се върне." },
};
const KIND = { pause: "Спри", activate: "Пусни", budget: "Бюджет", launch_draft: "Нова реклама", need_creatives: "Нужни криейтиви", copy: "Копие" };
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
  ["ro", "румънски"],
  ["en", "английски"],
];

const st = {
  tab: TABS.some(([k]) => k === location.hash.slice(1)) ? location.hash.slice(1) : "tablo",
  acc: qs().get("a") || localStorage.getItem("am-acc") || "",
  days: Number(qs().get("d")) || 7,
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
  $("tabs").innerHTML = TABS.map(([k, t]) => `<button type="button" role="tab" data-t="${k}" class="${st.tab === k ? "on" : ""}" aria-selected="${st.tab === k}">${t}${k === "tablo" && st.rep?.proposals?.length ? ` <span class="n">${st.rep.proposals.length}</span>` : ""}</button>`).join("");
}
$("tabs").onclick = (e) => {
  const b = e.target.closest("button[data-t]");
  if (!b) return;
  st.tab = b.dataset.t;
  history.replaceState(null, "", `${location.pathname}${location.search}#${st.tab}`);
  render();
};
window.addEventListener("hashchange", () => {
  const t = location.hash.slice(1);
  if (TABS.some(([k]) => k === t) && t !== st.tab) {
    st.tab = t;
    render();
  }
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
  $("period").hidden = !accs.length || st.tab !== "tablo";
  $("period").innerHTML = PERIODS.map(([d, t]) => `<button type="button" data-d="${d}" class="${st.days === d ? "on" : ""}">${t}</button>`).join("");
  $("syncBtn").hidden = !accs.length || !admin;
  const acc = accs.find((a) => a.id === st.acc);
  $("modeTag").hidden = !acc;
  if (acc) {
    $("modeTag").className = `am-mode ${acc.mode}`;
    $("modeTag").textContent = MODE[acc.mode].t;
  }
}
$("acc").onchange = () => {
  st.acc = $("acc").value;
  localStorage.setItem("am-acc", st.acc);
  setQs({ a: st.acc });
  st.rep = null;
  renderHead();
  render();
};
$("period").onclick = (e) => {
  const b = e.target.closest("button[data-d]");
  if (!b) return;
  st.days = Number(b.dataset.d);
  setQs({ d: st.days });
  renderHead();
  loadReport();
};
$("syncBtn").onclick = (e) =>
  busy(e.currentTarget, async () => {
    const r = await api("/api/ads/sync", { method: "POST", body: { account: st.acc } });
    const x = r[st.acc];
    if (x?.error) toast(x.error, true);
    else toast(`Обновено от Meta: ${num(x?.ads || 0)} реклами, ${num(x?.stats || 0)} реда с числа.`);
    await loadOverview();
    await loadReport();
  });

// ---------- data ----------

async function loadOverview() {
  st.ov = await api("/api/ads");
  renderHead();
}
async function loadReport() {
  if (!st.acc || st.tab !== "tablo") return render();
  $("view").innerHTML = `<div class="loading muted">Зареждам…</div>`;
  try {
    st.rep = await api(`/api/ads/report?account=${encodeURIComponent(st.acc)}&days=${st.days}`);
  } catch (e) {
    st.rep = null;
    $("view").innerHTML = `<div class="card err">${esc(e.message)}</div>`;
    return;
  }
  render();
}

function render() {
  renderTabs();
  renderHead();
  const ov = st.ov;
  if (!ov) return;
  if (!ov.connected && st.tab !== "vruzka") {
    $("view").innerHTML = `<section class="card stack"><h2>Свържи OrderDesk с Meta</h2>
      <p style="margin:0">За да виждаш и управляваш рекламите оттук, постави токена от Business Manager веднъж.</p>
      <div><a class="btn primary" href="#vruzka">Към „Връзка с Meta“</a></div></section>`;
    return;
  }
  if (ov.connected && !ov.accounts.length && st.tab !== "vruzka") {
    $("view").innerHTML = `<section class="card">Токенът не вижда нито един рекламен профил. Провери в Business Manager → System users → Assign assets.</section>`;
    return;
  }
  ({ tablo: viewTablo, nova: viewNova, celi: viewCeli, dnevnik: viewLog, analiz: viewAi, vruzka: viewConnect })[st.tab]();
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
    ${r.account.last_error ? `<div class="note err">Meta: ${esc(r.account.last_error)}</div>` : ""}
    ${r.tracking && r.tracking.of && r.tracking.ads < r.tracking.of * 0.8 ? `<div class="note">Само <b>${num(r.tracking.ads)} от ${num(r.tracking.of)}</b> работещи реклами имат utm параметрите – за останалите OrderDesk не знае кои поръчки са техни и ги смята по покупките в Meta. Сложи реда от <a href="#vruzka">„Връзка с Meta“</a> на всички реклами (в Ads Manager се маркират няколко → „Редактиране“ → „Параметри на URL адреса“).</div>` : ""}
    <section class="card am-modebar">
      <div class="am-modes" role="radiogroup" aria-label="Режим">${Object.entries(MODE)
        .map(([k, m]) => `<button type="button" role="radio" aria-checked="${r.mode === k}" data-mode="${k}" class="${r.mode === k ? "on " + k : ""}"${admin ? "" : " disabled"}><b>${m.t}</b></button>`)
        .join("")}</div>
      <div class="small muted am-modetxt">${esc(MODE[r.mode].d)}</div>
      ${admin ? `<button class="btn sm" id="runNow" type="button">${r.mode === "auto" ? "Провери и действай сега" : r.mode === "semi" ? "Подготви предложения сега" : "Преизчисли"}</button>` : ""}
    </section>
    <section class="tiles am-tiles">
      ${tile("Разход", money(t.spend), `${r.days === 1 ? "днес" : `${r.days} дни`} · ${money(r.totalBudget)}/ден бюджет · таван ${money(g.dailyCap)}`)}
      ${tile("Поръчки", f2(t.conv), `${num(t.orders)} вързани в OrderDesk · Meta: ${f2(t.purchases)} · 1 покупка ≈ ${f2(r.ratio)} поръчки`)}
      ${tile("Цена на поръчка", `<span class="${cpaCls}">${money(t.cpa)}</span>`, `цел ${money(g.targetCpa)} · макс. ${money(g.maxCpa)}`)}
      ${tile("Очаквани взети пари", money(t.value), `ROAS ${f2(t.roas)}${g.targetRoas ? ` (цел ${f2(g.targetRoas)})` : ""} · взети пратки ${f2(r.collect)}% · ср. поръчка ${money(r.avgOrder)}`)}
    </section>
    ${chart(r.daily)}
    <section class="card stack" id="todo"></section>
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
        const x = await api("/api/ads/run", { method: "POST", body: { account: st.acc } });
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
    html += `<div class="row spread"><h2>${r.mode === "auto" ? "Какво ще направи автоматичният" : "Какво да се направи"} <span class="muted">${acts.length || ""}</span></h2>
      ${r.mode === "auto" ? `<span class="muted small">на всеки ${f2(r.goals.checkEveryHours)} ч, ${r.goals.hoursFrom}–${r.goals.hoursTo} ч</span>` : ""}</div>`;
    html += acts.length
      ? `<div class="am-acts">${acts
          .map((a, i) =>
            actRow(
              a,
              a.kind === "need_creatives"
                ? `<a class="btn sm" href="#nova" data-newin="${esc(a.id)}">Нова реклама</a>`
                : admin
                  ? `<button class="btn sm${r.mode === "manual" ? " primary" : ""}" data-do="${i}" type="button">Направи</button>`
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
          else await api("/api/ads/do", { method: "POST", body: { account: st.acc, kind: a.kind, level: a.level, id: a.id, to: a.to, reason: a.reason } });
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
          : a.kind === "need_creatives"
            ? "<b>🖼 Нужни нови криейтиви</b>"
            : `<b>${esc(KIND[a.kind] || a.kind)}</b>`;
  return `<div class="am-act ${a.kind}"><div class="am-actmain"><div>${what} · ${esc(a.name || "")}</div><div class="muted small">${esc(a.reason || "")}</div></div><div class="row">${buttons}</div></div>`;
}

function renderTree() {
  const r = st.rep;
  const g = r.goals;
  const onlyOn = st.onlyOn;
  const cpaCls = (x) => (x.cpa == null ? "" : x.cpa <= g.targetCpa ? "ok" : x.cpa > g.maxCpa ? "err" : "");
  const sw = (o) =>
    `<label class="am-sw" title="${o.on ? "Работи – натисни, за да спре" : "Спряна – натисни, за да тръгне"}"><input type="checkbox" data-sw="${esc(o.id)}" data-level="${o.level}"${o.status === "ACTIVE" ? " checked" : ""}${admin ? "" : " disabled"}><span></span></label>`;
  const eff = (o) => (o.status === "ACTIVE" && !o.on ? `<span class="pill" title="${esc(o.effective)}">${esc(EFF[o.effective] || o.effective || "")}</span>` : "");
  const budget = (o) =>
    o.budget != null
      ? `<button class="linkbtn am-budget" data-budget="${esc(o.id)}" data-level="${o.level}" data-cur="${o.budget}" type="button"${admin ? "" : " disabled"}>${money(o.budget)}</button>`
      : o.lifetime != null
        ? `<span class="muted small">${money(o.lifetime)} общо</span>`
        : `<span class="muted small">${o.level === "adset" && o.cbo ? "CBO" : "–"}</span>`;
  const ordersCell = (o) =>
    `${o.estimated ? `<span title="оценка по покупките в Meta">≈</span>` : ""}<b>${f2(o.conv)}</b>${o.orders ? `<div class="muted small">${num(o.orders)} реални${o.returned ? ` · ${num(o.returned)} върн.` : ""}</div>` : o.purchases ? `<div class="muted small">Meta ${f2(o.purchases)}</div>` : ""}`;
  const cells = (o) => `<td class="r">${money(o.spend)}</td><td class="r">${ordersCell(o)}</td><td class="r ${cpaCls(o)}">${money(o.cpa)}</td>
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
          <td class="r small">${lp ? `<span title="${esc(lp.path)} · хора от Meta: ${num(lp.people)}">${lp.conv != null ? pctTxt(lp.conv) : `${num(lp.people)} души`}</span>${lp.scroll != null ? `<div class="muted">скрол ${pctTxt(lp.scroll)}</div>` : ""}${ad.landingWeak ? `<div class="err">слаб лендинг</div>` : ""}` : "–"}</td>
          <td></td><td class="r">${ad.body || ad.thumb ? `<button class="iconbtn" data-view="${esc(ad.id)}" type="button" aria-label="Виж рекламата">👁</button>` : ""}</td></tr>`);
      }
    }
  }
  $("tree").innerHTML = rows.length
    ? `<table class="tbl am-tbl"><thead><tr><th>Име</th><th class="r">Бюджет/ден</th><th class="r">Разход</th><th class="r">Поръчки</th><th class="r">Цена/поръчка</th><th class="r">CTR</th><th class="r">CPM</th><th class="r">Честота</th><th class="r">Лендинг</th><th></th><th></th></tr></thead><tbody>${rows.join("")}</tbody></table>`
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
  tree.querySelectorAll("[data-sw]").forEach(
    (i) =>
      (i.onchange = async () => {
        const on = i.checked;
        i.disabled = true;
        try {
          await api("/api/ads/do", { method: "POST", body: { account: st.acc, kind: on ? "activate" : "pause", level: i.dataset.level, id: i.dataset.sw } });
          toast(on ? "Пусната." : "Спряна.");
          await loadReport();
        } catch (e) {
          i.checked = !on;
          i.disabled = false;
          toast(e.message, true);
        }
      }),
  );
  tree.querySelectorAll("[data-budget]").forEach((b) => (b.onclick = () => budgetDialog(b.dataset.budget, b.dataset.level, Number(b.dataset.cur))));
  tree.querySelectorAll("[data-menu]").forEach((b) => (b.onclick = () => objMenu(b, b.dataset.menu, b.dataset.level)));
  tree.querySelectorAll("[data-view]").forEach((b) => (b.onclick = () => viewAd(b.dataset.view)));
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
      await loadReport();
    });
}

function objMenu(btn, id, level) {
  document.querySelector(".am-pop")?.remove();
  const o = findObj(id);
  const pop = document.createElement("div");
  pop.className = "pop am-pop";
  const items = [];
  if (level === "adset") items.push(["new", "＋ Нова реклама тук"]);
  if (level === "adset" || level === "campaign") items.push(["copy", level === "adset" ? "Копие на ад сета (на пауза)" : "Копие на кампанията (на пауза)"]);
  items.push([o?.status === "ACTIVE" ? "pause" : "activate", o?.status === "ACTIVE" ? "⏸ Спри" : "▶ Пусни"]);
  pop.innerHTML = items.map(([k, t]) => `<button type="button" data-k="${k}">${t}</button>`).join("");
  document.body.append(pop);
  const r = btn.getBoundingClientRect();
  pop.style.cssText = `position:fixed;top:${r.bottom + 4}px;left:${Math.max(8, r.right - 240)}px;width:240px;z-index:50;display:grid`;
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
    if (k === "new") {
      st.newAdset = id;
      location.hash = "nova";
      return;
    }
    busy(null, async () => {
      await api("/api/ads/do", { method: "POST", body: { account: st.acc, kind: k, level, id } });
      toast(k === "copy" ? "Копието е направено и е на пауза – смени името и бюджета му и го пусни." : "Направено.");
      await loadReport();
    });
  };
}

function viewAd(id) {
  const a = findObj(id);
  if (!a) return;
  const d = dialog(`<form method="dialog" class="mh"><h2>${esc(a.name)}</h2><button class="iconbtn" value="close" aria-label="Затвори">✕</button></form>
    <div class="mb">${a.thumb ? `<img src="${esc(a.thumb)}" alt="" style="max-width:100%;border-radius:10px" referrerpolicy="no-referrer">` : ""}
      ${a.title ? `<b>${esc(a.title)}</b>` : ""}<div style="white-space:pre-wrap">${esc(a.body || "")}</div>
      ${a.link ? `<div class="small"><a href="${esc(a.link)}" target="_blank" rel="noopener">${esc(a.link)}</a></div>` : ""}
      <div class="kv small"><dt>Разход</dt><dd>${money(a.spend)}</dd><dt>Поръчки</dt><dd>${f2(a.conv)} (${num(a.orders)} реални, Meta ${f2(a.purchases)})</dd>
      <dt>Взети / върнати</dt><dd>${num(a.delivered)} / ${num(a.returned)} · ${money(a.taken)}</dd><dt>CTR · CPC</dt><dd>${pctTxt(a.ctr)} · ${money(a.cpc)}</dd>
      <dt>Честота (7 дни)</dt><dd>${a.freq != null ? f2(a.freq) : "–"}</dd><dt>Възраст</dt><dd>${Math.round(a.ageH / 24)} дни</dd></div></div>`);
  void d;
}

async function setMode(mode) {
  const a = acc();
  if (mode === a.mode) return;
  if (mode === "auto") {
    const g = st.rep.goals;
    const d = dialog(`<form method="dialog" class="mh"><h2>Автоматичен режим</h2><button class="iconbtn" value="close" aria-label="Затвори">✕</button></form>
      <div class="mb"><p style="margin:0">OrderDesk ще управлява <b>${esc(a.name)}</b> сам на всеки ${f2(g.checkEveryHours)} ч между ${g.hoursFrom} и ${g.hoursTo} ч:</p>
        <ul style="margin:0;padding-left:18px">
          <li>${g.allowPause ? "спира" : "<s>спира</s>"} реклами над ${money(g.maxCpa)}/поръчка или ${money(g.killSpendX * g.targetCpa)} разход без поръчка;</li>
          <li>${g.allowBudgetUp ? "вдига" : "<s>вдига</s>"} бюджета на печелившите с ${f2(g.scaleStep)}% (до ${money(g.maxBudget)}/ден на ад сет, не по-често от ${f2(g.scaleEveryHours)} ч);</li>
          <li>${g.allowBudgetDown ? "сваля" : "<s>сваля</s>"} бюджета на губещите с ${f2(g.cutStep)}% (до ${money(g.minBudget)});</li>
          <li>${g.allowLaunch ? "пуска" : "<s>пуска</s>"} готовите нови реклами от опашката, когато в ад сет останат под ${g.minActiveAds};</li>
          <li>никога не минава общо <b>${money(g.dailyCap)}/ден</b> за профила.</li></ul>
        <p class="muted small" style="margin:0">Границите се сменят в „Цели и правила“. Всичко е в Дневника и може да се върне. ${st.ov.settings.notify ? "Ще получаваш известие в Telegram." : ""}</p></div>
      <div class="mf"><button class="btn" type="button" id="mNo">Откажи</button><button class="btn primary" type="button" id="mYes">Включи автоматичния</button></div>`);
    d.querySelector("#mNo").onclick = () => d.close();
    d.querySelector("#mYes").onclick = (e) =>
      busy(e.currentTarget, async () => {
        await saveAccount({ mode: "auto", managed: true });
        d.close();
        await loadReport();
      });
    return;
  }
  await busy(null, async () => {
    await saveAccount({ mode, managed: true });
    await loadReport();
  });
}

async function saveAccount(patch) {
  st.ov = await api("/api/ads/settings", { method: "POST", body: { accounts: { [st.acc]: patch } } });
  renderHead();
}

// ---------- Нова реклама ----------

async function viewNova() {
  const v = $("view");
  if (!st.acc) return;
  if (!st.rep || st.rep.account.id !== st.acc) {
    v.innerHTML = `<div class="loading muted">Зареждам…</div>`;
    st.rep = await api(`/api/ads/report?account=${encodeURIComponent(st.acc)}&days=${st.days}`).catch(() => null);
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
      <div class="row"><label class="btn"><input type="file" id="nFiles" accept="image/jpeg,image/png,image/webp" multiple hidden>＋ Избери банери</label><span class="muted small" id="nUp"></span></div>
      <div class="am-imgs" id="nImgs"></div>
    </section>
    <section class="card stack">
      <h2>3. Текст</h2>
      <label class="am-f">Какво да пише AI (ъгъл, оферта, за кого) – по желание<textarea id="nBrief" rows="3" placeholder="напр. зимна кука: студът връща болката в коленете; оферта 5 гела + 36 пластира подарък за 34,90 €">${esc(n.brief || "")}</textarea></label>
      <div class="row"><button class="btn" id="nAi" type="button">✨ Напиши 3 варианта с AI</button><span class="muted small">по правилата от „Цели и правила“, на езика на профила</span></div>
      <div class="am-vars" id="nVars"></div>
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

  const imgs = () =>
    ($("nImgs").innerHTML = n.images
      .map((im, i) => `<figure class="am-img"><img src="${esc(im.preview || im.url)}" alt=""><figcaption>${esc(im.name)}</figcaption><button class="iconbtn" data-rm="${i}" type="button" aria-label="Махни">✕</button></figure>`)
      .join(""));
  imgs();
  $("nImgs").onclick = (e) => {
    const b = e.target.closest("[data-rm]");
    if (!b) return;
    n.images.splice(Number(b.dataset.rm), 1);
    imgs();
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
    n.link = $("nLink").value.trim();
    n.cta = $("nCta").value;
    n.page = $("nPage").value.trim();
    n.brief = $("nBrief").value;
    n.name = $("nName").value.trim();
    n.texts = { primary: $("tPrimary").value.trim(), headline: $("tHead").value.trim(), description: $("tDesc").value.trim() };
  };
  v.addEventListener("input", keep);
  const go = (mode) => async (e) => {
    keep();
    if (!n.images.length) return toast("Качи поне един банер.", true);
    if (!n.texts.primary || !n.texts.headline) return toast("Напиши основен текст и заглавие.", true);
    if (!/^https:\/\//.test(n.link)) return toast("Линкът трябва да започва с https://", true);
    if (!n.page) return toast("Липсва страницата във Facebook (ID).", true);
    await busy(e.currentTarget, async () => {
      let ok = 0;
      for (const [i, im] of n.images.entries()) {
        const name = `${n.name || n.texts.headline}${n.images.length > 1 ? ` | ${im.name || i + 1}` : ""}`;
        const d = await api("/api/ads/drafts", {
          method: "POST",
          body: { account: st.acc, adset_id: $("nAdset").value, name, image_hash: im.hash, image_url: im.url, link: n.link, page_id: n.page, texts: n.texts, cta: n.cta, status: mode === "ready" ? "ready" : "draft" },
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
    ? `<table class="tbl"><thead><tr><th></th><th>Реклама</th><th>Ад сет</th><th>Статус</th><th></th></tr></thead><tbody>${drafts
        .map(
          (d) => `<tr><td>${d.image_url ? `<img class="am-thumb" src="${esc(d.image_url)}" alt="" referrerpolicy="no-referrer">` : ""}</td><td><b>${esc(d.name)}</b><div class="muted small">${esc(d.texts?.headline || "")}</div></td>
          <td class="small">${esc(d.adset_name || "–")}</td><td><span class="pill ${d.status === "launched" ? "delivered" : d.status === "failed" ? "returned" : ""}">${ST[d.status] || d.status}</span>${d.error ? `<div class="err small">${esc(d.error)}</div>` : ""}<div class="muted small">${when(d.launched_at || d.created_at)}</div></td>
          <td class="r">${admin && d.status !== "launched" ? `<button class="btn sm" data-launch="${d.id}" type="button">Пусни</button> <button class="iconbtn" data-del="${d.id}" type="button" aria-label="Изтрий">✕</button>` : ""}</td></tr>`,
        )
        .join("")}</tbody></table>`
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
    ["lookbackDays", "Дни, по които се съди", "дни", "включително днес"],
    ["maxFrequency", "Максимална честота (7 дни)", "", "над нея – смени криейтива"],
    ["minCtr", "Минимален CTR", "%", "под него при 3000+ показа – слаб криейтив"],
    ["learningHours", "Нова реклама не се пипа", "часа", "освен ако харчи над 2 × макс. цена"],
    ["minActiveAds", "Работещи реклами в ад сет", "", "Andromeda: 3–5 различни концепции"],
  ]],
  ["Автоматика", [
    ["checkEveryHours", "Проверка на всеки", "часа", ""],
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
        <label class="am-f">Режим<select id="cMode"${dis}><option value="">като общия (${MODE[s.mode].t})</option>${Object.entries(MODE).map(([k, m]) => `<option value="${k}"${a.ownMode === k ? " selected" : ""}>${m.t}</option>`).join("")}</select></label>
      </div>
    </section>
    ${FIELDS.map(
      ([title, list]) => `<section class="card stack"><h2>${title}</h2><div class="am-goals">${list
        .map(
          ([k, label, unit, hint]) => `<label class="am-f"><span>${label}${own[k] != null ? ` <span class="pill" title="само за този профил">свое</span>` : ""}</span>
          <span class="am-in"><input type="number" step="any" data-g="${k}" value="${g[k]}"${dis}>${unit ? `<span class="muted small">${unit}</span>` : ""}</span>
          <span class="muted small">${esc(hint)}${k === "killSpendX" ? ` = ${money(g.killSpendX * g.targetCpa)}` : ""}</span></label>`,
        )
        .join("")}</div>${title === "Автоматика" ? `<div class="am-allow">${ALLOW.map(([k, t]) => `<label class="am-chk"><input type="checkbox" data-a="${k}"${g[k] ? " checked" : ""}${dis}> ${t}</label>`).join("")}</div>` : ""}</section>`,
    ).join("")}
    ${admin ? `<div class="row"><button class="btn primary" id="gSave" type="button">Запази за ${esc(a.name)}</button><button class="btn" id="gAll" type="button">Запази като общи (за всички профили)</button><button class="btn link" id="gReset" type="button">Върни общите за този профил</button></div>` : ""}
    <section class="card stack">
      <h2>Общи</h2>
      <div class="am-grid">
        <label class="am-f">Режим по подразбиране<select id="sMode"${dis}>${Object.entries(MODE).map(([k, m]) => `<option value="${k}"${s.mode === k ? " selected" : ""}>${m.t}</option>`).join("")}</select></label>
        <label class="am-f am-chk"><input type="checkbox" id="sNotify"${s.notify ? " checked" : ""}${dis}> Известия в Telegram (предложения и какво е направено)</label>
        <label class="am-f am-chk"><input type="checkbox" id="sAi"${s.aiDaily ? " checked" : ""}${dis}> AI анализ всяка сутрин (след 8 ч, за всеки управляван профил – ползва AI кредити)</label>
      </div>
      <label class="am-f">Правила за текстовете (AI ги спазва винаги)<textarea id="sRules" rows="8"${dis}>${esc(s.copyRules)}</textarea></label>
      ${admin ? `<div class="row"><button class="btn primary" id="sSave" type="button">Запази общите</button><button class="btn link" id="sRulesReset" type="button">Върни правилата по подразбиране</button></div>` : ""}
    </section>`;
  if (!admin) return;
  const read = () => {
    const goals = {};
    document.querySelectorAll("[data-g]").forEach((i) => (goals[i.dataset.g] = i.value));
    document.querySelectorAll("[data-a]").forEach((i) => (goals[i.dataset.a] = i.checked));
    return goals;
  };
  const accPatch = () => ({ managed: $("cManaged").checked, shop: $("cShop").value, lang: $("cLang").value, mode: $("cMode").value });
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
      st.ov = await api("/api/ads/settings", { method: "POST", body: { mode: $("sMode").value, notify: $("sNotify").checked, aiDaily: $("sAi").checked, copyRules: $("sRules").value } });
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
  const { log } = await api(`/api/ads/log?account=${encodeURIComponent(st.acc)}`);
  const BY = (b) => (b === "auto" ? "🤖 Автоматичен" : b.startsWith("user:") ? "Ръчно" : "Одобрено");
  const ST = { done: ["направено", "delivered"], failed: ["неуспешно", "returned"], rejected: ["отказано", "canceled"], expired: ["остаряло", "canceled"], undone: ["върнато", "at_office"], noted: ["бележка", ""] };
  const ch = (x) =>
    x.kind === "budget" ? `${money(x.before?.eur)} → <b>${money(x.after?.eur)}</b>` : x.kind === "pause" ? "⏸ спряна" : x.kind === "activate" ? "▶ пусната" : x.kind === "launch_draft" ? "▶ нова реклама" : x.kind === "copy" ? "копие" : esc(KIND[x.kind] || x.kind);
  v.innerHTML = `<section class="card stack"><h2>Дневник</h2>${
    log.length
      ? `<div class="scroll"><table class="tbl"><thead><tr><th>Кога</th><th>Кой</th><th>Какво</th><th>Обект</th><th>Причина</th><th>Статус</th><th></th></tr></thead><tbody>${log
          .map(
            (x) => `<tr><td class="small" title="${esc(when(x.created_at))}">${esc(ago(x.created_at))}</td><td class="small">${BY(x.by)}</td><td>${ch(x)}</td><td class="small">${esc(x.object_name)}</td>
            <td class="small">${esc(x.reason)}${x.error ? `<div class="err">${esc(x.error)}</div>` : ""}</td><td><span class="pill ${ST[x.status]?.[1] || ""}">${ST[x.status]?.[0] || x.status}</span></td>
            <td class="r">${admin && x.status === "done" && ["pause", "activate", "budget", "launch_draft"].includes(x.kind) ? `<button class="btn sm" data-undo="${x.id}" type="button">Върни</button>` : ""}</td></tr>`,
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
  const { notes } = await api(`/api/ads/notes?account=${encodeURIComponent(st.acc)}`);
  v.innerHTML = `<section class="card stack"><div class="row spread"><h2>AI анализ и план</h2>${admin ? `<button class="btn primary" id="aiGo" type="button">✨ Направи анализ сега</button>` : ""}</div>
    <p class="muted small" style="margin:0">Claude чете последните 7 дни на профила: разход от Meta, реалните поръчки и взетите пари от OrderDesk, лендингите (Clarity) и пътя на клиента, и пише какво става и какво да се направи днес. Около минута.</p>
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

await loadOverview();
if (st.tab === "tablo") loadReport();
else render();
