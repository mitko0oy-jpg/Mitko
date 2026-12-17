import {api,esc,num} from "./app.js";

// Keep the quick view to the same set of ideas as "Чакат твоя преглед".
// Active launches and editing stay in the full editor.
export function waiting(ideas, account) {
  return ideas.filter(i => i.account_id === account && /^[1-9]\d*$/.test(String(i.id)) &&
    (i.status === "review" || (i.status === "ready" && i.draft_status === "draft")));
}
const read = async account => waiting((await api("/api/ads/auto/light?account="+encodeURIComponent(account))).ideas,account);
const title = i => i.texts?.headline || i.angle || "Нова идея";
const unavailable = '<span class="fd-caution">Банерът не се зарежда. Виж „План и идеи“.</span>';
const banner = i => i.meta_url || i.image_url || i.image_hash ?
  `<img alt="${esc(i.overlay || "Банер")}" loading="lazy" referrerpolicy="no-referrer">` : unavailable;
function imageUrl(value) {
  if (!value) return "";
  try {
    const u = new URL(value);
    return u.protocol === "https:" && !u.username && !u.password ? u.href : "";
  } catch { return ""; }
}

// One gallery and all its previews share failed links and one lazy lookup.
// Never mutate the idea itself: approval compares it with a fresh local read.
function imageLoader(account) {
  const failed = new Set();
  let batch;
  return (img,item,current,ready=()=>{}) => {
    if (!img) return;
    let url;
    async function next() {
      if (!current()) return;
      ready(false);
      if (url) failed.add(url);
      let candidate = [item.meta_url,item.image_url].map(imageUrl).find(u => u && !failed.has(u));
      if (!candidate && item.image_hash) {
        batch ??= api("/api/manager-inbox?account="+encodeURIComponent(account)+"&images=review")
          .then(r => r?.account === account ? r.images : null).catch(() => null);
        const fresh = await batch;
        if (!current()) return;
        candidate = imageUrl(fresh?.[item.image_hash]);
      }
      if (!candidate || failed.has(candidate)) {
        img.onload = img.onerror = null;
        img.outerHTML = unavailable;
        return;
      }
      url = candidate;
      img.src = url;
      if (img.complete && img.naturalWidth) ready(true);
    }
    img.onerror = next;
    img.onload = () => { if (current() && img.naturalWidth) ready(true); };
    void next();
  };
}
export function gallery(list, name) {
  return `<section class="fd-home">
    <div class="fd-bar"><h2>${esc(name)} <span class="fd-number">${num(list.length)}</span></h2>
      <a class="fd-link" href="#avtopilot/ideas">План и идеи ›</a></div>
    ${list.length ? `<div class="fd-ideas">${list.map((i,n)=>`<button type="button" class="fd-sheet fd-idea" data-idea="${n}">
      ${banner(i)}<span><b>${esc(title(i))}</b><small>${esc(i.adset_name || i.angle)}</small>
        <span class="fd-link">Преглед ›</span></span></button>`).join("")}</div>` :
      '<div class="card">Няма други идеи за преглед в този профил.</div>'}</section>`;
}
const fingerprint = i => JSON.stringify([i.account_id,i.id,i.status,i.updated_at,i.draft_status,i.draft_id,i.adset_id,
  i.image_hash,i.meta_url,i.image_url,i.angle,i.texts,i.link,i.qa]);
export function preview(E, item, current, reload, loadImage = imageLoader(E.st.acc)) {
  const account = E.st.acc;
  const valid = () => current() && E.st.tab === "pregled" && E.st.acc === account && E.acc()?.id === account;
  if (!valid() || !waiting([item],account).length) return;
  const problems = Array.isArray(item.qa?.problems) ? item.qa.problems.join(" · ") : "";
  const d = E.dialog(`<form class="mh" method="dialog"><h2>${esc(E.acc().name)} · Преглед</h2><button class="iconbtn" aria-label="Затвори">×</button></form>
    <div class="mb"><strong>${esc(title(item))}</strong>${banner(item)}
      <p>${esc(item.texts?.primary)}</p><small>${esc(item.texts?.description)}</small>
      <div>${esc(item.adset_name || item.angle)}</div>
      ${problems ? `<div class="fd-caution">${esc(problems)}</div>` : ""}
    </div><div class="mf">
      ${E.admin ? '<div class="fd-caution">В автономен режим рекламата може да тръгне автоматично от опашката. „Отхвърли“ премахва черновата.</div>' : ""}
      <a class="mfleft" href="#avtopilot/ideas">План и идеи</a>
      ${E.admin ? '<button class="btn" type="button" data-choice="reject">Отхвърли</button><button class="btn primary" type="button" data-choice="approve" disabled>В опашката</button>' : ""}
    </div>`);
  d.classList.add("focus-decision","fd-review");
  const link = d.querySelector("a");
  link.onclick = () => d.close();
  const img = d.querySelector("img"), approve = d.querySelector("[data-choice=approve]");
  let working = false;
  if (approve) approve.disabled = true;
  loadImage(img,item,()=>valid() && d.open && !working,ok => {
    if (approve) approve.disabled = !ok;
  });
  if (!E.admin) return;
  d.oncancel = event => { if (working) event.preventDefault(); };
  for (const b of d.querySelectorAll("[data-choice]")) b.onclick = async () => {
    if (working || !valid() || !d.open || !E.admin || b.disabled) return;
    const accept = b === approve;
    working = true;
    link.hidden = true;
    for (const button of d.querySelectorAll("button")) button.disabled = true;
    b.textContent = "Проверявам…";
    try {
      const fresh = (await read(account)).find(i=>String(i.id) === String(item.id));
      if (!fresh || fingerprint(item) !== fingerprint(fresh) || !valid() || !d.open || !E.admin)
        throw new Error("Идеята е променена. Отвори актуалния вариант.");
      const r = await api("/api/ads/ideas/"+item.id+"/"+(accept ? "approve" : "reject"),
        {method:"POST",body:accept ? {launch:false} : {}});
      if (String(r?.id) !== String(item.id) || r.account_id !== account || r.status !== (accept ? "ready" : "rejected"))
        throw new Error("Липсва потвърждение. Провери в „План и идеи“.");
      E.toast(accept ? "Рекламата е в опашката." : "Идеята е отхвърлена.");
    } catch (e) { E.toast(e.message,true); }
    finally { d.close(); if (valid()) await reload(); }
  };
}
export async function viewIdeaReview(root,E,current) {
  const account = E.st.acc;
  const loadImage = imageLoader(account);
  async function load() {
    if (!current()) return;
    root.innerHTML = '<div class="loading muted" role="status">Зареждам идеите…</div>';
    try {
      const list = await read(account);
      if (!current() || account !== E.st.acc) return;
      root.innerHTML = gallery(list,E.acc().name);
      for (const b of root.querySelectorAll("[data-idea]")) {
        const item = list[b.dataset.idea];
        loadImage(b.querySelector("img"),item,()=>current() && account === E.st.acc && b.isConnected);
        b.onclick = () => preview(E,item,current,load,loadImage);
      }
    } catch (e) {
      if (!current()) return;
      root.innerHTML = `<section class="card stack"><div>${esc(e.message)}</div><button class="btn" type="button">Опитай отново</button></section>`;
      root.querySelector("button").onclick = load;
    }
  }
  await load();
}
