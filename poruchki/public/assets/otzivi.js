// Отзиви: какво казват клиентите след покупка (от линка в писмото „Как е продуктът?“). Ниските оценки (1–3)
// искат внимание, докато някой ги прегледа; за публикуване са само тези със съгласие.
import { api, esc, num, qs, setQs, shell, when } from "./app.js";

const $ = (id) => document.getElementById(id);
const me = await shell("otzivi");
const isAdmin = me.role === "admin";
const st = { shop: qs().get("shop") || "", only: qs().get("only") || "", page: Number(qs().get("page")) || 1 };
let data = null;

const stars = (n) => "★".repeat(n) + "☆".repeat(5 - n);
const avg = (x) => (x == null ? "–" : x.toFixed(1).replace(".", ","));
function say(text) {
  const t = $("toast");
  t.textContent = text;
  t.hidden = false;
  clearTimeout(say.timer);
  say.timer = setTimeout(() => (t.hidden = true), 2500);
}

function card(r) {
  return `<article class="card rv-card${r.low ? " low" : ""}" data-id="${r.id}">
    <div class="rv-head">
      <span class="rv-stars" role="img" aria-label="Оценка ${r.rating} от 5">${stars(r.rating)}</span>
      <b>${esc(r.first_name || "Клиент")}</b>
      ${r.low ? `<span class="pill returned">Иска внимание</span>` : ""}
      ${r.publish ? `<span class="pill delivered">Може да се публикува</span>` : `<span class="pill canceled">Само за нас</span>`}
    </div>
    <p class="rv-text">${r.text ? esc(r.text) : `<span class="muted">(без текст)</span>`}</p>
    <p class="muted small rv-meta">${esc(r.items.join(", "))} · ${esc(r.shop_label)} · ${when(r.answered_at)} · <a href="/poruchka/?id=${r.order_id}">№ ${esc(r.order_no)}</a>${
      r.handled_at ? ` · прегледано от ${esc(r.handled_by || "екипа")}` : ""
    }</p>
    <div class="row" style="gap:8px;flex-wrap:wrap">
      <button class="btn sm${r.handled_at ? "" : " primary"}" data-act="handled">${r.handled_at ? "Върни като непрегледан" : "Прегледано"}</button>
      ${r.text ? `<button class="btn sm" data-act="copy">Копирай</button>` : ""}
      ${isAdmin ? `<button class="btn sm" data-act="hide">Скрий</button>` : ""}
    </div>
  </article>`;
}

function render() {
  const t = data.totals;
  $("tiles").innerHTML = [[num(t.n), "Отзиви"], [avg(t.avg), "Средна оценка"], [num(t.low), "Искат внимание"]]
    .map(([big, lbl]) => `<div class="tile"><div class="lbl">${lbl}</div><div class="big">${big}</div></div>`)
    .join("");
  $("list").innerHTML = data.rows.length
    ? data.rows.map(card).join("")
    : `<div class="empty rv-empty">${st.only || st.shop ? "Няма отзиви за този избор." : "Още няма отзиви. Включи поканата за отзив в Настройки → Имейли до клиента."}</div>`;
  const pages = Math.max(1, Math.ceil(data.total / data.per));
  $("count").textContent = data.total ? `${num(data.total)} отзива · страница ${data.page} от ${pages}` : "";
  $("prev").disabled = data.page <= 1;
  $("next").disabled = data.page >= pages;
}

async function load() {
  setQs({ shop: st.shop, only: st.only, page: st.page > 1 ? st.page : "" });
  data = await api(`/api/reviews?shop=${encodeURIComponent(st.shop)}&only=${encodeURIComponent(st.only)}&page=${st.page}`);
  render();
}

$("list").onclick = async (e) => {
  const b = e.target.closest("[data-act]");
  if (!b) return;
  const r = data.rows.find((x) => x.id === Number(b.closest("[data-id]").dataset.id));
  if (!r) return;
  try {
    if (b.dataset.act === "copy") {
      await navigator.clipboard.writeText(`„${r.text}“ – ${r.first_name || "клиент"}`);
      return say(r.publish ? "Отзивът е копиран." : "Копиран е – но клиентът не е дал съгласие да се публикува.");
    }
    b.disabled = true;
    if (b.dataset.act === "handled") await api(`/api/reviews/${r.id}/handled`, { method: "POST", body: { on: !r.handled_at } });
    if (b.dataset.act === "hide") {
      if (!confirm("Да скрия ли този отзив от списъка? (Не се изтрива.)")) return (b.disabled = false);
      await api(`/api/reviews/${r.id}/hide`, { method: "POST", body: { on: true } });
    }
    await load();
  } catch (err) {
    b.disabled = false;
    say(err.message);
  }
};
$("only").value = st.only;
$("only").onchange = () => ((st.only = $("only").value), (st.page = 1), load());
$("shop").onchange = () => ((st.shop = $("shop").value), (st.page = 1), load());
$("reload").onclick = () => load();
$("prev").onclick = () => (st.page--, load());
$("next").onclick = () => (st.page++, load());
api("/api/customer-mails")
  .then((d) => {
    $("shop").insertAdjacentHTML("beforeend", d.shops.map((s) => `<option value="${esc(s.id)}">${esc(s.label)}</option>`).join(""));
    $("shop").value = st.shop;
  })
  .catch(() => {});
load().catch((e) => ($("list").innerHTML = `<div class="note err">${esc(e.message)}</div>`));
