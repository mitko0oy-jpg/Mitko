// The home page of edubel.bg (public/magazin/nachalo-nova, see lp-home.css): everything of a deck page (lp.js:
// the film, the picker, the dust, things coming in, the bar at the bottom) plus the journey:
// - the line on top and the dots on the side: how far down the seven stops the parent is;
// - "Какво се случва у вас?": the parent ticks what happens at home and the picker gets those decks;
// - the three piles: cards move from "Не знам" to "Знам" while the part is on the screen;
// - the real cards turn over on a tap; "Добави в комплекта" puts a deck in the picker;
// - the bar at the bottom and the last button follow what is picked.
import "/assets/lp.js";
import { ROOT } from "/assets/eb-root.js";
import { DECKS, DECK_KEYS } from "/assets/store-config.js";

const scope = ROOT || document;
const $ = (s, r = scope) => r.querySelector(s);
const $$ = (s, r = scope) => [...r.querySelectorAll(s)];
const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
const eur = (c) => `${(c / 100).toFixed(2).replace(".", ",")} €`;
const pick = (set) => document.dispatchEvent(new CustomEvent("eb-bundle", { detail: { set } }));

/* ---------- the journey ---------- */
const stops = $$("[data-stop]");
const route = $("[data-route]");
const dots = $("[data-dots]");
if (stops.length && route) {
  if (dots) dots.innerHTML = stops.map((s) => `<a href="#${s.id}" aria-label="${s.dataset.stopName}"><span>${s.dataset.stopName}</span></a>`).join("");
  const links = dots ? $$("a", dots) : [];
  let queued = false;
  const upd = () => {
    queued = false;
    const first = stops[0].getBoundingClientRect(), last = stops[stops.length - 1].getBoundingClientRect();
    const span = last.bottom - first.top;
    const p = Math.max(0, Math.min(1, (innerHeight * 0.35 - first.top) / span));
    route.style.setProperty("--p", p.toFixed(4));
    const on = first.top < innerHeight * 0.6 && last.bottom > innerHeight * 0.2;
    route.classList.toggle("on", on);
    if (dots) dots.classList.toggle("on", on);
    let now = -1;
    stops.forEach((s, i) => { if (s.getBoundingClientRect().top < innerHeight * 0.45) now = i; });
    links.forEach((a, i) => { a.classList.toggle("past", i < now); a.classList.toggle("now", i === now); });
  };
  addEventListener("scroll", () => { if (!queued) (queued = true), requestAnimationFrame(upd); }, { passive: true });
  addEventListener("resize", upd);
  upd();
}

/* ---------- "Какво се случва у вас?" ---------- */
const quiz = $("[data-quiz]");
if (quiz) {
  const out = $(".hm-quiz-a", quiz);
  const NAME = { lit: "литературата", ezik: "българския език", mat: "математиката" };
  quiz.addEventListener("click", (e) => {
    const b = e.target.closest("[data-q]");
    if (!b) return;
    b.setAttribute("aria-pressed", String(b.getAttribute("aria-pressed") !== "true"));
    const on = $$("[data-q][aria-pressed='true']", quiz).map((x) => x.dataset.q);
    const keys = on.includes("all") ? DECK_KEYS : DECK_KEYS.filter((k) => on.includes(k));
    if (!keys.length) { out.hidden = true; return; }
    pick(Object.fromEntries(DECK_KEYS.map((k) => [k, keys.includes(k) ? 1 : 0])));
    const names = keys.map((k) => NAME[k]);
    out.innerHTML = keys.length === 3
      ? "Тогава ще помогнат <b>и трите тестета</b> – когато целият материал е преговорен, напрежението спада. Трите са 49,80&nbsp;€ с безплатна доставка. Сложихме ги в комплекта ти."
      : keys.length === 2
        ? `Тогава за вас са <b>${names[0]} и ${names[1]}</b> – двете тестета за 39,90&nbsp;€. Сложихме ги в комплекта ти – продължи и ще ги видиш по пътя.`
        : `Тогава започни с <b>картите по ${names[0]}</b> – 24,90&nbsp;€. Сложихме ги в комплекта ти – продължи и ще ги видиш по пътя.`;
    out.hidden = false;
  });
}

/* ---------- the three piles ---------- */
const piles = $("[data-piles]");
if (piles) {
  const slots = $$(".hm-pile", piles);
  const KINDS = ["l", "e", "m", "e", "l", "m", "m", "l", "e"];
  const START = [0, 0, 0, 0, 0, 0, 1, 1, 1];
  const cards = KINDS.map((k) => { const el = document.createElement("i"); el.className = `hm-mini ${k}`; piles.append(el); return el; });
  let at = [...START];
  const place = () => {
    const box = piles.getBoundingClientRect();
    const n = [0, 0, 0];
    cards.forEach((el, i) => {
      const s = slots[at[i]].getBoundingClientRect();
      const x = s.left - box.left + s.width / 2 - 26 + ((i % 3) - 1) * 3;
      const y = s.top - box.top + 22 - n[at[i]] * 9;
      n[at[i]]++;
      el.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) rotate(${((i * 37) % 9) - 4}deg)`;
      el.style.zIndex = String(n[at[i]]);
    });
    for (let p = 0; p < 3; p++) { const c = $(`[data-pn="${p}"]`, piles); if (c) c.textContent = String(n[p]); }
  };
  place();
  addEventListener("resize", place);
  if (reduce) { at = [0, 0, 1, 1, 1, 2, 2, 2, 2]; place(); }
  else if ("IntersectionObserver" in window) {
    let timer = 0;
    const step = () => {
      // one card a step: from "Почти" to "Знам" first, else from "Не знам" to "Почти"; all known – start again
      const i1 = at.indexOf(1), i0 = at.indexOf(0);
      if (i1 >= 0 && (i0 < 0 || Math.random() < 0.6)) at[i1] = 2;
      else if (i0 >= 0) at[i0] = 1;
      else { at = [...START]; place(); timer = setTimeout(step, 1600); return; }
      place();
      timer = setTimeout(step, at.every((p) => p === 2) ? 2600 : 900);
    };
    new IntersectionObserver((es) => {
      for (const e of es) { clearTimeout(timer); if (e.isIntersecting) timer = setTimeout(step, 700); }
    }, { threshold: 0.4 }).observe(piles);
  }
}

/* ---------- the menu on a phone closes after a tap on a link or outside it ---------- */
const menu = $(".hm-menu");
if (menu) document.addEventListener("click", (e) => {
  if (!menu.open) return;
  if (!menu.contains(e.target) || e.target.closest(".hm-menu nav a")) menu.open = false;
});

/* ---------- the real cards turn over ---------- */
for (const b of $$("[data-flip]")) b.addEventListener("click", () => b.setAttribute("aria-pressed", String(b.getAttribute("aria-pressed") !== "true")));

/* ---------- "Добави в комплекта", the bar at the bottom and the last button follow the picker ---------- */
for (const b of $$("[data-add-deck]")) b.addEventListener("click", () => {
  const k = b.dataset.addDeck;
  document.dispatchEvent(new CustomEvent("eb-bundle", { detail: b.getAttribute("aria-pressed") === "true" ? { remove: k } : { add: k } }));
});
const follow = (box, count, price, sets = 1) => {
  const href = box.querySelector(".bx-go")?.getAttribute("href");
  const n = DECK_KEYS.reduce((s, k) => s + (count[k] || 0), 0);
  // two or more sets of the three kinds are named as sets, not deck by deck
  const names = sets > 1 ? `${sets} комплекта от трите` : DECK_KEYS.filter((k) => count[k]).map((k) => (count[k] > 1 ? `${count[k]} × ${DECKS[k].short}` : DECKS[k].short)).join(" + ");
  for (const b of $$("[data-add-deck]")) {
    const on = (count[b.dataset.addDeck] || 0) > 0;
    b.setAttribute("aria-pressed", String(on));
    $("span", b).textContent = on ? "В комплекта" : "Добави в комплекта";
  }
  const barName = $("[data-bar-name]"), barPrice = $("[data-bar-price]"), barGo = $("[data-bar-go]");
  // the box in the bar: the first deck that is picked
  const barImg = $("[data-bar] img"), firstKey = DECK_KEYS.find((k) => count[k]);
  if (barImg && firstKey) { const src = barImg.getAttribute("src").replace(/kutiya-[a-z]+-mini\.webp/, DECKS[firstKey].img.replace(".webp", "-mini.webp")); if (src !== barImg.getAttribute("src")) barImg.setAttribute("src", src); }
  // in the bar the name must fit a phone: "2 комплекта", not "2 комплекта от трите"
  // (and more than three decks in any other mix – "4 тестета", 20.12.2026)
  if (barName) barName.textContent = n ? (sets > 1 ? `${sets} комплекта` : n === 3 && count.lit && count.ezik && count.mat ? "Трите тестета" : n > 3 ? `${n} тестета` : names) : "Избери тестетата";
  if (barPrice) barPrice.textContent = n ? eur(price) : "";
  if (barGo) barGo.setAttribute("href", n && href ? href : "#poruchka");
  const fin = $("[data-final]"), finL = $("[data-final-l]"), finN = $("[data-final-names]");
  if (fin) fin.setAttribute("href", n && href ? href : "#poruchka");
  if (finL) finL.textContent = n ? `Поръчай – ${eur(price)}` : "Избери тестетата";
  if (finN && n) finN.firstChild.textContent = `${names} · `;
};
// the sum with the ticked extras (the book-game), as the picker's own button shows it
document.addEventListener("eb-bundle-change", (e) => follow(e.target, e.detail.count, e.detail.total ?? e.detail.price, e.detail.sets));
// the pickers were built before this ran: take what they show now
const firstBox = $(".bx[data-key]");
if (firstBox) {
  const count = Object.fromEntries(DECK_KEYS.map((k) => [k, Number($(`.bx-deck[data-k="${k}"] output`, firstBox)?.textContent || 0)]));
  const price = Number(($(".bx-price b", firstBox)?.textContent || "0").replace(/[^\d,]/g, "").replace(",", ".")) * 100;
  follow(firstBox, count, Math.round(price));
}
