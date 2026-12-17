// Display only proposed/approved lessons. Changes refer to a reviewed version
// of one record. A failed operation is never retried by the page.
const actionNames={approve:"Одобри",reject:"Отхвърли",remove:"Премахни",pause:"Спри тренировките",resume:"Включи тренировките"};
const confirmation={
  approve:"Агентът ще използва правилото от следващия подходящ разговор.",
  reject:"Това предложение ще отпадне. Текущият сценарий остава същият.",
  remove:"Правилото ще отпадне от следващия подходящ разговор.",
  pause:"Вечерните тренировки ще спрат. Одобрените правила остават активни.",
  resume:"Тренировките ще се провеждат всяка вечер от 21:30 ч. и ще използват до 9 AI заявки."
};
const success={
  approve:"Правилото е одобрено.",reject:"Предложението е отхвърлено.",remove:"Правилото е премахнато.",
  pause:"Вечерните тренировки са спрени.",resume:"Вечерните тренировки са включени."
};
export async function mountLearning(root,{request,esc,refresh}){
  const host=document.createElement("div");
  host.className="stack";
  root.replaceChildren(host);
  const mounted=()=>host.parentNode===root && host.isConnected;
  let rows=[],pending=false;
  const actions=row=>{
    const i=rows.push(row)-1;
    return '<div class="co-actions" data-choice="'+i+'">'+row.choices.filter(k=>Object.hasOwn(actionNames,k)).map(k=>
      '<button type="button" class="btn sm'+(k==="approve"?" primary":"")+'" data-change="'+k+'">'+actionNames[k]+'</button>'
    ).join("")+'</div>';
  };
  const entry=row=>{
    const day=row.day?row.day.split("-").reverse().join("."):"";
    const tag=[row.label,row.exercise?"Тренировка":"Разговор",day].filter(Boolean).join(" · ");
    const unavailable=!row.text?"Скрит текст. Може да съдържа лични данни.":row.text;
    return `<article class="co-item stack">
      <div class="co-muted">${esc(tag)}</div>
      <strong>${esc(unavailable)}</strong>
      ${row.why?'<div class="co-muted">'+esc(row.why)+'</div>':""}
      ${row.text && row.choices.includes("reject") && !row.choices.includes("approve")?'<div class="co-muted">Правилото вече е активно.</div>':""}
      ${actions(row)}</article>`;
  };
  function render({night,proposals,active},message,showActive){
    rows=[];
    host.innerHTML=`
      <section class="co-panel stack">
        <div class="co-row"><strong>За одобрение · ${proposals.length}</strong><button class="btn sm" type="button" data-load>Обнови</button></div>
        <div role="status" class="co-muted">${esc(message)}</div>
        ${proposals.length?proposals.map(entry).join(""):'<div class="co-muted">Няма нови предложения. Тук ще виждаш уроците от разговорите и вечерните тренировки.</div>'}
      </section>
      <details class="co-panel" data-active ${showActive?"open":""}>
        <summary>Активни правила · ${active.length}</summary>
        <div class="stack">${active.length?active.map(entry).join(""):'<div class="co-muted">Още няма одобрени правила.</div>'}</div>
      </details>
      <section class="co-panel stack">
        <div class="co-row"><strong>Вечерна тренировка · ${night.enabled?"21:30 ч.":"спряна"}</strong>${actions(night)}</div>
        <div class="co-muted">Агентът упражнява три реплики с примерни клиенти. Това използва до 9 AI заявки на вечер. Всеки нов урок чака твоето одобрение.</div>
        ${night.summary?'<div>'+esc(night.summary)+'</div>':""}
        ${night.expired?'<div class="co-muted">Срокът от 48 часа за последното предложение изтече.</div>':""}
      </section>`;
  }
  function failed(message){
    host.innerHTML='<div class="co-panel co-error" role="alert">'+esc(message)+' <button type="button" class="btn" data-load>Обнови списъка</button></div>';
  }
  async function load(message="",showActive=false){
    pending=true;
    host.innerHTML='<div class="co-panel" role="status">Зареждам правилата…</div>';
    try{
      const data=await request({action:"learning"});
      if(mounted())render(data,message,showActive);
    }catch(e){if(mounted())failed([message,e.message].filter(Boolean).join(" "))}
    finally{pending=false}
  }

  host.onclick=async event=>{
    const button=event.target.closest("button");
    if(!button || !host.contains(button) || !mounted() || pending)return;
    if(button.hasAttribute("data-load"))return load();
    const area=button.closest("[data-choice]");
    if(!area)return;
    const row=rows[Number(area.dataset.choice)];
    const kind=button.dataset.change||button.dataset.accept;
    if(button.hasAttribute("data-back")){
      area.querySelector("[data-confirm]").remove();
      for(const b of area.children)b.hidden=false;
      area.querySelector("button")?.focus();
      return;
    }
    if(!row?.choices.includes(kind) || !Object.hasOwn(actionNames,kind))return;
    if(button.dataset.change){
      for(const b of area.children)b.hidden=true;
      area.insertAdjacentHTML("beforeend",`<div class="stack" data-confirm>
        <span>${confirmation[kind]}</span><div class="co-actions">
        <button class="btn sm primary" type="button" data-accept="${kind}">Потвърди</button>
        <button class="btn sm" type="button" data-back>Назад</button></div></div>`);
      area.querySelector("[data-accept]").focus();
      return;
    }
    pending=true;
    host.querySelectorAll("button").forEach(b=>b.disabled=true);
    button.textContent="Записвам…";
    const showActive=host.querySelector("[data-active]").open;
    try{
      const result=await request({action:"learningChange",kind,id:row.id,version:row.version});
      if(!result?.changed)throw Error("Няма потвърждение за промяна.");
    }catch(e){
      if(mounted())failed(e.message);
      pending=false;
      return;
    }
    if(mounted())await load(success[kind],showActive);
    await refresh?.();
  };
  return load();
}
