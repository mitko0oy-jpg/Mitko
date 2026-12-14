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

function showRegistration(open) {
  if (typeof open !== "boolean") return;
  $("registrationLink").textContent = $("registrationLink").href;
  $("registrationState").textContent = open ? "Отворена" : "Спряна";
  $("registrationNote").textContent = open
    ? "Всеки с линка може да създаде отделна фирма без карта и да започне с план „Старт“ за до 3 активни магазина. Имейлът служи за вход и не се потвърждава с код."
    : "Нови регистрации през линка са спрени. Съществуващите профили и ръчното добавяне на фирми продължават да работят.";
  $("toggleRegistration").textContent = open ? "Спри новите регистрации" : "Разреши регистрациите";
  $("toggleRegistration").onclick = async () => {
    $("toggleRegistration").disabled = true;
    $("registrationMessage").textContent = "";
    try {
      const state = await api("/api/companies/registration", {method:"POST",body:{open:!open}});
      showRegistration(state.registrationOpen);
    } catch (e) {
      $("registrationMessage").textContent = e.message;
    } finally { $("toggleRegistration").disabled = false; }
  };
  $("copyRegistration").onclick = async () => {
    try {
      await navigator.clipboard.writeText($("registrationLink").href);
      $("registrationMessage").textContent = "Линкът е копиран.";
    } catch { $("registrationMessage").textContent = "Маркирай и копирай адреса на страницата."; }
  };
  $("registrationPanel").hidden = false;
}

async function load() {
  try {
    const data = await api("/api/companies");
    plans=catalog(data,{allowTest:true});
    $("catalog").innerHTML=plans.cards();
    $("newPlan").innerHTML=plans.choices({level:1,extra:0});
    render(data.companies);
    showRegistration(data.registrationOpen);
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
