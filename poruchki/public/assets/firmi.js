import {catalog} from "./plans.js";
let plans;
// Companies (platform owner only): create one with its first user, rename, switch off.
import { api, esc, num, shell, when } from "./app.js";

const $ = (id) => document.getElementById(id);
const me = await shell("firmi");
if (!me.owner) {
  $("app").innerHTML = `<p class="err">Тази страница е само за собственика на платформата.</p>`;
  throw new Error("not owner");
}

function render(list) {
  $("count").textContent = `${num(list.length)} фирми`;
  $("list").innerHTML = `<thead><tr><th>Фирма</th><th>Собственик</th><th class="r">Хора</th><th class="r">Магазини</th><th>Абонамент</th><th>Създадена</th><th></th></tr></thead><tbody>${list
    .map(
      (c) => `<tr${c.archived_at ? ' class="muted"' : ""}>
        <td><b>${esc(c.name)}</b>${c.id === 1 ? ' <span class="muted small">(твоята)</span>' : ""}${c.self_registered ? ' <span class="pill">Саморегистрация</span>' : ""}${c.archived_at ? ' <span class="badge archived">спряна</span>' : ""}</td>
        <td>${esc(c.owners || "–")}</td>
        <td class="r">${num(c.users)}</td>
        <td class="r">${num(c.active)}${c.plan.limit==null?"":" / "+num(c.plan.limit)}<div class="muted small">от ${num(c.shops)} общо</div></td>
        <td>${c.id===1? "Пълен достъп":`<div><b>${esc(plans.name(c.plan))}</b>
          ${c.pending?`<p>Заявка · ${esc(plans.name(c.pending))}</p>`:""}
          <div class="od-plan-row"><select aria-label="План на ${esc(c.name)}" id="tier${c.id}">${plans.choices(c.pending || c.plan,c.plan.legacy && !c.pending)}</select>
          <button type="button" class="btn sm" data-plan="${c.id}" data-name="${esc(c.name)}">Приложи</button></div></div>`}</td>
        <td>${when(c.created_at)}</td>
        <td class="r"><button class="btn sm" data-rename="${c.id}" data-name="${esc(c.name)}">Преименувай</button>${
          c.id === 1 ? "" : ` <button class="btn sm" data-archive="${c.id}" data-on="${c.archived_at ? "0" : "1"}">${c.archived_at ? "Пусни" : "Спри"}</button>`
        }</td>
      </tr>`,
    )
    .join("")}</tbody>`;
}

let interestPage=1;
const sources={header:"Меню",hero:"Начало",plans:"Планове",story:"Под плановете",end:"Край",login:"Вход",direct:"Директно",legacy:"Стар линк"};
async function loadInterest(page=1){
  const btn=$("refreshInterest");
  if(btn.disabled) return;
  btn.disabled=true;
  $("interestMessage").textContent="Зареждам…";
  try {
    const {size,stats,items,info,planNames,shopBands}=await api("/api/interest?page="+page);
    const total=stats.reduce((n,r)=>n+Number(r.total),0);
    const recent=stats.reduce((n,r)=>n+Number(r.recent),0);
    const counts=new Map(stats.map(r=>[Number(r.plan),Number(r.total)]));
    $("interestStats").innerHTML=[
      ["Отваряния на формата",info.opens],["Уникални заявки",total],["От тях през последните 7 дни",recent]
    ].map(([label,n])=>`<div class="card" style="flex:1 1 155px"><div class="small muted">${label}</div><b style="font-size:26px">${num(n)}</b></div>`).join("");
    $("planStats").innerHTML=[1,2,3,4,0].map(i=>`<span class="pill">${esc(planNames[i])} · ${num(counts.get(i)||0)}</span>`).join("");
    $("interestTable").innerHTML=items.length?`<table class="tbl"><thead><tr><th>Получена</th><th>Име</th><th>Имейл</th><th>План</th><th>Магазини</th><th>Откъде</th></tr></thead><tbody>${
      items.map(r=>`<tr><td>${esc(when(r.created))}</td><td>${esc(r.name)}</td><td>${esc(r.email)}</td><td>${esc(planNames[r.plan])}</td><td>${esc(r.shop_count==="0"?"Подготвя първия си магазин":r.shop_count??(shopBands[r.shops]||"–"))}</td><td>${esc(sources[r.source]||"Директно")}</td></tr>`).join("")
    }</tbody></table>`:'<p class="muted">Още няма заявки за достъп.</p>';
    interestPage=page;
    $("interestNav").hidden=total<=size;
    $("interestPrev").disabled=page===1;
    $("interestNext").disabled=page*size>=total;
    $("interestPage").textContent=page+" от "+Math.max(1,Math.ceil(total/size));
    $("interestMessage").textContent=info.checked?"Последна тестова заявка · "+when(info.checked):"";
  } catch(e) { $("interestMessage").textContent=e.message; }
  finally { btn.disabled=false; }
}
$("refreshInterest").onclick=()=>loadInterest();
$("interestPrev").onclick=()=>loadInterest(Math.max(1,interestPage-1));
$("interestNext").onclick=()=>loadInterest(interestPage+1);
$("copyInterest").onclick=async()=>{
  const link=location.origin+"/zayavka/";
  try { await navigator.clipboard.writeText(link);$("interestMessage").textContent="Линкът към формата е копиран."; }
  catch { $("interestMessage").textContent=link; }
};

async function load() {
  try {
    const data = await api("/api/companies");
    plans=catalog(data,{allowTest:true});
    $("catalog").innerHTML=plans.cards();
    $("newPlan").innerHTML=plans.choices({level:1,extra:0});
    render(data.companies);
    $("signupNotice").textContent=data.registrationOpen ? "Самостоятелната регистрация е активна." : "Самостоятелната регистрация е спряна. Заявката не създава профил.";
    loadInterest();
  } catch (e) {
    $("list").innerHTML = `<tbody><tr><td class="err">${esc(e.message)}</td></tr></tbody>`;
  }
}

$("newCompany").onsubmit = async (e) => {
  e.preventDefault();
  const f = e.target;
  $("create").disabled = true;
  $("msg").textContent = "";
  try {
    const r = await api("/api/companies", { method: "POST", body: { name: f.name.value, userName: f.userName.value, email: f.email.value, password: f.password.value,plan:plans.pick($("newPlan").value) } });
    render(r.companies);
    $("msg").innerHTML = `<span class="ok">Готово. ${esc(f.email.value)} може да влезе с паролата.</span>`;
    f.reset();
  } catch (err) {
    $("msg").innerHTML = `<span class="err">${esc(err.message)}</span>`;
  } finally {
    $("create").disabled = false;
  }
};

$("list").onclick = async (e) => {
  const r = e.target.closest("[data-rename]");
  const a = e.target.closest("[data-archive]");
  try {
    const planButton=e.target.closest("[data-plan]");
    if(planButton) {
      const id=planButton.dataset.plan;
      const plan=plans.pick($("tier"+id).value);
      if(!confirm(`Да променя ли достъпа на „${planButton.dataset.name}“ на ${plans.name(plan)}? Промяната важи веднага за целия екип. Плащането се урежда отделно.`)) return;
      planButton.disabled=true;
      try{render((await api("/api/companies/"+id,{method:"POST",body:{plan}})).companies);}
      finally{planButton.disabled=false;}
      return;
    }
    if (r) {
      const name = prompt("Ново име на фирмата:", r.dataset.name);
      if (name && name.trim()) render((await api(`/api/companies/${r.dataset.rename}`, { method: "POST", body: { name } })).companies);
    } else if (a) {
      const off = a.dataset.on === "1";
      if (off && !confirm("Да спра ли фирмата? Хората ѝ няма да могат да влизат, докато не я пуснеш пак. Данните остават.")) return;
      render((await api(`/api/companies/${a.dataset.archive}`, { method: "POST", body: { archived: off } })).companies);
    }
  } catch (err) {
    alert(err.message);
  }
};

load();

async function reports(resolve) {
  $("refreshReports").disabled=true;
  $("reportList").querySelectorAll("button").forEach(b=>b.disabled=true);
  try{
    const body=resolve?{action:"resolve",key:resolve.key,count:resolve.count}:{action:"reports"};
    const {reports:items}=await api("/api/onboarding/support",{method:"POST",body});
    $("reportList").innerHTML=items.length?`<table class="tbl"><thead><tr><th>Фирма</th><th>Екран</th><th>Сигнал</th><th>Повторения</th><th>Последно</th><th></th></tr></thead>
      <tbody>${items.map((r,i)=>`<tr><td>${esc(r.company)}</td><td>${esc(r.screen)}</td>
      <td>${esc(r.kind)}${r.status?" · HTTP "+esc(r.status):""}<br><span class="muted small">${esc(r.detail)}</span></td>
      <td>${num(r.count)}</td><td>${when(r.at)}</td><td><button class="btn sm" type="button" data-report="${i}">Отбележи като решен</button></td></tr>`).join("")}</tbody></table>`
      :'<p class="muted small">Няма отворени сигнали.</p>';
    $("reportList").querySelectorAll("button").forEach(b=>b.onclick=()=>reports(items[Number(b.dataset.report)]));
  }catch(e){$("reportList").textContent=e.message;}
  finally{$("refreshReports").disabled=false;}
}
$("refreshReports").onclick=()=>reports();
reports();
