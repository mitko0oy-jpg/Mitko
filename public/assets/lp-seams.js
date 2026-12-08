// The transitions between the blocks of a page (the deck pages and the home page; styles at the end of lp.css).
// While the next block comes up the screen, its edge is an arc – a sheet of paper with a gold edge rising over
// the block before it – that flattens into a straight line by the middle of the screen and leaves a thin
// gold thread. The text of the block before it sinks a little, the text of the new one rises a little.
// Every edge of a page has its own shape (SHAPES below, in this order down the page): an arc, a slant, a zigzag
// of cut paper, a peak, a wave, the tab of an index card, stairs … – no two edges of a page look the same.
// It all follows the scroll itself (CSS scroll-driven animations, only transform and opacity), so it is
// only an extra: without support for them, or with "reduce motion", nothing is added and the page is as
// before. A shape is two layers put at the bottom of the block before (not between the blocks: selectors
// that go by neighbours stay as they are). The inner one takes the background of the next block, moved so
// that its glow goes on over the edge without a seam; the outer one is the gold edge.
import { ROOT } from "/assets/eb-root.js";

const root = ROOT || document.body;
const can = typeof CSS !== "undefined" && CSS.supports("(animation-timeline: view()) and (animation-range: entry)")
  && matchMedia("(prefers-reduced-motion: no-preference)").matches;

// the page itself must be what scrolls: inside another scrolling box the timelines would not run
const scrolls = () => {
  for (let el = root.parentElement; el && el !== document.documentElement && el !== document.body; el = el.parentElement) {
    if (!/^(visible|clip)$/.test(getComputedStyle(el).overflowY)) return false;
  }
  return true;
};

const BLOCK = ".ln-hero, .ln-sec, .hm-world, .hm-june, .dzx-unbox, .ln-final";
// the shapes of the edges, in the order they are given out down the page; those in PLAIN need a next block
// of one plain colour (they slide sideways or are narrower than the page, so a glow would not line up)
const SHAPES = ["arc", "slantl", "zig", "peak", "wave", "tab", "valley", "stairs", "scal", "slantr", "book", "sky", "vee", "wave2"];
const PLAIN = new Set(["zig", "scal", "tab"]);
const split = (s) => {
  const out = []; let depth = 0, cur = "";
  for (const ch of s) {
    if (ch === "(") depth++; else if (ch === ")") depth--;
    if (ch === "," && !depth) { out.push(cur.trim()); cur = ""; } else cur += ch;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
};
// the background of the arc: what the block has at its very top, continued upwards
const edgeOf = (sec) => {
  const cs = getComputedStyle(sec), h = sec.offsetHeight;
  const sizes = split(cs.backgroundSize || "auto");
  const layers = [];
  (cs.backgroundImage && cs.backgroundImage !== "none" ? split(cs.backgroundImage) : []).forEach((g, i) => {
    const size = sizes[i % sizes.length] || "auto";
    if (!/^auto( auto)?$/.test(size) || g.startsWith("repeating-")) return; // a tiled pattern: left out
    if (g.startsWith("radial-gradient(")) {
      const m = g.match(/ at ([\d.]+(?:%|px)) ([\d.]+)(%|px)/);
      if (!m) return;
      const y = m[3] === "%" ? (h * parseFloat(m[2])) / 100 : parseFloat(m[2]);
      layers.push(g.replace(m[0], ` at ${m[1]} calc(100% + ${y.toFixed(1)}px)`));
    } else if (g.startsWith("linear-gradient(")) {
      const parts = split(g.slice(16, -1));
      const dir = /^[\d.]+deg$|^to /.test(parts[0]) ? parts.shift() : "180deg";
      if (/^(90|270)deg$|^to (left|right)$/.test(dir)) { layers.push(g); return; } // the same at any height
      const stop = /^(0deg|to top)$/.test(dir) ? parts[parts.length - 1] : /^(180deg|to bottom)$/.test(dir) ? parts[0] : "";
      const color = stop.replace(/\s+-?[\d.]+(%|px)$/, "");
      if (color) layers.push(`linear-gradient(${color},${color})`);
    }
  });
  return { color: cs.backgroundColor, image: layers.join(","), key: `${cs.backgroundColor}|${cs.backgroundImage}` };
};

if (can && scrolls()) {
  const blocks = [...root.querySelectorAll(BLOCK)].filter((el) => !el.parentElement.closest(BLOCK));
  const seams = [];
  const used = new Set();
  blocks.forEach((sec, i) => {
    // the text sinks and rises with the block (not the long scene with the box, it moves by itself)
    if (!sec.matches(".dzx-unbox")) sec.classList.add("fx-sec");
    const prev = sec.previousElementSibling;
    if (!i || !prev || !prev.matches(BLOCK)) return; // the first block, or a ribbon lies on the edge
    const seam = document.createElement("div");
    seam.className = "fx-seam";
    seam.setAttribute("aria-hidden", "true");
    const edge = edgeOf(sec);
    const same = edgeOf(prev).key === edge.key;
    if (!same) {
      // the next shape that has not been used on this page (after the first screen always the small arc)
      const fits = (v) => !used.has(v) && (!edge.image || !PLAIN.has(v));
      if (!SHAPES.some(fits)) used.clear();
      const shape = prev.matches(".ln-hero") ? "arc" : SHAPES.find(fits) || "arc";
      used.add(shape);
      seam.classList.add(`fx-v-${shape}`);
      seam.innerHTML = '<i class="fx-dome fx-dome-gold"></i><i class="fx-dome fx-dome-next"></i>';
    }
    prev.append(seam);
    sec.classList.add("fx-flush");
    if (!same) seams.push([seam.lastElementChild, sec]);
  });
  const paint = () => {
    for (const [dome, sec] of seams) {
      const e = edgeOf(sec);
      dome.style.backgroundColor = e.color;
      dome.style.backgroundImage = e.image || "none";
    }
  };
  paint();
  // the height of a block changes (pictures, fonts, a turned phone): the glow is put in its place again
  let t = 0;
  const again = () => { clearTimeout(t); t = setTimeout(paint, 200); };
  addEventListener("resize", again);
  addEventListener("load", again, { once: true });
}
