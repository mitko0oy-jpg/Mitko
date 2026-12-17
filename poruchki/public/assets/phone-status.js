import { esc, when } from "./app.js";

const tones = {
  red: "#991b1b;background:#fee2e2",
  amber: "#854d0e;background:#fef3c7",
  green: "#166534;background:#dcfce7",
  gray: "#475569;background:#f1f5f9",
};
const states = {
  invalid_format: ["red", "Грешен формат", "Провери кода на държавата и броя на цифрите."],
  invalid: ["red", "Невалиден номер", "Според проверката в мобилната мрежа номерът е невалиден."],
  absent: ["amber", "Недостъпен телефон", "Възможно е телефонът да е изключен или извън обхват."],
  valid: ["green", "Валиден номер", "Мрежата потвърждава номера. Самоличността на клиента остава непроверена."],
  pending: ["amber", "Проверява се", "Изчакваме отговора на Mobica."],
  unknown: ["gray", "Няма резултат", "Не е ясно дали номерът е валиден."],
  unavailable: ["gray", "Няма връзка с HLR", "Услугата за проверка е недостъпна."],
  missing: ["amber", "Липсва телефон", "Добави телефон за връзка с клиента."],
  landline: ["gray", "Стационарен номер", "HLR проверява само мобилни номера."],
  unchecked: ["gray", "Само формат", "Няма резултат от проверка в мобилната мрежа."],
};
function badge([tone, label, meaning]) {
  return `<span title="${meaning}" style="display:inline-block;color:${tones[tone]};border-radius:5px;padding:2px 6px;font-size:12px;line-height:1.35;font-weight:600;white-space:normal">${label}</span>`;
}

const legend = `<details class="small" style="margin-top:5px"><summary style="cursor:pointer">Какво означават цветовете?</summary>
  ${Object.values(states).map(s => `<div style="margin-top:6px">${badge(s)} ${s[2]}</div>`).join("")}
</details>`;

export function phoneHtml(o, { detail = false, number = o.phone, limited = false } = {}) {
  const check = o.phoneCheck;
  const state = check && Object.hasOwn(states, check.status) ? states[check.status] : null;
  const danger = state?.[0] === "red" ? ' style="color:#991b1b;background:#fee2e2;font-weight:700;border-radius:4px;padding:1px 3px"' : "";
  const phone = o.phone ? `<a href="tel:${esc(o.phone)}"${danger}>${esc(number)}</a>` : detail ? "–" : "";
  if (!state || (!detail && check.status === "unchecked")) return phone;
  const at = detail && check.at && Number.isFinite(Date.parse(check.at)) ? `<span class="muted small">${esc(when(check.at))}</span>` : "";
  const marked = `<span style="display:inline-flex;flex-direction:column;align-items:flex-start;gap:3px;vertical-align:middle">${phone}${badge(state)}${at}</span>`;
  if (!detail) return marked;
  let control = "";
  if (check.status === "pending") {
    control = '<button type="button" class="btn sm" id="phoneStatusRefresh">Обнови резултата</button>';
  } else if (!limited && check.canCheck === true && check.revision && Number.isFinite(check.price) && check.price >= 0 && o.phone) {
    control = '<button type="button" class="btn sm" id="phoneCheck">Провери в мрежата (HLR)</button>';
  } else if (check.status === "unchecked") {
    control = '<span class="muted small">Проверен е само форматът. Няма активна HLR проверка.</span>';
  }
  return `${marked}${control ? `<div style="margin-top:5px">${control}</div>` : ""}${legend}`;
}
