import {api,esc,num,when} from "./app.js";

const repeat=x=>x.imagePeers||x.textPeers||x.themePeers;
const filters={
  any:["Всички реклами",()=>true],
  reviewed:["С AI анализ",x=>!!(x.observed||x.reviewed)],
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
// A freshly rendered card can rejoin an in-flight request after filtering or
// comparison. The stored result itself always comes from the current account.
const analyses=new WeakMap();
function reviewText(value){
  if(typeof value!=="string")return "";
  return value.slice(0,600)
    .replace(/(?:https?:\/\/|www\.|data:|blob:|bearer\s+|sk-|(?:access[_-]?token|api[_-]?key|token)\s*[:=]\s*)\S+|[\w-]{35,}/gi,"")
    .trim();
}
const eligible=x=>!x.mixed&&["Банер","Видео"].includes(x.format)&&/^\d{3,30}$/.test(x.id);
const isVideo=x=>x.format==="Видео";
const retry='<button type="button" class="btn sm" data-vm-check>Провери отново</button>';
function reviewMarkup(x,r,admin) {
  const video=isVideo(x);
  if(r.review){
    const v=r.review;
    if(v.kind!==(video?"frames":"image")||v.frames!==(video?3:1)||!reviewText(v.scene))throw new Error();
    const at=typeof v.at==="string"&&Number.isFinite(Date.parse(v.at))?" · "+esc(when(v.at)):"";
    const source=video?"3 кадъра от първите 3 секунди · без звук":"Изображение от Meta";
    return `<div class="vm-proof">${source}${at}</div>
      <dl>${line("Сцена",reviewText(v.scene))}${line("Композиция",reviewText(v.layout))}
      ${line("Цветове",Array.isArray(v.colors)?v.colors.slice(0,8).map(reviewText).filter(Boolean):[])}
      ${line("Какво привлича погледа",reviewText(v.hook))}${line("Четливост на телефон",reviewText(v.readability))}</dl>
      ${reviewText(v.improvement)?`<p class="vm-test"><b>Идея за тест</b> ${esc(reviewText(v.improvement))}</p>`:""}`;
  }
  if(!admin||r.canAnalyze!==true){
    const note=admin?reviewText(r.reason)||"Няма достъпен материал за анализ.":"Няма запазен анализ. Само собственикът може да го стартира.";
    return `<p class="pd-detail">${esc(note)}</p>`;
  }
  return `<p class="pd-detail">За анализа изпращаме на Claude ${video?"три кадъра от първите 3 секунди на видеото, без звук":"изображението от Meta"}. Заявката може да се таксува. Рекламата остава непроменена.</p>
    <button class="btn sm" type="button" data-vm-run>${video?"Анализирай кадрите с AI":"Анализирай изображението с AI"}</button>`;
}
function bindReview(entry,x,E,account,root){
  const box=entry.querySelector("[data-vm-result]");
  if(!box)return;
  const ad=x.id,key=account+"/"+ad;
  if(!analyses.has(E.st))analyses.set(E.st,new Map());
  const pending=analyses.get(E.st);
  const live=()=>E.st.acc===account&&document.getElementById("vm-panel")===root&&root.contains(box);
  let busy=false,ready=false;
  async function load(generate=false){
    if(!live()||!entry.open||busy||generate&&(!E.admin||!ready))return;
    busy=true;ready=false;
    box.setAttribute("aria-busy","true");
    const joined=pending.get(key);
    box.textContent=generate||joined?"AI анализът се подготвя…":"Проверявам за запазен анализ…";
    let task;
    try{
      task=joined||(generate?api("/api/visual-review",{method:"POST",body:{account,ad}}):
        api("/api/visual-review?"+new URLSearchParams({account,ad})));
      if(generate&&!joined)pending.set(key,task);
      const r=await task;
      if(!live())return;
      if(r?.account!==account||r.ad!==ad||((generate||joined)&&!r.review))throw new Error();
      box.innerHTML=reviewMarkup(x,r,E.admin);
      x.reviewed=!!r.review;
      if(!r.review)delete x.observed;
      const badge=entry.querySelector("[data-vm-badge]");
      if(badge)badge.hidden=!x.reviewed;
      const run=box.querySelector("[data-vm-run]");
      if(run){
        ready=true;
        run.onclick=()=>load(true);
      }
    }catch(error){
      if(!live())return;
      const msg=generate||joined?reviewText(error.message)||"Анализът не е потвърден. Провери за запазен резултат.":"Запазеният анализ не се зареди.";
      box.innerHTML=`<p class="pd-caution">${esc(msg)}</p>${retry}`;
      box.querySelector("[data-vm-check]").onclick=()=>load();
    }finally{
      if(generate&&!joined&&pending.get(key)===task)pending.delete(key);
      busy=false;
      if(live())box.setAttribute("aria-busy","false");
    }
  }
  entry.ontoggle=()=>{if(entry.open)return load()};
  if(entry.open)load();
}
function card(x,byId,account){
  const pair=(label,count,id)=>!count?"":`<div>${label} · ${num(count)} други
    ${byId.has(id)?`<button class="pd-link" type="button" data-vm-peer="${esc(id)}">Сравни с № ${esc(id)} →</button>`:""}</div>`;
  return `<details class="vm-ad" data-vm-id="${esc(x.id)}">
    <summary><span><b>${esc(x.name||"Реклама № "+x.id)}</b>
    <small>${esc(x.market||"Неясен пазар")}${x.inferred?" (по име или адрес)":""} · ${esc(x.page||"Неясна страница")} · № ${esc(x.id)}</small></span>
    <span class="vm-type">${esc(x.format)}<span data-vm-badge${x.observed||x.reviewed?"":" hidden"}> · AI</span></span>
    <span class="vm-tags">${x.imagePeers?'<em>Снимка</em>':""}${x.textPeers?'<em>Текст</em>':""}${x.themePeers?'<em>Тема</em>':""}${!repeat(x)?"—":""}</span></summary>
    <div class="vm-body">
      ${repeat(x)?`<div class="vm-pairs">${pair("Еднаква снимка",x.imagePeers,x.exampleImage)}${pair("Близък текст",x.textPeers,x.exampleText)}${pair("Същата тема",x.themePeers,x.exampleTheme)}</div>`:""}
      ${x.mixed?'<p class="pd-detail">Запазеният текст може да е само за един вариант или карта. Снимките на тези реклами не се сравняват.</p>':""}
      ${account&&eligible(x)?`<section class="vm-review"><h3>AI анализ на ${isVideo(x)?"видеото":"изображението"}</h3>
        <div data-vm-result role="status" aria-live="polite"></div></section>`:""}
      <h3>По рекламния текст и темата</h3>
      <dl>
        ${line(x.plannedHook?"Начало по задание":"Начало на текста",x.hook,"Няма записан текст")}
        ${line("Заглавие",x.title)}
        ${isVideo(x)?line("Запис за първите 3 секунди",x.firstSeconds):""}
        ${line("Суми в текста",x.amounts,"Няма изписана сума с валута")}
        ${line("Записана тема",x.angle)}
        ${line("Спомената аудитория",x.audience,"Няма разпознати думи")}
        ${line("Затруднение в текста",x.problem,"Няма разпознати думи")}
        ${line("Емоция в текста или темата",x.emotion,"Няма разпознати думи")}
      </dl>
      ${x.brief?`<h3>По задание за банера</h3><dl>
        ${line("Сцена",x.scene)}${line("Подход",x.pattern)}${line("Композиция",x.layout,"Неуточнена")}
        ${line("Цветове",x.colors,"Неуточнени")}${line("Настроение",x.mood)}${line("Надпис",x.overlay)}
      </dl>`:x.format!=="Видео"?'<p class="pd-detail">Няма задание, свързано с точната снимка.</p>':""}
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
    <p class="pd-detail">Отвори банер или видео, за да видиш запазения AI анализ. Нов анализ се прави само по заявка на собственика.</p>
    <div class="vm-stats">${stats("Еднаква снимка",x=>x.imagePeers)}${stats("Близък текст",x=>x.textPeers)}
      ${stats("Обща тема",x=>x.themePeers)}${stats("Свързано задание",x=>x.brief)}</div>
    <details class="vm-help"><summary>Как се откриват повторенията?</summary>
      <p>Еднаквите снимки се разпознават по идентификатора на изображението в Meta. За близки текстове сравняваме поредици от три думи при поне осем думи в текста. Прагът е 72% общи поредици спрямо всички различни поредици. Темите се сравняват по записаните им имена. Смесени пазари и реклами без сигурна страница остават извън сравнението.</p>
      <p>AI анализът разглежда самото изображение или отделни кадри от началото на видеото. Показваме го отделно от заданието и от думите в рекламата. Изписаните суми може да включват и доставка.</p>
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
export function bindVisualMemory(memory,E){
  const root=document.getElementById("vm-panel");
  if(!root||!memory?.items?.length)return;
  const get=id=>root.querySelector("#vm-"+id), market=get("market"), filter=get("type"), search=get("search");
  const rows=get("rows"),more=get("more"),back=get("back"),count=get("count");
  const all=memory.items,byId=new Map(all.map(x=>[x.id,x]));
  const account=E?.st?.acc;
  let limit=batch;
  function show(pair=null){
    const query=search.value.trim().toLowerCase();
    const chosen=pair||all.filter(x=>(!market.value||x.market===market.value)&&filters[filter.value][1](x)&&
      (!query||[x.name,x.id,x.page,x.hook,x.title,x.angle,x.scene,x.pattern,...x.colors,...x.layout,...x.emotion,...x.audience,...x.problem,...x.amounts].join(" ").toLowerCase().includes(query)));
    rows.innerHTML=chosen.slice(0,limit).map(x=>card(x,byId,account)).join("");
    count.textContent=pair?"Двете избрани реклами":chosen.length?"Показани "+Math.min(chosen.length,limit)+" от "+chosen.length:"Няма реклами по тези условия.";
    back.hidden=!pair;more.hidden=!!pair||limit>=chosen.length;
    for(const entry of rows.querySelectorAll("[data-vm-id]")){
      if(pair)entry.open=true;
      const item=byId.get(entry.dataset.vmId);
      if(account&&item&&eligible(item))bindReview(entry,item,E,account,root);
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
