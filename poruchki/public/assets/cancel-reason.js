// „✕ Откажи“: why the order is refused – from a list, so „Защо се отказват поръчките“ (Настройки) can count it.
// Returns the reason ("" = without one) or null when closed without refusing.
import { esc } from "./app.js";

export const REASONS = ["Няма връзка с клиента", "Клиентът се отказа", "Дублирана поръчка", "Грешни данни", "Некоректен клиент", "Няма наличност", "Тестова поръчка"];

export function askReason(o = {}) {
  return new Promise((done) => {
    const d = document.createElement("dialog");
    d.className = "modal";
    d.style.width = "min(440px, calc(100vw - 24px))";
    d.setAttribute("aria-labelledby", "crTitle");
    d.innerHTML = `<form method="dialog" style="display:contents">
      <div class="mh"><h2 id="crTitle">Откажи поръчка${o.order_no ? ` № ${esc(o.order_no)}` : ""}</h2></div>
      <div class="mb"><fieldset style="border:0;margin:0;padding:0;display:grid;gap:4px"><legend class="small muted" style="margin-bottom:6px">Защо се отказва?</legend>
        ${REASONS.map((r) => `<label class="chk"><input type="radio" name="r" value="${esc(r)}"> ${esc(r)}</label>`).join("")}
        <label class="chk"><input type="radio" name="r" value="*"> Друго</label>
        <input name="other" maxlength="200" aria-label="Друга причина" placeholder="Напиши причината" hidden></fieldset></div>
      <div class="mf"><button class="btn" type="button" data-close>Затвори</button><button class="btn danger" value="ok">✕ Откажи поръчката</button></div></form>`;
    document.body.append(d);
    const f = d.querySelector("form");
    f.addEventListener("change", () => {
      const other = f.elements.r.value === "*";
      f.elements.other.hidden = !other;
      if (other) f.elements.other.focus();
    });
    d.querySelector("[data-close]").onclick = () => d.close("");
    d.addEventListener("close", () => {
      const v = f.elements.r.value;
      const reason = v === "*" ? f.elements.other.value.trim() : v;
      const ok = d.returnValue === "ok";
      d.remove();
      done(ok ? reason : null);
    });
    d.returnValue = "";
    d.showModal();
  });
}
