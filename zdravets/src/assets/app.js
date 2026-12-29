/* ===== Здравец Натура — логика на сайта в ConvertBuilder =====
   Количката и поръчката са тези на магазина в ConvertBuilder (WebPlatform.Store):
   бутоните добавят продукта там и водят към страницата с поръчката (CONFIG.links.checkout). */

const ROOT = (document.currentScript && document.currentScript.previousElementSibling) || document.getElementById('znl');
if (!ROOT || ROOT.dataset.znOn) return;
ROOT.dataset.znOn = '1';

/* ---------- helpers ---------- */
const $ = (s, r = ROOT) => r.querySelector(s);
const $$ = (s, r = ROOT) => [...r.querySelectorAll(s)];
const money = n => Math.round((Number(n) + 1e-9) * 100) / 100;
const fmt = n => money(n).toFixed(2).replace('.', ',') + ' €';
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// продуктите от каталога и тези, които се продават само в комплект (BUNDLE_ONLY в data.js)
const P = id => PRODUCTS.find(p => p.id === id) || (typeof BUNDLE_ONLY === 'object' ? BUNDLE_ONLY.find(p => p.id === id) : undefined);
// стари адреси на продукти (?p=…) → новия номер; пластирите за стави бяха с бранд в адреса
const PID_ALIAS = { sumifun: 'plastiri' };
const B = id => BUNDLES.find(b => b.id === id);
// страницата на един комплект (zdravets.eu/sprey-gel …): комплектът се познава по адреса (page в BUNDLES) или по ?k=
const bundleFromPath = () => {
  const path = location.pathname.replace(/\/+$/, '').slice(1), k = new URLSearchParams(location.search).get('k');
  return BUNDLES.find(b => b.lp && (b.page === path || b.id === k)) || null;
};
const L = CONFIG.links;
// всеки продукт е на своя страница (PRODUCT_PAGES в data.js); без такава – общата /produkt?p=
const productUrl = id => PRODUCT_PAGES[id] ? `/${PRODUCT_PAGES[id]}` : `${L.product}?p=${id}`;
const productFromPath = () => { const path = location.pathname.replace(/\/+$/, '').slice(1); const id = Object.keys(PRODUCT_PAGES).find(k => PRODUCT_PAGES[k] === path); return id ? P(id) : null; };
const local = {
  get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
};
const page = ROOT.dataset.page || '';
const BF_END = new Date(CONFIG.bf.end).getTime();
const bfOn = () => CONFIG.bf.active && Date.now() < BF_END;
// подаръците (пластирите към гела, 4-тата кутия лепенки) – седмичната оферта; надписът по сайта е CONFIG.promo.label
const giftOn = () => bfOn() || !!(CONFIG.promo && CONFIG.promo.active);
const decemberOn = () => Date.now() < DEC_END;
const decOffer = p => !!(p && DEC_PICK[p.id] && decemberOn());
// The crossed price is the price immediately before this offer. The savings use
// the lower prior 30-day price. Three sprays used to cost less without the gift.
const decWas = k => k.beforeDec && decemberOn() && (!k.low30 || k.price < k.low30) ? k.beforeDec : 0;
const decRef = k => decWas(k) ? k.low30 || k.beforeDec : k.price;
const decHistory = k => k.low30 && decemberOn()
  ? (decWas(k) ? 'Цена преди офертата ' + fmt(k.beforeDec) + '. ' : '')
    + 'Най-ниска цена за предходните 30 дни ' + fmt(k.low30) + (k.formerNoGift ? ' без подарък.' : '.')
  : '';
const PROMO = (CONFIG.promo && CONFIG.promo.label) || 'Специална оферта';
// коледната оферта на лепенките (CONFIG.xmas): само на страниците на уелнес лепенките и само до CONFIG.xmas.until
const XMAS = CONFIG.xmas || {};
const XMAS_END = XMAS.until ? new Date(XMAS.until).getTime() : 0;
const xmasOn = () => !!XMAS.active && (!XMAS_END || Date.now() < XMAS_END);
const xmasFor = p => xmasOn() && !!(p && p.wellness && !p.packs);
// надписът на офертите със зачеркната цена (пластирите за стави от 18.12.2026): както „Черен петък“ навремето,
// но „Коледна оферта“, докато тя тече (CONFIG.xmas), а след това – „Намаление“.
const saleLabel = () => xmasOn() ? XMAS.label || 'Коледна оферта' : 'Намаление';
const FREE_FROM = CONFIG.freeOfficeShippingFrom || 0;
const freeShipFor = price => FREE_FROM > 0 && money(price) >= FREE_FROM;
const SHIP_FROM = Math.min(...CONFIG.shipping.filter(m => m.office).map(m => m.price));
const GIFT_TEXT = '12 пластира подарък';
// подаръкът (тъмните пластири за стави) се продава и отделно – стойността му се показва задраскана до подаръка
const GIFT_VALUE = (PRODUCTS.find(x => x.id === 'plastiri') || {}).price || 0;
const giftWas = (n = 1) => GIFT_VALUE ? ` <s class="gift-was">${fmt(GIFT_VALUE * n)}</s>` : '';
// колко пакета пластири са подаръкът: обикновено 1, а към 5 и 7 гела – 2 пакета (24 пластира) – `gift` в BUNDLES
const giftPacks = b => ((b && b.gift) || []).reduce((s, [, n]) => s + n, 0);
const GIFT_PACKS = {};
BUNDLES.forEach(b => { if (giftPacks(b) > 1) GIFT_PACKS[b.store] = giftPacks(b); });
const giftPacksFor = store => GIFT_PACKS[store] || 1;
const giftLabel = n => n > 1 ? `${n} пакета пластири за стави (${12 * n} бр.)` : '12 пластира за стави и мускули';
// „поотделно“ и надписите на пакетите: колкото пакета подарък носи точно този продукт в магазина
const giftValueFor = store => GIFT_VALUE * giftPacksFor(store);
const giftTextFor = store => `${giftLabel(giftPacksFor(store))} подарък`;
// цената до адрес – за подсказката „Безплатно до офис · до адрес +5,90 €“
const ADDR_PRICE = (CONFIG.shipping.find(m => !m.office) || {}).price || 0;
const freeGhk = items => (items||[]).some(i=>+i.productId===58 && (+i.quantity||1)>0);
const shipHint = items => freeGhk(items) ? "Безплатно до офис и до адрес" : `Безплатно до офис · до адрес +${fmt(ADDR_PRICE)}`;
function delivered(price,items) {
  const sub = money(price), ship = freeShipFor(sub) ? 0 : SHIP_FROM;
  return { sub, ship, office: money(sub + ship), address: freeGhk(items) ? sub : money(sub + ADDR_PRICE) };
}
const BF_STORE_IDS = BUNDLES.filter(b => b.bf !== false).map(b => b.store);

/* ---------- font size (за по-лесно четене) ---------- */
const FS = ['', 'fs-l', 'fs-xl'];
function applyFs(i) {
  document.querySelectorAll('.zn-root').forEach(r => { r.classList.remove('fs-l', 'fs-xl'); if (FS[i]) r.classList.add(FS[i]); });
  local.set('zn_fs', i);
}
applyFs(local.get('zn_fs', 0));

/* ---------- Microsoft Clarity: записи на посещенията и топлинни карти ----------
   Зарежда се веднъж на страница (и при няколко блока). Без банер за бисквитки Clarity работи за посетителите
   от ЕС без бисквитки: всяка отворена страница е отделен запис. Написаното в полетата Clarity не записва. */
(function clarityTag() {
  const id = CONFIG.clarity;
  if (!id || window.__znClarity) return;
  window.__znClarity = 1;
  if (typeof window.clarity === 'function') return; // вече е сложен (напр. в настройките на сайта)
  try {
    window.clarity = function () { (window.clarity.q = window.clarity.q || []).push(arguments); };
    const s = document.createElement('script');
    s.async = true;
    s.src = 'https://www.clarity.ms/tag/' + id;
    document.head.appendChild(s);
  } catch (e) {}
})();
// събитие в Clarity – по него се филтрират записите (напр. „кой е добавил в количката“)
function mark(ev) { try { if (window.clarity) window.clarity('event', ev); } catch (e) {} }

const CLARITY_EVENTS = { ViewContent: 'product_view', InitiateCheckout: 'checkout' };
function track(ev, data) {
  try { if (window.fbq) window.fbq('track', ev, data || {}); } catch (e) {}
  if (CLARITY_EVENTS[ev]) mark(CLARITY_EVENTS[ev]);
}

/* ---------- магазинът на ConvertBuilder ---------- */
const W = () => window.WebPlatform;
const cbReady = () => { const w = W(); return !!(w && w.Store && w.Store.Orders && w.makeClientWebsiteRequest); };
function req(action, data) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('timeout')), 15000);
    const fail = e => { clearTimeout(timer); reject(e || new Error(action)); };
    try {
      W().makeClientWebsiteRequest({ action, data, onOk: r => { clearTimeout(timer); resolve(r); }, onError: fail, onFail: fail });
    } catch (e) { fail(e); }
  });
}
function setOrder(order) {
  const S = W().Store;
  S.Orders.set('cart', order);
  try { S.updateCartNumber(order.size || 0, false); } catch (e) {}
  try { W().Events.trigger(document, W().Events.ORDER_CHANGED, { id: 'cart', order }); } catch (e) {}
  updateCount(order);
  return order;
}
const Cart = {
  get() {
    return new Promise(resolve => {
      if (!cbReady()) return resolve({ items: [] });
      const timer = setTimeout(() => resolve({ items: [] }), 10000);
      try { W().Store.Orders.get('cart', o => { clearTimeout(timer); resolve(o || { items: [] }); }); } catch (e) { clearTimeout(timer); resolve({ items: [] }); }
    });
  },
  // quiet = смяна на цената от сайта (½ цена): без събития към пиксела
  async add(storeId, qty = 1, quiet = false) {
    const r = await req('getStoreProduct', { id: storeId });
    const p = r.data;
    const option = { productId: p.id, quantity: qty, combination: -1, variation: [], price: p.onSale ? p.salePrice : p.price };
    const r2 = await req('addToCart', { orderId: 'cart', option: JSON.stringify(option), process: 'cart' });
    if (!quiet) try { W().Store.reportAddToCart(r2.uid, p, option, W().Store.currency); } catch (e) {}
    return setOrder(r2.data);
  },
  async remove(storeId, quiet = false) {
    const o = await Cart.get();
    const index = (o.items || []).findIndex(i => i.productId === storeId);
    if (index < 0) return o;
    const r = await req('updateCart', { orderId: 'cart', products: '[]', type: 'remove', index });
    if (!quiet) try { W().Store.reportRemoveFromCart(o.items[index], W().Store.currency); } catch (e) {}
    return setOrder(r.data);
  }
};
const isGift = i => i.productId === CONFIG.giftStoreId;
const countOf = o => (o.items || []).filter(i => !isGift(i) && !inComboOf(i.productId)).reduce((s, i) => s + (i.quantity || 1), 0);

// По време на Черния петък подаръкът върви с поръчка от GIFT_FROM (3) и повече броя общо:
// 3 гела, 3 кутии, 5 гела, „Грижа за тялото“ (3 продукта) или 3 отделни продукта (без уелнес пластирите).
// 2 броя (напр. 2 гела) са без подарък.
const GIFT_FROM = CONFIG.giftFrom || 3;
const STORE_UNITS = {};
Object.values(PACKS).forEach(l => l.forEach(k => {
  const b = k.bundle ? B(k.bundle) : null;
  const m = /^(\d+)/.exec(k.label);
  STORE_UNITS[k.store] = k.n || (b ? b.items.reduce((s, [, n]) => s + n, 0) : (m ? +m[1] : 1)); // n: „1 + 1 плик“ = 2
}));
BUNDLES.forEach(b => { STORE_UNITS[b.store] = b.items.reduce((s, [, n]) => s + n, 0); }); // „Грижа за тялото“ = 3
PATCH_COMBOS.forEach(c => { if (c.store) STORE_UNITS[c.store] = c.n });
const unitsOf = store => STORE_UNITS[store] || 1;
const IN_COMBO_STORES = Object.values(PATCH_IN_COMBO);
// уелнес пластирите имат свой подарък (кутия към комплекта от 3) – не носят пластирите за стави
const WELL_STORES = PRODUCTS.filter(p => p.wellness).map(p => p.store).concat(PATCH_COMBOS.map(c => c.store).filter(Boolean), IN_COMBO_STORES);
// продуктите със свой подарък (GIFT_HALF – продукт с −50%) също не носят пластирите за стави
Object.keys(typeof GIFT_HALF === 'object' ? GIFT_HALF : {}).forEach(id => { const q = P(id); if (!q) return; WELL_STORES.push(q.store); if (HALF[id]) WELL_STORES.push(HALF[id]); (q.packs && PACKS[q.packs] || []).forEach(k => WELL_STORES.push(k.store)); });
// комплектите с подарък в BUNDLES (напр. „Спрей + гел“ – 2 продукта) носят подаръка и под 3 броя
const GIFT_BUNDLE_STORES = BUNDLES.filter(b => b.bf !== false && b.gift && b.gift.length).map(b => b.store);
// пакетите с gift в PACKS (2 и 3 спрея – 12 пластира за стави) носят същия подарък, без да са комплект в BUNDLES
Object.values(PACKS).forEach(l => l.forEach(k => {
  if (!k.gift || k.bundle || GIFT_BUNDLE_STORES.includes(k.store)) return;
  GIFT_BUNDLE_STORES.push(k.store);
  if (k.gift > 1) GIFT_PACKS[k.store] = k.gift;
}));
// пакетите на един продукт, които носят подаръка, и от колко броя нагоре е той (гел – 3, спрей – 2)
const containsSpray = items => (items || []).some(i => PACKS.spray.some(k => k.store === +i.productId));
const giftPacksOf = p => (p && p.packs && PACKS[p.packs] || []).filter(k => hasGift(k.store));
const giftFromOf = p => { const l = giftPacksOf(p).map(k => unitsOf(k.store)); return l.length ? Math.min(...l) : GIFT_FROM; };
// носи ли този продукт от магазина подаръка (пластирите за стави)
const hasGift = store => giftOn() && (GIFT_BUNDLE_STORES.includes(store) || (bfOn() && unitsOf(store) >= GIFT_FROM));
function giftEarned(items) {
  const real = (items || []).filter(i => !isGift(i) && !WELL_STORES.includes(i.productId));
  if (real.some(i => GIFT_BUNDLE_STORES.includes(i.productId))) return true;
  // извън Черния петък подаръкът идва само с пакетите, които го имат (3, 4, 5 и 7 гела, „Грижа за тялото“)
  if (!bfOn()) return false;
  return real.reduce((n, i) => n + unitsOf(i.productId) * (i.quantity || 1), 0) >= GIFT_FROM;
}
// колко пакета подарък да има в количката: най-големият подарък сред комплектите в нея (5 гела → 3 пакета)
function giftQty(items) {
  return Math.max(1, ...(items || []).filter(i => !isGift(i)).map(i => GIFT_PACKS[i.productId] || 0));
}
/* ---------- „½ цена“: при поръчка над HALF_FROM всеки следващ продукт е на половин цена ----------
   Единичните продукти от HALF са „гъвкави“ бройки: на пълна цена остава най-евтиният набор от тях, с който
   поръчката минава прага, а всички останали бройки отиват на половин цена (скритите продукти в магазина).
   Всичко друго (комплекти, бъмп оферти, уелнес пластири) се брои към прага със своята цена.             */
const HALF_FROM = CONFIG.halfFrom || 0;
const HALF_OF = {}, HALF_REG = {}; // ½ цена → редовен номер; редовен номер → ½ цена
Object.keys(typeof HALF === 'object' ? HALF : {}).forEach(id => { const p = P(id); if (p && HALF[id]) { HALF_OF[HALF[id]] = p.store; HALF_REG[p.store] = HALF[id]; } });
const halfOn = () => HALF_FROM > 0 && Object.keys(HALF_OF).length > 0;
const isHalf = i => !!HALF_OF[i.productId];
const halfPriceOf = p => ADDON_FIXED[p.id] || Math.round(p.price * 50) / 100;
const addonDiscount = p => '−' + Math.round(100 * (1 - halfPriceOf(p) / p.price)) + '%';
const regProduct = store => PRODUCTS.find(x => x.store === store);
const EPS = 0.005;
function halfPlan(items) {
  const real = (items || []).filter(i => !isGift(i) && !IN_COMBO_STORES.includes(i.productId));
  let fixed = 0;
  const units = [];
  real.forEach(i => {
    const reg = HALF_OF[i.productId] || (HALF_REG[i.productId] ? i.productId : 0);
    if (reg) { const p = regProduct(reg); for (let k = 0; k < (i.quantity || 1); k++) units.push({ reg, price: p.price }); }
    else fixed += +i.price || 0;
  });
  const all = units.reduce((s, u) => s + u.price, 0);
  const unlocked = halfOn() && fixed + all >= HALF_FROM - EPS;
  const need = HALF_FROM - fixed - EPS;
  let keep = units.map(() => true);
  if (unlocked) {
    if (need <= 0) keep = units.map(() => false);
    else if (units.length <= 14) {
      let best = 0, bestSum = Infinity;
      for (let m = 1; m < (1 << units.length); m++) {
        let s = 0;
        for (let k = 0; k < units.length; k++) if (m & (1 << k)) s += units[k].price;
        if (s >= need && s < bestSum - 0.001) { best = m; bestSum = s; }
      }
      keep = units.map((u, k) => !!(best & (1 << k)));
    } else {
      // много бройки: най-скъпите остават на пълна цена, докато поръчката стигне прага
      const order = units.map((u, k) => k).sort((a, b) => units[b].price - units[a].price);
      keep = units.map(() => false);
      let s = 0;
      for (const k of order) { if (s >= need) break; keep[k] = true; s += units[k].price; }
    }
  }
  const want = {}; // редовен номер → колко бройки на пълна и колко на половин цена
  units.forEach((u, k) => { const w = want[u.reg] = want[u.reg] || { full: 0, half: 0 }; if (keep[k]) w.full++; else w.half++; });
  const saved = units.reduce((s, u, k) => s + (keep[k] ? 0 : u.price - halfPriceOf(regProduct(u.reg))), 0);
  return { want, unlocked, saved, left: unlocked ? 0 : Math.max(0, HALF_FROM - fixed - all) };
}
/* ---------- „Добави и друг продукт“ на специална цена (ADDON в data.js) ----------
   Всеки следващ крем е по-евтин: k-тият (по реда в количката) е на ADDON[id].prices[k] (скрития продукт stores[k]).
   От всеки крем 1 брой и само заедно с друг продукт: втори брой отива на редовна цена, а ако в количката
   не остане друг продукт (не подарък), кремовете се връщат на редовната си цена.                          */
const ADDON_OF = {}; // скрит номер → { id на продукта, кой поред е }
Object.keys(typeof ADDON === 'object' ? ADDON : {}).forEach(id => { if (P(id)) (ADDON[id].stores || []).forEach((s, k) => { if (s) ADDON_OF[s] = { id, tier: k }; }); });
const addonOn = id => !!(typeof ADDON === 'object' && ADDON[id] && ADDON[id].stores && ADDON[id].stores[0] && P(id));
const addonIdOf = store => (ADDON_OF[store] ? ADDON_OF[store].id : null);
// цената и продуктът за k-тия крем (ако за това място няма продукт – последното, което има)
function addonTier(id, k) {
  const a = ADDON[id];
  let t = Math.min(k, a.stores.length - 1);
  while (t > 0 && !a.stores[t]) t--;
  return { store: a.stores[t], price: a.prices[t] };
}
// Reprice the proposed basket without touching the actual cart. halfPlan is also used by syncHalf.
function quoteCart(existing, main, extras) {
  const rows = existing.filter(i => !isGift(i) && !inComboOf(i.productId) && !(main.bf && BF_STORE_IDS.includes(i.productId)));
  const prior = rows.length > 0;
  rows.push({productId: main.store, quantity: main.qty, price: main.price});
  const creams = rows.filter(i => addonIdOf(i.productId)).map(i => addonIdOf(i.productId));
  for (const id of extras) {
    const cream = addonIdOf(id);
    if (cream) {
      if (creams.includes(cream)) continue;
      const t = addonTier(cream, creams.length);
      rows.push({productId:t.store, quantity:1, price:t.price});
      creams.push(cream);
    } else {
      const p = regProduct(HALF_OF[id] || id);
      if (p) rows.push({productId:id, quantity:1, price:p.price});
    }
  }
  const plan = halfPlan(rows);
  const gross = rows.reduce((v,i) => {
    const id = i.productId;
    const product = (HALF_OF[id] || HALF_REG[id]) && regProduct(HALF_OF[id] || id);
    return v + (product ? product.price * (i.quantity || 1) : Number(i.price) || 0);
  },0);
  return {...delivered(gross-plan.saved,rows), saved:money(plan.saved), prior, plan};
}
const isAddon = i => !!ADDON_OF[i.productId];
async function syncAddons() {
  if (!cbReady() || !Object.keys(ADDON_OF).length) return false;
  const items = (await Cart.get()).items || [];
  const adds = items.filter(isAddon);
  if (!adds.length) return false;
  if (!items.some(i => !isGift(i) && !isAddon(i))) {
    for (const a of adds) { await Cart.remove(a.productId, true); await Cart.add(P(addonIdOf(a.productId)).store, a.quantity || 1, true); }
    return true;
  }
  const order = [], extra = {};
  adds.forEach(a => {
    const id = addonIdOf(a.productId), q = a.quantity || 1;
    if (!order.includes(id)) { order.push(id); if (q > 1) extra[id] = (extra[id] || 0) + q - 1; } else extra[id] = (extra[id] || 0) + q;
  });
  const ok = !Object.keys(extra).length && order.every((id, k) => adds.filter(a => addonIdOf(a.productId) === id).every(a => a.productId === addonTier(id, k).store));
  if (ok) return false;
  // наново, в същия ред: така следващата проверка вижда същия ред и нищо не се мести
  for (const a of adds) await Cart.remove(a.productId, true);
  for (let k = 0; k < order.length; k++) await Cart.add(addonTier(order[k], k).store, 1, true);
  for (const id of Object.keys(extra)) await Cart.add(P(id).store, extra[id], true);
  return true;
}
// бележка в количката, когато поръчката падне под прага и сайтът върне редовната цена
let halfNote = '';
async function syncHalf() {
  if (!cbReady() || !Object.keys(HALF_OF).length) return false;
  const items = (await Cart.get()).items || [];
  const plan = halfPlan(items);
  const had = items.some(isHalf);
  const qtyOf = id => { const i = items.find(x => x.productId === id); return i ? (i.quantity || 1) : 0; };
  let changed = false;
  for (const reg of Object.keys(plan.want).map(Number)) {
    const w = plan.want[reg], hs = HALF_REG[reg];
    const full = qtyOf(reg), half = qtyOf(hs);
    if (full !== w.full) { changed = true; if (full) await Cart.remove(reg, true); if (w.full) await Cart.add(reg, w.full, true); }
    if (half !== w.half) { changed = true; if (half) await Cart.remove(hs, true); if (w.half) await Cart.add(hs, w.half, true); }
  }
  if (had && !plan.unlocked) halfNote = `Поръчката вече е под ${fmt(HALF_FROM)}, затова върнахме редовната цена. Добави още ${fmt(plan.left)} и пак получаваш <b class="zn-50">−50%</b> за избрани допълнителни продукти.`;
  else if (plan.unlocked || !Object.keys(plan.want).length) halfNote = '';
  return changed;
}
// текстът над количката: колко остава до безплатната доставка и половин цена
function dealsMsg(items) {
  if(freeGhk(items)) return {done:true,pct:100,plan:halfPlan(items),text:"<b>За 3 балсама GHK-Cu доставката е безплатна до офис и до адрес.</b>"};
  const sub = (items || []).filter(i => !isGift(i)).reduce((s, i) => s + (+i.price || 0), 0);
  const plan = halfPlan(items);
  if (!halfOn()) {
    if (!FREE_FROM) return null;
    const left = Math.max(0, FREE_FROM - sub);
    return { done: !left, pct: Math.min(100, Math.round(sub / FREE_FROM * 100)), text: left ? `Още <b>${fmt(left)}</b> до <b>безплатна доставка</b> до офис` : '<b>Доставката до офис е безплатна!</b>' };
  }
  const shipFree = FREE_FROM && sub >= FREE_FROM - EPS;
  const same = FREE_FROM && Math.abs(FREE_FROM - HALF_FROM) < 0.01;
  const pct = plan.unlocked ? 100 : Math.min(100, Math.round((HALF_FROM - plan.left) / HALF_FROM * 100));
  let text;
  if (plan.unlocked) text = `${shipFree ? '<b>Доставката до офис е безплатна</b>, а ' : ''}<b>избрани допълнителни продукти с</b> <b class="zn-50">−50%</b>${plan.saved > EPS ? ` · спестяваш <b>${fmt(plan.saved)}</b>` : ''}`;
  else if (same) text = `Още <b>${fmt(plan.left)}</b> до <b>безплатна доставка</b> и <b class="zn-50">−50%</b> за избрани допълнителни продукти`;
  else text = `${FREE_FROM && !shipFree ? `Още <b>${fmt(FREE_FROM - sub)}</b> до <b>безплатна доставка</b>. ` : ''}Още <b>${fmt(plan.left)}</b> до <b class="zn-50">−50%</b> за избрани допълнителни продукти`;
  return { done: plan.unlocked, pct, text, plan };
}
// продукт, който може да се предлага като добавка към поръчка (NO_OFFER в data.js са изключените)
const offered = p => !!p && !(typeof NO_OFFER === 'object' && NO_OFFER.includes(p.id));
// продуктите, които да предложим на половин цена: първо подходящите за поръчката, после останалите
function halfOffers(items) {
  if (!halfPlan(items).unlocked) return [];
  const first = (typeof recs === 'function' ? recs(items) : []).filter(p => HALF[p.id]);
  const inCart = (items || []).map(i => i.productId);
  const giftIn = giftOn() && (items || []).some(isGift);
  const rest = PRODUCTS.filter(p => HALF[p.id] && !first.includes(p) && !inCart.includes(p.store) && !inCart.includes(HALF[p.id]) && !BUMPS.some(b => b.id === p.id && inCart.includes(b.store)));
  const addonIn = p => addonOn(p.id) && ADDON[p.id].stores.some(st => st && inCart.includes(st));
  return first.concat(rest).filter(p => offered(p) && !(giftIn && p.id === 'plastiri') && !addonIn(p));
}

// syncGift се вика от много места (бутони, формата, таймер): изпълнява се едно след друго, за да не се
// разминат две смени на количката (иначе ½ цена може да се добави два пъти)
let syncChain = Promise.resolve();
function syncGift() { const run = syncChain.then(syncGiftNow, syncGiftNow); syncChain = run.catch(() => {}); return run; }
async function syncGiftNow() {
  await syncAddons();
  await syncHalf();
  if (!CONFIG.giftStoreId || !cbReady()) return;
  const o = await Cart.get();
  const items = o.items || [];
  const gift = items.find(isGift), others = giftEarned(items), need = giftQty(items);
  // A gift is not a second paid AddToCart for a spray package.
  const quietGift = containsSpray(items);
  if (giftOn() && others && !gift) await Cart.add(CONFIG.giftStoreId, need, quietGift);
  else if (gift && (!others || !giftOn())) await Cart.remove(CONFIG.giftStoreId);
  else if (gift && (gift.quantity || 1) !== need) { await Cart.remove(CONFIG.giftStoreId); await Cart.add(CONFIG.giftStoreId, need, quietGift); }
}

let countNow = 0;
function updateCount(o) {
  if (o) countNow = countOf(o);
  $$('[data-cart-count]').forEach(el => { el.textContent = countNow; el.classList.toggle('is-zero', !countNow); });
}

/* ---------- toast ---------- */
let toastT;
function toast(msg, bad) {
  let t = $('.toast');
  if (!t) { t = document.createElement('div'); t.className = 'toast'; t.setAttribute('role', 'status'); ROOT.appendChild(t); }
  t.innerHTML = bad
    ? `<span>${esc(msg)}</span><a href="tel:${CONFIG.phoneHref}">${CONFIG.phone}</a>`
    : `<span>✓ ${esc(msg)}</span><a href="${L.checkout}">Към поръчката →</a>`;
  t.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), bad ? 8000 : 4500);
}

/* ---------- добавяне в количката ---------- */
let busy = false;
async function addFlow({ store, qty = 1, go = false, btn = null, value = 0, contentId = '', bf = false, extra = [], to = '' }) {
  if (busy || !store) return;
  // A slow store must not turn a mixed selection into an order missing its options.
  if (!cbReady()) {
    if (btn) btn.disabled = true;
    busy = true;
    for (let tries = 0; tries < 40 && !cbReady(); tries++) await new Promise(resolve => setTimeout(resolve, 200));
    busy = false;
    if (btn) btn.disabled = false;
    if (!cbReady()) { toast('Магазинът още зарежда. Изборът ти е запазен на тази страница. Опитай пак или се обади:', true); return; }
  }
  busy = true;
  const label = btn ? btn.innerHTML : '';
  if (btn) { btn.disabled = true; btn.classList.add('loading'); btn.innerHTML = 'Добавяме…'; }
  try {
    let skip = false;
    if (bf) {
      // един комплект от Черния петък в поръчката: новият заменя стария, същият не се добавя втори път
      const o = await Cart.get();
      skip = (o.items || []).some(i => i.productId === store);
      for (const it of (o.items || []).filter(i => BF_STORE_IDS.includes(i.productId) && i.productId !== store)) await Cart.remove(it.productId);
    }
    if (!skip) await Cart.add(store, qty);
    for (const x of extra) {
      // продукт на специална цена от менюто: само 1 брой в поръчката
      if (ADDON_OF[x] && ((await Cart.get()).items || []).some(i => addonIdOf(i.productId) === addonIdOf(x))) continue;
      await Cart.add(x, 1);
    }
    mark('add_to_cart');
    await syncGift();
    if (go) { location.href = to || L.checkout; return; } // to = своя поръчка (data-pack-to на бутона)
    busy = false;
    if (btn) { btn.disabled = false; btn.classList.remove('loading'); btn.innerHTML = label; }
    window.dispatchEvent(new Event('zn-basket'));
    openCart();
    return;
  } catch (e) {
    toast('Не успяхме да добавим продукта. Опитай пак или поръчай по телефона:', true);
  }
  busy = false;
  if (btn) { btn.disabled = false; btn.classList.remove('loading'); btn.innerHTML = label; }
}

// „Поотделно“: продуктите по редовна цена + подаръкът (пластирите се продават отделно) + доставката, ако е безплатна
function separateParts(b) {
  const items = b.items.reduce((s, [id, q]) => s + P(id).price * q, 0);
  const gift = giftOn() && b.gift && b.gift.length ? GIFT_VALUE * giftPacks(b) : 0;
  const ship = b.freeShip && freeShipFor(b.price) ? SHIP_FROM : 0;
  return { items, gift, ship, total: items + gift + ship };
}
function separateValue(b) { return separateParts(b).total; }
// процентът намаление спрямо „Поотделно“ – закръглен надолу, за да не е повече от истинския;
// `off` в BUNDLES го задава ръчно по време на Черния петък (5 гела: −70%, като в рекламите)
function offPct(b, sep, save) {
  if (bfOn() && b.off) return b.off;
  return sep > 0 && save > 0.005 ? Math.floor(save / sep * 100 + 1e-6) : 0;
}

/* ---------- countdown ---------- */
function tickCountdowns() {
  const holiday = $('[data-dec-clock]');
  if (holiday) {
    const t = Math.ceil((DEC_END - Date.now()) / 1000);
    if (t <= 0) holiday.closest('[data-dec-deal]').remove();
    else {
      const days = Math.floor(t / 86400);
      const clock = [3600, 60, 1].map(n => String(Math.floor(t / n) % (n === 3600 ? 24 : 60)).padStart(2, '0')).join(':');
      holiday.textContent = (days ? days + (days === 1 ? ' ден ' : ' дни ') : '') + clock;
    }
  }
  const left = Math.max(0, BF_END - Date.now());
  const d = Math.floor(left / 864e5), h = Math.floor(left / 36e5) % 24, m = Math.floor(left / 6e4) % 60, s = Math.floor(left / 1e3) % 60;
  const pad = n => String(n).padStart(2, '0');
  $$('[data-countdown]').forEach(el => {
    el.innerHTML = `<div class="u"><b>${d}</b><span>дни</span></div><div class="u"><b>${pad(h)}</b><span>часа</span></div><div class="u"><b>${pad(m)}</b><span>мин.</span></div><div class="u"><b>${pad(s)}</b><span>сек.</span></div>`;
  });
  $$('[data-cd-mini]').forEach(el => { el.textContent = `${d} д ${pad(h)}:${pad(m)}:${pad(s)}`; });
}

/* ---------- header / footer ---------- */
function renderHeader() {
  const h = $('[data-zn-header]');
  if (h) shopHeader(h);
}

function renderFooter() {
  const f = $('[data-zn-footer]');
  if (!f) return;
  f.innerHTML = `
  <section class="sp-perks" aria-label="Защо да поръчаш от нас"><div class="wrap sp-perks__in">
    <div><span>💶</span><b>Плащаш при получаване</b><small>Без карта и без предплащане</small></div>
    <div><span>🚚</span><b>Доставка 1–2 работни дни</b><small>Еконт и Спиди${FREE_FROM ? ` · до офис безплатно от ${fmt(FREE_FROM)}` : ''}</small></div>
    <div><span>🛡️</span><b>${CONFIG.guaranteeDays} дни гаранция</b><small>Не си доволен – връщаме парите</small></div>
  </div></section>
  <footer class="sp-footer"><div class="wrap">
    <div class="sp-footer__cols">
      <div class="sp-footer__brand"><a class="sp-footer__logo" href="${L.home}"><img src="${LIFESTYLE.logo}" alt="Здравец Натура" width="170" height="73"></a>
        <p>Натурална козметика и пластири с пчелна отрова и билки – за ставите, кожата и уморените крака. 🇧🇬 Произведено за България.</p>
        <a class="sp-footer__phone" href="tel:${CONFIG.phoneHref}">📞 ${CONFIG.phone}</a></div>
      <div><h4>Магазин</h4><ul>${CATEGORIES.map(c => `<li><a href="${L.products}?cat=${c.id}">${esc(c.name)}</a></li>`).join('')}<li><a href="${L.products}">Всички продукти</a></li>${bfOn() ? `<li><a href="${L.bf}">★ Черен петък</a></li>` : ''}</ul></div>
      <div><h4>Помощ</h4><ul><li><a href="${L.delivery}">Доставка и плащане</a></li><li><a href="${L.delivery}#vrashtane">Връщане и гаранция</a></li><li><a href="${L.contacts}">Контакти</a></li><li><a href="${L.terms}">Общи условия</a></li><li><a href="${L.privacy}">Поверителност</a></li><li><a href="https://kzp.bg" rel="noopener">КЗП</a></li></ul></div>
      <div><h4>Най-поръчвани</h4><ul>${PRODUCTS.filter(p => p.bestseller).slice(0, 5).map(p => `<li><a href="${productUrl(p.id)}">${esc(p.shortName)}</a></li>`).join('')}</ul></div>
    </div>
    <div class="sp-footer__pay"><span>💶 Наложен платеж</span><span>📦 Еконт</span><span>📦 Спиди</span><span>🔒 Без данни за карта</span></div>
    <div class="sp-footer__legal">
      <p><a href="mailto:${CONFIG.email}">${CONFIG.email}</a> · <a href="${L.terms}">Данни за търговеца – в Общите условия</a> · Надзорен орган: Комисия за защита на потребителите.</p>
      <p>Продуктите на този сайт не са лекарства и не са предназначени за диагностика, лечение или профилактика на заболявания. Гелът, кремовете и спреевете са козметични продукти по смисъла на Регламент (ЕО) № 1223/2009. При здравословен проблем се консултирайте с лекар или фармацевт. Индивидуалното усещане може да се различава.</p>
      <p>© ${new Date().getFullYear()} Здравец Натура</p>
    </div>
  </div></footer>`;
}

function renderMobileBar() {
  if (!ROOT.hasAttribute('data-mbar') || $('.mbar')) return;
  const mb = document.createElement('div');
  mb.className = 'mbar';
  // на страницата на комплект „Поръчай“ поръчва точно него
  const kb = page === 'bundle' && bfOn() ? (bundleFromPath() || BUNDLES.find(b => b.lp)) : null;
  mb.innerHTML = `<a class="btn btn-outline" href="tel:${CONFIG.phoneHref}">📞 Обади се</a>` + (kb
    ? `<button class="btn btn-primary" type="button" data-bundle="${kb.id}"><span>🛒 Поръчай за ${fmt(kb.price)}</span></button>`
    : `<a class="btn btn-primary" data-mbar-go href="${bfOn() ? L.bf + '#oferti' : L.products}"><span>🛒 Поръчай</span></a>`);
  ROOT.appendChild(mb);
}
function refreshMobileBar() {
  const go = $('[data-mbar-go]');
  if (!go) return;
  if (countNow) { go.href = L.checkout; go.innerHTML = `<span>🛒 Поръчка (<b data-cart-count>${countNow}</b>)</span>`; }
}

/* ---------- components ---------- */
function productCard(p) { return shopCard(p); }

function bundleCard(b) {
  const sep = separateValue(b), save = sep - b.price;
  const free = b.freeShip && freeShipFor(b.price);
  const img = b.collage
    ? `<div class="collage ${b.collage.length === 2 ? 'two' : ''}">${b.collage.map(([src, alt]) => `<img src="${src}" alt="${esc(alt)}" loading="lazy">`).join('')}</div>`
    : `<img src="${b.id === 'bf5' && bfOn() && b.gift.length ? BF5_IMG_S : b.img}" alt="${esc(b.id === 'bf5' && bfOn() ? '5 гела BeeVenom и 3 пакета пластири за стави' : b.title)}" loading="lazy">`;
  const ribbon = b.featured ? '<div class="ribbon">★ Най-избиран</div>' : (free ? '<div class="ribbon green">Безплатна доставка</div>' : '');
  const pct = offPct(b, sep, save);
  return `<div class="offer ${b.featured ? 'featured' : ''}">
    ${ribbon}
    ${b.featured && /Най-избиран/.test(b.tier) ? '' : `<div class="tier">${esc(b.tier)}</div>`}
    <h3>${esc(b.title)}</h3>
    <div class="oimg">${pct ? `<div class="off-badge" aria-label="Намаление ${pct}% спрямо поотделно">−${pct}%</div>` : ''}${img}</div>
    <div class="contents">${esc(b.line)}</div>
    ${giftOn() && b.gift && b.gift.length ? `<div class="gift">🎁 Подарък: ${giftLabel(giftPacks(b))}${giftWas(giftPacks(b))}</div>` : ''}
    <div class="pricebox">${b.prev && bfOn() ? `<span class="bf-blink">Черен петък</span> <span class="xprice">${fmt(b.prev)}</span> ` : ''}<span class="now">${fmt(b.price)}</span><span class="per">${esc(b.perUnit)}</span></div>
    <div class="ship ${free ? 'free' : ''}">${free ? `🚚 ${shipHint()}` : `+ доставка от ${fmt(SHIP_FROM)} до офис`}</div>
    <div class="compare">Поотделно: ${(sp => [`продуктите ${fmt(sp.items)}`, sp.gift ? `пластирите ${fmt(sp.gift)}` : '', sp.ship ? `доставка ${fmt(sp.ship)}` : ''].filter(Boolean).join(' + ') + (sp.gift || sp.ship ? ` = ${fmt(sp.total)}` : ''))(separateParts(b))} · <b>спестяваш ${fmt(save)}</b></div>
    <div class="note">${esc(b.note)}</div>
    <button class="btn ${b.featured ? 'btn-primary' : 'btn-green'} btn-block btn-lg" type="button" data-bundle="${b.id}">Избирам ${new Set(b.items.map(x => x[0])).size > 1 ? 'комплекта' : esc(b.title.replace(' за стави', ''))} →</button>
    ${b.page ? `<a class="offer-more" href="/${b.page}">Какво има в пратката →</a>` : ''}
  </div>`;
}

function reviewCard(r) {
  return `<div class="review"><div class="stars" aria-label="5 от 5">★★★★★</div><p>„${esc(r.text)}“</p>
    <div class="who"><div class="av">${esc(r.name[0])}</div><div><b>${esc(r.name)}</b><span>${esc(r.city)} · ${esc(r.product)}</span><br><span class="verified">✓ Потвърдена поръчка</span></div></div></div>`;
}

function bindAddButtons(root = ROOT) {
  const fresh = el => { if (el.dataset.bound) return false; el.dataset.bound = '1'; return true; };
  $$('[data-add]', root).filter(fresh).forEach(b => b.addEventListener('click', () => {
    const p = P(b.dataset.add);
    addFlow({ store: p.store, qty: 1, btn: b, value: p.price, contentId: p.id });
  }));
  // „Добави на половин цена“ (количката и поръчката): скритият продукт с ½ цена; syncHalf проверява прага
  $$('[data-add-half]', root).filter(fresh).forEach(b => b.addEventListener('click', () => {
    const p = P(b.dataset.addHalf);
    addFlow({ store: HALF[p.id], qty: 1, btn: b, value: halfPriceOf(p), contentId: p.id });
  }));
  $$('[data-bundle]', root).filter(fresh).forEach(b => b.addEventListener('click', () => {
    const x = B(b.dataset.bundle);
    addFlow({ store: x.store, qty: 1, go: true, btn: b, value: x.price, contentId: x.id, bf: x.bf !== false });
  }));
  // пакет по ключ от PACKS (data-pack="skin3"): слага го в количката и води към поръчката. Ключът се чете при натискането –
  // на страницата на крема за кожа „Кошер“ (pages/koja.html) бутонът го сменя според избрания брой.
  $$('[data-pack]', root).filter(fresh).forEach(b => b.addEventListener('click', () => {
    const k = Object.values(PACKS).flat().find(x => x.key === b.dataset.pack);
    const kb = k ? null : B(b.dataset.pack); // или комплект по id от BUNDLES (data-pack="kj3")
    // data-pack-to="/poruchka-krem": пакетът отива в своя поръчка (тя получава номера му в ?p=), а не в общата /kasa
    const to = x => b.dataset.packTo ? b.dataset.packTo + '?p=' + x.store : '';
    if (k) addFlow({ store: k.store, qty: 1, go: true, btn: b, value: k.price, contentId: k.key, bf: !!(k.bundle && B(k.bundle) && B(k.bundle).bf !== false), to: to(k) });
    else if (kb) addFlow({ store: kb.store, qty: 1, go: true, btn: b, value: kb.price, contentId: kb.id, bf: kb.bf !== false, to: to(kb) });
  }));
}

/* ---------- pages ---------- */
function renderHome() {
  const best = PRODUCTS.filter(p => p.bestseller).slice(0, 4);
  const el = $('#bestsellers'); if (el) el.innerHTML = best.map(productCard).join('');
  const cats = $('#cats'); if (cats) cats.innerHTML = CATEGORIES.map(c => `<a class="card catcard" href="${L.products}?cat=${c.id}"><img src="${c.img}" alt="" loading="lazy"><div><h3>${c.name}</h3><p>${c.desc}</p><span class="go">Разгледай →</span></div></a>`).join('');
  const rv = $('#reviews'); if (rv) rv.innerHTML = REVIEWS.slice(0, 3).map(reviewCard).join('');
  const bfb = $('#bf-band'); if (bfb && !bfOn()) bfb.remove();
  const bfc = $('#bf-card'); if (bfc) bfc.innerHTML = bundleCard(B('bf3'));
}

function renderBF() {
  // Черният петък приключи: страницата води към гела със седмичната оферта
  if (!bfOn()) { location.replace(productUrl('gel')); return; }
  const o = $('#offers'); if (o) o.innerHTML = BUNDLES.filter(b => b.bf !== false).map(bundleCard).join('');
  const rv = $('#reviews'); if (rv) rv.innerHTML = REVIEWS.map(reviewCard).join('');
  track('ViewContent', { content_ids: ['bf5'], content_type: 'product', value: B('bf5').price, currency: 'EUR' });
}

/* ---------- страница на един комплект за Черния петък (/sprey-gel, /gel-krem) ----------
   Всичко е от BUNDLES (lp): снимките от рекламите, продуктите в пратката с цените им поотделно,
   как се ползват заедно. Бутоните поръчват комплекта (data-bundle), подаръкът се добавя сам. */
const SEP_NAME = { spray: 'спрей', gel: 'гел', bvcream: 'крем', hyal: 'хиалуронов крем', vein: 'крем за вени', skin: 'крем за кожа', plastiri: 'пластири' };
function renderBundlePage() {
  const root = $('#kp');
  if (!root) return;
  const b = bundleFromPath() || BUNDLES.find(x => x.lp);
  const lp = b.lp, on = bfOn();
  // след Черния петък тези страници не показват старата оферта – водят към гела със седмичната оферта
  if (!on) { location.replace(productUrl('gel')); return; }
  const parts = b.items.map(([id, n]) => ({ p: P(id), n }));
  const gp = giftPacks(b), giftN = 12 * gp;
  const sp = separateParts(b), save = sp.total - b.price;
  const sepLine = parts.map(({ p, n }) => `${n > 1 ? `${n} × ` : ''}${SEP_NAME[p.id] || p.shortName} ${fmt(p.price * n)}`)
    .concat(sp.gift ? [`пластири ${fmt(sp.gift)}`] : []).join(' + ');
  const thumb = p => (p.bundleOnly ? p.img : productLook(p).img);
  const title = `${b.title} + ${giftN} пластира подарък`;
  document.title = `${title} за ${fmt(b.price)} – Черен петък | Здравец Натура`;
  const buy = (cls = '') => `<button class="btn btn-primary btn-lg btn-block ${cls}" type="button" data-bundle="${b.id}">Поръчай комплекта за ${fmt(b.price)}</button>`;
  const ship = `🚚 Доставка до офис на Еконт или Спиди – ${fmt(SHIP_FROM)} · до адрес – ${fmt(ADDR_PRICE)}`;
  root.innerHTML = `
  <section class="bf bf-hero kp-hero">
    <div class="wrap">
      <div class="bf-hero__head">
        <span class="eyebrow">⚫ Черен петък · само до 30 ноември</span>
        <h1>${esc(b.title)} + <span class="gold">${giftN} пластира подарък</span></h1>
        <p class="lead kp-lead">${esc(lp.lead)}</p>
      </div>
      <div class="heroimg"><img src="${lp.banner}" alt="${esc(title)} за ${fmt(b.price)}" width="900" height="1125" fetchpriority="high"></div>
      <div class="bf-buy">
        ${on ? `<p class="bf-buy__price"><b>${fmt(b.price)}</b><span>за всичко · ${esc(parts.map(({ p }) => SEP_NAME[p.id] || p.shortName).join(' + '))} + ${giftN} пластира подарък</span></p>
        <p class="kp-sep">Поотделно: ${sepLine} = <s>${fmt(sp.total)}</s> · <b>спестяваш ${fmt(save)}${(pct => pct ? ` (−${pct}%)` : '')(offPct(b, sp.total, save))}</b></p>
        ${buy()}
        <p class="bf-buy__ship">${ship}</p>
        <p class="bf-buy__trust">💶 Плащаш при получаване · 🛡️ ${CONFIG.guaranteeDays} дни гаранция · 📞 <a href="tel:${CONFIG.phoneHref}">${CONFIG.phone}</a></p>`
        : `<div class="kp-ended"><h2>Черният петък приключи</h2><p>Този комплект беше само до 30 ноември. Виж продуктите на обичайните им цени.</p><a class="btn btn-primary btn-lg btn-block" href="${L.products}?cat=stavi">Продукти за стави →</a></div>`}
      </div>
      ${on ? `<div class="bf-hero__more">
        <div class="cd-label">Важи до 30 ноември, 23:59 ч. или до изчерпване на наличностите. Остават:</div>
        <div class="countdown" data-countdown></div>
      </div>` : ''}
    </div>
  </section>

  <section class="section" style="background:#fff">
    <div class="wrap split kp-box">
      <img class="round" src="${lp.box}" alt="Какво има в пратката: ${esc(b.line)}" loading="lazy" width="900" height="1125">
      <div>
        <span class="eyebrow">Какво има в пратката</span>
        <h2>${parts.length} продукта + ${giftN} пластира подарък</h2>
        <ul class="kp-items">
          ${parts.map(({ p, n }) => `<li><img src="${thumb(p)}" alt="" width="84" height="84" loading="lazy"><div><b>${n > 1 ? `${n} × ` : ''}${esc(p.name)}</b><small>${esc((lp.sizes || {})[p.id] || p.size)}</small><p>${esc((lp.roles || {})[p.id] || p.short)}</p></div><span class="kp-price">${fmt(p.price * n)}</span></li>`).join('')}
          ${gp ? `<li class="kp-gift"><img src="${GIFT_IMG}" alt="" width="84" height="84" loading="lazy"><div><b>🎁 Подарък: ${esc(giftLabel(gp))}</b><small>${gp > 1 ? `${gp} плика по 12 бр.` : '12 бр. в плик с цип · 7 × 10 см'}</small><p>${esc((lp.roles || {}).plastiri || '')}</p></div><span class="kp-price"><s>${fmt(sp.gift)}</s> 0 €</span></li>` : ''}
        </ul>
        ${on ? `<p class="kp-total">Поотделно <s>${fmt(sp.total)}</s> · сега <b>${fmt(b.price)}</b> за всичко</p>${buy('kp-mid')}` : ''}
      </div>
    </div>
  </section>

  ${lp.routine ? `<section class="section">
    <div class="wrap">
      <div class="center"><span class="eyebrow">Как да ги ползваш заедно</span><h2>Една лесна грижа за целия ден</h2></div>
      <div class="kp-steps">${lp.routine.map(([t, d]) => `<div class="t"><b>${esc(t)}</b><p>${esc(d)}</p></div>`).join('')}</div>
      <p class="disclaimer">Козметични продукти за външна употреба – не са лекарство. Индивидуалното усещане може да се различава.</p>
    </div>
  </section>` : ''}

  ${lp.life ? `<section class="section problem">
    <div class="wrap split">
      <div>
        <span class="eyebrow">Познато ли ти е?</span>
        <h2>${esc(lp.lifeTitle || 'Грижа за ставите всеки ден')}</h2>
        <div class="list">
          <div>Сутрин първите крачки са най-трудни.</div>
          <div>По стълбите се хващаш за парапета.</div>
          <div>След градината или дълъг ден на крака кръстът и раменете са схванати.</div>
        </div>
        <p style="margin-top:18px">Затова събрахме в една пратка ${esc(parts.map(({ p }) => SEP_NAME[p.id] || p.shortName).join(' и '))} с пчелна отрова – за редовна грижа у дома, всеки ден.</p>
      </div>
      <img class="round" src="${lp.life}" alt="" loading="lazy" width="900" height="1125">
    </div>
  </section>` : ''}

  <section class="section">
    <div class="wrap">
      <div class="center"><span class="eyebrow">Съставки</span><h2>Какво има вътре</h2></div>
      <div class="kp-ingr">${parts.map(({ p }) => `<div><h3>${esc(p.shortName)}</h3><ul class="checks">${(p.ingredients || []).map(([n, d]) => `<li><b>${esc(n)}</b> – ${esc(d)}</li>`).join('')}</ul></div>`).join('')}</div>
    </div>
  </section>`;
  // FAQ: доставката по комплекта
  $$('[data-kp-ship]').forEach(el => { el.textContent = `${fmt(SHIP_FROM)} до офис на Еконт или Спиди и ${fmt(ADDR_PRICE)} до адрес`; });
  $$('[data-kp-price]').forEach(el => { el.textContent = fmt(b.price); });
  $$('[data-kp-title]').forEach(el => { el.textContent = title; });
  const fb = $('#kp-final-buy');
  if (fb) fb.innerHTML = on ? `${buy('kp-final__btn')}<p class="small" style="color:#e9d9a8;margin-top:10px;font-weight:700">${ship}</p>` : '';
  if (!on) { const f = $('.kp-final'); if (f) f.remove(); }
  track('ViewContent', { content_ids: [b.id], content_type: 'product', value: b.price, currency: 'EUR' });
}

function renderProducts() {
  const q = new URLSearchParams(location.search);
  // ?zone= идва от зоните на началната страница (ZONES в landing-data.js)
  const zone = ZONES.find(z => z.id === q.get('zone')); // landing-data.js е на всяка страница
  let cat = zone ? 'zone' : q.get('cat') || 'all', sort = 'pop';
  const term = (q.get('q') || '').trim().toLowerCase();
  const chips = $('#chips'), grid = $('#grid');
  const order = PRODUCTS.map((p, i) => [p, i]);
  const draw = () => {
    chips.innerHTML = (zone ? [['zone', zone.name]] : []).concat([['all', 'Всички']], CATEGORIES.map(c => [c.id, c.name])).map(([id, n]) => `<button class="${cat === id ? 'on' : ''}" data-cat="${id}" type="button" role="tab" aria-selected="${cat === id}">${n}</button>`).join('');
    let list = order.filter(([p]) => (cat === 'all' || (cat === 'zone' ? zone.ids.includes(p.id) : p.cat === cat)) && (!term || [p.name, p.short].join(' ').toLowerCase().includes(term)));
    if (sort === 'pop' && cat === 'zone') list.sort((a, b) => zone.ids.indexOf(a[0].id) - zone.ids.indexOf(b[0].id));
    else if (sort === 'pop') list.sort((a, b) => ((b[0].bestseller ? 1 : 0) - (a[0].bestseller ? 1 : 0)) || a[1] - b[1]);
    if (sort === 'asc') list.sort((a, b) => fromPrice(a[0]) - fromPrice(b[0]));
    if (sort === 'desc') list.sort((a, b) => fromPrice(b[0]) - fromPrice(a[0]));
    grid.innerHTML = list.map(([p]) => productCard(p)).join('');
    $('#found').textContent = `${list.length} ${list.length === 1 ? 'продукт' : 'продукта'}`;
    // четирите вида пластири за стави: сравнение под картите, щом в списъка има поне два от тях
    const cmpOn = !term && typeof PATCH_COMPARE === 'object' && list.filter(([p]) => PATCH_COMPARE.some(x => x.id === p.id)).length >= 2;
    const cmp = $('#cmp'), cmpLink = $('#cmp-link');
    if (cmp) cmp.innerHTML = cmpOn ? patchCompareHtml('') : '';
    if (cmpLink) cmpLink.hidden = !cmpOn;
    $$('[data-cat]', chips).forEach(b => b.addEventListener('click', () => { cat = b.dataset.cat; history.replaceState(null, '', cat === 'zone' ? `${L.products}?zone=${zone.id}` : cat === 'all' ? L.products : `${L.products}?cat=${cat}`); draw(); }));
    bindAddButtons(grid);
    const c = CATEGORIES.find(x => x.id === cat);
    const zn = cat === 'zone';
    $('#cat-title').textContent = term ? `Търсене: „${q.get('q')}“` : zn ? zone.name : c ? c.name : 'Всички продукти';
    $('#crumb').textContent = zn ? zone.name : c ? c.name : 'Продукти';
    $('#cat-desc').textContent = zn ? `${zone.sub}. Първият е най-поръчваният. Плащаш при получаване.` : c ? c.desc + '. Плащаш при получаване.' : 'Натурална козметика и пластири с пчелна отрова и билки. Плащаш при получаване.';
  };
  $('#sort').addEventListener('change', e => { sort = e.target.value; draw(); });
  draw();
}

function renderProduct() {
  const q = new URLSearchParams(location.search);
  // тестово копие на страница на продукт (на свой адрес, преди да смени живата): <div id="product" data-p="spray">.
  // Не се индексира от търсачките и сочи към истинската страница на продукта.
  const testId = ($('#product') || {}).dataset ? $('#product').dataset.p : '';
  const fromQuery = P(PID_ALIAS[q.get('p')] || q.get('p'));
  const p = fromQuery || productFromPath() || P(testId) || P('gel');
  // noindex само когато продуктът идва от data-p (тестово копие) – не и при ?p=… или собствен адрес
  if (testId && !fromQuery && !productFromPath()) {
    const robots = document.createElement('meta'); robots.name = 'robots'; robots.content = 'noindex, nofollow'; document.head.appendChild(robots);
    const canon = document.querySelector('link[rel="canonical"]') || document.head.appendChild(Object.assign(document.createElement('link'), { rel: 'canonical' }));
    canon.href = location.origin + productUrl(p.id);
  }
  document.title = `${p.name} | Здравец Натура`;
  // дългата страница в стила на beeevenom.eu (landing.js)
  if (renderLanding) {
    renderLanding(p);
    const initial = $('.sp-opts-data');
    const config = initial && JSON.parse(initial.textContent);
    const selected = config && config.opts.find(o => o.key === config.sel);
    track('ViewContent', {content_ids:[p.id === 'spray' && selected ? String(selected.store) : p.id], content_type:'product', value:selected ? selected.price : p.price, currency:'EUR', content_name:p.shortName, variant:selected ? selected.key : p.id});
    return;
  }
  const cat = CATEGORIES.find(c => c.id === p.cat);
  const imgs = [p.img].concat(p.gallery || []);
  const packs = p.packs ? PACKS[p.packs] : null;
  const gift = giftOn() && p.packs === 'gel';
  let sel = packs ? (packs.find(x => x.featured) || packs[0]).key : null;
  const root = $('#product');
  root.innerHTML = `
    <div class="breadcrumbs"><a href="${L.home}">Начало</a> › <a href="${L.products}?cat=${cat.id}">${cat.name}</a> › ${esc(p.shortName)}</div>
    <div class="pp">
      <div class="gallery">
        <div class="main"><img id="mainimg" src="${imgs[0]}" alt="${esc(p.name)}"></div>
        ${imgs.length > 1 ? `<div class="thumbs">${imgs.map((s, i) => `<button type="button" class="${i ? '' : 'on'}" data-img="${s}" aria-label="Снимка ${i + 1}"><img src="${s}" alt="" loading="lazy"></button>`).join('')}</div>` : ''}
      </div>
      <div class="pinfo">
        ${p.id === 'gel' && giftOn() ? `<span class="tag dark static">★ ${esc(PROMO)}</span>` : ''}
        <h1>${esc(p.name)}</h1>
        <div class="size">${esc(p.size)}</div>
        <p class="lead">${esc(p.short)}</p>
        <ul class="checks">${p.bullets.map(b => `<li>${esc(b)}</li>`).join('')}</ul>
        ${packs ? `<div class="packs" role="radiogroup" aria-label="Избери количество">${packs.map(k => {
            const free = k.bundle && B(k.bundle).freeShip && freeShipFor(k.price);
            const sub = [k.sub, free ? shipHint().toLowerCase() : ''].filter(Boolean).join(' · ');
            return `
          <label class="pack ${k.key === sel ? 'on' : ''}">${k.featured ? '<span class="flag">Най-избиран</span>' : ''}
            <input type="radio" name="pack" value="${k.key}" ${k.key === sel ? 'checked' : ''}>
            <span class="pl"><b>${esc(k.label)}${hasGift(k.store) ? ' + ' + giftTextFor(k.store) : ''}</b><span>${esc(sub)}</span></span>
            <span class="pp-price">${fmt(k.price)}</span></label>`; }).join('')}</div>`
          : `<div class="buyrow"><span class="price big">${fmt(p.price)}</span>
             <div class="qty"><button type="button" data-q="-1" aria-label="По-малко">−</button><input id="qty" type="number" min="1" max="20" value="1" aria-label="Количество"><button type="button" data-q="1" aria-label="Повече">+</button></div></div>`}
        ${bfOn() && !gift ? `<div class="gift">🎁 Подарък при ${GIFT_FROM} и повече броя до 30 ноември: ${GIFT_TEXT.replace(' подарък', '')}</div>` : ''}
        <div class="buybox">
          <button class="btn btn-primary btn-lg btn-block" id="buynow" type="button">Купи сега — плащаш при получаване</button>
          <button class="btn btn-outline btn-block" id="addcart" type="button">Добави в количката</button>
        </div>
        <div class="mini-trust"><div>💶 Плащане при доставка</div><div>🚚 1–2 работни дни</div><div>🛡️ ${CONFIG.guaranteeDays} дни гаранция</div><div>🇧🇬 Произведено за България</div><div>📞 ${CONFIG.phone} · поръчка по телефона</div></div>
      </div>
    </div>
    <div class="ptabs narrow">
      <h2>Съставки</h2>
      <div class="ingr-list">${p.ingredients.map(([n, d]) => `<div><b>${esc(n)}</b> — ${esc(d)}</div>`).join('')}<div>Пълният състав е на опаковката.</div></div>
      <h2>Как се използва</h2><p>${esc(p.usage)}</p>
      <h2>Важно</h2>
      ${p.wellness ? `<div class="warn">Не е лекарство и не замества лечението или разнообразното хранене. Не поставяй върху наранена или раздразнена кожа. При заболяване, прием на лекарства, бременност или кърмене се посъветвай с лекар преди употреба. Не е подходящ за деца. Съхранявай далеч от деца.</div>` : `<div class="warn">Само за външна употреба. Не нанасяй върху наранена или раздразнена кожа и избягвай контакт с очите. ${/пчелна отрова/i.test(p.name + p.short) ? '<b>Не използвай при алергия към пчелни продукти (ужилвания, мед, прополис).</b> ' : ''}Преди първата употреба направи тест на малък участък кожа. При бременност, кърмене или здравословен проблем се консултирай с лекар. Съхранявай далеч от деца.</div>`}
    </div>`;
  $$('[data-img]', root).forEach(b => b.addEventListener('click', () => { $('#mainimg').src = b.dataset.img; $$('[data-img]', root).forEach(x => x.classList.toggle('on', x === b)); }));
  $$('input[name=pack]', root).forEach(r => r.addEventListener('change', () => { sel = r.value; $$('.pack', root).forEach(l => l.classList.toggle('on', $('input', l).checked)); }));
  $$('[data-q]', root).forEach(b => b.addEventListener('click', () => { const i = $('#qty'); i.value = Math.max(1, Math.min(20, (+i.value || 1) + +b.dataset.q)); }));
  const doAdd = (go, btn) => {
    if (packs) {
      const k = packs.find(x => x.key === sel);
      addFlow({ store: k.store, qty: 1, go, btn, value: k.price, contentId: k.key, bf: !!(k.bundle && B(k.bundle).bf !== false) });
    } else addFlow({ store: p.store, qty: Math.max(1, Math.min(20, +$('#qty').value || 1)), go, btn, value: p.price, contentId: p.id });
  };
  $('#buynow').addEventListener('click', e => doAdd(true, e.currentTarget));
  $('#addcart').addEventListener('click', e => doAdd(false, e.currentTarget));
  const rel = $('#related');
  if (rel) { rel.innerHTML = PRODUCTS.filter(x => x.cat === p.cat && x.id !== p.id).concat(PRODUCTS.filter(x => x.cat !== p.cat)).slice(0, 4).map(productCard).join(''); bindAddButtons(rel); }
  // отзиви само за същия продукт; без тях разделът се маха
  const rv = $('#reviews');
  if (rv) {
    const r = REVIEWS.filter(x => p.shortName.toLowerCase().includes(x.product.toLowerCase().split(' ')[0]));
    if (r.length) rv.innerHTML = r.slice(0, 3).map(reviewCard).join(''); else { const sec = rv.closest('section'); if (sec) sec.remove(); }
  }
  track('ViewContent', { content_ids: [p.id], content_type: 'product', value: p.price, currency: 'EUR' });
}

/* ---------- поръчката: над формата на ConvertBuilder ---------- */
function renderCheckoutHelper() {
  const box = $('#co-helper');
  if (!box) return;
  // старата страница за поръчка води към фунията (там са ъпселът и даунселът); количката е обща
  if (L.checkout !== '/poruchka' && location.pathname.replace(/\/$/, '') === '/poruchka') { location.replace(L.checkout + location.search); return; }
  const storeName = id => { const x = PRODUCTS.find(p => p.store === id) || BUNDLES.find(b => b.store === id); return x ? (x.title || x.name) : ''; };
  let working = false;
  let packCheck = {valid:true,allowed:0,boxes:[]}, packEditing = false, packSaving = false;
  function packForm(items) {
    packCheck = comboState(items);
    let node = document.getElementById('zn-boxes');
    if (!packCheck.allowed) { if (node) node.remove(); packEditing=false; return; }
    if (!node) {
      node = document.createElement('section');
      node.id = 'zn-boxes';
      node.className = 'wrap';
      box.after(node);
    }
    const {allowed, boxes, valid} = packCheck;
    const signature = [allowed, ...boxes].join('/');
    if (packSaving || (node.dataset.signature === signature && node.childElementCount)) return;
    node.dataset.signature=signature;
    packEditing = !valid;
    const names=Object.entries(PATCH_IN_COMBO);
    node.innerHTML = '<div class="zn-mix">'+
      (valid ? '<button type="button" class="zn-edit">Промени видовете лепенки</button>' :
       '<b role="alert">Провери комплекта. Избери точно '+allowed+' кутии и запази избора.</b>')+
      '<div class="zn-edit-body" '+(valid?'hidden':'')+'>'+
      Array.from({length:allowed},(_,i)=>'<label>Кутия '+(i+1)+'<select><option value="">Избери вид</option>'+names.map(([key,id])=>'<option value="'+id+'" '+(boxes[i]===id?'selected':'')+'>'+esc(P(key).shortName)+'</option>').join('')+'</select></label>').join('')+
      '<button class="zn-apply" type="button">Запази избора</button> <span role="status"></span></div></div>';
    const edit = node.querySelector('.zn-edit'), panel=node.querySelector('.zn-edit-body'), apply=node.querySelector('.zn-apply');
    if (edit) edit.onclick=()=>{packEditing=!packEditing; panel.hidden=!packEditing; edit.textContent=packEditing?'Откажи промените':'Промени видовете лепенки';};
    apply.onclick=async()=>{
      if (working || packSaving) return;
      const fields=[...node.querySelectorAll('select')], status=node.querySelector('[role=status]');
      const missing=fields.find(field=>!inComboOf(+field.value));
      if (missing) {status.textContent='Избери вид за всяка кутия.';missing.focus();return;}
      const desired=fields.map(field=>+field.value);
      apply.disabled=true; working=packSaving=true; status.textContent='Запазваме…';
      try {
        const before=comboState((await Cart.get()).items||[]);
        if(before.allowed!==allowed) throw Error('changed');
        for(const id of new Set(before.boxes.concat(desired))){
          const n=desired.filter(x=>x===id).length, was=before.boxes.filter(x=>x===id).length;
          if(n===was) continue;
          if(was) await Cart.remove(id,true);
          if(n) await Cart.add(id,n,true);
        }
        const check=comboState((await Cart.get()).items||[]);
        if (!check.valid || check.boxes.sort().join()!==desired.sort().join()) throw Error('incomplete');
        packEditing=false; node.dataset.signature='';
      } catch(e) { status.textContent='Провери избора и натисни „Запази избора“ отново.'; }
      finally { working=packSaving=false; apply.disabled=false; await draw(); }
    };
  }
  function stopInvalid(e) {
    if (e.type==='click' && !e.target.closest('.payment-step-wrapper .next-prev-buttons')) return;
    if (e.type==='submit' && !e.target.closest('.payment-step-wrapper') && !e.target.querySelector('.payment-step-wrapper')) return;
    if (ghkWaiting()) {e.preventDefault();e.stopImmediatePropagation();ghkCount=0;ghkShipping();toast('Изчакай да се преизчисли доставката. Ако сумата не се обнови, презареди страницата.',true);return;}
    if (!packEditing && !packSaving && packCheck.valid && !working) return;
    e.preventDefault(); e.stopImmediatePropagation();
    if (packEditing || !packCheck.valid) {
      const node=document.getElementById('zn-boxes');
      if(node) {node.scrollIntoView({block:'center'}); const status=node.querySelector('[role=status]'); if(status) status.textContent='Първо запази избора на лепенки.';}
    }
  }
  document.addEventListener('click',stopInvalid,true);
  document.addEventListener('submit',stopInvalid,true);

  async function draw() {
    if (packSaving) return;
    await syncCombos();
    const o = await Cart.get();
    packForm(o.items||[]);
    const items = o.items || [];
    const ids = items.map(i => i.productId);
    const main = items.filter(i => !isGift(i));
    const sprayOrder = containsSpray(main);
    const announcement = $('.sp-announce');
    if (announcement) announcement.hidden = sprayOrder;
    if (!main.length) {
      drawBumps([]);
      box.innerHTML = `<div class="box empty"><h2>Количката е празна</h2><p class="lead">Избери продукт или комплект — поръчката отнема по-малко от минута.</p>
        <div class="row-btns">${bfOn() ? `<a class="btn btn-primary btn-lg" href="${L.bf}#oferti">Виж офертите за Черен петък</a>` : ''}<a class="btn btn-outline btn-lg" href="${L.products}">Всички продукти</a></div>
        <p>Или поръчай по телефона: <a href="tel:${CONFIG.phoneHref}"><b>${CONFIG.phone}</b></a></p></div>`;
      document.documentElement.classList.add('zn-cart-empty');
      return;
    }
    document.documentElement.classList.remove('zn-cart-empty');
    drawBumps(items);
    // по-изгоден комплект: 1 гел или 2 гела → 3 гела
    let up = '';
    const gel1 = P('gel').store, b2 = B('bf2').store, b3 = B('bf3');
    if (!ids.includes(b3.store) && !ids.includes(B('bf5').store)) {
      const from = ids.includes(b2) ? B('bf2') : (ids.includes(gel1) ? { store: gel1, price: P('gel').price, title: '1 гел' } : null);
      if (from) up = `<div class="box upgrade"><div><h2>По-изгодно: 3 гела за ${fmt(b3.price)}</h2>
        <p>Вместо ${esc(from.title.replace(' за стави', ''))} за ${fmt(from.price)} вземи <b>3 гела</b> — само <b>+${fmt(b3.price - from.price)}</b>, около 6 седмици грижа без прекъсване.</p></div>
        <button class="btn btn-primary" type="button" data-swap="${from.store}">Да, искам 3 гела</button></div>`;
    }
    const dm = sprayOrder ? null : dealsMsg(items);
    box.innerHTML = `
      ${dm ? `<div class="ship-progress${dm.done ? ' is-done' : ''}">${dm.done ? '🎉 ' : '🚚 '}${dm.text}${dm.done ? '' : `<div class="bar"><i style="width:${dm.pct}%"></i></div>`}</div>` : ''}
      ${halfNote ? `<p class="halfnote">${esc(halfNote)}</p>` : ''}
      ${up}
      ${giftOn() && items.some(isGift) ? `<p class="giftnote">🎁 Подаръкът (${giftLabel(items.find(isGift).quantity || 1)}) е в поръчката ти.</p>` : ''}`;
    $$('[data-swap]', box).forEach(b => b.addEventListener('click', () => run(b, async () => { await Cart.remove(+b.dataset.swap); await Cart.add(b3.store, 1); })));
  }
  async function run(btn, fn) {
    if (working) return;
    working = true; btn.disabled = true; btn.textContent = 'Момент…';
    try { await fn(); await syncGift(); } catch (e) { toast('Не се получи. Опитай пак или се обади:', true); }
    working = false; draw();
  }

  // Бъмп офертите: отметки точно над бутона „Завърши поръчката“ във формата на ConvertBuilder.
  // Отметката добавя скрития продукт със специалната цена, махането ѝ го маха.
  let bumpItems = [];
  function drawBumps(items) {
    bumpItems = items; ghkLoaded=true; ghkShipping();
    const btns = document.querySelector('.payment-step-wrapper .next-prev-buttons');
    let host = document.getElementById('zn-bumps');
    const ids = items.map(i => i.productId);
    const inBundles = BUNDLES.filter(b => ids.includes(b.store)).flatMap(b => b.items.map(x => x[0]));
    // над прага: вместо бъмп офертите – до 3 продукта на половин цена (вече добавените стоят отметнати)
    // изключените бъмпове (off) не се предлагат и с −50%; ако вече са в количката, стоят отметнати
    const noBump = BUMPS.filter(b => b.off).map(b => b.id);
    const unlocked = halfPlan(items).unlocked;
    const halfList = unlocked ? PRODUCTS.filter(p => HALF[p.id] && ids.includes(HALF[p.id]) && !ids.includes(p.store))
      .concat(halfOffers(items).filter(p => !noBump.includes(p.id))).slice(0, 3).map(p => ({ id: p.id, store: HALF[p.id], price: halfPriceOf(p), title: p.shortName, text: p.short, half: true })) : [];
    const list = (unlocked ? BUMPS.filter(b => ids.includes(b.store)) : BUMPS.filter(b => (!b.off || ids.includes(b.store)) && !inBundles.includes(b.id) && !ids.includes(P(b.id).store))).concat(halfList);
    if (containsSpray(items) || !btns || !items.some(i => !isGift(i)) || !list.length) { if (host) host.remove(); return; }
    if (!host || host.nextElementSibling !== btns) {
      if (host) host.remove();
      host = document.createElement('div');
      host.id = 'zn-bumps';
      btns.parentElement.insertBefore(host, btns);
    }
    host.innerHTML = `<p class="zn-bumps-title">${halfList.length ? `Поръчката ти е от ${fmt(HALF_FROM)} нагоре – добави с отстъпка до 50%` : 'Специално само към тази поръчка:'}</p>` + list.map(b => {
      const p = P(b.id), on = ids.includes(b.store);
      return `<div class="zn-bump${on ? ' on' : ''}${b.half ? ' zn-bump--half' : ''}" role="checkbox" tabindex="0" aria-checked="${on}" data-bump="${b.id}" data-store="${b.store}">
        <span class="zn-bump-head"><span class="zn-box" aria-hidden="true"></span><span>Да, добави <b>${esc(b.title)}</b> за <b class="zn-price">${fmt(b.price)}</b> <s>${fmt(p.price)}</s>${b.half ? ` <span class="zn-off">${addonDiscount(p)}</span>` : ''}</span></span>
        <span class="zn-bump-body"><img src="${productLook(p).img}" alt=""><span>${b.half ? 'Специална цена само към тази поръчка. Идва в същата пратка.' : esc(b.text)}</span></span></div>`;
    }).join('');
    host.querySelectorAll('[data-bump]').forEach(el => {
      const toggle = async () => {
        if (working) return;
        const b = { store: +el.dataset.store }, on = el.getAttribute('aria-checked') === 'true';
        working = true; el.classList.add('busy');
        try { if (on) await Cart.remove(b.store); else await Cart.add(b.store, 1); await syncGift(); }
        catch (e) { toast('Не се получи. Опитай пак или се обади:', true); }
        working = false; draw();
      };
      el.addEventListener('click', toggle);
      el.addEventListener('keydown', e => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); toggle(); } });
    });
  }
  // Доставката. Над прага за безплатна доставка формата показва друг списък и сама избира първия ред
  // („До адрес“, платен), макар офисът да е безплатен. Пазим избора на клиента (и при следващо влизане –
  // localStorage „zn_ship“); ако още не е избирал – избираме офиса на Еконт (безплатен от прага нагоре).
  // Оправяме и надписите, и подсказката в полето за адрес.
  let shipKind = local.get('zn_ship', null);
  if (!['econt', 'speedy', 'address'].includes(shipKind)) shipKind = null;
  let autoClicks = 0; // предпазител: формата да не се върти в кръг, ако не приеме избора
  let picking = false; // нашият избор (офисът по подразбиране) не се пази като избор на клиента
  const kindOf = t => /спиди|speedy/i.test(t) ? 'speedy' : /еконт|econt/i.test(t) ? 'econt' : 'address';
  const SHIP_LABEL = { econt: 'До офис на Еконт', speedy: 'До офис на Спиди', address: 'До адрес (с куриер)' };
  const ADDR_HINT = { econt: 'Офис на Еконт – име или адрес на офиса', speedy: 'Офис на Спиди – име или адрес на офиса', address: 'Улица, номер, блок, вход, апартамент' };
  document.addEventListener('change', e => {
    const t = e.target;
    if (e.isTrusted && !picking && t && t.name === 'shippingOption' && t.closest('label')) { shipKind = kindOf(t.closest('label').textContent); local.set('zn_ship', shipKind); }
  }, true);
  // ConvertBuilder applies and verifies the shipping waiver on the real order.
  const ghkCoupon = 'ZNGHK3W7H2Q26';
  let ghkLoaded = false, ghkLast = 0, ghkCount = 0, ghkSeen = null;
  function ghkShipping() {
    const form = document.querySelector('.payment-step-wrapper');
    if (!form || !ghkLoaded) return;
    const d = form.querySelector('.shipping-discount-wrapper'), on = freeGhk(bumpItems);
    const own = !!d && d.textContent.includes(ghkCoupon) && getComputedStyle(d).display !== 'none';
    const inp = form.querySelector('.apply-code-input'), apply = form.querySelector('.discount-code-btn');
    const target = on ? 'add' : 'remove';
    if (ghkSeen !== target) {ghkCount=ghkLast=0;ghkSeen=target;}
    d?.classList.toggle('zn-ghk-code', own);
    form.classList.toggle('zn-ghk-three',on);
    if (on === own) {ghkCount=0; return;}
    if (ghkCount>=3 || Date.now()-ghkLast<2800) return;
    if (on && (!inp || !apply || !form.querySelector('.cart-row'))) return;
    ghkLast=Date.now(); ghkCount++;
    if (on) {
      inp.value=ghkCoupon;
      inp.dispatchEvent(new Event('input',{bubbles:true}));
      inp.dispatchEvent(new Event('change',{bubbles:true}));
      apply.click();
    } else {
      d.querySelector('.remove-discount-btn')?.click();
    }
  }
  function ghkWaiting(){
    const form=document.querySelector('.payment-step-wrapper');
    if (!form || !ghkLoaded) return false;
    const shipping=form.querySelector('.shipping-wrapper .subtotal-price');
    const disc=form.querySelector('.shipping-discount-wrapper');
    const val=el=>parseFloat((el?.textContent||'').replace(',','.').replace(/[^0-9.]/g,''))||0;
    const active=disc?.textContent.includes(ghkCoupon) && getComputedStyle(disc).display!=='none';
    if(!freeGhk(bumpItems)) return !!active;
    return val(shipping)>0 && (!active || val(disc.querySelector('.subtotal-price'))<val(shipping));
  }
  function fixShipping() {
    ghkShipping();
    const wrap = document.querySelector('.payment-step-wrapper [data-role="shipping-methods"]');
    if (!wrap) return;
    const rows = [...wrap.querySelectorAll('label')].map(l => {
      const inp = l.querySelector('input[type="radio"]'), name = l.querySelector('span:not(.price)');
      return inp && name ? { l, inp, name, kind: kindOf(name.textContent) } : null;
    }).filter(Boolean);
    if (!rows.length) return;
    rows.forEach(r => {
      const tn = [...r.name.childNodes].find(n => n.nodeType === 3 && n.textContent.trim());
      if (tn && tn.textContent.trim() !== SHIP_LABEL[r.kind]) tn.textContent = SHIP_LABEL[r.kind];
    });
    let cur = rows.find(r => r.inp.checked);
    const office = rows.find(r => r.kind === 'econt') || rows.find(r => r.kind !== 'address');
    const want = shipKind ? rows.find(r => r.kind === shipKind) : (!cur || cur.kind === 'address' ? office : null);
    if (want && want !== cur && autoClicks < 6) { autoClicks++; picking = true; try { want.l.click(); } finally { picking = false; } cur = want; }
    const kind = cur ? cur.kind : 'address';
    const addr = document.querySelector('.payment-step-wrapper input[name="shippingAddress"]');
    if (addr && addr.placeholder !== ADDR_HINT[kind]) addr.placeholder = ADDR_HINT[kind];
    const city = document.querySelector('.payment-step-wrapper input[name="shippingCity"]');
    if (city && city.placeholder !== 'Град или село') city.placeholder = 'Град или село';
  }
  // до бутона „Завърши поръчката“: колко струва доставката, когато поръчката е с безплатен офис
  function drawShipHint() {
    const btns = document.querySelector('.payment-step-wrapper .next-prev-buttons');
    let el = document.getElementById('zn-shiphint');
    const sub = bumpItems.filter(i => !isGift(i)).reduce((t, i) => t + (+i.price || 0), 0);
    if (!btns || !FREE_FROM || sub < FREE_FROM - EPS) { if (el) el.remove(); return; }
    if (!el || el.previousElementSibling !== btns) { if (el) el.remove(); el = document.createElement('p'); el.id = 'zn-shiphint'; btns.after(el); }
    const txt = `🚚 ${shipHint(bumpItems)}`;
    if (el.textContent !== txt) el.textContent = txt;
  }
  // снимките на редовете във формата: магазинът показва общата снимка на гела (3 туби) и на старите пластири –
  // слагаме точния брой туби и тъмните пликове на подаръка
  const ROW_IMG = {};
  ['bf2', 'bf3', 'bf4', 'bf5', 'bf7'].filter(id => PACK_IMG[id] || id === 'bf3').forEach(id => { const b = B(id); if (b) ROW_IMG[b.store] = znM(PACK_IMG[id] || (id === 'bf3' ? 'pack-gel-3-solo.webp' : '')); });
  function markRows() {
    document.querySelectorAll('.cart-row').forEach(r=>{
      const id=+r.dataset.product, heading=r.querySelector('h4'), label=heading ? heading.textContent : '';
      const part=!!inComboOf(id) || /\(в комплект\)/i.test(label);
      const group=!!comboOf(id) || /комплект лепенки по избор/i.test(label);
      r.classList.toggle('zn-component',part);
      r.classList.toggle('zn-pack',group);
      if (part || group) {
        const input=r.querySelector('input[type=number]');
        if(input) input.readOnly=true;
        const count=input ? (+input.value||1) : 1;
        let badge=r.querySelector('.zn-count');
        if (heading && !badge) {badge=document.createElement('span');badge.className='zn-count';heading.appendChild(badge);}
        const amount=count>1 ? ' × '+count : '';
        if(badge && badge.textContent!==amount) badge.textContent=amount;
      }
      if(heading && /към поръчка над 34[,.]90/.test(label)) heading.textContent=label.replace(/към поръчка над 34[,.]90\s*€/,'за допълнителен продукт');
    });
    document.querySelectorAll('.payment-step-wrapper .cart-row[data-product]').forEach(r => {
      const id = +r.dataset.product, img = r.querySelector('.image img');
      const name = r.querySelector('h4');
      if (name && isHalf({productId:id})) {
        const product = regProduct(HALF_OF[id]);
        const label = product.shortName + ' · ' + addonDiscount(product);
        if (name.textContent !== label) name.textContent = label;
      }
      if (!img) return;
      const pack = BUNDLES.find(b=>b.store===id);
      let src = pack && pack.media && hasGift(id) ? znM(pack.media) : ROW_IMG[id];
      if (id === CONFIG.giftStoreId) src = GIFT_IMG;
      if (src && img.getAttribute('src') !== src) { img.setAttribute('src', src); img.removeAttribute('srcset'); img.style.objectFit = 'contain'; }
    });
  }
  // формата на ConvertBuilder се зарежда и пренарежда сама: отметките се връщат на мястото си,
  // а доставката се оправя веднага щом формата се смени (не чакаме таймера)
  const tidy = () => {
    const btns = document.querySelector('.payment-step-wrapper .next-prev-buttons'), host = document.getElementById('zn-bumps');
    if (btns && bumpItems.length && (!host || host.nextElementSibling !== btns)) drawBumps(bumpItems);
    fixShipping(); drawShipHint(); markRows();
  };
  setInterval(tidy, 1200);
  let tidyQ = 0;
  try { new MutationObserver(() => { if (tidyQ) return; tidyQ = requestAnimationFrame(() => { tidyQ = 0; fixShipping(); markRows(); }); }).observe(document.body, { childList: true, subtree: true }); } catch (e) {}

  // редът с подаръка във формата: без + и −
  function markGiftRow() {
    document.querySelectorAll('.payment-step-wrapper .cart-row').forEach(r => {
      if (/Подарък:/.test(r.textContent)) {
        r.classList.add('zn-gift-row'); r.querySelectorAll('.number-pad,.cart-row-quantity').forEach(e => e.classList.add('zn-qty'));
        // броят е скрит, затова при повече от 1 пакет (5 гела → 3 пакета) го пишем до името
        const inp = r.querySelector('input[type=number]'), n = inp ? Math.max(1, parseInt(inp.value, 10) || 1) : 1;
        const name = r.querySelector('h1,h2,h3,h4,h5,h6');
        let tag = r.querySelector('.zn-gift-n');
        if (n > 1 && name) { if (!tag) { tag = document.createElement('b'); tag.className = 'zn-gift-n'; name.appendChild(tag); } tag.textContent = ` × ${n} пакета (${12 * n} бр.)`; }
        else if (tag) tag.remove();
      }
    });
  }

  // OrderDesk (като „Линк за връзка“ в Middleware): при „До офис“ търсачка с офисите на Еконт и Спиди,
  // изборът се записва в полето за адрес и товарителницата отива точно до този офис
  if (CONFIG.kasa && CONFIG.kasa.src && !document.querySelector('script[src$="/k.js"]')) {
    const k = document.createElement('script');
    k.src = CONFIG.kasa.src; k.defer = true;
    k.setAttribute('data-shop', CONFIG.kasa.shop);
    document.body.appendChild(k);
  }
  async function start() {
    if (!cbReady()) { setTimeout(start, 300); return; }
    // ?add=<номер>&q=<брой> – добавяне от страница без магазина
    const q = new URLSearchParams(location.search);
    const add = +q.get('add');
    if (add) {
      history.replaceState(null, '', location.pathname);
      try {
        if (BF_STORE_IDS.includes(add)) { const o = await Cart.get(); for (const it of (o.items || []).filter(i => BF_STORE_IDS.includes(i.productId) && i.productId !== add)) await Cart.remove(it.productId); }
        await Cart.add(add, Math.max(1, Math.min(20, +q.get('q') || 1)));
      } catch (e) {}
    }
    try { await syncGift(); } catch (e) {}
    // всяка промяна в поръчката (бутоните + и − във формата) обновява блока
    const S = W().Store, set = S.Orders.set;
    if (!set.znWrapped) {
      S.Orders.set = function (id, order) { const r = set.apply(this, arguments); if (id === 'cart') { bumpItems=order.items||[]; ghkLoaded=true; packCheck=comboState(order.items||[]); updateCount(order); markGiftRow(); noteMenu(order); clearTimeout(start.t); start.t = setTimeout(() => { if (!working && !packSaving) syncGift().catch(() => {}).then(draw); }, 400); } return r; };
      S.Orders.set.znWrapped = true;
    }
    draw();
    markGiftRow();
    const o = await Cart.get();
    noteMenu(o);
    // ConvertBuilder already sends InitiateCheckout with its event ID and the amount including shipping.
    // Leave the native pixel / CAPI pair intact. Clarity still needs its separate funnel step.
    if (containsSpray(o.items)) mark('checkout');
    else if ((o.items || []).some(i => !isGift(i) && !inComboOf(i.productId))) track('InitiateCheckout', { value: (o.items || []).reduce((s, i) => s + (+i.price || 0), 0), currency: 'EUR', num_items: countOf(o) }); // цената на реда е вече по броя
  }
  start();
}

/* PDF подаръкът „Меню за 4 седмици“: в поръчката (/kasa) помним дали в количката има комплект лепенки (2 + 1 или 3 + 2);
   „Благодарим“ показва бутона за изтегляне, ако бележката е отпреди по-малко от 2 дни (или поръчката от магазина има комплект). */
const MENU_KEY = 'zn_menu';
const hasPatchCombo = items => (items || []).some(i => PATCH_COMBOS.some(c => c.store && c.store === +(i.productId || i.product_id || i.id)));
function noteMenu(order) {
  if (!CONFIG.menuPdf) return;
  try { if (hasPatchCombo(order && order.items)) localStorage.setItem(MENU_KEY, String(Date.now())); else localStorage.removeItem(MENU_KEY); } catch (e) {}
}
function menuGiftHtml() {
  return `<div class="menu-gift"><span class="menu-gift__ic" aria-hidden="true">🎁</span><div><b>Подаръкът ти: Меню за 4 седмици</b>
    <p>28 дни меню, списъци за пазаруване и 11 лесни рецепти – към твоя комплект лепенки. Изтегли го сега и го запази в телефона си.</p>
    <a class="btn btn-primary" href="${esc(CONFIG.menuPdf)}" target="_blank" rel="noopener" download>📄 Изтегли менюто (PDF)</a></div></div>`;
}
function showMenuGift() {
  const box = $('#thanks');
  if (!box || !CONFIG.menuPdf || $('.menu-gift', box)) return;
  box.insertAdjacentHTML('beforeend', menuGiftHtml());
}
function renderThanks() {
  try { const t = +localStorage.getItem(MENU_KEY); if (t && Date.now() - t < 2 * 864e5) showMenuGift(); } catch (e) {}
  mark('order_done');
  // номерът и сумата идват от магазина (последната поръчка от този браузър)
  const el = $('#order-no');
  (function wait(n) {
    const O = cbReady() && W().Store.Orders;
    if (!O || !O.getLastOrder) { if (n < 40) setTimeout(() => wait(n + 1), 250); return; }
    Promise.resolve(O.getLastOrder()).then(o => {
      const no = o && (o.no || o.number || o.orderNumber || o.id); // no = номерът на фактурата, който показва ConvertBuilder
      if (el && no) el.innerHTML = `Номер на поръчката: <b>${esc(no)}</b>${o.total ? ` · за плащане при получаване: <b>${fmt(+o.total)}</b>` : ''}`;
      if (o && hasPatchCombo(o.items || o.products)) showMenuGift();
    }).catch(() => {});
  })(0);
}

/* ---------- офертата след поръчката (ъпсел / даунсел във фунията) ----------
   Под блока стои елементът „Ъпсел / Даунсел“ на ConvertBuilder. Нашите бутони натискат неговите
   (.upsell-positive-action / .upsell-negative-action): той добавя продукта към вече приетата
   поръчка и води към следващата стъпка. Ако нашият код не тръгне, неговите бутони си остават.  */
const JOINT_FREE = [...PRODUCTS.filter(p => p.cat !== 'stavi').map(p => p.store),
  ...Object.entries(PACKS).filter(([k]) => k !== 'gel').flatMap(([, v]) => v.map(x => x.store)),
  ...BUNDLES.filter(b => !b.items.some(x => (P(x[0]) || {}).cat === 'stavi')).map(b => b.store),
  ...Object.keys(HALF).filter(id => P(id) && P(id).cat !== 'stavi').map(id => HALF[id]), // ½ цена на продукт не за ставите
  ...PATCH_COMBOS.map(c => c.store).filter(Boolean), ...Object.values(PATCH_IN_COMBO)]; // комплектите от лепенки
function renderUpsell() {
  const box = $('#ups');
  if (!box) return;
  const p = P(UPSELL.product);
  // всичко, което вече носи продукта в поръчката: самият той, ½ цена, отметката, пакетите и комплектите с него
  const owned = [p.store, UPSELL.store, HALF_REG[p.store], ...(PACKS[p.packs] || []).map(x => x.store),
    ...BUNDLES.filter(b => b.items.some(x => x[0] === p.id)).map(b => b.store)].filter(Boolean);
  // елементът в ConvertBuilder още добавя стария продукт (крема) – не показваме спрея
  const stale = () => (UPSELL.stale || []).some(x => [...document.scripts].some(s => s.text.includes(`extra: '${x}`)));
  const price = page === 'downsell' ? UPSELL.downsellPrice : UPSELL.price;
  $$('[data-ups-price]').forEach(e => { e.textContent = fmt(price); });
  $$('[data-ups-regular]').forEach(e => { e.textContent = fmt(p.price); });
  $$('[data-ups-save]').forEach(e => { e.textContent = fmt(p.price - price); });
  $$('[data-ups-first]').forEach(e => { e.textContent = fmt(UPSELL.price); });

  const native = yes => document.querySelector(yes ? '.upsell-positive-action' : '.upsell-negative-action');
  // Бутоните на ConvertBuilder са в страницата от самото начало, но работят едва когато той ги свърже
  // (WebPlatform.onReady, с jQuery на елемента). Натискане преди това не прави нищо – страницата остава
  // на „Момент…“ завинаги (8.12.2026). Затова чакаме връзката; без jQuery – поне готовия магазин.
  const wired = el => {
    const jq = window.jQuery;
    if (!jq || !jq._data) return cbReady();
    // обработчик точно за този бутон: на самия него или делегиран отгоре със селектор, който му пасва
    for (let n = el; n; n = n.parentNode) {
      const ev = jq._data(n, 'events');
      if (ev && ev.click && ev.click.some(h => n === el ? !h.selector : (h.selector && el.matches(h.selector)))) return true;
    }
    return false;
  };
  let pressed = false;
  function press(yes, auto) {
    const el = native(yes);
    if (!el || !wired(el)) { if (!auto) toast('Бутонът още се зарежда — опитай след секунда.', true); return; }
    if (yes && stale()) { skip(); return; }
    if (pressed) return;
    pressed = true;
    box.classList.add(yes ? 'is-yes' : 'is-no');
    $$('[data-ups]').forEach(b => { b.disabled = true; });
    const btn = $(`[data-ups="${yes ? 'yes' : 'no'}"]`);
    if (btn) btn.textContent = yes ? 'Добавяме го…' : 'Момент…';
    el.click();
    // ако нещо се обърка, бутоните се връщат
    setTimeout(() => { pressed = false; box.classList.remove('is-yes', 'is-no'); $$('[data-ups]').forEach(b => { b.disabled = false; b.innerHTML = b.dataset.label; }); }, 12000);
  }
  $$('[data-ups]').forEach(b => {
    b.dataset.label = b.innerHTML;
    b.addEventListener('click', e => { e.preventDefault(); press(b.dataset.ups === 'yes'); });
  });

  // елементът на ConvertBuilder се скрива, щом нашите бутони са готови
  (function hide(n) {
    const el = native(true);
    const w = el && (el.closest('.widget') || el.parentElement);
    if (w && !w.contains(ROOT)) w.style.display = 'none';
    else if (n < 60) setTimeout(() => hide(n + 1), 250);
  })(0);

  // прескачане: „Не, благодаря“ на ConvertBuilder, щом е свързан (най-много 10 сек. чакане); ако страницата
  // още е тук след 4 сек. – пак; след 3 опита клиентът вижда, че поръчката е приета, и бутон към „Благодарим“
  let skipping = false;
  const skip = () => {
    if (skipping) return;
    skipping = true;
    box.classList.add('is-skip');
    let tries = 0;
    (function go(k) {
      const el = native(false);
      if (el && (wired(el) || k >= 40)) {
        el.click();
        if (++tries < 3) setTimeout(() => go(k), 4000);
        else setTimeout(stuck, 4000);
      } else if (k < 60) setTimeout(() => go(k + 1), 250);
      else stuck();
    })(0);
  };
  function stuck() {
    const msg = $('.ups-skip-msg', box);
    if (msg) msg.innerHTML = `✓ Поръчката ти е приета.<br><a class="btn btn-primary btn-lg" href="${esc(CONFIG.links.thanks || '/kasa/blagodarim')}" style="margin-top:18px">Продължи</a>`;
  }
  // елементът се чете, щом е в страницата (обикновено веднага); дотогава „Да“ също проверява
  let stopped = false;
  (function watch(n) { if (stale()) { stopped = true; skip(); } else if (n < 20) setTimeout(() => watch(n + 1), 250); })(0);

  // поръчката: номерът горе, а ако продуктът вече е в нея или в поръчката няма нищо за ставите – прескачаме
  (function check(n) {
    const O = cbReady() && W().Store.Orders;
    if (!O || !O.getLastOrder) { if (n < 40) setTimeout(() => check(n + 1), 250); return; }
    Promise.resolve(O.getLastOrder()).then(o => {
      const no = o && (o.no || o.number || o.orderNumber || o.id);
      if (no) $$('[data-order-no]').forEach(e => { e.textContent = ` (№ ${no})`; });
      const ids = ((o && (o.items || o.products)) || []).map(i => +i.productId).filter(id => id && id !== CONFIG.giftStoreId);
      const has = ids.some(id => owned.includes(id));
      const noJoints = ids.length && ids.every(id => JOINT_FREE.includes(id));
      if (!stopped && (has || noJoints)) skip();
    }).catch(() => {});
  })(0);
}

/* ---------- поръчката на крема за кожа („Кошер“, /poruchka-krem): „Вашият избор“ над формата на ConvertBuilder ----------
   Радио бутоните носят номера на продукта в магазина. В количката остава точно един от тези пакети, по 1 брой;
   смяната на избора сменя продукта и формата сама преизчислява доставката и сумата. Сумата се показва точно над бутона. */
function renderKojaKasa() {
  const box = $('[data-kjk-opts]');
  if (!box) return;
  const inputs = $$('input[name="kjk-pack"]', box);
  const IDS = inputs.map(i => +i.value);
  // 1 туба (4) може да е в количката и като „½ цена“ (73), когато има поръчка над HALF_FROM – това е същият избор
  const packId = pid => IDS.includes(pid) ? pid : IDS.includes(HALF_OF[pid]) ? HALF_OF[pid] : 0;
  const status = $('[data-kjk-status]');
  const say = s => { if (status) status.textContent = s || ''; };
  let working = false;

  // офисите на Еконт и Спиди от падащо меню – скриптът на OrderDesk, както в /kasa
  if (CONFIG.kasa && CONFIG.kasa.src && !document.querySelector('script[src$="/k.js"]')) {
    const k = document.createElement('script');
    k.src = CONFIG.kasa.src; k.defer = true;
    k.setAttribute('data-shop', CONFIG.kasa.shop);
    document.body.appendChild(k);
  }

  // доставката, както в /kasa: офисът на Еконт е избран по подразбиране (иначе при 4 туби формата избира първия метод
  // в списъка – „до адрес“ – и безплатната доставка до офис не се вижда); изборът на клиента се помни (zn_ship)
  let shipKind = local.get('zn_ship', null);
  if (!['econt', 'speedy', 'address'].includes(shipKind)) shipKind = null;
  let autoClicks = 0, picking = false;
  const kindOf = s => /спиди|speedy/i.test(s) ? 'speedy' : /еконт|econt/i.test(s) ? 'econt' : 'address';
  const SHIP_LABEL = { econt: 'До офис на Еконт', speedy: 'До офис на Спиди', address: 'До адрес (с куриер)' };
  const ADDR_HINT = { econt: 'Офис на Еконт – име или адрес на офиса', speedy: 'Офис на Спиди – име или адрес на офиса', address: 'Улица, номер, блок, вход, апартамент' };
  document.addEventListener('change', e => {
    const x = e.target;
    if (e.isTrusted && !picking && x && x.name === 'shippingOption' && x.closest('label')) { shipKind = kindOf(x.closest('label').textContent); local.set('zn_ship', shipKind); }
  }, true);
  function fixShipping() {
    const wrap = document.querySelector('.payment-step-wrapper [data-role="shipping-methods"]');
    if (!wrap) return;
    const rows = [...wrap.querySelectorAll('label')].map(l => {
      const inp = l.querySelector('input[type="radio"]'), name = l.querySelector('span:not(.price)');
      return inp && name ? { l, inp, name, kind: kindOf(name.textContent) } : null;
    }).filter(Boolean);
    if (!rows.length) return;
    rows.forEach(r => {
      const tn = [...r.name.childNodes].find(n => n.nodeType === 3 && n.textContent.trim());
      if (tn && tn.textContent.trim() !== SHIP_LABEL[r.kind]) tn.textContent = SHIP_LABEL[r.kind];
    });
    let cur = rows.find(r => r.inp.checked);
    const office = rows.find(r => r.kind === 'econt') || rows.find(r => r.kind !== 'address');
    const want = shipKind ? rows.find(r => r.kind === shipKind) : (!cur || cur.kind === 'address' ? office : null);
    if (want && want !== cur && autoClicks < 6) { autoClicks++; picking = true; try { want.l.click(); } finally { picking = false; } cur = want; }
    const kind = cur ? cur.kind : 'address';
    const addr = document.querySelector('.payment-step-wrapper input[name="shippingAddress"]');
    if (addr && addr.placeholder !== ADDR_HINT[kind]) addr.placeholder = ADDR_HINT[kind];
    const city = document.querySelector('.payment-step-wrapper input[name="shippingCity"]');
    if (city && city.placeholder !== 'Град или село') city.placeholder = 'Град или село';
  }

  // сумата точно над бутона „Завърши поръчката“ (взима се от формата; редовете ѝ с продуктите са скрити)
  const eur = v => String(v || '').replace(/^\s*€\s*([\d.,]+)\s*$/, (m, n) => n.replace('.', ',') + ' €');
  function totals() {
    fixShipping();
    // полетата на формата: телефонът отваря цифрова клавиатура, браузърът предлага запазените име и телефон
    const nm = document.querySelector('.payment-step-wrapper input[name="name"]');
    if (nm && nm.dataset.kjk !== '1') { nm.dataset.kjk = '1'; nm.setAttribute('autocomplete', 'name'); nm.setAttribute('autocapitalize', 'words'); nm.setAttribute('enterkeyhint', 'next'); }
    document.querySelectorAll('.payment-step-wrapper input.iti__tel-input').forEach(ph => {
      if (ph.dataset.kjk !== '1') { ph.dataset.kjk = '1'; ph.setAttribute('inputmode', 'tel'); ph.setAttribute('autocomplete', 'tel-national'); ph.setAttribute('enterkeyhint', 'next'); }
    });
    // колоните на формата: еднакви отстояния отляво и отдясно (темата ги задава с !important, затова са на самия елемент)
    document.querySelectorAll('.payment-step-wrapper .checkout-info-inner, .payment-step-wrapper .checkout-summary-inner').forEach(i => {
      const col = i.parentElement;
      if (col && col.dataset.kjk !== '1') { col.dataset.kjk = '1'; col.style.setProperty('padding', '8px 18px 22px', 'important'); }
    });
    const btns = document.querySelector('.payment-step-wrapper .next-prev-buttons');
    if (!btns) return;
    const read = s => { const x = document.querySelector('.payment-step-wrapper ' + s); return x ? x.textContent.trim() : ''; };
    const sub = read('.subtotal-value'), ship = read('.shipping-value'), total = read('.grand-total');
    if (!total) return;
    const free = /^\s*€?\s*0[.,]00/.test(ship);
    const html = `<div><span>Пакет</span><b>${esc(eur(sub))}</b></div><div><span>Доставка</span><b${free ? ' class="kjk-free"' : ''}>${free ? 'безплатна' : esc(eur(ship))}</b></div><div class="kjk-total__sum"><span>Общо при получаване</span><b>${esc(eur(total))}</b></div>`;
    let el = document.getElementById('kjk-total');
    if (!el) { el = document.createElement('div'); el.id = 'kjk-total'; }
    if (el.nextElementSibling !== btns) btns.parentNode.insertBefore(el, btns);
    if (el.dataset.sig !== html) { el.dataset.sig = html; el.innerHTML = html; }
  }
  (function watch(n) {
    const w = document.querySelector('.payment-step-wrapper');
    if (!w) { if (n < 100) setTimeout(() => watch(n + 1), 300); return; }
    totals();
    let q = 0;
    try { new MutationObserver(() => { if (q) return; q = requestAnimationFrame(() => { q = 0; totals(); }); }).observe(w, { subtree: true, childList: true, characterData: true }); } catch (e) {}
    setInterval(totals, 1500);
  })(0);

  const mark = id => inputs.forEach(i => { i.checked = +i.value === id; });
  // в количката: точно един пакет от избора, 1 брой; други продукти (от сайта) остават и тогава формата показва редовете си
  async function choose(id) {
    if (working) return;
    working = true; autoClicks = 0; box.classList.add('is-busy'); say('Подготвяме поръчката…');
    try {
      let o = await Cart.get();
      for (const it of (o.items || []).filter(i => packId(i.productId) && (packId(i.productId) !== id || (i.quantity || 1) !== 1))) await Cart.remove(it.productId, true);
      o = await Cart.get();
      if (!(o.items || []).some(i => packId(i.productId) === id)) o = await Cart.add(id, 1, true);
      document.body.classList.toggle('kjk-mixed', (o.items || []).some(i => !packId(i.productId)));
      mark(id); say('');
    } catch (e) {
      say('Не успяхме да сменим пакета. Опитайте пак или поръчайте по телефона: ' + CONFIG.phone);
      try { const o = await Cart.get(); const cur = (o.items || []).filter(i => packId(i.productId)).pop(); if (cur) mark(packId(cur.productId)); } catch (x) {}
    }
    working = false; box.classList.remove('is-busy');
    totals();
  }
  box.addEventListener('change', e => { if (e.target && e.target.name === 'kjk-pack') choose(+e.target.value); });

  (async function start() {
    if (!cbReady()) { setTimeout(start, 300); return; }
    const q = new URLSearchParams(location.search);
    const asked = +q.get('p') || +q.get('add');
    if (q.has('p') || q.has('add')) history.replaceState(null, '', location.pathname);
    const o = await Cart.get();
    const cur = (o.items || []).filter(i => packId(i.productId)).pop();
    const def = +(inputs.find(i => i.checked) || inputs[0]).value;
    await choose(IDS.includes(asked) ? asked : cur ? packId(cur.productId) : def);
    // InitiateCheckout го праща самият ConvertBuilder (с номер на събитието и сумата с доставката); нашето второ събитие
    // го броеше двойно (29.12.2026). За Clarity отбелязваме само стъпката.
    try { if (window.clarity) window.clarity('event', CLARITY_EVENTS.InitiateCheckout); } catch (e) {}
  })();
}

/* ---------- images by key (снимките се сменят само в данните) ---------- */
$$('[data-img-key]').forEach(i => { const k = i.dataset.imgKey; const src = LIFESTYLE[k] || (P(k) && P(k).img) || (B(k) && B(k).img); if (src) i.src = src; });
$$('[data-bg-key]').forEach(i => { const src = LIFESTYLE[i.dataset.bgKey]; if (src) i.style.backgroundImage = `url("${src}")`; });
$$('[data-bf-only]').forEach(el => { if (!bfOn()) el.remove(); });
$$('[data-free-ship]').forEach(el => { if (!FREE_FROM) el.remove(); else el.querySelectorAll('[data-free-from]').forEach(x => { x.textContent = fmt(FREE_FROM); }); });
$$('[data-ship]').forEach(el => { const m = CONFIG.shipping.find(x => x.id === el.dataset.ship); if (m) el.textContent = fmt(m.price); });
$$('[data-price]').forEach(el => { const x = B(el.dataset.price) || P(el.dataset.price); if (x) el.textContent = fmt(x.price); });

/* ---------- init ---------- */
renderHeader();
renderFooter();
renderMobileBar();
if (page === 'home') { if (renderHomeBv) renderHomeBv(); else renderHome(); }
if (page === 'bf') renderBF();
if (page === 'bundle') renderBundlePage();
if (page === 'products') renderProducts();
if (page === 'product') renderProduct();
if (page === 'checkout') renderCheckoutHelper();
if (page === 'kojakasa') renderKojaKasa();
if (page === 'thanks') renderThanks();
if (page === 'upsell' || page === 'downsell') renderUpsell();
if (page === 'koja') track('ViewContent', { content_ids: ['skin'], content_type: 'product', value: P('skin').price, currency: 'EUR', content_name: P('skin').shortName });
bindAddButtons();
tickCountdowns(); setInterval(tickCountdowns, 1000);
// Долната лента с „Поръчай“ на телефон (гелът и другите продукти – .sp-sticky, спреят – .srp-float) стои над съобщението за
// бисквитки на ConvertBuilder (#cookie-disclaimer-box): при първо влизане то я закриваше цялата (29.12.2026).
// Щом го затворят, лентата слиза на мястото си. Страницата на крема за кожа има същото в koja.js.
if (page === 'product' || document.querySelector('.srp-float')) (() => {
  let seen = false, tries = 0;
  const id = setInterval(() => {
    const box = document.getElementById('cookie-disclaimer-box');
    let h = box && getComputedStyle(box).visibility !== 'hidden' ? Math.max(0, Math.round(innerHeight - box.getBoundingClientRect().top)) : 0;
    if (h > innerHeight / 2) h = 0;
    document.querySelectorAll('.sp-sticky, .srp-float').forEach(b => { b.style.bottom = h ? h + 'px' : ''; });
    if (h) seen = true;
    else if (seen || ++tries > 50) clearInterval(id);
  }, 400);
})();
// броят в количката (магазинът се зарежда малко след страницата)
(function count(n) {
  if (cbReady()) Cart.get().then(o => { updateCount(o); refreshMobileBar(); });
  else if (n < 40) setTimeout(() => count(n + 1), 250);
})(0);
