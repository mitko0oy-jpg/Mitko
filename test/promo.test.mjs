// The countdown of a dated offer (the bar on top of the card pages). Run: node --test test/promo.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { timeLeft, cells } from "../public/assets/promo-time.js";

const UNTIL = "2026-12-18T23:59:59+02:00";
const at = (s) => Date.parse(s);

test("what is left until the moment, in days, hours, minutes and seconds", () => {
  assert.deepEqual(timeLeft(UNTIL, at("2026-12-11T13:26:00+02:00")), { days: 7, hours: 10, minutes: 33, seconds: 59 });
  assert.deepEqual(timeLeft(UNTIL, at("2026-12-18T00:00:00+02:00")), { days: 0, hours: 23, minutes: 59, seconds: 59 });
  assert.deepEqual(timeLeft(UNTIL, at("2026-12-18T23:59:58+02:00")), { days: 0, hours: 0, minutes: 0, seconds: 1 });
});

test("the same moment for a visitor in another time zone", () => {
  assert.deepEqual(timeLeft(UNTIL, at("2026-12-18T21:59:58Z")), { days: 0, hours: 0, minutes: 0, seconds: 1 });
});

test("nothing is left at the moment itself and after it", () => {
  assert.equal(timeLeft(UNTIL, at("2026-12-18T23:59:59+02:00")), null);
  assert.equal(timeLeft(UNTIL, at("2026-12-19T00:00:00+02:00")), null);
  assert.equal(timeLeft(UNTIL, at("2027-01-05T10:00:00+02:00")), null);
});

test("a date that cannot be read counts as passed, so no broken countdown shows", () => {
  assert.equal(timeLeft("18.12", at("2026-12-11T13:26:00+02:00")), null);
  assert.equal(timeLeft("", at("2026-12-11T13:26:00+02:00")), null);
  assert.equal(timeLeft(undefined, at("2026-12-11T13:26:00+02:00")), null);
});

test("the cells always have two digits, so the bar does not jump as they tick", () => {
  assert.deepEqual(cells({ days: 7, hours: 10, minutes: 3, seconds: 9 }), [["07", "дни"], ["10", "часа"], ["03", "мин"], ["09", "сек"]]);
  assert.deepEqual(cells({ days: 12, hours: 0, minutes: 0, seconds: 0 }), [["12", "дни"], ["00", "часа"], ["00", "мин"], ["00", "сек"]]);
});

test("one day and one hour are said in the singular", () => {
  assert.deepEqual(cells({ days: 1, hours: 1, minutes: 1, seconds: 1 }), [["01", "ден"], ["01", "час"], ["01", "мин"], ["01", "сек"]]);
  assert.deepEqual(cells({ days: 0, hours: 2, minutes: 0, seconds: 0 })[0], ["00", "дни"]);
});
