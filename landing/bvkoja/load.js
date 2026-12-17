/* BeeVenom · крем за кожа в чужбина · зарежда един блок в ConvertBuilder.
   В елемента „Код / HTML“ на страницата стои само един ред (името на блока е в data-bvk):
     <script src="https://cdn.jsdelivr.net/gh/mitko0oy-jpg/Mitko@<commit>/landing/bvkoja/load.js" data-bvk="koja-sk"></script>
   Блокът (landing/bvkoja/<име>.html) се взима от jsDelivr за commit-а, записан в landing/bvkoja/version.txt на клона
   claude/koja-chuzhbina – така нова версия излиза без промяна в ConvertBuilder. Ако version.txt не дойде навреме,
   важи последната версия, която този браузър е зареждал, а после commit-ът от адреса на този файл.
   Този файл и version.txt са само за страниците на крема за кожа: гелът и кремът за стави имат свои (landing/bv/). */
(function () {
  "use strict";
  var me = document.currentScript;
  if (!me || !me.hasAttribute("data-bvk")) return;
  var REPO = "mitko0oy-jpg/Mitko";
  var POINTER = "https://raw.githubusercontent.com/" + REPO + "/claude/koja-chuzhbina/landing/bvkoja/version.txt";
  var SHA = /^[0-9a-f]{40}$/;
  var own = /@([0-9a-f]{40})\//.exec(me.src || "");
  var fallback = own ? own[1] : null;

  // the block goes right before the script
  var host = document.createElement("div");
  var page = me.getAttribute("data-bvk") || "";
  host.setAttribute("data-bvk-host", page);
  me.parentNode.insertBefore(host, me);
  if (!/^[a-z0-9-]+$/.test(page)) return;
  host.style.minHeight = "100vh";

  var MIRROR = "https://cdn.jsdelivr.net/gh/" + REPO + "@claude/koja-chuzhbina/landing/bvkoja/version.txt";
  var KEY = "bvk-version";
  function remembered() { try { var v = localStorage.getItem(KEY); return SHA.test(v || "") ? v : null; } catch (e) { return null; } }
  function remember(v) { try { localStorage.setItem(KEY, v); } catch (e) {} }
  // един version.txt; връща commit или null (никога не се проваля)
  function pointer(url, ms) {
    var ctl = typeof AbortController === "function" ? new AbortController() : null;
    var timer = setTimeout(function () { if (ctl) ctl.abort(); }, ms);
    return fetch(url, ctl ? { signal: ctl.signal } : {})
      .then(function (r) { return r.ok ? r.text() : ""; })
      .then(function (t) { t = (t || "").trim(); return SHA.test(t) ? t : null; }, function () { return null; })
      .then(function (v) { clearTimeout(timer); return v; });
  }
  function version() {
    var mirror = pointer(MIRROR, 4500);
    return pointer(POINTER, 3000).then(function (v) {
      if (v) { remember(v); return v; }
      return mirror.then(function (m) { return m || remembered() || fallback; });
    });
  }

  function block(v) {
    if (!v) return Promise.reject(new Error("no version"));
    return fetch("https://cdn.jsdelivr.net/gh/" + REPO + "@" + v + "/landing/bvkoja/" + page + ".html")
      .then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.text(); });
  }

  function mount(html) {
    var box = document.createElement("div");
    box.innerHTML = html;
    // scripts parsed through innerHTML never run: each one is swapped, in order and in its own place,
    // for a fresh copy, which runs as soon as it is in the page (the markup is all there by then)
    var scripts = Array.prototype.slice.call(box.querySelectorAll("script"));
    var parent = host.parentNode;
    while (box.firstChild) parent.insertBefore(box.firstChild, host);
    parent.removeChild(host);
    scripts.forEach(function (old) {
      var s = document.createElement("script");
      for (var i = 0; i < old.attributes.length; i++) s.setAttribute(old.attributes[i].name, old.attributes[i].value);
      s.text = old.text;
      old.parentNode.replaceChild(s, old);
    });
  }

  var RETRY = { sk: ["Stránka sa nenačítala celá.", "Skúste to znova"], cs: ["Stránka se nenačetla celá.", "Zkuste to znovu"], sl: ["Stran se ni naložila do konca.", "Poskusite znova"], hr: ["Stranica se nije učitala do kraja.", "Pokušajte ponovno"], hu: ["Az oldal nem töltődött be teljesen.", "Próbálja újra"] };
  function fail() {
    var t = RETRY[page.slice(-2)] || RETRY.sk;
    host.style.minHeight = "";
    host.innerHTML = '<p style="max-width:34em;margin:60px auto;padding:0 20px;font:20px/1.5 system-ui,sans-serif;text-align:center;color:#24150A">' +
      t[0] + ' <a href="" style="color:#B25203;font-weight:700">' + t[1] + '</a>.</p>';
  }

  version()
    .then(function (v) { return block(v).catch(function (e) { if (v !== fallback) return block(fallback); throw e; }); })
    .then(mount)
    .catch(fail);
})();
