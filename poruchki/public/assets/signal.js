// Рекламен мениджър → таб „Сигнал“ (Сигнал към Meta, етап 2): OrderDesk казва на Meta кои поръчки са потвърдени,
// доставени и върнати (Conversions API) – пикселите на магазините, какво е пратено за 7 дни, колко поръчки носят
// ключовете на клика, грешките и алармата; в Meta – „Потвърдена поръчка“ и аудиториите. Данните: /api/ads/capi (lib/capi.mts).
import { api, esc, num } from "./app.js";

const $ = (id) => document.getElementById(id);

let E; // from menidzhar.js: st, admin, toast, busy, acc
let cv = null;

export async function viewSignal(env) {
  E = env;
  const v = $("view");
  if (!cv) v.innerHTML = `<div class="loading muted">Зареждам…</div>`;
  try {
    cv = await api("/api/ads/capi");
  } catch (e) {
    v.innerHTML = `<div class="card err">${esc(e.message)}</div>`;
    return;
  }
  render();
}

const when = (iso) => {
  if (!iso) return "";
  const d = new Date(iso);
  return d.toLocaleString("bg-BG", { timeZone: "Europe/Sofia", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
};
const pct = (a, b) => (b ? `${Math.round((a / b) * 100)}%` : "–");

function render() {
  $("view").innerHTML = `${headCard()}${shopsCard()}${setupCard()}`;
  bind();
}

/** What it is, the switch, which events and the last run. */
function headCard() {
  const ev = cv.events;
  const dis = E.admin ? "" : " disabled";
  const box = (k, t, sub) => `<label class="am-sig-ev"><input type="checkbox" data-ev="${k}" ${ev[k] ? "checked" : ""}${dis}><span><b>${t}</b> <code>${esc(cv.names[k])}</code><div class="muted small">${sub}</div></span></label>`;
  return `<section class="card stack am-sig">
    <div class="row spread"><h2>Сигнал към Meta</h2>${cv.on ? `<span class="pill ok">включен</span>` : `<span class="pill">изключен</span>`}</div>
    <p class="small" style="margin:0">Сега Meta се учи от всеки, който натисне „Поръчай“ – и от тези, които после връщат пратката. OrderDesk може да казва на Meta кои поръчки са <b>потвърдени</b>, <b>доставени</b> и <b>върнати</b>. Тогава рекламата може да търси хората, които взимат пратката. Магазините продължават да пращат своето „Purchase“ – тези събития са отделни и нищо не се брои два пъти.</p>
    ${cv.alarm ? `<div class="note err small"><b>Провери:</b><br>${cv.alarm.lines.map(esc).join("<br>")}<div class="muted">${esc(when(cv.alarm.at))}</div></div>` : ""}
    ${cv.hasMeta ? "" : `<div class="note err small">Няма връзка с Meta – първо „Връзка с Meta“.</div>`}
    <div class="am-sig-evs">
      ${box("d", "Доставена", "когато клиентът вземе и плати пратката – целта на рекламите, аудитория „доставили“ и измерване")}
      ${box("c", "Потвърдена поръчка", "когато AI агентът или човек потвърди поръчката в OrderDesk – втора цел по желание")}
      ${box("r", "Върната", "отказана или върната пратка – аудитория, която рекламите да изключват")}
    </div>
    ${
      E.admin
        ? `<div class="row wrap" style="gap:8px">
            ${cv.on ? `<button class="btn" id="sgOff" type="button">Спри</button>` : `<button class="btn primary" id="sgOn" type="button">Включи сигнала</button>`}
            <button class="btn" id="sgSave" type="button">Запази</button>
            <button class="btn" id="sgRun" type="button"${cv.on ? "" : " disabled"}>Изпрати сега</button>
            <button class="btn" id="sgCheck" type="button">Провери</button>
            <label class="am-f am-inline small" title="Events Manager → пикселът → „Тестови събития“ → кодът (TEST…). Докато е попълнен, събитията отиват само там.">Тестов код <span class="am-in"><input id="sgTest" value="${esc(cv.test)}" placeholder="TEST12345" style="width:120px"></span></label>
          </div>`
        : ""
    }
    <div class="muted small">${cv.last ? `Последно: ${esc(when(cv.last.at))} – пратени ${num(cv.last.sent)}${cv.last.failed ? `, неприети ${num(cv.last.failed)}` : ""}. ` : ""}Праща на всеки 30 минути; Meta приема събития до 7 дни назад.${cv.test ? ` <b>Тестов режим</b> – събитията отиват само в „Тестови събития“.` : ""}</div>
  </section>`;
}

/** Meta's own score (Event Match Quality) for the confirmed order, next to the shop's Purchase. */
function emqCell(e) {
  if (!e) return `<span class="muted">–</span>`;
  const by = Object.fromEntries((e.events || []).map((x) => [x.name, x]));
  const one = (name, t) => (by[name]?.score != null ? `<span class="${by[name].score >= 6 ? "ok" : "err"}" title="${esc((by[name].keys || []).map((k) => `${k.id} ${k.pct}%`).join(", "))}">${t} ${String(by[name].score).replace(".", ",")}</span>` : "");
  const parts = [one(cv.names.c, "потв."), one("Purchase", "Purchase")].filter(Boolean);
  return parts.length ? parts.join("<br>") : e.err ? `<span class="muted" title="${esc(e.err)}">няма</span>` : `<span class="muted">още няма</span>`;
}

/** Per shop: its pixel, the last 7 days and the keys of the click. */
function shopsCard() {
  const dis = E.admin ? "" : " disabled";
  const rows = cv.shops
    .map((s) => {
      const w = s.week || {};
      const found = s.found?.pixel;
      const state = s.off
        ? `<span class="muted">изключен</span>`
        : !s.pixel
          ? `<span class="err">няма пиксел</span>`
          : s.error
            ? `<span class="err" title="${esc(s.error.msg)}">грешка: ${esc(s.error.msg.slice(0, 80))}</span>`
            : s.ok
              ? `<span class="ok">✓ ${esc(when(s.ok))}</span>`
              : `<span class="muted">още нищо</span>`;
      return `<tr data-shop="${esc(s.id)}">
        <td><b>${esc(s.label)}</b><div class="muted small">${esc(s.domain || "")}</div></td>
        <td><input class="am-sig-px" data-k="pixel" value="${esc(s.own)}" placeholder="${esc(found || "номер")}" inputmode="numeric"${dis}>
          <div class="muted small">${s.own ? "зададен на ръка" : found ? "намерен на сайта" : s.found?.err ? `не се отвори: ${esc(s.found.err)}` : "не е намерен"}</div></td>
        <td class="small">${state}</td>
        <td class="r">${num(w.confirmed || 0)}</td>
        <td class="r">${num(w.c || 0)}</td>
        <td class="r">${num(w.d || 0)}</td>
        <td class="r">${num(w.r || 0)}</td>
        <td class="r small" title="поръчки с ключ от клика в реклама (_fbc) / с бисквитката на пиксела (_fbp) / с IP и браузър">${pct(w.fbc || 0, w.orders)} · ${pct(w.fbp || 0, w.orders)} · ${pct(w.ip || 0, w.orders)}</td>
        <td class="r small">${emqCell(s.emq)}</td>
        <td><label class="small am-inline"><input type="checkbox" data-k="off" ${s.off ? "checked" : ""}${dis}> изкл.</label></td>
      </tr>`;
    })
    .join("");
  const pixels = [...new Set(cv.shops.map((s) => s.pixel).filter(Boolean))];
  return `<section class="card stack"><h2>Магазини и пиксели <span class="muted small">последните 7 дни</span></h2>
    <div class="scroll"><table class="tbl am-sig-tbl"><thead><tr><th>Магазин</th><th>Пиксел</th><th>Състояние</th>
      <th class="r" title="потвърдени поръчки от сайта">Потвърдени</th><th class="r">Пратени<div class="muted small">потвърдени</div></th><th class="r">Доставени</th><th class="r">Върнати</th>
      <th class="r">Ключове<div class="muted small">клик · пиксел · IP</div></th><th class="r" title="Event Match Quality: колко добре Meta разпознава хората от събитието, 1–10; Meta иска поне 6">Разпознаване<div class="muted small">от Meta, 1–10</div></th><th></th></tr></thead><tbody>${rows}</tbody></table></div>
    <p class="muted small" style="margin:0">Пикселът се намира сам от страницата на магазина (веднъж на ден). Ако е друг – напиши номера му. „Ключове“: колко от поръчките носят следа от клика в рекламата – колкото повече, толкова по-точно Meta разпознава купувача (телефонът се праща винаги, хеширан).</p>
    ${
      E.admin
        ? `<div class="row wrap" style="gap:8px"><button class="btn primary" id="sgShops" type="button">Запази пикселите</button><button class="btn" id="sgFind" type="button">Намери пикселите пак</button></div>
           <details class="small"><summary>Meta казва „няма достъп до пиксела“?</summary>
             <p>Връзката с Meta (System User „Tablo App“) трябва да има достъп до пиксела: Business Manager → Настройки → Източници на данни → Набори от данни (пиксели) → пикселът → „Присвояване на хора“ → Tablo App → <b>„Пълен контрол: управление на набора от данни“</b> (нужно е и за аудиториите). Пикселът трябва да е свързан и с рекламния профил.</p>
             <p>Само за пращането може и токен: Events Manager → пикселът → Настройки → Conversions API → „Генериране на токен за достъп“ – постави го тук:</p>
             <div class="row wrap" style="gap:8px"><select id="sgTokPx">${pixels.map((p) => `<option>${esc(p)}</option>`).join("")}</select><input id="sgTok" type="password" placeholder="токен от Events Manager" autocomplete="off" style="flex:1;min-width:200px"><button class="btn" id="sgTokSave" type="button">Запази токена</button></div>
             ${cv.shops.some((s) => s.token) ? `<div class="muted">Със свой токен: ${esc(cv.shops.filter((s) => s.token).map((s) => s.label).join(", "))}</div>` : ""}
           </details>`
        : ""
    }
  </section>`;
}

/** In Meta: the custom conversion „Потвърдена поръчка“ and the audiences, for the pixel of the chosen account's shop. */
function setupCard() {
  const a = E.acc ? E.acc() : null;
  const shop = a?.conf?.shop || a?.shop || "";
  const s = cv.shops.find((x) => x.id === shop) || null;
  const px = s?.pixel || "";
  const done = (px && cv.setup?.[px]) || null;
  const item = (x, t) =>
    x?.id
      ? `<li>✓ ${t} <span class="muted small">${esc(x.name || "")} · ${esc(x.id)}</span></li>`
      : x?.error
        ? `<li class="err">✗ ${t}: ${esc(x.error)}</li>`
        : x?.skip
          ? `<li class="muted">– ${t}: ${esc(x.skip)}</li>`
          : "";
  return `<section class="card stack"><h2>В Meta: новата цел и аудиториите${a ? ` <span class="muted small">${esc(a.name)}</span>` : ""}</h2>
    ${
      !a
        ? `<div class="note small">Избери рекламен профил горе.</div>`
        : !px
          ? `<div class="note small">${shop ? "Магазинът на профила няма пиксел – виж таблицата горе." : "Избери магазина на профила в „Цели и правила“."}</div>`
          : `<p class="small" style="margin:0">Създава в рекламния профил, за пиксела <code>${esc(px)}</code> (${esc(s.label)}):</p>
             <ul class="small" style="margin:0">
               <li><b>„Доставена поръчка (OrderDesk)“</b> – персонализирана конверсия от събитието <code>OrderDelivered</code> (категория „Покупка“): клиентът е взел и платил пратката. Тя става цел на ад сетовете. Прави се, след като първата взета пратка е стигнала до Meta.</li>
               <li><b>„Потвърдена поръчка (OrderDesk)“</b> – по желание, от <code>OrderConfirmed</code>. Прави се само ако потвърждението се отбелязва в OrderDesk (бутона „Потвърди“ или AI агента).</li>
               <li><b>„Доставили – 180 дни (OrderDesk)“</b> – аудитория от <code>OrderDelivered</code> (стари клиенти: за изключване от новите кампании или за повторна продажба).</li>
               <li><b>„Върнали пратка – 180 дни (OrderDesk)“</b> – аудитория от <code>OrderReturned</code>, за изключване.</li>
             </ul>
             ${done ? `<ul class="small" style="margin:0">${item(done.paid, "Доставена поръчка")}${item(done.conv, "Потвърдена поръчка")}${item(done.delivered, "Доставили")}${item(done.returned, "Върнали пратка")}</ul><div class="muted small">${esc(when(done.at))}</div>` : ""}
             ${E.admin ? `<div class="row"><button class="btn ${done?.paid?.id ? "" : "primary"}" id="sgSetup" type="button" data-px="${esc(px)}">${done?.paid?.id ? "Провери / създай липсващите" : "Създай в Meta"}</button></div>` : ""}`
    }
    <details class="small" ${done?.paid?.id ? "open" : ""}><summary><b>Как рекламите да гонят платената пратка</b> (прави се на ръка в Ads Manager)</summary>
      <ol>
        <li>Включи сигнала и изчакай <b>2–3 дни</b>, докато в Events Manager → пикселът се появи <code>OrderDelivered</code>. После „Създай в Meta“ горе и изчакай „Доставена поръчка (OrderDesk)“ да стане „Активна“.</li>
        <li>В Ads Manager: <b>дублирай</b> работещия ад сет (не пипай оригинала). В копието, <b>преди да го публикуваш</b>: Конверсия → Събитие за конверсия → <b>„Доставена поръчка (OrderDesk)“</b>. На вече пуснат ад сет Meta не позволява да се смени.</li>
        <li>Пусни копието до оригинала с подобен бюджет за <b>7–10 дни</b>. Гледай таб „Печалба“: кой носи повече взети пратки и печалба. Пратката се взима 1–2 дни след поръчката (в чужбина до 5), затова Meta вижда резултата по-късно – не съди копието по първите 3 дни.</li>
        <li>Ако копието е по-добро – спри оригинала и прави новите ад сетове така. Ако взетите пратки са под ~10 на седмица на ад сет, по-добре остани на „Purchase“ (Meta не може да се учи от толкова малко).</li>
        <li>Аудиторията „Върнали пратка“ сложи като <b>изключена</b> в ад сетовете за нови клиенти.</li>
      </ol>
      <p>В политиката за поверителност на магазините добави: „Изпращаме на Meta Platforms (Facebook/Instagram) хеширани (необратимо кодирани) данни за контакт и данни за статуса на поръчката (потвърдена, доставена, върната), за да измерваме и подобряваме рекламите си (Conversions API).“</p>
    </details>
  </section>`;
}

function bind() {
  if (!E.admin) return;
  const events = () => {
    const out = {};
    document.querySelectorAll("[data-ev]").forEach((i) => (out[i.dataset.ev] = i.checked));
    return out;
  };
  const post = (path, body, msg) => async (e) =>
    E.busy(e.currentTarget, async () => {
      const r = await api(`/api/ads/capi/${path}`, { method: "POST", body: typeof body === "function" ? body() : body });
      cv = r;
      if (msg) E.toast(typeof msg === "function" ? msg(r) : msg);
      render();
    });
  const base = () => ({ events: events(), test: $("sgTest")?.value || "" });
  if ($("sgOn")) $("sgOn").onclick = post("settings", () => ({ ...base(), on: true }), "Сигналът е включен – първите събития тръгват до 30 минути (или „Изпрати сега“).");
  if ($("sgOff")) $("sgOff").onclick = post("settings", () => ({ ...base(), on: false }), "Сигналът е спрян.");
  if ($("sgSave")) $("sgSave").onclick = post("settings", base, "Запазено.");
  if ($("sgRun"))
    $("sgRun").onclick = post("run", {}, (r) => (r.sent?.sent != null ? `Пратени: ${r.sent.sent}${r.sent.failed ? `, неприети: ${r.sent.failed}` : ""}.` : r.sent?.off ? "Сигналът е изключен." : "Няма нищо за пращане."));
  if ($("sgCheck")) $("sgCheck").onclick = post("check", {}, (r) => (r.alarm ? "Има неща за проверка – виж горе." : "Всичко изглежда наред."));
  if ($("sgFind")) $("sgFind").onclick = post("find", {}, "Пикселите са потърсени пак.");
  if ($("sgShops"))
    $("sgShops").onclick = post(
      "settings",
      () => {
        const shops = {};
        document.querySelectorAll("tr[data-shop]").forEach((tr) => {
          shops[tr.dataset.shop] = { pixel: tr.querySelector('[data-k="pixel"]').value.trim(), off: tr.querySelector('[data-k="off"]').checked };
        });
        return { shops };
      },
      "Пикселите са запазени.",
    );
  if ($("sgTokSave"))
    $("sgTokSave").onclick = post("settings", () => ({ token: { pixel: $("sgTokPx").value, value: $("sgTok").value } }), "Токенът е запазен (криптиран).");
  if ($("sgSetup"))
    $("sgSetup").onclick = post("setup", (e) => ({ pixel: $("sgSetup").dataset.px, account: E.st.acc }), (r) => (r.done?.ok ? "Готово – виж в Events Manager и Аудитории." : "Не всичко стана – виж грешките."));
}
