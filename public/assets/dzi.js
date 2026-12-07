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

/* ---------- the living cover: the art on the box gets depth (WebGL) ----------
   img[data-depth] names a grey depth map of the picture (light = near, dark = far; the text and the
   frame of the box sit on one plane and stay still). The picture is drawn into a canvas that takes its
   place; each point moves by its depth as the mouse moves (on phones: as the phone tilts, or on its own).
   No WebGL, a picture that does not load, or "reduce motion": the plain picture stays. */
function livingCover(img) {
  const cv = document.createElement("canvas");
  let gl = null;
  try { gl = cv.getContext("webgl", { premultipliedAlpha: true, alpha: true, antialias: false }); } catch {}
  if (!gl) return;
  const shader = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return s; };
  const prog = gl.createProgram();
  gl.attachShader(prog, shader(gl.VERTEX_SHADER, "attribute vec2 p;varying vec2 v;void main(){v=vec2(p.x*.5+.5,.5-p.y*.5);gl_Position=vec4(p,0.,1.);}"));
  gl.attachShader(prog, shader(gl.FRAGMENT_SHADER, "precision mediump float;uniform sampler2D t,d;uniform vec2 m,l;uniform float f,k;varying vec2 v;" +
    "void main(){float z=texture2D(d,v).r;vec2 o=m*(z-f)*k;vec4 c=texture2D(t,v+o);float g=smoothstep(.62,0.,distance(v,l))*.08;gl_FragColor=vec4(c.rgb+g*c.a,c.a);}"));
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return;
  gl.useProgram(prog);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  const at = gl.getAttribLocation(prog, "p");
  gl.enableVertexAttribArray(at);
  gl.vertexAttribPointer(at, 2, gl.FLOAT, false, 0, 0);
  const U = (n) => gl.getUniformLocation(prog, n);
  const texture = (unit, image) => {
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  };
  // the pictures come from another site (the CDN): ask for them with CORS, or WebGL may not read them
  const load = (src) => new Promise((ok, no) => { const i = new Image(); i.crossOrigin = "anonymous"; i.onload = () => ok(i); i.onerror = no; i.src = src; });
  Promise.all([load(img.currentSrc || img.src), load(new URL(img.dataset.depth, location.href).href)]).then(([pic, depth]) => {
    texture(0, pic);
    texture(1, depth);
    gl.uniform1i(U("t"), 0);
    gl.uniform1i(U("d"), 1);
    gl.uniform1f(U("f"), 0.45);
    gl.uniform1f(U("k"), 0.034);
    const um = U("m"), ul = U("l");
    const draw = (x, y) => {
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.uniform2f(um, x, y);
      gl.uniform2f(ul, 0.5 + x * 0.32, 0.42 + y * 0.3);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    };
    cv.className = `${img.className} dzx-box-gl`;
    cv.setAttribute("role", "img");
    cv.setAttribute("aria-label", img.alt);
    const fit = () => {
      const w = cv.offsetWidth || img.offsetWidth;
      if (!w) return;
      const dpr = Math.min(2, devicePixelRatio || 1);
      cv.width = Math.round(w * dpr);
      cv.height = Math.round((w * pic.naturalHeight / pic.naturalWidth) * dpr);
      gl.viewport(0, 0, cv.width, cv.height);
    };
    cv.width = pic.naturalWidth;
    cv.height = pic.naturalHeight;
    img.after(cv);
    fit();
    draw(0, 0);
    img.style.display = "none";
    if ("ResizeObserver" in window) new ResizeObserver(() => { fit(); draw(mx, my); }).observe(cv);
    let tx = 0, ty = 0, mx = 0, my = 0, gyro = false, run = false, raf = 0;
    const host = img.closest("[data-hero3d]") || document.body;
    if (fine) host.addEventListener("pointermove", (e) => { tx = (e.clientX / innerWidth - 0.5) * 2; ty = (e.clientY / innerHeight - 0.5) * 2; });
    // phones that give their tilt without asking (Android); iPhones ask first, so there it moves on its own
    addEventListener("deviceorientation", (e) => {
      if (e.gamma == null || e.beta == null) return;
      gyro = true;
      tx = clamp(e.gamma / 22, -1, 1);
      ty = clamp((e.beta - 50) / 22, -1, 1);
    }, { passive: true });
    const loop = (t) => {
      if (!fine && !gyro) { tx = Math.sin(t / 2300) * 0.8; ty = Math.cos(t / 3300) * 0.5; }
      mx += (tx - mx) * 0.07;
      my += (ty - my) * 0.07;
      draw(mx, my);
      if (run) raf = requestAnimationFrame(loop);
    };
    whileVisible(cv, () => { if (!run) { run = true; raf = requestAnimationFrame(loop); } }, () => { run = false; cancelAnimationFrame(raf); });
  }).catch(() => cv.remove());
}
if (!reduce) for (const img of $$("img[data-depth]")) {
  if (img.complete) livingCover(img);
  else img.addEventListener("load", () => livingCover(img), { once: true });
}

/* ---------- the unboxing: the section stays on screen while the page scrolls ----------
   0–14 %: the box turns to the front · 14–46 %: the cards come out of it one by one into a fan ·
   46–62 %: the box goes, the cards form two piles (27 with the works, 23 for self-check) ·
   66–80 %: one card comes to the front · 82–96 %: it turns over. Where the host stops the section
   from staying (no position: sticky) or with "reduce motion", the scene plays once on a normal height. */
for (const sec of $$("[data-unbox]")) {
  const pin = $(".ub-pin", sec);
  const stage = $(".ub-stage", sec);
  const box = $(".ub-box", stage);
  const cards = $$(".ub-card", stage).sort((a, b) => a.dataset.c - b.dataset.c);
  const labA = $(".ub-lab.a", stage), labB = $(".ub-lab.b", stage);
  const caps = $$(".ub-caps li", sec), dots = $$(".ub-dots i", sec);
  const ease = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
  const seg = (p, a, b) => ease((p - a) / (b - a));
  const mix = (a, b, t) => a + (b - a) * t;
  const put = (el, { x = 0, y = 0, z = 0, rz = 0, ry = 0, rx = 0, s = 1, o = 1 }) => {
    el.style.transform = `translate3d(${x.toFixed(1)}px,${y.toFixed(1)}px,${z.toFixed(1)}px) rotateX(${rx.toFixed(2)}deg) rotateY(${ry.toFixed(2)}deg) rotateZ(${rz.toFixed(2)}deg) scale(${s.toFixed(3)})`;
    if (!el.classList.contains("ub-flip")) el.style.opacity = o.toFixed(3);
    else el.style.opacity = o > 0.01 ? "1" : "0";
  };
  // the cards are laid out at the size of the big card at the end and scaled down until then:
  // a picture scaled down stays sharp, one scaled up from a small layer goes blurred
  let W = 0, H = 0, u = 0, cw = 0, ch = 0, big = 1;
  const size = () => {
    const r = stage.getBoundingClientRect();
    W = r.width; H = r.height;
    u = Math.max(120, Math.min(H * 0.72, W * 0.5 * 910 / 680, 540));
    ch = u * 0.66; cw = ch * 867 / 1213;
    big = Math.min((H * 0.9) / ch, (W * 0.84) / cw);
    stage.style.setProperty("--bw", `${(u * 680 / 910).toFixed(1)}px`);
    stage.style.setProperty("--bh", `${u.toFixed(1)}px`);
    stage.style.setProperty("--cw", `${(cw * big).toFixed(1)}px`);
    stage.style.setProperty("--ch", `${(ch * big).toFixed(1)}px`);
  };
  let last = -1;
  const render = (p) => {
    const turn = seg(p, 0, 0.14), away = seg(p, 0.46, 0.62), hero = seg(p, 0.66, 0.8), over = seg(p, 0.82, 0.96);
    put(box, { y: mix(mix(0.2 * u, 0.1 * u, turn), 0.8 * u, away), ry: mix(-24, -7, turn), rx: mix(10, 3, turn), s: mix(mix(0.84, 1, turn), 0.8, away), o: 1 - seg(p, 0.46, 0.56) });
    const gx = Math.min(W * 0.23, u * 0.66);
    const sf = Math.min(1, W / 700);
    const spread = Math.min(1, W / (u * 2.1));
    cards.forEach((c, i) => {
      const k = i - 3;
      const out = seg(p, 0.14 + i * 0.035, 0.27 + i * 0.035);
      const pile = seg(p, 0.46 + (i % 3) * 0.015, 0.62);
      let x = mix(0, k * 0.28 * u * spread, out);
      let y = mix(0.16 * u, -0.36 * u + k * k * 0.02 * u, out);
      let z = mix(-40, 20 + i * 3, out);
      let rz = mix(0, k * 7, out);
      let s = mix(0.9, 1, out);
      const inA = i <= 4, j = inA ? i : i - 5;
      x = mix(x, inA ? -gx + (j - 2) * 0.07 * u * sf : gx + (j - 0.5) * 0.16 * u * sf, pile);
      y = mix(y, inA ? Math.abs(j - 2) * 0.02 * u : 0.02 * u, pile);
      rz = mix(rz, inA ? (j - 2) * 5 : (j - 0.5) * 9, pile);
      z = mix(z, 10 + j * 4, pile);
      let o = out > 0.01 ? 1 : 0;
      let ry = 0;
      if (i === 0) {
        x = mix(x, 0, hero); y = mix(y, 0, hero); rz = mix(rz, 0, hero); z = mix(z, 40, hero);
        s = mix(s, big, hero);
        ry = 180 * over;
        c.style.zIndex = hero > 0 ? 6 : "";
      } else o = mix(o, 0.14, hero);
      put(c, { x, y, z, rz, ry, s: s / big, o });
    });
    const lab = seg(p, 0.55, 0.62) * (1 - hero);
    put(labA, { x: -gx, y: ch * 0.64, o: lab });
    put(labB, { x: gx, y: ch * 0.64, o: lab });
    labA.style.marginLeft = `${-labA.offsetWidth / 2}px`;
    labB.style.marginLeft = `${-labB.offsetWidth / 2}px`;
    const n = p < 0.22 ? 0 : p < 0.52 ? 1 : p < 0.7 ? 2 : 3;
    if (n !== last) {
      caps.forEach((c, i) => c.classList.toggle("on", i === n));
      dots.forEach((d, i) => d.classList.toggle("on", i === n));
      last = n;
    }
  };
  size();
  let auto = reduce || Boolean(document.querySelector(".no-sticky"));
  let played = false;
  const play = () => {
    if (played) return;
    played = true;
    if (reduce) return render(0.64);
    const t0 = performance.now();
    const step = (t) => { const p = Math.min(1, (t - t0) / 9000); render(p); if (p < 1) requestAnimationFrame(step); };
    requestAnimationFrame(step);
  };
  const goAuto = () => {
    auto = true;
    sec.classList.add("ub-auto");
    size();
    render(0);
    new IntersectionObserver((es, ob) => { if (es.some((e) => e.isIntersecting)) { play(); ob.disconnect(); } }, { threshold: 0.45 }).observe(sec);
  };
  if (auto) goAuto();
  else {
    render(0);
    let ticking = false;
    const frame = () => {
      ticking = false;
      if (auto) return;
      const r = sec.getBoundingClientRect();
      if (r.bottom < -100 || r.top > innerHeight + 100) return;
      // the host stops position: sticky – the scene would scroll away: play it once instead
      if (r.top < -60 && r.bottom > innerHeight + 60 && Math.abs(pin.getBoundingClientRect().top) > 30) return goAuto();
      render(clamp(-r.top / Math.max(1, r.height - innerHeight)));
    };
    addEventListener("scroll", () => { if (!ticking) { ticking = true; requestAnimationFrame(frame); } }, { passive: true });
    frame();
  }
  addEventListener("resize", () => { size(); if (!auto) { const r = sec.getBoundingClientRect(); render(clamp(-r.top / Math.max(1, r.height - innerHeight))); } });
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
