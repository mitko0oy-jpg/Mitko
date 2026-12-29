/* BeeVenom · крем за кожа в чужбина · страницата за поръчка (ConvertBuilder, форма с избор между четирите пакета).
   В блока „Код“ над формата стои един ред след оформлението ѝ:
     <script src="https://cdn.jsdelivr.net/gh/mitko0oy-jpg/Mitko@<commit>/landing/bvkoja/kasa.js" data-page="/krem-na-pokozku"></script>
   Какво прави: избира пакета от адреса (?p=1…4 – колко туби; без него – 2 туби), слага снимката на всеки пакет,
   изписва броя туби по-едро, чешките цени без „.00“ и връща логото към страницата на крема (data-page).
   Изборът, цените и поръчката са на самата форма: без този файл тя пак работи, само че с избрана 1 туба. */
(function () {
  'use strict';
  var me = document.currentScript;
  var back = (me && me.getAttribute('data-page')) || '';
  var PIC = 'https://cdn.jsdelivr.net/gh/mitko0oy-jpg/Mitko@ce3391c83e814359b1af5059ae4e60ba4a38db0f/landing/zdravets/media/pack-koja-';
  var W = '[id^=checkout-widget-content] .cart-table .checkout-item-cbx';
  var css = document.createElement('style');
  css.textContent =
    W + '{cursor:pointer;box-sizing:border-box!important;border:1.5px solid #E2EBF1!important;border-radius:16px!important;padding:10px 12px!important;margin:0 0 8px!important;background:#fff!important;transition:border-color .2s,background .2s}' +
    W + '.checked{border-color:#DB5F06!important;background:#FFF8EC!important;box-shadow:0 0 0 2px rgba(240,124,20,.18)!important}' +
    W + ' h4{margin:0!important}' +
    W + ' h4 strong{display:block;font-size:17px;line-height:1.25;font-weight:800}' +
    W + ' h4 small{display:block;margin-top:2px;font-size:12.5px;line-height:1.3;font-weight:500;opacity:.75}';
  document.head.appendChild(css);

  var asked = /[?&]p=([1-4])(?:&|#|$)/.exec(location.search);
  var want = asked ? +asked[1] : 2, tries = 0, touched = false;
  var rows = function () { return [].slice.call(document.querySelectorAll('.cart-table .checkout-item-cbx')); };

  function dress(list) {
    list.forEach(function (r, i) {
      var img = r.querySelector('.image img'), h = r.querySelector('h4');
      if (img && !img.__bvk) {
        img.__bvk = 1;
        var old = img.src;
        img.onerror = function () { img.onerror = null; img.src = old; };
        img.src = PIC + (i + 1) + '-s.webp';
      }
      // „Krém … – 2 tuby (2 x 30 g)“ → броят туби отгоре, името под него
      if (h && !h.__bvk) {
        var t = h.textContent.trim(), at = t.lastIndexOf(' \u2013 ');
        if (at > 0) {
          h.__bvk = 1;
          var a = document.createElement('strong'), b = document.createElement('small');
          a.textContent = t.slice(at + 3); b.textContent = t.slice(0, at);
          h.textContent = ''; h.appendChild(a); h.appendChild(b);
        }
      }
    });
    var logo = document.querySelector('.bvck-logo');
    if (logo && back) logo.setAttribute('href', back);
  }
  // чешките цени без стотинки: „1,197.00Kč“ → „1 197 Kč“ (както ги показва сайтът при поръчките на гела)
  function koruny() {
    var box = document.querySelector('.widget-checkout');
    if (!box || box.textContent.indexOf('K\u010d') < 0) return;
    var w = document.createTreeWalker(box, NodeFilter.SHOW_TEXT), n;
    while ((n = w.nextNode())) {
      var t = n.nodeValue;
      if (!/\d\.00\s*K\u010d/.test(t)) continue;
      n.nodeValue = t.replace(/(\d[\d,]*)\.00\s*K\u010d/g, function (m, x) { return x.replace(/,/g, '\u00a0') + '\u00a0K\u010d'; });
    }
  }
  // пакетът от адреса се избира веднъж, след като формата е готова; спира, щом клиентът избере сам
  function choose() {
    var list = rows();
    if (list.length === 4) {
      dress(list);
      var r = list[want - 1];
      if (touched || r.classList.contains('checked')) return;
      if (++tries <= 6) r.click();
    }
    setTimeout(choose, list.length === 4 ? 1500 : 300);
  }
  document.addEventListener('click', function (e) {
    var r = e.isTrusted && e.target.closest ? e.target.closest('.checkout-item-cbx') : null;
    if (!r) return;
    touched = true;
    var n = rows().indexOf(r) + 1;
    if (!n) return;
    // при презареждане остава последният избор
    try { var u = new URL(location.href); u.searchParams.set('p', n); history.replaceState(history.state, '', u); } catch (x) {}
  }, true);
  var q = 0;
  new MutationObserver(function () { if (!q) q = setTimeout(function () { q = 0; var l = rows(); if (l.length === 4) dress(l); koruny(); }, 60); })
    .observe(document.documentElement, { childList: true, subtree: true });
  choose();
})();
