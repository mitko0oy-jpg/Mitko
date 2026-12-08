// The films on the deck pages and on the home page ([data-vid]: a <video> with data-src and a [data-vid-sound]
// button; a captions track with a [data-vid-cap] line under the film is shown only where a page has that
// line – the films of the decks have their own titles over the picture, so their pages have none).
// A film starts by itself once the page is shown (so it does not slow the first screen) and plays only while
// it is on the screen. It starts WITH the sound, and its button says "Спри звука" (8.12.2026). A browser
// lets a page play sound only after the visitor has touched the page, so where it refuses, the film starts
// without sound and the sound comes on – from the start of the film – at the first tap or key on the page
// (not a tap on a link: that leads away from the film). One film has sound at a time. After the whole film
// with the sound it goes on quietly. If the visitor stops the sound, no film starts with sound again in
// this visit (sessionStorage), until they turn it on themselves.
import { ROOT } from "/assets/eb-root.js";

const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
const KEY = "eb-vid-quiet";
let wantSound = true;
try { wantSound = sessionStorage.getItem(KEY) !== "1"; } catch { /* no storage: with the sound */ }
const remember = (quiet) => {
  wantSound = !quiet;
  try { if (quiet) sessionStorage.setItem(KEY, "1"); else sessionStorage.removeItem(KEY); } catch { /* only for this page then */ }
};
const films = [];

for (const box of (ROOT || document).querySelectorAll("[data-vid]")) {
  if (box.dataset.vidOn) continue; // a page with two blocks: only one of them wires it
  box.dataset.vidOn = "1";
  const v = box.querySelector("video"), cap = box.querySelector("[data-vid-cap], .ln-vid-cap"), btn = box.querySelector("[data-vid-sound]");
  if (!v || !btn) continue;
  const label = btn.querySelector("span");
  const icon = btn.querySelector("svg");
  if (icon && !icon.querySelector(".x")) {
    const x = document.createElementNS("http://www.w3.org/2000/svg", "path");
    x.setAttribute("class", "x"); x.setAttribute("d", "M16.5 9.5l5 5M21.5 9.5l-5 5");
    icon.append(x);
  }
  const tr = v.textTracks && v.textTracks[0];
  if (tr && cap) {
    tr.mode = "hidden";
    tr.addEventListener("cuechange", () => {
      const c = tr.activeCues && tr.activeCues[0];
      cap.textContent = "";
      if (c) { const s = document.createElement("span"); s.textContent = c.text.replace(/\s*\n\s*/g, " "); cap.append(s); }
    });
  }
  // seen: on the screen now; heard: played to the end with the sound; waiting: the browser refused the sound
  const film = { v, seen: false, heard: false, waiting: false, inView: false };
  films.push(film);
  const src = () => { if (!v.getAttribute("src")) v.src = v.dataset.src; };
  const quiet = () => { v.muted = true; v.loop = true; box.classList.remove("sound"); if (label) label.textContent = "Пусни със звук"; };
  const playQuiet = () => { src(); quiet(); const p = v.play(); if (p && p.catch) p.catch(() => {}); };
  const playLoud = (fromStart) => {
    src();
    for (const o of films) if (o !== film && !o.v.muted) o.quiet();
    film.waiting = false;
    v.muted = false; v.loop = false; box.classList.add("sound"); if (label) label.textContent = "Спри звука";
    const p = v.play();
    const ok = () => { if (fromStart) { try { v.currentTime = 0; } catch { /* goes on from where it is */ } } };
    // refused for the sound: without it until a touch; stopped on the way (it left the screen): nothing to do
    const refused = (err) => {
      const why = err && err.name;
      if (why === "AbortError") return;
      if (why !== "NotAllowedError") { quiet(); return; } // the film did not load
      film.waiting = true;
      if (film.seen) playQuiet(); else quiet();
    };
    if (p && p.then) p.then(ok, refused); else ok();
  };
  film.quiet = quiet;
  film.playLoud = playLoud;
  const start = () => {
    if (reduce) return;
    // it starts once it has stayed on the screen for a moment: a page scrolling past it (a link down to the
    // order) does not give a blip of sound
    let timer = 0;
    const show = (on) => {
      film.seen = on;
      clearTimeout(timer);
      if (!on) { v.pause(); return; }
      timer = setTimeout(() => { if (!film.seen) return; if (wantSound && !film.heard) playLoud(false); else playQuiet(); }, 350);
    };
    // seen: on the screen and not under another block
    film.look = () => { const on = film.inView && !covered(box); if (on !== film.seen) show(on); };
    if (!("IntersectionObserver" in window)) { film.inView = true; film.look(); return; }
    new IntersectionObserver((es) => { for (const e of es) { film.inView = e.isIntersecting; film.look(); } }, { threshold: 0.35 }).observe(box);
  };
  if (document.readyState === "complete") setTimeout(start, 300);
  else addEventListener("load", () => setTimeout(start, 300), { once: true });
  btn.addEventListener("click", () => {
    if (v.muted || v.paused) { remember(false); film.heard = false; try { v.currentTime = 0; } catch { /* from where it is */ } playLoud(false); }
    else { remember(true); film.waiting = false; if (!reduce) playQuiet(); else { quiet(); v.pause(); } }
  });
  // after the whole film with the sound, it goes on quietly
  v.addEventListener("ended", () => { film.heard = true; quiet(); if (!reduce && film.seen) playQuiet(); });
}

// A film can be on the screen and still not be seen: a block that has stopped while the next one comes over it
// (lp-motion.js) keeps its film in place under that block. So while the page scrolls, a film on the screen is
// checked at two points of its seen part: if something that is not the film lies on both, it is covered and stops.
function covered(box) {
  const r = box.getBoundingClientRect();
  const top = Math.max(r.top, 0), bottom = Math.min(r.bottom, innerHeight);
  if (bottom - top < 8) return false; // off the screen: the observer tells that
  const x = r.left + r.width / 2;
  for (const y of [top + (bottom - top) * 0.3, top + (bottom - top) * 0.7]) {
    const el = document.elementFromPoint(x, y);
    if (!el || box.contains(el)) return false;
  }
  return true;
}
let tick = 0;
if (films.length) addEventListener("scroll", () => {
  if (tick) return;
  tick = requestAnimationFrame(() => { tick = 0; for (const f of films) if (f.inView && f.look) f.look(); });
}, { passive: true });

// the first touch of the page: the film on the screen that the browser kept silent gets its sound, from its start
const unlock = (e) => {
  if (!wantSound) return;
  const t = e.target;
  if (t && t.closest && t.closest("[data-vid-sound], a[href]")) return; // its own button, or a link away
  if (e.isTrusted === false) return; // a click made by a script is no touch of the visitor
  if (e.type === "keydown" && /^(Escape|Shift|Control|Alt|Meta|AltGraph|CapsLock|Tab)$/.test(e.key)) return;
  const film = films.find((o) => o.waiting && o.seen && !o.heard);
  if (film) film.playLoud(true);
};
if (films.length) {
  document.addEventListener("click", unlock, true);
  document.addEventListener("keydown", unlock, true);
  // a phone gives no click for a tap on plain text: a touch that did not move is a tap
  let x = 0, y = 0;
  document.addEventListener("touchstart", (e) => { const t = e.changedTouches[0]; x = t.clientX; y = t.clientY; }, { passive: true, capture: true });
  document.addEventListener("touchend", (e) => {
    const t = e.changedTouches[0];
    if (Math.abs(t.clientX - x) < 10 && Math.abs(t.clientY - y) < 10) unlock(e);
  }, { passive: true, capture: true });
}
