// Лаборатория: идеи за нови книги и продукти с оценка 0–100 и сметката колко може да струва поръчка от реклама.
// Стъпка 1 – идеите (свои или от Claude) и оценката им; стъпка 2 – „🚀 Създай“: продажбената страница и рекламите
// (по избор нов пиксел и нова кампания), всичко на пауза, после „▶ Пусни теста“ и резултатът „да / може би / не“.
import { api, esc, eur, money, num, shell, when } from "./app.js";

const $ = (id) => document.getElementById(id);
const me = await shell("laboratoriya");
const isOwner = me.role === "admin";
let data = null;
let tab = "idea";
let country = "";
let pollTimer = 0;
let testTimer = 0;
let wakeAt = 0;

const STAGE = { idea: "Идеи", testing: "На тест", won: "Успешни", lost: "Неуспешни", production: "Производство", launched: "В продажба", archived: "Архив" };
const VERDICT = { go: "за тест", maybe: "може би", weak: "слаба", none: "без оценка" };
const PART = { demand: "Търсене", margin: "Марж", competition: "Конкуренция", fit: "Пасва ни", season: "Моментът", risk: "Нисък риск" };
const PART_HELP = {
  demand: "Колко хора биха го искали сега и в следващите 2–3 месеца",
  margin: "Смятаме го ние: колко може да струва поръчка от реклама, без да сме на загуба",
  competition: "10 = малко и слаба конкуренция, 1 = пренаситено",
  fit: "Пасва ли на нашите клиенти и на наложения платеж, лесно ли се прави",
  season: "10 = точното време да се тества сега",
  risk: "10 = без рискове (авторски права, здравни обещания, марки)",
};
const AI_PARTS = ["demand", "competition", "fit", "season", "risk"];
const FROM = { orders: "от нашите поръчки", settings: "зададено ръчно", estimate: "приблизително" };
const pct = (x) => `${Math.round(Number(x) * 100)}%`;
const day = (d) => new Intl.DateTimeFormat("bg-BG", { day: "numeric", month: "short" }).format(new Date(d + "T12:00:00Z"));
const vcls = (v) => `lab-v-${v || "none"}`;

async function load() {
  data = await api("/api/lab");
  render();
  poll();
}

// ---------- the page ----------

function render() {
  const d = data;
  $("addIdea").hidden = $("genBtn").hidden = $("setBtn").hidden = !isOwner;
  $("how").innerHTML = `Оценка от 0 до 100: от <b>${d.settings.minScore}</b> нагоре идеята е за тест. Отвори идея и натисни <b>🚀 Създай</b> – страницата и рекламите (до <b>${eur(d.settings.testBudget)}</b> за ${d.settings.testDays} дни) стават готови на пауза, а пускаш ги ти.`;

  $("markets").innerHTML = Object.entries(d.countries)
    .map(([cc, c]) => {
      const f = d.facts[cc];
      const collect = d.settings.collect[cc] ?? f?.collect;
      const sub = f?.orders
        ? `${num(f.orders)} поръчки за 120 дни${f.aov ? ` · средно <b>${eur(f.aov)}</b>` : ""}`
        : "още нямаме продажби там";
      return `<div class="tile"><div class="lbl">${esc(c.name)}${d.settings.publishers[cc] ? ` · ${esc(d.settings.publishers[cc])}` : ""}</div>
        <div class="big">${collect != null ? pct(collect) : "–"}</div>
        <div class="sub">${collect != null ? "взети пратки" : `смятам с ${pct(d.fallback.collect)} взети`} · ${sub}</div></div>`;
    })
    .join("");

  $("season").innerHTML =
    d.season
      .slice(0, 8)
      .map((e) => `<li><span class="lab-when">${day(e.from)}${e.to ? ` – ${day(e.to)}` : ""}</span><span>${esc(e.name)}</span><span class="muted small">${e.countries.join(" · ")}</span></li>`)
      .join("") || `<li class="muted">Нищо в следващите месеци.</li>`;

  const all = [...d.ideas, ...d.archived];
  const counts = {};
  for (const i of all) counts[i.status] = (counts[i.status] || 0) + 1;
  $("tabs").innerHTML = Object.entries(STAGE)
    .filter(([k]) => k === "idea" || counts[k])
    .map(([k, t]) => `<button type="button" role="tab" data-t="${k}" class="${k === tab ? "on" : ""}" aria-selected="${k === tab}">${t}<span class="n">${counts[k] || 0}</span></button>`)
    .join("");
  $("countryF").innerHTML = [["", "Всички"], ...Object.keys(d.countries).map((cc) => [cc, cc])]
    .map(([k, t]) => `<button type="button" data-c="${k}" class="${k === country ? "on" : ""}">${t}</button>`)
    .join("");

  const rows = all.filter((i) => i.status === tab && (!country || i.country === country));
  $("list").innerHTML = rows.length
    ? `<div class="lab-grid">${rows.map(card).join("")}</div>`
    : `<section class="card empty">${
        tab === "idea" && !all.length
          ? isOwner
            ? `Още няма идеи. Натисни <b>✨ Нови идеи</b> – Claude ще предложи книги или продукти по тема, сезона и нашите продажби. Или добави своя с бутона +.`
            : "Още няма идеи."
          : "Няма идеи тук."
      }</section>`;
  renderJob();
}

function card(i) {
  const c = i.calc;
  const sameTitle = !i.title_bg || i.title_bg.toLowerCase() === i.title.toLowerCase();
  return `<button type="button" class="lab-card ${vcls(i.verdict)}" data-id="${i.id}">
    <div class="lab-top"><span class="lab-score">${i.score ?? "–"}</span><span class="pill">${esc(i.country)}</span><span class="pill">${esc(data.kinds[i.kind] || i.kind)}</span><span class="lab-verdict">${VERDICT[i.verdict]}</span></div>
    <h3>${esc(i.title)}</h3>
    ${sameTitle ? "" : `<div class="muted small">${esc(i.title_bg)}</div>`}
    ${i.angle ? `<p class="small lab-angle">${esc(i.angle)}</p>` : ""}
    <div class="small lab-nums">${c.price ? `Цена <b>${eur(c.price)}</b> · реклама до <b>${eur(c.maxCpa)}</b> на поръчка` : "Без цена – добави я"}</div>
    ${i.season ? `<div class="small muted">${esc(i.season)}</div>` : ""}
    ${testPill(data.tests?.[i.id])}
  </button>`;
}

// ---------- the tests (step 2) ----------

const TSTATUS = { writing: "пише се…", pictures: "рисува се…", ready: "готово за пускане", live: "върви", done: "приключи", failed: "спря с грешка" };
const VTEXT = { yes: "✅ Да – към производство", maybe: "🤔 Може би – още един тест", no: "❌ Не" };
const making = (t) => t && ["writing", "pictures"].includes(t.status);

function testPill(t) {
  if (!t) return "";
  const s = t.stats || {};
  const extra =
    t.status === "live" || t.status === "done"
      ? ` · ${eur(s.spend_eur || 0)} · ${num(s.signups || 0)} заявки`
      : "";
  return `<div class="lt-pill lt-${t.status}">🧪 ${t.verdict ? VTEXT[t.verdict] : TSTATUS[t.status] || t.status}${extra}</div>`;
}

const adsLink = (m) => {
  const act = String(m.account || "").replace(/^act_/, "");
  return m.adset_id ? `https://adsmanager.facebook.com/adsmanager/manage/ads?act=${act}&selected_adset_ids=${m.adset_id}` : `https://adsmanager.facebook.com/adsmanager/manage/campaigns?act=${act}`;
};

function testHtml(d) {
  const t = d.test;
  const o = t.opts || {};
  const m = t.meta || {};
  const s = t.stats || {};
  const head = `<div class="lt-head"><b>🧪 Тест</b><span class="lt-pill lt-${t.status}">${TSTATUS[t.status] || t.status}</span><span class="muted small">${esc(data.countries[t.country]?.name || t.country)} · ${when(t.created_at)}</span></div>`;
  if (making(t)) {
    const pics = [t.hero, ...t.banners.map((b) => b.img)].filter(Boolean);
    return `<div class="lt">${head}<div class="lt-step"><span class="pulse"></span>${esc(t.step || "Работи…")}</div>
      <div class="muted small">Claude пише страницата и ${o.n} реклами, после kie.ai рисува корицата и банерите и всичко отива в Meta на пауза. Отнема 3–8 минути – можеш да затвориш прозореца.</div>
      ${pics.length ? `<div class="lt-thumbs">${pics.map((u) => `<img src="${esc(u)}" alt="">`).join("")}</div>` : ""}</div>`;
  }
  if (t.status === "failed")
    return `<div class="lt">${head}<p class="err" style="margin:0">${esc(t.error || "Грешка")}</p>
      ${isOwner ? `<div class="row" style="gap:8px"><button class="btn primary" type="button" data-tact="retry">↻ Опитай пак</button><button class="btn danger" type="button" data-tact="delete">✕ Изтрий теста</button></div>` : ""}</div>`;
  const e = o.econ || {};
  const cpa = s.signups ? (s.spend_eur || 0) / s.signups : null;
  const numbers =
    t.status === "live" || t.status === "done"
      ? `<div class="lt-nums">
          <div><span>Разход</span><b>${eur(s.spend_eur || 0)}</b><small>от ${eur(o.budget)}</small></div>
          <div><span>Показвания</span><b>${num(s.impressions || 0)}</b></div>
          <div><span>Кликове</span><b>${num(s.clicks || 0)}</b></div>
          <div><span>Посещения</span><b>${num(t.views || 0)}</b></div>
          <div><span>Заявки</span><b>${num(s.signups || 0)}</b>${s.qty > s.signups ? `<small>${num(s.qty)} бр.</small>` : ""}</div>
          <div><span>Цена на заявка</span><b>${cpa != null ? eur(cpa) : "–"}</b><small>цел ${eur(e.goodCpa || 0)} · макс. ${eur(e.maxCpa || 0)}</small></div>
        </div>
        <div class="muted small">Обновено ${s.at ? when(s.at) : "–"}. Да = поне 8 заявки до ${eur(e.goodCpa || 0)}; може би = до ${eur(e.maxCpa || 0)}; ранен стоп при ${eur((o.budget || 0) / 2)} без заявка.</div>`
      : "";
  const verdict = t.verdict
    ? `<div class="lt-verdict lt-v-${t.verdict}"><b>${VTEXT[t.verdict]}</b><div class="small">${esc(t.verdict_why || "")}</div></div>`
    : t.so_far && t.status === "live"
      ? `<div class="muted small">Ако спре сега: ${VTEXT[t.so_far.v]} – ${esc(t.so_far.why)}</div>`
      : "";
  const warn = (o.warn || []).map((w) => `<div class="lt-warn small">⚠ ${esc(w)}</div>`).join("");
  const ads = t.banners
    .filter((b) => b.img)
    .map((b) => {
      const ad = b.ad || {};
      const qa = b.qa?.problems?.length ? `<div class="lt-qa small">⚠ ${esc(b.qa.problems.join("; "))}</div>` : "";
      return `<figure class="lt-ad${b.use ? "" : " off"}"><a href="${esc(b.img)}" target="_blank" rel="noopener"><img src="${esc(b.img)}" alt="" loading="lazy"></a>
        <figcaption><b>${esc(ad.headline || "")}</b><div class="muted small">${esc(ad.angle || "")}${b.use ? "" : " · не е реклама (проверката не мина)"}</div>${qa}
        <details class="small"><summary>Текстът</summary><p style="white-space:pre-wrap;margin:6px 0 0">${esc(ad.primary || "")}</p>${ad.description ? `<p class="muted" style="margin:4px 0 0">${esc(ad.description)}</p>` : ""}</details></figcaption></figure>`;
    })
    .join("");
  const metaRows = [
    ["Страница", `<a href="${esc(t.url)}" target="_blank" rel="noopener">${esc(t.url.replace(/^https:\/\//, ""))}</a> · ${money(o.price, o.currency)} · излиза ${esc(o.date)}`],
    ["Профил", esc(m.account_name || o.accountName || "")],
    ["Facebook страница", esc(m.page_name || o.pageName || "")],
    ["Пиксел", `${esc(m.pixel_name || o.pixelName || "")} ${m.pixel_new ? `<span class="pill">нов</span>` : ""} <span class="muted small">${esc(m.pixel_id || "")}</span>`],
    ["Кампания", `${esc(m.campaign_name || o.campaignName || "")} ${m.campaign_new ? `<span class="pill">нова</span>` : ""}`],
    ["Ад сет", `${eur(o.budget)} за ${o.days} дни · ${esc(t.country)}, 18–65, Advantage+ · покупка в пиксела`],
    ["Реклами", `${num((m.ads || []).length)} · ${t.status === "ready" ? "<b>на пауза</b>" : t.status === "live" ? "<b>вървят</b>" : "спрени"} · <a href="${esc(adsLink(m))}" target="_blank" rel="noopener">Ads Manager ↗</a>`],
  ];
  const signups = d.signups?.length
    ? `<details class="lt-sign"${t.status !== "ready" ? " open" : ""}><summary><b>Предварителни поръчки: ${num(d.signups.filter((x) => x.live).length)}</b>${d.signups.some((x) => !x.live) ? ` <span class="muted small">(+ ${d.signups.filter((x) => !x.live).length} проба)</span>` : ""}</summary>
        <div class="scroll"><table class="tbl"><thead><tr><th>Кога</th><th>Име</th><th>Телефон</th><th>${o.kind === "digital" ? "Имейл" : "Град"}</th><th>Бр.</th><th>Оферти</th></tr></thead><tbody>${d.signups
          .map(
            (x) =>
              `<tr${x.live ? "" : ' class="muted"'}><td>${when(x.created_at)}${x.live ? "" : " · проба"}</td><td>${esc(x.name)}</td><td><a href="tel:${esc(x.phone)}">${esc(x.phone)}</a></td><td>${esc(o.kind === "digital" ? x.email : x.city)}</td><td>${x.qty}</td><td>${x.offers ? "✓" : ""}</td></tr>`,
          )
          .join("")}</tbody></table></div></details>`
    : "";
  const buttons = !isOwner
    ? ""
    : t.status === "ready"
      ? `<div class="row lt-btns"><button class="btn primary" type="button" data-tact="launch">▶ Пусни теста</button><a class="btn" href="${esc(t.url)}" target="_blank" rel="noopener">👁 Виж страницата</a><button class="btn danger" type="button" data-tact="delete">✕ Изтрий</button></div>
         <div class="muted small">„Пусни“ включва ад сета${m.campaign_new ? " и кампанията" : ""} в Meta – от днес за ${o.days} дни, до ${eur(o.budget)}. Преди това провери страницата и банерите. Можеш да пратиш една проба от формата – тя се пише отделно и не се брои.</div>`
      : t.status === "live"
        ? `<div class="row lt-btns"><button class="btn" type="button" data-tact="check">↻ Провери сега</button><a class="btn" href="${esc(t.url)}" target="_blank" rel="noopener">👁 Страницата</a><button class="btn danger" type="button" data-tact="stop">⏸ Спри теста</button></div>`
        : `<div class="row lt-btns"><a class="btn" href="${esc(t.url)}" target="_blank" rel="noopener">👁 Страницата</a><button class="btn danger" type="button" data-tact="delete">Махни теста</button></div>`;
  return `<div class="lt">${head}${warn}${verdict}${numbers}
    <dl class="kv lt-kv">${metaRows.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join("")}</dl>
    ${t.hero ? `<div class="lt-page"><a href="${esc(t.url)}" target="_blank" rel="noopener"><img src="${esc(t.hero)}" alt=""></a><div><b>${esc(t.page?.title || "")}</b><p class="small muted" style="margin:4px 0 0">${esc(t.page?.subtitle || "")}</p></div></div>` : ""}
    ${ads ? `<div class="lt-ads">${ads}</div>` : ""}
    ${signups}${buttons}</div>`;
}

/** The test box inside the idea window: loads the test, follows it while it is being made. */
async function showTest(testId, box) {
  clearTimeout(testTimer);
  if (!box?.isConnected) return;
  let d;
  try {
    d = await api(`/api/lab/tests/${testId}`);
  } catch (e) {
    box.innerHTML = `<div class="lt"><p class="err" style="margin:0">${esc(e.message)}</p></div>`;
    return;
  }
  box.innerHTML = testHtml(d);
  if (data.tests) data.tests[d.test.idea_id] = { ...d.test, url: d.test.url };
  box.onclick = (e) => {
    const b = e.target.closest("[data-tact]");
    if (b) testAction(b, d.test, box);
  };
  if (making(d.test)) {
    // Wake the background function now and then (it may have stopped after a few minutes).
    if (isOwner && Date.now() - wakeAt > 90e3) {
      wakeAt = Date.now();
      api("/api/lab/kick", { method: "POST", body: {} }).catch(() => {});
    }
    testTimer = setTimeout(() => dlg.open && showTest(testId, box), 5000);
  } else if (!dlg.open) load();
}

async function testAction(btn, t, box) {
  const act = btn.dataset.tact;
  const ask = {
    launch: `Да пусна ли теста? Meta започва да харчи – до ${eur(t.opts.budget)} за ${t.opts.days} дни.`,
    stop: "Да спра ли теста? Рекламите спират и тестът получава присъда с числата досега.",
    delete: t.status === "ready" ? "Да изтрия ли теста? Махам и кампанията/ад сета в Meta (пикселът остава)." : "Да махна ли теста от списъка?",
  }[act];
  if (ask && !confirm(ask)) return;
  const label = btn.textContent;
  btn.disabled = true;
  btn.textContent = { launch: "Пускам…", stop: "Спирам…", check: "Питам Meta…", retry: "Пускам пак…", delete: "Трия…" }[act] || "…";
  try {
    await api(`/api/lab/tests/${t.id}/${act}`, { method: "POST", body: {} });
    if (act === "delete") {
      dlg.close();
      await load();
      return;
    }
    await showTest(t.id, box);
    load().catch(() => {});
  } catch (e) {
    alert(e.message);
    btn.disabled = false;
    btn.textContent = label;
  }
}

// ---------- the job (Claude thinking) ----------

function renderJob() {
  const j = data.job;
  const box = $("job");
  const fresh = j && Date.now() - new Date(j.finished_at || j.created_at).getTime() < 10 * 60e3;
  if (!j || (!["waiting", "running"].includes(j.status) && !fresh)) {
    box.hidden = true;
    return;
  }
  box.hidden = false;
  const p = j.params || {};
  const what = `${p.n || ""} идеи${p.theme ? ` за „${esc(p.theme)}“` : ""} (${(p.countries || []).join(", ")})`;
  if (j.status === "waiting" || j.status === "running")
    box.innerHTML = `<span class="pulse"></span><div><b>Claude мисли върху ${what}…</b><div class="muted small">Отнема 1–2 минути. Страницата ще се обнови сама.</div></div>`;
  else if (j.status === "failed") box.innerHTML = `<span class="err">✕</span><div><b>Не стана: ${what}</b><div class="err small">${esc(j.error || "")}</div></div>`;
  else box.innerHTML = `<span class="ok">✓</span><div><b>Готово: ${num(j.result?.ideas || 0)} нови идеи</b><div class="muted small">${what}</div></div>`;
}

function poll() {
  clearTimeout(pollTimer);
  if (!data?.job || !["waiting", "running"].includes(data.job.status)) return;
  pollTimer = setTimeout(async () => {
    try {
      const { job } = await api("/api/lab/job");
      if (job && ["waiting", "running"].includes(job.status)) {
        data.job = job;
        renderJob();
        return poll();
      }
      await load();
    } catch {
      poll();
    }
  }, 4000);
}

// ---------- dialogs ----------

const dlg = $("dlg");
function open(title, bodyHtml, footHtml, wide = false) {
  dlg.classList.toggle("lab-wide", wide);
  dlg.innerHTML = `<form method="dialog" class="mh"><h2>${title}</h2><button class="iconbtn" value="close" aria-label="Затвори">✕</button></form>
    <form class="mb" id="f">${bodyHtml}<p class="err small" id="ferr"></p></form>
    <div class="mf">${footHtml}</div>`;
  if (!dlg.open) dlg.showModal();
  $("f").onsubmit = (e) => e.preventDefault();
  dlg.querySelector("[data-close]")?.addEventListener("click", () => dlg.close());
  return $("f");
}
async function busy(btn, fn, label = "Запазвам…") {
  const t = btn.textContent;
  btn.disabled = true;
  btn.textContent = label;
  $("ferr").textContent = "";
  try {
    await fn();
  } catch (e) {
    $("ferr").textContent = e.message;
  } finally {
    btn.disabled = false;
    btn.textContent = t;
  }
}
const val = (f, n) => f.elements[n]?.value ?? "";
const countryOpts = (sel) => Object.entries(data.countries).map(([cc, c]) => `<option value="${cc}"${cc === sel ? " selected" : ""}>${esc(c.name)}</option>`).join("");
const kindOpts = (sel) => Object.entries(data.kinds).map(([k, t]) => `<option value="${k}"${k === sel ? " selected" : ""}>${esc(t)}</option>`).join("");
const scoreInputs = (scores = {}) =>
  `<div class="lab-scoreset">${AI_PARTS.map((k) => `<label title="${esc(PART_HELP[k])}">${PART[k]}<input type="number" name="s_${k}" min="1" max="10" step="1" value="${scores[k] ?? 5}"></label>`).join("")}</div>`;
const scoresOf = (f) => Object.fromEntries(AI_PARTS.map((k) => [k, Number(val(f, `s_${k}`)) || 5]));

function econBox(i) {
  const c = i.calc;
  const cn = data.countries[i.country]?.name || i.country;
  if (!c.price) return `<div class="lab-econ">Добави цена и себестойност, за да видиш колко може да струва поръчка от реклама.</div>`;
  const verdict =
    c.maxCpa > 0
      ? `Можеш да дадеш до <b>${eur(c.maxCpa)}</b> реклама на поръчка, за да си на нула. Целта е до <b>${eur(c.goodCpa)}</b>, за да остане печалба. С тест за ${eur(data.settings.testBudget)} при добра идея идват около <b>${String(c.testOrders).replace(".", ",")}</b> поръчки.`
      : `<span class="err">При тази цена и себестойност няма място за реклама – идеята е на загуба още преди нея.</span>`;
  return `<div class="lab-econ">
    <b>Сметката за ${esc(cn)}</b>
    <div>Цена <b>${eur(c.price)}</b> с ДДС ${c.vat}% · себестойност <b>${eur(c.unitCost)}</b> · доставка <b>${eur(c.ship)}</b> <span class="muted">(${FROM[c.shipFrom]})</span></div>
    <div>Взети пратки <b>${pct(c.collect)}</b> <span class="muted">(${FROM[c.collectFrom]})</span> · печалба на изпратена поръчка преди рекламата <b>${eur(c.perOrder)}</b></div>
    <div>${verdict}</div>
  </div>`;
}

function partsBox(i) {
  return `<div class="lab-parts ${vcls(i.verdict)}">${Object.entries(data.weights)
    .map(([k, w]) => {
      const v = i.parts?.[k] ?? 0;
      return `<div class="lab-part" title="${esc(PART_HELP[k])}"><span>${PART[k]}</span><span class="lab-bar"><i style="width:${v * 10}%"></i></span><b>${v}</b><span class="muted w">×${w}%</span></div>`;
    })
    .join("")}</div>`;
}

const bullets = (title, arr) => (arr?.length ? `<div><b class="small">${title}</b><ul class="lab-ul">${arr.map((x) => `<li>${esc(x)}</li>`).join("")}</ul></div>` : "");

function openIdea(id) {
  const i = [...data.ideas, ...data.archived].find((x) => x.id === id);
  if (!i) return;
  clearTimeout(testTimer);
  const test = data.tests?.[i.id];
  const openTest = test && ["writing", "pictures", "ready", "live"].includes(test.status);
  const sameTitle = !i.title_bg || i.title_bg.toLowerCase() === i.title.toLowerCase();
  const kv = [
    ["За кого", i.audience],
    ["Куката", i.angle],
    ["Формат", i.format],
    ["Кога", i.season],
    ["Тема", i.theme],
  ]
    .filter(([, v]) => v)
    .map(([k, v]) => `<dt>${k}</dt><dd>${esc(v)}</dd>`)
    .join("");
  const edit = isOwner
    ? `<details class="lab-edit"><summary class="small"><b>Промени цената и оценката</b></summary>
        <div class="grid2" style="margin-top:10px">
          <label>Цена с ДДС (€)<input type="number" name="price" min="0" step="0.01" value="${i.econ?.price ?? ""}"></label>
          <label>Себестойност на брой (€)<input type="number" name="unitCost" min="0" step="0.01" value="${i.econ?.unitCost ?? ""}"></label>
        </div>
        ${scoreInputs(i.scores)}
      </details>
      <div class="grid2">
        <label>Етап<select name="status">${Object.entries(STAGE).map(([k, t]) => `<option value="${k}"${k === i.status ? " selected" : ""}>${t}</option>`).join("")}</select></label>
        <label>Държава<select name="country">${countryOpts(i.country)}</select></label>
      </div>
      <label>Бележки<textarea name="notes" rows="3" placeholder="Какво мислиш, какво да се провери…">${esc(i.notes || "")}</textarea></label>`
    : i.notes
      ? `<div><b class="small">Бележки</b><p class="small" style="white-space:pre-wrap;margin:4px 0 0">${esc(i.notes)}</p></div>`
      : "";
  const f = open(
    esc(i.title),
    `<div class="lab-head ${vcls(i.verdict)}"><span class="lab-big">${i.score ?? "–"}</span><div><b class="lab-verdict">${VERDICT[i.verdict]}</b>
        <div class="row" style="gap:6px;margin-top:4px"><span class="pill">${esc(data.countries[i.country]?.name || i.country)}</span><span class="pill">${esc(data.kinds[i.kind] || i.kind)}</span>${i.source === "ai" ? `<span class="pill">от Claude</span>` : ""}</div></div></div>
      ${sameTitle ? "" : `<div class="muted">${esc(i.title_bg)}</div>`}
      ${i.summary ? `<p style="margin:0">${esc(i.summary)}</p>` : ""}
      ${kv ? `<dl class="kv">${kv}</dl>` : ""}
      ${partsBox(i)}
      ${econBox(i)}
      ${bullets("Защо", i.evidence)}
      ${bullets("Рискове", i.risks)}
      ${i.test_plan ? `<div><b class="small">Как да се тества</b><p class="small" style="margin:4px 0 0">${esc(i.test_plan)}</p></div>` : ""}
      ${edit}`,
    isOwner
      ? `${["idea", "archived"].includes(i.status) && !test ? `<button class="btn danger mfleft" type="button" id="del">Изтрий</button>` : ""}
         ${i.status !== "archived" ? `<button class="btn" type="button" id="arch">Архивирай</button>` : ""}
         <button class="btn" type="button" id="save">Запази</button>
         ${i.status !== "archived" && !openTest ? `<button class="btn primary" type="button" id="create">🚀 Създай страница и реклами</button>` : ""}`
      : `<button class="btn" type="button" data-close>Затвори</button>`,
    true,
  );
  if (test) {
    const box = document.createElement("div");
    box.id = "testBox";
    box.innerHTML = `<div class="lt"><span class="pulse"></span> Зареждам теста…</div>`;
    f.prepend(box);
    showTest(test.id, box);
  }
  if (!isOwner) return;
  $("create")?.addEventListener("click", () => openCreate(i));
  const save = async (extra = {}) => {
    // The fields start with the saved values, so sending all of them changes only what was edited.
    const b = {
      status: val(f, "status"),
      country: val(f, "country"),
      notes: val(f, "notes"),
      econ: { price: Number(val(f, "price")) || 0, unitCost: Number(val(f, "unitCost")) || 0 },
      scores: scoresOf(f),
      ...extra,
    };
    await api(`/api/lab/ideas/${i.id}`, { method: "POST", body: b });
    dlg.close();
    await load();
  };
  $("save").onclick = (e) => busy(e.currentTarget, () => save());
  $("arch")?.addEventListener("click", (e) => busy(e.currentTarget, () => save({ status: "archived" })));
  $("del")?.addEventListener("click", (e) =>
    busy(e.currentTarget, async () => {
      if (!confirm("Да изтрия ли идеята завинаги?")) return;
      await api(`/api/lab/ideas/${i.id}/delete`, { method: "POST", body: {} });
      dlg.close();
      await load();
    }, "Изтривам…"),
  );
}

function openGenerate() {
  const f = open(
    "✨ Нови идеи от Claude",
    `<div class="grid2">
        <label>Какво<select name="kind">${kindOpts("book")}</select></label>
        <label>Колко идеи<input type="number" name="n" min="1" max="8" value="5"></label>
      </div>
      <label>Тема<input type="text" name="theme" list="themes" value="книги с рецепти" placeholder="напр. книги с рецепти"></label>
      <fieldset class="lab-checks"><legend class="small">Пазари</legend>${Object.entries(data.countries)
        // Отметнати: пазарите, в които вече продаваме (новите се отмятат на ръка).
        .map(([cc, c]) => `<label><input type="checkbox" name="c" value="${cc}" ${data.facts?.[cc]?.orders || (!Object.keys(data.facts || {}).length && ["BG", "SK", "SI", "HU"].includes(cc)) ? "checked" : ""}> ${esc(c.name)}</label>`)
        .join("")}</fieldset>
      <label>Бележка (по желание)<textarea name="note" rows="3" placeholder="напр. само постни ястия; без месо; за начинаещи"></textarea></label>
      <p class="muted small" style="margin:0">Claude гледа сезона напред, нашите продажби по държави и рекламите на конкурентите, събрани в Рекламния мениджър. Всяка идея получава оценка и сметка. Отнема 1–2 минути.</p>`,
    `<button class="btn" type="button" data-close>Отказ</button><button class="btn primary" type="button" id="go">Генерирай</button>`,
  );
  $("go").onclick = (e) =>
    busy(
      e.currentTarget,
      async () => {
        const countries = [...f.querySelectorAll('input[name="c"]:checked')].map((x) => x.value);
        if (!countries.length) throw new Error("Избери поне една държава.");
        const r = await api("/api/lab/generate", { method: "POST", body: { kind: val(f, "kind"), n: Number(val(f, "n")) || 5, theme: val(f, "theme"), note: val(f, "note"), countries } });
        dlg.close();
        tab = "idea";
        data.job = r.job;
        await load();
      },
      "Пращам…",
    );
}

function openOwn() {
  const f = open(
    "Своя идея",
    `<div class="grid2">
        <label>Какво<select name="kind">${kindOpts("book")}</select></label>
        <label>Държава<select name="country">${countryOpts("BG")}</select></label>
      </div>
      <label>Заглавие (на езика на пазара)<input type="text" name="title" required maxlength="160"></label>
      <label>Заглавие на български (ако е друг език)<input type="text" name="title_bg" maxlength="160"></label>
      <label>Какво е и защо ще се купи<textarea name="summary" rows="3"></textarea></label>
      <label>Куката за рекламата<input type="text" name="angle" maxlength="400"></label>
      <div class="grid2">
        <label>Цена с ДДС (€)<input type="number" name="price" min="0" step="0.01"></label>
        <label>Себестойност на брой (€)<input type="number" name="unitCost" min="0" step="0.01"></label>
      </div>
      <div class="small muted">Оценка от 1 до 10 (маржът се смята сам от цената):</div>
      ${scoreInputs()}`,
    `<button class="btn" type="button" data-close>Отказ</button><button class="btn primary" type="button" id="add">Добави</button>`,
  );
  $("add").onclick = (e) =>
    busy(e.currentTarget, async () => {
      const b = Object.fromEntries(["kind", "country", "title", "title_bg", "summary", "angle"].map((k) => [k, val(f, k)]));
      const r = await api("/api/lab/ideas", { method: "POST", body: { ...b, econ: { price: Number(val(f, "price")) || 0, unitCost: Number(val(f, "unitCost")) || 0 }, scores: scoresOf(f) } });
      dlg.close();
      tab = "idea";
      await load();
      openIdea(r.idea.id);
    });
}

// ---------- „🚀 Създай“: the page and the ads for an idea ----------

async function openCreate(i) {
  const f = open(`🚀 Създай: ${esc(i.title)}`, `<p class="muted" style="margin:0"><span class="pulse"></span>Зареждам профилите в Meta…</p>`, `<button class="btn" type="button" data-close>Отказ</button>`, true);
  let base;
  try {
    base = await api(`/api/lab/meta?idea=${i.id}`);
  } catch (e) {
    $("ferr").textContent = e.message;
    return;
  }
  const sg = base.suggest || {};
  const missing = [
    !base.connected && `OrderDesk не е свързан с Meta – <a href="/menidzhar/#vruzka">Връзка с Meta</a>`,
    !base.kie && `няма ключ за kie.ai (снимките и банерите) – <a href="/menidzhar/#avtopilot">Автопилот → Настройки</a>`,
    !base.ai && "AI не е достъпен в момента",
    base.connected && !base.accounts.length && "няма рекламни профили – отвори Рекламен мениджър, за да се изтеглят",
  ].filter(Boolean);
  if (missing.length) {
    f.innerHTML = `<p style="margin:0">Преди теста трябва:</p><ul class="lab-ul">${missing.map((x) => `<li>${x}</li>`).join("")}</ul>`;
    return;
  }
  const last = base.last?.[i.country] || base.last?._ || {};
  const acc0 = base.accounts.find((a) => a.id === last.account)?.id || base.accounts[0].id;
  const where = sg.domain ? `https://${sg.domain}/p/…` : `${base.site.replace(/^https:\/\//, "")}/p/…`;
  const kindWord = i.kind === "digital" ? "дигиталния продукт" : i.kind === "product" ? "продукта" : "книгата";
  f.innerHTML = `
    <div class="lt-plan">
      <b>Какво ще направя</b>
      <ol class="lab-ul">
        <li>Продажбена страница на ${esc(data.countries[i.country]?.langName || i.country)} език за предварителна поръчка на ${kindWord} – на <b>${esc(where)}</b>${sg.domain ? "" : ` <span class="muted">(свой домейн – в Настройки)</span>`}.</li>
        <li>Корица/снимка на ${kindWord} и банери с текстовете им (kie.ai), проверени от Claude.</li>
        <li>В Meta: пиксел, кампания, ад сет с бюджет за целия тест и рекламите – <b>на пауза</b>. Пускаш го ти с „▶ Пусни теста“.</li>
      </ol>
    </div>
    <div class="grid2">
      <label>Цена на страницата (${esc(sg.currency || "EUR")})<input type="number" name="price" min="0" step="0.01" value="${sg.price ?? ""}" required></label>
      <label>Излиза на<input type="date" name="date" value="${esc(sg.date || "")}"></label>
    </div>
    <div class="grid2">
      <label>Рекламен профил<select name="account">${base.accounts.map((a) => `<option value="${esc(a.id)}"${a.id === acc0 ? " selected" : ""}>${esc(a.name)} (${esc(a.currency)})</option>`).join("")}</select></label>
      <label>Facebook страница<select name="page" disabled><option>Зареждам…</option></select></label>
    </div>
    <div class="grid2">
      <label>Пиксел<select name="pixel" disabled><option>Зареждам…</option></select></label>
      <label>Кампания<select name="campaign" disabled><option>Зареждам…</option></select></label>
    </div>
    <label id="pxNameL">Име на новия пиксел<input type="text" name="pixelName" maxlength="80" value="${esc(`${sg.publisher || "Лаборатория"} ${i.country}`)}"></label>
    <div class="grid2">
      <label>Бюджет за целия тест (€)<input type="number" name="budget" min="10" max="500" step="1" value="${sg.budget ?? data.settings.testBudget}"></label>
      <label>Дни<input type="number" name="days" min="3" max="14" step="1" value="${sg.days ?? data.settings.testDays}"></label>
    </div>
    <div class="grid2">
      <label>Реклами (банери)<select name="n">${[3, 4, 5].map((n) => `<option${n === 4 ? " selected" : ""}>${n}</option>`).join("")}</select></label>
      <label>Формат на банерите<select name="format"><option value="4:5">4:5 – фийд</option><option value="1:1">1:1 – квадрат</option><option value="9:16">9:16 – stories/reels</option></select></label>
    </div>
    <label>Бележка към Claude (по желание)<textarea name="note" rows="2" placeholder="напр. акцент върху бързите рецепти; без месо"></textarea></label>
    <p class="muted small" style="margin:0">Цената на заявка за „да“: до <b>${eur(i.calc.goodCpa)}</b> (максимум ${eur(i.calc.maxCpa)}) при цена ${eur(i.calc.price)} – смята се пак с цената от тук. Отнема 3–8 минути.</p>`;
  $("dlg").querySelector(".mf").innerHTML = `<button class="btn" type="button" data-close>Отказ</button><button class="btn primary" type="button" id="go" disabled>🚀 Създай</button>`;
  $("dlg").querySelector("[data-close]").onclick = () => dlg.close();
  let ch = null;
  const fill = async () => {
    const acc = val(f, "account");
    for (const n of ["page", "pixel", "campaign"]) {
      f.elements[n].disabled = true;
      f.elements[n].innerHTML = "<option>Зареждам…</option>";
    }
    $("go").disabled = true;
    try {
      ch = await api(`/api/lab/meta?account=${encodeURIComponent(acc)}`);
    } catch (e) {
      $("ferr").textContent = e.message;
      return;
    }
    const lastA = base.last?.[i.country]?.account === acc ? base.last[i.country] : base.last?._?.account === acc ? base.last._ : {};
    f.elements.page.innerHTML = ch.pages.length
      ? ch.pages.map((p) => `<option value="${esc(p.id)}"${p.id === lastA.page ? " selected" : ""}>${esc(p.name)}</option>`).join("")
      : `<option value="">Няма страници за този профил</option>`;
    f.elements.pixel.innerHTML =
      `<option value="new">＋ Нов пиксел</option>` +
      ch.pixels.map((p) => `<option value="${esc(p.id)}"${p.id === lastA.pixel ? " selected" : ""}>${esc(p.name)}${p.last ? "" : " (без събития)"}</option>`).join("");
    f.elements.campaign.innerHTML =
      `<option value="new">＋ Нова кампания (Продажби)</option>` +
      ch.campaigns
        .map((c) => `<option value="${esc(c.id)}"${c.cbo ? " disabled" : ""}>${esc(c.name)}${c.cbo ? " – бюджет на кампанията, не става" : ` (${c.status === "ACTIVE" ? "върви" : "на пауза"})`}</option>`)
        .join("");
    for (const n of ["page", "pixel", "campaign"]) f.elements[n].disabled = false;
    $("pxNameL").hidden = val(f, "pixel") !== "new";
    $("go").disabled = !ch.pages.length;
  };
  f.elements.account.onchange = fill;
  f.elements.pixel.onchange = () => ($("pxNameL").hidden = val(f, "pixel") !== "new");
  await fill();
  $("go").onclick = (e) =>
    busy(
      e.currentTarget,
      async () => {
        const sel = (n) => f.elements[n].selectedOptions[0]?.textContent || "";
        const b = {
          price: Number(val(f, "price")),
          date: val(f, "date"),
          account: val(f, "account"),
          page: val(f, "page"),
          pageName: sel("page"),
          pixel: val(f, "pixel"),
          pixelName: val(f, "pixel") === "new" ? val(f, "pixelName") : sel("pixel"),
          campaign: val(f, "campaign"),
          budget: Number(val(f, "budget")),
          days: Number(val(f, "days")),
          n: Number(val(f, "n")),
          format: val(f, "format"),
          note: val(f, "note"),
        };
        if (!(b.price > 0)) throw new Error("Напиши цена.");
        if (!b.page) throw new Error("Избери Facebook страница.");
        const r = await api(`/api/lab/ideas/${i.id}/create`, { method: "POST", body: b });
        data.tests = data.tests || {};
        data.tests[i.id] = r.test;
        dlg.close();
        openIdea(i.id);
        load().catch(() => {});
      },
      "Пращам…",
    );
}

function openSettings() {
  const s = data.settings;
  const rows = Object.entries(data.countries)
    .map(([cc, c]) => {
      const f = data.facts[cc];
      const shipPh = f?.ship ?? data.fallback.ship[cc];
      const colPh = f?.collect != null ? Math.round(f.collect * 100) : Math.round(data.fallback.collect * 100);
      return `<tr><th>${esc(c.name)}</th>
        <td><input type="text" name="p_${cc}" maxlength="80" value="${esc(s.publishers[cc] || "")}" placeholder="име на издателството"></td>
        <td><input type="text" name="d_${cc}" maxlength="100" value="${esc(s.domains?.[cc] || "")}" placeholder="домейн.bg"></td>
        <td><input type="number" name="s_${cc}" min="0" max="50" step="0.1" value="${s.shipping[cc] ?? ""}" placeholder="${String(shipPh).replace(".", ",")}"></td>
        <td><input type="number" name="k_${cc}" min="30" max="100" step="1" value="${s.collect[cc] != null ? Math.round(s.collect[cc] * 100) : ""}" placeholder="${colPh}"></td></tr>`;
    })
    .join("");
  const f = open(
    "Настройки на Лабораторията",
    `<div class="grid2">
        <label>Бюджет на тест (€)<input type="number" name="testBudget" min="10" max="500" value="${s.testBudget}"></label>
        <label>Таван за тестове на месец (€)<input type="number" name="monthCap" min="0" max="5000" value="${s.monthCap}"></label>
      </div>
      <div class="grid2">
        <label>За тест от оценка нагоре<input type="number" name="minScore" min="30" max="95" value="${s.minScore}"></label>
        <label>Дни на тест<input type="number" name="testDays" min="3" max="14" value="${s.testDays}"></label>
      </div>
      <div class="scroll"><table class="tbl lab-sets"><thead><tr><th></th><th>Издателство</th><th>Домейн за страниците</th><th>Доставка € на пратка</th><th>Взети пратки %</th></tr></thead><tbody>${rows}</tbody></table></div>
      <p class="muted small" style="margin:0">Празно поле = от нашите поръчки за последните 120 дни (в сиво), а без тях – приблизително. Върната пратка се смята с двойна доставка.</p>
      <p class="muted small" style="margin:0">Домейнът: тестовите страници са на него (домейн/p/…), когато е насочен към OrderDesk (Netlify → домейн на проекта mitko-poruchki). Докато не е – на адреса на OrderDesk.</p>`,
    `<button class="btn" type="button" data-close>Отказ</button><button class="btn primary" type="button" id="saveSet">Запази</button>`,
    true,
  );
  $("saveSet").onclick = (e) =>
    busy(e.currentTarget, async () => {
      const cc = Object.keys(data.countries);
      await api("/api/lab/settings", {
        method: "POST",
        body: {
          testBudget: Number(val(f, "testBudget")),
          monthCap: Number(val(f, "monthCap")),
          minScore: Number(val(f, "minScore")),
          testDays: Number(val(f, "testDays")),
          publishers: Object.fromEntries(cc.map((c) => [c, val(f, `p_${c}`)])),
          domains: Object.fromEntries(cc.map((c) => [c, val(f, `d_${c}`)])),
          shipping: Object.fromEntries(cc.map((c) => [c, val(f, `s_${c}`)])),
          collect: Object.fromEntries(cc.map((c) => [c, val(f, `k_${c}`)])),
        },
      });
      dlg.close();
      await load();
    });
}

// ---------- events ----------

$("tabs").onclick = (e) => {
  const b = e.target.closest("[data-t]");
  if (!b) return;
  tab = b.dataset.t;
  render();
};
$("countryF").onclick = (e) => {
  const b = e.target.closest("[data-c]");
  if (!b) return;
  country = b.dataset.c;
  render();
};
$("list").onclick = (e) => {
  const c = e.target.closest("[data-id]");
  if (c) openIdea(Number(c.dataset.id));
};
$("genBtn").onclick = () => (data.ai ? openGenerate() : alert("AI не е достъпен в момента."));
$("addIdea").onclick = openOwn;
$("setBtn").onclick = openSettings;

await load();
// From the Telegram message: /laboratoriya/?test=<id> opens the idea with that test.
{
  const want = Number(new URLSearchParams(location.search).get("test"));
  const hit = want && Object.entries(data.tests || {}).find(([, t]) => t.id === want);
  if (hit) openIdea(Number(hit[0]));
}
