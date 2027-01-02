// Сглобява кода на страница „Селото“ за една държава от кода на българската страница.
// build(src, nodes, M, lang, base): src = {HTML, CSS, JS} от редактора, nodes = българските текстове по номер, M = превод по номер.
window.SELO_L = {
  sk: { land: 'Словакия', price: '19,90 €', ship: '4,50 €', total: '24,40 €', val: 24.4, cur: 'EUR', of: ' z ', cc: '+421',
    t: ['Doručenie na adresu', 'Pri doručení zaplatíte', 'Meno a priezvisko', 'Telefón', 'E-mail', 'Ulica a číslo domu', 'PSČ', 'Mesto alebo obec'],
    e: ['Vyplňte, prosím, toto pole.', 'Skontrolujte, prosím, e-mail.', 'Skontrolujte, prosím, telefónne číslo.'], send: 'Odosielam…',
    ok: ['Ďakujeme, vašu objednávku sme prijali.', 'Knihu tlačíme na objednávku. Keď ju odošleme, pošleme vám e-mail. Platíte až pri doručení.'], fail: 'Objednávku sa nepodarilo odoslať. Skúste to, prosím, znova.',
    who: 'Predávajúci: DD Dimitrov 26 EOOD, Sofia, Bulharsko, IČO 208651506. Vaše údaje použijeme len na vybavenie tejto objednávky.',
    a: ['Kniha v ruke', 'Otvorená kniha', 'Kniha na stole', 'Zobraziť fotografiu', 'Menší text', 'Väčší text', 'Strany prvej kapitoly', 'Fotografie knihy', 'Zavrieť', 'Predchádzajúca fotografia', 'Ďalšia fotografia', 'Žena v červenom kabáte kráča k dedine v hmle'] },
  cz: { land: 'Чехия', price: '489 Kč', ship: '119 Kč', total: '608 Kč', val: 608, cur: 'CZK', of: ' z ', cc: '+420',
    t: ['Doručení na adresu', 'Při doručení zaplatíte', 'Jméno a příjmení', 'Telefon', 'E-mail', 'Ulice a číslo domu', 'PSČ', 'Město'],
    e: ['Vyplňte prosím toto pole.', 'Zkontrolujte prosím e-mailovou adresu.', 'Zkontrolujte prosím telefonní číslo.'], send: 'Odesílám…',
    ok: ['Děkujeme, vaši objednávku jsme přijali.', 'Knihu tiskneme na objednávku. Jakmile ji odešleme, dáme vám vědět e-mailem. Platíte až při doručení.'], fail: 'Odeslání se nezdařilo. Zkuste to prosím znovu.',
    who: 'Prodávající: DD Dimitrov 26 EOOD, Sofie, Bulharsko, IČO 208651506. Údaje z formuláře použijeme jen k vyřízení vaší objednávky.',
    a: ['Kniha v ruce', 'Otevřená kniha', 'Kniha na stole', 'Zobrazit fotografii', 'Menší text', 'Větší text', 'Strany první kapitoly', 'Fotografie knihy', 'Zavřít', 'Předchozí fotografie', 'Další fotografie', 'Žena v červeném kabátě jde k vesnici v mlze'] },
  si: { land: 'Словения', price: '19,90 €', ship: '4,50 €', total: '24,40 €', val: 24.4, cur: 'EUR', of: ' od ', cc: '+386',
    t: ['Dostava na naslov', 'Ob dostavi plačate', 'Ime in priimek', 'Telefon', 'E-pošta', 'Ulica in hišna številka', 'Poštna številka', 'Kraj'],
    e: ['Prosimo, izpolnite to polje.', 'Prosimo, preverite e-poštni naslov.', 'Prosimo, preverite telefonsko številko.'], send: 'Pošiljanje naročila …',
    ok: ['Hvala, vaše naročilo smo prejeli.', 'Knjigo tiskamo po naročilu. Ko jo odpošljemo, vas obvestimo po e-pošti. Plačate šele ob dostavi.'], fail: 'Pošiljanje ni uspelo. Prosimo, poskusite znova.',
    who: 'Prodajalec: DD Dimitrov 26 EOOD, Sofija, Bolgarija, matična številka 208651506. Vaše podatke bomo uporabili samo za obdelavo tega naročila.',
    a: ['Knjiga v roki', 'Odprta knjiga', 'Knjiga na mizi', 'Poglejte fotografijo', 'Manjša pisava', 'Večja pisava', 'Strani prvega poglavja', 'Fotografije knjige', 'Zaprite', 'Prejšnja fotografija', 'Naslednja fotografija', 'Ženska v rdečem plašču gre proti vasi v megli'] },
  hr: { land: 'Хърватия', price: '19,90 €', ship: '4,50 €', total: '24,40 €', val: 24.4, cur: 'EUR', of: ' od ', cc: '+385',
    t: ['Dostava na adresu', 'Pri dostavi plaćaš', 'Ime i prezime', 'Telefon', 'Adresa e-pošte', 'Ulica i kućni broj', 'Poštanski broj', 'Mjesto'],
    e: ['Ispuni ovo polje.', 'Provjeri adresu e-pošte.', 'Provjeri broj telefona.'], send: 'Šaljem…',
    ok: ['Hvala, primili smo tvoju narudžbu.', 'Knjigu tiskamo po narudžbi. Kad je pošaljemo, javit ćemo ti se e-poštom. Plaćaš tek pri dostavi.'], fail: 'Slanje nije uspjelo. Pokušaj ponovno.',
    who: 'Prodavatelj: DD Dimitrov 26 EOOD, Sofija, Bugarska, matični broj 208651506. Tvoje podatke upotrebljavamo samo za obradu ove narudžbe.',
    a: ['Knjiga u ruci', 'Otvorena knjiga', 'Knjiga na stolu', 'Pogledaj fotografiju', 'Smanji slova', 'Povećaj slova', 'Stranice prvog poglavlja', 'Fotografije knjige', 'Zatvori', 'Prethodna fotografija', 'Sljedeća fotografija', 'Žena u crvenom kaputu ide prema selu u magli'] },
  hu: { land: 'Унгария', price: '7 290 Ft', ship: '1 890 Ft', total: '9 180 Ft', val: 9180, cur: 'HUF', of: ' / ', cc: '+36',
    t: ['Házhoz szállítás', 'Átvételkor fizetendő', 'Név', 'Telefonszám', 'E-mail-cím', 'Utca, házszám', 'Irányítószám', 'Település'],
    e: ['Kérjük, töltse ki ezt a mezőt.', 'Kérjük, ellenőrizze az e-mail-címet.', 'Kérjük, ellenőrizze a telefonszámot.'], send: 'Küldés…',
    ok: ['Köszönjük, megkaptuk a megrendelését.', 'A könyvet megrendelésre nyomtatjuk. Amint feladtuk, e-mailben értesítjük. Csak átvételkor kell fizetnie.'], fail: 'A küldés nem sikerült. Kérjük, próbálja újra.',
    who: 'Eladó: DD Dimitrov 26 EOOD (Szófia, Bulgária). Cégjegyzékszám: 208651506. A megadott adatokat kizárólag a megrendelés kezelésére használjuk fel.',
    a: ['Kézben tartott könyv', 'A nyitott könyv', 'A könyv az asztalon', 'A fénykép megnyitása', 'Kisebb betűk', 'Nagyobb betűk', 'Az első fejezet oldalai', 'Fényképek a könyvről', 'Bezárás', 'Előző fénykép', 'Következő fénykép', 'Piros kabátos nő megy a ködbe burkolózó falu felé'] }
};
window.SELO_BUILD = function (src, nodes, M, lang, base) {
  const L = window.SELO_L[lang], W = lang === 'cz' ? 'cs' : lang === 'si' ? 'sl' : lang, norm = s => s.replace(/\s+/g, ' ').trim(), cyr = /[А-Яа-яЀ-ӿ]/;
  const map = {}; nodes.forEach((t, i) => { if (i < 308 && M[i] !== undefined && !(t in map)) map[t] = M[i]; });
  Object.assign(map, { 'Отказвам': M[311], 'Приемам': M[312], 'Поверителност на Meta': M[309], 'Първа глава': M[95], 'Д. К. Вранов': M[0], 'Селото, в което никой не умира': M[12] });
  const d = new DOMParser().parseFromString(src.HTML, 'text/html'), q = s => d.querySelector(s), qa = s => [...d.querySelectorAll(s)], err = [];
  const txt = (e, t) => { if (e) e.textContent = t; else err.push('липсва елемент за: ' + t); };
  // 1. Махам каквото е само за България: другите романи, трейлъра, комплектите, снимката с трите книги
  qa('#top .tabs li').slice(1).forEach(e => e.remove()); if (!qa('#top .tabs li').length) qa('#top .tabs a').slice(1).forEach(e => e.remove());
  qa('#top .tabs a').forEach(a => a.setAttribute('href', '#nachalo'));
  qa('.hero a, .hero button').filter(e => /^Трейлър/.test(norm(e.textContent))).forEach(e => e.remove());
  const film = q('#treylar') || q('.film'); if (film) (film.closest('figure, .film') || film).remove(); qa('.film').forEach(e => e.remove());
  qa('#offer-form .more, #pick, .print, #stack .mama, #stack .sedem').forEach(e => e.remove());
  qa('#offer-form label.opt').slice(1).forEach(e => e.remove());
  const stack = q('#stack'); stack.dataset.n = '1'; delete stack.dataset.second;
  qa('#bp-root a[href]').forEach(a => { const h = a.getAttribute('href'); if (/^\/(ne-kazvay|sedem)/.test(h)) a.remove(); else if (h === '/' || /^\/seloto/.test(h)) a.setAttribute('href', '#nachalo'); });
  // 2. Текстове
  const w = d.createTreeWalker(d.body, 4), left = []; while (w.nextNode()) { const n = w.currentNode, p = n.parentElement; if (!p || /^(SCRIPT|STYLE)$/.test(p.tagName)) continue; const t = norm(n.textContent); if (t && map[t] !== undefined) n.textContent = n.textContent.replace(n.textContent.trim(), () => map[t]); }
  const consent = q('#dk-consent'); [...consent.childNodes].filter(n => cyr.test(n.textContent)).slice(0, 1).forEach(n => { n.textContent = M[308] + ' '; });
  const form = q('#offer-form'); txt(form.querySelector('.by'), M[0]); txt(form.querySelector('.opt b'), L.price); txt(form.querySelector('.fine'), M[297]); txt(q('#bar-total'), L.price); txt(q('#total'), L.total);
  // 3. Снимки и надписи за четци на екрана
  qa('img').filter(i => /c1707299/.test(i.getAttribute('src') || '')).forEach(i => { i.src = base + 'cover-' + lang + '.webp'; i.removeAttribute('srcset'); });
  qa('button.thumb').forEach((b, i) => { b.dataset.full = base + 'foto-' + (i + 1) + '-' + lang + '.webp'; b.dataset.alt = L.a[i]; b.setAttribute('aria-label', L.a[3] + ': ' + L.a[i]); const g = b.querySelector('img'); g.src = base + 'foto-' + (i + 1) + '-' + lang + '-s.webp'; g.removeAttribute('srcset'); });
  const alts = { 'Елена': M[44], 'Кметът': M[46], 'Вера': M[48], 'Залата с': M[52], 'Чешмата на': M[54], 'Желязната порта': M[56], 'Емайлирана чаша': M[62], 'Копче': M[66], 'Отворена тетрадка': M[70], 'Каменната чешма': M[74], 'Лъжица': M[78], 'Диктофон': M[82], 'Жена с червено': L.a[11], 'Корица на': M[12] };
  qa('img[alt]').forEach(i => { const k = Object.keys(alts).find(k => i.alt.startsWith(k)); if (k) i.alt = alts[k]; });
  const aria = { '#fs-down': 4, '#fs-up': 5, '#lb': 7, '#lb-x': 8, '#lb-prev': 9, '#lb-next': 10 }; for (const s in aria) q(s).setAttribute('aria-label', L.a[aria[s]]); qa('nav[aria-label]').forEach(n => { if (cyr.test(n.getAttribute('aria-label'))) n.setAttribute('aria-label', L.a[6]); });
  // 4. Форма за предварителна поръчка
  const F = [['name', 2, 'name', 'text', ''], ['phone', 3, 'tel', 'tel', L.cc + ' '], ['email', 4, 'email', 'email', ''], ['address', 5, 'street-address', 'text', ''], ['zip', 6, 'postal-code', 'text', ''], ['city', 7, 'address-level2', 'text', '']];
  const box = d.createElement('div'); box.className = 'po';
  box.innerHTML = '<dl class="po-sum"><div><dt>' + L.t[0] + '</dt><dd>' + L.ship + '</dd></div><div class="po-all"><dt>' + L.t[1] + '</dt><dd>' + L.total + '</dd></div></dl><div class="po-grid">' + F.map(f => '<label class="po-f po-' + f[0] + '"><span>' + L.t[f[1]] + '</span><input name="' + f[0] + '" type="' + f[3] + '" autocomplete="' + f[2] + '" required' + (f[4] ? ' placeholder="' + f[4] + '"' : '') + '><em role="alert"></em></label>').join('') + '</div>';
  form.querySelector('.fine').before(box); form.setAttribute('novalidate', ''); const btn = form.querySelector('button[type=submit], .btn.light'); btn.setAttribute('type', 'submit');
  const who = d.createElement('p'); who.className = 'po-who'; who.textContent = L.who; btn.after(who); const msg = d.createElement('p'); msg.className = 'po-msg'; msg.setAttribute('role', 'status'); btn.after(msg);
  const done = d.createElement('div'); done.id = 'po-done'; done.hidden = true; done.tabIndex = -1; done.innerHTML = '<p class="by">' + M[0] + '</p><h2>' + L.ok[0] + '</h2><p>' + L.ok[1] + '</p>'; form.after(done);
  txt(q('#pg-now'), '1–2' + L.of + '8'); txt(q('#fs-down'), 'A−'); txt(q('#fs-up'), 'A+');
  const root = q('#bp-root'); root.setAttribute('lang', W);
  const styles = [...d.querySelectorAll('style')].map(s => { const t = s.textContent; s.remove(); return t; }).join('\n'), links = [...d.head.querySelectorAll('link')].map(e => e.outerHTML).join('\n'); let html = (links + root.outerHTML).replace(/dk-(consent|edit|yes|no)\b/g, 'eu-$1');
  // 5. Код
  let js = src.JS.replace(/\/\*[\s\S]*?\*\//g, ''), cut = (a, b, r) => { const i = js.indexOf(a), j = js.indexOf(b, i); if (i < 0 || j < 0) return err.push('не намирам в кода: ' + a); js = js.slice(0, i) + r + js.slice(j); };
  cut("$('#play').addEventListener", "const T = B.title", '');
  cut("const form = $('#offer-form')", "const bar = $('#buybar')", "document.documentElement.lang = '" + W + "';\n  " + window.SELO_FORM.toString().replace(/^function\s*\w*/, 'function preorder') + "\n  preorder(" + JSON.stringify({ land: L.land, price: L.price, ship: L.ship, total: L.total, val: L.val, cur: L.cur, e: L.e, send: L.send, fail: L.fail, cc: L.cc, lang }) + ");\n\n  ");
  js = js.replace(/"((?:[^"\\\n]|\\.)*[А-Яа-я](?:[^"\\\n]|\\.)*)"|'((?:[^'\\\n]|\\.)*[А-Яа-я](?:[^'\\\n]|\\.)*)'/g, (m, a, b) => { const t = a !== undefined ? JSON.parse('"' + a + '"') : b; if (t === ' от ') return "'" + L.of + "'"; const r = map[norm(t)]; return r === undefined ? m : JSON.stringify(r); });
  js = js.replace(/\\s\*от\\s\*/g, '\\D+').replace(/"slug":\s*"seloto"/, '"slug": "seloto-' + lang + '"').replace(/dk-(consent|edit|yes|no)\b/g, 'eu-$1').replace("save('yes');", "save('yes');if(typeof window.clarity==='function')window.clarity('consent');");
  const scan = (s, n) => s.split('\n').forEach((l, i) => { if (cyr.test(l)) err.push(n + ' ' + (i + 1) + ': ' + (l.match(/.{0,25}[А-Яа-я].{0,40}/) || [''])[0]); });
  const noStyle = html.replace(/<style[\s\S]*?<\/style>/g, ''); scan(noStyle, 'HTML'); scan(js.replace(JSON.stringify(L.land), ''), 'JS');
  const IMP = /@import\s+(?:url\([^)]*\)|"[^"]*"|'[^']*')[^;]*;/g, all = src.CSS + '\n' + styles, imports = (all.match(IMP) || []).join('\n');
  return { HTML: html, CSS: imports + '\n' + all.replace(IMP, '').replace(/dk-(consent|edit|yes|no)\b/g, 'eu-$1') + window.SELO_CSS, JS: js, err };
};
window.SELO_FORM = function (P) {
  // Полетата на страницата попълват скритата форма на ConvertBuilder (на български), тя пази поръчката в „Изпратени форми“
  const f = document.querySelector('#offer-form'), btn = f.querySelector('button'), msg = f.querySelector('.po-msg'), done = document.querySelector('#po-done');
  const native = () => [...document.querySelectorAll('.formWidget')].find(x => /Поръчка/.test(x.textContent));
  const park = () => { const n = native(); if (n) { const g = n.closest('.grid-column'), c = g && !g.querySelector('#bp-root') ? g : n; c.classList.add('po-native'); c.inert = true; } return n; }; park(); addEventListener('load', park);
  const el = n => f.elements[n], err = (i, t) => { i.parentElement.classList.toggle('bad', !!t); i.parentElement.querySelector('em').textContent = t || ''; i.setAttribute('aria-invalid', t ? 'true' : 'false'); };
  const names = ['name', 'phone', 'email', 'address', 'zip', 'city'];
  const test = n => { const i = el(n), v = i.value.trim(); let t = ''; if (!v) t = P.e[0]; else if (n === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v)) t = P.e[1]; else if (n === 'phone' && v.replace(/\D/g, '').length < 8) t = P.e[2]; err(i, t); return !t; };
  names.forEach(n => { el(n).addEventListener('blur', () => { if (el(n).value.trim()) test(n); }); el(n).addEventListener('input', () => { if (el(n).parentElement.classList.contains('bad')) test(n); }); });
  // „0905…“ става „+421905…“, за да не го вземе формата за български номер
  const intl = v => { let d = v.replace(/[^\d+]/g, '').replace(/^00/, '+'); if (d[0] === '+') return d; const code = P.cc.slice(1); if (d.startsWith(code) && d.length > 9) return '+' + d; return P.cc + d.replace(P.lang === 'hu' ? /^06/ : /^0/, ''); };
  let busy = false;
  f.addEventListener('submit', async e => {
    e.preventDefault(); if (busy) return; const bad = names.filter(n => !test(n)); if (bad.length) { el(bad[0]).focus(); return; }
    const n = park(), label = btn.innerHTML; if (!n) { msg.textContent = P.fail; return; }
    busy = true; btn.disabled = true; msg.textContent = P.send;
    const val = { 'Име': el('name').value, 'Email': el('email').value, 'Телефон': intl(el('phone').value), 'Град': el('city').value, 'Пощенски код': el('zip').value, 'Адрес': el('address').value, 'Поръчка': P.land + ' · „Селото“ 1 бр. · ' + P.price + ' + доставка ' + P.ship + ' = ' + P.total };
    const put = (i, v) => { Object.getOwnPropertyDescriptor(Object.getPrototypeOf(i), 'value').set.call(i, v.trim()); i.dispatchEvent(new Event('input', { bubbles: true })); i.dispatchEvent(new Event('change', { bubbles: true })); };
    let ok = true; n.querySelectorAll('.form-field').forEach(r => { const k = r.textContent.replace(/[*\s]+/g, ' ').trim(), key = Object.keys(val).find(x => k.startsWith(x)), i = r.querySelector('.iti__tel-input') || r.querySelector('input,textarea'); if (key && i) { put(i, val[key]); delete val[key]; } });
    if (Object.keys(val).length) ok = false;
    const go = n.querySelector('.widget-form a.theme-button') || n.querySelector('.widget-form [data-role="submit"]');
    if (ok && go) { go.click(); ok = await new Promise(r => { const t0 = Date.now(), tick = setInterval(() => { if (!n.isConnected || /Благодар/.test(n.textContent) || !n.querySelector('.form-field') || getComputedStyle(n.querySelector('.widget-form')).display === 'none') { clearInterval(tick); r(true); } else if (Date.now() - t0 > 15000) { clearInterval(tick); r(false); } }, 200); }); } else ok = false;
    busy = false; btn.disabled = false; btn.innerHTML = label;
    if (!ok) { msg.textContent = P.fail; return; }
    msg.textContent = ''; f.hidden = true; done.hidden = false; done.focus({ preventScroll: true }); done.scrollIntoView({ block: 'center', behavior: 'smooth' });
    // Събитието Lead го праща самата форма на ConvertBuilder, второ не трябва
  });
};
window.SELO_CSS = `
/* Страница за чужбина: кодът е на цялата ширина, формата на ConvertBuilder стои скрита и само записва поръчката */
.page-layout:has(#bp-root){overflow:clip!important}
.grid-content:has(#bp-root){width:100%!important;max-width:none!important;padding:0!important;margin:0!important;display:block!important;min-height:0!important}
.grid-row:has(#bp-root),.content:has(> .grid-row #bp-root),.content-wrapper:has(#bp-root),.content:has(#bp-root){max-width:none!important;width:100%!important;padding:0!important;margin:0!important;display:block!important;min-height:0!important}
.grid-column:has(#bp-root){width:100%!important;max-width:none!important;flex:none!important;padding:0!important;margin:0!important;float:none!important}
.grid-column:has(#bp-root) .widget-row,.grid-column:has(#bp-root) .widget{width:100%!important;max-width:none!important;padding:0!important;margin:0!important}
.grid-column:has(.formWidget):not(:has(#bp-root)),.po-native{position:fixed!important;left:-300vw!important;top:0!important;width:600px!important;height:10px!important;overflow:hidden!important;opacity:0!important;pointer-events:none!important}
.bp .po{margin:18px 0 4px}
.bp .po-sum{margin:0 0 20px;display:grid;gap:6px}
.bp .po-sum div{display:flex;justify-content:space-between;gap:16px;font-size:17px;line-height:1.4;color:#c6ced2}
.bp .po-sum dt,.bp .po-sum dd{margin:0}
.bp .po-sum .po-all{padding-top:8px;border-top:1px solid rgba(230,236,234,.28);color:#f3f1ea;font-weight:700;font-size:20px}
.bp .po-grid{display:grid;grid-template-columns:1fr 1fr;gap:14px 16px}
.bp .po-name,.bp .po-address{grid-column:1/-1}
.bp .po-f{display:block;min-width:0}
.bp .po-f span{display:block;margin:0 0 6px;font-size:16px;line-height:1.3;color:#dfe5e6}
.bp .po-f input{box-sizing:border-box;width:100%;height:52px;padding:0 14px;border:1px solid rgba(230,236,234,.45);border-radius:10px;background:rgba(255,255,255,.07);color:#fff;font:inherit;font-size:18px;line-height:1.2;outline:0}
.bp .po-f input::placeholder{color:rgba(230,236,234,.55)}
.bp .po-f input:focus-visible{border-color:#fff;box-shadow:0 0 0 3px rgba(143,176,255,.55)}
.bp .po-f.bad input{border-color:#ff8a93}
.bp .po-f em{display:none;margin:6px 0 0;font-style:normal;font-size:15px;line-height:1.35;color:#ffb3b9}
.bp .po-f.bad em{display:block}
.bp .po-msg{min-height:1.4em;margin:12px 0 0;font-size:16px;color:#ffd9dc}
.bp .po-who{margin:6px 0 0;font-size:14px;line-height:1.5;color:#aeb9be}
.bp #offer-form[hidden],.bp #po-done[hidden]{display:none}
.bp #po-done{outline:0}
.bp #po-done p:last-child{font-size:20px;line-height:1.5;color:#dfe5e6}
@media(max-width:560px){.bp .po-grid{grid-template-columns:1fr 1fr}.bp .po-phone,.bp .po-email{grid-column:1/-1}}
`;
