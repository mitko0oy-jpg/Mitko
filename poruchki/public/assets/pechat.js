// Print station: waits for new waybills and prints their labels (Speedy and Econt together, in one PDF).
import { api, COURIER, esc, shell, when } from "./app.js";
import { MAX_LABELS } from "./waybill.js";

const $ = (id) => document.getElementById(id);
const user = await shell("pechat");
const sheetLink = /^#edu(?:-\d+)?$/.test(location.hash);
let printingSheet = false;

let busy = false;
let queue = [];
const KEY = "pechat-auto";
try {
  // Opening the access-sheet link must not start a batch of thermal labels.
  $("auto").checked = !sheetLink && localStorage.getItem(KEY) === "1";
} catch {
  /* private window */
}
$("auto").onchange = () => {
  try {
    localStorage.setItem(KEY, $("auto").checked ? "1" : "0");
  } catch {
    /* ignore */
  }
  if ($("auto").checked) tick();
};

function printPdf(url) {
  return new Promise((resolve, reject) => {
    const frame = $("frame");
    frame.onload = () => {
      try {
        frame.contentWindow.focus();
        frame.contentWindow.print();
        setTimeout(resolve, 1500);
      } catch (e) {
        // Some browsers do not allow printing a PDF from a frame: open it in a tab instead.
        window.open(url, "_blank", "noopener");
        resolve();
      }
    };
    frame.onerror = reject;
    frame.src = url;
  });
}

async function fetchPdf(ids) {
  const res = await fetch(`/api/waybills/label?ids=${ids.join(",")}`, { credentials: "same-origin" });
  if (!res.ok) {
    let msg = "Етикетът не се отвори.";
    try {
      msg = (await res.json()).message || msg;
    } catch {
      /* not json */
    }
    throw new Error(msg);
  }
  return URL.createObjectURL(await res.blob());
}

async function printGroup(g) {
  await printPdf(await fetchPdf(g.map((o) => o.id)));
  for (const o of g) $("done").insertAdjacentHTML("afterbegin", `<li>№ ${esc(o.order_no)} – ${esc(COURIER[o.courier] || o.courier)} ${esc(o.tracking_no)}<div class="muted small">${when(new Date().toISOString())}</div></li>`);
}

async function printBatch(list) {
  for (let i = 0; i < list.length; i += MAX_LABELS) {
    const all = list.slice(i, i + MAX_LABELS);
    try {
      await printGroup(all);
      continue;
    } catch {
      /* one label does not come out: print the others without it, below */
    }
    const speedy = all.filter((o) => o.courier === "speedy");
    for (const g of [...(speedy.length ? [speedy] : []), ...all.filter((o) => o.courier !== "speedy").map((o) => [o])]) {
      try {
        await printGroup(g);
      } catch (e) {
        for (const o of g) $("done").insertAdjacentHTML("afterbegin", `<li class="err">№ ${esc(o.order_no)} – ${esc(e.message)}</li>`);
      }
    }
  }
}

function render() {
  $("queue").innerHTML = queue.length
    ? `<table class="tbl"><tbody>${queue
        .map((o) => `<tr><td><b>№ ${esc(o.order_no)}</b> <span class="muted small">${esc(o.shop_label)}</span></td><td>${esc(o.customer_name)}</td><td>${esc(COURIER[o.courier] || o.courier)} ${esc(o.tracking_no)}</td><td class="muted small">${when(o.at)}</td></tr>`)
        .join("")}</tbody></table>`
    : `<div class="empty">Няма нови товарителници.</div>`;
  $("printAll").disabled = !queue.length || busy || printingSheet;
}

async function tick() {
  if (busy || printingSheet) return;
  try {
    queue = (await api("/api/waybills/queue")).queue;
    $("checked").textContent = `проверено ${new Date().toLocaleTimeString("bg-BG", { hour: "2-digit", minute: "2-digit", second: "2-digit" })}`;
    render();
    if (!printingSheet && $("auto").checked && queue.length) {
      busy = true;
      render();
      await printBatch(queue);
      busy = false;
      queue = (await api("/api/waybills/queue")).queue;
      render();
    }
  } catch (e) {
    busy = false;
    $("checked").textContent = e.message;
  }
}

$("printAll").onclick = async () => {
  if (busy || printingSheet) return;
  busy = true;
  render();
  await printBatch(queue);
  busy = false;
  tick();
};

tick();
setInterval(tick, 20000);

// Separate from the label queue. Poll only shipment references and statuses.
// Credentials are requested only after a click and never stored in the list or browser storage.
if (["admin", "staff"].includes(user.role)) accessStation();

function accessStation() {
  const panel = document.createElement("section");
  panel.id = "edu";
  panel.className = "card";
  panel.style.scrollMarginTop = "100px";
  panel.tabIndex = -1;
  panel.hidden = true;
  panel.innerHTML = `
    <div class="row spread">
      <h2>ЕДУ БЕЛ · Листове за достъп</h2>
      <div class="row">
        <label class="row">Хартия
          <select id="eduSize"><option value="A5">A5</option><option value="A4">A5 върху A4</option></select>
        </label>
        <button type="button" class="btn sm" id="eduRefresh">Обнови</button>
      </div>
    </div>
    <p class="muted small">Печатай при опаковане на обикновен принтер. Автоматичният печат е само за етикети.
      За нов профил можеш да отпечаташ началната парола до 48 часа или до потвърждение на печата.
      Клиентите със съществуващ профил използват своята парола.
      Достъпът до 27-те теми се отключва след получаване на пратката.</p>
    <div id="eduQueue"></div>
    <p id="eduFeedback" role="status" aria-live="polite"></p>`;
  $("queue").closest("section").after(panel);
  const feedback = $("eduFeedback");
  const list = $("eduQueue");
  let waiting = false, version = 0, focusRequested = sheetLink, last = "", rows = [];
  // Only keep the order and waybill that await physical print confirmation.
  let check = null;
  const statuses = {
    pending: "Предстои подготовка",
    new: "Нов профил с начална парола",
    existing: "Съществуващ профил",
    review: "Провери профила",
    printed: "Печатът е потвърден",
  };
  function say(message, error = false) {
    feedback.textContent = message;
    feedback.className = error ? "err small" : "small";
    feedback.hidden = !message;
  }
  function focusRow() {
    if (!focusRequested) return;
    focusRequested = false;
    const target = /^#edu-\d+$/.test(location.hash) ? $(location.hash.slice(1)) : panel;
    if (!target) say("Поръчката не е сред подготвените пратки за печат. Провери товарителницата.", true);
    (target || panel).focus({ preventScroll: true });
    (target || panel).scrollIntoView({ block: "center" });
  }
  function show(sheets) {
    if (sheets === null) {
      panel.remove();
      check = null;
      return;
    }
    if (!Array.isArray(sheets)) throw new Error("Списъкът с листове не се зареди.");
    panel.hidden = false;
    if (check && !sheets.some(o => Number(o.id) === check.id && String(o.tracking_no) === check.tracking && o.status !== "printed")) {
      check = null;
      say("Списъкът с товарителници е променен. Провери пратката преди опаковане.", true);
    }
    const snapshot = JSON.stringify([sheets, check]);
    if (snapshot === last) return focusRow();
    last = snapshot;
    rows = sheets;
    list.innerHTML = sheets.map(o => {
      const id = Number(o.id);
      const confirm = check?.id === id && String(o.tracking_no) === check.tracking;
      const label = confirm ? "Отпечатай отново" : o.status === "printed" ? "Печат без парола" :
        o.status === "pending" || o.status === "review" ? "Подготви и отпечатай" : "Отпечатай листа";
      return `<div class="row spread" tabindex="-1" style="border-top:1px solid var(--line);padding:14px 0;scroll-margin-top:100px" id="edu-${id}">
        <div><a href="/poruchka/?id=${id}"><b>Поръчка № ${esc(o.order_no)}</b></a> · Товарителница ${esc(o.tracking_no)}
          <div class="muted small">${esc(statuses[o.status] || "За проверка")}</div>
          ${confirm ? '<p class="small">Провери листа и го сложи в плика. Потвърди само при успешен печат.</p>' : ""}</div>
        <div class="row">
          <button type="button" class="btn sm${confirm || o.status === "printed" ? "" : " primary"}" data-sheet="${id}" data-copy="${o.status === "printed"}" data-waybill="${esc(o.tracking_no)}">${label}</button>
          ${confirm ? `<button type="button" class="btn sm" data-defer="${id}">Отложи</button>
            <button type="button" class="btn sm primary" data-printed="${id}">Потвърждавам печата</button>` : ""}
        </div></div>`;
    }).join("") || '<div class="empty">Няма подготвени пратки за 27-те теми.</div>';
    focusRow();
  }
  async function refresh() {
    if (waiting || printingSheet || !panel.isConnected) return;
    waiting = true;
    const request = ++version;
    try {
      const { sheets } = await api("/api/waybills/edu-sheets");
      if (request === version) show(sheets);
    } catch (e) {
      if (request === version && (sheetLink || !panel.hidden)) {
        panel.hidden = false;
        say(e.message, true);
      }
    } finally { if (request === version) waiting = false; }
  }
  list.onclick = async e => {
    const b = e.target.closest("button");
    if (!b || printingSheet) return;
    if (busy) return say("Изчакай да приключи печатът на етикетите.");
    const orderId = Number(b.dataset.sheet || b.dataset.printed || b.dataset.defer);
    if (!Number.isSafeInteger(orderId) || orderId <= 0) return;
    if (check && check.id !== orderId) {
      say("Първо провери предишния лист. Потвърди успешния печат или избери „Отложи“.", true);
      $("edu-" + check.id)?.focus();
      return;
    }
    // Supersede any older poll, which may have captured the previous waybill.
    version++;
    waiting = false;
    if (b.dataset.defer) {
      check = null;
      show(rows);
      return say("Печатът не е потвърден. Можеш да опиташ отново.");
    }
    printingSheet = true;
    render();
    $("eduSize").disabled = $("eduRefresh").disabled = true;
    list.querySelectorAll("button").forEach(el => { el.disabled = true; });
    try {
      if (b.dataset.printed && check?.id === orderId) {
        say("Записвам потвърждението…");
        const r = await api("/api/waybills/edu-printed", { method: "POST", body: { orderId, tracking: check.tracking } });
        if (!r?.ok) throw new Error("Не успях да потвърдя печата. Опитай отново.");
        check = null;
        rows.find(o => Number(o.id) === orderId).status = "printed";
        say("Печатът е потвърден. При повторен печат листът ще е без парола.");
      } else {
        say("Подготвям профила и листа за печат…");
        const { printEduSheet } = await import("./edu-sheet.js");
        const result = await api("/api/waybills/edu-sheet", { method: "POST", body: { orderId } });
        if (!result?.tracking || String(result.tracking) !== b.dataset.waybill)
          throw new Error("Товарителницата е променена. Провери поръчката и опитай отново.");
        await printEduSheet(result, $("eduSize").value);
        const copy = b.dataset.copy === "true";
        if (!copy) check = { id: orderId, tracking: b.dataset.waybill };
        say(copy ? "Копието е без парола." : "Потвърди само ако листът е отпечатан успешно.");
      }
      // Show the confirmation even if the following refresh fails.
      show(rows);
    } catch (err) {
      say(err.message, true);
    } finally {
      printingSheet = false;
      $("eduSize").disabled = $("eduRefresh").disabled = false;
      list.querySelectorAll("button").forEach(el => { el.disabled = false; });
      render();
      await refresh();
    }
  };
  $("eduRefresh").onclick = refresh;
  window.addEventListener("hashchange", () => { focusRequested = true; refresh(); });
  refresh();
  setInterval(() => { if (!document.hidden) refresh(); }, 60000);
}
