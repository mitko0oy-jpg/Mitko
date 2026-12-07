// The ДЗИ page (edubel.bg/dzi-literatura): two small interactive blocks.
// [data-anat] – a real card with its parts lit up: the list, the arrows (on phones) or a tap on the card
//   picks a part; its data-face says on which side of the card it is, data-box where (left, top, width,
//   height in % of the card).
// [data-quiz] – one question of a self-check card: a tap on an answer shows if it is right and why
//   (data-why), then „Опитай пак“ starts over.
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

for (const box of $$("[data-anat]")) {
  const stage = $(".dz-stage", box);
  const hl = $(".dz-hl", box);
  const num = $(".dz-hl-n", box);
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
    for (const b of sides) b.setAttribute("aria-pressed", String(b.dataset.face === z.dataset.face));
    Object.assign(hl.style, { left: `${x}%`, top: `${y}%`, width: `${w}%`, height: `${h}%` });
    num.textContent = i + 1;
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
  show(0);
}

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
