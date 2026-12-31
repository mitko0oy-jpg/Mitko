// Cart reminder dialogs and templates.
import { api, esc, eur } from "./app.js";
import { LANG_SHORT } from "./countries.js";

const $ = (id) => document.getElementById(id);
// ---- SMS / e-mail to one cart ----
let info = null;
export async function reminderInfo(force = false) {
  if (!info || force) info = await api("/api/leads/reminders");
  $("autoDot").classList.toggle("on", Boolean(info.settings.auto));
  return info;
}
const first = (n) => String(n || "").trim().split(/\s+/)[0] || "";
// Same as shopName() in netlify/lib/sms.mts: the shop's own domain, otherwise its name without the market.
function shopName(label, domain) {
  const d = String(domain || "").trim().toLowerCase().replace(/^https?:\/\//, "").replace(/^www\./, "").replace(/[/?#].*$/, "");
  if (/^[a-z0-9.-]+\.[a-z]{2,}$/.test(d) && !/(^|\.)convertbuilder\.com$/.test(d)) return d;
  return String(label || "").replace(/\s+(BG|SK|SI|SL|HU|CZ|PL|RO|GR|EL|HR)$/i, "");
}
function fill(text, l) {
  const v = {
    "{име}": first(l.name),
    "{магазин}": shopName(l.shop_label, l.shop_domain),
    "{линк}": l.shop_domain ? `https://${l.shop_domain}${l.page && l.page.startsWith("/") ? l.page : "/"}` : "",
    "{количка}": (l.cart || []).map((c) => `• ${c}`).join("\n"),
    "{сума}": String(l.total || ""),
  };
  // {отписване} stays as it is: the server puts the customer's own link there.
  return Object.entries(v)
    .reduce((t, [k, x]) => t.split(k).join(x), text)
    .replace(/^([^\n,!?]{1,30}), ([!?.])/, "$1$2")
    .replace(/^,\s*(\p{L})/u, (_m, c) => c.toUpperCase())
    .replace(/[ \t]+([,.!])/g, "$1")
    .trim();
}
/** The texts for a cart's shop: Bulgarian for the shops in Bulgaria, the shop's language abroad. */
const langOf = (r, shop) => r.shops?.find((x) => x.id === shop)?.lang || "bg";
const textsOf = (r, shop) => {
  const lang = langOf(r, shop);
  return lang === "bg" ? r.settings : r.settings.langs[lang];
};

/** The SMS or e-mail window for a cart (l = the row from /api/leads with shop_domain and page). */
export async function openMessage(channel, l) {
  const r = await reminderInfo();
  const ready = channel === "sms" ? r.sms.configured : r.email.configured;
  const d = $("dlg");
  const s = textsOf(r, l.shop);
  d.innerHTML = `<div class="mh"><h2>${channel === "sms" ? "SMS" : "Имейл"} до ${esc(l.name || "клиента")}</h2><button class="iconbtn" data-x aria-label="Затвори">✕</button></div>
    <form class="mb" id="msgForm">
      <div class="muted small">До: <b>${esc(channel === "sms" ? l.phone : l.email)}</b> · ${esc(l.shop_label)}${langOf(r, l.shop) !== "bg" ? ` · на ${esc(r.langNames?.[langOf(r, l.shop)] || langOf(r, l.shop))}` : ""}</div>
      ${ready ? "" : `<div class="note err">${channel === "sms" ? "SMS не е свързан – добави токена от SMSAPI в Настройки → SMS." : "Имейлът не е свързан – добави ключ от Brevo в „Напомняния“."}</div>`}
      ${channel === "email" ? `<label>Тема<input type="text" name="subject" value="${esc(fill(s.emailSubject, l))}"></label>` : ""}
      <label>Текст<textarea name="text" rows="${channel === "sms" ? 4 : 9}" style="width:100%;font:inherit;border:1px solid var(--line);border-radius:10px;padding:8px 10px;background:var(--surface)">${esc(fill(channel === "sms" ? s.sms : s.emailText, l))}</textarea></label>
      ${channel === "sms" ? `<div class="muted small" id="smsLen"></div>` : `<div class="muted small">Накрая се добавя линк за отписване.</div>`}
      <p class="err small" id="msgErr"></p>
    </form>
    <div class="mf"><button class="btn" data-x>Откажи</button><button class="btn primary" id="msgSend" ${ready ? "" : "disabled"}>Изпрати</button></div>`;
  d.showModal();
  d.querySelectorAll("[data-x]").forEach((b) => (b.onclick = () => d.close()));
  const f = $("msgForm");
  const len = () => {
    if (channel !== "sms") return;
    const t = f.text.value;
    const uni = /[^\x00-\x7f]/.test(t);
    const parts = t.length <= (uni ? 70 : 160) ? 1 : Math.ceil(t.length / (uni ? 67 : 153));
    $("smsLen").textContent = `${t.length} знака · ${parts} SMS${uni ? " (кирилица)" : ""}`;
  };
  if (channel === "sms") f.text.oninput = len;
  len();
  return new Promise((done) => {
    d.onclose = () => done(false);
    $("msgSend").onclick = async () => {
      $("msgSend").disabled = true;
      try {
        await api(`/api/leads/${l.id}`, { method: "POST", body: { action: channel, text: f.text.value, subject: f.subject?.value } });
        d.onclose = null;
        d.close();
        done(true);
      } catch (e) {
        $("msgErr").textContent = e.message;
        $("msgSend").disabled = false;
      }
    };
  });
}

// ---- the reminder settings (owner) ----
// The languages of the reminders (the server sends the ones it knows – `langs` in the settings).
const LANGS = ["bg", "sk", "sl", "hu", "cs", "pl", "ro", "el", "hr"];
// The same as gsmSafe() on the server: letters with marks that SMS does not have lose them (ł → l, đ → dj),
// Greek letters become capitals without accents (Α = A…).
const GSM_KEEP = new Set([..."@£$¥èéùìòÇØøÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ¤¡ÄÖÑÜ§¿äöñüà€"]);
const PLAIN = { ł: "l", Ł: "L", đ: "dj", Đ: "Dj", ı: "i", ħ: "h", Ħ: "H" };
const GREEK_AS_LATIN = { Α: "A", Β: "B", Ε: "E", Ζ: "Z", Η: "H", Ι: "I", Κ: "K", Μ: "M", Ν: "N", Ο: "O", Ρ: "P", Τ: "T", Υ: "Y", Χ: "X" };
const gsm = (t) =>
  t.replace(/[^\x00-\x7f]/g, (ch) => {
    if (GSM_KEEP.has(ch)) return ch;
    if (PLAIN[ch]) return PLAIN[ch];
    if (/[\u0370-\u03ff\u1f00-\u1fff]/.test(ch)) {
      const up = ch.normalize("NFD").replace(/\p{M}/gu, "").toUpperCase().replace("ς", "Σ");
      return GREEK_AS_LATIN[up] ?? up;
    }
    return ch.normalize("NFD").replace(/\p{M}/gu, "");
  });
/** „За 30 дни: 3 изпратени · 50% отворени имейли · 1 поръчка за 24,50 €“ – какво е донесла една стъпка. */
export function stepNumbers(st) {
  if (!st || !st.sent) return "За 30 дни: още няма изпратени";
  const parts = [st.sent === 1 ? "1 изпратено" : `${st.sent} изпратени`];
  // Opened is known only for the letters that carry the picture (the SMS and the older letters do not).
  if (st.tracked) parts.push(`${Math.round((st.opened / st.tracked) * 100)}% отворени имейли`);
  parts.push(st.orders === 1 ? `1 поръчка за ${eur(st.sum, true)}` : st.orders ? `${st.orders} поръчки за ${eur(st.sum, true)}` : "0 поръчки");
  if (st.failed) parts.push(st.failed === 1 ? "1 неуспешно" : `${st.failed} неуспешни`);
  return `За 30 дни: ${parts.join(" · ")}`;
}
export async function openReminderSettings(isAdmin) {
  const r = await reminderInfo(true);
  const s = r.settings;
  const nums = (step) => `<div class="remnum muted small" data-step="${step}">${esc(stepNumbers((r.stats?.steps || []).find((x) => x.step === step)))}</div>`;
  const d = $("dlg");
  const dis = isAdmin ? "" : "disabled";
  d.innerHTML = `<div class="mh"><h2>Напомняния за незавършени поръчки</h2><button class="iconbtn" data-x aria-label="Затвори">✕</button></div>
    <form class="mb" id="remForm" autocomplete="off">
      <fieldset class="form">
        <legend>Канали</legend>
        <div>SMS: ${r.sms.configured ? `<span class="ok">свързан ✓</span>` : `<span class="err">не е свързан</span> – <a href="/nastroiki/#sms">Настройки → SMS</a>`}</div>
        <div>Имейл (Brevo): ${r.email.configured ? `<span class="ok">свързан ✓</span> · от ${esc(r.email.fromName ? `${r.email.fromName} <${r.email.fromEmail}>` : r.email.fromEmail)}${r.email.source === "env" ? " (от Netlify)" : ""}` : `<span class="err">не е свързан</span>`}</div>
        <details ${r.email.configured ? "" : "open"}><summary class="small">Свържи имейла</summary>
          <p class="muted small">Brevo праща до 300 имейла на ден безплатно: brevo.com → регистрация → SMTP &amp; API → API Keys → нов ключ. Подателят трябва да е потвърден в Brevo (Senders &amp; IP).</p>
          <div class="grid2">
            <label>Ключ (API key)<input type="password" name="key" placeholder="${r.email.source === "app" ? "сложен е – само за смяна" : "xkeysib-…"}" ${dis}></label>
            <label>Имейл на подателя<input type="text" name="fromEmail" value="${esc(r.email.fromEmail || "")}" placeholder="shop@beevenom.bg" ${dis}></label>
            <label>Име на подателя<input type="text" name="fromName" value="${esc(r.email.fromName || "")}" placeholder="BeeVenom" ${dis}></label>
            <label>Имейл за въпроси от клиентите<input type="text" name="contact" value="${esc(r.email.contact || "")}" placeholder="pomosht@magazin.bg" ${dis}></label>
          </div>
        </details>
      </fieldset>
      <fieldset class="form">
        <legend>Автоматично</legend>
        <label class="chk"><input type="checkbox" name="auto" ${s.auto ? "checked" : ""} ${dis}> <span><b>Пращай напомнянията сами</b> (между 9:00 и 21:00, до 72 ч след количката, всяко по веднъж)</span></label>
        <div class="remstep"><b>1.</b> след <input type="number" name="a1" min="10" max="1440" value="${s.step1.after}" ${dis}> минути
          <label class="chk"><input type="checkbox" name="s1" ${s.step1.sms ? "checked" : ""} ${dis}> SMS</label>
          <label class="chk"><input type="checkbox" name="e1" ${s.step1.email ? "checked" : ""} ${dis}> Имейл</label></div>
        ${nums("auto1")}
        <div class="remstep"><label class="chk"><input type="checkbox" name="on2" ${s.step2.on ? "checked" : ""} ${dis}> <b>2.</b></label> след <input type="number" name="a2" min="2" max="71" value="${s.step2.after}" ${dis}> часа
          <label class="chk"><input type="checkbox" name="s2" ${s.step2.sms ? "checked" : ""} ${dis}> SMS</label>
          <label class="chk"><input type="checkbox" name="e2" ${s.step2.email ? "checked" : ""} ${dis}> Имейл</label></div>
        ${nums("auto2")}
        <div class="remstep"><label class="chk"><input type="checkbox" name="on3" ${s.step3.on ? "checked" : ""} ${dis}> <b>3.</b></label> след <input type="number" name="a3" min="2" max="71" value="${s.step3.after}" ${dis}> часа
          <label class="chk"><input type="checkbox" name="s3" ${s.step3.sms ? "checked" : ""} ${dis}> SMS</label>
          <label class="chk"><input type="checkbox" name="e3" ${s.step3.email ? "checked" : ""} ${dis}> Имейл</label>
          <span class="muted small">последно – със свой имейл (долу в „Текстове“)</span></div>
        ${nums("auto3")}
        <p class="muted small">Не се праща, ако клиентът вече е поръчал, ако количката е скрита или ако се е отписал. Проверката е на всеки 30 минути.</p>
        <p class="muted small">Поръчката се брои на последното напомняне преди нея. „Отворени“ е приблизително: брои се, когато пощата на клиента зареди малка картинка в писмото – някои пощи я зареждат сами, други я спират.</p>
      </fieldset>
      <fieldset class="form">
        <legend>Магазини</legend>
        <p class="muted small">Кой магазин какво праща. Текстът е на езика на магазина.</p>
        <table class="remshops"><thead><tr><th>Магазин</th><th>Език</th><th>SMS</th><th>Имейл</th></tr></thead><tbody>
          ${(r.shops || [])
            .map((sh) => {
              const o = s.shops?.[sh.id] || { sms: true, email: true };
              return `<tr data-shop="${esc(sh.id)}"><td>${esc(sh.label)}</td><td class="muted small">${esc(r.langNames?.[sh.lang] || sh.lang)}</td>
                <td><input type="checkbox" class="shs" aria-label="SMS – ${esc(sh.label)}" ${o.sms ? "checked" : ""} ${dis}></td>
                <td><input type="checkbox" class="she" aria-label="Имейл – ${esc(sh.label)}" ${o.email ? "checked" : ""} ${dis}></td></tr>`;
            })
            .join("")}
        </tbody></table>
      </fieldset>
      <fieldset class="form">
        <legend>Текстове</legend>
        <div class="seg remlangs" role="tablist">${LANGS.map((k, i) => `<button type="button" data-lang="${k}" class="${i ? "" : "on"}">${esc(LANG_SHORT[k])}</button>`).join("")}</div>
        ${LANGS.map((k, i) => {
          const t = k === "bg" ? s : s.langs[k];
          return `<div class="remtexts" data-lang="${k}" ${i ? "hidden" : ""}>
            <label>SMS<textarea name="sms_${k}" rows="3" ${dis}>${esc(t.sms)}</textarea></label>
            <div class="muted small smsn" data-for="sms_${k}"></div>
            <label>Тема на имейла<input type="text" name="emailSubject_${k}" value="${esc(t.emailSubject)}" ${dis}></label>
            <label>Имейл<textarea name="emailText_${k}" rows="8" ${dis}>${esc(t.emailText)}</textarea></label>
            <label>Тема на последното (3-то) напомняне<input type="text" name="lastSubject_${k}" value="${esc(t.lastSubject)}" ${dis}></label>
            <label>Имейл на последното (3-то) напомняне<textarea name="lastText_${k}" rows="8" ${dis}>${esc(t.lastText)}</textarea></label>
          </div>`;
        }).join("")}
        <p class="muted small">Може: {име}, {магазин}, {линк} (страницата, от която е поръчвал), {количка}, {сума}, а в SMS и {отписване} (къс линк за отписване – удължава SMS-а). В SMS-ите за чужбина буквите като č, š, ő стават c, s, o – така едно SMS побира 160 знака, а не 70.</p>
      </fieldset>
      <p class="muted small">По закон (GDPR) рекламни SMS и имейли се пращат с основание: добре е във формата да има отметка за съгласие или поне изречението от „Как се включва на сайта“ в политиката за поверителност. Всеки имейл има линк за отписване. В политиката добави и че в имейлите има картинка, по която се вижда дали писмото е отворено.</p>
      <p class="err small" id="remErr"></p>
    </form>
    <div class="mf"><button class="btn" data-x>Затвори</button>${isAdmin ? `<button class="btn primary" id="remSave">Запази</button>` : ""}</div>`;
  d.showModal();
  d.querySelectorAll("[data-x]").forEach((b) => (b.onclick = () => d.close()));
  d.querySelectorAll(".remlangs button").forEach(
    (b) =>
      (b.onclick = () => {
        d.querySelectorAll(".remlangs button").forEach((x) => x.classList.toggle("on", x === b));
        d.querySelectorAll(".remtexts").forEach((x) => (x.hidden = x.dataset.lang !== b.dataset.lang));
      }),
  );
  // How many SMS each text costs (without the name, link and the like – roughly).
  d.querySelectorAll(".smsn").forEach((n) => {
    const ta = d.querySelector(`[name="${n.dataset.for}"]`);
    const upd = () => {
      const t = n.dataset.for === "sms_bg" ? ta.value : gsm(ta.value);
      const uni = /[^\x00-\x7f€éèùìòäöüñàÄÖÜÑÉ]/.test(t);
      n.textContent = `≈ ${t.length} знака без името и линка · ${uni ? "кирилица/знаци – 70 на SMS" : "160 на SMS"}`;
    };
    ta.addEventListener("input", upd);
    upd();
  });
  if (!isAdmin) return;
  $("remSave").onclick = async () => {
    const f = $("remForm");
    $("remSave").disabled = true;
    $("remErr").textContent = "";
    try {
      if (f.key.value.trim() || f.fromEmail.value.trim() !== (r.email.fromEmail || "") || f.fromName.value.trim() !== (r.email.fromName || "") || f.contact.value.trim() !== (r.email.contact || ""))
        await api("/api/leads/email", { method: "POST", body: { key: f.key.value, fromEmail: f.fromEmail.value, fromName: f.fromName.value, contact: f.contact.value } });
      await api("/api/leads/reminders", {
        method: "POST",
        body: {
          auto: f.auto.checked,
          step1: { after: Number(f.a1.value), sms: f.s1.checked, email: f.e1.checked },
          step2: { on: f.on2.checked, after: Number(f.a2.value), sms: f.s2.checked, email: f.e2.checked },
          step3: { on: f.on3.checked, after: Number(f.a3.value), sms: f.s3.checked, email: f.e3.checked },
          sms: f.sms_bg.value,
          emailSubject: f.emailSubject_bg.value,
          emailText: f.emailText_bg.value,
          lastSubject: f.lastSubject_bg.value,
          lastText: f.lastText_bg.value,
          langs: Object.fromEntries(
            LANGS.filter((k) => k !== "bg").map((k) => [
              k,
              { sms: f[`sms_${k}`].value, emailSubject: f[`emailSubject_${k}`].value, emailText: f[`emailText_${k}`].value, lastSubject: f[`lastSubject_${k}`].value, lastText: f[`lastText_${k}`].value },
            ]),
          ),
          shops: Object.fromEntries([...d.querySelectorAll(".remshops tr[data-shop]")].map((tr) => [tr.dataset.shop, { sms: tr.querySelector(".shs").checked, email: tr.querySelector(".she").checked }])),
        },
      });
      await reminderInfo(true);
      d.close();
    } catch (e) {
      $("remErr").textContent = e.message;
      $("remSave").disabled = false;
    }
  };
}
