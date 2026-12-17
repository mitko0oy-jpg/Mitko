import {api,esc,eur,num,rangeLabel,when} from "./app.js";

const money=n=>Number.isFinite(n)?eur(n,true):"—";
const count=n=>Number.isFinite(n)?num(n):"—";
const list=v=>Array.isArray(v)?v.filter(Boolean):[];
const dateRange=(a,b)=>[a,b].every(d=>typeof d==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(Date.parse(d)))
  ?esc(rangeLabel(a,b)):"без потвърден период";
const syncTime=iso=>Number.isFinite(Date.parse(iso))?esc(when(iso)):"няма данни";
const stat=(key,value)=>`<div><dt>${key}</dt><dd>${value}</dd></div>`;
const warnings=items=>items.length?`<ul class="mb-notes">${[...new Set(items)].map(x=>`<li>${esc(x)}</li>`).join("")}</ul>`:"";

export function marketBudgetPanel(){
  return `<section class="card mb-card mb-intro">
    <div class="pd-heading"><h2>Бюджети по държави</h2><span>Само за преглед</span></div>
    <p class="pd-detail">Сравни зададените бюджети с отчетения разход. Тук не се променят реклами или суми в Meta.</p>
    <div class="mb-toolbar">
      <label>Сравнение с друг профил<select id="mb-peer" disabled><option value="">Само този профил</option></select></label>
      <button type="button" class="btn sm" id="mb-refresh">Обнови</button>
    </div>
    <div class="pd-detail" id="mb-status" role="status" aria-live="polite"></div>
  </section><div id="mb-results" class="stack" aria-busy="false"></div>`;
}

function accountCard(a,recent){
  const boxes=list(a.boxes).slice().sort((x,y)=>(y.daily||0)-(x.daily||0));
  const over=Number.isFinite(a.cap)&&Number.isFinite(a.configured)&&a.configured>a.cap;
  return `<section class="card mb-card">
    <div class="pd-heading"><h2>${esc(a.name||a.id)}</h2><span${over?' class="pd-caution"':""}>${over?"Над тавана с "+money(a.configured-a.cap):"Дневен таван · "+money(a.cap)}</span></div>
    <dl class="mb-stats">
      ${stat("Зададени на ден",money(a.configured))}${stat("Дневен таван",money(a.cap))}
      ${stat("С активни реклами",money(a.active))}${stat("Без активни реклами",money(a.dormant))}
      ${stat("Неясен статус",money(a.unknown))}${stat("Разход за 3 дни",money(a.recentSpend))}
    </dl>
    <p class="pd-detail">Разходът в Meta е общо за последните 3 пълни дни · ${recent}. Извън преразпределението · ${money(a.fixed)} на ден.</p>
    <p class="pd-detail">Последно обновяване от Meta · ${syncTime(a.syncedAt)}. Пълна синхронизация · ${syncTime(a.fullAt)}.</p>
    ${warnings(list(a.issues))}
    ${boxes.length?`<details class="mb-boxes"><summary>Кампании и рекламни групи · ${num(boxes.length)}</summary>
      <div class="scroll" tabindex="0" role="region" aria-label="Бюджети на кампании и рекламни групи">
        <table class="tbl"><thead><tr><th scope="col">Къде е зададен бюджетът</th><th scope="col">Пазар</th><th scope="col">Статус</th><th scope="col" class="r">На ден</th><th scope="col" class="r">Разход за 3 дни</th></tr></thead>
        <tbody>${boxes.map(b=>`<tr>
          <th scope="row">${esc(b.name)}<small>${b.level==="campaign"?"Кампания":b.level==="adset"?"Рекламна група":"Неясно ниво"}</small></th>
          <td>${esc(b.market||"—")}</td>
          <td>${b.state==="active"?"С активна реклама":b.state==="dormant"?"Без активна реклама":"За проверка"}<small>${esc(b.reason)}</small></td>
          <td class="r">${money(b.daily)}</td><td class="r">${money(b.recentSpend)}</td></tr>`).join("")}</tbody>
        </table>
      </div>
    </details>`:'<p class="pd-detail">Няма разбивка по кампании и групи.</p>'}
  </section>`;
}
function countryRow(row,blocked,stale){
  const locks=list(row.locks), reliable=!blocked&&!locks.length;
  const delta=reliable&&Number.isFinite(row.delta)?row.delta:0;
  const why=[...new Set([...locks,(!row.delta||reliable)&&row.reason].filter(Boolean))].join(" ");
  return `<article class="mb-country">
    <div class="mb-line"><div><h3>${esc(row.label||row.code)}</h3>
      <small>${esc(row.accountName)} · ${row.confirmed?"Насочване в Meta":"Ориентировъчен пазар"}</small></div>
      <dl class="mb-change">${stat("На ден",money(row.daily))}${stat("Предложение",money(delta?row.proposed:row.daily))}
        ${stat("Промяна",delta?`<span class="${delta>0?"ok":"pd-caution"}">${delta>0?"+":""}${money(delta)}</span>`:"Без промяна")}</dl>
    </div>
    ${why?`<p>${esc(why)}</p>`:""}
    <details><summary>Свързани поръчки · ${count(row.orders)} · Разход · ${money(row.spend)}</summary>
      <dl class="mb-stats">${stat("Взети",count(row.taken))}${stat("Върнати",count(row.returned))}${stat("Чакащи",count(row.open))}
        ${stat("Разход за реклама",money(row.spend))}${stat("Цена за поръчка",money(stale?null:row.cpa))}
        ${stat("Принос след реклама",money(stale?null:row.margin))}</dl>
    </details>
  </article>`;
}
function report(data){
  const rows=list(data.rows),issues=list(data.issues);
  const stale=data.stale||data.accounts.some(a=>a.stale);
  if(stale)issues.push("Данните са остарели. Изчакай синхронизацията с Meta и магазините.");
  const blocked=!!issues.length;
  const move=!blocked&&data.transfer>0&&Number.isFinite(data.transfer);
  const recent=dateRange(data.recentFrom,data.recentTo);
  return data.accounts.map(a=>accountCard(a,recent)).join("")+`<section class="card mb-card">
    <div class="pd-heading"><h2>Разпределение по държави</h2><span>${move?"За преместване · "+money(data.transfer)+" на ден":"Без преразпределение"}</span></div>
    <p class="pd-detail">Общ дневен бюджет с фиксираните суми · ${money(data.current)}${move?" сега и "+money(data.proposed)+" след предложената промяна":""}.</p>
    ${warnings(issues)}
    <p class="pd-detail">Поръчки и разход за 21 пълни дни · ${dateRange(data.from,data.to)}. Последните 7 пълни дни са оставени за доставките. Държавата следва текущото насочване в Meta или е определена ориентировъчно. Действителните показвания през периода може да са в други държави.</p>
    ${rows.length?rows.map(r=>countryRow(r,blocked,stale)).join(""):'<p class="pd-detail">Няма достатъчно данни за разбивка по държави.</p>'}
    <p class="pd-detail">От приноса на приключилите поръчки изваждаме целия рекламен разход за периода. При непълно проследяване част от поръчките остават несвързани. Тире означава липса на надеждна оценка.</p>
  </section>`;
}

export function bindMarketBudgets(root,E){
  const panel=root.querySelector("#pd-budgets");
  if(!panel)return ()=>{};
  const peer=panel.querySelector("#mb-peer"),refresh=panel.querySelector("#mb-refresh");
  const status=panel.querySelector("#mb-status"),results=panel.querySelector("#mb-results");
  let owner="",generation=0;
  function choices(peers,selected){
    const others=list(peers).filter(p=>p.id&&p.id!==owner);
    peer.innerHTML='<option value="">Само този профил</option>'+others.map(p=>`<option value="${esc(p.id)}">${esc(p.name||p.id)}</option>`).join("");
    peer.value=selected;
    peer.disabled=!others.length;
  }
  async function load(force=false){
    const account=E.st.acc;
    if(!account||(!force&&owner===account))return;
    if(owner!==account){owner=account;choices([],"")}
    const tag=++generation,selected=peer.value;
    const attached=()=>tag===generation&&root.querySelector("#pd-budgets")===panel;
    const active=()=>attached()&&account===E.st.acc;
    refresh.disabled=true;
    status.textContent="Зареждам бюджетите…";
    results.innerHTML="";
    results.setAttribute("aria-busy","true");
    try{
      const data=await api("/api/market-budgets?account="+encodeURIComponent(account)+(selected?"&peer="+encodeURIComponent(selected):""));
      if(!active())return;
      const expected=selected?[account,selected]:[account];
      if(!Array.isArray(data?.accounts)||data.accounts.length!==expected.length||
        !expected.every(id=>data.accounts.some(a=>a?.id===id))||!Array.isArray(data.rows))
        throw new Error("Няма потвърден отчет за избраните профили.");
      const peers=list(data.peers);
      if(selected&&!peers.some(p=>p.id===selected))peers.push(data.accounts.find(a=>a.id===selected));
      choices(peers,selected);
      results.innerHTML=report(data);
      refresh.textContent="Обнови";
      status.textContent=selected?"Сравнение на два профила.":peer.disabled?"Няма друг свързан профил за сравнение.":"";
    }catch(error){
      if(!active())return;
      status.textContent="Отчетът не се зареди. "+(error?.message||"Опитай отново.");
      refresh.textContent="Опитай отново";
    }finally{
      if(attached()){
        if(account!==E.st.acc){owner="";choices([],"");status.textContent=""}
        refresh.disabled=false;results.setAttribute("aria-busy","false");
      }
    }
  }
  peer.onchange=refresh.onclick=()=>load(true);
  return ()=>load();
}
