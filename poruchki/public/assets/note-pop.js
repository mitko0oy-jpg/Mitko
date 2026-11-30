// The order's note opens in a small card under the ✎ (like Middleware's note popover), not in the browser's
// „… says“ window: a text box with the note, a blue ✓ to save and × to close. An emptied box removes the note.
// Ctrl/⌘ + Enter saves, Esc or a click outside closes without saving.
import { api } from "./app.js";

const CHECK = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>`;

const pop = document.createElement("div");
pop.className = "notepop";
pop.setAttribute("role", "dialog");
pop.setAttribute("aria-label", "Бележка към поръчката");
pop.hidden = true;
pop.innerHTML = `<span class="arrow" aria-hidden="true"></span>
  <textarea rows="6" maxlength="1000" aria-label="Бележка към поръчката" placeholder="Бележка към поръчката…"></textarea>
  <div class="np-err" role="alert" hidden></div>
  <div class="np-bar">
    <button type="button" class="np-save" title="Запази (Ctrl + Enter)" aria-label="Запази бележката">${CHECK}</button>
    <button type="button" class="np-close" title="Затвори (Esc)" aria-label="Затвори">×</button>
  </div>`;
document.body.append(pop);
const box = pop.querySelector("textarea");
const err = pop.querySelector(".np-err");
const saveBtn = pop.querySelector(".np-save");
let anchor = null;
let current = null; // { id, note, done }
let busy = false;

export function closeNotePop() {
  if (pop.hidden) return;
  pop.hidden = true;
  anchor?.setAttribute("aria-expanded", "false");
  anchor = null;
  current = null;
}

function place() {
  if (!anchor || !anchor.isConnected) return closeNotePop();
  const r = anchor.getBoundingClientRect();
  const w = pop.offsetWidth;
  const h = pop.offsetHeight;
  // The card starts a little left of the ✎ and opens to the right (like Middleware); near the right edge it moves left.
  const left = Math.max(8, Math.min(innerWidth - w - 8, r.left - 20));
  const below = r.bottom + 12 + h <= innerHeight || r.top - h - 12 < 8;
  pop.style.left = `${left}px`;
  pop.style.top = `${below ? r.bottom + 12 : r.top - h - 12}px`;
  pop.classList.toggle("up", !below);
  pop.querySelector(".arrow").style.left = `${Math.max(16, Math.min(w - 16, r.left + r.width / 2 - left))}px`;
}

async function save() {
  if (!current || busy) return;
  const text = box.value.trim();
  if (text === (current.note || "").trim()) return closeNotePop();
  busy = true;
  saveBtn.disabled = true;
  err.hidden = true;
  try {
    const order = await api(`/api/orders/${current.id}/note`, { method: "POST", body: { text } });
    const done = current.done;
    const a = anchor;
    closeNotePop();
    a?.focus();
    done?.(order);
  } catch (e) {
    err.textContent = e.message;
    err.hidden = false;
  } finally {
    busy = false;
    saveBtn.disabled = false;
  }
}

saveBtn.onclick = save;
pop.querySelector(".np-close").onclick = () => {
  const a = anchor;
  closeNotePop();
  a?.focus();
};
box.addEventListener("keydown", (e) => {
  if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
    e.preventDefault();
    save();
  }
});
document.addEventListener("keydown", (e) => {
  if (pop.hidden || e.key !== "Escape") return;
  const a = anchor;
  closeNotePop();
  a?.focus();
});
// A click outside closes it (the ✎ itself toggles it in openNotePop).
document.addEventListener("mousedown", (e) => {
  if (pop.hidden || pop.contains(e.target) || anchor?.contains(e.target)) return;
  closeNotePop();
});
// Follows the ✎ when the page or the table scrolls, instead of staying where it was.
addEventListener("scroll", () => !pop.hidden && place(), { passive: true, capture: true });
addEventListener("resize", () => !pop.hidden && place());

/**
 * Opens the note of order `o` ({ id, note }) under the button `btn`; `done(order)` gets the order back after a save.
 */
export function openNotePop(o, btn, done) {
  if (!o || !btn) return;
  if (anchor === btn && !pop.hidden) return closeNotePop();
  closeNotePop();
  current = { id: o.id, note: o.note || "", done };
  anchor = btn;
  btn.setAttribute("aria-expanded", "true");
  box.value = o.note || "";
  err.hidden = true;
  pop.hidden = false;
  place();
  box.focus();
  box.setSelectionRange(box.value.length, box.value.length);
}
