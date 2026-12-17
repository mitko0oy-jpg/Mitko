import {api, esc, num} from "./app.js";
import {viewIdeaReview} from "./focus-ideas.js";
import {openDecision} from "./focus-decision.js";

// Keep old links working, including users who bookmarked the autopilot.
const tabs = {tablo:"Табло", reklami:"Реклами", analizi:"Анализи", nastroiki:"Настройки"};
const pages = {
  ...tabs, pregled:"Идеи за преглед", otchet:"Пълен отчет", pechalba:"Печалба", lendingi:"Страници и A/B тестове",
  nova:"Нова реклама", celi:"Цели и правила", signal:"Сигнал от сайта",
  dnevnik:"Дневник", analiz:"AI анализ", vruzka:"Връзка с Meta",
};
const panels = {
  home:"Разширен изглед", audit:"Проследяване на поръчките", strategy:"Стратегия",
  calendar:"Календар", budgets:"Бюджети", flow:"Роли на рекламите",
  ideas:"План и идеи", book:"Какво научихме", market:"Конкуренти", gear:"Настройки на AI",
};
const title = path => path.startsWith("avtopilot/") ? panels[path.split("/")[1]] : pages[path];
const modeNames = {manual:"Ръчен", semi:"С одобрение", auto:"Автономен"};
export function parseRoute(hash, admin) {
  const path = hash.replace(/^#/, "");
  const [key, pane, extra] = path.split("/");
  if (key === "avtopilot" && Object.hasOwn(panels, pane) && extra === undefined && (admin || pane !== "gear"))
    return {tab:key, pilotPanel:pane};
  return {tab:Object.hasOwn(pages, path) ? path : "tablo", pilotPanel:"home"};
}
export function navMarkup({tab, pilotPanel}) {
  const path = tab === "avtopilot" ? "avtopilot/" + pilotPanel : tab;
  const parent = tab === "pregled" ? "tablo" : Object.hasOwn(tabs, tab) ? tab :
    ["celi","vruzka","avtopilot/gear"].includes(path) ? "nastroiki" :
    ["nova","avtopilot/ideas"].includes(path) ? "reklami" : "analizi";
  const nav = Object.entries(tabs).map(([k,t]) =>
    `<a href="#${k}"${k === parent ? ' aria-current="page"' : ""}>${t}</a>`).join("");
  const trail = path === parent ? "" : `<a href="#${parent}">‹ ${tabs[parent]}</a><strong>${title(path)}</strong>`;
  return {nav, trail};
}

const icons = {
  plus:"M12 5v14M5 12h14", budget:"M4 20v-6m8 6V5m8 15V9",
  idea:"M9 21h6m-6-4c0-4-4-4-4-9a7 7 0 0 1 14 0c0 5-4 5-4 9Z",
  history:"M3 11a9 9 0 1 1 2 7M3 5v6h6m3-4v5l3 2",
  arrow:"m9 6 6 6-6 6", check:"m5 12 4 4L19 6", warning:"M12 6v7m0 4h.01M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0",
  report:"M3 18h18M4 14l5-5 4 3 7-8", pause:"M8 5v14m8-14v14",
  change:"M4 8h16l-4-4m4 12H4l4 4", play:"M6 4v16l13-8Z",
};
const icon = k => `<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><path d="${icons[k]}"/></svg>`;
const clock = value => value && Number.isFinite(Date.parse(value))
  ? new Intl.DateTimeFormat("bg-BG",{timeZone:"Europe/Sofia",day:"2-digit",month:"2-digit",hour:"2-digit",minute:"2-digit"}).format(new Date(value)) : "няма данни";
const day = d => String(d).slice(5).split("-").reverse().join(".");
const span = d => day(d.from) + (d.from === d.to ? "" : " – " + day(d.to));
const more = (rows,n=3) => rows.slice(0,n).join("") + (rows.length > n ?
  `<details class="fd-more"><summary>Виж още ${num(rows.length - n)}</summary>${rows.slice(n).join("")}</details>` : "");
const shortcut = (key, path) => `<a href="#${path}">${icon(key)}${title(path)}</a>`;
const linkRow = (path, desc) => `<a href="#${path}"><span><strong>${title(path)}</strong><small>${desc}</small></span>${icon("arrow")}</a>`;
const group = (name, body) => `<section class="fd-directory"><h2>${name}</h2><div class="fd-sheet">${body}</div></section>`;
const issues = {
  tracking:"Провери връзката с поръчките", landing:"Провери страницата",
  returns:"Провери върнатите пратки", fatigue:"Подготви нова визия",
  conversion:"Провери формата за поръчка", traffic:"Провери посещенията", watch:"Проследи резултата",
};
function label(a,money) {
  if (a.kind === "budget") return `Дневен бюджет · ${money(a.before?.eur ?? a.from)} → ${money(a.after?.eur ?? a.to)}`;
  return {pause:"Спиране на реклама", swap:"Смяна на реклама", launch_draft:"Пускане на реклама"}[a.kind] || "Преглед на реклама";
}
function decision(a,i,d,E) {
  const canAct = E.admin && d.mode !== "auto" && (d.mode === "manual" || d.managed);
  const mark = {budget:"budget",pause:"pause",swap:"change",launch_draft:"play"}[a.kind] || "report";
  return `<article class="fd-line"><span class="fd-icon">${icon(mark)}</span>
    <div><h3>${esc(label(a,E.money))}</h3><div class="fd-name">${esc(a.object_name || a.name)}</div>
    <p>${esc(a.reason || "")}</p></div>
    ${canAct ? `<button type="button" class="btn primary" data-review="${i}">Преглед</button>` :
    `<a class="fd-link" href="#${d.mode === "auto" ? "dnevnik" : "otchet"}">${d.mode === "auto" ? "Дневник" : "Отчет"}</a>`}</article>`;
}
function warning(item,i) {
  return `<article class="fd-line"><span class="fd-icon caution">${icon("warning")}</span>
    <div><h3>${issues[item.code] || "Нужна е проверка"}${item.count > 1 ? " · " + num(item.count) + " реклами" : ""}</h3>
    <div class="fd-name">${item.count > 1 ? "Започни с " : ""}${esc(item.name)}</div><p>${esc(item.why)}</p></div>
    <button class="btn" type="button" data-issue="${i}">Какво да направя</button></article>`;
}
function ideaLink(d) {
  const create = d.actions.filter(a => a.kind === "need_creatives").length;
  const {review,ready} = d.ideas;
  if (!review && !ready && !create) return "";
  return `<article class="fd-line"><span class="fd-icon">${icon("idea")}</span><div><h3>${review ? "Нови идеи за преглед · "+num(review) : ready ? "Готови реклами · "+num(ready) : "Подготви нови реклами"}</h3>
    <p>${review && ready ? "Готови реклами · "+num(ready) : create ? "Липсват варианти за смяна на реклама." : "Виж вариантите за този профил."}</p></div>
    <a class="btn" href="#${review ? "pregled" : "avtopilot/ideas"}">Виж идеите</a></article>`;
}
const actionable = d => d.stale ? [] : (d.mode === "semi" ? d.proposals : d.actions).filter(a => a.kind !== "need_creatives");
function metrics(d,money) {
  const t = d.totals;
  const stat = (name,value) => `<div><dt>${name}</dt><dd>${esc(value)}</dd></div>`;
  return `<section class="fd-sheet fd-stats"><div class="fd-bar"><h2>Резултати <span>${esc(span(d))}</span></h2>
    <a class="fd-link" href="#otchet">Пълен отчет ${icon("arrow")}</a></div>
    <dl>${stat("Разход",money(t.spend))}${stat("Покупки в Meta",num(t.purchases))}
    ${stat("Цена за покупка",t.purchases > 0 ? money(t.spend / t.purchases) : "—")}
    ${stat("Поръчки с точен номер на реклама",t.exact == null ? "—" : num(t.exact))}</dl>
    ${d.partial ? '<p class="fd-note">Данните са непълни. <a href="#avtopilot/audit">Провери поръчките</a></p>' : ""}</section>`;
}
export function dashboard(d,E) {
  const list = actionable(d);
  const others = E.st.ov.accounts.filter(a => a.id !== d.account && a.managed);
  const links = others.flatMap(a => {
    const n = d.reviewByAccount?.[a.id];
    const pending = d.pendingByAccount[a.id] > 0;
    return [
      pending ? `<button type="button" data-profile="${esc(a.id)}">${esc(a.name)} · Предложения ${icon("arrow")}</button>` : "",
      n > 0 ? `<a href="?a=${encodeURIComponent(a.id)}#pregled">${esc(a.name)} · ${num(n)} ${n === 1 ? "идея" : "идеи"} ${icon("arrow")}</a>` : "",
    ].filter(Boolean);
  });
  const plan = !d.managed ? "Извън графика" : d.mode === "manual" ? "Решаваш ръчно" :
    d.review?.due ? "Предстои проверка" : "Следваща проверка от " + clock(d.review?.next);
  const check = !d.stale && E.admin && d.managed && d.mode === "semi";
  const stale = d.shopsPending ? `<article class="fd-line"><span class="fd-icon caution">${icon("warning")}</span><div><h3>Изчакваме данни от магазините</h3><p>Магазини без потвърдено обновяване · ${num(d.shopsPending)}. Предложенията ще се покажат след успешна синхронизация.</p></div><a class="btn" href="#avtopilot/audit">Виж източниците</a></article>` : `<article class="fd-line"><span class="fd-icon caution">${icon("warning")}</span>
    <div><h3>Нужни са актуални данни от Meta</h3><p>Предложенията изчакват успешно обновяване.${E.admin ? "" : " Свържи се с администратор."}</p></div>
    ${E.admin ? '<button class="btn primary" type="button" data-sync>Обнови от Meta</button>' : ""}</article>`;
  const empty = !d.managed ? "Профилът е извън графика" : d.mode === "auto" ? "Автономният режим е включен" : d.mode === "semi" ? "Няма промени за одобрение" : "Няма предложени промени";
  const hints = !d.managed ? (E.admin ? "Включи профила от настройките за периодични проверки." : "Администраторът може да включи периодични проверки.") :
    d.mode === "auto" ? "Промените се изпълняват автоматично. Виж ги в дневника." :
    d.blocked ? "Задържани от правилата · " + num(d.blocked) : d.mode === "semi" ? "Ще видиш следващите предложения тук." : "Анализът се обновява заедно с данните.";
  const row = `<article class="fd-line"><span class="fd-icon done">${icon("check")}</span>
    <div><h3>${empty}</h3><p>${hints}</p></div>
    ${!d.managed && E.admin ? '<a class="btn" href="#vruzka">Виж профилите</a>' : d.mode === "auto" ? '<a class="btn" href="#dnevnik">Виж дневника</a>' : d.held?.length ? '<button type="button" class="btn" data-held>Виж защо</button>' : d.blocked ? '<a class="btn" href="#otchet">Виж отчета</a>' : ""}</article>`;
  const heading = d.stale ? "Данни за профила" : d.mode === "auto" && d.managed ? (list.length ? "Възможни автоматични промени" : "Автоматично управление") : d.mode === "semi" && E.admin ? "За одобрение" : "Предложения";
  const attention = d.stale ? [] : d.issues.map(warning);
  const ideas = !d.stale && ideaLink(d);
  if (ideas) attention.unshift(ideas);
  return `<div class="fd-home">
    <section class="fd-sheet fd-main">
      <div class="fd-bar"><h2>${heading}${list.length ? ` <span class="fd-number">${num(list.length)}</span>` : ""}</h2>
      <a class="fd-mode" href="#nastroiki">${modeNames[d.mode]} ${icon("arrow")}</a></div>
      ${d.stale ? stale : list.length ? more(list.map((a,i)=>decision(a,i,d,E))) : row}
      <footer><span>${plan} · Meta ${clock(d.syncedAt)}</span>
      ${check ? '<button class="fd-link" type="button" data-check>Подготви предложения</button>' : ""}</footer>
    </section>
    ${links.length ? `<div class="fd-profiles"><span>За преглед в други профили</span>${links.join("")}</div>` : ""}
    ${attention.length ? `<section class="fd-sheet"><div class="fd-bar"><h2>За проверка</h2><a href="#avtopilot/strategy" class="fd-link">Всички реклами ${icon("arrow")}</a></div>${more(attention,2)}</section>` : ""}
    ${metrics(d,E.money)}
    <nav class="fd-shortcuts" aria-label="Бързи действия">${E.admin ? shortcut("plus","nova") : ""}${shortcut("budget","avtopilot/budgets")}${shortcut("idea","avtopilot/ideas")}${shortcut("history","dnevnik")}</nav>
  </div>`;
}

export function directory() {
  return `<div class="fd-home fd-grid">
    ${group("Резултати", linkRow("otchet","Разход, продажби и предложения по кампании") +
      linkRow("pechalba","Марж, доставки и цена на поръчка") + linkRow("avtopilot/budgets","Разпределение по пазари"))}
    ${group("Проверки",linkRow("avtopilot/audit","От клика до получената пратка") +
      linkRow("lendingi","Сравни две версии на страница") + linkRow("signal","Провери какво получава Meta"))}
    ${group("Планиране",linkRow("avtopilot/strategy","Кои реклами имат нужда от внимание") +
      linkRow("avtopilot/calendar","Следващи проверки и тестове") + linkRow("avtopilot/ideas","Подготвени визии и текстове") +
      linkRow("avtopilot/market","Пазар и рекламни подходи"))}
    ${group("История",linkRow("dnevnik","Какво е променено и от кого") + linkRow("avtopilot/book","Кои визии работят") +
      linkRow("avtopilot/flow","Как рекламите участват в продажбата") + linkRow("analiz","Запазени анализи и планове"))}
    <a class="fd-link" href="#avtopilot/home">Разширен изглед ${icon("arrow")}</a>
  </div>`;
}
function settings(E) {
  const a = E.acc();
  const descr = {
    manual:"Сам избираш и изпълняваш всяка промяна.",
    semi:"Предложенията чакат твоето решение на таблото.",
    auto:"Системата може да променя реклами и бюджети без потвърждение.",
  };
  return `<div class="fd-home fd-grid">${group("Управление на профила",
    Object.entries(descr).map(([m,desc]) =>
      `<button type="button" data-mode="${m}" aria-pressed="${a.mode === m}" ${E.admin ? "" : "disabled"}>
        <span><strong>${modeNames[m]}</strong><small>${desc}</small></span>${icon(a.mode === m ? "check" : "arrow")}</button>`).join(""))}
    ${group("Настройки",linkRow("celi","Цена за поръчка, лимити и график") +
      (E.admin ? linkRow("avtopilot/gear","Създаване на рекламни материали") + linkRow("vruzka","Профили, магазини и синхронизация") : ""))}
    </div>`;
}

export function heldMarkup(d) {
  const names = {budget:"Бюджет",pause:"Спиране",swap:"Смяна",launch_draft:"Нова реклама"};
  return `<form class="mh" method="dialog"><h2>Защо изчакваме</h2><button class="iconbtn" aria-label="Затвори">×</button></form>
    <div class="mb"><div class="muted small">${esc(span(d))} · ${d.held.length < d.blocked ? "Показани "+num(d.held.length)+" от "+num(d.blocked) : "Задържани промени · "+num(d.blocked)}</div>
      ${d.held.map(x=>`<div><div class="muted small">${names[x.kind] || "Промяна"}</div><b>${esc(x.name)}</b><div>${esc(x.reason)}</div></div>`).join("")}</div>
    <div class="mf"><a class="btn" href="#otchet">Пълен отчет</a><a class="btn" href="#avtopilot/audit">Провери поръчките</a></div>`;
}
function explain(E,item) {
  const d = E.dialog(`<form class="mh" method="dialog"><h2>${issues[item.code] || "Проверка"}</h2><button class="iconbtn" aria-label="Затвори">×</button></form>
    <div class="mb stack"><strong>${esc(item.name)}</strong><div>${esc(item.why)}</div>
      <div class="fd-effect">${esc(item.action)}</div></div>
    <div class="mf"><a class="btn" href="#avtopilot/strategy">Всички реклами</a>
      <a class="btn primary" data-target href="#avtopilot/audit">Виж рекламата</a></div>`);
  d.classList.add("focus-decision");
  for (const link of d.querySelectorAll("a")) link.onclick = () => {
    if (link.hasAttribute("data-target")) E.st.auditFocus = {account:E.st.acc,id:item.id};
    d.close();
  };
}

let revision = 0;
let timer;
export function cancelFocus() {
  revision++;
  clearTimeout(timer);
}
export function viewFocus(E) {
  const root = document.getElementById("view"), currentView = revision;
  if (E.st.tab === "pregled") return viewIdeaReview(root,E,()=>revision === currentView);
  if (E.st.tab === "analizi") { root.innerHTML = directory(); return; }
  if (E.st.tab === "nastroiki") {
    root.innerHTML = settings(E);
    if (E.admin) for (const b of root.querySelectorAll("[data-mode]")) b.onclick = () => E.setMode(b.dataset.mode);
    return;
  }
  const ticket = ++revision, account = E.st.acc;
  const current = () => revision === ticket && E.st.tab === "tablo" && E.st.acc === account;
  const refresh = async () => {
    E.st.rep = null;
    if (!current()) return;
    E.st.freshInbox = true;
    E.render();
  };
  const again = () => {
    if (!current()) return;
    if (document.hidden || document.querySelector("dialog[open],.fd-home details[open],.fd-home :focus-visible,.fd-home button:disabled")) {
      timer = setTimeout(again, 30000);
    } else load(false);
  };
  async function load(initial) {
    if (!current()) return;
    if (initial) root.innerHTML = '<div class="loading muted" role="status">Зареждам таблото…</div>';
    try {
      const url = "/api/manager-inbox?account=" + encodeURIComponent(account) + (E.st.freshInbox ? "&refresh=1" : "");
      const d = await api(url);
      if (!current() || (!initial && document.querySelector("dialog[open],.fd-home details[open],.fd-home :focus-visible,.fd-home button:disabled"))) return;
      if (account !== d.account || E.acc()?.mode !== d.mode || !!E.acc()?.managed !== d.managed) {
        throw new Error("Профилът или режимът е променен. Обнови таблото.");
      }
      E.st.freshInbox = false;
      E.st.inboxDays = d.days;
      root.innerHTML = dashboard(d,E);
      for (const b of root.querySelectorAll("[data-profile]")) b.onclick = () => E.selectAccount(b.dataset.profile);
      for (const b of root.querySelectorAll("[data-issue]")) b.onclick = () => explain(E,d.issues[b.dataset.issue]);
      const list = actionable(d);
      for (const b of root.querySelectorAll("[data-review]")) b.onclick = () => {
        if (!current() || !E.admin || d.mode === "auto" || d.stale) return;
        openDecision(E,{account,accountName:E.acc().name,mode:d.mode,from:d.from,to:d.to,days:d.days,action:list[b.dataset.review]},refresh);
      };
      const held = root.querySelector("[data-held]");
      if (held) held.onclick = () => {
        if (!current()) return;
        const modal = E.dialog(heldMarkup(d));
        modal.classList.add("focus-decision");
        for (const link of modal.querySelectorAll("a")) link.onclick = () => modal.close();
      };
      const sync = root.querySelector("[data-sync]");
      if (sync) sync.onclick = () => E.busy(sync,E.sync);
      const check = root.querySelector("[data-check]");
      if (check) check.onclick = () => {
        if (!current() || !E.admin || !d.managed || d.stale || d.mode !== "semi") return;
        const prompt = E.dialog(`<form method="dialog" class="mh"><h2>Проверка сега</h2><button class="iconbtn" aria-label="Затвори">×</button></form>
          <div class="mb stack"><b>${esc(E.acc().name)}</b><p>Ще обновим предложенията и ще изчислим следващата проверка от този момент. Ако известията са включени, екипът може да получи съобщение в Telegram.</p>
          <div>Промените в рекламите ще чакат твоето одобрение.</div></div>
          <form method="dialog" class="mf"><button class="btn">Отказ</button><button type="button" class="btn primary" data-prepare>Подготви предложения</button></form>`);
        const confirm = prompt.querySelector("[data-prepare]");
        confirm.onclick = () => {
          prompt.close();
          E.busy(check, prepare);
        };
      };
      async function prepare() {
        if (!current() || !E.admin || !d.managed || d.stale || d.mode !== "semi") return;
        try {
          const r = await api("/api/ads/run",{method:"POST",body:{account,expectedMode:"semi"}});
          if (r.skipped === "stale") return E.toast("Данните са остарели. Нужна е синхронизация.",true);
          if (current()) E.toast(r.proposed ? "Подготвени предложения · " + num(r.proposed) : "Проверката приключи. Няма нови предложения.");
        } finally { await refresh(); }
      }
    } catch (e) {
      if (!current()) return;
      root.innerHTML = `<section class="card stack"><strong>Таблото не се зареди</strong><span>${esc(e.message)}</span>
        <div class="row"><button class="btn primary" type="button" data-retry>Опитай отново</button><a href="#otchet">Пълен отчет</a></div></section>`;
      const retry = root.querySelector("[data-retry]");
      retry.onclick = () => E.busy(retry,E.refreshControl);
    } finally {
      if (current()) timer = setTimeout(again, 300000);
    }
  }
  return load(true);
}
