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
    const regular = k.beforeDec ? decRef(k) : items + giftV + shipV;
    const off = regular > k.price + .01 ? Math.round((1 - k.price / regular) * 100) : 0;
    const hot = (decOffer(p) ? k.key === DEC_PICK[p.id] : !!k.featured) && list.length > 1;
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
    if (ghalf && unitsOf(k.store) >= GIFT_FROM) lis.push(`<li class="bv-gift"><span>🎁 <b>+ още 1 продукт по избор с до 50% отстъпка</b> – ${ghalf.map(x => esc(x.shortName.toLowerCase())).join(', ')}</span></li>`);
    else if (gift && hasGift(k.store)) lis.push(`<li class="bv-gift bv-gift--pic"><img src="${giftPacksFor(k.store) > 1 ? znM('pack-plastiri-2.webp') : giftPic}" alt="" width="56" height="56" loading="lazy"><span><b>+ ${esc(giftLabel(giftPacksFor(k.store)))}</b>${giftWas(giftPacksFor(k.store))} – подарък</span></li>`);
    if (bundle && bundle.note) lis.push(`<li>${esc(bundle.note)}</li>`);
    else if (qty === 1) lis.push(`<li>${list.length > 1 ? 'За да пробваш' : esc(p.bullets[0])}</li>`);
    if (qty > 1 || bundle) lis.push(`<li>${esc(bundle ? bundle.line : `${qty} броя`)}</li>`);
    if (!k.beforeDec && (giftV || shipV)) lis.push(`<li class="bv-calc">Поотделно: ${qty > 1 ? `${qty} × ${fmt(unit)}` : fmt(items)}${giftV ? ` + пластири ${giftPacksFor(k.store) > 1 ? `${giftPacksFor(k.store)} × ${fmt(GIFT_VALUE)}` : fmt(giftV)}` : ''}${shipV ? ` + доставка ${fmt(shipV)}` : ''} = ${fmt(regular)}${shipV ? ' (с доставката)' : ''}</li>`);
    if (decHistory(k)) lis.push(`<li class="bv-calc">${esc(decHistory(k))}</li>`);
    if (off) lis.push(`<li class="bv-save">Спестяваш ${fmt(regular - k.price)}</li>`);
    else lis.push(`<li>${CONFIG.guaranteeDays} дни гаранция</li>`);
    if (freeShipFor(k.price)) lis.push(`<li class="bv-save">${esc(shipHint())}</li>`);
    const per = qty > 1 ? `само ${fmt(k.price / qty)} за брой` : 'Плащаш при получаване';
    return `<article class="bv-pack${hot ? ' bv-pack--hot' : ''}${isBest ? ' bv-pack--best' : ''}">
      ${hot ? `<span class="bv-ribbon">⭐ ${esc(decOffer(p) ? 'Коледна оферта' : k.ribbon || 'Най-избиран')}</span>` : isBest ? `<span class="bv-ribbon bv-ribbon--gold">💰 Най-ниска цена ${p.id === 'gel' ? 'за гел' : 'за брой'}</span>` : ''}
      ${off ? `<span class="bv-off">−${off}%</span>` : ''}
      <div class="bv-pack__media">${one ? `<img class="bv-pack__one" src="${one}" alt="${esc(k.label)}" width="900" height="900" loading="lazy" decoding="async">` : duo ? `<div class="bv-pack__duo${duo.plus ? ' bv-pack__duo--plus' : ''}">${duo.imgs.map((src, i) => `${i && duo.plus ? '<span>+</span>' : ''}<img src="${src}" alt="" loading="lazy" decoding="async">`).join('')}</div>` : bvMedia(m, k.label, 640, 512)}${SPARKS}</div>
      <div class="bv-pack__body">
        <h3>${esc(k.label)}</h3>
        <p class="bv-pack__sub">${esc(String(k.sub || p.size).replace(/ · най-(избиран|изгодно)$/, ''))}</p>
        <ul>${lis.join('')}</ul>
        ${bfOn() && (k.prev || k.bfTag) ? `<div class="bv-prev">${BF_BLINK}${k.prev ? xPrice(k.prev) : ''}</div>` : ''}
        <div class="bv-price"><b${off ? ` data-from="${regular.toFixed(2)}"` : ''}>${fmt(k.price)}</b>${off ? `<s>${fmt(decWas(k) || regular)}</s>` : ''}</div>
        <p class="bv-unit">${per}</p>
        <button class="bv-btn${hot ? ' bv-pulse' : ''}" type="button" ${ghalf && unitsOf(k.store) >= GIFT_FROM ? `data-bv-pick="${esc(k.key)}"` : `data-bv-buy="${k.store}" data-bv-key="${esc(k.key)}"`}>Избирам този пакет</button>
        <p class="bv-pack__note"><span>💶 Плащаш при получаване</span><span>🚚 Пристига: <b class="bv-eta-short">до 2 работни дни</b></span></p>
      </div></article>`;
  }).join('');
}
function packQty(p, k) {
  if (k.n) return k.n; // „1 + 1 плик“ = 2 плика
  const b = k.bundle ? B(k.bundle) : null;
  if (b) return b.items.filter(([id]) => id === p.id).reduce((s, [, n]) => s + n, 0) || 1;
  const m = /^(\d+)/.exec(k.label);
  return m ? +m[1] : 1;
}

/* ---------- „Защо да избереш“: голяма снимка + карти с линейни иконки (бенто) ---------- */
function bento(p, bens, img) {
  // img: своя снимка за голямата карта (bens.img в LANDING); иначе кадърът „в употреба“
  const life = img || (typeof LIFE === 'object' && LIFE[p.id] && LIFE[p.id][0] ? znM(LIFE[p.id][0]) : productLook(p).big);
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
    // оферта със зачеркната цена и етикет (was + tag): показва се като офертите от Черния петък – етикет, цена с червен кръст, нова цена
    return { kind: 'pack', multi: c.qty > 1, key: k.key, label: k.label, sub: '', price: k.price, was: k.was ? 0 : (c.off ? c.regular : 0), off: k.was ? 0 : c.off, per: c.qty > 1 ? k.price / c.qty : 0, unit: /плик/.test(k.label) ? 'плик' : '', hot: !!k.featured, ribbon: k.ribbon || '', store: k.store, flag: freeShipFor(k.price) ? 'Безплатно до офис' : '', prev: k.was || 0, offTag: k.tag || '', plus: k.plus || 0, bft: false, bf: false, units: unitsOf(k.store), qty: c.qty };
  }) : [{ kind: 'qty', key: 'one', label: '1 кутия', sub: '30 пластира · за 1 месец', price: p.price, boxes: 1 }].concat(comboReady() ? wellCombos(p) : []);
  const sel = packs ? (opts.find(o => o.hot) || opts[0]).key : opts[0].key;
  // оферти със зачеркната цена по време на коледната оферта: същата червена лента „Коледна оферта“ над тях
  const saleXmas = xmasOn() && opts.some(o => o.prev);
  const maxSlots = Math.max(0, ...opts.filter(o => o.kind === 'combo').map(o => o.boxes - 1));
  const slotName = x => SLOT_NAME[x.id] || x.shortName;
  const slotOpts = PRODUCTS.filter(x => x.wellness).map(x => `<option value="${x.id}"${x.id === p.id ? ' selected' : ''}>${esc(slotName(x))}</option>`).join('');
  const best = (s.bestKey && opts.find(o => o.key === s.bestKey)) || opts.reduce((m, o) => (o.off || 0) > (m.off || 0) ? o : m, opts[0]);
  const notice = s.notice === 'HALF' ? (halfOn() ? ['🛒', `От ${fmt(HALF_FROM)} –${FREE_FROM && Math.abs(FREE_FROM - HALF_FROM) < 0.01 ? ' безплатна доставка до офис и' : ''} избрани допълнителни продукти с −50%.`, 'Добавяш го направо от количката – и гела, и кремовете.'] : null) : s.notice;
  const card = o => {
    const days = (o.boxes || 1) * 30;
    const title = o.kind === 'pack' ? (o.plus ? `Купи ${(o.qty || 1) - o.plus} + ${o.plus} подарък` : `Купи ${o.label}`) : o.kind === 'qty' ? 'Купи 1 кутия' : o.gift ? `Купи ${o.n} Вземи ${o.gift} Безплатно` : `Купи ${o.n} кутии`;
    const cnt = o.kind === 'pack' ? o.qty || 1 : o.boxes || 1;
    const pics = Math.min(cnt, o.plus ? 5 : 4), giftPics = o.gift || o.plus || 0;
    return `
      <label class="sp-opt sm-card${o.key === sel ? ' on' : ''}${o.hot ? ' is-hot' : ''}${o.gift ? ' is-giftset' : ''}">
        <input type="radio" name="sp-opt" value="${o.key}"${o.key === sel ? ' checked' : ''}>
        ${xmas && o.gift ? `<span class="sm-card__bow" aria-hidden="true">${XMAS_BOW}</span>` : ''}
        ${o.hot || (o.kind === 'pack' && o.ribbon) ? `<span class="sm-card__flag">${o.kind === 'pack' && o.ribbon ? esc(o.ribbon) : o.gift ? '🎁 Подарък' : 'Най-изгодно'}</span>` : ''}
        <span class="sm-card__img sm-card__img--${pics}">${Array.from({ length: pics }, (_, i) => `<img src="${img}" alt="" loading="lazy" decoding="async"${giftPics && i >= pics - giftPics ? ' class="is-gift"' : ''}>`).join('')}</span>
        <b class="sm-card__t">${esc(title)}</b>
        <span class="sm-card__days">${o.kind === 'pack' ? (perBox ? `${perBox * cnt} пластира` : esc(o.label)) : `За ${days} дни`}</span>
        ${o.prev ? `<span class="bf-blink sm-card__tag">${esc(saleLabel())} −${Math.round(100 - o.price / o.prev * 100)}%</span>
        <span class="sm-card__x">${xPrice(o.prev)}</span>
        <b class="sm-card__price">${fmt(o.price)}</b>` : `<span class="sm-card__save">${o.off ? `Спестяваш ${fmt(o.was - o.price)}` : 'За да пробваш'}</span>
        ${o.free ? '<span class="sm-card__ship">🚚 Безплатно до офис</span>' : ''}
        <b class="sm-card__price">${fmt(o.price)}</b>
        ${o.off ? `<s class="sm-card__was">${fmt(o.was)}</s>` : '<span class="sm-card__was">&nbsp;</span>'}`}
      </label>`;
  };
  const pr = s.promise;
  const hook = pr ? `<div class="bv-wrap bv-hook">
      ${pr.kicker ? `<p class="bv-hook__kick">${esc(pr.kicker)}</p>` : ''}
      <p class="bv-hook__big">${pr.big.map(l => `<span>${esc(l)}</span>`).join(' ')}</p>
      ${pr.sub ? `<p class="bv-hook__sub">${smB(pr.sub)}</p>` : ''}
    </div>` : '';
  return `
  <section class="sp-top sm-top${pr ? ' sm-top--hook' : ''}" id="sp-top">${hook}<div class="bv-wrap sp-top__grid">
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
      <div class="sp-price sm-price"><span class="xprice" data-sp-prev hidden></span><b data-sp-price></b><s data-sp-was></s><span class="sp-off sm-off" data-sp-off></span></div>
      <p class="sp-price__note"><span data-sp-per></span>С ДДС · плащаш при получаване</p>
      ${s.hook ? `<p class="sm-hook">${esc(s.hook)}</p>` : ''}
      <ul class="sm-checks">${s.checks.map(t => `<li><span aria-hidden="true">✓</span>${esc(t)}</li>`).join('')}</ul>
      <p class="sm-plus"><span aria-hidden="true">✋</span>${esc(s.plus)}</p>
      ${xmas || saleXmas ? `<div class="sm-xmas" id="zn-oferti">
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
      ${s.buyNote ? `<p class="sm-buynote">${esc(s.buyNote)}</p>` : ''}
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
    ['📞', 'Поръчка и по телефона', `Обади се на ${CONFIG.phone}.`],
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
  if(p.id==='spray') return renderSpray(p);
  if(p.id==='ghk' && mountGhkWinter(p)) return;
  if (p.id !== 'ghk' && typeof SMILE === 'object' && SMILE[p.id]) return renderSmile(p, SMILE[p.id]);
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
      ${!bens.some(b => b[3]) ? bento(p, bens, bensD && bensD.img) : `<div class="bv-bens">${bens.map(([ic, h, t, m, flip]) => `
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
        <div><strong>🚚 Доставка 1–2 дни · Плащане при получаване</strong></div>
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
        <span class="bv-eyebrow">${bfOn() ? 'Черен петък' : decOffer(p) ? 'Коледна оферта до 31.12.2026 г.' : giftOn() && p.packs === 'gel' ? esc(PROMO) : 'Специални цени'}</span>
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
      <div class="bv-rev-head bv-center"><span class="bv-eyebrow">Какво споделят нашите клиенти</span>${p.id === 'gel' ? '<span class="bv-stars" aria-hidden="true">★★★★★</span>' : ''}
        <h2 style="margin:0">Какво казват <em class="bv-accent">хората, които го ползват</em></h2>
        ${shots.length ? '<p class="bv-small" style="margin:6px 0 0">Коментари на клиенти от нашата Facebook страница</p>' : ''}</div>
      ${shots.length ? `<div class="bv-shots">${shots.map(([src, w, h, alt]) => `<figure class="bv-shot"><img loading="lazy" src="${src}" width="${w}" height="${h}" alt="Коментар: ${esc(alt)}"></figure>`).join('')}</div>` : ''}
      ${reviews.length ? `<div class="bv-stories">${reviews.slice(0, 4).map(r => `<article class="bv-story">${p.id === 'gel' ? '<span class="bv-stars" aria-hidden="true" style="font-size:18px;margin-bottom:10px">★★★★★</span>' : ''}<p>${esc(r.text)}</p><div class="bv-who"><span class="bv-av">${esc(r.name[0])}</span><div><strong>${esc(r.name)}</strong><span>${esc(r.city)}</span></div></div></article>`).join('')}</div>` : ''}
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
      ['Мога ли да поръчам по телефона?', `Да – обади се на ${CONFIG.phone}. Отговаря ${CONFIG.phoneBot}: при нея можеш да поръчаш или да провериш поръчка.`]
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
    <h2>${d.final ? `${esc(d.final.h2[0])}<em class="bv-accent">${esc(d.final.h2[1])}</em>` : `${p.wellness ? 'Малка стъпка всеки ден. ' : 'Грижата започва с първата поръчка. '}<em class="bv-accent">Заслужаваш я.</em>`}</h2>
    <p class="bv-lead" style="margin-left:auto;margin-right:auto">${esc(d.final && d.final.lead ? d.final.lead : 'Поръчай сега – плащаш чак когато пратката е в ръцете ти.')}</p>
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
  // гелът: горната част е като чуждите страници на BeeVenom (без отделния заглавен блок над нея)
  const pdp = p.id !== 'ghk' && (p.id === 'gel' || !!d.pdp); // pdp: true в LANDING – и други продукти (спреят) са с горната част на гела
  const top = pdp ? pdpTop(p, d, ctxTop) : productTop(p, d, ctxTop);
  const cmpHtml = typeof PATCH_COMPARE === 'object' && PATCH_COMPARE.some(x => x.id === p.id) ? `<div class="bv-wrap">${patchCompareHtml(p.id)}</div>` : '';
  root.innerHTML = GRAD + top + (pdp ? '' : trustHtml) + sitsHtml + eta + formula + why + cmpHtml + offers(offersId, packs ? `Избери своя комплект <em class="bv-accent">на изгодна цена</em>` : wellN ? `Колко месеца <em class="bv-accent">искаш да опиташ?</em>` : `${esc(p.shortName)} <em class="bv-accent">с доставка до 2 дни</em>`)
    + ingsHtml + (d.ingBanner ? `<section class="bv-situ"><div class="bv-wrap"><figure class="bv-banner"><img src="${d.ingBanner}" alt="Активните съставки" loading="lazy" decoding="async"></figure></div></section>` : '') + usesHtml + layersHtml + vs + howHtml + tlHtml + revHtml
    + (packs ? offers('bv-offers-2', `Вземи своя комплект <em class="bv-accent">още днес</em>`) : '')
    + faq + final;
  bindTop(root,p);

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
  if (p.id === 'gel') bvMotion(root);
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

/* ---------- Движението от чуждите страници на BeeVenom (vcelijed.eu): 3D пчелни пити (WebGL2, без
   външни библиотеки), летящи пчели, заглавия дума по дума, магнитни бутони, светлина в тъмния блок
   и стена с отзивите. Само на страницата на гела (renderLanding). ---------- */
function bvMotion(root) {
  if (!root || !('IntersectionObserver' in window)) return;
  const mm = q => !!(window.matchMedia && matchMedia(q).matches);
  const reduce = mm('(prefers-reduced-motion: reduce)'), fine = mm('(hover: hover) and (pointer: fine)'), mob = mm('(max-width: 719px)');

  // един общ кадър за всички анимации; работят само видимите блокове
  const tasks = [];
  let running = false, last = 0;
  const loop = now => {
    if (!tasks.length) { running = false; return; }
    const dt = Math.min(.05, Math.max(0, (now - last) / 1000)); last = now;
    for (let i = 0; i < tasks.length; i++) tasks[i](dt, now / 1000);
    requestAnimationFrame(loop);
  };
  const on = f => { if (tasks.indexOf(f) < 0) tasks.push(f); if (!running) { running = true; last = performance.now(); requestAnimationFrame(loop); } };
  const off = f => { const i = tasks.indexOf(f); if (i >= 0) tasks.splice(i, 1); };
  const whenVisible = (el, f, margin) => new IntersectionObserver(es => { if (es[es.length - 1].isIntersecting) on(f); else off(f); }, { rootMargin: margin || '120px 0px' }).observe(el);

  /* ===== 3D пчелни пити ===== */
  const CELL_VS = `#version 300 es
layout(location=0) in vec3 aP; layout(location=1) in vec3 aN;
layout(location=2) in vec4 aI; layout(location=3) in vec4 aR; layout(location=4) in vec2 aM;
uniform mat4 uProj, uView; uniform float uTime, uScroll;
out vec3 vN; out vec3 vP; out float vD;
mat3 rot(vec3 a, float t){ float c = cos(t), s = sin(t), k = 1. - c;
 return mat3(c + a.x*a.x*k, a.y*a.x*k + a.z*s, a.z*a.x*k - a.y*s,
 a.x*a.y*k - a.z*s, c + a.y*a.y*k, a.z*a.y*k + a.x*s,
 a.x*a.z*k + a.y*s, a.y*a.z*k - a.x*s, c + a.z*a.z*k); }
void main(){
 mat3 R = rot(aR.xyz, aM.x + uTime*aR.w);
 vec3 w = aI.xyz + R*(aP*aI.w);
 w.y += sin(uTime*.35 + aM.x*3.)*.28 - uScroll*(1. + (4. - aI.z)*.17);
 vec4 v = uView*vec4(w, 1.);
 vP = v.xyz; vD = -v.z; vN = mat3(uView)*(R*aN);
 gl_Position = uProj*v;
}`;
  const CELL_FS = `#version 300 es
precision highp float;
in vec3 vN; in vec3 vP; in float vD;
uniform vec3 uLight, uBase, uDeep, uSpec, uRim; uniform float uAlpha, uKind; uniform vec2 uFog;
out vec4 o;
void main(){
 vec3 n = normalize(vN), v = normalize(-vP), l = normalize(uLight);
 if (dot(n, v) < 0.) n = -n;
 float dif = max(dot(n, l), 0.);
 float sp = pow(max(dot(n, normalize(l + v)), 0.), 40.);
 float fr = pow(1. - max(dot(n, v), 0.), 3.);
 vec3 c; float a = uAlpha;
 if (uKind < .5) { c = mix(uDeep, uBase, .2 + .8*dif) + uSpec*sp + uRim*fr*.6; }
 else { c = mix(vec3(.62, .27, .02), vec3(1., .74, .26), .25 + .75*dif) + uSpec*sp*1.3 + uRim*fr; a *= .62 + .38*fr; }
 float f = clamp((vD - uFog.x)/(uFog.y - uFog.x), 0., 1.);
 a *= 1. - f*.82;
 o = vec4(c*a, a);
}`;
  const PT_VS = `#version 300 es
layout(location=0) in vec4 aP;
uniform mat4 uProj, uView; uniform float uTime, uScroll, uSize;
out float vA;
void main(){
 vec3 p = aP.xyz; float s = aP.w;
 p.y = mod(p.y + 7. + uTime*(.25 + fract(s*7.)*.45), 14.) - 7. - uScroll*(1.2 + (4. - p.z)*.15);
 p.x += sin(uTime*.4 + s*40.)*.35;
 vec4 v = uView*vec4(p, 1.);
 gl_Position = uProj*v;
 gl_PointSize = uSize*(.6 + fract(s*13.)*1.4)*(14./max(-v.z, 1.));
 vA = (.35 + .65*fract(s*31.))*(.55 + .45*sin(uTime*1.7 + s*60.));
}`;
  const PT_FS = `#version 300 es
precision mediump float;
in float vA; uniform vec3 uCol; uniform float uAlpha; out vec4 o;
void main(){ vec2 c = gl_PointCoord*2. - 1.; float d = dot(c, c); if (d > 1.) discard; float a = 1. - d; a = a*a*vA*uAlpha; o = vec4(uCol*a, a); }`;
  const compile = (gl, type, src) => { const sh = gl.createShader(type); gl.shaderSource(sh, src); gl.compileShader(sh); return gl.getShaderParameter(sh, gl.COMPILE_STATUS) ? sh : null; };
  const program = (gl, vs, fs) => {
    const a = compile(gl, gl.VERTEX_SHADER, vs), b = compile(gl, gl.FRAGMENT_SHADER, fs);
    if (!a || !b) return null;
    const pr = gl.createProgram(); gl.attachShader(pr, a); gl.attachShader(pr, b); gl.linkProgram(pr);
    if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) return null;
    const u = {}, n = gl.getProgramParameter(pr, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < n; i++) { const info = gl.getActiveUniform(pr, i); u[info.name] = gl.getUniformLocation(pr, info.name); }
    return { p: pr, u };
  };
  // шестоъгълна клетка – рамка с дебелина (като стена на пчелна пита)
  const hexRing = (R, r, d) => {
    const out = [], z1 = d / 2, z0 = -d / 2;
    const Pt = (rad, k, z) => { const an = Math.PI / 3 * k + Math.PI / 6; return [Math.cos(an) * rad, Math.sin(an) * rad, z]; };
    const quad = (q, nn) => [q[0], q[1], q[2], q[0], q[2], q[3]].forEach(v => out.push(v[0], v[1], v[2], nn[0], nn[1], nn[2]));
    for (let k = 0; k < 6; k++) {
      const am = Math.PI / 3 * (k + 1), nx = Math.cos(am), ny = Math.sin(am);
      quad([Pt(R, k, z0), Pt(R, k + 1, z0), Pt(R, k + 1, z1), Pt(R, k, z1)], [nx, ny, 0]);
      quad([Pt(r, k, z1), Pt(r, k + 1, z1), Pt(r, k + 1, z0), Pt(r, k, z0)], [-nx, -ny, 0]);
      quad([Pt(R, k, z1), Pt(R, k + 1, z1), Pt(r, k + 1, z1), Pt(r, k, z1)], [0, 0, 1]);
      quad([Pt(r, k, z0), Pt(r, k + 1, z0), Pt(R, k + 1, z0), Pt(R, k, z0)], [0, 0, -1]);
    }
    return new Float32Array(out);
  };
  // плътна клетка – „мед“ в рамката
  const hexSlab = (r, d) => {
    const out = [], z1 = d / 2, z0 = -d / 2;
    const Pt = (k, z) => { const an = Math.PI / 3 * k + Math.PI / 6; return [Math.cos(an) * r, Math.sin(an) * r, z]; };
    const tri = (t, nn) => t.forEach(v => out.push(v[0], v[1], v[2], nn[0], nn[1], nn[2]));
    for (let k = 0; k < 6; k++) {
      const am = Math.PI / 3 * (k + 1), nx = Math.cos(am), ny = Math.sin(am);
      tri([[0, 0, z1], Pt(k, z1), Pt(k + 1, z1)], [0, 0, 1]);
      tri([[0, 0, z0], Pt(k + 1, z0), Pt(k, z0)], [0, 0, -1]);
      tri([Pt(k, z0), Pt(k + 1, z0), Pt(k + 1, z1)], [nx, ny, 0]);
      tri([Pt(k, z0), Pt(k + 1, z1), Pt(k, z1)], [nx, ny, 0]);
    }
    return new Float32Array(out);
  };
  const rng = seed => () => { seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  const persp = (fy, asp, n, f) => { const t = 1 / Math.tan(fy / 2), nf = 1 / (n - f); return new Float32Array([t / asp, 0, 0, 0, 0, t, 0, 0, 0, 0, (f + n) * nf, -1, 0, 0, 2 * f * n * nf, 0]); };
  const lookAt = (e, c, up) => {
    let zx = e[0] - c[0], zy = e[1] - c[1], zz = e[2] - c[2], l = Math.hypot(zx, zy, zz); zx /= l; zy /= l; zz /= l;
    let xx = up[1] * zz - up[2] * zy, xy = up[2] * zx - up[0] * zz, xz = up[0] * zy - up[1] * zx; l = Math.hypot(xx, xy, xz); xx /= l; xy /= l; xz /= l;
    const yx = zy * xz - zz * xy, yy = zz * xx - zx * xz, yz = zx * xy - zy * xx;
    return new Float32Array([xx, yx, zx, 0, xy, yy, zy, 0, xz, yz, zz, 0, -(xx * e[0] + xy * e[1] + xz * e[2]), -(yx * e[0] + yy * e[1] + yz * e[2]), -(zx * e[0] + zy * e[1] + zz * e[2]), 1]);
  };
  const PAL = {
    light: { base: [.96, .71, .24], deep: [.62, .33, .03], spec: [1, .96, .84], rim: [1, .86, .56], alpha: .92, pt: [1, .86, .52], ptA: .9 },
    dark: { base: [1, .78, .3], deep: [.42, .2, .02], spec: [1, .95, .8], rim: [1, .72, .28], alpha: .9, pt: [1, .8, .42], ptA: 1 }
  };
  const honey3D = (sec, o) => {
    if (!sec || !window.WebGL2RenderingContext) return false;
    const cv = document.createElement('canvas');
    cv.className = 'bv-gl ' + o.cls; cv.setAttribute('aria-hidden', 'true');
    const gl = cv.getContext('webgl2', { alpha: true, antialias: true, premultipliedAlpha: true, depth: true, powerPreference: 'low-power' });
    if (!gl) return false;
    const P1 = program(gl, CELL_VS, CELL_FS), P2 = program(gl, PT_VS, PT_FS);
    if (!P1 || !P2) return false;
    if (o.after && o.after.parentNode === sec) o.after.insertAdjacentElement('afterend', cv); else sec.insertBefore(cv, sec.firstChild);
    sec.classList.add('bv-has3d');
    const pal = PAL[o.pal], FOV = 38 * Math.PI / 180, CAMZ = 14;
    const ringG = hexRing(1, .78, .34), slabG = hexSlab(.74, .2);
    const buf = data => { const bb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, bb); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW); return bb; };
    const gRing = buf(ringG), gSlab = buf(slabG), iRing = gl.createBuffer(), iSlab = gl.createBuffer(), bPts = gl.createBuffer();
    const cellVAO = (g, inst) => {
      const v = gl.createVertexArray(); gl.bindVertexArray(v);
      gl.bindBuffer(gl.ARRAY_BUFFER, g);
      gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 24, 0);
      gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 24, 12);
      gl.bindBuffer(gl.ARRAY_BUFFER, inst);
      [[2, 4, 0], [3, 4, 16], [4, 2, 32]].forEach(a => { gl.enableVertexAttribArray(a[0]); gl.vertexAttribPointer(a[0], a[1], gl.FLOAT, false, 40, a[2]); gl.vertexAttribDivisor(a[0], 1); });
      gl.bindVertexArray(null); return v;
    };
    const vRing = cellVAO(gRing, iRing), vSlab = cellVAO(gSlab, iSlab);
    const vPts = gl.createVertexArray(); gl.bindVertexArray(vPts);
    gl.bindBuffer(gl.ARRAY_BUFFER, bPts); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 16, 0);
    gl.bindVertexArray(null);
    let nR = 0, nS = 0, nP = 0, asp = 1, W = 0, H = 0, dpr = 1, t = o.t0 || 4, px = 0, py = 0, tx = 0, ty = 0, dead = false;
    const layout = () => {
      const R = rng(o.seed), tanH = Math.tan(FOV / 2), rings = [], cnt = mob ? o.n[1] : o.n[0];
      for (let i = 0; i < cnt; i++) {
        const z = -14 + 18 * R(), hh = tanH * (CAMZ - z), hw = hh * asp;
        const nx = o.bias ? o.bias(R()) : R() * 2.2 - 1.1, ny = R() * 2.2 - 1.1;
        const ax = R() * 2 - 1, ay = R() * 2 - 1, az = R() * 2 - 1, al = Math.hypot(ax, ay, az) || 1;
        rings.push([nx * hw, ny * hh, z, .32 + R() * .55, ax / al, ay / al, az / al, (.12 + R() * .33) * (R() < .5 ? -1 : 1), R() * 6.283, 0]);
      }
      rings.sort((a, b) => a[2] - b[2]);
      const slabs = rings.filter((r, i) => i % 3 === 1);
      nR = rings.length; nS = slabs.length;
      gl.bindBuffer(gl.ARRAY_BUFFER, iRing); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([].concat(...rings)), gl.STATIC_DRAW);
      gl.bindBuffer(gl.ARRAY_BUFFER, iSlab); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([].concat(...slabs)), gl.STATIC_DRAW);
      const pts = [], np = mob ? o.p[1] : o.p[0];
      for (let j = 0; j < np; j++) { const pz = -14 + 20 * R(), ph = tanH * (CAMZ - pz); pts.push((R() * 2.4 - 1.2) * ph * asp, R() * 14 - 7, pz, R()); }
      nP = np;
      gl.bindBuffer(gl.ARRAY_BUFFER, bPts); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(pts), gl.STATIC_DRAW);
    };
    const resize = () => {
      const w = cv.clientWidth, h = cv.clientHeight; if (!w || !h) return false;
      dpr = Math.min(mob ? 1.25 : 1.6, window.devicePixelRatio || 1);
      const bw = Math.round(w * dpr), bh = Math.round(h * dpr);
      if (bw !== cv.width || bh !== cv.height || w !== W || h !== H) { W = w; H = h; cv.width = bw; cv.height = bh; asp = w / h; layout(); }
      return true;
    };
    const draw = () => {
      if (dead || !resize()) return;
      const r = sec.getBoundingClientRect(), vh = window.innerHeight || 800;
      const scr = Math.max(-1.2, Math.min(1.2, (vh / 2 - (r.top + r.height / 2)) / vh));
      const ex = px * 2.4, ey = -py * 1.6;
      const view = lookAt([ex, ey, CAMZ], [ex * .25, ey * .25, 0], [0, 1, 0]), proj = persp(FOV, asp, .5, 60);
      let L = [.45, .7, .55]; const ll = Math.hypot(L[0], L[1], L[2]); L = [L[0] / ll, L[1] / ll, L[2] / ll];
      const lv = [view[0] * L[0] + view[4] * L[1] + view[8] * L[2], view[1] * L[0] + view[5] * L[1] + view[9] * L[2], view[2] * L[0] + view[6] * L[1] + view[10] * L[2]];
      gl.viewport(0, 0, cv.width, cv.height);
      gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      let u = P1.u; gl.useProgram(P1.p);
      gl.uniformMatrix4fv(u.uProj, false, proj); gl.uniformMatrix4fv(u.uView, false, view);
      gl.uniform1f(u.uTime, t); gl.uniform1f(u.uScroll, scr); gl.uniform3fv(u.uLight, lv);
      gl.uniform3fv(u.uBase, pal.base); gl.uniform3fv(u.uDeep, pal.deep); gl.uniform3fv(u.uSpec, pal.spec); gl.uniform3fv(u.uRim, pal.rim);
      gl.uniform1f(u.uAlpha, pal.alpha); gl.uniform2f(u.uFog, 11, 31);
      gl.depthMask(true); gl.uniform1f(u.uKind, 0); gl.bindVertexArray(vRing); gl.drawArraysInstanced(gl.TRIANGLES, 0, ringG.length / 6, nR);
      gl.depthMask(false); gl.uniform1f(u.uKind, 1); gl.bindVertexArray(vSlab); gl.drawArraysInstanced(gl.TRIANGLES, 0, slabG.length / 6, nS);
      u = P2.u; gl.useProgram(P2.p); gl.blendFunc(gl.ONE, gl.ONE);
      gl.uniformMatrix4fv(u.uProj, false, proj); gl.uniformMatrix4fv(u.uView, false, view);
      gl.uniform1f(u.uTime, t); gl.uniform1f(u.uScroll, scr); gl.uniform1f(u.uSize, 3.2 * dpr);
      gl.uniform3fv(u.uCol, pal.pt); gl.uniform1f(u.uAlpha, pal.ptA);
      gl.bindVertexArray(vPts); gl.drawArrays(gl.POINTS, 0, nP);
      gl.bindVertexArray(null);
    };
    if (fine && !reduce) {
      sec.addEventListener('pointermove', e => { const r = sec.getBoundingClientRect(); tx = (e.clientX - r.left) / r.width - .5; ty = (e.clientY - r.top) / r.height - .5; });
      sec.addEventListener('pointerleave', () => { tx = 0; ty = 0; });
    }
    const tick = dt => {
      t += dt;
      if (!fine) { tx = Math.sin(t * .17) * .16; ty = Math.cos(t * .13) * .1; }
      px += (tx - px) * Math.min(1, dt * 2.5); py += (ty - py) * Math.min(1, dt * 2.5);
      draw();
    };
    cv.addEventListener('webglcontextlost', e => { e.preventDefault(); dead = true; off(tick); if (cv.parentNode) cv.parentNode.removeChild(cv); sec.classList.remove('bv-has3d'); });
    if (reduce) { draw(); window.addEventListener('resize', draw); } else whenVisible(sec, tick);
    return true;
  };
  const toRight = r => -1.05 + 2.2 * Math.pow(r, .62);
  const heroSec = root.querySelector('.bv-pdp');
  try {
    honey3D(heroSec, { cls: 'bv-gl--hero', pal: 'light', seed: 11, n: [34, 15], p: [150, 60], bias: toRight, after: heroSec && heroSec.querySelector('.bv-dust') });
    honey3D(root.querySelector('.bv-formula'), { cls: 'bv-gl--dark', pal: 'dark', seed: 29, n: [26, 12], p: [170, 70], bias: toRight });
    honey3D(root.querySelector('.bv-final'), { cls: 'bv-gl--final', pal: 'light', seed: 47, n: [24, 10], p: [90, 40] });
  } catch (e) { if (window.console) console.warn('BeeVenom 3D:', e); }

  /* ===== пчели на заден фон ===== */
  const BEES = [BVM(BV.extra, 'bee-side.webp'), BVM(BV.extra, 'hero-bee.webp'), BVM(BV.extra, 'bee-top.webp')];
  const swarm = (sec, n, glow) => {
    if (!sec) return;
    if (mob) n = Math.max(1, Math.round(n * .6));
    const box = document.createElement('div');
    box.className = 'bv-bees' + (glow ? ' bv-bees--glow' : ''); box.setAttribute('aria-hidden', 'true');
    const gl3 = sec.querySelector(':scope > .bv-gl');
    if (gl3) gl3.insertAdjacentElement('afterend', box); else sec.insertBefore(box, sec.firstChild);
    let W = sec.clientWidth, H = sec.clientHeight, mx = -1e4, my = -1e4;
    const bees = [];
    const pick = b => {
      const side = Math.max(0, (W - 1160) / 2);
      let x;
      if (side > 90 && Math.random() < .7) x = Math.random() < .5 ? Math.random() * (side + 40) : W - Math.random() * (side + 40);
      else x = Math.random() * W;
      b.tx = x; b.ty = 30 + Math.random() * Math.max(60, H - 60);
    };
    for (let i = 0; i < n; i++) {
      const d = .3 + .7 * ((i + Math.random()) / n), size = Math.round((mob ? 22 : 28) + (mob ? 26 : 42) * d);
      const el = document.createElement('span'); el.className = 'bv-bee';
      const img = document.createElement('img'); img.src = BEES[i % BEES.length]; img.alt = ''; img.decoding = 'async';
      el.style.width = el.style.height = size + 'px';
      if (d < .55) el.style.filter = 'blur(' + ((.55 - d) * 5).toFixed(1) + 'px)';
      el.style.opacity = (.5 + .5 * d).toFixed(2);
      el.appendChild(img); box.appendChild(el);
      const bee = { el, d, s: size, x: Math.random() * W, y: Math.random() * H, vx: 0, vy: 0, a: 0, f: 1, hold: 0, ph: Math.random() * 99 };
      pick(bee); bees.push(bee);
    }
    if (fine) {
      sec.addEventListener('pointermove', e => { const r = sec.getBoundingClientRect(); mx = e.clientX - r.left; my = e.clientY - r.top; });
      sec.addEventListener('pointerleave', () => { mx = my = -1e4; });
    }
    const tick = (dt, now) => {
      W = sec.clientWidth; H = sec.clientHeight;
      for (let i = 0; i < bees.length; i++) {
        const b = bees[i], dx = b.tx - b.x, dy = b.ty - b.y, dist = Math.hypot(dx, dy) || 1;
        let ax, ay;
        if (b.hold > 0) { b.hold -= dt; ax = -b.vx * 4; ay = -b.vy * 4 + Math.sin(now * 3 + b.ph) * 30; }
        else {
          if (dist < 40) { b.hold = Math.random() < .55 ? .5 + Math.random() * 1.6 : 0; pick(b); }
          const sp = 60 + 110 * b.d;
          ax = (dx / dist * sp - b.vx) * 1.8; ay = (dy / dist * sp - b.vy) * 1.8;
        }
        ax += Math.sin(now * 2.3 + b.ph) * 55; ay += Math.cos(now * 1.9 + b.ph * 1.7) * 55;
        const ex = b.x - mx, ey = b.y - my, ed = Math.hypot(ex, ey);
        if (ed < 160 && ed > 0) { const f = (1 - ed / 160) * 1400; ax += ex / ed * f; ay += ey / ed * f; b.hold = 0; }
        b.vx += ax * dt; b.vy += ay * dt;
        const v = Math.hypot(b.vx, b.vy), vm = 140 + 160 * b.d;
        if (v > vm) { b.vx *= vm / v; b.vy *= vm / v; }
        b.x += b.vx * dt; b.y += b.vy * dt;
        if (b.x < -80 || b.x > W + 80 || b.y < -80 || b.y > H + 80) { b.x = Math.max(-60, Math.min(W + 60, b.x)); b.y = Math.max(-60, Math.min(H + 60, b.y)); pick(b); }
        if (b.vx > 14) b.f = 1; else if (b.vx < -14) b.f = -1;
        const ta = Math.max(-.55, Math.min(.55, Math.atan2(b.vy, Math.abs(b.vx) + 1) * .7));
        b.a += (ta - b.a) * Math.min(1, dt * 6);
        const buzz = Math.sin(now * 46 + b.ph) * .9;
        b.el.style.transform = 'translate3d(' + (b.x - b.s / 2).toFixed(1) + 'px,' + (b.y - b.s / 2 + buzz).toFixed(1) + 'px,0) scaleX(' + b.f + ') rotate(' + b.a.toFixed(3) + 'rad)';
      }
    };
    whenVisible(sec, tick, '0px');
  };
  if (!reduce) {
    swarm(root.querySelector('.bv-situ'), 3);
    swarm(root.querySelector('.bv-formula'), 3, true);
    swarm(root.querySelector('.bv-why'), 3);
    swarm(root.querySelector('#bv-offers'), 2);
    swarm(root.querySelector('#bv-sastav'), 2);
    swarm(root.querySelector('.bv-final'), 3);
  }

  /* ===== още движение ===== */
  // лентите се ускоряват, докато човек превърта
  const tapes = root.querySelector('.bv-tapes');
  if (tapes && !reduce && tapes.querySelector('.bv-tape__track') && tapes.querySelector('.bv-tape__track').getAnimations) {
    let ly = window.scrollY, vel = 0;
    const anims = [];
    tapes.querySelectorAll('.bv-tape__track').forEach(tr => { const an = tr.getAnimations()[0]; if (an) anims.push(an); });
    whenVisible(tapes, dt => {
      const y = window.scrollY; let d = Math.abs(y - ly); ly = y; if (d > 3000) d = 0;
      vel += (d / Math.max(dt, .008) - vel) * Math.min(1, dt * 5);
      const rate = 1 + Math.min(5, vel / 450);
      anims.forEach(an => { an.playbackRate = rate; });
    });
  }
  // заглавията се появяват дума по дума
  if (!reduce) {
    const wio = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add('bv-in'); wio.unobserve(e.target); } }), { rootMargin: '0px 0px -10% 0px' });
    root.querySelectorAll('section h2').forEach(h => {
      let k = 0;
      (function walk(node) {
        [...node.childNodes].forEach(c => {
          if (c.nodeType === 3) {
            const fr = document.createDocumentFragment();
            c.textContent.split(/([ \t\n\r]+)/).forEach(w => {
              if (!w) return;
              if (/^[ \t\n\r]+$/.test(w)) { fr.appendChild(document.createTextNode(w)); return; }
              const sp = document.createElement('span'); sp.className = 'bv-w'; sp.style.setProperty('--wi', k++); sp.textContent = w; fr.appendChild(sp);
            });
            node.replaceChild(fr, c);
          } else if (c.nodeType === 1) walk(c);
        });
      })(h);
      h.classList.add('bv-split'); wio.observe(h);
    });
  }
  if (fine && !reduce) {
    // бутоните леко „притеглят“ мишката
    root.querySelectorAll('.bv-btn').forEach(btn => {
      btn.addEventListener('pointermove', e => { const r = btn.getBoundingClientRect(); btn.style.translate = ((e.clientX - r.left - r.width / 2) * .16).toFixed(1) + 'px ' + ((e.clientY - r.top - r.height / 2) * .3).toFixed(1) + 'px'; });
      btn.addEventListener('pointerleave', () => { btn.style.translate = ''; });
    });
    // светлина след мишката в тъмния блок
    const fo = root.querySelector('.bv-formula');
    if (fo) {
      const spot = document.createElement('span'); spot.className = 'bv-spot'; spot.setAttribute('aria-hidden', 'true'); fo.appendChild(spot);
      fo.addEventListener('pointermove', e => { const r = fo.getBoundingClientRect(); fo.style.setProperty('--sx', (e.clientX - r.left) + 'px'); fo.style.setProperty('--sy', (e.clientY - r.top) + 'px'); fo.classList.add('bv-spot-on'); });
      fo.addEventListener('pointerleave', () => fo.classList.remove('bv-spot-on'));
    }
  }
  // отзивите – движеща се стена на компютър
  const shots = root.querySelector('.bv-shots');
  if (shots && !reduce && mm('(min-width: 960px)') && shots.children.length > 3) {
    const figs = [...shots.children], wall = document.createElement('div');
    wall.className = 'bv-wall';
    [0, 1].forEach(ci => {
      const col = document.createElement('div'); col.className = 'bv-wall__col' + (ci ? ' bv-wall__col--down' : '');
      const tr = document.createElement('div'); tr.className = 'bv-wall__track';
      const set = document.createElement('div'); set.className = 'bv-wall__set';
      figs.forEach((f, i) => { if (i % 2 === ci) { f.classList.remove('bv-rv'); f.classList.add('bv-in'); set.appendChild(f); } });
      const clone = set.cloneNode(true); clone.setAttribute('aria-hidden', 'true');
      tr.appendChild(set); tr.appendChild(clone); col.appendChild(tr); wall.appendChild(col);
    });
    shots.parentNode.replaceChild(wall, shots);
    // снимките в стената се зареждат малко преди нея, за да не се появяват празни карти
    const lio = new IntersectionObserver(es => { if (es[0].isIntersecting) { lio.disconnect(); wall.querySelectorAll('img').forEach(im => { im.loading = 'eager'; }); } }, { rootMargin: '900px 0px' });
    lio.observe(wall);
  }
}

/* =========================================================================
   Горната част на продукта в стил Shopify: снимки и видео вляво, вдясно
   цена, избор на пакет/брой/комплект, „Добави в количката“ и „Купи сега“.
   ========================================================================= */
function packCalc(p, k) {
  const bundle = k.bundle ? B(k.bundle) : null;
  const qty = packQty(p, k);
  // пакет със своя зачеркната цена (was): офертата я дава готова – не се смята от единичната цена
  if (k.beforeDec || k.was) {
    const regular = k.beforeDec ? decRef(k) : k.was;
    return { bundle, qty, regular: decWas(k) || regular, off: Math.round((1 - k.price / regular) * 100) };
  }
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
    const list = PRODUCTS.filter(x => x.cat === c.id && x.id !== p.id && !special.includes(x) && offered(x));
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
          <span class="sp-opt__txt"><b>${esc(o.label)}</b>${o.sub ? `<small>${esc(o.sub)}</small>` : ''}${o.flag ? `<span class="sp-opt__ship">🚚 ${esc(o.flag)}</span>` : ''}${p.wellness ? (o.gift ? `<span class="sp-opt__gift"><img src="${productLook(p).img}" alt="" width="40" height="40" loading="lazy">+ подарък: ${o.boxes}-та кутия по избор <s class="gift-was">${fmt(p.price * o.gift)}</s></span>` : '') : ghalf ? ((o.units || 1) >= GIFT_FROM ? `<span class="sp-opt__gift sp-opt__gift--half">🎁 + още 1 продукт по избор с до 50% отстъпка</span>` : '') : hasGift(o.store) ? `<span class="sp-opt__gift"><img src="${GIFT_IMG}" alt="" width="40" height="40" loading="lazy">+ подарък: ${giftLabel(o.store ? giftPacksFor(o.store) : 1)}${giftWas(o.store ? giftPacksFor(o.store) : 1)}</span>` : ''}</span>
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
        <p class="sp-ghalf__h">🎁 Подарък към ${GIFT_FROM} броя: <b>избери си още един продукт с до 50% отстъпка</b></p>
        <div class="sp-ghalf">${ghalf.map(x => `<button type="button" class="sp-ghalf__o" data-ghalf="${x.id}" aria-pressed="false"><img src="${productLook(x).img}" alt="" width="72" height="72" loading="lazy"><span class="sp-ghalf__t"><b>${esc(x.shortName)}</b><span><b class="sp-ghalf__p">${fmt(halfPriceOf(x))}</b> <s>${fmt(x.price)}</s></span></span><i aria-hidden="true">✓</i></button>`).join('')}</div>
        <p class="sp-ghalf__note">Натисни, за да го добавиш към поръчката. Не е задължително.</p>
      </div>
      <p class="sp-gift sp-gift--no" data-gift-no hidden><span>🎁 Вземи <b>${GIFT_FROM} броя</b> и си избираш още един продукт с <b>до 50% отстъпка</b>: ${ghalf.map(x => esc(x.shortName.toLowerCase())).join(', ')}</span></p>`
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
/* ---------- Горната част на гела – като чуждите страници на BeeVenom (vcelijed.eu и др.) ----------
   Снимките вляво (първата е сцената с тубата, печата и пчелата), под тях четирите съставки; вдясно заглавие,
   цена, комплектите, кремовете със специална цена с отметки, подаръкът, „Общо до офис“ и червеният бутон.
   Връзките за bindTop са същите като в productTop (#sp-top, .sp-slide, .sp-opt, data-sp-…).            */
// „3 гела (2+1)“ → „2 + 1 безплатно“ и „3 гела · 8,30 € за гел“
function pdpName(k) {
  const m = /^(\d+) гела \((\d+)\+(\d+)\)/.exec(k.label || '');
  return m ? { name: `${m[2]} + ${m[3]} безплатно`, n: +m[1] } : { name: k.label, n: 0 };
}
function pdpTop(p, d, ctx) {
  const { packs, reviewsOn } = ctx;
  const g = galleryItems(p, d);
  const still = !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
  const st = d.stage || {};
  const sealArgs = st.seal || ['50', 'УЖИЛВАНИЯ', '50 УЖИЛВАНИЯ В 20 Г • ПЧЕЛНА ОТРОВА •'];
  const stage = `<div class="bv-stage"><div class="bv-stage__inner"${st.ratio ? ` style="aspect-ratio:${st.ratio}"` : ''}>
      <div class="bv-stage__glow" aria-hidden="true"></div>
      <img class="bv-stage__img" src="${st.img || productLook(p).big}"${st.small ? ` srcset="${st.small} 700w, ${st.img} 1200w" sizes="(min-width:900px) 520px, 84vw"` : ''} alt="${esc(p.name)}" fetchpriority="high" decoding="async">
      ${st.glint ? `<span class="bv-stage__glint" aria-hidden="true" style="-webkit-mask-image:url('${st.small}');mask-image:url('${st.small}')"></span>` : ''}
      ${st.drop ? '<span class="bv-honeydrop" aria-hidden="true"></span>' : ''}
      ${seal(sealArgs[0], sealArgs[1], sealArgs[2], 'bvs-pdp-' + p.id)}
      <span class="bv-stage__bee" aria-hidden="true"><img src="${BVM(BV.hero, 'hero-bee.webp')}" alt="" width="320" height="320" decoding="async"></span>
    </div></div>`;
  const media = (m, i) => m.html ? `<div class="sp-slide is-card${i ? '' : ' on'}" data-slide="${i}">${m.html}</div>`
    : m.gel ? `<div class="sp-slide bv-gal__slide--stage${i ? '' : ' on'}" data-slide="${i}">${stage}</div>`
    : m.video ? `<div class="sp-slide${i ? '' : ' on'}" data-slide="${i}"><video ${i || still ? '' : 'autoplay '}muted loop playsinline preload="${i ? 'none' : 'auto'}" poster="${m.video.poster}" aria-label="${esc(m.alt)}"><source ${i ? 'data-src' : 'src'}="${m.video.video}" type="video/mp4"></video></div>`
    : `<div class="sp-slide${i ? '' : ' on'}${m.photo ? ' is-photo' : ''}" data-slide="${i}"><img src="${m.img}" alt="${esc(m.alt)}" ${i ? 'loading="lazy"' : 'fetchpriority="high"'} decoding="async"></div>`;
  const legend = d.legend || [];
  const legendHtml = legend.length ? `<ul class="bv-inglegend bv-glass" aria-label="Съставки">${legend.map(([ic, b, s]) =>
    `<li>${/^https?:/.test(ic) ? `<img src="${ic}" alt="" width="40" height="40">` : `<span class="bv-legico" aria-hidden="true">${ic}</span>`}<span><b>${esc(b)}</b><small>${esc(s || '')}</small></span></li>`).join('')}</ul>` : '';

  const opts = (packs || []).map(k => {
    const c = packCalc(p, k), nm = pdpName(k);
    return { kind: 'pack', multi: true, key: k.key, label: k.label, name: nm.name,
      history: decHistory(k), sub: nm.n ? `${nm.n} гела · ${fmt(k.price / nm.n)} за гел` : String(k.sub || '').replace(/ · най-(избиран|изгодно)$/, ''),
      price: k.price, was: c.off ? c.regular : 0, off: c.off, per: c.qty > 1 ? k.price / c.qty : 0, store: k.store,
      tag: k.featured ? 'Най-изгодно' : /най-избиран/.test(k.sub || '') ? 'Най-избиран' : '', gold: !!k.featured,
      flag: freeShipFor(k.price) ? 'Безплатно до офис' : '', prev: bfOn() ? k.prev || 0 : 0, bf: !!(k.bundle && B(k.bundle).bf !== false), units: unitsOf(k.store) };
  });
  if (!opts.length) opts.push({ kind: 'qty', key: 'one', label: '1 брой', name: '1 брой', sub: p.size, price: p.price });
  // Приоритет има пакетът от рекламата, после коледният пакет.
  const asked = new URLSearchParams(location.search).get('pack');
  const sel = ((asked && opts.find(o => o.key === asked)) || (decOffer(p) && opts.find(o => o.key === DEC_PICK[p.id])) || opts.find(o => o.gold) || opts[0]).key;
  const giftHtml = o => hasGift(o.store) ? `<span class="bv-opt__gift"><span class="bv-opt__gimg"><img src="${GIFT_IMG}" alt="" width="36" height="36" loading="lazy"></span><span class="bv-opt__gtxt">+ ${12 * giftPacksFor(o.store)} пластира подарък</span>${giftWas(giftPacksFor(o.store))}</span>` : '';

  // кремовете със специална цена (ADDON в data.js) – като добавките с отметка в чуждите страници
  const bumps = Object.keys(typeof ADDON === 'object' ? ADDON : {}).filter(id => id !== p.id && addonOn(id)).map(P);
  const bumpsHtml = bumps.length ? `<div class="bv-bumps">
      <p class="bv-blockh">Добави към поръчката с отстъпка</p>
      ${bumps.map(x => { const t = addonTier(x.id, 0), off = Math.round((1 - t.price / x.price) * 100); return `
      <label class="bv-bump" data-addon-cb="${x.id}"><input type="checkbox" value="${t.store}" aria-label="Добави ${esc(x.shortName)}">
        <span class="bv-bump__img"><img src="${productLook(x).img}" alt="" width="52" height="52" loading="lazy"></span>
        <span class="bv-bump__main"><b>${esc(x.shortName)}</b><small data-addon-note>${esc(x.short || x.size || '')}</small></span>
        <span class="bv-bump__price"><span><b data-addon-p>+ ${fmt(t.price)}</b><span class="bv-opt__row"><s>${fmt(x.price)}</s><em class="bv-pct" data-addon-off>−${off}%</em></span></span></span>
      </label>`; }).join('')}
      <p class="bv-bumps__note">Всеки следващ крем е още по-евтин. Идват в същата пратка.</p>
    </div>` : '';
  const ship = CONFIG.shipping.find(m => m.office) || CONFIG.shipping[0];

  // голямото обещание – първото нещо на страницата (promise в LANDING): въпрос, обещание на едри редове, едно изречение
  const pr = d.promise;
  const hook = pr ? `<div class="bv-wrap bv-hook">
      ${pr.kicker ? `<p class="bv-hook__kick">${esc(pr.kicker)}</p>` : ''}
      <p class="bv-hook__big">${pr.big.map(l => `<span>${esc(l)}</span>`).join(' ')}</p>
      ${pr.sub ? `<p class="bv-hook__sub">${smB(pr.sub)}</p>` : ''}
    </div>` : '';

  return `
  <section class="bv-pdp${pr ? ' bv-pdp--hook' : ''}" id="sp-top">
    <canvas class="bv-dust" aria-hidden="true"></canvas>
    ${decOffer(p) ? `<div class="bv-wrap"><div class="dec-deal" data-dec-deal>
      <div class="dec-copy"><strong>Коледна оферта</strong>
        <span data-dec-name></span><small data-dec-office></small><small data-dec-history></small>
      </div>
      <div class="dec-cost"><s data-dec-was></s> <b data-dec-price></b></div>
      <div class="dec-when"><time data-dec-clock role="timer" aria-label="Оставащо време"></time>
        <span>До 31.12.2026 г. или до изчерпване на наличностите</span>
      </div>
      <a href="#dec-packs">Избери пакет ↓</a>
    </div></div>` : ''}
    ${hook}
    <div class="bv-wrap bv-pdp__grid">
      <div class="bv-pdp__media">
        <div class="bv-gal">
          <div class="bv-gal__main sp-gallery__main">${g.map(media).join('')}
            ${g.length > 1 ? `<button class="bv-gal__nav bv-gal__nav--prev sp-prev" type="button" aria-label="Предишна снимка">‹</button><button class="bv-gal__nav bv-gal__nav--next sp-next" type="button" aria-label="Следваща снимка">›</button>
            <div class="bv-gal__dots" aria-hidden="true">${g.map((m, i) => `<span${i ? '' : ' class="on"'}></span>`).join('')}</div>` : ''}
            ${giftOn() ? `<span class="bv-gal__bf">★ ${decOffer(p) ? 'Коледна оферта' : esc(PROMO)}</span>` : ''}
          </div>
          ${g.length > 1 ? `<div class="bv-gal__thumbs sp-gallery__thumbs">${g.map((m, i) => `<button type="button" class="bv-gal__thumb${i ? '' : ' on'}${m.video ? ' is-video' : ''}${m.gel || m.photo ? ' bv-gal__thumb--fit' : ''}" data-go="${i}" aria-label="Снимка ${i + 1}"><img src="${m.video ? m.video.poster : m.thumb}" alt="" loading="lazy"></button>`).join('')}</div>` : ''}
        </div>
        ${legendHtml}
      </div>
      <div class="bv-buy">
        <h1 class="bv-title">${/^BeeVenom /.test(p.name) ? `BeeVenom<span>${esc(p.name.replace(/^BeeVenom /, ''))}</span>` : esc(p.name)}</h1>
        ${d.h1 ? `<p class="bv-tagline">${esc(d.h1[0])}<em>${esc(d.h1[1])}</em>${esc(d.h1[2] || '')}</p>` : ''}
        <a class="bv-rating" href="${reviewsOn ? '#bv-otzivi' : '#bv-offers'}"><span class="bv-stars" aria-hidden="true">★★★★★</span><strong>3 500+ изпратени поръчки</strong></a>
        <div class="bv-pricebox">
          <div class="bv-pricebox__row"><span class="bv-x" data-sp-prev hidden></span><b data-sp-price></b><s data-sp-was></s><em class="bv-pct" data-sp-off></em></div>
          <p class="bv-pricebox__note"><span data-sp-per></span>плащаш при получаване</p>
          <small class="dec-history" data-dec-detail></small>
        </div>
        <p class="bv-desc">${d.desc ? smB(d.desc) : esc(p.short)}</p>
        <ul class="bv-checks">${p.bullets.map(b => `<li>${esc(b)}</li>`).join('')}</ul>
        ${opts.length > 1 ? `<div class="bv-bundles" id="dec-packs">
          <p class="bv-blockh">Избери комплект</p>
          <div role="radiogroup" aria-label="Избери комплект">${opts.map(o => `
          <label class="bv-opt sp-opt${o.key === sel ? ' on' : ''}">
            ${o.tag ? `<span class="bv-opt__tag${o.gold ? ' bv-opt__tag--gold' : ''}">${esc(o.tag)}</span>` : ''}
            <input type="radio" name="sp-opt" value="${o.key}"${o.key === sel ? ' checked' : ''}>
            <span class="bv-opt__main"><b class="bv-opt__name">${esc(o.name)}</b><small class="bv-opt__sub">${esc(o.sub)}</small></span>
            <span class="bv-opt__price"><span>${o.prev ? `<span class="bv-opt__row">${BF_BLINK}<span class="bv-x">${fmt(o.prev)}</span></span>` : ''}<b>${fmt(o.price)}</b>${o.off ? `<span class="bv-opt__row"><s>${fmt(o.was)}</s><em class="bv-pct">−${o.off}%</em></span>` : ''}</span></span>
            ${o.flag ? `<span class="bv-opt__ship">🚚 ${esc(o.flag)}</span>` : ''}
            ${giftHtml(o)}
            ${o.history ? `<small class="dec-history">${esc(o.history)}</small>` : ''}
          </label>`).join('')}</div>
        </div>` : ''}
        ${packs ? bfTimer() : ''}
        ${bumpsHtml}
        ${addonSelect(p, { only: !!bumps.length })}
        ${(bfOn() || giftOn()) && (p.id === 'gel' || bfOn() || giftPacksOf(p).length) ? `<div class="bv-giftbox" data-gift-yes hidden><span class="bv-giftbox__img"><img src="${GIFT_IMG}" alt="" width="52" height="52" loading="lazy"></span><span class="bv-giftbox__t"><b data-gift-what>+ 12 пластира за стави и мускули подарък</b><span>към тази поръчка<span data-gift-was>${giftWas()}</span></span></span></div>
        <div class="bv-giftbox bv-giftbox--no" data-gift-no hidden><span class="bv-giftbox__img"><img src="${GIFT_IMG}" alt="" width="52" height="52" loading="lazy"></span><span class="bv-giftbox__t"><b>Подарък: 12 пластира за стави</b><span>${p.id === 'gel' ? 'към 3 и 4 гела, а към 5 и 7 гела – 24 пластира' : giftPacksOf(p).map((k, i) => `${i ? 'а ' : ''}към ${esc(k.label)}${giftPacksFor(k.store) > 1 ? ` – ${12 * giftPacksFor(k.store)} пластира` : ''}`).join(', ')}</span></span></div>` : ''}
        <div class="bv-total" data-bv-total>
          <p class="bv-total__row"><span>Общо до офис</span><b data-bv-sum></b></p>
          <p class="bv-total__det" data-bv-sum-det></p>
          <p class="bv-total__hint" data-bv-sum-hint hidden></p>
        </div>
        <div class="sp-ctas bv-ctas">
          <button class="bv-btn bv-btn--xl bv-btn-block bv-pulse sp-buynow" type="button" data-sp-buy>Поръчай сега – плащаш при получаване</button>
          <button class="bv-addcart" type="button" data-sp-add>${ICON.bag} или добави в количката</button>
        </div>
        <p class="bv-shipline"><span aria-hidden="true">🚚</span><span>Поръчай днес – пратката пристига <b class="bv-eta-long">до 2 работни дни</b></span></p>
        <div class="bv-chips"><span>💶 Наложен платеж</span><span>🛡️ ${CONFIG.guaranteeDays} дни гаранция</span><a href="tel:${CONFIG.phoneHref}">📞 ${CONFIG.phone}</a></div>
        <div class="bv-acc">
          <details><summary>Как се използва?</summary><div><p>${esc(p.usage)}</p><p class="sp-muted">Само за външна употреба. Не нанасяй върху наранена кожа и избягвай контакт с очите.${isBee(p) ? ' Не използвай при алергия към пчелни продукти.' : ''}</p></div></details>
          <details><summary>Състав</summary><div>${(p.ingredients || []).length ? `<p>${p.ingredients.map(([n]) => esc(n)).join(', ')}.</p>` : ''}<p class="sp-muted">Пълният състав е отпечатан върху опаковката. ${esc(p.size)}.</p></div></details>
          <details><summary>Доставка, плащане и гаранция</summary><div><p>${CONFIG.shipping.map(m => `${esc(m.label)} – ${fmt(m.price)}`).join(' · ')}.${FREE_FROM ? ` От ${fmt(FREE_FROM)} доставката до офис е безплатна.` : ''} Плащаш на куриера при получаване, пратката пристига за 1–2 работни дни.</p><p>${CONFIG.guaranteeDays} дни гаранция – ако не си доволен, обади се и ти връщаме парите. По закон имаш и 14 дни право на отказ.</p></div></details>
        </div>
        <div class="sp-qtyrow" hidden></div>
      </div>
    </div>
    <input type="hidden" data-bv-ship="${ship ? ship.price : 0}">
  </section>
  <div class="sp-sticky" aria-hidden="true"><div class="bv-wrap sp-sticky__in">
    <img src="${productLook(p).img}" alt="" width="52" height="52"><div class="sp-sticky__txt"><b>${esc(p.shortName)}</b><span data-sp-sticky-lbl></span></div>
    <b class="sp-sticky__price" data-sp-sticky-price></b>
    <button class="bv-btn sp-sticky__btn" type="button" data-sp-buy>Поръчай сега</button>
  </div></div>
  <script type="application/json" class="sp-opts-data">${JSON.stringify({ opts, sel }).replace(/</g, '\\u003c')}<\/script>`;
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
    if (top.drawGhkQuote) top.drawGhkQuote(x,q,extras);
    const label = x.kind === 'qty' ? (p.wellness && qty===1 ? '1 кутия' : qty+' бр.') : x.kind === 'combo' ? x.boxes+' кутии' : x.label.split(' (')[0];
    $('[data-bv-sum]',top).textContent = fmt(amount);
    $('.bv-total__row span',top).textContent = 'Общо до '+dest;
    $('[data-bv-sum-det]',top).textContent = (q.prior ? 'С количката · ' : '') + 'Продукти '+fmt(q.sub)+' · '+(toAddress ? (q.address===q.sub ? 'безплатна доставка' : 'доставка '+fmt(q.address-q.sub)) : q.ship ? 'доставка '+fmt(q.ship) : 'безплатна доставка') + (q.saved ? ' · спестяваш '+fmt(q.saved) : '') + (toAddress ? ' · до офис '+fmt(q.office) : ' · до адрес '+fmt(q.address));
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
      opt.textContent=product.shortName+' – '+(delta===halfPriceOf(product) ? fmt(delta)+' ('+addonDiscount(product)+')' : fmt(product.price));
    });
    const main = $('[data-zn-hero-qty]',top);
    if(main) {
      main.textContent=label+' по 20 г'+(hasGift(x.store) ? ' + '+12*giftPacksFor(x.store)+' пластира подарък' : '');
      $('[data-zn-hero-ship]',top).textContent=freeShipFor(x.price) ? 'Безплатна доставка до офис' : 'С доставка до офис '+fmt(delivered(x.price).office);
    }
  };
  const draw = () => {
    const x = o();
    const price = x.kind === 'qty' ? x.price * qty : x.price;
    const deal = $('[data-dec-deal]', top);
    if (deal) {
      const label = x.label.split(' (')[0] + (p.id === 'vein' ? ' с конски кестен' : ' с пчелна отрова');
      $('[data-dec-name]', deal).textContent = label + (hasGift(x.store) ? ' + ' + 12 * giftPacksFor(x.store) + ' пластира подарък' : '');
      $('[data-dec-office]', deal).textContent = freeShipFor(price) ? 'Безплатна доставка до офис' : 'Общо с доставка до офис ' + fmt(delivered(price).office);
      $('[data-dec-history]', deal).textContent = x.history || '';
      $('[data-dec-detail]', top).textContent = x.history || '';
      $('[data-dec-was]', deal).textContent = x.was ? fmt(x.was) : '';
      $('[data-dec-price]', deal).textContent = fmt(price);
    }
    $('[data-sp-price]', top).textContent = fmt(price);
    $('[data-sp-was]', top).textContent = x.was ? fmt(x.was) : '';
    const pv = $('[data-sp-prev]', top); if (pv) { pv.textContent = x.prev ? fmt(x.prev) : ''; pv.hidden = !x.prev; }
    // offTag: етикетът на офертата със зачеркната цена („−30% допълнително“); tag е друго – значката на пакета в pdpTop
    $('[data-sp-off]', top).textContent = x.offTag || (x.off ? `−${x.off}%` : '');
    $('[data-sp-off]', top).hidden = !(x.offTag || x.off);
    // за какво е цената: „Цена за 3 кутии · 8,30 € за брой“ (от картата в списъка се идва с „от 9,90 €“ за 1 брой)
    const what = x.kind === 'qty' ? (qty > 1 ? `${qty} броя` : '') : (x.multi ? x.label : '');
    $('[data-sp-per]', top).textContent = [what ? `Цена за ${what}` : '', x.per ? `${fmt(x.per)} за ${x.kind === 'combo' ? (x.gift ? 'кутия с подаръка' : 'кутия') : x.unit || 'брой'}` : ''].filter(Boolean).map(t => t + ' · ').join('');
    $$('.sp-opt', top).forEach(l => l.classList.toggle('on', $('input', l).value === sel));
    const qr = $('.sp-qtyrow', top); if (qr) qr.hidden = x.kind !== 'qty' || !!combo; // уелнес: повече кутии = комплектите
    const earned = p.wellness ? !!x.gift : x.kind === 'qty' ? bfOn() && qty >= GIFT_FROM : p.id === 'ghk' ? unitsOf(x.store) >= GIFT_FROM && halfOn() : hasGift(x.store), gy = $('[data-gift-yes]', top), gn = $('[data-gift-no]', top);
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
      <a class="hb__phone" href="tel:${CONFIG.phoneHref}">${PHONE_ICO}<span class="hb__phone-txt"><small>Поръчай по телефона</small><b>${CONFIG.phone}</b></span></a>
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
      <div class="bv-center"><span class="bv-eyebrow">${decOffer(gel) ? '🎄 Коледна оферта до 31.12.2026 г.' : esc(PROMO)}</span>
        <h2>7 гела с пчелна отрова <em class="bv-accent" style="color:var(--tx,#FFC65C)">за ${fmt(B('bf7').price)}</em></h2>
        <p class="bv-lead">Само ${fmt(B('bf7').price / 7)} за гел · 24 пластира за стави подарък · безплатна доставка до офис. ${decOffer(gel) ? 'До изчерпване на наличностите.' : ''}</p></div>
      <div class="bv-packs bv-packs--n5">${landingOffers(gel, LANDING.gel)}</div>
      <p class="bv-center hv-more"><a class="sp-outline sp-outline--light" href="${productUrl('gel')}">Към гела за стави →</a></p>
    </div>
  </section>` : bfOn() ? `
  <section class="hv-bf" id="hv-bf">
    ${WAVE('var(--night)')}
    <div class="bv-wrap">
      <div class="bv-center"><span class="bv-eyebrow">⚫ Черен петък · до 30 ноември</span>
        <h2>3 гела с пчелна отрова <em class="bv-accent" style="color:var(--tx,#FFC65C)">за ${fmt(B('bf3').price)}</em></h2>
        <p class="bv-lead">3 гела + 12 пластира подарък за ${fmt(B('bf3').price)} · 5 гела + 24 пластира подарък за ${fmt(B('bf5').price)} (${esc(shipHint().toLowerCase())}). Офертата изтича след:</p>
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
      <div><small>Отговаря Стела, дигитален асистент</small><strong>Обади се – Стела ще запише поръчката вместо теб</strong></div>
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
    ['Как да направя поръчка?', `Натисни „Добави в количката“ или „Купи сега“, напиши име, телефон и офис или адрес. Можеш да поръчаш и по телефона на ${CONFIG.phone} (отговаря Стела, нашият дигитален асистент).`],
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


/* GHK-Cu · Christmas product page */

// GHK-Cu storefront. Its private stylesheet cannot alter other products or ConvertBuilder's checkout.
function mountGhkWinter(p) {
 const opts=PACKS[p.packs], product=$('#product');
 if(!product || !product.attachShadow || ![10,57,58].every((store,i)=>opts?.some(o=>o.key==='ghk'+(i+1) && o.store===store && money(o.price)===[17.9,27.9,37.9][i])))return false;
 const mount=document.createElement('div'), sheet=document.createElement('style'), data=document.createElement('script')
 mount.id='ghk-shop'
 const shop=mount.attachShadow({mode:'open'})
 sheet.textContent="@font-face{font-family:ZNGHKMontserrat;src:url(https://cdn.jsdelivr.net/gh/mitko0oy-jpg/Mitko@f693e2666139f418a7fed9b8aa603edcb065a1bc/landing/zdravets/ghk-winter/media/700Bold.woff);font-weight:700 950;font-display:swap}\n@font-face{font-family:ZNGHKMontserrat;src:url(https://cdn.jsdelivr.net/gh/mitko0oy-jpg/Mitko@f693e2666139f418a7fed9b8aa603edcb065a1bc/landing/zdravets/ghk-winter/media/700Bold_Italic.woff);font-style:italic;font-weight:700 950;font-display:swap}\n@font-face{font-family:ZNGHKMontserrat;src:url(https://cdn.jsdelivr.net/gh/mitko0oy-jpg/Mitko@f693e2666139f418a7fed9b8aa603edcb065a1bc/landing/zdravets/ghk-winter/media/400Regular.woff);font-weight:400 600;font-display:swap}\n@font-face{font-family:ZNGHKManrope;src:url(https://cdn.jsdelivr.net/gh/mitko0oy-jpg/Mitko@a457aae587442b40612b8f5bad2e2a5e15dc31c1/landing/zdravets/ghk-premium/media/Manrope_400Regular.woff);font-weight:400 500;font-display:swap}\n@font-face{font-family:ZNGHKManrope;src:url(https://cdn.jsdelivr.net/gh/mitko0oy-jpg/Mitko@a457aae587442b40612b8f5bad2e2a5e15dc31c1/landing/zdravets/ghk-premium/media/Manrope_700Bold.woff);font-weight:600 900;font-display:swap}\n\n#znl.zn-ghk-winter>[data-zn-header],#znl.zn-ghk-winter>[data-zn-footer],#znl.zn-ghk-winter>.mbar{display:none!important}\n#znl.zn-ghk-winter,#znl.zn-ghk-winter .zn-main,#znl.zn-ghk-winter #product,#znl.zn-ghk-winter #ghk-shop{display:block!important;float:none!important;margin:0!important;padding:0!important;width:100%!important;max-width:none!important;min-height:0!important;overflow:visible!important}\n#znl.zn-ghk-winter #ghk-shop{font-feature-settings:normal;letter-spacing:normal;text-align:left;text-transform:none;white-space:normal}\nhtml:has(#znl.zn-ghk-winter){scroll-behavior:auto}body:has(#ghk-shop[data-modal]){overflow:hidden}\n"
 data.className='sp-opts-data'
 data.type='application/json'
 data.textContent=JSON.stringify({opts,sel:'ghk'+(location.hash.match(/^#product-([123])$/)?.[1]||1)})
 let begin,api
 try {
  shop.innerHTML="<style>:host{--ink:#16233f;--blue:#5e8fc6;--pale:#edf3fa;--muted:#43536a;--line:#dce4ef;--wide:min(1144px,100% - 80px);--heading:ZNGHKMontserrat,ZNGHKManrope,Arial,sans-serif}\n*,*:before,*:after{box-sizing:border-box}\n[hidden]{display:none!important}\nsection,footer{scroll-margin-top:74px}\n:host{display:block;margin:0;background:var(--pale);color:var(--ink);font:16px/1.53 ZNGHKManrope,system-ui,sans-serif;-webkit-font-smoothing:antialiased}\nh1,h2,h3,p{margin:0}\na,button{font:inherit;color:inherit;text-decoration:none;-webkit-tap-highlight-color:transparent;touch-action:manipulation}\nbutton{border:0;cursor:pointer;background:none;padding:0}\n:focus-visible{outline:3px solid #3773bb;outline-offset:3px}\nsvg.ic{display:block;width:21px;height:21px;stroke:currentColor;fill:none;stroke-width:1.55;stroke-linecap:round;stroke-linejoin:round;flex:none}\n.frame,.slim{width:var(--wide);margin-inline:auto}\n.slim{max-width:720px}\n.brand{font:800 22px/1 var(--heading);letter-spacing:.085em;-webkit-text-stroke:.62px}\n.promo{display:block;background:#10182d;color:white;text-align:center;padding:10px 0;font:700 13px/17px var(--heading);letter-spacing:.11em}\n.topnav{background:#fff;position:sticky;z-index:11;top:0;box-shadow:0 1px 5px #1425410a}\n.topnav .frame{height:52px;display:flex;align-items:center;justify-content:space-between}\n.toggle{display:none}\n.icons,nav,.icons>*{display:flex;align-items:center}\n.icons>*{width:42px;height:42px;justify-content:center;position:relative}\nnav{font-size:14px;font-weight:700;gap:26px}\nnav a:hover,.drawer a:hover{color:#4b7fbc}\nnav .tab{background:var(--ink);color:#fff;border-radius:22px;padding:5px 15px}\nnav .tab:hover{color:white;background:#2c4774}\n.count{position:absolute;background:var(--ink);color:white;display:grid;place-items:center;right:2px;top:1px;width:17px;height:17px;border-radius:100%;font-size:11px}\n.hero{background:#b3cae5;overflow:hidden;background-image:linear-gradient(112deg,#b3c9e3 34%,#9fbfe4 74%,#afc8e5)}\n.heroInner{max-width:1450px;display:grid;grid-template-columns:42% 58%;height:clamp(580px,40vw,680px);margin:auto;align-items:center}\n.mainOffer{position:relative;text-align:center;display:flex;flex-direction:column;align-items:center;gap:18px;z-index:1}\n.pill{display:inline-flex;align-items:center;justify-content:center;background:white;border-radius:50px;padding:9px 16px;box-shadow:0 6px 21px #1e40741c;font-size:14px;font-weight:700;gap:9px}\n.pill .ic{color:#b7832c;width:19px;height:19px}\n.hero h1{font:900 clamp(54px,5.08vw,74px)/.95 var(--heading);letter-spacing:-.03em;-webkit-text-stroke:.035em}\n.hero h1 em{display:block;font-size:.6em;letter-spacing:-.01em;color:#527fb8;margin-bottom:.09em}\n.ribbon{display:flex;justify-content:center;align-items:center;background:var(--ink);color:#fff;clip-path:polygon(0 0,100% 0,96% 50%,100% 100%,0 100%,4% 50%);font:800 20px/1.12 var(--heading);gap:10px;min-height:75px;padding:15px 32px;-webkit-text-stroke:.4px}\n.ribbon b{color:#c3d7ee;font-size:1.4em;font-weight:900;-webkit-text-stroke:1px}\n.ribbon i{color:#96b6dc;font-size:.8em;font-style:normal}\n.cta{display:inline-flex;align-items:center;justify-content:center;text-align:center;gap:12px;padding:14px 30px;background:var(--ink);color:white;min-height:56px;border-radius:70px;font-size:14px;letter-spacing:.045em;font-weight:800;text-transform:uppercase;line-height:1.24;box-shadow:0 11px 22px #12213e28;transition:background .22s,transform .25s,box-shadow .25s}\n.cta:hover{background:#273e65;transform:translateY(-2px);box-shadow:0 12px 25px #0e23433a}\n.cta:active{transform:translateY(0)}\n.cta .ic{width:16px;height:16px;stroke-width:3}\n.guar{display:inline-flex;align-items:center;gap:8px;font-size:14px;font-weight:600;margin-top:-4px}\n.guar .ic{width:17px;height:17px;color:#5273a0}\n.key{position:relative;align-self:stretch;width:100%;height:100%;display:grid;place-items:center}\n.key img{position:absolute;display:block;width:min(100%,clamp(580px,40vw,680px));height:auto;aspect-ratio:1;object-fit:contain;mask-image:linear-gradient(to right,transparent 0%,black 14%,black 84%,transparent 99%),linear-gradient(to bottom,transparent 0%,black 4%,black 92%,transparent);mask-composite:intersect}\n.trustbar{background:linear-gradient(105deg,#182339,#23365c);color:white;text-align:center;padding:16px 0 24px}\n.trustbar>div:first-child,.cap,.itemCode{font:700 12px/1.35 var(--heading);letter-spacing:.155em;color:#527fae;text-transform:uppercase}\n.trustbar>div:first-child{font-size:11px;color:#ccdaef}\n.trio{display:flex;align-items:center;justify-content:center;flex-wrap:wrap;gap:20px 5vw;margin:14px auto 0}\n.trio span{display:inline-flex;align-items:center;justify-content:center;gap:11px;font-weight:700}\n.trio svg{color:#b6ceed}\n.area{padding-block:76px}\n.white{background:white}\nh2{font:800 clamp(32px,3.8vw,42px)/1.08 var(--heading);letter-spacing:-.025em;-webkit-text-stroke:.02em}\n.cap+h2{margin-top:5px}\nh2 em{color:var(--blue)}\nh3{font:800 20px/1.25 var(--heading);letter-spacing:-.017em;-webkit-text-stroke:.22px}\np{color:var(--muted)}\n.offers{overflow:hidden;padding-bottom:58px}\n.rack{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:18px;margin:42px auto 0;align-items:stretch}\n.card{min-width:0;position:relative;display:flex;flex-direction:column;background:#fff;border-radius:21px;border:1px solid #dfe7ef;box-shadow:0 7px 25px #17294b0d}\n.cluster{display:flex;align-items:center;justify-content:center;position:relative;isolation:isolate;width:100%;aspect-ratio:1/1;overflow:hidden;background:radial-gradient(ellipse at 42% 34%,#e0edf8,#cfe2f3);border-radius:20px 20px 0 0}\n.cluster img{width:63%;height:auto;display:block;position:relative;transition:transform .6s cubic-bezier(.15,.83,.35,1);filter:drop-shadow(0 16px 11px #1c344b29)}\n.cluster:after{content:'';position:absolute;bottom:15%;width:46%;height:5%;border-radius:100%;filter:blur(10px);background:#263b5436;z-index:-1}\n.cluster.q2 img{width:51%;transform:translate(-3%,7%)}\n.cluster.q2 img+img{margin-left:-17%;transform:translate(5%,-6%);z-index:-1}\n.cluster.q3 img{width:47%;z-index:1;transform:translateY(15%)}\n.cluster.q3 img+img{margin-left:-22%;z-index:2;transform:translateY(-27%) scale(1.05);z-index:0}\n.cluster.q3 img+img+img{z-index:1;transform:translateY(15%)}\n.q3:after,.q2:after{width:72%}\n@media(hover:hover){.cluster:hover img{translate:0 -4px}.cluster img{transition:translate .4s ease}}\n.flag{position:absolute;top:12px;left:12px;text-transform:uppercase;letter-spacing:.08em;font-size:11px;background:var(--ink);font-weight:700;color:white;border-radius:25px;padding:6px 12px;z-index:1}\n.offer3{border:1px solid #151b26;margin-top:12px}\n.offer3 .flag{inset:-14px 15px auto auto;background:linear-gradient(#f9e3a9,#d4aa4f);color:#181d26;border-radius:9px;text-transform:none;font-size:14px;letter-spacing:.015em;box-shadow:0 3px 12px #2426352b}\n.black{border-radius:19px 19px 0 0;min-height:131px;color:#fff;text-align:center;padding:19px 4px 14px;background:linear-gradient(125deg,#151618,#353638 10%,#111 21%,#2e2f30 45%,#151516 58%,#333 71%,#111 90%);display:flex;align-items:center;justify-content:center;flex-direction:column;font:bold 14px/1.3 var(--heading)}\n.black b{font-style:italic;font-size:17px}.black strong{font-size:34px}.black span{color:#efd18d;letter-spacing:.07em;font-size:17px}\n.offer3 .cluster{border-radius:0}\n.cardBody{display:flex;flex-direction:column;flex:1;align-items:flex-start;padding:20px 18px}\n.itemCode{font-size:11px;color:#647484;letter-spacing:.075em;margin-bottom:8px}\n.blacktag{background:#1c1b19;color:#ecd292;border-radius:6px;font-size:14px;font-weight:700;padding:5px 11px;margin-top:7px}\n.card p{font-size:15px;margin-top:7px}\n.badges{display:flex;flex-wrap:wrap;gap:6px;margin:13px 0 23px}\n.badges span{background:var(--pale);border-radius:16px;display:inline-flex;gap:6px;align-items:center;line-height:1.3;font-size:13px;font-weight:600;padding:6px 10px}\n.badges span:before{content:'';width:4px;height:4px;border-radius:4px;background:#6292ba}\n.old{margin-top:auto;display:flex;flex-wrap:wrap;align-items:center;gap:10px}\n.old strong{font:800 24px/1.2 var(--heading);-webkit-text-stroke:.5px}\ndel{color:#5d687c;font-size:14px}\n.old b{background:#18233a;color:#fff;padding:4px 9px;border-radius:6px;font-size:13px}\n.card .cta{margin-top:17px;width:100%}\n.rackDots{display:none}.note{font-size:13px;display:block;margin-top:17px;line-height:1.55;color:#4e6178}\n.stories{display:grid;grid-template-columns:1.04fr 1fr 1fr;grid-template-rows:auto auto;gap:18px;margin-top:35px}\n.stories article,.ingredients article{border-radius:20px;border:1px solid var(--line);overflow:hidden;background:white;box-shadow:0 6px 21px #0f27410a}\n.stories .leadstory{grid-row:span 2;background:var(--pale);border:0;padding:24px;display:flex;flex-direction:column;justify-content:center}\n.leadstory h3{margin:12px 0 24px;font-size:clamp(20px,2.1vw,27px);line-height:1.26}\n.stories p,.ingredients p{font-size:15px;line-height:1.5;margin-top:10px}\n.leadstory small{color:#4b6178;font-size:13px;margin:9px 0}\n.comparePic{width:100%;aspect-ratio:1.32;position:relative;overflow:hidden;border-radius:13px;--split:48%}\n.comparePic img{display:block;width:100%;height:100%;position:absolute;object-fit:cover}\n.comparePic .dry{clip-path:inset(0 calc(100% - var(--split)) 0 0)}\n.slidebar{position:absolute;height:100%;left:var(--split);background:white;width:2px;box-shadow:0 0 9px #102e4755}\n.slidebar:before{content:'‹  ›';font:bold 20px/1 Arial;display:grid;place-items:center;position:absolute;top:50%;left:1px;translate:-50% -50%;width:38px;height:38px;color:var(--ink);background:white;box-shadow:0 4px 20px #12244238;border-radius:50%}\n.comparePic input{position:absolute;inset:0;opacity:0;width:100%;height:100%;margin:0;cursor:ew-resize;touch-action:pan-y}\n.comparePic:focus-within{outline:2px solid var(--blue);outline-offset:3px}\n.facePhoto,.elbowstory img{display:block;width:100%;height:190px;object-fit:cover}\n.facePhoto{height:auto;aspect-ratio:1.84;background:url(https://cdn.jsdelivr.net/gh/mitko0oy-jpg/Mitko@f693e2666139f418a7fed9b8aa603edcb065a1bc/landing/zdravets/ghk-winter/media/detail.webp) 0% 12%/202% auto}\n.stories .facestory>div+div,.elbowstory div:not(.cap),.storyMini{padding:21px}\n.storyMini{display:flex;flex-direction:column;justify-content:center}\n.stories .storyMini:nth-child(3){align-self:start}\n.stories article:nth-child(5){grid-row:1/3;grid-column:3;align-self:end}\n.stories article:nth-child(3){grid-column:3;grid-row:1;align-self:start}\n.stories article:nth-child(4){grid-column:2;grid-row:2}\n.stories h3:not(.leadstory h3){margin-top:8px}\n.stories .elbowstory{margin-top:225px}\n.routine{background:linear-gradient(white,var(--pale))}\n.how{position:relative;margin:44px 0 0}\n.how:before{content:'';position:absolute;left:20px;width:2px;top:8px;bottom:40px;background:linear-gradient(#89b5dc,#192949)}\n.how article{position:relative;padding:0 0 37px 70px}\n.how article>b{width:42px;height:42px;display:grid;place-items:center;border-radius:100%;color:white;font:700 19px var(--heading);background:var(--ink);position:absolute;left:0;top:0;box-shadow:0 0 0 6px white}\n.how article:nth-child(4)>b{background:var(--blue)}\n.how h3{margin:6px 0;font-size:23px}\n.howEnd{background:var(--ink);color:white;display:flex;align-items:center;gap:20px;padding:26px;border-radius:22px}\n.howEnd p{margin-top:6px;color:#d9e7fa;font-size:15px}\n.howEnd .cta{background:white;color:var(--ink);flex:none;font-size:13px;padding:12px 21px}\n.two{display:grid;grid-template-columns:1.06fr 1fr;align-items:center;gap:clamp(32px,5vw,88px)}\n.two>div{min-width:0}\n.videoBlock,.originPhoto{position:relative;aspect-ratio:1.12;border-radius:24px;overflow:hidden}\n.videoBlock video,.originPhoto img{width:100%;height:100%;object-fit:cover}\n.videoBlock span,.pause{position:absolute;background:white;border-radius:13px;padding:11px 16px;box-shadow:0 6px 22px #12224125;font-size:13px;line-height:1.25;display:flex;gap:12px;align-items:center}\n.videoBlock .label1{top:18px;left:18px}\n.label1 b{font:800 italic 27px var(--heading)}\n.videoBlock .label2{bottom:18px;left:18px;color:white;background:#16233fd9}\n.videoBlock .pause{bottom:18px;right:18px;border-radius:50px;width:44px;height:44px;display:grid;place-content:center;font-size:19px;font-weight:800}\n.two h2+p,.copyStory p{margin-top:16px}\n.reasonList{display:grid;gap:9px;margin-top:22px}\n.reasonList>div{display:flex;align-items:center;gap:15px;background:white;border:1px solid var(--line);padding:14px 17px;border-radius:15px;font-size:14px;color:var(--muted)}\n.reasonList svg{color:#5485bb}\n.reasonList b{display:block;color:var(--ink);font-size:16px}\n.ingredients{display:grid;grid-template-columns:repeat(4,1fr);gap:18px;margin-top:32px}\n.ingredients article div+div{padding:18px}\n.ingredients h3{font-size:18px}\n.photo{position:relative;aspect-ratio:1.6;background-image:url(https://cdn.jsdelivr.net/gh/mitko0oy-jpg/Mitko@f693e2666139f418a7fed9b8aa603edcb065a1bc/landing/zdravets/ghk-winter/media/ingredients.webp);background-size:202% 202%;background-color:#cbe1f7}\n.part1{background-position:100% 0}.part2{background-position:0 100%}.part3{background-position:100% 100%}\n.photo span{position:absolute;left:10px;top:10px;font:700 12px var(--heading);padding:7px 10px;background:#fffd;border-radius:50px}\n.originPhoto{aspect-ratio:1.16}\n.copyStory .cta{margin-top:24px}\n.faq{margin-top:30px}\n.faq details{border-top:1px solid var(--line)}\n.faq details:last-child{border-bottom:1px solid var(--line)}\n.faq summary{font-weight:700;cursor:pointer;list-style:none;padding:22px 40px 22px 0;font-size:18px;position:relative}\n.faq summary::-webkit-details-marker{display:none}\n.faq summary:after{content:'+';font:400 27px/1 var(--heading);position:absolute;right:0;color:var(--blue);top:22px}\n.faq details[open] summary:after{content:'−'}\n.faq p{padding:0 20px 24px 0}\n.faq a,.promise p a{text-decoration:underline;text-underline-offset:3px}\n.guarantee{background:linear-gradient(171deg,#ecf2f9,#c4d8ec)}\n.promise{background:white;padding:28px;border-radius:24px;box-shadow:0 9px 34px #16233f17;text-align:center;max-width:500px}\n.promise h2{font-size:clamp(27px,3vw,34px)}\n.promise p{font-size:15px}.promise .cta{width:100%;margin-top:22px}\n.seal{width:133px;aspect-ratio:1;display:grid;place-items:center;background:#e6eff9;border-radius:50%;position:relative;margin:0 auto 22px;box-shadow:0 4px 9px #13254318}\n.seal svg{width:100%;position:absolute;animation:rotate 34s linear infinite;fill:var(--ink);font:800 11px var(--heading);letter-spacing:1px}\n.seal strong{display:grid;place-content:center;width:67%;height:67%;background:var(--ink);color:#fff;border-radius:50%;font:900 36px/.95 var(--heading)}\n.seal small{font-size:13px;letter-spacing:.15em;margin-top:3px}\n@keyframes rotate{to{transform:rotate(360deg)}}\n.endshot{position:relative}\n.endshot .cluster{background:none;aspect-ratio:1.17}\n.endshot b{position:absolute;right:0;top:8%;color:white;background:var(--ink);padding:15px 20px;border-radius:15px;box-shadow:0 7px 22px #16233f2a;font:700 16px var(--heading)}\n.endshot small{display:block;font:400 14px ZNGHKManrope;margin-top:3px}\nfooter{padding:60px 0 110px;background:#101b32;color:white}\n.foot{display:grid;grid-template-columns:1.6fr repeat(3,1fr);gap:30px}\n.foot>div{display:flex;flex-direction:column;align-items:flex-start;gap:10px}\n.foot a:not(.brand),.foot p,.foot small{font-size:14px;color:#d3ddec;line-height:1.5}\n.foot a:hover{text-decoration:underline}\n.foot small{grid-column:1/-1;border-top:1px solid #ffffff36;padding-top:20px}\n:host(.detail) .promo,:host(.detail) nav{display:none}\n:host(.detail) .topnav{background:transparent;box-shadow:none;padding-top:16px}\n:host(.detail) .topnav header{width:min(1260px,100% - 40px);height:58px;background:white;box-shadow:0 10px 24px #16233f0f;border-radius:40px;padding-inline:20px;position:relative}\n:host(.detail) .toggle{display:grid;width:44px;height:44px;place-items:center}\n:host(.detail) header .brand{position:absolute;left:50%;transform:translateX(-50%);letter-spacing:.16em;font-size:20px}\n.pdp h1{-webkit-text-stroke:.02em}\n.buybar{position:fixed;inset:auto 0 0;background:#fffffff7;padding:12px 0 calc(12px + env(safe-area-inset-bottom,0px));box-shadow:0 -4px 21px #16233f16;backdrop-filter:blur(16px);z-index:10;animation:rise .3s ease both}\n.buybar .frame{display:flex;align-items:center;justify-content:space-between;gap:15px}\n.buybar b span{display:block;font-weight:500;font-size:14px}\n.buybar .cta{min-height:45px;padding:13px 22px}\n@keyframes rise{from{transform:translateY(25px);opacity:0}}\ndialog{background:white;color:var(--ink);border:0;box-shadow:0 15px 80px #06183838;border-radius:24px;padding:28px;width:min(460px,94%);max-height:92dvh;overscroll-behavior:contain}\ndialog[open]{animation:rise .22s ease-out}\ndialog::backdrop{background:#0b173369;backdrop-filter:blur(5px)}\n\n.dhead,.totals>div,.lineitem{display:flex;align-items:center;justify-content:space-between;gap:10px}\n.dhead{padding-bottom:14px;border-bottom:1px solid var(--line);margin-bottom:20px}\n.dhead button,.remove,#film button{width:40px;height:40px;display:grid;place-items:center;border-radius:50%;background:var(--pale);flex:none}\n.drawer{display:flex;flex-direction:column}\n.drawer a{border-bottom:1px solid var(--line);font-size:17px;font-weight:700;padding:12px 0}\n.drawer a:last-child{border:0}\n.lineitem img{width:71px}\n.lineitem>div{margin-right:auto;line-height:1.35}\n.lineitem p{font-size:14px;margin-top:4px}\n.optBtns{display:grid;grid-template-columns:repeat(3,1fr);gap:6px;margin:22px 0}\n.optBtns button{border:1px solid var(--line);border-radius:12px;min-height:48px;font-weight:700;font-size:15px}\n.optBtns button[aria-pressed=true]{border-color:#688cbb;background:#e0eefa}\n.basketSubtotal{font-size:15px}\n.totals{padding:14px 0;margin-top:13px;border-block:1px solid var(--line)}\n.totals>div+div{margin-top:7px}\n.smallprint{font-size:14px;line-height:1.45;margin-top:16px}\n#basket .cta{width:100%;margin-top:20px}\n.backlook{display:block;margin:14px auto 0;font-size:15px;text-decoration:underline;text-underline-offset:4px}\n#film{width:min(540px,94%,70dvh);padding:0;overflow:hidden;background:#16233f}\n#film video{width:100%;display:block;aspect-ratio:4/5}\n#film button{position:absolute;right:12px;top:12px;z-index:5}\n@media(min-width:1051px){\n.stories{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));grid-template-rows:auto minmax(100px,auto) auto;grid-template-areas:\"hand face amount\" \"hand face elbow\" \"hand touch elbow\";gap:18px}\n.stories .leadstory{grid-area:hand}.stories .facestory{grid-area:face}.stories .elbowstory:nth-child(5){grid-area:elbow;margin-top:0;align-self:stretch}\n.stories .storyMini:nth-child(3){grid-area:amount;align-self:stretch}.stories .storyMini:nth-child(4){grid-area:touch}\n.stories .elbowstory img{height:207px}.stories .leadstory p{margin-bottom:6px}\n}\n@media(max-width:1050px){\n:host{--wide:calc(100% - 48px)}\nnav{gap:16px;font-size:13px}\n.heroInner{grid-template-columns:46% 54%;height:550px}.hero h1{font-size:56px}\n.ribbon{font-size:17px;min-height:66px}.key img{height:auto;aspect-ratio:1;width:min(100%,530px)}\n.rack{gap:13px}.old{gap:6px}.old strong{font-size:21px}.cardBody{padding:16px 13px}\n.ingredients,.stories{grid-template-columns:repeat(2,minmax(0,1fr))}.stories article:nth-child(n){grid-column:auto;grid-row:auto;margin:0;align-self:stretch}.stories .leadstory:nth-child(1){grid-row:span 2}.stories article:nth-child(5){grid-column:1/-1;display:grid;grid-template-columns:1fr 1fr;align-items:center}\n.stories article:nth-child(5) img{height:225px}\n.two{gap:26px}.videoBlock{aspect-ratio:.86}\n.trio{gap:16px;font-size:14px}\n}\n@media(max-width:880px){\n.topnav .frame{position:relative}.topnav nav{display:none}.toggle{display:grid;place-items:center;width:42px;height:42px}\n.topnav header .brand{position:absolute;left:50%;translate:-50% 0;font-size:20px}:host(.detail) header .brand{transform:none}\n.two{grid-template-columns:1fr;gap:35px}\n.two>div{width:100%;max-width:640px;margin:auto}\n.heroInner{height:495px;grid-template-columns:48% 52%}.hero h1{font-size:48px}\n.trio{display:grid;grid-template-columns:repeat(3,1fr);width:92%;gap:8px}.trio span{flex-direction:column;gap:6px}\n.area{padding-block:58px}.promise{max-width:480px!important}\n.videoBlock,.endshot{aspect-ratio:1.2}.originPhoto{aspect-ratio:1.4}.endshot{max-width:500px!important}\n.foot{grid-template-columns:1.3fr 1fr;gap:30px}\n.rack{display:flex;gap:14px;overflow:auto;scrollbar-width:none;scroll-snap-type:x mandatory;padding:18px 24px 18px;margin:20px -24px 0;scroll-padding-inline:24px;overscroll-behavior-x:contain}\n.rack::-webkit-scrollbar{display:none}\n.card{flex:0 0 min(82vw,345px);scroll-snap-align:start}\n.rackDots{display:flex;align-items:center;justify-content:center}\n.rackDots button{display:grid;place-items:center;height:36px;width:34px}\n.rackDots button:after{content:'';width:9px;height:8px;border-radius:9px;background:#b9c9dd;transition:.3s}\n.rackDots button[aria-pressed=true]:after{background:var(--ink);width:26px}\n.cardBody{padding:17px}\n}\n@media(max-width:700px){\n:host{--wide:calc(100% - 40px)}\n.topnav .frame{width:calc(100% - 24px);height:49px}.icons>*{width:36px}\n.topnav header .brand,:host(.detail) header .brand{font-size:19px;letter-spacing:.08em}:host(.detail) .topnav header{padding:0 8px;width:calc(100% - 32px)}\n.promo{padding:10px 0;font-size:12px}.heroInner{display:flex;flex-direction:column;height:auto}\n.mainOffer{gap:16px;padding:30px 0 0;width:100%}\n.pill{font-size:13px;padding:8px 14px}\n.hero h1{font-size:clamp(38px,11.5vw,52px);letter-spacing:-.03em}\n.ribbon{font-size:17px;min-height:57px;gap:8px;padding:13px 28px}\n.guar{font-size:13px}.mainOffer .cta{min-height:54px}\n.hero{background:linear-gradient(175deg,#b3c9e3 40%,#9fbfe4 60%,#a7c7ea)}\n.key{width:min(100%,460px);aspect-ratio:1;height:auto;margin:10px auto 0}\n.key img{mask-image:linear-gradient(180deg,transparent 0%,black 4%,black 96%,transparent);width:100%}\n.trustbar{padding:20px 0 22px}.trio{font-size:12px;gap:11px}.trio span{line-height:1.33}.trio svg{margin-bottom:4px}\nh2{font-size:clamp(28px,6.7vw,35px)}\n.area{padding-block:48px}\n.rack{margin-inline:-20px;scroll-padding-inline:20px;padding-inline:20px}\n.card{flex-basis:min(82vw,350px)}.card .cta{padding-inline:12px}.black strong{font-size:29px}\n.old strong{font-size:23px}.old{gap:10px}.badges span{font-size:12px}\n.stories{display:flex;flex-direction:column;gap:16px}\n.stories article:nth-child(5){display:block}.leadstory h3{font-size:23px}\n.stories .leadstory{padding:19px}\n.how{margin-top:33px}.how article{padding-left:52px;padding-bottom:29px}\n.how h3{font-size:20px}.how article>b{width:34px;height:34px;font-size:16px}\n.how:before{left:16px}.howEnd{flex-direction:column;align-items:start;padding:22px}.howEnd .cta{width:100%}\n.ingredients{display:flex;gap:14px;overflow:auto;scroll-snap-type:x mandatory;margin:25px -20px 0;padding:0 20px 11px;scroll-padding:20px;scrollbar-width:thin;scrollbar-color:#97b1cb var(--pale)}\n.ingredients article{flex:0 0 min(77vw,326px);scroll-snap-align:start}\n.stories p,.ingredients p,.card p{font-size:16px}.ingredients article div+div{padding:17px}\n.cap{font-size:11.5px}.faq summary{font-size:16px}.videoBlock{aspect-ratio:1}\n.endshot b{font-size:14px;padding:9px 11px;top:2%;right:0}\n.promise{padding:21px 17px}.promise .cta{padding:14px 17px}\n.foot{grid-template-columns:repeat(2,1fr);gap:24px 10px}.foot>div:first-child{grid-column:1/-1}.foot a:not(.brand){font-size:13px}\n.buybar .frame{width:calc(100% - 32px);gap:8px}\n.buybar b,.buybar b span{font-size:13px;line-height:1.35}.buybar .cta{max-width:53%;padding:12px 15px;font-size:13px;text-transform:none;min-height:49px}\ndialog{padding:18px}.lineitem img{width:57px}\n}\n@media(max-width:360px){.topnav header .brand,:host(.detail) header .brand{font-size:16px}.ribbon{font-size:16px;padding:12px 23px}.icons>*{width:32px}.hero h1{font-size:38px}.cardBody{padding:15px 12px}.old{gap:6px}.old strong{font-size:20px}.old del{font-size:13px}.black strong{font-size:24px}.card .cta{font-size:13px}}\n@media(prefers-reduced-motion:reduce){*,*::before,*::after{animation:none!important;transition:none!important;scroll-behavior:auto!important}}\n\n@media (min-width:461px) and (max-width:700px){.key img{mask-image:linear-gradient(to right,transparent,#000 6%,#000 92%,transparent),linear-gradient(to bottom,transparent,#000 4%,#000 95%,transparent);mask-composite:intersect}}\n@media(min-width:881px) and (max-width:1020px){nav{gap:12px;font-size:13px}.topnav header{width:calc(100% - 32px)}.topnav .brand{font-size:19px}.topnav .icons{gap:0}.icons>*{width:36px}}\n\n.pdp{color:#16233f;background:linear-gradient(180deg,#edf3fa 0%,#edf3fa 47%,#fff 47%,#fff);padding:72px 24px 60px}\n.pdp .pd-grid{max-width:1260px;display:grid;grid-template-columns:1.222fr 1fr;gap:clamp(28px,4vw,56px);margin:auto;align-items:start}\n.pdp .pd-gallery,.pdp .pd-info{min-width:0}\n.pdp .pd-gallery{position:sticky;top:88px}\n.pdp .pd-frame,.pdp .pd-order{background:white;border:1px solid #16233f08;box-shadow:0 12px 40px #16233f12;border-radius:22px}\n.pdp .pd-frame{padding:18px}\n.pdp .pd-slides{display:flex;width:100%;border-radius:14px;overflow-x:auto;scrollbar-width:none;scroll-snap-type:x mandatory;overscroll-behavior-x:contain;background:#c5dcef}\n.pdp .pd-slides::-webkit-scrollbar{display:none}\n.pdp .pd-slide{flex:0 0 100%;width:100%;aspect-ratio:1;scroll-snap-align:start;position:relative;overflow:hidden}\n.pdp .pd-slide :is(img,video),.pdp .pd-thumbs img{display:block;width:100%;height:100%;object-fit:cover;position:absolute;inset:0}\n.pdp .pd-slide small{font-size:12px;position:absolute;top:12px;left:12px;color:white;background:#16233fce;border-radius:18px;padding:5px 12px;pointer-events:none}\n.pdp .pd-thumbs{display:flex;gap:10px;margin-top:12px}\n.pdp .pd-thumbs button{position:relative;display:block;cursor:pointer;min-width:0;width:calc((100% - 40px)/5);max-width:106px;aspect-ratio:1;overflow:hidden;background:#dbe9f5;padding:0;border:0;border-radius:12px;opacity:.63;transition:opacity .2s}\n.pdp .pd-thumbs button[aria-pressed=true],.pdp .pd-thumbs button:hover{opacity:1}\n.pdp .pd-thumbs button[aria-pressed=true]:after{content:'';position:absolute;inset:0;border:2px solid #16233f;border-radius:inherit}\n.pdp .pd-movie:before{content:'▶';z-index:1;display:grid;place-items:center;position:absolute;top:50%;left:50%;transform:translate(-50%,-50%);width:32%;aspect-ratio:1;color:white;font-size:clamp(10px,1vw,14px);background:#16233fe8;border-radius:50%}\n.pdp .pd-caption{display:flex;gap:12px;align-items:center;font-size:13px;font-weight:500;line-height:1.3;color:#4b5a72}\n.pdp .pd-caption span{display:flex;flex-shrink:0}\n.pdp .pd-caption img{display:block;width:30px;height:30px;border-radius:50%;object-fit:cover;border:1.5px solid white;margin:0}\n.pdp .pd-caption img+img{margin-left:-7px}\n.pdp .pd-info h1{font:800 clamp(32px,3.55vw,44px)/1.05 ZNGHKMontserrat,sans-serif;letter-spacing:-.02em;color:#16233f;margin:18px 0 15px}\n.pdp .pd-points{display:grid;gap:11px;list-style:none;padding:0;margin:0 0 26px}\n.pdp .pd-points li{display:flex;align-items:flex-start;gap:11px;font-size:15px;line-height:1.42;font-weight:500;margin:0;padding:0}\n.pdp .pd-points li:before{content:'';width:22px;height:22px;border-radius:50%;flex:none;background:#dce9f7 url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16' width='12' height='12'%3E%3Cpath d='M3.3 8.3l3 3L13 4.7' fill='none' stroke='%2316233f' stroke-width='2' stroke-linejoin='round' stroke-linecap='round'/%3E%3C/svg%3E\") center no-repeat}\n.pdp .pd-order{padding:38px 23px 24px;scroll-margin-top:100px}\n.pdp .pd-legend{display:flex;align-items:center;gap:10px;justify-content:center;text-align:center;font-size:14px;line-height:1.35;font-weight:700;color:#2d4458;margin:0 0 14px}\n.pdp .pd-legend:before,.pdp .pd-legend:after{content:'';height:2px;background:#d0d8df;flex:1}\n.pdp .pd-options{display:grid;gap:8px}\n.pdp .pd-pack{background:#e5f1fc;border-radius:16px;border:1px solid #bfd0dd;cursor:pointer;position:relative;display:block;color:#16233f;text-align:left;transition:background .22s}\n.pdp .pd-pack:hover{background:#dbebfa}\n.pdp .pd-pack.pd-chosen{background:#d1e6f8;border-color:#587ea1;box-shadow:0 0 0 1px #587ea1}\n.pdp .pd-pack input{position:absolute;width:1px;height:1px;opacity:0}\n.pdp .pd-pack:focus-within,.pdp button:focus-visible,.pdp .pd-slides:focus-visible{outline:2px solid #1c63b8;outline-offset:3px}\n.pdp .pd-row{display:grid;grid-template-columns:56px minmax(0,1fr) max-content;gap:10px;align-items:center;padding:12px 14px;min-height:65px}\n.pdp .pd-mini{display:flex;justify-content:center;align-items:center}\n.pdp .pd-mini img{display:block;flex:none;width:32px;height:35px;object-fit:contain;filter:drop-shadow(0 3px 2px #16233f15)}\n.pdp .pd-mini img+img{margin-left:-11px}\n.pdp .pd-mini img:only-child{width:39px;height:39px}\n.pdp .pd-trio .pd-mini img{width:27px}\n.pdp .pd-title,.pdp .pd-cost{display:grid;gap:2px;font-size:13px;font-weight:500;line-height:1.25;color:#314258}\n.pdp .pd-cost{text-align:right;white-space:nowrap;align-self:center}\n.pdp .pd-cost del{font-size:12px;color:#516176}\n.pdp .pd-title b,.pdp .pd-cost b{color:#101c2d;font-weight:700;font-size:16px}\n.pdp .pd-trio{margin-top:7px}\n.pdp .pd-flag{position:absolute;right:13px;top:-11px;padding:4px 10px 5px;background:#b62d35;color:#fff;border-radius:7px;font:700 10px/1.2 ZNGHKMontserrat,sans-serif;text-transform:uppercase;letter-spacing:.045em}\n.pdp .pd-trio .pd-row{padding-top:17px}\n.pdp .pd-freeship{display:flex;gap:9px;align-items:center;background:white;border-radius:0 0 15px 15px;padding:11px 14px;font-size:13px;line-height:1.35;font-weight:700}\n.pdp .pd-order svg{width:20px;height:20px;fill:none;stroke:currentColor;stroke-width:1.65;stroke-linecap:round;stroke-linejoin:round;flex:none}\n.pdp .pd-buy{width:100%;padding:0 12px;min-height:58px;background:#16233f;color:#fff;font:700 15px/1.3 ZNGHKMontserrat,sans-serif;letter-spacing:.045em;text-transform:uppercase;text-align:center;cursor:pointer;border:none;border-radius:100px;box-shadow:0 9px 22px #17294725;margin:15px 0 0;transition:background .18s}\n.pdp .pd-buy:hover{background:#284570}\n.pdp .pd-trust{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:7px;margin:22px 0 0}\n.pdp .pd-trust span{display:flex;flex-direction:column;align-items:center;gap:6px;max-width:100px;margin:auto;text-align:center;font-size:12px;line-height:1.28;color:#4b5a72}\n.pdp .pd-trust svg{color:#16233f}\n@media(min-width:881px) and (max-width:1120px){\n  .pdp .pd-grid{grid-template-columns:1fr 1fr}\n  .pdp .pd-order{padding:26px 15px 20px}\n  .pdp .pd-row{padding-inline:10px;gap:6px}\n}\n@media(max-width:880px){\n  .pdp{padding:22px 20px 46px;background:#edf3fa}\n  .pdp .pd-grid{grid-template-columns:1fr;gap:20px;max-width:570px}\n  .pdp .pd-gallery{position:static}\n  .pdp .pd-frame{padding:10px;border-radius:18px}\n  .pdp .pd-slides{border-radius:13px}\n  .pdp .pd-thumbs{gap:7px;margin-top:10px}\n  .pdp .pd-thumbs button{border-radius:9px;width:calc((100% - 28px)/5)}\n  .pdp .pd-caption{font-size:12px;gap:9px}\n  .pdp .pd-caption img{width:25px;height:25px}\n  .pdp .pd-info h1{font-size:clamp(26px,7vw,39px);margin:14px 0}\n  .pdp .pd-points{gap:9px;margin-bottom:24px}\n  .pdp .pd-points li{font-size:14px;line-height:1.3}\n  .pdp .pd-points li:before{width:21px;height:21px}\n  .pdp .pd-order{padding:29px 15px 19px}\n  .pdp .pd-row{grid-template-columns:44px minmax(0,1fr) max-content;gap:8px;padding:11px 10px}\n  .pdp .pd-title b,.pdp .pd-cost b{font-size:15px}\n  .pdp .pd-title,.pdp .pd-cost,.pdp .pd-freeship{font-size:12px}\n  .pdp .pd-mini img,.pdp .pd-trio .pd-mini img{width:22px}\n  .pdp .pd-mini img:only-child{width:32px}\n  .pdp .pd-mini img+img{margin-left:-7px}\n  .pdp .pd-trust span{font-size:11px}\n}\n@media(max-width:365px){\n  .pdp{padding-inline:13px}\n  .pdp .pd-order{padding-inline:10px}\n  .pdp .pd-row{gap:5px;padding-inline:8px}\n  .pdp .pd-freeship{padding-inline:9px}\n  .pdp .pd-caption{font-size:11px}\n}\n\n#ingredients .ingredients{grid-template-columns:repeat(3,minmax(0,1fr));gap:20px}\n#ingredients .ingredients article{border-radius:20px;box-shadow:none;background:white;border:1px solid #dfe7ef}\n#ingredients .photo{aspect-ratio:1.72}\n#ingredients h3{margin:0 0 7px;font:800 clamp(16px,1.37vw,19px)/1.22 var(--heading);letter-spacing:-.025em}\n#ingredients .ingredients p{font-size:16px;line-height:1.5;color:#48576d}\n.blueLine{font-size:15px;line-height:1.58;margin:21px 0 0}\n#tallow{background:#edf3fa;padding-block:58px}\n#tallow .two{grid-template-columns:repeat(2,minmax(0,1fr));gap:clamp(34px,4.2vw,70px)}\n#tallow h2{font-size:clamp(32px,3vw,44px);line-height:1.13;letter-spacing:-.045em}\n#tallow p{font-size:16px;line-height:1.58;color:#4b5c72;margin-top:16px}\n#tallow strong,.blueLine b{color:var(--ink);font-weight:700}\n.whyTeam{display:flex;align-items:center;gap:12px;margin:17px 0}\n.whyTeam>span{display:grid;place-items:center;width:49px;aspect-ratio:1;border-radius:100%;font:700 7px var(--heading);letter-spacing:.03em;background:var(--ink);color:#fff}\n.whyTeam small{display:block;color:#4879ae;font:700 12px/1.5 var(--heading);letter-spacing:.11em;text-transform:uppercase;margin-top:3px}\n.whyPoints{list-style:none;padding:17px 18px;display:grid;gap:11px;margin:18px 0 0;background:white;border:1px solid var(--line);border-radius:17px;font-size:15px;font-weight:700;line-height:1.45}\n.whyPoints li{display:flex;align-items:baseline;gap:11px}\n.whyPoints li:before{content:'✓';background:#15243e;color:white;display:grid;place-items:center;flex:none;width:19px;height:19px;font:700 12px/1 Arial,sans-serif;border-radius:50%}\n#tallow .originPhoto{aspect-ratio:1;border-radius:26px;margin:0;position:relative}\n#tallow .originPhoto img{display:block}\n#tallow .originPhoto small{position:absolute;bottom:15px;left:15px;padding:5px 11px;background:#0e1e35d6;color:white;font-size:12px;border-radius:24px}\n@media(max-width:900px){#tallow .two{grid-template-columns:1fr;gap:24px}#tallow .originPhoto{margin:auto;max-width:640px}#ingredients .ingredients{gap:12px}#ingredients h3{font-size:17px}}\n@media(max-width:700px){#ingredients .ingredients{display:grid;grid-template-columns:1fr;padding:0;margin:20px auto 0;overflow:visible;width:100%;max-width:480px;gap:20px}#ingredients .ingredients article{width:100%;max-width:none}#ingredients h3{font-size:19px}#tallow{padding-block:42px}#tallow p{line-height:1.52}.whyTeam{font-size:15px}.whyPoints{padding:15px 13px}.whyTeam>span{width:44px}}\n\n:host{--blue:#366c9f;--muted:#41526a}\nem{font-family:var(--heading);color:var(--blue)}\n.promo{padding:9px 10px;letter-spacing:.025em;font-size:13px}\n#pdp.pdp{padding:46px 0 42px;background:radial-gradient(ellipse at 68% 32%,#fff 0%,transparent 65%),linear-gradient(125deg,#dfedf9,#f1f7fc)}\n#pdp .pd-grid{width:var(--wide);grid-template-columns:1fr 1fr;grid-template-areas:'intro photo' 'details photo' 'buy photo';gap:0 clamp(30px,5vw,68px);align-items:center}\n.hello{grid-area:intro;align-self:end}\n.tagline{font:700 12px/1.35 var(--heading);letter-spacing:.13em;color:#305e8c;margin-bottom:12px}\n#pdp h1{font:800 clamp(38px,4vw,55px)/1.07 var(--heading);letter-spacing:-.043em;text-wrap:balance}\n#pdp h1 em{display:block}\n.hello p,.offerText p,.storyCopy p{font-size:clamp(16px,1.3vw,18px);line-height:1.55;margin-top:16px}\n:is(.hello,.storyCopy,.offerText) p :is(strong,b){color:var(--ink)}\n#pdp .pd-points{grid-area:details;gap:12px;margin:22px 0}\n#pdp .pd-points li{font-size:16px;line-height:1.45}\n#pdp .pd-points li:before{background-color:white}\n#pdp .pd-gallery{grid-area:photo;position:relative;top:0;width:100%;margin:auto}\n#pdp .pd-frame{padding:0;overflow:hidden;border:0;border-radius:26px}\n#pdp .pd-slide{aspect-ratio:1.09}\n#pdp .pd-slide video{object-fit:contain;background:#142039}\n#pdp .pd-thumbs{justify-content:center;gap:10px}\n#pdp .pd-thumbs button{max-width:76px;border-radius:13px;transition:opacity .2s,transform .28s}\n#pdp .pd-thumbs button:hover{transform:translateY(-2px)}\n.start{grid-area:buy;align-self:start;display:grid;max-width:480px}\n.buyline{display:flex;align-items:center;justify-content:space-between;gap:12px;line-height:1.28;font-size:15px;margin-bottom:12px}\n.buyline strong{font:700 24px/1 var(--heading);letter-spacing:-.04em;white-space:nowrap}\n.primary.cta{font:700 17px/1.3 var(--heading);letter-spacing:0;text-transform:none;background:#142746;box-shadow:0 10px 24px #16233f21}\n.primary.cta:hover{background:#284570}\n.screenPlay,.textAction{display:inline-flex;font-weight:700;font-size:16px;gap:10px;align-items:center;justify-content:center;justify-self:center;min-height:44px;margin-top:10px}\n.screenPlay span:last-child{font-size:13px;color:#41546d}\n.playIcon{flex:none;background:var(--ink);color:white;display:grid;place-items:center;border-radius:50%;width:32px;height:32px}\n.playIcon svg{width:57%;height:57%}\n.safe{background:#162b48;color:white}\n.safe .frame,.safe .frame>*{display:flex;justify-content:center;align-items:center;gap:clamp(24px,6vw,80px)}\n.safe .frame{min-height:70px;font-size:15px;padding:14px 0;font-weight:700}\n.safe .frame>*{gap:9px}\n.safe .ic{color:#bbddff}\n.safe a:hover,.screenPlay:hover,.textAction:hover{text-decoration:underline;text-underline-offset:4px}\n#use h2,#care h2,.offerText h2{text-wrap:balance;font-size:clamp(30px,3.15vw,42px);line-height:1.12}\n.steps{margin-top:22px;display:grid;gap:13px;font-size:16px}\n.steps>div{display:flex;gap:15px;align-items:baseline}\n.steps b{font:700 14px/1 var(--heading);color:var(--blue)}\n.demoTile{position:relative;border-radius:26px;overflow:hidden;aspect-ratio:1;isolation:isolate;background:#deeafa}\n.demoTile>img{width:100%;height:100%;object-fit:cover;transition:transform .65s}\n.demoTile:hover img{transform:scale(1.035)}\n.demoTile:after{content:'';position:absolute;inset:40% 0 0;background:linear-gradient(transparent,#0b203cef);pointer-events:none}\n.demoTile button{position:absolute;inset:0;display:flex;gap:16px;align-items:flex-end;text-align:left;justify-content:flex-start;padding:clamp(20px,3vw,36px);color:white;z-index:1;font:700 clamp(19px,2vw,25px)/1.18 var(--heading);letter-spacing:-.025em}\n.demoTile button:focus-visible{outline-offset:-6px}\n.demoTile small{font:500 15px/1.3 ZNGHKManrope,sans-serif;letter-spacing:0;display:block;margin-top:6px}\n.demoTile .playIcon{width:56px;height:56px;background:white;color:#162b48}\n#tallow .videoBlock{aspect-ratio:1.2}\n#why,#guarantee{scroll-margin-top:82px}\n#tallow .textAction{color:#1d548c;margin-top:14px}\n#ingredients .ingredients{margin-top:25px}\n#care{background:#162b48;color:white}\n#care .tagline,#care h2 em{color:#a1cdf9}\n#care p,#care small{color:#e1ebf6}\n#care .tip{margin-top:22px;padding-left:17px;border-left:2px solid #a1cdf9}\n#care .tip p{margin:5px 0 0;font-size:16px}\n#care small{display:block;text-align:center;margin-top:10px}\n#care .comparePic{border-radius:22px}\n#picks{padding:54px 0;background:#f0f6fc}\n#picks .two{grid-template-columns:.94fr 1.06fr;gap:clamp(26px,4vw,56px)}\n.boxInfo{display:flex;align-items:center;gap:18px;margin-top:26px;line-height:1.6;font-size:14px}\n.boxInfo b{display:block;font:700 18px/1.35 var(--heading);margin-bottom:5px}\n.boxInfo .originPhoto{position:relative;width:132px;aspect-ratio:1;border-radius:15px;flex:none}\n.boxInfo small{position:absolute;inset:auto 0 0;background:#102441df;font-size:10px;color:white;text-align:center;padding:5px}\n#pd-order{padding:22px;scroll-margin-top:75px}\n#pd-order .pd-legend{font-size:16px;margin:0 0 18px}\n#pd-order .pd-trust{margin-top:15px}\n#pd-order .pd-title b,#pd-order .pd-cost b{font-size:18px}\n#pd-order .pd-title,#pd-order .pd-freeship{font-size:14px}\n#pd-order .pd-flag{background:#165648;font-size:11px;top:-12px}\n#pd-order .pd-pack{background:#fff;border-color:#ccd9e5}\n#pd-order .pd-chosen{background:#e5f1fc;border-color:#35618b}\n#pd-order .pd-freeship{color:#135444;font-weight:700;border-radius:0 0 15px 15px;background:#eff8f2}\n#pd-order .pd-buy{text-transform:none;letter-spacing:0;margin:0;min-height:54px;font-size:16px}\n#freight{font-size:14px;text-align:center;line-height:1.45;color:#354861;padding:13px 0}\n#guarantee{border-radius:20px;margin-top:28px;padding:23px;background:#fff;display:flex;gap:17px}\n#guarantee h3{margin:0 0 6px;font-size:19px}\n#guarantee p{font-size:15px}\n#guarantee a{text-decoration:underline;text-underline-offset:3px}\n#guarantee svg{width:30px;height:30px;color:#276b56}\n.endAction{text-align:center;background:white;padding:0 20px 55px}\n#questions{padding-bottom:30px}\n#basket .smallprint{color:#405470}\n@media(min-width:881px) and (max-width:1080px){#pdp .pd-points li{font-size:15px}#pd-order{padding:18px 12px}.boxInfo .originPhoto{width:110px}}\n@media(max-width:880px){\n#pdp .pd-grid{grid-template-columns:100%;grid-template-areas:'intro' 'photo' 'buy' 'details';gap:16px;max-width:580px}\n#pdp.pdp{padding:24px 0}\n#pdp .pd-gallery{max-width:510px;display:flex;align-items:center;gap:10px}\n#pdp .pd-frame{flex:1;min-width:0;border-radius:18px}\n#pdp .pd-slide{aspect-ratio:1.12}\n#pdp .pd-thumbs{flex-direction:column;gap:6px;margin:0;width:13.6%;flex:none}\n#pdp .pd-thumbs button{width:100%;border-radius:9px}\n#pdp .pd-movie:before{width:50%}\n.start{max-width:none}\n#pdp .pd-points{margin:0;gap:10px}\n#pdp h1{font-size:clamp(30px,8.35vw,41px)}\n.hello p{margin-top:11px;font-size:16px;line-height:1.45}\n.tagline{font-size:11px;margin-bottom:8px}\n.safe .frame{flex-wrap:wrap;gap:12px 20px;font-size:14px}\n#use .two,#tallow .two,#care .two,#picks .two{grid-template-columns:100%;max-width:580px;gap:24px}\n#tallow .copyStory{grid-row:1}\n#tallow .videoBlock,.demoTile{aspect-ratio:1.25}\n.demoTile .playIcon{width:46px;height:46px}\n.demoTile button{gap:12px}\n#picks{padding:38px 0}\n#guarantee{max-width:580px}\n#pd-order{padding:19px 14px}\n}\n@media(max-width:600px){\n.promo{font-size:11px;padding:7px;letter-spacing:0}\n#pdp.pdp{padding:14px 0 20px}\n#pdp .pd-grid{gap:11px}\n#pdp .pd-gallery{max-width:320px;margin-inline:auto;width:100%}\n#pdp .pd-slide{aspect-ratio:1.27}\n#pdp .pd-slide :is(img,video){object-fit:contain}\n#pdp h1{font-size:clamp(28px,7vw,37px)}\n.hello p{margin-top:8px}\n#pdp .pd-points li{font-size:15px}\n.buyline{font-size:14px;margin-bottom:10px}.buyline strong{font-size:22px}\n.screenPlay{margin-top:7px;font-size:15px;gap:9px}\n.primary.cta{min-height:51px;font-size:16px}\n.safe .frame{font-size:13px;gap:10px 15px}\n.safe .frame>*{gap:6px}\n.safe .ic{width:17px;height:17px}\n.area,#tallow{padding-block:36px}\n#use h2,#care h2,#tallow h2,.offerText h2{font-size:28px}\n#pd-order .pd-title b,#pd-order .pd-cost b{font-size:16px}\n#pd-order .pd-title,#pd-order .pd-freeship,#freight{font-size:13px}\n#pd-order .pd-buy{font-size:15px}\n#guarantee{padding:17px;gap:10px}\n#guarantee svg{width:22px;height:22px}\n.boxInfo{margin-top:17px;gap:13px}\n.boxInfo .originPhoto{width:108px}\n.boxInfo b{font-size:16px}\n.boxInfo span{font-size:13px}\n}\n@media(max-width:360px){\n:host{--wide:calc(100% - 28px)}\n.promo{font-size:10.5px}\n.hello p{font-size:15px}\n#pdp h1{font-size:28px}\n#pdp .pd-grid{gap:11px}\n#pd-order{padding:16px 9px}\n#pd-order .pd-title b,#pd-order .pd-cost b{font-size:14px}\n#pd-order .pd-title,#pd-order .pd-freeship{font-size:12px}\n#pd-order .pd-buy{font-size:14px}\n#guarantee svg{display:none}\n}\n#pdp h1{letter-spacing:-.028em;-webkit-text-stroke:0}\nh2,#tallow h2{letter-spacing:-.023em;-webkit-text-stroke:0}\n#pd-order .pd-buy{letter-spacing:-.01em}\n.pdp .pd-slide small{font-size:11px}\n@media(max-width:360px){.primary.cta{padding-inline:13px;font-size:15px}#pdp h1{letter-spacing:-.02em}}\n</style>\n<svg style=\"position:absolute;width:0;height:0;overflow:hidden\" aria-hidden=\"true\" xmlns=\"http://www.w3.org/2000/svg\"><defs>\n<symbol id=\"bag\" viewBox=\"0 0 24 24\"><path d=\"M5 8h14l-1 13H6L5 8Zm4 2V6a3 3 0 0 1 6 0v4\"/></symbol>\n<symbol id=\"phone\" viewBox=\"0 0 24 24\"><path d=\"M5 3h4l2 5-2.5 2a15 15 0 0 0 5.5 5.5l2-2.5 5 2v4a2 2 0 0 1-2 2A17 17 0 0 1 3 5a2 2 0 0 1 2-2Z\"/></symbol>\n<symbol id=\"check\" viewBox=\"0 0 24 24\"><path d=\"M12 2 3 6v5q0 7 9 11 9-4 9-11V6Z\"/><path d=\"m8 12 3 3 5-6\"/></symbol>\n<symbol id=\"truck\" viewBox=\"0 0 24 24\"><path d=\"M5 18H2V5h13v13H9m6-10h4l3 5v5h-1m-6 0h2m-2-5h7\"/><circle cx=\"7\" cy=\"18\" r=\"2\"/><circle cx=\"19\" cy=\"18\" r=\"2\"/></symbol>\n<symbol id=\"drop\" viewBox=\"0 0 24 24\"><path d=\"M12 2C10 6 5 10 5 15a7 7 0 0 0 14 0c0-5-5-9-7-13Z\"/><path d=\"M9 15q0 2 2 3\"/></symbol>\n<symbol id=\"sun\" viewBox=\"0 0 24 24\"><circle cx=\"12\" cy=\"12\" r=\"5\"/><path d=\"M2 12H0m24 0h-2M12 0v2m0 20v2M4 4l1 1m14 14 1 1M4 20l1-1M19 5l1-1\"/></symbol>\n<symbol id=\"lab\" viewBox=\"0 0 24 24\"><path d=\"M8 3h8m-6 0v6L4 20q0 1 1 1h14q1 0 1-1L14 9V3M8 14h8\"/></symbol>\n<symbol id=\"jar\" viewBox=\"0 0 24 24\"><rect x=\"4\" y=\"4\" width=\"16\" height=\"4\" rx=\"1\"/><rect x=\"3\" y=\"9\" width=\"18\" height=\"12\" rx=\"3\"/><path d=\"M3 13h18M3 17h18\"/></symbol>\n<symbol id=\"chev\" viewBox=\"0 0 24 24\"><path d=\"M4 12h16m-7-7 7 7-7 7\"/></symbol>\n<symbol id=\"close\" viewBox=\"0 0 24 24\"><path d=\"M5 5l14 14M19 5 5 19\"/></symbol>\n</defs></svg>\n<div id=\"home\"></div>\n<a class=\"promo\" href=\"#picks\">3 броя за 37,90 € · Безплатна доставка</a>\n<div class=\"topnav\">\n <header class=\"frame\"><button class=\"toggle\" aria-label=\"Отвори менюто\" data-open=\"menu\"><svg class=\"ic\" viewBox=\"0 0 24 24\"><path d=\"M4 7h16M4 12h16M4 17h16\"/></svg></button>\n <a href=\"#home\" class=\"brand\" aria-label=\"Здравец Натура, начало\">ЗДРАВЕЦ</a>\n <nav><a class=\"tab\" href=\"#picks\">Коледна оферта</a><a href=\"#product\">Балсамът</a><a href=\"#use\">Употреба</a><a href=\"#ingredients\">Съставки</a><a href=\"#tallow\">Защо лой?</a><a href=\"#contact\">Контакт</a></nav>\n <div class=\"icons\"><a href=\"tel:+359988880507\" aria-label=\"Обади ни се\"><svg aria-hidden=\"true\" class=\"ic\"><use href=\"#phone\"/></svg></a><button type=\"button\" aria-label=\"Отвори количката\" data-open=\"basket\"><svg aria-hidden=\"true\" class=\"ic\"><use href=\"#bag\"/></svg><b class=\"count\">0</b></button></div></header>\n</div>\n\n<main>\n<section id=\"pdp\" class=\"pdp\" data-step=\"1\">\n <div class=\"pd-grid\">\n  <div class=\"hello\">\n   <div class=\"tagline\">GHK-Cu &nbsp; / &nbsp; ТЕЛЕШКА ЛОЙ И МЕД</div>\n   <h1>Подхранващ балсам за <em>по-мека кожа</em></h1>\n   <p>С разбита <strong>телешка лой, пчелен мед и GHK-Cu</strong>. За ежедневна грижа и хидратация на здрава кожа.</p>\n  </div>\n  <div class=\"pd-gallery\" role=\"region\" aria-label=\"Галерия на балсама\">\n    <div class=\"pd-frame\">\n      <div class=\"pd-slides\" tabindex=\"0\" aria-label=\"Снимки и видео. Използвай стрелките за прелистване.\">\n        <div class=\"pd-slide\"><img fetchpriority=\"high\" src=\"https://cdn.jsdelivr.net/gh/mitko0oy-jpg/Mitko@f693e2666139f418a7fed9b8aa603edcb065a1bc/landing/zdravets/ghk-winter/media/hero.webp\" alt=\"Разбит балсам GHK-Cu на Здравец Натура в стъклено бурканче\"></div>\n        <div class=\"pd-slide\"><img decoding=\"async\" src=\"https://cdn.jsdelivr.net/gh/mitko0oy-jpg/Mitko@a457aae587442b40612b8f5bad2e2a5e15dc31c1/landing/zdravets/ghk-premium/media/life-ghk.webp\" alt=\"Малко количество от балсама на върха на пръста\"></div>\n        <div class=\"pd-slide\"><video muted loop playsinline controls preload=\"none\" poster=\"https://cdn.jsdelivr.net/gh/mitko0oy-jpg/Mitko@a457aae587442b40612b8f5bad2e2a5e15dc31c1/landing/zdravets/ghk-premium/media/apply.webp\" src=\"https://cdn.jsdelivr.net/gh/mitko0oy-jpg/Mitko@a457aae587442b40612b8f5bad2e2a5e15dc31c1/landing/zdravets/ghk-premium/media/apply.mp4\" aria-label=\"Как да нанесеш балсама на бузите\"></video></div>\n        <div class=\"pd-slide\"><img decoding=\"async\" src=\"https://cdn.jsdelivr.net/gh/mitko0oy-jpg/Mitko@a457aae587442b40612b8f5bad2e2a5e15dc31c1/landing/zdravets/ghk-premium/media/macro.webp\" alt=\"Пухкавата текстура на синия балсам отблизо\"></div>\n        <div class=\"pd-slide\"><video muted loop playsinline controls preload=\"none\" poster=\"https://cdn.jsdelivr.net/gh/mitko0oy-jpg/Mitko@a457aae587442b40612b8f5bad2e2a5e15dc31c1/landing/zdravets/ghk-premium/media/mixing.webp\" src=\"https://cdn.jsdelivr.net/gh/mitko0oy-jpg/Mitko@a457aae587442b40612b8f5bad2e2a5e15dc31c1/landing/zdravets/ghk-premium/media/mixing.mp4\" aria-label=\"Илюстрация на разбиването на балсама\"></video><small>3D илюстрация на разбиването</small></div>\n      </div>\n    </div>\n    <div class=\"pd-thumbs\" aria-label=\"Избери снимка или видео\">\n      <button type=\"button\" aria-label=\"Балсам GHK-Cu\" aria-pressed=\"true\"><img decoding=\"async\" src=\"https://cdn.jsdelivr.net/gh/mitko0oy-jpg/Mitko@f693e2666139f418a7fed9b8aa603edcb065a1bc/landing/zdravets/ghk-winter/media/hero.webp\" alt=\"\"></button>\n      <button type=\"button\" aria-label=\"Колко да загребеш\" aria-pressed=\"false\"><img decoding=\"async\" src=\"https://cdn.jsdelivr.net/gh/mitko0oy-jpg/Mitko@a457aae587442b40612b8f5bad2e2a5e15dc31c1/landing/zdravets/ghk-premium/media/life-ghk.webp\" alt=\"\"></button>\n      <button type=\"button\" class=\"pd-movie\" aria-label=\"Видео с нанасяне\" aria-pressed=\"false\"><img decoding=\"async\" src=\"https://cdn.jsdelivr.net/gh/mitko0oy-jpg/Mitko@a457aae587442b40612b8f5bad2e2a5e15dc31c1/landing/zdravets/ghk-premium/media/apply.webp\" alt=\"\"></button>\n      <button type=\"button\" aria-label=\"Текстура отблизо\" aria-pressed=\"false\"><img decoding=\"async\" src=\"https://cdn.jsdelivr.net/gh/mitko0oy-jpg/Mitko@a457aae587442b40612b8f5bad2e2a5e15dc31c1/landing/zdravets/ghk-premium/media/macro.webp\" alt=\"\"></button>\n      <button type=\"button\" class=\"pd-movie\" aria-label=\"Видео с разбиване\" aria-pressed=\"false\"><img decoding=\"async\" src=\"https://cdn.jsdelivr.net/gh/mitko0oy-jpg/Mitko@a457aae587442b40612b8f5bad2e2a5e15dc31c1/landing/zdravets/ghk-premium/media/mixing.webp\" alt=\"\"></button>\n    </div>\n  </div>\n  <div class=\"start\">\n   <div class=\"buyline\"><span id=\"topSize\">Стъклено бурканче · 60 г</span><strong id=\"topPrice\">17,90 €</strong></div>\n   <a class=\"cta primary\" href=\"#picks\"><span>Виж цените и поръчай</span><svg aria-hidden=\"true\" class=\"ic\"><use href=\"#chev\"/></svg></a>\n   <button type=\"button\" data-open=\"film\" class=\"screenPlay\"><span aria-hidden=\"true\" class=\"playIcon\"><svg viewBox=\"0 0 24 24\"><path fill=\"currentColor\" d=\"M7 4L20 12 7 20Z\"/></svg></span>Виж как се нанася <span>0:46</span></button>\n  </div>\n  <ul class=\"pd-points\" data-step=\"2\">\n   <li>Подпомага хидратацията и подхранването на кожата.</li>\n   <li>Разбита текстура, която се нанася на тънък слой.</li>\n   <li>За грижа за лицето, ръцете и тялото.</li>\n  </ul>\n </div>\n</section>\n<div class=\"safe\" data-step=\"3\"><div class=\"frame\"><span><svg class=\"ic\" aria-hidden=\"true\"><use href=\"#truck\"/></svg>Плащаш при получаване</span><a href=\"#guarantee\"><svg class=\"ic\" aria-hidden=\"true\"><use href=\"#check\"/></svg>30 дни за връщане</a><a href=\"tel:+359988880507\"><svg class=\"ic\" aria-hidden=\"true\"><use href=\"#phone\"/></svg>0988 88 05 07</a></div></div>\n<div id=\"shared\">\n<section class=\"area white\" id=\"use\">\n <div class=\"frame two\">\n  <div class=\"storyCopy\">\n   <div class=\"tagline\">СЛЕД МИЕНЕ И В СТУДА</div>\n   <h2 data-step=\"4\">Подсушаваш ръцете си. <em>Свиваш пръсти и кожата опъва.</em></h2>\n   <p data-step=\"5\">Топлата вода и сапунът отмиват част от мазнините, които пазят кожата. В студено и сухо време тя губи влага още по-лесно.</p>\n   <p><b>Кога да нанесеш балсама?</b> След измиване и подсушаване. Нанасяй само върху здрава кожа; не върху наранена или прекомерно суха кожа.</p>\n   <div data-step=\"6\" class=\"steps\">\n    <div><b>01</b><span>Вземи колкото грахово зърно с чист и сух пръст. За малък участък започни с по-малко.</span></div>\n    <div><b>02</b><span>Затопли балсама между пръстите си, докато омекне.</span></div>\n    <div><b>03</b><span>Разнеси го на тънък слой само там, където усещаш сухота.</span></div>\n   </div>\n  </div>\n  <div class=\"demoTile\">\n   <img loading=\"lazy\" src=\"https://cdn.jsdelivr.net/gh/mitko0oy-jpg/Mitko@a457aae587442b40612b8f5bad2e2a5e15dc31c1/landing/zdravets/ghk-premium/media/life-ghk.webp\" alt=\"Количество от синия балсам върху пръста\">\n   <h2><button type=\"button\" data-open=\"film\"><span aria-hidden=\"true\" class=\"playIcon\"><svg viewBox=\"0 0 24 24\"><path fill=\"currentColor\" d=\"M7 4L20 12 7 20Z\"/></svg></span><span>От бурканчето до кожата<small>Гледай видеото · 46 сек.</small></span></button></h2>\n  </div>\n </div>\n</section>\n<section class=\"area\" id=\"tallow\"><div class=\"frame two\">\n <div class=\"videoBlock\"><video autoplay muted loop playsinline preload=\"none\" src=\"https://cdn.jsdelivr.net/gh/mitko0oy-jpg/Mitko@a457aae587442b40612b8f5bad2e2a5e15dc31c1/landing/zdravets/ghk-premium/media/mixing.mp4\" poster=\"https://cdn.jsdelivr.net/gh/mitko0oy-jpg/Mitko@a457aae587442b40612b8f5bad2e2a5e15dc31c1/landing/zdravets/ghk-premium/media/mixing.webp\" aria-label=\"Илюстрация на разбиване в промишлен смесител\"></video><button class=\"pause\" aria-label=\"Спри движението\">Ⅱ</button><span class=\"label1\"><b>60 г</b> в стъклено<br>бурканче</span><span class=\"label2\">3D илюстрация</span></div>\n <div class=\"copyStory\" id=\"why\">\n  <div class=\"tagline\">ТЕКСТУРАТА</div>\n  <h2>Телешка лой? <em>Няма ли да ми е мазно?</em></h2>\n  <p>Ако сложиш колкото от обичайния си крем, може да остане блясък. Разбиваме лойта, за да стане пухкава и да можеш да загребеш съвсем малко.</p>\n  <p><strong>За ръцете има лесен трик.</strong> Сложи малко върху кокалчетата и разтрий ръцете си с опакото една в друга. Така дланите остават чисти и можеш да хванеш телефона си.</p>\n  <p>Ако усещаш мазен слой, попий излишъка с кърпичка. Следващия път използвай по-малко.</p>\n  <a class=\"textAction\" href=\"#picks\">Виж цената за 60 г <svg aria-hidden=\"true\" class=\"ic\"><use href=\"#chev\"/></svg></a>\n </div>\n</div></section>\n<section class=\"area white\" id=\"ingredients\"><div class=\"frame\"><div class=\"cap\">ОСНОВНИ СЪСТАВКИ</div><h2>Какво има <em>в бурканчето?</em></h2>\n<div class=\"ingredients\"><article><div class=\"photo part0\"><span>01</span></div><div><h3>Разбита телешка лой</h3><p>Омекотява загрубелите места и оставя тънък слой, който забавя загубата на влага.</p></div></article><article><div class=\"photo part2\"><span>02</span></div><div><h3>Меден пептид GHK-Cu</h3><p>Пептид от три аминокиселини, свързан с меден йон. Използва се в козметиката за по-гладък и равномерен вид на кожата.</p></div></article><article><div class=\"photo part1\"><span>03</span></div><div><h3>Пчелен мед</h3><p>Привлича вода и помага на повърхността на кожата да задържи влагата.</p></div></article></div>\n<p class=\"blueLine\"><b>Защо балсамът е син?</b> В състава му има и метиленово синьо, което му придава характерния цвят. Пълният състав е на опаковката.</p></div></section>\n<section class=\"area\" id=\"care\" data-step=\"7\"><div class=\"frame two\">\n <div class=\"storyCopy\">\n  <div class=\"tagline\">КАКВО ДА ОЧАКВАШ</div>\n  <h2>Как да усетиш <em>разликата?</em></h2>\n  <p>След нанасяне прокарай пръст по кокалчетата. Усещаш ли по-малко грапавини? Свий пръстите си. Ако кожата вече не опъва, количеството е достатъчно.</p>\n  <div class=\"tip\" data-step=\"8\"><b>А след следващото миене?</b><p>При миене част от балсама се отмива. Ако кожата пак опъва, нанеси малко само там. Дръж бурканчето до кърпата, за да ти е подръка.</p></div>\n </div>\n <div class=\"comparison\"><div class=\"comparePic\"><img loading=\"lazy\" src=\"https://cdn.jsdelivr.net/gh/mitko0oy-jpg/Mitko@a457aae587442b40612b8f5bad2e2a5e15dc31c1/landing/zdravets/ghk-premium/media/moisturized.webp\" alt=\"Илюстрация на по-гладка кожа\"><img class=\"dry\" loading=\"lazy\" src=\"https://cdn.jsdelivr.net/gh/mitko0oy-jpg/Mitko@a457aae587442b40612b8f5bad2e2a5e15dc31c1/landing/zdravets/ghk-premium/media/before.webp\" alt=\"Илюстрация на суха кожа\"><span class=\"slidebar\"></span><input type=\"range\" min=\"0\" max=\"100\" value=\"48\" aria-label=\"Сравни сухия и хидратирания вид на кожата\"></div><small>Плъзни линията · Илюстрация на суха и овлажнена кожа</small></div>\n</div></section>\n<section id=\"picks\" class=\"area pdp\" data-step=\"9\">\n <div class=\"frame two\">\n  <div class=\"offerText\">\n   <div class=\"tagline\">КОЛЕДНА ОФЕРТА</div>\n   <h2>Колко бурканчета <em>да взема?</em></h2>\n   <p>За първа проба избери <b>1 бурканче от 60 г</b>. Ако искаш да имаш едно вкъщи и едно на работа, двете излизат по <b>13,95 €</b>.</p>\n   <p>С комплект от <b>3 броя за 37,90 €</b> спестяваш <b>15,80 €</b> спрямо три единични по 17,90 €. Доставката е за наша сметка.</p>\n   <div class=\"boxInfo\"><div class=\"originPhoto\"><img loading=\"lazy\" decoding=\"async\" width=\"1254\" height=\"1254\" src=\"https://cdn.jsdelivr.net/gh/mitko0oy-jpg/Mitko@66305543b40986a9d270bb3bf7fdc007e7332a30/landing/zdravets/ghk-winter/media/filling.webp\" alt=\"Илюстрация на пълненето на стъклените бурканчета със син балсам GHK-Cu\"><small>Илюстрация на пълненето</small></div><span><b>Балсам GHK-Cu</b>С телешка лой и пчелен мед<br>60 г в стъклено бурканче</span></div>\n  </div>\n  <div class=\"pd-order\" id=\"pd-order\">\n      <div class=\"pd-legend\">Избери брой бурканчета</div>\n      <div class=\"pd-options\" role=\"radiogroup\" aria-label=\"Брой балсами\">\n        <label class=\"pd-pack\"><input type=\"radio\" name=\"pdp-count\" value=\"1\">\n          <span class=\"pd-row\">\n            <span class=\"pd-mini\" aria-hidden=\"true\"><img src=\"https://cdn.jsdelivr.net/gh/mitko0oy-jpg/Mitko@f693e2666139f418a7fed9b8aa603edcb065a1bc/landing/zdravets/ghk-winter/media/jar.webp\" alt=\"\"></span>\n            <span class=\"pd-title\"><b>1 балсам</b><span>60 г</span></span>\n            <span class=\"pd-cost\"><b>17,90 €</b><del>24,90 €</del></span>\n          </span>\n        </label>\n        <label class=\"pd-pack\"><input type=\"radio\" name=\"pdp-count\" value=\"2\">\n          <span class=\"pd-row\">\n            <span class=\"pd-mini\" aria-hidden=\"true\"><img src=\"https://cdn.jsdelivr.net/gh/mitko0oy-jpg/Mitko@f693e2666139f418a7fed9b8aa603edcb065a1bc/landing/zdravets/ghk-winter/media/jar.webp\" alt=\"\"><img src=\"https://cdn.jsdelivr.net/gh/mitko0oy-jpg/Mitko@f693e2666139f418a7fed9b8aa603edcb065a1bc/landing/zdravets/ghk-winter/media/jar.webp\" alt=\"\"></span>\n            <span class=\"pd-title\"><b>2 балсама</b><span>По 13,95 € за брой</span></span>\n            <span class=\"pd-cost\"><b>27,90 €</b><del>49,80 €</del></span>\n          </span>\n        </label>\n        <label class=\"pd-pack pd-trio\"><input type=\"radio\" name=\"pdp-count\" value=\"3\">\n          <span class=\"pd-flag\">Най-изгодно за брой</span>\n          <span class=\"pd-row\">\n            <span class=\"pd-mini\" aria-hidden=\"true\"><img src=\"https://cdn.jsdelivr.net/gh/mitko0oy-jpg/Mitko@f693e2666139f418a7fed9b8aa603edcb065a1bc/landing/zdravets/ghk-winter/media/jar.webp\" alt=\"\"><img src=\"https://cdn.jsdelivr.net/gh/mitko0oy-jpg/Mitko@f693e2666139f418a7fed9b8aa603edcb065a1bc/landing/zdravets/ghk-winter/media/jar.webp\" alt=\"\"><img src=\"https://cdn.jsdelivr.net/gh/mitko0oy-jpg/Mitko@f693e2666139f418a7fed9b8aa603edcb065a1bc/landing/zdravets/ghk-winter/media/jar.webp\" alt=\"\"></span>\n            <span class=\"pd-title\"><b>3 балсама</b><span>≈ 12,63 € за брой</span></span>\n            <span class=\"pd-cost\"><b>37,90 €</b><del>74,70 €</del></span>\n          </span>\n          <span class=\"pd-freeship\"><svg viewBox=\"0 0 24 24\" aria-hidden=\"true\"><path d=\"M5 18H2V5h13v13H9m6-10h4l3 5v5h-1m-6 0h2m-2-5h7\"/><circle cx=\"7\" cy=\"18\" r=\"2\"/><circle cx=\"19\" cy=\"18\" r=\"2\"/></svg>Безплатно до офис и до адрес</span>\n        </label>\n      </div>\n      <div id=\"freight\" aria-live=\"polite\"></div><button type=\"button\" class=\"pd-buy\">Преглед на поръчката</button>\n      <small style=\"font-size:12px;color:#516176;display:block;text-align:center;margin-top:14px\">Зачеркнатите суми са при цена 24,90 € за брой.</small><div class=\"pd-trust\">\n        <span><svg viewBox=\"0 0 24 24\" aria-hidden=\"true\"><path d=\"M3 7l9-5 9 5v10l-9 5-9-5zM3 7l9 5 9-5m-9 5v10M7 5l9 5v4\"/></svg>Плащаш при получаване</span>\n        <span><svg viewBox=\"0 0 24 24\" aria-hidden=\"true\"><rect x=\"4\" y=\"10\" width=\"16\" height=\"12\" rx=\"3\"/><path d=\"M7 10V7a5 5 0 0 1 10 0v3m-5 4v4\"/></svg>Потвърждение по телефона</span>\n        <span><svg viewBox=\"0 0 24 24\" aria-hidden=\"true\"><circle cx=\"12\" cy=\"12\" r=\"10\"/><path d=\"M7 12l3 3 7-7\"/></svg>30 дни за връщане</span>\n      </div>\n    </div>\n </div>\n <div class=\"frame\" id=\"guarantee\"><svg aria-hidden=\"true\" class=\"ic\"><use href=\"#check\"/></svg><div><h3>Имаш 30 дни да го пробваш.</h3><p>Ако балсамът не ти допадне, обади ни се на <a href=\"tel:+359988880507\">0988 88 05 07</a> до 30 дни от получаването. Ще ти обясним как да го върнеш и да получиш обратно сумата за продукта. <a href=\"dostavka\" target=\"_blank\" rel=\"noopener\">Условия за връщане</a></p></div></div>\n</section>\n<section class=\"area white\" data-step=\"10\" id=\"questions\"><div class=\"slim\"><div class=\"cap\">ЗА БАЛСАМА И ПОРЪЧКАТА</div><h2>Често задавани <em>въпроси</em></h2><div class=\"faq\"><details><summary>Мога ли да го ползвам и на лицето?</summary><p>Можеш да започнеш вечер само върху сухата част на едната буза. Плътният слой може да остави блясък. Ако кожата ти лесно се омазнява или имаш склонност към акне, този плътен балсам може да не ти подхожда за лице.</p></details>\n<details><summary>Оставя ли синьо по кожата и дрехите?</summary><p>По-дебел слой може да остави следа. При първото нанасяне пробвай малко върху ръката. Преди да облечеш светъл пуловер, попий излишъка с бяла кърпичка и провери дали по нея има цвят.</p></details>\n<details><summary>А ако ароматът или текстурата не ми допаднат?</summary><p>Можеш да пробваш балсама и да го върнеш в срок до 30 дни от получаването. Обади се на <a href=\"tel:+359988880507\">0988 88 05 07</a> за указания. Връщаме сумата за продукта до 14 дни след получаването му обратно. <a href=\"https://zdravets.eu/dostavka\">Условия за връщане</a>.</p></details>\n<details><summary>Ако кожата е напукана, мога ли да го ползвам?</summary><p>Нанасяй само върху здрава кожа. Не нанасяй върху наранена, раздразнена или прекомерно суха кожа. При силна или продължителна болка потърси дерматолог.</p></details>\n<details><summary>А ако кожата ми е чувствителна?</summary><p>Прочети състава на опаковката. Избягвай балсама при алергия към пчелен мед или друга съставка. Изпробвай го първо на малък участък от здрава кожа и спри при раздразнение.</p></details>\n<details><summary>Изглажда ли бръчките?</summary><p>Сухата кожа може да изглежда по-гладка, когато е добре овлажнена. За този балсам нямаме данни от изпитване, което да показва, че премахва бръчки.</p></details>\n<details><summary>За колко време стигат 60 г?</summary><p>За сухите места около ноктите използваш съвсем малко. За двете ръце, лактите и коленете ще ти трябва повече. Затова за първа проба препоръчваме едно бурканче. При редовна употреба на няколко места комплектът излиза по-евтино на брой.</p></details>\n<details><summary>Кога ще получа поръчката?</summary><p>След потвърждение по телефона изпращаме до един работен ден. Еконт или Спиди доставят за 1–2 работни дни. За един или два балсама доставката до офис е 4,90 €, а до адрес е 5,90 €. За три балсама доставката е безплатна и до офис, и до адрес. Плащаш при получаване.</p></details></div></div></section>\n<div class=\"endAction\"><a class=\"cta\" href=\"#picks\">Избери количество <svg aria-hidden=\"true\" class=\"ic\"><use href=\"#chev\"/></svg></a></div>\n</div>\n</main>\n<footer id=\"contact\"><div class=\"frame foot\">\n<div><a class=\"brand\" href=\"#home\">ЗДРАВЕЦ</a><p>Разбит балсам с телешка лой, мед и GHK-Cu. За сухата кожа на лицето, ръцете и тялото.</p></div>\n<div><b>Магазин</b><a href=\"#picks\">Коледни оферти</a><a href=\"#product\">Син балсам GHK-Cu</a><a href=\"#ingredients\">Съставки</a></div>\n<div><b>Помощ</b><a href=\"#questions\">Въпроси</a><a href=\"https://zdravets.eu/dostavka\" target=\"_blank\" rel=\"noopener\">Доставка и връщане</a><a href=\"tel:+359988880507\">0988 88 05 07</a></div>\n<div><b>Условия</b><a href=\"https://zdravets.eu/poveritelnost\" target=\"_blank\" rel=\"noopener\">Поверителност</a><a href=\"https://zdravets.eu/obshti-usloviya\" target=\"_blank\" rel=\"noopener\">Общи условия</a><a href=\"https://zdravets.eu/kontakti\" target=\"_blank\" rel=\"noopener\">Контакти</a></div>\n<small>© 2026 Здравец Натура</small></div></footer>\n<div class=\"buybar\" hidden><div class=\"frame\"><b>Син балсам GHK-Cu <span></span></b><button class=\"cta\">Избери комплект</button></div></div>\n<dialog id=\"menu\"><div class=\"dhead\"><b class=\"brand\">ЗДРАВЕЦ</b><button data-close aria-label=\"Затвори менюто\"><svg aria-hidden=\"true\" class=\"ic\"><use href=\"#close\"/></svg></button></div><div class=\"drawer\"><a href=\"#home\">Начало</a><a href=\"#picks\">Коледна оферта</a><a href=\"#product\">Балсамът</a><a href=\"#care\">Ползи</a><a href=\"#ingredients\">Съставки</a><a href=\"#use\">Употреба</a><a href=\"#questions\">Въпроси</a><a href=\"#contact\">Контакт</a></div></dialog>\n<dialog id=\"basket\" aria-label=\"Количка\"><div class=\"dhead\"><h3>Твоята количка</h3><button data-close aria-label=\"Затвори количката\"><svg aria-hidden=\"true\" class=\"ic\"><use href=\"#close\"/></svg></button></div>\n<div id=\"empty\"><p>Количката е празна.</p><a class=\"cta\" href=\"#picks\">Виж комплектите</a></div>\n<div id=\"order\" hidden>\n<div class=\"lineitem\"><img src=\"https://cdn.jsdelivr.net/gh/mitko0oy-jpg/Mitko@f693e2666139f418a7fed9b8aa603edcb065a1bc/landing/zdravets/ghk-winter/media/jar.webp\" alt=\"\"><div><b>Балсам с телешка лой и мед</b><p class=\"basketname\"></p></div><button class=\"remove\" aria-label=\"Премахни продукта\"><svg aria-hidden=\"true\" class=\"ic\"><use href=\"#close\"/></svg></button></div>\n<div class=\"optBtns\" role=\"group\" aria-label=\"Комплект\"><button data-qty=\"1\">1 брой</button><button data-qty=\"2\">2 броя</button><button data-qty=\"3\">3 броя</button></div>\n<p class=\"basketSubtotal\"></p><div class=\"totals\"><div><span>Общо до офис</span><b id=\"office\"></b></div><div><span>Общо до адрес</span><b id=\"address\"></b></div></div>\n<p class=\"smallprint\">На следващата стъпка избираш офис или адрес и потвърждаваш поръчката. Плащаш на куриера.</p>\n<button type=\"button\" id=\"goCheckout\" class=\"cta\">Към поръчката <svg aria-hidden=\"true\" class=\"ic\"><use href=\"#chev\"/></svg></button><button class=\"backlook\" data-close>Продължи разглеждането</button>\n</div></dialog>\n<dialog id=\"film\"><button data-close aria-label=\"Затвори видеото\"><svg aria-hidden=\"true\" class=\"ic\"><use href=\"#close\"/></svg></button><video crossorigin=\"anonymous\" controls playsinline preload=\"none\" poster=\"https://cdn.jsdelivr.net/gh/mitko0oy-jpg/Mitko@f693e2666139f418a7fed9b8aa603edcb065a1bc/landing/zdravets/ghk-winter/media/jar.webp\" src=\"https://cdn.jsdelivr.net/gh/mitko0oy-jpg/Mitko@a457aae587442b40612b8f5bad2e2a5e15dc31c1/landing/zdravets/ghk-premium/media/balm.mp4\"><track kind=\"captions\" label=\"Български\" srclang=\"bg\" src=\"https://cdn.jsdelivr.net/gh/mitko0oy-jpg/Mitko@a457aae587442b40612b8f5bad2e2a5e15dc31c1/landing/zdravets/ghk-premium/media/subtitles.vtt\"></video></dialog>"
  ROOT.classList.add('zn-ghk-winter')
  sheet.textContent+="\n#znl.zn-ghk-winter :is(.sp-drawer,.sp-menu):not(.open){box-shadow:none}"
  product.replaceChildren(sheet,data,mount)
  ;(()=>{
'use strict'
const get=s=>shop.querySelector(s),all=s=>[...shop.querySelectorAll(s)]
const cart=get('#basket'), dock=get('.buybar')
const offer=get('.pd-order'), lead=get('.start'), foot=get('footer')
const log=ev=>{if(typeof mark==='function')mark('ghk_'+ev)}
const nums=[0,1790,2790,3790],ids=[0,10,57,58],price=v=>(v/100).toFixed(2).replace('.',',')+' €'
const noMotion=matchMedia('(prefers-reduced-motion: reduce)'), behavior=()=>noMotion.matches?'instant':'smooth'
const singular=n=>n===1?'балсам':'балсама'
let q=1,inCart=0
function renderCart(){
 get('.count').textContent=countNow+inCart
 get('#empty').hidden=!!inCart
 get('#order').hidden=!inCart
 if(!inCart){get('#goCheckout').removeAttribute('href');return}
 const v=nums[inCart]
 get('.basketname').textContent=inCart+' '+singular(inCart)+' × 60 г   ·   '+price(v)
 all('[data-qty]').forEach(b=>b.setAttribute('aria-pressed',+b.dataset.qty===inCart))
 get('.basketSubtotal').textContent=inCart===3?'Безплатна доставка до офис и до адрес.':'До офис 4,90 € · До адрес 5,90 €'
 get('#office').textContent=price(v+(inCart===3?0:490))
 get('#address').textContent=price(v+(inCart===3?0:590))
 
 const chosen=inCart
 const note=get('#order .smallprint')
 note.textContent='На следващата стъпка избираш офис или адрес и потвърждаваш поръчката. Плащаш на куриера.'
 if(cbReady())Cart.get().then(order=>{
  if(chosen!==inCart)return
  const bill=quoteCart(order.items||[],{store:ids[chosen],qty:1,price:nums[chosen]/100},[])
  if(!bill.prior)return
  get('#office').textContent=fmt(bill.office)
  get('#address').textContent=fmt(bill.address)
  get('.basketSubtotal').textContent='Крайната сума включва и продуктите в количката ти.'
  note.textContent='На следващата стъпка можеш да прегледаш и промениш всички продукти преди потвърждение.'
 })

}
get('#goCheckout').addEventListener('click',async e=>{
 const btn=e.currentTarget
 if(!inCart||busy||btn.disabled)return
 const n=inCart
 log('to_checkout_'+n)
 cart.close()
 await addFlow({store:ids[n],qty:1,go:true,btn,value:nums[n]/100,contentId:'ghk'+n})
})
const badge=ROOT.querySelector('[data-cart-count]')
if(badge)new MutationObserver(()=>{get('.count').textContent=countNow+inCart}).observe(badge,{childList:true})
shop.addEventListener('close',()=>mount.toggleAttribute('data-modal',!!get('dialog[open]')),true)
new MutationObserver(()=>mount.toggleAttribute('data-modal',!!get('dialog[open]'))).observe(shop,{attributes:true,attributeFilter:['open'],subtree:true})
function pick(n){
 if(![1,2,3].includes(n))return
 q=n
 shop.dispatchEvent(new CustomEvent('zpick',{detail:q}))
 dock.querySelector('button').textContent='Виж офертите'
 dock.querySelector('span').textContent=q+' '+singular(q)+' · '+price(nums[q])
 get('#topSize').textContent=q===1?'Стъклено бурканче · 60 г':q===2?'2 бурканчета × 60 г':'3 × 60 г · Безплатна доставка'
 get('#topPrice').textContent=price(nums[q])
 get('.primary span').textContent=q===3?'Виж офертата за 3 броя':q===2?'Виж офертата за 2 броя':'Виж трите оферти'
 get('#freight').textContent=q===3?'Доставка до офис или адрес · 0,00 €':'Доставка до офис 4,90 € или до адрес 5,90 €'
 get('.pd-buy').textContent='Преглед на поръчката · '+price(nums[q])
 data.textContent=JSON.stringify({opts,sel:'ghk'+q})
 if(/^#product-[123]$/.test(location.hash)&&location.hash!=='#product-'+q)history.replaceState(history.state,'','#product-'+q)
}
function buy(n){pick(n);inCart=q;renderCart();if(!cart.open){log('review_'+q);cart.showModal()}}
api={pick,buy}
all('[data-qty]').forEach(b=>b.onclick=()=>buy(+b.dataset.qty))
get('.remove').onclick=()=>{inCart=0;renderCart()}
all('[data-close]').forEach(b=>b.onclick=()=>b.closest('dialog').close())
all('dialog').forEach(d=>{
 d.addEventListener('click',e=>{if(e.target===d){const r=d.getBoundingClientRect();if(e.clientX<r.x||e.clientX>r.right||e.clientY<r.y||e.clientY>r.bottom)d.close()}})
 d.addEventListener('close',()=>{d.querySelectorAll('video').forEach(v=>v.pause())})
})
all('[data-open]').forEach(btn=>btn.addEventListener('click',()=>{
 const d=shop.getElementById(btn.dataset.open)
 if(d.id==='basket'){if(!inCart && countNow){openCart();return}renderCart()}
 d.showModal()
 if(d.id==='film'){log('video_open');d.querySelector('video').play().catch(()=>{})}
}))
function goTop(){window.scrollTo({top:0,behavior:'instant'})}
document.title='Балсам с телешка лой и мед за суха кожа | Здравец Натура'
function viewOffers(instant){
 const target=matchMedia('(max-width:880px)').matches?offer:get('#picks')
 target.scrollIntoView({block:'start',behavior:instant?'instant':behavior()})
}
function route(instant=false){
 const key=location.hash.slice(1)
 const id=({'bv-offers':'picks','bv-offers-2':'picks','zn-oferti':'picks','price':'picks','bv-formula':'ingredients','bv-sastav':'ingredients','formula':'ingredients','hands':'care','watch':'use','bv-faq':'questions'})[key]||key||'home'
 const match=id.match(/^product(?:-([123]))?$/)
 if(match||id==='home'){
  if(match?.[1])pick(+match[1])
  goTop()
 }else if(id==='picks'||id==='pd-order'){
   if(!instant)log('view_offers')
   viewOffers(instant)
 }else shop.getElementById(id)?.scrollIntoView({behavior:instant?'instant':behavior(),block:'start'})
 updateDock()
}
shop.addEventListener('click',e=>{
 const a=e.target.closest('a[href^="#"]')
 if(!a||e.defaultPrevented||e.metaKey||e.ctrlKey||e.shiftKey||e.altKey||e.button!==0)return
 e.preventDefault()
 a.closest('dialog')?.close()
 if(a.matches('.promo')){pick(3);log('choose_3')}
 let url=a.getAttribute('href')
 if(location.hash!==url)history.pushState(null,'',url)
 route()
})
window.addEventListener('popstate',()=>route(true))
function updateDock(){
 const r=offer.getBoundingClientRect()
 dock.hidden=lead.getBoundingClientRect().bottom>58||(r.top<innerHeight&&r.bottom>54)||foot.getBoundingClientRect().bottom<=innerHeight+6
}
let schedule=0
const check=()=>{if(!schedule)schedule=requestAnimationFrame(()=>{schedule=0;updateDock()})}
window.addEventListener('scroll',check,{passive:true})
window.addEventListener('resize',check)
dock.querySelector('button').onclick=()=>{log('view_offers');viewOffers(false)}
if('IntersectionObserver' in window){
 const seen=new IntersectionObserver(events=>{if(events.some(e=>e.isIntersecting&&e.intersectionRatio>=.3)){log('offer_visible');seen.disconnect()}},{threshold:.3})
 seen.observe(offer)
}
get('.comparePic input').oninput=e=>e.target.parentElement.style.setProperty('--split',e.target.value+'%')
const demo=get('.videoBlock video'),pb=get('.pause')
let stopped=noMotion.matches
function syncVideo(){
 pb.textContent=demo.paused?'▶':'Ⅱ'
 pb.setAttribute('aria-label',demo.paused?'Пусни видеото':'Спри движението')
}
demo.onpause=syncVideo;demo.onplay=syncVideo
pb.onclick=()=>{stopped=!demo.paused;if(stopped)demo.pause();else demo.play().catch(syncVideo)}
demo.autoplay=false
if('IntersectionObserver' in window){
 const watch=new IntersectionObserver(entries=>entries.forEach(e=>{
 if(!e.isIntersecting)demo.pause()
 else if(!stopped)demo.play().catch(syncVideo)
 }),{threshold:.18})
 watch.observe(demo)
 if(!noMotion.matches){
 const show=new IntersectionObserver(list=>list.forEach(e=>{
 if(e.isIntersecting){show.unobserve(e.target);e.target.animate([{transform:'translateY(16px)',opacity:.35},{transform:'translateY(0)',opacity:1}],{duration:480,easing:'cubic-bezier(.15,.83,.3,1)'})}
 }),{threshold:.08})
 all('.steps>div,.demoTile,.ingredients article,.comparison,.boxInfo').forEach(el=>show.observe(el))
 }
}
syncVideo()
begin=()=>{pick(+(location.hash.match(/^#product-([123])$/)?.[1]||1));route(true);renderCart();check()}
})()

  ;(()=>{
  const root=shop.querySelector('main')
  if(!root)return
  const get=sel=>root.querySelector(sel), many=sel=>Array.from(root.querySelectorAll(sel))
  const rail=get('.pd-slides'), thumbs=many('.pd-thumbs button'), slides=many('.pd-slide')
  const reduced=()=>window.matchMedia('(prefers-reduced-motion: reduce)').matches
  let current=0,timer=0
  function select(index,play=false){
    current=index
    thumbs.forEach((b,i)=>{
      b.setAttribute('aria-pressed',String(i===index))
      const video=slides[i].querySelector('video')
      if(!video)return
      if(i!==index)video.pause()
      else if(play&&!reduced()&&root.offsetWidth>0)video.play().catch(()=>{})
    })
  }
  function show(index){
    index=(index+slides.length)%slides.length
    select(index,true)
    rail.scrollTo({left:rail.clientWidth*index,behavior:reduced()?'instant':'smooth'})
  }
  thumbs.forEach((b,i)=>b.addEventListener('click',()=>show(i)))
  rail.addEventListener('scroll',()=>{
    clearTimeout(timer)
    timer=setTimeout(()=>{
      if(!rail.clientWidth)return
      const i=Math.round(rail.scrollLeft/rail.clientWidth)
      if(i!==current&&i>=0&&i<slides.length)select(i,true)
    },130)
  },{passive:true})
  get('.pd-gallery').addEventListener('keydown',e=>{
    if(e.target.tagName==='VIDEO'||!['ArrowRight','ArrowLeft'].includes(e.key))return
    e.preventDefault()
    show(current+(e.key==='ArrowRight'?1:-1))
    if(e.target.tagName==='BUTTON')thumbs[current].focus({preventScroll:true})
  })
  if('IntersectionObserver' in window)new IntersectionObserver(es=>{
    if(!es[0].isIntersecting)many('.pd-slide video').forEach(v=>v.pause())
  }).observe(rail)
  const radios=many('[name="pdp-count"]')
  function sync(n){
    radios.forEach(i=>{
      i.checked=+i.value===n
      i.closest('label').classList.toggle('pd-chosen',i.checked)
    })
  }
  radios.forEach(i=>i.addEventListener('change',()=>{if(i.checked){api.pick(+i.value);if(typeof mark==='function')mark('ghk_choose_'+i.value)}}))
  shop.addEventListener('zpick',e=>sync(+e.detail))
  sync(1)
  get('.pd-buy').addEventListener('click',()=>api.buy(+get('[name="pdp-count"]:checked').value))
})()

  begin()
  return true
 } catch(err) {
  console.error('GHK-Cu',err)
  ROOT.classList.remove('zn-ghk-winter')
  product.replaceChildren()
  return false
 }
}

/* Dedicated spray panel 2026-12. */
function renderSpray(p) {
  const box = $('#product');
  const opts = PACKS.spray;
  const requested = new URLSearchParams(location.search).get('pack');
  let chosen = opts.find(k => k.key === requested) || opts.find(k => k.key === 'spray2') || opts[0];
  const gift = k => hasGift(k.store) ? ` + ${12 * giftPacksFor(k.store)} пластира подарък` : '';
  const row = k => {
    const best = k.key === 'spray2', free = freeShipFor(k.price);
    const diff = money(k.price - opts[0].price);
    const unit = best ? `Вторият за ${fmt(diff).replace(',00', '')}` : k.key === 'spray3' ? `${fmt(k.price / 3)} за брой` : '100 мл';
    return `<label class="srp-row${best ? ' srp-pair' : ''}">
      <input type="radio" name="zn-spray-pack" value="${k.key}" ${chosen===k?'checked':''}>
      <span class="srp-lbl"><b>${esc(k.label)}</b><small>${unit}${free ? ' · безплатно до офис' : ''}</small>
        ${gift(k) ? `<strong>${gift(k).trim()}</strong>` : ''}</span>
      <span class="srp-nums">${decWas(k)?`<s>${fmt(decWas(k))}</s>`:''}<b>${fmt(k.price)}</b></span>
    </label>`;
  };
  const promo = decOffer(p);
  const scene = productLook(p);
  const photo = k => PACK_IMG[k.key] ? znM(PACK_IMG[k.key]) : scene.img;
  box.innerHTML = `<div class="srp">
    <section class="srp-hero" id="sp-top">
      <div class="srp-photos">
        <img class="srp-shot" src="${photo(chosen)}" width="600" height="600" fetchpriority="high" alt="BeeVenom спрей с пчелна отрова, 100 мл">
        <p>Плащаш при получаване · ${CONFIG.guaranteeDays} дни гаранция</p>
      </div>
      <div class="srp-about">
        <p class="srp-brand">BeeVenom <span>· 100 мл</span></p>
        <h1>Спрей за стави с пчелна отрова</h1>
        <p class="srp-hook">Напръскай кръста и раменете сам, без втриване.</p>
      </div>
      <div class="srp-pick" id="dec-packs">
        <fieldset><legend>Избери пакет</legend>
          ${opts.map(row).join('')}
        </fieldset>
        <div class="srp-total" aria-live="polite">
          <div><span>Общо до офис</span><strong data-srp-sum></strong></div>
          <small data-srp-detail></small>
        </div>
        <button type="button" class="srp-buy" data-srp-buy></button>
        <p class="srp-cod">Плащаш при получаване · Еконт или Спиди</p>
        <div class="srp-tools"><a href="tel:${CONFIG.phoneHref}" data-srp-call>Обади се на ${CONFIG.phone}</a>
        <button type="button" data-srp-cart>Добави в количката</button></div>
        <details class="srp-mail"><summary>Заявка само с име и телефон по имейл</summary>
          <p>Избери пакет и попълни името и телефона си. Изпрати готовото писмо от твоята поща до ${esc(CONFIG.email)}, за да уточним доставката по телефона.</p>
          <form data-srp-form class="clarity-mask" data-clarity-mask="true">
            <label>Име<input autocomplete="name" required minlength="2" maxlength="70"></label>
            <label>Телефон<input type="tel" inputmode="tel" autocomplete="tel" required maxlength="20"></label>
            <p data-srp-mailpack></p><button class="srp-buy" type="submit">Отвори писмото за изпращане</button>
            <small role="status"></small>
          </form>
        </details>
        ${promo ? `<div class="srp-xmas" data-dec-deal><p>Коледна оферта до 31.12.2026 г. или до изчерпване на наличностите.</p><time data-dec-clock role="timer"></time></div>
          <div class="srp-ref">${opts.filter(k=>k.low30).map(k=>`<div>${esc(k.label)} · Най-ниска цена за предходните 30 дни ${fmt(k.low30)}${k.formerNoGift?' без подарък':''}.</div>`).join('')}</div>` : ''}
      </div>
    </section>
    <section class="srp-how" id="sprey-video">
      <video playsinline muted controls preload="metadata" width="480" height="600" poster="${znM('life-spray.webp')}" aria-label="Как да нанесеш спрея на кръста си, кратка демонстрация"><source src="https://cdn.jsdelivr.net/gh/mitko0oy-jpg/Mitko@af0bb1000de24afb91dd8aea2eb7e009176e1c86/landing/zdravets/media/sprey-demo-bg.mp4" type="video/mp4"></video>
      <div><p class="srp-brand">Виж как се използва</p>
      <h2>За кръста, раменете и врата</h2>
      <ol><li>Разклати флакона.</li><li>Насочи го към мястото от около 10 см.</li><li>Напръскай и остави да попие. Ръцете ти остават чисти.</li></ol>
      <p>Използвай до 3 пъти дневно според указанията върху опаковката.</p>
      <a class="srp-back" href="#dec-packs">Виж пакетите ↑</a></div>
    </section>
    <section class="srp-faq">
      <h2>Преди да поръчаш</h2>
      <details><summary>Какво съдържа спреят?</summary><p>${p.ingredients.map(t=>esc(t[0])).join(', ')}. Пълният състав е върху опаковката.</p></details>
      <details><summary>Какво да очаквам след нанасяне?</summary><p>Ментолът оставя освежаващо усещане. Спреят е козметичен продукт за външна употреба. Не замества лечение.</p></details>
      <details><summary>Кога да не използвам спрея?</summary><p>Не използвай при алергия към пчелни продукти или друга съставка. Избягвай очите и наранената кожа. Следвай указанията на етикета.</p></details>
      <details><summary>Кога пристига и колко струва доставката?</summary><p>Обикновено за 1–2 работни дни. До офис на Еконт или Спиди доставката е ${fmt(SHIP_FROM)}, а при поръчка от ${fmt(FREE_FROM)} е безплатна. До адрес е ${fmt(ADDR_PRICE)}. Плащаш на куриера.</p></details>
      <details><summary>Как да върна продукта?</summary><p>Имаш ${CONFIG.guaranteeDays} дни гаранция. Обади се на <a href="tel:${CONFIG.phoneHref}">${CONFIG.phone}</a> или виж <a href="${L.terms || '/obshti-usloviya'}">общите условия</a>.</p></details>
      <a href="#dec-packs" class="srp-buy" data-srp-return></a>
    </section>
    <div class="srp-float" hidden><a href="#dec-packs" data-srp-caption></a><button type="button" class="srp-buy" data-srp-buy>Поръчай</button></div>
    </div><script type="application/json" class="sp-opts-data">${JSON.stringify({opts,sel:chosen.key}).replace(/</g,'\\u003c')}<\/script>`;
  const call = $('[data-srp-call]',box), buttons = $$('[data-srp-buy]',box);
  const form = $('[data-srp-form]',box);
  const summary = () => `${chosen.label}${gift(chosen)} за ${fmt(chosen.price)}`;
  const update = () => {
    const d = delivered(chosen.price);
    const shot = $('.srp-shot',box);
    shot.src = photo(chosen);
    shot.alt = chosen.label + ' BeeVenom с пчелна отрова, 100 мл';
    $('[data-srp-sum]',box).textContent = fmt(d.office);
    $('[data-srp-detail]',box).textContent = (d.ship ? `Вкл. доставка ${fmt(d.ship)}` : 'Безплатно до офис') + ` · До адрес ${fmt(d.address)}`;
    buttons[0].textContent = `Поръчай ${chosen.label} →`;
    $('[data-srp-caption]',box).textContent = `${chosen.label} · ${fmt(d.office)} до офис`;
    $('[data-srp-return]',box).textContent = `Избери ${summary()}`;
    $('[data-srp-mailpack]',box).textContent = summary();
  };
  update();
  $$('.srp-row input',box).forEach(input=>input.addEventListener('change',()=>{
    chosen = opts.find(k=>k.key===input.value);
    update();
    mark('package_' + chosen.key);
  }));
  function buy(btn,go) {
    if (busy) return;
    mark('spray_' + (go?'checkout_click_':'cart_click_') + chosen.key);
    return addFlow({store:chosen.store,qty:1,btn,go,value:chosen.price,contentId:chosen.key});
  }
  buttons.forEach(btn=>btn.addEventListener('click',()=>buy(btn,true)));
  const cart = $('[data-srp-cart]',box);
  cart.addEventListener('click',()=>buy(cart,false));
  call.addEventListener('click',()=>mark('spray_call_' + chosen.key));
  $('video',box).addEventListener('play',()=>mark('spray_video_play'),{once:true});
  form.addEventListener('submit',e=>{
    e.preventDefault();
    const [name,phone]=form.querySelectorAll('input');
    const number=phone.value.replace(/[\s()-]/g,'');
    phone.setCustomValidity(/^(?:0|(?:\+|00)359)[1-9]\d{7,8}$/.test(number)?'':'Въведи български телефонен номер с 0 или +359.');
    name.setCustomValidity(name.value.trim().length<2?'Напиши името си.':'');
    if (!form.reportValidity()) return;
    const message = `Здравейте, моля, обадете ми се за ${summary()} (BeeVenom за стави) плюс доставка според избрания начин.\r\n${name.value.trim()}\r\n${number}`;
    $('small',form).textContent = `За да получим заявката, изпрати писмото. Ако пощата не се отвори, обади се на ${CONFIG.phone}.`;
    location.href = `mailto:${CONFIG.email}?subject=${encodeURIComponent('Заявка за спрей BeeVenom')}&body=${encodeURIComponent(message)}`;
  });
  form.addEventListener('input',e=>e.target.setCustomValidity(''));
  const floating = $('.srp-float',box);
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(([entry])=>{floating.hidden=entry.boundingClientRect.bottom>0;}).observe(buttons[0]);
  }
}
