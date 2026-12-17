import {orderTracePanel,bindOrderTrace} from "./order-trace.js";
import {marketBudgetPanel,bindMarketBudgets} from "./market-budgets.js";
import {calendarPanel,bindCalendar} from "./strategy-calendar.js";
import {strategyPanel} from "./strategy-panel.js";
import {auditPanel,auditSummary,bindAudit,reviewSummary} from "./ad-diagnostics.js";
import {api,esc,num,ago} from "./app.js";
import {editRule} from "./business-memory.js";

export const roles={
  open:["Привличаща","Довела е първото посещение. Продажбата е приключила през друга реклама или канал."],
  warm:["Затопляща","Участвала е между първото посещение и поръчката."],
  close:["Затваряща","Последната разпозната реклама преди поръчката."],
  full:["Универсална","Среща се в началото и при покупката, включително в рамките на едно посещение."],
  unknown:["Без роля","Още няма достатъчно свързани посещения за тази реклама."]
};
export const rolePill=(r)=>`<span class="pd-pill" data-role="${roles[r?.role]?r.role:"unknown"}">${roles[r?.role]?.[0]||roles.unknown[0]}</span>`;
const glyphs={
  calendar:"M4 5h16v16H4z M8 3v4 M16 3v4 M4 10h16 M8 14h2 M14 14h2 M8 17h2",
  strategy:"M12 2a10 10 0 1 1 0 20 10 10 0 0 1 0-20 M16 8l-3 5-5 3 3-5z",
  flow:"M3 5h4v4H3z M17 15h4v4h-4z M7 7h7a5 5 0 0 1 5 5v3 M15 12l4 3 3-3",
  home:"M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z",
  ideas:"M8 16c0-3-3-3-3-8a7 7 0 1 1 14 0c0 5-3 5-3 8z M9 20h6 M11 23h2",
  book:"M12 6Q6 2 2 5v15q5-3 10 0 5-3 10 0V5q-5-3-10 1v14",
  market:"M15 15l6 6 M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0",
  gear:"M3 6h4m4 0h10M3 18h10m4 0h4M7 4h4v4H7zM13 16h4v4h-4z",
  manual:"M5 4h5v16H5z M14 4h5v16h-5z",
  semi:"M8 5H4v16h16V5h-4 M8 3h8v4H8z M8 14l3 3 5-6",
  auto:"M14 2 4 14h7l-1 8 10-12h-7z",
  shield:"M12 2 3 6v5q1 7 9 11 8-4 9-11V6z M8 12l3 3 5-6",
  arrow:"M4 12h16m-6-6 6 6-6 6",
  chart:"M4 20v-6m5 6V7m6 13V4m5 16v-9",
  package:"M3 7l9-5 9 5v10l-9 5-9-5z M3 7l9 5 9-5 M12 12v10 M8 4l9 5",
  order:"M5 6h14l2 15H3z M8 9V5a4 4 0 0 1 8 0v4",
  coin:"M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0 M15 8a4.5 4.5 0 1 0 0 8 M7 11h6m-6 3h5",
};
const icon=k=>`<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${glyphs[k]}"/></svg>`;
const modes={
  manual:["Ръчен","Виждаш препоръките. Ти избираш кога и какво да се изпълни."],
  semi:["С одобрение","Системата подготвя предложения. Промените по рекламите и бюджетите изискват одобрение."],
  auto:["Автономен","Системата изпълнява разрешените действия по график и в рамките на лимитите."]
};
const tabs={home:"Обзор",audit:"Диагностика",strategy:"Стратегия",calendar:"Календар",budgets:"Бюджети",flow:"Роли на рекламите",ideas:"План и идеи",book:"AI памет",market:"Конкуренти",gear:"Настройки"};
const money=v=>v==null?"—":Number(v).toLocaleString("bg-BG",{minimumFractionDigits:2,maximumFractionDigits:2})+" €";
const modeButtons=(ov,admin)=>Object.entries(modes).map(([m,[name]])=>`<button type="button" aria-pressed="${ov.mode===m}" data-control="${m}" ${admin?"":"disabled"}>${icon(m)}${name}</button>`).join("");
const heading=(label,small="")=>`<div class="pd-heading"><h2>${label}</h2><span>${small}</span></div>`;
const jump=(key,label)=>`<button type="button" class="pd-link" data-panel="${key}">${label}${icon("arrow")}</button>`;

export function controlDialog(ov,E,choice,refresh){
  if(!E.admin||!modes[choice])return;
  const account=E.st.acc,g=ov.controls.goals||E.acc().goals;
  const creator=ov.controls.create;
  const available=ov.kie.connected&&ov.settings.perDay>0;
  const options=[
    [g.allowPause,"Спиране на слаби реклами"], [g.allowLaunch,"Пускане от опашката"],[g.allowReplace&&g.allowLaunch,"Смяна на банери"],
    [g.allowBudgetUp,"Вдигане с до "+g.scaleStep+"%"],[g.allowBudgetDown,"Намаляване с "+g.cutStep+"%"]
  ];
  const d=E.dialog(`<form method="dialog" class="mh"><h2>${modes[choice][0]} · ${esc(E.acc().name)}</h2><button class="iconbtn" aria-label="Затвори">×</button></form>
    <div class="mb stack pd-confirm"><p>${modes[choice][1]}</p>
    ${choice!=="manual"?`<div class="pd-limits"><div>Дневен таван<b>${money(g.dailyCap)}</b></div><div>Проверка<b>През ${num(g.checkEveryHours)} ч</b></div><div>София<b>${g.hoursFrom} – ${g.hoursTo} ч</b></div></div>
    ${choice==="auto"?`<div class="pd-rights">${options.map(([on,title])=>`<div><span>${title}</span> <b>${on?"Разрешено":"Изключено"}</b></div>`).join("")}</div>
    <p>Промените могат да изразходват реален бюджет. При неясно проследяване автоматичното спиране и замяна остават блокирани.</p>`:""}
    <label class="pd-option"><input id="pdCreator" type="checkbox" ${creator?"checked":""} ${available?"":"disabled"}> <b>Автоматично създаване на банери</b></label>
    <div class="small">${available?`До ${num(ov.settings.perDay)} на ден за този профил. AI услугите се таксуват отделно. ${choice==="semi"?"Публикуването чака одобрение.":"Проверените банери могат да влязат в опашката."}`:"Провери връзката с генератора и дневния лимит. Управлението на съществуващите реклами е отделно."}</div>
    <p class="small muted">Тестовете на страниците имат отделен ключ в „Лендинги“. Ако са включени, следват избрания режим.</p>`:
    `<p>Спират автоматичните решения за този профил. Текущите реклами остават активни. Започнатите задачи и тестове могат да завършат.</p>`}
    ${choice!=="semi"&&ov.controls.pending.length?`<p>Чакащите предложения ще бъдат затворени.</p>`:""}
    <div role="alert" class="err small" id="pdErr"></div></div>
    <div class="mf"><button type="button" class="btn" id="pdCancel">Отказ</button><button type="button" class="btn primary" id="pdSave">${choice==="auto"?"Включи автономно управление":"Запази режима"}</button></div>`);
  d.querySelector("#pdCancel").onclick=()=>d.close();
  d.querySelector("#pdSave").onclick=async e=>{
    const button=e.currentTarget;button.disabled=true;
    try{
      if(E.st.acc!==account)throw new Error("Профилът се смени. Отвори настройките отново.");
      await api("/api/ads/auto/control",{method:"POST",body:{account,previous:ov.mode,mode:choice,confirmed:choice==="auto",wasCreating:creator,create:!!d.querySelector("#pdCreator")?.checked}});
      d.close();E.toast("Режимът е запазен за този профил.");await refresh();
    }catch(error){d.querySelector("#pdErr").textContent=error.message;button.disabled=false;}
  };
}

function decisions(ov,E){
  const c=ov.controls;
  if(!c.ready)return `<section class="card err">Отчетът не се зареди. Обнови данните преди решение.</section>`;
  const semi=ov.mode==="semi",rows=semi?c.pending:c.actions;
  const go=semi?"Чакат одобрение":ov.mode==="auto"?"Препоръки за следващата проверка":"Предложени действия";
  return `<section class="card pd-decisions">${heading(go,`${num(rows.length)} общо · ${num(c.goals.lookbackDays)} дни`)}
    ${rows.slice(0,4).map(x=>{
      const from=x.before?.eur??x.from,to=x.after?.eur??x.to;
      const title=({pause:"Спиране",budget:"Бюджет",launch_draft:"Пускане",swap:"Смяна",need_creatives:"Нови банери"})[x.kind]||"Проверка";
      const effect=x.kind==="budget"?money(from)+" → "+money(to)+" на ден":x.kind==="pause"?"Рекламата спира да се показва.":x.kind==="swap"?"Новата реклама заменя сегашната.":x.kind==="launch_draft"?"Пуска се готова реклама в групата.":"Подготви различен вариант.";
      return `<article><div><span class="pd-kicker">${title}</span><b>${esc(x.object_name||x.name)}</b><div class="pd-detail">${esc(x.reason)}</div><strong>${effect}</strong></div>
      ${semi&&E.admin?`<div class="row"><button type="button" class="btn sm" data-decline="${esc(x.id)}">Откажи</button><button type="button" class="btn sm primary" data-approve="${esc(x.id)}">Одобри</button></div>`:""}</article>`;
    }).join("")||`<p class="pd-detail">${semi?"Няма чакащи предложения.":"В момента няма предложения за промяна."} ${c.partial?"Преди промяна на бюджета провери данните в „Диагностика“.":""}</p>`}
    ${reviewSummary(ov)}
    <div class="row spread pd-bottom">${semi&&E.admin&&!c.stale?'<button class="btn sm" id="pdPropose" type="button">Провери и предложи</button>':`<span class="pd-detail">${ov.mode==="auto"?"Изпълнението зависи от лимитите и актуалността на данните.":"Изпълнението е ръчно от таблото."}</span>`}<a class="pd-link" href="#tablo">Към таблото ${icon("arrow")}</a></div>
  </section>`;
}

function overview(ov,E){
  const a=ov.results?.all,ads=ov.knowledge?.entryAds||[];
  const active=ads.filter(x=>x.on),review=active.filter(x=>x.entry?.review&&!x.entry.hold).length;
  const guarded=active.filter(x=>x.entry?.hold).length;
  const metrics=[["chart","Разход",money(a?.spend),"за профила"],["coin","Покупки в Meta",a?num(a.meta):"—",a?.meta?money(a.spend/a.meta)+" за покупка":"по данни на Meta"],["order","Свързани поръчки",a?num(a.orders):"—","по точен номер"],["package","Взети пратки",a?num(a.delivered):"—",a?num(a.returned)+" върнати · само свързани":""]];
  const todo=ov.ideas.filter(i=>i.status==="review"||i.status==="ready").length;
  return `<div class="pd-heading"><h2>Резултати</h2><span>Последни 30 дни</span></div>
  <div class="pd-metrics">${metrics.map(([ic,label,v,sub])=>`<div><div>${icon(ic)}${label}</div><b>${v}</b><span>${sub}</span></div>`).join("")}</div>
  ${a&&(a.meta>a.orders||review)?'<div class="pd-attribution">Meta и магазинът отчитат покупките по различен начин. Взетите и върнатите пратки тук са само от поръчките с точен номер на реклама.</div>':""}
  ${auditSummary(ov)}
  <div class="pd-grid">${decisions(ov,E)}<div class="pd-aside">
    <section class="card">${heading("Проследяване",icon("flow"))}
    <p class="pd-detail">${active.length?`Номерът е получен от сайта за <b>${num(active.filter(x=>x.entry?.visits).length)} от ${num(active.length)}</b> активни реклами през последните 24 часа.`:"Няма данни за активни реклами."}</p>
    <div class="pd-tracks"><span>Защитени по роля или правило</span><b>${num(guarded)}</b><span>За ръчна проверка</span><b>${num(review)}</b></div>
    ${review?'<p class="pd-caution">При непотвърден номер спирането и смяната изискват преглед.</p>':""}
    ${jump("flow","Виж ролите и пътя")}</section>
    <section class="card">${heading("Рекламни материали",icon("ideas"))}<p class="pd-detail">${num(todo)} за преглед или пускане · ${num(ov.today.made)} от ${num(ov.today.perDay)} банера днес</p>${jump("ideas","План и идеи")}</section>
  </div></div>`;
}

export function deskHeader(ov,E){
  const g=ov.controls.goals||E.acc().goals;
  return `<section class="pd-control">
    <div class="pd-top"><div><div class="pd-eyebrow">Управление на профила</div><h2>${esc(E.acc().name)}</h2></div>
    <div class="pd-options" aria-label="Режим на управление" role="group">${modeButtons(ov,E.admin)}</div></div>
    <p>${!E.acc().managed?"Профилът не е включен за периодично управление. ": ""}${modes[ov.mode][1]}</p>
    <div class="pd-meta"><span>Дневен таван <b>${money(g.dailyCap)}</b></span><span>Цел за поръчка <b>${money(g.targetCpa)}</b></span>
    <span>AI банери <b>${ov.controls.create&&ov.mode!=="manual"&&E.acc().managed&&ov.kie.connected&&ov.settings.perDay?"по график":"ръчно"}</b></span>
    ${ov.mode!=="manual"?`<span>През ${num(g.checkEveryHours)} ч · ${g.hoursFrom}–${g.hoursTo} ч</span>`:""}<a href="#celi">Цели и лимити</a></div>
  </section>
  <div class="pd-nav" role="group" aria-label="Автопилот">${Object.entries(tabs).filter(([key])=>key!=="gear"||E.admin).map(([key,title])=>`<button type="button" data-panel="${key}">${icon(key==="audit"?"chart":key==="budgets"?"coin":key)}${title}${key==="home"&&ov.mode==="semi"&&ov.controls.pending.length?`<b>${num(ov.controls.pending.length)}</b>`:""}</button>`).join("")}</div>
  <div class="stack" id="pd-home">${overview(ov,E)}</div>
  <div id="pd-audit" data-pane="audit" class="stack" hidden>${orderTracePanel()}${auditPanel(ov)}</div>
  <div id="pd-strategy" data-pane="strategy" class="stack" hidden>${strategyPanel(ov)}</div>
  <div id="pd-calendar" data-pane="calendar" class="stack" hidden>${calendarPanel(ov)}</div>
  <div id="pd-budgets" data-pane="budgets" class="stack" hidden>${marketBudgetPanel()}</div>`;
}


export function roleView(ov){
  const ads=ov.knowledge?.entryAds;
  if(!ads)return '<div class="card err">Не успях да заредя пътя на клиентите. Обнови отчета.</div>';
  const items=ads.filter(a=>a.on||a.entry?.paths||a.entry?.manual);
  const known=items.filter(a=>a.entry?.role&&a.entry.role!=="unknown");
  const active=items.filter(a=>a.on);
  return `<section class="card pd-journey">
    ${heading("Роли на рекламите","Поръчки за 30 дни")}
    <div class="pd-roles">${Object.entries(roles).slice(0,4).map(([k,[name]])=>`<button type="button" data-focusrole="${k}"><span class="pd-dot" data-role="${k}"></span>${name}<b>${num(known.filter(a=>a.entry.role===k).length)}</b></button>`).join("")}</div>
    <div class="pd-line"><span>${num(known.length)} реклами с наблюдавана роля · включително спрени с поръчки</span><span>За ${num(active.filter(a=>a.entry?.tag).length)} от ${num(active.length)} активни Meta показва параметър за номер на реклама</span></div>
    <details class="pd-faq"><summary>Как се определят ролите и кога пазим реклама</summary>
      ${Object.entries(roles).map(([key,[name,what]])=>`<p><b>${name}</b> · ${what}</p>`).join("")}
      <p>Показваме най-честата позиция. При участие в началото и края отчитаме универсална роля, ако по-рядката позиция е поне една трета от по-честата и междинната не е водеща. Три случая в съответната роля са праг за „повтаря се“, без гаранция за причинност или печалба.</p>
      <p>Следим до осем посещения в един браузър и сайт за 30 дни. Всяка поръчка се брои веднъж за съответната реклама. Първа, междинна и последна позиция могат да са по една и съща поръчка, затова не ги събирай.</p>
      <p>При подпомогната поръчка, неясен финал, междинно участие, ръчна защита или ненадежден номер не спираме и не сменяме рекламата автоматично. Бюджетните ограничения остават в сила. При гъвкави формати проследяването е на ниво реклама.</p>
    </details>
    <div class="pd-filters">
      <input id="pdSearch" aria-label="Търси реклама или група" type="search" placeholder="Търси по име, група или номер">
      <select id="pdRole" aria-label="Роля на рекламата"><option value="">Всички роли</option>${Object.entries(roles).map(([k,[name]])=>`<option value="${k}">${name}</option>`).join("")}</select>
      <select id="pdWhich" aria-label="Статус на рекламата"><option value="">Всички</option><option value="on">Активни</option><option value="held">Защитени</option><option value="review">За проверка</option><option value="seen">Номер от сайта</option></select>
    </div>
    <div class="pd-row pd-labels"><span>Реклама и група</span><span>Роля</span><span>Първа</span><span>Междинна</span><span>Последна</span><span>Взети</span><span></span></div>
    <div id="pdList"></div>
    <div class="row spread pd-bottom"><span role="status" id="pdCount" class="pd-detail"></span><button type="button" class="btn sm" id="pdMore">Покажи още</button></div>
  </section>
  <section class="card"><details class="pd-faq"><summary>Проследяване за нова реклама в Meta</summary>
    <p>OrderDesk добавя номер при създаване на нови реклами. Ако създаваш реклама в Meta и полето „URL parameters“ е празно, можеш да поставиш тази стойност.</p>
    <div class="pd-tags"><code id="pdTags">utm_source=facebook&amp;utm_medium=paid&amp;utm_id={{ad.id}}</code><button class="btn sm" type="button" id="pdCopy">Копирай</button></div>
    <p>Ако вече ползваш utm_id за кампанията, добави <code>&amp;od_ad={{ad.id}}</code> към параметрите. Провери в реда на рекламата дали номерът е пристигнал от сайта. Липсата на посещения за 24 часа сама по себе си не доказва повреда.</p>
  </details></section>`;
}

function bindRoles(ov,E){
  const el=id=>document.getElementById(id);
  if(!el("pdList"))return;
  const search=el("pdSearch"),role=el("pdRole"),which=el("pdWhich");
  let limit=10;
  function paint(){
    const k=ov.knowledge;
    const items=k.entryAds.map(a=>{
      const lock=k.book.entries.find(x=>x.kind==="entry"&&x.text===a.id&&(!x.until||x.until>=k.today));
      const r=a.entry||{};
      return {...a,r,lock,held:!!(lock||r.assists||r.middle||r.unclear)};
    }).filter(a=>(a.on||a.r.paths||a.lock)&&(!role.value||role.value===(a.r.role||"unknown"))&&
      (!which.value||({on:a.on,held:a.held,review:a.on&&a.r.review&&!a.held,seen:a.r.visits>0})[which.value])&&
      [a.name,a.id,a.group].join(" ").toLowerCase().includes(search.value.trim().toLowerCase()))
      .sort((a,b)=>Number(b.held)-Number(a.held)||(b.r.paths||0)-(a.r.paths||0)||(b.r.visits||0)-(a.r.visits||0)||Number(b.on)-Number(a.on));
    const visible=items.slice(0,limit);
    const count=(label,n)=>`<span class="pd-count" data-label="${label}">${num(n||0)}</span>`;
    el("pdList").innerHTML=visible.map((a,i)=>{
      const r=a.r;
      const note=a.held?a.lock?"Ръчна защита":"Защитена":r.review?"За проверка":r.visits?"Получен номер":r.tag?"Настроен номер":"Без данни";
      const image=/^https:\/\//.test(a.thumb)?`<img src="${esc(a.thumb)}" referrerpolicy="no-referrer" alt="" loading="lazy">`:"";
      return `<details class="pd-ad"><summary class="pd-row">
        <span class="pd-name"><span class="pd-img">${icon("chart")}${image}</span><span><b>${esc(a.name)}</b><small>${esc(a.group||"Без група")} · ${a.on?"Активна":"Неактивна"}</small></span></span>
        <span class="pd-role">${rolePill(r)}<small>${note}${r.role&&r.role!=="unknown"?(r.repeated?" · повтаря се":" · ранен сигнал"):""}</small></span>
        ${count("Първа",r.first)}${count("Междинна",r.middle)}${count("Последна",r.closed)}${count("Взети",r.taken)}
        <span class="pd-chevron">${icon("arrow")}</span></summary>
        <div class="pd-expanded"><b>${esc(a.name)}</b> · ${esc(a.id)} · ${a.video?"Видео":esc(a.kind||"Банер")}
          <p>${roles[r.role||"unknown"][1]} ${r.hold||a.held||r.review?"Автоматичното спиране и замяна са блокирани.":""}</p>
          <div class="pd-detail">${num(r.paths||0)} различни поръчки · ${num(r.single||0)} в едно посещение · ${num(r.assists||0)} с друг финал · ${num(r.unclear||0)} с неясен финал · ${num(r.refused||0)} върнати</div>
          ${(r.closers||[]).map(pair=>`<div>След тази реклама → <b>${esc(pair.name)}</b> · ${num(pair.orders)} поръчки</div>`).join("")}
          <div class="pd-detail">${r.tag?"Настроено поле "+esc(r.tag):"Липсва разпознат параметър в Meta"} · ${num(r.visits||0)} посещения с номер от сайта за 24 ч</div>
          ${E.admin?`<button type="button" class="btn sm" data-protect="${i}">${icon("shield")}${a.lock?"Промени защитата":"Защити ръчно"}</button>`:""}
        </div></details>`;
    }).join("")||'<p class="pd-detail">Няма реклами по тези условия. Избери друга роля или изчисти търсенето.</p>';
    el("pdCount").textContent=visible.length+" от "+items.length+" реклами";
    el("pdMore").hidden=visible.length>=items.length;
    for(const b of document.querySelectorAll("[data-focusrole]"))b.setAttribute("aria-pressed",String(role.value===b.dataset.focusrole));
    for(const b of el("pdList").querySelectorAll("[data-protect]"))b.onclick=()=>{
      const a=visible[Number(b.dataset.protect)];
      editRule(ov,E,a.lock||null,null,a.id);
    };
  }
  el("pdList").addEventListener("error",e=>{if(e.target.tagName==="IMG")e.target.remove()},true);
  for(const field of [search,role,which])field.oninput=()=>{limit=10;paint()};
  for(const b of document.querySelectorAll("[data-focusrole]"))b.onclick=()=>{role.value=role.value===b.dataset.focusrole?"":b.dataset.focusrole;limit=10;paint()};
  el("pdMore").onclick=()=>{limit+=10;paint()};
  el("pdCopy").onclick=async()=>{try{await navigator.clipboard.writeText(el("pdTags").textContent);E.toast("Параметрите са копирани.")}catch{E.toast("Маркирай кода и го копирай.",true)}};
  paint();
}

export function bindDesk(ov,E,reload){
  const root=document.getElementById("view");
  const account=E.st.acc;
  const loadBudgets=bindMarketBudgets(root,E);
  const loadTrace=bindOrderTrace(root,E);
  const show=key=>{
    if(!tabs[key]||!document.getElementById("pd-"+key))key="home";
    E.st.pilotPanel=key;
    if(key==="budgets")loadBudgets();
    if(key==="audit")loadTrace();
    for(const p of root.querySelectorAll("[data-pane]"))p.hidden=p.dataset.pane!==key;
    document.getElementById("pd-home").hidden=key!=="home";
    for(const b of root.querySelectorAll(".pd-nav button"))b.setAttribute("aria-pressed",String(b.dataset.panel===key));
  };
  for(const b of root.querySelectorAll("[data-panel]"))b.onclick=()=>{
    if(E.openPanel)return E.openPanel(b.dataset.panel);
    show(b.dataset.panel);
    if(!b.closest(".pd-nav"))root.querySelector(".pd-nav").scrollIntoView({block:"start"});
  };
  for(const b of root.querySelectorAll("[data-control]"))b.onclick=()=>controlDialog(ov,E,b.dataset.control,E.refreshControl);
  for(const b of root.querySelectorAll("[data-approve],[data-decline],#pdPropose"))b.onclick=()=>E.busy(b,async()=>{
    if(E.st.acc!==account)return;
    const id=b.dataset.approve||b.dataset.decline;
    try{
      const data=await api(id?"/api/ads/proposals/"+id+"/"+(b.dataset.approve?"approve":"reject"):"/api/ads/run",{method:"POST",body:{account,expectedMode:"semi"}});
      E.toast(id?b.dataset.approve?"Предложението е изпълнено.":"Предложението е отказано.":"Нови предложения · "+num(data.proposed));
    }finally{
      if(E.st.acc===account&&E.st.tab==="avtopilot"){E.st.rep=null;await reload()}
    }
  });
  bindCalendar(ov,root);bindAudit(ov);bindRoles(ov,E);show(E.st.pilotPanel||"home");
  const focus=E.st.auditFocus;
  if(E.st.pilotPanel==="audit" && focus?.account===account){
    E.st.auditFocus=null;
    const search=root.querySelector("#auditSearch");
    if(search && ov.diagnostics?.items.some(a=>a.id===focus.id)){
      root.querySelector("#auditFilter").value="";
      search.value=focus.id;
      search.oninput();
      const rows=root.querySelectorAll("#auditRows details");
      if(rows.length===1)rows[0].open=true;
      root.querySelector("#auditAds").scrollIntoView({block:"start"});
    }
  }
}
