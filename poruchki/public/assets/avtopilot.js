import { knowledgeCard,bindKnowledge,editRule } from "./business-memory.js";
// Рекламен мениджър → таб „Автопилот“: идеите и банерите (kie.ai), планът на Claude (анализ, ъгли, защо), ъглите с
// числата им, конкуренцията (библиотеката с реклами на Meta) и настройките. Данните: /api/ads/auto*, /api/ads/ideas/*.
import { resultsCard, dailyCard, memoryCard, bindMemory, trendsCard } from "./creative-insights.js";
import { api, esc, num, when, ago } from "./app.js";

const KINDS = { iterate: ["Развива печеливш ъгъл", "win"], new: ["Нов ъгъл", "learn"], gap: ["Празнина при конкуренцията", "fatigue"] };
const STATUS = {
  idea: "Идея",
  generating: "Прави се банерът…",
  finishing: "Проверявам банера…",
  review: "Провери банера",
  ready: "Готова",
  launched: "Пусната",
  rejected: "Отказана",
  failed: "Не стана",
};
const POLL_MS = 8000;
const KICK_MS = 90_000;

let E; // what menidzhar.js gives: st, admin, toast, busy, dialog, money, f2, pctTxt, acc, lightbox
let ov = null; // GET /api/ads/auto
let pollT = 0;
let lastKick = 0;
let loadedFor = "";

const $ = (id) => document.getElementById(id);
const busyIdeas = (ideas, jobs) => ideas.some((i) => i.status === "generating" || i.status === "finishing") || (jobs || []).some((j) => j.status === "waiting" || j.status === "running");

export async function viewAvtopilot(env) {
  E = env;
  clearTimeout(pollT);
  const v = $("view");
  if (loadedFor !== E.st.acc || !ov) v.innerHTML = `<div class="loading muted">Зареждам…</div>`;
  const account = E.st.acc;
  try {
    const next = await api(`/api/ads/auto?account=${encodeURIComponent(account)}`);
    if (account !== E.st.acc || E.st.tab !== "avtopilot") return;
    ov = next;
    loadedFor = account;
  } catch (e) {
    if (account !== E.st.acc || E.st.tab !== "avtopilot") return;
    v.innerHTML = `<div class="card err">${esc(e.message)}</div>`;
    return;
  }
  if (E.st.tab !== "avtopilot") return;
  draw();
}

function draw() {
  const v = $("view");
  v.innerHTML = `${headCard()}${knowledgeCard(ov,E.admin)}${resultsCard(ov.results, ov.offerLimits, ov.memory?.target)}${dailyCard(ov.strategy,ov.memory)}<section class="card stack" id="apIdeas"></section>${memoryCard(ov.memory)}${planCard()}${anglesCard()}${marketCard()}${E.admin ? settingsCard() : ""}`;
  drawIdeas();
  bindHead();
  bindMemory(ov, E, planDialog);
  bindKnowledge(ov,E);
  bindMarket();
  if (E.admin) bindSettings();
  schedule();
}

// ---------- the head: on/off, what it does, the buttons ----------

function headCard() {
  const a = E.acc();
  const s = ov.settings;
  const mode = ov.mode;
  const on = s.enabled && !s.account.off;
  const what = !ov.kie.connected
    ? `<div class="note">За да прави банери, автопилотът трябва да е свързан с <b>kie.ai</b> – постави ключа в „Настройки на автопилота“ най-долу.</div>`
    : !on
      ? `<p style="margin:0">Изключен – работи само с бутоните.</p>`
      : mode === "auto"
        ? `<p style="margin:0">Работи <b>сам</b>: всеки ден чете данните, пише план с ъглите, прави банерите (до ${num(s.perDay)} на ден), проверява ги и ги слага в опашката. Новата реклама влиза, когато ад сет остане с по-малко реклами или реклама се умори – уморената спира. Всичко е в Дневника.</p>`
        : mode === "semi"
          ? `<p style="margin:0">Прави плана и банерите сам (до ${num(s.perDay)} на ден), а <b>ти ги одобряваш</b> – „Пусни сега“ или „В опашката“.</p>`
          : `<p style="margin:0">Профилът е в <b>ръчен</b> режим – автопилотът работи само с бутоните. Избери полуавтоматичен или автоматичен режим от Табло, за да работи сам.</p>`;
  const jobs = ov.jobs || [];
  const open = jobs.find((j) => j.status === "waiting" || j.status === "running");
  const lastFail = jobs[0]?.status === "failed" ? jobs[0] : null;
  const need = (ov.need || []).filter(x => x.need > 0 && (!ov.strategy || ov.strategy.decisions.some(d => d.id === x.id && d.need > 0)));
  return `<section class="card stack">
    <div class="row spread"><h2>🤖 Автопилот за нови реклами</h2>
      ${E.admin ? `<label class="row small" style="gap:8px">${on ? "Включен" : "Изключен"}<span class="am-sw"><input type="checkbox" id="apOn"${on ? " checked" : ""}${ov.kie.connected ? "" : " disabled"}><span></span></span></label>` : `<span class="pill${on ? " delivered" : ""}">${on ? "Включен" : "Изключен"}</span>`}</div>
    ${what}
    <div class="ap-stats">
      <div><span class="muted small">Банери днес</span><b>${num(ov.today.made)} / ${num(ov.today.perDay)}</b></div>
      <div><span class="muted small">kie.ai</span><b>${ov.kie.connected ? (ov.kie.credits != null ? `${num(Math.round(ov.kie.credits))} кредита` : "свързан") : "не е свързан"}</b></div>
      <div><span class="muted small">Конкуренция</span><b>${ov.market.total ? `${num(ov.market.ads.length)} реклами` : "–"}</b></div>
      <div><span class="muted small">Последен план</span><b>${ov.plans[0] ? esc(ago(ov.plans[0].created_at)) : "–"}</b></div>
    </div>
    ${ov.kie.lastError ? `<div class="err small">kie.ai: ${esc(ov.kie.lastError)}</div>` : ""}
    ${open ? `<div class="note">🧠 Пиша плана – чета данните, конкуренцията и пътя на клиента… (1–2 минути)</div>` : ""}
    ${lastFail ? `<div class="err small">Последният план не стана: ${esc(lastFail.error || "")}</div>` : ""}
    ${need.length ? `<div class="small">Нужни нови реклами: ${need.map((x) => `<b>${esc(x.name)}</b> – още ${num(x.need)} <span class="muted">(работят ${num(x.active)}${x.tired ? `, уморени ${num(x.tired)}` : ""})</span>`).join(" · ")}</div>` : ""}
    ${
      E.admin
        ? `<div class="row wrap">
        <button class="btn primary" id="apPlan" type="button"${open ? " disabled" : ""}>🧠 Нов план и идеи</button>
        <button class="btn" id="apRun" type="button"${ov.kie.connected ? "" : " disabled"} title="Банери от чакащите идеи, където ад сетовете имат нужда (и нов план, ако идеите свършат)">▶ Пусни автопилота сега</button>
        <button class="btn" id="apAdd" type="button">+ Своя идея</button></div>`
        : ""
    }
  </section>`;
}

function bindHead() {
  if (!E.admin) return;
  if ($("apOn"))
    $("apOn").onchange = (e) =>
      E.busy(null, async () => {
        const on = e.target.checked;
        await api("/api/ads/auto/settings", { method: "POST", body: { enabled: on || ov.settings.enabled, accounts: { [E.st.acc]: { off: !on } } } });
        E.toast(on ? "Автопилотът е включен." : "Автопилотът е изключен за този профил.");
        await viewAvtopilot(E);
      });
  $("apPlan").onclick = () => planDialog();
  $("apRun").onclick = (e) =>
    E.busy(e.currentTarget, async () => {
      const r = await api("/api/ads/auto/run", { method: "POST", body: { account: E.st.acc } });
      const x = r[E.st.acc] || {};
      const started = x.start?.started || 0;
      const err = x.start?.errors?.[0] || x.market?.error || r.skipped;
      E.toast(started ? `Правя ${num(started)} банера.` + (x.plan ? " И пиша нов план." : "") : x.plan ? "Пиша нов план – идеите свършиха." : err ? String(err) : "Няма нужда от нови банери сега.", !started && !x.plan && !!err);
      await viewAvtopilot(E);
    });
  $("apAdd").onclick = () => ideaDialog(null);
}

function planDialog(source = null) {
  const account = E.st.acc;
  const sets = (ov.adsets || []).filter(x => !source || source.adsets.includes(x.id));
  const d = E.dialog(`<form method="dialog" class="mh"><h2>Нов план и идеи</h2><button class="iconbtn" value="close" aria-label="Затвори">✕</button></form>
    <div class="mb stack">
      <p class="small" style="margin:0">Claude чете всичко за профила: разхода и рекламите от Meta, реалните поръчки и взетите пари, продуктите, лендингите (Clarity), откъде идват клиентите, ъглите досега и конкуренцията – и пише анализ и идеи за нови реклами, всяка с причината в числата.</p>
      <label class="am-f">Колко идеи<select id="pN">${[2, 3, 4, 5, 6].map((n) => `<option${n === 4 ? " selected" : ""}>${n}</option>`).join("")}</select></label>
      <label class="am-f">Ад сет<select id="pSet">${source ? "" : '<option value="">където има нужда</option>'}${sets.map((x) => `<option value="${esc(x.id)}">${esc(x.name)} · ${esc(x.campaign)}</option>`).join("")}</select></label>
      <label class="am-f">Задача (по желание)<textarea id="pBrief" rows="3" placeholder="напр. „Коледа – подарък за родителите“ или „повече за болката сутрин“"></textarea></label>
    </div>
    <div class="mf"><button class="btn" type="button" id="pNo">Откажи</button><button class="btn primary" type="button" id="pGo">🧠 Напиши плана</button></div>`);
  if (source) {
    d.querySelector("#pN").value = "3";
    d.querySelector("h2").textContent = "Идеи от „" + source.name + "“";
    d.querySelector("#pBrief").value = "Развий причината за покупка в различна сцена. После провери друг мотив и отговори на конкретно възражение. За всеки тест посочи какво измерваме.";
    d.querySelector("p").textContent = `${source.market} · ${source.page} · ${num(source.orders)} свързани поръчки, ${num(source.delivered)} взети и ${num(source.returned)} върнати. След „Напиши плана“ AI ще създаде идеи. При включен автопилот той може да ги използва според режима на профила.`;
  }
  d.querySelector("#pNo").onclick = () => d.close();
  d.querySelector("#pGo").onclick = (e) =>
    E.busy(e.currentTarget, async () => {
      if (account !== E.st.acc) throw new Error("Профилът се промени. Отвори плана отново.");
      await api("/api/ads/auto/plan", { method: "POST", body: { account, focus: source?.id, n: Number(d.querySelector("#pN").value), adset: d.querySelector("#pSet").value, brief: d.querySelector("#pBrief").value.trim() } });
      d.close();
      E.toast("Пиша плана – около минута-две. Страницата ще се обнови сама.");
      await viewAvtopilot(E);
    });
}

// ---------- the ideas and their banners ----------

const GROUPS = [
  ["look", "Чакат твоя преглед", (i) => i.status === "review" || (i.status === "ready" && i.draft_status === "draft")],
  ["queue", "В опашката – влизат, когато ад сетът има нужда", (i) => i.status === "ready" && i.draft_status !== "draft"],
  ["making", "Правят се", (i) => i.status === "generating" || i.status === "finishing"],
  ["ideas", "Идеи без банер", (i) => i.status === "idea"],
  ["live", "Пуснати", (i) => i.status === "launched"],
  ["bad", "Отказани и неуспешни", (i) => i.status === "rejected" || i.status === "failed"],
];

function drawIdeas() {
  const box = $("apIdeas");
  if (!box) return;
  const ideas = ov.ideas || [];
  const parts = GROUPS.map(([k, t, f]) => [k, t, ideas.filter(f)]).filter(([, , xs]) => xs.length);
  box.innerHTML = `<h2>Идеи и банери <span class="muted">${ideas.length || ""}</span></h2>${
    parts.length
      ? parts
          .map(([k, t, xs]) =>
            k === "bad"
              ? `<details><summary class="small"><b>${t}</b> <span class="muted">${xs.length}</span></summary><div class="am-gal" style="margin-top:10px">${xs.map(ideaCard).join("")}</div></details>`
              : `<div class="stack" style="gap:8px"><div class="small"><b>${t}</b> <span class="muted">${xs.length}</span></div><div class="am-gal">${xs.map(ideaCard).join("")}</div></div>`,
          )
          .join("")
      : `<div class="muted">Още няма идеи. ${E.admin ? "Натисни „🧠 Нов план и идеи“ – или включи автопилота и той ще ги направи сам." : ""}</div>`
  }`;
  bindIdeas(box);
}

function ideaCard(i) {
  const img = i.meta_url || i.image_url || "";
  const t = i.texts || {};
  const [kindTxt, kindCls] = KINDS[i.kind] || KINDS.new;
  const qa = i.qa || null;
  const r = i.result;
  const making = i.status === "generating" || i.status === "finishing";
  const btn = (act, label, cls = "", title = "") => `<button class="btn sm${cls ? ` ${cls}` : ""}" data-ap="${act}" data-id="${i.id}" type="button"${title ? ` title="${esc(title)}"` : ""}>${label}</button>`;
  let acts = "";
  if (E.admin) {
    const regen = btn("regen", "🎨 Генерирай нов банер", "ap-regen", "Нова картинка по тази идея – можеш да кажеш какво да е различно");
    const edit = btn("edit", "✎ Промени", "", "Текстът на рекламата, думите на банера, сцената, ад сетът");
    const upload = btn("upload", "⬆ Качи банер", "", "Своя снимка от компютъра или телефона вместо банера от AI");
    if (i.status === "idea") acts = btn("gen", "🎨 Направи банер", "primary") + upload + edit + btn("rej", "✕", "", "Откажи идеята");
    else if (i.status === "review" || (i.status === "ready" && i.draft_status === "draft"))
      acts = btn("launch", "▶ Пусни сега", "primary") + btn("queue", "В опашката", "", "Влиза, когато ад сетът има нужда (автоматичен режим) или с предложение (полуавтоматичен)") + regen + upload + edit + btn("rej", "✕", "", "Откажи");
    else if (i.status === "ready") acts = btn("launch", "▶ Пусни сега", "primary") + regen + upload + edit + btn("rej", "✕", "", "Махни от опашката");
    else if (i.status === "failed") acts = regen + upload + edit + btn("rej", "✕", "", "Откажи");
    else if (i.status === "launched")
      acts = btn("regen", "🎨 Генерирай нов банер", "ap-regen", "Нова реклама по същата идея с нов банер – тази продължава да върви") + btn("upload", "⬆ Качи банер", "", "Нова реклама по същата идея със своя снимка – тази продължава да върви");
    else if (i.status === "rejected") acts = btn("gen", "🎨 Все пак направи банер");
  }
  if(E.admin && ov.knowledge) acts+=btn("remember","Запомни насока","","Обратна връзка за следващите идеи в тази група");
  return `<article class="am-card ap-card" data-idea="${i.id}">
    <div class="am-cimg ap-img${i.format === "9:16" ? " tall" : i.format === "1:1" ? " sq" : ""}">
      ${img ? `<button class="am-cimgbtn" type="button" data-ap="full" data-id="${i.id}" aria-label="Банерът в цял размер"><img src="${esc(img)}" alt="" loading="lazy" referrerpolicy="no-referrer"></button>` : `<div class="ap-ph">${making ? `<span class="ap-spin" aria-hidden="true"></span><span>${esc(STATUS[i.status])}</span>` : `<span class="ap-ov">${esc(i.overlay || i.angle)}</span><span class="muted small">${esc(i.visual || "")}</span>`}</div>`}
      <span class="am-ckind">${esc(STATUS[i.status] || i.status)}${qa?.own ? " · твой банер" : qa?.score ? ` · ${qa.score}/10` : ""}</span>
    </div>
    <div class="am-cbody">
      <div class="am-ctop"><b class="am-cname" title="${esc(i.angle)}">${esc(i.angle || "Идея")}</b></div>
      <div><span class="am-v ${kindCls}">${kindTxt}</span>${i.plan_id ? "" : ` <span class="pill">своя идея</span>`}</div>
      ${i.adset_name ? `<div class="muted small am-cpath">${esc(i.adset_name)}</div>` : ""}
      ${i.why ? `<div class="small ap-why"><b>Защо:</b> ${esc(i.why)}</div>` : ""}
      ${i.test ? `<div class="small muted"><b>Проверява:</b> ${esc(i.test)}</div>` : ""}
      ${qa?.ratings ? `<details class="small"><summary>Проверка на визията · ${num(qa.sum)}/12</summary>${Object.entries({ hook:"Внимание", product:"Яснота на продукта", value:"Полза", mobile:"Четимост", distinctive:"Отличимост", action:"Следваща стъпка" }).map(([k,v])=>`<div>${v} · ${num(qa.ratings[k])}/2</div>`).join("")}</details>` : ""}
      ${qa && (qa.problems || []).length && i.status !== "launched" ? `<div class="small ${qa.verdict === "ok" ? "muted" : "err"}">${i.status === "review" ? "Проверката: " : "Първият опит: "}${esc(qa.problems.join("; "))}</div>` : ""}
      ${i.error && i.status !== "launched" ? `<div class="small err">${esc(i.error)}</div>` : ""}
      ${i.draft_error ? `<div class="small err">${esc(i.draft_error)}</div>` : ""}
      ${
        r
          ? `<dl class="am-cnum"><div><dt>Разход</dt><dd>${E.money(r.spend)}</dd></div><div><dt>Поръчки</dt><dd>${E.f2(r.conv)}</dd></div><div><dt>€/поръчка</dt><dd>${E.money(r.cpa)}</dd></div></dl>
             ${r.verdict && r.verdict.v !== "off" ? `<div><span class="am-v ${r.verdict.v}">${esc(r.verdict.label)}</span> <span class="muted small">${esc(r.verdict.why || "")}</span></div>` : !r.on ? `<div class="muted small">спряна</div>` : ""}`
          : ""
      }
      <details class="small"><summary>Текстът</summary><div class="stack" style="gap:4px;margin-top:6px">
        ${t.headline ? `<div><b>${esc(t.headline)}</b>${t.description ? ` <span class="muted">· ${esc(t.description)}</span>` : ""}</div>` : ""}
        <div class="am-pre">${esc(t.primary || "")}</div>
        ${i.overlay ? `<div class="muted">На банера: „${esc(i.overlay)}“</div>` : ""}
        ${i.visual ? `<div class="muted">Сцена: ${esc(i.visual)}</div>` : ""}</div></details>
      ${acts ? `<div class="am-cact ap-acts">${acts}</div>` : ""}
    </div>
  </article>`;
}

function bindIdeas(box) {
  box.querySelectorAll("[data-ap]").forEach((b) => {
    const id = Number(b.dataset.id);
    const idea = () => ov.ideas.find((x) => Number(x.id) === id);
    const run = (fn, msg) => E.busy(b, async () => {
      await fn();
      if (msg) E.toast(msg);
      await viewAvtopilot(E);
    });
    b.onclick = () => {
      const k = b.dataset.ap;
      if (k === "remember") return editRule(ov,E,null,idea());
      if (k === "full") return fullImage(idea());
      if (k === "edit") return ideaDialog(idea());
      if (k === "regen") return regenDialog(idea());
      if (k === "upload") return pickBanner(b, idea());
      if (k === "gen") return run(() => api(`/api/ads/ideas/${id}/generate`, { method: "POST", body: {} }), "Правя банера – 20 секунди до 2 минути. Страницата ще се обнови сама.");
      if (k === "launch") return run(() => api(`/api/ads/ideas/${id}/approve`, { method: "POST", body: { launch: true } }), "Рекламата е пусната.");
      if (k === "queue") return run(() => api(`/api/ads/ideas/${id}/approve`, { method: "POST", body: { launch: false } }), "В опашката е.");
      if (k === "rej") return run(() => api(`/api/ads/ideas/${id}/reject`, { method: "POST", body: {} }));
    };
  });
}

// „⬆ Качи банер“: a picture from the computer or the phone → JPEG ≤ 1440 px → the account's picture library and a draft
// for review. A launched idea stays as it is – its copy gets the picture (`/api/ads/ideas/:id/banner`).
function pickBanner(b, i) {
  if (!i) return;
  const inp = document.createElement("input");
  inp.type = "file";
  inp.accept = "image/jpeg,image/png,image/webp";
  inp.onchange = () => {
    const f = inp.files?.[0];
    if (!f) return;
    E.busy(b, async () => {
      if (!/^image\//.test(f.type)) throw new Error("Избери снимка (JPG, PNG или WebP).");
      const data = await shrink(f);
      await api(`/api/ads/ideas/${i.id}/banner`, { method: "POST", body: { data } });
      E.toast(i.status === "launched" ? "Новата реклама с твоя банер чака в „Чакат твоя преглед“ – пусни я оттам." : "Банерът е качен – провери го и натисни „▶ Пусни сега“ или „В опашката“.");
      await viewAvtopilot(E);
    });
  };
  inp.click();
}

/** A picture → JPEG, at most 1440 px on the long side (as in „Нова реклама“; Meta shows 1080). */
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
    img.onerror = () => fail(new Error("Това не е снимка."));
    img.src = URL.createObjectURL(file);
  });
}

const GEN_MSG = "Правя новия банер – 20 секунди до 2 минути. Страницата ще се обнови сама.";

// „🎨 Генерирай нов банер“: the words and the scene can change here, plus a note what to do differently (and what
// Claude's check found). A launched idea is not touched – a copy of it gets the new banner (`/again`).
function regenDialog(i) {
  if (!i) return;
  const live = i.status === "launched";
  const img = i.meta_url || i.image_url || "";
  const qa = i.qa || null;
  const found = !live && qa && qa.verdict !== "ok" && (qa.problems || []).length ? qa.problems.join("; ") : "";
  const what = live
    ? "Рекламата с този банер продължава да върви. Новият банер става нова идея със същия текст и ад сет – чака твоя преглед, а „▶ Пусни сега“ я пуска като отделна реклама."
    : img
      ? "Сегашният банер се заменя с новия. Claude го проверява, преди да е готов."
      : "Claude проверява банера, преди да е готов.";
  const d = E.dialog(`<form method="dialog" class="mh"><h2>🎨 Генерирай нов банер</h2><button class="iconbtn" value="close" aria-label="Затвори">✕</button></form>
    <div class="mb stack">
      <div class="ap-rg">${img ? `<img src="${esc(img)}" alt="" referrerpolicy="no-referrer">` : ""}<div class="small"><b>${esc(i.angle || "Идея")}</b>${i.adset_name ? `<div class="muted">${esc(i.adset_name)}</div>` : ""}<p class="muted" style="margin:6px 0 0">${what}</p></div></div>
      <label class="am-f">Думите на банера (празно = без текст)<input type="text" id="gOverlay" maxlength="120" value="${esc(i.overlay || "")}"></label>
      <label class="am-f">Сцената<textarea id="gVisual" rows="2">${esc(i.visual || "")}</textarea></label>
      <label class="am-f">Какво да е различно (по желание)<textarea id="gFix" rows="3" maxlength="600" placeholder="напр. „по-голям надпис“, „жена на около 60 години“, „без чаша кафе“, „продуктът по-близо“"></textarea></label>
      ${found ? `<label class="row small ap-rgqa"><input type="checkbox" id="gQa" checked><span>Поправи и това, което намери проверката: <span class="muted">${esc(found)}</span></span></label>` : ""}
    </div>
    <div class="mf"><button class="btn" type="button" id="gNo">Откажи</button><button class="btn primary" type="button" id="gGo">🎨 Генерирай</button></div>`);
  d.querySelector("#gNo").onclick = () => d.close();
  d.querySelector("#gGo").onclick = (e) =>
    E.busy(e.currentTarget, async () => {
      const overlay = d.querySelector("#gOverlay").value.trim();
      const visual = d.querySelector("#gVisual").value.trim();
      const fix = [d.querySelector("#gFix").value.trim(), d.querySelector("#gQa")?.checked ? qa.fix || found : ""].filter(Boolean).join(". ");
      if (live) await api(`/api/ads/ideas/${i.id}/again`, { method: "POST", body: { overlay, visual, fix } });
      else {
        if (overlay !== (i.overlay || "").trim() || visual !== (i.visual || "").trim()) await api(`/api/ads/ideas/${i.id}/edit`, { method: "POST", body: { overlay, visual } });
        await api(`/api/ads/ideas/${i.id}/generate`, { method: "POST", body: { fix } });
      }
      d.close();
      E.toast(GEN_MSG);
      await viewAvtopilot(E);
    });
}

function fullImage(i) {
  const src = i?.meta_url || i?.image_url;
  if (src) E.lightbox(src, i.angle || "Банер");
}

function ideaDialog(i) {
  const t = i?.texts || {};
  const sets = ov.adsets || [];
  const hasBanner = !!i && ["ready", "review", "failed"].includes(i.status);
  const d = E.dialog(`<form method="dialog" class="mh"><h2>${i ? "Промени идеята" : "Своя идея"}</h2><button class="iconbtn" value="close" aria-label="Затвори">✕</button></form>
    <div class="mb stack">
      <label class="am-f">Ъгъл (накратко)<input type="text" id="iAngle" maxlength="60" value="${esc(i?.angle || "")}" placeholder="напр. Сутрешна скованост"></label>
      <label class="am-f">Ад сет<select id="iSet">${sets.map((x) => `<option value="${esc(x.id)}"${x.id === i?.adset_id ? " selected" : ""}>${esc(x.name)} · ${esc(x.campaign)}</option>`).join("")}</select></label>
      <label class="am-f">Думите на банера (до 6 думи; празно = без текст)<input type="text" id="iOverlay" maxlength="120" value="${esc(i?.overlay || "")}"></label>
      <label class="am-f">Сцената на банера<textarea id="iVisual" rows="2" placeholder="Жена на 60 г. сяда на ръба на леглото сутрин, до нея гелът">${esc(i?.visual || "")}</textarea></label>
      <details${i?.prompt ? "" : " open"}><summary class="small">Подсказка за модела (английски, по желание)</summary><textarea id="iPrompt" rows="4" style="width:100%;margin-top:6px">${esc(i?.prompt || "")}</textarea></details>
      <label class="am-f">Заглавие<input type="text" id="iHead" maxlength="255" value="${esc(t.headline || "")}"></label>
      <label class="am-f">Основен текст<textarea id="iPrim" rows="6">${esc(t.primary || "")}</textarea></label>
      <label class="am-f">Описание (по желание)<input type="text" id="iDesc" maxlength="255" value="${esc(t.description || "")}"></label>
      <label class="am-f">Формат<select id="iFmt">${(ov.formats || ["4:5"]).map((f) => `<option${f === (i?.format || ov.settings.format) ? " selected" : ""}>${f}</option>`).join("")}</select></label>
      ${hasBanner ? `<p class="muted small" style="margin:0">„Запази“ сменя текста и в готовата реклама, банерът остава. Сменил си думите на банера или сцената – „🎨 Запази и генерирай нов банер“ прави нова картинка с тях.</p>` : ""}
    </div>
    <div class="mf"><button class="btn" type="button" id="iNo">Откажи</button>${hasBanner ? `<button class="btn" type="button" id="iGen">🎨 Запази и генерирай нов банер</button>` : ""}<button class="btn primary" type="button" id="iGo">Запази</button></div>`);
  d.querySelector("#iNo").onclick = () => d.close();
  const save = (regen) => (e) =>
    E.busy(e.currentTarget, async () => {
      const val = (id) => d.querySelector(id).value;
      const body = {
        account: E.st.acc,
        angle: val("#iAngle").trim(),
        adset_id: val("#iSet"),
        overlay: val("#iOverlay").trim(),
        visual: val("#iVisual").trim(),
        prompt: val("#iPrompt").trim(),
        format: val("#iFmt"),
        texts: { headline: val("#iHead").trim(), primary: val("#iPrim").trim(), description: val("#iDesc").trim() },
      };
      if (!body.angle) throw new Error("Напиши ъгъла.");
      if (i) await api(`/api/ads/ideas/${i.id}/edit`, { method: "POST", body });
      else await api("/api/ads/ideas", { method: "POST", body });
      if (regen) await api(`/api/ads/ideas/${i.id}/generate`, { method: "POST", body: {} });
      d.close();
      E.toast(regen ? GEN_MSG : i ? "Запазено." : "Идеята е добавена – натисни „🎨 Направи банер“.");
      await viewAvtopilot(E);
    });
  d.querySelector("#iGo").onclick = save(false);
  if (hasBanner) d.querySelector("#iGen").onclick = save(true);
}

// ---------- the plan, the angles, the competitors ----------

function planCard() {
  const plans = ov.plans || [];
  if (!plans.length) return "";
  return `<section class="card stack"><h2>Анализ и стратегия</h2>
    <p class="muted small" style="margin:0">Какво казват данните, какво работи и защо, откъде идват клиентите, какво прави конкуренцията – и защо са тези нови реклами.</p>
    ${plans.map((n, i) => `<details class="am-note"${i === 0 ? " open" : ""}><summary><b>${esc(when(n.created_at))}</b></summary><div class="am-pre">${esc(n.text)}</div></details>`).join("")}</section>`;
}

function anglesCard() {
  const rows = (ov.angles || []).filter((a) => a.spend > 0 || a.on);
  if (!rows.length) return "";
  const g = E.acc()?.goals || {};
  return `<section class="card stack"><h2>Ъгли – кое послание носи поръчки</h2>
    <p class="muted small" style="margin:0">Всяка реклама има ъгъл (основното послание). Новите от автопилота го носят от идеята; старите ги определя Claude при плана. Последните 14 дни.</p>
    <div class="scroll"><table class="tbl"><thead><tr><th>Ъгъл</th><th class="r">Реклами</th><th class="r">Разход</th><th class="r">Поръчки</th><th class="r">€/поръчка</th><th class="r" title="върнати и отказани пратки от поръчките на рекламите с този ъгъл, 30 дни">% върнати</th><th class="r" title="очакваната печалба след рекламата (таб „Печалба“)">Печалба</th><th class="r">CTR</th><th>Най-добра</th></tr></thead><tbody>${rows
      .map(
        (a) => `<tr><td><b>${a.angle ? esc(a.angle) : `<span class="muted">без ъгъл (още няма план)</span>`}</b></td><td class="r">${num(a.on)}<span class="muted">/${num(a.ads)}</span></td><td class="r">${E.money(a.spend)}</td><td class="r">${E.f2(a.conv)}</td>
        <td class="r ${a.cpa == null ? "" : a.cpa <= g.targetCpa ? "ok" : a.cpa > g.maxCpa ? "err" : ""}">${E.money(a.cpa)}</td>
        <td class="r">${a.refusal == null ? "–" : `${E.pctTxt(a.refusal)} <span class="muted small">(${num(a.taken + a.returned)})</span>`}</td>
        <td class="r ${a.profit == null ? "" : a.profit >= 0 ? "ok" : "err"}">${a.profit == null ? "–" : E.money(a.profit)}</td><td class="r">${E.pctTxt(a.ctr)}</td><td class="small">${a.best ? `${esc(a.best.name)} <span class="muted">(${E.money(a.best.cpa)})</span>` : "–"}</td></tr>`,
      )
      .join("")}</tbody></table></div></section>`;
}

function marketCard() {
  const m = ov.market;
  const ms = ov.marketState;
  const kw = ov.settings.account.keywords || ov.settings.account.pages;
  return `<section class="card stack"><div class="row spread"><h2>Конкуренцията</h2>${E.admin && kw ? `<button class="btn sm" id="apScan" type="button">🔎 Провери сега</button>` : ""}</div>
    <p class="muted small" style="margin:0">Работещите реклами на другите от библиотеката с реклами на Meta (${esc(ov.country)}). Следим промените в обхвата и посланията. При активен автопилот се проверява до веднъж дневно${kw ? ` по „${esc(kw)}“` : ""}.</p>
    ${trendsCard(m)}
    ${!kw ? `<div class="note">Напиши ключови думи или страниците на конкурентите в „Настройки на автопилота“ (за този профил).</div>` : ""}
    ${ms?.error ? `<div class="err small">${esc(ms.error)}</div>` : ""}
    ${ms?.browser && !ms.error ? `<div class="muted small">Прочетено от библиотеката с реклами в браузъра ${esc(ago(ms.at))} (важи 14 дни). Автоматичната проверка тръгва, когато сложиш „Токен за библиотеката с реклами“ в настройките.</div>` : ""}
    ${
      m.pages.length
        ? `<div class="scroll"><table class="tbl"><thead><tr><th>Страница</th><th class="r">Реклами сега</th><th class="r">Най-дълго</th>${E.admin && ms?.browser ? "<th></th>" : ""}</tr></thead><tbody>${m.pages
            .map(
              (p) =>
                `<tr><td>${esc(p.page_name || p.page_id || "")}</td><td class="r">${num(p.ads)}</td><td class="r">${num(p.longest)} дни</td>${
                  E.admin && ms?.browser ? `<td class="r"><button class="btn sm ghost" type="button" data-mkt-del="${esc(p.page_name || "")}" title="Не е конкурент – махни страницата">✕</button></td>` : ""
                }</tr>`,
            )
            .join("")}</tbody></table></div>
        <details><summary class="small"><b>Рекламите им</b> <span class="muted">${m.ads.length} · най-дълго вървящите първи</span></summary><div class="stack" style="gap:8px;margin-top:8px">${m.ads
          .map(
            (a) => `<div class="ap-mkt"><div class="row spread small"><b>${esc(a.page_name)}</b><span class="muted">${num(a.days)} дни${a.reach ? ` · обхват ${num(a.reach)}` : ""}${a.snapshot_url ? ` · <a href="${esc(a.snapshot_url)}" target="_blank" rel="noopener noreferrer">виж</a>` : ""}</span></div>
              ${(a.titles || [])[0] ? `<div class="small"><b>${esc(a.titles[0])}</b></div>` : ""}<div class="small am-pre">${esc(String((a.bodies || [])[0] || "").slice(0, 500))}</div></div>`,
          )
          .join("")}</div></details>`
        : ms?.at && !ms.error
          ? `<div class="muted small">Последна проверка ${esc(ago(ms.at))} – нищо не е намерено. Пробвай с други думи.</div>`
          : ""
    }
  </section>`;
}

function bindMarket() {
  document.querySelectorAll("[data-mkt-del]").forEach((b) => {
    b.onclick = (e) =>
      E.busy(e.currentTarget, async () => {
        const name = e.currentTarget.dataset.mktDel;
        const r = await api("/api/ads/auto/market-import", { method: "POST", body: { account: E.st.acc, remove_pages: [name] } });
        E.toast(`„${name}“ е махната (${num(r.removed)} реклами).`);
        await viewAvtopilot(E);
      });
  });
  if ($("apScan"))
    $("apScan").onclick = (e) =>
      E.busy(e.currentTarget, async () => {
        const r = await api("/api/ads/auto/scan", { method: "POST", body: { account: E.st.acc } });
        E.toast(`Намерени ${num(r.saved)} реклами на конкуренти.${r.errors?.length ? ` (${r.errors[0]})` : ""}`, !!r.errors?.length && !r.saved);
        await viewAvtopilot(E);
      });
}

// ---------- settings ----------

function settingsCard() {
  const s = ov.settings;
  const a = s.account || {};
  const k = ov.kie;
  return `<details class="card" id="apSet"${k.connected ? "" : " open"}><summary><h2 style="display:inline">⚙ Настройки на автопилота</h2></summary>
    <div class="stack" style="margin-top:12px">
      <h3 style="margin:0">kie.ai (банерите)</h3>
      ${
        k.connected
          ? `<div class="note">Свързан${k.fromEnv ? " (от настройките на Netlify)" : ` · ключ …${esc(k.last4)}`}${k.credits != null ? ` · ${num(Math.round(k.credits))} кредита` : ""}${k.lastOk ? ` · проверен ${esc(ago(k.lastOk))}` : ""}
             <div class="row" style="margin-top:6px"><button class="btn sm" id="kieCr" type="button">↻ Кредити</button>${k.fromEnv ? "" : `<button class="btn sm danger" id="kieOff" type="button">Махни ключа</button>`}</div></div>`
          : `<p class="small" style="margin:0">Влез в <b>kie.ai</b> → <b>API Key</b> → копирай ключа и го постави тук. Пази се криптиран. Един банер струва около 18–24 кредита (Nano Banana Pro, 2K).</p>`
      }
      <div class="row"><input type="password" id="kieKey" autocomplete="off" spellcheck="false" placeholder="${k.connected ? "нов ключ (смяна)" : "ключ от kie.ai"}" style="flex:1"><button class="btn primary" id="kieGo" type="button">Свържи</button></div>

      <h3 style="margin:8px 0 0">Банерите</h3>
      <div class="am-grid">
        <label class="am-f">Модел<select id="sModel">${ov.models.map((m) => `<option value="${esc(m.id)}"${m.id === s.model ? " selected" : ""}>${esc(m.label)}</option>`).join("")}</select></label>
        <label class="am-f">Формат<select id="sFmt">${ov.formats.map((f) => `<option${f === s.format ? " selected" : ""}>${f}</option>`).join("")}</select></label>
        <label class="am-f">Качество<select id="sRes"><option value="2K"${s.resolution === "2K" ? " selected" : ""}>2K</option><option value="1K"${s.resolution === "1K" ? " selected" : ""}>1K (по-евтино)</option></select></label>
        <label class="am-f">Банери на ден (за профил)<input type="number" id="sPer" min="0" max="20" value="${s.perDay}"></label>
        <label class="am-f">Резерв на ад сет<input type="number" id="sRes2" min="0" max="5" value="${s.reserve}"></label>
      </div>
      <label class="am-chk"><input type="checkbox" id="sQa"${s.qa ? " checked" : ""}> Проверка на текст, продукт и правила. Минимум 9 от 12 точки по шест критерия, без нулева оценка. До един повторен опит.</label>
      <label class="am-chk"><input type="checkbox" id="sOv"${s.overlay ? " checked" : ""}> Думи върху банера (кука до 6 думи)</label>
      <label class="am-f">Факти за марката и офертата – само тях може да ползва в рекламите (цени, пакети, гаранция, доставка)<textarea id="sBrand" rows="4" placeholder="напр. Гел с пчелна отрова 50 мл. Оферта: 2 + 1 подарък. Наложен платеж, доставка 2–3 дни.">${esc(s.brand || "")}</textarea></label>

      <h3 style="margin:8px 0 0">Този профил: ${esc(E.acc()?.name || "")}</h3>
      <label class="am-chk"><input type="checkbox" id="aOff"${a.off ? " checked" : ""}> Без автопилот за този профил</label>
      <label class="am-f">Ключови думи за конкуренцията (на езика на пазара, със запетая)<input type="text" id="aKw" value="${esc(a.keywords || "")}" placeholder="пчелна отрова, гел за стави, болки в коленете"></label>
      <label class="am-f">Страници на конкуренти (линк с ?id=…, номер или име; със запетая)<input type="text" id="aPages" value="${esc(a.pages || "")}"></label>
      <div class="am-grid"><label class="am-f">Държава (2 букви)<input type="text" id="aCountry" maxlength="2" value="${esc(a.country || "")}" placeholder="${esc(ov.country)}"></label></div>
      <label class="am-f">Бележки за пазара (кой купува, какво не казваме и т.н.)<textarea id="aNotes" rows="3">${esc(a.notes || "")}</textarea></label>
      <div><button class="btn primary" id="sSave" type="button">Запази настройките</button></div>

      <details><summary class="small">Токен за библиотеката с реклами (ако „Провери сега“ казва, че Meta не дава достъп)</summary>
        <div class="stack" style="margin-top:8px">
          <ol class="small" style="margin:0;padding-left:18px">
            <li>Отвори <b>facebook.com/ads/library/api</b> → „Access the API“ и потвърди самоличността си (веднъж, с документ).</li>
            <li>В <b>developers.facebook.com/tools/explorer</b> избери приложението (напр. beevenom) → Generate Access Token.</li>
            <li>Постави токена тук. Пази се криптиран и се ползва само за търсенето в библиотеката.</li></ol>
          ${ov.lib.own ? `<div class="note small">Има свой токен …${esc(ov.lib.last4)} <button class="btn sm" id="libOff" type="button">Махни</button></div>` : ""}
          <div class="row"><input type="password" id="libTok" autocomplete="off" spellcheck="false" placeholder="EAA…" style="flex:1"><button class="btn" id="libGo" type="button">Запази</button></div>
        </div></details>
    </div></details>`;
}

function bindSettings() {
  $("kieGo").onclick = (e) =>
    E.busy(e.currentTarget, async () => {
      const key = $("kieKey").value.trim();
      if (!key) throw new Error("Постави ключа от kie.ai.");
      const r = await api("/api/ads/auto/kie", { method: "POST", body: { key } });
      $("kieKey").value = "";
      E.toast(`kie.ai е свързан – ${num(Math.round(r.credits))} кредита.`);
      await viewAvtopilot(E);
    });
  if ($("kieCr"))
    $("kieCr").onclick = (e) =>
      E.busy(e.currentTarget, async () => {
        const r = await api("/api/ads/auto/kie-credits", { method: "POST", body: {} });
        E.toast(`${num(Math.round(r.credits))} кредита в kie.ai.`);
        await viewAvtopilot(E);
      });
  if ($("kieOff"))
    $("kieOff").onclick = (e) =>
      E.busy(e.currentTarget, async () => {
        if (!confirm("Да махна ключа за kie.ai? Автопилотът спира да прави банери.")) return;
        await api("/api/ads/auto/kie-off", { method: "POST", body: {} });
        await viewAvtopilot(E);
      });
  $("sSave").onclick = (e) =>
    E.busy(e.currentTarget, async () => {
      await api("/api/ads/auto/settings", {
        method: "POST",
        body: {
          model: $("sModel").value,
          format: $("sFmt").value,
          resolution: $("sRes").value,
          perDay: Number($("sPer").value),
          reserve: Number($("sRes2").value),
          qa: $("sQa").checked,
          overlay: $("sOv").checked,
          brand: $("sBrand").value.trim(),
          accounts: { [E.st.acc]: { off: $("aOff").checked, keywords: $("aKw").value.trim(), pages: $("aPages").value.trim(), country: $("aCountry").value.trim(), notes: $("aNotes").value.trim() } },
        },
      });
      E.toast("Запазено.");
      await viewAvtopilot(E);
    });
  $("libGo").onclick = (e) =>
    E.busy(e.currentTarget, async () => {
      const token = $("libTok").value.trim();
      if (!token) throw new Error("Постави токена.");
      await api("/api/ads/auto/lib", { method: "POST", body: { token } });
      $("libTok").value = "";
      E.toast("Токенът за библиотеката работи и е запазен.");
      await viewAvtopilot(E);
    });
  if ($("libOff"))
    $("libOff").onclick = (e) =>
      E.busy(e.currentTarget, async () => {
        await api("/api/ads/auto/lib-off", { method: "POST", body: {} });
        await viewAvtopilot(E);
      });
}

// ---------- while banners or a plan are being made ----------

function schedule() {
  clearTimeout(pollT);
  if (!busyIdeas(ov.ideas || [], ov.jobs)) return;
  pollT = setTimeout(poll, POLL_MS);
}

async function poll() {
  if (E.st.tab !== "avtopilot" || loadedFor !== E.st.acc) return;
  if (document.hidden) return schedule();
  try {
    // The background function does the work; if it stopped (or none started), the page asks for it again.
    if (E.admin && Date.now() - lastKick > KICK_MS) {
      lastKick = Date.now();
      api("/api/ads/auto/kick", { method: "POST", body: {} }).catch(() => {});
    }
    const was = busyIdeas(ov.ideas, ov.jobs);
    const account = E.st.acc;
    const x = await api(`/api/ads/auto/light?account=${encodeURIComponent(account)}`);
    if (E.st.tab !== "avtopilot" || account !== E.st.acc || loadedFor !== account) return;
    const planDone = (ov.jobs || []).some((j) => j.status === "waiting" || j.status === "running") && !x.jobs.some((j) => j.status === "waiting" || j.status === "running");
    // A finished plan brings a new analysis and new angles: everything again. Otherwise only the cards.
    if (planDone || (was && !busyIdeas(x.ideas, x.jobs))) return viewAvtopilot(E);
    const byId = new Map((ov.ideas || []).map((i) => [Number(i.id), i]));
    ov.ideas = x.ideas.map((i) => ({ ...i, result: byId.get(Number(i.id))?.result }));
    ov.jobs = x.jobs;
    ov.today = x.today;
    drawIdeas();
  } catch {
    /* the next round */
  }
  schedule();
}
document.addEventListener("visibilitychange", () => {
  if (!document.hidden && E?.st.tab === "avtopilot" && ov && busyIdeas(ov.ideas || [], ov.jobs)) schedule();
});
