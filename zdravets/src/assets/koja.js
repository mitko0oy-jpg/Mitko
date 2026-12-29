/* Здравец Натура · крем за кожа, версия „Кошер“: избор на пакет на живо, размер на текста,
   „Спри движението“ и наклонът на питата при движение на мишката. Без външни библиотеки.
   Бутоните „Купи“ (под пакетите и в долната лента на телефона) носят data-pack с ключа на избрания пакет – поръчката я прави app.js; ред с data-kj-to води направо към своя адрес. */
(function () {
  var root = document.querySelector('.kj');
  if (!root) return;
  var store = {
    get: function (k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set: function (k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
  };

  /* ---- избор на пакет: снимката и бутоните следват избора ---- */
  var pick = root.querySelector('[data-kj-pick]');
  if (pick) {
    var buys = root.querySelectorAll('[data-kj-buy]');
    var shots = pick.querySelectorAll('[data-kj-shot]');
    var show = function (input) {
      var d = input.dataset;
      for (var i = 0; i < shots.length; i++) shots[i].classList.toggle('on', shots[i].getAttribute('data-kj-shot') === (d.kjShotFor || input.value));
      for (var j = 0; j < buys.length; j++) {
        var b = buys[j], nm = b.querySelector('[data-kj-buy-name]'), pr = b.querySelector('[data-kj-buy-price]');
        b.setAttribute('data-kj-to', d.kjTo || '');
        b.setAttribute('data-pack', d.kjTo ? '' : input.value);
        // в долната лента името и цената са на два реда
        if (nm && pr) { nm.textContent = d.kjLabel; pr.textContent = d.kjPrice; } else b.textContent = d.kjLabel + ' – ' + d.kjPrice;
      }
    };
    pick.addEventListener('change', function (e) { if (e.target && e.target.name === 'kj-pack') show(e.target); });
    // „Купи“ води към поръчката на избраната оферта (адресът е в data-kj-to на реда ѝ)
    for (var n = 0; n < buys.length; n++) buys[n].addEventListener('click', function () { var to = this.getAttribute('data-kj-to'); if (to) location.href = to; });
    var first = pick.querySelector('input[name="kj-pack"]:checked');
    if (first) show(first);
  }

  /* ---- Коледната украса: до края на 31.12.2026 българско време (21:59:59 UTC).
          След това .kj--xmas-over я скрива (всичко с data-kj-xmas). Броячът е махнат на 29.12.2026 – цените нямат краен срок. ---- */
  var END = Date.UTC(2026, 11, 31, 21, 59, 59);
  var xmasOff = function () {
    if (Date.now() < END) return false;
    root.classList.add('kj--xmas-over');
    return true;
  };
  if (!xmasOff()) { var xmasId = setInterval(function () { if (xmasOff()) clearInterval(xmasId); }, 60000); }

  /* ---- долната лента с „Купи“ стои над съобщението за бисквитки на ConvertBuilder (#cookie-disclaimer-box):
          при първо влизане то я закриваше цялата. Щом го приемат, лентата слиза на мястото си. ---- */
  var bar = root.querySelector('.kj-bar');
  if (bar) {
    var seen = false, tries = 0;
    var lift = function () {
      var box = document.getElementById('cookie-disclaimer-box'), h = 0;
      if (box && getComputedStyle(box).visibility !== 'hidden') h = Math.max(0, Math.round(window.innerHeight - box.getBoundingClientRect().top));
      if (h > window.innerHeight / 2) h = 0;
      bar.style.bottom = h ? h + 'px' : '';
      if (h) seen = true;
      // спира, щом съобщението е затворено, или ако 20 сек. не се е появило
      if (!h && (seen || ++tries > 50)) clearInterval(liftId);
    };
    var liftId = setInterval(lift, 400);
    lift();
  }

  /* ---- размер на текста (A− / A+) – помни се за следващото отваряне ---- */
  var SIZES = [17, 19, 21, 23];
  var at = SIZES.indexOf(parseInt(store.get('kj-fs'), 10));
  if (at < 0) at = 1;
  var applySize = function () { if (at !== 1) root.style.setProperty('--f', SIZES[at] + 'px'); else root.style.removeProperty('--f'); };
  applySize();
  root.addEventListener('click', function (e) {
    var b = e.target.closest ? e.target.closest('[data-kj-fs]') : null;
    if (!b) return;
    at = Math.max(0, Math.min(SIZES.length - 1, at + parseInt(b.getAttribute('data-kj-fs'), 10)));
    applySize();
    store.set('kj-fs', String(SIZES[at]));
  });

  /* ---- „Спри движението“: спира всичко, което се движи само ---- */
  var still = root.querySelector('[data-kj-still]');
  /* клипчето в началото: върви само докато се вижда; спира при „Спри движението“ и при „намалено движение“ в телефона */
  var vids = root.querySelectorAll('video[data-kj-video]');
  var calmQ = window.matchMedia ? matchMedia('(prefers-reduced-motion: reduce)') : null;
  var inView = [];
  var syncVideos = function () {
    var stop = root.classList.contains('kj--still') || !!(calmQ && calmQ.matches);
    for (var i = 0; i < vids.length; i++) {
      var v = vids[i];
      if (stop) { v.removeAttribute('autoplay'); v.pause(); }
      else if (inView[i] === false) v.pause();
      else { try { var pr = v.play(); if (pr && pr.catch) pr.catch(function () {}); } catch (e) {} }
    }
  };
  if (vids.length) {
    if ('IntersectionObserver' in window) {
      var vio = new IntersectionObserver(function (es) {
        for (var i = 0; i < es.length; i++) inView[Array.prototype.indexOf.call(vids, es[i].target)] = es[i].isIntersecting;
        syncVideos();
      }, { threshold: 0.15 });
      for (var vi = 0; vi < vids.length; vi++) vio.observe(vids[vi]);
    }
    if (calmQ && calmQ.addEventListener) calmQ.addEventListener('change', syncVideos);
  }
  var setStill = function (on) {
    root.classList.toggle('kj--still', on);
    if (still) { still.setAttribute('aria-pressed', on ? 'true' : 'false'); still.textContent = on ? 'Пусни движението' : 'Спри движението'; }
    syncVideos();
  };
  if (still) {
    if (store.get('kj-still') === '1') setStill(true);
    still.addEventListener('click', function () { var on = !root.classList.contains('kj--still'); setStill(on); store.set('kj-still', on ? '1' : '0'); });
  }
  syncVideos();

  /* ---- питата се накланя леко след мишката (само с мишка и без „намалено движение“) ---- */
  var comb = root.querySelector('[data-kj-tilt]');
  var fine = window.matchMedia && matchMedia('(hover:hover) and (pointer:fine)').matches;
  var calm = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (comb && fine && !calm) {
    var inner = comb.querySelector('.kj-comb__tilt');
    var raf = 0, rx = 0, ry = 0;
    var paint = function () { raf = 0; inner.style.transform = 'perspective(900px) rotateX(' + rx.toFixed(2) + 'deg) rotateY(' + ry.toFixed(2) + 'deg)'; };
    comb.addEventListener('pointermove', function (e) {
      if (root.classList.contains('kj--still')) return;
      var r = comb.getBoundingClientRect();
      ry = ((e.clientX - r.left) / r.width - 0.5) * 14;
      rx = (0.5 - (e.clientY - r.top) / r.height) * 12;
      if (!raf) raf = requestAnimationFrame(paint);
    });
    comb.addEventListener('pointerleave', function () { rx = 0; ry = 0; inner.style.transition = 'transform .5s ease'; paint(); setTimeout(function () { inner.style.transition = ''; }, 520); });
  }
})();
