import test from "node:test";
import assert from "node:assert/strict";
import { readIssued, cardCode } from "../netlify/lib/nap-documents.mts";
import { DEFAULTS, splitOrder } from "../netlify/lib/sales.mts";

test("Only card sales use the supplied issued-document reference, never a counter or a delivery date", () => {
  assert.deepEqual([1, 2, 3, 4, 5, 6].filter(cardCode), [2, 4]);
  const d = { number: "0000123456", date: "2025-03-01", transaction: "pay_1234", provider: "Test Ltd 12345" };
  assert.equal(readIssued(d, 4).number, d.number);
  for (const number of [1, "1", "0000000000", "012345678X", "12345678901", ""]) {
    assert.throws(() => readIssued({ ...d, number }, 4), { code: "doc_n" });
  }
  for (const date of ["", "2025-02-29", "2999-01-01"]) {
    assert.throws(() => readIssued({ ...d, date }, 4), { code: "doc_date" });
  }
  assert.throws(() => readIssued({ ...d, provider: "Test" }, 4), { code: "proc_id" });
  assert.throws(() => readIssued({ ...d, transaction: "" }, 4), { code: "trans_n" });
  assert.throws(() => readIssued(d, 2), { code: "pos_n" });
  assert.equal(readIssued({ ...d, pos: "testPOS" }, 2).provider, "");
});

test("gross before discount is separate from VAT and amount paid including delivery", () => {
  const sale = splitOrder({
    id: 1, order_no: "A", shop: "bg", day: "2025-02-01", delivered_day: "2025-02-02", country: "BG",
    items: [{name:"Test", total:36, qty:2}, {name:"Bonus", total:0, qty:1}],
    shipping: 6, discount: 9, total_eur: 33,
  }, DEFAULTS, {id:"bg", region:"bg", domain:"example.bg"});
  assert.deepEqual(sale.lines.map(l => [l.netBefore, l.grossBefore, l.gross, l.vat]),
    [[30, 36, 27, 4.5], [0, 0, 0, 0], [5, 6, 6, 1]]);
  assert.equal(sale.gross, 33);
  assert.equal(sale.vat, 5.5);
});
