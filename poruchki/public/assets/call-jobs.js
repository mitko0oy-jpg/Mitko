// The same private, per-admin jobs as the call supervisor chat. Reading the
// tab never prepares a list, starts a queue, or retries a request.
import { addDays, today } from "./app.js";

const statuses = new Map(Object.entries({
  clear: "Проверен", ready: "Подготвен", unverified: "Без проверка", waiting: "Чака",
  calling: "Набиране", done: "Проведен разговор", no_answer: "Без отговор",
  held: "Извън списъка за набиране", stopped: "Спрян", skipped: "Пропуснат",
  failed: "Неуспешен", excluded: "Изключен", error: "Грешка", changed: "Променени данни",
  missing: "Липсва запис", busy: "Заето", paused: "На пауза", source: "Непотвърдена доставка"
}));
const offers = {
  gel3: "3 гела за 15,90 €",
  standard: "3 гела за 15,90 € или 3 гела и 12 лепенки за 19,90 €"
};
const dateBG = iso => String(iso).split("-").reverse().join(".");
const period = job => dateBG(job.from) + " – " + dateBG(job.to);
const count = n => n === 1 ? "1 клиент" : n + " клиенти";
const active = job => job.rows.some(r => ["waiting", "calling"].includes(r.status));
const expired = job => !(Date.now() - Date.parse(job.at) < 86400000);
const masked = row => "••• " + (/^\d{3}$/.test(row.last) ? row.last : "···");
const inFlight = new Set(), uncertain = new Set(), invalidSelection = new Set();
const parseLabels = text => [...new Set(text.split(/[\s,;]+/).filter(Boolean))];
const validLabels = labels => Array.isArray(labels) && labels.length > 0 && labels.length <= 20 &&
  labels.every(value => typeof value === "string" && /^\d{1,12}$/.test(value));
const tomorrow = () => addDays(today(),1);
const validScope = job => job.scheduledDay == null ? job.rows.length <= 20 :
  job.scheduledDay === tomorrow() && job.shop === "bg" && !job.labels && !job.pilot &&
  job.rows.length <= 100 && job.rows.length <= job.count && job.rows.every(r=>r.shop==="bg");
const selectedOnly = job => !invalidSelection.has(job.id) && (job.labels == null ||
  (validLabels(job.labels) && job.rows.every(r => job.labels.includes(String(r.label)))));
const ready = job => !job.sent && !expired(job) && !uncertain.has(job.id) && !inFlight.has(job.id)
  && validScope(job) && selectedOnly(job) && job.verified === true && job.rows.length && job.rows.every(r => r.status === "clear");

export async function mountCallJobs(root, {api, esc, refresh}) {
  const request = body => api("/api/manager-chat", {method:"POST", body:{area:"calls", ...body}});
  const host = document.createElement("div");
  host.className = "stack";
  root.replaceChildren(host);
  const el = selector => host.querySelector(selector);
  const current = () => host.parentNode === root && host.isConnected;
  let jobs = [], pending = false;
  const notice = (text, error = false) => {
    const out = el("[data-notice]");
    out.className = error ? "co-error" : "co-muted";
    out.textContent = text;
    out.hidden = !text;
  };
  function lock(value) {
    pending = value;
    host.setAttribute("aria-busy", String(value));
    host.querySelectorAll("input,button,select").forEach(field => { field.disabled = value; });
  }

  async function load() {
    host.innerHTML = '<div class="co-panel" role="status">Зареждам списъците за обратна връзка…</div>';
    try {
      const result = await request({action:"jobs"});
      if (!current()) return;
      jobs = result.jobs;
      render(jobs.find(active) || jobs[0]);
    } catch (e) {
      host.innerHTML = '<div class="co-panel co-error" role="alert">' + esc(e.message)
        + ' <button type="button" class="btn">Опитай отново</button></div>';
      el("button").onclick = load;
    }
  }

  function render(job, message = "") {
    const now = today();
    const tomorrowISO = addDays(now,1);
    const scheduled = !!job?.scheduledDay;
    const shop = document.getElementById("shop");
    const options = shop?.options?.length ? Array.from(shop.options) : [new Option("Всички магазини","")];
    const draft = job && !job.sent;
    const canLaunch = job && ready(job);
    const rows = job?.rows || [];
    const n = rows.length;
    const remaining = job?.pilot && ["done","no_answer","failed","skipped","stopped"].includes(rows[0]?.status)
      ? rows.slice(1).filter(r=>r.status==="held" || r.status==="clear").map(r=>r.label) : [];
    const canStop = job && (job.sent || uncertain.has(job.id)) &&
      rows.some(r => !["done","excluded","held","stopped","skipped","no_answer","failed"].includes(r.status));
    const label = j => period(j) + " · " + count(j.rows.length) + (j.scheduledDay ? " · За " + dateBG(j.scheduledDay) : "") + " · " +
      (active(j) ? (j.scheduledDay > now ? "Насрочен" : "В ход") : j.sent ? "Изпратен" : !j.rows.length ? "Празен" : expired(j) ? "Изтекъл" : "Подбор");
    const hint = !job ? "" : !selectedOnly(job) ? "Системата не потвърди избраните номера. Стартът е блокиран." :
      !n ? "Няма подходящи клиенти. Пробвай с друг период." :
      uncertain.has(job.id) ? "Няма потвърден резултат. Провери статуса преди следващо действие." :
      inFlight.has(job.id) ? "Изчаква се отговор от агента. После обнови списъците." :
      job.sent ? (job.pilot ? "Само първият клиент е избран за обаждане. Няма повторно набиране." :
        "Последни данни от агента. Обнови статуса за текущите резултати.") :
      scheduled && job.scheduledDay !== tomorrowISO ? "Датата вече не е утрешният ден. Подготви нов списък." :
      expired(job) ? "Изминали са 24 часа. Подготви нов списък." :
      !canLaunch ? "Списъкът не е потвърден. Направи нов подбор." :
      "Провери номерата и съгласието за контакт преди старт.";
    const orderLink = r => /^o[1-9]\d*$/.test(r.ref) ?
      `<a href="/poruchka/?id=${r.ref.slice(1)}" target="_blank" rel="noopener">№ ${esc(r.label)} ↗</a>` : "№ " + esc(r.label);
    host.innerHTML = `
      <section class="co-panel stack">
        <div class="co-row"><strong>Обратна връзка за гела · България</strong>
          <button type="button" class="btn sm" data-reload>Обнови списъците</button></div>
        <details ${!job || !n || (draft && !canLaunch) ? "open" : ""}>
          <summary>Нов списък</summary>
          <form class="stack">
            <div class="co-muted">По дата на поръчката. Подбираме клиенти с доставка отпреди повече от 14 дни. Пропускаме отказалите контакт и скорошните разговори.</div>
            <div class="co-actions">
              <label>От <input name="from" type="date" required max="${now}" value="${addDays(now,-90)}"></label>
              <label>До <input name="to" type="date" required max="${now}" value="${addDays(now,-15)}"></label>
              <label>Брой <input name="count" type="number" min="1" max="20" required value="10"></label>
              <label>Магазин <select name="shop" style="max-width:100%">${options.map(o =>
                `<option value="${esc(o.value)}" ${o.selected?"selected":""}>${esc(o.textContent)}</option>`).join("")}</select></label>
            </div>
            ${options.some(o=>o.value==="bg") ? `<label class="chk"><input type="checkbox" data-tomorrow> Само на дата ${dateBG(tomorrowISO)} · 10:00–19:00 ч. · BeeVenom BG</label>` : ""}
            <details data-specific>
              <summary>Само определени поръчки</summary>
              <label>Номера на поръчки
                <input type="text" name="labels" placeholder="Например 123, 456, 789" autocomplete="off" maxlength="400" style="max-width:100%">
              </label>
              <div class="co-muted">Раздели номерата със запетая или интервал. Избраният период, магазинът и проверките за отказ остават в сила.</div>
            </details>
            <div class="co-actions"><button type="submit" class="btn primary">Подбери клиенти</button>
              <small class="co-muted" data-limit>До 20 души. Подборът не започва обаждания.</small></div>
          </form>
        </details>
        ${job ? `<div class="co-row"><label>Моите списъци
          <select data-batch style="max-width:100%">${jobs.map((j,i) =>
            `<option value="${i}" ${j.id===job.id?"selected":""}>${esc(label(j))} · ${jobs.length-i}</option>`).join("")}</select></label>
          ${n ? '<button type="button" class="btn" data-status>Обнови статуса</button>' : ""}
          ${canStop ? '<button type="button" class="btn danger" data-stop>Спри чакащите</button>' : ""}</div>` : ""}
        <div data-notice role="status" aria-live="polite"></div>
      </section>
      ${job ? `<section class="co-panel stack">
        <div class="co-row"><strong>${draft ? "Подбрани" : "В списъка"} · ${n} от ${esc(job.count)}</strong>
          <span class="co-muted">${esc(job.examined)} поръчки · ${esc(job.delivered)} доставени · ${esc(job.eligible)} след филтрите</span></div>
        <div class="co-muted">${hint}</div>
        ${scheduled ? `<div class="co-note">BeeVenom BG · ${esc(offers.gel3)} · Само на ${esc(dateBG(job.scheduledDay))}, 10:00–19:00 ч. българско време. По един опит на клиент. Без прехвърляне за следващия ден.</div>` : ""}
        ${validLabels(job.labels) ? `<div class="co-muted">Избрани поръчки · ${esc(job.labels.join(", "))}</div>` : ""}
        ${job.sent && n ? `<div class="co-muted">${scheduled?"":esc(offers[job.offer==="gel3"?"gel3":"standard"])+" · "}${rows.filter(r=>r.status==="done").length} проведени · ${rows.filter(r=>r.status==="waiting").length} чакат</div>` : ""}
        ${remaining.length?`<div class="co-actions"><button class="btn" type="button" data-remaining>Подготви останалите · ${remaining.length}</button><small class="co-muted">Нова проверка без набиране.</small></div>`:""}
        ${canLaunch && scheduled ? `<div class="co-actions"><button type="button" class="btn primary" data-all>Насрочи за ${esc(dateBG(job.scheduledDay))} · ${count(n)}</button></div>` : canLaunch ? `<div class="co-actions">
          <label>Оферта <select data-offer style="max-width:100%"><option value="gel3">${offers.gel3}</option><option value="standard">${offers.standard}</option></select></label>
          <button type="button" class="btn primary" data-one>${n===1?"Едно обаждане":"Само първия клиент"}</button>
          <button type="button" class="btn" data-all>${n===1?"До два опита":"Целия списък · "+n}</button>
        </div>` : ""}
        ${rows.map(r=>`<div class="co-item co-row">
          <span>${orderLink(r)} · ${esc(r.store)} · ${esc(masked(r))}</span>
          <span class="co-muted">${statuses.get(r.status) || "За проверка"}</span>
        </div>`).join("")}
      </section>` : ""}`;
    notice(message);
    el("[data-reload]").onclick = load;
    const countField = el('[name="count"]');
    const schedule = el("[data-tomorrow]");
    const shopField = el('[name="shop"]');
    const labelField = el('[name="labels"]');
    let previousCount = countField.value;
    let previousShop = shopField.value;
    if (schedule) schedule.onchange = () => {
      if (schedule.checked && labelField.value.trim()) {
        schedule.checked = false;
        return notice("Изчисти въведените номера, за да подбереш клиенти за утре.",true);
      }
      if (schedule.checked) previousShop = shopField.value;
      shopField.value = schedule.checked ? "bg" : previousShop;
      countField.max = schedule.checked ? "100" : "20";
      el("[data-specific]").hidden = schedule.checked;
      el("[data-limit]").textContent = schedule.checked ?
        "До 100 души. Един опит на клиент. За насрочване се изисква отделно потвърждение." :
        "До 20 души. Подборът не започва обаждания.";
      notice("");
    };
    labelField.oninput = e => {
      const labels = parseLabels(e.target.value);
      if (!countField.readOnly) previousCount = countField.value;
      countField.readOnly = !!labels.length;
      countField.value = labels.length ? String(labels.length) : previousCount;
      el("[data-limit]").textContent = labels.length ?
        "Само избраните поръчки · " + labels.length + " от 20. Без обаждане." :
        "До 20 души. Подборът не започва обаждания.";
    };
    el("form").onsubmit = e => {
      e.preventDefault();
      const p = Object.fromEntries(new FormData(e.target));
      const requested = p.labels.trim();
      const labels = parseLabels(requested);
      delete p.labels;
      if (schedule?.checked) {
        if (tomorrowISO !== tomorrow()) return notice("Обнови списъците, за да видиш актуалната дата.",true);
        if (p.shop !== "bg" || requested) return notice("За утре избери BeeVenom BG без ръчно въведени номера.",true);
        p.scheduledDay = tomorrowISO;
      }
      if (requested && !validLabels(labels))
        return notice("Въведи до 20 номера на поръчки. Използвай само цифри, до 12 на номер.",true);
      if (p.from > p.to || Date.parse(p.to)-Date.parse(p.from) > 366*86400000)
        return notice("Избери период до една година с начална дата преди крайната.",true);
      run({action:"prepare",...p,count:labels.length || Number(p.count),...(labels.length?{labels}:{})});
    };
    if (!job) return;
    el("[data-batch]").onchange = e => render(jobs[Number(e.target.value)]);
    if (!n) return;
    el("[data-status]").onclick = () => run({action:"status",batch:job.id});
    if (remaining.length) el("[data-remaining]").onclick = () => run({action:"prepare",labels:remaining,count:remaining.length,shop:job.shop,from:job.from,to:job.to});
    if (canStop) el("[data-stop]").onclick = () => confirmJob(job, "stop");
    if (canLaunch) {
      if (!scheduled) {
        el("[data-offer]").onchange = e => { el("[data-one]").hidden = e.target.value !== "gel3"; };
        el("[data-one]").onclick = () => confirmJob(job,"launch",true);
      }
      el("[data-all]").onclick = () => confirmJob(job,"launch",false);
    }
  }

  function confirmJob(job, action, pilot = false) {
    const launch = action === "launch";
    const scheduled = !!job.scheduledDay;
    const offer = launch && (scheduled ? "gel3" : el("[data-offer]").value);
    if (pending || el("dialog") || (launch && (!ready(job) || (pilot && (scheduled || offer !== "gel3"))))) return;
    const first = job.rows[0];
    const single = pilot || job.rows.length === 1;
    const target = scheduled ? "BeeVenom BG · " + count(job.rows.length) + " · Само на " + esc(dateBG(job.scheduledDay)) :
      single ? "Само поръчка № " + esc(first.label) + " · " + esc(masked(first)) +
      (pilot ? ". Без повторен опит." : ". До два опита.") :
      "Всички от този списък · " + count(job.rows.length) + ". До два опита на клиент.";
    const dialog = document.createElement("dialog");
    dialog.className = "modal";
    dialog.setAttribute("aria-label",launch ? "Потвърди реалните обаждания" : "Спиране на списъка");
    dialog.innerHTML = `<div class="mh"><strong>${!launch ? "Спиране на чакащите" : single ? "Реално обаждане до клиент" : "Реални обаждания до клиенти"}</strong></div>
      <div class="mb">
        <div>Поръчки от ${esc(period(job))}</div>
        ${launch ? `<strong>${target}</strong>
          <div>${esc(offers[offer])}. Доставка до офис 4,90 €, до адрес 5,90 €. Офертата се представя само при интерес от доволен клиент.</div>
          <div>Обаждания от 10:00 до 19:00 ч. българско време.</div>
          ${scheduled ? "<div>По един опит на клиент, без повторно набиране. Потвържденията и обажданията за невзети пратки остават на пауза.</div>" : ""}
          <label class="chk"><input type="checkbox" required> Потвърждавам, че ${single ? "този клиент е дал" : "всички избрани клиенти са дали"} съгласие да се обадим с оферта.</label>` :
          "Ще спра чакащите обаждания от този списък. Започнатият разговор може да продължи."}
      </div>
      <div class="mf"><button class="btn" type="button" data-cancel autofocus>Отказ</button>
        <button type="button" class="btn ${launch?"primary":"danger"}" data-confirm ${launch?"disabled":""}>${!launch?"Спри чакащите":scheduled?"Насрочи за "+esc(dateBG(job.scheduledDay)):pilot?"Звънни само на първия":"Започни обажданията"}</button></div>`;
    host.append(dialog);
    dialog.onclose = () => dialog.remove();
    el("[data-cancel]").onclick = () => dialog.close();
    const checkbox = el("dialog input"), button = el("[data-confirm]");
    if (launch) checkbox.onchange = () => { button.disabled = !checkbox.checked; };
    button.onclick = () => {
      if (!dialog.open || pending || !current() || (launch && !checkbox.checked)) return;
      dialog.close();
      if (launch && !ready(job)) return notice("Обнови списъците преди старт.",true);
      run({action,batch:job.id,...(launch?{pilot,offer,approved:true}:{}),...(launch && scheduled ? {scheduledDay:job.scheduledDay} : {})});
    };
    dialog.showModal();
  }

  async function run(body) {
    if (pending || !current() || inFlight.has(body.batch)) return;
    const {action,batch} = body;
    const write = action === "launch" || action === "stop";
    if (batch) inFlight.add(batch);
    lock(true);
    notice(action==="prepare"?"Проверявам доставките и предишните разговори…":"Проверявам при агента…");
    try {
      const {task} = await request(body);
      if (!task || !Array.isArray(task.rows) || (batch && task.id !== batch) || (write && !task.sent))
        throw new Error("Не получих потвърждение от агента.");
      if (body.scheduledDay && (task.scheduledDay !== body.scheduledDay || task.shop !== "bg" ||
          (action === "prepare" && (task.count !== body.count || !validScope(task))))) {
        invalidSelection.add(task.id);
        throw new Error("Датата или подборът не са потвърдени. Обнови списъците и провери статуса.");
      }
      if (body.labels && (JSON.stringify(task.labels)!==JSON.stringify(body.labels) || !selectedOnly(task))) {
        invalidSelection.add(task.id);
        throw new Error("Системата не потвърди избраните номера. Не стартирай този списък.");
      }
      if (batch) uncertain.delete(batch);
      jobs = [task,...jobs.filter(j => j.id !== task.id)].slice(0,30);
      if (current()) {
        if (batch) inFlight.delete(batch);
        pending = false;
        render(task,action==="prepare"?"Списъкът е готов. Няма започнати обаждания.":action==="status"?"Статусът е обновен.":"Виж резултата за всеки номер по-долу.");
        if (write) Promise.resolve().then(()=>refresh?.()).catch(()=>{});
      }
    } catch (e) {
      if (write) uncertain.add(batch);
      if (!current()) return;
      if (write) {
        render(jobs.find(j=>j.id===batch));
        notice(e.message + " Обнови статуса. Няма автоматично повторение.",true);
      } else {
        lock(false);
        notice(e.message,true);
      }
    } finally {
      if (batch) inFlight.delete(batch);
      pending = false;
      host.setAttribute("aria-busy","false");
    }
  }
  await load();
}
