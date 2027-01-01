// "Избери тестетата" – the parent makes up the order, as in a bundle app of a Shopify store: the three decks
// as rows (the box, the name, and on the right "Добави" or − number + with buttons big enough for a thumb),
// the price steps (1 – 24,90 €, 2 – 39,90 €, 3 – 49,80 €, every deck past three + 14,90 €), a line with what
// the next deck brings or how the sum is made, the sum with what is saved and the delivery, and the order
// button that goes straight to the checkout of that mix (its own one, or the cart checkout for the others).
// Any mix of up to CART_MAX decks (20.12.2026): past three the price and the address are sets.js's – every
// whole set of the three kinds at the price of three, every other deck at EXTRA_DECK.price.
// On a page: <div class="bx" data-bundle="lit" data-media="/karti-nvo/media/"> with a plain order link
// inside for a browser without scripts. data-bundle: the decks picked at the start ("lit", "lit,ezik,mat");
// data-bundle-btn: the class of the page's own order button (the deck pages: "ln-btn"); data-bundle-first:
// the button is the page's first one (the bar at the bottom shows once it has gone up).
// Inside a ConvertBuilder block the settings in window.EB_LANDING (prices, store.checkout, store.kasa,
// store.delivery, store.freeFrom) win, as everywhere else.
import { ROOT } from "/assets/eb-root.js";
import {
  DECKS, DECK_KEYS, LADDER, PRICES, CHECKOUT, KASA, DELIVERY_FROM, FREE_SHIP_FROM, MAX_DECKS, CART_MAX, EXTRA_DECK, TRIO_GIFT, ORDER_GIFT, CONTACT, EXTRAS,
} from "/assets/store-config.js";
import { baseOf, setsOf, setsPrice, setsQuery, kasaLink } from "/assets/sets.js";
import { hideNextStep } from "/assets/next-step.js";

const L = window.EB_LANDING || {};
const set = L.store || {};
const own = L.prices || {};
const checkout = { ...CHECKOUT, ...(set.checkout || {}) };
const kasa = set.kasa || KASA;
const delivery = set.delivery > 0 ? Math.round(set.delivery * 100) : DELIVERY_FROM;
const freeFrom = set.freeFrom > 0 ? Math.round(set.freeFrom * 100) : FREE_SHIP_FROM || 0;
const giftNow = () => Boolean(TRIO_GIFT && Date.now() <= Date.parse(TRIO_GIFT.until));
// what comes free with every order (ORDER_GIFT) – said before the button, while there is something
const orderGift = Array.isArray(ORDER_GIFT) && ORDER_GIFT.length > 0;

const eur = (c) => `${(c / 100).toFixed(2).replace(".", ",")} €`;
// the same without the cents when there are none ("5 €")
const short = (c) => (c % 100 ? eur(c) : `${c / 100} €`);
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
  // data-bundle-book: under the decks – the two books that go with the cards (EXTRAS), as a pair of covers; with one
  // picked the order goes to the cart checkout, which puts it after the decks. A book without a product in the
  // store (store: 0) is not offered.
  const XS = "bundleBook" in box.dataset ? Object.keys(EXTRAS).filter((x) => EXTRAS[x].store) : [];
  const picked = new Set();
  const EXTRA = EXTRA_DECK.price;
  const three = () => price("trio", MAX_DECKS);

  const row = (k) => `
    <div class="bx-deck" data-k="${k}">
      <button class="bx-pick" type="button" aria-pressed="false">
        <span class="bx-img"><img src="${media}${DECKS[k].img.replace(".webp", "-mini.webp")}" alt="" width="64" height="100" loading="lazy" decoding="async"></span>
        <span class="bx-name"><b>${DECKS[k].short}</b><small>${cards(k)} карти</small></span>
      </button>
      <div class="bx-qty" role="group" aria-label="Брой – ${DECKS[k].short}">
        <button type="button" data-d="-1" aria-label="Едно тесте по-малко – ${DECKS[k].short}">${ICON.minus}</button>
        <output aria-label="Брой тестета – ${DECKS[k].short}">0</output>
        <button type="button" data-d="1" aria-label="Още едно тесте – ${DECKS[k].short}">${ICON.plus}</button>
      </div>
      <button class="bx-add" type="button" data-d="1" aria-label="Добави – ${DECKS[k].short}">${ICON.plus}Добави</button>
    </div>`;
  const book = (x) => {
    const e = EXTRAS[x];
    return `<label class="bx-book" data-x="${x}">
      <input type="checkbox" aria-label="Добави „${e.add}“ за ${eur(e.price)}">
      ${e.isNew ? '<span class="bx-book-new">Ново</span>' : ""}
      <img src="${media}${e.card || e.img}" alt="Корицата на „${e.add}“" width="${x === "dos" ? 253 : 281}" height="360" loading="lazy" decoding="async">
      <b class="bx-book-n">${e.add}</b>
      <small class="bx-book-pp">${e.pages}</small>
      <small class="bx-book-w">${e.why}</small>
      ${e.left ? `<small class="bx-book-l">${e.left}</small>` : ""}
      <span class="bx-book-p">${e.was > e.price ? `<s>${eur(e.was)}</s>` : ""}<b>${eur(e.price)}</b></span>
      <span class="bx-book-b" aria-hidden="true"><i class="no">${ICON.plus}Добави</i><i class="yes">${ICON.check}Добавена</i></span>
    </label>`;
  };
  const tier = (i) => `<li data-n="${i}"><b>${i} ${i === 1 ? "тесте" : "тестета"}</b><span>${eur(LADDER[i])}</span>${i > 1 ? `<em>−${off(i)}%</em>` : "<em class='bx-none'></em>"}</li>`;
  box.innerHTML = `
    <div class="bx-head"><p class="bx-t">Избери тестетата</p><span class="bx-badge">${ICON.spark}до −${off(MAX_DECKS)}%</span></div>
    <div class="bx-decks" role="group" aria-label="Тестета">${DECK_KEYS.map(row).join("")}</div>
    <ol class="bx-tiers" aria-label="Цени">${[1, 2, 3].map(tier).join("")}<li data-n="4"><b>4 и нагоре</b><span>+${eur(EXTRA)}</span><em>за всяко</em></li></ol>
    <p class="bx-tip" aria-live="polite"></p>
    ${XS.length ? `<div class="bx-books" role="group" aria-label="Книжки към картите">
      <p class="bx-books-t">Добави книжка към картите</p>
      <p class="bx-books-s">Само с картите: ${XS.every((x) => EXTRAS[x].price === EXTRAS[XS[0]].price && EXTRAS[x].was === EXTRAS[XS[0]].was)
        ? `<b>${eur(EXTRAS[XS[0]].price)}</b> вместо ${eur(EXTRAS[XS[0]].was)}`
        : `<b>от ${eur(Math.min(...XS.map((x) => EXTRAS[x].price)))}</b>, по-евтино, отколкото поотделно`}</p>
      <div class="bx-pair">${XS.map(book).join("")}</div>
      <p class="bx-books-free" aria-live="polite" hidden></p>
    </div>` : ""}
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
    // the package the order starts from: the mix itself up to three decks, past three sets.js's
    const key = baseOf(c);
    const trio = key === "trio";
    const big = count > MAX_DECKS;
    // whole sets of the three kinds, and the decks counted one by one past them (or past the first three)
    const whole = trio ? setsOf(c) : 0;
    const rest = big ? count - DECK_KEYS.length * Math.max(1, whole) : 0;
    const p = !key ? 0 : big ? setsPrice(c, three(), EXTRA) : price(key, count);
    const was = regular(c);
    // the books that are picked: each once
    const xs = count ? XS.filter((x) => picked.has(x)) : [];
    const add = xs.reduce((sum, x) => sum + EXTRAS[x].price, 0);
    const addWas = xs.reduce((sum, x) => sum + Math.max(EXTRAS[x].was || 0, EXTRAS[x].price), 0);
    const total = p + add;
    for (const el of box.querySelectorAll(".bx-book")) {
      const on = picked.has(el.dataset.x);
      el.querySelector("input").checked = on;
      el.classList.toggle("on", on);
    }
    // the delivery: with a book the order may reach the total from which it is free (two decks and one book) –
    // say what the book really adds to what is paid: the new sum against the decks with the delivery
    const freeLine = $(".bx-books-free");
    if (freeLine) {
      const near = count && freeFrom && p < freeFrom;
      // the cheapest book with which the order reaches the free delivery (not every book does)
      const way = near && !add ? XS.filter((x) => p + EXTRAS[x].price >= freeFrom).sort((a, b) => EXTRAS[a].price - EXTRAS[b].price)[0] : null;
      const any = way && XS.every((x) => p + EXTRAS[x].price >= freeFrom);
      const more = (sum) => short(sum - p - delivery);
      const got = near && add && total >= freeFrom;
      const hint = Boolean(way);
      freeLine.hidden = !(got || hint);
      freeLine.innerHTML = got
        ? `${ICON.truck}<span><b>Доставката вече е безплатна!</b> С ${xs.length > 1 ? "двете книжки" : "книжката"} плащаш само ${more(total)} повече, отколкото без ${xs.length > 1 ? "тях" : "нея"}.</span>`
        : hint ? `${ICON.truck}<span><b>Добави ${any ? "една книжка" : `„${EXTRAS[way].add}“`} и доставката е безплатна</b> – плащаш само ${more(p + EXTRAS[way].price)} повече.</span>` : "";
    }
    for (const el of box.querySelectorAll(".bx-deck")) {
      const q = c[el.dataset.k];
      el.classList.toggle("on", q > 0);
      el.querySelector(".bx-pick").setAttribute("aria-pressed", String(q > 0));
      el.querySelector("output").textContent = q;
    }
    for (const li of box.querySelectorAll(".bx-tiers li")) {
      const i = Number(li.dataset.n);
      li.classList.toggle("on", i > MAX_DECKS ? big : i === count);
      li.classList.toggle("past", i <= MAX_DECKS && i < count);
    }
    // what the next deck brings, what the three bring, or how the sum of more than three is made
    const tip = $(".bx-tip");
    if (note) tip.innerHTML = note;
    else if (!count) tip.textContent = "Избери поне едно тесте.";
    else if (count === 1) tip.innerHTML = `Добави второ тесте само за <b>${eur(LADDER[2] - p)}</b> – двете са ${eur(LADDER[2])}.`;
    else if (count === 2) {
      // two different decks: the missing one by name, it makes the three with the gift
      const missing = DECK_KEYS.filter((k) => !c[k]);
      tip.innerHTML = missing.length === 1
        ? `Добави ${DECKS[missing[0]].short.toLowerCase()} само за <b>${eur(LADDER[3] - p)}</b>${total < freeFrom ? ` – безплатна доставка${giftNow() ? " и подарък" : ""}` : ` – трите са ${eur(LADDER[3])}`}.`
        : `Третото тесте е само <b>${eur(LADDER[3] - p)}</b>${total < freeFrom ? " – и доставката е безплатна" : ` – трите са ${eur(LADDER[3])}`}.`;
    } else if (!big) tip.innerHTML = `${ICON.check}<span><b>Най-изгодно.</b> Безплатна доставка${trio && giftNow() ? " и подарък: интерактивно приложение с 600 въпроса и задачи" : ""}.</span>`;
    else if (whole > 1) tip.innerHTML = `<b>${whole} цели комплекта</b> от трите вида по ${eur(three())}${rest ? `, още ${rest} × ${eur(EXTRA)}` : ""}.`;
    else tip.innerHTML = `Първите три тестета са ${eur(three())}, всяко следващо – <b>${eur(EXTRA)}</b>.`;
    tip.classList.toggle("best", count === MAX_DECKS && !note);
    tip.classList.toggle("warn", Boolean(note));
    // the sum
    const names = DECK_KEYS.filter((k) => c[k]).map((k) => (c[k] > 1 ? `${c[k]} × ${DECKS[k].short}` : DECKS[k].short));
    $(".bx-names").textContent = count ? `${names.join(" + ")} · ${DECK_KEYS.reduce((s, k) => s + c[k] * cards(k), 0)} карти${xs.map((x) => ` + ${EXTRAS[x].short}`).join("")}` : "";
    $(".bx-price b").textContent = count ? eur(total) : "";
    // against buying each thing on its own: the decks one by one and the books from their own pages
    const save = was + addWas - total;
    $(".bx-price s").textContent = save > 0 ? eur(was + addWas) : "";
    $(".bx-save").textContent = save > 0 ? `Спестяваш ${eur(save)}` : "";
    $(".bx-save").hidden = !(save > 0);
    const free = count && freeFrom && total >= freeFrom;
    $(".bx-ship").innerHTML = count ? `${ICON.truck}<span>${free ? "<b>Безплатна доставка</b>" : `Доставка от ${eur(delivery)}`} · преглед преди плащане</span>` : "";
    // the gifts: with exactly the three kinds the line above already names the trio's gift
    const gift = $(".bx-gift");
    const gifts = [big && trio && giftNow() && "интерактивно приложение с 600 въпроса и задачи", orderGift && "пробен изпит по БЕЛ"].filter(Boolean);
    gift.hidden = !count || !gifts.length;
    if (!gift.hidden) gift.innerHTML = `${ICON.gift}<span><b>${!big && trio && giftNow() ? "Още подаръци" : gifts.length > 1 ? "Подаръци" : "Подарък"}:</b> ${gifts.length > 2 ? `${gifts.slice(0, -1).join(", ")} и ${gifts.at(-1)}` : gifts.join(" и ")}</span>`;
    // the button
    $(".bx-go-l").textContent = count ? `Поръчай – ${eur(total)}` : "Избери тесте";
    if (key) {
      go.href = big ? `${kasa}?${setsQuery(c)}${xs.length ? `&x=${xs.join(",")}` : ""}` : xs.length ? kasaLink(kasa, key, 1, xs) : goOf(key);
      go.removeAttribute("aria-disabled");
    }
    else { go.removeAttribute("href"); go.setAttribute("aria-disabled", "true"); }
    box.dataset.key = key || "";
    // For the rest of the page (the bar at the bottom): whole sets of the three kinds and nothing else are
    // said as before – "count" is one set's decks and "sets" how many; any other pick is "count" as it is.
    const even = whole > 1 && !rest ? whole : 1;
    box.dispatchEvent(new CustomEvent("eb-bundle-change", { bubbles: true, detail: { key, count: even > 1 ? Object.fromEntries(DECK_KEYS.map((k) => [k, 1])) : { ...c }, price: p, sets: even, extras: xs, total } }));
  };

  const full = () => {
    note = `В една поръчка влизат до ${CART_MAX} тестета. За повече се обади на <a href="tel:${CONTACT.tel}">${CONTACT.phone}</a>.`;
    box.classList.remove("bx-shake"); void box.offsetWidth; box.classList.add("bx-shake");
  };
  // another part of the page sets the pick ("eb-bundle", detail {set: {lit, ezik, mat}} or {add: "lit"}),
  // e.g. the "what happens at home" question or the "add to the set" buttons of the home page;
  // "sets" (from before 20.12.2026) says that many of the set
  document.addEventListener("eb-bundle", (e) => {
    const d = e.detail || {};
    if (d.from === box) return;
    note = "";
    if (d.set) {
      const times = Math.max(1, Math.floor(d.sets) || 1);
      let room = CART_MAX;
      for (const k of DECK_KEYS) { c[k] = Math.max(0, Math.min(room, Math.floor(Number(d.set[k]) || 0) * times)); room -= c[k]; }
    }
    if (Array.isArray(d.extras)) { picked.clear(); for (const x of d.extras) if (XS.includes(x)) picked.add(x); }
    if (d.add && d.add in c && !c[d.add]) { if (n(c) >= CART_MAX) full(); else c[d.add] = 1; }
    if (d.remove && d.remove in c) c[d.remove] = 0;
    render();
  });
  const tell = () => document.dispatchEvent(new CustomEvent("eb-bundle", { detail: { set: { ...c }, sets: 1, extras: [...picked], from: box } }));
  box.addEventListener("change", (e) => {
    const el = e.target.closest(".bx-book");
    if (!el) return;
    if (e.target.checked) picked.add(el.dataset.x); else picked.delete(el.dataset.x);
    render();
    tell();
  });
  box.addEventListener("click", (e) => {
    const deck = e.target.closest(".bx-deck");
    if (!deck) return;
    const k = deck.dataset.k;
    const d = e.target.closest("[data-d]");
    if (d) {
      const step = Number(d.dataset.d);
      note = "";
      if (step > 0 && n(c) >= CART_MAX) full();
      else c[k] = Math.max(0, c[k] + step);
    } else if (e.target.closest(".bx-pick")) {
      // the box and the name add the first deck; a deck already picked is taken away only with −
      if (c[k]) return;
      note = "";
      if (n(c) >= CART_MAX) full();
      else c[k] = 1;
    } else return;
    render();
    // the other pickers on the page show the same
    tell();
  });
  render();
}

const boxes = (ROOT || document).querySelectorAll("[data-bundle]");
if (boxes.length) hideNextStep();
for (const box of boxes) mount(box);
