// Only the exercise priority uses the current supervisor filter.
export function mountTraining(view,d,{api,esc,when}) {
  const box=document.createElement("details");
  box.className="card sv-lab";
  box.innerHTML='<summary>Симулатор · България <span class="kc-chip">Сравни два отговора</span></summary><div data-panel></div>';
  const head=view.querySelector(".sv-head");
  if(head) head.after(box); else view.append(box);
  const panel=box.querySelector("[data-panel]");
  const endpoint="/api/calls/training";
  let loaded=false;
  box.ontoggle=async()=>{
    if(!box.open||loaded) return;
    loaded=true;
    panel.textContent="Зареждам упражненията…";
    try{
      const data=await api(endpoint);
      const n=c=>d.problems.find(p=>p.code===c.scenario)?.n||0;
      const cases=data.cases.sort((a,b)=>n(b)-n(a));
      let history=data.history||[];
      const night=data.night;
      const shops=(data.catalogs||[]).map(x=>`<div class="sv-by"><b>${esc(x.name)}</b> · ${x.blocked?"Цените чакат сверяване":x.checked?"Проверено "+esc(when(new Date(x.checked).toISOString()))+" · "+esc(x.version):"Начален каталог · чака първа проверка"}</div>`).join("");
      panel.innerHTML=`<div class="sv-note"><b>Изходящи обаждания · 10:00–19:00 ч. всеки ден</b>
        ${night?`<p>Вечерна тренировка · ${night.enabled?"21:30 ч. българско време":"на пауза"} · активни уроци ${esc(night.active)}</p>
        <p>${esc(night.last||"Първият отчет ще се появи след тренировката.")}</p>
        <p>${esc(({pending:"Чака одобрение",approved:"Одобрено",rejected:"Отказано",removed:"Премахнато"})[night.status]||"")} · Telegram /tren за преглед на уроците · ${night.enabled?"/tren_off за пауза":"/tren_on за включване"}</p>
        <div class="sv-by">До 9 AI заявки на вечер. Урок се предлага при 3 успешни проверки и по-добър резултат от текущия сценарий.</div>`:""}</div><h3>Продукти и оферти</h3>${shops}<p class="sv-by">Проверка на публикуваните версии на всеки 15 минути. Вече направените поръчки запазват записаните суми.</p><p>Текстова симулация по българските сценарии с примерни клиенти. При потвърждение се тества разделът за трудни ситуации. Гласът и действията по поръчки не се тестват.</p>
        <div class="sv-by">Подредено по сигналите за избрания период и магазин. Тестовете са общи за България.</div>
        <label>Ситуация<select data-case>${cases.map(c=>`<option>${esc(c.title)} · ${esc(c.agent)}${n(c)?' · '+n(c)+' сигнала':''}</option>`).join("")}</select></label>
        <label>Клиентът казва<select data-line></select></label>
        <div class="sv-note" data-rule></div>
        <div class="sv-row"><button type="button" class="btn primary" data-run>Сравни A и B</button><div class="sv-by">3 AI заявки на тест · използват кредити. Без обаждане и без промяна на работещия сценарий.</div></div>
        <div role="status" data-status></div><div data-result></div><div data-log></div>`;
      const get=k=>panel.querySelector("[data-"+k+"]");
      const sel=get("case"),line=get("line"),run=get("run");
      const current=()=>cases[sel.selectedIndex];
      const describe=r=>{
        const answer=(name,ok,s)=>`<div class="sv-example"><b>${name}</b> <span class="kc-chip ${ok?"":"warn"}">${ok?"Покрива критерия":"Има пропуск"}</span><p>${esc(s)}</p></div>`;
        return `<div class="sv-by">${esc(when(new Date(r.at).toISOString()))} · ${r.source==="night"?"вечерна тренировка":"ръчен тест"} · оценка от AI</div>
          <div class="kc-grid">${answer("A · По сценария",r.passA,r.a)}${answer("B · С урока",r.passB,r.b)}</div>
          <p>${esc(r.reason)}</p><p><b>Примерна реплика</b> „${esc(r.example)}“</p>`;
      };
      function render(){
        const c=current();
        const results=history.filter(r=>r.scenario===c.scenario);
        const latest=c.lines.map((_,i)=>results.find(r=>r.variant===i)).filter(Boolean);
        const hit=results.find(r=>r.variant===line.selectedIndex);
        get("status").textContent="";
        get("result").innerHTML=hit?describe(hit):"<p>Тази реплика още няма резултат в историята.</p>";
        get("log").innerHTML=`<p class="sv-by">Проверени реплики по темата · ${latest.length} от ${c.lines.length}. Покриват критерия A · ${latest.filter(r=>r.passA).length}, B · ${latest.filter(r=>r.passB).length}. Брои се последният тест за всяка реплика. Това не измерва продажби.</p>
          <details class="sv-item"><summary>Последни тестове за България · ${history.length} от максимум 30</summary>
          ${history.map(r=>{const x=cases.find(t=>t.scenario===r.scenario);return x?`<details class="sv-item"><summary>${esc(x.agent)} · ${esc(x.lines[r.variant])}</summary>${describe(r)}</details>`:""}).join("")}</details>`;
      }
      sel.onchange=()=>{
        const c=current();
        line.innerHTML=c.lines.map(s=>`<option>${esc(s)}</option>`).join("");
        const next=c.lines.findIndex((_,i)=>!history.some(r=>r.scenario===c.scenario&&r.variant===i));
        line.selectedIndex=Math.max(0,next);
        get("rule").textContent="Урок за вариант B · "+c.lesson;
        render();
      };
      line.onchange=render;
      sel.onchange();
      run.onclick=async()=>{
        if(run.disabled)return;
        run.disabled=sel.disabled=line.disabled=true;
        get("status").textContent="Сравнявам репликите без да показвам на оценяващия кой вариант е нов…";
        try{
          const r=await api(endpoint,{method:"POST",body:{scenario:current().scenario,variant:line.selectedIndex}});
          history=[r,...history].slice(0,30);
          render();
        }catch(e){get("status").textContent=e.message}
        finally{run.disabled=sel.disabled=line.disabled=false}
      };
    }catch(e){panel.textContent=e.message+" Затвори и отвори отново за нов опит.";loaded=false}
  };
}
