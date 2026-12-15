/**
 * OrderDesk ← Google таблица „Здравец Натура България Тест период“, лист „Потвърждаване поръчки“.
 *
 * На всеки 5 минути: ред с „ПОТВЪРДЕНА…“ в колона „Резултат“ и празна колона „OrderDesk“ →
 * OrderDesk потвърждава поръчката и прави товарителницата (Спиди или Еконт – каквото е избрано в поръчката).
 * В колона „OrderDesk“ се пише какво стана („№112 ✓ Товарителница …“), затова всеки ред се обработва само веднъж
 * (ако номерът там е друг – редът е разместен и се проверява пак; втора товарителница OrderDesk не прави).
 * Сам тръгва само чисто „ПОТВЪРДЕНА“ / „ПОТВЪРДЕНА — изпратена“. Ред с уточнение след думата, с „не се праща“ /
 * „двойна“ / „анулирай“ / „промени“ / „провери“ в бележките, отказана или стара поръчка – НЕ се праща,
 * а в колоната пише защо (направи я на ръка).
 *
 * Скриптът е отделен (не е вътре в таблицата), за да не го виждат и променят другите, които пишат в таблицата.
 * Настройка: постави ключа в ORDERDESK_KEY и пусни start() веднъж (Google ще поиска разрешение).
 * Ключът: OrderDesk → Потребители → API ключове → „+“, магазин Здравец Натура, права „потвърждава…“ и „…товарителница“.
 * Спиране: stop().
 */
const ORDERDESK_KEY = "ПОСТАВИ_КЛЮЧА_ТУК";

// ID-то на таблицата (от адреса ѝ: docs.google.com/spreadsheets/d/<ID>/…) – само в Apps Script, не в git.
const SHEET_ID = "ПОСТАВИ_ID_НА_ТАБЛИЦАТА";
const SHEET_NAME = "Потвърждаване поръчки";
const API = "https://mitko-poruchki.netlify.app/api/v1";
const MAX_AGE_DAYS = 4; // по-старите поръчки не тръгват сами
const MAX_PER_RUN = 25; // товарителници на едно минаване (останалите – след 5 минути)
const OUT_HEADER = "OrderDesk";
const TZ = "Europe/Sofia";

const COURIER = { speedy: "Спиди", econt: "Еконт" };
const STATUS_BG = {
  canceled: "Отказана", duplicate: "Дублирана", abandoned: "Изоставена количка", returned: "Върната",
  delivered: "Взета", archived: "Архивирана",
};
// Думи в бележката / статуса / коментара, след които поръчката не тръгва сама.
// („\b“ не работи с кирилица в JavaScript – затова границите са с [а-я].)
const STOP_WORDS = /не\s+(се\s+|я\s+|го\s+)?(из)?пра[щт]|анулир|отказ|дубл|двойн|промен|намеса|провери|грешка|(?<![а-яё])(спри|стоп)(?![а-яё])/i;

// ---------- правилата (без Google – тестват се и извън него) ----------

const phoneKey = (p) => String(p || "").replace(/\D/g, "").slice(-9);
const norm = (s) => String(s == null ? "" : s).replace(/\s+/g, " ").trim();

/**
 * Какво казва кол центърът: "ship" – само чисто „ПОТВЪРДЕНА“ (или „ПОТВЪРДЕНА — изпратена“), "change" – потвърдена,
 * но с уточнение („С ПРОМЯНА“, „(с 4 гела)“, „сумата не е чута“…) – човек да провери, "" – нищо за правене.
 * (15.12.2026 кол центърът писа „ПОТВЪРДЕНА (с 4 гела) — изпратена, виж „Човешка намеса““ – затова само изрично разрешеното.)
 */
function resultKind(result) {
  const r = norm(result).toUpperCase();
  if (!/^ПОТВЪРДЕНА/.test(r)) return "";
  const rest = r.slice("ПОТВЪРДЕНА".length).replace(/[\s—–\-.,!]+/g, " ").trim();
  return rest === "" || /^(ВЕЧЕ )?ИЗПРАТЕНА$/.test(rest) ? "ship" : "change";
}

const numberOf = (row) => norm(row.number).replace(/^[#№\s]+/, "");
/** Текстът в колона „OrderDesk“ винаги започва с номера – ако някой вмъкне или размести редове, редът се проверява пак. */
const stamp = (row, text) => `№${numberOf(row)} ${text}`;

/** Решението за един ред, преди да питаме OrderDesk: { skip } | { write } | { find }. */
function planRow(row) {
  const kind = resultKind(row.result);
  if (!kind || !numberOf(row)) return { skip: "не е потвърдена" };
  if (norm(row.out).startsWith(`№${numberOf(row)} `)) return { skip: "вече обработен" };
  if (kind === "change") return { write: `✋ Потвърдена с уточнение („${norm(row.result).slice(0, 80)}“) – провери поръчката и пусни товарителницата на ръка` };
  for (const [label, text] of [["Бележка", row.note], ["Статус", row.status], ["Коментар", row.comment]]) {
    const m = STOP_WORDS.exec(norm(text));
    if (m) return { write: `✋ В „${label}“ пише „${m[0]}“ – не е пратена, провери и я пусни на ръка` };
  }
  return { find: numberOf(row) };
}

/** Коя поръчка от OrderDesk е редът: същият номер и телефон. { order } | { write }. */
function pickOrder(row, orders, nowMs) {
  const number = numberOf(row);
  const same = (orders || []).filter((o) => String(o.number) === number);
  if (!same.length) return { write: `⚠ Няма поръчка № ${number} в OrderDesk` };
  const p = phoneKey(row.phone);
  const order = same.find((o) => p.length === 9 && phoneKey(o.customer && o.customer.phone) === p);
  if (!order) return { write: `⚠ Телефонът в таблицата не съвпада с поръчка № ${number} – провери` };
  if (order.tracking && order.tracking.number) return { write: `• Вече пратена – ${courierName(order.tracking.courier)} ${order.tracking.number}` };
  const stage = order.archived ? "archived" : order.status;
  if (STATUS_BG[stage]) return { write: `✋ В OrderDesk е „${STATUS_BG[stage]}“ – не е пратена` };
  if (order.shop && order.shop.abroad) return { write: "✋ Поръчка за чужбина – праща складът, не OrderDesk" };
  const age = (nowMs - new Date(order.created_at).getTime()) / 86400000;
  if (age > MAX_AGE_DAYS) return { write: `✋ Поръчката е от ${shortDate(order.created_at)} – по-стара от ${MAX_AGE_DAYS} дни, пусни я на ръка, ако трябва` };
  return { order };
}

/** Текстът в колона „OrderDesk“ след „Потвърди и прати“; null = опитай пак след 5 минути. */
function resultText(status, data, when) {
  if (status === 200 && data && data.waybill) {
    const w = data.waybill;
    if (w.created) return `✓ Товарителница ${courierName(w.courier)} ${w.number} · ${when}`;
    if (w.number) return `• Вече пратена – ${courierName(w.courier)} ${w.number}`;
    return `⚠ Потвърдена, но без товарителница: ${w.error || "непозната причина"} · ${when}`;
  }
  if (status === 409 || status === 404 || status === 400) return `✋ ${(data && data.message) || "OrderDesk не я прати"}`;
  return null; // 429, 5xx, мрежа – пак след малко
}

function courierName(c) {
  return COURIER[c] || c || "";
}
function shortDate(iso) {
  const d = new Date(iso);
  return isNaN(d) ? "" : `${String(d.getUTCDate()).padStart(2, "0")}.${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

// ---------- Google ----------

function start() {
  checkKey_();
  stop();
  ScriptApp.newTrigger("run").timeBased().everyMinutes(5).create();
  run();
  Logger.log("Готово: проверявам таблицата на всеки 5 минути.");
}

function stop() {
  for (const t of ScriptApp.getProjectTriggers()) if (t.getHandlerFunction() === "run") ScriptApp.deleteTrigger(t);
}

function run() {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(1000)) return;
  try {
    work_();
  } finally {
    lock.releaseLock();
  }
}

function work_() {
  const sh = SpreadsheetApp.openById(SHEET_ID).getSheetByName(SHEET_NAME);
  if (!sh) throw new Error(`Няма лист „${SHEET_NAME}“.`);
  const values = sh.getDataRange().getValues();
  if (values.length < 2) return;
  const head = values[0].map(norm);
  const col = (name) => head.indexOf(name);
  const c = { number: col("№ поръчка"), phone: col("Телефон"), result: col("Резултат"), note: col("Бележка"), status: col("Статус"), comment: col("Коментар"), out: col(OUT_HEADER) };
  if (c.number < 0 || c.result < 0 || c.phone < 0) throw new Error("Не намирам колоните „№ поръчка“, „Телефон“ и „Резултат“.");
  if (c.out < 0) {
    c.out = head.length;
    while (c.out > 0 && !head[c.out - 1]) c.out--;
    sh.getRange(1, c.out + 1).setValue(OUT_HEADER).setFontWeight("bold");
  }
  const get = (r, k) => (c[k] >= 0 ? r[c[k]] : "");
  let calls = 0;
  for (let i = 1; i < values.length; i++) {
    const r = values[i];
    const row = { number: get(r, "number"), phone: get(r, "phone"), result: get(r, "result"), note: get(r, "note"), status: get(r, "status"), comment: get(r, "comment"), out: get(r, "out") };
    const plan = planRow(row);
    if (plan.skip) continue;
    if (calls >= MAX_PER_RUN) break;
    let text = plan.write || null;
    if (plan.find) {
      calls++;
      const found = call_("GET", `/orders?per=20&archived=1&q=${encodeURIComponent(plan.find)}`);
      if (found.status !== 200) continue; // OrderDesk не отговори – пак след 5 минути
      const pick = pickOrder(row, found.data.orders, Date.now());
      if (pick.write) text = pick.write;
      else {
        const sent = call_("POST", `/orders/${pick.order.id}/confirm`, { waybill: true, phone: String(row.phone) });
        text = resultText(sent.status, sent.data, Utilities.formatDate(new Date(), TZ, "dd.MM HH:mm"));
      }
    }
    if (text) sh.getRange(i + 1, c.out + 1).setValue(stamp(row, text));
  }
}

function call_(method, path, body) {
  const res = UrlFetchApp.fetch(API + path, {
    method: method.toLowerCase(),
    headers: { Authorization: "Bearer " + ORDERDESK_KEY },
    contentType: "application/json",
    payload: body ? JSON.stringify(body) : undefined,
    muteHttpExceptions: true,
  });
  const status = res.getResponseCode();
  let data = null;
  try {
    data = JSON.parse(res.getContentText());
  } catch (e) {}
  // Грешен или спрян ключ: спираме тук – Google праща имейл за грешката.
  if (status === 401 || status === 403) throw new Error("OrderDesk не приема ключа: " + ((data && data.message) || status));
  return { status, data };
}

function checkKey_() {
  if (!/^[A-Za-z0-9_-]{25,}$/.test(SHEET_ID)) throw new Error("Постави ID-то на таблицата в SHEET_ID (горе в кода) и запази.");
  if (!/^odk_/.test(ORDERDESK_KEY)) throw new Error("Постави API ключа от OrderDesk в ORDERDESK_KEY (горе в кода) и запази.");
  const me = call_("GET", "/me");
  if (me.status !== 200) throw new Error("OrderDesk не отговаря: " + me.status);
  const perms = me.data.permissions || [];
  if (perms.indexOf("confirm") < 0 || perms.indexOf("waybill") < 0)
    throw new Error("Ключът няма правата „потвърждава…“ и „…товарителница“ – дай ги в OrderDesk → Потребители → API ключове.");
  Logger.log("Ключ „%s“ за %s", me.data.name, me.data.shops.map((s) => s.name).join(", "));
}

if (typeof module !== "undefined") module.exports = { planRow, pickOrder, resultText, resultKind, phoneKey, stamp };
