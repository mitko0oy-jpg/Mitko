import {esc,num} from "./app.js";

const repeat=x=>x.imagePeers||x.textPeers||x.themePeers;
const filters={
  any:["Всички реклами",()=>true],
  repeat:["С повторения",repeat],
  image:["Еднаква снимка",x=>x.imagePeers],
  text:["Близък текст",x=>x.textPeers],
  theme:["Обща тема",x=>x.themePeers],
  brief:["Свързано задание",x=>x.brief],
  video:["Видео",x=>x.format==="Видео"],
};
const batch=6;
const line=(label,value,unknown="")=>{
  const text=Array.isArray(value)?value.join(", "):value;
  return text||unknown?`<div><dt>${label}</dt><dd>${text?esc(text):`<span class="muted">${unknown}</span>`}</dd></div>`:"";
};
function card(x,byId){
  const pair=(label,count,id)=>!count?"":`<div>${label} · ${num(count)} други
    ${byId.has(id)?`<button class="pd-link" type="button" data-vm-peer="${esc(id)}">Сравни с № ${esc(id)} →</button>`:""}</div>`;
  return `<details class="vm-ad" data-vm-id="${esc(x.id)}">
    <summary><span><b>${esc(x.name||"Реклама № "+x.id)}</b>
    <small>${esc(x.market||"Неясен пазар")}${x.inferred?" (по име или адрес)":""} · ${esc(x.page||"Неясна страница")} · № ${esc(x.id)}</small></span>
    <span class="vm-type">${esc(x.format)}</span>
    <span class="vm-tags">${x.imagePeers?'<em>Снимка</em>':""}${x.textPeers?'<em>Текст</em>':""}${x.themePeers?'<em>Тема</em>':""}${!repeat(x)?"—":""}</span></summary>
    <div class="vm-body">
      ${repeat(x)?`<div class="vm-pairs">${pair("Еднаква снимка",x.imagePeers,x.exampleImage)}${pair("Близък текст",x.textPeers,x.exampleText)}${pair("Същата тема",x.themePeers,x.exampleTheme)}</div>`:""}
      ${x.mixed?'<p class="pd-detail">Запазеният текст може да е само за един вариант или карта. Снимките на тези реклами не се сравняват.</p>':""}
      <dl>
        ${line(x.plannedHook?"Начало по задание":"Начало на текста",x.hook,"Няма записан текст")}
        ${line("Заглавие",x.title)}
        ${x.format==="Видео"?line("Първи 3 секунди",x.firstSeconds,"Няма запис на началните кадри"):""}
        ${line("Суми в текста",x.amounts,"Няма изписана сума с валута")}
        ${line("Записана тема",x.angle)}
        ${line("Спомената аудитория",x.audience,"Няма разпознати думи")}
        ${line("Затруднение в текста",x.problem,"Няма разпознати думи")}
        ${line("Емоция в текста или темата",x.emotion,"Няма разпознати думи")}
      </dl>
      ${x.brief?`<h3>По задание за банера</h3><dl>
        ${line("Сцена",x.scene)}${line("Подход",x.pattern)}${line("Композиция",x.layout,"Неуточнена")}
        ${line("Цветове",x.colors,"Неуточнени")}${line("Настроение",x.mood)}${line("Надпис",x.overlay)}
      </dl>`:x.format!=="Видео"?'<p class="pd-detail">Няма задание, свързано с точната снимка. Композицията и цветовете са неизвестни.</p>':""}
    </div>
  </details>`;
}
export function visualMemoryPanel(memory){
  const items=memory?.items;
  if(!Array.isArray(items)||!items.length)return '<section class="card vm-panel"><h2>Памет за визиите</h2><p class="pd-detail">'+
    (items?"Няма реклами с отчетен разход за периода.":"Данните за визиите не се заредиха.")+'</p></section>';
  const markets=[...new Set(items.map(x=>x.market).filter(Boolean))].sort();
  const stats=(label,test)=>`<div><b>${num(items.filter(test).length)}</b>${label}</div>`;
  return `<section class="card vm-panel" id="vm-panel">
    <div class="pd-heading"><h2>Памет за визиите</h2><span>Последни 90 дни · ${num(items.length)} от ${num(memory.total)} реклами с разход</span></div>
    <p class="pd-detail">Сравняваме реклами за един пазар и страница. Числата показват колко реклами имат поне едно съвпадение.</p>
    <div class="vm-stats">${stats("Еднаква снимка",x=>x.imagePeers)}${stats("Близък текст",x=>x.textPeers)}
      ${stats("Обща тема",x=>x.themePeers)}${stats("Свързано задание",x=>x.brief)}</div>
    <details class="vm-help"><summary>Как се откриват повторенията?</summary>
      <p>Еднаквите снимки се разпознават по идентификатора на изображението в Meta. За близки текстове сравняваме поредици от три думи при поне осем думи в текста. Прагът е 72% общи поредици спрямо всички различни поредици. Темите се сравняват по записаните им имена. Смесени пазари и реклами без сигурна страница остават извън сравнението.</p>
      <p>Сцената и цветовете са по задание. Нямаме пряк анализ на кадрите. Емоциите, аудиторията и затрудненията са ориентири по думи в рекламата. Изписаните суми може да включват и доставка.</p>
      ${memory.total>items.length?'<p>Сравнението обхваща последните 240 реклами с разход.</p>':""}
    </details>
    <div class="vm-filters">
      <select aria-label="Пазар на визията" id="vm-market"><option value="">Всички пазари</option>${markets.map(m=>`<option value="${esc(m)}">${esc(m)}</option>`).join("")}</select>
      <select aria-label="Филтър на визиите" id="vm-type">${Object.entries(filters).map(([id,[label]])=>`<option value="${id}">${label}</option>`).join("")}</select>
      <input type="search" aria-label="Търсене във визиите" id="vm-search" placeholder="Име, номер, страница, тема или дума">
    </div>
    <div class="vm-status"><span id="vm-count" role="status"></span><button type="button" class="pd-link" id="vm-back" hidden>Обратно към списъка</button></div>
    <div id="vm-rows"></div><button id="vm-more" type="button" class="btn sm" hidden>Още реклами</button>
  </section>`;
}
export function bindVisualMemory(memory){
  const root=document.getElementById("vm-panel");
  if(!root||!memory?.items?.length)return;
  const get=id=>root.querySelector("#vm-"+id), market=get("market"), filter=get("type"), search=get("search");
  const rows=get("rows"),more=get("more"),back=get("back"),count=get("count");
  const all=memory.items,byId=new Map(all.map(x=>[x.id,x]));
  let limit=batch;
  function show(pair=null){
    const query=search.value.trim().toLowerCase();
    const chosen=pair||all.filter(x=>(!market.value||x.market===market.value)&&filters[filter.value][1](x)&&
      (!query||[x.name,x.id,x.page,x.hook,x.title,x.angle,x.scene,x.pattern,...x.colors,...x.layout,...x.emotion,...x.audience,...x.problem,...x.amounts].join(" ").toLowerCase().includes(query)));
    rows.innerHTML=chosen.slice(0,limit).map(x=>card(x,byId)).join("");
    count.textContent=pair?"Двете избрани реклами":chosen.length?"Показани "+Math.min(chosen.length,limit)+" от "+chosen.length:"Няма реклами по тези условия.";
    back.hidden=!pair;more.hidden=!!pair||limit>=chosen.length;
    for(const entry of rows.querySelectorAll("[data-vm-id]")){
      if(pair)entry.open=true;
      for(const b of entry.querySelectorAll("[data-vm-peer]"))b.onclick=()=>{
        const a=byId.get(entry.dataset.vmId),other=byId.get(b.dataset.vmPeer);
        if(!a||!other||a.market!==other.market||a.page!==other.page)return;
        show([a,other]);back.focus({preventScroll:true});count.scrollIntoView({block:"center"});
      };
    }
  }
  for(const field of [market,filter,search])field.oninput=()=>{limit=batch;show()};
  more.onclick=()=>{limit+=batch;show()};back.onclick=()=>{show();search.focus({preventScroll:true})};show();
}
