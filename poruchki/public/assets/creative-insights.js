import { esc, num, eur, pct, when } from "./app.js";

const money = x => x == null ? "–" : eur(x,true);
const metric = (name, value) => `<div><span class="muted small">${name}</span><b>${value}</b></div>`;
const labels = {
  proven: ["В целта с доставки","win"], promising: ["Ранен сигнал","learn"], watch: ["Изчакай доставките","learn"],
  costly: ["Над целевата цена","fatigue"], returns: ["Много връщания","kill"], unlinked: ["Без свързани поръчки",""],
};

function reviewCard(rows) {
  if (rows === undefined) return "";
  if (rows === null) return '<div class="note">Историята на решенията не се зареди.</div>';
  const side = x => x ? `<b>${money(x.margin)}</b> остатък<br>${money(x.spend)} разход · ${money(x.perTaken)} за взета<br>${num(x.taken)} взети · ${num(x.returned)} върнати · ${num(x.open)} чакащи<br>${esc(x.from)} – ${esc(x.to)}` : "–";
  return `<details class="am-note"><summary><b>Какво се промени след решенията</b> · ${num(rows.length)}</summary>
    <p class="small">До 30 изпълнени промени от последните 28 дни. Сравняваме равни периоди без деня на промяната. Разликата е в остатъка след реклама и не доказва причината за него.</p>
    ${rows.map(x => `<details class="am-note"><summary>${esc(x.day)} · ${x.automatic ? "Автопилот" : "Ръчно или одобрено"} · ${x.kind==="budget" ? "Бюджет "+money(x.old)+" → "+money(x.next) : "Смяна на реклама"} · ${esc(x.name)}</summary>
      <div class="scroll"><table class="tbl small"><thead><tr><th>Дни</th><th>Преди</th><th>След</th><th>Разлика</th></tr></thead><tbody>
      ${x.checks.map(c=>`<tr><td>${num(c.days)}</td><td>${side(c.before)}</td><td>${side(c.after)}</td><td>${c.reason ? esc(c.reason) : (c.delta>0?"+":"")+money(c.delta)}${c.due?" · "+esc(c.due):""}</td></tr>`).join("")}
      </tbody></table></div></details>`).join("") || '<p class="small">Няма изпълнени промени на бюджет или смени на реклами през периода.</p>'}
    <p class="small muted">Използваме поръчки с точен номер на реклама и текущите им статуси. След всеки период оставяме 12 дни за връщания. При други записани намеси или недостатъчни данни показваме причината вместо оценка.</p></details>`;
}

function offerCard(o, enabled, cap) {
  if (!o) return "";
  const table = (rows, isPage) => rows.length ? `<div class="scroll"><table class="tbl"><thead><tr>
    <th>${isPage ? "Пазар и страница" : "Пазар и основен продукт"}</th><th>Взети / върнати</th><th>Чакащи</th>
    <th>Пределна CPA</th><th>Цел с резерв</th><th>${isPage ? "Приложена цел" : "Оценка"}</th></tr></thead><tbody>
    ${rows.map(x => `<tr><td>${esc(x.name)}</td><td>${num(x.taken)} / ${num(x.returned)}</td><td>${num(x.orders-x.done)}</td>
    <td>${money(x.be)}</td><td>${money(x.target)}</td><td>${esc(x.reason || (isPage && enabled && cap != null ? money(Math.min(x.target,cap)) : "Ориентир"))}</td></tr>`).join("")}
    </tbody></table></div>` : '<p class="muted small">Няма свързани поръчки от този период.</p>';
  return `<details class="am-note" open><summary><b>Целева цена по пазар и продукт</b> · резерв ${pct(o.keep)}</summary>
    <p class="small">Поръчки от ${esc(o.from)} до ${esc(o.to)}. Оставяме 12 дни за връщания. Целта е средният остатък преди реклама за приключена поръчка след приспадане на резерва.</p>
    <p class="small">${enabled ? "Прилагаме по-ниската цел от страницата и профила. При смесени страници или несигурни данни за бюджета няма автоматично увеличение." : "Целите са ориентировъчни. За прилагане са нужни включени цели по печалба и достатъчно данни за разходите на профила."}</p>
    ${table(o.pages,true)}
    <details><summary>По продукт в поръчката</summary><p class="small">Всяка поръчка се брои веднъж според основния артикул и пазара на магазина. Сметката включва цялата кошница. Рекламният бюджет се управлява по страница, защото една реклама може да продава различни комплекти.</p>${table(o.products,false)}</details>
    <p class="small muted">За прилагане са нужни поне 20 приключили поръчки, поне 85% приключили от всички, най-много 20% прогнозни доставки, известна себестойност, съвпадащ пазар и цел от поне 0,50 €. Сумите при непокрити условия са предварителни.</p></details>`;
}

export function resultsCard(r, enabled, cap) {
  if (!r) return '<div class="note">Отчетът за доставките не е достъпен в момента.</div>';
  const a = r.all, t = r.tracking;
  // Do not display whole-account spend / a partial sample of deliveries as a unit cost.
  const partial=!!(a.partial||t?.later||t?.review||t?.conflicts||t?.group||t?.label||t?.active>t?.tagged+(t?.alternate||0)||a.orders<a.meta);
  const amount=(x,value)=>partial||x.orders<x.meta?"—":money(value);
  const table = (rows, label) => `<div class="scroll"><table class="tbl"><thead><tr><th>${label}</th>
      ${["Разход","Покупки в Meta","Поръчки по ID","Взети","Върнати","Цена за взета","Остатък"].map(x=>`<th class="r">${x}</th>`).join("")}
    </tr></thead><tbody>${rows.map(x => `<tr><td>${esc(x.kind || x.name)}</td>
      ${[money(x.spend),num(x.meta),num(x.orders),num(x.delivered),num(x.returned),amount(x,x.costDelivered),amount(x,x.contribution)].map(y=>`<td class="r">${y}</td>`).join("")}
    </tr>`).join("")}</tbody></table></div>`;
  return `<section class="card stack"><div class="row spread"><h2>Какво остава след реклама</h2><span class="muted small">30 дни · ${esc(r.from)} – ${esc(r.to)}</span></div>
    ${partial?'<div class="note">Проследяването е непълно или броят покупки се разминава. Скрихме остатъка и цените на поръчка и взета пратка, защото целият разход се сравнява само с разпознатите поръчки.</div>':""}
    <div class="ap-stats">${metric("Остатък",amount(a,a.contribution))}${metric("Реклама",money(a.spend))}${metric("Цена за взета",amount(a,a.costDelivered))}${metric("Взети от приключилите по ID",pct(a.deliveryPct))}${metric("Чакащи",num(a.open))}${metric("Цена на поръчка",amount(a,a.cpa))}</div>
    <div class="small">По номер на реклама са свързани <b>${num(a.orders)}</b> поръчки. Взети <b>${num(a.delivered)}</b> · върнати <b>${num(a.returned)}</b> · покупки в Meta <b>${num(a.meta)}</b>.</div>
    ${t ? `<div class="note">Проследяване · ${num(t.tagged)} от ${num(t.active)} активни реклами имат точен номер в utm_id, ad_id или od_ad. В други полета са настроени ${num(t.alternate||0)}. За 30 дни са разпознати ${num(t.other)} поръчки по уникален номер на реклама в друго поле. Извън сметката остават съвпаденията по име или етикет (${num(t.label)}), само по група или кампания (${num(t.group)}), противоречивите номера (${num(t.conflicts)}) и старите или неплатени посещения (${num(t.later)}).${!a.orders ? " Провери дали utm_id={{ad.id}} стига до поръчката. Без точна връзка не може да се оцени печалбата на банера." : ""}</div>` : ""}
    ${a.costMissing ? '<div class="note">Провери продуктите, сумите, валутните курсове и себестойността в „Печалба“, за да видиш остатъка.</div>' : ""}
    ${a.courierEstimated ? `<div class="small muted">За ${num(a.courierEstimated)} поръчки доставката е изчислена приблизително.</div>` : ""}
    ${a.breakEven != null ? `<div class="small">За ${num(a.delivered+a.returned)} приключили поръчки с точен номер остават средно <b>${money(a.breakEven)}</b> за реклама на поръчка преди достигане на нулев резултат. ${a.target != null ? `При резерв ${pct(r.keep)} ориентирът е <b>${money(a.target)}</b>.` : "Провери разходите и офертата."}</div>` : ""}
    ${offerCard(r.offers,enabled,cap)}
    ${reviewCard(r.reviews)}
    ${r.pages?.length ? `<details class="am-note"><summary>По пазар и продуктова страница</summary><p class="small muted">Пазарът е ориентировъчен според страницата, рекламната група, кампанията или езика на профила. При сменена реклама през периода разходът остава отделно.</p>${table(r.pages,"Пазар и страница")}</details>` : ""}
    <details class="am-note"><summary>Формати, видеа и начин на изчисление</summary>
      <p class="small">Приходите без ДДС от взетите пратки се намаляват със стоката, доставката, обработката, връщанията и целия рекламен разход за периода. Включени са само поръчки от Meta с точен номер на рекламата, по дата на поръчка. Чакащите още нямат приход. Фиксираните разходи на фирмата са отделно. Слабото проследяване може да занижи остатъка.</p>
      ${table(r.formats,"Формат")}${r.videos.length ? table(r.videos,"Видеореклама") : ""}</details>
  </section>`;
}
export function dailyCard(s, memory) {
  if (!s || !memory) return "";
  const decisions = s.decisions.map(d => {
    const b = memory.rows.find(a=>a.id===d.source);
    const model = d.evidence;
    return `<div class="am-note"><div class="row spread"><b>${esc(d.name)}</b><span class="am-v ${d.need ? "learn" : ""}">${d.need ? "Нужни банери · " + num(d.need) : "Изчакване"}</span></div>
      <div class="small">${esc(d.direction)} · Цел ${money(d.targetCpa ?? memory.target)}</div>
      ${d.need && b ? `<div class="small">Основа — ${esc(b.name)} · ${num(b.delivered)} взети · ${money(b.costDelivered)} за взета</div>` : ""}
      ${model ? `<div class="small">Повтарящ се подход — ${esc(model.label)} · ${num(model.banners)} банера · ${num(model.delivered)} взети · ${num(model.returned)} върнати</div>` : ""}
      ${d.test.length ? `<div class="small muted">Следващ тест · ${d.test.map(k => esc(s.patterns[k])).join(" / ")}</div>` : ""}</div>`;
  });
  return `<section class="card stack"><div class="row spread"><h2>План за днес</h2><span class="small muted">Последни данни от Meta · ${esc(when(s.synced))}</span></div>
    <div class="small">Цел за поръчка <b>${money(memory.target)}</b> · таван за деня <b>${money(s.dailyCap)}</b>
    · ${num(s.orders)} свързани поръчки за ${num(s.days)} дни${s.exact==null?"":" · "+num(s.exact)+" с точен номер"}${s.targetOrdersDay ? ` · цел ${num(s.targetOrdersDay)} на ден` : ""}.
    ${s.profitGoals ? `Зададен резерв ${pct(s.profitKeep)} при изчисляване на целите.` : 'Цената за поръчка е зададена ръчно. За изчисляване по разходите отвори „Цели“.'}</div>
    ${decisions.slice(0,2).join("") || '<div class="muted small">Няма активни рекламни групи. Провери връзката с Meta и избрания профил.</div>'}
    ${decisions.length > 2 ? `<details class="am-note"><summary>Още ${num(decisions.length-2)} групи</summary>${decisions.slice(2).join("")}</details>` : ""}
    <span class="small muted">Изпълнението зависи от режима, разрешенията, часовете и дневния лимит за банери.</span>
  </section>`;
}

export function memoryCard(m) {
  if (!m) return '<div class="note">Историята на банерите не се зареди. Обнови след синхронизацията.</div>';
  const markets = [...new Set(m.rows.map(b => b.market))].sort();
  return `<section class="card stack" id="bm"><div class="row spread"><h2>Памет за банерите</h2><span class="muted small">До ${num(m.days)} дни · ${num(m.rows.length)} банера с разход</span></div>
    <div class="muted small">За пример ползваме банер с поне 3 свързани поръчки, 2 взети, поне половината доставени, повече взети от върнати и цена до приложената цел. Цел на профила ${money(m.target)}. Покупките в Meta са отделно.</div>
    ${m.messages?.length ? `<details class="am-note"><summary>Повтарящи се заглавия</summary>
      <p class="small muted">Сравняваме банерите с еднакво заглавие за една и съща страница и пазар. В разхода влизат и неуспешните опити.</p>
      ${m.messages.map(x => `<p class="small"><b>${esc(x.headline)}</b> · ${esc(x.market)} · ${esc(x.page)}<br>В целта ${num(x.proven)} от ${num(x.banners)} банера · взети ${num(x.delivered)} · върнати ${num(x.returned)} · за взета ${money(x.costDelivered)}</p>`).join("")}</details>` : ""}
    ${!m.rows.length ? '<div class="note">Няма данни за единични банери с разход. Провери синхронизацията и проследяването по номер на реклама.</div>' :
      `<div class="am-rkbar" style="padding:0"><select id="bmCountry" aria-label="Пазар"><option value="">Всички пазари</option>${markets.map(k=>`<option>${esc(k)}</option>`).join("")}</select>
      <select id="bmStatus" aria-label="Резултат"><option value="">Всички резултати</option>${Object.entries(labels).map(([k,[v]])=>`<option value="${k}">${v}</option>`).join("")}</select>
      <input id="bmQuery" type="search" aria-label="Търси банер" placeholder="Реклама, страница, послание…"></div>
      <div class="am-gal" id="bmCards" aria-live="polite"></div><button class="btn sm" type="button" id="bmMore">Покажи още</button>`}</section>`;
}

export function bindMemory(ov, E, onPlan) {
  const box = document.getElementById("bmCards");
  if (!box) return;
  const get = id => document.getElementById(id);
  const c = get("bmCountry"), s = get("bmStatus"), q = get("bmQuery"), more = get("bmMore");
  let limit = 4;
  function redraw() {
    const rows = ov.memory.rows.filter(b => (!c.value || c.value === b.market) && (!s.value || s.value === b.signal) &&
      [b.name,b.angle,b.title,b.page,b.id].join(" ").toLowerCase().includes(q.value.toLowerCase().trim()));
    more.hidden = limit >= rows.length;
    const visible = rows.slice(0, limit);
    box.innerHTML = visible.map((b,i) => {
      const [tag, cls] = labels[b.signal];
      const plan = E.admin && ["proven","promising"].includes(b.signal) && ov.adsets.some(x=>b.adsets.includes(x.id));
      const pending = ov.jobs.some(x=>["waiting","running"].includes(x.status));
      return `<article class="am-card"><div class="am-cimg" style="aspect-ratio: 1.65">
        <div class="am-noimg">Липсва преглед</div>
        ${b.image ? `<button class="am-cimgbtn" style="background:var(--surface-2)" data-zoom="${i}" type="button" aria-label="Увеличи банера"><img src="${esc(b.image)}" alt="${esc(b.name)}" loading="lazy" referrerpolicy="no-referrer"></button>` : ""}
        <span class="am-ckind">${esc(b.market)} · ${num(b.ads)} рекл.</span></div>
        <div class="am-cbody"><span><span class="am-v ${cls}">${tag}</span></span><b class="am-cname">${esc(b.name)}</b>
        <div class="small muted am-cpath" title="${esc(b.page)}">${esc(b.page || "Без страница")}</div>
        ${b.angle ? `<div class="small">${esc(b.angle)}</div>` : ""}
        <dl class="am-cnum">${[["Поръчки",num(b.orders)],["Взети",num(b.delivered)],["Върнати",num(b.returned)],["Разход",money(b.spend)],["За поръчка",money(b.cpa)],["За взета",money(b.costDelivered)]].map(([k,v])=>`<div><dt>${k}</dt><dd>${v}</dd></div>`).join("")}</dl>
        <div class="muted small">Цел ${money(b.targetCpa ?? ov.memory.target)} · Meta · ${num(b.meta)} покупки</div>
        ${plan ? `<button type="button" data-plan="${i}" class="btn sm" style="margin-top:auto" ${pending ? "disabled" : ""}>Нови идеи от този банер</button>` : ""}
        </div></article>`;
    }).join("") || '<div class="muted small">Няма съвпадения.</div>';
    for (const btn of box.querySelectorAll("[data-plan]")) btn.onclick = () => onPlan(visible[Number(btn.dataset.plan)]);
    for (const btn of box.querySelectorAll("[data-zoom]")) {
      const b = visible[Number(btn.dataset.zoom)];
      btn.onclick = () => E.lightbox(b.image, b.name);
      btn.querySelector("img").onerror = () => btn.remove();
    }
  }
  for (const el of [c,s,q]) el.oninput = () => { limit = 4; redraw(); };
  more.onclick = () => { limit += 8; redraw(); };
  redraw();
}

export function trendsCard(m) {
  if (!m?.signals?.length) return "";
  return `<details class="am-note" open><summary><b>Кои реклами набират обхват</b></summary>
    <p class="muted small">Общ обхват в ЕС. Трябват две измервания в отделни дни за ръст и три за промяна на темпа. За ускорение или забавяне търсим разлика над 20%. Данните не показват разход или продажби.</p>
    <div class="scroll"><table class="tbl"><thead><tr><th>Страница и реклама</th><th>Ръст за ден</th><th>Темп</th><th>Дни от старта</th><th>Същото заглавие</th><th>Промени</th></tr></thead><tbody>
    ${m.signals.map(x=>`<tr><td><b>${esc(x.page)}</b><br><span class="small">${esc((x.title || x.body).slice(0,75))}</span></td>
      <td>${x.perDay == null ? "–" : "+"+num(x.perDay)}</td><td>${({up:"Ускорява",down:"Забавя",steady:"Сходен"})[x.trend] || "–"}</td>
      <td>${x.days == null ? "–" : num(x.days)}</td><td>${num(x.similar)}</td>
      <td>${x.changes.length ? `<details><summary>${esc(x.changes.join(", "))}</summary><p>Преди · ${esc(x.before.title)} ${esc(x.before.body)}</p><p>Сега · ${esc(x.title)} ${esc(x.body)}</p></details>` : "–"}</td></tr>`).join("")}
    </tbody></table></div></details>`;
}
