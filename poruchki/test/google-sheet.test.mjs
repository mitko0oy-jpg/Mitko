// Скриптът за Google таблицата на кол центъра (scripts/google-sheet/orderdesk-tablica.gs): правилата кой ред тръгва
// и цялото минаване с фалшиви SpreadsheetApp / UrlFetchApp / OrderDesk.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SRC = readFileSync(path.join(root, "scripts/google-sheet/orderdesk-tablica.gs"), "utf8");

function load(globals = {}) {
  const ctx = vm.createContext({ module: { exports: {} }, console, Date, JSON, Math, encodeURIComponent, String, Number, isNaN, ...globals });
  vm.runInContext(SRC.replace('const ORDERDESK_KEY = "ПОСТАВИ_КЛЮЧА_ТУК";', 'const ORDERDESK_KEY = "odk_test";').replace('"ПОСТАВИ_ID_НА_ТАБЛИЦАТА"', '"sheet-id"'), ctx);
  return ctx;
}

const HEAD = ["Обаждане", "№ поръчка", "Поръчана", "Име", "Телефон", "Доставка", "Поръчка", "Сума €", "Резултат", "Бележка", "Запис", "Статус ", "Коментар "];
const NOW = Date.parse("2026-12-15T16:30:00Z");
const ago = (h) => new Date(NOW - h * 3600000).toISOString();

test("google sheet: which rows go, which are written down, and the whole run", () => {
  const { planRow, pickOrder, resultText, resultKind } = load().module.exports;
  assert.equal(resultKind("ПОТВЪРДЕНА"), "ship");
  assert.equal(resultKind("ПОТВЪРДЕНА — изпратена"), "ship");
  assert.equal(resultKind("ПОТВЪРДЕНА - вече изпратена."), "ship");
  assert.equal(resultKind("ПОТВЪРДЕНА (с 4 гела) — изпратена, виж „Човешка намеса“"), "change", "the wording of 15.12");
  assert.equal(resultKind("ПОТВЪРДЕНА — сумата не е чута"), "change");
  assert.equal(resultKind("потвърдена"), "ship");
  assert.equal(resultKind("ПОТВЪРДЕНА С ПРОМЯНА (4 гела) — изпратена, да се провери пратката"), "change");
  for (const r of ["ВЕЧЕ ПОТВЪРДЕНА", "НЕ Е ПОТВЪРДЕНА — вече изпратена", "ЗАЕТО 3 пъти — за обаждане от екипа", "ДВОЙНА — НЕ се праща", ""]) assert.equal(resultKind(r), "", r);

  assert.ok(planRow({ number: "111", result: "ПОТВЪРДЕНА", out: "№111 ✓ Товарителница Еконт 1" }).skip, "done once");
  assert.deepEqual({ ...planRow({ number: "111", result: "ПОТВЪРДЕНА", out: "№110 ✓ Товарителница Еконт 1" }) }, { find: "111" }, "a moved row is checked again");
  assert.ok(planRow({ number: "И1725", result: "ПОТВЪРДИ — липсва адрес" }).skip, "an abandoned cart row");
  assert.ok(planRow({ number: "113", result: "ОТКАЗА — но е изготвена! ДА СЕ СПРЕ" }).skip);
  assert.ok(planRow({ number: "110", result: "ЗАЕТО 3 пъти" }).skip);
  assert.match(planRow({ number: "96", result: "ПОТВЪРДЕНА С ПРОМЯНА (4 гела)" }).write, /уточнение \(„ПОТВЪРДЕНА С ПРОМЯНА \(4 гела\)“\)/);
  assert.match(planRow({ number: "96", result: "ПОТВЪРДЕНА", note: "ПРОМЕНИ БРОЯ: каза, че седем са много" }).write, /^✋ В „Бележка“/);
  assert.match(planRow({ number: "96", result: "ПОТВЪРДЕНА", note: "виж „Човешка намеса“ (да се провери пратката)" }).write, /^✋ В „Бележка“/);
  assert.match(planRow({ number: "68", result: "ПОТВЪРДЕНА", note: "ГРЕШКА НА БОТА: каза „три кутии“, а комплектът е 5" }).write, /^✋ В „Бележка“ пише „ГРЕШКА“/);
  assert.match(planRow({ number: "34", result: "ПОТВЪРДЕНА", status: "За изпращане с проверка преди това, за да се избегне дублиране" }).write, /„Статус“/);
  assert.match(planRow({ number: "30", result: "ПОТВЪРДЕНА", comment: "Поръчал е от друго място, да я анулираме" }).write, /„Коментар“.*анулир/);
  for (const note of ["Да НЕ се изпраща втори път", "Да не се праща втори път", "не я пращай още", "СПРИ – чака колега", "Не изпращай"])
    assert.match(planRow({ number: "46", result: "ПОТВЪРДЕНА", note }).write || "", /^✋ В „Бележка“/, note);
  for (const note of ["Потвърди с „да“.", "Затвори по време на предложението за хиалуронов крем — без крем.", "Попита кога ще я получи — казано: един до два работни дни.", "Изпращаме до офиса", "на 4.12 потвърдена"])
    assert.ok(planRow({ number: "46", result: "ПОТВЪРДЕНА", note, comment: note }).find, note);
  assert.match(planRow({ number: "46", result: "ПОТВЪРДЕНА", note: "двойник на №43 – да не се праща" }).write, /„Бележка“/);
  assert.deepEqual({ ...planRow({ number: " №112 ", result: "ПОТВЪРДЕНА", note: "Потвърди с „да“." }) }, { find: "112" });

  const o = (x) => ({ id: 9, number: "112", status: "new", created_at: ago(2), customer: { phone: "0897 263 839" }, shop: { abroad: false }, tracking: null, ...x });
  const row = { number: "112", phone: "0897 263 839" };
  assert.equal(pickOrder(row, [o()], NOW).order.id, 9);
  assert.equal(pickOrder({ ...row, phone: "+359897263839" }, [o()], NOW).order.id, 9, "+359 is the same phone");
  assert.match(pickOrder(row, [], NOW).write, /Няма поръчка № 112/);
  assert.match(pickOrder(row, [o({ number: "1120" })], NOW).write, /Няма поръчка/, "only the exact number");
  assert.match(pickOrder({ ...row, phone: "0888 111 222" }, [o()], NOW).write, /не съвпада/);
  assert.match(pickOrder(row, [o({ tracking: { courier: "econt", number: "1055332944545" } })], NOW).write, /Вече пратена – Еконт 1055332944545/);
  assert.match(pickOrder(row, [o({ status: "canceled" })], NOW).write, /„Отказана“/);
  assert.match(pickOrder(row, [o({ status: "duplicate" })], NOW).write, /„Дублирана“/);
  assert.match(pickOrder(row, [o({ archived: true })], NOW).write, /„Архивирана“/);
  assert.match(pickOrder(row, [o({ created_at: ago(24 * 5) })], NOW).write, /по-стара от 4 дни/);

  assert.equal(resultText(200, { waybill: { created: true, courier: "speedy", number: "63876396686" } }, "15.12 18:40"), "✓ Товарителница Спиди 63876396686 · 15.12 18:40");
  assert.equal(resultText(200, { waybill: { created: false, courier: "econt", number: "1055" } }, "x"), "• Вече пратена – Еконт 1055");
  assert.match(resultText(200, { waybill: { created: false, error: "Няма офис" } }, "x"), /^⚠ Потвърдена, но без товарителница: Няма офис/);
  assert.equal(resultText(409, { error: "not_new", message: "Поръчката е отказана – не е потвърдена и не е пратена." }, "x"), "✋ Поръчката е отказана – не е потвърдена и не е пратена.");
  assert.equal(resultText(500, null, "x"), null, "try again later");
  assert.equal(resultText(429, { error: "rate_limited" }, "x"), null);
});

test("google sheet: one run over the sheet writes column „OrderDesk“ and ships only the right rows", () => {
  const rows = [
    HEAD,
    ["15.12 16:18", "111", "15.12 16:16", "Цонка Герова", "0897 263 839", "Еконт", "1 кутия", "17,80", "ПОТВЪРДЕНА — изпратена", "Потвърди с „да, да“.", "▶ запис"],
    ["15.12 15:41", "110", "15.12 15:39", "Лидия Стоянова", "0896 816 684", "Еконт", "1 кутия", "17,80", "ЗАЕТО 3 пъти — за обаждане от екипа", "", "— заето"],
    ["15.12 17:00", "112", "15.12 16:50", "Нов Клиент", "0888 123 456", "Спиди", "2 гела", "24,80", "ПОТВЪРДЕНА", "Потвърди с „да“.", "▶ запис"],
    ["15.12 17:01", "113", "15.12 16:51", "Друг Клиент", "0888 123 457", "Еконт", "2 гела", "24,80", "ПОТВЪРДЕНА", "Потвърди.", "▶ запис", "", "Поръчал е от друго място, да я анулираме"],
    ["14.12 09:04", "96", "12.12 19:50", "Димитър", "0895 496 926", "Еконт", "4 гела", "32,80", "ПОТВЪРДЕНА С ПРОМЯНА (4 гела)", "…", "▶ запис"],
    ["15.12 17:02", "114", "15.12 16:52", "Трети", "0888 123 458", "Еконт", "2 гела", "24,80", "ПОТВЪРДЕНА", "Потвърди.", "▶ запис"],
    ["15.12 17:03", "115", "15.12 16:53", "Четвърти", "0888 123 459", "Еконт", "2 гела", "24,80", "ПОТВЪРДЕНА", "Потвърди.", "▶ запис"],
  ];
  const written = new Map();
  const sheet = {
    getDataRange: () => ({ getValues: () => rows.map((r) => [...r, ...Array(29 - r.length).fill("")]) }),
    getRange: (r, c) => ({ setValue(v) { written.set(`${r}:${c}`, v); return this; }, setFontWeight() { return this; } }),
  };
  const orders = {
    111: { id: 1, number: "111", status: "prepared", created_at: ago(1), customer: { phone: "0897263839" }, shop: {}, tracking: { courier: "econt", number: "1055332944545" } },
    112: { id: 2, number: "112", status: "new", created_at: ago(1), customer: { phone: "0888123456" }, shop: {}, tracking: null },
    114: { id: 4, number: "114", status: "new", created_at: ago(1), customer: { phone: "0888123458" }, shop: {}, tracking: null },
    115: { id: 5, number: "115", status: "new", created_at: ago(1), customer: { phone: "0888123459" }, shop: {}, tracking: null },
  };
  const calls = [];
  const UrlFetchApp = {
    fetch(url, opt) {
      calls.push(`${opt.method} ${url.replace("https://mitko-poruchki.netlify.app/api/v1", "")}`);
      assert.equal(opt.headers.Authorization, "Bearer odk_test");
      const reply = (code, data) => ({ getResponseCode: () => code, getContentText: () => JSON.stringify(data) });
      const q = /q=([^&]+)/.exec(url);
      if (opt.method === "get") return reply(200, { orders: orders[decodeURIComponent(q[1])] ? [orders[decodeURIComponent(q[1])]] : [] });
      const id = Number(/orders\/(\d+)\/confirm/.exec(url)[1]);
      const body = JSON.parse(opt.payload);
      assert.equal(body.waybill, true);
      if (id === 2) { assert.equal(body.phone, "0888 123 456"); return reply(200, { ok: true, waybill: { created: true, courier: "speedy", number: "63800000001" } }); }
      if (id === 4) return reply(503, { error: "server_error" });
      return reply(200, { ok: true, waybill: { created: false, error: "Избери офис на Еконт." } });
    },
  };
  const ctx = load({
    SpreadsheetApp: { openById: (id) => { assert.equal(id, "sheet-id"); return { getSheetByName: (n) => (n === "Потвърждаване поръчки" ? sheet : null) }; } },
    UrlFetchApp,
    Utilities: { formatDate: () => "15.12 18:40" },
    LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock() {} }) },
  });
  vm.runInContext("run()", ctx);
  assert.equal(written.get("1:14"), "OrderDesk", "the column is added after „Коментар“");
  assert.equal(written.get("2:14"), "№111 • Вече пратена – Еконт 1055332944545");
  assert.equal(written.has("3:14"), false, "busy line – nothing to do yet");
  assert.equal(written.get("4:14"), "№112 ✓ Товарителница Спиди 63800000001 · 15.12 18:40");
  assert.match(written.get("5:14"), /^№113 ✋ В „Коментар“/);
  assert.match(written.get("6:14"), /^№96 ✋ Потвърдена с уточнение/);
  assert.equal(written.has("7:14"), false, "OrderDesk did not answer – the next run tries again");
  assert.match(written.get("8:14"), /^№115 ⚠ Потвърдена, но без товарителница: Избери офис/);
  assert.deepEqual(calls, ["get /orders?per=20&archived=1&q=111", "get /orders?per=20&archived=1&q=112", "post /orders/2/confirm", "get /orders?per=20&archived=1&q=114", "post /orders/4/confirm", "get /orders?per=20&archived=1&q=115", "post /orders/5/confirm"]);
});
