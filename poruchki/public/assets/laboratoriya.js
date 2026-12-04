// Лаборатория: идеи за нови книги и продукти с оценка 0–100 и сметката колко може да струва поръчка от реклама.
// Стъпка 1 – идеите (свои или от Claude) и оценката им; тестът с лендинг и реклама идва в стъпка 2.
import { api, esc, eur, num, shell } from "./app.js";

const $ = (id) => document.getElementById(id);
const me = await shell("laboratoriya");
const isOwner = me.role === "admin";
let data = null;
let tab = "idea";
let country = "";
let pollTimer = 0;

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
  $("how").innerHTML = `Оценка от 0 до 100: от <b>${d.settings.minScore}</b> нагоре идеята е за тест. Тестът е лендинг и до <b>${eur(d.settings.testBudget)}</b> реклама – следващата стъпка на Лабораторията.`;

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
  </button>`;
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
      ? `${["idea", "archived"].includes(i.status) ? `<button class="btn danger mfleft" type="button" id="del">Изтрий</button>` : ""}
         ${i.status !== "archived" ? `<button class="btn" type="button" id="arch">Архивирай</button>` : ""}
         <button class="btn primary" type="button" id="save">Запази</button>`
      : `<button class="btn" type="button" data-close>Затвори</button>`,
    true,
  );
  if (!isOwner) return;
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

function openSettings() {
  const s = data.settings;
  const rows = Object.entries(data.countries)
    .map(([cc, c]) => {
      const f = data.facts[cc];
      const shipPh = f?.ship ?? data.fallback.ship[cc];
      const colPh = f?.collect != null ? Math.round(f.collect * 100) : Math.round(data.fallback.collect * 100);
      return `<tr><th>${esc(c.name)}</th>
        <td><input type="text" name="p_${cc}" maxlength="80" value="${esc(s.publishers[cc] || "")}" placeholder="име на издателството"></td>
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
      <label>За тест от оценка нагоре<input type="number" name="minScore" min="30" max="95" value="${s.minScore}"></label>
      <div class="scroll"><table class="tbl lab-sets"><thead><tr><th></th><th>Издателство</th><th>Доставка € на пратка</th><th>Взети пратки %</th></tr></thead><tbody>${rows}</tbody></table></div>
      <p class="muted small" style="margin:0">Празно поле = от нашите поръчки за последните 120 дни (в сиво), а без тях – приблизително. Върната пратка се смята с двойна доставка.</p>`,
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
          publishers: Object.fromEntries(cc.map((c) => [c, val(f, `p_${c}`)])),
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
