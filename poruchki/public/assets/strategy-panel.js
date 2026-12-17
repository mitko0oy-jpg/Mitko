import { esc, eur, rangeLabel } from "./app.js";

const labels = {
  tracking:"Проследяване", landing:"Страница и форма", returns:"Върнати пратки",
  fatigue:"Възможна умора", conversion:"Покупки след клик", traffic:"Трафик",
  watch:"За наблюдение", protected:"Защитена", learning:"В обучение",
  wait:"Изчакване", stable:"Стабилна",
};
const order=Object.keys(labels);
const priority=order.slice(0,6);
const format=new Intl.NumberFormat("bg-BG",{maximumFractionDigits:2});
const n=v=>Number.isFinite(v)?format.format(v):"—";
const money=v=>Number.isFinite(v)?eur(v,true):"—";
const percent=v=>Number.isFinite(v)?n(v)+"%":"—";
const diagnostic='<button type="button" class="pd-link" data-panel="audit">Виж диагностиката →</button>';
function period(p){
  const valid=d=>typeof d==="string" && /^\d{4}-\d{2}-\d{2}$/.test(d) && Number.isFinite(Date.parse(d));
  return valid(p?.from)&&valid(p?.to)?esc(rangeLabel(p.from,p.to)):"";
}
const codeOf=x=>Object.hasOwn(labels,x.code)?x.code:"wait";
const chip=code=>`<span class="sp-chip ${priority.includes(code)?"sp-alert":""}">${labels[code]}</span>`;

function budgetCard(plan,stale,reconciliation){
  const b=plan.budget;
  if(!b)return "";
  const available=!stale && b.eligible===true;
  const stats=[
    ["Зададени на ден",money(b.daily)],["Дневен таван",money(b.cap)],
    [b.room<0?"Над тавана":"До тавана",money(Number.isFinite(b.room)?Math.abs(b.room):null)],
    ["Цел за поръчки на ден",b.targetOrders>0?n(b.targetOrders):"—"],
  ];
  if(reconciliation)stats.push(["С активни реклами",money(reconciliation.active)],["Без активни реклами",money(reconciliation.dormant)],["За изясняване",money(reconciliation.unknown)]);
  if(!stale && Number.isFinite(b.exactDaily))stats.push(["Точно свързани на ден",n(b.exactDaily)]);
  if(!stale && Number.isFinite(b.cpa))stats.push(["Цена на свързана поръчка",money(b.cpa)]);
  return `<section class="card sp-card">
    <div class="pd-heading"><h2>Бюджет и поръчки</h2><span>${available?"За преглед":"Без увеличение"}</span></div>
    <dl class="sp-budget">${stats.map(([k,v])=>`<div><dt>${k}</dt><dd>${v}</dd></div>`).join("")}</dl>
    ${reconciliation?'<p class="pd-detail">Дневните бюджети са зададените суми в Meta. За действителния разход и разбивката по кампании отвори <button class="pd-link" type="button" data-panel="budgets">Бюджети →</button></p>':""}
    <p class="pd-detail">${stale?"Изчакай актуални данни за бюджета и поръчките.":esc(b.reason||"Разликата до тавана показва свободния бюджет по настройките.")}</p>
  </section>`;
}
function comparison(t,plan,stale){
  const before=period(plan.previous), after=period(plan.current);
  if(stale||!t)return '<p class="pd-detail">Няма актуално сравнение от Meta за тази реклама.</p>';
  const rows=[
    ["Разход","spend",money],["Импресии","impressions",n],["Кликове","clicks",n],
    ["Дял на кликовете (CTR)","ctr",percent],["Цена на клик","cpc",money],
    ["Покупки в Meta","meta",n],["Цена за покупка в Meta","cpa",money],
  ];
  const note=t.reason?`<p class="pd-detail">${esc(t.reason)}</p>`:"";
  if(!before||!after||!t.previous||!t.current||!["stable","watch","fatigue"].includes(t.signal))
    return note||'<p class="pd-detail">Липсват достатъчно данни за сравнение в Meta.</p>';
  return `<div class="scroll"><table class="tbl sp-compare">
    <caption>Meta · два периода по 3 пълни дни</caption>
    <thead><tr><th scope="col">Показател</th><th scope="col" class="r">${before}</th><th scope="col" class="r">${after}</th><th scope="col" class="r">Промяна</th></tr></thead>
    <tbody>${rows.map(([title,k,fmt])=>{
      const delta=t.change?.[k];
      const change=Number.isFinite(t.previous[k])&&t.previous[k]>0&&Number.isFinite(t.current[k])&&Number.isFinite(delta)
        ?(delta>0?"+":"")+percent(delta):"—";
      return `<tr><th scope="row">${title}</th><td class="r">${fmt(t.previous[k])}</td><td class="r">${fmt(t.current[k])}</td><td class="r">${change}</td></tr>`;
    }).join("")}</tbody>
  </table></div>${note}`;
}
function detail(item,plan,stale){
  const code=codeOf(item);
  const test=!stale && !["tracking","landing","returns","protected","learning","wait"].includes(code) && item.test;
  return `<details class="sp-row"><summary>
    <span><b>${esc(item.name)}</b><small>${esc(item.group)}</small></span>
    ${chip(code)}<span class="sp-amount">${money(item.spend)}<small>Точни поръчки · ${n(item.exact)}</small></span>
  </summary><div class="sp-body">
    <div class="sp-guidance"><div><b>Наблюдение</b><p>${esc(item.why)}</p></div>
    <div><b>Следваща стъпка</b><p>${stale?"Изчакай синхронизацията и прегледай рекламата отново.":esc(item.action)}</p></div></div>
    ${test?`<div class="sp-test"><b>Тест с една промяна</b><dl>
      <div><dt>Контролна реклама</dt><dd>${esc(test.control)}</dd></div>
      <div><dt>Какво променяш</dt><dd>${esc(test.variable)}</dd></div>
      <div><dt>Какво сравняваш</dt><dd>${esc(test.metric)}</dd></div>
    </dl></div>`:""}
    ${comparison(item.trend,plan,stale)}
  </div></details>`;
}

export function strategyPanel(ov){
  const plan=ov?.reviewPlan;
  if(!Array.isArray(plan?.items))return `<section class="card sp-card"><h2>Стратегията не е налична</h2>
    <p class="pd-detail">Провери връзката с Meta и последната синхронизация на магазина.</p>${diagnostic}</section>`;
  const stale=!!ov.controls?.stale;
  const items=plan.items.filter(Boolean).sort((a,b)=>order.indexOf(codeOf(a))-order.indexOf(codeOf(b)));
  const count=code=>Number.isFinite(plan.counts?.[code])?plan.counts[code]:items.filter(x=>codeOf(x)===code).length;
  const warnings=priority.reduce((total,code)=>total+count(code),0);
  const first=stale?[]:items.filter(i=>priority.includes(codeOf(i))).slice(0,3);
  const before=period(plan.previous),after=period(plan.current),shop=period(plan);
  const hours=plan.periodHours>0&&Number.isFinite(plan.periodHours)?` за следващите ${n(plan.periodHours)} часа`:"";
  return `<section class="card sp-card sp-lead">
    <div class="pd-heading"><h2>Приоритети${hours}</h2><span>Само препоръки</span></div>
    ${stale?'<p class="pd-caution" role="status">Данните са остарели. Препоръките изчакват синхронизация.</p>':""}
    ${plan.warning?`<p class="pd-caution">${esc(plan.warning)}</p>`:""}
    <div class="sp-counts"><b>За проверка · ${n(warnings)}</b>${order.filter(k=>count(k)>0).map(k=>`<span>${labels[k]} · ${n(count(k))}</span>`).join("")}</div>
    ${first.length?`<ol class="sp-next">${first.map(x=>`<li><div>${chip(codeOf(x))}<b>${esc(x.name)}</b><p>${esc(x.action)}</p></div></li>`).join("")}</ol>`:
      stale?"":`<p class="pd-detail">${items.length?"Няма спешни проверки. Виж наблюденията по реклами.":"Няма реклами за анализ в този профил."}</p>`}
    ${diagnostic}
  </section>
  ${budgetCard(plan,stale,ov.budgetCheck)}
  <section class="card sp-card"><div class="pd-heading"><h2>По реклами · ${n(items.length)}</h2><span>Разход в евро и точни поръчки</span></div>
    <p class="pd-detail">Разходът и поръчките по точен номер са за 14 дни${shop?" · "+shop:""}. Отвори реклама за подробности.</p>
    <p class="pd-detail">Meta сравнява последните 3 пълни дни с предходните 3${before&&after?` · ${before} и ${after}`:""}${plan.timezone?" · "+esc(plan.timezone):""}. Покупките в Meta се отчитат отделно от поръчките в магазина.</p>
    ${items.map(i=>detail(i,plan,stale)).join("")}
  </section>`;
}
