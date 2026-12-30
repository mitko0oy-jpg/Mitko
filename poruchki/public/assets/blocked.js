// „Блокирай клиента“: from an order (the button there and ⋮ in the list) and the list in Настройки.
import { api, esc, num, when } from "./app.js";

export const KIND = { email: "Имейл", phone: "Телефон", name: "Име" };
const shown = (b) => (b.kind === "phone" ? `…${b.value}` : b.value);
/** What happened to the orders that were still open. */
export const doneText = (r) =>
  [r.refused ? `отказани и архивирани поръчки: ${num(r.refused)}` : "", r.hidden ? `скрити колички: ${num(r.hidden)}` : ""].filter(Boolean).join(", ");

function dialog() {
  let d = document.getElementById("blockDialog");
  if (!d) {
    d = document.createElement("dialog");
    d.id = "blockDialog";
    d.className = "modal";
    d.style.width = "min(480px, calc(100vw - 24px))";
    document.body.append(d);
  }
  return d;
}

/** Resolves to true when the list was changed. */
export async function openBlock(orderId) {
  const data = await api(`/api/blocked?order=${orderId}`);
  const { order, matched, can } = data;
  const d = dialog();
  return new Promise((resolve) => {
    let changed = false;
    d.onclose = () => resolve(changed);
    const isOn = (k) => matched.some((m) => m.kind === k);
    const line = (k, on, hint = "") =>
      can[k] && !isOn(k)
        ? `<label class="chk"><input type="checkbox" name="${k}" ${on ? "checked" : ""}> <span>${KIND[k]}: <b>${esc(order[k])}</b>${hint ? `<br><span class="muted small">${hint}</span>` : ""}</span></label>`
        : "";
    const free = ["phone", "email", "name"].some((k) => can[k] && !isOn(k));
    d.innerHTML = `
      <div class="mh"><div><h2>Блокирай клиента</h2><div class="muted small">${esc(order.name || order.phone)}</div></div>
        <button class="iconbtn" type="button" data-close aria-label="Затвори">✕</button></div>
      <form class="mb" id="blockForm">
        ${matched.length ? `<div class="note">Вече е блокиран по: ${matched.map((m) => `${KIND[m.kind].toLowerCase()} ${esc(shown(m))}`).join(", ")}.</div>` : ""}
        ${free ? `<div class="small">Блокирай по:</div>
        ${line("phone", true)}${line("email", true)}${line("name", false, "Спира всеки с това име – само за измислени имена.")}
        <p class="muted small" style="margin:0">Поръчките му, които още не са изпратени, и следващите стават „Отказана“ и отиват в архива, а количките му се скриват: без обаждане, SMS и товарителница и без да влизат в числата. Самият сайт остава отворен за него.</p>` : ""}
        <div class="err small" role="alert"></div>
      </form>
      <div class="mf">${matched.length ? `<button class="btn mfleft" type="button" id="unblock">Отблокирай</button>` : ""}
        <button class="btn" type="button" data-close>Затвори</button>${free ? `<button class="btn danger" form="blockForm">Блокирай</button>` : ""}</div>`;
    const err = d.querySelector(".err");
    const run = async (fn) => {
      const all = d.querySelectorAll("button, input");
      all.forEach((b) => (b.disabled = true));
      err.textContent = "";
      try {
        await fn();
        changed = true;
        d.close();
      } catch (e) {
        err.textContent = e.message;
        all.forEach((b) => (b.disabled = false));
      }
    };
    d.querySelectorAll("[data-close]").forEach((b) => (b.onclick = () => d.close()));
    d.querySelector("#blockForm").onsubmit = (e) => {
      e.preventDefault();
      const kinds = [...e.target.querySelectorAll("input:checked")].map((i) => i.name);
      run(() => api("/api/blocked", { method: "POST", body: { order: orderId, kinds } }));
    };
    const un = d.querySelector("#unblock");
    if (un)
      un.onclick = () =>
        run(async () => {
          for (const m of matched) await api("/api/blocked/remove", { method: "POST", body: { kind: m.kind, value: m.value } });
        });
    if (!d.open) d.showModal();
  });
}

/** The card in Настройки: the list, adding by hand, „Махни“. */
export async function mountBlocked(card, say) {
  const form = card.querySelector("form");
  const box = card.querySelector("[data-list]");
  const draw = (list) => {
    box.innerHTML = list.length
      ? `<div class="scroll"><table class="tbl"><tbody>${list
          .map(
            (b, i) => `<tr><td class="muted small">${KIND[b.kind]}</td><td style="overflow-wrap:anywhere"><b>${esc(shown(b))}</b><div class="muted small">${when(b.at)}${b.by ? ` · ${esc(b.by)}` : ""}</div></td>
              <td class="r"><button type="button" class="btn sm" data-i="${i}" aria-label="Махни ${esc(shown(b))} от списъка">Махни</button></td></tr>`,
          )
          .join("")}</tbody></table></div>`
      : `<div class="muted small">Няма блокирани клиенти.</div>`;
    box.querySelectorAll("[data-i]").forEach((btn) => {
      btn.onclick = async () => {
        const b = list[Number(btn.dataset.i)];
        btn.disabled = true;
        try {
          draw((await api("/api/blocked/remove", { method: "POST", body: { kind: b.kind, value: b.value } })).list);
          say(`${KIND[b.kind]} ${shown(b)} вече не е в списъка. Отказаните досега поръчки остават в архива.`);
        } catch (e) {
          say(e.message, false);
          btn.disabled = false;
        }
      };
    });
  };
  form.onsubmit = async (e) => {
    e.preventDefault();
    const btn = form.querySelector("button");
    btn.disabled = true;
    try {
      const r = await api("/api/blocked", { method: "POST", body: { items: [{ kind: form.kind.value, value: form.value.value }] } });
      form.value.value = "";
      draw(r.list);
      const what = doneText(r);
      say(`Блокирано.${what ? ` ${what[0].toUpperCase()}${what.slice(1)}.` : ""}`);
    } catch (e2) {
      say(e2.message, false);
    } finally {
      btn.disabled = false;
    }
  };
  draw((await api("/api/blocked")).list);
}
