// The waybill window: filled in from the order, the price is checked first, then one click creates it.
import { api, beforeField, esc, eur, officeBadge } from "./app.js";

const COURIER_NAME = { speedy: "Спиди", econt: "Еконт" };
const TYPE_NAME = { office: "До офис", automat: "До автомат", address: "До адрес" };

function dialog() {
  let d = document.getElementById("wbDialog");
  if (!d) {
    d = document.createElement("dialog");
    d.id = "wbDialog";
    d.className = "modal";
    document.body.append(d);
  }
  return d;
}

/**
 * A small note in the corner after a waybill is made (the window is already closed): the text, buttons and ✕.
 * Goes away by itself after 12 s – not while the mouse is on it – and the next note replaces it.
 */
function toast(html, buttons = []) {
  document.getElementById("wbToast")?.remove();
  const t = document.createElement("div");
  t.id = "wbToast";
  t.className = "wbtoast";
  t.setAttribute("role", "status");
  t.innerHTML = `<span class="msg">${html}</span>`;
  for (const b of buttons) {
    const el = document.createElement("button");
    el.className = `btn sm${b.primary ? " primary" : ""}`;
    el.textContent = b.label;
    el.onclick = b.onclick;
    t.append(el);
  }
  const x = document.createElement("button");
  x.className = "iconbtn";
  x.setAttribute("aria-label", "Затвори");
  x.textContent = "✕";
  x.onclick = () => t.remove();
  t.append(x);
  document.body.append(t);
  let timer;
  const later = () => (timer = setTimeout(() => t.remove(), 12000));
  t.onmouseenter = () => clearTimeout(timer);
  t.onmouseleave = later;
  later();
}

// Only the server knows whether a newly created label also needs an access insert.
function insertActions(orders) {
  const sheets = orders.filter(o => o.eduSheet === true);
  if (!sheets.length) return [];
  const target = sheets.length === 1 ? "#edu-" + Number(sheets[0].id) : "#edu";
  return [{
    label: sheets.length === 1 ? "Лист за достъп" : `Листове за достъп (${sheets.length})`,
    onclick: () => window.open("/pechat/" + target, "_blank", "noopener"),
  }];
}

/** The most labels in one print (the same as MAX_LABELS on the server). */
export const MAX_LABELS = 40;

/** Opens the labels of one or more orders in a new tab. One PDF for all: a browser lets one click open only one window. */
export function openLabels(ids) {
  if (ids.length > MAX_LABELS) return alert(`Наведнъж се печатат до ${MAX_LABELS} етикета, а са избрани ${ids.length}. Избери по-малко и отпечатай останалите след това.`);
  window.open(`/api/waybills/label?ids=${ids.join(",")}`, "_blank", "noopener");
}

/** Speedy's and Econt's labels together. list = [{id, courier}] */
export function openLabelsFor(list) {
  openLabels(list.map((o) => o.id));
}

/**
 * „Създай товарителница“ with one click (like Middleware): made straight away with the order's data – courier,
 * office or address, cash on delivery = the order's sum – and the note in the corner with „Печат“.
 * The window opens only when something must be chosen or checked first (no office, an office guessed from its name,
 * the courier not connected) or the courier refuses; it then says why. Resolves to the result, or null.
 */
export async function quickWaybill(orderId, btn) {
  if (btn?.classList.contains("busy")) return null;
  btn?.classList.add("busy");
  btn?.setAttribute("aria-busy", "true");
  try {
    let data;
    try {
      data = await api(`/api/waybills/draft?order=${orderId}`);
    } catch {
      return await openWaybill(orderId); // shows the error
    }
    const { order: o, draft } = data;
    const why = o.tracking_no
      ? ""
      : !data.couriers?.[draft.courier]?.configured
        ? `${COURIER_NAME[draft.courier] || draft.courier} не е свързан – избери друг куриер или го свържи в Куриери.`
        : draft.type !== "address" && !draft.officeId
          ? `В поръчката няма номер на ${draft.type === "automat" ? "автомата" : "офиса"} – избери го.`
          : draft.guessed
            ? "Офисът е намерен по името от поръчката – провери дали е верният и натисни „Създай“."
            : draft.type === "address" && (!draft.city || (draft.address || "").length < 3)
              ? "Адресът в поръчката не е пълен – допиши го."
              : null;
    if (why !== null) return await openWaybill(orderId, why);
    const { guessed, ...body } = draft;
    let r;
    try {
      r = await api("/api/waybills/create", { method: "POST", body: { orderId, draft: body } });
    } catch (e) {
      return await openWaybill(orderId, `Не стана с един клик: ${e.message}`);
    }
    toast(
      `<span class="ok">✓</span> Товарителница <b>№ ${esc(r.number)}</b> (${COURIER_NAME[r.courier] || esc(r.courier)}) за № ${esc(o.order_no)}${r.price ? ` · ${eur(r.price, true)}` : ""}`,
      [{ label: r.eduSheet ? "Етикет" : "Печат", primary: true, onclick: () => openLabels([orderId]) }, ...insertActions([{ id: orderId, eduSheet: r.eduSheet }])],
    );
    return r;
  } finally {
    btn?.classList.remove("busy");
    btn?.removeAttribute("aria-busy");
  }
}

/** Opens the window for one order (`note` – why it opened). Resolves to the created waybill, or null when closed. */
export async function openWaybill(orderId, note = "") {
  const d = dialog();
  d.innerHTML = `<div class="mb"><div class="empty">Зареждам…</div></div>`;
  d.showModal();
  let data;
  try {
    data = await api(`/api/waybills/draft?order=${orderId}`);
  } catch (e) {
    d.innerHTML = `<div class="mb"><p class="err">${esc(e.message)}</p></div><div class="mf"><button class="btn" data-close>Затвори</button></div>`;
    d.querySelector("[data-close]").onclick = () => d.close();
    return null;
  }
  const o = data.order;
  const draft = { ...data.draft };
  const ready = { speedy: !!data.couriers.speedy?.configured, econt: !!data.couriers.econt?.configured };

  return new Promise((resolve) => {
    let result = null;
    d.onclose = () => resolve(result);

    function render() {
      const office = draft.type !== "address";
      d.innerHTML = `
        <div class="mh">
          <div><h2>Товарителница за № ${esc(o.order_no)}</h2>
            <div class="muted small">${esc(o.shop)} · ${eur(o.total, true)} · ${esc(o.shipping_name || "")}</div></div>
          <button class="iconbtn" data-close aria-label="Затвори">✕</button>
        </div>
        <form class="mb" id="wbForm" autocomplete="off">
          ${o.tracking_no ? `<div class="note err">Поръчката вече има товарителница № ${esc(o.tracking_no)}.</div>` : note ? `<div class="note warnnote">${esc(note)}</div>` : ""}
          <div class="row">
            <div class="seg" role="group" aria-label="Куриер">${["speedy", "econt"]
              .map((c) => `<button type="button" data-courier="${c}" class="${draft.courier === c ? "on" : ""}" ${ready[c] ? "" : "disabled title='Не е свързан'"}>${COURIER_NAME[c]}</button>`)
              .join("")}</div>
            <div class="seg" role="group" aria-label="Доставка">${["office", "automat", "address"]
              .map((t) => `<button type="button" data-type="${t}" class="${draft.type === t ? "on" : ""}">${TYPE_NAME[t]}</button>`)
              .join("")}</div>
          </div>
          ${
            office
              ? `<div class="office"><div>${draft.officeId ? `<b>№ ${esc(draft.officeId)}</b> ${esc(draft.officeName)}${draft.guessed ? `<div class="warn small">Намерен по името от поръчката – провери дали е верният.</div>` : ""}` : `<span class="err">Избери ${draft.type === "automat" ? "автомат" : "офис"}</span>`}</div>
                   <button type="button" class="btn sm" data-find>Смени</button></div>
                 <div id="finder" hidden><input type="search" id="officeQ" placeholder="Град или име на офиса"><div class="results" id="officeList"></div></div>`
              : `<div class="grid2"><label>Град<input type="text" name="city" value="${esc(draft.city)}" required></label>
                   <label>Пощенски код<input type="text" name="zip" value="${esc(draft.zip)}" inputmode="numeric"></label></div>
                 <label>Адрес (улица, номер, блок, вход, етаж, апартамент)<input type="text" name="address" value="${esc(draft.address)}" required></label>
                 ${beforeField(draft.before, draft.courier)}`
          }
          <div class="grid2">
            <label>Получател<input type="text" name="name" value="${esc(draft.name)}" required></label>
            <label>Телефон<input type="tel" name="phone" value="${esc(draft.phone)}" required></label>
          </div>
          <div class="grid2">
            <label>Наложен платеж (€)<input type="number" name="cod" value="${draft.cod}" min="0" step="0.01"></label>
            <label>Тегло (кг)<input type="number" name="weight" value="${draft.weight}" min="0.05" step="0.05"></label>
          </div>
          <label>Съдържание<input type="text" name="contents" value="${esc(draft.contents)}" maxlength="100"></label>
          ${
            draft.courier === "speedy" && draft.type !== "automat"
              ? `<div class="row small"><span class="muted">Преди плащане клиентът може:</span>
                 <div class="seg">${[["TEST", "да прегледа и тества"], ["OPEN", "да прегледа"], ["", "нищо"]]
                   .map(([v, t]) => `<button type="button" data-obpd="${v}" class="${draft.obpd === v ? "on" : ""}">${t}</button>`)
                   .join("")}</div></div>`
              : ""
          }
          <div class="price" id="price"><span class="muted">Цена: проверявам…</span></div>
          <div class="err small" id="wbErr"></div>
        </form>
        <div class="mf">
          <button class="btn" data-close>Откажи</button>
          <button class="btn primary" id="wbCreate" ${o.tracking_no ? "disabled" : ""}>Създай товарителница</button>
        </div>`;
      bind();
      checkPrice();
    }

    function readForm() {
      const f = d.querySelector("#wbForm");
      // f.elements, not f[k]: without a "before" field, f.before is the browser's Element.before() and .value.trim() threw.
      for (const k of ["city", "zip", "address", "name", "phone", "contents", "before"]) if (f.elements[k]) draft[k] = f.elements[k].value.trim();
      for (const k of ["cod", "weight"]) if (f.elements[k]) draft[k] = Number(f.elements[k].value) || 0;
    }

    let priceTimer;
    async function checkPrice() {
      const box = d.querySelector("#price");
      if (!box) return;
      if (draft.type !== "address" && !draft.officeId) {
        box.innerHTML = `<span class="muted">Цена: избери офис</span>`;
        return;
      }
      box.innerHTML = `<span class="muted">Цена: проверявам…</span>`;
      try {
        const p = await api("/api/waybills/price", { method: "POST", body: { orderId: o.id, draft } });
        box.innerHTML = `Цена: <b>${eur(p.price, true)}</b> <span class="muted small">(плаща подателят)</span>`;
        // The courier's own check of the whole waybill (Еконт „validate“): shown before „Създай“.
        d.querySelector("#wbErr").textContent = p.warning || "";
      } catch (e) {
        box.innerHTML = `<span class="muted">Цена: –</span>`;
        d.querySelector("#wbErr").textContent = e.message;
      }
    }
    const later = () => {
      clearTimeout(priceTimer);
      priceTimer = setTimeout(() => (readForm(), checkPrice()), 600);
    };

    function bind() {
      d.querySelectorAll("[data-close]").forEach((b) => (b.onclick = () => d.close()));
      d.querySelectorAll("[data-courier]").forEach((b) =>
        (b.onclick = () => {
          readForm();
          if (draft.courier !== b.dataset.courier) {
            draft.courier = b.dataset.courier;
            // Office numbers differ between couriers.
            if (draft.type !== "address") Object.assign(draft, { officeId: "", officeName: "" });
            draft.weight = data.defaults[draft.courier].weight;
          }
          render();
        }),
      );
      d.querySelectorAll("[data-type]").forEach((b) =>
        (b.onclick = () => {
          readForm();
          if (draft.type !== b.dataset.type) {
            const wasOffice = draft.type !== "address";
            draft.type = b.dataset.type;
            if (wasOffice && draft.type !== "address" && b.dataset.type !== data.draft.type) Object.assign(draft, { officeId: "", officeName: "" });
          }
          render();
        }),
      );
      d.querySelectorAll("[data-obpd]").forEach((b) => (b.onclick = () => (readForm(), (draft.obpd = b.dataset.obpd), render())));
      d.querySelectorAll("#wbForm input").forEach((i) => i.addEventListener("input", later));
      const bf = d.querySelector("#wbForm [name=before]");
      if (bf) bf.onchange = () => (readForm(), render());
      const find = d.querySelector("[data-find]");
      if (find) {
        find.onclick = () => {
          const box = d.querySelector("#finder");
          box.hidden = !box.hidden;
          const qi = d.querySelector("#officeQ");
          qi.value = draft.city || "";
          qi.focus();
          search(qi.value);
        };
        let t;
        d.querySelector("#officeQ").oninput = (e) => {
          clearTimeout(t);
          t = setTimeout(() => search(e.target.value), 300);
        };
      }
      d.querySelector("#wbForm").onsubmit = (e) => e.preventDefault();
      d.querySelector("#wbCreate").onclick = create;
    }

    async function search(text) {
      const list = d.querySelector("#officeList");
      if (text.trim().length < 2) {
        list.innerHTML = "";
        return;
      }
      list.innerHTML = `<div class="muted small">Търся…</div>`;
      try {
        const r = await api(`/api/waybills/offices?courier=${draft.courier}&q=${encodeURIComponent(text)}`);
        const wanted = r.offices.filter((x) => (draft.type === "automat" ? x.automat : !x.automat));
        const shown = wanted.length ? wanted : r.offices;
        list.innerHTML = shown.length
          ? shown.map((x) => `<button type="button" data-id="${esc(x.id)}" data-name="${esc(x.name)}"><b>№ ${esc(x.id)}</b> ${esc(x.name)}${x.automat ? " (автомат)" : ""}<div class="muted small">${esc(x.address)}</div></button>`).join("")
          : `<div class="muted small">Няма намерени.</div>`;
        list.querySelectorAll("button").forEach((b) =>
          (b.onclick = () => {
            readForm();
            draft.officeId = b.dataset.id;
            draft.officeName = b.dataset.name;
            delete draft.guessed;
            render();
          }),
        );
      } catch (e) {
        list.innerHTML = `<div class="err small">${esc(e.message)}</div>`;
      }
    }

    async function create() {
      readForm();
      const btn = d.querySelector("#wbCreate");
      btn.disabled = true;
      btn.textContent = "Създавам…";
      d.querySelector("#wbErr").textContent = "";
      try {
        const r = await api("/api/waybills/create", { method: "POST", body: { orderId: o.id, draft } });
        result = r;
        // Done: the window goes away; a short note keeps the number and „Печат“ for a few seconds.
        d.close();
        toast(
          `<span class="ok">✓</span> Товарителница <b>№ ${esc(r.number)}</b> (${COURIER_NAME[r.courier] || esc(r.courier)}) за № ${esc(o.order_no)}${r.price ? ` · ${eur(r.price, true)}` : ""}`,
          [{ label: r.eduSheet ? "Етикет" : "Печат", primary: true, onclick: () => openLabels([o.id]) }, ...insertActions([{ id: o.id, eduSheet: r.eduSheet }])],
        );
      } catch (e) {
        d.querySelector("#wbErr").textContent = e.message;
        btn.disabled = false;
        btn.textContent = "Създай товарителница";
      }
    }

    render();
  });
}

/** Cancels a waybill made from the platform. */
export async function cancelWaybill(orderId, number) {
  if (!confirm(`Да анулирам ли товарителница № ${number}?`)) return false;
  await api("/api/waybills/cancel", { method: "POST", body: { orderId } });
  return true;
}

/** Waybills for many orders with the data from each order, one after another. */
export async function bulkCreate(orders, onDone) {
  const d = dialog();
  const todo = orders.filter((o) => !o.tracking_no);
  const skipped = orders.length - todo.length;
  const by = todo.reduce((a, o) => ((a[o.courier || o.delivery?.courier || "?"] = (a[o.courier || o.delivery?.courier || "?"] || 0) + 1), a), {});
  d.innerHTML = `
    <div class="mh"><h2>Товарителници за ${todo.length} поръчки</h2><button class="iconbtn" data-close aria-label="Затвори">✕</button></div>
    <div class="mb">
      <p>Ще създам товарителници с данните от поръчките: ${Object.entries(by).map(([c, n]) => `${COURIER_NAME[c] || c} – ${n}`).join(", ")}. Наложеният платеж е сумата на поръчката.${skipped ? ` ${skipped} вече имат товарителница и ги пропускам.` : ""}</p>
      <div class="progress" id="bulkLog"></div>
    </div>
    <div class="mf"><button class="btn" data-close>Затвори</button><button class="btn primary" id="bulkGo" ${todo.length ? "" : "disabled"}>Създай ${todo.length}</button></div>`;
  d.showModal();
  d.querySelectorAll("[data-close]").forEach((b) => (b.onclick = () => d.close()));
  const made = [];
  d.querySelector("#bulkGo").onclick = async (e) => {
    e.target.disabled = true;
    const log = d.querySelector("#bulkLog");
    for (const o of todo) {
      const line = document.createElement("div");
      line.textContent = `№ ${o.order_no} – създавам…`;
      log.append(line);
      try {
        const r = await api("/api/waybills/create", { method: "POST", body: { orderId: o.id } });
        line.innerHTML = `№ ${esc(o.order_no)} – <span class="ok">${COURIER_NAME[r.courier]} № ${esc(r.number)}</span>`;
        made.push({ id: o.id, courier: r.courier, eduSheet: r.eduSheet });
      } catch (err) {
        line.innerHTML = `№ ${esc(o.order_no)} – <span class="err">${esc(err.message)}</span>`;
      }
    }
    onDone?.();
    // All made: the window goes away like for one order. With an error it stays open, so the error can be read.
    if (made.length && made.length === todo.length) {
      d.close();
      toast(`<span class="ok">✓</span> Създадени ${made.length} ${made.length === 1 ? "товарителница" : "товарителници"}`, [
        { label: `Печат на етикетите (${made.length})`, primary: true, onclick: () => openLabelsFor(made) },
        ...insertActions(made),
      ]);
      return;
    }
    e.target.textContent = "Готово";
    if (made.length) {
      const p = document.createElement("button");
      p.className = "btn";
      p.textContent = `Печат на етикетите (${made.length})`;
      p.onclick = () => openLabelsFor(made);
      d.querySelector(".mf").prepend(p);
      for (const action of insertActions(made)) {
        const insert = document.createElement("button");
        insert.className = "btn";
        insert.textContent = action.label;
        insert.onclick = action.onclick;
        p.after(insert);
      }
    }
  };
}

/**
 * Пренасочване (Econt only): the parcel goes to another office, automat or address through Econt's API
 * (a paid instruction, the sender pays). Resolves to the result, or null when closed.
 */
async function changeOffice(orderId) {
  const d = dialog();
  d.innerHTML = `<div class="mb"><div class="empty">Проверявам пратката…</div></div>`;
  d.showModal();
  let info;
  try {
    info = await api(`/api/waybills/redirect?order=${orderId}`);
  } catch (e) {
    d.innerHTML = `<div class="mb"><p class="err">${esc(e.message)}</p></div><div class="mf"><button class="btn" data-close>Затвори</button></div>`;
    d.querySelector("[data-close]").onclick = () => d.close();
    return null;
  }
  const o = info.order;
  const courier = info.courier;
  const now = info.now || {};
  const nowText =
    now.type === "address" ? `До адрес: ${[now.city, now.address].filter(Boolean).join(", ")}` : now.officeId || now.officeName ? `${TYPE_NAME[now.type] || "До офис"}: ${now.officeId ? `№ ${now.officeId} ` : ""}${now.officeName || ""}` : "";
  const to = { type: now.type === "automat" ? "automat" : "office", officeId: "", officeName: "", city: now.type === "address" ? "" : now.city || "", zip: "", address: "" };

  return new Promise((resolve) => {
    let result = null;
    d.onclose = () => resolve(result);

    function econtNote() {
      const eds = info.editions;
      // Econt answers in words: "Промяна на офиса на получаване", "Промяна начина на доставка до адрес", …
      const can = Array.isArray(eds) && eds.some((e) => /офис|адрес/i.test(e));
      const allowed = can ? `<div class="small" style="margin-top:4px">✓ Еконт позволява смяна на офиса и адреса за тази пратка.</div>` : "";
      const none = Array.isArray(eds) && !can ? `<div class="warn small">Еконт не позволява смяна на офиса или адреса за тази пратка – вероятно ще откаже.</div>` : "";
      const err = info.checkError ? `<div class="muted small">Не успях да попитам Еконт какво позволява (${esc(info.checkError)}).</div>` : "";
      return `<div class="note">Еконт таксува пренасочването на <b>теб (подателя)</b> – в същото населено място е по-евтино, до друго се плаща нова доставка. Пращаме само новото място, наложения платеж не го пипаме – след пренасочването провери пратката в Еконт.${allowed}${none}${err}</div>`;
    }

    function render() {
      const office = to.type !== "address";
      d.innerHTML = `
        <div class="mh">
          <div><h2>Същият получател · № ${esc(o.order_no)}</h2>
            <div class="muted small">Еконт № ${esc(info.number)} · ${esc(o.name || "")} · ${esc(o.phone || "")}</div></div>
          <button class="iconbtn" data-close aria-label="Затвори">✕</button>
        </div>
        <form class="mb" id="rdForm" autocomplete="off">
          ${nowText ? `<div class="small">Сега: <b>${esc(nowText)}</b> ${officeBadge({ parcel_status: info.stage === "at_office" ? "at_office" : "", office_since: info.office_since })}</div>` : ""}
          ${econtNote()}
          <div class="row"><div class="seg" role="group" aria-label="Накъде">${["office", "automat", "address"]
            .map((t) => `<button type="button" data-type="${t}" class="${to.type === t ? "on" : ""}">${TYPE_NAME[t]}</button>`)
            .join("")}</div></div>
          ${
            office
              ? `<div class="office"><div>${to.officeId ? `<b>№ ${esc(to.officeId)}</b> ${esc(to.officeName)}` : `<span class="err">Избери ${to.type === "automat" ? "автомат" : "офис"}</span>`}</div></div>
                 <input type="search" id="officeQ" placeholder="Град или име на ${to.type === "automat" ? "автомата" : "офиса"}" value="${esc(to.city)}"><div class="results" id="officeList"></div>`
              : `<div class="grid2"><label>Град или село<input type="text" name="city" value="${esc(to.city)}" required></label>
                   <label>Пощенски код<input type="text" name="zip" value="${esc(to.zip)}" inputmode="numeric" maxlength="4"></label></div>
                 <label>Адрес (улица, номер, блок, вход, етаж, апартамент)<input type="text" name="address" value="${esc(to.address)}" required></label>`
          }
          <label class="chk"><input type="checkbox" id="rdOk"> Разбирам, че Еконт ще таксува пренасочването на мен</label>
          <div class="err small" id="rdErr"></div>
        </form>
        <div class="mf">
          <button class="btn" data-close>Откажи</button>
          <button class="btn primary" id="rdGo">Пренасочи</button>
        </div>`;
      bind();
      if (office && to.city.trim().length >= 2) search(to.city);
    }

    function readForm() {
      const f = d.querySelector("#rdForm");
      for (const k of ["city", "zip", "address"]) if (f[k]) to[k] = f[k].value.trim();
    }

    async function search(textIn) {
      const list = d.querySelector("#officeList");
      if (!list) return;
      if (textIn.trim().length < 2) {
        list.innerHTML = "";
        return;
      }
      list.innerHTML = `<div class="muted small">Търся…</div>`;
      try {
        const r = await api(`/api/waybills/offices?courier=${courier}&q=${encodeURIComponent(textIn)}`);
        const wanted = r.offices.filter((x) => (to.type === "automat" ? x.automat : !x.automat));
        const shown = wanted.length ? wanted : r.offices;
        list.innerHTML = shown.length
          ? shown.map((x) => `<button type="button" data-id="${esc(x.id)}" data-name="${esc(x.name)}"><b>№ ${esc(x.id)}</b> ${esc(x.name)}${x.automat ? " (автомат)" : ""}<div class="muted small">${esc(x.address)}</div></button>`).join("")
          : `<div class="muted small">Няма намерени.</div>`;
        list.querySelectorAll("button").forEach((b) =>
          (b.onclick = () => {
            to.officeId = b.dataset.id;
            to.officeName = b.dataset.name;
            render();
          }),
        );
      } catch (e) {
        list.innerHTML = `<div class="err small">${esc(e.message)}</div>`;
      }
    }

    function bind() {
      d.querySelectorAll("[data-close]").forEach((b) => (b.onclick = () => d.close()));
      d.querySelectorAll("[data-type]").forEach((b) =>
        (b.onclick = () => {
          readForm();
          if (to.type !== b.dataset.type) Object.assign(to, { type: b.dataset.type, officeId: "", officeName: "" });
          render();
        }),
      );
      const qi = d.querySelector("#officeQ");
      if (qi) {
        let t;
        qi.oninput = () => {
          clearTimeout(t);
          t = setTimeout(() => ((to.city = qi.value.trim()), search(qi.value)), 300);
        };
      }
      d.querySelector("#rdForm").onsubmit = (e) => e.preventDefault();
      d.querySelector("#rdGo").onclick = go;
    }

    async function go() {
      readForm();
      const err = d.querySelector("#rdErr");
      err.textContent = "";
      if (to.type !== "address" && !to.officeId) return (err.textContent = `Избери ${to.type === "automat" ? "автомат" : "офис"}.`);
      if (to.type === "address" && (!to.city || !to.address)) return (err.textContent = "Напиши града и адреса.");
      if (!d.querySelector("#rdOk")?.checked) return (err.textContent = "Отметни, че Еконт ще таксува пренасочването.");
      const btn = d.querySelector("#rdGo");
      btn.disabled = true;
      btn.textContent = "Пренасочвам…";
      try {
        const body = to.type === "address" ? { type: "address", city: to.city, zip: to.zip, address: to.address } : { type: to.type, officeId: to.officeId, officeName: to.officeName };
        const r = await api("/api/waybills/redirect", { method: "POST", body: { orderId, confirm: true, ...body } });
        result = r;
        d.innerHTML = `
          <div class="mh"><h2>Пренасочена</h2><button class="iconbtn" data-close aria-label="Затвори">✕</button></div>
          <div class="mb">
            <p>Еконт прие пренасочването на № ${esc(info.number)} към <b>${esc(r.where)}</b>${r.price != null ? ` · такса ${eur(r.price, true)}` : ""}.</p>
            ${(r.warnings || []).map((w) => `<p class="err"><b>Внимание:</b> ${esc(w)}</p>`).join("")}
          </div>
          <div class="mf"><button class="btn primary" data-close>Готово</button></div>`;
        d.querySelectorAll("[data-close]").forEach((b) => (b.onclick = () => d.close()));
      } catch (e) {
        err.textContent = e.message;
        btn.disabled = false;
        btn.textContent = "Пренасочи";
      }
    }

    render();
  });
}

export function openRedirect(orderId) {
  const d=dialog();
  d.innerHTML='<div class="mb">Търся сходни поръчки…</div>';
  d.showModal();
  return new Promise(resolve=>{
    let result=null,working=false,version=0;
    const url="/api/waybills/recipients?order="+encodeURIComponent(orderId);
    d.oncancel=e=>{if(working)e.preventDefault()};
    d.onclose=()=>{version++;d.oncancel=null;resolve(result)};
    function page(title,body,footer=""){
      d.innerHTML=`<div class="mh"><h2>${title}</h2><button class="iconbtn" data-close aria-label="Затвори">✕</button></div>
        <div class="mb od-recipients">${body}</div><div class="mf">${footer}</div>`;
      d.querySelector("[data-close]").onclick=()=>d.close();
      if(d.querySelector("[data-back]"))d.querySelector("[data-back]").onclick=list;
      if(d.querySelector("[data-place]"))d.querySelector("[data-place]").onclick=()=>{
        ++version;d.onclose=null;d.oncancel=null;d.close();resolve(changeOffice(orderId));
      };
    }
    const place='<button class="btn" data-place>Същият получател · смени офис или адрес</button>';
    const back='<button class="btn" data-back>Към предложенията</button>';
    const cash=m=>m.currency==="EUR"?eur(m.total,true):esc(m.total+" "+m.currency);
    const lines=m=>m.lines.map(esc).join(" · ");
    const link=m=>`<a href="/poruchka/?id=${Number(m.id)}" target="_blank" rel="noopener">№ ${esc(m.number)} ↗</a>`;
    async function list(){
      const run=++version;
      try{
        const r=await api(url);
        if(version!==run)return;
        if(r.pending)return review(r.pending);
        page(`Пренасочване · № ${esc(r.orderNo)}`,`<div class="od-parcel"><b>Еконт № ${esc(r.number)} · НП ${cash({...r,total:r.cod})}</b><div class="small">${lines(r)}</div></div>
          <div class="row spread"><h3>Друг получател</h3><span class="muted small">${r.eligible} подходящи от ${r.total} сходни</span></div>
          ${r.total?'<input type="search" aria-label="Търси сред предложенията" placeholder="Клиент, град или номер на поръчка"><div data-options></div>':'<div class="note">Няма нова поръчка за друг клиент със същия продукт и доставка с Еконт.</div>'}
          <div class="muted small">Само потвърдени поръчки без пратка, със същото съдържание и наложен платеж могат да се изберат.</div>`,place);
        if(!r.total)return;
        const field=d.querySelector("input"), container=d.querySelector("[data-options]");
        function draw(limit=8){
          const q=field.value.trim().toLowerCase();
          const rows=r.matches.filter(m=>[m.name,m.number,m.city,m.shop].join(" ").toLowerCase().includes(q));
          container.innerHTML=rows.slice(0,limit).map(m=>`<article class="od-recipient">
            <div class="row spread"><b>${esc(m.name)} · ${esc(m.city||"")}</b><strong>${cash(m)}</strong></div>
            <div class="small">${link(m)} · ${esc(m.shop)} · ${m.confirmed?"Потвърдена":"Непотвърдена"}</div>
            <div class="small">${m.exact?"Същите продукти и количества":lines(m)}</div>
            ${m.eligible?`<button type="button" class="btn primary sm" data-pick="${m.id}">Избери и провери в Еконт</button>`:`<div class="small warn">${m.reasons.map(esc).join(" · ")}</div>`}</article>`).join("")||"Няма съвпадения.";
          if(rows.length>limit){
            container.insertAdjacentHTML("beforeend",'<button class="btn" data-more>Още предложения</button>');
            container.querySelector("[data-more]").onclick=()=>draw(limit+10);
          }
          container.querySelectorAll("[data-pick]").forEach(b=>b.onclick=()=>review(Number(b.dataset.pick)));
        }
        field.oninput=()=>draw();draw();
      }catch(e){if(version===run)page("Пренасочване",`<div class="err">${esc(e.message)}</div>`,place)}
    }
    async function review(target){
      const run=++version;
      page("Проверка в Еконт","Проверявам получателя и възможните промени…",back);
      try{
        const r=await api(url+"&target="+target);
        if(version!==run)return;
        const m=r.match;
        page("Смяна на получател",`<div class="od-parcel"><b>Еконт № ${esc(r.number)} → ${link(m)}</b><div>${lines(m)}</div></div>
          <div><b>${esc(m.name)} · ${esc(m.phone)}</b><br>${esc(m.destination)}<br>Наложен платеж <b>${cash(m)}</b></div>
          ${r.pending?"Има подадена заявка. Можеш да провериш статуса без нова такса.":r.allowed?
          '<div class="note">Таксата е за подателя. След потвърждение от Еконт старата поръчка ще стане отказана, а товарителницата ще премине към избраната поръчка.</div><label class="chk"><input type="checkbox" id="rdConfirm"> Проверих съдържанието и личните документи в пакета, получателя и сумата. Потвърждавам смяната и таксата.</label>':
          '<div class="warn">'+(r.checkError?"Неуспешна проверка на правата в Еконт.":"Еконт не разрешава смяна на получател за тази пратка.")+'</div>'}
          <div class="err small" role="alert"></div>`,back+((r.pending||r.allowed)?`<button class="btn primary" data-apply ${r.pending?"":"disabled"}>${r.pending?"Провери статуса":"Потвърди пред Еконт"}</button>`:""));
        const go=d.querySelector("[data-apply]"),ok=d.querySelector("#rdConfirm");
        if(ok)ok.onchange=()=>go.disabled=!ok.checked;
        if(go)go.onclick=async()=>{
          if(working||(!r.pending&&!ok?.checked))return;
          working=true;d.querySelectorAll("button,input").forEach(b=>b.disabled=true);
          go.textContent="Проверявам…";
          try{
            result=await api("/api/waybills/recipient",{method:"POST",body:{orderId,target,version:m.version,verify:r.pending,confirm:true}});
            page("Получателят е сменен",`Еконт № ${esc(r.number)} вече е към ${link(m)}. В двете поръчки има запис за промяната.`,'<button class="btn primary" data-done>Готово</button>');
            d.querySelector("[data-done]").onclick=()=>d.close();
          }catch(e){page("Провери пренасочването",`<div class="err">${esc(e.message)}</div>`,back)}
          finally{working=false}
        };
      }catch(e){if(run===version)page("Провери поръчката",`<div class="err">${esc(e.message)}</div>`,back)}
    }
    list();
  });
}
