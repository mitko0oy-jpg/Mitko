import {api,esc as e,eur,shell,periods,today,addDays} from "./app.js";
const $=id=>document.getElementById(id), money=x=>Number.isFinite(x)?eur(x,true):"—";
const dt=t=>t?new Date(t).toLocaleString("bg-BG",{dateStyle:"short",timeStyle:"short"}):"без синхронизация";
const options=rows=>rows.map(s=>`<option value="${e(s.id)}">${e(s.label)}</option>`).join("");
const card=(title,value,sub)=>`<article><span>${title}</span><strong>${value}</strong><small>${sub}</small></article>`;
const source=(s,msg)=>`<div class="source"><span>${e(s.label)} · ${dt(s.at)}</span><span>${s.stale?"<b>Закъснение</b> · ":""}${msg}</span></div>`;
let seq=0,current,editId=crypto.randomUUID(),busy=false,range="today";
const ranges=()=>{const p=periods();return {...p,d7:{label:"7 дни",from:addDays(today(),-6),to:today()}}};
function draw(state){
  const {data:d,ads:a,from,to,shop,errors}=state;
  const checks=[];
  const observed=a?.sources.filter(s=>s.amount!=null)||[];
  const combined=!shop&&observed.length?observed.reduce((sum,s)=>sum+s.amount,0):null;
  const unmapped=a?.sources.filter(s=>!s.mapped).length||0;
  const coverage=a?.sources.some(s=>s.days<a.days||s.stale||s.amount==null);
  const adNote=a?.amount!=null?"За избрания период":combined!=null?(coverage?"Частични данни":"Всички профили")+" · без разпределение":"Очаква проверка";
  if(errors.length)checks.push(...errors);
  if(!a)checks.push(state.waitAds?"Зареждам Meta…":"Няма актуална справка от Meta.");
  else {
    if(unmapped)checks.push("Meta · "+unmapped+" профила без връзка с магазин. Разходът не участва в прогнозата.");
    if(coverage||!a.sources.length)checks.push("Провери покритието по дни в Meta.");
  }
  if(d)checks.push(...d.issues,...d.missing.map(x=>"Липсва цена или връзка за "+x));
  const warning=checks.length?`<details class="warn" ${checks.length<=2?"open":""}><summary>${checks.length} проверки · ${e(checks[0])}</summary>${checks.slice(1).map(s=>"<div>"+e(s)+"</div>").join("")}<div class="row"><a href="/menidzhar/#pechalba">Тарифи</a><a href="/schetovodstvo/#nastroiki">ДДС</a><a href="/sklad/">Склад</a><a href="/menidzhar/#vruzka">Meta</a></div></details>`:"";
  $("checks").innerHTML=(d?.byShop||[]).map(s=>source(s,s.count+" пор.")).join("")+
    (a?.sources||[]).map(s=>source(s,`${money(s.amount)} · ${s.days}/${a.days} дни${s.mapped?"":" · без магазин"}`)).join("")+
    '<p class="muted">Последни записи в OrderDesk. Закъснение означава грешка или обновяване преди повече от 3 часа. Ден без запис от Meta е непотвърден.</p>';
  if(!d){$("summary").innerHTML=warning+(state.waitData?"Зареждам поръчките…":"Провери връзката и натисни „Обнови“.");return;}
  const total=k=>d.byShop.reduce((v,s)=>v+s[k],0),n=total("count");
  const result=d.beforeAds!=null&&a?.amount!=null?d.beforeAds-a.amount:null;
  const max=Math.max(1,...d.days.map(x=>x[1]));
  const days=new Map(d.days),bars=[];
  if(from!==to)for(let date=from;date<=to;date=addDays(date,1)){
    const v=days.get(date)||0;
    bars.push(`<button data-date="${date}" title="${date} · ${money(v)}">${Math.round(v)}<i style="height:${Math.max(2,100*v/max)}px"></i>${date.slice(8)}.${date.slice(5,7)}</button>`);
  }
  $("summary").innerHTML=`<div class="metrics">
   ${card("Поръчана стойност",money(d.gross),n+" поръчки · средно "+money(n?d.gross/n:null))}
   ${card("Доставени от тях",money(d.delivered),total("delivered")+" доставени · "+d.pending+" в процес")}
   ${card("Реклама · Meta",money(a?.amount??combined),adNote)}
   ${card("Прогнозен резултат",money(result),result==null?"Недостатъчни данни":"След реклама, преди общи разходи")}</div>
   ${warning}
   <section class="card stack"><div class="row spread"><h2>По магазини</h2><a href="/poruchki/?${new URLSearchParams({from,to,shop})}">Виж поръчките ↗</a></div>
   <div class="scroll"><table class="tbl"><thead><tr><th>Магазин</th><th>Общо</th><th>Стойност</th><th>В процес</th><th>Доставени</th><th>Върнати</th><th>Отказани</th></tr></thead><tbody>
   ${[...d.byShop].sort((a,b)=>b.gross-a.gross).map(s=>`<tr><td><button class="pick" data-id="${e(s.id)}">${e(s.label)}</button>${s.stale?" ⚠":""}</td><td>${s.count}</td><td>${money(s.gross)}</td><td>${s.pending}</td><td>${s.delivered}</td><td>${s.returned}</td><td>${s.canceled}</td></tr>`).join("")}</tbody></table></div>
   <small>По дата на поръчката в София, с доставка, включително върнати. Без отказани, изоставени, дубликати и магазини в Полша.</small>
   ${bars.length?'<h3>Поръчана стойност по дни · €</h3><div class="charts">'+bars.join("")+'</div>':""}</section>
   <details class="card"><summary>Логистика по договор · ${d.freight?.length||0} пратки</summary>
   <p><a href="/logistika/">Логистика и договори ↗</a> · Сумите са прогнозни, без ДДС и месечен абонамент. При липса на данни приемаме 1 кг, адрес, първи ценови диапазон и брой според редовете в поръчката. Реалната куриерска сума замества доставката и таксата за наложен платеж.</p>
   ${(d.freight||[]).map(f=>`<p><a href="/logistika/?id=${encodeURIComponent(f.id)}">№${e(f.number)}</a> · ${e(f.origin)} → ${e(f.country)} · ${e(f.day)}${f.orderDate?" по заявка":""} · ${f.error?e(f.error):[f.actual?"Цена от куриер":f.missingFuel?"Липсва горивна добавка":"При доставка "+money(f.delivered),f.defaultWeight?"Примерно тегло":f.kg+" кг",f.defaultVolume?"Първи диапазон":"Зададен обем"].join(" · ")}</p>`).join("")}</details>
   <details class="card"><summary>Как се изчислява прогнозата</summary>
   <p>Доставени без ДДС ${money(d.net)} · Стока за доставените ${d.missing.length?"непълна":money(d.goods)} · Логистика и такси ${money(d.fees)} (${d.estimatedFees} оценки) · Корекции ${money(d.extra)}</p>
   <p>За чакащите умножаваме сумата без ДДС минус себестойността по дела на доставените сред приключените поръчки от предходните 90 дни без последните 12 за магазина. Нужни са поне 10. Изваждаме куриерите, корекциите и рекламата. Включваме обработка, други разходи и връщания по държави. Приоритет има реалната цена, после договорът. Без договор използваме записаната цена, зададената тарифа или средна цена от поне 10 платени доставки.</p>
   <p>Преди реклама <b>${money(d.beforeAds)}</b>. Използваме текущите складови цени и настройки. Общите разходи на фирмата са отделно. Не въвеждай повторно вече включени разходи.</p></details>`;
}
async function load(){
  const from=$("start").value,to=$("end").value,shop=$("shop").value;
  if(!from||!to||from>to||to>today()||Date.parse(to)-Date.parse(from)>92*86400000){$("stamp").textContent="Избери до 93 дни до днес.";return;}
  const id=++seq,m=to.slice(0,7),query="?"+new URLSearchParams({from,to,shop});
  const state=current={from,to,shop,errors:[],waitAds:true,waitData:true};
  $("stamp").textContent="Обновяване…";
  $("ranges").querySelectorAll("button").forEach(b=>b.setAttribute("aria-pressed",b.dataset.key===range));
  $("month").textContent="Счетоводство · цялата фирма · "+m;
  $("report").textContent="Отделен месечен отчет по доставки и въведени документи. Корекциите от таблото не участват.";
  $("links").innerHTML=[["director","Финансов директор"],["nastroiki","ДДС"],["razhodi","Разходи"]].map(([k,l])=>`<a href="/schetovodstvo/?m=${m}#${k}">${l} ↗</a>`).join("")+'<a href="/menidzhar/#pechalba">Тарифи по държави ↗</a><a href="/sklad/">Склад ↗</a><a href="/magazini/">Магазини ↗</a>';
  $("books").onclick=async()=>{
    $("report").textContent="Зареждане…";
    try{
      const r=await api("/api/acc/report?from="+m+"&to="+m);
      if(seq!==id)return;
      const x=r.months[0];
      $("report").textContent="Нетни продажби "+money(x.revenueNet)+" · Внесена реклама "+(x.adsMeta?money(x.adsMeta):"няма отчетена сума")+" · "+(x.cogsMissing||r.vatMissing.length||!x.adsMeta?"Провери рекламата, ДДС и себестойността в отчета.":"Предварителен резултат по въведените данни "+money(x.profit));
    }catch{if(seq===id)$("report").textContent="Отчетът е недостъпен. Опитай пак.";}
  };
  $("save").disabled=true;$("log").textContent="";
  draw(state);
  await Promise.all(["data","ads"].map(async key=>{
    try{
      const v=await api("/api/acc/profit"+(key==="ads"?"-meta":"")+query);
      if(seq!==id)return;
      if(key==="data"){
        $("shop").innerHTML='<option value="">Всички магазини</option>'+options(v.all);
        $("shop").value=shop;
        const prev=$("target").value;
        $("target").innerHTML='<option value="">Избери магазин</option>'+options(v.byShop);
        $("target").value=shop||prev;
        $("day").min=from;$("day").max=to;
        if($("day").value<from||$("day").value>to)$("day").value=to;
        $("save").disabled=busy;
        $("log").innerHTML=v.edits.map(x=>`<p>${e(x.day)} · ${e(v.all.find(s=>s.id===x.shop)?.label)} · <b>${money(x.amount)}</b> · ${e(x.reason)} · ${e(x.who)} · ${dt(x.at)}</p>`).join("")||"Няма корекции за периода.";
      }
      state[key]=v;
    }catch(err){state.errors.push((key==="data"?"Поръчки":"Meta")+" · "+err.message);}
    if(seq!==id)return;
    state[key==="data"?"waitData":"waitAds"]=false;
    draw(state);
  }));
  if(seq===id)$("stamp").textContent=from+" – "+to+" · "+new Date().toLocaleTimeString("bg-BG");
}
function choose(k){
  range=k;
  const p=ranges()[k];
  $("start").value=p.from;$("end").value=p.to;load();
}
async function init(){
  const u=await shell("pechalba");
  if(u.role!=="admin")throw Error("Само за администратор.");
  $("ranges").innerHTML=["today","yesterday","d7","d30","month"].map(k=>`<button type="button" class="btn" data-key="${k}">${ranges()[k].label}</button>`).join("");
  $("ranges").onclick=ev=>{if(ev.target.dataset.key)choose(ev.target.dataset.key)};
  $("refresh").onclick=()=>range?choose(range):load();
  $("filters").onsubmit=ev=>{ev.preventDefault();range="";load()};
  $("shop").onchange=()=>load();
  $("start").onchange=$("end").onchange=()=>{range=""};
  $("summary").onclick=ev=>{
    const {id,date}=ev.target.closest("button")?.dataset||{};
    if(id){$("shop").value=id;load();}
    if(date){range="";$("start").value=$("end").value=date;load();}
  };
  $("edit").onsubmit=async ev=>{
    ev.preventDefault();
    if(busy||!current.data)return;
    busy=true;$("save").disabled=true;
    const body={day:$("day").value,amount:Number($("amount").value),reason:$("reason").value,shop:$("target").value,id:editId};
    try{
      await api("/api/acc/profit",{method:"POST",body});
      editId=crypto.randomUUID();$("amount").value=$("reason").value="";
      $("message").textContent="Записано в историята на таблото.";await load();
    }catch(err){$("message").textContent=err.message+" Провери историята преди повторен опит.";}
    finally{busy=false;$("save").disabled=!current.data;}
  };
  choose("today");
  setInterval(()=>{if(!document.hidden&&!busy&&range&&!document.querySelector("details.card[open]")&&!current.waitData&&!current.waitAds)choose(range)},300000);
}
init().catch(err=>{$("summary").textContent=err.message});
