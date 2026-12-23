// The dated offer on top of the card pages (promo-bar.css): every [data-promo-until] is gone at that
// moment and after it, and until then its [data-promo-timer] counts down, once a second.
// data-promo-until="gift": until the gift with the three decks ends (TRIO_GIFT, until.js).
// The date carries its time zone (…T23:59:59+02:00), so the offer ends at the same moment for everyone.
import { ROOT } from "/assets/eb-root.js";
import { timeLeft, cells } from "/assets/promo-time.js";
import { untilOf } from "/assets/until.js";

for (const bar of (ROOT || document).querySelectorAll("[data-promo-until]")) {
  const until = untilOf(bar.dataset.promoUntil);
  const timer = bar.querySelector("[data-promo-timer]");
  let id = 0;
  const tick = () => {
    const t = timeLeft(until, Date.now());
    if (!t) {
      clearInterval(id);
      bar.remove();
      return;
    }
    if (timer) timer.innerHTML = `<i>Остават</i>${cells(t).map(([n, w]) => `<span>${n}<small>${w}</small></span>`).join("")}`;
  };
  tick();
  if (bar.isConnected) id = setInterval(tick, 1000);
}
