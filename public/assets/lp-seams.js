// The transitions between the blocks of a page (the deck pages and the home page; styles at the end of lp.css).
// Between two blocks there is a tall band. While it comes up the screen, three sheets rise in it one after
// another – a dark one, a gold one, and last the paper of the next block – each cut to the shape of that edge.
// Every edge of a page is its own scene (SCENES below, in this order down the page): a wave that drifts
// sideways, cards that stand up one by one, a slant that slides in from the side, books on a shelf, a peak,
// big teeth of cut paper, two doors that close, the tabs of a card index … – no two edges of a page are the
// same. When the sheets have settled the edge keeps its shape, with a gold and a dark line along it. What is
// in the next block comes in after the band (it fades in and rises, grows, or slides in from a side – a
// different way for each block), and what is in the block before sinks a little.
// It all follows the scroll itself (CSS scroll-driven animations, only transform and opacity), so it is
// only an extra: without support for them, or with "reduce motion", nothing is added and the page is as
// before. A band is put at the bottom of the block before (not between the blocks: selectors that go by
// neighbours stay as they are), in room added under its text, so at rest it covers nothing. Its last sheet
// takes the background of the next block, moved so that the glow of that block goes on over the edge.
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
// the scenes of the edges, in the order they are given out down the page
const SCENES = ["wave", "flip", "slantl", "shelf", "peak", "zig", "doors", "valley", "tabs", "wave2", "slantr", "book", "scal", "vee", "arc"];
// made of several pieces, each with its own background: the next block must be one plain colour
const PIECES = new Set(["flip", "shelf", "doors", "tabs"]);
// their sheets are wider than the band and drift sideways: the next block must have a colour of its own
const DRIFT = new Set(["wave", "wave2", "zig", "scal"]);
// the books on the shelf: how tall each is (% of the band) and the order in which they rise
const BOOKS = [[62, 3], [86, 0], [72, 6], [100, 2], [58, 8], [92, 1], [76, 5], [96, 7], [66, 4]];

const split = (s) => {
  const out = []; let depth = 0, cur = "";
  for (const ch of s) {
    if (ch === "(") depth++; else if (ch === ")") depth--;
    if (ch === "," && !depth) { out.push(cur.trim()); cur = ""; } else cur += ch;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
};
const nums = (c) => (c.match(/[\d.]+/g) || []).map(Number);
// the background of the last sheet: what the block has at its very top, continued upwards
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
      layers.push(g.replace(m[0], ` at ${m[1]} calc(100% + ${(y - 3).toFixed(1)}px)`)); // the sheet ends 3px below the edge
    } else if (g.startsWith("linear-gradient(")) {
      const parts = split(g.slice(16, -1));
      const dir = /^[\d.]+deg$|^to /.test(parts[0]) ? parts.shift() : "180deg";
      if (/^(90|270)deg$|^to (left|right)$/.test(dir)) { layers.push(g); return; } // the same at any height
      const stop = /^(0deg|to top)$/.test(dir) ? parts[parts.length - 1] : /^(180deg|to bottom)$/.test(dir) ? parts[0] : "";
      const color = stop.replace(/\s+-?[\d.]+(%|px)$/, "");
      if (color) layers.push(`linear-gradient(${color},${color})`);
    }
  });
  const c = nums(cs.backgroundColor), t = nums(cs.color);
  return {
    color: cs.backgroundColor, image: layers.join(","), key: `${cs.backgroundColor}|${cs.backgroundImage}`,
    solid: c.length < 4 || c[3] === 1, // a colour of its own under the glow
    dark: (0.2126 * t[0] + 0.7152 * t[1] + 0.0722 * t[2]) / 255 > 0.6, // light text: a dark block
  };
};

const sheet = (cls) => `<i class="fx-l fx-l-${cls}"></i>`;
const SHEETS = sheet("acc") + sheet("gold") + sheet("next");
const build = {
  flip: () => sheet("acc") + sheet("gold")
    + Array.from({ length: 8 }, (_, k) => `<i class="fx-bit fx-strip fx-paint" style="--k:${k}"></i>`).join(""),
  shelf: () => BOOKS.map(([h, d], k) => `<i class="fx-bit fx-bar fx-paint" style="--k:${k};--d:${d};--bh:${h}%"></i>`).join(""),
  doors: () => ["acc", "gold", "next"].map((c) => `<i class="fx-l fx-l-${c} fx-door fx-door-l"></i><i class="fx-l fx-l-${c} fx-door fx-door-r"></i>`).join(""),
  tabs: () => '<i class="fx-bit fx-tab fx-tab-1"></i><i class="fx-bit fx-tab fx-tab-2"></i><i class="fx-bit fx-tab fx-tab-3 fx-paint"></i>' + SHEETS,
};

if (can && scrolls()) {
  const blocks = [...root.querySelectorAll(BLOCK)].filter((el) => !el.parentElement.closest(BLOCK));
  const seams = [];
  const used = new Set();
  let n = 0;
  blocks.forEach((sec, i) => {
    // what is in the block comes in and sinks with it (not the long scene with the box, it moves by itself)
    if (!sec.matches(".dzx-unbox")) {
      sec.classList.add("fx-sec");
      if (i) sec.classList.add(`fx-in-${(n++ % 4) + 1}`);
      // its parts that lie in the flow of the page and do not move by themselves (not a drawing laid over the block)
      for (const part of sec.children) {
        const cs = getComputedStyle(part);
        if (/^(static|relative)$/.test(cs.position) && cs.animationName === "none" && cs.transform === "none") part.classList.add("fx-part");
      }
    }
    const prev = sec.previousElementSibling;
    if (!i || !prev || !prev.matches(BLOCK)) return; // the first block, or a ribbon lies on the edge
    const seam = document.createElement("div");
    seam.className = "fx-seam";
    seam.setAttribute("aria-hidden", "true");
    const edge = edgeOf(sec);
    const same = edgeOf(prev).key === edge.key;
    if (same) seam.classList.add("fx-same");
    else {
      // the next scene that has not been used on this page and fits the next block (after the first screen the arc)
      const fits = (v) => !used.has(v) && (!PIECES.has(v) || (!edge.image && edge.solid)) && (!DRIFT.has(v) || edge.solid);
      if (!SCENES.some(fits)) used.clear();
      const scene = (prev.matches(".ln-hero") && fits("arc") ? "arc" : SCENES.find(fits)) || "peak";
      used.add(scene);
      seam.classList.add(`fx-v-${scene}`);
      seam.innerHTML = (build[scene] || (() => SHEETS))();
    }
    prev.append(seam);
    sec.classList.add("fx-flush");
    seams.push([seam, prev, sec, same]);
  });
  const paint = () => {
    for (const [seam, prev, sec, same] of seams) {
      const e = edgeOf(sec);
      seam.style.setProperty("--fx-next", e.solid || e.image ? e.color : "transparent");
      seam.style.setProperty("--fx-next-img", e.image || "none");
      if (same) continue;
      // the dark sheet: the dark colour of the page between two light blocks, burgundy next to a dark one
      seam.style.setProperty("--fx-acc", e.dark || edgeOf(prev).dark ? "var(--bur, #7E1F2B)" : "var(--night, #0A1D16)");
      // the room for the band under the text of the block before: its own padding (measured without the room) and the band
      // (the band is a whole number of pixels tall, so no hairline of the block before shows under it)
      prev.classList.remove("fx-pre");
      const pb = Math.round(parseFloat(getComputedStyle(prev).paddingBottom) || 0);
      prev.style.setProperty("--fx-h", `${Math.round(Math.min(156, Math.max(84, innerWidth * 0.24)))}px`);
      prev.style.setProperty("--fx-pb", `${pb}px`);
      prev.style.setProperty("--fx-lap", `${Math.min(20, pb)}px`);
      prev.classList.add("fx-pre");
    }
  };
  paint();
  // the height of a block changes (pictures, fonts, a turned phone): the glow and the room are put in place again
  let t = 0, w = innerWidth;
  const again = () => { clearTimeout(t); t = setTimeout(paint, 200); };
  addEventListener("resize", () => { if (innerWidth !== w) { w = innerWidth; again(); } });
  addEventListener("load", again, { once: true });
}
