import {api,esc,num,eur,rangeLabel,dayLabel} from "./app.js";

const reasons={direct:"Точен номер",name:"По име на реклама",label:"По етикет на реклама",adset:"Само по група",campaign:"Само по кампания"};
const proof={direct:"В поръчката",none:"Няма допълнителен номер",ambiguous:"Нееднозначни данни",form:"Провери номера от формата",store:"Провери номера от магазина"};
const price=value=>Number.isFinite(value)?eur(value,true):"—";
const validNumber=v=>typeof v==="string"&&/^\d{3,30}$/.test(v);
const suffix=value=>/^&?od_ad=\{\{ad\.id\}\}$/.test(value);

export function orderTracePanel(){
  return `<section class="card ot-panel" aria-label="Проследяване на поръчките">
    <div class="pd-heading"><h2>Как свързахме поръчките</h2>
      <div class="ot-toolbar"><select aria-label="Период за поръчките" id="ot-period">
        <option value="3">3 пълни дни</option><option value="7">7 пълни дни</option><option value="30">30 пълни дни</option>
      </select><button class="btn sm" type="button" id="ot-reload">Обнови</button></div></div>
    <div class="pd-detail" id="ot-status" role="status" aria-live="polite"></div>
    <div id="ot-report"></div>
  </section>`;
}
const orderLink=o=>{
  const label="№ "+esc(o.number||"—");
  if(!/^[a-z0-9_-]{1,20}$/i.test(o.shop)||!o.number)return label;
  const query=new URLSearchParams({q:o.number,shop:o.shop,tab:""});
  return `<a href="/poruchki/?${esc(query)}" target="_blank" rel="noopener noreferrer">${label}</a>`;
};
function orderRow(o){
  return `<tr><th scope="row">${orderLink(o)}<small>${esc(dayLabel(o.day))}</small></th>
    <td>${esc(reasons[o.kind]||"За проверка")}</td><td>${esc(o.name)}<small>№ ${esc(o.id)}</small></td>
    <td>${esc(proof[o.evidence]||"За проверка")}${validNumber(o.candidate)?`<small>№ ${esc(o.candidate)}</small>`:""}</td></tr>`;
}
function repairRow(a){
  const instruction=a.state==="tagged"?"В Meta има "+esc(a.field)+". Провери дали номерът стига до формата.":
    a.state==="missing"&&suffix(a.suffix)?
    `<div>Добави в края на полето „URL parameters“ в Meta</div><div class="ot-copy">
      <code>${esc(a.suffix)}</code><button type="button" class="btn sm" data-copy-trace="${esc(a.suffix)}">Копирай</button></div>`:
    "Свери адреса и параметрите в Meta за фиксиран, дублиран или липсващ номер. Не добавяй втори номер.";
  return `<div class="ot-fix"><div><b>${esc(a.name)}</b><small>${esc(a.group)} · № ${esc(a.id)}</small>
    <small>Разход · ${price(a.spend)}${a.related?" · Свързани по име или етикет · "+num(a.related):""}</small></div>
    <div>${instruction}</div></div>`;
}
export function traceView(r){
  const c=r.counts, missing=r.linked-c.exact, e=r.evidence;
  const pct=r.linked?Math.round(c.exact*1000/r.linked)/10:null;
  const metrics=[["Точен номер",c.exact],["Име или етикет",c.label],["Само група",c.adset],["Само кампания",c.campaign]];
  const untagged=r.repairs.filter(a=>a.state!=="tagged").length;
  const note=r.excluded.conflict+r.excluded.older+r.excluded.archived;
  return `<p class="pd-detail">${esc(r.name)} · ${esc(rangeLabel(r.from,r.to))} · Завършени дни по София</p>
    <div class="ot-title"><strong>${r.linked?num(c.exact)+" от "+num(r.linked)+" поръчки с точен номер на реклама":"Няма свързани поръчки за периода"}</strong>
      ${pct!=null?`<span>${num(pct)}%</span>`:""}</div>
    ${r.linked?`<progress value="${c.exact}" max="${r.linked}" aria-label="Дял на поръчките с точен номер"></progress>`:""}
    <div class="audit-dates audit-path">${metrics.map(([k,n])=>`<div><span>${k}</span><b>${num(n)}</b></div>`).join("")}</div>
    ${missing?`<p>Без точен номер · <b>${num(missing)}</b>. От тях по име на реклама · ${num(r.byName)}, по етикет · ${num(r.byLabel)}, само по група или кампания · ${num(c.adset+c.campaign)}.</p>
    <p class="pd-detail">Възможни номера за проверка от магазина · ${num(e.store)}, от формата · ${num(e.form)}. Нееднозначни данни · ${num(e.ambiguous)}. Без допълнителен номер · ${num(e.none)}. Тези поръчки остават извън точната оценка по реклами.</p>`:""}
    ${note?`<p class="pd-detail">Извън сбора за профила · с различни номера ${num(r.excluded.conflict)}, по-стари или неплатени посещения ${num(r.excluded.older)}, липсваща или архивирана структура ${num(r.excluded.archived)}.</p>`:""}
    ${r.stale?'<p class="pd-caution">Изчакай актуална синхронизация с Meta преди проверка на параметрите.</p>':""}
    ${r.linked?`<details class="ot-section"><summary>Проверка по поръчка · ${num(r.linked)}</summary>
      <div class="ot-toolbar"><select aria-label="Начин на свързване" id="ot-filter">
        <option value="uncertain"${missing?" selected":""}>Без точен номер</option>
        <option value="candidate">С възможен номер</option>
        <option value="direct">С точен номер</option>
        <option value="all"${missing?"":" selected"}>Всички свързани</option>
      </select><input id="ot-search" type="search" aria-label="Търсене по поръчка или реклама" placeholder="№ на поръчка, име или номер"></div>
      <div class="scroll" tabindex="0" role="region" aria-label="Поръчки по източник">
      <table class="tbl"><thead><tr><th>Поръчка</th><th>Връзка</th><th>Реклама, група или кампания</th><th>Проверка</th></tr></thead><tbody id="ot-orders"></tbody></table></div>
      <div class="ot-toolbar"><span id="ot-count" role="status" class="pd-detail"></span><button type="button" id="ot-more" class="btn sm">Още поръчки</button></div>
    </details>`:""}
    <details class="ot-section"><summary>Адреси на активните реклами · ${num(untagged)} от ${num(r.active)} без потвърден параметър</summary>
      <p class="pd-detail">Първо са рекламите с поръчки по име или етикет, после останалите по разход. Данните са за текущата настройка. Копирането не променя рекламата в Meta. Запази другите параметри.</p>
      <div id="ot-repairs"></div><button id="ot-next" type="button" class="btn sm">Още адреси</button>
    </details>
    <p class="pd-detail">Броим веднъж всяка поръчка, която таблото свързва с профила. Не включваме отказани преди изпращане, дублирани, изоставени или архивирани поръчки. Покупките в Meta се отчитат отделно.</p>`;
}

function bindRows(panel,r){
  const find=id=>panel.querySelector("#ot-"+id);
  const filter=find("filter"),search=find("search");
  let limit=12,shown=8;
  function paint(){
    const term=search.value.trim().toLowerCase();
    const rows=r.orders.filter(o=>(filter.value==="all"||(filter.value==="uncertain"?o.kind!=="direct":filter.value==="candidate"?!!o.candidate:o.kind==="direct"))&&
      (!term||[o.number,o.name,o.id,o.candidate].join(" ").toLowerCase().includes(term)));
    find("orders").innerHTML=rows.slice(0,limit).map(orderRow).join("");
    find("count").textContent=rows.length?"Показани "+Math.min(rows.length,limit)+" от "+rows.length:"Няма поръчки по тези условия.";
    find("more").hidden=limit>=rows.length;
  }
  if(filter){
    filter.onchange=search.oninput=()=>{limit=12;paint()};
    find("more").onclick=()=>{limit+=12;paint()};
    paint();
  }
  function repairs(){
    const target=find("repairs");
    target.innerHTML=r.repairs.slice(0,shown).map(repairRow).join("")||'<p class="pd-detail">Няма активни реклами за допълнителна проверка.</p>';
    find("next").hidden=shown>=r.repairs.length;
    for(const b of target.querySelectorAll("[data-copy-trace]"))b.onclick=async()=>{
      const text=b.dataset.copyTrace;
      if(!suffix(text))return;
      try{await navigator.clipboard.writeText(text);b.textContent="Копирано"}
      catch{b.textContent="Маркирай кода и копирай"}
    };
  }
  find("next").onclick=()=>{shown+=8;repairs()};
  repairs();
}

export function bindOrderTrace(root,E){
  const panel=root.querySelector("#pd-audit");
  if(!panel||!panel.querySelector("#ot-period"))return ()=>{};
  const period=panel.querySelector("#ot-period"),refresh=panel.querySelector("#ot-reload");
  const status=panel.querySelector("#ot-status"),report=panel.querySelector("#ot-report");
  let generation=0,owner="";
  async function load(force=false){
    const account=E.st.acc,days=Number(period.value);
    if(!account||(!force&&owner===account))return;
    owner=account;
    const tag=++generation;
    const current=()=>tag===generation&&root.querySelector("#pd-audit")===panel;
    refresh.disabled=true;
    report.innerHTML="";
    report.setAttribute("aria-busy","true");
    status.textContent="Проверявам поръчките…";
    try{
      const data=await api("/api/order-trace?account="+encodeURIComponent(account)+"&days="+days);
      if(!current()||account!==E.st.acc)return;
      if(data?.account!==account||data.days!==days||data.orders?.length!==data.linked||
        data.linked!==data.counts.exact+data.counts.label+data.counts.adset+data.counts.campaign)
        throw new Error("Провери избрания профил и периода.");
      report.innerHTML=traceView(data);
      bindRows(panel,data);
      status.textContent="";
    }catch(error){
      if(current()&&account===E.st.acc){
        report.innerHTML="";
        status.textContent="Справката не се зареди. "+(error?.message||"Опитай отново.");
        owner="";
      }
    }finally{
      if(current()){
        if(account!==E.st.acc){status.textContent="";owner=""}
        report.setAttribute("aria-busy","false");refresh.disabled=false;
      }
    }
  }
  period.onchange=refresh.onclick=()=>load(true);
  return ()=>load();
}
