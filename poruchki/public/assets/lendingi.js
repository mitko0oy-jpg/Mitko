import {methodCard} from "./business-memory.js";
// Рекламен мениджър → таб „Лендинги“: страниците, на които водят рекламите на профила – числата им, тестовете (A/B) с
// промените, снимките и клиповете, спечелилите промени и бутоните. Данните: /api/ads/lp* (lib/landing.mts).
import { api, esc, num, when, ago } from "./app.js";

const STATUS = {
  making: ["Правя снимките и клиповете…", ""],
  review: ["Чака одобрение", "at_office"],
  live: ["Тестът върви", "shipped"],
  won: ["Спечели – за всички", "delivered"],
  lost: ["Загуби – спрян", "returned"],
  flat: ["Без разлика – спрян", "canceled"],
  stopped: ["Спрян ръчно", "canceled"],
  rejected: ["Отказан", "canceled"],
  failed: ["Не стана", "returned"],
};
const TYPE = { text: "Нов текст", hide: "Скрий", image: "Нова снимка", insert: "Нов блок", sticky: "Бутон долу на екрана" };
const BLOCK = { bullets: "ползи", steps: "стъпки", note: "кратък текст", faq: "въпроси и отговори", cta: "бутон към формата", image: "снимка", video: "клип" };
const OPEN = ["making", "review", "live"];
const POLL_MS = 8000;
const KICK_MS = 90_000;

let E; // from menidzhar.js: st, admin, toast, busy, dialog, money, f2, pctTxt, acc
let ov = null;
let loadedFor = "";
let pollT = 0;
let lastKick = 0;
const $ = (id) => document.getElementById(id);

export async function viewLendingi(env) {
  E = env;
  clearTimeout(pollT);
  const v = $("view");
  if (loadedFor !== E.st.acc || !ov) v.innerHTML = `<div class="loading muted">Зареждам страниците…</div>`;
  try {
    ov = await api(`/api/ads/lp?account=${encodeURIComponent(E.st.acc)}`);
    loadedFor = E.st.acc;
  } catch (e) {
    v.innerHTML = `<div class="card err">${esc(e.message)}</div>`;
    return;
  }
  if (E.st.tab !== "lendingi") return;
  draw();
}

const busyNow = () => ov.pages.some((p) => p.tests.some((t) => t.status === "making") || (p.page?.want_snap_at && p.page?.pending)) || ov.jobs.some((j) => j.status === "waiting" || j.status === "running");

function draw() {
  const v = $("view");
  v.innerHTML = `${headCard()}<div class="stack" id="lpList">${ov.pages.length ? ov.pages.map(pageCard).join("") : `<section class="card muted">Рекламите на този профил още не водят към страница на свързан магазин (или няма данни за 14 дни).</section>`}</div>${E.admin ? settingsCard() : ""}`;
  bind();
  focus();
  schedule();
}

// ---------- the head ----------

function headCard() {
  const s = ov.settings;
  const live = ov.pages.reduce((n, p) => n + p.tests.filter((t) => t.status === "live").length, 0);
  const won = ov.pages.reduce((n, p) => n + p.tests.filter((t) => t.status === "won").length, 0);
  const wait = ov.pages.reduce((n, p) => n + p.tests.filter((t) => t.status === "review").length, 0);
  const weak = ov.pages.filter((p) => p.weak).length;
  const what = !s.enabled
    ? `<p style="margin:0"><b>Изключено</b> – никоя страница не показва промени (и спечелилите са скрити), нищо ново не се прави.</p>`
    : ov.mode === "auto"
      ? `<p style="margin:0">Работи <b>сам</b>: намира страницата, която губи най-много хора, пише тест (до 5 промени – текст, снимка, клип, блок, бутон към формата), прави снимките и клиповете и го пуска на <b>${num(s.split)}%</b> от хората. Когато има ясен победител, го оставя за всички; ако губи – спира го сам.</p>`
      : ov.mode === "semi"
        ? `<p style="margin:0">Сам намира слабите страници и подготвя теста със снимките и клиповете, а <b>ти го пускаш</b> – първо го виж на живо с „Преглед“.</p>`
        : `<p style="margin:0">Профилът е в <b>ръчен</b> режим – работи само с бутона „Анализирай и предложи“. Избери полуавтоматичен или автоматичен режим от Табло, за да работи сам.</p>`;
  return `<section class="card stack">
    <div class="row spread"><h2>🧪 Лендинги – подобряване на страниците</h2>
      ${E.admin ? `<label class="row small" style="gap:8px">${s.enabled ? "Включено" : "Изключено"}<span class="am-sw"><input type="checkbox" id="lpOn"${s.enabled ? " checked" : ""}><span></span></span></label>` : `<span class="pill${s.enabled ? " delivered" : ""}">${s.enabled ? "Включено" : "Изключено"}</span>`}</div>
    ${what}
    ${methodCard(ov.method)}
    <div class="ap-stats">
      <div><span class="muted small">Слаби страници</span><b>${num(weak)}</b></div>
      <div><span class="muted small">Тестове сега</span><b>${num(live)}</b></div>
      <div><span class="muted small">Чакат одобрение</span><b>${num(wait)}</b></div>
      <div><span class="muted small">Спечелени</span><b>${num(won)}</b></div>
      <div><span class="muted small">kie.ai</span><b>${ov.kie.connected ? (ov.kie.credits != null ? `${num(Math.round(ov.kie.credits))} кредита` : "свързан") : "не е свързан"}</b></div>
    </div>
    ${!ov.kie.connected ? `<div class="note">Снимките и клиповете се правят с <b>kie.ai</b> – постави ключа в Автопилот → „Настройки на автопилота“. Без него тестовете са само с текст и блокове.</div>` : ""}
    ${ov.kie.lastError ? `<div class="err small">kie.ai: ${esc(ov.kie.lastError)}</div>` : ""}
    <div class="row spread" style="gap:8px;align-items:center">
      <p class="muted small" style="margin:0;flex:1 1 280px">Промените се показват от скрипта на OrderDesk, който вече е на страниците (c.js) – в ConvertBuilder нищо не се пипа. „Спри промените“ ги маха от страницата до минута. Тестовете се проверяват сами на 30 минути.</p>
      ${E.admin ? `<button class="btn" type="button" id="lpRun" title="Сметни тестовете, вземи готовите снимки и клипове и (в полуавтоматичен/автоматичен режим) потърси нова слаба страница">↻ Провери сега</button>` : ""}
    </div>
  </section>`;
}

// ---------- one page ----------

const pct = (n) => (n == null ? "–" : E.pctTxt(n));

function stages(f) {
  if(!f) return "";
  const flow=s=>[s.visits,s.checkout,s.filling,s.ordered].map(num).join(" → ");
  const point=x=>x==null?"—":(x>0?"+":"")+num(x)+" п.п.";
  return `<details class="am-note small"><summary><b>Къде отпадат посетителите</b> · ${num(f.current.visits)} посещения от Meta за 7 цели дни</summary>
    <p>Посещения → достигната форма → започнато попълване → поръчка</p>
    <p>${esc(f.prior)} – ${esc(f.priorTo)} · ${flow(f.previous)}<br>
    ${esc(f.from)} – ${esc(f.to)} · <b>${flow(f.current)}</b></p>
    ${f.rates.map(x=>`<div>${esc(x.name)} · ${pct(x.before)} → ${pct(x.now)} · <b>${point(x.delta)}</b></div>`).join("")}
    <p>${esc(f.check)}</p>
    <span class="muted">Сравнение спрямо предишния етап при поне 20 посещения на входа му във всяка седмица. Разликата е ориентир. Данните са за цялата страница от Meta и могат да включват няколко профила.</span></details>`;
}

function pageCard(p) {
  const lp = p.lp || {};
  const g = p.page;
  const open = p.tests.find((t) => OPEN.includes(t.status));
  const past = p.tests.filter((t) => !OPEN.includes(t.status));
  const job = ov.jobs.find((j) => g && j.page === g.id && (j.status === "waiting" || j.status === "running"));
  const jobFail = ov.jobs.find((j) => g && j.page === g.id && j.status === "failed" && Date.now() - Date.parse(j.finished_at || j.created_at) < 3600e3);
  const reading = g?.want_snap_at && g?.pending;
  const title = `${p.shopLabel ? `${esc(p.shopLabel)} · ` : ""}${esc(p.path)}`;
  const base = (g?.base || []).filter((c) => !c.off);
  return `<section class="card stack lp-card" data-key="${esc(p.key)}">
    <div class="row spread" style="align-items:flex-start">
      <div class="stack" style="gap:4px;min-width:0">
        <h3 style="margin:0">${p.url ? `<a href="${esc(p.url)}" target="_blank" rel="noopener">${title} ↗</a>` : title}</h3>
        <div class="row wrap" style="gap:6px">
          ${p.weak ? `<span class="pill returned">слаб лендинг</span>` : ""}
          ${open ? `<span class="pill ${STATUS[open.status][1]}">${STATUS[open.status][0]}</span>` : ""}
          ${g?.paused ? `<span class="pill returned">промените са спрени</span>` : ""}
          ${base.length ? `<span class="pill delivered">${num(base.length)} постоянни промени</span>` : ""}
        </div>
      </div>
      ${E.admin && !open ? `<button class="btn primary" type="button" data-analyze="${esc(p.key)}"${job || reading ? " disabled" : ""}>🧠 Анализирай и предложи</button>` : ""}
    </div>
    <div class="ap-stats">
      <div><span class="muted small">Хора от Meta (14 дни)</span><b>${num(lp.people || 0)}</b></div>
      <div><span class="muted small">Поръчали</span><b>${lp.conv != null ? pct(lp.conv) : `${num(lp.ordered || 0)}`}</b></div>
      <div><span class="muted small">До формата</span><b>${lp.people >= 20 ? pct(Math.round((lp.checkout / lp.people) * 1000) / 10) : "–"}</b></div>
      <div><span class="muted small">Скрол (Clarity)</span><b>${pct(lp.scroll)}</b></div>
      <div><span class="muted small">Активно време</span><b>${lp.active != null ? `${E.f2(lp.active)} s` : "–"}</b></div>
      <div><span class="muted small">Разход към нея</span><b>${E.money(p.spend)}</b></div>
    </div>
    ${stages(p.funnel)}
    ${ov.medianConv != null && lp.conv != null ? `<div class="muted small">Средно за страниците на профила: ${pct(ov.medianConv)} поръчали. ${lp.rage ? `Ядосани кликове: ${pct(lp.rage)} от сесиите. ` : ""}${lp.quickback ? `Бързо връщане: ${pct(lp.quickback)}.` : ""}</div>` : ""}
    ${p.ads.length ? `<details class="small"><summary>Рекламите към нея (${num(p.ads.length)})</summary><ul style="margin:6px 0 0;padding-left:18px">${p.ads.map((a) => `<li>${esc(a.name)} – ${E.money(a.spend)}, поръчки ${E.f2(a.conv)}${a.on ? "" : ` <span class="muted">(спряна)</span>`}</li>`).join("")}</ul></details>` : ""}
    ${reading ? `<div class="note">📖 Чакам първия посетител на страницата, за да я прочета – после Claude пише теста. Обикновено е до няколко минути, ако рекламите вървят.</div>` : ""}
    ${job ? `<div class="note row" style="gap:10px"><span class="ap-spin" aria-hidden="true"></span> Claude чете страницата и данните и пише теста… (1–3 минути)</div>` : ""}
    ${jobFail ? `<div class="err small">Анализът не стана: ${esc(jobFail.error || "")}</div>` : ""}
    ${g?.misses ? `<div class="note warnnote small">⚠️ ${ago(g.misses.at)} част от промените не намериха мястото си на страницата – вероятно е променена в ConvertBuilder. ${E.admin ? `<button class="btn sm" type="button" data-resnap="${g.id}">Прочети я пак</button>` : ""}</div>` : ""}
    ${open ? testCard(p, open) : ""}
    ${base.length ? baseCard(g, base) : ""}
    ${past.length ? `<details><summary class="small">Досегашни тестове (${num(past.length)})</summary><div class="stack" style="margin-top:8px">${past.map((t) => pastRow(t)).join("")}</div></details>` : ""}
    ${E.admin && g && (base.length || open?.status === "live") ? `<div class="row wrap"><button class="btn sm" type="button" data-pause="${g.id}" data-on="${g.paused ? "0" : "1"}">${g.paused ? "▶ Пусни промените пак" : "⏸ Спри всички промени на страницата"}</button></div>` : ""}
  </section>`;
}

function changeHtml(c, t) {
  const m = c.media;
  const pic = m?.url
    ? m.kind === "video"
      ? `<video class="lp-media" src="${esc(m.url)}" muted loop playsinline autoplay preload="metadata"></video>`
      : `<img class="lp-media" src="${esc(m.url)}" alt="" loading="lazy">`
    : m?.state === "making"
      ? `<div class="lp-media lp-wait"><span class="ap-spin" aria-hidden="true"></span><span class="small muted">${m.kind === "video" ? "клипът се прави (2–10 мин)" : "снимката се прави"}</span></div>`
      : m?.state === "failed"
        ? `<div class="lp-media lp-wait err small">${esc(m.error || "не стана")}</div>`
        : "";
  const b = c.block;
  const what =
    c.type === "text"
      ? `<div class="small"><span class="muted">Беше:</span> <s>${esc(c.before || "")}</s></div><div><b>${esc(c.text || "")}</b></div>`
      : c.type === "hide"
        ? `<div class="small"><span class="muted">Скрива:</span> ${esc(c.target?.label || c.before || "")}</div>`
        : c.type === "sticky"
          ? `<div><span class="lp-btn">${esc(c.text || "")}</span> <span class="muted small">залепен долу; води до формата</span></div>`
          : c.type === "image"
            ? `<div class="small"><span class="muted">На мястото на:</span> ${esc(c.target?.label || "")}</div>`
            : b
              ? `<div class="small muted">${esc(BLOCK[b.kind] || b.kind)} ${c.where === "before" ? "преди" : "след"} ${esc(c.target?.label || "")}</div>
                 ${b.title ? `<div><b>${esc(b.title)}</b></div>` : ""}
                 ${b.items?.length ? (b.kind === "cta" ? `<div><span class="lp-btn">${esc(b.items[0])}</span></div>` : `<ul class="lp-ul">${b.items.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>`) : ""}
                 ${b.faq?.length ? `<div class="small">${b.faq.map((f) => `<div><b>${esc(f.q)}</b> ${esc(f.a)}</div>`).join("")}</div>` : ""}`
              : "";
  const canEdit = E.admin && t && ["review", "making"].includes(t.status);
  return `<div class="lp-ch${c.off ? " off" : ""}">
    ${pic}
    <div class="stack" style="gap:4px;min-width:0">
      <div class="row wrap" style="gap:6px"><span class="pill">${esc(TYPE[c.type] || c.type)}</span>${c.off ? `<span class="pill canceled">махната${c.offWhy ? `: ${esc(c.offWhy)}` : ""}</span>` : ""}${m?.qa && m.qa.verdict !== "ok" ? `<span class="pill at_office" title="${esc((m.qa.problems || []).join("; "))}">провери снимката</span>` : ""}</div>
      ${what}
      ${c.why ? `<div class="muted small ap-why">Защо: ${esc(c.why)}</div>` : ""}
      ${m?.kind === "video" && m.qa ? `<div class="small ${m.qa.verdict === "ok" ? "ok" : "err"}">${m.qa.frames ? `Прегледани ${num(m.qa.frames)} кадъра · ${num(m.qa.score)}/10` : "За преглед"} ${esc((m.qa.problems || []).join(" "))}</div>` : ""}
      ${canEdit && m ? `<div><button class="btn sm" type="button" data-regen="${t.id}:${c.i}">↻ ${m.kind === "video" ? "Нов клип" : "Нова снимка"}</button></div>` : ""}
    </div>
  </div>`;
}

function numbersTable(x) {
  if (!x) return "";
  const row = (lbl, a) => `<tr><td>${lbl}</td><td class="r">${num(a.n)}</td><td class="r">${pct(a.n ? Math.round((a.f / a.n) * 1000) / 10 : null)}</td><td class="r">${num(a.o)} · ${pct(a.n ? Math.round((a.o / a.n) * 1000) / 10 : null)}</td></tr>`;
  return `<div class="scroll"><table class="small lp-ab"><thead><tr><th>Версия</th><th class="r">Хора</th><th class="r">До формата</th><th class="r">Поръчали</th></tr></thead>
    <tbody>${row("А – без промените", x.A)}${row("Б – с промените", x.B)}</tbody></table></div>`;
}

function testCard(p, t) {
  const on = t.changes.filter((c) => !c.off);
  const preview = p.url ? `${p.url}${p.url.includes("?") ? "&" : "?"}odx=${t.token}` : "";
  return `<div class="lp-test stack">
    <div class="row spread"><b>${esc(t.title)}</b><span class="muted small">${t.by === "auto" ? "от автоматичния режим" : "по твоя молба"} · ${esc(ago(t.created_at))}</span></div>
    ${t.hypothesis ? `<div class="small"><b>Хипотеза:</b> ${esc(t.hypothesis)}</div>` : ""}
    ${t.analysis ? `<details class="small"><summary>Анализ и проверка на страницата</summary><div class="lp-analysis">${esc(t.analysis)}</div></details>` : ""}
    ${t.risks?.length ? `<div class="note warnnote small">⚠️ Провери: ${t.risks.map(esc).join(" · ")}</div>` : ""}
    ${t.error ? `<div class="muted small">${esc(t.error)}</div>` : ""}
    <div class="stack" style="gap:8px">${t.changes.map((c) => changeHtml(c, t)).join("")}</div>
    ${t.status === "live" ? `<div class="stack" style="gap:6px"><div class="small">Върви от ${esc(when(t.started_at))} · <b>${num(t.split)}%</b> от хората виждат версия Б.</div>${numbersTable(t.now)}<div class="small muted">${esc(t.now?.why || "")}</div></div>` : ""}
    ${
      E.admin
        ? `<div class="row wrap ap-acts">
      ${preview && t.status !== "making" ? `<a class="btn" href="${esc(preview)}" target="_blank" rel="noopener">👁 Преглед на страницата</a>` : ""}
      ${t.status === "review" ? `<button class="btn primary" type="button" data-approve="${t.id}"${on.length ? "" : " disabled"}>▶ Пусни теста (${num(t.split)}% от хората)</button>` : ""}
      ${["review", "making"].includes(t.status) ? `<button class="btn" type="button" data-edit="${t.id}">✎ Промени</button><button class="btn" type="button" data-reject="${t.id}">Откажи</button>` : ""}
      ${t.status === "live" ? `<button class="btn" type="button" data-win="${t.id}">✓ Направи я постоянна</button><button class="btn" type="button" data-stop="${t.id}">■ Спри теста</button>` : ""}
    </div>`
        : ""
    }
  </div>`;
}

function baseCard(g, base) {
  return `<details class="lp-base"><summary class="small"><b>Постоянни промени</b> – виждат ги всички (${num(base.length)})</summary>
    <div class="stack" style="gap:8px;margin-top:8px">${base
      .map((c) => `<div class="row spread" style="align-items:flex-start">${changeHtml(c, null)}${E.admin ? `<button class="btn sm" type="button" data-unbase="${g.id}:${c.i}">Махни</button>` : ""}</div>`)
      .join("")}</div></details>`;
}

function pastRow(t) {
  const st = STATUS[t.status] || [t.status, ""];
  return `<div class="lp-past"><div class="row spread"><b class="small">${esc(t.title)}</b><span class="pill ${st[1]}">${st[0]}</span></div>
    ${t.result?.why ? `<div class="muted small">${esc(t.result.why)}</div>` : t.hypothesis ? `<div class="muted small">${esc(t.hypothesis)}</div>` : ""}
    <div class="muted small">${esc(when(t.created_at))}${t.ended_at ? ` – ${esc(when(t.ended_at))}` : ""} · ${num(t.changes.filter((c) => !c.off).length)} промени</div></div>`;
}

// ---------- settings ----------

function settingsCard() {
  const s = ov.settings;
  return `<section class="card stack"><details id="lpSet"><summary><b>Настройки на лендингите</b></summary>
    <div class="stack" style="margin-top:10px">
      <label class="am-chk"><input type="checkbox" id="lpVideo"${s.video ? " checked" : ""}> Може да прави клипове (Kling, 5 s, ≈ 0,32 $ в kie.ai всеки)</label>
      <div class="row wrap">
        <label class="am-f"><span>Колко % от хората виждат теста</span><input type="number" id="lpSplit" min="10" max="90" value="${num(s.split)}"></label>
        <label class="am-f"><span>Най-много тестове наведнъж</span><input type="number" id="lpMax" min="1" max="20" value="${num(s.maxLive)}"></label>
        <label class="am-f"><span>Тест само при поне … души от Meta за 14 дни</span><input type="number" id="lpMin" min="20" max="5000" value="${num(s.minPeople)}"></label>
      </div>
      <p class="muted small" style="margin:0">За новите тестове са нужни поне 7 дни, 500 посетители общо и поне 150 на версия. При ясна вреда тестът може да спре по-рано. Б печели при поне 90% вероятност за повече поръчки и минимум 8 поръчки общо или при ясно подобрение на достигането до формата без сигнал за спад на поръчките. Старите тестове запазват предишните условия.</p>
      <div><button class="btn primary" type="button" id="lpSave">Запази</button></div>
    </div></details></section>`;
}

// ---------- the buttons ----------

const post = (path, body = {}) => api(path, { method: "POST", body });

function bind() {
  const v = $("view");
  if (!E.admin) return;
  if ($("lpOn"))
    $("lpOn").onchange = (e) =>
      E.busy(null, async () => {
        await post("/api/ads/lp/settings", { enabled: e.target.checked });
        E.toast(e.target.checked ? "Лендингите са включени." : "Изключено – страниците са без промени до минута.");
        await viewLendingi(E);
      });
  if ($("lpSave"))
    $("lpSave").onclick = (e) =>
      E.busy(e.currentTarget, async () => {
        await post("/api/ads/lp/settings", { video: $("lpVideo").checked, split: Number($("lpSplit").value), maxLive: Number($("lpMax").value), minPeople: Number($("lpMin").value) });
        E.toast("Запазено.");
        await viewLendingi(E);
      });
  const pageByKey = (k) => ov.pages.find((p) => p.key === k);
  if ($("lpRun"))
    $("lpRun").onclick = (e) =>
      E.busy(e.currentTarget, async () => {
        const r = await post("/api/ads/lp/run", { account: E.st.acc });
        const j = r.judged || {};
        const f = r.finished || {};
        const bits = [j.won ? `спечелени: ${j.won}` : "", j.lost ? `загубени: ${j.lost}` : "", j.flat ? `без разлика: ${j.flat}` : "", f.ready ? `готови тестове: ${f.ready}` : "", f.waiting ? `снимки/клипове в работа: ${f.waiting}` : ""].filter(Boolean);
        E.toast(bits.length ? `Проверено – ${bits.join(", ")}` : "Проверено – няма нищо ново.");
        viewLendingi(E);
      });
  v.querySelectorAll("[data-analyze]").forEach((b) => (b.onclick = () => analyzeDialog(pageByKey(b.dataset.analyze))));
  const act = (sel, fn) => v.querySelectorAll(sel).forEach((b) => (b.onclick = (e) => E.busy(e.currentTarget, () => fn(b)).then((r) => r !== null && viewLendingi(E))));
  act("[data-approve]", async (b) => {
    await post(`/api/ads/lp/tests/${b.dataset.approve}/approve`);
    E.toast("Тестът върви – до минута е на страницата.");
  });
  act("[data-reject]", async (b) => {
    if (!confirm("Да откажа ли този тест?")) return null;
    await post(`/api/ads/lp/tests/${b.dataset.reject}/reject`);
  });
  act("[data-stop]", async (b) => {
    if (!confirm("Да спра ли теста? Всички ще виждат страницата без тези промени.")) return null;
    await post(`/api/ads/lp/tests/${b.dataset.stop}/stop`);
  });
  act("[data-win]", async (b) => {
    if (!confirm("Промените да останат за всички (без да чакаме резултата)?")) return null;
    await post(`/api/ads/lp/tests/${b.dataset.win}/win`);
    E.toast("Промените са постоянни.");
  });
  act("[data-pause]", async (b) => {
    await post(`/api/ads/lp/pages/${b.dataset.pause}/pause`, { paused: b.dataset.on === "1" });
    E.toast(b.dataset.on === "1" ? "Промените са спрени – до минута страницата е както в ConvertBuilder." : "Промените са пуснати пак.");
  });
  act("[data-unbase]", async (b) => {
    const [id, i] = b.dataset.unbase.split(":");
    if (!confirm("Да махна ли тази промяна от страницата?")) return null;
    await post(`/api/ads/lp/pages/${id}/base-remove`, { i: Number(i) });
  });
  act("[data-resnap]", async (b) => {
    await post(`/api/ads/lp/pages/${b.dataset.resnap}/resnap`);
    E.toast("Ще я прочета при следващия посетител.");
  });
  v.querySelectorAll("[data-regen]").forEach(
    (b) =>
      (b.onclick = () => {
        const [id, i] = b.dataset.regen.split(":");
        regenDialog(Number(id), Number(i));
      }),
  );
  v.querySelectorAll("[data-edit]").forEach((b) => (b.onclick = () => editDialog(Number(b.dataset.edit))));
}

function analyzeDialog(p) {
  if (!p) return;
  const d = E.dialog(`<form method="dialog" class="mh"><h2>Анализирай ${esc(p.path)}</h2><button class="iconbtn" value="close" aria-label="Затвори">✕</button></form>
    <form class="mb stack" id="lpForm">
    <p class="small" style="margin:0">AI ще провери десетте стъпки, посланията в рекламите и данните от Meta, OrderDesk и Clarity. Ще предложи една хипотеза за тест. При непълна проверка ще поиска преглед.${ov.mode === "auto" ? " В автоматичен режим тестът тръгва сам, ако няма съмнения." : " Ще можеш да го видиш на живо, преди да го пуснеш."}</p>
    <label class="am-f"><span>Бележка (по желание) – напр. „искам по-силно първо заглавие“, „офертата 3+1 да е по-видима“</span><textarea id="lpNote" rows="3" maxlength="1000"></textarea></label>
    </form>
    <div class="mf"><button class="btn" type="button" id="lpCancel">Отказ</button><button class="btn primary" type="submit" form="lpForm" id="lpGo">🧠 Анализирай</button></div>`);
  d.querySelector("#lpCancel").onclick = () => d.close();
  d.querySelector("#lpForm").onsubmit = (e) => {
    e.preventDefault();
    E.busy(d.querySelector("#lpGo"), async () => {
      const r = await post("/api/ads/lp/analyze", { account: E.st.acc, shop: p.shop, path: p.path, url: p.url, note: d.querySelector("#lpNote").value });
      d.close();
      E.toast(r.waiting === "snap" ? "Първо ще прочета страницата – при първия посетител (обикновено минути)." : "Claude пише теста – 1–3 минути.");
      await viewLendingi(E);
    });
  };
}

function regenDialog(id, i) {
  const d = E.dialog(`<form method="dialog" class="mh"><h2>Нова снимка / клип</h2><button class="iconbtn" value="close" aria-label="Затвори">✕</button></form>
    <form class="mb stack" id="lpForm">
    <label class="am-f"><span>Какво да е различно (по желание)</span><textarea id="lpFix" rows="3" maxlength="500" placeholder="напр. по-светло, продуктът по-голям, без ръце"></textarea></label>
    </form>
    <div class="mf"><button class="btn" type="button" id="lpCancel">Отказ</button><button class="btn primary" type="submit" form="lpForm" id="lpGo">Направи нова</button></div>`);
  d.querySelector("#lpCancel").onclick = () => d.close();
  d.querySelector("#lpForm").onsubmit = (e) => {
    e.preventDefault();
    E.busy(d.querySelector("#lpGo"), async () => {
      await post(`/api/ads/lp/tests/${id}/regen`, { i, fix: d.querySelector("#lpFix").value });
      d.close();
      E.toast("Правя я наново – 1–10 минути.");
      await viewLendingi(E);
    });
  };
}

function editDialog(id) {
  const t = ov.pages.flatMap((p) => p.tests).find((x) => x.id === id);
  if (!t) return;
  const field = (c) => {
    if (c.type === "text" || c.type === "sticky") return `<label class="am-f"><span>Текст</span><textarea data-f="text" rows="2" maxlength="${c.type === "sticky" ? 40 : 400}">${esc(c.text || "")}</textarea></label>`;
    if (!c.block) return "";
    const b = c.block;
    return `${b.kind !== "cta" ? `<label class="am-f"><span>Заглавие</span><input type="text" data-f="title" value="${esc(b.title || "")}" maxlength="160"></label>` : ""}
      ${b.items ? `<label class="am-f"><span>${b.kind === "cta" ? "Надпис на бутона" : "Редове (по един на ред)"}</span><textarea data-f="items" rows="${Math.max(2, b.items.length)}">${esc(b.items.join("\n"))}</textarea></label>` : ""}
      ${b.faq ? `<label class="am-f"><span>Въпрос | отговор (по един на ред)</span><textarea data-f="faq" rows="${Math.max(3, b.faq.length)}">${esc(b.faq.map((f) => `${f.q} | ${f.a}`).join("\n"))}</textarea></label>` : ""}`;
  };
  const d = E.dialog(`<form method="dialog" class="mh"><h2>Промени теста</h2><button class="iconbtn" value="close" aria-label="Затвори">✕</button></form>
    <form class="mb stack" id="lpForm">
    <label class="am-f"><span>Име</span><input type="text" id="lpTitle" value="${esc(t.title)}" maxlength="80"></label>
    <label class="am-f"><span>Колко % от хората виждат промените</span><input id="lpSplitT" type="number" min="10" max="90" value="${num(t.split)}"></label>
    ${t.changes
      .map(
        (c) => `<fieldset class="stack lp-edit" data-i="${c.i}" style="gap:6px"><legend class="small"><b>${esc(TYPE[c.type] || c.type)}</b> ${esc(c.target?.label || "")}</legend>
      <label class="chk"><input type="checkbox" data-f="on"${c.off ? "" : " checked"}> включена</label>${field(c)}</fieldset>`,
      )
      .join("")}
    </form>
    <div class="mf"><button class="btn" type="button" id="lpCancel">Отказ</button><button class="btn primary" type="submit" form="lpForm" id="lpGo">Запази</button></div>`);
  d.querySelector("#lpCancel").onclick = () => d.close();
  d.querySelector("#lpForm").onsubmit = (e) => {
    e.preventDefault();
    const changes = [...d.querySelectorAll("fieldset[data-i]")].map((f) => {
      const val = (k) => f.querySelector(`[data-f="${k}"]`)?.value;
      const x = { i: Number(f.dataset.i), off: !f.querySelector('[data-f="on"]').checked };
      if (val("text") != null) x.text = val("text");
      if (val("title") != null) x.title = val("title");
      if (val("items") != null) x.items = val("items").split("\n").map((s) => s.trim()).filter(Boolean);
      if (val("faq") != null)
        x.faq = val("faq")
          .split("\n")
          .map((s) => s.split("|"))
          .filter((p) => p.length >= 2)
          .map(([q, ...a]) => ({ q: q.trim(), a: a.join("|").trim() }));
      return x;
    });
    E.busy(d.querySelector("#lpGo"), async () => {
      await post(`/api/ads/lp/tests/${id}/edit`, { title: d.querySelector("#lpTitle").value, split: Number(d.querySelector("#lpSplitT").value), changes });
      d.close();
      E.toast("Запазено.");
      await viewLendingi(E);
    });
  };
}

// From Табло („слаб лендинг“): open that page's card.
function focus() {
  const k = E.st.lpFocus;
  if (!k) return;
  E.st.lpFocus = "";
  const card = [...document.querySelectorAll(".lp-card")].find((c) => c.dataset.key === k);
  if (!card) return;
  card.classList.add("lp-focus");
  card.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" });
  setTimeout(() => card.classList.remove("lp-focus"), 2500);
}

// ---------- while pictures are made / the page is read / Claude writes ----------

function schedule() {
  clearTimeout(pollT);
  if (!busyNow()) return;
  pollT = setTimeout(poll, POLL_MS);
}

async function poll() {
  if (E.st.tab !== "lendingi" || loadedFor !== E.st.acc) return;
  if (document.hidden) return schedule();
  try {
    if (E.admin && Date.now() - lastKick > KICK_MS && ov.pages.some((p) => p.tests.some((t) => t.status === "making"))) {
      lastKick = Date.now();
      api("/api/ads/auto/kick", { method: "POST", body: {} }).catch(() => {});
    }
    const x = await api("/api/ads/lp/light");
    if (E.st.tab !== "lendingi") return;
    // Reload when something on this page moved on: a test's state, a plan, a page that was read.
    const tests = new Map(ov.pages.flatMap((p) => p.tests).map((t) => [t.id, t.status]));
    const pages = new Map(ov.pages.filter((p) => p.page).map((p) => [p.page.id, p.page]));
    const moved =
      x.tests.some((t) => pages.has(Number(t.page_id)) && tests.get(Number(t.id)) !== t.status) ||
      ov.jobs.some((j) => (j.status === "waiting" || j.status === "running") && x.jobs.find((k) => Number(k.id) === j.id)?.status !== j.status) ||
      x.snaps.some((s) => pages.get(Number(s.id))?.want_snap_at && !s.want_snap_at);
    if (moved) return viewLendingi(E);
  } catch {
    /* the next round */
  }
  schedule();
}
