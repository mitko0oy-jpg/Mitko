import {api,esc,eur,num,shell} from "./app.js";
import {openRedirect} from "./waybill.js";

const $=id=>document.getElementById(id);
const groups={all:"Всички",match:"За пренасочване",call:"За обаждане",wait:"Изчакваме",check:"За проверка"};
const names={econt:"Еконт",speedy:"Спиди",gls:"GLS",sameday:"Sameday",boxnow:"BOX NOW"};
const outcomes={will_pickup:"Ще я вземе",already_picked:"Казва, че е взета",refuse:"Отказ по телефона",
  redirect:"Иска друг адрес",someone_else:"Ще я вземе друг човек",busy:"Зает",wrong_number:"Грешен номер",
  wrong_person:"Друг човек",do_not_call:"Без обаждания",needs_human:"Иска оператор",no_answer:"Без отговор",
  voicemail:"Гласова поща",no_conversation:"Няма разговор",unknown:"Неясен резултат"};
const clock=v=>v ? new Intl.DateTimeFormat("bg-BG",{timeZone:"Europe/Sofia",day:"2-digit",month:"2-digit",hour:"2-digit",minute:"2-digit"}).format(new Date(v)) : "няма данни";
const order=(id,no)=>`<a href="/poruchka/?id=${Number(id)}" target="_blank" rel="noopener">№ ${esc(no)} ↗</a>`;
let rows=[],filter="all",pending=false,last=0;
function notify(text){
  $("notice").textContent=text;
  $("notice").hidden=!text;
}
function render(){
  const q=$("query").value.trim().toLowerCase();
  const base=rows.filter(r=>(!$("carrier").value||r.courier===$("carrier").value||($("carrier").value==="other"&&!["econt","speedy"].includes(r.courier)))&&
    (!q||[r.trackingNo,r.orderNo,r.city,r.shop].join(" ").toLowerCase().includes(q)));
  const list=key=>key==="all"?base:base.filter(x=>x.group===key);
  $("pwQueue").innerHTML=Object.entries(groups).map(([k,t])=>`<button type="button" data-key="${k}" aria-pressed="${k===filter}">${t} <b>${num(list(k).length)}</b></button>`).join("");
  const shown=list(filter);
  $("list").innerHTML=shown.map(r=>`<article class="pw-row" data-group="${esc(r.group)}">
    <div><div class="pw-day">Ден ${num(r.day)}</div><small>${esc(names[r.courier] || r.courier || "Друг куриер")}</small></div>
    <div><strong>${order(r.id,r.orderNo)}</strong> · ${esc(r.city)}<small>${esc(r.shop)}</small><small>Товарителница ${esc(r.trackingNo || "—")}</small></div>
    <div><strong>${outcomes[r.outcome] || groups[r.group]}</strong><div>${esc(r.why)}</div>
      ${r.calledAt ? `<small>Разговор · ${clock(r.calledAt)}</small>` : ""}
      <small>${r.trackingError?"Нужна е проверка при куриера":"Данни от "+clock(r.trackedAt)}</small></div>
    ${r.manualOnly ? `<a class="btn" href="/poruchka/?id=${r.id}">Виж поръчката</a>` : `<button class="btn${r.group==="match"?" primary":""}" type="button" data-check="${r.id}" ${pending?"disabled":""}>${r.group==="match"?"Търси съвпадение":"Провери пратката"}</button>`}
  </article>`).join("") || `<div class="card">${rows.length?"Няма пратки по тези филтри.":"Няма пратки, които чакат от поне 5 дни или са отказани по телефона."}</div>`;
}
async function load(){
  const n=++last;
  $("reload").disabled=true;
  try {
    const data=await api("/api/pickup-watch");
    if(n!==last)return;
    rows=data.rows;
    $("asof").textContent="Към "+clock(data.now);
    render();
  } catch(e) {
    if(n!==last)return;
    rows=[];
    $("pwQueue").innerHTML="";
    $("list").innerHTML=`<div role="alert" class="card err">${esc(e.message)} Обнови списъка.</div>`;
  } finally {if(n===last)$("reload").disabled=false;}
}
function speedyRequest(r,m){
  return `Здравейте, като подател моля да проверите дали пратка № ${r.trackingNo} още е налична за пренасочване към друг получател в ${m.city} (${m.destination}). Наложеният платеж е ${eur(r.cod,true)}. Преди да заявим услугата, моля да потвърдите цената, срока, как да подадем данните на новия получател и как ще получим новия номер на товарителница.`;
}
function choices(o,r){
  const d=document.createElement("dialog");
  d.className="modal";
  const speedy=r.courier==="speedy";
  const has=r.matches.length>0;
  d.innerHTML=`<form method="dialog" class="mh"><h2>${esc(names[r.courier] || r.courier || "Друг куриер")} · № ${esc(r.orderNo)}</h2><button class="iconbtn" aria-label="Затвори">×</button></form>
    <div class="mb pw-choice"><b>Пратката е в офиса · ${eur(r.cod,true)}</b>
    <div>${r.lines.map(esc).join(" · ")}</div>
    ${has?`<div>Подходящи нови поръчки · ${num(r.matches.length)}</div>
      <p class="pw-caution">Провери дали в пратката няма фактура или данни на стария получател и дали сумата още не е платена.</p>
      ${speedy?'<p>Спиди издава нова платена товарителница. Първо потвърди условията с куриера. Този преглед не запазва поръчката и не изпраща заявка.</p>':""}
      ${r.matches.map((m,i)=>`<details ${i===0?"open":""}><summary>№ ${esc(m.number)} · ${esc(m.city)} · ${esc(m.destination)}</summary>
        <p>${esc(m.shop)} · ${order(m.id,m.number)}</p>
        ${speedy?`<label>Запитване до Спиди<textarea readonly>${esc(speedyRequest(r,m))}</textarea></label>
          <div class="pw-end"><button class="btn" type="button" data-copy>Копирай запитването</button>
          <a target="_blank" rel="noopener noreferrer" href="https://www.speedy.bg/bg/contact-us">Контакти със Спиди ↗</a></div>
          <small>Преди заявка провери отново двете поръчки. Не изпращай втори пакет. След потвърждение свери новата товарителница, получателя и сумата.</small>`:""}
        </details>`).join("")}`:'<p>Няма потвърдена нова поръчка със същото съдържание и сума. Пратката остава в списъка.</p>'}
    </div><form class="mf" method="dialog"><button class="btn">Затвори</button>
    ${!speedy&&has?'<button class="btn primary" type="button" data-econt>Към пренасочване с Еконт</button>':""}</form>`;
  document.body.append(d);
  d.onclose=()=>d.remove();
  for(const b of d.querySelectorAll("[data-copy]"))b.onclick=async()=>{
    const box=b.closest("details").querySelector("textarea");
    try{await navigator.clipboard.writeText(box.value);b.textContent="Копирано"}
    catch{box.select();b.textContent="Копирай маркирания текст"}
  };
  const button=d.querySelector("[data-econt]");
  if(button)button.onclick=async()=>{
    button.disabled=true;
    d.close();
    try {await openRedirect(o.id)} catch(e){notify(e.message)} finally {await load()}
  };
  d.showModal();
}
async function inspect(o,b){
  if(pending||!o)return;
  pending=true;last++;$("reload").disabled=true;b.textContent="Проверявам…";b.disabled=true;notify("");
  try {
    const match=o.group==="match";
    const data=await api("/api/pickup-watch",{method:"POST",body:{action:match?"match":"check",id:o.id,stay:o.stay,trackingNo:o.trackingNo,courier:o.courier}});
    if(!data.available)notify("Статусът е променен. Пратката вече не чака в офиса.");
    else if(match)choices(o,data.result);
    else notify("Куриерът потвърди, че пратка № "+o.trackingNo+" още е в офиса.");
  } catch(e){notify(e.message)}
  finally{pending=false;await load()}
}
await shell("nevzeti");
$("pwQueue").onclick=e=>{const b=e.target.closest("[data-key]");if(b){filter=b.dataset.key;render()}};
$("query").oninput=$("carrier").onchange=render;
$("reload").onclick=()=>{notify("");return load()};
$("list").onclick=e=>{const b=e.target.closest("[data-check]");if(b)inspect(rows.find(r=>r.id===Number(b.dataset.check)),b)};
const refresh=()=>{if(!document.hidden&&!pending&&!$("reload").disabled&&!document.querySelector("dialog[open]"))load()};
document.addEventListener("visibilitychange",refresh);
setInterval(refresh,60000);
await load();
