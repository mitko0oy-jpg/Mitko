import { ago, api, esc, num, shell } from "./app.js";
import { mountBlocked } from "./blocked.js";
import { LANG_SHORT } from "./countries.js";

const $ = (id) => document.getElementById(id);
const me = await shell("nastroiki");
const isAdmin = me.role === "admin";

function say(text, ok = true) {
  $("msg").innerHTML = text ? `<div class="note ${ok ? "" : "err"}">${esc(text)}</div>` : "";
}

async function busy(btn, label, fn) {
  const old = btn.textContent;
  btn.disabled = true;
  btn.textContent = label;
  try {
    return await fn();
  } catch (e) {
    say(e.message, false);
  } finally {
    btn.disabled = false;
    btn.textContent = old;
  }
}

function jobText(j) {
  if (!j) return "още не е пускано";
  const i = j.info || {};
  const errs = Object.entries(i.errors || {}).map(([k, v]) => `${k}: ${v}`);
  if (j.job === "sync")
    return `${ago(j.at)} – ${num(i.inserted || 0)} нови, ${num(i.updated || 0)} обновени${i.mw?.enabled ? `, Middleware: ${num(i.mw.matched || 0)}` : ""}${errs.length ? ` · <span class="err">${esc(errs.join("; "))}</span>` : ""}`;
  return `${ago(j.at)} – проверени ${num(i.checked || 0)}, с промяна ${num(i.changed || 0)}${i.matched ? `, намерени по телефон ${num(i.matched)}` : ""}${errs.length ? ` · <span class="err">${esc(errs.join("; "))}</span>` : ""}`;
}

function render(s) {
  const job = (k) => s.jobs.find((j) => j.job === k);
  $("jobs").innerHTML = `<div>Поръчки: ${jobText(job("sync"))}</div><div>Пратки: ${jobText(job("track"))}</div>
    ${s.middleware.enabled ? `<div class="muted">Middleware е свързан – оттам идват товарителниците, докато не ги правим сами.</div>` : ""}
    ${s.fx?.rates?.HUF ? `<div class="muted">Курс: 1 € = ${String(s.fx.rates.HUF).replace(".", ",")} HUF (ЕЦБ${s.fx.date ? `, ${esc(s.fx.date)}` : ""})</div>` : ""}`;

  const hist = s.shops.filter((x) => x.history);
  const errs = s.shops.filter((x) => x.error);
  const live = s.shops.filter((x) => x.hook).length;
  $("shopsInfo").innerHTML = `${num(s.shops.filter((x) => x.active).length)} включени магазина · в реално време: ${num(live)}
    ${hist.map((x) => `<div>${esc(x.label)}: изтегля историята… стигна до ${new Date(x.history.to * 1000).toLocaleDateString("bg-BG")}</div>`).join("")}
    ${errs.map((x) => `<div class="err">${esc(x.label)}: ${esc(x.error)}</div>`).join("")}`;
  for (const b of ["hooks", "history"]) $(b).disabled = !isAdmin;
}

$("sync").onclick = () =>
  busy($("sync"), "Изтеглям…", async () => {
    const r = await api("/api/settings/sync", { method: "POST", body: {} });
    say(`Готово: ${num(r.inserted)} нови и ${num(r.updated)} обновени поръчки.`);
    render(await api("/api/settings"));
  });
$("track").onclick = () =>
  busy($("track"), "Проверявам…", async () => {
    const r = await api("/api/settings/track", { method: "POST", body: {} });
    say(r.couriers.length ? `Проверени ${num(r.checked)} пратки, ${num(r.changed)} с нов статус.` : "Първо свържи Спиди или Еконт.");
    render(await api("/api/settings"));
  });
$("hooks").onclick = () =>
  busy($("hooks"), "Свързвам…", async () => {
    const r = await api("/api/settings/hooks", { method: "POST", body: {} });
    const bad = Object.entries(r.result).filter(([, v]) => v !== "ok");
    say(bad.length ? `Не стана за: ${bad.map(([k, v]) => `${k} (${v})`).join(", ")}` : "Магазините вече пращат поръчките веднага.", !bad.length);
    render(r);
  });
$("history").onclick = () =>
  busy($("history"), "Започвам…", async () => {
    await api("/api/settings/history", { method: "POST", body: { months: Number($("months").value) } });
    say("Историята се изтегля на части, от най-новото назад. Може да отнеме няколко часа – таблото се попълва постепенно.");
    render(await api("/api/settings"));
  });
try {
  render(await api("/api/settings"));
} catch (e) {
  say(e.message, false);
}


// ---- SMS ----
function setupMobica(service) {
  const panel = $("mobica");
  if (!panel || !isAdmin || !me.owner || service?.canManage !== true) return;
  const form = $("mobicaForm"), password = $("mobicaPassword"), check = $("mobicaCheck");
  const send = $("mobicaTest"), confirm = $("mobicaConfirm"), result = $("mobicaResult");
  const receipt = $("mobicaReceipt"), account = $("mobicaAccount");
  const capacity = $("mobicaCapacity"), activate = $("mobicaActivate");
  const selected = service.provider === "mobica", inUse = selected && service.enabled;
  if (selected) $("mobicaRouting").textContent = "За служебните SMS в България е избрана Mobica. При недостатъчен баланс изпращането спира. Обажданията остават през Zadarma, а известията за чужбина през BigArena.";
  const labels = {
    sending: "Тестът е заявен. Изчакваме отговор от Mobica.",
    accepted: "Mobica прие SMS-а. Чакаме потвърждение за доставка.",
    delivered: "Тестовият SMS е доставен.",
    undelivered: "Тестовият SMS не е доставен.",
    unknown: "Няма потвърждение от Mobica. Провери статуса без повторно изпращане.",
    rejected: "Mobica отхвърли заявката за SMS."
  };
  let state = null, pending = false, attempted = false;
  const status = () => api("/api/sms/mobica-status");
  const post = (action, body) => api("/api/sms/mobica-" + action, { method: "POST", body });
  // The server owns the receipt. Keep a second guard for a lost response and stale tabs.
  const testKey = () => "orderdesk:mobica:test:" + state.id;
  function locked() {
    if (attempted || state?.receipt) return true;
    try { return !!state?.id && localStorage.getItem(testKey()) === "1"; }
    catch { return false; }
  }
  function canSend() {
    return state?.configured && state.id && /^\d{4}$/.test(state.last4) &&
      state.text?.trim() && state.receipt === null && !locked() && state.balance > 0 &&
      (state.currency !== "EUR" || state.balance >= 0.049);
  }
  function showResult(message, failed = false) {
    result.textContent = message;
    result.hidden = !message;
    result.className = failed ? "small err" : "small muted";
  }
  function draw() {
    const connected = state?.configured === true, r = state?.receipt;
    $("mobicaStatus").textContent = !state ? "Няма данни" : connected ? "Свързано" : "Няма връзка";
    $("mobicaStatus").className = connected ? "ok" : "muted";
    form.hidden = !state || connected;
    if (connected) form.reset();
    check.hidden = !!state && !connected;
    check.textContent = state ? "Провери статуса и баланса" : "Опресни статуса";
    account.hidden = !connected;
    const balance = Number.isFinite(state?.balance)
      ? "Баланс " + state.balance.toLocaleString("bg-BG", { minimumFractionDigits: 2, maximumFractionDigits: 5 }) + " " + (state.currency || "EUR")
      : "Няма данни за баланса";
    account.textContent = connected ? [state.username, "Тестов номер •••• " + state.last4, balance].filter(Boolean).join(" · ") : "";
    const eur = connected && state.currency === "EUR" && Number.isFinite(state.balance);
    const parts = eur ? Math.floor((state.balance + Number.EPSILON) / 0.049) : 0;
    capacity.hidden = !eur;
    capacity.className = parts < 10 ? "small err" : "small muted";
    capacity.textContent = (parts < 10 ? "Нисък баланс. " : "") +
      `При цена 0,049 € без ДДС за част балансът стига за ${parts.toLocaleString("bg-BG")} SMS от по една част.`;
    $("mobicaChoice").hidden = !connected || selected;
    $("mobicaDisconnect").hidden = !!inUse;
    $("mobicaPreview").hidden = !connected;
    $("mobicaText").textContent = state?.text || "";
    send.hidden = !canSend();
    $("mobicaActions").hidden = !connected || (inUse && send.hidden);
    receipt.hidden = !r && !locked();
    receipt.className = r?.status === "delivered" ? "small ok" :
      ["undelivered", "rejected"].includes(r?.status) ? "small err" : "small";
    const when = r?.at && new Date(r.at);
    receipt.textContent = [
      labels[r?.status] || labels.unknown,
      when && Number.isFinite(+when) && when.toLocaleString("bg-BG", { timeZone: "Europe/Sofia" }),
      r?.reference && "Реф. " + r.reference,
      r?.code && "Код " + r.code
    ].filter(Boolean).join(" · ");
    for (const el of panel.querySelectorAll("button,input")) el.disabled = pending;
    activate.disabled = pending || selected || parts < 1;
    send.disabled = pending || send.hidden;
    panel.setAttribute("aria-busy", String(pending));
  }
  function update(data) {
    if (typeof data?.configured !== "boolean") throw Error("Няма отговор от OrderDesk.");
    state = data;
    if (data.receipt) attempted = true;
    draw();
  }
  async function run(action, body, progress) {
    if (pending) return;
    pending = true;
    confirm.hidden = true;
    showResult(progress);
    draw();
    try {
      if (action === "activate") {
        await api("/api/sms/service-provider", { method: "POST", body: { provider: "mobica", confirm: true } });
        location.reload();
        return;
      }
      update(await (action === "status" ? status() : post(action, body)));
      showResult("");
      if (action === "status" && selected && state.configured) update(await post("check", {}));
      if (action === "test") {
        for (const ms of [3000, 6000]) {
          if (!["sending", "accepted", "unknown"].includes(state.receipt?.status)) break;
          await new Promise(resolve => setTimeout(resolve, ms));
          update(await post("check", {}));
        }
      }
    } catch (e) {
      // Refresh only the saved status. A failed request may already have reached Mobica.
      if (action !== "status") {
        try { update(await status()); } catch { /* keep the last known state */ }
      }
      if (action === "test") showResult("Провери статуса. Няма да изпращаме втори SMS.", true);
      else if (action === "connect") showResult(state?.configured ? "" :
        (e.message || "Не успяхме да потвърдим връзката. Провери данните за Mobica и достъпа до API."), true);
      else showResult(e.message || "Неуспешна проверка на връзката.", true);
    } finally {
      pending = false;
      draw();
    }
  }
  form.onsubmit = (e) => {
    e.preventDefault();
    if (pending || !state || state.configured) return;
    const body = { username: $("mobicaUsername").value.trim(), password: password.value,
      phone: $("mobicaPhone").value.trim().replace(/^\+/, "") };
    password.value = "";
    return run("connect", body, "Проверявам връзката с Mobica…");
  };
  check.onclick = () => run(state ? "check" : "status", {}, "Проверявам без изпращане…");
  activate.onclick = () => {
    if (!activate.disabled && state?.configured && !selected)
      return run("activate", {}, "Проверявам връзката и записвам Mobica като доставчик…");
  };
  send.onclick = () => {
    if (pending || !canSend()) return;
    attempted = true;
    try { localStorage.setItem(testKey(), "1"); } catch { /* server receipt still applies */ }
    return run("test", { confirm: true, last4: state.last4, id: state.id }, "Изпращам един SMS…");
  };
  $("mobicaDisconnect").onclick = () => { if (!pending && !inUse) confirm.hidden = false; };
  $("mobicaCancel").onclick = () => { confirm.hidden = true; };
  $("mobicaDisconnectYes").onclick = () => {
    if (!inUse && !confirm.hidden && state?.configured) return run("disconnect", { confirm: true }, "Прекъсвам връзката…");
  };
  if (inUse && service.canManage && service.style === "product" && !$("eduCardTest")) {
    const box = document.createElement("details");
    box.id = "eduCardTest";
    box.innerHTML = `<summary>Еднократен тест с карти от EDU BEL</summary>
      <div data-sample hidden>
        <p class="small">Използвай номера на поръчка с вече изпратен SMS. Само ти ще получиш теста.</p>
        <label>Поръчка № <input inputmode="numeric" maxlength="20" autocomplete="off"></label>
        <button type="button" class="btn" data-preview>Преглед на теста</button>
        <p data-copy></p>
        <button type="button" class="btn primary" data-send hidden></button>
      </div>
      <p class="small" role="status"></p>
      <button type="button" class="btn" data-check hidden>Провери доставката на теста</button>`;
    panel.append(box);
    const input=box.querySelector("input"), sample=box.querySelector("[data-sample]");
    const preview=box.querySelector("[data-preview]"), submit=box.querySelector("[data-send]");
    const copy=box.querySelector("[data-copy]"), notice=box.querySelector("[role=status]"), refresh=box.querySelector("[data-check]");
    let draft=null, busy=false, submitted=false;
    function clearDraft() {
      draft=null;
      submit.hidden=true;
      copy.textContent="";
    }
    input.oninput=clearDraft;
    async function cardAction(action) {
      if (busy || pending || !state?.configured) return;
      const sending=action==="test";
      if (sending && (submitted || !draft || draft.orderNo!==input.value.trim() ||
          draft.last4!==state.last4 || draft.id!==state.id)) return;
      if (sending) submitted=true;
      const body=sending ? {...draft,confirm:true} : action==="preview" ? {orderNo:input.value.trim()} : {};
      busy=true;
      clearDraft();
      refresh.hidden=sample.hidden=true;
      notice.textContent=sending ? "Изпращам един тест до теб…" : "Проверявам…";
      try {
        const data=await post("card-"+action,body);
        if (action==="preview") {
          if (!data.message || data.id!==state.id || data.last4!==state.last4) throw Error("Обнови настройките.");
          draft=data;
          copy.textContent=data.message;
          notice.textContent=data.message.length+" знака · 1 SMS · 0,049 € без ДДС";
          submit.textContent="Изпрати 1 SMS до мен •••• "+data.last4;
          submit.hidden=sample.hidden=false;
        } else {
          if (data.status) submitted=true;
          sample.hidden=submitted;
          notice.textContent=submitted ? (labels[data.status] || labels.unknown)+(data.code ? " · Код "+data.code : "") : "";
          refresh.hidden=!submitted || ["delivered","undelivered","rejected"].includes(data.status);
        }
      } catch (e) {
        notice.textContent=sending ? labels.unknown : e.message;
        sample.hidden=submitted || action!=="preview";
        refresh.hidden=!sample.hidden;
      } finally { busy=false; }
    }
    box.ontoggle=()=>{ if (box.open) cardAction("check"); };
    preview.onclick=()=>cardAction("preview");
    submit.onclick=()=>cardAction("test");
    refresh.onclick=()=>cardAction("check");
  }
  panel.hidden = false;
  return run("status", {}, "Проверявам настройките на Mobica…");
}

async function setupHlr(service) {
  const panel = $("hlrSettings");
  if (!panel || !isAdmin || !me.owner || service?.canManage !== true) return;
  const form = $("hlrForm"), status = $("hlrStatus"), result = $("hlrResult");
  const mode = $("hlrMode"), price = $("hlrPrice"), count = $("hlrLimit"), cost = $("hlrCost");
  const save = $("hlrSave"), off = $("hlrOff");
  const url = "/api/phone-check/settings";
  const euro = n => n.toLocaleString("bg-BG", { minimumFractionDigits: 2, maximumFractionDigits: 5 }) + " €";
  let pending = false;
  function preview() {
    const raw = price.value.trim().replace(",", ".");
    const rate = Number(raw), limit = Number(count.value);
    const validRate = /^\d+(?:\.\d{1,5})?$/.test(raw) && rate >= 0 && rate <= 10;
    price.setCustomValidity(validRate || !raw ? "" : "Въведи цена от 0 до 10 € с до 5 цифри след запетаята.");
    if (!validRate || !Number.isInteger(limit) || limit < 1 || limit > 10000) {
      cost.textContent = "";
      return null;
    }
    const maximum = Math.round(rate * 100000) * limit / 100000;
    cost.textContent = `До ${limit} проверки дневно за общо до ${euro(maximum)} без ДДС по въведената цена.`;
    return { enabled: true, auto: mode.value === "auto", price: rate, dailyLimit: limit, confirm: true };
  }
  function show(data) {
    if (typeof data?.enabled !== "boolean") throw Error("Няма потвърден отговор от OrderDesk.");
    status.className = data.enabled ? "ok" : "muted";
    status.textContent = data.enabled ? (data.auto ? "Включена преди обаждане" : "Включена само ръчно") : "Само проверка на формата";
    form.hidden = false;
    panel.open = data.enabled;
    mode.value = data.enabled && data.auto ? "auto" : "manual";
    price.value = data.enabled && Number.isFinite(data.price) ? String(data.price).replace(".", ",") : "";
    count.value = data.dailyLimit ?? "";
    off.hidden = !data.enabled;
    save.textContent = data.enabled ? "Запиши промените" : "Включи HLR";
    preview();
  }
  async function request(body) {
    if (pending) return;
    pending = true;
    form.setAttribute("aria-busy", "true");
    for (const el of form.elements) el.disabled = true;
    result.hidden = true;
    try {
      show(await api(url, body ? { method: "POST", body } : {}));
    } catch (e) {
      panel.open = true;
      status.className = "err";
      status.textContent = "Настройките не са потвърдени";
      result.hidden = false;
      result.className = "small err";
      result.textContent = e.message || "Обнови страницата, за да провериш настройките.";
    } finally {
      pending = false;
      for (const el of form.elements) el.disabled = false;
      form.setAttribute("aria-busy", "false");
    }
  }
  price.oninput = count.oninput = preview;
  form.onsubmit = e => {
    e.preventDefault();
    const settings = preview();
    if (pending || !settings) return;
    const how = settings.auto ? "автоматично преди обаждане от AI агент" : "само ръчно от поръчката";
    if (window.confirm(`Потвърждавам, че имам активна HLR услуга за България при Mobica и съм проверил условията и цената от ${euro(settings.price)} без ДДС за проверка.\n\n${cost.textContent}\n\nOrderDesk ще изпраща телефонните номера на клиентите към Mobica ${how}. Да запиша ли настройките?`))
      return request(settings);
  };
  off.onclick = () => {
    if (!pending && window.confirm("Да изключа ли HLR проверките? OrderDesk ще продължи да проверява формата на номерата."))
      return request({ enabled: false, confirm: true });
  };
  panel.hidden = false;
  return request();
}

function setupServiceSms(service) {
  if (!service || !Array.isArray(service.markets) || !$("serviceSms")) return;
  const mobica = service.provider === "mobica";
  $("serviceProvider").textContent = mobica ? "Mobica" : "Zadarma";
  $("dispatchPrice").textContent = mobica ? "Около 0,049 € без ДДС на пратка." : "Около 0,15 € на пратка.";
  $("serviceSms").hidden = false;
  $("otherSms").open = false;
  $("otherSms").querySelector("summary").hidden = false;
  $("serviceMarkets").textContent = service.markets.join(" · ");

  const toggle = $("serviceSwitch"), test = $("serviceTest"), check = $("serviceCheck");
  const box = $("serviceConfirm"), result = $("serviceResult"), routes = $("serviceRoutes");
  const ship = $("dispatchSwitch");
  let shipped = service.shippedBG === true;
  let enabled = service.enabled === true, last4 = "", pending = false;
  const style=$("dispatchStyle"), saveStyle=$("dispatchSave");
  if ($("dispatchLinkHint")) {
    $("dispatchLinkTitle").hidden = !mobica;
    $("dispatchLinkHint").hidden = !mobica;
    $("dispatchNumberHint").hidden = mobica;
    for (const option of style.options) {
      if (!option.dataset.defaultLabel) option.dataset.defaultLabel = option.textContent;
      option.textContent = mobica ? option.dataset.linkLabel : option.dataset.defaultLabel;
    }
  }
  let current=service.style || "standard";
  const preview=()=>{
    if(!ship || !style || !service.examples?.[style.value])return;
    $("dispatchPreviews").innerHTML=service.examples[style.value].map(t=>{
      if (!mobica) return `<div>${esc(t)}</div>`;
      const fits = t.length > 0 && t.length <= 67;
      return `<div>${esc(t)}<div class="${fits ? "ok" : "err"}">${t.length}/67 знака · ${fits ? "1 SMS" : "Провери текста"}</div></div>`;
    }).join("");
    saveStyle.hidden=!enabled||!service.canManage||style.value===current;
  };
  if(ship && style && service.examples?.[current]) {
    $("dispatchBox").hidden=false;
    style.value=current;
    style.onchange=preview;
    preview();
  }
  function showMode() {
    $("serviceMode").textContent = enabled ? "Служебните SMS са включени" : "Служебните SMS са изключени";
    $("serviceMode").className = enabled ? "ok" : "muted";
    toggle.textContent = enabled ? "Изключи служебните SMS" : "Включи служебните SMS";
    toggle.classList.toggle("primary", !enabled);
    test.hidden = mobica || !enabled || !last4;
    if (ship) {
      ship.hidden = !service.canManage || !enabled;
      ship.disabled = pending;
      if(style){
        style.disabled=!enabled||!service.canManage||pending;
        saveStyle.disabled=pending;
        preview();
      }
      ship.classList.toggle("primary",!shipped);
      ship.textContent = shipped ? "Спри автоматичния SMS" : "Включи автоматичния SMS";
      $("dispatchStatus").textContent = shipped && enabled ? "Автоматичният SMS е включен" : "Автоматичният SMS е изключен";
      $("dispatchStatus").className = shipped && enabled ? "small ok" : "small muted";
    }
  }
  showMode();
  if (service.canManage !== true) return;
  toggle.hidden = false;
  $("serviceActions").hidden = mobica;
  const post = (action, body) => api(`/api/sms/service-${action}`, { method: "POST", body });
  const amount = (n, currency) => `${Number(n).toLocaleString("bg-BG", { minimumFractionDigits: 2, maximumFractionDigits: 5 })} ${currency}`;
  const sender = (available) => available === true ? "има подател" : available === false ? "няма подател" : "няма данни за подател";

  const account = $("serviceAccount");
  account.hidden = mobica;
  if (!mobica) account.textContent = "Проверявам връзката със Zadarma…";
  const refreshAccount = () => api("/api/sms/service-status").then((s) => {
    account.classList.remove("err");
    last4 = /^\d{4}$/.test(s.last4) ? String(s.last4) : "";
    account.textContent = `Връзката със Zadarma работи · Баланс ${amount(s.balance, s.currency)}`;
    const phone = document.createElement("div");
    phone.className = "small";
    phone.textContent = last4 ? `Тестов номер •••• ${last4} · ${sender(s.available)}` : "Няма записан тестов номер.";
    account.append(phone);
    showMode();
  }).catch((e) => {
    account.classList.add("err");
    account.textContent = e.message;
  });

  // The Mobica panel already shows balance, availability and the single test receipt.
  if (!mobica) refreshAccount();

  async function run(label, action) {
    if (pending) return;
    pending = true;
    if(ship)ship.disabled=true;
    if(style)style.disabled=saveStyle.disabled=true;
    box.hidden = true;
    toggle.disabled = check.disabled = test.disabled = $("serviceSend").disabled = true;
    result.hidden = false;
    result.className = "small muted";
    result.textContent = label;
    try {
      result.textContent = await action();
      result.className = "small ok";
      result.hidden = !result.textContent;
    } catch (e) {
      result.className = "small err";
      result.textContent = e.message;
    } finally {
      toggle.disabled = check.disabled = test.disabled = $("serviceSend").disabled = false;
      pending = false;
      showMode();
    }
  }
  toggle.onclick = () => run("Записвам…", async () => {
    const r = await post("enable", { enabled: !enabled });
    enabled = r.enabled === true;
    if(!enabled)shipped=false;
    if (mobica) location.reload();
    return enabled ? "Можеш да изпращаш SMS от поръчките." : "Служебните SMS са спрени.";
  });
  if(ship)ship.onclick = () => run("Записвам настройката за България…",async()=>{
    const r=await post("shipped",{enabled:!shipped,style:shipped?current:style.value});
    style.value=current=r.style;
    shipped=r.shippedBG===true;
    return shipped ? "Включено само за нови изпращания в България." : "Автоматичният SMS е спрян.";
  });
  if(saveStyle)saveStyle.onclick=()=>run("Записвам текста…",async()=>{
    const r=await post("style",{style:style.value});
    style.value=current=r.style;
    shipped=r.shippedBG===true;
    return "Текстът е записан.";
  });
  if (mobica) return;
  check.onclick = () => run("Проверявам подателите без изпращане…", async () => {
    routes.hidden = true;
    const r = await post("routes", {});
    routes.innerHTML = `<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(215px,1fr));gap:8px">${r.routes.map((v) =>
      `<div><b>${esc(v.name)}</b> · <span class="${v.available === true ? "ok" : v.available === false ? "err" : "muted"}">${sender(v.available)}</span></div>`).join("")}</div>
      <p class="muted">Проверката използва примерни префикси и не изпраща SMS-и. Наличният подател не гарантира доставка.</p>`;
    routes.hidden = false;
    return "";
  });
  test.onclick = () => {
    if (!enabled || !last4 || pending) return;
    result.hidden = true;
    $("serviceQuestion").textContent = `Да изпратя ли един тестов SMS до •••• ${last4}? Цената е около 0,15 € за една част до България и се приспада от баланса в Zadarma.`;
    box.hidden = false;
  };
  $("serviceCancel").onclick = () => { box.hidden = true; };
  $("serviceSend").onclick = () => {
    if (box.hidden || !enabled || !last4 || pending) return;
    run("Изпращам един тестов SMS…", async () => {
      const r = await post("test", { last4, confirm: true });
      if (r.status !== "accepted") throw Error("Няма потвърждение от Zadarma. Провери историята преди нов опит.");
      refreshAccount();
      return `Zadarma прие SMS за •••• ${last4} · ${amount(r.cost, r.currency)}. Провери дали го получи.`;
    });
  };
}

function renderSms(d) {
  const acc = d.account;
  $("smsState").innerHTML = d.disconnected
    ? '<span class="muted">SMSAPI е изключен. OrderDesk не изпраща SMS-и през него.</span>'
    : !d.configured
    ? `<span class="err">не е свързан</span>`
    : acc?.error
      ? `<span class="err">${esc(acc.error)}</span>`
      : `<span class="ok">свързан</span>${acc ? ` · остатък в SMSAPI: ${num(acc.points)}` : ""}${d.sender ? ` · подател: ${esc(d.sender)}` : ` · <span class="muted">без име на подател (ще е „Test“, докато SMSAPI не одобри име)</span>`}`;
  const f = $("smsForm");
  f.sender.value = d.sender || "";
  f.latin.checked = !!d.latin;
  f.officeOn.checked = !!d.office?.on;
  f.officeDay1.value = d.office?.day1 ?? 4;
  f.officeDay2.value = d.office?.day2 ?? 6;
  f.shippedOn.checked = !!d.shippedAuto?.on;
  f.reorderOn.checked = !!d.reorder?.on;
  $("reorderRules").innerHTML = "";
  for (const r of d.reorder?.rules?.length ? d.reorder.rules : [{ match: "", days: 45 }]) addReorderRule(r);
  $("smsTemplates").innerHTML = Object.entries(d.templates)
    .map(([k, t]) => `<label>${esc(t.label)}<textarea name="tpl_${k}" rows="3" style="width:100%;font:inherit;border:1px solid var(--line);border-radius:10px;padding:8px 10px;background:var(--surface)">${esc(t.text)}</textarea></label>`)
    .join("");
  for (const el of f.elements) el.disabled = !isAdmin;
  $("smsTest").disabled = !isAdmin || !d.configured;
  if ($("smsDisconnect")) {
    $("smsDisconnect").hidden = !me.owner || !isAdmin || !d.configured;
    $("smsDisconnectBox").hidden = true;
  }
  if (d.disconnected) for (const input of [f.officeOn, f.shippedOn, f.reorderOn]) input.disabled = true;
}
function addReorderRule(r = { match: "", days: 45 }) {
  const row = document.createElement("div");
  row.className = "row reorderRule";
  row.innerHTML = `<input type="number" min="7" max="365" style="width:72px" value="${esc(String(r.days ?? 45))}"> дни след доставката, продукт с думата <input type="text" maxlength="60" style="flex:1;min-width:120px" placeholder="празно = всички" value="${esc(r.match || "")}"> <button type="button" class="btn sm" title="Махни">✕</button>`;
  row.querySelector("button").onclick = () => row.remove();
  row.querySelectorAll("input").forEach((el) => (el.disabled = !isAdmin));
  $("reorderRules").append(row);
}
$("reorderAdd").onclick = () => addReorderRule({ match: "", days: 60 });
const reorderRules = () => [...document.querySelectorAll("#reorderRules .reorderRule")].map((row) => {
  const [days, match] = row.querySelectorAll("input");
  return { days: Number(days.value), match: match.value };
});
$("smsForm").onsubmit = async (e) => {
  e.preventDefault();
  const f = e.target;
  const templates = {};
  for (const el of f.elements) if (el.name?.startsWith("tpl_")) templates[el.name.slice(4)] = el.value;
  await busy($("smsSave"), "Записвам…", async () => {
    renderSms(await api("/api/sms/settings", { method: "POST", body: { token: f.token.value, sender: f.sender.value, latin: f.latin.checked, templates, office: { on: f.officeOn.checked, day1: Number(f.officeDay1.value), day2: Number(f.officeDay2.value) }, shippedAuto: { on: f.shippedOn.checked }, reorder: { on: f.reorderOn.checked, rules: reorderRules() } } }));
    f.token.value = "";
    say("SMS настройките са записани.");
  });
};
if ($("smsDisconnect")) {
  $("smsDisconnect").onclick = () => { $("smsDisconnectBox").hidden = false; };
  $("smsDisconnectCancel").onclick = () => { $("smsDisconnectBox").hidden = true; };
  $("smsDisconnectYes").onclick = () => busy($("smsDisconnectYes"), "Изключвам…", async () => {
    const d = await api("/api/sms/settings", { method: "POST", body: { removeToken: true } });
    $("smsForm").token.value = "";
    renderSms(d);
    if (d.configured || !d.disconnected) throw Error("Провери връзката със SMSAPI.");
    say("SMSAPI е изключен за тази фирма.");
  });
}
$("smsTest").onclick = () =>
  busy($("smsTest"), "Пращам…", async () => {
    const r = await api("/api/sms/test", { method: "POST", body: { phone: $("smsTestPhone").value } });
    say(`Пробният SMS е изпратен (${r.parts} SMS).`);
  });
api("/api/sms/settings?check=1").then((d) => {
  renderSms(d);
  setupServiceSms(d.service);
  setupMobica(d.service);
  setupHlr(d.service);
}).catch((e) => say(e.message, false));

// ---- nekorekten.com ----
function renderNek(d) {
  const u = d.usage;
  $("nekState").innerHTML = !d.configured
    ? `<span class="err">не е свързан</span>`
    : u?.error
      ? `<span class="err">${esc(u.error)}</span>`
      : `<span class="ok">свързан</span>${u ? ` · план: ${esc(u.plan || "–")}${u.perDay ? ` · проверки днес: ${num(u.usedToday)} от ${num(u.perDay)}` : ""}` : ""}${d.source === "env" ? ` · <span class="muted">ключът е в настройките на Netlify</span>` : ""}`;
  const f = $("nekForm");
  f.auto.checked = !!d.auto;
  for (const el of f.elements) el.disabled = !isAdmin;
  $("nekRemove").hidden = d.source !== "app";
}
$("nekForm").onsubmit = async (e) => {
  e.preventDefault();
  const f = e.target;
  await busy($("nekSave"), "Записвам…", async () => {
    renderNek(await api("/api/nekorekten/settings", { method: "POST", body: { key: f.key.value, auto: f.auto.checked } }));
    f.key.value = "";
    say("nekorekten.com е записан.");
  });
};
$("nekRemove").onclick = async () => {
  if (!confirm("Да махна ли ключа за nekorekten.com?")) return;
  renderNek(await api("/api/nekorekten/settings", { method: "POST", body: { removeKey: true } }));
  say("Ключът е махнат.");
};
api("/api/nekorekten/settings?check=1").then(renderNek).catch((e) => say(e.message, false));

// Duplicate orders: the rules.
function renderDup(r) {
  const f = $("dupForm");
  for (const k of ["on", "phone", "email", "products", "amount", "sameShop"]) f[k].checked = !!r[k];
  f.hours.value = r.hours;
  for (const el of f.elements) el.disabled = !isAdmin;
}
$("dupForm").onsubmit = async (e) => {
  e.preventDefault();
  const f = e.target;
  await busy($("dupSave"), "Записвам…", async () => {
    const body = { hours: Number(f.hours.value) };
    for (const k of ["on", "phone", "email", "products", "amount", "sameShop"]) body[k] = f[k].checked;
    renderDup(await api("/api/settings/duplicates", { method: "POST", body }));
    say("Правилата за дублирани поръчки са записани.");
  });
};
api("/api/settings/duplicates").then(renderDup).catch((e) => say(e.message, false));

// Блокирани клиенти.
mountBlocked($("blockCard"), say).catch((e) => say(e.message, false));

// ---- Потвърждение с линк ----
function renderLink(d) {
  const f = $("linkForm");
  const s = d.settings;
  $("linkState").innerHTML = d.email ? "" : `<span class="err">Имейлът не е свързан</span> – добави ключ от Brevo в <a href="/nezavarsheni/">Незавършени → Напомняния</a>.`;
  $("linkShops").innerHTML = `<legend class="small" style="margin-bottom:4px">Магазини:</legend>${d.shops.map((x) => `<label class="chk"><input type="checkbox" name="shop" value="${esc(x.id)}"${s.shops.includes(x.id) ? " checked" : ""}> ${esc(x.label)}</label>`).join("") || `<span class="muted small">Няма активен магазин в България.</span>`}`;
  f.on.checked = s.on;
  f.cancelOn.checked = s.cancelOn;
  f.after.value = s.after;
  f.cancelDays.value = s.cancelDays;
  for (const el of f.elements) el.disabled = !isAdmin;
  const { reasons, links } = d.report;
  $("linkReport").innerHTML = `${
    reasons.length
      ? `<table class="shopsTbl"><thead><tr><th>Причина</th><th>Поръчки</th><th>Сума</th></tr></thead><tbody>${reasons.map((r) => `<tr><td>${esc(r.reason)}</td><td>${num(r.n)}</td><td>${r.sum.toFixed(2).replace(".", ",")} €</td></tr>`).join("")}</tbody></table>`
      : `<span class="muted">Няма отказани поръчки.</span>`
  }${links.sent ? `<p class="muted">Линкове: ${num(links.sent)} пратени · ${num(links.opened)} отворени · ${num(links.yes)} потвърдени · ${num(links.no)} отказани от клиента · ${num(links.auto)} отказани автоматично</p>` : ""}`;
}
$("linkForm").onsubmit = async (e) => {
  e.preventDefault();
  const f = e.target;
  await busy($("linkSave"), "Записвам…", async () => {
    const shops = [...f.querySelectorAll('[name="shop"]:checked')].map((x) => x.value);
    renderLink(await api("/api/confirm-link", { method: "POST", body: { on: f.on.checked, shops, after: f.after.value, cancelOn: f.cancelOn.checked, cancelDays: f.cancelDays.value } }));
    say("Потвърждението с линк е записано.");
  });
};
api("/api/confirm-link").then(renderLink).catch((e) => say(e.message, false));

// ---- Имейли до клиента ----
const MAIL_LANGS = ["bg", "sk", "sl", "hu", "cs", "pl", "ro", "el", "hr"];
const MAIL_FIELDS = [["shippedSubject", "Тема на „Поръчката е изпратена“", 0], ["shippedText", "Писмо „Поръчката е изпратена“", 9], ["reviewSubject", "Тема на поканата за отзив", 0], ["reviewText", "Покана за отзив", 9]];
/** „За 30 дни: 12 изпратени · 40% отворени · 3 отзива (средно 4,7)“ */
function mailNumbers(x) {
  if (!x || !x.sent) return "За 30 дни: още няма изпратени";
  const parts = [x.sent === 1 ? "1 изпратено" : `${num(x.sent)} изпратени`];
  if (x.tracked) parts.push(`${Math.round((x.opened / x.tracked) * 100)}% отворени`);
  if (x.failed) parts.push(x.failed === 1 ? "1 неуспешно" : `${num(x.failed)} неуспешни`);
  if (x.answered !== undefined) parts.push(x.answered ? `${x.answered === 1 ? "1 отзив" : `${num(x.answered)} отзива`} (средно ${x.avg.toFixed(1).replace(".", ",")})` : "0 отзива");
  return `За 30 дни: ${parts.join(" · ")}`;
}
function renderMails(d) {
  const f = $("mailsForm");
  const s = d.settings;
  $("mailsState").innerHTML = d.email.configured ? "" : `<span class="err">Имейлът не е свързан</span> – добави ключ от Brevo в <a href="/nezavarsheni/">Незавършени → Напомняния</a>.`;
  const ticks = (kind, chosen) =>
    `<legend class="small" style="margin-bottom:4px">Магазини:</legend>${d.shops.map((x) => `<label class="chk"><input type="checkbox" data-kind="${kind}" value="${esc(x.id)}"${chosen.includes(x.id) ? " checked" : ""}> ${esc(x.label)}</label>`).join("")}`;
  $("mailsShipped").innerHTML = ticks("shipped", s.shipped.shops);
  $("mailsReview").innerHTML = ticks("review", s.review.shops);
  f.shippedOn.checked = s.shipped.on;
  f.reviewOn.checked = s.review.on;
  f.days.value = s.review.days;
  f.querySelector('.mailnum[data-kind="shipped"]').textContent = mailNumbers(d.stats.shipped);
  f.querySelector('.mailnum[data-kind="review"]').textContent = mailNumbers(d.stats.review);
  $("mailsUsage").innerHTML = d.shops
    .map((x) => `<label>${esc(x.label)} <span class="muted small">(${esc(LANG_SHORT[x.lang] || x.lang)})</span><textarea name="usage_${esc(x.id)}" rows="2" maxlength="600">${esc(s.usage[x.id] || "")}</textarea></label>`)
    .join("");
  const used = new Set(d.shops.map((x) => x.lang));
  const langs = MAIL_LANGS.filter((k) => used.has(k) || s.texts[k]);
  f.querySelector(".maillangs").innerHTML = langs.map((k, i) => `<button type="button" data-lang="${k}" class="${i ? "" : "on"}">${esc(LANG_SHORT[k] || k)}</button>`).join("");
  $("mailsLangs").innerHTML = langs
    .map((k, i) => {
      const t = { ...d.texts[k], ...(s.texts[k] || {}) };
      return `<div class="mailtexts stack" data-lang="${k}"${i ? " hidden" : ""}>${MAIL_FIELDS.map(([key, label, rows]) =>
        rows ? `<label>${label}<textarea name="${key}_${k}" rows="${rows}">${esc(t[key])}</textarea></label>` : `<label>${label}<input type="text" name="${key}_${k}" value="${esc(t[key])}"></label>`,
      ).join("")}</div>`;
    })
    .join("");
  f.querySelectorAll(".maillangs button").forEach(
    (b) =>
      (b.onclick = () => {
        f.querySelectorAll(".maillangs button").forEach((x) => x.classList.toggle("on", x === b));
        f.querySelectorAll(".mailtexts").forEach((x) => (x.hidden = x.dataset.lang !== b.dataset.lang));
      }),
  );
  for (const el of f.elements) el.disabled = !isAdmin;
  // „Изпрати проба“ – само за собственика и само със свързан имейл.
  $("mailsTestShop").innerHTML = d.shops.map((x) => `<option value="${esc(x.id)}">${esc(x.label)}</option>`).join("");
  $("mailsTestBox").hidden = !isAdmin || !d.email.configured || !d.shops.length;
}
$("mailsTest").onclick = () =>
  busy($("mailsTest"), "Изпращам…", async () => {
    const r = await api("/api/customer-mails", { method: "POST", body: { test: $("mailsTestKind").value, shop: $("mailsTestShop").value } });
    say(`Пробата е изпратена до ${r.to}.`);
  });
$("mailsForm").onsubmit = async (e) => {
  e.preventDefault();
  const f = e.target;
  await busy($("mailsSave"), "Записвам…", async () => {
    const shops = (kind) => [...f.querySelectorAll(`input[data-kind="${kind}"]:checked`)].map((x) => x.value);
    const usage = Object.fromEntries([...f.querySelectorAll('textarea[name^="usage_"]')].map((x) => [x.name.slice(6), x.value]));
    const texts = {};
    for (const box of f.querySelectorAll(".mailtexts")) texts[box.dataset.lang] = Object.fromEntries(MAIL_FIELDS.map(([key]) => [key, f[`${key}_${box.dataset.lang}`].value]));
    renderMails(await api("/api/customer-mails", { method: "POST", body: { shipped: { on: f.shippedOn.checked, shops: shops("shipped") }, review: { on: f.reviewOn.checked, shops: shops("review"), days: f.days.value }, usage, texts } }));
    say("Имейлите до клиента са записани.");
  });
};
api("/api/customer-mails").then(renderMails).catch((e) => say(e.message, false));

// ---- Връзка с Claude (MCP), only the owner ----
if (isAdmin && me.owner && me.plan.level === 4) {
  const section = document.createElement("section");
  section.className = "card stack";
  section.id = "dot";
  section.innerHTML = `<div class="row spread"><h2>ChatGPT dot</h2>
    <a class="btn" href="/dot/">Управлявай връзката</a></div>
    <p class="muted small" style="margin:0">Обобщени справки за продажбите, рекламите и склада. Без достъп до клиентски профили и без право на промени.</p>`;
  $("mcpCard").before(section);
}
let mcpData = null;
function renderMcp(d) {
  mcpData = d;
  $("mcpCard").hidden = false;
  $("mcpUrl").value = d.url || "";
  $("mcpState").innerHTML = d.on ? `<span class="ok">включена</span>${d.at ? ` · линкът е от ${esc(new Date(d.at).toLocaleString("bg-BG"))}` : ""}` : `<span class="muted">изключена</span>`;
  $("mcpNew").textContent = d.on ? "Нов линк" : "Създай линк";
  $("mcpOff").disabled = !d.on;
  $("mcpCopy").disabled = !d.on;
}
if (isAdmin && me.plan.level===4) {
  api("/api/mcp").then(renderMcp).catch(() => {});
  $("mcpNew").onclick = () => {
    if ($("mcpUrl").value && !confirm("Старият линк ще спре да работи. Да направя нов?")) return;
    busy($("mcpNew"), "Правя…", async () => renderMcp(await api("/api/mcp", { method: "POST", body: { action: "new" } }))).then(() => mcpData && renderMcp(mcpData));
  };
  $("mcpOff").onclick = () => busy($("mcpOff"), "Изключвам…", async () => renderMcp(await api("/api/mcp", { method: "POST", body: { action: "off" } }))).then(() => mcpData && renderMcp(mcpData));
  $("mcpCopy").onclick = async () => {
    try {
      await navigator.clipboard.writeText($("mcpUrl").value);
      say("Линкът е копиран.");
    } catch {
      $("mcpUrl").select();
    }
  };
}

// ---- Мастър достъп (ChatGPT / Claude с пълни права), only the owner ----
let masterData = null;
function renderMaster(d) {
  masterData = d;
  $("masterCard").hidden = false;
  $("masterUrl").value = d.url || "";
  const used = d.calls30 ? ` · ${d.calls30} действия за 30 дни${d.lastUsed ? `, последно ${esc(new Date(d.lastUsed).toLocaleString("bg-BG"))}` : ""}` : "";
  $("masterState").innerHTML = d.on
    ? `<span class="ok">включен</span>${d.at ? ` · линкът е от ${esc(new Date(d.at).toLocaleString("bg-BG"))}` : ""}${used}`
    : `<span class="muted">изключен</span>${used}`;
  $("masterNew").textContent = d.on ? "Нов линк" : "Създай линк";
  $("masterOff").disabled = !d.on;
  $("masterCopy").disabled = !d.on;
}
async function showMasterLog() {
  const { log } = await api("/api/mcp/master/log");
  const box = $("masterLog");
  box.hidden = false;
  box.innerHTML = log.length
    ? `<table class="shopsTbl"><thead><tr><th>Кога</th><th>Какво</th><th>Път</th><th>Отговор</th></tr></thead><tbody>${log
        .map((r) => `<tr><td>${esc(new Date(r.at).toLocaleString("bg-BG"))}</td><td>${esc(r.tool)}${r.method ? ` ${esc(r.method)}` : ""}</td><td style="word-break:break-all">${esc(r.path)}</td><td>${r.status || "—"}</td></tr>`)
        .join("")}</tbody></table>`
    : `<span class="muted">Още няма действия.</span>`;
}
if (isAdmin && me.plan.level===4) {
  api("/api/mcp/master").then(renderMaster).catch(() => {});
  $("masterNew").onclick = () => {
    const msg = $("masterUrl").value
      ? "Старият мастър линк ще спре да работи веднага. Да направя нов?"
      : "Мастър линкът дава ПЪЛЕН достъп до OrderDesk (и настройките) на всеки, който го има. Да го създам?";
    if (!confirm(msg)) return;
    // busy() puts the old button text back – so draw again after it.
    busy($("masterNew"), "Правя…", async () => renderMaster(await api("/api/mcp/master", { method: "POST", body: { action: "new" } }))).then(() => masterData && renderMaster(masterData));
  };
  $("masterOff").onclick = () =>
    busy($("masterOff"), "Изключвам…", async () => renderMaster(await api("/api/mcp/master", { method: "POST", body: { action: "off" } }))).then(() => masterData && renderMaster(masterData));
  $("masterCopy").onclick = async () => {
    try {
      await navigator.clipboard.writeText($("masterUrl").value);
      say("Мастър линкът е копиран. Не го пращай на никого.");
    } catch {
      $("masterUrl").select();
    }
  };
  $("masterLogBtn").onclick = () => busy($("masterLogBtn"), "Зареждам…", showMasterLog);
}
