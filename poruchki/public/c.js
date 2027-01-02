/* Поръчки – незавършени поръчки и „Сега в сайтовете“.
   Сложен на страниците на магазина:
   1) праща към платформата какво клиентът е написал във формата за поръчка (име, телефон, имейл, град, адрес
      и количката), за да можем да му се обадим или пишем, ако не я изпрати;
   2) помни името, телефона, имейла, града и адреса в браузъра на клиента (на сайта на магазина, 90 дни): ако се върне
      до формата и я остави, без да пише, пак става незавършена поръчка с тези данни;
   3) докато страницата е отворена, на ~30 s праща анонимен знак: коя страница, разглежда ли или е във
      формата, телефон или компютър, откъде е дошъл (Facebook, Google…) и от коя реклама (utm_* параметрите).
      Без име и телефон. Помни последния клик от реклама 7 дни (без „без проследяване“).
   4) помни откъде е идвал човекът през последните 30 дни (до 8 посещения: кога, откъде, на коя страница е влязъл)
      и кои страници е гледал в това посещение; праща ги само с формата за поръчка – „Път на клиента“.
   5) Лендинги: ако OrderDesk подобрява тази страница, показва промените – спечелилите на всички, а тестваната на част
      от хората (винаги една и съща версия за браузъра) и казва в знака коя версия е видял човекът. Промените идват само
      от платформата (текст, скрит елемент, снимка, блок, бутон към формата) и се правят без чужд код. По молба на
      платформата чете веднъж какво има на страницата (заглавия, текстове, бутони, снимки) – без написаното във формата.
   6) Сигнал към Meta: с формата за поръчка праща и ключовете на клика от реклама – бисквитките на пиксела на Meta на
      този сайт (_fbp, _fbc) или последния fbclid (90 дни), за да каже OrderDesk на Meta коя потвърдена или доставена
      поръчка от кой клик е. С „без проследяване“ – нищо.
   7) При включен SMS за изпращане показва пояснение след физическа поръчка в българските магазини.
   Не чете пароли и данни за плащане.
   Не помни нищо дълготрайно, ако браузърът иска „без проследяване“ (Global Privacy Control). */
(function () {
  try {
    var me = document.currentScript;
    if (!me || !window.fetch || !window.JSON) return;
    var base = new URL(me.src).origin;
    // Handle a store tracking link before collecting a visit. The fragment
    // isn't sent to the storefront server. Discard it before any other work.
    var tracking = /^#t([a-zA-Z0-9]{12})$/.exec(location.hash);
    if (tracking && location.pathname === "/" && location.protocol === "https:" &&
        /^(?:www\.)?(?:edubel\.bg|beevenombg\.eu|zdravets\.eu)$/.test(location.hostname)) {
      try { history.replaceState(null, "", "/"); } catch (e) {}
      var showTracking = function (message) {
        if (!document.body) {
          document.addEventListener("DOMContentLoaded", function () { showTracking(message); }, {once:true});
          return;
        }
        var box = document.getElementById("od-shipment");
        if (!box) {
          box = document.createElement("section");
          box.id = "od-shipment";
          box.style.cssText = "position:fixed;inset:0;z-index:2147483647;display:flex;flex-direction:column;justify-content:center;align-items:center;gap:14px;padding:24px;text-align:center;background:#f7faf9;color:#153333;font:17px/1.5 system-ui,sans-serif";
          var title = document.createElement("strong");
          title.textContent = "Проследяване на пратка";
          title.style.fontSize = "24px";
          box.appendChild(title);
          var status = document.createElement("span");
          status.setAttribute("role","status");
          status.style.maxWidth = "440px";
          box.appendChild(status);
          var back = document.createElement("a");
          back.textContent = "Към магазина";
          back.href = "/";
          back.style.cssText = "color:#07594d;text-decoration:underline";
          box.appendChild(back);
          document.body.appendChild(box);
        }
        box.querySelector('[role="status"]').textContent = message;
      };
      showTracking("Отваряме страницата на куриера…");
      var resolved = false;
      var unavailable = function () {
        if (!resolved) showTracking("В момента няма връзка с куриера. Отворете линка от SMS-а отново след малко.");
      };
      setTimeout(unavailable, 10000);
      fetch(base + "/t/" + tracking[1] + "?store=1", {credentials:"omit",referrerPolicy:"no-referrer",cache:"no-store",redirect:"error"})
        .then(function (res) {
          if (res.status === 404) return null;
          if (!res.ok) throw Error();
          return res.json();
        }).then(function (result) {
          if (!result) {
            showTracking("Линкът е невалиден или е изтекъл. Свържете се с магазина.");
          } else if (result.example === true && tracking[1] === "Example12345") {
            showTracking("Това е примерен линк. При изпращане ще получите личен линк към Спиди или Еконт.");
          } else if (typeof result.url === "string" && /^https:\/\/(?:www\.speedy\.bg\/bg\/track-shipment\?shipmentNumber=|www\.econt\.com\/services\/track-shipment\/)\d{6,24}$/.test(result.url)) {
            location.replace(result.url);
          } else throw Error();
          resolved = true;
        }).catch(unavailable);
      return;
    }
    var api = base + "/api/collect";
    var newId = function () {
      return (Date.now().toString(36) + Math.random().toString(36).slice(2, 12)).slice(0, 30);
    };
    var noTrack = navigator.globalPrivacyControl === true;
    var store = function (kind, key, value) {
      try {
        var s = kind === "local" ? localStorage : sessionStorage;
        if (value === undefined) return s.getItem(key) || "";
        s.setItem(key, value);
      } catch (e) {}
      return "";
    };
    var ID = /^[a-z0-9]{8,40}$/;
    // One visit = one browser tab.
    var sid = store("session", "pr_sid");
    if (!ID.test(sid)) store("session", "pr_sid", (sid = newId()));
    // The browser (to count people, not visits); only for this tab with "no tracking".
    var vid = noTrack ? sid : store("local", "pr_vid");
    if (!ID.test(vid)) store("local", "pr_vid", (vid = newId()));

    var post = function (data) {
      var body = JSON.stringify(data);
      if (navigator.sendBeacon && navigator.sendBeacon(api, new Blob([body], { type: "text/plain" }))) return;
      fetch(api, { method: "POST", body: body, mode: "no-cors", keepalive: true, credentials: "omit", headers: { "Content-Type": "text/plain" } }).catch(function () {});
    };

    // ---------- the ad: utm_* and the click id of this visit, or the last ad click in 7 days ----------
    var utm = null;
    try {
      utm = JSON.parse(store("session", "pr_utm") || "null");
    } catch (e) {}
    // Keep every ID as text. Meta IDs can be larger than a safe JS integer.
    var uq = new URLSearchParams(location.search);
    var numeric = /^\d{3,30}$/;
    var incoming = {};
    var field = function (key) {
      var values = uq.getAll(key).map(function (v) { return v.trim(); });
      if (values.some(function (v) { return v !== values[0]; })) incoming.conflict = true;
      return values[0] || "";
    };
    var pick = { s: "utm_source", m: "utm_medium", c: "utm_campaign", t: "utm_term", n: "utm_content", id: "utm_id" };
    for (var pk in pick) {
      var pv = field(pick[pk]);
      if (pv) incoming[pk] = pv.slice(0, pk === "id" ? 40 : 120);
    }
    var od = field("od_ad"), ad = field("ad_id");
    if (numeric.test(od) && numeric.test(ad) && od !== ad) incoming.conflict = true;
    if (numeric.test(od)) incoming.aid = od;
    else if (incoming.id && numeric.test(ad)) incoming.aid = ad;
    if (!incoming.id && ad) incoming.id = ad.slice(0, 40);
    var ck = uq.get("fbclid") ? "fbclid" : uq.get("gclid") ? "gclid" : uq.get("ttclid") ? "ttclid" : "";
    if (ck) incoming.ck = ck;
    // od_ad is our Meta parameter. A fast checkout can arrive with no visit ping.
    if (numeric.test(od) && !incoming.s && (!ck || ck === "fbclid")) incoming.s = "facebook";
    if (incoming.conflict) {
      // Neither a guessed ID nor a fallback by creative name is safe here.
      ["id", "aid", "c", "n", "t"].forEach(function (k) { delete incoming[k]; });
    }
    var tagged = Object.keys(incoming).length > 0;
    // A checkout link on this origin often forwards only some of the tags.
    // Never use persisted click keys or a remembered visit to prove continuity.
    var refOrigin = "";
    try { if (document.referrer) refOrigin = new URL(document.referrer).origin; } catch (e) {}
    var internal = refOrigin === location.origin;
    if ((tagged || (refOrigin && !internal)) && utm && typeof utm === "object") {
      var metaSource = /^(?:facebook|fb|instagram|ig|meta)(?:$|[ _/-])/i;
      var wasMeta = (!utm.ck || utm.ck === "fbclid") && metaSource.test(utm.s || store("session", "pr_src"));
      var continuing = internal && wasMeta && !utm.later && !utm.conflict && !incoming.conflict &&
        (!ck || ck === utm.ck) && (!incoming.s || metaSource.test(incoming.s));
      var changedAd = numeric.test(ad) && utm.aid && ad !== utm.aid;
      var newClick = utm.later || changedAd || Object.keys(incoming).some(function (k) {
        if (internal && !ck && k === "m") return false;
        if (continuing && (k === "m" || k === "s" || !utm[k])) return false;
        // ad_id alone maps to id, even when the offer used utm_id for
        // the campaign and carried this same ad separately in aid.
        if (continuing && k === "id" && !uq.get("utm_id") && incoming.id === utm.aid) return false;
        return incoming[k] !== utm[k];
      });
      // An external post may carry only utm_source, even without fbclid.
      // Missing parameters on this new visit cannot inherit the last ad.
      if (!internal && Object.keys(utm).some(function (k) { return !incoming[k]; })) newClick = true;
      if (!newClick && continuing) {
        Object.keys(incoming).forEach(function (k) {
          if (!utm[k]) utm[k] = incoming[k];
        });
        store("session", "pr_utm", JSON.stringify(utm));
      }
      if (newClick) {
        store("session", "pr_sid", (sid = newId()));
        store("session", "pr_src", "");
        store("session", "pr_path", "[]");
        if (noTrack) vid = sid;
        utm = null;
      }
    }
    if (!utm || typeof utm !== "object") {
      // Meta's click id is only kept as a fallback for the pixel's own _fbc.
      if (uq.get("fbclid") && !noTrack) store("local", "pr_fbc", "fb.1." + Date.now() + "." + String(uq.get("fbclid")).slice(0, 500));
      utm = incoming;
      if (tagged) {
        if (!noTrack) store("local", "pr_utm7", JSON.stringify({ at: Date.now(), u: utm }));
      } else if (!noTrack) {
        try {
          var last = JSON.parse(store("local", "pr_utm7") || "null");
          if (last && last.u && Date.now() - last.at < 7 * 86400000) {
            utm = last.u;
            utm.later = true;
          }
        } catch (e) {}
      }
      store("session", "pr_utm", JSON.stringify(utm));
    }
    var utmOut = utm && Object.keys(utm).length ? utm : undefined;

    // ---------- the order form ----------
    var FIELDS = {
      name: ["name", "fullName", "firstName"],
      phone: ["shippingPhone", "billingPhone", "phone"],
      email: ["email", "customerEmail", "shippingEmail", "billingEmail"],
      city: ["shippingCity", "billingCity", "city"],
      postal: ["shippingZipCode", "shippingPostalCode", "shippingZip", "zipCode", "postalCode"],
      address: ["shippingAddress", "billingAddress", "address"],
    };
    var WATCH = {};
    for (var k in FIELDS) for (var i = 0; i < FIELDS[k].length; i++) WATCH[FIELDS[k][i]] = 1;
    var val = function (names) {
      for (var i = 0; i < names.length; i++) {
        var els = document.getElementsByName(names[i]);
        for (var j = 0; j < els.length; j++) {
          var v = String(els[j].value || "").trim();
          if (v) return v.slice(0, 200);
        }
      }
      return "";
    };
    var text = function (el) {
      return String(el.innerText || el.textContent || "").replace(/\s+/g, " ").trim();
    };
    // The price without the crossed-out old one (ConvertBuilder: <span class="row-total">€27.90<span class="checkout-old-price">€39.90</span></span>).
    var price = function (el) {
      if (!el) return "";
      var c = el.cloneNode(true);
      var old = c.querySelectorAll(".checkout-old-price, s, del, strike");
      for (var i = 0; i < old.length; i++) old[i].parentNode.removeChild(old[i]);
      return String(c.textContent || "").replace(/\s+/g, " ").trim() || text(el);
    };
    // Our checkouts draw the product's name „Крем – 2 туби“ as <strong>2 туби</strong><small>Крем</small>; back to the
    // shop's own name, so OrderDesk finds the product (its picture and article).
    var rowName = function (el) {
      var k = el.children || [];
      if (k.length === 2 && k[0].tagName === "STRONG" && k[1].tagName === "SMALL" && text(k[0]) && text(k[1])) return text(k[1]) + " – " + text(k[0]);
      return text(el);
    };
    // A checkout where the customer picks one of several packs („Изберете опция“) lists them all as rows of the cart;
    // only the ones marked „checked“ are ordered.
    var notChosen = function (row) {
      var c = row.classList;
      return !!c && c.contains("checkout-item-cbx") && !c.contains("checked");
    };
    // A ConvertBuilder cart row → "Име · бройки · цена на реда"; anything else – the row's text as it is.
    var cartRow = function (row) {
      try {
        var sum = row.querySelector(".row-total");
        var name = row.querySelector(".product-info h4, h4, .product-info .name");
        if (sum && name && text(name)) {
          var q = row.querySelector("input.cart-row-quantity, input[type=number]");
          var qty = Math.max(1, Math.min(99, parseInt((q && q.value) || "1", 10) || 1));
          return rowName(name).slice(0, 120) + " · " + qty + " · " + price(sum).slice(0, 30);
        }
      } catch (e) {}
      return text(row).slice(0, 160);
    };
    var cart = function () {
      var tables = document.querySelectorAll(".cart-table");
      for (var i = 0; i < tables.length; i++) {
        var rows = [];
        var kids = tables[i].children;
        for (var j = 0; j < kids.length && rows.length < 10; j++) {
          if (notChosen(kids[j])) continue;
          var t = cartRow(kids[j]);
          if (t) rows.push(t);
        }
        if (rows.length) return rows;
      }
      return [];
    };
    var total = function () {
      var el = document.querySelector(".grand-total-wrapper .grand-total") || document.querySelector(".grand-total-wrapper .subtotal-price");
      return el ? price(el).slice(0, 40) : "";
    };
    var phoneField = function () {
      for (var i = 0; i < FIELDS.phone.length; i++) {
        var els = document.getElementsByName(FIELDS.phone[i]);
        if (els.length) return els[0];
      }
      return null;
    };

    // What this browser typed before (kept on the shop's own site).
    var DAYS90 = 90 * 864e5;
    var remembered = function () {
      if (noTrack) return null;
      try {
        var m = JSON.parse(store("local", "pr_me") || "null");
        if (m && ((typeof m.p === "string" && m.p.replace(/\D/g, "").length >= 9) || EMAIL.test(m.e || "")) && Date.now() - m.t < DAYS90) return m;
      } catch (e) {}
      return null;
    };
    var EMAIL = /^[^\s@<>]{1,64}@[^\s@<>]{1,190}\.[a-z]{2,}$/i;
    var remember = function (d) {
      if (!noTrack) store("local", "pr_me", JSON.stringify({ n: d.name, p: d.phone, e: d.email, c: d.city, a: d.address, t: Date.now() }));
    };

    // How long the order form (its phone field) has been on screen.
    var onScreen = false;
    var seenMs = 0;
    var seenFrom = 0;
    var seen = function () {
      return seenMs + (seenFrom ? Date.now() - seenFrom : 0);
    };
    var formHooks = [];
    var setOnScreen = function (yes) {
      if (yes === onScreen) return;
      onScreen = yes;
      for (var h = 0; h < formHooks.length; h++) formHooks[h](yes);
      if (yes) seenFrom = Date.now();
      else if (seenFrom) {
        seenMs += Date.now() - seenFrom;
        seenFrom = 0;
      }
      changed();
    };
    var typed = false;

    // Сигнал към Meta: the keys of the ad click (the pixel's cookies on this site), sent only with the order form, so
    // OrderDesk can tell Meta which click a confirmed or delivered order came from. Nothing with „без проследяване“.
    var cookie = function (n) {
      try {
        var m = document.cookie.match(new RegExp("(?:^|; )" + n + "=([^;]*)"));
        return m ? decodeURIComponent(m[1]) : "";
      } catch (e) {
        return "";
      }
    };
    var clickKeys = function () {
      if (noTrack) return undefined;
      var k = {};
      var fbp = cookie("_fbp");
      if (/^fb\.\d\.\d+\.\d+$/.test(fbp)) k.fbp = fbp.slice(0, 80);
      var fbc = cookie("_fbc");
      if (!/^fb\.\d\.\d+\./.test(fbc)) {
        fbc = store("local", "pr_fbc");
        var when = Number((fbc.split(".")[2] || "0"));
        if (!(when && Date.now() - when < 90 * 86400000)) fbc = "";
      }
      if (/^fb\.\d\.\d+\.[\w.-]+$/.test(fbc)) k.fbc = fbc.slice(0, 600);
      return k;
    };

    var lastLead = "";
    var timer = 0;
    var sendLead = function () {
      var phone = val(FIELDS.phone);
      var email = val(FIELDS.email);
      var data;
      if (phone.replace(/\D/g, "").length >= 9 || EMAIL.test(email)) {
        data = { sid: sid, name: val(FIELDS.name), phone: phone, email: EMAIL.test(email) ? email : "", city: val(FIELDS.city), postal: val(FIELDS.postal), address: val(FIELDS.address), cart: cart(), total: total(), page: location.pathname, utm: utmOut, trail: trail, path: path, mk: clickKeys() };
        remember(data);
      } else {
        // Nothing typed this time: the visitor we know, if they stayed at the form a few seconds.
        var m = remembered();
        if (!m || seen() < 4000) return;
        data = { sid: sid, name: m.n || "", phone: m.p || "", email: m.e || "", city: m.c || "", address: m.a || "", cart: cart(), total: total(), page: location.pathname, known: true, utm: utmOut, trail: trail, path: path, mk: clickKeys() };
      }
      var body = JSON.stringify(data);
      if (body === lastLead) return;
      lastLead = body;
      post(data);
    };
    var later = function (e) {
      if (e.target && WATCH[e.target.name]) {
        if (!typed) {
          typed = true;
          changed();
        }
        clearTimeout(timer);
        timer = setTimeout(sendLead, 2000);
      }
    };

    // ---------- Сега в сайтовете: a sign of life while the page is open ----------
    var source = store("session", "pr_src");
    if (!source) {
      var qs = new URLSearchParams(location.search);
      var ref = "";
      try {
        ref = document.referrer ? new URL(document.referrer).hostname.replace(/^www\./, "") : "";
      } catch (e) {}
      if (ref === location.hostname.replace(/^www\./, "")) ref = "";
      source =
        qs.get("fbclid") || /^(fb|facebook|ig|instagram|meta)/i.test(incoming.s || "") || (!ck && !incoming.s && /facebook|instagram|fb\.com|fb\.me/.test(ref))
          ? "Facebook / Instagram"
          : qs.get("gclid") || qs.get("gbraid") || qs.get("wbraid")
            ? "Google реклама"
            : qs.get("ttclid") || /tiktok/.test(ref)
              ? "TikTok"
              : qs.get("utm_source")
                ? String(qs.get("utm_source")).slice(0, 40)
                : /google\./.test(ref)
                  ? "Google"
                  : ref
                    ? ref.slice(0, 40)
                    : "Директно";
      store("session", "pr_src", source);
    }

    // ---------- the path: this browser's visits in the last 30 days and the pages of this visit ----------
    // Kept in the visitor's own browser (on the shop's site) and sent only with the order form, so an order shows how the
    // person got there: first from an ad, back from Google two days later, ordered on the third visit. Without names.
    var trail = [];
    try {
      trail = noTrack ? [] : JSON.parse(store("local", "pr_trail") || "[]");
    } catch (e) {}
    if (!Array.isArray(trail)) trail = [];
    trail = trail.filter(function (x) {
      return x && typeof x.t === "number" && Date.now() - x.t * 1000 < 30 * 86400000;
    });
    if (store("session", "pr_tsid") !== sid) {
      store("session", "pr_tsid", sid);
      var ownRef = false;
      try {
        ownRef = !!document.referrer && new URL(document.referrer).hostname.replace(/^www\./, "") === location.hostname.replace(/^www\./, "");
      } catch (e) {}
      var adHere = !!(utm && !utm.later && Object.keys(utm).length);
      var prev = trail[trail.length - 1];
      // A new tab opened from the same site is the same visit; so is the same source again within 30 minutes.
      var same = (ownRef && !adHere) || (prev && !adHere && prev.s === source && Date.now() - prev.t * 1000 < 30 * 60000);
      if (!same || !trail.length) {
        var tu = {};
        if (adHere) {
          // Preserve alternative numeric ad tags only, never free-form content.
          ["n","t","aid"].forEach(function(k) {
            if (/^\d{3,30}$/.test(utm[k] || "")) tu[k] = utm[k];
          });
          ["c", "id", "m", "s", "ck"].forEach(function (k) {
            if (utm[k]) tu[k] = String(utm[k]).slice(0, 60);
          });
        }
        var touch = { t: Math.round(Date.now() / 1000), s: source, p: location.pathname.slice(0, 80) };
        if (Object.keys(tu).length) touch.u = tu;
        trail.push(touch);
        // The first visit and the last 7.
        if (trail.length > 8) trail = [trail[0]].concat(trail.slice(-7));
        if (!noTrack) store("local", "pr_trail", JSON.stringify(trail));
      }
    }
    var path = [];
    try {
      path = JSON.parse(store("session", "pr_path") || "[]");
    } catch (e) {}
    if (!Array.isArray(path)) path = [];
    if (path[path.length - 1] !== location.pathname.slice(0, 80)) {
      path.push(location.pathname.slice(0, 80));
      if (path.length > 12) path = [path[0]].concat(path.slice(-11));
      store("session", "pr_path", JSON.stringify(path));
    }
    var device = (function () {
      var w = Math.min(screen.width || 0, screen.height || 0);
      var touch = window.matchMedia && matchMedia("(pointer: coarse)").matches;
      return touch ? (w >= 600 ? "tablet" : "mobile") : "desktop";
    })();
    var stage = function () {
      if (/thank|blagodar|благодар|success|uspeshn|успешн/i.test(decodeURIComponent(location.pathname))) return "ordered";
      if (typed) return "filling";
      if (onScreen || /checkout|cart|kolichk|количк/i.test(location.pathname)) return "checkout";
      return "browsing";
    };
    var activeAt = Date.now();
    var lastPing = 0;
    var lpx = ""; // Лендинги: the test and the version this visitor sees ("12B")
    var lastStage = "";
    var ping = function (gone) {
      var st = stage();
      lastStage = st;
      lastPing = Date.now();
      post({ t: "ping", sid: sid, vid: vid, page: location.pathname, stage: st, device: device, source: source, cart: cart().length, value: total(), gone: gone === true, utm: utmOut, lpx: lpx || undefined });
    };
    // Something changed (form on screen, started typing): tell at once, but not more than every 5 s.
    var changed = function () {
      if (document.visibilityState === "visible" && stage() !== lastStage && Date.now() - lastPing > 5000) ping();
    };
    setTimeout(ping, 1500);
    setInterval(function () {
      // Every 30 s while the tab is in front and someone moved in the last 30 minutes.
      if (document.visibilityState === "visible" && Date.now() - activeAt < 30 * 60000) ping();
    }, 30000);
    var moved = function () {
      activeAt = Date.now();
    };
    ["scroll", "click", "keydown", "touchstart", "mousemove"].forEach(function (ev) {
      window.addEventListener(ev, moved, { passive: true, capture: true });
    });

    // ---------- Лендинги: промените, които OrderDesk прави на тази страница ----------
    (function () {
      var pq = new URLSearchParams(location.search).get("odx") || "";
      var preview = /^[0-9a-f]{24}$/.test(pq) ? pq : "";
      var norm = function (s) {
        return String(s || "").replace(/\s+/g, " ").trim().toLowerCase().slice(0, 60);
      };
      var mine = function (e) {
        return !!(e.closest && e.closest("[data-odx]"));
      };
      var MEDIA = /^\/m\/[0-9a-f]{20}\.(jpg|png|webp|mp4)$/;
      var media = function (m) {
        return typeof m === "string" && MEDIA.test(m) ? base + m : "";
      };
      var visible = function (e) {
        var r = e.getBoundingClientRect();
        return r.width > 1 && r.height > 1;
      };
      // The elements an op is for: the same tag with the same text (the first 60 letters) or picture file; the
      // innermost ones (a wrapper with the same text is not the place).
      var findAll = function (op) {
        var els = document.getElementsByTagName(op.g || "div");
        var out = [];
        for (var i = 0; i < els.length; i++) {
          var e = els[i];
          if (mine(e)) continue;
          if (op.s) {
            var src = (e.getAttribute("src") || "") + " " + (e.getAttribute("data-src") || "") + " " + (e.currentSrc || "");
            if (src.indexOf(op.s) >= 0) out.push(e);
          } else if (op.x && norm(String(e.textContent).slice(0, 400)) === op.x) out.push(e);
        }
        return out.filter(function (e) {
          for (var j = 0; j < out.length; j++) if (out[j] !== e && e.contains(out[j])) return false;
          return true;
        });
      };
      var css = function () {
        if (document.getElementById("odx-css")) return;
        var st = document.createElement("style");
        st.id = "odx-css";
        st.textContent =
          ".odx-b{box-sizing:border-box;max-width:640px;margin:16px auto;padding:16px 18px;border-radius:14px;background:rgba(127,127,127,.08);font:inherit;color:inherit;line-height:1.5;text-align:left}" +
          ".odx-b .odx-t{font-weight:700;font-size:1.15em;margin:0 0 8px}.odx-b ul,.odx-b ol{margin:0;padding:0 0 0 1.3em}.odx-b ul{list-style:none;padding:0}" +
          ".odx-b ul li{position:relative;padding-left:1.6em;margin:6px 0}.odx-b ul li:before{content:'\\2713';position:absolute;left:0;font-weight:700;color:#1e7d32}" +
          ".odx-b ol li{margin:6px 0}.odx-b details{border-top:1px solid rgba(127,127,127,.25);padding:10px 0}.odx-b summary{cursor:pointer;font-weight:600}.odx-b p{margin:6px 0 0}" +
          ".odx-image,.odx-video,.odx-cta{background:none;padding:0}.odx-b img,.odx-b video{display:block;width:100%;height:auto;border-radius:14px}.odx-cta{text-align:center}" +
          ".odx-btn{display:inline-block;border:0;cursor:pointer;font:inherit;font-weight:700;font-size:1.05em;line-height:1.2;padding:14px 28px;border-radius:999px;min-height:48px;max-width:100%;text-decoration:none}" +
          ".odx-sticky{position:fixed;left:0;right:0;bottom:0;z-index:2147483000;padding:10px 14px calc(10px + env(safe-area-inset-bottom));background:rgba(255,255,255,.96);box-shadow:0 -4px 18px rgba(0,0,0,.12);text-align:center;transition:transform .25s}" +
          ".odx-sticky .odx-btn{width:100%;max-width:480px}.odx-sticky.odx-off{transform:translateY(130%)}@media (prefers-reduced-motion:reduce){.odx-sticky{transition:none}}" +
          ".odx-pv{position:fixed;top:10px;right:10px;z-index:2147483001;background:#111;color:#fff;font:13px/1.35 system-ui,sans-serif;padding:8px 12px;border-radius:10px;box-shadow:0 4px 16px rgba(0,0,0,.3);max-width:280px}.odx-pv a{color:#9cf}";
        (document.head || document.documentElement).appendChild(st);
      };
      var el = function (tag, cls, txt) {
        var x = document.createElement(tag);
        if (cls) x.className = cls;
        if (txt != null) x.textContent = txt;
        return x;
      };
      // The page's own order button: its colours for ours.
      var look = null;
      var pageButton = function () {
        if (look) return look;
        look = { bg: "#1e7d32", fg: "#fff" };
        var cands = document.querySelectorAll("button[type=submit], form button, .btn, a.button, button");
        for (var i = 0; i < cands.length; i++) {
          if (mine(cands[i]) || !visible(cands[i])) continue;
          var cs = getComputedStyle(cands[i]);
          if (cs.backgroundColor && !/rgba?\(0, 0, 0, 0\)|transparent/.test(cs.backgroundColor)) {
            look = { bg: cs.backgroundColor, fg: cs.color || "#fff" };
            break;
          }
        }
        return look;
      };
      var toForm = function () {
        var f = phoneField();
        if (f) {
          f.scrollIntoView({ behavior: "smooth", block: "center" });
          setTimeout(function () {
            try {
              f.focus({ preventScroll: true });
            } catch (e) {}
          }, 700);
          return;
        }
        var links = document.querySelectorAll("a[href]");
        for (var i = 0; i < links.length; i++)
          if (!mine(links[i]) && /checkout|order|poruch|поръч|kosik|kos[ií]k|rendel|narocil/i.test(links[i].getAttribute("href"))) return void (location.href = links[i].href);
        window.scrollTo({ top: document.documentElement.scrollHeight, behavior: "smooth" });
      };
      var button = function (label) {
        var b = el("button", "odx-btn", label);
        b.type = "button";
        var lk = pageButton();
        b.style.background = lk.bg;
        b.style.color = lk.fg;
        b.addEventListener("click", toForm);
        return b;
      };
      var block = function (op) {
        var w = el("div", "odx-b odx-" + op.k);
        w.setAttribute("data-odx", "1");
        if (op.ti && op.k !== "cta") w.appendChild(el("div", "odx-t", op.ti));
        var items = op.it || [];
        if (op.k === "bullets" || op.k === "steps") {
          var ul = el(op.k === "steps" ? "ol" : "ul");
          for (var i = 0; i < items.length; i++) ul.appendChild(el("li", "", items[i]));
          w.appendChild(ul);
        } else if (op.k === "note") w.appendChild(el("p", "", items[0] || ""));
        else if (op.k === "faq") {
          var fq = op.fq || [];
          for (var j = 0; j < fq.length; j++) {
            var d = el("details");
            d.appendChild(el("summary", "", fq[j][0]));
            d.appendChild(el("p", "", fq[j][1]));
            w.appendChild(d);
          }
        } else if (op.k === "cta") w.appendChild(button(items[0] || op.ti || "OK"));
        else if (op.k === "image" && media(op.m)) {
          var im = el("img");
          im.src = media(op.m);
          im.alt = op.al || "";
          im.loading = "lazy";
          w.appendChild(im);
        } else if (op.k === "video" && media(op.m)) {
          var v = el("video");
          v.muted = true;
          v.autoplay = true;
          v.loop = true;
          v.playsInline = true;
          v.setAttribute("muted", "");
          v.setAttribute("playsinline", "");
          v.setAttribute("preload", "metadata");
          if (op.al) v.setAttribute("aria-label", op.al);
          v.src = media(op.m);
          w.appendChild(v);
        } else return null;
        return w;
      };
      var stickyBar = null;
      var sticky = function (op) {
        if (stickyBar || !document.body) return !!stickyBar;
        stickyBar = el("div", "odx-sticky");
        stickyBar.setAttribute("data-odx", "1");
        stickyBar.appendChild(button(op.tx || "OK"));
        document.body.appendChild(stickyBar);
        document.body.style.paddingBottom = Math.max(parseFloat(getComputedStyle(document.body).paddingBottom) || 0, 76) + "px";
        // Not over the form itself.
        formHooks.push(function (yes) {
          stickyBar.className = "odx-sticky" + (yes ? " odx-off" : "");
        });
        if (onScreen) stickyBar.className = "odx-sticky odx-off";
        return true;
      };
      var image = function (e, url) {
        if (!url) return;
        var pic = e.parentNode && e.parentNode.tagName === "PICTURE" ? e.parentNode : null;
        if (pic) {
          var srcs = pic.getElementsByTagName("source");
          for (var i = srcs.length - 1; i >= 0; i--) pic.removeChild(srcs[i]);
        }
        e.removeAttribute("srcset");
        e.removeAttribute("sizes");
        if (e.getAttribute("data-src")) e.setAttribute("data-src", url);
        e.src = url;
        e.style.objectFit = "cover";
      };
      // One op; false = its place is not on the page (yet).
      var applyOne = function (p) {
        var op = p.op;
        if (op.o === "sticky") return sticky(op);
        var els = findAll(op);
        if (op.o === "insert")
          els = els.filter(function (e) {
            return visible(e);
          });
        if (!els.length) return false;
        for (var i = 0; i < els.length; i++) {
          var e = els[i];
          var mark = "odx" + p.k;
          if (e[mark]) continue;
          e[mark] = 1;
          if (op.o === "text") e.textContent = op.tx;
          else if (op.o === "hide") e.style.setProperty("display", "none", "important");
          else if (op.o === "image") image(e, media(op.m));
          else if (op.o === "insert") {
            var b = block(op);
            if (b && e.parentNode) e.parentNode.insertBefore(b, op.w === "b" ? e : e.nextSibling);
            break; // one block, by the first visible place
          }
        }
        return true;
      };
      // Delivery information only on a confirmed physical order. The shop
      // loads its thank-you block asynchronously. No order data or storage.
      var dispatchNote = function (mode) {
        if (mode !== "product" && mode !== "tracking" && mode !== "link") return;
        var host = location.hostname.toLowerCase().replace(/^www\./, "");
        var edu = host === "edubel.bg" || host === "edubel.site";
        var zn = host === "zdravets.eu";
        if (!edu && !zn && host !== "beevenombg.eu") return;
        var path = location.pathname.toLowerCase();
        if (/digital|trenazhor|izteglyane|download|upsell|downsell/.test(path)) return;
        var success = /thank|blagodar|success|uspeshn|благодар|успешн/i.test(decodeURIComponent(path));
        var info = mode === "link" ? "линк за проследяване на пратката в Спиди или Еконт." :
          mode === "product" ? "името на продукта или магазина, куриера и номера на товарителницата." :
          "името на куриера и номера на товарителницата.";
        var place = function () {
          if (document.querySelector("[data-od-dispatch]")) return true;
          var target, note;
          if (zn && document.querySelector('#znl[data-page]:not([data-page="thanks"])')) return true;
          if (edu && document.querySelector("#ebl") && !document.querySelector(".ty-main")) return true;
          if (zn) {
            target = document.querySelector('#znl[data-page="thanks"] .steps .step:nth-child(2) p');
            if (target && /пратката|еконт|спиди/i.test(target.textContent)) {
              note = el("span", "", " При изпращане ще получиш SMS с " + info);
            }
          } else if (edu) {
            var lead = document.querySelector(".ty-main .ty-lead");
            target = document.querySelector(".ty-main .ty-next li:nth-child(2) span");
            if (lead && /картите тръгват/i.test(lead.textContent) && target && /изпращане/i.test(target.textContent)) {
              note = el("span", "", " Ще получиш и SMS с " + info);
            }
          }
          if (note) {
            if (/SMS|СМС/i.test(target.textContent)) return true;
            note.setAttribute("data-od-dispatch", "1");
            target.appendChild(note);
            return true;
          }
          // Older ConvertBuilder funnels use a heading instead of a named block.
          if (document.querySelector("#znl, .ty-main, .cart-table, input[type=tel]")) return false;
          var headings = document.querySelectorAll("h1,h2,h3,h4,.heading");
          for (var i = 0; i < headings.length; i++) {
            var heading = headings[i], s = heading.textContent.replace(/\s+/g," ").trim();
            if (s.length > 200 || !visible(heading)) continue;
            if (!/^(?:вашата |твоята )?поръчка(та)? (ви |ти |е |беше |успешно )*(приета|получена|завършена|направена)|^благодарим (ви |ти )?за (вашата |твоята )?поръчка/i.test(s) &&
                !(success && /^благодарим( ви| ти)?[.!\s✓]*$/i.test(s))) continue;
            if (/дигитален продукт|изтегли файла|изтегли pdf/i.test(document.body.textContent)) return true;
            note = el("p", "", "Щом изпратим поръчката Ви, ще получите SMS с " + info);
            note.setAttribute("data-od-dispatch", "1");
            note.style.cssText = "box-sizing:border-box;max-width:560px;margin:16px auto;padding:14px 18px;font:normal 17px/1.5 system-ui,sans-serif;text-align:center;border-radius:12px;background:#eef7f1;color:#15462e";
            heading.parentNode.insertBefore(note, heading.nextSibling);
            return true;
          }
          return false;
        };
        if (place() || !window.MutationObserver || (!success && !edu && !zn)) return;
        var observer = new MutationObserver(function () {
          if (place()) observer.disconnect();
        });
        observer.observe(document.body, {subtree:true, childList:true});
        setTimeout(function () { observer.disconnect(); }, 15000);
      };
      var run = function (cfg) {
        try { dispatchNote(cfg.dispatch); } catch (e) {}
        var list = [];
        var add = function (ops, k) {
          for (var i = 0; ops && i < ops.length && i < 12; i++) if (ops[i] && ops[i].o) list.push({ op: ops[i], k: k + i, src: k, i: i });
        };
        add(cfg.b, "b");
        var variant = "";
        if (cfg.t && cfg.x && cfg.x.length) {
          if (preview) variant = "B";
          else {
            var h = 2166136261;
            var key = vid + ":" + cfg.t;
            for (var i = 0; i < key.length; i++) {
              h ^= key.charCodeAt(i);
              h = Math.imul(h, 16777619);
            }
            variant = (h >>> 0) % 100 < (Number(cfg.s) || 50) ? "B" : "A";
            lpx = cfg.t + variant;
            if (lastPing) ping();
          }
          if (variant === "B") add(cfg.x, "x");
        }
        if (list.length) css();
        var left = list.filter(function (p) {
          return !applyOne(p);
        });
        if (preview) {
          var pv = el("div", "odx-pv");
          pv.setAttribute("data-odx", "1");
          pv.appendChild(el("b", "", "Преглед: " + (cfg.pv || "тест")));
          pv.appendChild(el("div", "", "Само ти виждаш тези промени. "));
          var a = el("a", "", "Виж без тях");
          a.href = location.pathname;
          pv.lastChild.appendChild(a);
          document.body.appendChild(pv);
        }
        // Pages that build their content later (a code block, a slider): keep trying for 15 s.
        if (left.length && window.MutationObserver) {
          var again = 0;
          var mo = new MutationObserver(function () {
            if (again) return;
            // At most ~3 times a second (busy pages change all the time).
            again = setTimeout(function () {
              again = 0;
              left = left.filter(function (p) {
                return !applyOne(p);
              });
              if (!left.length) mo.disconnect();
            }, 300);
          });
          mo.observe(document.body, { childList: true, subtree: true });
          setTimeout(function () {
            mo.disconnect();
            if (!left.length || preview || store("session", "pr_lpm") === location.pathname) return;
            store("session", "pr_lpm", location.pathname);
            var miss = { t: "lpm", page: location.pathname, test: cfg.t || 0, b: [], x: [] };
            for (var j = 0; j < left.length; j++) miss[left[j].src].push(left[j].i);
            post(miss);
          }, 15000);
        }
        // OrderDesk wants to read the page (to plan the next improvement): from the version without the test.
        if (cfg.snap && !preview && variant !== "B") setTimeout(snapshot, 2500);
      };
      var snapshot = function () {
        if (document.visibilityState !== "visible" || !document.body) return;
        var H = Math.max(document.documentElement.scrollHeight, document.body.scrollHeight) || 1;
        var phone = phoneField();
        var formBox = phone ? phone.closest("form") || phone.closest("[data-type]") || phone.parentNode : null;
        var formY = null;
        if (phone) formY = Math.round(((phone.getBoundingClientRect().top + scrollY) / H) * 1000) / 1000;
        var all = document.body.querySelectorAll("h1,h2,h3,h4,h5,h6,p,li,a,button,span,div,strong,b,em,label,blockquote,td,img,video");
        var INLINE = { SPAN: 1, STRONG: 1, B: 1, EM: 1, A: 1 };
        var items = [];
        var inc = [];
        var inside = function (e) {
          for (var p = e.parentNode, n = 0; p && n < 5; p = p.parentNode, n++) if (inc.indexOf(p) >= 0) return true;
          return false;
        };
        for (var i = 0; i < all.length && items.length < 200; i++) {
          var e = all[i];
          if (mine(e)) continue;
          var r = e.getBoundingClientRect();
          if (r.width < 2 || r.height < 2) continue;
          var cs = getComputedStyle(e);
          if (cs.visibility === "hidden" || cs.opacity === "0") continue;
          var tag = e.tagName.toLowerCase();
          var it = { g: tag, y: Math.round(((r.top + scrollY) / H) * 1000) / 1000 };
          if (tag === "img" || tag === "video") {
            if (r.width < 60 || r.height < 60) continue;
            var srcEl = tag === "video" && !e.getAttribute("src") ? e.querySelector("source") : e;
            var raw = (srcEl && (srcEl.getAttribute("src") || srcEl.getAttribute("data-src"))) || "";
            var tail = raw.split("?")[0].split("#")[0].split("/").pop();
            if (!tail) continue;
            var abs = e.currentSrc || e.src || "";
            it.s = tail.slice(0, 200);
            if (/^https:/.test(abs)) it.u = abs.slice(0, 600);
            it.al = String(e.getAttribute("alt") || "").slice(0, 160);
            it.w = Math.round(r.width);
            it.h = Math.round(r.height);
          } else {
            var own = "";
            for (var c = e.firstChild; c; c = c.nextSibling) if (c.nodeType === 3) own += c.nodeValue;
            if (own.replace(/\s+/g, "").length < 2) continue;
            if (INLINE[e.tagName] && inside(e)) continue;
            var t = text(e);
            if (t.length < 2) continue;
            it.t = t.slice(0, 160);
            it.fs = Math.round(parseFloat(cs.fontSize) || 0);
            if (tag === "button" || (tag === "a" && /btn|button/i.test(String(e.className) + " " + (e.getAttribute("role") || "")))) it.b = 1;
            if (formBox && formBox.contains(e)) {
              // The form's own words (labels, placeholders) are not needed – only that it is the form.
              it.f = 1;
              it.t = it.t.slice(0, 40);
            }
          }
          items.push(it);
          inc.push(e);
        }
        var body = JSON.stringify({ t: "snap", page: location.pathname, items: items, h: H, vw: innerWidth, vh: innerHeight, formY: formY, title: document.title.slice(0, 200), lang: document.documentElement.lang || "", device: device });
        fetch(api, { method: "POST", body: body, mode: "no-cors", credentials: "omit", headers: { "Content-Type": "text/plain" } }).catch(function () {});
      };
      fetch(base + "/api/lp?h=" + encodeURIComponent(location.hostname) + "&p=" + encodeURIComponent(location.pathname) + (preview ? "&v=" + preview : ""), { credentials: "omit" })
        .then(function (r) {
          return r.ok ? r.json() : null;
        })
        .then(function (cfg) {
          if (!cfg || typeof cfg !== "object") return;
          if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", function () { run(cfg); });
          else run(cfg);
        })
        .catch(function () {});
    })();

    // Watch the phone field once the page is ready (the form may be lower on the page).
    var watchForm = function () {
      var f = phoneField();
      if (!f) return;
      if (window.IntersectionObserver) {
        new IntersectionObserver(function (es) {
          setOnScreen(es[es.length - 1].isIntersecting && document.visibilityState === "visible");
        }, { threshold: 0.5 }).observe(f);
      } else setOnScreen(true);
      // A returning visitor who stays at the form 20 s counts even if the browser never says it was closed.
      if (remembered()) {
        var check = setInterval(function () {
          if (seen() >= 20000) {
            clearInterval(check);
            sendLead();
          }
        }, 2000);
      }
    };
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", watchForm);
    else watchForm();

    document.addEventListener("input", later, true);
    document.addEventListener("change", later, true);
    // Flush before the shop clears the form (AJAX checkouts may never fire
    // pagehide). sendLead itself deduplicates unchanged form data.
    document.addEventListener("submit", function (event) {
      var phone = phoneField();
      if (phone && phone.form === event.target) sendLead();
    }, true);
    document.addEventListener("visibilitychange", function () {
      if (document.visibilityState === "hidden") {
        if (seenFrom) {
          seenMs += Date.now() - seenFrom;
          seenFrom = 0;
        }
        sendLead();
        ping(true);
      } else {
        // Back to the tab: the form may still be on screen.
        var f = phoneField();
        var r = f && f.getBoundingClientRect();
        if (onScreen && r && r.height && r.top < innerHeight && r.bottom > 0) seenFrom = Date.now();
        moved();
        ping();
      }
    });
    window.addEventListener("pagehide", function () {
      sendLead();
      ping(true);
    });
  } catch (e) {}
})();
