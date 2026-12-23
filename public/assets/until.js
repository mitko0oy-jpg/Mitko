// What is shown only until a date. In the HTML: data-until="2026-12-25T23:59:59+02:00" or data-until="gift" – the
// moment the gift with the three decks ends (TRIO_GIFT.until in store-config.js, the one place where its date is set).
// After that moment the element is gone, or – with data-then="…" – says that instead.
// <span data-gift-day></span> says the last day of the gift: „неделя, 27.12“.
import { TRIO_GIFT } from "/assets/store-config.js";
import { dayOf } from "/assets/promo-time.js";

export const untilOf = (v) => (v === "gift" ? (TRIO_GIFT && TRIO_GIFT.until) || "" : v);
// a date that cannot be read (or no gift at all) counts as passed
export const passed = (v) => !(Date.now() <= Date.parse(untilOf(v)));

export function applyUntil(scope) {
  for (const el of scope.querySelectorAll("[data-until]")) {
    if (!passed(el.dataset.until)) continue;
    if ("then" in el.dataset) el.innerHTML = el.dataset.then;
    else el.remove();
  }
  for (const el of scope.querySelectorAll("[data-gift-day]")) if (TRIO_GIFT) el.textContent = dayOf(TRIO_GIFT.until);
}
