// How things come in on the deck pages and the home page while they are read (styles in lp.css), in the manner
// of the themes of the big online shops. The blocks themselves are not touched – their look, their edges and
// their order stay as designed; only what is in a block comes in as it reaches the screen: once, quickly (about
// half a second), and those that come together come one after another, in the order they are read – the small
// line over a heading, the heading, its text; the cards of a row; the steps of a list. A heading rises from
// behind its own lower edge, a picture settles from a little bigger, the rest rises a little and clears.
// The pages mark some parts themselves (data-rv); here those are split into their pieces and the rest of each
// block is marked too, by a few plain rules (mark below). When a thing is in, its mark is taken off, so it is
// again exactly what it was.
// Between two blocks (cover below, 9.12.2026): when the end of a block is half-way up the screen it stops, and
// the next block comes up over it. Nothing is drawn there and no block changes.
// Not marked: the first screen (only its row of numbers), the long scene with the box, and the order block –
// whoever comes to order sees everything at once. A strip that scrolls sideways comes in as one, so nothing in
// it is missing while it is swiped. With "reduce motion" or without IntersectionObserver nothing is hidden.
import { ROOT } from "/assets/eb-root.js";

const root = ROOT || document.body;
const BLOCK = ".ln-hero, .ln-sec, .hm-world, .hm-june, .dzx-unbox, .ln-final";
const STEP = 70, MAX = 4; // the pause between two things that come in together (ms), and how many pauses at most
const alpha = (c) => { const n = c.match(/[\d.]+/g) || []; return n.length < 4 ? (c === "transparent" ? 0 : 1) : +n[3]; };

/* ---------- a block stops, the next one comes over it ---------- */
// Between two blocks nothing is drawn. When the end of a block is half-way up the screen the block stops, and the
// next block – its own colour, its own edge, exactly as designed – comes up over it; a soft shade falls on the
// block that is being covered. Then both go on as always. It follows the scroll itself (a CSS scroll-driven
// animation of transform and opacity), so it is only an extra: without support for it, or with "reduce motion",
// nothing is added. Only where the next block has a background of its own that covers what is under it.
const covers = (cs) => alpha(cs.backgroundColor) === 1
  || (cs.backgroundImage !== "none" && !/rgba\([^)]*,\s*0?\.\d+\)|rgba\([^)]*,\s*0\)|transparent/.test(cs.backgroundImage.slice(cs.backgroundImage.lastIndexOf("gradient("))));
function cover(blocks) {
  if (typeof CSS === "undefined" || !CSS.supports("(animation-timeline: view()) and (animation-range: entry)")) return;
  for (let el = root.parentElement; el && el !== document.documentElement && el !== document.body; el = el.parentElement) {
    if (!/^(visible|clip)$/.test(getComputedStyle(el).overflowY)) return; // the page itself must be what scrolls
  }
  blocks.forEach((sec, i) => {
    const prev = sec.previousElementSibling;
    if (!i || !prev || !prev.matches(BLOCK) || !covers(getComputedStyle(sec))) return;
    prev.classList.add("fx-hold");
    const shade = document.createElement("i");
    shade.className = "fx-shade";
    shade.setAttribute("aria-hidden", "true");
    prev.append(shade);
    sec.classList.add("fx-over");
  });
}

/* ---------- things come in ---------- */
const NEVER = "script,style,template,dialog,canvas,svg,br,hr,input,select,textarea,noscript";
// never taken apart: a thing that is one piece to the eye, or that works by itself
const WHOLE = "a,button,p,h1,h2,h3,h4,li,figure,picture,details,summary,label,table,video,blockquote,[data-vid],[data-bundle],.dz-anat,.dzx-ring";
const boxed = (cs) => alpha(cs.backgroundColor) > 0 || cs.backgroundImage !== "none" || cs.boxShadow !== "none"
  || parseFloat(cs.borderTopWidth) > 0 || parseFloat(cs.borderLeftWidth) > 0;
const scrolls = (cs) => /auto|scroll/.test(cs.overflowX) || /auto|scroll/.test(cs.overflowY);
// it can come in: it lies in the flow of the page and has no movement or look of its own that the mark would undo
const usable = (el, cs, had) => cs.display !== "none" && cs.visibility !== "hidden" && /^(static|relative)$/.test(cs.position)
  && cs.animationName === "none" && !el.matches(NEVER) && (had || (cs.transform === "none" && cs.opacity === "1"));
// something inside is placed by a box further out (or by the screen): moving el would move it too
const loose = (el) => {
  for (const d of el.getElementsByTagName("*")) {
    const p = getComputedStyle(d).position;
    if (p === "fixed" || (p === "absolute" && d.offsetParent && !el.contains(d.offsetParent))) return true;
  }
  return false;
};
// a group with no look of its own (not a card, not a strip that scrolls) of 2–12 parts: its parts come in, not it
const group = (el, cs, depth) => {
  const kids = el.children;
  if (depth > 2 || kids.length < 2 || kids.length > 12 || el.matches(WHOLE) || scrolls(cs)) return false;
  if (boxed(cs) && !el.matches("header")) return false;
  for (const k of kids) if (/^inline/.test(getComputedStyle(k).display) && !k.matches("img,picture,a.ln-btn")) return false; // words, not parts
  return true;
};
const kind = (el) => (/^H[1-4]$/.test(el.tagName) ? "t"
  : el.matches("img,picture,figure,video") || (el.children.length === 1 && !el.textContent.trim() && el.firstElementChild.matches("img,picture,video")) ? "m" : "");

function comeIn(blocks) {
  const units = [];
  const mark = (el, depth) => {
    const cs = getComputedStyle(el), had = el.hasAttribute("data-rv");
    if (!usable(el, cs, had)) return;
    // a strip that scrolls: as one, with all that is in it (marks inside it would wait for a swipe)
    if (scrolls(cs)) for (const d of el.querySelectorAll("[data-rv]")) d.removeAttribute("data-rv");
    // marked parts lie inside: go on to them; a group: its parts
    else if ((!had && el.querySelector("[data-rv]")) || group(el, cs, depth)) {
      if (had) el.removeAttribute("data-rv");
      for (const k of [...el.children]) mark(k, depth + 1);
      return;
    }
    if (!had && cs.position === "static" && loose(el)) return;
    el.setAttribute("data-rv", kind(el));
    units.push(el);
  };
  for (const sec of blocks) {
    if (sec.matches(".dzx-unbox, #poruchka")) continue;
    if (sec.matches(".ln-hero")) { const st = sec.querySelector(":scope > .ln-stats"); if (st) mark(st, 0); continue; }
    for (const part of [...sec.children]) {
      if (part.matches("div.ln-wrap")) for (const k of [...part.children]) mark(k, 0);
      else mark(part, 0);
    }
  }
  // the marks the pages put outside the blocks (none today) come in too
  for (const el of root.querySelectorAll("[data-rv]")) if (!units.includes(el)) units.push(el);

  const done = (el) => { el.removeAttribute("data-rv"); el.classList.remove("in"); el.style.removeProperty("--rv-d"); };
  const io = new IntersectionObserver((es) => {
    const now = [];
    for (const e of es) {
      if (e.isIntersecting) now.push(e);
      else if (e.boundingClientRect.bottom <= 0) { io.unobserve(e.target); done(e.target); } // already passed: as it is
    }
    // those that come together: from the top down, from the left to the right, one after another
    now.sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top || a.boundingClientRect.left - b.boundingClientRect.left);
    now.forEach((e, i) => {
      const el = e.target, wait = Math.min(i, MAX) * STEP;
      io.unobserve(el);
      el.style.setProperty("--rv-d", `${wait}ms`);
      el.classList.add("in");
      setTimeout(done, wait + 1100, el);
    });
  }, { rootMargin: "0px 0px -8% 0px", threshold: 0.05 });
  units.forEach((el) => io.observe(el));
}

export function motion(reduce) {
  const blocks = [...root.querySelectorAll(BLOCK)].filter((el) => !el.parentElement.closest(BLOCK));
  if (!reduce) cover(blocks);
  if (reduce || !("IntersectionObserver" in window)) {
    for (const el of root.querySelectorAll("[data-rv]")) el.removeAttribute("data-rv");
    return;
  }
  comeIn(blocks);
}
