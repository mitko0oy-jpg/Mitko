import {esc,eur,num,when,rangeLabel} from "./app.js";

const money=n=>n==null?"—":eur(n,true);
const stamp=d=>Number.isFinite(Date.parse(d))?esc(when(d)):"Няма данни";
const days=ov=>ov.results?.from&&ov.results?.to?esc(rangeLabel(ov.results.from,ov.results.to)):"30 дни";
const statuses={
  history:["История","Провери оригиналната страница и датата на рекламата. Тя не е в текущата структура."],
  tag:["Провери адреса","Провери дали в параметрите на рекламата има номер и дали пренасочванията го запазват."],
  verify:["Виден на сайта","Сайтът получава номер, но Meta не показва разпознат параметър. Свери настройката преди промяна."],
  form:["Провери формата","Има започнати форми без същия брой записани контакти с номер. Провери прехвърлянето към касата. Възможно е и клиентът да е прекъснал."],
  orders:["Свери покупките","Провери записания номер към поръчката и отчитането в Meta. Източниците могат да броят покупките на различни дати."],
  check:["За проверка","Номерът е в допълнително поле. Потвърди го при първото посещение."],
  wait:["Изчакване","Няма разпознато посещение за 24 ч. Това само по себе си не доказва проблем."],
  "":["Без сигнал за проблем","Следи следващите поръчки и доставките."]
};
export function reviewSummary(ov){
  const c=ov.controls, r=c.review;
  const why=c.blockers||[];
  const label={pause:"Спиране",budget:"Бюджет",swap:"Смяна",launch_draft:"Пускане"};
  const period=c.from&&c.to?esc(rangeLabel(c.from,c.to)):"";
  return `<div class="pd-detail audit-review">
    ${c.stale?'<p class="pd-caution">Няма актуално потвърждение от Meta или магазина. Решенията изчакват синхронизация.</p>':""}
    ${why.length?`<details><summary>Отложени действия · ${num(why.length)}</summary>${why.map(x=>`<p><b>${label[x.kind]||"Преглед"} · ${esc(x.name)}</b><br>${esc(x.reason)}</p>`).join("")}</details>`:""}
    ${r?`<div>Последна проверка · <b>${stamp(r.last)}</b></div><div>Следваща · <b>${r.due?"При следващата успешна синхронизация":"Най-рано "+stamp(r.next)}</b></div>`:""}
    ${period?`<div>Данни за решенията · ${period}</div>`:""}
    <div>Цел · ${money(c.goals?.targetCpa)} · ${({manual:"зададена ръчно",cost:"по разходите",fallback:"резервна ръчна цел"})[c.goalSource]||"по настройките"}</div>
    ${c.goalSource==="fallback"?`<div>${esc(c.goalReason)}</div>`:""}
  </div>`;
}
export function auditSummary(ov){
  const d=ov.diagnostics, a=ov.results?.all;
  if(!d||!a)return '<section class="card err">Диагностиката не се зареди. Липсващите данни не означават нулеви продажби.</section>';
  const u=d.unlinked;
  const top=ov.results.pages.find(p=>p.spend>0&&!p.orders);
  const title=top?`${money(u.spend)} · ${num(Math.round(u.pct*10)/10)}% от разхода`:a.partial?"Проследяването е непълно":!a.orders?"Изчакват се поръчки":a.costMissing?"Провери разходите":"Поръчки и доставки";
  return `<section class="card audit-callout">
    <div><small>${top?"Страници без точно свързани поръчки":"Надеждност на данните"} · ${days(ov)}</small>
    <h2>${title}</h2><div class="pd-detail">${top?`Meta отчита ${num(u.meta)} покупки в тези групи. Провери първо <b>${esc(top.name)}</b> · ${money(top.spend)} разход, ${num(top.meta)} покупки в Meta. Разходът тук не доказва загуба.`:
      a.partial?"Преди решение за бюджета провери връзките по реклами и разходите.":a.costMissing?"Липсват данни за стойността или себестойността на поръчки.":`Взети ${num(a.delivered)} · върнати ${num(a.returned)} · чакащи ${num(a.open)}`}</div></div>
    <button class="btn sm" type="button" data-panel="audit">Виж диагностиката →</button></section>`;
}
function sourceDates(ov){
  const plan=ov.plans?.[0]?.created_at, market=ov.market?.lastAt||ov.marketState?.at, browser=!!ov.marketState?.browser;
  const line=(name,at,limit,overdue,bad=false)=>{
    const ms=Date.parse(at), flag=bad||!Number.isFinite(ms)||Date.now()-ms>=limit*3600000;
    return `<div><span>${name}</span><b>${stamp(at)}</b><small class="${flag?"pd-caution":""}">${bad?"Провери връзката":!Number.isFinite(ms)?"Няма отчет":flag?overdue:"В срок"}</small></div>`;
  };
  return `<section class="card"><div class="pd-heading"><h2>Актуалност на данните</h2><span>Час в София</span></div>
    <div class="audit-dates">${line("Meta",ov.controls.sync,3,"Преди повече от 3 ч",ov.controls.metaError)}
    ${line("План",plan,ov.controls.goals?.checkEveryHours||72,"Прегледай плана")}
    ${line("Конкуренти",market,browser?336:96,"Обнови наблюденията",!!ov.marketState?.error)}</div>
    ${ov.controls.shopsPending?.length?`<p class="pd-caution">Изчаква се синхронизация с ${ov.controls.shopsPending.map(esc).join(", ")}.</p>`:""}
    <p class="pd-detail">Данните за конкуренти важат ${browser?14:4} дни. Прегледът на плана следва интервала на профила. Обновяването на рекламните данни не създава нов план.</p></section>`;
}
export function auditPanel(ov){
  const d=ov.diagnostics,r=ov.results;
  if(!d || !r)return sourceDates(ov)+'<div class="note">Няма достъпен отчет за проследяването.</div>';
  const t=d.totals,links=r.tracking||{};
  const stat=(title,n)=>`<div><span>${title}</span><b>${num(n)}</b></div>`;
  const pageRows=r.pages.filter(p=>p.spend||p.orders||p.meta);
  return `<section class="card stack">
    <div class="pd-heading"><h2>От рекламата до формата</h2><span>Последните 24 часа</span></div>
    <div class="pd-detail">От ${num(t.active)} активни реклами ${num(t.tagged)} имат разпознат параметър в Meta, а за ${num(t.seen)} сайтът е изпратил номер. Двете групи може да се различават.</div>
    <div class="audit-dates audit-path">${stat("Посещения с номер",t.visits)}${stat("Стигнали до форма",t.checkout)}${stat("Започнали попълване",t.filling)}${stat("Записан контакт със същия номер",t.forms)}</div>
    <div class="pd-detail">Броим посещения, включително от вече спрени реклами. Бързо изпратена форма може да запише контакт преди сайтът да отчете попълването.</div>
  </section>
  <section class="card stack">
    <div class="pd-heading"><h2>От поръчката до доставката</h2><span>${days(ov)}</span></div>
    <div class="audit-dates audit-path">${stat("Поръчки с точен номер",r.all.orders)}${stat("Взети",r.all.delivered)}${stat("Върнати",r.all.returned)}${stat("Чакащи",r.all.open)}</div>
    <div class="pd-detail">Извън точните връзки остават съвпаденията по име (${num(links.label)}), само по група или кампания (${num(links.group)}), разпознатите конфликти (${num(links.conflicts)}) и старите или неплатени посещения (${num(links.later)}). Включени са само случаи, които могат да се отнесат към профила.</div>
    ${r.all.costMissing?'<div class="note">Провери продуктите, цените и себестойността в <a href="#pechalba">Печалба</a>.</div>':""}
    <div class="scroll"><table class="tbl"><thead><tr><th>Страница</th><th class="r">Разход</th><th class="r">Покупки в Meta</th><th class="r">Точни поръчки</th><th class="r">Взети</th></tr></thead><tbody>
    ${pageRows.map((p,i)=>`<tr><td><button type="button" data-audit-page="${i}" class="pd-link">${esc(p.name)}</button></td><td class="r">${money(p.spend)}</td><td class="r">${num(p.meta)}</td><td class="r ${p.meta&&!p.orders?"pd-caution":""}">${num(p.orders)}</td><td class="r">${num(p.delivered)}</td></tr>`).join("")}</tbody></table></div>
    <div class="pd-detail">Избери страница, за да видиш рекламите ѝ. Meta отчита покупки по свои правила. Разликата не е брой изгубени поръчки.</div>
  </section>
  <section class="card stack" id="auditAds"><div class="pd-heading"><h2>Проверка по реклами</h2><span>По разход за 30 дни</span></div>
    <div class="audit-controls">
      <select aria-label="Страница" id="auditPage"><option value="">Всички страници</option>${pageRows.map((p,i)=>`<option value="${i}">${esc(p.name)}</option>`).join("")}</select>
      <select aria-label="Състояние" id="auditFilter"><option value="">Всички реклами</option><option value="active">Активни</option><option value="review">За ръчна проверка</option><option value="gap">Покупки без точна поръчка</option><option value="form">Провери формата</option><option value="protected">Защитени</option></select>
      <input type="search" id="auditSearch" placeholder="Име или номер" aria-label="Търсене по име или номер">
    </div>
    <div class="pd-detail" id="auditCount" role="status"></div><div id="auditRows"></div>
    <button type="button" id="auditMore" class="btn sm">Още реклами</button>
  </section>${sourceDates(ov)}`;
}
export function auditRow(a){
  const [title,action]=statuses[a.issue]||statuses[""];
  return `<details class="audit-row"><summary><span><b>${esc(a.name)}</b><small>${esc(a.page)} · ${a.active?"Активна":"Извън активните"}${a.protected?" · Защитена":""}</small></span><strong>${money(a.spend)}</strong><span>${title}</span></summary>
  <div class="pd-detail"><p><b>${action}</b></p>
  <div>Реклама № ${esc(a.id)} · ${a.tag?"Номер в "+esc(a.tag):"Няма потвърден параметър от Meta"}</div>
  <div>24 часа · посещения с номер ${num(a.visits)} · до форма ${num(a.checkout)} · започнали ${num(a.filling)} · контакти със същия номер ${num(a.forms)}</div>
  <div>30 дни · кликове ${num(a.clicks)} · покупки в Meta ${num(a.meta)} · точни поръчки ${num(a.orders)} · взети ${num(a.delivered)} · върнати ${num(a.returned)} · отворени ${num(a.open)}</div>
  ${a.active&&!a.tag?(a.reserved||a.visits?'<p>Преди да добавяш параметър, провери за дублиран или фиксиран номер в адреса и полето за URL параметри.</p>':
    '<p>Ако в Meta липсва номер, запази останалите параметри и добави <code>od_ad={{ad.id}}</code> само веднъж. Провери след следващото посещение.</p>'):""}
  </div></details>`;
}
export function bindAudit(ov){
  const el=id=>document.getElementById(id);
  if(!el("auditRows"))return;
  const page=el("auditPage"),filter=el("auditFilter"),search=el("auditSearch");
  let limit=12;
  function paint(){
    const name=page.value?page.selectedOptions[0].textContent:"";
    const q=search.value.toLowerCase().trim();
    const rows=ov.diagnostics.items.filter(a=>(!name||a.page===name)&&
      (!filter.value||({active:a.active,review:a.active&&a.review&&!a.protected,gap:a.meta>0&&!a.orders,form:a.issue==="form",protected:a.protected})[filter.value])&&
      (!q||[a.name,a.id].join(" ").toLowerCase().includes(q)));
    el("auditRows").innerHTML=rows.slice(0,limit).map(auditRow).join("");
    el("auditCount").textContent=rows.length?"Показани "+Math.min(limit,rows.length)+" от "+rows.length:"Няма реклами по тези условия.";
    el("auditMore").hidden=rows.length<=limit;
  }
  for(const field of [page,filter,search])field.oninput=()=>{limit=12;paint()};
  for(const b of document.querySelectorAll("[data-audit-page]"))b.onclick=()=>{
    page.value=b.dataset.auditPage;filter.value="";search.value="";limit=12;paint();
    el("auditAds").scrollIntoView({block:"start"});page.focus({preventScroll:true});
  };
  el("auditMore").onclick=()=>{limit+=12;paint()};
  paint();
}
