// The film in the first screen ([data-vid]: a <video> with data-src and a [data-vid-sound] button; a captions
// track with a [data-vid-cap] line under the film is shown only where a page has that line – the films of
// the decks have their own titles over the picture, so their pages have none) – on the deck pages (lp.js) and on the home page (store-main.js).
// It starts by itself without sound once the page is shown (so it does not slow the first screen), only while
// it is on the screen, with the captions under it. The button plays it from the start with the sound; if the
// browser will not play it with sound, it goes on without sound and the button says so again.
import { ROOT } from "/assets/eb-root.js";

const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;

for (const box of (ROOT || document).querySelectorAll("[data-vid]")) {
  if (box.dataset.vidOn) continue; // a page with two blocks: only one of them wires it
  box.dataset.vidOn = "1";
  const v = box.querySelector("video"), cap = box.querySelector("[data-vid-cap], .ln-vid-cap"), btn = box.querySelector("[data-vid-sound]");
  if (!v || !btn) continue;
  const label = btn.querySelector("span");
  const tr = v.textTracks && v.textTracks[0];
  if (tr && cap) {
    tr.mode = "hidden";
    tr.addEventListener("cuechange", () => {
      const c = tr.activeCues && tr.activeCues[0];
      cap.textContent = "";
      if (c) { const s = document.createElement("span"); s.textContent = c.text.replace(/\s*\n\s*/g, " "); cap.append(s); }
    });
  }
  const quiet = () => { v.muted = true; v.loop = true; box.classList.remove("sound"); if (label) label.textContent = "Пусни със звук"; };
  const play = () => {
    if (!v.getAttribute("src")) v.src = v.dataset.src;
    const p = v.play();
    if (p && p.catch) p.catch(() => { if (!v.muted) { quiet(); play(); } });
  };
  let seen = false;
  const start = () => {
    if (reduce) return;
    if (!("IntersectionObserver" in window)) { seen = true; play(); return; }
    new IntersectionObserver((es) => { for (const e of es) { seen = e.isIntersecting; if (seen) play(); else v.pause(); } }, { threshold: 0.35 }).observe(box);
  };
  if (document.readyState === "complete") setTimeout(start, 300);
  else addEventListener("load", () => setTimeout(start, 300), { once: true });
  btn.addEventListener("click", () => {
    if (v.muted || v.paused) { v.muted = false; v.loop = false; v.currentTime = 0; box.classList.add("sound"); if (label) label.textContent = "Спри звука"; play(); }
    else { quiet(); if (!reduce) play(); else v.pause(); }
  });
  // after the whole film with the sound, it goes on quietly
  v.addEventListener("ended", () => { quiet(); if (!reduce && seen) play(); });
}
