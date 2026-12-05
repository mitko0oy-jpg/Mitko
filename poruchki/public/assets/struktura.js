// Рекламен мениджър → таб „Структура“ (етап 3): подредбата на кампаниите според бюджета и цената на поръчка
// (седмичните поръчки W и лентата), проблемите с бутон за поправка, предложенията с готов план, съветникът „Какво е
// новото?“, плановете (проверка → направа в Meta на пауза → одобрение и пускане) и областите с много откази.
// Данните: /api/ads/structure, /api/ads/plans (lib/structure.mts, lib/plans.mts).
import { api, esc, num } from "./app.js";

const $ = (id) => document.getElementById(id);

let E; // from menidzhar.js: st, admin, toast, busy, dialog, money, acc
let sv = null;
let regions = null;
let polling = 0;

export async function viewStruktura(env) {
  E = env;
  const v = $("view");
  if (!sv || sv.account?.id !== E.st.acc) {
    v.innerHTML = `<div class="loading muted">Зареждам…</div>`;
    regions = null;
  }
  try {
    sv = await api(`/api/ads/structure?account=${encodeURIComponent(E.st.acc)}`);
  } catch (e) {
    v.innerHTML = `<div class="card err">${esc(e.message)}</div>`;
    return;
  }
  render();
}

const BAND = { small: ["малък", "canceled"], mid: ["среден", "shipped"], large: ["голям", "delivered"] };
const SEV = { bad: "✗", warn: "⚠", info: "ℹ", ok: "✓" };
const PLAN_ST = { draft: ["чернова", "canceled"], building: ["прави се…", "shipped"], ready: ["готов – чака одобрение", "at_office"], live: ["пуснат", "delivered"], failed: ["грешка", "returned"] };
const COUNTRIES = ["BG", "SK", "SI", "HU", "CZ", "PL", "RO", "GR", "HR", "AT", "DE"];
const f1 = (n) => (n == null ? "–" : String(Math.round(n * 10) / 10).replace(".", ","));

function render() {
  if (E.st.tab !== "struktura") return;
  $("view").innerHTML = `${headCard()}${plansCard()}${suggestCard()}${campaignsCard()}${adviceCard()}${regionsCard()}`;
  bind();
  // A plan being made in Meta: ask again until it is done.
  const building = (sv.plans || []).find((p) => p.status === "building");
  if (building && !polling) polling = setTimeout(() => ((polling = 0), build(building.id)), 2500);
}

/** The numbers: the budget a day, the price per order, W and what fits that band. */
function headCard() {
  const b = BAND[sv.band];
  return `<section class="card stack">
    <div class="row spread"><h2>Структура</h2>${b ? `<span class="pill ${b[1]}">${b[0]} бюджет</span>` : ""}</div>
    <p class="small" style="margin:0">Колко поръчки седмично могат да дадат кампаниите при този бюджет – от това зависи колко кампании и ад сета имат смисъл. Meta се учи добре при около 50 поръчки седмично на ад сет.</p>
    <div class="am-sig-evs">
      <div class="am-sig-ev"><span><b>${E.money(sv.budget)}</b> на ден<div class="muted small">дневният бюджет на активните кампании</div></span></div>
      <div class="am-sig-ev"><span><b>${E.money(sv.cpaUsed)}</b> на поръчка<div class="muted small">${sv.cpaFrom === "real" ? `реалната цена за 14 дни (${f1(sv.conv)} поръчки)` : "целта от „Цели и правила“ (още малко поръчки)"}${sv.profitOn ? " · по печалбата" : ""}</div></span></div>
      <div class="am-sig-ev"><span><b>≈ ${f1(sv.w)}</b> поръчки седмично<div class="muted small">бюджет × 7 ÷ цена на поръчка</div></span></div>
    </div>
    ${sv.bandText ? `<div class="note small"><b>Какво подхожда (${esc(sv.bandText.name)}):</b> ${esc(sv.bandText.text)}</div>` : ""}
    ${issuesHtml(sv.issues)}
  </section>`;
}

function issuesHtml(list, campaign) {
  if (!list?.length) return "";
  return `<ul class="st-issues">${list
    .map(
      (i) =>
        `<li class="st-${i.sev}"><span>${SEV[i.sev] || "•"}</span><span>${esc(i.text)}${
          E.admin && i.k === "returners" && i.adset && i.audience ? ` <button class="btn sm" type="button" data-ex="${esc(i.adset)}" data-aud="${esc(i.audience)}">🚫 Изключи ги</button>` : ""
        }${E.admin && i.k === "asc" && campaign ? suggestBtn(sv.suggestions.findIndex((s) => s.k === "asc_replace" && s.spec?.replaces === campaign)) : ""}</span></li>`,
    )
    .join("")}</ul>`;
}

const suggestBtn = (idx) => (idx >= 0 ? ` <button class="btn sm" type="button" data-sug="${idx}">Направи план</button>` : "");

/** What to do, each with a plan made for it (paused in Meta until approved). */
function suggestCard() {
  if (!sv.suggestions.length) return "";
  return `<section class="card stack"><h2>Предложения</h2>
    ${sv.suggestions
      .map(
        (s, i) => `<div class="st-sug"><div><b>${esc(s.title)}</b><div class="small muted">${esc(s.text)}</div></div>${E.admin && s.spec ? `<button class="btn primary sm" type="button" data-sug="${i}">Направи план</button>` : ""}</div>`,
      )
      .join("")}
    <p class="muted small" style="margin:0">„Направи план“ само подготвя и проверява – в Meta нищо не се прави, докато не натиснеш „Направи в Meta (на пауза)“, и нищо не тръгва, докато не го пуснеш.</p>
  </section>`;
}

/** Each campaign: its budget, W, band, countries, problems and ad sets. */
function campaignsCard() {
  if (!sv.campaigns.length) return `<section class="card muted">В този профил няма активни кампании.</section>`;
  const rows = sv.campaigns
    .map((c) => {
      const b = BAND[c.band];
      const sets = c.adsets
        .map(
          (x) => `<tr class="${x.on ? "" : "muted"}"><td>${esc(x.name)}${x.on ? "" : " <span class=\"small\">(спрян)</span>"}</td>
            <td class="r">${x.budget != null ? E.money(x.budget) : x.cap != null ? `таван ${E.money(x.cap)}` : "–"}</td>
            <td class="small">${x.geo.join(", ") || "–"}${x.age ? ` · ${x.age[0] || 18}–${x.age[1] || 65}` : ""}${x.adv ? " · Advantage+" : ""}${x.aud ? ` · ${x.aud} избрани аудитории` : ""}${x.xaud.length ? ` · без ${x.xaud.length}` : ""}</td>
            <td class="small">${x.confirmed ? "Потвърдена поръчка" : x.event === "PURCHASE" ? "Покупка" : esc(x.goal || "–")}${x.learning === "FAIL" ? ` · <span class="err">огр. обучение</span>` : x.learning === "LEARNING" ? " · учи се" : ""}</td>
            <td class="r">${num(x.activeAds)}</td><td class="r">${f1(x.conv)}</td><td class="r">${x.cpa != null ? E.money(x.cpa) : "–"}</td></tr>`,
        )
        .join("");
      return `<div class="st-camp">
        <div class="row spread wrap"><div><b>${esc(c.name)}</b>${c.on ? "" : ` <span class="pill canceled">спряна</span>`}${c.asc ? ` <span class="pill returned">стара ASC</span>` : ""}
          <div class="muted small">${c.cbo ? "бюджет на кампанията (CBO)" : "бюджет на ад сетовете (ABO)"} · ${c.budget != null ? `${E.money(c.budget)}/ден` : c.lifetime != null ? `${E.money(c.lifetime)} за периода` : "–"} · ${c.geo.join(", ") || "–"} · за 14 дни ${E.money(c.spend)}, ${f1(c.conv)} поръчки${c.profit != null ? `, печалба ${E.money(c.profit)}` : ""}</div></div>
          ${c.w != null ? `<div class="r"><b>≈ ${f1(c.w)}</b> поръчки/седм.${b ? ` <span class="pill ${b[1]}">${b[0]}</span>` : ""}<div class="muted small">при ${E.money(c.cpaUsed)} на поръчка${c.cpaFrom === "goal" ? " (целта)" : ""}</div></div>` : ""}
        </div>
        ${issuesHtml(c.issues, c.id) || (c.on ? `<div class="small ok">✓ Няма проблеми в подредбата.</div>` : "")}
        <details${c.issues.length ? " open" : ""}><summary class="small">Ад сетове (${c.adsets.length})</summary>
          <div class="scroll"><table class="tbl small"><thead><tr><th>Ад сет</th><th class="r">Бюджет</th><th>Аудитория</th><th>Цел</th><th class="r">Реклами</th><th class="r">Поръчки</th><th class="r">Цена</th></tr></thead><tbody>${sets}</tbody></table></div>
        </details>
      </div>`;
    })
    .join("");
  return `<section class="card stack"><h2>Кампаниите сега</h2>${rows}</section>`;
}

/** „Какво е новото?“ – where a new thing goes, by the report's rules. */
function adviceCard() {
  const opts = [
    ["idea", "Нова идея (реклама) за продукт, който вече се продава", "Нова реклама в работещия ад сет – веднъж седмично, по няколко наведнъж. Не прави нов ад сет за всяка идея: делиш бюджета и Meta учи по-бавно.", [["avtopilot", "Автопилот – идеи и банери"], ["nova", "Нова реклама"]]],
    ["offer", "Нова оферта или нов лендинг за същия продукт", "Нов ад сет в същата кампания (бюджетът на кампанията сам решава колко да получи). При малък бюджет – по-добре нова реклама с новия линк в работещия ад сет.", "adset"],
    ["new", "Нова държава, нов продукт или нова цел (напр. „Потвърдена поръчка“)", "Нова кампания – друга държава и друг продукт имат друга цена на поръчка и Meta трябва да ги учи отделно.", "campaign"],
    ["tired", "Уморена реклама (честотата расте, цената на поръчка се вдига)", "Смени я с нова в същия ад сет – бутонът „Смени“ в таб „Реклами“ (или автоматичният режим го прави сам).", [["reklami", "Реклами"]]],
    ["asc", "Стара Advantage+ shopping кампания", "Нова обикновена кампания за продажби с широка аудитория на нейно място – старите спират с новата версия на Meta API.", "campaign"],
  ];
  return `<section class="card stack"><h2>Какво е новото?</h2>
    <p class="small muted" style="margin:0">Избери какво искаш да пуснеш – ще видиш къде му е мястото.</p>
    <div class="st-adv">${opts
      .map(
        ([k, t, why, go]) => `<details class="st-advi"><summary><b>${esc(t)}</b></summary><p class="small" style="margin:6px 0">${esc(why)}</p>${
          Array.isArray(go)
            ? go.map(([tab, label]) => `<a class="btn sm" href="#${tab}">${esc(label)}</a>`).join(" ")
            : E.admin
              ? `<button class="btn sm primary" type="button" data-new="${go}">${go === "campaign" ? "＋ Нова кампания" : "＋ Нов ад сет"}</button>`
              : ""
        }</details>`,
      )
      .join("")}</div>
  </section>`;
}

/** The plans: their check, what is made in Meta, and the buttons. */
function plansCard() {
  const list = sv.plans || [];
  const head = `<div class="row spread wrap"><h2>Планове</h2>${E.admin ? `<span class="row" style="gap:6px"><button class="btn sm" type="button" data-new="campaign">＋ Нова кампания</button><button class="btn sm" type="button" data-new="adset">＋ Нов ад сет</button></span>` : ""}</div>`;
  if (!list.length) return `<section class="card stack">${head}<div class="muted small">Още няма планове. Всяка нова кампания или ад сет минава оттук: проверка → направа в Meta на пауза → твоето одобрение → пускане.</div></section>`;
  return `<section class="card stack">${head}${list.map(planHtml).join("")}</section>`;
}

function planHtml(p) {
  const st = PLAN_ST[p.status] || [p.status, ""];
  const c = p.checks;
  const s = p.spec || {};
  const what = [
    s.country,
    s.kind === "campaign" ? (s.level === "abo" ? "ABO" : `CBO ${E.money(s.budget)}/ден`) : "",
    s.event === "confirmed" ? "цел: Потвърдена поръчка" : "цел: Покупка",
    s.ads?.length ? `${s.ads.length} реклами` : "",
  ]
    .filter(Boolean)
    .join(" · ");
  const btn = (verb, label, cls = "") => `<button class="btn sm ${cls}" type="button" data-plan="${p.id}" data-verb="${verb}">${label}</button>`;
  const btns = !E.admin
    ? ""
    : p.status === "draft"
      ? `${p.kind !== "convert" ? btn("edit", "Промени") : ""}${btn("check", "Провери пак")}${btn("build", "Направи в Meta (на пауза)", c?.ok ? "primary" : "")}${btn("delete", "Изтрий")}`
      : p.status === "failed"
        ? `${btn("build", "Опитай пак", "primary")}${btn("delete", "Изтрий (и направеното в Meta)")}`
        : p.status === "ready"
          ? `${btn("launch", "✓ Одобри и пусни", "primary")}${btn("delete", "Изтрий (и направеното в Meta)")}`
          : "";
  return `<div class="st-plan">
    <div class="row spread wrap"><div><b>П${p.id}. ${esc(p.title)}</b> <span class="pill ${st[1]}">${st[0]}</span><div class="muted small">${esc(what)}${p.meta.adsets.length ? ` · в Meta: ${p.meta.campaignNew ? "кампания, " : ""}${p.meta.adsets.length} ад сет${p.meta.adsets.length === 1 ? "" : "а"}, ${p.meta.ads} реклами` : ""}</div></div></div>
    ${p.step && p.status === "building" ? `<div class="small">${esc(p.step)}</div>` : ""}
    ${p.error ? `<div class="note err small">${esc(p.error)}</div>` : ""}
    ${c && p.status === "draft" ? `<ul class="st-issues">${c.list.map((x) => `<li class="st-${x.sev}"><span>${SEV[x.sev]}</span><span>${esc(x.text)}</span></li>`).join("")}</ul>` : ""}
    ${p.status === "ready" ? `<div class="small">Всичко е направено в Meta <b>на пауза</b>. Можеш да го разгледаш в Ads Manager. „Одобри и пусни“ включва ад сетовете${p.meta.campaignNew ? " и кампанията" : ""}${s.kind === "convert" ? " и спира стария ад сет" : s.replaces ? " и спира старата кампания" : ""} – записва се в Дневника и може да се върне.</div>` : ""}
    ${btns ? `<div class="row wrap" style="gap:6px">${btns}</div>` : ""}
  </div>`;
}

/** The oblasts with many refused parcels and how to bid less there (value rules, by hand in Ads Manager). */
function regionsCard() {
  const r = regions;
  return `<section class="card stack"><div class="row spread"><h2>Области с много откази</h2>${r ? "" : `<button class="btn sm" type="button" id="stReg">Покажи</button>`}</div>
    <p class="small muted" style="margin:0">Взетите и върнатите пратки в България за 180 дни по области. Там, където връщат много повече от средното, Meta може да наддава по-малко – „правило за стойност“.</p>
    ${
      !r
        ? ""
        : r.note
          ? `<div class="muted small">${esc(r.note)}</div>`
          : `<div class="small">Средно за България: <b>${f1(r.rate)}%</b> върнати от ${num(r.total)} пратки.</div>
            ${
              r.flagged.length
                ? `<div class="note warnnote small"><b>Намали наддаването:</b> ${r.flagged.map((x) => `${esc(x.name)} (${f1(x.rate)}% върнати от ${num(x.n)}) → ${x.adjust}%`).join("; ")}.</div>
                  <details open><summary class="small"><b>Как се прави в Meta (2 минути, веднъж)</b></summary><ol class="small">
                    <li>Ads Manager → менюто вляво „Настройки на рекламите“ (Advertising settings) → <b>Правила за стойност</b> (Value rules) → „Създай набор правила“.</li>
                    <li>Критерий: <b>Местоположение</b> → добави областите отгоре (${r.flagged.map((x) => esc(x.name)).join(", ")}).</li>
                    <li>„Намали стойността с“ – процентът отгоре (−20 % или −30 %). Име: „Откази (OrderDesk)“.</li>
                    <li>Приложи набора към кампаниите за продажби в България. Не работи с цел ROAS и с таван на офертата.</li>
                    <li>След 3–4 седмици провери тук пак – ако отказите там паднат, правилото може да се махне.</li>
                  </ol></details>`
                : `<div class="small ok">✓ Няма област с много повече откази от средното.</div>`
            }
            <details><summary class="small">Всички области (${r.regions.length})</summary><div class="scroll"><table class="tbl small"><thead><tr><th>Област</th><th class="r">Пратки</th><th class="r">Върнати</th><th class="r">%</th></tr></thead><tbody>${r.regions
              .map((x) => `<tr class="${x.flag ? "err" : ""}"><td>${esc(x.name)}</td><td class="r">${num(x.n)}</td><td class="r">${num(x.returned)}</td><td class="r">${f1(x.rate)}%</td></tr>`)
              .join("")}</tbody></table></div></details>`
    }
  </section>`;
}

// ---------- the buttons ----------

async function build(id) {
  try {
    await api(`/api/ads/plans/${id}/build`, { method: "POST", body: {} });
  } catch (e) {
    E.toast(e.message, true);
  }
  return viewStruktura(E);
}

function bind() {
  document.querySelectorAll("#stReg").forEach(
    (b) =>
      (b.onclick = () =>
        E.busy(b, async () => {
          regions = await api("/api/ads/structure/regions");
          render();
        })),
  );
  if (!E.admin) return;
  document.querySelectorAll("[data-ex]").forEach(
    (b) =>
      (b.onclick = () =>
        E.busy(b, async () => {
          await api("/api/ads/structure/exclude", { method: "POST", body: { account: E.st.acc, adset: b.dataset.ex, audience: b.dataset.aud } });
          E.toast("Изключени – ще го видиш в Дневника (може да се върне).");
          await viewStruktura(E);
        })),
  );
  document.querySelectorAll("[data-sug]").forEach(
    (b) =>
      (b.onclick = () =>
        E.busy(b, async () => {
          const s = sv.suggestions[Number(b.dataset.sug)];
          const p = await api("/api/ads/plans", { method: "POST", body: { account: E.st.acc, spec: s.spec } });
          E.toast(p.checks?.ok ? "Планът е готов и проверен – виж „Планове“ горе." : "Планът е записан, но проверката намери нещо – виж „Планове“.", !p.checks?.ok);
          await viewStruktura(E);
          if (p.kind !== "convert" && !p.checks?.ok) planForm(p);
        })),
  );
  document.querySelectorAll("[data-new]").forEach((b) => (b.onclick = () => planForm(null, b.dataset.new)));
  document.querySelectorAll("[data-plan]").forEach((b) => {
    const id = Number(b.dataset.plan);
    const p = sv.plans.find((x) => x.id === id);
    const verb = b.dataset.verb;
    b.onclick = () => {
      if (verb === "edit") return planForm(p);
      if (verb === "launch") return confirmLaunch(p);
      if (verb === "delete" && !confirm(p.meta.adsets.length ? "Да изтрия плана и направеното в Meta (на пауза е, нищо не е харчено)?" : "Да изтрия плана?")) return;
      return E.busy(b, async () => {
        if (verb === "build") return build(id);
        await api(`/api/ads/plans/${id}/${verb}`, { method: "POST", body: {} });
        if (verb === "delete") E.toast("Изтрито.");
        await viewStruktura(E);
      });
    };
  });
}

function confirmLaunch(p) {
  const b = p.checks?.budget || {};
  const after = Math.round(((b.now || 0) + (b.add || 0) - (b.minus || 0)) * 100) / 100;
  const d = E.dialog(`<form method="dialog" class="mh"><h2>Одобри и пусни</h2><button class="iconbtn" value="close" aria-label="Затвори">✕</button></form>
    <div class="mb stack">
      <p style="margin:0"><b>${esc(p.title)}</b></p>
      <p class="small" style="margin:0">Дневен бюджет на профила: ${E.money(b.now)} → <b>${E.money(after)}</b>${b.add ? ` (+${E.money(b.add)}${b.minus ? `, −${E.money(b.minus)} от спрения` : ""})` : ""}.</p>
      <p class="small muted" style="margin:0">Meta ще прегледа рекламите (обикновено до час). Новото учи 3–7 дни – не го пипай през това време.</p>
    </div>
    <div class="mf"><button class="btn" type="button" id="lNo">Откажи</button><button class="btn primary" type="button" id="lGo">✓ Пусни</button></div>`);
  d.querySelector("#lNo").onclick = () => d.close();
  d.querySelector("#lGo").onclick = (e) =>
    E.busy(e.currentTarget, async () => {
      await api(`/api/ads/plans/${p.id}/launch`, { method: "POST", body: {} });
      d.close();
      E.toast("Пуснато – в Дневника е, може да се върне.");
      await viewStruktura(E);
    });
}

// ---------- the form: a new campaign / ad set ----------

let choices = null;
async function planForm(p, kind) {
  kind = p?.kind || kind || "campaign";
  if (!choices || choices.acc !== E.st.acc) {
    try {
      choices = { ...(await api(`/api/ads/structure/choices?account=${encodeURIComponent(E.st.acc)}`)), acc: E.st.acc };
    } catch (e) {
      E.toast(e.message, true);
      return;
    }
  }
  const s = p?.spec || {};
  const x = s.adsets?.[0] || {};
  const top = sv.campaigns.find((c) => c.on && !c.asc);
  const shops = E.st.ov.shops || [];
  const opt = (v, label, sel) => `<option value="${esc(v)}"${sel ? " selected" : ""}>${esc(label)}</option>`;
  const auds = sv.audiences || [];
  const retId = auds.find((a) => a.kind === "returned")?.id;
  const excl = p ? x.exclude || [] : retId ? [retId] : [];
  const incl = x.include || [];
  const pickAds = new Set((s.ads || []).map((a) => `${a.from}:${a.id}`));
  const conv = sv.conversions || [];
  const d = E.dialog(`<form method="dialog" class="mh"><h2>${p ? "Промени плана" : kind === "campaign" ? "Нова кампания" : "Нов ад сет"}</h2><button class="iconbtn" value="close" aria-label="Затвори">✕</button></form>
    <div class="mb stack">
      <p class="small muted" style="margin:0">Нищо не се прави в Meta, докато не провериш плана и не натиснеш „Направи в Meta (на пауза)“.</p>
      ${
        kind === "adset"
          ? `<label class="am-f">Кампания<select id="fCamp">${choices.campaigns.filter((c) => !c.asc).map((c) => opt(c.id, `${c.name}${c.cbo ? " (CBO)" : " (ABO)"}${c.on ? "" : " – спряна"}`, c.id === (s.campaignId || top?.id))).join("")}</select></label>`
          : ""
      }
      <label class="am-f">${kind === "campaign" ? "Име на кампанията" : "Име на ад сета"}<input type="text" id="fName" maxlength="200" value="${esc(kind === "campaign" ? s.name || "" : x.name || s.name || "")}" placeholder="${kind === "campaign" ? "напр. BG · Гел · Продажби" : "напр. BG · нова оферта"}"></label>
      <div class="row wrap" style="gap:10px">
        <label class="am-f">Държава<select id="fCountry">${COUNTRIES.map((c) => opt(c, c, c === (s.country || top?.geo?.[0] || "BG"))).join("")}</select></label>
        <label class="am-f">Магазин<select id="fShop"><option value="">–</option>${shops.map((sh) => opt(sh.id, sh.label, sh.id === (s.shop || top?.shop))).join("")}</select></label>
      </div>
      <label class="am-f">Линк към лендинга<input type="text" inputmode="url" id="fLink" maxlength="500" value="${esc(s.link || "")}" placeholder="https://…"></label>
      <div class="row wrap" style="gap:10px">
        <label class="am-f">Facebook страница<select id="fPage">${choices.pages.map((pg) => opt(pg.id, pg.name, pg.id === s.pageId)).join("") || `<option value="">няма</option>`}</select></label>
        <label class="am-f">Пиксел<select id="fPixel">${choices.pixels.map((px) => opt(px.id, px.name, px.id === (s.pixelId || top?.pixel))).join("") || `<option value="">няма</option>`}</select></label>
      </div>
      <label class="am-f">Цел<select id="fEvent">${opt("purchase", "Покупка (пикселът на сайта)", s.event !== "confirmed")}${conv.map((c) => opt(`confirmed:${c.id}:${c.pixel}`, `Потвърдена поръчка (OrderDesk) – ${c.sent7} за 7 дни`, s.event === "confirmed" && s.ccId === c.id)).join("")}</select></label>
      ${
        kind === "campaign"
          ? `<div class="row wrap" style="gap:10px">
              <label class="am-f">Бюджет<select id="fLevel">${opt("cbo", "на кампанията (CBO)", s.level !== "abo")}${opt("abo", "на ад сета (ABO)", s.level === "abo")}</select></label>
              <label class="am-f">€ на ден<input type="text" id="fBudget" inputmode="decimal" value="${esc(String(s.budget || (s.level === "abo" ? x.budget : "") || (p ? "" : sv.goals?.minBudget || "")))}" style="width:90px"></label>
            </div>`
          : `<div class="row wrap" style="gap:10px">
              <label class="am-f" title="В кампания с бюджет на кампанията (CBO) – колко най-много може да вземе този ад сет на ден">Таван € на ден (CBO)<input type="text" id="fCap" inputmode="decimal" value="${esc(String(x.cap || ""))}" style="width:90px"></label>
              <label class="am-f" title="В кампания без бюджет на кампанията (ABO)">Бюджет € на ден (ABO)<input type="text" id="fBudget" inputmode="decimal" value="${esc(String(x.budget || ""))}" style="width:90px"></label>
            </div>`
      }
      <details${x.role === "existing" || incl.length ? " open" : ""}><summary class="small"><b>Аудитория</b> – ${x.role === "existing" ? "стари клиенти" : "широка (Advantage+): само държава и възраст"}</summary>
        <div class="stack" style="margin-top:8px">
          <div class="row wrap" style="gap:10px">
            <label class="am-f">Вид<select id="fRole">${opt("main", "широка – нови клиенти", (x.role || "main") === "main")}${opt("test", "тест", x.role === "test")}${opt("existing", "стари клиенти (с таван)", x.role === "existing")}</select></label>
            <label class="am-f">Възраст от<input type="text" id="fAgeMin" inputmode="numeric" value="${esc(String(x.ageMin || 18))}" style="width:60px"></label>
            <label class="am-f">до<input type="text" id="fAgeMax" inputmode="numeric" value="${esc(String(x.ageMax || 65))}" style="width:60px"></label>
          </div>
          <p class="muted small" style="margin:0">С Advantage+ възрастта „до“ е само подсказка (Meta иска 65), а „от“ може да е твърда до 25 г. – напр. 25 за родители.</p>
          ${
            auds.length
              ? `<div class="small"><b>Само тези хора</b> (за стари клиенти):${auds.map((a) => `<label class="row small"><input type="checkbox" data-inc="${esc(a.id)}"${incl.includes(a.id) ? " checked" : ""}> ${esc(a.name)}</label>`).join("")}</div>
                 <div class="small"><b>Без тези хора</b>:${auds.map((a) => `<label class="row small"><input type="checkbox" data-exc="${esc(a.id)}"${excl.includes(a.id) ? " checked" : ""}> ${esc(a.name)}</label>`).join("")}</div>`
              : `<p class="muted small" style="margin:0">Аудиториите „Взели пратка“ и „Върнали пратка“ се правят в таб „Сигнал“.</p>`
          }
        </div>
      </details>
      <div class="small"><b>Реклами</b> (препоръка: 3–6 различни идеи) – съществуващи (същият банер и текст) или готови идеи от Автопилота (с линка отгоре):</div>
      <div class="st-pick">${[
        ...choices.ideas.map((i) => ({ k: `idea:${i.id}`, img: i.image, t: i.angle || i.headline, sub: i.status === "launched" ? "идея (пусната)" : "идея" })),
        ...choices.ads.map((a) => ({ k: `ad:${a.id}`, img: a.thumb, t: a.name, sub: `${a.on ? "▶ " : ""}${a.campaign}` })),
      ]
        .map(
          (a) => `<label class="st-pi"><input type="checkbox" data-ad="${esc(a.k)}"${pickAds.has(a.k) ? " checked" : ""}>${a.img ? `<img src="${esc(a.img)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : `<span class="st-noimg"></span>`}<span class="small"><b>${esc(a.t)}</b><br><span class="muted">${esc(a.sub)}</span></span></label>`,
        )
        .join("")}</div>
    </div>
    <div class="mf"><button class="btn" type="button" id="fNo">Откажи</button><button class="btn primary" type="button" id="fGo">${p ? "Запази и провери" : "Провери плана"}</button></div>`);
  const page = () => choices.pages.find((pg) => pg.id === d.querySelector("#fPage").value);
  d.querySelector("#fNo").onclick = () => d.close();
  d.querySelector("#fGo").onclick = (e) =>
    E.busy(e.currentTarget, async () => {
      const v = (id) => d.querySelector(id)?.value?.trim() || "";
      const n = (id) => Number(v(id).replace(",", ".")) || null;
      const ev = v("#fEvent");
      const [, ccId, ccPixel] = ev.startsWith("confirmed:") ? ev.split(":") : [];
      const checked = (attr) => [...d.querySelectorAll(`[data-${attr}]`)].filter((i) => i.checked).map((i) => i.dataset[attr]);
      const level = v("#fLevel") || "cbo";
      const role = v("#fRole") || "main";
      const ab = kind === "campaign" ? (level === "abo" ? n("#fBudget") : null) : n("#fBudget");
      const spec = {
        kind,
        name: v("#fName"),
        campaignId: v("#fCamp"),
        country: v("#fCountry"),
        shop: v("#fShop"),
        link: v("#fLink"),
        pageId: v("#fPage"),
        pageName: page()?.name || "",
        pixelId: ccPixel || v("#fPixel"),
        event: ccId ? "confirmed" : "purchase",
        ccId: ccId || "",
        level,
        budget: kind === "campaign" ? n("#fBudget") || 0 : 0,
        adsets: [
          {
            role,
            name: kind === "adset" ? v("#fName") : x.name || "",
            budget: ab,
            cap: kind === "adset" ? n("#fCap") : x.cap || null,
            ageMin: n("#fAgeMin") || 18,
            ageMax: n("#fAgeMax") || 65,
            advantage: role !== "existing",
            include: checked("inc"),
            exclude: checked("exc"),
          },
        ],
        ads: checked("ad").map((k) => ({ from: k.split(":")[0], id: k.split(":")[1] })),
        replaces: s.replaces || "",
      };
      const r = p
        ? await api(`/api/ads/plans/${p.id}/edit`, { method: "POST", body: { spec } })
        : await api("/api/ads/plans", { method: "POST", body: { account: E.st.acc, spec } });
      d.close();
      E.toast(r.checks?.ok ? "Проверено – може да се направи в Meta (на пауза)." : "Проверката намери нещо – виж червените редове в плана.", !r.checks?.ok);
      await viewStruktura(E);
    });
}
