// The new page of one deck (edubel.bg), see lp.css. The choice of a package (one deck, two, the three) goes
// straight to its checkout in ConvertBuilder: every [data-go] button follows it, the sum shows the delivery.
// Prices, checkouts and delivery come from store-config.js; inside a ConvertBuilder block the settings in
// window.EB_LANDING (prices, store.checkout, store.delivery, store.freeFrom) win.
// Effects, all small and off with "reduce motion": the cards fan out of the box, gold dust in the dark
// parts, the box turns a little after the mouse, things come in as they reach the screen, dates of delivery
// and of the plan, the bar at the bottom. The bigger ones from the ДЗИ page (the living cover, the unboxing,
// one card up close, the ring of cards) are in lp-fx.js.
import { ROOT } from "/assets/eb-root.js";
import "/assets/real-size.js";
import "/assets/lp-fx.js";
import { CHECKOUT, KASA, LADDER, PRICES, DELIVERY_FROM, FREE_SHIP_FROM } from "/assets/store-config.js";

const scope = ROOT || document;
(ROOT || document.documentElement).classList.add("js");
const $ = (s, r = scope) => r.querySelector(s);
const $$ = (s, r = scope) => [...r.querySelectorAll(s)];
const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
const L = window.EB_LANDING || {};
const set = L.store || {};
const own = L.prices || {};
const checkout = { ...CHECKOUT, ...(set.checkout || {}) };
const delivery = set.delivery > 0 ? Math.round(set.delivery * 100) : DELIVERY_FROM;
const freeFrom = set.freeFrom > 0 ? Math.round(set.freeFrom * 100) : FREE_SHIP_FROM || 0;
// The deck of the page (<body data-deck>, in a block on #ebl): lit, ezik or mat. Its one deck is "<deck>-1".
const DECK = ((ROOT || document.body).dataset.deck || "lit").replace(/^hub$/, "lit");
const ONE = `${DECK}-1`;
// A package with no checkout of its own goes to the cart checkout of the store (KASA?p=<package>).
const kasa = set.kasa || KASA;
const go = (k) => checkout[k] || `${kasa}?p=${encodeURIComponent(k)}`;

/* ---------- prices ---------- */
// the number of decks in a package key: "trio" and "lit2-mat" 3, "duo", "lit-mat", "mat-2" 2, "mat-1" 1
const decks = (k) => (k === "trio" ? 3 : /^\w+-\d$/.test(k) ? Number(k.slice(-1)) : /2-/.test(k) ? 3 : 2);
const price = (k) => (own[k] > 0 ? Math.round(own[k] * 100) : PRICES[k] ?? LADDER[decks(k)] ?? 0);
const one = price(ONE);
const was = { duo: 2 * one, trio: 3 * one };
const eur = (c) => `${(c / 100).toFixed(2).replace(".", ",")} €`;
for (const el of $$("[data-p]")) { const c = price(el.dataset.p); if (c) el.textContent = eur(c); }
for (const el of $$("[data-was]")) { const c = was[el.dataset.was]; if (c) el.textContent = eur(c); }
for (const el of $$("[data-save]")) { const k = el.dataset.save; if (was[k]) el.textContent = eur(was[k] - price(k)); }
for (const el of $$("[data-free]")) if (freeFrom) el.textContent = eur(freeFrom);
for (const el of $$("[data-trio]")) if (checkout.trio) el.href = checkout.trio;
// the discount of two and of three decks against buying them one by one: "−20%", "−33%"
for (const el of $$("[data-off]")) { const k = el.dataset.off; if (was[k] && price(k)) el.textContent = `−${Math.round((1 - price(k) / was[k]) * 100)}%`; }

/* ---------- the choice in the order block: only its own button follows it ----------
   Every other "order" button ([data-buy], on the literature page also [data-lit]) always goes to the order
   of the page's own deck. */
for (const a of $$("[data-buy], [data-lit]")) a.href = go(ONE);
const pick = $("[data-pick]");
const show = () => {
  const input = (pick && (pick.querySelector("input:checked") || pick.querySelector("input"))) || null;
  const key = input ? input.value : ONE;
  const p = price(key);
  const ship = freeFrom && p >= freeFrom ? 0 : delivery;
  const t = (s, v) => { for (const el of $$(s)) el.textContent = v; };
  t("[data-s-name]", (input && input.dataset.name) || "");
  t("[data-s-price]", eur(p));
  t("[data-s-ship]", ship ? eur(ship) : "безплатна");
  t("[data-s-total]", eur(p + ship));
  for (const a of $$("[data-go]")) a.href = go(key);
};
if (pick) pick.addEventListener("change", show);
show();
// the red "3 decks for the price of 2" link: down to the choice, with the three decks picked
for (const a of $$("[data-pick-trio]")) a.addEventListener("click", () => {
  const trio = pick && pick.querySelector('input[value="trio"]');
  if (trio && !trio.checked) { trio.checked = true; show(); }
});
// two decks: the parent picks the second one (the chips under the option); its key and name follow the pick
const two = pick && pick.querySelector("input[data-two]");
for (const chip of $$("[data-pair]")) chip.addEventListener("click", () => {
  if (!two) return;
  two.value = chip.dataset.pair;
  two.dataset.name = chip.dataset.pairName;
  two.checked = true;
  for (const c of $$("[data-pair]")) c.setAttribute("aria-pressed", String(c === chip));
  show();
});
// "Избери 2 тестета" in the offers: down to the choice, with two decks picked
for (const a of $$("[data-pick-two]")) a.addEventListener("click", () => {
  if (two && !two.checked) { two.checked = true; show(); }
});

/* ---------- the video in the first screen ----------
   It starts by itself without sound once the page is shown (so it does not slow the first screen), only while
   it is on the screen, with the captions over it. The button plays it from the start with the sound. */
for (const box of $$("[data-vid]")) {
  const v = $("video", box), cap = $(".ln-vid-cap", box), btn = $("[data-vid-sound]", box);
  if (!v || !btn) continue;
  const label = $("span", btn);
  const tr = v.textTracks && v.textTracks[0];
  if (tr && cap) {
    tr.mode = "hidden";
    tr.addEventListener("cuechange", () => {
      const c = tr.activeCues && tr.activeCues[0];
      cap.textContent = "";
      if (c) { const s = document.createElement("span"); s.textContent = c.text.replace(/\s*\n\s*/g, " "); cap.append(s); }
    });
  }
  // if the browser will not play it with sound, it goes on without sound and the button says so again
    const play = () => { if (!v.getAttribute("src")) v.src = v.dataset.src; const p = v.play(); if (p && p.catch) p.catch(() => { if (!v.muted) { quiet(); play(); } }); };
  let seen = false;
  const start = () => {
    if (reduce) return;
    if (!("IntersectionObserver" in window)) { seen = true; play(); return; }
    new IntersectionObserver((es) => { for (const e of es) { seen = e.isIntersecting; if (seen) play(); else v.pause(); } }, { threshold: 0.35 }).observe(box);
  };
  if (document.readyState === "complete") setTimeout(start, 300);
  else addEventListener("load", () => setTimeout(start, 300), { once: true });
  const quiet = () => { v.muted = true; v.loop = true; box.classList.remove("sound"); if (label) label.textContent = "Пусни със звук"; };
  btn.addEventListener("click", () => {
    if (v.muted || v.paused) { v.muted = false; v.loop = false; v.currentTime = 0; box.classList.add("sound"); if (label) label.textContent = "Спри звука"; play(); }
    else { quiet(); if (!reduce) play(); else v.pause(); }
  });
  // after the whole film with the sound, it goes on quietly
  v.addEventListener("ended", () => { quiet(); if (!reduce && seen) play(); });
}

/* ---------- links to a part of the page ---------- */
for (const a of $$('a[href^="#"]')) {
  const target = a.getAttribute("href").length > 1 && $(a.getAttribute("href"));
  if (!target) continue;
  a.addEventListener("click", (e) => { e.preventDefault(); target.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" }); });
}

/* ---------- expected delivery and the dates of the plan ----------
   We send within 1–2 working days and the courier brings it the next working day: the cards arrive
   2–3 working days from today. Weekends and Bulgarian public holidays do not count. */
const HOLIDAYS = new Set(["2026-12-24", "2026-12-25", "2026-12-28", "2027-01-01", "2027-03-03", "2027-04-30", "2027-05-03", "2027-05-04", "2027-05-06", "2027-05-24", "2027-09-06", "2027-09-22", "2027-12-24", "2027-12-27", "2027-12-28"]);
const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const workday = (d) => d.getDay() % 6 !== 0 && !HOLIDAYS.has(ymd(d));
const addWork = (d, n) => { const x = new Date(d); while (n > 0) { x.setDate(x.getDate() + 1); if (workday(x)) n--; } return x; };
const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const WD = ["нд", "пн", "вт", "ср", "чт", "пт", "сб"];
const MO = ["ян.", "февр.", "март", "апр.", "май", "юни", "юли", "авг.", "септ.", "окт.", "ноем.", "дек."];
const day = (d) => `${WD[d.getDay()]}, ${d.getDate()} ${MO[d.getMonth()]}`;
const today = new Date();
const from = addWork(today, 2), to = addWork(today, 3);
const range = from.getMonth() === to.getMonth()
  ? `${WD[from.getDay()]}, ${from.getDate()} – ${WD[to.getDay()]}, ${to.getDate()} ${MO[to.getMonth()]}`
  : `${day(from)} – ${day(to)}`;
for (const el of $$("[data-eta]")) {
  const s = el.querySelector("span");
  if (s) s.innerHTML = `В наличност. Очаквана доставка: <b>${range}</b>`;
}
for (const plan of $$("[data-plan]")) {
  const put = (k, v) => { const el = $(`[data-d="${k}"]`, plan); if (el) el.textContent = v; };
  put("arrive", range);
  put("start", `От ${day(addDays(to, 1))}`);
  // how many days after the cards arrive everything is done once (data-days, 14 if not given)
  put("finish", `До ${day(addDays(to, Number(plan.dataset.days) || 14))}`);
}

/* ---------- the cards fan out of the box ---------- */
const fan = $("[data-fan]");
if (fan) {
  if (reduce) fan.classList.add("open");
  else {
    const open = () => requestAnimationFrame(() => requestAnimationFrame(() => fan.classList.add("open")));
    const box = $(".ln-box", fan);
    if (box && !box.complete) box.addEventListener("load", open, { once: true });
    else open();
    setTimeout(() => fan.classList.add("open"), 1500);
  }
  // on a computer the box turns a little after the mouse
  const stage = $("[data-stage]");
  if (stage && !reduce && matchMedia("(hover: hover) and (pointer: fine)").matches) {
    stage.addEventListener("pointermove", (e) => {
      const r = stage.getBoundingClientRect();
      const x = (e.clientX - r.left) / r.width - 0.5, y = (e.clientY - r.top) / r.height - 0.5;
      fan.style.transform = `rotateY(${(x * 10).toFixed(2)}deg) rotateX(${(-y * 6).toFixed(2)}deg)`;
    });
    stage.addEventListener("pointerleave", () => { fan.style.transform = ""; });
  }
}

/* ---------- things come in as they reach the screen ---------- */
const rv = $$("[data-rv]");
if (reduce || !("IntersectionObserver" in window)) rv.forEach((el) => el.classList.add("in"));
else {
  const io = new IntersectionObserver((es) => {
    for (const e of es) if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); }
  }, { rootMargin: "0px 0px -8% 0px", threshold: 0.06 });
  rv.forEach((el) => io.observe(el));
}

/* ---------- gold dust in the dark parts, drawn only while on screen ----------
   canvas[data-glyphs] floats the signs of the subject instead of dots (letters and commas for the language,
   π, √, % for the math), in the colour of data-color ("r,g,b") and the font of data-font. */
if (!reduce) for (const cv of $$("canvas.ln-dust")) {
  const ctx = cv.getContext("2d");
  if (!ctx) continue;
  const glyphs = (cv.dataset.glyphs || "").split(" ").filter(Boolean);
  const rgb = cv.dataset.color || "246,227,174";
  const font = cv.dataset.font || "Literata, Georgia, serif";
  let w = 0, h = 0, dots = [], raf = 0, run = false;
  const size = () => {
    const r = cv.getBoundingClientRect(), k = Math.min(devicePixelRatio || 1, 2);
    w = r.width; h = r.height; cv.width = w * k; cv.height = h * k; ctx.setTransform(k, 0, 0, k, 0, 0);
    const n = glyphs.length ? Math.round(Math.min(26, (w * h) / 34000)) : Math.round(Math.min(60, (w * h) / 16000));
    dots = Array.from({ length: n }, () => ({
      x: Math.random() * w, y: Math.random() * h, r: 0.6 + Math.random() * 1.6, v: 0.12 + Math.random() * 0.35, a: Math.random() * 6.3,
      g: glyphs.length ? glyphs[Math.floor(Math.random() * glyphs.length)] : "", s: 16 + Math.random() * 22, t: (Math.random() - 0.5) * 0.5,
    }));
  };
  const draw = () => {
    ctx.clearRect(0, 0, w, h);
    for (const d of dots) {
      d.y -= d.g ? d.v * 0.6 : d.v; d.a += 0.02; if (d.y < -40) { d.y = h + 30; d.x = Math.random() * w; }
      ctx.fillStyle = `rgb(${rgb})`;
      if (d.g) {
        ctx.globalAlpha = 0.12 + 0.1 * Math.sin(d.a);
        ctx.save(); ctx.translate(d.x + Math.sin(d.a) * 6, d.y); ctx.rotate(d.t);
        ctx.font = `600 ${d.s.toFixed(0)}px ${font}`; ctx.fillText(d.g, 0, 0); ctx.restore();
      } else {
        ctx.globalAlpha = 0.35 + 0.35 * Math.sin(d.a);
        ctx.beginPath(); ctx.arc(d.x + Math.sin(d.a) * 4, d.y, d.r, 0, 6.283); ctx.fill();
      }
    }
    if (run) raf = requestAnimationFrame(draw);
  };
  size();
  addEventListener("resize", size, { passive: true });
  new IntersectionObserver(([e]) => {
    run = e.isIntersecting;
    cancelAnimationFrame(raf);
    if (run) raf = requestAnimationFrame(draw);
  }).observe(cv);
}

/* ---------- the bar at the bottom: after the first button has gone up, not over the order ---------- */
const bar = $("[data-bar]");
const first = $("[data-first]");
const order = $("#poruchka");
if (bar && first) {
  let queued = false;
  const upd = () => {
    queued = false;
    const past = first.getBoundingClientRect().bottom < 0;
    const o = order && order.getBoundingClientRect();
    const atOrder = o && o.top < innerHeight * 0.8 && o.bottom > innerHeight * 0.2;
    bar.classList.toggle("on", past && !atOrder);
  };
  addEventListener("scroll", () => { if (!queued) (queued = true), requestAnimationFrame(upd); }, { passive: true });
  upd();
}
