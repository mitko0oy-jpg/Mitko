// The ДЗИ page (edubel.bg/dzi-literatura): its own 3D look and a few small interactive blocks.
// [data-hero3d] – the box with real cards fanned out behind it; the whole scene turns a little after the
//   pointer (on phones slowly on its own) and the fan opens more as the page scrolls.
// canvas.dzx-dust – gold dust floating up, drawn only while it is on screen.
// [data-anat] – a real card that turns over in 3D with its parts lit up: the list, the arrows (on phones)
//   or a tap on the card picks a part; data-face says on which side it is, data-box where (left, top,
//   width, height in % of the card).
// [data-quiz] – one question of a self-check card: a tap on an answer shows if it is right and why
//   (data-why), then „Опитай пак“ starts over.
// [data-ring] – a ring of real cards in 3D: arrows, keys, drag; the card in front opens in the lightbox.
// [data-tilt], [data-ped], [data-floats], [data-par], .dzx-book, [data-rv] – tilt with a glare, the box on its
//   stand, cards floating after the pointer, notebook pages at their own depth, books that slide out,
//   things that come in as they reach the screen.
// With "reduce motion" nothing moves on its own; everything still works.
import { openLightbox } from "/assets/shop.js";

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
const fine = matchMedia("(pointer: fine)").matches;

// run(fn) while the element is near the screen, stop when it leaves
function whileVisible(el, start, stop) {
  new IntersectionObserver((es) => es.forEach((e) => (e.isIntersecting ? start() : stop())), { rootMargin: "120px 0px" }).observe(el);
}

/* ---------- headings come in word by word (each word its own span; the spaces stay text) ---------- */
if (!reduce && "IntersectionObserver" in window) {
  const heads = $$(".dzx-h1, .dzx-h2");
  for (const h of heads) {
    let i = 0;
    const walk = (node) => {
      for (const n of [...node.childNodes]) {
        if (n.nodeType === 1) { walk(n); continue; }
        if (n.nodeType !== 3 || !n.textContent.trim()) continue;
        const frag = document.createDocumentFragment();
        for (const part of n.textContent.split(/(\s+)/)) {
          if (!part) continue;
          if (/^\s+$/.test(part)) { frag.append(part); continue; }
          const w = document.createElement("span");
          w.className = "dzw";
          w.style.setProperty("--i", i++);
          w.textContent = part;
          frag.append(w);
        }
        n.replaceWith(frag);
      }
    };
    walk(h);
    h.classList.add("dzx-split");
  }
  const hio = new IntersectionObserver((es) => {
    for (const e of es) if (e.isIntersecting) { e.target.classList.add("on"); hio.unobserve(e.target); }
  }, { rootMargin: "0px 0px -8% 0px", threshold: 0.2 });
  heads.forEach((h) => hio.observe(h));
}

/* ---------- expected delivery dates, and the dates in the plan to the exam ----------
   We send within 1–2 working days and the courier brings it the next working day: the cards
   arrive 2–3 working days from today. Weekends and Bulgarian public holidays do not count. */
// the exam in Bulgarian and literature (МОН: 19 May 2027, 8:30)
const EXAM_DATES = { 2027: new Date("2027-05-19T08:30:00+03:00") };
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
  el.innerHTML = `<i class="dzx-live" aria-hidden="true"></i><span>В наличност. Очаквана доставка: <b>${range}</b></span>`;
}
for (const plan of $$("[data-plan]")) {
  // the exam is in May: this May until it is over, after that next May
  const examYear = today.getMonth() > 4 || (today.getMonth() === 4 && today.getDate() > 25) ? today.getFullYear() + 1 : today.getFullYear();
  const examStart = EXAM_DATES[examYear] || new Date(examYear, 4, 15);
  // one card a day; if that would end too close to the exam, two or three a day
  let finish = addDays(to, 49);
  let pace = "";
  if (finish > addDays(examStart, -21)) { finish = addDays(to, 25); pace = "С по 2 карти на ден – "; }
  if (finish > examStart) { finish = addDays(to, 17); pace = "С по 3 карти на ден – "; }
  const set = (k, t) => { const el = $(`[data-d="${k}"]`, plan); if (el) el.textContent = t; };
  set("arrive", `${day(from)} – ${day(to)}`);
  set("start", `От ${day(addDays(to, 1))}`);
  set("finish", `${pace}до ${day(finish)}`);
  set("exam", EXAM_DATES[examYear] ? `${EXAM_DATES[examYear].getDate()} май ${examYear}` : `Май ${examYear}`);
}

/* ---------- things come in as they reach the screen ---------- */
const rv = $$("[data-rv]");
if (reduce || !("IntersectionObserver" in window)) rv.forEach((el) => el.classList.add("in"));
else {
  const io = new IntersectionObserver((es) => {
    for (const e of es) if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); }
  }, { rootMargin: "0px 0px -10% 0px", threshold: 0.08 });
  rv.forEach((el) => io.observe(el));
}

/* ---------- countdown to the exam (days in the hero and the bottom bar, tiles at the end) ---------- */
{
  const exam = EXAM_DATES[2027];
  const pad = (n) => String(n).padStart(2, "0");
  const boxes = $$("[data-countdown]");
  const tick = () => {
    const left = Math.max(0, exam - Date.now());
    const s = Math.floor(left / 1000);
    const v = { d: Math.floor(s / 86400), h: pad(Math.floor((s % 86400) / 3600)), m: pad(Math.floor((s % 3600) / 60)), s: pad(s % 60) };
    for (const el of $$("[data-cd-days]")) el.textContent = v.d;
    for (const box of boxes) for (const el of $$("[data-u]", box)) {
      const t = String(v[el.dataset.u]);
      if (el.textContent === t) continue;
      el.textContent = t;
      if (!reduce) { el.classList.remove("tick"); void el.offsetWidth; el.classList.add("tick"); }
    }
    // after the exam the countdown goes away
    if (left === 0) for (const el of [...boxes, ...$$("[data-cd-chip]")]) el.hidden = true;
  };
  tick();
  setInterval(tick, 1000);
}

/* ---------- gold dust ---------- */
for (const cv of $$("canvas.dzx-dust")) {
  const ctx = cv.getContext("2d");
  if (!ctx) continue;
  const host = cv.parentElement;
  // the colour of the dust comes from the section: gold light on dark, darker gold on paper
  const rgb = (getComputedStyle(cv).getPropertyValue("--dust") || "246,227,174").trim();
  let w = 0, h = 0, parts = [], run = false, raf = 0, mx = 0, my = 0;
  const make = () => {
    const big = Math.random() < 0.12;
    return {
      x: Math.random() * w, y: Math.random() * h,
      r: big ? 10 + Math.random() * 28 : 0.6 + Math.random() * 1.9,
      a: big ? 0.035 + Math.random() * 0.06 : 0.3 + Math.random() * 0.6,
      vy: -(0.1 + Math.random() * 0.35) * (big ? 0.35 : 1),
      vx: (Math.random() - 0.5) * 0.12,
      ph: Math.random() * 6.283,
      z: big ? 0.3 : 0.5 + Math.random() * 1.2,
    };
  };
  const size = () => {
    const r = cv.getBoundingClientRect();
    const dpr = Math.min(2, devicePixelRatio || 1);
    w = r.width; h = r.height;
    cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    parts = Array.from({ length: Math.round(clamp((w * h) / 15000, 28, 110)) }, make);
  };
  const draw = (t) => {
    ctx.clearRect(0, 0, w, h);
    for (const p of parts) {
      if (!reduce) {
        p.y += p.vy;
        p.x += p.vx + Math.sin(t / 3200 + p.ph) * 0.08;
        if (p.y < -50) { p.y = h + 50; p.x = Math.random() * w; }
      }
      const x = p.x + mx * p.z * 16, y = p.y + my * p.z * 10;
      if (p.r > 4) {
        const g = ctx.createRadialGradient(x, y, 0, x, y, p.r);
        g.addColorStop(0, `rgba(${rgb},${p.a})`);
        g.addColorStop(1, `rgba(${rgb},0)`);
        ctx.fillStyle = g;
      } else ctx.fillStyle = `rgba(${rgb},${(p.a * (0.55 + 0.45 * Math.sin(t / 900 + p.ph * 3))).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(x, y, p.r, 0, 6.283);
      ctx.fill();
    }
  };
  const loop = (t) => { draw(t); if (run) raf = requestAnimationFrame(loop); };
  size();
  if ("ResizeObserver" in window) new ResizeObserver(() => { size(); if (!run) draw(0); }).observe(cv);
  if (reduce) { draw(0); continue; }
  if (fine) host.addEventListener("pointermove", (e) => { mx = e.clientX / innerWidth - 0.5; my = e.clientY / innerHeight - 0.5; });
  whileVisible(cv, () => { if (!run) { run = true; raf = requestAnimationFrame(loop); } }, () => { run = false; cancelAnimationFrame(raf); });
}

/* ---------- hero: the box and the fan of cards in 3D ---------- */
for (const hero of $$("[data-hero3d]")) {
  const scene = $(".dzx-scene", hero);
  const rig = $(".dzx-rig", hero);
  if (!scene || !rig) continue;
  if (reduce) { scene.classList.add("open", "ready"); continue; }
  // the fan opens once the box is in sight
  const img = $(".dzx-box", scene);
  const open = () => requestAnimationFrame(() => requestAnimationFrame(() => {
    scene.classList.add("open");
    setTimeout(() => scene.classList.add("ready"), 1900);
  }));
  if (img && !img.complete) { img.addEventListener("load", open, { once: true }); setTimeout(open, 1500); } else open();
  let tx = 0, ty = 0, cx = 0, cy = 0, run = false, raf = 0;
  if (fine) {
    hero.addEventListener("pointermove", (e) => { tx = (e.clientY / innerHeight - 0.5) * -12; ty = (e.clientX / innerWidth - 0.5) * 22; });
    hero.addEventListener("pointerleave", () => { tx = 0; ty = 0; });
  }
  const loop = (t) => {
    const r = hero.getBoundingClientRect();
    const p = clamp(-r.top / Math.max(1, r.height));
    const idle = fine ? Math.sin(t / 4200) * 3 : Math.sin(t / 2600) * 9;
    cx += (tx + p * 10 - cx) * 0.06;
    cy += (ty + idle - p * 18 - cy) * 0.06;
    rig.style.setProperty("--rx", `${cx.toFixed(2)}deg`);
    rig.style.setProperty("--ry", `${cy.toFixed(2)}deg`);
    scene.style.setProperty("--sp", p.toFixed(3));
    hero.style.setProperty("--hp", p.toFixed(3));
    if (run) raf = requestAnimationFrame(loop);
  };
  whileVisible(hero, () => { if (!run) { run = true; raf = requestAnimationFrame(loop); } }, () => { run = false; cancelAnimationFrame(raf); });
}

/* ---------- tilt with a glare (number tiles, steps, trust tiles) ---------- */
if (fine && !reduce) {
  for (const el of $$("[data-tilt]")) {
    const max = Number(el.dataset.tilt) || 9;
    el.addEventListener("pointermove", (e) => {
      const r = el.getBoundingClientRect();
      const x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
      el.style.transform = `perspective(900px) rotateX(${((0.5 - y) * max).toFixed(2)}deg) rotateY(${((x - 0.5) * max).toFixed(2)}deg) translateZ(6px)`;
      el.style.setProperty("--gx", `${(x * 100).toFixed(1)}%`);
      el.style.setProperty("--gy", `${(y * 100).toFixed(1)}%`);
    });
    el.addEventListener("pointerleave", () => (el.style.transform = ""));
  }
  // the box on its stand turns after the pointer
  for (const ped of $$("[data-ped]")) {
    const inner = $(".dzx-ped-in", ped);
    ped.addEventListener("pointermove", (e) => {
      const r = ped.getBoundingClientRect();
      inner.style.setProperty("--ry", `${(((e.clientX - r.left) / r.width - 0.5) * 22).toFixed(2)}deg`);
      inner.style.setProperty("--rx", `${((0.5 - (e.clientY - r.top) / r.height) * 10).toFixed(2)}deg`);
    });
    ped.addEventListener("pointerleave", () => { inner.style.setProperty("--ry", "0deg"); inner.style.setProperty("--rx", "0deg"); });
  }
  // cards floating around the last call drift after the pointer, the nearer ones more
  for (const box of $$("[data-floats]")) {
    const cards = $$(".dzx-float", box);
    box.addEventListener("pointermove", (e) => {
      const r = box.getBoundingClientRect();
      const x = (e.clientX - r.left) / r.width - 0.5, y = (e.clientY - r.top) / r.height - 0.5;
      cards.forEach((c, i) => {
        const k = 18 + i * 9;
        c.style.setProperty("--px", `${(x * -k).toFixed(1)}px`);
        c.style.setProperty("--py", `${(y * -k).toFixed(1)}px`);
      });
    });
  }
}

/* ---------- notebook pages drift at their own depth as the page scrolls ---------- */
const par = $$("[data-par]");
if (par.length && !reduce) {
  let ticking = false;
  const move = () => {
    ticking = false;
    for (const el of par) {
      const r = el.getBoundingClientRect();
      if (r.bottom < -200 || r.top > innerHeight + 200) continue;
      const off = r.top + r.height / 2 - innerHeight / 2;
      // on a narrow screen the pages are one under another: they drift less, so they do not cover each other
      const k = innerWidth < 700 ? 0.3 : 1;
      el.style.setProperty("--py", `${(-off * Number(el.dataset.par) * k).toFixed(1)}px`);
    }
  };
  addEventListener("scroll", () => { if (!ticking) { ticking = true; requestAnimationFrame(move); } }, { passive: true });
  move();
}

/* ---------- books slide out on a tap (the mouse does it on hover) ---------- */
for (const b of $$(".dzx-book")) b.addEventListener("click", () => b.classList.toggle("out"));

/* ---------- one card up close ---------- */
for (const box of $$("[data-anat]")) {
  const stage = $(".dz-stage", box);
  const tilt = $(".dz-tilt", box);
  const count = $(".dz-count", box);
  const zones = $$(".dz-z", box);
  const sides = $$(".dz-seg button", box);
  const boxOf = (z) => z.dataset.box.split(",").map(Number);
  let i = 0;
  function show(n) {
    i = (n + zones.length) % zones.length;
    const z = zones[i];
    const [x, y, w, h] = boxOf(z);
    stage.dataset.now = z.dataset.face;
    const hl = $(`.dz-face.${z.dataset.face} .dz-hl`, stage);
    if (hl) {
      Object.assign(hl.style, { left: `${x}%`, top: `${y}%`, width: `${w}%`, height: `${h}%` });
      $(".dz-hl-n", hl).textContent = i + 1;
    }
    for (const b of sides) b.setAttribute("aria-pressed", String(b.dataset.face === z.dataset.face));
    zones.forEach((b, j) => {
      b.setAttribute("aria-pressed", String(j === i));
      b.closest("li").classList.toggle("on", j === i);
    });
    if (count) count.textContent = `${i + 1} / ${zones.length}`;
  }
  zones.forEach((b, j) => b.addEventListener("click", () => show(j)));
  for (const b of sides) b.addEventListener("click", () => show(zones.findIndex((z) => z.dataset.face === b.dataset.face)));
  $(".dz-prev", box)?.addEventListener("click", () => show(i - 1));
  $(".dz-next", box)?.addEventListener("click", () => show(i + 1));
  for (const g of $$("[data-go]", box)) g.addEventListener("click", () => show(Number(g.dataset.go) - 1));
  // a tap on the card picks the part under the finger
  stage.addEventListener("click", (e) => {
    const r = stage.getBoundingClientRect();
    const px = ((e.clientX - r.left) / r.width) * 100;
    const py = ((e.clientY - r.top) / r.height) * 100;
    const j = zones.findIndex((z) => {
      if (z.dataset.face !== stage.dataset.now) return false;
      const [x, y, w, h] = boxOf(z);
      return px >= x && px <= x + w && py >= y && py <= y + h;
    });
    if (j >= 0) show(j);
  });
  // a magnifier follows the mouse over the card (computer only; the button turns it off and on)
  const lens = $(".dz-lens", box);
  const lupa = $(".dz-lupa", box);
  let lensOn = fine && Boolean(lens);
  const lensState = () => {
    lupa?.setAttribute("aria-pressed", String(lensOn));
    stage.classList.toggle("lensing", lensOn);
    if (!lensOn) lens?.classList.remove("on");
    if (lensOn && tilt) { tilt.style.setProperty("--tx", "0deg"); tilt.style.setProperty("--ty", "0deg"); }
  };
  if (lupa && !fine) lupa.hidden = true;
  lupa?.addEventListener("click", () => { lensOn = !lensOn; lensState(); });
  lensState();
  if (lens) {
    stage.addEventListener("pointermove", (e) => {
      if (!lensOn || e.pointerType !== "mouse") return;
      const r = stage.getBoundingClientRect();
      const x = e.clientX - r.left, y = e.clientY - r.top;
      const img = $(`.dz-face.${stage.dataset.now} img`, stage);
      const z = Math.max(1.8, (img.naturalWidth || 867) / r.width);
      const half = lens.offsetWidth / 2;
      lens.style.backgroundImage = `url("${img.currentSrc || img.src}")`;
      lens.style.backgroundSize = `${(r.width * z).toFixed(0)}px ${(r.height * z).toFixed(0)}px`;
      lens.style.backgroundPosition = `${(half - x * z).toFixed(1)}px ${(half - y * z).toFixed(1)}px`;
      lens.style.transform = `translate(${(x - half).toFixed(1)}px, ${(y - half).toFixed(1)}px)`;
      lens.classList.add("on");
    });
    stage.addEventListener("pointerleave", () => lens.classList.remove("on"));
  }
  // the card leans after the pointer and the light slides over it (not while the magnifier is on)
  if (fine && !reduce && tilt) {
    stage.addEventListener("pointermove", (e) => {
      if (lensOn) return;
      const r = stage.getBoundingClientRect();
      const x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
      tilt.style.setProperty("--tx", `${((0.5 - y) * 10).toFixed(2)}deg`);
      tilt.style.setProperty("--ty", `${((x - 0.5) * 12).toFixed(2)}deg`);
      stage.style.setProperty("--shx", `${(140 - x * 160).toFixed(1)}%`);
    });
    stage.addEventListener("pointerleave", () => { tilt.style.setProperty("--tx", "0deg"); tilt.style.setProperty("--ty", "0deg"); });
  }
  show(0);
}

/* ---------- the self-check question ---------- */
for (const q of $$("[data-quiz]")) {
  const opts = $$(".dz-opts button", q);
  const fb = $(".dz-fb", q);
  const again = $(".dz-again", q);
  const right = opts.find((o) => o.dataset.ok === "1");
  for (const b of opts) b.addEventListener("click", () => {
    for (const o of opts) {
      o.disabled = true;
      o.classList.toggle("ok", o === right);
      o.classList.toggle("no", o === b && b !== right);
    }
    fb.innerHTML = (b === right ? "<b>Точно така!</b> " : `<b>Не съвсем.</b> Верният отговор е ${esc($("b", right).textContent.replace(")", ""))}. `) + esc(q.dataset.why || "");
    fb.hidden = false;
    if (again) again.hidden = false;
  });
  again?.addEventListener("click", () => {
    for (const o of opts) {
      o.disabled = false;
      o.classList.remove("ok", "no");
    }
    fb.hidden = true;
    again.hidden = true;
  });
}

/* ---------- the ring of cards ---------- */
for (const ring of $$("[data-ring]")) {
  const rot = $(".dzx-ring-rot", ring);
  const stage = $(".dzx-ring-stage", ring);
  const cards = $$(".dzx-ring-card", ring);
  const faces = $$(".dzx-ring-face", ring);
  const cap = $(".dzx-ring-cap", ring);
  const n = cards.length;
  // the lightbox shows a card with both of its sides: one entry per card, the first panel of each
  const pairs = faces.filter((f) => f.dataset.side === "front");
  let a = 0;
  const idx = (v) => ((Math.round(v) % n) + n) % n;
  function light(v) {
    cards.forEach((c, i) => {
      let d = (((i - v) % n) + n) % n;
      if (d > n / 2) d -= n;
      c.style.setProperty("--lit", (0.32 + 0.68 * Math.max(0, Math.cos((d * 2 * Math.PI) / n))).toFixed(3));
      const front = Math.abs(d) < 0.5;
      c.classList.toggle("front", front);
      faces[i].tabIndex = front ? 0 : -1;
    });
  }
  function set(v, snap) {
    a = v;
    rot.style.setProperty("--a", v.toFixed(3));
    light(v);
    if (snap) {
      const f = faces[idx(v)];
      cap.innerHTML = `${esc(f.dataset.title)}<small>${esc(f.dataset.cap)}</small>`;
    }
  }
  const go = (d) => set(Math.round(a) + d, true);
  $(".dzx-ring-prev", ring).addEventListener("click", () => go(-1));
  $(".dzx-ring-next", ring).addEventListener("click", () => go(1));
  ring.addEventListener("keydown", (e) => {
    if (e.key === "ArrowLeft") { e.preventDefault(); go(-1); }
    if (e.key === "ArrowRight") { e.preventDefault(); go(1); }
  });
  let x0 = 0, a0 = 0, down = false, moved = false;
  stage.addEventListener("pointerdown", (e) => {
    if (e.button !== 0) return;
    down = true; moved = false; x0 = e.clientX; a0 = a;
  });
  addEventListener("pointermove", (e) => {
    if (!down) return;
    const dx = e.clientX - x0;
    if (!moved && Math.abs(dx) > 8) { moved = true; ring.classList.add("drag"); }
    if (moved) set(a0 - dx / (faces[0].getBoundingClientRect().width * 1.1 || 240), false);
  });
  const up = () => {
    if (!down) return;
    down = false;
    if (moved) {
      ring.classList.remove("drag");
      set(Math.round(a), true);
      // the click that ends a drag does not open a card
      setTimeout(() => (moved = false), 0);
    }
  };
  addEventListener("pointerup", up);
  addEventListener("pointercancel", up);
  faces.forEach((f, i) => f.addEventListener("click", () => {
    if (moved) return;
    if (i !== idx(a)) {
      let d = (((i - a) % n) + n) % n;
      if (d > n / 2) d -= n;
      set(Math.round(a + d), true);
      return;
    }
    const pair = pairs.findIndex((p) => p.dataset.front === f.dataset.front);
    openLightbox(pairs, Math.max(0, pair));
    // a back side opens turned over
    if (f.dataset.side === "back") $("#lightbox .lb-side [data-side=back]")?.click();
  }));
  set(0, true);
}
