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

// 11.12.2026, Митко: „махни това“ – реда „Тестето беше 39,90 €, после 27,90 €“. Лентата казва офертата и колко остава.
import fs from "node:fs";
const PAGES = ["lit-nova", "ezik-nova", "mat-nova", "nachalo-nova", "komplekt"];
const barOf = (html) => (html.match(/<div class="pb[^>]*data-promo-until[\s\S]*?<div class="pb-timer"[^>]*><\/div>\s*<\/div>/) || [""])[0];

test("the bar says the offer and until when – not what the deck cost before", () => {
  for (const p of PAGES) {
    const bar = barOf(fs.readFileSync(new URL(`../public/magazin/${p}/index.html`, import.meta.url), "utf8"));
    assert.ok(bar, `${p}: no offer bar`);
    // until 20.12.2026 (Митко, 17.12: two days more than the first 18.12)
    // the home page has its own words for it (16.12, put by hand in the live block; in the source since 21.12)
    const home = p.includes("nachalo");
    assert.match(bar, home ? /Промоционалните оферти важат/ : /Допълнително намаление до 20\.12/, p);
    assert.match(bar, /data-promo-until="2026-12-20T23:59:59\+02:00"/, p);
    if (!home) assert.match(bar, /24,90/, p);
    assert.doesNotMatch(bar, /pb-was|Тестето беше|39,90|27,90/, p);
  }
  assert.doesNotMatch(fs.readFileSync(new URL("../public/assets/promo-bar.css", import.meta.url), "utf8"), /pb-was/);
});

test("the built blocks carry the same bar", () => {
  for (const b of ["literatura", "balgarski-ezik", "matematika", "nachalo", "komplekt"]) {
    const bar = barOf(fs.readFileSync(new URL(`../landing/edubel-bg/${b}.html`, import.meta.url), "utf8"));
    assert.ok(bar, `${b}: no offer bar in the built block`);
    assert.doesNotMatch(bar, /pb-was|Тестето беше|39,90|27,90/, b);
  }
});

// „Подарък с полза за Коледа“ is about the cards as a present, not a gift with them
const said = (b) => fs.readFileSync(new URL(`../landing/edubel-bg/${b}.html`, import.meta.url), "utf8")
  .replace(/<(style|script)[^>]*>[\s\S]*?<\/\1>/g, "").replace(/<!--[\s\S]*?-->/g, "").replace(/<b>Подарък с полза<\/b>/g, "");
const CARD_PAGES = ["literatura", "balgarski-ezik", "matematika", "nachalo", "komplekt", "produkti"];

test("the one gift is the 600 questions, with the three kinds (Митко, 22.12.2026)", async () => {
  const { TRIO_GIFT, ORDER_GIFT } = await import("../public/assets/store-config.js");
  assert.deepEqual(ORDER_GIFT, []);
  // its own product for 0 €: 67 is the paid one, 69 and 44 are the old gifts
  assert.equal(TRIO_GIFT.store.length, 1, "the 0 € product of the gift is not made in ConvertBuilder yet");
  assert.ok(![67, 69, 44].includes(TRIO_GIFT.store[0]));
  for (const b of CARD_PAGES) assert.match(said(b), /600 въпроса/, b);
});

test("no page of the cards promises an older gift", () => {
  for (const b of CARD_PAGES) assert.doesNotMatch(said(b), /100 въпроса|подаръци|пробен изпит –/i, b);
});
