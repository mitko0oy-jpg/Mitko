// "Избери тестетата" – the parent makes up the package in the first screen, as in a bundle app of a Shopify
// store: the three decks as tiles (a tap adds or takes away one, + / − for two of the same for two children),
// the three price steps (1 – 24,90 €, 2 – 39,90 €, 3 – 49,80 €), a line with what the next deck brings,
// the sum with what is saved and the delivery, and the order button that goes straight to the checkout of
// that mix (its own one, or the cart checkout KASA?p=<package> for the others).
// With one deck of each kind picked a row asks how many such sets (1 to MAX_SETS, sets.js): every set costs
// the price of the three, and two or more go to the cart checkout as KASA?p=trio&n=<sets>.
// On a page: <div class="bx" data-bundle="lit" data-media="/karti-nvo/media/"> with a plain order link
// inside for a browser without scripts. data-bundle: the decks picked at the start ("lit", "lit,ezik,mat");
// data-bundle-btn: the class of the page's own order button (the deck pages: "ln-btn"); data-bundle-first:
// the button is the page's first one (the bar at the bottom shows once it has gone up).
// Inside a ConvertBuilder block the settings in window.EB_LANDING (prices, store.checkout, store.kasa,
// store.delivery, store.freeFrom) win, as everywhere else.
import { ROOT } from "/assets/eb-root.js";
import {
  DECKS, DECK_KEYS, LADDER, PRICES, CHECKOUT, KASA, DELIVERY_FROM, FREE_SHIP_FROM, MAX_DECKS, TRIO_GIFT, ORDER_GIFT, CONTACT, EXTRAS, comboKey,
} from "/assets/store-config.js";
import { MAX_SETS, setsQuery, kasaLink } from "/assets/sets.js";

const L = window.EB_LANDING || {};
const set = L.store || {};
const own = L.prices || {};
const checkout = { ...CHECKOUT, ...(set.checkout || {}) };
const kasa = set.kasa || KASA;
const delivery = set.delivery > 0 ? Math.round(set.delivery * 100) : DELIVERY_FROM;
const freeFrom = set.freeFrom > 0 ? Math.round(set.freeFrom * 100) : FREE_SHIP_FROM || 0;
const giftNow = () => Boolean(TRIO_GIFT && Date.now() <= Date.parse(TRIO_GIFT.until));
// what comes free with every order (ORDER_GIFT: the mock exam in Bulgarian, a PDF) and with the math deck
// (the store adds the PDF with the solutions of its problems by itself) – said before the button
const orderGift = Array.isArray(ORDER_GIFT) && ORDER_GIFT.length > 0;

const eur = (c) => `${(c / 100).toFixed(2).replace(".", ",")} €`;
const n = (c) => DECK_KEYS.reduce((s, k) => s + (c[k] || 0), 0);
const price = (key, count) => (own[key] > 0 ? Math.round(own[key] * 100) : PRICES[key] ?? LADDER[count] ?? 0);
const single = (k) => price(`${k}-1`, 1);
const regular = (c) => DECK_KEYS.reduce((s, k) => s + (c[k] || 0) * single(k), 0);
const cards = (k) => parseInt(DECKS[k].sub, 10) || 0;
const goOf = (key) => checkout[key] || `${kasa}?p=${encodeURIComponent(key)}`;
const off = (count) => Math.round((1 - LADDER[count] / (count * single("lit"))) * 100);

const ICON = {
  check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
  plus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>',
  minus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" aria-hidden="true"><path d="M5 12h14"/></svg>',
  truck: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6.5h11v9H3z"/><path d="M14 9.5h3.6l3.4 3.4v2.6h-7"/><circle cx="7" cy="17.5" r="1.8"/><circle cx="17.5" cy="17.5" r="1.8"/></svg>',
  gift: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3.5" y="8.5" width="17" height="4" rx="1"/><path d="M5 12.5V20h14v-7.5M12 8.5V20M12 8.5S10.6 4 8 4.6C6.2 5 6.6 8.5 12 8.5zM12 8.5s1.4-4.5 4-3.9c1.8.4 1.4 3.9-4 3.9z"/></svg>',
  arrow: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>',
  spark: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2.5l2.2 6.3 6.3 2.2-6.3 2.2L12 19.5l-2.2-6.3L3.5 11l6.3-2.2z"/></svg>',
};

function mount(box) {
  if (box.dataset.bxOn) return; // a page with two blocks: only one of them builds it
  box.dataset.bxOn = "1";
  const media = box.dataset.media || (ROOT || document).querySelector("main")?.dataset.media || "/karti-nvo/media/";
  const btnClass = box.dataset.bundleBtn || "bx-go-own";
  const c = Object.fromEntries(DECK_KEYS.map((k) => [k, 0]));
  for (const k of (box.dataset.bundle || "lit").split(/[\s,]+/)) if (k in c && n(c) < MAX_DECKS) c[k]++;
  // how many whole sets of the three kinds (more than one only with one deck of each picked)
  let sets = 1;
  // data-bundle-book: a tick under the decks adds the book-game „Литературни досиета“ (EXTRAS.dos); with it
  // the order goes to the cart checkout, which puts the book after the decks
  const BOOK = "bundleBook" in box.dataset ? EXTRAS.dos : null;
  let book = false;

  const tile = (k) => `
    <div class="bx-deck" data-k="${k}">
      <button class="bx-pick" type="button" aria-pressed="false">
        <span class="bx-chk">${ICON.check}</span>
        <span class="bx-img"><img src="${media}${DECKS[k].img.replace(".webp", "-mini.webp")}" alt="" width="64" height="100" loading="lazy" decoding="async"></span>
        <b>${DECKS[k].short}</b><small>${cards(k)} карти</small>
      </button>
      <div class="bx-qty">
        <button type="button" data-d="-1" aria-label="Едно тесте по-малко – ${DECKS[k].short}">${ICON.minus}</button>
        <output aria-label="Брой тестета – ${DECKS[k].short}">0</output>
        <button type="button" data-d="1" aria-label="Още едно тесте – ${DECKS[k].short}">${ICON.plus}</button>
      </div>
      <span class="bx-add" aria-hidden="true">${ICON.plus}Добави</span>
    </div>`;
  const tier = (i) => `<li data-n="${i}"><b>${i} ${i === 1 ? "тесте" : "тестета"}</b><span>${eur(LADDER[i])}</span>${i > 1 ? `<em>−${off(i)}%</em>` : "<em class='bx-none'></em>"}</li>`;
  box.innerHTML = `
    <div class="bx-head"><p class="bx-t">Избери тестетата</p><span class="bx-badge">${ICON.spark}до −${off(MAX_DECKS)}%</span></div>
    <div class="bx-decks" role="group" aria-label="Тестета">${DECK_KEYS.map(tile).join("")}</div>
    <ol class="bx-tiers" aria-label="Цени">${[1, 2, 3].map(tier).join("")}</ol>
    <p class="bx-tip" aria-live="polite"></p>
    <div class="bx-sets" hidden>
      <p class="bx-sets-t"><b>Брой комплекти</b><small>за второ дете или съученик</small></p>
      <div class="bx-qty" role="group" aria-label="Брой комплекти от трите тестета">
        <button type="button" data-s="-1" aria-label="Един комплект по-малко">${ICON.minus}</button>
        <output aria-label="Брой комплекти">1</output>
        <button type="button" data-s="1" aria-label="Още един комплект">${ICON.plus}</button>
      </div>
      <p class="bx-sets-max" hidden>В една поръчка влизат до ${MAX_SETS} комплекта. За повече се обади на <a href="tel:${CONTACT.tel}">${CONTACT.phone}</a>.</p>
    </div>
    ${BOOK ? `<label class="bx-book">
      <input type="checkbox"><span class="bx-book-tick" aria-hidden="true">${ICON.check}</span>
      <img src="${media}${BOOK.img.replace(".webp", "-mini.webp")}" alt="" width="160" height="227" loading="lazy" decoding="async">
      <span class="bx-book-t"><b>Добави книжката „Литературни досиета“</b><small>Черно-бял формат · книга-игра по творбите за НВО</small></span>
      <span class="bx-book-p">${BOOK.was > BOOK.price ? `<s>${eur(BOOK.was)}</s>` : ""}<b>+ ${eur(BOOK.price)}</b></span>
    </label>` : ""}
    <div class="bx-sum" aria-live="polite">
      <p class="bx-names"></p>
      <p class="bx-price"><b></b><s></s><span class="bx-save"></span></p>
    </div>
    <p class="bx-gift" hidden></p>
    <a class="${btnClass} bx-go" href="#"${"bundleFirst" in box.dataset ? " data-first" : ""}>
      <span class="bx-go-t"><span class="bx-go-l"></span><small>плащаш при получаване</small></span>${ICON.arrow}
    </a>
    <p class="bx-ship"></p>`;

  const $ = (s) => box.querySelector(s);
  const go = $(".bx-go");
  let note = "";

  const render = () => {
    const count = n(c);
    const key = comboKey(c);
    const trio = key === "trio";
    // sets only of the three kinds; any other pick is one package again
    if (!trio) sets = 1;
    const many = sets > 1;
    const p = key ? price(key, count) * sets : 0;
    const was = regular(c) * sets;
    // the book, when it is ticked: once, whatever the number of sets
    const add = BOOK && book && count ? BOOK.price : 0;
    const total = p + add;
    if (BOOK) { $(".bx-book input").checked = book; $(".bx-book").classList.toggle("on", book); }
    for (const el of box.querySelectorAll(".bx-deck")) {
      const q = c[el.dataset.k];
      el.classList.toggle("on", q > 0);
      el.querySelector(".bx-pick").setAttribute("aria-pressed", String(q > 0));
      el.querySelector("output").textContent = q * sets;
      el.querySelector('[data-d="1"]').disabled = count >= MAX_DECKS;
      // with two or more sets the number is set in the row below, not deck by deck
      el.querySelector('[data-d="-1"]').disabled = many;
    }
    const row = $(".bx-sets");
    row.hidden = !trio;
    row.querySelector("output").textContent = sets;
    row.querySelector('[data-s="-1"]').disabled = sets <= 1;
    row.querySelector('[data-s="1"]').disabled = sets >= MAX_SETS;
    $(".bx-sets-max").hidden = sets < MAX_SETS;
    for (const li of box.querySelectorAll(".bx-tiers li")) {
      const i = Number(li.dataset.n);
      li.classList.toggle("on", i === count);
      li.classList.toggle("past", i < count);
    }
    // what the next deck brings, or what the three bring
    const tip = $(".bx-tip");
    if (note) tip.innerHTML = note;
    else if (!count) tip.textContent = "Избери поне едно тесте.";
    else if (count === 1) tip.innerHTML = `Добави второ тесте само за <b>${eur(LADDER[2] - p)}</b> – двете са ${eur(LADDER[2])}.`;
    else if (count === 2) {
      // two different decks: the missing one by name, it makes the three with the gift
      const missing = DECK_KEYS.filter((k) => !c[k]);
      tip.innerHTML = missing.length === 1
        ? `Добави ${DECKS[missing[0]].short.toLowerCase()} само за <b>${eur(LADDER[3] - p)}</b> – безплатна доставка${giftNow() ? " и подарък" : ""}.`
        : `Третото тесте е само <b>${eur(LADDER[3] - p)}</b> – и доставката е безплатна.`;
    } else tip.innerHTML = `${ICON.check}<span><b>Най-изгодно.</b> Безплатна доставка${trio && giftNow() ? " и подарък: 100 въпроса и задачи (интерактивен PDF)" : ""}.</span>`;
    tip.classList.toggle("best", count === MAX_DECKS && !note);
    tip.classList.toggle("warn", Boolean(note));
    // the sum
    const names = DECK_KEYS.filter((k) => c[k]).map((k) => (c[k] > 1 ? `${c[k]} × ${DECKS[k].short}` : DECKS[k].short));
    $(".bx-names").textContent = count ? `${many ? `${sets} комплекта: ` : ""}${names.join(" + ")} · ${DECK_KEYS.reduce((s, k) => s + c[k] * cards(k), 0) * sets} карти${add ? " + книжката" : ""}` : "";
    $(".bx-price b").textContent = count ? eur(total) : "";
    $(".bx-price s").textContent = was > p ? eur(was + add) : "";
    $(".bx-save").textContent = was > p ? `Спестяваш ${eur(was - p)}` : "";
    $(".bx-save").hidden = !(was > p);
    const free = count && freeFrom && total >= freeFrom;
    $(".bx-ship").innerHTML = count ? `${ICON.truck}<span>${free ? "<b>Безплатна доставка</b>" : `Доставка от ${eur(delivery)}`} · преглед преди плащане</span>` : "";
    // the gifts
    const gift = $(".bx-gift");
    const gifts = [orderGift && "пробен изпит по БЕЛ", c.mat > 0 && "решенията на задачите по математика"].filter(Boolean);
    gift.hidden = !count || !gifts.length;
    if (!gift.hidden) gift.innerHTML = `${ICON.gift}<span><b>${trio && giftNow() ? "Още подаръци" : gifts.length > 1 ? "Подаръци" : "Подарък"}:</b> ${gifts.join(" и ")} (PDF)</span>`;
    // the button
    $(".bx-go-l").textContent = count ? `Поръчай – ${eur(total)}` : "Избери тесте";
    if (key) {
      go.href = add ? kasaLink(kasa, key, sets, ["dos"]) : many ? `${kasa}?${setsQuery(Object.fromEntries(DECK_KEYS.map((k) => [k, sets])))}` : goOf(key);
      go.removeAttribute("aria-disabled");
    }
    else { go.removeAttribute("href"); go.setAttribute("aria-disabled", "true"); }
    box.dataset.key = key || "";
    // "count" is one set's decks; "sets" says how many such sets, "price" is for all of them
    box.dispatchEvent(new CustomEvent("eb-bundle-change", { bubbles: true, detail: { key, count: { ...c }, price: p, sets, book: Boolean(add), total } }));
  };

  const full = () => {
    note = `Над ${MAX_DECKS} тестета стават като комплекти от трите вида: избери по едно от всяко и после броя комплекти. Или се обади на <a href="tel:${CONTACT.tel}">${CONTACT.phone}</a>.`;
    box.classList.remove("bx-shake"); void box.offsetWidth; box.classList.add("bx-shake");
  };
  // another part of the page sets the pick ("eb-bundle", detail {set: {lit, ezik, mat}} or {add: "lit"}),
  // e.g. the "what happens at home" question or the "add to the set" buttons of the home page
  document.addEventListener("eb-bundle", (e) => {
    const d = e.detail || {};
    if (d.from === box) return;
    note = "";
    if (d.set) for (const k of DECK_KEYS) c[k] = Math.max(0, Math.min(MAX_DECKS, d.set[k] || 0));
    sets = d.set ? Math.max(1, Math.min(MAX_SETS, Math.floor(d.sets) || 1)) : 1;
    if ("book" in d) book = Boolean(d.book);
    if (d.add && d.add in c && !c[d.add]) { if (n(c) >= MAX_DECKS) full(); else c[d.add] = 1; }
    if (d.remove && d.remove in c) c[d.remove] = 0;
    render();
  });
  const tell = () => document.dispatchEvent(new CustomEvent("eb-bundle", { detail: { set: { ...c }, sets, book, from: box } }));
  box.addEventListener("change", (e) => {
    if (!e.target.closest(".bx-book")) return;
    book = e.target.checked;
    render();
    tell();
  });
  box.addEventListener("click", (e) => {
    // one set more or less
    const s = e.target.closest("[data-s]");
    if (s) {
      note = "";
      sets = Math.max(1, Math.min(MAX_SETS, sets + Number(s.dataset.s)));
      render();
      tell();
      return;
    }
    const deck = e.target.closest(".bx-deck");
    if (!deck) return;
    const k = deck.dataset.k;
    const d = e.target.closest("[data-d]");
    note = "";
    if (d) {
      const step = Number(d.dataset.d);
      if (step > 0 && n(c) >= MAX_DECKS) full();
      else c[k] = Math.max(0, c[k] + step);
    } else if (e.target.closest(".bx-pick, .bx-add")) {
      if (c[k]) c[k] = 0;
      else if (n(c) >= MAX_DECKS) full();
      else c[k] = 1;
    }
    render();
    // the other pickers on the page show the same
    tell();
  });
  render();
}

for (const box of (ROOT || document).querySelectorAll("[data-bundle]")) mount(box);
