// The countdown of a dated offer (the bar on top of the card pages). Run: node --test test/promo.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { timeLeft, cells, dayOf } from "../public/assets/promo-time.js";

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

// From 23.12.2026 the bar is the offer with the three decks: the gift „600 въпроса и задачи“ and free delivery (Митко:
// „подарък въпросите и безплатна доставка, офертата е валидна до края на седмицата“). Its moment is TRIO_GIFT.until.
import fs from "node:fs";
const DECKS = ["lit-nova", "ezik-nova", "mat-nova", "nachalo-nova"];
const read = (p) => fs.readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const barsOf = (html) => html.match(/<(a|div) class="pb[^>]*data-promo-until[\s\S]*?<div class="pb-timer"[^>]*><\/div>\s*<\/\1>/g) || [];

test("the last day of an offer is said by the clock in Bulgaria", () => {
  assert.equal(dayOf("2026-12-27T23:59:59+02:00"), "неделя, 27.12");
  assert.equal(dayOf("2027-01-03T22:30:00Z"), "понеделник, 04.01");
});

test("the bar says the offer, the gift and until when, and counts down to the end of the gift", async () => {
  const { TRIO_GIFT } = await import("../public/assets/store-config.js");
  const day = dayOf(TRIO_GIFT.until);
  for (const p of [...DECKS, "komplekt", "produkti"]) {
    const bars = barsOf(read(`public/magazin/${p}/index.html`));
    // the deck pages and the home page: a line on top and a card over the choice; the others only the card
    assert.equal(bars.length, DECKS.includes(p) ? 2 : 1, p);
    for (const bar of bars) {
      assert.match(bar, /data-promo-until="gift"/, p);
      assert.match(bar, /подарък интерактивно приложение<\/b> с 600 въпроса/, p);
      assert.match(bar, /безплатна доставка/, p);
      assert.ok(bar.includes(`<span data-gift-day>${day}</span>`), `${p}: the written day is not the day of TRIO_GIFT.until (${day})`);
    }
    assert.match(bars.at(-1), /Какво има в приложението.*PDF файл/, p);
  }
});

test("every other word about the gift goes away with it", async () => {
  const { TRIO_GIFT } = await import("../public/assets/store-config.js");
  for (const p of [...DECKS, "komplekt", "produkti"]) {
    let html = read(`public/magazin/${p}/index.html`);
    for (const bar of barsOf(html)) html = html.replace(bar, "");
    // each line with the 600 questions is inside an element with data-until="gift"
    for (const line of html.split("\n").filter((l) => /600 въпроса|подарък интерактивно/i.test(l))) assert.match(line, /data-until="gift"[^\n]*(600 въпроса|интерактивно)/, `${p}: ${line.trim().slice(0, 120)}`);
    assert.ok(!html.includes("data-gift-day") || html.includes(`<span data-gift-day>${dayOf(TRIO_GIFT.until)}</span>`), p);
  }
});

test("the built blocks carry the same bar", () => {
  for (const b of ["literatura", "balgarski-ezik", "matematika", "nachalo", "komplekt", "produkti"]) {
    const bars = barsOf(read(`landing/edubel-bg/${b}.html`));
    assert.ok(bars.length, `${b}: no offer bar in the built block`);
    for (const bar of bars) assert.match(bar, /подарък интерактивно приложение<\/b> с 600 въпроса/, b);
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
