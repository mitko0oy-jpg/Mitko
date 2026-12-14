import {api,shell,esc} from "./app.js";
import {catalog} from "./plans.js";
const me=await shell("planove");
const app=document.getElementById("app");
function render(data) {
  const {current,active,pending}=data;
  const cat=catalog(data);
  app.innerHTML=`<div class="row spread"><h1>Абонамент</h1><a class="btn" href="/magazini/">Управлявай магазините</a></div>
    <div class="row spread"><b>${esc(cat.name(current))}</b><span>Активни магазини · ${active}${current.limit==null?"":" от "+current.limit}</span></div>
    ${cat.cards(current)}
    ${me.owner?'<a class="btn primary" href="/firmi/">Управлявай плановете на фирмите →</a>':current.tester?'':current.legacy?'<p>Запазен е досегашният достъп на фирмата.</p>':`
    <section class="card stack">
      <h2>${pending?"Изчаква потвърждение":"Заяви промяна"}</h2>
      ${pending?`<b>${esc(cat.name(pending))}</b><button type="button" class="btn" id="cancelRequest">Оттегли заявката</button>`:`
      <div class="od-plan-row"><select id="targetPlan" aria-label="Избери план">${cat.choices(current)}</select>
      <button id="submitRequest" type="button" class="btn primary">Изпрати заявка</button></div>`}
      <small>Заявката отива при администратора на платформата. Няма автоматично плащане. Достъпът се променя след потвърждение.</small>
      <div class="err" role="status" id="message"></div>
    </section>`}`;
  const btn=document.querySelector("#submitRequest, #cancelRequest");
  if(btn) btn.onclick=async()=>{
    btn.disabled=true;
    try {
      const plan=pending ? null : cat.pick(document.getElementById("targetPlan").value);
      render(await api("/api/plans",{method:"POST",body:{plan}}));
    } catch(e) { document.getElementById("message").textContent=e.message; }
    finally {btn.disabled=false;}
  };
}
if(me.role!=="admin") app.textContent="Само администраторът на фирмата управлява абонамента.";
else try{render(await api("/api/plans"));}catch(e){app.textContent=e.message;}
