/* =========================================================================
   Дългата страница на продукта – по реда и с ефектите на beeevenom.eu.
   renderLanding(p) пише страницата в #product; bvEffects(root) пуска ефектите.
   Съдържанието е в landing-data.js (LANDING, CAT_LANDING), цените – в data.js.
   ========================================================================= */

const WAVE = color => `<div class="bv-wave" aria-hidden="true" style="color:${color}"><svg class="bv-wave__back" viewBox="0 0 2880 80" preserveAspectRatio="none"><path d="M0 46C240 16 480 16 720 46S1200 76 1440 46 1920 16 2160 46 2640 76 2880 46V80H0Z"/></svg><svg class="bv-wave__front" viewBox="0 0 2880 80" preserveAspectRatio="none"><path d="M0 40C240 70 480 70 720 40S1200 10 1440 40 1920 70 2160 40 2640 10 2880 40V80H0Z"/></svg></div>`;
const HEX_SPOTS = [[4, 12, 46, 0, 9], [90, 8, 34, 1.5, 11], [82, 46, 54, .8, 10], [8, 62, 30, 2.2, 12], [48, 92, 40, 3, 9.5], [94, 86, 26, 1.1, 13]];
const hexes = t => `<div class="bv-hexes" aria-hidden="true">${HEX_SPOTS.map(([x, y, w, d, tt]) => t
  ? `<svg class="bv-hex bv-hex--s" style="left:${x}%;top:${y}%;width:${w}px;animation-delay:${d}s;animation-duration:${tt}s" viewBox="0 0 24 24"><path d="${SHAPES[t.shape]}"/></svg>`
  : `<svg class="bv-hex" style="left:${x}%;top:${y}%;width:${w}px;animation-delay:${d}s;animation-duration:${tt}s" viewBox="0 0 56 64"><path d="M28 2 54 17v30L28 62 2 47V17Z"/></svg>`).join('')}</div>`;
const SPARKS = `<span class="bv-sparks" aria-hidden="true">${[[9, 5, 0], [22, 7, 1.3], [35, 4, 2.4], [48, 6, .6], [61, 5, 1.9], [74, 7, .9], [88, 4, 2.9], [55, 3, 3.3]]
  .map(([l, s, d]) => `<i style="left:${l}%;width:${s}px;height:${s}px;animation-delay:${d}s"></i>`).join('')}</span>`;
const HONEY = BVM(BV.extra, 'honey-drop.webp');
const FLOAT_SPOTS = [[3, 20, 74, .8], [97, 38, 54, .5], [95, 84, 124, .9], [6, 78, 44, .4]];
const floaters = t => `<div class="bv-floaters" aria-hidden="true">${FLOAT_SPOTS.map(([x, y, sz, z]) => `<span class="bv-floater${t ? ' bv-floater--s' : ''}" style="--fx:${x}%;--fy:${y}%;--flsz:${t ? Math.round(sz * .62) : sz}px;--fz:${z}">${t
  ? `<svg viewBox="0 0 24 24"><path d="${SHAPES[t.shape]}"/></svg>`
  : `<img src="${HONEY}" alt="" loading="lazy" decoding="async">`}</span>`).join('')}</div>`;

/* ---------- характерът на продукта (THEMES в landing-data.js) ---------- */
const SHAPES = {
  drop: 'M12 2.5C12 2.5 5 10.6 5 15.2a7 7 0 0 0 14 0C19 10.6 12 2.5 12 2.5Z',
  bubble: 'M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18Z',
  dot: 'M12 6.5a5.5 5.5 0 1 0 0 11a5.5 5.5 0 1 0 0-11Z',
  leaf: 'M20.5 3.5C11 3.5 4 8.5 4 17.5c0 1 .1 2 .3 3C13.5 20.5 20.5 14 20.5 3.5ZM4.3 20.5C8 14 12 10.5 17 7.5',
  sparkle: 'M12 1.5c.9 5.6 4.9 9.6 10.5 10.5c-5.6.9-9.6 4.9-10.5 10.5c-.9-5.6-4.9-9.6-10.5-10.5C7.1 11.1 11.1 7.1 12 1.5Z',
  heart: 'M12 21s-8.5-5.4-8.5-11.2A4.8 4.8 0 0 1 12 6.9a4.8 4.8 0 0 1 8.5 2.9C20.5 15.6 12 21 12 21Z',
  bolt: 'M13.5 1.5 4 13.5h7l-1.5 9 10-12.5h-7.2l1.2-8.5Z',
  flame: 'M12 1.5c.8 4.2 6.5 6.6 6.5 13a6.5 6.5 0 0 1-13 0c0-3.4 2-5.6 3.3-7.4.2 2.2 1.2 3.6 2.6 3.9C11 8.2 10.8 4.6 12 1.5Z',
  sun: 'M12 6.2a5.8 5.8 0 1 0 0 11.6a5.8 5.8 0 1 0 0-11.6ZM12 .8v3M12 20.2v3M.8 12h3M20.2 12h3M4.1 4.1l2.1 2.1M17.8 17.8l2.1 2.1M4.1 19.9l2.1-2.1M17.8 6.2l2.1-2.1'
};
const hexRgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
const mixC = (a, b, k) => { const x = hexRgb(a), y = hexRgb(b); return '#' + x.map((v, i) => Math.round(v + (y[i] - v) * k).toString(16).padStart(2, '0')).join(''); };
const rgbT = h => hexRgb(h).join(',');
function themeVars(t) {
  const W = '#ffffff', K = '#000000', { a, d, n } = t;
  const bg = t.bg || mixC(a, W, .955), sh = rgbT(mixC(n, K, .1));
  const pat = `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 64 64"><g fill="none" stroke="${a}" stroke-opacity=".2" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"><path transform="translate(6 6) scale(.9)" d="${SHAPES[t.shape]}"/><path transform="translate(38 36) scale(.75) rotate(20 12 12)" d="${SHAPES[t.shape]}"/></g></svg>`;
  return {
    '--honey': a, '--honey-d': d, '--honey-50': mixC(a, W, .92), '--honey-100': mixC(a, W, .8), '--cream': bg,
    '--night': n, '--night-2': mixC(n, W, .08), '--ink': mixC(n, K, .15), '--ink-2': mixC(n, W, .22), '--muted': mixC(n, W, .38), '--line': mixC(a, W, .84),
    '--acc': mixC(d, K, .12), '--acc-d': mixC(d, K, .2), '--acc2': mixC(d, K, .05), '--gt1': mixC(d, K, .3), '--gt2': d, '--gt3': a,
    '--tx': mixC(a, W, .35), '--dkt': mixC(n, W, .9), '--dkm': mixC(n, W, .78), '--dkm2': mixC(n, W, .7),
    '--hl': mixC(a, W, .3), '--bd': mixC(a, W, .55), '--tint1': mixC(a, W, .62), '--tint2': mixC(a, W, .86),
    '--tglow': rgbT(mixC(a, W, .35)), '--t1rgb': rgbT(a), '--t2rgb': rgbT(d), '--tint1rgb': rgbT(mixC(a, W, .62)), '--tint2rgb': rgbT(mixC(a, W, .86)),
    '--creamrgb': rgbT(bg), '--sh': sh,
    '--shadow': `0 1px 2px rgba(${sh},.06),0 8px 24px rgba(${sh},.08)`, '--shadow-l': `0 2px 6px rgba(${sh},.08),0 22px 50px rgba(${sh},.14)`,
    '--pat': `url("data:image/svg+xml,${encodeURIComponent(pat)}")`,
    '--dust-a': rgbT(mixC(a, W, .85)), '--dust-b': rgbT(mixC(a, W, .4)), '--dust-c': rgbT(a),
    '--seal1': mixC(a, W, .45), '--seal2': a, '--seal3': d,
    // тъмно начало: заглавието и малките надписи светят в цвета на продукта
    ...(t.dark ? { '--gt1': a, '--gt2': mixC(a, W, .35), '--gt3': mixC(a, W, .6), '--acc2': mixC(a, W, .3) } : {})
  };
}
const DECO_SPOTS = [[-7, 12, 46, 0], [90, 2, 32, 1.2], [97, 50, 40, .6], [-3, 66, 30, 2], [80, 86, 26, 1.6]];
const stageDeco = t => t ? DECO_SPOTS.map(([x, y, w, dl]) => `<span class="bv-deco" aria-hidden="true" style="left:${x}%;top:${y}%;width:${w}px;animation-delay:-${dl}s"><svg viewBox="0 0 24 24"><path d="${SHAPES[t.shape]}"/></svg></span>`).join('') : '';
const GRAD = '<svg class="bv-defs" width="0" height="0" aria-hidden="true" focusable="false"><defs><linearGradient id="bvp-grad" x1="0" y1="0" x2="1" y2="1"><stop offset="0" style="stop-color:var(--tint2)"/><stop offset=".45" style="stop-color:var(--honey)"/><stop offset="1" style="stop-color:var(--honey-d)"/></linearGradient></defs></svg>';

const hTxt = a => a ? `${esc(a[0] || '')}${a[1] ? `<em class="bv-accent">${esc(a[1])}</em>` : ''}${esc(a[2] || '')}` : '';
const arr = '<span class="bv-arr">→</span>';
// поток HLS (видеата от ConvertBuilder): Safari го пуска сам, другите браузъри – с hls.js от jsDelivr (зарежда се веднъж)
let hlsLib = null;
function attachHls(v) {
  const url = v.dataset.hls;
  const go = () => { const pr = v.play(); if (pr && pr.catch) pr.catch(() => {}); };
  if (v.canPlayType('application/vnd.apple.mpegurl')) { v.src = url; go(); return; }
  hlsLib = hlsLib || new Promise((ok, no) => { const s = document.createElement('script'); s.src = 'https://cdn.jsdelivr.net/npm/hls.js@1.5.13/dist/hls.min.js'; s.onload = () => ok(window.Hls); s.onerror = no; document.head.appendChild(s); });
  hlsLib.then(Hls => { if (!Hls || !Hls.isSupported()) return; const h = new Hls({ capLevelToPlayerSize: true }); h.loadSource(url); h.attachMedia(v); h.on(Hls.Events.MANIFEST_PARSED, go); }).catch(() => {});
}
function bvMedia(m, alt, w, h, cls = 'bv-loop') {
  if (!m) return '';
  if (typeof m === 'string') return `<img class="${cls}" src="${m}" alt="${esc(alt)}" width="${w}" height="${h}" loading="lazy" decoding="async">`;
  // видео от ConvertBuilder (поток HLS): зарежда се с hls.js, когато наближи (в Safari – направо)
  if (m.hls) return `<video class="${cls}" muted loop playsinline preload="none" width="${w}" height="${h}"${m.poster ? ` poster="${m.poster}"` : ''} aria-label="${esc(alt)}" data-hls="${m.hls}"></video>`;
  return `<video class="${cls}" muted loop playsinline preload="none" width="${w}" height="${h}" poster="${m.poster}" aria-label="${esc(alt)}"><source data-src="${m.video}" type="video/mp4"></video>`;
}
function seal(big, small, ring, id) {
  return `<svg class="bv-seal10" viewBox="0 0 120 120" aria-hidden="true"><defs><linearGradient id="${id}g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" style="stop-color:var(--seal1,#FFD983)"/><stop offset=".5" style="stop-color:var(--seal2,#E9A21C)"/><stop offset="1" style="stop-color:var(--seal3,#B86A00)"/></linearGradient><path id="${id}p" d="M60 60m-45 0a45 45 0 1 1 90 0a45 45 0 1 1-90 0"/></defs>
    <circle cx="60" cy="60" r="58" fill="url(#${id}g)"/><circle cx="60" cy="60" r="52" fill="none" stroke="#fff" stroke-opacity=".7" stroke-width="1.2" stroke-dasharray="2 3"/>
    <g class="bv-seal10__ring"><text font-family="Manrope,sans-serif" font-weight="800" font-size="8.6" fill="#3A2408" textLength="276" lengthAdjust="spacing"><textPath href="#${id}p">${esc(ring)}</textPath></text></g>
    <circle cx="60" cy="60" r="34" fill="#FFFBF3"/><text x="60" y="66" text-anchor="middle" font-family="Manrope,sans-serif" font-weight="800" font-size="${big.length > 3 ? 21 : 27}" fill="#D62A1E">${esc(big)}</text>
    <text x="60" y="80" text-anchor="middle" font-family="Manrope,sans-serif" font-weight="800" font-size="7.5" letter-spacing=".6" fill="#3A2408">${esc(small)}</text></svg>`;
}
function guaranteeSeal(days) {
  return `<svg class="bv-seal" viewBox="0 0 120 120" aria-hidden="true"><defs><path id="bv-sealc" d="M60 60m-43 0a43 43 0 1 1 86 0a43 43 0 1 1-86 0"/></defs>
    <circle cx="60" cy="60" r="57" style="fill:var(--honey)"/><circle cx="60" cy="60" r="50" fill="none" stroke="#fff" stroke-width="2" stroke-dasharray="3 4"/><circle cx="60" cy="60" r="34" fill="#fff"/>
    <g class="bv-seal__ring"><text font-family="Manrope,sans-serif" font-weight="800" font-size="9.5" fill="#24180C" letter-spacing="1.6"><textPath href="#bv-sealc">ГАРАНЦИЯ · ВРЪЩАМЕ ПАРИТЕ · ГАРАНЦИЯ ·</textPath></text></g>
    <text x="60" y="63" text-anchor="middle" font-family="Manrope,sans-serif" font-weight="800" font-size="30" fill="#D62A1E">${days}</text>
    <text x="60" y="78" text-anchor="middle" font-family="Manrope,sans-serif" font-weight="800" font-size="11" fill="#24180C">ДНИ</text></svg>`;
}
const isBee = p => /пчелна отрова|beevenom/i.test(p.name + ' ' + p.short);

/* офертите на продукта: комплекти от PACKS или единичната цена */
/* Черен петък: предишната цена, задраскана с голям Х, мигащ знак и таймер под офертите. */
const xPrice = v => v ? `<span class="xprice" aria-label="Предишна цена ${fmt(v)}">${fmt(v)}</span>` : '';
const BF_BLINK = '<span class="bf-blink">Черен петък</span>';
const bfTimer = () => bfOn() ? `<p class="bf-timer"><span class="bf-timer__ico" aria-hidden="true">⏳</span><span>Офертите важат <b>до 30 ноември</b> или до изчерпване на наличностите.<br>Остават: <b class="bf-timer__left" data-cd-mini></b></span></p>` : '';

// уелнес пластирите: 1 кутия, 2 кутии, 3 кутии + подарък – като горе; бутонът избира пакета горе,
// където се избират видовете на кутиите
const perDay = (price, boxes) => fmt(Math.round(price / (boxes * 30) * 100) / 100);
function wellOffers(p) {
  const img = productLook(p).img;
  const list = [{ key: 'one', label: '1 кутия', sub: '30 пластира · за 1 месец', price: p.price, boxes: 1, n: 1, gift: 0, off: 0, was: 0 }].concat(wellCombos(p));
  return list.map(o => {
    const lis = [];
    if (o.gift) lis.push(`<li class="bv-gift bv-gift--pic"><img src="${img}" alt="" width="56" height="56" loading="lazy"><span><b>+ ${giftBoxes(o.gift)} по избор</b> <s class="gift-was">${fmt(p.price * o.gift)}</s> – подарък</span></li>`);
    if (o.free) lis.push('<li class="bv-save">🚚 Безплатна доставка до офис</li>');
    if (o.gift && CONFIG.menuPdf) lis.push('<li>📄 + PDF меню за 4 седмици – подарък</li>');
    if (o.n === 1) lis.push('<li>За да пробваш</li>');
    else lis.push('<li>Еднакви или различни – избираш ти</li>');
    lis.push(`<li>За ${o.boxes === 1 ? '1 месец' : `${o.boxes} месеца`} – ${o.boxes * 30} пластира</li>`);
    if (o.off) lis.push(`<li class="bv-calc">Поотделно: ${o.boxes} × ${fmt(p.price)} = ${fmt(o.was)}</li>`, `<li class="bv-save">Спестяваш ${fmt(o.was - o.price)}</li>`);
    else lis.push(`<li>${CONFIG.guaranteeDays} дни гаранция</li>`);
    return `<article class="bv-pack${o.hot ? ' bv-pack--hot' : ''}">
      ${o.hot ? '<span class="bv-ribbon">⭐ Най-изгоден</span>' : ''}
      ${o.off ? `<span class="bv-off">−${o.off}%</span>` : ''}
      <div class="bv-pack__media"><div class="bv-pack__boxes bv-pack__boxes--${Math.min(o.boxes, 4)}">${Array.from({ length: Math.min(o.boxes, 4) }, (_, i) => `<img src="${img}" alt="" loading="lazy" decoding="async"${o.gift && i >= Math.min(o.boxes, 4) - o.gift ? ' class="is-gift"' : ''}>`).join('')}${o.gift ? '<span class="bv-pack__bow" aria-hidden="true">🎁</span>' : ''}</div>${SPARKS}</div>
      <div class="bv-pack__body">
        <h3>${esc(o.label)}</h3>
        <p class="bv-pack__sub">${esc(o.sub)}</p>
        <ul>${lis.join('')}</ul>
        <div class="bv-price"><b>${fmt(o.price)}</b>${o.off ? `<s>${fmt(o.was)}</s>` : ''}</div>
        <p class="bv-unit">${o.boxes > 1 ? `само ${fmt(o.price / o.boxes)} за кутия · ` : ''}${perDay(o.price, o.boxes)} на ден</p>
        <button class="bv-btn${o.hot ? ' bv-pulse' : ''}" type="button" data-bv-pick="${o.key}">Избирам този пакет</button>
        <p class="bv-pack__note"><span>💶 Плащаш при получаване</span><span>🚚 Пристига: <b class="bv-eta-short">до 2 работни дни</b></span></p>
      </div></article>`;
  }).join('');
}
function landingOffers(p, d) {
  if (p.wellness && !p.packs && comboReady()) return wellOffers(p);
  const gift = giftOn(); // подаръкът върви с пакетите, които го имат (hasGift; syncGift го слага в количката)
  // продуктите с подарък „още един продукт с −50%“ (GIFT_HALF): пакетът с подаръка се избира горе, където е изборът
  const ghalf = typeof GIFT_HALF === 'object' && GIFT_HALF[p.id] && halfOn() ? GIFT_HALF[p.id].map(P).filter(x => x && HALF[x.id]) : null;
  const giftPic = GIFT_IMG;
  const unit = p.price;
  const list = p.packs ? PACKS[p.packs] : [{ key: p.id, label: '1 брой', sub: p.size, store: p.store, price: p.price }];
  const best = list.reduce((a, k) => (k.price / (packQty(p, k) || 1) < a.price / (packQty(p, a) || 1) ? k : a), list[0]);
  return list.map(k => {
    const bundle = k.bundle ? B(k.bundle) : null;
    const qty = packQty(p, k);
    const items = bundle ? bundle.items.reduce((s, [id, n]) => s + P(id).price * n, 0) : unit * qty;
    // „поотделно“ = продуктите + пластирите (ако носи подаръка) + доставката (ако е безплатна)
    const giftV = gift && !ghalf && hasGift(k.store) ? giftValueFor(k.store) : 0, shipV = freeShipFor(k.price) ? SHIP_FROM : 0;
    const regular = items + giftV + shipV;
    const off = regular > k.price + .01 ? Math.round((1 - k.price / regular) * 100) : 0;
    const hot = !!k.featured && list.length > 1;
    const isBest = !hot && list.length > 2 && k === best;
    const sc = sceneOf(p.id);
    const m = (d.packMedia && d.packMedia[k.key]) || (bundle && (bundle.img || (bundle.collage && bundle.collage[0][0]))) || (sc ? sc.small : p.img);
    // снимката трябва да показва точно това, което е в пакета: 2 гела = две туби; „Пълна грижа“ = 3 гела + спрей
    const tuba = BVM(BV.hero, 'vs-tuba.webp');
    // цял кадър на пакета (заснет с подаръка) – докато подаръкът важи; иначе сглобената снимка без подарък
    // снимката показва точния брой: 2/3/5 гела, 2/3 спрея и т.н. (3 гела с подаръка – докато важи)
    const one = gift && bundle && bundle.media && hasGift(k.store) ? znM(bundle.media) : PACK_IMG[k.key] ? znM(PACK_IMG[k.key]) : '';
    const duo = null;
    const lis = [];
    if (ghalf && unitsOf(k.store) >= GIFT_FROM) lis.push(`<li class="bv-gift"><span>🎁 <b>+ още 1 продукт по избор с −50%</b> – ${ghalf.map(x => esc(x.shortName.toLowerCase())).join(', ')}</span></li>`);
    else if (gift && hasGift(k.store)) lis.push(`<li class="bv-gift bv-gift--pic"><img src="${giftPacksFor(k.store) > 1 ? znM('pack-plastiri-2.webp') : giftPic}" alt="" width="56" height="56" loading="lazy"><span><b>+ ${esc(giftLabel(giftPacksFor(k.store)))}</b>${giftWas(giftPacksFor(k.store))} – подарък</span></li>`);
    if (bundle && bundle.note) lis.push(`<li>${esc(bundle.note)}</li>`);
    else if (qty === 1) lis.push(`<li>${list.length > 1 ? 'За да пробваш' : esc(p.bullets[0])}</li>`);
    if (qty > 1 || bundle) lis.push(`<li>${esc(bundle ? bundle.line : `${qty} броя`)}</li>`);
    if (giftV || shipV) lis.push(`<li class="bv-calc">Поотделно: ${qty > 1 ? `${qty} × ${fmt(unit)}` : fmt(items)}${giftV ? ` + пластири ${giftPacksFor(k.store) > 1 ? `${giftPacksFor(k.store)} × ${fmt(GIFT_VALUE)}` : fmt(giftV)}` : ''}${shipV ? ` + доставка ${fmt(shipV)}` : ''} = ${fmt(regular)}${shipV ? ' (с доставката)' : ''}</li>`);
    if (off) lis.push(`<li class="bv-save">Спестяваш ${fmt(regular - k.price)}</li>`);
    else lis.push(`<li>${CONFIG.guaranteeDays} дни гаранция</li>`);
    if (freeShipFor(k.price)) lis.push(`<li class="bv-save">${esc(shipHint())}</li>`);
    const per = qty > 1 ? `само ${fmt(k.price / qty)} за брой` : 'Плащаш при получаване';
    return `<article class="bv-pack${hot ? ' bv-pack--hot' : ''}${isBest ? ' bv-pack--best' : ''}">
      ${hot ? `<span class="bv-ribbon">⭐ ${esc(k.ribbon || 'Най-избиран')}</span>` : isBest ? `<span class="bv-ribbon bv-ribbon--gold">💰 Най-ниска цена ${p.id === 'gel' ? 'за гел' : 'за брой'}</span>` : ''}
      ${off ? `<span class="bv-off">−${off}%</span>` : ''}
      <div class="bv-pack__media">${one ? `<img class="bv-pack__one" src="${one}" alt="${esc(k.label)}" width="900" height="900" loading="lazy" decoding="async">` : duo ? `<div class="bv-pack__duo${duo.plus ? ' bv-pack__duo--plus' : ''}">${duo.imgs.map((src, i) => `${i && duo.plus ? '<span>+</span>' : ''}<img src="${src}" alt="" loading="lazy" decoding="async">`).join('')}</div>` : bvMedia(m, k.label, 640, 512)}${SPARKS}</div>
      <div class="bv-pack__body">
        <h3>${esc(k.label)}</h3>
        <p class="bv-pack__sub">${esc(String(k.sub || p.size).replace(/ · най-(избиран|изгодно)$/, ''))}</p>
        <ul>${lis.join('')}</ul>
        ${bfOn() && (k.prev || k.bfTag) ? `<div class="bv-prev">${BF_BLINK}${k.prev ? xPrice(k.prev) : ''}</div>` : ''}
        <div class="bv-price"><b${off ? ` data-from="${regular.toFixed(2)}"` : ''}>${fmt(k.price)}</b>${off ? `<s>${fmt(regular)}</s>` : ''}</div>
        <p class="bv-unit">${per}</p>
        <button class="bv-btn${hot ? ' bv-pulse' : ''}" type="button" ${ghalf && unitsOf(k.store) >= GIFT_FROM ? `data-bv-pick="${esc(k.key)}"` : `data-bv-buy="${k.store}" data-bv-key="${esc(k.key)}"`}>Избирам този пакет</button>
        <p class="bv-pack__note"><span>💶 Плащаш при получаване</span><span>🚚 Пристига: <b class="bv-eta-short">до 2 работни дни</b></span></p>
      </div></article>`;
  }).join('');
}
function packQty(p, k) {
  const b = k.bundle ? B(k.bundle) : null;
  if (b) return b.items.filter(([id]) => id === p.id).reduce((s, [, n]) => s + n, 0) || 1;
  const m = /^(\d+)/.exec(k.label);
  return m ? +m[1] : 1;
}

/* ---------- „Защо да избереш“: голяма снимка + карти с линейни иконки (бенто) ---------- */
function bento(p, bens) {
  const life = typeof LIFE === 'object' && LIFE[p.id] && LIFE[p.id][0] ? znM(LIFE[p.id][0]) : productLook(p).big;
  const ok = t => `<span>${lineIcon('check', 'bv-li bv-li--s')}${esc(t)}</span>`;
  return `<div class="bv-bento bv-bento--n${bens.length}">
        <figure class="bv-bento__hero bv-rv">
          <img src="${life}" alt="${esc(p.name)}" width="900" height="900" loading="lazy" decoding="async">
          <figcaption><b>${esc(p.shortName)}</b><span class="bv-bento__chips">${ok(`${CONFIG.guaranteeDays} дни гаранция`)}${ok('Плащаш при получаване')}</span></figcaption>
        </figure>
        <div class="bv-bento__tiles">${bens.map(([ic, h, t], i) => `
          <article class="bv-tile bv-rv" style="--bv-d:${(i * .07).toFixed(2)}s">
            <span class="bv-tile__ico">${lineIcon(ic)}</span>
            <div class="bv-tile__body"><h3>${esc(h)}</h3>${t ? `<p>${esc(t)}</p>` : ''}</div>
            <span class="bv-tile__n" aria-hidden="true">${String(i + 1).padStart(2, '0')}</span>
          </article>`).join('')}</div>
      </div>`;
}

/* ---------- витрина на съставките: голяма карта за основната, по-малки за останалите ---------- */
function ingShowcase(p, list, meta, h2) {
  const [main, ...rest] = list;
  const card = (x, i) => `
      <article class="bv-ingx__card${i ? '' : ' bv-ingx__card--main'}"${x.tone ? ` style="--tone:${x.tone}"` : ''}>
        <div class="bv-ingx__ph">${bvMedia(x.media, x.n, 600, 480)}</div>
        <div class="bv-ingx__body">
          ${i ? `<span class="bv-ingx__n">${i + 1}</span>` : '<span class="bv-ingx__tag">Основна съставка</span>'}
          ${i && x.tag ? `<span class="bv-ingx__kind">${esc(x.tag)}</span>` : ''}
          <h3>${esc(x.n)}</h3>
          ${x.latin ? `<p class="bv-ingx__latin">${esc(x.latin)}</p>` : ''}
          <p class="bv-ingx__t">${esc(x.t)}</p>
          ${x.facts ? `<ul class="bv-ingx__facts">${x.facts.map(f => `<li>${esc(f)}</li>`).join('')}</ul>` : ''}
        </div>
        <span class="bv-glare" aria-hidden="true"></span>
      </article>`;
  const many = list.length >= 5;
  return `
  <section id="bv-sastav" class="bv-ingx-sec"><div class="bv-wrap">
    <div class="bv-center">
      <span class="bv-eyebrow">${esc(meta && meta.eyebrow ? meta.eyebrow : p.wellness ? 'Какво има в пластира?' : 'Какво съдържа?')}</span>
      <h2>${h2 || `${list.length} съставки, <em class="bv-accent">подбрани с грижа</em>`}</h2>
      <p class="bv-lead">${esc(meta && meta.lead ? meta.lead : 'Пълният състав е отпечатан върху опаковката – прочети го, преди да започнеш.')}</p>
    </div>
    <div class="bv-ingx bv-ingx--n${list.length}${many ? ' bv-ingx--many' : ''}">
      ${card(main, 0)}
      <div class="bv-ingx__rest">${rest.map((x, i) => card(x, i + 1)).join('')}</div>
    </div>
    ${p.wellness ? `<p class="bv-ingx__foot"><img src="${productLook(p).img}" alt="" width="56" height="56" loading="lazy"><span><b>Всичко това – в един тънък пластир.</b> Залепваш го сутрин и го носиш до 8 часа.</span></p>` : ''}
  </div></section>`;
}

/* ---------- истинският пластир (цвят, надпис в кръга, дърво) – SVG ---------- */
const TREE_G = `<g fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M32 58V38"/><path d="M32 40Q23.8 30.2 13.9 21.5"/><path d="M32 40Q26.8 26.6 20.5 13.6"/><path d="M32 40Q32.0 25.0 32.0 10.0"/><path d="M32 40Q37.2 26.6 43.5 13.6"/><path d="M32 40Q40.2 30.2 50.1 21.5"/><path d="M32 52Q27 54 23 58"/><path d="M32 52Q37 54 41 58"/></g><g fill="currentColor"><ellipse cx="22.3" cy="27.4" rx="2.3" ry="4.3" transform="rotate(285 22.3 27.4)"/><ellipse cx="25.9" cy="22.1" rx="2.3" ry="4.3" transform="rotate(322 25.9 22.1)"/><ellipse cx="32.0" cy="20.0" rx="2.3" ry="4.3" transform="rotate(360 32.0 20.0)"/><ellipse cx="38.1" cy="22.1" rx="2.3" ry="4.3" transform="rotate(398 38.1 22.1)"/><ellipse cx="41.7" cy="27.4" rx="2.3" ry="4.3" transform="rotate(435 41.7 27.4)"/><ellipse cx="15.6" cy="25.6" rx="2.3" ry="4.3" transform="rotate(285 15.6 25.6)"/><ellipse cx="18.3" cy="19.9" rx="2.3" ry="4.3" transform="rotate(306 18.3 19.9)"/><ellipse cx="23.0" cy="15.6" rx="2.3" ry="4.3" transform="rotate(328 23.0 15.6)"/><ellipse cx="28.8" cy="13.3" rx="2.3" ry="4.3" transform="rotate(349 28.8 13.3)"/><ellipse cx="35.2" cy="13.3" rx="2.3" ry="4.3" transform="rotate(371 35.2 13.3)"/><ellipse cx="41.0" cy="15.6" rx="2.3" ry="4.3" transform="rotate(392 41.0 15.6)"/><ellipse cx="45.7" cy="19.9" rx="2.3" ry="4.3" transform="rotate(414 45.7 19.9)"/><ellipse cx="48.4" cy="25.6" rx="2.3" ry="4.3" transform="rotate(435 48.4 25.6)"/><ellipse cx="8.8" cy="23.8" rx="2.3" ry="4.3" transform="rotate(285 8.8 23.8)"/><ellipse cx="11.2" cy="18.0" rx="2.3" ry="4.3" transform="rotate(300 11.2 18.0)"/><ellipse cx="15.0" cy="13.0" rx="2.3" ry="4.3" transform="rotate(315 15.0 13.0)"/><ellipse cx="20.0" cy="9.2" rx="2.3" ry="4.3" transform="rotate(330 20.0 9.2)"/><ellipse cx="25.8" cy="6.8" rx="2.3" ry="4.3" transform="rotate(345 25.8 6.8)"/><ellipse cx="32.0" cy="6.0" rx="2.3" ry="4.3" transform="rotate(360 32.0 6.0)"/><ellipse cx="38.2" cy="6.8" rx="2.3" ry="4.3" transform="rotate(375 38.2 6.8)"/><ellipse cx="44.0" cy="9.2" rx="2.3" ry="4.3" transform="rotate(390 44.0 9.2)"/><ellipse cx="49.0" cy="13.0" rx="2.3" ry="4.3" transform="rotate(405 49.0 13.0)"/><ellipse cx="52.8" cy="18.0" rx="2.3" ry="4.3" transform="rotate(420 52.8 18.0)"/><ellipse cx="55.2" cy="23.8" rx="2.3" ry="4.3" transform="rotate(435 55.2 23.8)"/></g>`;
let patchN = 0;
function patchSvg(p) {
  const look = PATCH_LOOK[p.id];
  if (!look) return '';
  // интервалите са неразделими – в SVG обикновените се сливат в един
  const [c, t] = look, id = `znp${++patchN}`, ring = `${t}\u00A0\u00A0\u00A0${t}\u00A0\u00A0\u00A0`;
  const fs = Math.min(22, 440 / (ring.length * 0.66)).toFixed(1);
  return `<svg class="bv-patch" viewBox="0 0 200 200" aria-hidden="true"><defs><path id="${id}" d="M100,100 m-73,0 a73,73 0 1,1 146,0 a73,73 0 1,1 -146,0"/><radialGradient id="${id}g" cx="38%" cy="32%" r="80%"><stop offset="0" stop-color="#fff" stop-opacity=".22"/><stop offset=".7" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".08"/></radialGradient></defs>
    <circle cx="100" cy="100" r="99" fill="${c}"/><circle cx="100" cy="100" r="99" fill="url(#${id}g)"/>
    <circle cx="100" cy="100" r="61" fill="none" stroke="#2B1B12" stroke-width="2.8"/>
    <text font-family="Manrope,Arial,sans-serif" font-weight="700" font-size="${fs}" fill="#2B1B12"><textPath href="#${id}" textLength="445" lengthAdjust="spacing">${esc(ring)}</textPath></text>
    <g transform="translate(62 60) scale(1.2)" color="#2B1B12">${TREE_G}</g></svg>`;
}
// снимка с истинския пластир отгоре на бежовия (ако знаем къде е)
function patchPhoto(p, url, alt, w, h) {
  const f = String(url).split('/').pop(), spots = PATCH_LOOK[p.id] && PH_PATCH[f];
  const img = `<img src="${url}" alt="${esc(alt)}" width="${w}" height="${h}" loading="lazy" decoding="async">`;
  if (!spots) return img;
  return `<span class="bv-pp">${img}${spots.map(([x, y, d, r, cut]) => `<span class="bv-pp__p${cut ? ' bv-pp__p--cut' : ''}" style="left:${x}%;top:${y}%;width:${d}%;--rot:${r || 0}deg">${patchSvg(p)}</span>`).join('')}</span>`;
}

/* ---------- уелнес пластирите: кръгът на формулата, трите слоя, местата за залепване ---------- */
// „берберин, нар, канела и витамини B“ – от първия ред с предимствата („С берберин, нар, …“)
const wellList = p => (p.wellness && p.bullets && /^С /.test(p.bullets[0]) ? p.bullets[0].replace(/^С /, '') : '');
const capFirst = t => t.charAt(0).toUpperCase() + t.slice(1);
const JAR_SVG = '<svg class="bv-vs__jar" viewBox="0 0 64 64" aria-hidden="true"><rect x="14" y="10" width="36" height="12" rx="4" fill="#C9BBA8"/><rect x="10" y="20" width="44" height="36" rx="9" fill="#E8DFD2" stroke="#C9BBA8" stroke-width="2"/><rect x="18" y="32" width="28" height="12" rx="3" fill="#F7F2EA"/></svg>';
const PILLS_SVG = '<svg class="bv-vs__jar" viewBox="0 0 64 64" aria-hidden="true"><rect x="19" y="6" width="26" height="10" rx="3" fill="#C9BBA8"/><rect x="15" y="14" width="34" height="44" rx="8" fill="#E8DFD2" stroke="#C9BBA8" stroke-width="2"/><rect x="20" y="28" width="24" height="14" rx="3" fill="#F7F2EA"/><g transform="rotate(-35 46 50)"><rect x="34" y="44" width="24" height="11" rx="5.5" fill="#fff" stroke="#B9A994" stroke-width="1.6"/><path d="M46 44v11" stroke="#B9A994" stroke-width="1.6"/><path d="M46 44.8h6.5a4.7 4.7 0 0 1 0 9.4H46z" fill="#D9CCBA"/></g></svg>';
const ingShort = n => {
  const t = String(n).replace(/^Екстракт от /i, '').replace(/^Кора от /i, '').replace(/^Гъба /i, '').replace(/\s*\(.*?\)\s*/g, ' ')
    .replace(/[„“"]/g, '').replace(/^Витамини от група B$/i, 'Витамини B').trim();
  return t.charAt(0).toUpperCase() + t.slice(1);
};
// снимката на съставката за кръга (снимка или кадърът от видеото); без нея – иконката
const ingPhoto = n => { const inf = ingInfo(n); if (inf && inf.img) return inf.img; const m = ingCard(n)[2]; return typeof m === 'string' ? m : m && m.poster ? m.poster : ''; };
function ingRing(p, ings) {
  const list = ings.slice(0, 7);
  // надписът е под кръга: в средата съставките, които обикалят, минаваха върху него
  return `<div class="bv-ring__wrap"><div class="bv-ring" style="--n:${list.length}">
    <span class="bv-ring__orbit" aria-hidden="true"></span>
    <div class="bv-ring__core"><img src="${productLook(p).img}" alt="${esc(p.name)}" loading="lazy" decoding="async"></div>
    <ul class="bv-ring__list" aria-label="Съставки">${list.map(([n], i) => { const ph = ingPhoto(n); return `<li style="--i:${i}"><span class="bv-ring__spin"><span class="bv-ring__b${ph ? ' bv-ring__b--ph' : ''}">${ph ? `<img src="${ph}" alt="" loading="lazy" decoding="async">` : `<i aria-hidden="true">${ingIcon(n)}</i>`}<b>${esc(ingShort(n)).replace(/-/g, '\u2011')}</b></span></span></li>`; }).join('')}</ul>
  </div><span class="bv-ring__cap">${list.length} съставки в един пластир</span></div>`;
}
/* силует отпред; точките са местата за залепване – по реда на ZONE_AT */
const ZONE_AT = { 'ръка': [56, 120], 'китка': [157, 196], 'гърди': [84, 98], 'корем': [102, 150], 'хълбок': [128, 188] };
const bodySvg = zones => `<svg class="bv-body" viewBox="0 0 200 350" role="img" aria-label="Местата за залепване на пластира">
  <g class="bv-body__fig"><circle cx="100" cy="36" r="23"/><rect x="91" y="54" width="18" height="16" rx="6"/><rect x="60" y="68" width="80" height="132" rx="30"/>
    <path d="M66 84 40 206M134 84l26 122" stroke-width="20"/><path d="M84 192 79 338M116 192l5 146" stroke-width="27"/></g>
  ${zones.map(([, k], i) => { const [x, y] = ZONE_AT[k] || [100, 120]; return `<g class="bv-body__dot" style="--d:${(i * .5).toFixed(1)}s"><circle class="bv-body__ping" cx="${x}" cy="${y}" r="10"/><circle class="bv-body__pt" cx="${x}" cy="${y}" r="10"/><text x="${x}" y="${y + 4}" text-anchor="middle">${i + 1}</text></g>`; }).join('')}
</svg>`;
function layersSection(L, p) {
  if (!L) return '';
  // като схемата на производителя: трите кръга един под друг, от всеки – пунктир до надписа му
  const items = L.items.map(([h, t], i) => [h, i === 2 && wellList(p) ? `Той докосва кожата. Тук е формулата: ${wellList(p)}.` : t]);
  // точици в цветовете на съставките върху слоя със съставките
  const tones = (p.ingredients || []).map(([n]) => (ingInfo(n) || {}).tone).filter(Boolean);
  const specks = tones.length ? Array.from({ length: 14 }, (_, k) => { const a = k * 2.399, r = 18 + (k * 37 % 26); return `radial-gradient(circle at ${(50 + r * Math.cos(a)).toFixed(1)}% ${(50 + r * Math.sin(a)).toFixed(1)}%, ${tones[k % tones.length]} 0 2.2%, transparent 2.6%)`; }).join(',') : '';
  const tree = `<svg class="bv-lx2__tree" viewBox="0 0 64 64" aria-hidden="true">${TREE_G}</svg>`;
  return `
  <section class="bv-layers"><div class="bv-wrap">
    <div class="bv-center"><span class="bv-eyebrow">${esc(L.eyebrow)}</span><h2>${hTxt(L.h2)}</h2><p class="bv-lead">${esc(L.lead)}</p></div>
    <ol class="bv-lx2">
      ${items.map(([h, t], i) => `<li class="bv-lx2__row bv-rv" style="--bv-d:${(i * .15).toFixed(2)}s">
        <div class="bv-lx2__disc bv-lx2__disc--${i + 1}${i === 0 && PATCH_LOOK[p.id] ? ' bv-lx2__disc--real' : ''}"${i === 2 && specks ? ` style="--specks:${specks}"` : ''} aria-hidden="true">${i === 0 ? (PATCH_LOOK[p.id] ? patchSvg(p) : `<span class="bv-lx2__ring"></span>${tree}`) : ''}</div>
        <span class="bv-lx2__lead" aria-hidden="true"></span>
        <div class="bv-lx2__txt"><h3 class="bv-lx2__pill"><span>${i + 1}</span>${esc(h)}</h3><p>${esc(t)}</p></div>
      </li>`).join('')}
    </ol>
    ${L.zones && L.zones.every(([, k]) => ZONE_IMG[k]) ? `<div class="bv-zones bv-zones--pics">
      <div class="bv-zones__txt">
        <h3>Къде да го залепиш?</h3>
        <ol class="bv-zpics">${L.zones.map(([t, k], i) => `<li class="bv-zpic bv-rv" style="--bv-d:${(i * .08).toFixed(2)}s"><span class="bv-zpic__ph">${patchPhoto(p, znUse(ZONE_IMG[k]), t, 400, 400)}<span class="bv-zpic__n">${i + 1}</span></span><span class="bv-zpic__t">${esc(t)}</span></li>`).join('')}</ol>
        ${L.when ? `<p class="bv-zones__lbl">Носиш го навсякъде – до 8 часа</p><div class="bv-zones__when">${L.when.map(([ic, t]) => `<span><i aria-hidden="true">${ic}</i>${esc(t)}</span>`).join('')}</div>` : ''}
        ${L.note ? `<div class="bv-note"><span>🔄</span><span>${esc(L.note)}</span></div>` : ''}
      </div>
    </div>` : L.zones ? `<div class="bv-zones">
      <div class="bv-zones__fig bv-rv">${bodySvg(L.zones)}</div>
      <div class="bv-zones__txt">
        <h3>Къде да го залепиш?</h3>
        <ol class="bv-zones__list">${L.zones.map(([t], i) => `<li><span>${i + 1}</span>${esc(t)}</li>`).join('')}</ol>
        ${L.when ? `<p class="bv-zones__lbl">Носиш го навсякъде – до 8 часа</p><div class="bv-zones__when">${L.when.map(([ic, t]) => `<span><i aria-hidden="true">${ic}</i>${esc(t)}</span>`).join('')}</div>` : ''}
        ${L.note ? `<div class="bv-note"><span>🔄</span><span>${esc(L.note)}</span></div>` : ''}
      </div>
    </div>` : ''}
  </div></section>`;
}

/* =========================================================================
   Страница по образеца на smilepatchesbg.com (SMILE в landing-data.js): същата структура и език,
   нашите цени, комплекти и данни. Изборът и бутоните са тези от productTop (bindTop ги свързва).
   ========================================================================= */
const smB = t => esc(t).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');
// коледната фльонга над офертите (CONFIG.xmas) – същата, но малка, и на комплектите с подарък
const XMAS_BOW = `<svg viewBox="0 0 120 72" xmlns="http://www.w3.org/2000/svg"><g stroke="#E8B84A" stroke-width="2.2" stroke-linejoin="round">
  <path d="M56 36 38 68l9-4 4 8 12-34z" fill="#A61B1B"/><path d="M64 36l18 32-9-4-4 8-12-34z" fill="#A61B1B"/>
  <path d="M60 31C42 4 6 5 10 27c3 17 32 16 50 4z" fill="#D32F2F"/><path d="M60 31C78 4 114 5 110 27c-3 17-32 16-50 4z" fill="#D32F2F"/></g>
  <path d="M58 31C46 16 24 15 23 26c1 9 21 10 35 5z" fill="#9E1515"/><path d="M62 31c12-15 34-16 35-5-1 9-21 10-35 5z" fill="#9E1515"/>
  <path d="M20 17c6-6 16-6 24-1" fill="none" stroke="#FF8A80" stroke-width="2.4" stroke-linecap="round" opacity=".8"/>
  <rect x="51" y="21" width="18" height="20" rx="6" fill="#C62828" stroke="#E8B84A" stroke-width="2.2"/></svg>`;
function smileTop(p, s) {
  const xmas = xmasFor(p) && !p.packs;
  const mi = s.mi || {};
  const g = galleryItems(p, LANDING[p.id] || {});
  // снимките на производителя: пакетите веднага след първата, формулата и механизмът – накрая
  if (mi.pack) g.splice(1, 0, { img: smShop(mi.pack), thumb: smShop(mi.pack, 200), alt: `${p.shortName} – опаковки` });
  if (mi.formula) g.push({ img: smShop(mi.formula), thumb: smShop(mi.formula, 200), alt: `${p.shortName} – съставките` });
  if (mi.how) g.push({ img: smShop(mi.how), thumb: smShop(mi.how, 200), alt: `${p.shortName} – как действа` });
  (s.galExtra || []).forEach((f, i) => g.splice(1 + i, 0, { img: znM(f), thumb: znM(f), alt: `${p.shortName} – комплект` }));
  const still = !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
  const media = (m, i) => m.html ? `<div class="sp-slide is-card${i ? '' : ' on'}" data-slide="${i}">${m.html}</div>` : m.video
    ? `<div class="sp-slide${i ? '' : ' on'}" data-slide="${i}"><video ${i || still ? '' : 'autoplay '}muted loop playsinline preload="${i ? 'none' : 'auto'}" poster="${m.video.poster}" aria-label="${esc(m.alt)}"><source ${i ? 'data-src' : 'src'}="${m.video.video}" type="video/mp4"></video></div>`
    : `<div class="sp-slide${i ? '' : ' on'}${m.photo ? ' is-photo' : ''}" data-slide="${i}"><img src="${m.img}" alt="${esc(m.alt)}" ${i ? 'loading="lazy"' : 'fetchpriority="high"'} decoding="async"></div>`;
  const img = productLook(p).img;
  const packs = p.packs ? PACKS[p.packs] : null;
  const perBox = (PATCH_COMPARE.find(x => x.id === p.id) || {}).n || 0;
  const opts = packs ? packs.map(k => {
    const c = packCalc(p, k);
    return { kind: 'pack', multi: c.qty > 1, key: k.key, label: k.label, sub: '', price: k.price, was: c.off ? c.regular : 0, off: c.off, per: c.qty > 1 ? k.price / c.qty : 0, hot: !!k.featured, ribbon: k.ribbon || '', store: k.store, flag: freeShipFor(k.price) ? 'Безплатно до офис' : '', prev: 0, bft: false, bf: false, units: unitsOf(k.store), qty: c.qty };
  }) : [{ kind: 'qty', key: 'one', label: '1 кутия', sub: '30 пластира · за 1 месец', price: p.price, boxes: 1 }].concat(comboReady() ? wellCombos(p) : []);
  const sel = packs ? (opts.find(o => o.hot) || opts[0]).key : opts[0].key;
  const maxSlots = Math.max(0, ...opts.filter(o => o.kind === 'combo').map(o => o.boxes - 1));
  const slotName = x => SLOT_NAME[x.id] || x.shortName;
  const slotOpts = PRODUCTS.filter(x => x.wellness).map(x => `<option value="${x.id}"${x.id === p.id ? ' selected' : ''}>${esc(slotName(x))}</option>`).join('');
  const best = (s.bestKey && opts.find(o => o.key === s.bestKey)) || opts.reduce((m, o) => (o.off || 0) > (m.off || 0) ? o : m, opts[0]);
  const notice = s.notice === 'HALF' ? (halfOn() ? ['🛒', `От ${fmt(HALF_FROM)} –${FREE_FROM && Math.abs(FREE_FROM - HALF_FROM) < 0.01 ? ' безплатна доставка до офис и' : ''} избрани допълнителни продукти с −50%.`, 'Добавяш го направо от количката – и гела, и кремовете.'] : null) : s.notice;
  const card = o => {
    const days = (o.boxes || 1) * 30;
    const title = o.kind === 'pack' ? `Купи ${o.label}` : o.kind === 'qty' ? 'Купи 1 кутия' : o.gift ? `Купи ${o.n} Вземи ${o.gift} Безплатно` : `Купи ${o.n} кутии`;
    const cnt = o.kind === 'pack' ? o.qty || 1 : o.boxes || 1;
    return `
      <label class="sp-opt sm-card${o.key === sel ? ' on' : ''}${o.hot ? ' is-hot' : ''}${o.gift ? ' is-giftset' : ''}">
        <input type="radio" name="sp-opt" value="${o.key}"${o.key === sel ? ' checked' : ''}>
        ${xmas && o.gift ? `<span class="sm-card__bow" aria-hidden="true">${XMAS_BOW}</span>` : ''}
        ${o.hot ? `<span class="sm-card__flag">${o.gift ? '🎁 Подарък' : 'Най-изгодно'}</span>` : ''}
        <span class="sm-card__img sm-card__img--${Math.min(cnt, 4)}">${Array.from({ length: Math.min(cnt, 4) }, (_, i) => `<img src="${img}" alt="" loading="lazy" decoding="async"${o.gift && i >= Math.min(cnt, 4) - o.gift ? ' class="is-gift"' : ''}>`).join('')}</span>
        <b class="sm-card__t">${esc(title)}</b>
        <span class="sm-card__days">${o.kind === 'pack' ? (perBox ? `${perBox * cnt} пластира` : esc(o.label)) : `За ${days} дни`}</span>
        <span class="sm-card__save">${o.off ? `Спестяваш ${fmt(o.was - o.price)}` : 'За да пробваш'}</span>
        ${o.free ? '<span class="sm-card__ship">🚚 Безплатно до офис</span>' : ''}
        <b class="sm-card__price">${fmt(o.price)}</b>
        ${o.off ? `<s class="sm-card__was">${fmt(o.was)}</s>` : '<span class="sm-card__was">&nbsp;</span>'}
      </label>`;
  };
  return `
  <section class="sp-top sm-top" id="sp-top"><div class="bv-wrap sp-top__grid">
    <div class="sp-gallery">
      <div class="sp-gallery__main">${g.map(media).join('')}
        ${g.length > 1 ? `<button class="sp-gallery__nav sp-prev" type="button" aria-label="Предишна снимка">‹</button><button class="sp-gallery__nav sp-next" type="button" aria-label="Следваща снимка">›</button>` : ''}
        <div class="sm-over" aria-hidden="true">${s.over.h.length ? `<p>${s.over.h.map(esc).join('<br>')}</p>` : '<span></span>'}<ul>${s.over.chips.map(([ic, t]) => `<li><span>${ic}</span>${esc(t)}</li>`).join('')}</ul></div>
      </div>
      ${g.length > 1 ? `<div class="sp-gallery__thumbs">${g.map((m, i) => `<button type="button" class="${i ? '' : 'on'}${m.video ? ' is-video' : ''}" data-go="${i}" aria-label="Снимка ${i + 1}"><img src="${m.video ? m.video.poster : m.thumb}" alt="" loading="lazy"></button>`).join('')}</div>` : ''}
    </div>
    <div class="sp-buy sm-buy">
      <p class="sm-proof"><span class="sm-proof__ok" aria-hidden="true">✓</span><b>${esc(s.orders)}</b> изпратени поръчки · ${CONFIG.guaranteeDays} дни гаранция</p>
      <h1 class="sm-title">${esc(s.title[0])} <span>${esc(s.title[1])}</span></h1>
      <div class="sp-price sm-price"><b data-sp-price></b><s data-sp-was></s><span class="sp-off sm-off" data-sp-off></span><span class="xprice" data-sp-prev hidden></span></div>
      <p class="sp-price__note"><span data-sp-per></span>С ДДС · плащаш при получаване</p>
      ${s.hook ? `<p class="sm-hook">${esc(s.hook)}</p>` : ''}
      <ul class="sm-checks">${s.checks.map(t => `<li><span aria-hidden="true">✓</span>${esc(t)}</li>`).join('')}</ul>
      <p class="sm-plus"><span aria-hidden="true">✋</span>${esc(s.plus)}</p>
      ${xmas ? `<div class="sm-xmas" id="zn-oferti">
        <span class="sm-xmas__bow" aria-hidden="true">${XMAS_BOW}</span>
        <p class="sm-xmas__ribbon"><b>🎄 ${esc(XMAS.label || 'Коледна оферта')}</b><span>${esc(s.packHead)}</span></p>
        <div class="sp-opts sm-cards sm-cards--n${opts.length}" role="radiogroup" aria-label="Избери комплект">${opts.map(card).join('')}</div>
      </div>` : `<p class="sm-packhead"><span>${esc(s.packHead)}</span></p>
      <div class="sp-opts sm-cards sm-cards--n${opts.length}" role="radiogroup" aria-label="Избери комплект">${opts.map(card).join('')}</div>`}
      ${maxSlots ? `<div class="sp-combo sm-combo" hidden>
        <p class="sp-lbl">Кои кутии искаш? <span class="sp-combo__hint">Може еднакви или различни – натисни, за да смениш</span></p>
        <ol class="sp-slots">
          <li class="sp-slot is-fixed"><img src="${img}" alt="" width="64" height="64" loading="lazy"><span class="sp-slot__txt"><b>Кутия 1</b><span>${esc(slotName(p))}</span></span></li>
          ${Array.from({ length: maxSlots }, (_, i) => `<li class="sp-slot" data-slot="${i}"><img data-slot-img src="${img}" alt="" width="64" height="64" loading="lazy"><label class="sp-slot__txt"><b data-slot-lbl>Кутия ${i + 2}</b><select data-slot-sel aria-label="Кутия ${i + 2}">${slotOpts}</select></label></li>`).join('')}
        </ol>
      </div>` : ''}
      <div class="sp-ctas sm-ctas">
        <button class="bv-btn bv-btn--xl sp-buynow sm-buynow" type="button" data-sp-buy>Купи сега</button>
        <button class="sm-add" type="button" data-sp-add>${ICON.bag} Добави в количката</button>
      </div>
      ${notice ? `<p class="sm-notice"><span aria-hidden="true">${notice[0]}</span><span><b>${esc(notice[1])}</b> ${esc(notice[2])}</span></p>` : ''}
      <p class="sm-eta">${ICON.truck}<span>Поръчай сега – пристига <b class="bv-eta-long">до 2 работни дни</b></span></p>
      <div class="sm-guar"><span class="sm-guar__seal" aria-hidden="true">🛡️</span><p><b>${CONFIG.guaranteeDays} дни гаранция.</b> Пробвай ${p.wellness ? 'лепенките' : 'пластирите'} – ако не си доволен, обади се на ${CONFIG.phone} и ти връщаме парите. Плащаш на куриера при получаване.</p></div>
      <details class="sm-more"><summary>Добави и други продукти към поръчката</summary>${addonSelect(p)}</details>
    </div>
  </div></section>
  <div class="sp-sticky sm-sticky" aria-hidden="true"><div class="bv-wrap sp-sticky__in">
    <button class="sm-sticky__btn" type="button" data-sm-best="${best.key}">${xmas ? '🎄 ' : ''}${esc(s.sticky)}</button>
    <span data-sp-sticky-lbl hidden></span><span data-sp-sticky-price hidden></span>
  </div></div>
  <script type="application/json" class="sp-opts-data">${JSON.stringify({ opts, sel }).replace(/</g, '\\u003c')}<\/script>`;
}
function renderSmile(p, s) {
  const theme = THEMES[p.id] || null;
  const days = CONFIG.guaranteeDays;
  const mi = s.mi || {};
  const well = !!p.wellness;
  const toTop = '#sp-top';
  const cell = v => v === 1 ? '<span class="sm-y" aria-label="да">✓</span>' : v === 0 ? '<span class="sm-n" aria-label="не">✕</span>' : v === 2 ? '<span class="sm-m" aria-label="зависи">🤔</span>' : `<span class="sm-cost">${esc(v)}</span>`;
  // най-изгодният избор: уелнес – комплектът с подаръка; пластирите за стави – най-изгодният пакет
  const packs = p.packs ? PACKS[p.packs] : null;
  const perBox = (PATCH_COMPARE.find(x => x.id === p.id) || {}).n || 0;
  let offerLine, priceRow, bestKey;
  if (packs) {
    const list = packs.map(k => ({ k, c: packCalc(p, k) }));
    const b = list.find(x => x.k.featured) || list.reduce((a, x) => (x.k.price / x.c.qty < a.k.price / a.c.qty ? x : a), list[0]);
    const unit = /плик/.test(b.k.label) ? 'плик' : 'кутия';
    offerLine = `${b.k.label} за ${fmt(b.k.price)}${b.c.off ? ` вместо ${fmt(b.c.regular)}` : ''}`;
    priceRow = ['Цена на пластир', `при ${b.k.label}`, perBox ? fmt(Math.round(b.k.price / (b.c.qty * perBox) * 100) / 100) : fmt(b.k.price / b.c.qty)];
    bestKey = b.k.key;
    s = Object.assign({}, s, { sticky: s.sticky || `Вземи ${b.k.label} – по ${fmt(b.k.price / b.c.qty)} за ${unit}` });
  } else {
    const combos = PATCH_COMBOS.filter(c => c.store).map(c => ({ c, boxes: c.n + comboGift(c) }));
    const bestC = combos.sort((a, b) => a.c.price / a.boxes - b.c.price / b.boxes)[0];
    offerLine = bestC ? `${bestC.boxes} кутии за ${fmt(bestC.c.price)} вместо ${fmt(p.price * bestC.boxes)}` : `${fmt(p.price)} за кутия`;
    priceRow = ['Цена на ден', `при комплект ${bestC ? `${bestC.c.n} + ${bestC.boxes - bestC.c.n}` : '1 кутия'}`, bestC ? perDay(bestC.c.price, bestC.boxes) : perDay(p.price, 1)];
  }
  const twin = typeof PATCH_TWINS === 'object' && PATCH_TWINS[p.id] && P(PATCH_TWINS[p.id].other) ? capFirst(PATCH_TWINS[p.id].text) : '';
  const ship = `Изпращаме с Еконт или Спиди – пристига за 1–2 работни дни. Доставката е ${fmt(SHIP_FROM)} до офис${FREE_FROM ? ` (безплатна при поръчка от ${fmt(FREE_FROM)})` : ''} и ${fmt(Math.max(...CONFIG.shipping.map(m => m.price)))} до адрес. Плащаш на куриера при получаване, а ако не си доволен – имаш ${days} дни гаранция.`;
  const store = ['📦', 'Къде се съхраняват пластирите?', 'На сухо и хладно място, далеч от пряка слънчева светлина, влага и деца. Не ги дръж в банята или на топло.'];
  const faq = s.faqCore ? [
    ...s.faqCore,
    ['🚻', 'Подходящи ли са за мъже?', 'Да – и за мъже, и за жени.'],
    ...(s.faq || []),
    store,
    ['ℹ️', 'Лекарство ли е?', 'Не. Това е продукт за ежедневна грижа и не замества лечение, предписано от лекар. Индивидуалното усещане е различно.'],
    ['💶', 'Трябва ли да плащам предварително?', 'Не. Плащаш с наложен платеж – на куриера при получаване. Не въвеждаш данни за карта в сайта.'],
    ['🚚', 'Доставка', ship]
  ] : [
    ['🛡️', 'Безопасни ли са?', `Лепенките са с натурални съставки и без хормони. ${p.caution || 'Ако имаш заболяване или приемаш лекарства, първо попитай лекаря си.'} Не са подходящи за деца. Не ги поставяй върху наранена или раздразнена кожа. Пълният състав е на опаковката.`],
    ['🚻', 'Подходящи ли са за мъже?', s.men || 'Да – лепенките са подходящи и за мъже, и за жени.'],
    ['📍', 'Къде точно се лепят лепенките?', 'Върху чиста, суха кожа без косми: външната страна на рамото, ръката, вътрешната страна на китката, корема (встрани от пъпа) или хълбока. Не нанасяй крем преди това. Всеки ден – на различно място, за да си почива кожата.'],
    ['⏰', 'Кога да слагам пластира?', s.when || 'Сутрин – и го носиш до 8 часа. Всеки ден слагай нов пластир на различно място.'],
    ['⏱️', 'Колко време трябва да ги използвам?', `Препоръчваме поне 30 дни – толкова стига една кутия.${offerLine ? ` Най-изгодно е ${offerLine.replace(/ вместо .*/, '')}.` : ''}`],
    ...(s.faq || []),
    ['💊', 'Мога ли да ги използвам заедно с други добавки?', 'Да, но е добре първо да се консултираш с лекар, за да избегнеш дублиране на съставки или нежелани взаимодействия.'],
    ...(twin ? [['🔄', `С какво се различават от „${P(PATCH_TWINS[p.id].other).shortName}“?`, twin]] : []),
    store,
    ['ℹ️', 'Лекарство ли са?', 'Не. Лепенките не са лекарство и не заместват лечението или разнообразното хранене.'],
    ['💶', 'Трябва ли да плащам предварително?', 'Не. Плащаш с наложен платеж – на куриера при получаване. Не въвеждаш данни за карта в сайта.'],
    ['🚚', 'Доставка', ship]
  ];
  // третият елемент в s.ings е по избор: { role – ролята с две думи, deep – текст за голямата карта, facts – три факта }
  const ings = (p.ingredients || []).map(([full, desc], i) => { const x = (s.ings || [])[i] || [full, desc]; const m = x[2] || {}; return { full, short: x[0], t: x[1], role: m.role || '', deepT: m.deep || '', facts: m.facts || null, img: ingPhoto(full) }; });
  const life = znM(`life-${p.id}.webp`);
  const photo = (f, alt) => /^https?:/.test(f) ? `<img src="${f}" alt="${esc(alt)}" loading="lazy" decoding="async">`
    : patchPhoto(p, f.startsWith('sit-') ? znSit(f.match(/(\d+)/)[1]) : f.startsWith('how-wellness-1b') || f.startsWith('how-wellness-2b') ? znUse2(f) : znUse(f), alt, 640, 480);
  const mech = s.mech;
  const mechImg = mi.how || mi.layers ? smShop(mi.how || mi.layers) : s.mechImg || '';
  // съставките отблизо: снимка, латинско име, какво е (ING_INFO); без снимка за някоя – разделът не се показва
  const deep = ings.map(x => { const inf = ingInfo(x.full) || {}; return { n: x.short, role: x.role, latin: inf.latin || '', tone: inf.tone || '', t: x.deepT || inf.mt || inf.t || x.t, facts: x.facts || inf.facts, img: x.img }; });
  const deepOk = deep.length > 1 && deep.every(x => x.img);
  const trust = [['💶', 'Плащаш при получаване', 'Без предплащане и без карта – плащаш на куриера, когато пратката е в ръцете ти.'],
    ['🚚', 'Пристига за 1–2 работни дни', 'С Еконт или Спиди – до офис или до адрес.'],
    ['🛡️', `${days} дни гаранция`, 'Ако не си доволен – обади се и ти връщаме парите.'],
    ['📞', 'Поръчка и по телефона', `${CONFIG.phone} – ${String(CONFIG.hours).toLowerCase()}.`],
    ['📦', `${s.orders} изпратени поръчки`, 'До цяла България – от София до най-малкото село.'],
    ['🇧🇬', 'Български магазин', 'Обслужване на български – по телефона и по имейл.']];
  const orderSteps = [['1', 'Избери комплект', 'Горе на страницата – 1, 2 или 3 кутии.'], ['2', 'Напиши име, телефон и адрес', 'Само толкова – без регистрация и без карта.'], ['3', 'Плащаш на куриера', 'Пратката пристига за 1–2 работни дни.']];
  const sec = {};
  sec.ings = `
  <section class="sm-sec sm-ings"><div class="bv-wrap sm-narrow">
    <h2 class="sm-h2">${well ? 'Какво има в тях' : 'Какво има в пластира'}</h2>
    <div class="sm-ingrow sm-ingrow--n${ings.length}">${ings.map((x, i) => `<button type="button" class="sm-ing${i ? '' : ' on'}" data-sm-ing="${i}" aria-expanded="${i ? 'false' : 'true'}"><span class="sm-ing__ph">${x.img ? `<img src="${x.img}" alt="" width="120" height="120" loading="lazy">` : ''}</span><b>${esc(x.short)}</b><i aria-hidden="true">⌄</i></button>`).join('')}</div>
    <div class="sm-ingbox" aria-live="polite"><span class="sm-ingbox__role" data-sm-ing-r${ings[0].role ? '' : ' hidden'}>${esc(ings[0].role)}</span><b data-sm-ing-h>${esc(ings[0].short)}</b><p data-sm-ing-t>${esc(ings[0].t)}</p></div>
    <p class="sm-muted">Пълният състав е отпечатан върху опаковката.</p>
    <div class="sm-acc">
      <details><summary><span aria-hidden="true">❓</span>Как се използва?</summary><div><ol class="sm-steps">${s.how.map(t => `<li>${esc(t)}</li>`).join('')}</ol>${s.howOff ? `<p><b>При сваляне:</b> ${esc(s.howOff)}</p>` : ''}</div></details>
      <details><summary><span aria-hidden="true">🧪</span>Как действа пластирът?</summary><div>${s.work.map(([ic, h, t]) => `<div class="sm-work"><span aria-hidden="true">${ic}</span><div><b>${esc(h)}</b><p>${esc(t)}</p></div></div>`).join('')}</div></details>
      <details><summary><span aria-hidden="true">💛</span>Ползи</summary><div><p>${smB(s.bens)}</p></div></details>
    </div>
  </div></section>
  <div class="sm-ticker" aria-hidden="true"><div class="sm-ticker__track">${[0, 1, 2, 3].map(() => s.ticker.map(t => `<span>${esc(t)}</span><i>✦</i>`).join('')).join('')}</div></div>`;
  // „Какво получаваш“: ползите за човека вляво, характеристиките на кутията – вдясно (gains в landing-data.js)
  sec.gains = s.gains ? `
  <section class="sm-sec sm-gains"><div class="bv-wrap">
    <h2 class="sm-h2">${esc(s.gains.h2)}</h2>
    ${s.gains.lead ? `<p class="sm-lead">${esc(s.gains.lead)}</p>` : ''}
    <div class="sm-gains__grid">
      <ul class="sm-gains__bens">${s.gains.bens.map(([h, t, ic]) => `<li><span aria-hidden="true">${ic || '✓'}</span><div><b>${esc(h)}</b><p>${esc(t)}</p></div></li>`).join('')}</ul>
      <div class="sm-gains__feats"><h3>${esc(s.gains.featsH || 'В една кутия')}</h3>
        <ul>${s.gains.feats.map(t => `<li><span aria-hidden="true">✓</span>${esc(t)}</li>`).join('')}</ul>
        <a class="bv-btn sm-btn" href="${toTop}" data-sm-pick="best">Вземи ${esc(offerLine)}</a>
      </div>
    </div>
  </div></section>` : '';
  sec.sits = s.sits ? `
  <section class="sm-sec sm-sits"><div class="bv-wrap">
    <h2 class="sm-h2">${esc(s.sits.h2)}</h2>
    <p class="sm-lead">${esc(s.sits.lead)}</p>
    <div class="sm-strip__row sm-sits__row">${s.sits.items.map(([t, m]) => `<figure>${bvMedia(m, t, 640, 480)}<figcaption>${esc(t)}</figcaption></figure>`).join('')}</div>
    <p class="sm-sits__foot">${smB(s.sits.foot)}</p>
  </div></section>` : '';
  sec.story = `
  <section class="sm-sec sm-story"><div class="bv-wrap">
    <h2 class="sm-h2 sm-h2--card">${esc(s.story.h2)}</h2>
    <div class="sm-story__grid">
      <figure class="sm-story__ph"><img src="${life}" alt="${esc(p.name)}" width="900" height="900" loading="lazy" decoding="async"><span class="sm-story__badge" aria-hidden="true">🌿</span></figure>
      <div class="sm-note"><span class="sm-note__tape" aria-hidden="true"></span><p>${smB(s.story.p)}</p></div>
    </div>
  </div></section>`;
  sec.who = s.who ? `
  <section class="sm-sec sm-who"><div class="bv-wrap sm-narrow">
    <h2 class="sm-h2">${esc(s.who.h2 || 'За кого е?')}</h2>
    <div class="sm-who__grid">
      <div class="sm-who__c sm-who__c--yes"><h3>✓ Подходящ е, ако…</h3><ul>${s.who.yes.map(t => `<li>${esc(t)}</li>`).join('')}</ul></div>
      <div class="sm-who__c sm-who__c--no"><h3>✕ Не е за теб…</h3><ul>${s.who.no.map(t => `<li>${esc(t)}</li>`).join('')}</ul></div>
    </div>
  </div></section>` : '';
  sec.mech = `
  <section class="sm-sec sm-mech"><div class="bv-wrap">
    <h2 class="sm-h2">${esc(mech.h2)}</h2>
    <p class="sm-lead">${esc(mech.lead)}</p>
    <div class="sm-mech__grid${mechImg ? '' : ' sm-mech__grid--solo'}">
      ${mechImg ? `<figure class="sm-mech__ph"><img src="${mechImg}" alt="Как действа пластирът" width="900" height="900" loading="lazy" decoding="async"></figure>` : ''}
      <ol class="sm-mech__steps">${mech.steps.map(([ic, h, t], i) => `<li><span class="sm-mech__n">${i + 1}</span><span class="sm-mech__ic" aria-hidden="true">${ic}</span><div><b>${esc(h)}</b><p>${esc(t)}</p></div></li>`).join('')}</ol>
    </div>
    ${mech.layers ? `<div class="sm-layers">
      ${mi.how && mi.layers ? `<figure class="sm-layers__ph"><img src="${smShop(mi.layers)}" alt="Трите слоя на пластира" width="900" height="900" loading="lazy" decoding="async"></figure>` : ''}
      <div><h3>${esc(mech.layersH)}</h3><ol>${mech.layers.map(([h, t], i) => `<li><span class="sm-layers__n">${i + 1}</span><div><b>${esc(h)}</b><p>${esc(t)}</p></div></li>`).join('')}</ol>
      <a class="bv-btn sm-btn" href="${toTop}" data-sm-pick="best">Вземи ${esc(offerLine)}</a></div>
    </div>` : `<p class="bv-center" style="margin-top:22px"><a class="bv-btn sm-btn" href="${toTop}" data-sm-pick="best">Вземи ${esc(offerLine)}</a></p>`}
  </div></section>`;
  const dh = s.deepHead || {};
  sec.deep = deepOk ? ingShowcase(p, deep.map(x => ({ n: x.n, tag: x.role, latin: x.latin, tone: x.tone, t: x.t, facts: x.facts, media: x.img })),
    { eyebrow: dh.eyebrow || 'Съставките отблизо', lead: `${dh.lead || 'Какво е всяка съставка и защо е в пластира.'} Пълният състав е отпечатан върху опаковката.` },
    dh.h2 || `${deep.length} съставки, <em class="bv-accent">подбрани с грижа</em>`).replace('<section id="bv-sastav" class="bv-ingx-sec">', '<section id="bv-sastav" class="bv-ingx-sec sm-deep">') : '';
  sec.ba = `
  <section class="sm-sec sm-ba"><div class="bv-wrap sm-narrow">
    <div class="sm-ba__grid">
      <div class="sm-ba__card sm-ba__card--before"><span class="sm-tag">Преди</span><div class="sm-ba__emo" aria-hidden="true">${esc(s.ba.emo)}</div><ul>${s.ba.before.map(t => `<li><span aria-hidden="true">✕</span>${esc(t)}</li>`).join('')}</ul></div>
      <span class="sm-ba__arr" aria-hidden="true">→</span>
      <div class="sm-ba__card sm-ba__card--after"><span class="sm-tag sm-tag--now">Сега</span><div class="sm-ba__ph">${photo(s.ba.img || 'sit-wellness-1.webp', 'Пластирът в употреба')}</div><ul>${s.ba.after.map(t => `<li><span aria-hidden="true">✓</span>${esc(t)}</li>`).join('')}</ul></div>
    </div>
  </div></section>`;
  const st = s.steps3;
  sec.steps = `
  <section class="sm-sec sm-steps3"><div class="bv-wrap">
    <h2 class="sm-h2">${esc(st.h2)}</h2>
    <ol class="sm-steps3__row sm-steps3__row--n${st.items.length}">${st.items.map(([h, t, f], i) => `<li><div class="sm-steps3__ph">${photo(f, h)}<span class="sm-steps3__n">${i + 1}</span></div><b>${esc(h)}</b><p>${esc(t)}</p></li>`).join('')}</ol>
    ${s.zones ? `<h3 class="sm-zones__h">${esc(s.zones.h3)}</h3>
    <ul class="sm-zones">${s.zones.items.map(([t, f]) => `<li><span class="sm-zones__ph">${photo(f, t)}</span><b>${esc(t)}</b></li>`).join('')}</ul>` : ''}
  </div></section>`;
  sec.expect = s.expect ? `
  <section class="sm-sec sm-expect"><div class="bv-wrap sm-narrow">
    <h2 class="sm-h2">${esc(s.expect.h2 || 'Какво да очакваш?')}</h2>
    <ol class="sm-expect__tl">${s.expect.items.map(([when, h, t]) => `<li><span class="sm-expect__when">${esc(when)}</span><div><b>${esc(h)}</b><p>${esc(t)}</p></div></li>`).join('')}</ol>
    <p class="sm-muted">Усещането е индивидуално и зависи от човека. Продуктът не е лекарство.</p>
  </div></section>` : '';
  sec.stats = s.stats ? `<section class="sm-sec sm-stats"><div class="bv-wrap sm-narrow">
    <h2 class="sm-h2">${esc(s.stats.h2)}</h2>
    <div class="sm-stats__grid sm-stats__grid--n${s.stats.items.length}">${s.stats.items.map(([n, t]) => `<div><b>${esc(n)}</b><span>${esc(t)}<sup>1</sup></span></div>`).join('')}</div>
    <a class="bv-btn sm-btn" href="${toTop}" data-sm-pick="best">Вземи с до −${!packs && wellBest(p) ? wellBest(p).off : 50}% отстъпка</a>
    <p class="sm-src"><sup>1</sup> <a href="${s.stats.src[1]}" target="_blank" rel="noopener">${esc(s.stats.src[0])}</a></p>
  </div></section>` : '';
  sec.strip = s.strip ? `
  <section class="sm-sec sm-strip"><div class="bv-wrap">
    <h2 class="sm-h2">${esc(s.strip.h2)}</h2>
    <p class="sm-lead">${esc(s.strip.lead)}</p>
    <div class="sm-strip__row">${s.strip.items.map(([t, n]) => `<figure>${photo(`sit-wellness-${n}.webp`, t)}<figcaption>${esc(t)}</figcaption></figure>`).join('')}${(mi.life || []).map(f => `<figure class="sm-strip__mf"><img src="${smShop(f, 700)}" alt="${esc(p.shortName)}" width="700" height="700" loading="lazy" decoding="async"></figure>`).join('')}</div>
  </div></section>` : '';
  sec.compare = s.compare && typeof PATCH_COMPARE === 'object' && PATCH_COMPARE.some(x => x.id === p.id) ? `
  <section class="sm-sec sm-compare"><div class="bv-wrap">${patchCompareHtml(p.id)}</div></section>` : '';
  sec.res = `
  <section class="sm-sec sm-res"><div class="bv-wrap">
    <div class="sm-res__box">
      <span class="sm-note__tape" aria-hidden="true"></span>
      <h2>${s.results.h2.map(esc).join('<br>')}</h2>
      <div class="sm-res__grid">${s.results.items.map(([pc, big, t]) => `<div class="sm-res__c"><span class="sm-ring" style="--pc:${pc}"><b>${esc(big)}</b></span><p>${esc(t)}</p></div>`).join('')}</div>
      <p class="sm-res__note">${esc(s.results.note)}</p>
    </div>
  </div></section>`;
  sec.vs = `
  <section class="sm-sec sm-vs"><div class="bv-wrap sm-narrow">
    <h2 class="sm-h2">Ние срещу останалите.</h2>
    <div class="sm-vs__scroll"><table class="sm-vs__t">
      <thead><tr><th></th><th class="sm-us"><img src="${productLook(p).img}" alt="" width="54" height="54" loading="lazy">${esc(p.shortName)}</th>${s.vs.cols.map(([ic, t]) => `<th><span aria-hidden="true">${ic}</span>${esc(t)}</th>`).join('')}</tr></thead>
      <tbody>
        <tr><th>${esc(priceRow[0])}<small>${esc(priceRow[1])}</small></th><td class="sm-us"><b>${priceRow[2]}</b></td><td>${cell(s.vs.price[0])}</td><td>${cell(s.vs.price[1])}</td></tr>
        ${s.vs.rows.map(([t, a, b, c]) => `<tr><th>${esc(t)}</th><td class="sm-us">${cell(a)}</td><td>${cell(b)}</td><td>${cell(c)}</td></tr>`).join('')}
      </tbody>
    </table></div>
  </div></section>`;
  sec.trust = `
  <section class="sm-sec sm-trust"><div class="bv-wrap">
    <h2 class="sm-h2">Защо да поръчаш от Здравец Натура?</h2>
    <div class="sm-trust__grid">${trust.map(([ic, h, t]) => `<div class="sm-trust__c"><span aria-hidden="true">${ic}</span><b>${esc(h)}</b><p>${esc(t)}</p></div>`).join('')}</div>
    <h3 class="sm-zones__h">Как да поръчаш?</h3>
    <ol class="sm-order">${orderSteps.map(([n, h, t]) => `<li><span class="sm-order__n">${n}</span><b>${esc(h)}</b><p>${esc(t)}</p></li>`).join('')}</ol>
    <p class="bv-center"><a class="bv-btn bv-btn--xl sm-btn" href="${toTop}" data-sm-pick="best">Избери комплект</a></p>
  </div></section>`;
  const warn = s.warn || `${p.caution ? esc(p.caution) + ' ' : ''}Не е лекарство и не замества лечението или разнообразното хранене. Не поставяй върху наранена или раздразнена кожа. Не е подходящ за деца. Съхранявай далеч от деца.`;
  sec.faq = `
  <section class="sm-sec sm-faq"><div class="bv-wrap sm-narrow">
    <h2 class="sm-h2">Често задавани въпроси</h2>
    <div class="sm-acc">${faq.map(([ic, q, a]) => `<details><summary><span aria-hidden="true">${ic}</span>${esc(q)}</summary><div><p>${esc(a)}</p></div></details>`).join('')}</div>
    <div class="sm-warn"><b>Важно:</b> ${s.warn ? esc(warn) : warn}</div>
  </div></section>`;
  sec.final = `
  <section class="sm-sec sm-final"><div class="bv-wrap">
    <div class="sm-final__box">
      <figure class="sm-final__ph"><img src="${mi.pack ? smShop(mi.pack) : s.galExtra && s.galExtra[0] ? znM(s.galExtra[0]) : (sceneOf(p.id) || {}).img || p.img}" alt="${esc(p.name)}" width="900" height="900" loading="lazy" decoding="async"></figure>
      <div class="sm-final__txt">
        <h2>${esc(s.final.h2[0])}<span>${esc(s.final.h2[1])}</span></h2>
        <p class="sm-final__offer">🎁 ${esc(offerLine)}</p>
        <ul class="sm-final__li"><li>✓ Плащаш на куриера при получаване</li><li>✓ Доставка за 1–2 работни дни</li><li>✓ ${days} дни гаранция – връщаме парите</li></ul>
        <a class="bv-btn bv-btn--xl sm-btn" href="${toTop}" data-sm-pick="best">${packs ? 'Избери комплект' : wellBest(p) && wellBest(p).gift ? `Вземи комплекта ${wellBest(p).n} + ${wellBest(p).gift}` : 'Избери комплект'}</a>
        <a class="bv-btn-ghost" href="tel:${CONFIG.phoneHref}">📞 Поръчай по телефона: ${CONFIG.phone}</a>
      </div>
    </div>
  </div></section>
  <p class="bv-disclaimer">${well ? 'Не е лекарство и не замества лечението или разнообразното хранене.' : 'Продукт за външна употреба. Не е лекарство и не замества лечение, предписано от лекар.'} Индивидуалните резултати могат да се различават.</p>`;
  const order = s.order || ['ings', 'mech', 'ba', 'story', 'deep', 'steps', 'stats', 'strip', 'res', 'vs', 'trust', 'faq', 'final'];
  const html = smileTop(p, Object.assign({}, s, { bestKey })) + order.map(k => sec[k] || '').join('');

  const root = $('#product');
  root.classList.add('bvp', 'sm');
  root.removeAttribute('style'); delete root.dataset.shape; delete root.dataset.dark;
  if (theme) { const v = themeVars(theme); Object.keys(v).forEach(k => root.style.setProperty(k, v[k])); root.dataset.shape = theme.shape; }
  root.innerHTML = GRAD + html;
  bindTop(root, p);

  // „Какво има в тях“: натискаш съставка – показва се краткото обяснение
  const ingBtns = $$('[data-sm-ing]', root);
  ingBtns.forEach(b => b.addEventListener('click', () => {
    const x = ings[+b.dataset.smIng];
    ingBtns.forEach(o => { o.classList.toggle('on', o === b); o.setAttribute('aria-expanded', o === b ? 'true' : 'false'); });
    $('[data-sm-ing-h]', root).textContent = x.short;
    $('[data-sm-ing-t]', root).textContent = x.t;
    const r = $('[data-sm-ing-r]', root); if (r) { r.textContent = x.role; r.hidden = !x.role; }
  }));
  // бутоните „Спести …“ / „Вземи …“ избират най-изгодния комплект горе
  const pickBest = () => {
    const sb = $('[data-sm-best]', root), key = sb ? sb.dataset.smBest : '';
    const r = key && $(`.sp-opt input[value="${key}"]`, root);
    if (r) { r.checked = true; r.dispatchEvent(new Event('change', { bubbles: true })); }
    const box = $('.sm-cards', root);
    if (box) box.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };
  $$('[data-sm-best], [data-sm-pick]', root).forEach(b => b.addEventListener('click', e => { e.preventDefault(); pickBest(); }));
  // само една отворена „гармоника“ във всяка група
  $$('.sm-acc', root).forEach(g => $$('details', g).forEach(d => d.addEventListener('toggle', () => { if (d.open) $$('details', g).forEach(o => { if (o !== d) o.open = false; }); })));
  bindAddButtons(root);
  bvEffects(root);
}

function renderLanding(p) {
  if (p.id === 'gel') return renderGel(p);
  if (typeof SMILE === 'object' && SMILE[p.id]) return renderSmile(p, SMILE[p.id]);
  const d = LANDING[p.id] || {};
  const c = CAT_LANDING[p.cat] || {};
  const theme = THEMES[p.id] || null;
  const cat = CATEGORIES.find(x => x.id === p.cat);
  const bee = isBee(p);
  const days = CONFIG.guaranteeDays;
  const packs = p.packs ? PACKS[p.packs] : null;
  // уелнес пластирите: 1 кутия + комплектите по избор
  const wellN = p.wellness && !packs && comboReady() ? 1 + PATCH_COMBOS.filter(c => c.store).length : 0;
  const minUnit = packs ? Math.min(...packs.map(k => k.price / (packQty(p, k) || 1))) : p.price;
  const ings = (p.ingredients || []).filter(x => x && x[0]);
  const reviews = REVIEWS.filter(x => p.shortName.toLowerCase().startsWith(String(x.product).toLowerCase()));
  const shots = d.shots || [];
  const offersId = 'bv-offers';
  const toOffers = `#${offersId}`;

  // --- hero
  const h1 = d.h1 || [p.shortName + ' ', 'без хапчета', ''];
  const h1sub = d.h1sub || (p.wellness ? ['Един пластир на ден – ', '30 броя за цял месец'] : null);
  const eyebrow = d.eyebrow || (p.wellness ? '🩹 Уелнес пластир за всеки ден' : `🌿 ${cat.name}`);
  const badge = d.badge || { img: bee ? BVM(BV.extra, 'bee-side.webp') : p.img, name: cat.name, strong: p.name, eq: esc(p.size) };
  const legend = d.legend || (c.legend ? c.legend : ings.slice(0, 4).map(([n, t]) => [ingIcon(n), n, t.split(/ — |, | – /)[0]]));
  const scene = sceneOf(p.id);
  const stage = d.stage || (scene ? { img: scene.img, small: scene.small, video: scene.video, scene: true } : { img: p.img, plain: true });
  const still = !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
  const sealArgs = stage.seal || [String(days), 'ДНИ ГАРАНЦИЯ', 'ПЛАЩАШ ПРИ ПОЛУЧАВАНЕ • ДОСТАВКА 1–2 ДНИ •'];
  const legendHtml = legend.length ? `<ul class="bv-inglegend bv-glass" aria-label="Съставки">${legend.map(([ic, b, s]) =>
    `<li>${/^https?:/.test(ic) ? `<img src="${ic}" alt="" width="40" height="40">` : `<span class="bv-legico" aria-hidden="true">${ic}</span>`}<span><b>${esc(b)}</b><small>${esc(s || '')}</small></span></li>`).join('')}</ul>` : '';
  const hero = `
  <section class="bv-hero${stage.plain ? ' bv-hero--plain' : ''}${stage.scene ? ' bv-hero--scene' : ''}">
    ${!theme && (d.bg || (bee && !stage.plain)) ? `<div class="bv-hero__bg" aria-hidden="true"><img src="${BVM(BV.hero, 'hero-bg-a-2000.webp')}" alt="" width="2000" height="1125" fetchpriority="high"></div>` : '<div class="bv-hero__bg bv-hero__bg--soft" aria-hidden="true"></div>'}
    <canvas class="bv-dust" aria-hidden="true"></canvas>
    <div class="bv-wrap bv-hero__grid">
      <div class="bv-hero__copy">
        <span class="bv-eyebrow bv-glass">${esc(eyebrow)}</span>
        <h1>${esc(h1[0])}<em class="bv-accent bv-goldtext">${esc(h1[1])}</em>${esc(h1[2] || '')}${h1sub ? `<span class="bv-h1sub">${esc(h1sub[0])}<em class="bv-accent">${esc(h1sub[1])}</em></span>` : ''}</h1>
        <div class="bv-fbadge bv-glass"><img src="${badge.img}" alt="" width="58" height="58" decoding="async"><p class="bv-fbadge__txt"><span class="bv-fbadge__name">${esc(badge.name)}</span><strong>${esc(badge.strong)}</strong><span class="bv-fbadge__eq">${badge.eq}</span></p></div>
        <p class="bv-lead">${esc(d.lead || p.short)}</p>
        <div class="bv-proof bv-glass"><strong>${shots.length || reviews.length ? 'Истински отзиви от наши клиенти' : 'Плащаш чак когато пратката е в ръцете ти'}</strong></div>
        <div class="bv-cta-row">
          <a class="bv-btn bv-btn--xl bv-pulse" href="${toOffers}">Поръчай сега ${arr}</a>
          <a class="bv-btn-ghost bv-glass" href="tel:${CONFIG.phoneHref}">📞 ${CONFIG.phone}</a>
        </div>
        <p class="bv-from">${packs ? 'Комплекти от' : 'Цена'} <b>${fmt(minUnit)}</b>${packs ? ' за брой' : ''} · без предплащане</p>
        <div class="bv-micro"><span>Плащаш при получаване</span><span>Доставка 1–2 дни</span><span>${days} дни гаранция</span></div>
      </div>
      <div class="bv-stage">
        <div class="bv-stage__inner"${stage.ratio ? ` style="aspect-ratio:${stage.ratio}"` : ''}>
          <div class="bv-stage__glow" aria-hidden="true"></div>
          ${stage.scene ? `<div class="bv-stage__card">${stage.video && !still
            ? `<video class="bv-stage__vid" autoplay muted loop playsinline preload="auto" poster="${stage.small}" aria-label="${esc(p.name)}"><source src="${stage.video}" type="video/mp4"></video>`
            : `<img class="bv-stage__img bv-kb" src="${stage.img}" srcset="${stage.small} 600w, ${stage.img} 1000w" sizes="(min-width:960px) 560px, 92vw" alt="${esc(p.name)}" fetchpriority="high" decoding="async">`}<span class="bv-stage__sheen" aria-hidden="true"></span></div>`
          : `<img class="bv-stage__img" src="${stage.img}"${stage.small ? ` srcset="${stage.small} 700w, ${stage.img} 1200w" sizes="(min-width:960px) 600px, 92vw"` : ''} alt="${esc(p.name)}" fetchpriority="high" decoding="async">`}
          ${stage.glint ? `<span class="bv-stage__glint" aria-hidden="true" style="-webkit-mask-image:url('${stage.small}');mask-image:url('${stage.small}')"></span>` : ''}
          ${stage.drop ? '<span class="bv-honeydrop" aria-hidden="true"></span>' : ''}
          ${seal(sealArgs[0], sealArgs[1], sealArgs[2], 'bvs-' + p.id)}
          ${bee || d.bee ? `<span class="bv-stage__bee" aria-hidden="true"><img src="${BVM(BV.hero, 'hero-bee.webp')}" alt="" width="320" height="320" decoding="async"></span>` : ''}
        </div>
        ${stageDeco(theme)}
        ${legendHtml}
      </div>
    </div>
  </section>
  <div class="bv-trust"><div class="bv-wrap bv-trust__grid">
    <div class="bv-trust__item"><span class="bv-ico">💶</span><div><strong>Плащаш при получаване</strong>на куриера, без предплащане</div></div>
    <div class="bv-trust__item"><span class="bv-ico">🚚</span><div><strong>1–2 работни дни</strong>Еконт или Спиди, до офис или адрес</div></div>
    <div class="bv-trust__item"><span class="bv-ico">🛡️</span><div><strong>${days} дни гаранция</strong>не си доволен – връщаме парите</div></div>
    <div class="bv-trust__item"><span class="bv-ico">📞</span><div><strong>${CONFIG.phone}</strong>поръчка и по телефона</div></div>
  </div></div>`;

  // --- познато ли ти е?
  const sits = d.sits || c.sits;
  const sitsHtml = sits ? `
  <section class="bv-situ"><div class="bv-wrap bv-center">
    <span class="bv-eyebrow">${esc(sits.eyebrow)}</span>
    <h2>${hTxt(sits.h2)}</h2>
    <p class="bv-lead">${esc(sits.lead)}</p>
    <div class="bv-sits">${sits.items.map(([t, m]) => typeof m === 'string' && !/^https?:/.test(m)
      ? `<figure class="bv-sit bv-sit--ico"><div class="bv-sit__ico" aria-hidden="true">${m}</div><p>${esc(t)}</p></figure>`
      : `<figure class="bv-sit"><div class="bv-sit__img">${typeof m === 'string' && PH_PATCH[m.split('/').pop()] ? patchPhoto(p, m, t, 640, 480) : bvMedia(m, t, 640, 480)}</div><p>${esc(t)}</p></figure>`).join('')}</div>
    <div class="bv-sits-foot"><a class="bv-btn" href="${toOffers}">${esc(sits.cta)} ${arr}</a><a class="bv-btn-ghost" href="tel:${CONFIG.phoneHref}">📞 Поръчай по телефона: ${CONFIG.phone}</a></div>
  </div></section>` : '';

  // --- „Един крем. Много приложения“ (по старата страница на крема): иконка, заглавие, кратко обяснение
  const uses = d.uses;
  const usesHtml = uses ? `
  <section class="bv-situ bv-uses"><div class="bv-wrap bv-center">
    <span class="bv-eyebrow">${esc(uses.eyebrow)}</span>
    <h2>${hTxt(uses.h2)}</h2>
    ${uses.lead ? `<p class="bv-lead">${esc(uses.lead)}</p>` : ''}
    <div class="bv-sits bv-uses__grid">${uses.items.map(([ic, t, s]) => `<figure class="bv-sit bv-sit--ico"><div class="bv-sit__ico" aria-hidden="true">${ic}</div><p><b>${esc(t)}</b>${s ? `<span class="bv-uses__s">${esc(s)}</span>` : ''}</p></figure>`).join('')}</div>
    ${uses.banner ? `<figure class="bv-banner"><img src="${uses.banner}" alt="${esc(uses.bannerAlt || '')}" loading="lazy" decoding="async"></figure>` : ''}
    ${uses.note ? `<p class="bv-uses__note">${esc(uses.note)}</p>` : ''}
    <div class="bv-sits-foot"><a class="bv-btn" href="${toOffers}">Избери пакет ${arr}</a></div>
  </div></section>` : '';

  // --- доставка
  const eta = `
  <section class="bv-eta"><div class="bv-wrap"><div class="bv-eta__box">
    <div class="bv-row"><span class="bv-ico">📦</span><div><strong>Поръчай днес – очаквана доставка: <span class="bv-eta-long">до 2 работни дни</span></strong>
      <span class="bv-eta__gift">${p.wellness && wellN && PATCH_COMBOS.some(comboGift) ? `🎁 ${wellGiftLine()}${CONFIG.menuPdf ? ' Към всеки комплект – PDF меню за 4 седмици.' : ''} Видовете избираш ти.` : p.wellness ? '' : typeof GIFT_HALF === 'object' && GIFT_HALF[p.id] && halfOn() ? `🎁 При ${GIFT_FROM} броя си избираш още един продукт с −50%.` : bfOn() ? `🎁 До 30 ноември – ${esc(GIFT_TEXT)} при ${GIFT_FROM} и повече броя.` : giftOn() && p.packs === 'gel' ? `🎁 ${esc(PROMO)}: 12 пластира подарък към 3 и 4 гела, 24 пластира – към 5 и 7 гела.${FREE_FROM ? ` Безплатна доставка до офис от ${fmt(FREE_FROM)}.` : ''}` : giftPacksOf(p).length ? `🎁 Подарък – пластири за стави и мускули: ${giftPacksOf(p).map(k => `${12 * giftPacksFor(k.store)} бр. към ${esc(k.label)}`).join(', ')}.${FREE_FROM ? ` Безплатна доставка до офис от ${fmt(FREE_FROM)}.` : ''}` : FREE_FROM ? `🚚 Безплатна доставка до офис при поръчка от ${fmt(FREE_FROM)}.` : ''}</span></div></div>
    <a class="bv-btn" href="${toOffers}">Избери пакет</a>
  </div></div></section>`;

  // --- формулата (тъмен блок)
  const f = d.formula || c.formula || {};
  const stats = f.stats || c.stats || [[String(ings.length || 1), ings.length === 1 ? 'активна съставка' : 'активни съставки'], [String(days), 'дни гаранция'], ['1–2', 'работни дни до вратата ти'], ['0 €', 'предплащане – плащаш на куриера']];
  const formula = `
  <section class="bv-formula bv-honeycomb" id="bv-formula">
    ${WAVE('var(--night)')}
    <div class="bv-wrap bv-formula__grid">
      <div>
        <span class="bv-eyebrow">${esc(f.eyebrow || p.shortName)}</span>
        <h2>${f.h2 ? `${esc(f.h2[0])}<em class="bv-accent" style="color:var(--tx,#FFC65C)">${esc(f.h2[1])}</em>` : `${esc(p.shortName)} – <em class="bv-accent" style="color:var(--tx,#FFC65C)">накратко</em>`}</h2>
        <p class="bv-lead">${esc(wellList(p) && !d.formula ? `${capFirst(wellList(p))} – в тънък пластир, който залепваш сутрин и носиш до 8 часа.` : f.lead || p.short)}</p>
        <div class="bv-stats">${stats.map(([n, t]) => `<div class="bv-stat"><b>${esc(n)}</b><span>${esc(t)}</span></div>`).join('')}</div>
        <a class="bv-btn" href="${toOffers}">Поръчай сега ${arr}</a>
      </div>
      <figure class="bv-formula__fig bv-rv">${f.ring && ings.length > 1 ? ingRing(p, ings) : `<div class="bv-formula__media${f.media ? '' : ' bv-formula__media--img'}">${f.media
        ? bvMedia(f.media, p.name, 720, 1274, 'bv-formula__video')
        : `<img src="${CLEAN_PHOTOS.includes(p.id) ? sceneOf(p.id).small : (p.gallery && p.gallery[0]) || p.img}" alt="${esc(p.name)}" loading="lazy" decoding="async">`}</div>`}</figure>
    </div>
  </section>`;

  // --- защо го избират + качество + гаранция + ленти
  const bensD = d.bens;
  const icons = c.icons || ['✨', '🌿', '💧', '🛡️', '☀️', '🤲'];
  // уелнес пластирите: 6 карти със заглавие и обяснение (3 + 3), вместо петте реда от описанието
  const wellBens = !bensD && wellList(p) ? [
    ['🌿', 'Познати съставки', `${capFirst(wellList(p))}. Пълният състав е на опаковката.`],
    ['📅', '30 пластира – за цял месец', `Една кутия стига за 30 дни – по ${fmt(Math.round(p.price / 30 * 100) / 100)} на ден.`],
    ['⏰', 'Слагаш го сутрин и забравяш', 'По 1 пластир на ден. Носиш го до 8 часа – на работа, на път, вкъщи.'],
    ['👕', 'Не личи под дрехите', 'Тънък и гъвкав – никой няма да разбере, че го носиш.'],
    ['🙌', 'Без таблетки', 'Нищо за гълтане и нищо за помнене след хранене – просто го залепваш.'],
    ['📍', 'Мястото избираш ти', 'Рамото, ръката, корема или хълбока – всеки ден на различно място, за да си почива кожата.']
  ].map(([ic, h, t]) => [ic, h, t, null]) : null;
  const bens = bensD ? bensD.items : wellBens || p.bullets.map((b, i) => [icons[i % icons.length], b, '', null]);
  const tapesA = d.tapes || (p.wellness && ings.length ? ings.map(x => ingShort(x[0]).toUpperCase()) : null) || c.tapes || (ings.length ? ings.map(x => x[0].toUpperCase()) : p.bullets.map(b => b.toUpperCase()));
  const tapesB = ['ПЛАЩАШ ПРИ ПОЛУЧАВАНЕ', 'ДОСТАВКА 1–2 ДНИ', `${days} ДНИ ГАРАНЦИЯ`, 'ПРОИЗВЕДЕНО ЗА БЪЛГАРИЯ'];
  const tape = (cls, words) => `<div class="bv-tape ${cls}"><div class="bv-tape__track">${[...words, ...words, ...words, ...words].map(w => `<span>${esc(w)}</span><i>✦</i>`).join('')}</div></div>`;
  const why = `
  <section class="bv-why">
    ${hexes(theme)}
    <div class="bv-wrap">
      <div class="bv-center">
        <span class="bv-eyebrow">Какво получаваш</span>
        <h2>${bensD ? hTxt(bensD.h2) : `Защо да избереш <em class="bv-accent">${esc(p.wellness ? p.shortName.replace(/^Лепенки/, 'лепенките') : p.shortName)}</em>`}</h2>
      </div>
      ${!bens.some(b => b[3]) ? bento(p, bens) : `<div class="bv-bens">${bens.map(([ic, h, t, m, flip]) => `
        <article class="bv-ben${m ? '' : ' bv-ben--plain'}">
          ${m ? `<div class="bv-ben__media">${bvMedia(m, h, 640, 480)}<span class="bv-ben__ico${flip ? ' bv-cwflip' : ''}" aria-hidden="true">${flip ? '<i>❄️</i><i>🔥</i>' : ic}</span></div>` : `<span class="bv-ben__ico" aria-hidden="true">${ic}</span>`}
          <div class="bv-ben__body"><h3>${esc(h)}</h3>${t ? `<p>${esc(t)}</p>` : ''}</div>
          <span class="bv-glare" aria-hidden="true"></span>
        </article>`).join('')}</div>`}
      ${bens.some(b => b[3]) ? '<p class="bv-swipe">Плъзни настрани <span aria-hidden="true">→</span></p>' : ''}
      <div class="bv-assure">
        <div class="bv-card"><h3><span class="bv-ico">🔬</span>Качество и сигурност</h3><ul class="bv-qual">
          <li>Пълният състав е отпечатан върху опаковката</li><li>Произведено за България</li>
          <li>Александра, нашият дигитален асистент, се обажда да потвърди поръчката – кажи ѝ, ако искаш да промениш нещо</li><li>Изпращаме до 1–2 работни дни от България</li></ul></div>
        <div class="bv-card bv-guar">${guaranteeSeal(days)}<div><h3 style="margin-bottom:6px">${days} дни гаранция</h3>
          <p>Пробвай продукта. Ако не си доволен – обади се и ти връщаме парите. Решаваме всеки случай бързо и по човешки.</p></div></div>
      </div>
      <div class="bv-callbar">
        <div><small>За бърза поръчка по телефона</small><a href="tel:${CONFIG.phoneHref}">📞 ${CONFIG.phone}</a></div>
        <div><small>${esc(CONFIG.hours)}</small><strong>🚚 Доставка 1–2 дни · Плащане при получаване</strong></div>
      </div>
    </div>
    <div class="bv-tapes" aria-hidden="true">${tape('bv-tape--b', tapesB)}${tape('bv-tape--a', tapesA)}</div>
  </section>`;

  // --- оферти
  const offers = (id, title) => `
  <section class="bv-offers" id="${id}">
    ${WAVE('var(--honey-50)')}
    ${floaters(theme)}
    <div class="bv-wrap">
      <div class="bv-center">
        <span class="bv-eyebrow">${bfOn() ? 'Черен петък' : giftOn() && p.packs === 'gel' ? esc(PROMO) : 'Специални цени'}</span>
        <h2>${title}</h2>
        <p class="bv-lead">${wellN ? 'Повечето клиенти взимат за няколко месеца – цената на кутия пада, а видовете избираш ти.' : packs ? 'Повечето клиенти избират комплект – стига за по-дълго, а цената на брой пада.' : 'Плащаш при получаване, а ако не си доволен – връщаме парите.'}</p>
      </div>
      <div class="bv-packs bv-packs--n${packs ? packs.length : wellN || 1}${packs || wellN ? '' : ' bv-packs--one'}">${landingOffers(p, d)}</div>
      ${packs || wellN ? bfTimer() : ''}
      ${halfOn() ? `<p class="bv-half">🛒 <span>При поръчка от <b>${fmt(HALF_FROM)}</b>${FREE_FROM && Math.abs(FREE_FROM - HALF_FROM) < 0.01 ? ' – безплатна доставка до офис и' : ' –'} <b>избрани допълнителни продукти с</b> <b class="zn-50">−50%</b>. Добавяш го направо от количката.</span></p>` : ''}
      <div class="bv-pay"><span>🔒 Без данни за карта в сайта</span><span>💶 Наложен платеж</span><span>🛡️ ${days} дни гаранция</span></div>
    </div>
  </section>`;

  // --- съставки
  const ingD = d.ings && d.ings.items ? d.ings : null;
  const ingMeta = ingD || d.ings || c.ings || null;
  const ingItems = ingD ? ingD.items : ings.map(([n, t], i) => { const [, tag, m] = p.wellness || p.ingPlain ? [0, '', null] : ingCard(n); return [n, i ? tag : 'Основна съставка', t, m, !i]; });
  // витрина със снимки (голяма карта за основната съставка), когато всяка съставка има снимка или видео
  const ingSrc = ingD ? ingD.items.map(([n, tag, t, m]) => ({ n, tag, t, m })) : ings.map(([n, t]) => ({ n, t, tag: p.wellness || p.ingPlain ? '' : ingCard(n)[1], m: null }));
  let showcase = ingSrc.length > 1 ? ingSrc.map((x, i) => { const inf = ingInfo(x.n) || {}; return { n: x.n, tag: i ? x.tag : '', latin: inf.latin || '', tone: inf.tone || '', t: (!i && !ingD && inf.mt) || inf.t || x.t, facts: inf.facts, media: x.m || inf.img || ingCard(x.n)[2] }; }) : null;
  if (showcase && showcase.some(x => !x.media)) showcase = null;
  const ingsHtml = showcase ? ingShowcase(p, showcase, ingMeta, ingD ? hTxt(ingD.h2) : '') : ingItems.length ? `
  <section id="bv-sastav"><div class="bv-wrap">
    <div class="bv-center">
      <span class="bv-eyebrow">${esc(ingMeta && ingMeta.eyebrow ? ingMeta.eyebrow : 'Какво съдържа?')}</span>
      <h2>${ingD ? hTxt(ingD.h2) : (ingItems.length === 1 ? 'Съставката, <em class="bv-accent">подбрана с грижа</em>' : `${ingItems.length} съставки, <em class="bv-accent">подбрани с грижа</em>`)}</h2>
      <p class="bv-lead">${esc(ingMeta && ingMeta.lead ? ingMeta.lead : 'Пълният състав е отпечатан върху опаковката.')}</p>
    </div>
    <div class="bv-ings bv-ings--n${ingItems.length}${ingItems.some(x => x[3]) ? '' : ' bv-ings--plain'}">${ingItems.map(([n, tag, t, m, main]) => `
      <article class="bv-ing${main ? ' bv-ing--main' : ''}">
        ${m ? `<div class="bv-ing__img">${bvMedia(m, n, 600, 480)}</div>` : `<div class="bv-ing__ico" aria-hidden="true">${ingIcon(n)}</div>`}
        <div class="bv-ing__body">${tag ? `<span class="bv-ing__tag${main ? ' bv-ing__tag--main' : ''}">${esc(tag)}</span>` : ''}<h3>${esc(n)}</h3><p>${esc(t)}</p></div>
        <span class="bv-glare" aria-hidden="true"></span>
      </article>`).join('')}</div>
  </div></section>` : '';

  // --- как е направен пластирът (трите слоя и къде да го залепиш)
  const layersHtml = layersSection(d.layers || c.layers, p);

  // --- сравнение (само където има данни)
  const vsD = d.vs || c.vs;
  const vsUs = vsD && (vsD.us || [p.shortName, p.size.split(' · ')[0], productLook(p).img]);
  const vs = vsD ? `
  <section class="bv-vs"><div class="bv-wrap">
    <div class="bv-center"><span class="bv-eyebrow">Сравни сам</span><h2>${hTxt(vsD.h2)}</h2><p class="bv-lead">${esc(vsD.lead)}</p></div>
    <div class="bv-vs__grid" style="--vs-m:${2 * vsD.rows.length + 2};--vs-d:${vsD.rows.length + 1}">
      <div class="bv-vs__hl" aria-hidden="true"></div>
      <div class="bv-vs__corner">Какво получаваш</div>
      <div class="bv-vs__head bv-vs__head--us"><img src="${vsUs[2]}" alt="" width="106" height="180" loading="lazy" decoding="async"><div><b>${esc(vsUs[0])}</b><span>${esc(vsUs[1])}</span></div></div>
      <div class="bv-vs__head bv-vs__head--them"><span class="bv-vs__badge" aria-hidden="true">VS</span>${vsD.pills ? PILLS_SVG : JAR_SVG}<div><b>${esc(vsD.them[0])}</b><span>${esc(vsD.them[1])}</span></div></div>
      ${vsD.rows.map(([ic, f, u, small, t], i) => {
        const dl = `style="--bv-d:${(.1 + i * .12).toFixed(2)}s"`;
        return `<div class="bv-vs__f bv-rv" ${dl}><span class="bv-vs__ic" aria-hidden="true">${ic}</span>${esc(f)}</div>
        <div class="bv-vs__u bv-rv" ${dl}><span class="bv-vs__ok" aria-hidden="true">✓</span><div><b>${u}</b><small>${esc(small)}</small></div></div>
        <div class="bv-vs__t bv-rv" ${dl}><span class="bv-vs__no" aria-hidden="true">✕</span><span>${esc(t)}</span></div>`;
      }).join('')}
    </div>
    <div class="bv-vs__cta"><a class="bv-btn" href="${toOffers}">Избери своя пакет ${arr}</a><a class="bv-btn-ghost" href="tel:${CONFIG.phoneHref}">📞 Поръчай по телефона: ${CONFIG.phone}</a><span class="bv-small">Плащаш при получаване · ${days} дни гаранция</span></div>
  </div></section>` : '';

  // --- как се използва
  const howD = d.how || c.how;
  const steps = howD ? howD.steps : String(p.usage || '').split(/(?<=\.)\s+/).filter(s => s.length > 3).slice(0, 4).map(s => [s.replace(/\.$/, ''), '', null]);
  const howHtml = steps.length ? `
  <section class="bv-how" style="background:var(--honey-50)"><div class="bv-wrap">
    <div class="bv-center">
      <span class="bv-eyebrow">${esc(howD ? howD.eyebrow : 'Как се използва?')}</span>
      <h2>${howD ? hTxt(howD.h2) : `${steps.length === 1 ? 'Една стъпка' : `${steps.length} лесни стъпки`}. <em class="bv-accent">Това е всичко.</em>`}</h2>
      ${howD ? `<p class="bv-lead">${esc(howD.lead)}</p>` : ''}
    </div>
    <ol class="bv-hsteps${steps.some(s => s[2]) ? '' : ' bv-hsteps--plain'}${steps.length === 3 ? ' bv-hsteps--3' : ''}">${steps.map(([h, t, m, ic], i) => `
      <li class="bv-hstep"><span class="bv-hstep__num" style="animation-delay:${(i * .6).toFixed(1)}s">${i + 1}</span>
        ${m ? `<div class="bv-hstep__media">${typeof m === 'string' && PH_PATCH[m.split('/').pop()] ? patchPhoto(p, m, h, 600, 600) : bvMedia(m, h, 600, 600)}</div>` : ic ? `<div class="bv-hstep__ico" aria-hidden="true">${ic}</div>` : ''}
        <div class="bv-hstep__body"><h3>${esc(h)}</h3>${t ? `<p>${esc(t)}</p>` : ''}</div><span class="bv-glare" aria-hidden="true"></span></li>`).join('')}</ol>
    ${steps.some(s => s[2]) ? '<p class="bv-swipe">Плъзни настрани <span aria-hidden="true">→</span></p>' : ''}
    <div class="bv-how__foot">
      <div class="bv-note"><span>💡</span><span>${p.wellness
        ? `${p.caution ? esc(p.caution) + ' ' : 'При заболяване, прием на лекарства, бременност или кърмене се посъветвай с лекар. '}Не поставяй върху наранена или раздразнена кожа. Не е за деца.`
        : `Само за външна употреба. Не нанасяй върху наранена или раздразнена кожа и избягвай контакт с очите.${bee ? ' Не използвай при алергия към пчелни продукти.' : ''}`}</span></div>
      <a class="bv-btn" href="${toOffers}">Поръчай сега ${arr}</a>
    </div>
  </div></section>` : '';

  // --- какво ще усетиш + банер
  const tl = d.tl;
  const life = d.life || c.life;
  const tlHtml = tl || life ? `
  <section class="bv-timeline">
    ${WAVE('#fff')}
    <div class="bv-wrap">
      ${tl ? `<div class="bv-center"><span class="bv-eyebrow">${esc(tl.eyebrow)}</span><h2>${hTxt(tl.h2)}</h2><p class="bv-lead">${esc(tl.lead)}</p></div>
      <div class="bv-tl">${tl.items.map(([when, h, li, emo]) => `<div class="bv-tl__item"><span class="bv-tl__emo${Array.isArray(emo) ? ' bv-cwflip' : ''}" aria-hidden="true">${Array.isArray(emo) ? emo.map(x => `<i>${x}</i>`).join('') : emo}</span><span class="bv-tl__when">${esc(when)}</span><h3>${esc(h)}</h3><ul>${li.map(x => `<li>${esc(x)}</li>`).join('')}</ul></div>`).join('')}</div>
      <p class="bv-small bv-center" style="margin-top:18px">Индивидуалното усещане и резултатите могат да се различават. Продуктът е за външна козметична употреба и не е лекарство.</p>` : ''}
      ${life ? `<div class="bv-life bv-rv"><div class="bv-life__img"><img loading="lazy" src="${typeof life.img === 'function' ? life.img() : life.img}" width="1200" height="1200" alt=""></div>
        <div class="bv-life__txt"><h3>${esc(life.h3[0])}<em class="bv-accent" style="color:var(--tx,#FFC65C)">${esc(life.h3[1])}</em></h3><p>${esc(life.p)}</p><a class="bv-btn" href="${toOffers}">Виж специалната оферта ${arr}</a></div></div>` : ''}
    </div>
  </section>` : '';

  // --- отзиви
  const revHtml = shots.length || reviews.length ? `
  <section id="bv-otzivi">
    ${WAVE('var(--cream)')}
    <div class="bv-wrap">
      <div class="bv-rev-head bv-center"><span class="bv-eyebrow">Какво споделят нашите клиенти</span>
        <h2 style="margin:0">Какво казват <em class="bv-accent">хората, които го ползват</em></h2>
        ${shots.length ? '<p class="bv-small" style="margin:6px 0 0">Коментари на клиенти от нашата Facebook страница</p>' : ''}</div>
      ${shots.length ? `<div class="bv-shots">${shots.map(([src, w, h, alt]) => `<figure class="bv-shot"><img loading="lazy" src="${src}" width="${w}" height="${h}" alt="Коментар: ${esc(alt)}"></figure>`).join('')}</div>` : ''}
      ${reviews.length ? `<div class="bv-stories">${reviews.slice(0, 4).map(r => `<article class="bv-story"><p>${esc(r.text)}</p><div class="bv-who"><span class="bv-av">${esc(r.name[0])}</span><div><strong>${esc(r.name)}</strong><span>${esc(r.city)}</span></div></div></article>`).join('')}</div>` : ''}
    </div>
  </section>` : '';

  // --- въпроси
  const safety = p.wellness
    ? ['Подходящ ли е за мен?', p.caution
      ? `${p.caution} Пластирът не е лекарство и не замества лечението или разнообразното хранене. Не е подходящ за деца.`
      : 'Пластирът не е лекарство и не замества лечението или разнообразното хранене. При заболяване, прием на лекарства, бременност или кърмене се посъветвай с лекар преди употреба. Не е подходящ за деца.']
    : ['Подходящ ли е за чувствителна кожа?', `Направи първо тест на малък участък (например вътрешната страна на предмишницата) и изчакай 24 часа. Ако няма зачервяване или дискомфорт – използвай спокойно.${bee ? ' При алергия към пчелни продукти (ужилвания, мед, прополис) не го използвай без разговор с лекар.' : ''} При бременност или кърмене се консултирай с лекар.`];
  const faqGroups = [
    ['За продукта', [...(d.faq || []), ['Как се използва правилно?', p.usage], ...(p.wellness || bee ? [] : []), ['Лекарство ли е?', 'Не. Това е продукт за ежедневна грижа и не замества лечение, предписано от лекар. Индивидуалното усещане е различно.']]],
    ['Употреба и безопасност', [safety, ...(c.faq || [['Мога ли да го ползвам заедно с други продукти?', 'Да, при нужда остави време между нанасянията на една и съща зона. Ако приемаш лекарства или имаш заболяване, попитай лекаря си.']])]],
    ['Поръчка, доставка и гаранция', [
      ['Трябва ли да плащам предварително?', 'Не. Плащаш с наложен платеж – на куриера при получаване. Не въвеждаш данни за карта в сайта.'],
      ['Колко струва доставката и кога пристига?', `Изпращаме с Еконт и Спиди: до офис от ${fmt(SHIP_FROM)}, до адрес ${fmt(Math.max(...CONFIG.shipping.map(m => m.price)))}.${FREE_FROM ? ` При поръчка от ${fmt(FREE_FROM)} доставката до офис е безплатна.` : ''} Пратката обикновено пристига за 1–2 работни дни.`],
      ['Ами ако не съм доволен?', `Имаш ${days} дни гаранция – обади се на ${CONFIG.phone} и ще ти върнем парите. Освен това по закон имаш 14 дни право на отказ.`],
      ['Мога ли да поръчам по телефона?', `Да – обади се на ${CONFIG.phone} по всяко време, денонощно и без почивен ден. Отговаря ${CONFIG.phoneBot}: при нея можеш да поръчаш или да провериш поръчка.`]
    ]]
  ];
  const faq = `
  <section class="bv-faq" id="bv-faq"><div class="bv-wrap"><div class="bv-faq__wrap">
    <div class="bv-center"><span class="bv-eyebrow">Питай спокойно</span><h2>Често задавани <em class="bv-accent">въпроси</em></h2>
      <p class="bv-lead">Събрахме това, което клиентите ни питат преди първата поръчка – с честни отговори.</p></div>
    ${faqGroups.map(([g, qs]) => `<h3>${esc(g)}</h3>${qs.map(([q, a]) => `<details><summary>${esc(q)}</summary><div><p>${esc(a)}</p></div></details>`).join('')}`).join('')}
  </div></div></section>`;

  // --- финал + още продукти
  const related = PRODUCTS.filter(x => x.cat === p.cat && x.id !== p.id).concat(PRODUCTS.filter(x => x.cat !== p.cat && x.bestseller)).slice(0, 4);
  const final = `
  <section class="bv-final"><div class="bv-wrap">
    <div class="bv-final__media${stage.plain ? ' bv-final__media--card' : stage.scene ? ' bv-final__media--scene' : ''}"><img src="${stage.plain ? p.img : (stage.small || stage.img)}" alt="${esc(p.name)}" loading="lazy" decoding="async"></div>
    <h2>${p.wellness ? 'Малка стъпка всеки ден. ' : 'Грижата започва с първата поръчка. '}<em class="bv-accent">Заслужаваш я.</em></h2>
    <p class="bv-lead" style="margin-left:auto;margin-right:auto">Поръчай сега – плащаш чак когато пратката е в ръцете ти.</p>
    <div class="bv-cta-row"><a class="bv-btn bv-btn--xl bv-pulse" href="${toOffers}">Виж офертите ${arr}</a><a class="bv-btn-ghost" href="tel:${CONFIG.phoneHref}">📞 ${CONFIG.phone}</a></div>
    <div class="bv-micro" style="justify-content:center"><span>Плащаш при получаване</span><span>Доставка 1–2 дни</span><span>${days} дни гаранция</span></div>
  </div></section>
  ${related.length ? `<section class="bv-more"><div class="bv-wrap"><div class="bv-center"><span class="bv-eyebrow">Още от Здравец Натура</span><h2>Може да те <em class="bv-accent">заинтересува</em></h2></div>
    <div class="grid g4" id="related">${related.map(productCard).join('')}</div></div></section>` : ''}
  <p class="bv-disclaimer">${p.wellness ? 'Не е лекарство и не замества лечението или разнообразното хранене.' : 'Козметичен продукт за външна употреба. Не е лекарство и не замества лечение, предписано от лекар.'} Индивидуалните резултати могат да се различават.</p>`;

  const sticky = `
  <div class="bvp-sticky" aria-hidden="true">
    <div class="bv-sticky__txt"><strong>${packs ? `от ${fmt(minUnit)} за брой` : fmt(p.price)}</strong>плащаш при получаване</div>
    <a class="bv-call" href="tel:${CONFIG.phoneHref}" aria-label="Обади се">📞</a>
    <a class="bv-btn" href="${toOffers}">Избери пакет</a>
  </div>`;

  const root = $('#product');
  root.classList.add('bvp');
  root.removeAttribute('style'); delete root.dataset.shape; delete root.dataset.dark;
  if (theme) { const v = themeVars(theme); Object.keys(v).forEach(k => root.style.setProperty(k, v[k])); root.dataset.shape = theme.shape; if (theme.dark) root.dataset.dark = '1'; }
  const trustHtml = hero.slice(hero.indexOf('<div class="bv-trust">'));
  const ctxTop = { theme, packs, reviewsOn: !!(shots.length || reviews.length) };
  const top = productTop(p, d, ctxTop);
  const cmpHtml = typeof PATCH_COMPARE === 'object' && PATCH_COMPARE.some(x => x.id === p.id) ? `<div class="bv-wrap">${patchCompareHtml(p.id)}</div>` : '';
  root.innerHTML = GRAD + top + trustHtml + sitsHtml + eta + formula + why + cmpHtml + offers(offersId, packs ? `Избери своя комплект <em class="bv-accent">на изгодна цена</em>` : wellN ? `Колко месеца <em class="bv-accent">искаш да опиташ?</em>` : `${esc(p.shortName)} <em class="bv-accent">с доставка до 2 дни</em>`)
    + ingsHtml + (d.ingBanner ? `<section class="bv-situ"><div class="bv-wrap"><figure class="bv-banner"><img src="${d.ingBanner}" alt="Активните съставки" loading="lazy" decoding="async"></figure></div></section>` : '') + usesHtml + layersHtml + vs + howHtml + tlHtml + revHtml
    + (packs ? offers('bv-offers-2', `Вземи своя комплект <em class="bv-accent">още днес</em>`) : '')
    + faq + final;
  bindTop(root, p);

  // бутоните на офертите → количката на ConvertBuilder и към поръчката
  $$('[data-bv-buy]', root).forEach(b => b.addEventListener('click', () => {
    const store = +b.dataset.bvBuy;
    const k = (packs || []).find(x => x.store === store);
    addFlow({ store, qty: 1, go: true, btn: b, value: k ? k.price : p.price, contentId: k ? k.key : p.id, bf: !!(k && k.bundle && B(k.bundle).bf !== false) });
  }));
  // уелнес пластирите: пакетът се избира горе, където се избират и видовете на кутиите
  $$('[data-bv-pick]', root).forEach(b => b.addEventListener('click', () => {
    const r = $(`.sp-opt input[value="${b.dataset.bvPick}"]`, root);
    if (!r) return;
    r.checked = true; r.dispatchEvent(new Event('change', { bubbles: true }));
    const box = $('.sp-opts', root);
    if (box) box.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }));
  bindAddButtons($('#related', root) || root);
  bvEffects(root);

}

/* ---------- ефектите (по beeevenom.eu) ---------- */
function bvEffects(root) {
  root.classList.add('bv-js');
  const mm = q => !!(window.matchMedia && matchMedia(q).matches);
  const reduce = mm('(prefers-reduced-motion: reduce)'), fine = mm('(hover: hover) and (pointer: fine)');
  const sticky = root.querySelector('.bvp-sticky');

  // очаквана доставка: 1–2 работни дни
  try {
    const add = (d, n) => { d = new Date(d); while (n > 0) { d.setDate(d.getDate() + 1); const w = d.getDay(); if (w !== 0 && w !== 6) n--; } return d; };
    const wd = new Intl.DateTimeFormat('bg-BG', { weekday: 'short' }), mo = new Intl.DateTimeFormat('bg-BG', { month: 'long' });
    const d1 = add(new Date(), 1), d2 = add(new Date(), 2), day = d => `${wd.format(d)}, ${d.getDate()}`;
    const ms = ['яну.', 'фев.', 'март', 'апр.', 'май', 'юни', 'юли', 'авг.', 'сеп.', 'окт.', 'ное.', 'дек.'];
    const same = d1.getMonth() === d2.getMonth();
    $$('.bv-eta-long', root).forEach(e => { e.textContent = same ? `${day(d1)} – ${day(d2)} ${mo.format(d2)}` : `${day(d1)} ${mo.format(d1)} – ${day(d2)} ${mo.format(d2)}`; });
    $$('.bv-eta-short', root).forEach(e => { e.textContent = same ? `${day(d1)} – ${day(d2)} ${ms[d2.getMonth()]}` : `${day(d1)} ${ms[d1.getMonth()]} – ${day(d2)} ${ms[d2.getMonth()]}`; });
  } catch (e) {}

  if (!('IntersectionObserver' in window)) { root.classList.remove('bv-js'); return; }
  const hero = root.querySelector('.bv-hero');

  // начален блок: дълбочина след мишката и златен прашец
  if (hero && !reduce && fine) {
    hero.addEventListener('pointermove', e => { const r = hero.getBoundingClientRect(); hero.style.setProperty('--px', ((e.clientX - r.left) / r.width - .5).toFixed(3)); hero.style.setProperty('--py', ((e.clientY - r.top) / r.height - .5).toFixed(3)); });
    hero.addEventListener('pointerleave', () => { hero.style.setProperty('--px', 0); hero.style.setProperty('--py', 0); });
  }
  const cv = hero && hero.querySelector('.bv-dust');
  if (cv && cv.getContext && !reduce) {
    const ctx = cv.getContext('2d'), dpr = Math.min(2, window.devicePixelRatio || 1);
    let W = 0, H = 0, parts = [], running = false;
    const spr = document.createElement('canvas'); spr.width = spr.height = 32;
    const sg = spr.getContext('2d'), gr = sg.createRadialGradient(16, 16, 0, 16, 16, 16);
    const cs = getComputedStyle(root), dv = (k, f) => (cs.getPropertyValue(k) || '').trim() || f;
    gr.addColorStop(0, `rgba(${dv('--dust-a', '255,246,214')},1)`); gr.addColorStop(.35, `rgba(${dv('--dust-b', '255,212,120')},.75)`); gr.addColorStop(1, `rgba(${dv('--dust-c', '255,190,80')},0)`);
    sg.fillStyle = gr; sg.fillRect(0, 0, 32, 32);
    const spawn = (p, anyY) => Object.assign(p, { x: W * (.3 + .7 * Math.pow(Math.random(), .6)), y: anyY ? Math.random() * H : H + 12, r: 2 + Math.random() * 6, vy: .12 + Math.random() * .38, vx: -.12 + Math.random() * .24, ph: Math.random() * 6.283, tw: .008 + Math.random() * .022 });
    const size = () => { const w = hero.clientWidth, h = hero.clientHeight; if (w === W && h === H) return; W = w; H = h; cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); ctx.setTransform(dpr, 0, 0, dpr, 0, 0); parts = []; for (let i = 0; i < (W < 700 ? 22 : 44); i++) parts.push(spawn({}, true)); };
    const frame = () => {
      if (!running) return;
      ctx.clearRect(0, 0, W, H);
      for (const p of parts) { p.y -= p.vy; p.x += p.vx + Math.sin(p.ph) * .18; p.ph += p.tw; if (p.y < -12 || p.x < -12 || p.x > W + 12) spawn(p, false); ctx.globalAlpha = .3 + .45 * (.5 + .5 * Math.sin(p.ph * 2)); ctx.drawImage(spr, p.x - p.r, p.y - p.r, p.r * 2, p.r * 2); }
      ctx.globalAlpha = 1; requestAnimationFrame(frame);
    };
    size(); window.addEventListener('resize', size);
    new IntersectionObserver(es => { const vis = es[0].isIntersecting && !document.hidden; if (vis && !running) { running = true; requestAnimationFrame(frame); } else if (!vis) running = false; }).observe(hero);
  }

  // лепкав бутон: след началния екран, крие се при офертите
  let heroVisible = true; const visibleOffers = new Set();
  const upd = () => { if (!sticky) return; const on = !heroVisible && visibleOffers.size === 0; sticky.classList.toggle('bv-show', on); sticky.setAttribute('aria-hidden', on ? 'false' : 'true'); };
  if (hero) new IntersectionObserver(es => { heroVisible = es[0].isIntersecting; upd(); }).observe(hero);
  const io = new IntersectionObserver(es => { es.forEach(e => { if (e.isIntersecting) visibleOffers.add(e.target); else visibleOffers.delete(e.target); }); upd(); });
  $$('.bv-offers', root).forEach(el => io.observe(el));

  // видеата: зареждат се чак когато наближат, спират, когато не се виждат
  $$('video', root).forEach(v => {
    let loaded = false;
    if (reduce && v.classList.contains('bv-loop')) return;
    new IntersectionObserver(es => es.forEach(e => {
      if (e.isIntersecting && !loaded) { if (v.dataset.hls) attachHls(v); const ss = $$('source[data-src]', v); if (ss.length) { ss.forEach(s => { s.src = s.getAttribute('data-src'); }); v.load(); } loaded = true; }
      if (reduce) return;
      if (e.isIntersecting) { const pr = v.play(); if (pr && pr.catch) pr.catch(() => {}); } else v.pause();
    }), { rootMargin: '300px 0px' }).observe(v);
  });

  // стъпаловидно появяване
  $$('.bv-bens,.bv-ings,.bv-sits,.bv-tl,.bv-stories,.bv-packs,.bv-shots,.bv-hsteps', root).forEach(g => [...g.children].forEach((c, i) => { c.classList.add('bv-rv'); c.style.setProperty('--bv-d', (i % 6) * .09 + 's'); }));
  $$('section .bv-center', root).forEach(c => c.classList.add('bv-rv'));

  // числата броят нагоре
  $$('.bv-stat b, .bv-vs__num', root).forEach(b => {
    const m = b.textContent.match(/^(\d+)(.*)$/); if (!m || reduce || +m[1] < 2) return;
    const to = +m[1], tail = m[2]; b.textContent = '0' + tail;
    new IntersectionObserver((es, ob) => { if (!es[0].isIntersecting) return; ob.disconnect(); let t0 = null; const step = t => { if (!t0) t0 = t; const k = Math.min(1, (t - t0) / 1200); b.textContent = Math.round(to * (1 - Math.pow(1 - k, 3))) + tail; if (k < 1) requestAnimationFrame(step); }; requestAnimationFrame(step); }).observe(b);
  });

  // цената „пада“ от сбора на бройките до цената на комплекта
  $$('.bv-price b[data-from]', root).forEach(b => {
    if (reduce) return;
    const to = parseFloat(b.textContent.replace(/[^\d,]/g, '').replace(',', '.')), from = parseFloat(b.getAttribute('data-from'));
    if (!(to > 0 && from > to)) return;
    new IntersectionObserver((es, ob) => { if (!es[0].isIntersecting) return; ob.disconnect();
      b.textContent = fmt(from);
      setTimeout(() => { let t0 = null; const step = t => { if (!t0) t0 = t; const k = Math.min(1, (t - t0) / 1100); b.textContent = fmt(from + (to - from) * (1 - Math.pow(1 - k, 3))); if (k < 1) requestAnimationFrame(step); else b.classList.add('bv-landed'); }; requestAnimationFrame(step); }, 500);
    }, { rootMargin: '0px 0px -12% 0px' }).observe(b.closest('.bv-pack') || b);
  });

  // картите се накланят леко след мишката
  if (!reduce && fine) {
    $$('.bv-pack, .bv-ben, .bv-ing, .bv-sit, .bv-hstep', root).forEach(c => {
      const tilt = c.classList.contains('bv-pack') ? 9 : 6;
      c.addEventListener('pointermove', e => {
        const r = c.getBoundingClientRect(), x = (e.clientX - r.left) / r.width - .5, y = (e.clientY - r.top) / r.height - .5;
        c.style.setProperty('--mx', ((x + .5) * 100).toFixed(1) + '%'); c.style.setProperty('--my', ((y + .5) * 100).toFixed(1) + '%');
        c.style.rotate = `${(-y).toFixed(3)} ${x.toFixed(3)} 0 ${(Math.sqrt(x * x + y * y) * tilt).toFixed(2)}deg`;
      });
      c.addEventListener('pointerleave', () => { c.style.rotate = ''; });
    });
  }

  // плавно появяване
  const rv = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add('bv-in'); rv.unobserve(e.target); } }), { rootMargin: '0px 0px -8% 0px' });
  $$('.bv-rv', root).forEach(el => rv.observe(el));
}

function packCalc(p, k) {
  const bundle = k.bundle ? B(k.bundle) : null;
  const qty = packQty(p, k);
  const items = bundle ? bundle.items.reduce((s, [id, n]) => s + P(id).price * n, 0) : p.price * qty;
  // както в офертите: + пластирите, ако носи подаръка, + доставката, ако е безплатна
  // (продуктите с подарък „още един с −50%“ – GIFT_HALF – не носят пластирите, затова без тях)
  const regular = items + (!(typeof GIFT_HALF === 'object' && GIFT_HALF[p.id]) && hasGift(k.store) ? giftValueFor(k.store) : 0) + (freeShipFor(k.price) ? SHIP_FROM : 0);
  const off = regular > k.price + .01 ? Math.round((1 - k.price / regular) * 100) : 0;
  return { bundle, qty, regular, off };
}
function galleryItems(p, d) {
  const lk = productLook(p), list = [];
  if (lk.gel) {
    list.push({ img: lk.big, thumb: lk.img, alt: p.name, gel: true });
    list.push({ video: bvVid(BV.how, 'kak-deistva'), alt: 'Как действа гелът' });
    list.push({ video: bvVid(BV.pack2, 'pack-2'), alt: '3 гела' });
  } else if (lk.video) list.push({ video: { video: lk.video, poster: lk.img }, big: lk.big, alt: p.name });
  else if (lk.scene) list.push({ img: lk.big, thumb: lk.img, alt: p.name });
  // кадри „в употреба“ с истинската опаковка – веднага след първата снимка
  (LIFE[p.id] || []).forEach((f, i) => list.push({ img: znM(f), thumb: znM(f), alt: `${p.name} – ${i ? 'в ръка' : 'как се използва'}` }));
  (CLEAN_PHOTOS.includes(p.id) ? [] : [p.img].concat(p.gallery || [])).forEach((src, i) => list.push({ img: src, thumb: src, alt: `${p.name} – снимка ${i + 1}`, photo: true }));
  // сглобени кадри в квадрат (четат се и на телефон) вместо широките банери от стария лендинг
  const tile = (src, cap, n) => `<figure><img src="${src}" alt="" loading="lazy">${n ? `<i>${n}</i>` : ''}<figcaption>${esc(cap)}</figcaption></figure>`;
  if (lk.gel && giftOn() && p.gallery && p.gallery[0]) list.push({ thumb: GIFT_IMG, alt: 'Подаръкът', html: `<div class="sp-gc sp-gc--gift"><b class="sp-gc__h">${esc(PROMO)}: гел + подарък</b><span class="sp-gc__pair"><img src="${znM('pack-gel-3-solo.webp')}" alt="3 гела" loading="lazy"><b aria-hidden="true">+</b><img src="${GIFT_IMG}" alt="Пакет с 12 пластира" loading="lazy"></span><p><b>12 пластира за стави и мускули подарък</b>${giftWas()} към 3 и 4 гела, а към 5 и 7 гела – <b>24 пластира</b> (2 пакета).</p></div>` });
  const ing = d.ings && d.ings.items && d.ings.items.filter(x => x[3] && x[3].poster);
  if (ing && ing.length >= 4) list.push({ thumb: ing[0][3].poster, alt: 'Съставки', html: `<div class="sp-gc"><b class="sp-gc__h">Какво има в гела</b><div class="sp-gc__grid">${ing.slice(0, 4).map(x => tile(x[3].poster, x[0])).join('')}</div></div>` });
  const st = d.how && d.how.steps && d.how.steps.filter(x => x[2] && x[2].poster);
  if (st && st.length >= 4) list.push({ thumb: st[0][2].poster, alt: 'Как се използва', html: `<div class="sp-gc"><b class="sp-gc__h">Как се използва</b><div class="sp-gc__grid">${st.slice(0, 4).map((x, i) => tile(x[2].poster, x[0], i + 1)).join('')}</div></div>` });
  return list;
}
/* „Добави и друг продукт“ – падащо меню с останалите продукти (по раздели); може няколко продукта, всеки
   избран стои в списък над менюто. Кремовете със специална цена (ADDON в data.js) са най-горе и всеки следващ е
   по-евтин – цените в менюто и в списъка се смятат с кремовете, които вече са в количката. Добавят се с пакета. */
// o.only: кремовете със специална цена са над менюто като отметки (pdpTop) – в менюто остават другите продукти
function addonSelect(p, o = {}) {
  const special = Object.keys(typeof ADDON === 'object' ? ADDON : {}).filter(id => id !== p.id && addonOn(id)).map(P);
  const opt = x => `<option value="${special.includes(x) ? ADDON[x.id].stores[0] : x.store}">${esc(x.shortName)} – ${fmt(special.includes(x) ? ADDON[x.id].prices[0] : x.price)}${special.includes(x) ? ` (вместо ${fmt(x.price)})` : ''}</option>`;
  const top = special.length && !o.only ? `<optgroup label="Специална цена – всеки следващ крем е по-евтин">${special.map(opt).join('')}</optgroup>` : '';
  const groups = CATEGORIES.map(c => {
    const list = PRODUCTS.filter(x => x.cat === c.id && x.id !== p.id && !special.includes(x));
    return list.length ? `<optgroup label="${esc(c.name)}">${list.map(opt).join('')}</optgroup>` : '';
  }).join('');
  return `<div class="sp-addon"><label class="sp-lbl" for="sp-addon-${esc(p.id)}">${o.only ? 'Още продукти от магазина' : 'Добави и други продукти към поръчката'}</label>
    <ul class="sp-addon-list" data-addon-list hidden></ul>
    <select id="sp-addon-${esc(p.id)}" data-addon aria-label="Добави и друг продукт"><option value="">– не, благодаря –</option>${top}${groups}</select></div>`;
}
// менюто „Добави и друг продукт“ на страницата на продукта: връща () => номерата в магазина за количката
// onChange(сумата на добавките) – за „Общо до офис“ в pdpTop; кремовете с отметка ([data-addon-cb]) са в същия списък
function bindAddons(top, onChange) {
  const sel = $('[data-addon]', top), list = $('[data-addon-list]', top);
  const chosen = []; // номерата от менюто, по реда на избора
  let basket = [];
  let inCart = [];   // кремовете със специална цена, които вече са в количката (id), и номерата на останалите
  let sum = 0;
  if (!sel) return { stores: () => [], done: () => {}, sum: () => 0 };
  const cbs = $$('[data-addon-cb]', top), cbIds = cbs.map(l => l.dataset.addonCb);
  const plain = s => PRODUCTS.find(x => x.store === s);
  const draw = () => {
    const order = inCart.filter(x => typeof x === 'string');
    const price = {};
    chosen.forEach(s => {
      const id = addonIdOf(s);
      if (id) { if (!order.includes(id)) order.push(id); price[s] = addonTier(id, order.indexOf(id)).price; } else price[s] = (plain(s) || {}).price || 0;
    });
    sum = chosen.reduce((t, s) => t + (price[s] || 0), 0);
    // отметките: цената е за мястото, на което кремът ще влезе (всеки следващ е по-евтин)
    cbs.forEach(l => {
      const id = l.dataset.addonCb, x = P(id), inp = $('input', l), there = inCart.includes(id);
      const s = chosen.find(c => addonIdOf(c) === id), t = s ? { price: price[s] } : addonTier(id, order.length);
      inp.checked = !!s; inp.disabled = there;
      l.classList.toggle('on', !!s); l.classList.toggle('is-off', there);
      $('[data-addon-p]', l).textContent = there ? 'вече е в количката' : `+ ${fmt(t.price)}`;
      $('[data-addon-off]', l).textContent = `−${Math.round((1 - t.price / x.price) * 100)}%`;
    });
    const shown = chosen.filter(s => !cbIds.includes(addonIdOf(s)));
    list.hidden = !shown.length;
    list.innerHTML = shown.map(s => {
      const x = addonIdOf(s) ? P(addonIdOf(s)) : plain(s);
      return `<li><img src="${productLook(x).img}" alt="" width="44" height="44" loading="lazy"><span class="sp-addon-list__n">${esc(x.shortName)}</span>
        <span class="sp-addon-list__p">${addonIdOf(s) ? `<s>${fmt(x.price)}</s> ` : ''}<b>${fmt(price[s])}</b></span>
        <button type="button" data-addon-rm="${s}" aria-label="Махни ${esc(x.shortName)}">✕</button></li>`;
    }).join('');
    $$('[data-addon-rm]', list).forEach(b => b.addEventListener('click', () => { chosen.splice(chosen.indexOf(+b.dataset.addonRm), 1); draw(); }));
    $$('option', sel).forEach(op => {
      const s = +op.value;
      if (!s) { op.textContent = shown.length ? '+ добави още един продукт' : '– не, благодаря –'; return; }
      const id = addonIdOf(s), there = id ? inCart.includes(id) : false;
      op.disabled = chosen.includes(s) || there;
      if (id) { const x = P(id); op.textContent = `${x.shortName} – ${fmt(addonTier(id, order.length).price)} (вместо ${fmt(x.price)})${there ? ' · вече е в количката' : ''}`; }
    });
    if (onChange) onChange(sum);
  };
  cbs.forEach(l => $('input', l).addEventListener('change', e => {
    const id = l.dataset.addonCb;
    if (e.target.checked) { if (!chosen.some(c => addonIdOf(c) === id)) chosen.push(+e.target.value); }
    else for (let k = chosen.length - 1; k >= 0; k--) if (addonIdOf(chosen[k]) === id) chosen.splice(k, 1);
    draw();
  }));
  const refresh = () => Cart.get().then(o => {
    basket = (o.items || []).slice();
    inCart = [];
    (o.items || []).forEach(i => { const id = addonIdOf(i.productId); if (id && !inCart.includes(id)) inCart.push(id); });
    // каквото вече е влязло в количката, излиза от списъка
    for (let k = chosen.length - 1; k >= 0; k--) { const id = addonIdOf(chosen[k]); if (id ? inCart.includes(id) : (o.items || []).some(i => i.productId === chosen[k])) chosen.splice(k, 1); }
    draw();
  }, () => {});
  sel.addEventListener('change', () => { const s = +sel.value; if (s && !chosen.includes(s)) chosen.push(s); sel.value = ''; draw(); });
  refresh();
  window.addEventListener('zn-basket', refresh);
  window.addEventListener('pageshow', e => { if (e.persisted) refresh(); });
  return { basket: () => basket, stores: () => chosen.slice(), done: refresh, sum: () => sum };
}
/* Уелнес пластирите: „Купи 2 + 1 подарък“ и „Купи 3 + 2 подарък“ – еднакви или различни, по избор.
   Като при конкурентите: „за N месеца“, цена на кутия, а големият комплект е с безплатна доставка до офис. */
function wellCombos(p) {
  const list = PATCH_COMBOS.filter(c => c.store).map(c => {
    const g = comboGift(c), boxes = c.n + g;
    return { kind: 'combo', multi: true, key: `combo${c.store}`, store: c.store, n: c.n, gift: g, boxes,
      label: g ? `${c.n} кутии + ${g} подарък` : `${c.n} кутии`,
      sub: `${g ? `${boxes} кутии` : 'Еднакви или различни'} – по избор · за ${boxes} месеца`,
      free: !!FREE_FROM && c.price >= FREE_FROM - 0.001,
      price: c.price, was: p.price * boxes, off: Math.round((1 - c.price / (p.price * boxes)) * 100), per: c.price / boxes, hot: false, units: c.n };
  });
  // най-изгодният (най-ниска цена на кутия) е отбелязан
  const best = list.reduce((m, o) => (!m || o.per < m.per ? o : m), null);
  if (best) best.hot = true;
  return list;
}
const wellBest = p => wellCombos(p).find(o => o.hot) || null;
const giftBoxes = n => (n === 1 ? '1 кутия' : `${n} кутии`);
// кратко име за менютата с кутиите (събира се на телефон)
const SLOT_NAME = { apetit: 'За апетит', berberin: 'Берберин', energy: 'За енергия', stress: 'За стрес', nad: 'NAD+', focus: 'За фокус', mood: 'За настроение', love: 'За желание' };
const wellGiftOpt = opts => opts.find(o => o.kind === 'combo' && o.gift);
// „Комплекти 2 + 1, 3 + 1 и 3 + 2 подарък (3 + 2 – с безплатна доставка).“
function wellGiftLine() {
  const gs = PATCH_COMBOS.filter(c => c.store && comboGift(c));
  const nm = c => `${c.n} + ${comboGift(c)}`;
  const and = a => (a.length > 1 ? `${a.slice(0, -1).join(', ')} и ${a[a.length - 1]}` : a[0] || '');
  const free = gs.filter(c => FREE_FROM && c.price >= FREE_FROM - 0.001).map(nm);
  return `${gs.length > 1 ? 'Комплекти' : 'Комплект'} ${and(gs.map(nm))} подарък${free.length ? ` (${and(free)} – с безплатна доставка)` : ''}.`;
}
function productTop(p, d, ctx) {
  const { theme, packs, reviewsOn } = ctx;
  const cat = catOf(p);
  const g = galleryItems(p, d);
  const still = !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
  const tag = d.h1 ? `${esc(d.h1[0])}<em>${esc(d.h1[1])}</em>${esc(d.h1[2] || '')}` : '';
  const media = (m, i) => m.html ? `<div class="sp-slide is-card${i ? '' : ' on'}" data-slide="${i}">${m.html}</div>` : m.video
    ? `<div class="sp-slide${i ? '' : ' on'}" data-slide="${i}"><video ${i || still ? '' : 'autoplay '}muted loop playsinline preload="${i ? 'none' : 'auto'}" poster="${m.video.poster}" aria-label="${esc(m.alt)}"><source ${i ? 'data-src' : 'src'}="${m.video.video}" type="video/mp4"></video></div>`
    : `<div class="sp-slide${i ? '' : ' on'}${m.photo ? ' is-photo' : ''}${m.gel ? ' is-gel' : ''}" data-slide="${i}"><img src="${m.img}" alt="${esc(m.alt)}" ${i ? 'loading="lazy"' : 'fetchpriority="high"'} decoding="async"></div>`;
  const opts = [];
  if (packs) packs.forEach(k => {
    const c = packCalc(p, k);
    opts.push({ kind: 'pack', multi: c.qty > 1 || !!c.bundle, key: k.key, label: k.label, sub: String(k.sub || '').replace(/ · най-(избиран|изгодно)$/, ''), price: k.price, was: c.off ? c.regular : 0, off: c.off, per: c.qty > 1 ? k.price / c.qty : 0, hot: !!k.featured, ribbon: k.ribbon || '', store: k.store, flag: freeShipFor(k.price) ? 'Безплатно до офис' : '', prev: bfOn() ? k.prev || 0 : 0, bft: bfOn() && !!k.bfTag, bf: !!(k.bundle && B(k.bundle).bf !== false), units: unitsOf(k.store) });
  });
  else {
    opts.push({ kind: 'qty', key: 'one', label: p.wellness ? '1 кутия' : '1 брой', sub: p.wellness ? '30 пластира · за 1 месец' : p.size, price: p.price });
    if (p.wellness && comboReady()) wellCombos(p).forEach(o => opts.push(o));
  }
  const showOpts = opts.length > 1;
  // уелнес пластирите започват от 1 кутия (цената съвпада с тази в каталога и бутонът добавя веднага);
  // комплектът от 2 вида остава отбелязан като най-изгоден
  const sel = (p.wellness ? opts[0] : (opts.find(o => o.hot) || opts[0])).key;
  const wellAll = p.wellness ? PRODUCTS.filter(x => x.wellness) : [];
  // подарък „още един продукт с −50%“ вместо пластирите за стави (GIFT_HALF в data.js)
  const ghalf = !p.wellness && typeof GIFT_HALF === 'object' && GIFT_HALF[p.id] && halfOn() ? GIFT_HALF[p.id].map(P).filter(x => x && HALF[x.id]) : null;
  const maxSlots = Math.max(0, ...opts.filter(o => o.kind === 'combo').map(o => o.boxes - 1));
  // кратко име, за да се събира на телефон: „Берберин“, „Апетит“, „Energy“
  const slotName = x => SLOT_NAME[x.id] || x.shortName;
  const slotOpts = wellAll.map(x => `<option value="${x.id}"${x.id === p.id ? ' selected' : ''}>${esc(slotName(x))}</option>`).join('');
  return `
  <section class="sp-top" id="sp-top"><div class="bv-wrap sp-top__grid">
    <div class="sp-gallery">
      <div class="sp-gallery__main">${g.map(media).join('')}
        ${g.length > 1 ? `<button class="sp-gallery__nav sp-prev" type="button" aria-label="Предишна снимка">‹</button><button class="sp-gallery__nav sp-next" type="button" aria-label="Следваща снимка">›</button>` : ''}
        ${giftOn() && p.id === 'gel' ? `<span class="sp-gallery__tag">★ ${esc(PROMO)}</span>` : ''}</div>
      ${g.length > 1 ? `<div class="sp-gallery__thumbs">${g.map((m, i) => `<button type="button" class="${i ? '' : 'on'}${m.video ? ' is-video' : ''}" data-go="${i}" aria-label="Снимка ${i + 1}"><img src="${m.video ? m.video.poster : m.thumb}" alt="" loading="lazy"></button>`).join('')}</div>` : ''}
    </div>
    <div class="sp-buy">
      <nav class="sp-crumbs" aria-label="Път"><a href="${L.home}">Начало</a><span>/</span><a href="${L.products}?cat=${p.cat}">${esc(cat.name)}</a></nav>
      <h1 class="sp-title">${esc(p.name)}</h1>
      ${tag ? `<p class="sp-tagline">${tag}</p>` : ''}
      ${reviewsOn ? '<a class="sp-rating" href="#bv-otzivi"> Истински отзиви от клиенти</a>' : ''}
      <div class="sp-price"><span class="xprice" data-sp-prev hidden></span><b data-sp-price></b><s data-sp-was></s><span class="sp-off" data-sp-off></span></div>
      <p class="sp-price__note"><span data-sp-per></span>С ДДС · плащаш при получаване</p>
      <p class="sp-short">${esc(p.short)}</p>
      <ul class="sp-bullets">${p.bullets.map(b => `<li>${esc(b)}</li>`).join('')}</ul>
      ${typeof PATCH_TWINS === 'object' && PATCH_TWINS[p.id] && P(PATCH_TWINS[p.id].other) ? `<p class="sp-twin"><b>Разлика с <a href="${productUrl(PATCH_TWINS[p.id].other)}">„${esc(P(PATCH_TWINS[p.id].other).shortName)}“</a>:</b> ${esc(PATCH_TWINS[p.id].text)}</p>` : ''}
      ${showOpts ? `<p class="sp-lbl">${packs ? 'Избери комплект' : 'Избери количество'}</p>
      <div class="sp-opts" role="radiogroup" aria-label="${packs ? 'Избери комплект' : 'Избери количество'}">${opts.map(o => `
        <label class="sp-opt${o.key === sel ? ' on' : ''}${o.hot ? ' is-hot' : ''}">
          <input type="radio" name="sp-opt" value="${o.key}"${o.key === sel ? ' checked' : ''}>
          ${o.hot ? `<span class="sp-opt__flag">${o.kind === 'combo' ? 'Най-изгодно' : esc(o.ribbon || 'Най-избиран')}</span>` : ''}
          <span class="sp-opt__txt"><b>${esc(o.label)}</b>${o.sub ? `<small>${esc(o.sub)}</small>` : ''}${o.flag ? `<span class="sp-opt__ship">🚚 ${esc(o.flag)}</span>` : ''}${p.wellness ? (o.gift ? `<span class="sp-opt__gift"><img src="${productLook(p).img}" alt="" width="40" height="40" loading="lazy">+ подарък: ${o.boxes}-та кутия по избор <s class="gift-was">${fmt(p.price * o.gift)}</s></span>` : '') : ghalf ? ((o.units || 1) >= GIFT_FROM ? `<span class="sp-opt__gift sp-opt__gift--half">🎁 + още 1 продукт по избор с −50%</span>` : '') : hasGift(o.store) ? `<span class="sp-opt__gift"><img src="${GIFT_IMG}" alt="" width="40" height="40" loading="lazy">+ подарък: ${giftLabel(o.store ? giftPacksFor(o.store) : 1)}${giftWas(o.store ? giftPacksFor(o.store) : 1)}</span>` : ''}</span>
          <span class="sp-opt__price">${o.prev ? `<span class="sp-opt__bf">${BF_BLINK}${xPrice(o.prev)}</span>` : o.bft ? `<span class="sp-opt__bf">${BF_BLINK}</span>` : ''}<b>${fmt(o.price)}</b>${o.off ? `<s>${fmt(o.was)}</s><em>−${o.off}%</em>` : ''}</span>
        </label>`).join('')}</div>` : ''}
      ${packs ? bfTimer() : ''}
      ${maxSlots ? `<div class="sp-combo" hidden>
        <p class="sp-lbl">Кои кутии искаш? <span class="sp-combo__hint">Може еднакви или различни – натисни, за да смениш</span></p>
        <ol class="sp-slots">
          <li class="sp-slot is-fixed"><img src="${productLook(p).img}" alt="" width="64" height="64" loading="lazy"><span class="sp-slot__txt"><b>Кутия 1</b><span>${esc(slotName(p))}</span></span></li>
          ${Array.from({ length: maxSlots }, (_, i) => `<li class="sp-slot" data-slot="${i}"><img data-slot-img src="${productLook(p).img}" alt="" width="64" height="64" loading="lazy"><label class="sp-slot__txt"><b data-slot-lbl>Кутия ${i + 2}</b><select data-slot-sel aria-label="Кутия ${i + 2}">${slotOpts}</select></label></li>`).join('')}
        </ol>
      </div>` : ''}
      <div class="sp-qtyrow"${packs || maxSlots ? ' hidden' : ''}><span class="sp-lbl">Брой</span><div class="sp-qty sp-qty--lg"><button type="button" data-q="-1" aria-label="По-малко">−</button><span data-qty>1</span><button type="button" data-q="1" aria-label="Повече">+</button></div></div>
      ${addonSelect(p)}
      ${p.wellness ? (wellGiftOpt(opts) ? `<p class="sp-gift" data-gift-yes hidden><img src="${productLook(p).img}" alt="" width="64" height="64" loading="lazy"><span><b data-gift-what>+ ${giftBoxes(wellGiftOpt(opts).gift)} подарък</b> <s class="gift-was" data-gift-was>${fmt(p.price * wellGiftOpt(opts).gift)}</s> – избираш вида по-горе</span></p>
      <p class="sp-gift sp-gift--no" data-gift-no hidden><img src="${productLook(p).img}" alt="" width="64" height="64" loading="lazy"><span>Вземи <b>${wellGiftOpt(opts).n} кутии</b> и получаваш <b>още ${giftBoxes(wellGiftOpt(opts).gift)} подарък</b> – по избор</span></p>` : '')
      : ghalf ? `<div class="sp-gift sp-gift--half" data-gift-yes hidden>
        <p class="sp-ghalf__h">🎁 Подарък към ${GIFT_FROM} броя: <b>избери си още един продукт с −50%</b></p>
        <div class="sp-ghalf">${ghalf.map(x => `<button type="button" class="sp-ghalf__o" data-ghalf="${x.id}" aria-pressed="false"><img src="${productLook(x).img}" alt="" width="72" height="72" loading="lazy"><span class="sp-ghalf__t"><b>${esc(x.shortName)}</b><span><b class="sp-ghalf__p">${fmt(halfPriceOf(x))}</b> <s>${fmt(x.price)}</s></span></span><i aria-hidden="true">✓</i></button>`).join('')}</div>
        <p class="sp-ghalf__note">Натисни, за да го добавиш към поръчката. Не е задължително.</p>
      </div>
      <p class="sp-gift sp-gift--no" data-gift-no hidden><span>🎁 Вземи <b>${GIFT_FROM} броя</b> и си избираш още един продукт с <b>−50%</b>: ${ghalf.map(x => esc(x.shortName.toLowerCase())).join(', ')}</span></p>`
      : bfOn() || (giftOn() && (p.packs === 'gel' || giftPacksOf(p).length)) ? `<p class="sp-gift" data-gift-yes hidden><img src="${GIFT_IMG}" alt="" width="64" height="64" loading="lazy"><span><b data-gift-what>+ 12 пластира за стави и мускули подарък</b><span data-gift-was>${giftWas()}</span> към тази поръчка</span></p>
      <p class="sp-gift sp-gift--no" data-gift-no hidden><img src="${GIFT_IMG}" alt="" width="64" height="64" loading="lazy"><span>Вземи <b>${giftFromOf(p)} или повече</b> и получаваш <b>подарък: 12 пластира за стави и мускули</b>${p.packs === 'gel' ? ' – а към 5 и 7 гела <b>24 пластира</b>' : giftPacksOf(p).filter(k => giftPacksFor(k.store) > 1).map(k => ` – а към ${esc(k.label)} <b>${12 * giftPacksFor(k.store)} пластира</b>`).join('')}</span></p>` : ''}
      <div class="sp-ctas">
        <button class="sp-add" type="button" data-sp-add>${ICON.bag} Добави в количката</button>
        <button class="bv-btn bv-btn--xl sp-buynow" type="button" data-sp-buy>Купи сега – плащаш при получаване</button>
      </div>
      <p class="sp-eta">${ICON.truck}<span>Поръчай днес – пристига <b class="bv-eta-long">до 2 работни дни</b></span></p>
      <div class="sp-badges"><span>💶 Наложен платеж</span><span>🛡️ ${CONFIG.guaranteeDays} дни гаранция</span><span>📞 <a href="tel:${CONFIG.phoneHref}">${CONFIG.phone}</a></span></div>
      <div class="sp-acc">
        <details open><summary>Описание</summary><div><p>${esc(d.lead || p.short)}</p><ul>${p.bullets.map(b => `<li>${esc(b)}</li>`).join('')}</ul><p class="sp-muted">${esc(p.size)}</p></div></details>
        <details><summary>Съставки</summary><div>${(p.ingredients || []).length ? `<ul>${p.ingredients.map(([n, t]) => `<li><b>${esc(n)}</b> – ${esc(t)}</li>`).join('')}</ul>` : ''}<p class="sp-muted">Пълният състав е отпечатан върху опаковката.</p></div></details>
        <details><summary>Как се използва</summary><div><p>${esc(p.usage)}</p><p class="sp-muted">${p.wellness ? `${p.caution ? esc(p.caution) + ' ' : 'При заболяване, прием на лекарства, бременност или кърмене се посъветвай с лекар. '}Не е лекарство. Не е за деца.` : `Само за външна употреба. Не нанасяй върху наранена кожа и избягвай контакт с очите.${isBee(p) ? ' Не използвай при алергия към пчелни продукти.' : ''}`}</p></div></details>
        <details><summary>Доставка и плащане</summary><div><ul>${CONFIG.shipping.map(m => `<li>${esc(m.label)} – <b>${fmt(m.price)}</b></li>`).join('')}</ul>${FREE_FROM ? `<p>При поръчка от <b>${fmt(FREE_FROM)}</b> доставката до офис е <b>безплатна</b>.</p>` : ''}<p>Плащаш на куриера при получаване. Пратката пристига за 1–2 работни дни.</p></div></details>
        <details><summary>Гаранция и връщане</summary><div><p>${CONFIG.guaranteeDays} дни гаранция за удовлетвореност – ако не си доволен, обади се и ти връщаме парите. Освен това по закон имаш 14 дни право на отказ.</p></div></details>
      </div>
    </div>
  </div></section>
  <div class="sp-sticky" aria-hidden="true"><div class="bv-wrap sp-sticky__in">
    <img src="${productLook(p).img}" alt="" width="52" height="52"><div class="sp-sticky__txt"><b>${esc(p.shortName)}</b><span data-sp-sticky-lbl></span></div>
    <b class="sp-sticky__price" data-sp-sticky-price></b>
    <button class="bv-btn sp-sticky__btn" type="button" data-sp-add>Добави в количката</button>
  </div></div>
  <script type="application/json" class="sp-opts-data">${JSON.stringify({ opts, sel }).replace(/</g, '\\u003c')}<\/script>`;
}
function gelPhoto(opt) {
  const b = B(opt.key);
  return b && b.media && hasGift(opt.store) ? znM(b.media) : PACK_IMG[opt.key] ? znM(PACK_IMG[opt.key]) : productLook(P('gel')).big;
}
function pdpTop(p, d, ctx) {
  const opts = ctx.packs.map(k => {
    const n = unitsOf(k.store);
    return { kind:'pack', multi:true, key:k.key, label:n+' гела', price:k.price, per:money(k.price/n),
      store:k.store, bf:!!(k.bundle && B(k.bundle).bf!==false), units:n, gold:!!k.featured };
  });
  const requested = new URLSearchParams(location.search).get('pack');
  const first = opts.find(x=>x.key===requested || String(x.units)===requested) || opts.find(x=>x.gold) || opts[0];
  const sel = first.key;
  const gift = o => hasGift(o.store) ? ' + '+12*giftPacksFor(o.store)+' пластира подарък' : '';
  const row = o => `<label class="zp-row sp-opt${o.key===sel?' on':''}">
    <input type="radio" name="sp-opt" value="${o.key}" ${o.key===sel?'checked':''}>
    <span><b>${o.label}</b>${o.gold?'<em>Най-ниска цена за гел</em>':''}
    <small>${fmt(o.per)} за гел${gift(o)}</small></span>
    <strong>${fmt(o.price)}<small>${freeShipFor(o.price)?'Безплатно до офис':fmt(delivered(o.price).office)+' до офис'}</small></strong></label>`;
  const extras=Object.keys(ADDON).filter(addonOn).map(P);
  const card = x => `<label class="bv-bump" data-addon-cb="${x.id}"><input type="checkbox" value="${addonTier(x.id,0).store}" aria-label="Добави ${esc(x.shortName)}">
    <span class="bv-bump__img"><img src="${productLook(x).img}" alt="" width="50" height="50" loading="lazy"></span>
    <span class="bv-bump__main"><b>${esc(x.shortName)}</b></span>
    <span class="bv-bump__price"><b data-addon-p></b><small data-addon-off></small></span></label>`;
  return `<section class="zp-start" id="sp-top">
    <div class="bv-wrap zp-grid">
      <div class="zp-intro">
        <p class="zp-over">BeeVenom · Гел с пчелна отрова</p>
        <h1>Усещаш всяко стъпало <em>след цял ден на крак?</em></h1>
        <p>Масажирай коленете, кръста или раменете с BeeVenom. Гелът попива бързо и не оставя мазни следи.</p>
      </div>
      <div class="zp-visual">
        <div class="zp-main sp-gallery__main">
          <div class="sp-slide on"><img data-zn-pack-img src="${gelPhoto(first)}" alt="${first.label+gift(first)}" fetchpriority="high"></div>
          ${[...LIFE.gel.map(znM),productLook(p).big].map((src,i)=>`<div class="sp-slide"><img src="${src}" loading="lazy" alt="${['Как се нанася гелът','Опаковка в ръка','Гел BeeVenom, 20 г'][i]}"></div>`).join('')}
          <button type="button" class="sp-prev" aria-label="Предишна снимка">‹</button><button type="button" class="sp-next" aria-label="Следваща снимка">›</button>
        </div>
        <div class="sp-gallery__thumbs zp-thumb">${['Комплект','Употреба','Размер','Опаковка'].map((l,i)=>`<button type="button" data-go="${i}" class="${i?'':'on'}">${l}</button>`).join('')}</div>
      </div>
      <div class="zp-deal">
        <h2 data-zn-hero-qty>${first.label} по 20 г${gift(first)}</h2>
        <div class="zp-price"><strong data-sp-price>${fmt(first.price)}</strong><span data-sp-per></span><s data-sp-was hidden></s><span data-sp-off hidden></span></div>
        <p data-zn-hero-ship></p>
        <p class="zp-terms">Плащаш на куриера · ${CONFIG.guaranteeDays} дни гаранция</p>
        <button class="zp-buy zp-direct" data-sp-buy type="button">Поръчай ${first.label}</button><a class="zp-link" href="#bv-offers">Пакети от ${fmt(opts[0].price)} ↓</a>
      </div>
    </div>
    <section class="zp-benefit"><div class="bv-wrap zp-duo">
      <div><p class="zp-over">Кога да го използваш</p><h2>След разходка, работа в двора или дълго пътуване</h2>
      <p>Когато се прибереш, седни удобно и отдели минута за зоната, която си натоварил най-много. За масажа е достатъчно съвсем малко гел.</p></div>
      <ul><li><b>Ти определяш количеството</b>Започни с капка колкото грахово зърно.</li><li><b>Без дълго чакане</b>Щом гелът попие, можеш да се облечеш.</li><li><b>Подръка и на път</b>Тубата е 20 г и се побира в джоб или чанта.</li></ul>
    </div></section>
    <section class="zp-feedback bv-wrap" id="bv-otzivi">
      <h2>Какво споделят клиентите</h2>
      <div class="zp-shots">${[3,4,7,2].map(i=>d.shots[i]).filter(Boolean).map(([src,w,h,alt])=>`<figure><img src="${src}" alt="${esc(alt)}" loading="lazy" width="${w}" height="${h}"></figure>`).join('')}</div>
      <div class="zp-nav"><button type="button" data-review="-1" aria-label="Предишен отзив">←</button><span>Отзиви за BeeVenom</span><button type="button" data-review="1" aria-label="Следващ отзив">→</button></div>
    </section>
    <section id="bv-offers" class="zp-choice bv-wrap">
      <div class="zp-side"><p class="zp-over">Комплекти BeeVenom</p><h2>Колко гела да избереш?</h2>
        <p>За първа поръчка можеш да започнеш с две туби. Ако искаш да оставиш една и на работа или да споделиш с близък, сравни цената за брой.</p>
        <img data-zn-side-img src="${gelPhoto(first)}" alt="Избран комплект" loading="lazy">
        <details><summary>Мога ли да върна отворена туба?</summary><p>Да, в рамките на нашата ${CONFIG.guaranteeDays}-дневна гаранция. Обади се на <a href="tel:${CONFIG.phoneHref}">${CONFIG.phone}</a>, за да уточним връщането.</p></details>
      </div>
      <div class="zp-options">
        <div role="radiogroup" aria-label="Избери комплект">${opts.map(row).join('')}</div>
        <details class="zp-addons"><summary>Добави крем, спрей или пластири по избор</summary>${extras.map(card).join('')}${addonSelect(p,{only:true})}</details>
        <div class="bv-total" data-bv-total aria-live="polite">
          <p class="bv-total__row"><span>Общо до офис</span><b data-bv-sum></b></p>
          <p class="bv-total__det" data-bv-sum-det></p><p class="bv-total__hint" data-bv-sum-hint hidden></p>
        </div>
        <div class="sp-ctas zp-actions"><button type="button" class="zp-buy" data-sp-buy>Поръчай сега</button>
        <button type="button" class="zp-cart" data-sp-add>Добави в количката</button></div>
        <p class="zp-help">Или поръчай по телефона <a href="tel:${CONFIG.phoneHref}">${CONFIG.phone}</a></p>
      </div>
    </section>
    <div hidden class="sp-qtyrow"></div>
  </section>
  <div class="sp-sticky" aria-hidden="true"><div class="bv-wrap sp-sticky__in">
    <div class="sp-sticky__txt"><span data-sp-sticky-lbl></span></div>
    <b class="sp-sticky__price" data-sp-sticky-price></b>
    <button class="bv-btn sp-sticky__btn" type="button" data-sp-buy>Поръчай сега</button>
  </div></div>
  <script type="application/json" class="sp-opts-data">${JSON.stringify({opts,sel}).replace(/</g,'\\u003c')}<\/script>`;
}

function gelAfter(d) {
  const steps = ['Почисти и подсуши кожата.','Вземи малко гел, колкото грахово зърно.','Нанеси върху зоната за масаж.','Масажирай леко до попиване.'];
  return `<section class="zp-mix"><div class="bv-wrap zp-duo">
    <div><p class="zp-over">Какво има в тубата</p><h2>Пчелна отрова, куркума, зелен чай и витамин D3</h2>
      <p>Гелът се разнася лесно. При нанасяне може да усетиш леко охлаждане, последвано от топлина. Усещането е индивидуално.</p>
      <p class="zp-note"><b>Преди употреба</b> прочети етикета. Не използвай при алергия към пчелна отрова или друга съставка.</p></div>
    <div class="zp-ingredients">${d.legend.map(([src,n])=>`<figure><img src="${src}" loading="lazy" alt="" width="140" height="140"><figcaption>${esc(n)}</figcaption></figure>`).join('')}</div>
  </div></section>
  <section class="bv-wrap zp-use">
    <h2>Как да нанесеш гела</h2>
    <ol>${steps.map((s,i)=>`<li><img src="${d.how.steps[i][2].poster}" alt="" loading="lazy"><b>${i+1}.</b> ${s}</li>`).join('')}</ol>
  </section>
  <section class="zp-end" id="bv-offers-2"><div class="bv-wrap">
    <p class="zp-over">Твоят избор</p>
    <h2 data-zn-end-pack></h2><p data-zn-end-price></p>
    <button class="zp-buy" type="button" data-sp-buy>Поръчай сега</button>
    <a class="zp-link" href="#bv-offers">Смени комплекта ↑</a>
  </div></section>
  <section class="zp-faq bv-wrap" id="bv-faq"><h2>Преди да поръчаш</h2>
    <details><summary>За колко време стига една туба?</summary><p>Всяка туба е 20 г. Броят на нанасянията зависи от количеството гел и от това колко зони масажираш.</p></details>
    <details><summary>Как да сменя броя гелове?</summary><p>Отвори <a href="#bv-offers">пакетите</a> и избери нужния брой. Под тях ще видиш сумата с избраните добавки и доставката.</p></details>
    <details><summary>Колко струва доставката?</summary><p>Доставката до офис е ${fmt(SHIP_FROM)} и е безплатна при поръчка от ${fmt(FREE_FROM)} нагоре. До адрес е ${fmt(ADDR_PRICE)}. Плащаш на куриера при получаване.</p></details>
    <details><summary>Как работи гаранцията?</summary><p>Можеш да върнеш и отворена туба в рамките на ${CONFIG.guaranteeDays} дни. Виж <a href="/dostavka">условията за връщане</a> или се обади на <a href="tel:${CONFIG.phoneHref}">${CONFIG.phone}</a>.</p></details>
  </section>`;
}
function renderGel(p) {
  const root=$('#product'), d=LANDING.gel;
  root.classList.add('bvp','zp');
  root.innerHTML=GRAD+pdpTop(p,d,{packs:PACKS.gel})+gelAfter(d);
  bindTop(root,p);
  const rail=$('.zp-shots',root);
  $$('[data-review]',root).forEach(b=>b.addEventListener('click',()=>{
    const dir=+b.dataset.review, last=rail.scrollWidth-rail.clientWidth;
    const pos=dir>0 && rail.scrollLeft>=last-2 ? 0 : dir<0 && rail.scrollLeft<2 ? last : rail.scrollLeft+dir*(rail.firstElementChild.offsetWidth+16);
    rail.scrollTo({left:pos,behavior:'smooth'});
  }));
}

function bindTop(root, p) {
  const top = $('#sp-top', root);
  if (!top) return;
  const data = JSON.parse($('.sp-opts-data', root).textContent);
  const opts = data.opts;
  let sel = data.sel, qty = 1;
  // галерията
  const slides = $$('.sp-slide', top), thumbs = $$('.sp-gallery__thumbs button', top);
  let cur = 0;
  const go = i => {
    cur = (i + slides.length) % slides.length;
    slides.forEach((s, k) => {
      s.classList.toggle('on', k === cur);
      const v = $('video', s);
      if (!v) return;
      if (k === cur) { $$('source[data-src]', v).forEach(x => { x.src = x.dataset.src; x.removeAttribute('data-src'); v.load(); }); const pr = v.play(); if (pr && pr.catch) pr.catch(() => {}); } else v.pause();
    });
    thumbs.forEach((t, k) => t.classList.toggle('on', k === cur));
    $$('.bv-gal__dots span', top).forEach((t, k) => t.classList.toggle('on', k === cur));
  };
  thumbs.forEach(t => t.addEventListener('click', () => go(+t.dataset.go)));
  const prev = $('.sp-prev', top), next = $('.sp-next', top);
  if (prev) prev.addEventListener('click', () => go(cur - 1));
  if (next) next.addEventListener('click', () => go(cur + 1));
  let x0 = null;
  const main = $('.sp-gallery__main', top);
  main.addEventListener('touchstart', e => { x0 = e.touches[0].clientX; }, { passive: true });
  main.addEventListener('touchend', e => { if (x0 === null) return; const dx = e.changedTouches[0].clientX - x0; if (Math.abs(dx) > 40) go(cur + (dx < 0 ? 1 : -1)); x0 = null; });
  // изборът
  const combo = $('.sp-combo', top);
  const o = () => opts.find(x => x.key === sel);
  let addons = null;
  const ctaWrap = $('.sp-ctas', top);
  if (!$('[data-bv-total]', top) && ctaWrap) {
    ctaWrap.insertAdjacentHTML('beforebegin','<div class="bv-total zn-total" data-bv-total><p class="bv-total__row"><span>Общо до офис</span><b data-bv-sum></b></p><p class="bv-total__det" data-bv-sum-det></p><p class="bv-total__hint" data-bv-sum-hint hidden></p></div>');
  }
  const totalBox = $('[data-bv-total]',top);
  const selectedExtras = () => {
    const extras = addons ? addons.stores() : [];
    const half = $('[data-ghalf].on',top), unlocked = $('[data-gift-yes]',top);
    if (half && unlocked && !unlocked.hidden) extras.push(HALF[half.dataset.ghalf]);
    return extras;
  };
  const proposal = (x, extras) => quoteCart(addons && addons.basket ? addons.basket() : [], {
    store:x.store || p.store, qty:x.kind === 'qty' ? qty : 1, price:x.price * (x.kind === 'qty' ? qty : 1), bf:x.bf
  },extras);
  const drawTotal = () => {
    if (!totalBox) return;
    const x = o(), extras = selectedExtras(), q = proposal(x,extras);
    const toAddress = local.get('zn_ship',null) === 'address';
    const dest = toAddress ? 'адрес' : 'офис';
    const amount = toAddress ? q.address : q.office;
    const label = x.kind === 'qty' ? (p.wellness && qty===1 ? '1 кутия' : qty+' бр.') : x.kind === 'combo' ? x.boxes+' кутии' : x.label.split(' (')[0];
    $('[data-bv-sum]',top).textContent = fmt(amount);
    $('.bv-total__row span',top).textContent = 'Общо до '+dest;
    $('[data-bv-sum-det]',top).textContent = (q.prior ? 'С количката · ' : '') + 'Продукти '+fmt(q.sub)+' · '+(toAddress ? 'доставка '+fmt(ADDR_PRICE) : q.ship ? 'доставка '+fmt(q.ship) : 'безплатна доставка') + (q.saved ? ' · спестяваш '+fmt(q.saved)+' с −50%' : '') + (toAddress ? ' · до офис '+fmt(q.office) : ' · до адрес '+fmt(q.address));
    const hint = $('[data-bv-sum-hint]', top);
    hint.hidden = true;
    const larger = opts.find(z => (x.key === 'bf5' && z.key === 'bf7') || (x.kind === 'combo' && x.boxes === 4 && z.boxes === 5));
    if (larger) {
      const next = proposal(larger,extras);
      const delta = money((toAddress ? next.address : next.office)-amount);
      if (delta>0) {
        hint.hidden=false;
        hint.textContent = (x.kind === 'combo' ? 'Пета кутия' : 'Още 2 гела')+' за '+fmt(delta)+' повече с доставка до '+dest+'.';
      }
    }
    const bar = $('.sp-sticky:not(.sm-sticky)',root);
    if (bar) {
      $('[data-sp-sticky-price]',bar).textContent = fmt(amount);
      $('[data-sp-sticky-lbl]',bar).textContent = label+' · до '+dest;
    }
    $$('[data-addon-rm]',top).forEach(btn=>{
      const id=+btn.dataset.addonRm, product=regProduct(id);
      const el=$('.sp-addon-list__p',btn.parentElement);
      if(!product || !el) return;
      const discounted=money(q.sub-proposal(x,extras.filter(n=>n!==id)).sub);
      if(discounted===halfPriceOf(product) && q.saved>0) el.innerHTML='<s>'+fmt(product.price)+'</s> <b>'+fmt(discounted)+'</b>';
      else el.textContent=fmt(product.price);
    });
    $$('[data-addon] option',top).forEach(opt=>{
      const id=+opt.value, product=regProduct(id);
      if(!product || !HALF_REG[id] || opt.disabled) return;
      const delta=money(proposal(x,extras.concat(id)).sub-q.sub);
      opt.textContent=product.shortName+' – '+(delta===halfPriceOf(product) ? fmt(delta)+' (−50%)' : fmt(product.price));
    });
    const main = $('[data-zn-hero-qty]',top);
    if(main) {
      main.textContent=label+' по 20 г'+(hasGift(x.store) ? ' + '+12*giftPacksFor(x.store)+' пластира подарък' : '');
      const pack=delivered(x.price), url=gelPhoto(x);
      $$('[data-zn-pack-img],[data-zn-side-img]',top).forEach(img=>{
        if(img.getAttribute('src')!==url){img.src=url;img.alt=main.textContent;go(0);}
      });
      $('[data-sp-per]',top).textContent=fmt(x.per)+' за гел';
      $('[data-zn-hero-ship]',top).textContent=(pack.ship ? fmt(pack.office)+' общо до офис' : 'Безплатно до офис')+' · '+fmt(pack.address)+' до адрес';
      $('.zp-direct',top).textContent=q.prior || extras.length ? 'Поръчай всичко за '+fmt(amount)+' до '+dest : 'Поръчай '+label;
      $('[data-zn-end-pack]',root).textContent=main.textContent;
      $('[data-zn-end-price]',root).textContent=(q.prior || extras.length ? 'С всички избрани продукти · ' : '')+fmt(amount)+' общо до '+dest;
    
    }
  };
  const draw = () => {
    const x = o();
    const price = x.kind === 'qty' ? x.price * qty : x.price;
    $('[data-sp-price]', top).textContent = fmt(price);
    $('[data-sp-was]', top).textContent = x.was ? fmt(x.was) : '';
    const pv = $('[data-sp-prev]', top); if (pv) { pv.textContent = x.prev ? fmt(x.prev) : ''; pv.hidden = !x.prev; }
    $('[data-sp-off]', top).textContent = x.off ? `−${x.off}%` : '';
    $('[data-sp-off]', top).hidden = !x.off;
    // за какво е цената: „Цена за 3 кутии · 8,30 € за брой“ (от картата в списъка се идва с „от 9,90 €“ за 1 брой)
    const what = x.kind === 'qty' ? (qty > 1 ? `${qty} броя` : '') : (x.multi ? x.label : '');
    $('[data-sp-per]', top).textContent = [what ? `Цена за ${what}` : '', x.per ? `${fmt(x.per)} за ${x.kind === 'combo' ? (x.gift ? 'кутия с подаръка' : 'кутия') : 'брой'}` : ''].filter(Boolean).map(t => t + ' · ').join('');
    $$('.sp-opt', top).forEach(l => l.classList.toggle('on', $('input', l).value === sel));
    const qr = $('.sp-qtyrow', top); if (qr) qr.hidden = x.kind !== 'qty' || !!combo; // уелнес: повече кутии = комплектите
    const earned = p.wellness ? !!x.gift : x.kind === 'qty' ? bfOn() && qty >= GIFT_FROM : hasGift(x.store), gy = $('[data-gift-yes]', top), gn = $('[data-gift-no]', top);
    if (gy) gy.hidden = !earned;
    if (gn) gn.hidden = earned;
    if (!earned) $$('[data-ghalf]', top).forEach(b => { b.classList.remove('on'); b.setAttribute('aria-pressed', 'false'); });
    if (gy && earned && p.wellness) { // уелнес: 2 + 1 → 1 кутия подарък, 3 + 2 → 2 кутии
      const gw = $('[data-gift-what]', gy), gv = $('[data-gift-was]', gy);
      if (gw) gw.textContent = `+ ${giftBoxes(x.gift)} подарък${x.free ? ' + безплатна доставка' : ''}`;
      if (gv) gv.textContent = fmt(p.price * x.gift);
    }
    if (gy && earned && !p.wellness) { // 5 и 7 гела → 2 пакета пластири (24 бр.), иначе 1 пакет
      const gp = x.store ? giftPacksFor(x.store) : 1, gw = $('[data-gift-what]', gy), gv = $('[data-gift-was]', gy);
      if (gw) gw.textContent = `+ ${giftLabel(gp)} подарък`;
      if (gv) gv.innerHTML = giftWas(gp);
    }
    if (combo) {
      combo.hidden = x.kind !== 'combo';
      // кутия 1 е тази от страницата; останалите са падащи менюта, последната е подаръкът (ако има)
      if (x.kind === 'combo') $$('.sp-slot[data-slot]', combo).forEach(li => {
        const i = +li.dataset.slot, gift = !!x.gift && i >= x.boxes - 1 - x.gift && i <= x.boxes - 2;
        li.hidden = i > x.boxes - 2;
        li.classList.toggle('is-gift', gift);
        $('[data-slot-lbl]', li).textContent = gift ? `🎁 Кутия ${i + 2} – подарък` : `Кутия ${i + 2}`;
      });
    }
    $('[data-sp-sticky-lbl]', root).textContent = x.kind === 'qty' ? `${qty} ${p.wellness ? (qty === 1 ? 'кутия' : 'кутии') : 'бр.'}` : x.label;
    $('[data-sp-sticky-price]', root).textContent = fmt(price);
    drawTotal();
  };
  $$('.sp-opt input', top).forEach(r => r.addEventListener('change', () => { sel = r.value; draw(); mark('package_' + sel); }));
  $$('[data-q]', top).forEach(b => b.addEventListener('click', () => { qty = Math.max(1, Math.min(20, qty + +b.dataset.q)); $('[data-qty]', top).textContent = qty; draw(); }));
  if (combo) $$('[data-slot-sel]', combo).forEach(s => s.addEventListener('change', () => {
    const li = s.closest('.sp-slot'), x = P(s.value);
    if (x) $('[data-slot-img]', li).src = productLook(x).img;
  }));
  const slotIds = n => $$('.sp-slot[data-slot]', combo).slice(0, n).map(li => $('[data-slot-sel]', li).value);
  // подаръкът „още един продукт с −50%“: избира се един (или нито един) от трите
  $$('[data-ghalf]', top).forEach(b => b.addEventListener('click', () => {
    const on = !b.classList.contains('on');
    $$('[data-ghalf]', top).forEach(x => { x.classList.remove('on'); x.setAttribute('aria-pressed', 'false'); });
    if (on) { b.classList.add('on'); b.setAttribute('aria-pressed', 'true'); }
    drawTotal();
  }));
  addons = bindAddons(top, drawTotal);
  const act = (goNow, btn) => {
    const x = o();
    const extra = selectedExtras();
    const run = x.kind === 'pack' ? addFlow({ store: x.store, qty: 1, go: goNow, btn, value: x.price, contentId: x.key, bf: x.bf, extra })
      : x.kind === 'qty' ? addFlow({ store: p.store, qty, go: goNow, btn, value: p.price * qty, contentId: p.id, extra })
      : addCombo(x.store, [p.id].concat(slotIds(x.boxes - 1)), { go: goNow, btn, extra });
    return Promise.resolve(run).then(addons.done, addons.done);
  };
  $$('[data-sp-add]', root).forEach(b => b.addEventListener('click', () => act(false, b)));
  $$('[data-sp-buy]', root).forEach(b => b.addEventListener('click', () => act(true, b)));
  draw();
  // лепкавата лента: на компютър – щом бутоните излязат нагоре от екрана; на телефон – винаги,
  // когато бутоните не се виждат (и в самото начало: там те са чак на третия екран)
  const sticky = $('.sp-sticky', root), ctas = $('.sp-ctas', top);
  const phone = !!(window.matchMedia && matchMedia('(max-width:719px)').matches);
  if (sticky && 'IntersectionObserver' in window) new IntersectionObserver(es => {
    const out = !es[0].isIntersecting && (phone || es[0].boundingClientRect.top < 0);
    sticky.classList.toggle('on', out); sticky.setAttribute('aria-hidden', out ? 'false' : 'true');
  }).observe(ctas);
}

/* =========================================================================
   Началната страница: витрина в стил Shopify с цветовете и сцените на продуктите.
   ========================================================================= */
function renderHomeBv() {
  const root = $('#home');
  if (!root) return;
  const days = CONFIG.guaranteeDays;
  const gel = P('gel');
  const look = id => productLook(P(id));
  // Началото ориентира по зона и вид на продукта.
  // Трябва да е съвсем просто: купувачите са възрастни хора, а част от рекламите водят право тук.
  const ORDERS_SENT = '3 500+'; // изпратени поръчки – числото е от Митко (20.11.2026)
  const CHEV = '<svg class="hb-cat__go" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg>';
  const PHONE_ICO = '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z"/></svg>';
  const hero = `
  <section class="hb">
    <div class="bv-wrap hb__grid">
      <div class="hb__copy">
        <span class="hb__eyebrow"><i>Здравец Натура · </i>произведено за България</span>
        <h1>Къде търсиш <em>грижа?</em></h1>
        <p class="hb__lead">Гел за масаж, спрей за лесно нанасяне или пластир, който носиш под дрехите? Избери зона и сравни продуктите.</p>
        <a class="hb-btn" href="${L.products}">Виж всички ${PRODUCTS.length} продукта <span class="bv-arr">→</span></a>
      </div>
      <div class="hb__pick">
        <p class="hb__lbl">Избери зона <span>Натисни снимката</span></p>
        <div class="hb__cats">${ZONES.map((z, i) => `
          <a class="hb-cat" href="${L.products}?zone=${z.id}">
            <img src="${zoneImg(z)}" alt="" width="600" height="600" ${i < 3 ? 'fetchpriority="high"' : 'loading="lazy"'} decoding="async">
            <span class="hb-cat__txt"><b>${z.name}</b><small>${z.sub}</small></span>
            ${CHEV}
          </a>`).join('')}</div>
      </div>
    </div>
    <div class="bv-wrap"><div class="hb__proof">
      <div><b>${ORDERS_SENT}</b><span>изпратени поръчки</span></div>
      <div><b>${days} дни</b><span>гаранция<i> – връщаме парите</i></span></div>
      <div><b>0 €</b><span>предплащане<i> – плащаш на куриера</i></span></div>
      <a class="hb__phone" href="tel:${CONFIG.phoneHref}">${PHONE_ICO}<span class="hb__phone-txt"><small>Поръчай по телефона<i> · ${esc(CONFIG.hours)}</i></small><b>${CONFIG.phone}</b></span></a>
    </div></div>
  </section>`;

  const shop = `
  <section class="hv-shop" id="hv-shop"><div class="bv-wrap">
    <div class="bv-center"><h2>Нашите <em class="bv-accent">продукти</em></h2>
      <p class="bv-lead">Избери продукт, за да видиш как се използва и колко струва с доставката.</p></div>
    <div class="sp-tabs" role="tablist">${[['all', 'Най-поръчвани']].concat(CATEGORIES.map(c => [c.id, c.name])).map(([id, n], i) => `<button type="button" role="tab" class="${i ? '' : 'on'}" data-tab="${id}" aria-selected="${!i}">${esc(n)}</button>`).join('')}</div>
    <div class="sp-grid" id="hv-grid"></div>
    <p class="bv-center hv-more"><a class="sp-outline" href="${L.products}">Виж всички ${PRODUCTS.length} продукта →</a></p>
  </div></section>`;

  const bf = !bfOn() && giftOn() ? `
  <section class="hv-bf" id="hv-bf">
    ${WAVE('var(--night)')}
    <div class="bv-wrap">
      <div class="bv-center"><span class="bv-eyebrow">🎄 ${esc(PROMO)} · ${esc(CONFIG.promo.xmas || '')}</span>
        <h2>7 гела с пчелна отрова <em class="bv-accent" style="color:var(--tx,#FFC65C)">за ${fmt(B('bf7').price)}</em></h2>
        <p class="bv-lead">Само ${fmt(B('bf7').price / 7)} за гел · 24 пластира за стави подарък · безплатна доставка до офис. Подаръци за теб и за близките за Коледа.</p></div>
      <div class="bv-packs bv-packs--n5">${landingOffers(gel, LANDING.gel)}</div>
      <p class="bv-center hv-more"><a class="sp-outline sp-outline--light" href="${productUrl('gel')}">Към гела за стави →</a></p>
    </div>
  </section>` : bfOn() ? `
  <section class="hv-bf" id="hv-bf">
    ${WAVE('var(--night)')}
    <div class="bv-wrap">
      <div class="bv-center"><span class="bv-eyebrow">⚫ Черен петък · до 30 ноември</span>
        <h2>3 гела с пчелна отрова <em class="bv-accent" style="color:var(--tx,#FFC65C)">за ${fmt(B('bf3').price)}</em></h2>
        <p class="bv-lead">3 гела + 12 пластира подарък за ${fmt(B('bf3').price)} · 5 гела + 36 пластира подарък за ${fmt(B('bf5').price)} (${esc(shipHint().toLowerCase())}). Офертата изтича след:</p>
        <div class="countdown hv-cd" data-countdown></div></div>
      <div class="bv-packs bv-packs--n4">${landingOffers(gel, LANDING.gel)}</div>
      <p class="bv-center hv-more"><a class="sp-outline sp-outline--light" href="${L.bf}">Всички оферти за Черен петък →</a></p>
    </div>
  </section>` : '';

  const wl = PRODUCTS.filter(p => p.wellness);
  const combos = comboReady() ? `
  <section class="hv-combo"><div class="bv-wrap hv-combo__in">
    <div><span class="bv-eyebrow">Лепенки за всеки ден</span><h2>Комбинирай лепенките – <em class="bv-accent">по-изгодно</em></h2>
      <p class="bv-lead">Еднакви или различни – например за апетит с тези за енергия или за фокус.</p>
      <div class="hv-combo__prices">${PATCH_COMBOS.filter(c => c.store).map(c => `<span><b>${c.n} + ${comboGift(c)} подарък</b>${fmt(c.price)}</span>`).join('')}</div>
      <a class="bv-btn" href="${productUrl('apetit')}">Направи своя комплект →</a></div>
    <div class="hv-combo__grid">${wl.map(p => `<a href="${productUrl(p.id)}" style="--pc:${look(p.id).a}"><img src="${look(p.id).img}" alt="" loading="lazy" width="160" height="160"><span>${esc(p.shortName.replace(/^Пластири /, ''))}</span></a>`).join('')}</div>
  </div></section>` : '';

  const story = `
  <section class="bv-formula bv-honeycomb">
    ${WAVE('var(--night)')}
    <div class="bv-wrap bv-formula__grid">
      <div>
        <span class="bv-eyebrow">Нашата история</span>
        <h2>Силата на билките и пчелите, <em class="bv-accent" style="color:var(--tx,#FFC65C)">която познаваме от деца</em></h2>
        <p class="bv-lead">Чаят от лайка при настинка, компресът от билки, бурканът с мехлем на бабината етажерка. Тръгнахме от тази традиция и я съчетахме с модерната козметика – с ясна цел и кратък състав: пчелна отрова, куркума, пелин, арника, конски кестен, мед.</p>
        <div class="bv-stats"><div class="bv-stat"><b>${PRODUCTS.length}</b><span>продукта с ясна цел</span></div><div class="bv-stat"><b>${days}</b><span>дни гаранция</span></div><div class="bv-stat"><b>1–2</b><span>работни дни до вратата ти</span></div><div class="bv-stat"><b>0 €</b><span>предплащане – плащаш на куриера</span></div></div>
        <a class="bv-btn" href="#hv-shop">Разгледай продуктите <span class="bv-arr">→</span></a>
      </div>
      <figure class="bv-formula__fig bv-rv"><div class="bv-formula__media hv-story__media">${bvMedia({ video: look('beeherb').video, poster: look('beeherb').img }, 'Билкови пластири', 720, 720, 'bv-formula__video')}</div></figure>
    </div>
  </section>`;

  const steps = [['Избираш продукт', 'Натискаш „Добави в количката“ или „Купи сега“ на продукта или комплекта.'], ['Пишеш име и телефон', 'Само няколко полета. Обажда се Александра – нашият дигитален асистент, за да потвърди поръчката. Ако искаш да промениш или добавиш нещо, кажи ѝ.'], ['Плащаш на куриера', 'Пратката пристига за 1–2 работни дни. Плащаш, когато я получиш.']];
  const how = `
  <section class="bv-how" style="background:var(--honey-50)"><div class="bv-wrap">
    <div class="bv-center"><span class="bv-eyebrow">Лесно е</span><h2>3 стъпки. <em class="bv-accent">Без регистрация и без карта.</em></h2></div>
    <ol class="bv-hsteps bv-hsteps--plain">${steps.map(([h, t], i) => `<li class="bv-hstep"><span class="bv-hstep__num" style="animation-delay:${(i * .6).toFixed(1)}s">${i + 1}</span><div class="bv-hstep__body"><h3>${esc(h)}</h3><p>${esc(t)}</p></div><span class="bv-glare" aria-hidden="true"></span></li>`).join('')}</ol>
    <div class="bv-callbar" style="margin-top:34px">
      <div><small>Не обичаш да поръчваш онлайн?</small><a href="tel:${CONFIG.phoneHref}">📞 ${CONFIG.phone}</a></div>
      <div><small>${esc(CONFIG.hours)} · отговаря Стела, дигитален асистент</small><strong>Обади се – Стела ще запише поръчката вместо теб</strong></div>
    </div>
  </div></section>`;

  const shots = LANDING.gel.shots || [];
  const reviews = `
  <section id="bv-otzivi">
    ${WAVE('var(--cream)')}
    <div class="bv-wrap">
      <div class="bv-rev-head bv-center"><span class="bv-eyebrow">Какво споделят клиентите</span>
        <h2 style="margin:0">Какво казват <em class="bv-accent">хората, които ни избраха</em></h2>
        <p class="bv-small" style="margin:6px 0 0">Коментари на клиенти от нашата Facebook страница</p></div>
      <div class="bv-shots">${shots.slice(0, 6).map(([src, w, h, alt]) => `<figure class="bv-shot"><img loading="lazy" src="${src}" width="${w}" height="${h}" alt="Коментар: ${esc(alt)}"></figure>`).join('')}</div>
      <div class="bv-stories">${REVIEWS.slice(0, 4).map(r => `<article class="bv-story"><p>${esc(r.text)}</p><div class="bv-who"><span class="bv-av">${esc(r.name[0])}</span><div><strong>${esc(r.name)}</strong><span>${esc(r.city)} · ${esc(r.product)}</span></div></div></article>`).join('')}</div>
    </div>
  </section>`;

  const assure = `
  <section class="bv-why" style="padding-top:20px">
    ${hexes(null)}
    <div class="bv-wrap"><div class="bv-assure" style="margin-top:0">
      <div class="bv-card"><h3><span class="bv-ico">🔬</span>Качество и сигурност</h3><ul class="bv-qual">
        <li>Пълният състав е отпечатан върху всяка опаковка</li><li>Произведено за България</li>
        <li>Александра, нашият дигитален асистент, се обажда да потвърди поръчката – кажи ѝ, ако искаш да промениш нещо</li><li>Изпращаме до 1–2 работни дни от България</li></ul></div>
      <div class="bv-card bv-guar">${guaranteeSeal(days)}<div><h3 style="margin-bottom:6px">Пробвай без риск</h3>
        <p>Ако в рамките на ${days} дни продуктът не ти хареса, обади се и ще ти върнем парите. Без излишни въпроси.</p></div></div>
    </div></div>
  </section>`;

  const qa = [
    ['Как да направя поръчка?', `Натисни „Добави в количката“ или „Купи сега“, напиши име, телефон и офис или адрес. Можеш да поръчаш и по телефона на ${CONFIG.phone} – денонощно, без почивен ден (отговаря Стела, нашият дигитален асистент).`],
    ['Как се плаща?', 'Плащаш на куриера, когато получиш пратката (наложен платеж). Не ти трябва карта и не плащаш нищо предварително.'],
    ['Колко струва доставката и кога ще пристигне?', `${CONFIG.shipping.map(m => `${m.label} – ${fmt(m.price)}`).join(', ')}.${FREE_FROM ? ` При поръчка от ${fmt(FREE_FROM)} доставката до офис е безплатна.` : ''} Пристига за 1–2 работни дни.`],
    ['Мога ли да върна продукт?', `Да. Имаш ${days} дни гаранция за удовлетвореност и законово право да върнеш продукта в 14-дневен срок.`],
    ['Лекарства ли са продуктите?', 'Не. Това са козметични продукти за външна употреба и уелнес пластири. Те не лекуват заболявания. При здравословен проблем се консултирай с лекар.'],
    ['Подходящи ли са за чувствителна кожа?', 'Преди първата употреба направи тест на малък участък кожа. Продуктите с пчелна отрова не са подходящи при алергия към пчелни продукти.']
  ];
  const faq = `
  <section class="bv-faq"><div class="bv-wrap"><div class="bv-faq__wrap">
    <div class="bv-center"><span class="bv-eyebrow">Питай спокойно</span><h2>Често задавани <em class="bv-accent">въпроси</em></h2></div>
    ${qa.map(([q, a]) => `<details><summary>${esc(q)}</summary><div><p>${esc(a)}</p></div></details>`).join('')}
  </div></div></section>
  <section class="bv-final"><div class="bv-wrap">
    <div class="bv-final__media"><img src="${BVM(BV.hero, 'hero-scene-700.webp')}" alt="" loading="lazy" decoding="async"></div>
    <h2>Грижата започва с първата поръчка. <em class="bv-accent">Заслужаваш я.</em></h2>
    <p class="bv-lead" style="margin-left:auto;margin-right:auto">Плащаш чак когато пратката е в ръцете ти.</p>
    <div class="bv-cta-row"><a class="bv-btn bv-btn--xl bv-pulse" href="${bfOn() ? L.bf : '#hv-shop'}">${bfOn() ? 'Офертите за Черен петък' : 'Разгледай продуктите'} <span class="bv-arr">→</span></a><a class="bv-btn-ghost" href="tel:${CONFIG.phoneHref}">📞 ${CONFIG.phone}</a></div>
  </div></section>`;

  root.classList.add('bvp');
  root.innerHTML = GRAD + hero + shop + bf + combos + story + how + reviews + assure + faq;
  // витрината с разделите
  const grid = $('#hv-grid', root);
  const order = PRODUCTS.slice().sort((a, b) => (b.bestseller ? 1 : 0) - (a.bestseller ? 1 : 0));
  const show = tab => {
    grid.innerHTML = (tab === 'all' ? order.slice(0, 8) : PRODUCTS.filter(p => p.cat === tab)).map(shopCard).join('');
    bindAddButtons(grid);
  };
  $$('[data-tab]', root).forEach(b => b.addEventListener('click', () => {
    $$('[data-tab]', root).forEach(x => { x.classList.toggle('on', x === b); x.setAttribute('aria-selected', x === b); });
    show(b.dataset.tab);
  }));
  show('all');
  // офертите на гела
  $$('[data-bv-buy]', root).forEach(b => b.addEventListener('click', () => {
    const k = PACKS.gel.find(x => x.store === +b.dataset.bvBuy);
    addFlow({ store: k.store, qty: 1, go: true, btn: b, value: k.price, contentId: k.key, bf: !!(k.bundle && B(k.bundle).bf !== false) });
  }));
  bvEffects(root);
}
