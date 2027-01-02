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
let rows=[],filter="all",pending=false,last=0,heldIds=new Set();
const groupName=(key,courier)=>key==="match"&&courier==="speedy"?"За преизпращане":groups[key];
function notify(text){
  $("notice").textContent=text;
  $("notice").hidden=!text;
}
function render(){
  $("spPanel").hidden=!["","speedy"].includes($("carrier").value);
  const q=$("query").value.trim().toLowerCase();
  const visibleRows=rows.filter(r=>!heldIds.has(r.id));
  const base=visibleRows.filter(r=>(!$("carrier").value||r.courier===$("carrier").value||($("carrier").value==="other"&&!["econt","speedy"].includes(r.courier)))&&
    (!q||[r.trackingNo,r.orderNo,r.city,r.shop].join(" ").toLowerCase().includes(q)));
  const list=key=>key==="all"?base:base.filter(x=>x.group===key);
  $("pwQueue").innerHTML=Object.keys(groups).map(k=>`<button type="button" data-key="${k}" aria-pressed="${k===filter}">${groupName(k,$("carrier").value)} <b>${num(list(k).length)}</b></button>`).join("");
  const shown=list(filter);
  $("list").innerHTML=shown.map(r=>`<article class="pw-row" data-group="${esc(r.group)}">
    <div><div class="pw-day">Ден ${num(r.day)}</div><small>${esc(names[r.courier] || r.courier || "Друг куриер")}</small></div>
    <div><strong>${order(r.id,r.orderNo)}</strong> · ${esc(r.city)}<small>${esc(r.shop)}</small><small>Товарителница ${esc(r.trackingNo || "—")}</small></div>
    <div><strong>${outcomes[r.outcome] || groupName(r.group,r.courier)}</strong><div>${esc(r.why)}</div>
      ${r.calledAt ? `<small>Разговор · ${clock(r.calledAt)}</small>` : ""}
      <small>${r.trackingError?"Нужна е проверка при куриера":"Данни от "+clock(r.trackedAt)}</small></div>
    <div class="pw-row-actions">${r.manualOnly ? `<a class="btn" href="/poruchka/?id=${Number(r.id)}">Виж поръчката</a>` : `<button class="btn${r.group==="match"?" primary":""}" type="button" data-check="${Number(r.id)}" ${pending?"disabled":""}>${r.group==="match"?"Търси съвпадение":"Провери пратката"}</button>`}
    ${canTest&&r.pilotEligible&&[5,6,7].includes(r.day)?`<button type="button" class="btn link" data-pilot="${Number(r.id)}">Тест с Елена</button>`:""}</div>
  </article>`).join("") || `<div class="card">${!visibleRows.length&&heldIds.size?"Няма други пратки за преглед.":visibleRows.length?"Няма пратки по тези филтри.":"Няма пратки, които чакат от поне 5 дни или са отказани по телефона."}</div>`;
}
async function load(manual=false){
  const n=++last;
  $("reload").disabled=true;
  const ready=loadTransfers(n);
  try {
    const data=await api("/api/pickup-watch");
    if(n!==last)return;
    await ready;
    if(n!==last)return;
    canTest=user?.role==="admin"&&data.canTest===true;
    $("demoPilot").hidden=!canTest;
    rows=data.rows;
    $("asof").textContent="Към "+clock(data.now);
    render();
    priorities?.then(panel=>panel?.refresh(manual)).catch(()=>{});
  } catch(e) {
    if(n!==last)return;
    priorities?.then(panel=>panel?.clear()).catch(()=>{});
    canTest=false;$("demoPilot").hidden=true;
    rows=[];
    $("pwQueue").innerHTML="";
    $("list").innerHTML=`<div role="alert" class="card err">${esc(e.message)} Обнови списъка.</div>`;
  } finally {await ready;if(n===last)$("reload").disabled=false;}
}
function speedyRequest(r,m){
  return `Здравейте, като подател моля да проверите дали пратка № ${r.trackingNo} още е налична за пренасочване към друг получател в ${m.city} (${m.destination}). Наложеният платеж е ${eur(r.cod,true)}. Преди да заявим услугата, моля да потвърдите цената, срока, как да подадем данните на новия получател и как ще получим новия номер на товарителница.`;
}
// Only the opaque reservation token crosses the page / extension boundary.
// The result event can report opening a tab, never confirm a courier action.
const transferPath="/api/speedy-transfer";
const transfer=body=>api(transferPath,{method:"POST",body});
const connected=()=>document.documentElement.dataset.odSpeedy==="1";
function connectionStatus(){
  const ready=connected();
  $("spStatus").textContent=ready?"Разширението е свързано":"Нужно е разширение за Chrome";
  $("spStatus").className=ready?"ok":"muted";
  $("spSetup").hidden=ready;
  $("spHelpToggle").textContent=$("spHelp").hidden?(ready?"Как работи":"Как да го свържа"):"Скрий";
  $("spHelpToggle").setAttribute("aria-expanded",String(!$("spHelp").hidden));
  for(const button of $("spHolds").querySelectorAll('[data-sp-action="resume"]'))button.hidden=!ready;
}
function speedyChoice(r,m,i){
  if(connected())return `<label class="chk pw-clear"><input type="checkbox" data-clear>В пакета няма фактура или данни на стария получател.</label>
    <button class="btn primary" type="button" data-reserve="${i}" disabled>Подготви в MySpeedy</button>`;
  return `<p><a target="_blank" rel="noopener noreferrer" href="${esc($("spInstall").href)}">Вземи разширението за Chrome ↗</a> за подготовка в MySpeedy.</p>
    <label>Запитване до Спиди<textarea readonly>${esc(speedyRequest(r,m))}</textarea></label>
    <div class="pw-end"><button class="btn" type="button" data-copy>Копирай запитването</button>
    <a target="_blank" rel="noopener noreferrer" href="https://www.speedy.bg/bg/contact-us">Контакти със Спиди ↗</a></div>
    <small>Запитването не запазва поръчката. Преди да заявиш промяна, провери цената и платеца. Не изпращай втори пакет.</small>`;
}
function openSpeedy(token){
  const fallback="Поръчката е запазена. Ако MySpeedy не се отвори, обнови страницата и избери „Продължи в MySpeedy“.";
  if(!connected() || !token)throw new Error(fallback);
  return new Promise(resolve=>{
    const finish=message=>{
      document.removeEventListener("od-speedy-result",onResult);
      clearTimeout(timer);
      notify(message);
      resolve();
    };
    function onResult(event){
      let result;
      try{result=JSON.parse(event.detail)}catch{return}
      if(result?.token!==token)return;
      finish(result.ok===true?"Отворих MySpeedy. Остави този раздел отворен.":(result.message||fallback));
    }
    const timer=setTimeout(()=>finish(fallback),20000);
    document.addEventListener("od-speedy-result",onResult);
    notify("Поръчката е запазена. Отварям MySpeedy…");
    document.dispatchEvent(new CustomEvent("od-speedy-open",{detail:JSON.stringify({token})}));
  });
}
// Holds stay available for reconciliation after the old parcel leaves its office.
async function loadTransfers(n){
  const box=$("spHolds");
  try{
    const {holds}=await api(transferPath);
    if(n!==last)return;
    if(!Array.isArray(holds))throw new Error("Няма отговор.");
    heldIds=new Set(holds.map(h=>h.id));
    $("spError").hidden=true;
    box.hidden=!holds.length;
    box.innerHTML=holds.length?`<h2>Запазени за преизпращане · ${num(holds.length)}</h2>
      <p class="muted">Не изпращай втори пакет. След потвърждение в MySpeedy провери новата товарителница.</p>`:"";
    for(const h of holds)box.append(holdCard(h));
  }catch(e){
    if(n!==last)return;
    heldIds.clear();
    box.replaceChildren();
    box.hidden=true;
    $("spError").textContent="Запазените поръчки не се заредиха. "+e.message+" Обнови списъка.";
    $("spError").hidden=false;
  }
}
async function transferAction(fn,{reload=true}={}){
  if(pending)return;
  pending=true;last++;
  $("reload").disabled=true;
  $("spHolds").inert=true;
  $("list").inert=true;
  notify("Проверявам…");
  $("notice").scrollIntoView({block:"nearest"});
  try{await fn()}
  catch(e){notify(e.message||"Неуспешна проверка. Обнови списъка преди нов опит.")}
  finally{
    if(reload)await load();
    $("spHolds").inert=false;
    $("list").inert=false;
    $("reload").disabled=false;
    pending=false;
    if(!$("list").querySelector('[role="alert"]'))render();
  }
}
function holdCard(h){
  const card=document.createElement("article");
  card.className="pw-hold";
  card.innerHTML=`<div class="pw-sp-head">
    <strong>${order(h.id,h.orderNo)} → ${order(h.target,h.targetNo)} · ${esc(h.city)}</strong>
    <span>Наложен платеж <b>${eur(h.cod,true)}</b></span></div>
    <div class="muted">Товарителница ${esc(h.trackingNo)} · запазена на ${clock(h.at)}</div>
    <div data-options>
      <div class="pw-end">
        <button type="button" class="btn primary" data-sp-action="verify">Провери в Спиди</button>
        <button type="button" class="btn" data-sp-action="resume" ${connected()?"":"hidden"}>Продължи в MySpeedy</button>
      </div>
      <details><summary>Въведи номер, ако липсва при проверката</summary>
        <label>Нова товарителница <input type="text" inputmode="numeric" autocomplete="off" maxlength="24" data-number></label>
      </details>
      <details><summary>Освободи поръчката</summary>
        <label class="pw-clear"><input type="checkbox" data-release>Проверих, че в MySpeedy няма подадена заявка за преизпращане.</label>
        <button type="button" class="btn danger" data-sp-action="release" disabled>Освободи № ${esc(h.targetNo)}</button>
      </details>
    </div>
    <div data-proof aria-live="polite"></div>`;
  const options=card.querySelector("[data-options]"),result=card.querySelector("[data-proof]");
  const clear=card.querySelector("[data-release]");
  const action=k=>card.querySelector(`[data-sp-action="${k}"]`);
  clear.onchange=()=>action("release").disabled=!clear.checked;
  function resetRelease(){clear.checked=false;action("release").disabled=true;clear.closest("details").open=false}
  action("resume").onclick=()=>{
    resetRelease();
    transferAction(()=>openSpeedy(h.token),{reload:false});
  };
  action("release").onclick=()=>{
    if(!clear.checked)return;
    transferAction(async()=>{
      const released=await transfer({action:"release",token:h.token,confirm:true});
      if(!released?.ok)throw new Error("Провери дали поръчката е освободена, преди да изпращаш.");
      notify("Поръчка № "+h.targetNo+" е освободена.");
    });
  };
  action("verify").onclick=()=>transferAction(async()=>{
    resetRelease();
    const number=card.querySelector("[data-number]").value.trim();
    if(number&&!/^\d{1,24}$/.test(number))throw new Error("Въведи само цифрите от новата товарителница.");
    const {proof}=await transfer({action:"verify",token:h.token,number});
    if(!proof?.number || String(proof.number)===String(h.trackingNo))throw new Error("Няма потвърдена нова товарителница. Запази поръчката до проверка в Спиди.");
    const payer={SENDER:"подател",RECIPIENT:"получател",THIRD_PARTY:"трета страна"}[proof.payer]||"няма данни";
    const price=proof.currency==="EUR"&&Number.isFinite(proof.cost)?eur(proof.cost,true):"няма данни";
    const status={prepared:"подготвена",in_transit:"в движение",at_office:"в офис",delivered:"доставена"}[proof.status];
    options.hidden=true;
    result.innerHTML=`<div data-link>
      <strong class="ok">Нова товарителница № ${esc(proof.number)}${status?" · "+esc(status):""}</strong>
      <p>Цена по товарителницата · ${esc(price)} &nbsp; Платец · ${esc(payer)}</p>
      <p>При свързване старата поръчка се отменя, а № ${esc(h.targetNo)} получава новата товарителница.</p>
      <div class="pw-end"><button type="button" class="btn primary" data-sp-action="link">Свържи с № ${esc(h.targetNo)}</button>
        <button type="button" class="btn" data-sp-action="back">Назад</button></div></div>`;
    action("back").onclick=()=>{result.replaceChildren();options.hidden=false;action("verify").focus()};
    action("link").onclick=()=>transferAction(async()=>{
      const linked=await transfer({action:"link",token:h.token,number:proof.number,expected:proof,confirm:true});
      if(!linked?.ok)throw new Error("Провери статуса преди ново действие.");
      notify("Товарителница № "+linked.number+" е свързана с поръчка № "+h.targetNo+".");
    });
    notify("");
  },{reload:false});
  return card;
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
      ${speedy&&connected()?'<p class="pw-caution">Подготовката запазва поръчката в OrderDesk. Провери цената и платеца, преди да потвърдиш в MySpeedy.</p>':
        '<p class="pw-caution">Провери дали в пратката няма фактура или данни на стария получател и дали сумата още не е платена.</p>'}
      ${r.matches.map((m,i)=>`<details ${i===0?"open":""}><summary>№ ${esc(m.number)} · ${esc(m.city)} · ${esc(m.destination)}</summary>
        <p>${esc(m.shop)} · ${order(m.id,m.number)}</p>
        ${speedy?speedyChoice(r,m,i):""}
        </details>`).join("")}`:'<p>Няма потвърдена нова поръчка със същото съдържание и сума. Пратката остава в списъка.</p>'}
    </div><form class="mf" method="dialog"><button class="btn">Затвори</button>
    ${!speedy&&has?'<button class="btn primary" type="button" data-econt>Към пренасочване с Еконт</button>':""}</form>`;
  document.body.append(d);
  d.onclose=()=>d.remove();
  for(const button of d.querySelectorAll("[data-reserve]")){
    const clear=button.closest("details").querySelector("[data-clear]");
    clear.onchange=()=>button.disabled=!clear.checked;
    button.onclick=()=>{
      if(!clear.checked || pending || !d.open)return;
      const m=r.matches[Number(button.dataset.reserve)];
      d.close();
      transferAction(async()=>{
        if(!connected())throw new Error("Свържи разширението и обнови страницата.");
        const {hold}=await transfer({action:"reserve",id:o.id,target:m.id,trackingNo:o.trackingNo,stay:o.stay,clear:true});
        await openSpeedy(hold.token);
      });
    };
  }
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
// Opening the dialog never makes a call. A signed preview and a separate
// operator click are required. No form can supply a phone number here.
function showPilot(o) {
  if(!canTest || pending || document.querySelector("dialog[open]"))return;
  const dialog=document.createElement("dialog");
  dialog.className="modal pw-pilot";
  dialog.setAttribute("aria-label","Тест с Елена");
  dialog.innerHTML=`<div class="mh"><h2>Тест с Елена</h2><button class="iconbtn" data-close aria-label="Затвори">×</button></div>
    <div class="mb">
      ${o?`<strong>№ ${esc(o.orderNo)} · ${esc(names[o.courier])} · Ден ${num(o.day)}</strong>`:
      `<label class="pw-sp-head"><b>Учебна пратка · Спиди</b><select aria-label="Ден на престой">
        <option value="5">Ден 5</option><option value="6">Ден 6</option><option value="7">Ден 7</option>
      </select></label><p class="muted">Примерни данни за EDU BEL. Можеш да проведеш един учебен разговор на ден.</p>`}
      <div data-script aria-live="polite"></div><p data-info role="status"></p>
    </div>
    <div class="mf"><button class="btn" data-close>Затвори</button><button type="button" class="btn primary" data-dial hidden disabled>Тестово обаждане</button></div>`;
  const dial=dialog.querySelector("[data-dial]"),script=dialog.querySelector("[data-script]"),info=dialog.querySelector("[data-info]"),days=dialog.querySelector("select");
  let version=0,calling=false;
  for(const b of dialog.querySelectorAll("[data-close]"))b.onclick=()=>{if(!calling)dialog.close()};
  dialog.oncancel=e=>{if(calling)e.preventDefault()};
  dialog.onclose=()=>{version++;dialog.remove()};
  const request=body=>api("/api/pickup-watch",{method:"POST",body});
  async function preview(){
    const n=++version;
    const spec=o?{id:o.id,stay:o.stay,trackingNo:o.trackingNo}:{day:Number(days.value)};
    const action=o?"testPreview":"demoPreview";
    dial.hidden=dial.disabled=true;dial.onclick=null;
    script.replaceChildren();info.textContent="Проверявам сценария…";
    if(days)days.disabled=true;
    try{
      const data=await request({action,confirm:false,...spec});
      if(!dialog.open || version!==n)return;
      if(!data?.first || !data?.reminder)throw Error("Прегледът не се зареди. Опитай отново.");
      script.innerHTML=`<h3>Начало</h3><p>„${esc(data.first)}“</p><h3>${data.followUp === "cards" ? "Ако клиентът ще вземе картите" : "След потвърждение от получателя"}</h3><p>„${esc(data.reminder)}“</p>`;
      if(!data.canDial || !data.permit || !/^\d{4}$/.test(data.phoneLast4)){
        info.textContent=data.reason||"Тестовият номер не е достъпен.";return;
      }
      info.textContent="Елена ще звънне само на тестовия номер. Отговорът няма да промени поръчката.";
      dial.textContent="Позвъни на •••• "+data.phoneLast4;
      dial.hidden=dial.disabled=false;
      dial.onclick=async()=>{
        if(calling || n!==version || !dialog.open || dial.disabled)return;
        calling=true;dial.disabled=true;dial.hidden=true;if(days)days.disabled=true;
        info.textContent="Заявявам едно тестово обаждане…";
        try{
          const r=await request({action:o?"testDial":"demoDial",confirm:true,...spec,permit:data.permit,expires:data.expires});
          if(!r?.started)throw Error("Няма потвърждение за набиране. Не повтаряй заявката.");
          info.textContent="Заявен е тест към •••• "+data.phoneLast4+". Отговори като получателя на пратката.";
        }catch(e){info.textContent=e.message+" Няма автоматично повторение."}
        finally{calling=false}
      };
    }catch(e){if(version===n)info.textContent=e.message}
    finally{if(days && version===n)days.disabled=false}
  }
  if(days)days.onchange=preview;
  document.body.append(dialog);dialog.showModal();preview();
}

const user=await shell("nevzeti");
// Optional owner panel. Never delay the existing list or its courier actions.
const priorities=user?.owner && user.role==="admin"
  ? import("./pickup-priorities.js").then(m=>m.mountPriorities()).catch(()=>null)
  : null;
let canTest=false;
$("demoPilot").onclick=()=>showPilot(null);

if(new URLSearchParams(location.search).get("courier")==="speedy")$("carrier").value="speedy";
$("spHelpToggle").onclick=()=>{
  $("spHelp").hidden=!$("spHelp").hidden;
  connectionStatus();
};
document.addEventListener("od-speedy-ready",connectionStatus);
connectionStatus();
$("pwQueue").onclick=e=>{const b=e.target.closest("[data-key]");if(b){filter=b.dataset.key;render()}};
$("query").oninput=$("carrier").onchange=render;
$("reload").onclick=()=>{notify("");return load(true)};
$("list").onclick=e=>{
  const test=e.target.closest("[data-pilot]");
  if(test){const row=rows.find(r=>r.id===Number(test.dataset.pilot));if(row?.pilotEligible)showPilot(row);return}
  const b=e.target.closest("[data-check]");if(b)inspect(rows.find(r=>r.id===Number(b.dataset.check)),b)};
const refresh=()=>{if(!document.hidden&&!pending&&!$("reload").disabled&&!document.querySelector("dialog[open],#spHolds details[open],#spHolds [data-link]"))load()};
document.addEventListener("visibilitychange",refresh);
setInterval(refresh,60000);
await load();
