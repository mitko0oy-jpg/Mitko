/* BeeVenom (SK, SI, HU, CZ) · зарежда една страница в ConvertBuilder.
   В елемента „Код“ на страницата стои само един ред (името на блока е в data-bv):
     <script src="https://cdn.jsdelivr.net/gh/mitko0oy-jpg/Mitko@<commit>/landing/bv/load.js" data-bv="krem-sk"></script>
   Блокът (landing/bv/<име>.html) се взима от jsDelivr за commit-а, записан в version.txt на клона
   в GitHub – така нова версия излиза без промяна в ConvertBuilder. Ако version.txt не се зареди,
   се ползва commit-а от адреса на този файл. Същото като landing/zdravets/load.js. */
(function () {
  "use strict";
  var me = document.currentScript;
  if (!me || !me.hasAttribute("data-bv")) return;
  var REPO = "mitko0oy-jpg/Mitko";
  var POINTER = "https://raw.githubusercontent.com/" + REPO + "/claude/funny-cannon-3oqu22/landing/bv/version.txt";
  var SHA = /^[0-9a-f]{40}$/;
  var own = /@([0-9a-f]{40})\//.exec(me.src || "");
  var fallback = own ? own[1] : null;

  // the block goes right before the script
  var host = document.createElement("div");
  var page = me.getAttribute("data-bv") || "";
  host.setAttribute("data-bv-host", page);
  host.style.minHeight = "100vh";
  me.parentNode.insertBefore(host, me);
  if (!/^[a-z0-9-]+$/.test(page)) return;

  function version() {
    var ctl = typeof AbortController === "function" ? new AbortController() : null;
    var timer = setTimeout(function () { if (ctl) ctl.abort(); }, 2500);
    return fetch(POINTER, ctl ? { signal: ctl.signal } : {})
      .then(function (r) { return r.ok ? r.text() : ""; })
      .then(function (t) { t = t.trim(); return SHA.test(t) ? t : fallback; }, function () { return fallback; })
      .then(function (v) { clearTimeout(timer); return v; });
  }

  function block(v) {
    if (!v) return Promise.reject(new Error("no version"));
    return fetch("https://cdn.jsdelivr.net/gh/" + REPO + "@" + v + "/landing/bv/" + page + ".html")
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

  var MSG = {
    sk: ["Stránka sa nenačítala celá.", "Skúste to znova"],
    sl: ["Stran se ni v celoti naložila.", "Poskusite znova"],
    hu: ["Az oldal nem töltődött be teljesen.", "Próbálja újra"],
    cs: ["Stránka se nenačetla celá.", "Zkuste to znovu"]
  };

  function fail() {
    var m = MSG[page.slice(-2)] || MSG.sk;
    host.style.minHeight = "";
    host.innerHTML = '<p style="max-width:34em;margin:60px auto;padding:0 20px;font:20px/1.5 system-ui,sans-serif;text-align:center;color:#15291b">' +
      m[0] + ' <a href="" style="color:#2f8a16;font-weight:700">' + m[1] + '</a>.</p>';
  }

  version()
    .then(function (v) { return block(v).catch(function (e) { if (v !== fallback) return block(fallback); throw e; }); })
    .then(mount)
    .catch(fail);
})();
