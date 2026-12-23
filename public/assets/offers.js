// The offers of a deck page (literature, language, math), as the option list of a product in a Shopify
// store: one deck of the page, two decks (the second one picked with a chip) or the three kinds (with the
// number of sets) – each row with the picture of its boxes –, a tick that adds the book-game „Литературни досиета“, and the order button with the sum,
// which goes straight to the order of exactly that (offer-rule.js: the package, the sum, the address).
// A page has the list twice – in the first screen and in the order block – and both, with the bar at the
// bottom, show one pick: a change in one is a change in all.
// With data-offers-fold the list is closed at first and opens when the page's button [data-of-open] is
// pressed (the first screen stays clean: price and one button).
// On a page: <div class="of" data-offers data-media="/karti-nvo/media/"> with a plain order link inside for
// a browser without scripts; data-offers-first: its button is the page's first one (the bar at the bottom
// shows once it has gone up). Hooks anywhere on the page: [data-of-names] and [data-of-total] (text),
// [data-of-go] (href). Another part of the page sets the pick with an "eb-bundle" event (lp.js: „Избери 2
// тестета“, „Вземи трите“), as for „Избери тестетата“ (bundle.js).
// Inside a ConvertBuilder block the settings in window.EB_LANDING (prices, store.checkout, store.kasa,
// store.delivery, store.freeFrom) win, as everywhere else.
import { ROOT } from "/assets/eb-root.js";
import {
  DECKS, DECK_KEYS, LADDER, PRICES, CHECKOUT, KASA, DELIVERY_FROM, FREE_SHIP_FROM, EXTRAS, TRIO_GIFT, ORDER_GIFT, CONTACT,
} from "/assets/store-config.js";
import { MAX_SETS } from "/assets/sets.js";
import { PAIRS, cleanPick, keyOf, sumOf, linkOf, pickFromSet } from "/assets/offer-rule.js";

const scope = ROOT || document;
const L = window.EB_LANDING || {};
const set = L.store || {};
const own = L.prices || {};
const where = { checkout: { ...CHECKOUT, ...(set.checkout || {}) }, kasa: set.kasa || KASA };
const delivery = set.delivery > 0 ? Math.round(set.delivery * 100) : DELIVERY_FROM;
const freeFrom = set.freeFrom > 0 ? Math.round(set.freeFrom * 100) : FREE_SHIP_FROM || 0;
const DECK = ((ROOT || document.body).dataset.deck || "lit").replace(/^hub$/, "lit");
const BOOK = EXTRAS.dos;

// the small picture of a deck's box (the same files as in „Избери тестетата“)
const mini = (media, k) => media + DECKS[k].img.replace(".webp", "-mini.webp");
const eur = (c) => `${(c / 100).toFixed(2).replace(".", ",")} €`;
// the number of decks in a package key of the list: "lit-1" 1, "duo" and "lit-mat" 2, "trio" 3
const decksIn = (k) => (k === "trio" ? 3 : /-1$/.test(k) ? 1 : 2);
const priceOf = (k) => (own[k] > 0 ? Math.round(own[k] * 100) : PRICES[k] ?? LADDER[decksIn(k)] ?? 0);
const one = priceOf(`${DECK}-1`);
const cards = (k) => parseInt(DECKS[k].sub, 10) || 0;
const low = (s) => s.charAt(0).toLowerCase() + s.slice(1);
const off = (n) => Math.round((1 - LADDER[n] / (n * one)) * 100);
const giftNow = () => Boolean(TRIO_GIFT && Date.now() <= Date.parse(TRIO_GIFT.until));
const orderGift = Array.isArray(ORDER_GIFT) && ORDER_GIFT.length > 0;

const ICON = {
  check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
  plus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>',
  minus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" aria-hidden="true"><path d="M5 12h14"/></svg>',
  truck: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6.5h11v9H3z"/><path d="M14 9.5h3.6l3.4 3.4v2.6h-7"/><circle cx="7" cy="17.5" r="1.8"/><circle cx="17.5" cy="17.5" r="1.8"/></svg>',
  gift: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3.5" y="8.5" width="17" height="4" rx="1"/><path d="M5 12.5V20h14v-7.5M12 8.5V20M12 8.5S10.6 4 8 4.6C6.2 5 6.6 8.5 12 8.5zM12 8.5s1.4-4.5 4-3.9c1.8.4 1.4 3.9-4 3.9z"/></svg>',
  arrow: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>',
};

// the one pick of the page
let pick = cleanPick(DECK, { n: 1 });
const boxes = [];

// the names of a pick, as the sum and the bar say them
function namesOf(p) {
  const book = p.book ? " + книжката" : "";
  if (p.n === 1) return DECKS[DECK].title + book;
  if (p.n === 2) return `${DECKS[DECK].short} + ${low(DECKS[p.second].short)}${book}`;
  return (p.sets > 1 ? `${p.sets} комплекта от трите тестета` : "Трите тестета") + book;
}

function build(box, i) {
  const media = box.dataset.media || "/karti-nvo/media/";
  const first = "offersFirst" in box.dataset;
  const others = PAIRS[DECK];
  const all = DECK_KEYS.map((k) => (k === DECK_KEYS[0] ? DECKS[k].short : low(DECKS[k].short))).join(" + ");
  const total = DECK_KEYS.reduce((s, k) => s + cards(k), 0);
  const radio = (n) => `<input type="radio" name="of-${i}" value="${n}"><span class="of-dot" aria-hidden="true"></span>`;
  // the picture of a row: the boxes of its decks, each a little over the edge of the one before
  const img = (k) => `<img src="${mini(media, k)}" alt="" height="200" loading="lazy" decoding="async">`;
  const pic = (keys) => `<span class="of-pic of-pic-${keys.length}" aria-hidden="true">${keys.map(img).join("")}</span>`;
  box.innerHTML = `
    <p class="of-h">Избери оферта</p>
    <div class="of-rows" role="radiogroup" aria-label="Оферти">
      <div class="of-row" data-n="1">
        <label class="of-main">${radio(1)}${pic([DECK])}
          <span class="of-t"><b>1 тесте · ${DECKS[DECK].short}</b><small>${cards(DECK)} карти в кутия · колкото 1 частен урок</small></span>
          <span class="of-p"><b>${eur(one)}</b></span>
        </label>
      </div>
      <div class="of-row" data-n="2">
        <label class="of-main">${radio(2)}${pic([DECK, others[0]])}
          <span class="of-t"><b>2 тестета <i class="of-off">−${off(2)}%</i></b><small class="of-two"></small></span>
          <span class="of-p"><b>${eur(LADDER[2])}</b><s>${eur(2 * one)}</s></span>
        </label>
        <div class="of-more of-pair" role="group" aria-label="Второто тесте"><span>Второто тесте:</span>${others.map((k) => `<button class="of-chip" type="button" data-second="${k}" aria-pressed="false">${img(k)}${DECKS[k].short}</button>`).join("")}</div>
      </div>
      <div class="of-row of-best" data-n="3">
        <span class="of-flag">Най-изгодно</span>
        <label class="of-main">${radio(3)}${pic([DECK, ...others])}
          <span class="of-t"><b>Трите тестета <i class="of-off">−${off(3)}%</i></b><small>${all} · ${total} карти</small>
            <span class="of-perks"><span>${ICON.truck}Безплатна доставка</span>${giftNow() ? `<span>${ICON.gift}Подарък: интерактивно приложение с 600 въпроса</span>` : ""}</span>
          </span>
          <span class="of-p"><b>${eur(LADDER[3])}</b><s>${eur(3 * one)}</s></span>
        </label>
        <div class="of-more of-sets">
          <p class="of-sets-t"><b>Брой комплекти</b><small>всеки комплект е ${eur(LADDER[3])}</small></p>
          <div class="of-qty" role="group" aria-label="Брой комплекти от трите тестета">
            <button type="button" data-s="-1" aria-label="Един комплект по-малко">${ICON.minus}</button>
            <output aria-label="Брой комплекти">1</output>
            <button type="button" data-s="1" aria-label="Още един комплект">${ICON.plus}</button>
          </div>
          <p class="of-sets-max" hidden>В една поръчка влизат до ${MAX_SETS} комплекта. За повече се обади на <a href="tel:${CONTACT.tel}">${CONTACT.phone}</a>.</p>
        </div>
      </div>
    </div>
    <label class="of-book">
      <input type="checkbox"><span class="of-tick" aria-hidden="true">${ICON.check}</span>
      <img src="${media}${BOOK.img.replace(".webp", "-mini.webp")}" alt="" width="160" height="227" loading="lazy" decoding="async">
      <span class="of-t"><b>Добави книжката „Литературни досиета“</b><small>Черно-бял формат · книга-игра по творбите за НВО</small></span>
      <span class="of-p">${BOOK.was > BOOK.price ? `<s>${eur(BOOK.was)}</s>` : ""}<b>+ ${eur(BOOK.price)}</b></span>
    </label>
    <p class="of-gift" hidden></p>
    <a class="ln-btn of-go" href="#"${first ? " data-first" : ""}>
      <span class="ln-btn-t"><span class="of-go-l"></span><small>плащаш при получаване</small></span>${ICON.arrow}
    </a>
    <p class="of-ship"></p>`;
  boxes.push(box);
}

function render() {
  const p = pick;
  const key = keyOf(DECK, p);
  const sum = sumOf(DECK, p, priceOf, BOOK.price);
  const link = linkOf(DECK, p, where);
  const free = freeFrom && sum >= freeFrom;
  const math = DECK === "mat" || p.n === 3 || (p.n === 2 && p.second === "mat");
  const gifts = [orderGift && "пробен изпит по БЕЛ", math && "решенията на задачите по математика"].filter(Boolean);
  for (const box of boxes) {
    const $ = (s) => box.querySelector(s);
    for (const row of box.querySelectorAll(".of-row")) {
      const on = Number(row.dataset.n) === p.n;
      row.classList.toggle("on", on);
      row.querySelector("input").checked = on;
    }
    const two = $('.of-row[data-n="2"] .of-pic img:last-child');
    if (two.dataset.k !== p.second) { two.src = mini(box.dataset.media || "/karti-nvo/media/", p.second); two.dataset.k = p.second; }
    $(".of-two").textContent = p.n === 2
      ? `${DECKS[DECK].short} + ${low(DECKS[p.second].short)} · ${cards(DECK) + cards(p.second)} карти`
      : `${DECKS[DECK].short} + още едно по избор`;
    for (const chip of box.querySelectorAll("[data-second]")) chip.setAttribute("aria-pressed", String(chip.dataset.second === p.second));
    $(".of-qty output").textContent = p.sets;
    $('[data-s="-1"]').disabled = p.sets <= 1;
    $('[data-s="1"]').disabled = p.sets >= MAX_SETS;
    $(".of-sets-max").hidden = p.sets < MAX_SETS;
    $(".of-book input").checked = p.book;
    $(".of-book").classList.toggle("on", p.book);
    const gift = $(".of-gift");
    gift.hidden = !gifts.length;
    if (gifts.length) gift.innerHTML = `${ICON.gift}<span><b>${p.n === 3 && giftNow() ? "Още подаръци" : gifts.length > 1 ? "Подаръци" : "Подарък"}:</b> ${gifts.join(" и ")} (PDF)</span>`;
    $(".of-go-l").textContent = `Поръчай – ${eur(sum)}`;
    $(".of-go").href = link;
    $(".of-ship").innerHTML = `${ICON.truck}<span>${free ? "<b>Безплатна доставка</b>" : `Доставка от ${eur(delivery)}`} · преглед преди плащане</span>`;
    box.dataset.key = key;
  }
  for (const el of scope.querySelectorAll("[data-of-names]")) el.textContent = namesOf(p);
  for (const el of scope.querySelectorAll("[data-of-total]")) el.textContent = eur(sum);
  for (const el of scope.querySelectorAll("[data-of-go]")) el.href = link;
}

function change(patch) {
  pick = cleanPick(DECK, { ...pick, ...patch });
  render();
}

function listen(box) {
  box.addEventListener("change", (e) => {
    const t = e.target;
    if (t.type === "radio") change({ n: Number(t.value) });
    else if (t.type === "checkbox") change({ book: t.checked });
  });
  box.addEventListener("click", (e) => {
    const chip = e.target.closest("[data-second]");
    if (chip) return change({ n: 2, second: chip.dataset.second });
    const step = e.target.closest("[data-s]");
    if (step) change({ n: 3, sets: pick.sets + Number(step.dataset.s) });
  });
}

const found = [...scope.querySelectorAll("[data-offers]")];
if (found.length && DECKS[DECK]) {
  found.forEach((box, i) => { build(box, i); listen(box); });
  render();
  // A folded list (data-offers-fold) stays closed until the page's own button is pressed ([data-of-open],
  // inside a [data-of-closed] wrapper that then goes): the first screen keeps only the price and that button,
  // so the offers do not distract a parent who has not asked for them yet. It opens where it stands.
  const folded = found.filter((box) => "offersFold" in box.dataset);
  for (const box of folded) box.hidden = true;
  const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
  for (const a of folded.length ? scope.querySelectorAll("[data-of-open]") : []) {
    a.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopImmediatePropagation();
      const box = folded[0];
      box.hidden = false;
      const closed = a.closest("[data-of-closed]");
      if (closed) closed.hidden = true;
      const r = box.getBoundingClientRect();
      if (r.top < 80 || r.bottom > innerHeight) box.scrollIntoView({ behavior: calm ? "auto" : "smooth", block: r.height > innerHeight - 100 ? "start" : "center" });
      box.querySelector("input:checked")?.focus({ preventScroll: true });
    });
  }
  // „Избери 2 тестета“ and „Вземи трите“ in the offers block (lp.js) pick the row; the tick stays as it is
  document.addEventListener("eb-bundle", (e) => {
    const d = e.detail || {};
    if (d.set) change(pickFromSet(DECK, d.set, d.sets));
  });
}
