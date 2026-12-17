import {api, esc, eur} from "./app.js";

const changed = "Предложението вече не е актуално. Прегледай обновеното табло.";
const day = s => /^\d{4}-\d{2}-\d{2}$/.test(s) ? s.split("-").reverse().join(".") : "";
const localId = v => /^[1-9]\d*$/.test(String(v)) && Number.isSafeInteger(Number(v));
const metaId = v => typeof v === "string" && /^\d{3,30}$/.test(v);
const cash = v => eur(v, true);

// Snapshot the exact object, amount and draft seen in the dialog. A change to a
// background suggestion must never change the request behind its open button.
function describe({mode, action:a}) {
  const semi = mode === "semi";
  if (!a || (semi ? !localId(a.id) : mode !== "manual")) return;
  const {kind, level, reason, key} = a;
  const id = semi ? a.object_id : a.id;
  const name = semi ? a.object_name : a.name;
  if (!metaId(id) || !name || typeof key !== "string") return;
  const base = {id, name, key, kind, level, reason, proposal:semi ? String(a.id) : null};
  if (kind === "budget" && key === "budget:"+id && ["campaign","adset"].includes(level)) {
    const from = semi ? a.before?.eur : a.from;
    const to = semi ? a.after?.eur : a.to;
    if (!Number.isFinite(from) || !Number.isFinite(to) || from <= 0 || to < 1 || from === to) return;
    return {...base, from, to, title:"Дневен бюджет", button:"Промени бюджета",
      subject:level === "campaign" ? "Кампания" : "Рекламна група",
      effect:cash(from)+" → "+cash(to)+" на ден"};
  }
  if (level !== "ad") return;
  if (kind === "pause" && key === "pause:"+id)
    return {...base, title:"Спиране на реклама", subject:"Реклама", button:"Спри рекламата",
      effect:"Рекламата ще спре да се показва в Meta."};
  const draftId = semi ? key.split(":").at(-1) : a.draftId;
  if (!localId(draftId)) return;
  if (kind === "launch_draft" && key === "launch:"+draftId)
    return {...base, draftId:Number(draftId), title:"Пускане на реклама", subject:"Нова реклама", button:"Пусни рекламата",
      effect:"Рекламата ще се публикува като активна и може да изразходва бюджет."};
  if (kind === "swap" && key === "swap:"+id+":"+draftId)
    return {...base, draftId:Number(draftId), title:"Смяна на реклама", subject:"Текуща реклама", button:"Смени рекламата",
      effect:"Първо ще се пусне новата реклама, след това ще спре текущата."};
}

async function verifyManual(item, action) {
  const {account, days} = item;
  const r = await api("/api/ads/report?account="+account+"&days="+days);
  const last = Date.parse(r?.account?.synced_at);
  if (r?.account?.id !== account || r.mode !== "manual" || r.stale || r.account.last_error ||
      !Number.isFinite(last) || Date.now()-last > 3*3600000 || r.days !== days ||
      r.from !== item.from || r.to !== item.to || r.goals?.lookbackDays !== days) throw new Error(changed);
  const current = r.actions?.find(x => x.key === action.key);
  if (!current || ["id","level","kind","name","draftId","from","to"].some(k => (current[k] ?? null) !== (action[k] ?? null)))
    throw new Error(changed);
}

// A draft can be edited without changing its ID. Recheck the version that
// the owner saw before asking the existing launch/approval endpoint to run.
async function draftFor(account, action) {
  const data = await api("/api/ads/drafts?account="+account);
  const d = data?.drafts?.find(x => Number(x.id) === action.draftId);
  if (!d || d.account_id !== account || d.status !== "ready" ||
      (action.kind === "launch_draft" && (d.adset_id !== action.id || d.name !== action.name))) throw new Error(changed);
  return {name:d.name, group:d.adset_name, id:d.adset_id, page:d.page_id, link:d.link, hash:d.image_hash,
    title:d.texts?.headline, text:d.texts?.primary, description:d.texts?.description, cta:d.cta};
}

async function send(account, a, reject) {
  const post = (url, body) => api(url, {method:"POST", body});
  if (a.proposal) {
    const x = await post("/api/ads/proposals/"+a.proposal+(reject?"/reject":"/approve"), {account, expectedMode:"semi"});
    return String(x?.id) === a.proposal && x.status === (reject ? "rejected" : "done");
  }
  if (reject) return false;
  if (a.kind === "launch_draft") return !!(await post("/api/ads/drafts/"+a.draftId+"/launch",{status:"ACTIVE"}))?.adId;
  const {kind, id, level, to, reason, draftId} = a;
  return !!(await post("/api/ads/do",{account, kind, level, id, to, reason, draftId, suggested:true}))?.id;
}

export function openDecision(E, item, refresh) {
  const {account, mode, days, from, to} = item;
  const a = describe(item);
  const tab = E.st.tab;
  const valid = () => {
    const active = E.acc();
    return E.admin && E.st.tab === tab && E.st.acc === account &&
      active?.id === account && active.mode === mode && (mode !== "semi" || active.managed);
  };
  if (!a || item.stale || !/^act_\d{3,30}$/.test(account) || !valid() ||
      !day(from) || !day(to) || !Number.isInteger(days) || days < 1 || days > 30 ||
      (item.action.account_id && item.action.account_id !== account)) {
    E.toast(changed,true);
    return;
  }
  const period = day(from) + (from === to ? "" : " – " + day(to));
  const d = E.dialog(`<div class="mh"><h2 id="fd-title">${a.title}</h2>
    <button class="iconbtn" type="button" aria-label="Затвори" data-fd-close>✕</button></div>
    <div class="mb">
      <div class="small muted">${esc(E.acc().name || item.accountName)} · ${period}</div>
      <div class="fd-target"><div class="small muted">${a.subject}</div><b>${esc(a.name)}</b></div>
      <strong class="fd-effect">${esc(a.effect)}</strong>
      ${a.reason ? `<div>${esc(a.reason)}</div>` : ""}
      ${a.draftId ? '<div data-fd-draft></div>' : ""}
      <div class="small muted" role="status" data-fd-note hidden></div>
    </div>
    <div class="mf">
      ${a.proposal ? '<button class="btn" type="button" data-fd-reject>Отхвърли</button>' : '<button class="btn" type="button" data-fd-back>Отказ</button>'}
      <button class="btn primary" type="button" data-fd-apply disabled>${a.button}</button>
    </div>`);
  d.classList.add("focus-decision");
  d.setAttribute("aria-labelledby","fd-title");
  const field = key => d.querySelector("[data-fd-"+key+"]");
  const note = field("note"), apply = field("apply"), reject = field("reject");
  let busy = false, verified = 0, draft = null, reload = false;
  const status = (message, error=false) => {
    note.className = error ? "err small" : "muted small";
    note.textContent = message;
    note.hidden = !message;
  };
  const update = async () => {
    if (E.st.acc !== account || E.st.tab !== tab) return;
    try { await refresh(); } catch { E.toast("Таблото не се обнови. Презареди преди ново решение.",true); }
  };
  field("close").onclick = () => d.close();
  if (!reject) field("back").onclick = () => d.close();
  d.addEventListener("close",()=>{ if (reload && !busy) void update(); });
  d.addEventListener("cancel",e=>{ if (busy) e.preventDefault(); });

  async function check() {
    try {
      if (!a.proposal || a.draftId) {
        status("Проверявам предложението…");
        const [latest] = await Promise.all([a.draftId ? draftFor(account,a) : null, !a.proposal ? verifyManual({account,days,from,to},a) : null]);
        if (!d.open || busy) return;
        if (!valid()) throw new Error(changed);
        if (latest) {
          draft = latest;
          const label = a.kind === "swap" ? "Нова реклама · " + draft.name + " · " : "Група · ";
          field("draft").innerHTML = `<div class="fd-target"><b>${esc(label)}</b>${esc(draft.group)}</div>
            <details><summary>Текст и страница</summary><strong>${esc(draft.title)}</strong>
            <p>${esc(draft.text)}</p><div class="small muted">${esc(draft.link)}</div></details>`;
        }
      }
      verified = Date.now();
      status("");
      apply.disabled = false;
    } catch (e) {
      if (!d.open || busy) return;
      reload = true;
      status(e.message || changed,true);
    }
  }

  async function decide(decline) {
    if (!d.open || busy || (decline ? !reject : !verified)) return;
    busy = true;
    for (const b of d.querySelectorAll("button")) b.disabled = true;
    status(decline ? "Отхвърлям предложението…" : "Изпълнявам промяната…");
    try {
      if (!valid()) throw new Error(changed);
      if (!decline && !a.proposal && Date.now()-verified > 30000) await verifyManual({account,days,from,to},a);
      if (!decline && draft && JSON.stringify(await draftFor(account,a)) !== JSON.stringify(draft)) throw new Error(changed);
      if (!valid() || !d.open) throw new Error(changed);
      if (!await send(account,a,decline)) throw new Error("Няма потвърждение. Провери дневника преди нов опит.");
      E.toast(decline ? "Предложението е отхвърлено." : "Промяната е изпълнена.");
    } catch (e) {
      E.toast(e.message || "Провери дневника преди нов опит.",true);
    } finally {
      d.close();
      await update();
    }
  }
  apply.onclick = () => decide(false);
  if (reject) reject.onclick = () => decide(true);
  void check();
  return d;
}
