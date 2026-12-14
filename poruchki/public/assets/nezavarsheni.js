// Unfinished orders: who typed a phone in a shop's order form and did not send it.
import {initRecovery} from "./recovery.js";
import { api, esc, shell, when, eur, num } from "./app.js";
import { openOrderForm } from "./order-form.js";
import { openMessage, openReminderSettings, reminderInfo } from "./carts.js";

const $ = (id) => document.getElementById(id);
const me = await shell("nezavarsheni");

const state = { tab: "open", shop: "", leads: [], age: -1, carts: [], total: 0 };
let shops = [];

const line = `<script src="${location.origin}/c.js" defer></script>`;
$("line").textContent = line;
$("copy").onclick = async () => {
  try {
    await navigator.clipboard.writeText(line);
    $("copy").textContent = "Копирано ✓";
  } catch {
    $("copy").textContent = "Маркирай реда и копирай";
  }
};

function since(iso) {
  const m = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60000));
  if (m < 60) return m < 1 ? "току-що" : `преди ${m} мин`;
  const h = Math.floor(m / 60);
  return h < 24 ? `преди ${h} ч` : `преди ${Math.floor(h / 24)} д`;
}

function card(l) {
  const status = l.order_id
    ? `<a class="badge delivered" href="/poruchka/?id=${l.order_id}">поръча № ${esc(l.order_no || "")}</a>`
    : l.typing
      ? `<span class="badge new">попълва сега</span>`
      : l.status === "dismissed"
        ? `<span class="badge archived">скрита</span>`
        : `<span class="badge returned">не завърши</span>`;
  const acts = [];
  if (!l.order_id) {
    if (l.phone) acts.push(`<a class="btn sm" href="tel:${esc(l.phone)}">Обади се</a>`);
    if (l.phone) acts.push(`<button class="btn sm" data-act="sms" data-id="${l.id}">SMS</button>`);
    if (l.email) acts.push(`<button class="btn sm" data-act="email" data-id="${l.id}">Имейл</button>`);
    acts.push(`<button class="btn primary sm" data-act="order" data-id="${l.id}">Създай поръчка</button>`);
    acts.push(l.status === "dismissed" ? `<button class="btn sm" data-act="restore" data-id="${l.id}">Върни</button>` : `<button class="btn sm" data-act="dismiss" data-id="${l.id}">Скрий</button>`);
  }
  const sent = (l.messages || []).filter(m => m.ok).length || l.reminders || 0;
  const amount = l.value?.eur > 0 ? eur(l.value.eur,true) : esc(l.total || "—");
  const extra = [l.email,l.city,l.address,l.orders_before && !l.order_id ? "Предишни поръчки · "+l.orders_before : ""].filter(Boolean).map(esc);
  const history = (l.messages || []).map(m => `<div class="${m.ok ? "" : "err"}">${m.channel === "sms" ? "SMS" : "Имейл"} ${m.ok ? "✓" : "✗"} · ${when(m.at)} ${m.step !== "manual" ? "· автоматично" : ""} ${esc(m.error || "")}</div>`).join("");
  return `<tr><td><strong>${esc(l.name || "Без име")}</strong>${l.known?" · повторно посещение":""}
      <small>${l.phone ? `<a href="tel:${esc(l.phone)}">${esc(l.phone)}</a>` : esc(l.email)}</small>
      <details><summary>Данни и история</summary>${extra.join("<br>")}${history}</details></td>
    <td><b>${esc(l.shop_label)}</b><small>${(l.cart || []).map(esc).join(" · ") || "Няма данни за продукти"}</small></td>
    <td class="od-amount"><strong>${amount}</strong>${l.value?.currency && l.value.currency !== "EUR" ? `<small>${esc(l.total)}</small>` : ""}</td>
    <td><span title="${when(l.last_at)}">${since(l.last_at)}</span><small>${status}</small>
      <small>${sent ? "Изпратени · " + sent : "Без напомняне"}</small></td>
    <td><div class="od-acts">${acts.join("") || `<a href="/poruchka/?id=${l.order_id}">Виж поръчката ↗</a>`}</div></td></tr>`;
}

const bands = [[0,1,"До 1 час"],[1,6,"1 – 6 часа"],[6,24,"6 – 24 часа"],[24,72,"24 – 72 часа"]];
const band = c => bands.findIndex(([a,b]) => Math.max(0,c.hours) >= a && c.hours < b);
const value = carts => eur(carts.reduce((a,c)=>a + (c.value?.eur || 0),0),true);
function overview(d) {
  const {carts,recovered:r}=d;
  const priced = carts.filter(c=>c.value?.eur > 0);
  const stat = (title,n,note) => `<div class="od-metric"><span>${title}</span><strong>${n}</strong><small>${note}</small></div>`;
  $("sstats").innerHTML =
    stat("Отворени колички",num(carts.length),"Последните 72 часа") +
    stat("Стойност на количките",priced.length || !carts.length ? value(carts) : "—", "С известна сума · "+priced.length+" от "+carts.length) +
    stat("Без напомняне",num(carts.filter(c=>!c.reminders).length),"Последните 72 часа") +
    stat("Завършени днес",num(r.n)+" · "+eur(r.sum,true),"След напомняне · "+num(r.afterReminder));
  $("coverage").textContent = (carts.length === 400 ? "Показани са последните 400 колички. " : "") + "Избери период, за да видиш клиентите. Стойността на количките не влиза в продажбите.";
  $("ages").innerHTML = bands.map(([, ,name],i) => {
    const group=carts.filter(c=>band(c)===i);
    return `<button type="button" aria-pressed="${i===state.age}" data-age="${i}">
      <span>${name}</span><strong>${group.length}</strong><small>${group.length && !group.some(c=>c.value?.eur)?"—":value(group)}</small>
      <i><i style="width:${group.length*100/Math.max(1,carts.length)}%"></i></i></button>`;
  }).join("");
}
function visible() {
  const byId=new Map(state.leads.map(l=>[Number(l.id),l]));
  const rows=state.age < 0 ? [...state.leads] : state.carts.filter(c=>band(c)===state.age).map(c=>byId.get(Number(c.id)) || {...c,typing:c.hours<0.25});
  const q=$("findLead").value.trim().toLowerCase().replace(/\s/g,"");
  const mode=$("sortLead").value;
  return rows.filter(l=>
    (!$("untouched").checked || !(l.reminders || l.messages?.some(m=>m.ok))) &&
    (!q || [l.name,l.phone,l.email,l.shop_label,l.city,...(l.cart || [])].some(v=>String(v||"").toLowerCase().replace(/\s/g,"").includes(q)))
  ).sort((a,b)=> mode==="value" ? (b.value?.eur || 0)-(a.value?.eur || 0) : (Date.parse(b.last_at)-Date.parse(a.last_at))*(mode==="old"?-1:1));
}
function draw() {
  const rows = visible();
  $("leadCount").textContent = (state.age<0?"":bands[state.age][2]+" · ")+num(rows.length)+" резултата"+(state.age<0 && state.total>state.leads.length?" от последните "+state.leads.length:"");
  $("list").innerHTML = rows.length ? `<table class="od-leads"><thead><tr><th>Клиент</th><th>Магазин и продукти</th><th>Стойност</th><th>Активност</th><th>Действия</th></tr></thead><tbody>${rows.map(card).join("")}</tbody></table>`
    : '<p class="empty">Няма резултати за този избор.</p>';
}
let run=0;
async function load() {
  const n=++run, shop=encodeURIComponent(state.shop);
  state.leads=[]; state.carts=[];
  $("list").textContent="Зареждам…";
  $("ages").replaceChildren();
  $("sstats").textContent="Обновявам количките…";
  const [leads,stream]=await Promise.allSettled([api(`/api/leads?tab=${state.tab}&shop=${shop}`),api(`/api/leads/stream?shop=${shop}`)]);
  if (n!==run) return;
  if(stream.status==="fulfilled") {state.carts=stream.value.carts; overview(stream.value);}
  else {state.age=-1; $("sstats").textContent=stream.reason.message;}
  if(leads.status==="rejected") { $("list").textContent=leads.reason.message; return; }
  const d=leads.value;
  state.leads=d.leads;
  state.total=d.counts?.[state.tab] || 0;
  if (!d.counts?.all) $("setup").open = true;
  for (const b of $("tabs").querySelectorAll("button")) {
    b.classList.toggle("on",b.dataset.tab===state.tab);
    b.querySelector(".n").textContent=d.counts?.[b.dataset.tab] ?? "";
  }
  draw();
}
$("ages").onclick=e=>{
  const b=e.target.closest("[data-age]");
  if (!b) return;
  state.age=state.age===+b.dataset.age ? -1 : +b.dataset.age;
  if(state.tab!=="open") {state.tab="open";load();return;}
  for(const a of $("ages").children) a.setAttribute("aria-pressed",String(+a.dataset.age===state.age));
  draw();
};
$("findLead").oninput=$("sortLead").onchange=$("untouched").onchange=draw;
$("resetLead").onclick=()=>{
  state.shop=$("shop").value=$("findLead").value="";
  state.tab="open";state.age=-1;$("sortLead").value="recent";$("untouched").checked=false;
  load();
};
$("tabs").onclick=e=>{
  const b=e.target.closest("button[data-tab]");
  if(b){state.tab=b.dataset.tab;state.age=-1;load();}
};
$("shop").onchange = () => {state.shop=$("shop").value;load();};
$("reload").onclick=load;
initRecovery(me.owner&&me.role==="admin",load);
$("remSet").onclick = () => openReminderSettings(me.role === "admin").catch((e) => alert(e.message));
reminderInfo().catch(() => null);
setInterval(()=>{
  if(document.visibilityState==="visible" && !document.querySelector("dialog[open], #list details[open], #list :focus, #findLead:focus") && scrollY<180) load();
},60000);

$("list").onclick = async (e) => {
  const b = e.target.closest("button[data-act]");
  if (!b) return;
  const id = Number(b.dataset.id);
  const l = visible().find((x) => Number(x.id) === id);
  if (!l) return;
  b.disabled = true;
  try {
    if (b.dataset.act === "sms" || b.dataset.act === "email") {
      if (await openMessage(b.dataset.act, l)) await load();
    } else if (b.dataset.act === "order") {
      const r = await openOrderForm({ mode: "new", shops, order: { shop: l.shop, customer_name: l.name, phone: l.phone, email: l.email || "", city: l.city, address: l.address } });
      if (r?.id) {
        await api(`/api/leads/${id}`, { method: "POST", body: { action: "ordered", orderId: r.id } });
        location.href = `/poruchka/?id=${r.id}`;
        return;
      }
    } else {
      await api(`/api/leads/${id}`, { method: "POST", body: { action: b.dataset.act } });
      await load();
    }
  } catch (err) {
    alert(err.message);
  } finally {
    b.disabled = false;
  }
};

try {
  const s = await api("/api/settings");
  shops = s.shops.filter((x) => x.active);
  $("shop").innerHTML += shops.map((x) => `<option value="${esc(x.id)}">${esc(x.label)}</option>`).join("");
} catch {
  /* the list works without the shop filter */
}
load();
