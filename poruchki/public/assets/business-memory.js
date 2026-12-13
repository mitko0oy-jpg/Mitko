import {api,esc,num} from "./app.js";

export function methodCard(m) {
  if(!m) return "";
  return `<details class="am-note small" id="kmMethod">
    <summary><b>Продажбена фуния и 10 стъпки на страницата</b></summary>
    <p>Пътят на клиента и какво измерваме</p>
    <ol>${m.funnel.map(x=>`<li><b>${esc(x.name)}</b> · ${esc(x.guide)} <span class="muted">${esc(x.measure)}</span></li>`).join("")}</ol>
    <b>Задължителен ред на новите страници в „Лаборатория“</b>
    <ol>${m.steps.map(s=>`<li><b>${esc(s.name)}</b> · ${esc(s.guide)}</li>`).join("")}</ol>
    <p>При съществуваща страница „Лендинги“ проверява тези стъпки при следващия AI анализ. За нов тест избира една хипотеза. За автоматична победа изчаква поне 7 дни и 500 посетители общо.</p>
    <b>Четири мотива за рекламите</b><p>${m.angles.map(esc).join(" · ")}. Сравнявай първо мотивите, после директен текст с история и накрая визуалното изпълнение.</p>
  </details>`;
}

const states={tracking:"Провери проследяването",wait:"Недостатъчно данни",cost:"Над целта",returns:"Много връщания",repeat:"Повтарящ се сигнал"};
const eur=n=>Number(n).toLocaleString("bg-BG",{minimumFractionDigits:2,maximumFractionDigits:2})+" €";
function row(x) {
  return `<article class="am-note" style="overflow-wrap:anywhere">
    <div class="row spread"><b>${esc(x.market)} · ${esc(x.page)}</b><span class="am-v ${x.state==="repeat"?"win":"learn"}">${esc(states[x.state])}</span></div>
    <p>${esc(x.type)} · ${esc(x.label)}</p>
    <div>${num(x.banners)} банера · ${eur(x.spend)} разход · ${num(x.orders)} свързани · ${num(x.delivered)} взети · ${num(x.returned)} върнати</div>
    <div class="muted">За поръчка ${x.orders?eur(x.spend/x.orders):"—"} · цел ${eur(x.target)} · за взета ${x.delivered?eur(x.spend/x.delivered):"—"}</div>
    <p>${esc(x.next)}</p>
    <div class="muted">Примерни номера за търсене в „Памет за банерите“ · ${x.evidence.map(esc).join(", ")}</div>
  </article>`;
}
function entries(k) {
  if(!k.entryAds)return '<div class="am-note small">Данните за входящите реклами не са заредени.</div>';
  const list=k.entryAds.map(a=>{
    const manual=k.book.entries.some(e=>e.kind==="entry"&&e.text===a.id&&(!e.until||e.until>=k.today));
    const r=a.entry||{};
    return {...a,manual,hold:manual||r.assists>0||r.unclear>0};
  }).filter(a=>a.hold||a.entry?.first).sort((a,b)=>Number(b.on)-Number(a.on)||Number(b.hold)-Number(a.hold)||(b.entry?.assists||0)-(a.entry?.assists||0));
  const review=k.entryAds.filter(a=>a.on&&a.entry?.review&&!a.entry?.assists&&!a.entry?.unclear&&!k.book.entries.some(e=>e.kind==="entry"&&e.text===a.id&&(!e.until||e.until>=k.today)));
  const tags=Object.entries(k.tagged?.byTag||{}).map(([field,n])=>esc(field)+" · "+num(n)).join(", ");
  const held=list.filter(a=>a.hold&&a.on).length;
  return `<details class="am-note small" id="kmEntry"><summary><b>Входящи реклами</b> · ${held} защитени активни · ${review.length} за проверка · 30 дни</summary>
    <p>Първото проследено посещение в този браузър и сайт може да е от различна реклама от последната. Броим поръчки за последните 30 дни. Подпомогнатите не се прибавят към продажбите.</p>
    <p>При поне една поръчка с различен или неуточнен финал след повторно посещение изключваме автоматичното спиране и замяна до преглед или отпадане на сигнала. Върнатите пратки се виждат отделно. Бюджетните ограничения остават в сила.</p>
    <p>${k.tagged?`${num(k.tagged.tagged+(k.tagged.alternate||0))} от ${num(k.tagged.active)} активни реклами са с настроен номер. ${tags} `:""}Без точен номер на първата реклама може да пропуснем принос. За ръчна защита избери „Запомни правило“ → „Защити входяща реклама“.</p>
    ${review.length?`<details><summary>Изискват ръчен преглед (${num(review.length)})</summary><p>Блокирани са автоматичното спиране и замяна. Номерът на рекламата липсва или е в друго поле и още не е потвърден при първо посещение. Това не доказва продажби.</p>
    ${review.map(a=>`<div style="overflow-wrap:anywhere">${esc(a.name)} · ${esc(a.group)} · ${esc(a.id)} · ${esc(a.entry.tag||"без разпознат номер")}</div>`).join("")}</details>`:""}
    ${list.map(a=>{
      const r=a.entry;
      return `<article class="am-note" style="overflow-wrap:anywhere">
       <div class="row spread"><b>${esc(a.name)}</b> <span class="am-v ${a.hold?"learn":""}">${a.manual?"Ръчна защита":a.hold?r.assists?"Пази входа":"Провери пътя":"Първи контакт"}</span></div>
       <div class="muted">${esc(a.group)} · ${esc(a.id)} · ${a.on?"Активна":"Неактивна"}</div>
       ${r?.first?`<p>Първи контакт при ${num(r.first)} поръчки · ${num(r.single||0)} в едно посещение · ${num(r.assists)} подпомогнати, от тях ${num(r.delivered)} взети и ${num(r.returned)} върнати</p>
        <div>Финал през друга реклама ${num(r.otherAd)} · друг канал ${num(r.otherChannel)} · неуточнен ${num(r.unclear)}</div>
        ${r.closers.map(x=>`<div>→ ${esc(x.name)} · ${num(x.orders)} поръчки</div>`).join("")}`:"Няма свързани първи посещения."}
      </article>`;
    }).join("")||"Още няма точно свързани първи посещения. Това не изключва принос."}
  </details>`;
}

export function knowledgeCard(ov,admin) {
  const k=ov.knowledge;
  if(!k) return "";
  const {book,kinds,today,lessons}=k;
  const active=x=>!x.until || x.until>=today;
  const scope=x=>x.adset_id?(ov.adsets.find(a=>a.id===x.adset_id)?.name||"Група "+x.adset_id):"Целият профил";
  const repeat=lessons.filter(x=>x.state==="repeat").length;
  return `<section class="card stack" id="knowledge">
   <div class="row spread"><h2>AI памет</h2>${admin?'<button type="button" class="btn sm" id="kmAdd">+ Запомни правило</button>':""}</div>
   <div class="small">${num(book.entries.filter(active).length)} активни бележки · ${num(lessons.length)} наблюдения · ${num(repeat)} повтарящи се сигнала в целта</div>
   ${entries(k)}
   <details class="am-note small" id="kmLessons"><summary><b>Какво научихме от банерите</b> · до 90 дни</summary>
     <p>Сравняваме различни банери за един пазар и страница по послание, мотив или визуален подход. Една поръчка може да участва в няколко наблюдения. Не събирай резултатите им.</p>
     <p>Сигнал в целта изисква поне два успешни банера, 5 приключили поръчки, поне 70% приключили и обща цена в целта. Това не доказва печалба.</p>
     ${!ov.memory?'<p>Историята не се зареди.</p>':lessons.length?'':'<p>Още няма два различни банера с общо послание, мотив или отбелязан подход за един пазар и страница.</p>'}
     ${lessons.length?`<label class="am-f">Покажи<select id="kmFilter"><option value="">Всички наблюдения</option>${Object.entries(states).map(([v,t])=>`<option value="${v}">${t}</option>`).join("")}</select></label>
       <div class="stack" id="kmRows" aria-live="polite"></div><button type="button" class="btn sm" id="kmMore">Още наблюдения</button>`:""}
   </details>
   <details class="am-note small" id="kmNotes"><summary><b>Мои правила и обратна връзка</b> · ${num(book.entries.length)}</summary>
     <p>Използват се за нови планове, текстове и проверки. Новите страници и анализът на лендинги четат общите бележки на профила. Изтеклите записи остават за справка.</p>
     ${book.entries.map((x,i)=>`<div class="am-note" style="overflow-wrap:anywhere"><div class="row spread"><b>${esc(kinds[x.kind])} · ${esc(scope(x))}</b>
       ${admin?`<button class="btn sm" type="button" data-edit-rule="${i}">Промени</button>`:""}</div>
       <p>${esc(x.kind==="entry"?(k.entryAds?.find(a=>a.id===x.text)?.name||"Реклама")+" · "+x.text:x.text)}</p><span class="muted">${esc(x.updated)}${x.until?(active(x)?" · валидно до ":" · изтекло на ")+esc(x.until):""}</span></div>`).join("")||"Добави факт, възражение, ограничение или хипотеза за следващ тест."}
   </details>
   ${methodCard(k.method)}
  </section>`;
}

export function editRule(ov,E,x=null,idea=null) {
  if(!E.admin||!ov.knowledge)return;
  const {book,kinds,today}=ov.knowledge;
  const account=E.st.acc;
  const scope=x?.adset_id||idea?.adset_id||"";
  const sets=[...ov.adsets];
  if(scope&&!sets.some(v=>v.id===scope))sets.push({id:scope,name:idea?.adset_name||"Група "+scope});
  const d=E.dialog(`<form method="dialog" class="mh"><h2>${x?"Промени правило":"Запомни за следващия път"}</h2><button class="iconbtn" aria-label="Затвори">✕</button></form>
   <form class="mb stack" id="kmForm">
   ${idea?`<span class="small">Обратна връзка за „${esc(idea.angle)}“. Посочи какво да се запази или промени.</span>`:""}
   <label class="am-f">Къде важи<select name="scope"><option value="">Целият профил</option>${sets.map(a=>`<option value="${esc(a.id)}"${a.id===scope?" selected":""}>${esc(a.name)} · ${esc(a.campaign||a.id)}</option>`).join("")}</select></label>
   <label class="am-f">Вид<select name="kind">${Object.entries(kinds).map(([key,label])=>`<option value="${esc(key)}"${key===(x?.kind||(idea?"avoid":"fact"))?" selected":""}>${esc(label)}</option>`).join("")}</select></label>
   <label class="am-f" id="kmAdField">Реклама<select name="entryAd"><option value="">Избери реклама</option>
     ${[...(ov.knowledge.entryAds||[])].sort((a,b)=>Number(b.on)-Number(a.on)).map(a=>`<option value="${esc(a.id)}"${x?.kind==="entry"&&x.text===a.id?" selected":""}>${a.on?"● ":""}${esc(a.name)} · ${esc(a.group)} · ${esc(a.id)}</option>`).join("")}</select></label>
   <label class="am-f">Бележка<textarea rows="3" name="text" required minlength="3" maxlength="360" placeholder="Например как трябва да изглежда реалната опаковка">${esc(x?.text||"")}</textarea></label>
   <span class="small muted" id="kmHint"></span>
   <label class="am-f">Важи до края на деня по софийско време (по избор)<input type="date" name="until" min="${esc(today)}" value="${esc(x?.until||"")}"></label>
   <span class="small muted">Не въвеждай лични данни или ключове. Бележките се виждат от екипа и се подават на AI за съответния профил.</span>
   <div role="alert" class="err small" id="kmError"></div>
   </form><div class="mf">${x?'<button class="btn" type="button" id="kmDelete">Изтрий</button>':""}<button class="btn primary" type="submit" form="kmForm" id="kmSubmit">Запази в паметта</button></div>`);
  const f=d.querySelector("#kmForm"),a=f.elements;
  function hint(){
    const ban=a.kind.value==="ban",entry=a.kind.value==="entry";
    a.entryAd.disabled=!entry;
    a.entryAd.required=entry;
    a.scope.disabled=entry;
    a.text.disabled=entry;
    a.text.parentElement.style.display=entry?"none":"";
    a.scope.parentElement.style.display=entry?"none":"";
    a.entryAd.parentElement.style.display=entry?"":"none";
    if(entry){
      d.querySelector("#kmHint").textContent="Изключва автоматично спиране и замяна. Няма да се отчита допълнителна продажба. По желание задай краен срок.";
      return;
    }
    a.text.maxLength=ban?100:360;
    d.querySelector("#kmHint").textContent=ban?"Въведи една точна фраза до 100 знака. Проверява се в рекламните текстове, без значение от регистъра.":"До 360 знака. За различни продукти и пазари избирай конкретната рекламна група.";
  }
  a.kind.onchange=hint;hint();
  let waiting=false;
  async function save(action){
    if(waiting)return;
    const buttons=d.querySelectorAll("button");
    waiting=true;buttons.forEach(b=>b.disabled=true);
    try {
      const result=await api("/api/ads/auto/memory",{method:"POST",body:{account,revision:book.revision,id:x?.id,action,kind:a.kind.value,text:a.kind.value==="entry"?a.entryAd.value:a.text.value,adset_id:a.kind.value==="entry"?"":a.scope.value,until:a.until.value}});
      d.close();
      if(account!==E.st.acc||E.st.tab!=="avtopilot")return;
      ov.knowledge.book=result.book;
      document.getElementById("knowledge").outerHTML=knowledgeCard(ov,E.admin);
      bindKnowledge(ov,E);document.getElementById("kmNotes").open=true;
      if(a.kind.value==="entry"&&document.getElementById("kmEntry"))document.getElementById("kmEntry").open=true;
      E.toast(action==="remove"?"Бележката е изтрита.":"Запазено за следващите задачи.");
    } catch(e) {d.querySelector("#kmError").textContent=e.message;}
    finally {waiting=false;buttons.forEach(b=>b.disabled=false);}
  }
  f.onsubmit=e=>{e.preventDefault();return save("save");};
  if(x)d.querySelector("#kmDelete").onclick=()=>{if(confirm("Да изтрия ли тази бележка от паметта?"))return save("remove");};
}

export function bindKnowledge(ov,E) {
  if(!ov.knowledge)return;
  const root=document.getElementById("knowledge");
  const add=root.querySelector("#kmAdd");
  if(add)add.onclick=()=>editRule(ov,E);
  for(const b of root.querySelectorAll("[data-edit-rule]"))b.onclick=()=>editRule(ov,E,ov.knowledge.book.entries[Number(b.dataset.editRule)]);
  const filter=root.querySelector("#kmFilter");
  if(!filter)return;
  const more=root.querySelector("#kmMore");
  let limit=4;
  const paint=()=>{
    const rows=ov.knowledge.lessons.filter(x=>!filter.value||x.state===filter.value);
    root.querySelector("#kmRows").innerHTML=rows.slice(0,limit).map(row).join("")||"Няма наблюдения от този вид.";
    more.hidden=limit>=rows.length;
  };
  filter.onchange=()=>{limit=4;paint();};more.onclick=()=>{limit+=4;paint();};paint();
}
