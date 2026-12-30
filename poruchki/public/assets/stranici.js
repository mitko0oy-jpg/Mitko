// „Страници“ – конструктор на продаващи страници по модела на velik.ai (платформата на академията):
// нова страница (карта на продукта, доказателства, пакети, тип, палитра, секции, копирайтинг рамка и тон),
// редактор с жив преглед, външен вид, версии, проверка преди пускане и асистент, който променя страницата по задача.
// Всичко се редактира в чернова; клиентите виждат промените чак след „Публикувай“.
import { api, esc, shell, when } from "./app.js";

const $ = (id) => document.getElementById(id);
const me = await shell("stranici");
const pid = Number(new URLSearchParams(location.search).get("p")) || 0;
let base = null; // { pages, shops, kit, ai, site, admin }
let kit = null;
let cur = null; // the open page, as the server has it
let doc = null; // what is being edited
let savedJson = "";
let issues = [];
let versions = [];
let job = null;
let tab = "sections";
let openSec = "";
let phone = false;
let previewTimer = 0;
let pollTimer = 0;
let kickAt = 0;
let toastTimer = 0;
let wiz = null;
let wizBound = false;

const dirty = () => !!doc && JSON.stringify(doc) !== savedJson;
function toast(msg, bad = false) {
  const t = $("toast");
  t.textContent = msg;
  t.className = `pg-toast${bad ? " bad" : ""}`;
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (t.hidden = true), bad ? 7000 : 3500);
}
const fail = (e) => toast(e?.message || "Нещо се обърка. Опитай пак.", true);
async function busy(btn, fn) {
  if (btn) btn.disabled = true;
  try {
    return await fn();
  } catch (e) {
    fail(e);
    return null;
  } finally {
    if (btn) btn.disabled = false;
  }
}
function dialog(html, wide = false) {
  const d = $("dlg");
  d.className = `modal${wide ? " pg-wide" : ""}`;
  d.innerHTML = html;
  if (!d.open) d.showModal();
  d.querySelectorAll("[data-close]").forEach((b) => (b.onclick = () => d.close()));
  return d;
}
const getDeep = (o, path) => path.split(".").reduce((a, k) => (a == null ? a : a[k]), o);
function setDeep(o, path, v) {
  const keys = path.split(".");
  const last = keys.pop();
  const at = keys.reduce((a, k) => a[k], o);
  at[last] = v;
}
const blankDoc = () => ({
  theme: { palette: "gold", font: "modern", colors: null },
  product: { name: "", desc: "", ingredients: "", audience: "", guarantee: "", shipping: "", image: "", proofs: { clients: "", source: "", rating: "", ratings: "", results: [], reviews: [] } },
  offers: [
    { name: "1 брой", price: "", old: "", gift: "", note: "", url: "", image: "", best: false },
    { name: "2 броя", price: "", old: "", gift: "", note: "", url: "", image: "", best: true },
    { name: "3 броя", price: "", old: "", gift: "", note: "", url: "", image: "", best: false },
  ],
  settings: { title: "", description: "", payLine: "Плащаш при получаване", lang: "bg", currency: "EUR" },
  sections: [],
});

// ---------- shared forms: the product card, the proofs, the offers (the wizard and the editor use the same) ----------
const inp = (label, path, d, o = {}) =>
  `<label class="pg-f${o.full ? " full" : ""}"><span>${esc(label)}</span>${
    o.area ? `<textarea rows="${o.area}" data-d="${path}" placeholder="${esc(o.ph || "")}">${esc(getDeep(d, path) ?? "")}</textarea>` : `<input type="${o.num ? "number" : "text"}" ${o.num ? 'step="0.01" min="0"' : ""} data-d="${path}" value="${esc(getDeep(d, path) ?? "")}" placeholder="${esc(o.ph || "")}">`
  }</label>`;
const imgField = (label, path, v) =>
  `<div class="pg-f"><span>${esc(label)}</span><div class="pg-img">${v ? `<img src="${esc(v)}" alt="">` : ""}<input type="text" data-d="${path}" data-p="${path}" value="${esc(v || "")}" placeholder="https://… или качи снимка"><button type="button" class="btn sm" data-up="${path}">Качи</button><button type="button" class="btn sm" data-pick="${path}">От магазина</button></div></div>`;

const productForm = (d) => `
  ${inp("Име на продукта", "product.name", d)}
  ${inp("Описание и ползи", "product.desc", d, { area: 4, ph: "Какво е, какво прави за човека, с какво е различен" })}
  ${inp("Съставки / характеристики", "product.ingredients", d, { area: 3, ph: "Само истинските – страницата пише съставки само оттук" })}
  ${inp("Аудитория", "product.audience", d, { area: 2, ph: "За кого е: възраст, ситуация, какво го мъчи" })}
  <div class="pg-two">${inp("Гаранция", "product.guarantee", d, { area: 2, ph: "Напр. 30 дни връщане – само ако наистина я даваш" })}${inp("Доставка и плащане", "product.shipping", d, { area: 2, ph: "Куриер, срок, цена на доставката, преглед преди плащане" })}</div>
  ${imgField("Снимка на продукта", "product.image", d.product.image)}`;

const proofsForm = (d) => `
  <p class="pg-note">Страниците ползват само тези числа и отзиви, дословно. Без истински отзиви секцията „Отзиви“ остава празна и страницата не може да се пусне с нея.</p>
  <div class="pg-two">${inp("Брой клиенти", "product.proofs.clients", d, { ph: "напр. 4 200 поръчки" })}${inp("Източник", "product.proofs.source", d, { ph: "напр. поръчките в OrderDesk, 2026" })}</div>
  <div class="pg-two">${inp("Оценка от 5", "product.proofs.rating", d, { ph: "напр. 4,8" })}${inp("От колко отзива", "product.proofs.ratings", d, { ph: "напр. 312" })}</div>
  <label class="pg-f"><span>Конкретни резултати (по един на ред)</span><textarea rows="3" data-lines="product.proofs.results" placeholder="Само каквото можеш да докажеш">${esc((d.product.proofs.results || []).join("\n"))}</textarea></label>
  <div class="pg-list"><span>Реални отзиви</span>${(d.product.proofs.reviews || [])
    .map((r, i) => `<div class="pg-item">${inp("Отзив (дословно)", `product.proofs.reviews.${i}.text`, d, { area: 2 })}${inp("Име (по избор)", `product.proofs.reviews.${i}.name`, d)}<button type="button" class="btn sm link danger" data-drop="product.proofs.reviews.${i}">Премахни отзива</button></div>`)
    .join("")}<button type="button" class="btn sm" data-push="product.proofs.reviews">+ Добави отзив</button></div>`;

const offersForm = (d) => `
  <p class="pg-note">Бутонът на всеки пакет води към касата на магазина (линк от ConvertBuilder). Цените се показват само оттук.</p>
  ${(d.offers || [])
    .map(
      (o, i) => `<div class="pg-offer">${inp("Пакет", `offers.${i}.name`, d)}${inp("Цена", `offers.${i}.price`, d, { num: true })}${inp("Зачеркната цена (по избор)", `offers.${i}.old`, d, { num: true })}${inp("Подарък (по избор)", `offers.${i}.gift`, d)}${inp("Линк към касата", `offers.${i}.url`, d, { full: true, ph: "https://…" })}
      <label class="chk"><input type="checkbox" data-best="${i}" ${o.best ? "checked" : ""}> Най-избиран</label><button type="button" class="btn sm link danger" data-drop="offers.${i}">Премахни пакета</button></div>`,
    )
    .join("")}
  ${(d.offers || []).length < 6 ? `<button type="button" class="btn sm" data-push="offers">+ Добави пакет</button>` : ""}
  <div class="pg-two">${inp("Ред под бутоните", "settings.payLine", d)}<label class="pg-f"><span>Валута</span><select data-d="settings.currency">${["EUR", "HUF", "CZK", "PLN", "RON"].map((c) => `<option ${d.settings.currency === c ? "selected" : ""}>${c}</option>`).join("")}</select></label></div>`;

/** Wires a form made of the pieces above to a document. `again` redraws after rows are added or removed. */
function bindDoc(root, getDoc, again, changed = () => {}) {
  root.addEventListener("input", (e) => {
    const t = e.target;
    const d = getDoc();
    if (t.dataset.d) setDeep(d, t.dataset.d, t.value);
    else if (t.dataset.lines) setDeep(d, t.dataset.lines, t.value.split("\n").map((x) => x.trim()).filter(Boolean));
    else if (t.dataset.best !== undefined) d.offers.forEach((o, i) => (o.best = t.checked && i === Number(t.dataset.best)));
    else return;
    changed();
    if (t.dataset.best !== undefined) again();
  });
  root.addEventListener("click", async (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    const d = getDoc();
    if (b.dataset.push) {
      getDeep(d, b.dataset.push).push(b.dataset.push === "offers" ? { name: "", price: "", old: "", gift: "", note: "", url: "", image: "", best: false } : { text: "", name: "" });
    } else if (b.dataset.drop) {
      const keys = b.dataset.drop.split(".");
      const i = Number(keys.pop());
      getDeep(d, keys.join(".")).splice(i, 1);
    } else if (b.dataset.up && b.dataset.up.startsWith("product.")) {
      const url = await pickFile();
      if (!url) return;
      setDeep(d, b.dataset.up, url);
    } else if (b.dataset.pick && b.dataset.pick.startsWith("product.")) {
      const url = await pickFromShop(root.querySelector("[data-shop]")?.value || cur?.shop || "");
      if (!url) return;
      setDeep(d, b.dataset.pick, url);
    } else return;
    changed();
    again();
  });
}

// ---------- pictures ----------
function pickFile() {
  return new Promise((done) => {
    const f = document.createElement("input");
    f.type = "file";
    f.accept = "image/jpeg,image/png,image/webp";
    f.onchange = async () => {
      const file = f.files?.[0];
      if (!file) return done("");
      try {
        const bmp = await createImageBitmap(file);
        const k = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
        const c = document.createElement("canvas");
        c.width = Math.round(bmp.width * k);
        c.height = Math.round(bmp.height * k);
        c.getContext("2d").drawImage(bmp, 0, 0, c.width, c.height);
        const r = await api("/api/pages/upload", { method: "POST", body: { data: c.toDataURL("image/jpeg", 0.86) } });
        done(r.url);
      } catch (e) {
        fail(e);
        done("");
      }
    };
    f.oncancel = () => done("");
    f.click();
  });
}
async function pickFromShop(shop) {
  if (!shop) {
    toast("Страницата няма избран магазин – качи снимка или постави адрес.", true);
    return "";
  }
  let list = [];
  try {
    list = (await api(`/api/pages/pictures?shop=${encodeURIComponent(shop)}`)).pictures;
  } catch (e) {
    fail(e);
    return "";
  }
  if (!list.length) {
    toast("В този магазин няма продукти със снимки.", true);
    return "";
  }
  // A second layer over an open dialog would close it – a small picker of its own.
  return new Promise((done) => {
    const box = document.createElement("dialog");
    box.className = "modal pg-wide";
    box.innerHTML = `<div class="mh"><h2>Снимка от магазина</h2><button class="btn sm" data-x>Затвори</button></div><div class="mb"><div class="pg-sw">${list.map((p, i) => `<button type="button" data-i="${i}"><img src="${esc(p.image)}" alt="" style="width:100%;height:90px;object-fit:contain">${esc(p.title)}</button>`).join("")}</div></div>`;
    document.body.append(box);
    box.showModal();
    const end = (v) => {
      box.close();
      box.remove();
      done(v);
    };
    box.addEventListener("cancel", () => end(""));
    box.onclick = (e) => {
      const b = e.target.closest("button");
      if (b?.dataset.x !== undefined) end("");
      else if (b?.dataset.i) end(list[Number(b.dataset.i)].image);
    };
  });
}

// ---------- the list ----------
const stateOf = (p) => (p.live_version == null ? ["", "Чернова"] : p.dirty ? ["dirty", "Пусната · има непуснати промени"] : ["live", "Пусната"]);
function showList() {
  $("head").innerHTML = `<div class="row"><h1>Страници</h1></div><div class="head-tools"><button class="btn primary" id="newBtn">+ Нова страница</button></div>`;
  $("newBtn").onclick = wizard;
  const shopName = (id) => base.shops.find((s) => s.id === id)?.label || "";
  $("view").innerHTML = base.pages.length
    ? `<div class="pg-cards">${base.pages
        .map((p) => {
          const [cls, label] = stateOf(p);
          return `<a class="card pg-card" href="/stranici/?p=${p.id}"><h3>${esc(p.name)}</h3><span class="pg-state ${cls}">${label}</span><p class="muted small" style="margin:8px 0 0">${esc(shopName(p.shop))}${p.shop ? " · " : ""}промяна ${esc(when(p.updated_at))}</p></a>`;
        })
        .join("")}</div>`
    : `<div class="card"><h2>Още няма страници</h2><p class="muted">Попълваш картата на продукта (ползи, съставки, аудитория, истински отзиви и пакети), избираш тип и палитра, а AI пише текстовете по избрана копирайтинг рамка и тон. После редактираш с жив преглед или даваш задача на асистента.</p><button class="btn primary" id="firstBtn">+ Нова страница</button></div>`;
  if ($("firstBtn")) $("firstBtn").onclick = wizard;
}

// ---------- the new page wizard ----------
function wizard() {
  const d = blankDoc();
  const w = { name: "", shop: base.shops[0]?.id || "", type: "landing", sections: [...kit.types.landing.sections], mode: base.ai ? "ai" : "blank", framework: "auto", tone: "auto", extra: "", copy: "" };
  const opt = (o, sel) => Object.entries(o).map(([k, v]) => `<option value="${k}" ${k === sel ? "selected" : ""}>${esc(v)}</option>`).join("");
  const draw = () => {
    const dl = dialog(
      `<div class="mh"><h2>Нова страница</h2><button class="btn sm" data-close>Затвори</button></div>
      <div class="mb">
        <div class="pg-step"><h3>1 · Продуктът</h3><p class="muted small" style="margin:0">Страницата стъпва на тази карта. Колкото по-пълна е, толкова по-силен е текстът.</p>
          <div class="pg-two"><label class="pg-f"><span>Име на страницата (за теб)</span><input type="text" data-w="name" value="${esc(w.name)}" placeholder="напр. Гел – лендинг януари"></label>
          <label class="pg-f"><span>Магазин</span><select data-w="shop" data-shop><option value="">– без –</option>${base.shops.map((s) => `<option value="${esc(s.id)}" ${s.id === w.shop ? "selected" : ""}>${esc(s.label)}</option>`).join("")}</select></label></div>
          ${productForm(d)}</div>
        <div class="pg-step"><h3>2 · Доказателства – реални числа и отзиви</h3>${proofsForm(d)}</div>
        <div class="pg-step"><h3>3 · Пакети и каса</h3>${offersForm(d)}</div>
        <div class="pg-step"><h3>4 · Вид и секции</h3>
          <div class="seg" id="wType">${Object.entries(kit.types).map(([k, t]) => `<button type="button" data-type="${k}" class="${k === w.type ? "on" : ""}" title="${esc(t.about)}">${esc(t.name)}</button>`).join("")}</div>
          <div class="pg-sw" id="wPal">${Object.entries(kit.palettes).map(([k, p]) => `<button type="button" data-pal="${k}" class="${d.theme.palette === k ? "on" : ""}"><i><span style="background:${p.main}"></span><span style="background:${p.accent}"></span><span style="background:${p.bg}"></span></i>${esc(p.name)}</button>`).join("")}</div>
          <div class="pg-list"><span>Секции в този ред (предложение за избрания тип – махни или добави)</span>
          <div class="pg-secpick" id="wSecs">${w.sections.map((t, i) => `<span>${kit.kinds[t].icon} ${esc(kit.kinds[t].label)}<button type="button" data-up2="${i}" title="По-напред">↑</button><button type="button" data-rm2="${i}" title="Махни">✕</button></span>`).join("")}</div>
          <select id="wAdd"><option value="">+ Добави секция от библиотеката…</option>${kit.groups.map((g) => `<optgroup label="${esc(g)}">${Object.entries(kit.kinds).filter(([, k]) => k.group === g).map(([t, k]) => `<option value="${t}">${k.icon} ${esc(k.label)}</option>`).join("")}</optgroup>`).join("")}</select></div></div>
        <div class="pg-step"><h3>5 · Текстовете</h3>
          <div class="seg" id="wMode"><button type="button" data-mode="ai" class="${w.mode === "ai" ? "on" : ""}" ${base.ai ? "" : "disabled"}>AI пише</button><button type="button" data-mode="copy" class="${w.mode === "copy" ? "on" : ""}" ${base.ai ? "" : "disabled"}>Мой копирайтинг</button><button type="button" data-mode="blank" class="${w.mode === "blank" ? "on" : ""}">Празна (пиша сам)</button></div>
          ${
            w.mode === "ai"
              ? `<div class="pg-two"><label class="pg-f"><span>Копирайтинг рамка</span><select data-w="framework">${opt(kit.frameworks, w.framework)}</select></label><label class="pg-f"><span>Тон</span><select data-w="tone">${opt(kit.tones, w.tone)}</select></label></div>
                 <label class="pg-f"><span>Допълнителни инструкции (по избор)</span><textarea rows="2" data-w="extra" placeholder="Напр. наблегни на подаръка, обръщай се на „вие“">${esc(w.extra)}</textarea></label>`
              : w.mode === "copy"
                ? `<p class="pg-note">AI няма да измисля или преформулира – ще подреди по секциите точно текста, който поставиш.</p><label class="pg-f"><span>Твоят текст</span><textarea rows="8" data-w="copy">${esc(w.copy)}</textarea></label>`
                : `<p class="pg-note">Получаваш секциите празни и ги попълваш в редактора.</p>`
          }</div>
      </div>
      <div class="mf"><span class="mfleft">${base.ai ? "" : "AI не е достъпен в момента – може само празна страница."}</span><button class="btn" data-close>Отказ</button><button class="btn primary" id="wGo">${w.mode === "blank" ? "Създай" : "✨ Създай и напиши"}</button></div>`,
      true,
    );
    dl.onclick = (e) => {
      const b = e.target.closest("button");
      if (!b) return;
      if (b.dataset.type) {
        w.type = b.dataset.type;
        w.sections = [...kit.types[w.type].sections];
      } else if (b.dataset.pal) d.theme.palette = b.dataset.pal;
      else if (b.dataset.mode) w.mode = b.dataset.mode;
      else if (b.dataset.rm2) w.sections.splice(Number(b.dataset.rm2), 1);
      else if (b.dataset.up2) {
        const i = Number(b.dataset.up2);
        if (i > 0) [w.sections[i - 1], w.sections[i]] = [w.sections[i], w.sections[i - 1]];
      } else return;
      redraw();
    };
    dl.oninput = (e) => {
      if (e.target.dataset.w) w[e.target.dataset.w] = e.target.value;
    };
    dl.querySelector("#wAdd").onchange = (e) => {
      if (e.target.value) w.sections.push(e.target.value);
      redraw();
    };
    dl.querySelector("#wGo").onclick = (e) =>
      busy(e.target, async () => {
        const r = await api("/api/pages", { method: "POST", body: { ...w, name: w.name || d.product.name, doc: d } });
        location.href = `/stranici/?p=${r.id}`;
      });
  };
  const redraw = () => {
    const top = $("dlg").querySelector(".mb")?.scrollTop || 0;
    draw();
    $("dlg").querySelector(".mb").scrollTop = top;
  };
  // The dialog element lives on: its form is wired once, to whichever wizard is open now.
  wiz = { d, redraw };
  if (!wizBound) {
    bindDoc($("dlg"), () => wiz.d, () => wiz.redraw());
    wizBound = true;
  }
  redraw();
}

// ---------- the editor ----------
const fieldHtml = (f, v, path) => {
  if (f.t === "text") return `<label class="pg-f"><span>${esc(f.label)}</span><textarea rows="3" data-p="${path}">${esc(v || "")}</textarea></label>`;
  if (f.t === "image") return `<div class="pg-f"><span>${esc(f.label)}</span><div class="pg-img">${v ? `<img src="${esc(v)}" alt="">` : ""}<input type="text" data-p="${path}" value="${esc(v || "")}" placeholder="https://… или качи снимка"><button type="button" class="btn sm" data-up="${path}">Качи</button><button type="button" class="btn sm" data-pick="${path}">От магазина</button></div></div>`;
  return `<label class="pg-f"><span>${esc(f.label)}</span><input type="text" data-p="${path}" value="${esc(v || "")}"></label>`;
};
function sectionBody(s) {
  const k = kit.kinds[s.type];
  const notes = issues.filter((i) => i.section === s.id).map((i) => `<div class="pg-note ${i.level}">${i.level === "stop" ? "⛔" : "⚠"} ${esc(i.text)}</div>`).join("");
  const fields = k.fields
    .map((f) => {
      if (f.t !== "list") return fieldHtml(f, s[f.k], `${s.id}|${f.k}`);
      const items = s[f.k] || [];
      return `<div class="pg-list"><span>${esc(f.label)}</span>${items
        .map((it, i) => `<div class="pg-item">${f.of.map((x) => fieldHtml(x, it[x.k], `${s.id}|${f.k}|${i}|${x.k}`)).join("")}<button type="button" class="btn sm link danger" data-del="${s.id}|${f.k}|${i}">Премахни ${esc(f.item)}</button></div>`)
        .join("")}${items.length < (f.max || 8) ? `<button type="button" class="btn sm" data-add="${s.id}|${f.k}">+ Добави ${esc(f.item)}</button>` : ""}${s.type === "reviews" ? `<button type="button" class="btn sm" data-reviews="${s.id}">Вземи отзивите от „Доказателства“</button>` : ""}</div>`;
    })
    .join("");
  return `${k.hint ? `<div class="pg-note">${esc(k.hint)}</div>` : ""}${notes}${fields}`;
}
const paneSections = () =>
  `${base.ai ? `<button class="btn sm" id="writeBtn">✨ Напиши текстовете с AI</button>` : ""}
  ${doc.sections
    .map((s) => {
      const k = kit.kinds[s.type];
      const mine = issues.filter((i) => i.section === s.id);
      const on = s.id === openSec;
      return `<div class="pg-sec${on ? " on" : ""}" data-sec="${s.id}"><div class="pg-sech" data-open="${s.id}"><span>${k.icon}</span><b>${esc(k.label)}</b>${mine.length ? `<span title="${esc(mine.map((i) => i.text).join(" · "))}">${mine.some((i) => i.level === "stop") ? "⛔" : "⚠"}</span>` : ""}<span class="pg-tools"><button type="button" data-mv="-1" title="Нагоре" aria-label="Нагоре">↑</button><button type="button" data-mv="1" title="Надолу" aria-label="Надолу">↓</button><button type="button" data-rm title="Премахни секцията" aria-label="Премахни секцията">✕</button></span></div>${on ? `<div class="pg-secb">${sectionBody(s)}</div>` : ""}</div>`;
    })
    .join("")}
  <select id="addSec"><option value="">+ Добави секция от библиотеката…</option>${kit.groups.map((g) => `<optgroup label="${esc(g)}">${Object.entries(kit.kinds).filter(([, k]) => k.group === g).map(([t, k]) => `<option value="${t}">${k.icon} ${esc(k.label)}</option>`).join("")}</optgroup>`).join("")}</select>`;
const paneProduct = () =>
  `<div class="pg-step"><h3>Продуктът</h3>${productForm(doc)}</div><div class="pg-step"><h3>Доказателства</h3>${proofsForm(doc)}</div><div class="pg-step"><h3>Пакети и каса</h3>${offersForm(doc)}</div>
   <div class="pg-step"><h3>За търсачки и споделяне</h3>${inp("Заглавие на страницата", "settings.title", doc)}${inp("Описание", "settings.description", doc, { area: 2 })}</div>`;
const paneLook = () => {
  const c = doc.theme.colors || kit.palettes[doc.theme.palette];
  return `<div class="pg-list"><span>Палитра</span><div class="pg-sw">${Object.entries(kit.palettes).map(([k, p]) => `<button type="button" data-pal="${k}" class="${!doc.theme.colors && doc.theme.palette === k ? "on" : ""}"><i><span style="background:${p.main}"></span><span style="background:${p.accent}"></span><span style="background:${p.bg}"></span></i>${esc(p.name)}</button>`).join("")}</div></div>
  <div class="pg-list"><span>По избор</span><div class="row">${[["main", "Основен"], ["accent", "Акцент"], ["bg", "Фон"], ["text", "Текст"]].map(([k, l]) => `<label class="pg-f"><span>${l}</span><input type="color" data-col="${k}" value="${esc(c[k])}"></label>`).join("")}</div></div>
  <div class="pg-list"><span>Шрифтове</span><div class="seg">${Object.entries(kit.fonts).map(([k, n]) => `<button type="button" data-font="${k}" class="${doc.theme.font === k ? "on" : ""}">${esc(n)}</button>`).join("")}</div></div>`;
};
const paneHistory = () =>
  `<p class="pg-note">Всяко запазване е версия. „Зареди“ връща страницата към нея като нова версия – нищо не се губи.</p>${versions
    .map((v) => `<div class="pg-ver"><div><b>v${v.n}</b> · ${esc(when(v.at))}${v.n === cur.live_version ? ' · <span class="pg-state live">пусната</span>' : ""}<br><span class="muted">${esc(v.who)}${v.note ? ` – ${esc(v.note)}` : ""}</span></div>${v.n === cur.version ? '<span class="muted">сегашна</span>' : `<button type="button" class="btn sm" data-restore="${v.n}">Зареди</button>`}</div>`)
    .join("")}`;
const CHIPS = ["Направи заглавието по-конкретно", "Съкрати текстовете за четене на телефон", "Добави секция с често задавани въпроси", "Провери за обещания, които не можем да докажем"];
function paneAssistant() {
  if (!base.ai) return `<p class="pg-note">AI не е достъпен в момента.</p>`;
  const msgs = (cur.chat || [])
    .map((m) => {
      if (m.r === "u") return `<div class="pg-msg u">${esc(m.t)}</div>`;
      const plan = (m.plan || []).length ? `<ol>${m.plan.map((p) => `<li>${esc(p)}</li>`).join("")}</ol>` : "";
      const done = (m.done || []).length ? `<ul>${m.done.map((x) => `<li>${x.ok ? "✓" : "✗"} ${esc(x.text)}</li>`).join("")}</ul>` : "";
      const not = (m.not_done || []).length ? `<ul>${m.not_done.map((x) => `<li>✋ ${esc(x)}</li>`).join("")}</ul>` : "";
      const back = m.v && m.from ? `<div style="margin-top:6px"><button type="button" class="btn sm" data-restore="${m.from}">↩ Върни (към v${m.from})</button> <span class="muted small">запазено като v${m.v}</span></div>` : "";
      return `<div class="pg-msg a">${plan}${esc(m.t || "")}${done}${not}${back}</div>`;
    })
    .join("");
  const wait = cur.pending?.ops?.length
    ? `<div class="pg-note warn"><b>Чака твоето „да“</b><ul>${cur.pending.ops.map((o) => `<li>${esc(o.say)}</li>`).join("")}</ul><div class="row" style="margin-top:6px"><button type="button" class="btn sm primary" data-yes="1">Потвърди</button><button type="button" class="btn sm" data-yes="0">Откажи</button></div></div>`
    : "";
  return `<div class="pg-chat"><p class="pg-note">Дай задача – може и списък. Асистентът прави план, изпълнява го и записва всяка промяна като версия с „Върни“. За триене и за цена или линк към касата пита първо. Промените са в черновата – клиентите ги виждат след „Публикувай“.</p>${msgs}${wait}
  <textarea id="askText" rows="3" placeholder="Напр.: 1) смени заглавието да казва за кого е; 2) добави въпрос за доставката; 3) махни секцията с резултати"></textarea>
  <div class="row"><button type="button" class="btn primary" id="askBtn">Изпрати</button></div>
  <div class="pg-chips">${CHIPS.map((c) => `<button type="button" data-chip="${esc(c)}">${esc(c)}</button>`).join("")}</div></div>`;
}

function drawHead() {
  const [cls, label] = stateOf({ ...cur, dirty: cur.live_version != null && (cur.live_version !== cur.version || dirty()) });
  const stops = issues.filter((i) => i.level === "stop").length;
  $("head").innerHTML = `<div class="row"><a class="btn sm" href="/stranici/">← Страници</a><h1 style="font-size:20px">${esc(cur.name)}</h1><button class="btn sm link" id="renameBtn">преименувай</button><span class="pg-state ${cls}">${label}</span>${dirty() ? '<span class="muted small">незапазени промени</span>' : ""}</div>
  <div class="pg-headtools"><div class="seg"><button type="button" id="vDesk" class="${phone ? "" : "on"}">Компютър</button><button type="button" id="vPhone" class="${phone ? "on" : ""}">Телефон</button></div>
  <button class="btn" id="checkBtn">${stops ? "⛔" : issues.length ? "⚠" : "✓"} Провери${issues.length ? ` (${issues.length})` : ""}</button><button class="btn" id="saveBtn" ${dirty() ? "" : "disabled"}>Запази</button>${base.admin ? `<button class="btn primary" id="pubBtn">Публикувай</button><button class="btn" id="moreBtn">⋯</button>` : ""}</div>`;
  $("renameBtn").onclick = rename;
  $("vDesk").onclick = () => setPhone(false);
  $("vPhone").onclick = () => setPhone(true);
  $("checkBtn").onclick = showIssues;
  $("saveBtn").onclick = (e) => busy(e.target, save);
  if ($("pubBtn")) $("pubBtn").onclick = (e) => busy(e.target, publish);
  if ($("moreBtn")) $("moreBtn").onclick = more;
}
const PANES = { sections: ["Секции", paneSections], product: ["Продукт", paneProduct], look: ["Вид", paneLook], history: ["История", paneHistory], assistant: ["✨ Асистент", paneAssistant] };
function drawLeft() {
  const pane = $("pane");
  const top = $("left").scrollTop;
  $("ptabs").innerHTML = Object.entries(PANES).map(([k, [n]]) => `<button type="button" role="tab" data-tab="${k}" class="${k === tab ? "on" : ""}">${n}</button>`).join("");
  pane.innerHTML = PANES[tab][1]();
  $("left").scrollTop = top;
}
function drawBusy() {
  const on = job && (job.state === "waiting" || job.state === "running");
  let b = $("busy");
  if (on && !b) {
    b = document.createElement("div");
    b.id = "busy";
    b.className = "pg-busy";
    $("frame").append(b);
  }
  if (b) {
    if (on) b.textContent = job.kind === "page_assist" ? "Асистентът работи по задачата… обикновено до минута." : "AI пише текстовете на страницата… обикновено до минута-две.";
    else b.remove();
  }
  $("left").style.pointerEvents = on ? "none" : "";
  $("left").style.opacity = on ? ".55" : "";
}
function setPhone(v) {
  phone = v;
  fit();
  drawHead();
}
/** „Компютър“ shows the page as on a 1200 px screen, shrunk to the space there is; „Телефон“ – 390 px as it is. */
function fit() {
  const box = $("scale");
  const f = $("prev");
  if (!box || !f) return;
  const h = Math.max(480, innerHeight - 170);
  box.style.height = `${h}px`;
  box.style.width = phone ? "390px" : "100%";
  const w = box.clientWidth;
  const k = phone ? 1 : Math.min(1, w / 1200);
  f.style.width = `${w / k}px`;
  f.style.height = `${h / k}px`;
  f.style.transform = k < 1 ? `scale(${k})` : "";
}
function touched(structure = false) {
  drawHead();
  if (structure) drawLeft();
  clearTimeout(previewTimer);
  previewTimer = setTimeout(preview, structure ? 50 : 500);
}
async function preview() {
  let r;
  try {
    r = await api("/api/pages/preview", { method: "POST", body: { doc } });
  } catch (e) {
    return fail(e);
  }
  const before = JSON.stringify(issues);
  issues = r.issues;
  const frame = $("prev");
  const inside = frame.contentDocument;
  if (!inside?.body?.firstChild || !frame.dataset.ready) {
    frame.srcdoc = r.html;
    frame.dataset.ready = "1";
    frame.onload = hookPreview;
  } else {
    const fresh = new DOMParser().parseFromString(r.html, "text/html");
    inside.querySelector("style").textContent = fresh.querySelector("style").textContent;
    inside.body.innerHTML = fresh.body.innerHTML;
  }
  if (before !== JSON.stringify(issues)) {
    drawHead();
    if (tab === "sections" && !document.activeElement?.dataset?.p) drawLeft();
  }
}
/** A click in the preview opens that section on the left (and never leaves the editor). */
function hookPreview() {
  const inside = $("prev").contentDocument;
  if (!inside) return;
  inside.addEventListener("click", (e) => {
    e.preventDefault();
    const s = e.target.closest("[data-s]");
    if (!s) return;
    tab = "sections";
    openSec = s.dataset.s;
    drawLeft();
    document.querySelector(`[data-sec="${openSec}"]`)?.scrollIntoView({ block: "nearest" });
  });
}
const peek = (id) => $("prev").contentDocument?.querySelector(`[data-s="${id}"]`)?.scrollIntoView({ block: "start" });

async function load(first = false) {
  const r = await api(`/api/pages/${pid}`);
  cur = r.page;
  doc = structuredClone(r.page.doc);
  savedJson = JSON.stringify(doc);
  issues = r.issues;
  versions = r.versions;
  job = r.job;
  base.site = r.site;
  if (first) {
    $("view").innerHTML = `<div class="pg-wrap"><aside class="card pg-left" id="left"><div class="tabs" id="ptabs" role="tablist"></div><div class="pg-pane" id="pane"></div></aside><section class="pg-right"><div class="pg-frame" id="frame"><div class="pg-scale" id="scale"><iframe id="prev" title="Преглед на страницата" sandbox="allow-same-origin"></iframe></div></div></section></div>`;
    wire();
    fit();
    addEventListener("resize", fit);
    if (!openSec) openSec = doc.sections[0]?.id || "";
  }
  drawHead();
  drawLeft();
  drawBusy();
  await preview();
  watch();
}
function watch() {
  clearTimeout(pollTimer);
  if (!job || (job.state !== "waiting" && job.state !== "running")) return;
  pollTimer = setTimeout(async () => {
    try {
      if (Date.now() - kickAt > 60_000) {
        kickAt = Date.now();
        api(`/api/pages/${pid}/kick`, { method: "POST", body: {} }).catch(() => {});
      }
      const l = await api(`/api/pages/${pid}/light`);
      job = l.job;
      if (job && (job.state === "waiting" || job.state === "running")) return watch();
      if (job?.state === "failed") toast(`AI не успя: ${job.error || "опитай пак"}`, true);
      else toast(job?.kind === "page_assist" ? "Асистентът е готов." : "Текстовете са готови.");
      await load();
    } catch {
      watch();
    }
  }, 3000);
}
async function save() {
  if (!dirty()) return true;
  // Nothing is typed between the save and the fresh copy from the server – it would be lost.
  $("left").style.pointerEvents = "none";
  try {
    const r = await api(`/api/pages/${pid}/save`, { method: "POST", body: { doc, version: cur.version } });
    toast(r.same ? "Няма промени." : `Запазено като версия v${r.version}.`);
    await load();
  } finally {
    if (!(job && (job.state === "waiting" || job.state === "running"))) $("left").style.pointerEvents = "";
  }
  return true;
}
async function publish() {
  if (dirty()) await save();
  const r = await api(`/api/pages/${pid}/publish`, { method: "POST", body: {} });
  await load();
  embedDialog(`Страницата е пусната (v${r.live_version}).`);
}
function embedDialog(title = "Адрес и код за магазина") {
  const url = `${base.site}/s/${cur.slug}`;
  dialog(`<div class="mh"><h2>${esc(title)}</h2><button class="btn sm" data-close>Затвори</button></div><div class="mb">
    ${cur.live_version == null ? `<p class="pg-note warn">Страницата още не е пусната – адресът и кодът ще работят след „Публикувай“.</p>` : ""}
    <div class="pg-list"><span>В страница на магазина (ConvertBuilder) – там са пикселът и касата</span><div class="pg-code">&lt;script src="${esc(url)}.js" async&gt;&lt;/script&gt;</div><p class="muted small" style="margin:0">Сложи реда в елемент „HTML код“ на празна страница в ConvertBuilder. Страницата се показва на негово място и се обновява сама след всяко „Публикувай“.</p></div>
    <div class="pg-list"><span>Самостоятелен адрес (за преглед и споделяне – без пиксел)</span><div class="pg-code">${esc(url)}</div></div></div>
    <div class="mf">${cur.live_version != null ? `<a class="btn" href="${esc(url)}" target="_blank" rel="noopener">Отвори страницата</a>` : ""}<button class="btn primary" data-close>Готово</button></div>`);
}
function showIssues() {
  const rows = issues.length ? issues.map((i) => `<div class="pg-note ${i.level}">${i.level === "stop" ? "⛔ Спира пускането:" : "⚠"} ${esc(i.text)}${i.section ? ` <button type="button" class="btn sm link" data-go="${i.section}">покажи</button>` : ""}</div>`).join("") : `<p class="pg-note">Няма забележки – страницата може да се пусне.</p>`;
  const d = dialog(`<div class="mh"><h2>Проверка преди пускане</h2><button class="btn sm" data-close>Затвори</button></div><div class="mb">${rows}</div>`);
  d.querySelectorAll("[data-go]").forEach(
    (b) =>
      (b.onclick = () => {
        d.close();
        tab = "sections";
        openSec = b.dataset.go;
        drawLeft();
        peek(openSec);
      }),
  );
}
function rename() {
  const d = dialog(`<div class="mh"><h2>Име на страницата</h2></div><div class="mb"><input type="text" id="nm" value="${esc(cur.name)}"></div><div class="mf"><button class="btn" data-close>Отказ</button><button class="btn primary" id="nmOk">Запази</button></div>`);
  d.querySelector("#nmOk").onclick = (e) =>
    busy(e.target, async () => {
      await api(`/api/pages/${pid}/rename`, { method: "POST", body: { name: d.querySelector("#nm").value } });
      cur.name = d.querySelector("#nm").value.trim();
      d.close();
      drawHead();
    });
}
function more() {
  const d = dialog(`<div class="mh"><h2>${esc(cur.name)}</h2><button class="btn sm" data-close>Затвори</button></div><div class="mb">
    <button class="btn" id="mEmbed">Адрес и код за магазина</button>
    ${cur.live_version != null ? `<button class="btn" id="mOff">Свали страницата (клиентите спират да я виждат)</button>` : ""}
    <button class="btn danger" id="mDel">Махни страницата</button></div>`);
  d.querySelector("#mEmbed").onclick = () => embedDialog();
  if (d.querySelector("#mOff"))
    d.querySelector("#mOff").onclick = (e) =>
      busy(e.target, async () => {
        await api(`/api/pages/${pid}/unpublish`, { method: "POST", body: {} });
        d.close();
        toast("Страницата е свалена.");
        await load();
      });
  d.querySelector("#mDel").onclick = (e) => {
    if (e.target.dataset.sure !== "1") {
      e.target.dataset.sure = "1";
      e.target.textContent = "Сигурен ли си? Натисни пак – страницата изчезва и за клиентите.";
      return;
    }
    busy(e.target, async () => {
      await api(`/api/pages/${pid}/archive`, { method: "POST", body: {} });
      location.href = "/stranici/";
    });
  };
}
function writeDialog() {
  const w = { mode: "ai", framework: "auto", tone: "auto", extra: "", copy: "" };
  const opt = (o) => Object.entries(o).map(([k, v]) => `<option value="${k}">${esc(v)}</option>`).join("");
  const d = dialog(`<div class="mh"><h2>✨ Напиши текстовете с AI</h2><button class="btn sm" data-close>Затвори</button></div><div class="mb">
    <p class="pg-note warn">Сегашните текстове се заменят с нови (снимките, пакетите и линковете остават). Старите остават в „История“.</p>
    <div class="pg-two"><label class="pg-f"><span>Копирайтинг рамка</span><select data-w="framework">${opt(kit.frameworks)}</select></label><label class="pg-f"><span>Тон</span><select data-w="tone">${opt(kit.tones)}</select></label></div>
    <label class="pg-f"><span>Допълнителни инструкции (по избор)</span><textarea rows="2" data-w="extra"></textarea></label>
    <label class="pg-f"><span>Или постави свой текст – AI само ще го подреди по секциите, без да го променя</span><textarea rows="5" data-w="copy"></textarea></label></div>
    <div class="mf"><button class="btn" data-close>Отказ</button><button class="btn primary" id="wrGo">Напиши</button></div>`);
  d.oninput = (e) => {
    if (e.target.dataset.w) w[e.target.dataset.w] = e.target.value;
  };
  d.querySelector("#wrGo").onclick = (e) =>
    busy(e.target, async () => {
      if (dirty()) await save();
      await api(`/api/pages/${pid}/write`, { method: "POST", body: { ...w, mode: w.copy.trim() ? "copy" : "ai" } });
      d.close();
      kickAt = Date.now();
      await load();
    });
}
const secOf = (el) => doc.sections.find((s) => s.id === el.closest("[data-sec]")?.dataset.sec);
function setPath(path, value) {
  const [sid, k, i, sub] = path.split("|");
  const s = doc.sections.find((x) => x.id === sid);
  if (!s) return;
  if (i === undefined) s[k] = value;
  else s[k][Number(i)][sub] = value;
}
function wire() {
  const left = $("left");
  bindDoc(left, () => doc, drawLeft, () => touched());
  left.addEventListener("input", (e) => {
    const t = e.target;
    if (t.dataset.p && !t.dataset.d) {
      setPath(t.dataset.p, t.value);
      touched();
    } else if (t.dataset.col) {
      const c = doc.theme.colors || { ...kit.palettes[doc.theme.palette] };
      doc.theme.colors = { main: c.main, accent: c.accent, bg: c.bg, text: c.text, [t.dataset.col]: t.value };
      touched();
    }
  });
  left.addEventListener("change", (e) => {
    if (e.target.id !== "addSec" || !e.target.value) return;
    const type = e.target.value;
    const fresh = { id: `s${Math.random().toString(36).slice(2, 9).padEnd(7, "0")}`, type };
    for (const f of kit.kinds[type].fields) fresh[f.k] = f.t === "list" ? [] : "";
    const at = doc.sections.findIndex((s) => s.id === openSec);
    doc.sections.splice(at >= 0 ? at + 1 : doc.sections.length, 0, fresh);
    openSec = fresh.id;
    touched(true);
  });
  left.addEventListener("click", async (e) => {
    const b = e.target.closest("button, [data-open]");
    if (!b) return;
    const ds = b.dataset;
    if (ds.tab) {
      tab = ds.tab;
      return drawLeft();
    }
    if (b.id === "writeBtn") return writeDialog();
    if (b.id === "askBtn") {
      const t = $("askText").value.trim();
      if (t.length < 3) return toast("Напиши какво да променя.", true);
      return busy(b, async () => {
        if (dirty()) await save();
        await api(`/api/pages/${pid}/assist`, { method: "POST", body: { text: t } });
        kickAt = Date.now();
        await load();
      });
    }
    if (ds.chip) return void ($("askText").value = ds.chip);
    if (ds.yes !== undefined)
      return busy(b, async () => {
        await api(`/api/pages/${pid}/confirm`, { method: "POST", body: { yes: ds.yes === "1" } });
        await load();
      });
    if (ds.restore)
      return busy(b, async () => {
        if (dirty() && !confirmLose(b)) return;
        const r = await api(`/api/pages/${pid}/restore`, { method: "POST", body: { n: Number(ds.restore) } });
        toast(`Заредена е версия v${ds.restore} (сега v${r.version}).`);
        await load();
      });
    if (ds.pal) {
      doc.theme.palette = ds.pal;
      doc.theme.colors = null;
      return touched(true);
    }
    if (ds.font) {
      doc.theme.font = ds.font;
      return touched(true);
    }
    if (ds.mv || ds.rm !== undefined) {
      const s = secOf(b);
      const i = doc.sections.indexOf(s);
      if (ds.rm !== undefined) {
        if (b.dataset.sure !== "1") {
          b.dataset.sure = "1";
          b.textContent = "Махни?";
          return;
        }
        doc.sections.splice(i, 1);
      } else {
        const j = i + Number(ds.mv);
        if (j < 0 || j >= doc.sections.length) return;
        [doc.sections[i], doc.sections[j]] = [doc.sections[j], doc.sections[i]];
      }
      return touched(true);
    }
    if (ds.open) {
      openSec = openSec === ds.open ? "" : ds.open;
      drawLeft();
      if (openSec) peek(openSec);
      return;
    }
    if (ds.add) {
      const [sid, k] = ds.add.split("|");
      const s = doc.sections.find((x) => x.id === sid);
      const f = kit.kinds[s.type].fields.find((x) => x.k === k);
      s[k].push(Object.fromEntries(f.of.map((x) => [x.k, ""])));
      return touched(true);
    }
    if (ds.del) {
      const [sid, k, i] = ds.del.split("|");
      doc.sections.find((x) => x.id === sid)[k].splice(Number(i), 1);
      return touched(true);
    }
    if (ds.reviews) {
      const s = doc.sections.find((x) => x.id === ds.reviews);
      if (!doc.product.proofs.reviews.length) return toast("Няма отзиви в „Доказателства“ (таб „Продукт“).", true);
      s.items = doc.product.proofs.reviews.slice(0, 9).map((r) => ({ text: r.text, name: r.name }));
      return touched(true);
    }
    if ((ds.up || ds.pick) && !(ds.up || ds.pick).startsWith("product.")) {
      const url = ds.up ? await pickFile() : await pickFromShop(cur.shop || "");
      if (!url) return;
      setPath(ds.up || ds.pick, url);
      return touched(true);
    }
  });
  addEventListener("beforeunload", (e) => {
    if (dirty()) e.preventDefault();
  });
}
/** Unsaved edits would be lost by loading another version: the first click warns, the second does it. */
function confirmLose(b) {
  if (b.dataset.sure === "1") return true;
  b.dataset.sure = "1";
  toast("Имаш незапазени промени – ще се загубят. Натисни пак, за да продължиш.", true);
  return false;
}

// ---------- start ----------
try {
  base = await api("/api/pages");
  kit = base.kit;
  if (pid) await load(true);
  else showList();
} catch (e) {
  $("view").innerHTML = `<div class="card"><p>${esc(e?.message || "Нещо се обърка.")}</p><a class="btn" href="/stranici/">← Страници</a></div>`;
}
