/* OrderDesk – падащо меню с офисите на Еконт и Спиди в касата на ConvertBuilder (като „Линк за връзка“ в Middleware).
   Слага се на сайта на магазина с един ред от OrderDesk → Магазини → Чекаут:
     <script src="https://mitko-poruchki.netlify.app/k.js" data-shop="<магазин>" defer></script>
   Какво прави:
   1) взима настройките на магазина от OrderDesk (кои куриери, текстове, автомати);
   2) в касата познава методите за доставка по името им (Еконт/Спиди + офис/адрес) и им слага знак на куриера;
   3) при „До офис“ показва търсачка с всички офиси на куриера (град, квартал, адрес) вместо полето за адрес;
   4) записва избора в полето за адрес като „До офис econt[код]: име - адрес“ – OrderDesk го чете
      и товарителницата отива точно до този офис. Цените и сумите не пипа: те са на ConvertBuilder.
   Магазин в чужбина (BigArena, от 07.12.2026): един метод „до офис / автомат“ (познава го по думите – výdajné miesto,
   box, pobočka… – или по точното име от настройките), точките на избраните услуги на BigArena от /api/offices/ba/<магазин>,
   текстовете на езика на магазина; записва „Výdajné miesto packeta[1234]: име - адрес“ + града и пощенския код –
   така BigArena взима точката от поръчката в ConvertBuilder. Без логата на куриерите.
   Не чете и не праща лични данни. */
(function () {
  "use strict";
  var me = document.currentScript || document.querySelector('script[src*="/k.js"][data-shop]');
  if (!me || !window.fetch || !document.querySelector) return;
  var src = new URL(me.src, location.href);
  var BASE = src.origin;
  var SHOP = me.getAttribute("data-shop") || src.searchParams.get("s") || "";
  if (!/^[a-z0-9-]{1,40}$/i.test(SHOP)) return;
  if (window.__odk) return; // веднъж на страница
  window.__odk = true;

  var cfg = null;
  var offices = {}; // "econt" / "econt+a" → списък
  var loading = {};
  var current = null; // { courier, type, conf, label }
  var places = null; // градовете и селата с пощенския код: { p: [име, код, област], n }
  var placesLoading = null;
  var STORE = "odk_pick_" + SHOP;

  // ---------- чужбина (BigArena) ----------
  // Думата пред точката в адреса – същата като PICKUP_WORDS в netlify/lib/cb.mts (по нея OrderDesk я чете).
  var PICKUP = { sk: "Výdajné miesto", cs: "Výdejní místo", sl: "Prevzemno mesto", hu: "Átvételi pont", pl: "Punkt odbioru", ro: "Punct de ridicare", el: "Σημείο παραλαβής", hr: "Mjesto preuzimanja", en: "Pickup point", bg: "Пункт за получаване" };
  var TX = {
    sk: { h: "Vyberte výdajné miesto", hBox: "Vyberte výdajné miesto alebo box", chosen: "Vaše výdajné miesto", ph: "Napíšte mesto alebo PSČ", none: "Nenašli sme žiadne miesto. Skúste napísať len mesto.", start: "Začnite písať mesto – ukážeme miesta v ňom.", err: "Vyberte výdajné miesto zo zoznamu, aby ste mohli dokončiť objednávku.", change: "Zmeniť", wait: "Načítavame výdajné miesta…", box: "box" },
    cs: { h: "Vyberte výdejní místo", hBox: "Vyberte výdejní místo nebo box", chosen: "Vaše výdejní místo", ph: "Napište město nebo PSČ", none: "Žádné místo jsme nenašli. Zkuste napsat jen město.", start: "Začněte psát město – ukážeme místa v něm.", err: "Vyberte výdejní místo ze seznamu, abyste mohli dokončit objednávku.", change: "Změnit", wait: "Načítáme výdejní místa…", box: "box" },
    sl: { h: "Izberite prevzemno mesto", hBox: "Izberite prevzemno mesto ali paketomat", chosen: "Vaše prevzemno mesto", ph: "Vpišite kraj ali poštno številko", none: "Nismo našli nobenega mesta. Poskusite vpisati samo kraj.", start: "Začnite vpisovati kraj – prikazali bomo mesta v njem.", err: "Izberite prevzemno mesto s seznama, da lahko zaključite naročilo.", change: "Spremeni", wait: "Nalagamo prevzemna mesta…", box: "paketomat" },
    hu: { h: "Válasszon átvételi pontot", hBox: "Válasszon átvételi pontot vagy csomagautomatát", chosen: "Az Ön átvételi pontja", ph: "Írja be a települést vagy az irányítószámot", none: "Nem találtunk átvételi pontot. Próbálja csak a település nevével.", start: "Kezdje el beírni a települést – megmutatjuk az ottani pontokat.", err: "A rendelés befejezéséhez válasszon átvételi pontot a listából.", change: "Módosítás", wait: "Átvételi pontok betöltése…", box: "automata" },
    pl: { h: "Wybierz punkt odbioru", hBox: "Wybierz punkt odbioru lub paczkomat", chosen: "Twój punkt odbioru", ph: "Wpisz miasto lub kod pocztowy", none: "Nie znaleźliśmy żadnego punktu. Spróbuj wpisać tylko miasto.", start: "Zacznij wpisywać miasto – pokażemy punkty w nim.", err: "Wybierz punkt odbioru z listy, aby dokończyć zamówienie.", change: "Zmień", wait: "Wczytujemy punkty odbioru…", box: "paczkomat" },
    ro: { h: "Alegeți punctul de ridicare", hBox: "Alegeți punctul de ridicare sau lockerul", chosen: "Punctul dvs. de ridicare", ph: "Scrieți orașul sau codul poștal", none: "Nu am găsit niciun punct. Încercați doar cu numele orașului.", start: "Începeți să scrieți orașul – vă arătăm punctele de acolo.", err: "Alegeți un punct de ridicare din listă pentru a finaliza comanda.", change: "Schimbă", wait: "Se încarcă punctele de ridicare…", box: "locker" },
    el: { h: "Επιλέξτε σημείο παραλαβής", hBox: "Επιλέξτε σημείο παραλαβής ή locker", chosen: "Το σημείο παραλαβής σας", ph: "Γράψτε πόλη ή ταχυδρομικό κώδικα", none: "Δεν βρέθηκε σημείο. Δοκιμάστε μόνο με το όνομα της πόλης.", start: "Αρχίστε να γράφετε την πόλη – θα δείτε τα σημεία εκεί.", err: "Επιλέξτε σημείο παραλαβής από τη λίστα για να ολοκληρώσετε την παραγγελία.", change: "Αλλαγή", wait: "Φόρτωση σημείων παραλαβής…", box: "locker" },
    hr: { h: "Odaberite mjesto preuzimanja", hBox: "Odaberite mjesto preuzimanja ili paketomat", chosen: "Vaše mjesto preuzimanja", ph: "Upišite grad ili poštanski broj", none: "Nismo pronašli nijedno mjesto. Pokušajte upisati samo grad.", start: "Počnite upisivati grad – prikazat ćemo mjesta u njemu.", err: "Odaberite mjesto preuzimanja s popisa kako biste dovršili narudžbu.", change: "Promijeni", wait: "Učitavamo mjesta preuzimanja…", box: "paketomat" },
    en: { h: "Choose a pickup point", hBox: "Choose a pickup point or locker", chosen: "Your pickup point", ph: "Type a town or post code", none: "No pickup point found. Try only the town name.", start: "Start typing the town – we will show the points there.", err: "Choose a pickup point from the list to finish your order.", change: "Change", wait: "Loading pickup points…", box: "locker" },
  };
  var ab = function () {
    return Boolean(cfg && cfg.abroad);
  };
  var lang = function () {
    return (cfg && cfg.abroad && cfg.abroad.lang) || "en";
  };
  var L = function (k) {
    return (TX[lang()] || TX.en)[k] || TX.en[k];
  };
  // Без ударенията (Košice = kosice, Αθήνα = αθηνα) – така се търси и с, и без тях.
  var fold = function (s) {
    var t = String(s || "");
    try {
      t = t.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    } catch (e) {}
    return norm(t);
  };
  // Нашият запис в адреса (за чужбина): „<дума> куриер[номер]: …“
  var OURS_BA = /^[^\[\]:]{2,40} [a-z][a-z0-9_]{1,30}\[[^\]]{1,40}\]: /;
  // Методът за доставка до офис / автомат, по думите на езиците на магазините (без ударенията)
  var OFFICE_WORDS = /vydajn|vydejn|odbern|pobock|prevzem|paketomat|poslovaln|punkt|paczkomat|odbior|ridicare|easybox|locker|z ?box|\bbox|automat|atvetel|csomagpont|pick ?up|parcel ?shop|σημει|παραλαβ|preuzim|office|oficiu|\bured/;

  // ---------- помощни ----------
  var norm = function (s) {
    return String(s || "")
      .toLowerCase()
      .replace(/ё/g, "е")
      .replace(/[„“"'`.,()\[\]–—-]+/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  };
  var LAT = [["sht", "щ"], ["sh", "ш"], ["ch", "ч"], ["zh", "ж"], ["ts", "ц"], ["yu", "ю"], ["ya", "я"], ["a", "а"], ["b", "б"], ["v", "в"], ["g", "г"], ["d", "д"], ["e", "е"], ["z", "з"], ["i", "и"], ["y", "й"], ["k", "к"], ["l", "л"], ["m", "м"], ["n", "н"], ["o", "о"], ["p", "п"], ["r", "р"], ["s", "с"], ["t", "т"], ["u", "у"], ["f", "ф"], ["h", "х"], ["c", "ц"], ["w", "в"], ["x", "кс"], ["q", "к"]];
  var toCyr = function (s) {
    var out = "";
    for (var i = 0; i < s.length; ) {
      var hit = null;
      for (var j = 0; j < LAT.length; j++) if (s.substr(i, LAT[j][0].length) === LAT[j][0]) { hit = LAT[j]; break; }
      if (hit) { out += hit[1]; i += hit[0].length; } else { out += s.charAt(i); i++; }
    }
    return out;
  };
  var esc = function (s) {
    return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c];
    });
  };
  var store = function (v) {
    try {
      if (v === undefined) return JSON.parse(sessionStorage.getItem(STORE) || "null");
      if (v === null) sessionStorage.removeItem(STORE);
      else sessionStorage.setItem(STORE, JSON.stringify(v));
    } catch (e) {}
    return null;
  };
  var setVal = function (el, v) {
    if (!el || el.value === v) return;
    try {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(el, v);
    } catch (e) {
      el.value = v;
    }
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
    try {
      if (window.jQuery) window.jQuery(el).trigger("change");
    } catch (e) {}
  };
  var form = function () {
    var w = document.querySelector('[data-role="shipping-methods"]');
    return w && w.querySelector('input[name="shippingOption"]') ? w : null;
  };
  var field = function (name) {
    var w = document.querySelector(".payment-step-wrapper") || document;
    return w.querySelector('input[name="' + name + '"]');
  };

  // ---------- кой метод какъв е ----------
  var NAMES = { econt: "Еконт", speedy: "Спиди" };
  function kindOf(text) {
    var t = norm(text);
    var list = cfg.couriers;
    for (var i = 0; i < list.length; i++) if (list[i].title && norm(list[i].title) === t) return list[i];
    var courier = /еконт|econt|ekont/.test(t) ? "econt" : /спиди|speedy/.test(t) ? "speedy" : "";
    var type = /офис|office|автомат|apt/.test(t) ? "office" : /адрес|address|куриер|до врата/.test(t) ? "address" : "";
    if (!type || (type === "office" && !courier)) return null;
    for (var k = 0; k < list.length; k++) {
      var c = list[k];
      if (c.title) continue;
      var cc = c.kind.split("-")[0], ct = c.kind.split("-")[1];
      if (ct === type && (!courier || cc === courier)) return courier ? c : { kind: "any-address", text: c.text };
    }
    return null;
  }

  // ---------- изглед ----------
  function css() {
    if (document.getElementById("odk-css")) return;
    var s = document.createElement("style");
    s.id = "odk-css";
    s.textContent =
      ".odk-logo{display:inline-block;margin-left:8px;padding:2px 8px;border-radius:6px;font:800 12px/1.4 Arial,sans-serif;letter-spacing:.04em;vertical-align:2px;font-style:normal}" +
      ".odk-logo.econt{background:#234398;color:#fff}.odk-logo.speedy{background:#d71920;color:#fff}" +
      ".odk-box{clear:both;width:100%;box-sizing:border-box;margin:6px 0 14px;padding:14px;border:2px solid #3d7136;border-radius:14px;background:#fff;font:16px/1.45 Arial,sans-serif;color:#1b2419;text-align:left}" +
      ".odk-box *{box-sizing:border-box}" +
      ".odk-h{font-weight:800;font-size:17px;margin:0 0 8px}" +
      ".odk-note,.odk-text{font-size:15px;color:#4a5547;margin:0 0 8px}.odk-text{margin:8px 0 0}" +
      ".odk-q{display:block;width:100%;height:52px;padding:0 14px;border:2px solid #b9c3b3;border-radius:10px;font-size:17px;background:#fff;color:#1b2419}" +
      ".odk-q:focus{outline:none;border-color:#3d7136;box-shadow:0 0 0 3px rgba(61,113,54,.18)}" +
      ".odk-list{margin-top:8px;max-height:330px;overflow:auto;border-radius:10px}" +
      ".odk-opt{display:block;width:100%;text-align:left;padding:11px 12px;margin:0 0 6px;border:1px solid #dfe5da;border-radius:10px;background:#f7faf5;cursor:pointer;font:inherit;color:inherit}" +
      ".odk-opt:hover,.odk-opt:focus{background:#eaf3e4;border-color:#3d7136;outline:none}" +
      ".odk-opt b{display:block;font-size:16px}.odk-opt span{display:block;font-size:14px;color:#5b6657}" +
      ".odk-hint{font-size:15px;color:#5b6657;padding:6px 2px}" +
      ".odk-picked{display:flex;gap:12px;align-items:flex-start;padding:12px;border-radius:10px;background:#eef6ea}" +
      ".odk-picked .odk-pin{font-size:22px;line-height:1}.odk-picked b{display:block;font-size:17px}.odk-picked span{display:block;font-size:15px;color:#4a5547}" +
      ".odk-change{margin-left:auto;flex:none;border:2px solid #3d7136;background:#fff;color:#2c5a2c;border-radius:999px;padding:7px 14px;font:700 15px Arial,sans-serif;cursor:pointer}" +
      ".odk-err{display:none;margin-top:8px;padding:10px 12px;border-radius:10px;background:#fff1ef;border:1px solid #f3c2bc;color:#8a1c12;font-weight:700}" +
      ".odk-box.need .odk-err{display:block}.odk-box.need{border-color:#b3261e}" +
      ".odk-hide{display:none!important}" +
      ".odk-cities{clear:both;width:100%;margin:4px 0 10px;max-height:300px;overflow:auto;border:2px solid #3d7136;border-radius:12px;background:#fff;padding:6px;box-sizing:border-box;font:16px/1.4 Arial,sans-serif;color:#1b2419;text-align:left}" +
      ".odk-cities .odk-opt{margin:0 0 4px}" +
      ".odk-cities .odk-hint{padding:6px 8px}" +
      "#odk-addr-err{display:block;clear:both;margin:4px 0 10px}";
    document.head.appendChild(s);
  }

  function logos(w) {
    var labels = w.querySelectorAll("label");
    for (var i = 0; i < labels.length; i++) {
      var l = labels[i];
      var input = l.querySelector('input[name="shippingOption"]');
      if (!input) continue;
      var k = kindOf(l.textContent);
      var courier = k && k.kind ? k.kind.split("-")[0] : "";
      var has = l.querySelector(".odk-logo");
      if (NAMES[courier] && !has) {
        var e = document.createElement("em");
        e.className = "odk-logo " + courier;
        e.textContent = courier === "econt" ? "ЕКОНТ" : "SPEEDY";
        var price = l.querySelector(".price");
        if (price) l.insertBefore(e, price);
        else l.appendChild(e);
      } else if (has && !NAMES[courier]) has.remove();
    }
  }

  function selected(w) {
    var input = w.querySelector('input[name="shippingOption"]:checked');
    if (!input) return null;
    var label = input.closest("label");
    if (ab()) {
      // чужбина: един метод „до офис / автомат“ – по точното име от настройките (началото на надписа) или по думите
      var t = fold(label ? label.textContent : "");
      var title = fold(cfg.abroad.title);
      var office = title ? t.indexOf(title) === 0 : OFFICE_WORDS.test(t);
      return office ? { courier: "ba", type: "office", conf: cfg.abroad, label: label } : { kind: "", type: "other", label: label };
    }
    var k = label && kindOf(label.textContent);
    if (!k) return { kind: "", label: label };
    var parts = k.kind.split("-");
    return { courier: parts[0], type: parts[1], conf: k, label: label };
  }

  // keepCity: точка в чужбина без пощенски код – градът (и кодът) остават видими, за да се попълни кодът
  function addrFields(hide, keepCity) {
    var a = field("shippingAddress");
    var c = field("shippingCity");
    if (a) a.classList.toggle("odk-hide", hide);
    if (c) (c.closest(".input-row") || c).classList.toggle("odk-hide", hide && !keepCity);
    if (ab()) {
      var z = field("shippingZipCode");
      if (z) (z.closest(".input-row") || z).classList.toggle("odk-hide", hide && !keepCity);
    }
  }

  // Както го пишеше Middleware: Еконт „име - адрес“, Спиди „ИМЕ адрес“ (името на Спиди вече е „ГРАД - ОФИС“).
  var officeText = function (o, courier) {
    return "До офис " + courier + "[" + o[0] + "]: " + o[2] + (courier === "econt" ? " - " : " ") + o[3] + (o[4] === "a" ? " (автомат)" : "");
  };
  // Чужбина: „Výdajné miesto packeta[1234]: Z-BOX Bratislava - Hlavná 1, Bratislava“ (до 250 знака)
  var pickupText = function (o) {
    var addr = o[3] || "";
    var city = o[1] && fold(addr).indexOf(fold(o[1])) < 0 ? ", " + o[1] : "";
    return ((PICKUP[lang()] || PICKUP.en) + " " + o[5] + "[" + o[0] + "]: " + o[2] + (addr ? " - " + addr : "") + city).slice(0, 250);
  };
  var textOf = function (o, courier) {
    return courier === "ba" ? pickupText(o) : officeText(o, courier);
  };
  var titleCase = function (s) {
    return String(s || "").toLowerCase().replace(/(^|[\s-])(\S)/g, function (m, a, b) {
      return a + b.toUpperCase();
    });
  };

  function load(courier, automats) {
    var key = courier + (automats ? "+a" : "");
    if (offices[key]) return Promise.resolve(offices[key]);
    var url = courier === "ba" ? BASE + "/api/offices/ba/" + encodeURIComponent(SHOP) + "?v=" + encodeURIComponent((cfg.abroad && cfg.abroad.v) || "") : BASE + "/api/offices/" + courier + (automats ? "?apt=1" : "");
    if (!loading[key])
      loading[key] = fetch(url, { credentials: "omit" })
        .then(function (r) {
          if (!r.ok) throw new Error(r.status);
          return r.json();
        })
        .then(function (d) {
          var list = (d && d.offices) || [];
          if (!list.length) throw new Error("empty");
          offices[key] = list.map(function (o) {
            if (courier === "ba") {
              var zip = String(o[6] || "");
              return { o: o, hay: fold(o[1] + " " + o[2] + " " + o[3] + " " + zip + " " + zip.replace(/\s+/g, "")), city: fold(o[1]) };
            }
            return { o: o, hay: norm(o[1] + " " + o[2] + " " + o[3]), city: norm(o[1]) };
          });
          return offices[key];
        })
        .catch(function (e) {
          loading[key] = null;
          throw e;
        });
    return loading[key];
  }

  function search(list, q, city) {
    var N = ab() ? fold : norm;
    var words = N(q).split(" ").filter(Boolean);
    var alt = !ab() && /[a-z]/.test(norm(q)) ? toCyr(norm(q)).split(" ").filter(Boolean) : null;
    var test = function (x, ws) {
      for (var i = 0; i < ws.length; i++) if (x.hay.indexOf(ws[i]) < 0) return false;
      return true;
    };
    var out = [];
    if (!words.length) {
      if (!city) return [];
      var c = N(city);
      for (var i = 0; i < list.length; i++) if (list[i].city === c) out.push(list[i]);
      return out.slice(0, 40);
    }
    for (var j = 0; j < list.length; j++) {
      var x = list[j];
      if (!test(x, words) && !(alt && test(x, alt))) continue;
      var first = alt && !test(x, words) ? alt[0] : words[0];
      var score = x.city === N(q) ? 0 : x.city.indexOf(first) === 0 ? 1 : 2;
      out.push({ x: x, s: score });
    }
    out.sort(function (a, b) {
      return a.s - b.s || (a.x.city < b.x.city ? -1 : a.x.city > b.x.city ? 1 : 0);
    });
    return out.slice(0, 40).map(function (r) {
      return r.x;
    });
  }

  function box(sel) {
    var b = document.getElementById("odk-box");
    if (!b) {
      b = document.createElement("div");
      b.id = "odk-box";
      b.className = "odk-box";
    }
    if (b.previousElementSibling !== sel.label) sel.label.insertAdjacentElement("afterend", b);
    return b;
  }

  function draw(sel, list) {
    var b = box(sel);
    var key = sel.courier + (sel.conf.automats ? "+a" : "");
    var a = field("shippingAddress");
    var pick = store();
    var picked = pick && pick.courier === sel.courier && a && a.value === textOf(pick.o, sel.courier) ? pick.o : null;
    // изборът е пазен в браузъра, но полето е празно (касата се е презаредила) – връщаме го
    if (!picked && pick && pick.courier === sel.courier && a && !a.value) {
      choose(sel, pick.o, true);
      picked = pick.o;
    }
    var name = NAMES[sel.courier];
    var BA = sel.courier === "ba";
    // чужбина: точка без пощенски код – градът и кодът остават видими, за да се попълни кодът
    if (BA) addrFields(true, Boolean(picked && !picked[6]));
    if (b.getAttribute("data-k") === key + "|" + (picked ? picked[0] : "") && b.querySelector(".odk-h")) return;
    b.setAttribute("data-k", key + "|" + (picked ? picked[0] : ""));
    if (picked) {
      b.classList.remove("need");
      b.innerHTML =
        '<p class="odk-h">' + (BA ? esc(L("chosen")) : "Офис на " + esc(name)) + "</p>" +
        '<div class="odk-picked"><span class="odk-pin" aria-hidden="true">📍</span><div><b>' + esc(picked[1] + " – " + picked[2]) + "</b><span>" + esc(picked[3] + (BA && picked[6] ? ", " + picked[6] : "")) + (picked[4] === "a" ? " · " + (BA ? esc(L("box")) : "автомат") : "") + '</span></div><button type="button" class="odk-change">' + (BA ? esc(L("change")) : "Смени") + "</button></div>" +
        (sel.conf.text ? '<p class="odk-text">' + esc(sel.conf.text) + "</p>" : "");
      b.querySelector(".odk-change").onclick = function () {
        store(null);
        setVal(field("shippingAddress"), "");
        b.setAttribute("data-k", "");
        draw(sel, list);
        var q = b.querySelector(".odk-q");
        if (q) q.focus();
      };
      return;
    }
    var city = field("shippingCity");
    var head = BA ? L(sel.conf.automats ? "hBox" : "h") : "Избери офис на " + name + (sel.conf.automats ? " или автомат" : "");
    b.innerHTML =
      (cfg.note ? '<p class="odk-note">' + esc(cfg.note) + "</p>" : "") +
      '<p class="odk-h">' + esc(head) + "</p>" +
      '<input class="odk-q" type="search" autocomplete="off" placeholder="' + esc(BA ? L("ph") : "Напиши град или квартал, напр. Пловдив") + '" aria-label="' + esc(BA ? head : "Търси офис на " + name) + '">' +
      '<div class="odk-list" role="listbox"></div>' +
      '<div class="odk-err">' + esc(BA ? L("err") : "Избери офис от списъка, за да довършиш поръчката.") + "</div>" +
      (sel.conf.text ? '<p class="odk-text">' + esc(sel.conf.text) + "</p>" : "");
    var q = b.querySelector(".odk-q");
    var out = b.querySelector(".odk-list");
    var show = function () {
      var found = search(list, q.value, q.value ? "" : city && city.value);
      if (!found.length) {
        out.innerHTML = '<div class="odk-hint">' + esc(BA ? L(q.value ? "none" : "start") : q.value ? "Няма такъв офис. Опитай само с името на града." : "Започни да пишеш името на града – ще излязат офисите там.") + "</div>";
        return;
      }
      out.innerHTML = found
        .map(function (x, i) {
          return '<button type="button" class="odk-opt" role="option" data-i="' + i + '"><b>' + esc(x.o[1] + " – " + x.o[2]) + "</b><span>" + esc(x.o[3] + (BA && x.o[6] ? ", " + x.o[6] : "")) + (x.o[4] === "a" ? " · " + esc(BA ? L("box") : "автомат") : "") + "</span></button>";
        })
        .join("");
      var btns = out.querySelectorAll(".odk-opt");
      for (var i = 0; i < btns.length; i++)
        btns[i].onclick = (function (o) {
          return function () {
            choose(sel, o);
            b.setAttribute("data-k", "");
            draw(sel, list);
          };
        })(found[i].o);
    };
    q.oninput = show;
    q.onkeydown = function (e) {
      if (e.key === "Enter") {
        e.preventDefault();
        var first = out.querySelector(".odk-opt");
        if (first) first.click();
      }
    };
    show();
  }

  function choose(sel, o, quiet) {
    if (sel.courier === "ba") {
      // чужбина: адресът носи точката, градът и пощенският код са нейните (BigArena иска и тях)
      setVal(field("shippingAddress"), pickupText(o));
      var bc = field("shippingCity");
      if (bc && o[1]) {
        setVal(bc, o[1]);
        bc.dataset.odkOffice = "1";
      }
      var bz = field("shippingZipCode");
      if (bz && o[6]) {
        setVal(bz, o[6]);
        bz.dataset.odkOffice = "1";
      }
      if (!quiet) store({ courier: "ba", o: o });
      return;
    }
    setVal(field("shippingAddress"), officeText(o, sel.courier));
    var c = field("shippingCity");
    if (c && o[1]) {
      setVal(c, titleCase(o[1]));
      c.dataset.odkOffice = "1"; // градът е от офиса – при „до адрес“ го чистим
    }
    var z = field("shippingZipCode");
    if (z) setVal(z, "");
    if (!quiet) store({ courier: sel.courier, o: o });
  }

  // ---------- до адрес: град и пощенски код от списък, после улицата ----------
  function loadPlaces() {
    if (places) return Promise.resolve(places);
    if (!placesLoading)
      placesLoading = fetch(BASE + "/api/offices/places", { credentials: "omit" })
        .then(function (r) {
          if (!r.ok) throw new Error(r.status);
          return r.json();
        })
        .then(function (d) {
          var list = (d && d.places) || [];
          if (!list.length) throw new Error("empty");
          places = list.map(function (p) {
            return { p: p, n: norm(p[0]) };
          });
          return places;
        })
        .catch(function (e) {
          placesLoading = null;
          throw e;
        });
    return placesLoading;
  }

  function findPlaces(q) {
    if (!places) return [];
    var t = norm(q);
    if (!t) return [];
    if (/^\d{4}$/.test(t))
      return places.filter(function (x) {
        return x.p[1] === t;
      });
    var alt = /[a-z]/.test(t) ? toCyr(t) : "";
    var out = [];
    for (var i = 0; i < places.length; i++) {
      var x = places[i];
      var s = x.n === t || x.n === alt ? 0 : x.n.indexOf(t) === 0 || (alt && x.n.indexOf(alt) === 0) ? 1 : x.n.indexOf(t) > 0 || (alt && x.n.indexOf(alt) > 0) ? 2 : -1;
      if (s >= 0) out.push({ x: x, s: s });
    }
    var town = function (x) {
      return /^гр/.test(x.p[3] || "") ? 0 : 1;
    };
    out.sort(function (a, b) {
      return a.s - b.s || a.x.n.length - b.x.n.length || town(a.x) - town(b.x) || (a.x.n < b.x.n ? -1 : 1);
    });
    return out.slice(0, 12).map(function (r) {
      return r.x;
    });
  }

  // известен ли е градът с този пощенски код (тогава куриерът го намира без грешка)
  function placeOk(city, zip) {
    if (!places) return true;
    var n = norm(city);
    for (var i = 0; i < places.length; i++) if (places[i].n === n) return /^\d{4}$/.test(String(zip || "").trim());
    return false;
  }

  function cityList(items, hint) {
    var el = document.getElementById("odk-cities");
    if (!items && !hint) {
      if (el) el.remove();
      return;
    }
    var c = field("shippingCity");
    var row = c && (c.closest(".input-row") || c);
    if (!row) return;
    if (!el) {
      el = document.createElement("div");
      el.id = "odk-cities";
      el.className = "odk-cities";
      el.setAttribute("role", "listbox");
    }
    if (el.previousElementSibling !== row) row.insertAdjacentElement("afterend", el);
    if (!items || !items.length) {
      el.innerHTML = '<div class="odk-hint">' + esc(hint || "Няма такъв град или село. Провери как е написано.") + "</div>";
      return;
    }
    el.innerHTML = items
      .map(function (x, i) {
        return '<button type="button" class="odk-opt" role="option" data-i="' + i + '"><b>' + esc((x.p[3] ? x.p[3] + " " : "") + x.p[0]) + "</b><span>" + esc((x.p[2] ? "обл. " + x.p[2] + " · " : "") + "пощенски код " + x.p[1]) + "</span></button>";
      })
      .join("");
    var btns = el.querySelectorAll(".odk-opt");
    for (var i = 0; i < btns.length; i++)
      btns[i].onmousedown = btns[i].onclick = (function (p) {
        return function (e) {
          e.preventDefault();
          pickPlace(p);
        };
      })(items[i].p);
  }

  function pickPlace(p) {
    setVal(field("shippingCity"), p[0]);
    var z = field("shippingZipCode");
    if (z) setVal(z, p[1]);
    cityList(null);
    addrErr("");
    var a = field("shippingAddress");
    if (a && !a.value) setTimeout(function () { a.focus(); }, 50);
  }

  function addrErr(text) {
    var el = document.getElementById("odk-addr-err");
    if (!text) {
      if (el) el.remove();
      return;
    }
    var a = field("shippingAddress");
    if (!a) return;
    if (!el) {
      el = document.createElement("div");
      el.id = "odk-addr-err";
      el.className = "odk-err";
    }
    el.textContent = text;
    if (el.previousElementSibling !== a) a.insertAdjacentElement("afterend", el);
    if (el.scrollIntoView) el.scrollIntoView({ behavior: "smooth", block: "center" });
  }

  function addressMode() {
    var a = field("shippingAddress");
    var c = field("shippingCity");
    var z = field("shippingZipCode");
    if (!c) return;
    var row = c.closest(".input-row");
    // първо град и пощенски код, после улицата (както ги иска куриерът)
    if (row && a && a.parentNode === row.parentNode && a.compareDocumentPosition(row) & 4) row.parentNode.insertBefore(row, a);
    if (z && z.placeholder !== "Пощенски код") z.placeholder = "Пощенски код";
    if (c.__odk) return;
    c.__odk = true;
    c.setAttribute("autocomplete", "off");
    var show = function () {
      if (!current || current.type !== "address") return;
      loadPlaces().then(
        function () {
          var v = c.value.trim();
          if (!v) return cityList(null);
          var found = findPlaces(v);
          // точно избран град (име + код) – списъкът не трябва
          for (var i = 0; i < found.length; i++) if (found[i].n === norm(v) && z && z.value === found[i].p[1]) return cityList(null);
          cityList(found);
        },
        function () {
          cityList(null);
        },
      );
    };
    c.addEventListener("input", function () {
      delete c.dataset.odkOffice;
      if (z && z.value) setVal(z, ""); // друг град – друг код
      show();
    });
    c.addEventListener("focus", show);
    c.addEventListener("blur", function () {
      setTimeout(function () { cityList(null); }, 250);
    });
    c.addEventListener("keydown", function (e) {
      if (e.key !== "Enter") return;
      var first = document.querySelector("#odk-cities .odk-opt");
      if (first) {
        e.preventDefault();
        first.onclick(e);
      }
    });
    if (z) {
      z.setAttribute("inputmode", "numeric");
      z.setAttribute("autocomplete", "postal-code");
      z.addEventListener("input", function () {
        var v = z.value.replace(/\D/g, "").slice(0, 4);
        if (v !== z.value) setVal(z, v);
        if (v.length !== 4 || !current || current.type !== "address") return;
        loadPlaces().then(function () {
          var found = findPlaces(v);
          if (found.length === 1 && norm(c.value) !== found[0].n) pickPlace(found[0].p);
          else if (found.length > 1 && !placeOk(c.value, v)) cityList(found);
        });
      });
    }
    loadPlaces().catch(function () {});
  }

  function sync() {
    var w = form();
    if (!w || !cfg) return;
    css();
    if (!ab()) logos(w); // в чужбина – без логата на куриерите
    var sel = selected(w);
    var b = document.getElementById("odk-box");
    var a = field("shippingAddress");
    if (!sel || sel.type !== "office") {
      // адрес (или друго): нашият избор на офис не важи – и градът от офиса
      current = sel && sel.type === "address" ? sel : null;
      if (b) b.remove();
      addrFields(false);
      if (a && /^До офис (econt|speedy)\[/i.test(a.value)) setVal(a, "");
      if (ab()) {
        // чужбина, друг метод: махаме нашата точка и града/кода от нея
        if (a && OURS_BA.test(a.value)) setVal(a, "");
        var fs = [field("shippingCity"), field("shippingZipCode")];
        for (var fi = 0; fi < fs.length; fi++)
          if (fs[fi] && fs[fi].dataset.odkOffice) {
            setVal(fs[fi], "");
            delete fs[fi].dataset.odkOffice;
          }
        cityList(null);
        return;
      }
      var cc = field("shippingCity");
      if (current && cc && cc.dataset.odkOffice) {
        setVal(cc, "");
        delete cc.dataset.odkOffice;
      }
      if (current) addressMode();
      else cityList(null);
      return;
    }
    cityList(null);
    addrErr("");
    current = sel;
    var key = sel.courier + (sel.conf.automats ? "+a" : "");
    if (a && /^До офис (econt|speedy)\[/i.test(a.value) && a.value.toLowerCase().indexOf("до офис " + sel.courier + "[") !== 0) setVal(a, "");
    if (offices[key]) {
      addrFields(true);
      draw(sel, offices[key]);
      return;
    }
    var bx = box(sel);
    if (!bx.querySelector(".odk-wait")) bx.innerHTML = '<p class="odk-hint odk-wait">' + esc(sel.courier === "ba" ? L("wait") : "Зареждаме офисите на " + NAMES[sel.courier] + "…") + "</p>";
    load(sel.courier, sel.conf.automats).then(
      function () {
        sync();
      },
      function () {
        // без списък: оставяме обикновеното поле за адрес, за да може пак да се поръча
        var bb = document.getElementById("odk-box");
        if (bb) bb.remove();
        addrFields(false);
      },
    );
  }

  // Без избран офис поръчката не тръгва: спираме бутона и показваме защо.
  function guard(e) {
    var t = e.target;
    var btn = t && t.closest && t.closest(".next-prev-buttons button, .next-prev-buttons a, button[type=submit], .payment-step-wrapper .btn-submit");
    if (e.type === "click" && !btn) return;
    // точно преди поръчката: какво е избрано в касата СЕГА (касата може да е сменила метода сама),
    // иначе офисът от падащото меню може да тръгне с метод „до адрес“
    try {
      sync();
    } catch (err) {}
    if (!current || (current.type !== "office" && current.type !== "address")) return;
    if (current.type === "address") {
      // до адрес: град от списъка, пощенски код и улица – иначе куриерът връща грешка за адреса
      // без зареден списък проверяваме само, че има град и улица
      var c = field("shippingCity"), z = field("shippingZipCode"), a = field("shippingAddress");
      var msg = !c || !c.value.trim() ? "Напиши града или селото – и го избери от списъка, когато се появи."
        : !placeOk(c.value, "0000") ? "Избери града или селото от списъка – напиши първите букви и натисни върху него."
        : z && places && !/^\d{4}$/.test(z.value.trim()) ? "Напиши пощенския код (4 цифри) – или избери града от списъка и кодът ще се попълни сам."
        : a && a.value.trim().length < 4 ? "Напиши улица и номер (или квартал, блок, вход, апартамент)."
        : "";
      if (!msg) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      addrErr(msg);
      return;
    }
    var a = field("shippingAddress");
    if (a && /^До офис (econt|speedy)\[/i.test(a.value)) return;
    if (a && ab() && OURS_BA.test(a.value)) return;
    if (!offices[current.courier + (current.conf.automats ? "+a" : "")]) return; // списъкът не е зареден – полето е видимо
    e.preventDefault();
    e.stopImmediatePropagation();
    var b = document.getElementById("odk-box");
    if (b) {
      b.classList.add("need");
      if (b.scrollIntoView) b.scrollIntoView({ behavior: "smooth", block: "center" });
      var q = b.querySelector(".odk-q");
      if (q) setTimeout(function () { q.focus(); }, 400);
    }
  }

  var timer = null;
  var later = function () {
    clearTimeout(timer);
    timer = setTimeout(sync, 120);
  };

  function start() {
    fetch(BASE + "/api/kasa/" + encodeURIComponent(SHOP) + "?p=" + encodeURIComponent(location.pathname), { credentials: "omit" })
      .then(function (r) {
        return r.ok ? r.json() : null;
      })
      .then(function (c) {
        if (!c || !c.active || (!(c.couriers && c.couriers.length) && !c.abroad)) return;
        cfg = c;
        sync();
        document.addEventListener("change", function (e) {
          if (e.target && e.target.name === "shippingOption") sync();
        });
        document.addEventListener("click", guard, true);
        document.addEventListener("submit", guard, true);
        try {
          new MutationObserver(function (m) {
            for (var i = 0; i < m.length; i++) {
              var n = m[i].target;
              if (n && n.closest && n.closest("#odk-box")) continue;
              later();
              return;
            }
          }).observe(document.querySelector(".payment-step-wrapper") || document.body, { childList: true, subtree: true });
        } catch (e) {}
        setInterval(sync, 2000); // касата на ConvertBuilder понякога се рисува наново
      })
      .catch(function () {});
  }

  // Чакаме формата за поръчка (идва по-късно от останалата страница).
  var tries = 0;
  (function wait() {
    if (form()) return start();
    if (++tries < 120) setTimeout(wait, 500);
  })();
})();
