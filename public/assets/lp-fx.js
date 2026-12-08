// Effects taken from the ДЗИ page (dzi.js) for the light literature page – the same markup and class names:
// img[data-depth] – the living cover: the art on the box gets depth (WebGL) and moves with the mouse or the phone;
// [data-unbox] – the unboxing: the section stays on screen while the page scrolls, the cards come out of the box;
// [data-anat] – one real card up close: it turns over, its parts light up, a magnifier on a computer;
// [data-ring] – a ring of real cards in 3D; the card in front opens big, with both of its sides.
// With "reduce motion" nothing moves on its own; everything still works.
import { ROOT } from "/assets/eb-root.js";

const scope = ROOT || document;
const $ = (s, r = scope) => r.querySelector(s);
const $$ = (s, r = scope) => [...r.querySelectorAll(s)];
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
const fine = matchMedia("(pointer: fine)").matches;
// run while the element is near the screen, stop when it leaves
const whileVisible = (el, start, stop) =>
  new IntersectionObserver((es) => es.forEach((e) => (e.isIntersecting ? start() : stop())), { rootMargin: "120px 0px" }).observe(el);

/* ---------- the living cover ----------
   img[data-depth] names a grey depth map of the picture (light = near, dark = far; the text and the frame
   of the box sit on one plane and stay still). No WebGL, a picture that does not load, or "reduce motion":
   the plain picture stays. */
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
    let tx = 0, ty = 0, mx = 0, my = 0, gyro = false, run = false, raf = 0;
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
    const host = img.closest(".ln-hero") || document.body;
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
   46–62 %: the box goes, the cards form two piles (27 with the works, 13 with questions) ·
   66–80 %: one card comes to the front · 82–96 %: it turns over. Where the host stops the section
   from staying (no position: sticky) or with "reduce motion", the scene plays once on a normal height. */
// the proportions of a picture from its width and height attributes (the box: height / width; a card: width / height)
const ratio = (img, w, h) => (img && img.getAttribute("width") && img.getAttribute("height") ? img.getAttribute(w) / img.getAttribute(h) : 0);
for (const sec of $$("[data-unbox]")) {
  const pin = $(".ub-pin", sec);
  const stage = $(".ub-stage", sec);
  const box = $(".ub-box", stage);
  const cards = $$(".ub-card", stage).sort((a, b) => a.dataset.c - b.dataset.c);
  const BOX = ratio(box, "height", "width") || 667 / 440;
  const CARD = ratio(cards[0] && (cards[0].tagName === "IMG" ? cards[0] : $("img", cards[0])), "width", "height") || 720 / 1009;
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
    u = Math.max(120, Math.min(H * 0.72, W * 0.5 * BOX, 540));
    ch = u * 0.62; cw = ch * CARD;
    big = Math.min((H * 0.9) / ch, (W * 0.84) / cw);
    stage.style.setProperty("--bw", `${(u / BOX).toFixed(1)}px`);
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
  let auto = reduce;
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

/* ---------- one card up close ---------- */
for (const box of $$("[data-anat]")) {
  const stage = $(".dz-stage", box);
  const ar = ratio($(".dz-face img", stage), "width", "height");
  if (ar) stage.style.aspectRatio = String(ar);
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
      const z = Math.max(1.8, (img.naturalWidth || 720) / r.width);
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

/* ---------- a card big on the screen, with both of its sides ---------- */
let lb = null;
function openCard(list, at, side) {
  if (!lb) {
    lb = document.createElement("dialog");
    lb.className = "ln-lb";
    lb.setAttribute("aria-label", "Картата отблизо");
    lb.innerHTML = `<div class="ln-lb-in">
  <p class="ln-lb-t"></p>
  <div class="ln-lb-side" role="group" aria-label="Страна на картата"><button type="button" data-s="front">Лице</button><button type="button" data-s="back">Гръб</button></div>
  <img class="ln-lb-img" alt="">
  <div class="ln-lb-nav"><button type="button" data-d="-1" aria-label="Предишна карта"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg></button><button type="button" data-d="1" aria-label="Следваща карта"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg></button></div>
</div>
<button class="ln-lb-x" type="button" aria-label="Затвори"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button>`;
    (ROOT || document.body).appendChild(lb);
    lb.addEventListener("click", (e) => { if (e.target === lb || e.target.classList.contains("ln-lb-in")) lb.close(); });
    $(".ln-lb-x", lb).addEventListener("click", () => lb.close());
  }
  let i = at, s = side || "front";
  const img = $(".ln-lb-img", lb), t = $(".ln-lb-t", lb);
  const paint = () => {
    const f = list[i];
    // a card shown with one side only (no data-back): no switch of sides
    const two = Boolean(f.dataset.back) && f.dataset.back !== f.dataset.front;
    if (!two) s = "front";
    $(".ln-lb-side", lb).hidden = !two;
    img.style.cursor = two ? "" : "default";
    img.src = s === "back" ? f.dataset.back : f.dataset.front;
    img.alt = `${f.dataset.title} – ${s === "back" ? "гръб" : "лице"}`;
    t.innerHTML = `${esc(f.dataset.title)}<small>${esc(f.dataset.sub || "")}</small>`;
    for (const b of $$(".ln-lb-side button", lb)) b.setAttribute("aria-pressed", String(b.dataset.s === s));
  };
  for (const b of $$(".ln-lb-side button", lb)) b.onclick = () => { s = b.dataset.s; paint(); };
  for (const b of $$(".ln-lb-nav button", lb)) b.onclick = () => { i = (i + Number(b.dataset.d) + list.length) % list.length; s = "front"; paint(); };
  img.onclick = () => { if (!$(".ln-lb-side", lb).hidden) { s = s === "back" ? "front" : "back"; paint(); } };
  paint();
  if (!lb.open) lb.showModal();
}

/* ---------- the ring of cards ---------- */
for (const ring of $$("[data-ring]")) {
  const rot = $(".dzx-ring-rot", ring);
  const ar = ratio($(".dzx-ring-card img", ring), "width", "height");
  if (ar) rot.style.aspectRatio = String(ar);
  const stage = $(".dzx-ring-stage", ring);
  const cards = $$(".dzx-ring-card", ring);
  const faces = $$(".dzx-ring-face", ring);
  const cap = $(".dzx-ring-cap", ring);
  const n = cards.length;
  // the big view shows a card with both of its sides: one entry per card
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
    openCard(pairs, Math.max(0, pair), f.dataset.side);
  }));
  set(0, true);
}
