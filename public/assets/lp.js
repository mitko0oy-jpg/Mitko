// Light landing page for one deck (edubel.bg): the order block picks a package and goes straight to its
// checkout in ConvertBuilder (no cart), the sum shows the delivery, and a bar at the bottom of the phone
// leads to the order block. Prices, checkouts and delivery come from store-config.js; inside a
// ConvertBuilder block window.EB_LANDING.store can override the checkouts and the delivery.
import { ROOT } from "/assets/eb-root.js";
import "/assets/real-size.js";
import { CHECKOUT, LADDER, PRICES, DELIVERY_FROM, FREE_SHIP_FROM } from "/assets/store-config.js";

const scope = ROOT || document;
const $ = (s) => scope.querySelector(s);
const $$ = (s) => [...scope.querySelectorAll(s)];
const set = (window.EB_LANDING && window.EB_LANDING.store) || {};
const own = (window.EB_LANDING && window.EB_LANDING.prices) || {};
const checkout = { ...CHECKOUT, ...(set.checkout || {}) };
const delivery = set.delivery > 0 ? Math.round(set.delivery * 100) : DELIVERY_FROM;
const freeFrom = set.freeFrom > 0 ? Math.round(set.freeFrom * 100) : FREE_SHIP_FROM || 0;

// euro cents of each package the page offers (the block's own price settings win)
const price = (key) => (own[key] > 0 ? Math.round(own[key] * 100) : PRICES[key] ?? (key === "trio" ? LADDER[3] : 0));
const eur = (c) => `${(c / 100).toFixed(2).replace(".", ",")} €`;

// the prices written in the page follow the settings
for (const el of $$("[data-p]")) {
  const c = price(el.dataset.p);
  if (c) el.textContent = eur(c);
}

// the order block
const form = $("[data-order]");
if (form) {
  const go = $("[data-go]");
  const show = () => {
    const input = form.querySelector('input[name="pkg"]:checked') || form.querySelector('input[name="pkg"]');
    if (!input) return;
    const key = input.value;
    const p = price(key);
    const ship = freeFrom && p >= freeFrom ? 0 : delivery;
    $("[data-s-name]").textContent = input.dataset.name || "";
    $("[data-s-price]").textContent = eur(p);
    $("[data-s-ship]").textContent = ship ? eur(ship) : "безплатна";
    $("[data-s-total]").textContent = eur(p + ship);
    if (go && checkout[key]) go.href = checkout[key];
    for (const b of $$("[data-bar-price]")) b.textContent = eur(p);
    for (const b of $$("[data-bar-name]")) b.textContent = input.dataset.name || "";
  };
  form.addEventListener("change", show);
  show();
}

// every "order" button on the page leads to the order block
const order = $("#poruchka");
for (const a of $$('a[href="#poruchka"]')) {
  a.addEventListener("click", (e) => {
    if (!order) return;
    e.preventDefault();
    order.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" });
  });
}

// the bar at the bottom of the phone: after the first button has gone up, not over the order block.
// (A scroll listener, not IntersectionObserver: a fast swipe can jump over the button without a change.)
const bar = $("[data-bar]");
const first = $("[data-first]");
if (bar && first) {
  let queued = false;
  const set = () => {
    queued = false;
    const past = first.getBoundingClientRect().bottom < 0;
    const o = order && order.getBoundingClientRect();
    const atOrder = o && o.top < innerHeight * 0.75 && o.bottom > 0;
    bar.classList.toggle("on", past && !atOrder);
  };
  addEventListener("scroll", () => { if (!queued) (queued = true), requestAnimationFrame(set); }, { passive: true });
  set();
}
