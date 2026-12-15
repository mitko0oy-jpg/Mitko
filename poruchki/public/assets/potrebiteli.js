// People of the company, like Middleware: list, add, change role or password, remove.
import { api, esc, num, shell, when } from "./app.js";

const $ = (id) => document.getElementById(id);
const me = await shell("potrebiteli");
let users = [];
let shops = [];

const ROLE = { admin: "Собственик", staff: "Служител", partner: "Външна фирма" };
const shopName = (id) => shops.find((x) => x.id === id)?.label || id;
const ICON = {
  edit: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16v4z"/></svg>`,
  del: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/></svg>`,
};
const initials = (n) => String(n || "?").trim().split(/\s+/).map((w) => w[0]).slice(0, 2).join("").toUpperCase();
function say(text, ok = true) {
  $("msg").innerHTML = text ? `<div class="note ${ok ? "" : "err"}">${esc(text)}</div>` : "";
}

function render() {
  const q = $("q").value.trim().toLowerCase();
  $("count").textContent = `${num(users.length)} ${users.length === 1 ? "човек" : "души"}`;
  const list = users.filter((u) => !q || `${u.name} ${u.email}`.toLowerCase().includes(q));
  $("table").innerHTML = `<thead><tr><th>Име</th><th>Вход</th><th>Роля</th><th>Последно влизане</th><th>Добавен</th><th></th></tr></thead><tbody>${list
    .map(
      (u) => `<tr>
      <td><div class="shopcell"><span class="avatar">${esc(initials(u.name))}</span><b>${esc(u.name || "–")}</b>${u.email === me.email ? `<span class="sub">(ти)</span>` : ""}</div></td>
      <td>${esc(u.email)}</td>
      <td><span class="rolepill ${u.role}">${ROLE[u.role] || u.role}</span>${u.owner ? `<div class="sub">основател</div>` : ""}${
        u.role === "partner" && u.shops ? `<div class="sub">вижда: ${u.shops.map((x) => esc(shopName(x))).join(", ")}</div>` : ""
      }</td>
      <td>${u.last_login ? esc(when(u.last_login)) : `<span class="sub">още не е влизал</span>`}</td>
      <td>${esc(when(u.created_at))}</td>
      <td class="acts"><div class="actsin">
        <button class="iconbtn" title="Промени" aria-label="Промени ${esc(u.name)}" data-edit="${u.id}">${ICON.edit}</button>
        ${u.owner || u.email === me.email ? "" : `<button class="iconbtn warnbtn" title="Махни достъпа" aria-label="Махни достъпа на ${esc(u.name)}" data-del="${u.id}">${ICON.del}</button>`}
      </div></td>
    </tr>`,
    )
    .join("")}</tbody>`;
}

async function load() {
  const s = await api("/api/settings");
  users = s.users;
  shops = s.shops || [];
  render();
}

function dialog(u) {
  const d = $("dlg");
  const edit = Boolean(u);
  const self = edit && (u.email === me.email || u.owner);
  const mine = new Set(u?.shops || []);
  d.innerHTML = `<form method="dialog" class="mh"><h2>${edit ? esc(u.name || u.email) : "Нов човек"}</h2><button class="iconbtn" value="close" aria-label="Затвори">✕</button></form>
    <form class="mb" id="uForm" autocomplete="off">
      <label>Име<input name="name" required maxlength="80" value="${esc(u?.name || "")}"></label>
      <label>Имейл или потребителско име (с него влиза)<input name="email" type="text" autocapitalize="none" spellcheck="false" maxlength="200" ${edit ? `disabled value="${esc(u.email)}"` : "required"}></label>
      <label>Роля<select name="role" ${self ? "disabled" : ""}>
        <option value="staff">Служител – поръчки, товарителници, SMS</option>
        <option value="admin" ${u?.role === "admin" ? "selected" : ""}>Собственик – и настройките, магазините, хората</option>
        <option value="partner" ${u?.role === "partner" ? "selected" : ""}>Външна фирма – само поръчките на избраните магазини</option></select></label>
      <div id="uShops" hidden>
        <div class="small" style="margin-bottom:4px">Кои магазини вижда</div>
        <div class="shoppick">${shops
          .map((x) => `<label><input type="checkbox" name="shop" value="${esc(x.id)}" ${mine.has(x.id) ? "checked" : ""}> ${esc(x.label)} <span class="muted small">${esc(x.domain || "")}${x.active ? "" : " · спрян"}</span></label>`)
          .join("")}</div>
        <p class="muted small">Вижда само поръчките на тези магазини. Може да ги потвърждава, отказва и да пише бележки – без товарителници, SMS, корекции, Excel и без другите страници.</p>
      </div>
      <label><span id="uPassT"></span><input name="password" type="password" autocomplete="new-password" ${edit ? "" : "required"}></label>
      ${edit && !self ? `<p class="muted small">С нова парола човекът излиза от всички устройства.</p>` : ""}
      <p class="err small" id="uErr"></p>
    </form>
    <div class="mf"><button class="btn" id="uClose">Затвори</button><button class="btn primary" id="uSave">${edit ? "Запази" : "Добави"}</button></div>`;
  d.showModal();
  // Външна фирма: the shop ticks, and an easier password (at least 8 instead of 10).
  const f0 = $("uForm");
  const roleNow = () => (self ? u.role : f0.role.value);
  const sync = () => {
    const partner = roleNow() === "partner";
    $("uShops").hidden = !partner;
    const min = partner ? 8 : 10;
    f0.password.minLength = min;
    $("uPassT").textContent = edit ? "Нова парола (само ако я сменяш)" : `Парола (поне ${min} знака)`;
  };
  f0.role.onchange = sync;
  sync();
  $("uClose").onclick = () => d.close();
  $("uSave").onclick = async () => {
    const f = $("uForm");
    if (!f.reportValidity()) return;
    const partner = roleNow() === "partner";
    const picked = [...f.querySelectorAll('input[name="shop"]:checked')].map((c) => c.value);
    if (partner && !picked.length) {
      $("uErr").textContent = "Избери поне един магазин, който външната фирма да вижда.";
      return;
    }
    const extra = partner ? { shops: picked } : {};
    $("uSave").disabled = true;
    try {
      const r = edit
        ? await api("/api/settings/users/change", { method: "POST", body: { id: Number(u.id), name: f.name.value, ...(self ? {} : { role: f.role.value }), password: f.password.value, ...extra } })
        : await api("/api/settings/users", { method: "POST", body: { name: f.name.value, email: f.email.value.trim(), password: f.password.value, role: f.role.value, ...extra } });
      users = r.users;
      render();
      d.close();
      say(edit ? "Записано." : `${f.name.value} може да влиза с ${f.email.value}.`);
    } catch (e) {
      $("uErr").textContent = e.message;
      $("uSave").disabled = false;
    }
  };
}

// ---- API ключове (само собственикът): за външна фирма, която работи с поръчките от своята система ----
let keys = [];
let perms = [];
const PERM_SHORT = { confirm: "потвърждава / отказва / бележки", contact: "клиент и доставка", items: "продукти и бройки", waybill: "товарителница при потвърждение" };

function renderKeys() {
  const live = keys.filter((k) => !k.revoked_at);
  const off = keys.filter((k) => k.revoked_at);
  if (!keys.length) {
    $("keys").innerHTML = `<tbody><tr><td class="empty">Още няма ключове. „+ Нов API ключ“ прави ключ за една външна фирма.</td></tr></tbody>`;
    return;
  }
  const row = (k) => `<tr${k.revoked_at ? ` class="muted"` : ""}>
      <td><b>${esc(k.name)}</b><div class="sub">…${esc(k.last4)}</div></td>
      <td>${(k.shops || []).map((x) => esc(shopName(x))).join(", ")}</td>
      <td>чете${(k.perms || []).map((p) => `, ${esc(PERM_SHORT[p] || p)}`).join("")}</td>
      <td>${k.revoked_at ? `<span class="sub">спрян ${esc(when(k.revoked_at))}</span>` : k.last_used_at ? `${esc(when(k.last_used_at))}<div class="sub">${num(k.uses)} заявки</div>` : `<span class="sub">още не е ползван</span>`}</td>
      <td>${esc(when(k.created_at))}</td>
      <td class="acts"><div class="actsin">${
        k.revoked_at
          ? ""
          : `<button class="iconbtn" title="Промени" aria-label="Промени ключа ${esc(k.name)}" data-kedit="${k.id}">${ICON.edit}</button>
             <button class="iconbtn warnbtn" title="Спри ключа" aria-label="Спри ключа ${esc(k.name)}" data-koff="${k.id}">${ICON.del}</button>`
      }</div></td>
    </tr>`;
  $("keys").innerHTML = `<thead><tr><th>Име</th><th>Магазини</th><th>Може</th><th>Последно ползване</th><th>Създаден</th><th></th></tr></thead><tbody>${[...live, ...off].map(row).join("")}</tbody>`;
}

async function loadKeys() {
  const r = await api("/api/apikeys");
  keys = r.keys;
  perms = r.perms;
  renderKeys();
}

function keyDialog(k) {
  const d = $("dlg");
  const edit = Boolean(k);
  const mineShops = new Set(k?.shops || []);
  const minePerms = new Set(k ? k.perms : perms.map((p) => p.id));
  d.innerHTML = `<form method="dialog" class="mh"><h2>${edit ? esc(k.name) : "Нов API ключ"}</h2><button class="iconbtn" value="close" aria-label="Затвори">✕</button></form>
    <form class="mb" id="kForm" autocomplete="off">
      <label>Име (за кого е)<input name="name" required maxlength="80" placeholder="напр. Кол център – потвърждения" value="${esc(k?.name || "")}"></label>
      <div class="small" style="margin-bottom:4px">Кои магазини вижда</div>
      <div class="shoppick">${shops
        .map((x) => `<label><input type="checkbox" name="shop" value="${esc(x.id)}" ${mineShops.has(x.id) ? "checked" : ""}> ${esc(x.label)} <span class="muted small">${esc(x.domain || "")}${x.active ? "" : " · спрян"}</span></label>`)
        .join("")}</div>
      <div class="small" style="margin:10px 0 4px">Какво може освен да чете поръчките</div>
      <div class="shoppick">${perms
        .map((p) => `<label><input type="checkbox" name="perm" value="${esc(p.id)}" ${minePerms.has(p.id) ? "checked" : ""}> ${esc(p.name)}</label>`)
        .join("")}</div>
      <p class="muted small">Никога: товарителници, SMS, статуси на ръка, други магазини и страници. Промени по клиента и продуктите – само докато поръчката не е изпратена. Всичко, което направи, се вижда в хронологията на поръчката като „${esc(k?.name || "име")} (API)“.</p>
      <p class="err small" id="kErr"></p>
    </form>
    <div class="mf"><button class="btn" id="kClose">Затвори</button><button class="btn primary" id="kSave">${edit ? "Запази" : "Създай ключ"}</button></div>`;
  d.showModal();
  $("kClose").onclick = () => d.close();
  $("kSave").onclick = async () => {
    const f = $("kForm");
    if (!f.reportValidity()) return;
    const picked = [...f.querySelectorAll('input[name="shop"]:checked')].map((c) => c.value);
    if (!picked.length) {
      $("kErr").textContent = "Избери поне един магазин.";
      return;
    }
    const body = { name: f.name.value, shops: picked, perms: [...f.querySelectorAll('input[name="perm"]:checked')].map((c) => c.value) };
    $("kSave").disabled = true;
    try {
      const r = await api(edit ? `/api/apikeys/${k.id}/change` : "/api/apikeys", { method: "POST", body });
      keys = r.keys;
      renderKeys();
      if (edit) {
        d.close();
        say("Ключът е променен – важи веднага.");
      } else showKey(r.key, body.name);
    } catch (e) {
      $("kErr").textContent = e.message;
      $("kSave").disabled = false;
    }
  };
}

// The new key – shown only now. After closing, only its last 4 signs are kept here.
function showKey(key, name) {
  const d = $("dlg");
  d.innerHTML = `<form method="dialog" class="mh"><h2>Ключът е готов</h2><button class="iconbtn" value="close" aria-label="Затвори">✕</button></form>
    <div class="mb stack">
      <p><b>Копирай го сега</b> – показва се само веднъж. Ако се загуби, спри го и направи нов.</p>
      <div class="row"><code id="kVal" style="word-break:break-all;flex:1;padding:8px;border:1px solid var(--line,#ddd);border-radius:8px">${esc(key)}</code><button class="btn" type="button" id="kCopy">Копирай</button></div>
      <p class="small">Прати на ${esc(name)} ключа и линка към описанието: <a href="/api-docs/" target="_blank" rel="noopener">${esc(location.origin)}/api-docs/</a>. Ключът е като парола: само за тяхната програма (сървъра им), не в имейл до много хора и не в браузър.</p>
    </div>
    <div class="mf"><button class="btn primary" id="kDone">Готово</button></div>`;
  if (!d.open) d.showModal();
  $("kCopy").onclick = async () => {
    try {
      await navigator.clipboard.writeText(key);
      $("kCopy").textContent = "Копиран ✓";
    } catch {
      getSelection().selectAllChildren($("kVal"));
    }
  };
  $("kDone").onclick = () => d.close();
}

if (me.role !== "admin") {
  $("addUser").hidden = true;
  $("table").innerHTML = `<tbody><tr><td class="empty">Хората с достъп вижда само собственикът.</td></tr></tbody>`;
} else {
  $("addUser").onclick = () => dialog(null);
  $("q").oninput = render;
  $("table").onclick = async (e) => {
    const edit = e.target.closest("[data-edit]");
    const del = e.target.closest("[data-del]");
    if (edit) dialog(users.find((u) => Number(u.id) === Number(edit.dataset.edit)));
    if (del) {
      const u = users.find((x) => Number(x.id) === Number(del.dataset.del));
      if (!confirm(`Да махна ли достъпа на ${u.name || u.email}?`)) return;
      try {
        users = (await api("/api/settings/users/delete", { method: "POST", body: { id: Number(u.id) } })).users;
        render();
      } catch (err) {
        say(err.message, false);
      }
    }
  };
  // API ключове – after the people (the shop names come with them)
  $("keysCard").hidden = me.plan.level<4;
  $("addKey").onclick = () => keyDialog(null);
  $("keys").onclick = async (e) => {
    const ed = e.target.closest("[data-kedit]");
    const off = e.target.closest("[data-koff]");
    if (ed) keyDialog(keys.find((k) => k.id === Number(ed.dataset.kedit)));
    if (off) {
      const k = keys.find((x) => x.id === Number(off.dataset.koff));
      if (!confirm(`Да спра ли ключа „${k.name}“? Програмата им спира да работи веднага.`)) return;
      try {
        keys = (await api(`/api/apikeys/${k.id}/revoke`, { method: "POST", body: {} })).keys;
        renderKeys();
        say(`Ключът „${k.name}“ е спрян.`);
      } catch (err) {
        say(err.message, false);
      }
    }
  };
  load()
    .then(()=>me.plan.level===4 && loadKeys())
    .catch((e) => say(e.message, false));
}
