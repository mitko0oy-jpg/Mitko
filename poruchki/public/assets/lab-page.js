// Лаборатория – продажбената страница на теста (/p/<адрес>): формата за предварителна поръчка, броят на
// посещенията и Meta Pixel – само след „Приемам“ в карето за бисквитките (без съгласие нищо не отива към Meta).
(() => {
  const cfg = JSON.parse(document.getElementById("cfg")?.textContent || "{}");
  const ui = cfg.ui || {};
  const $ = (id) => document.getElementById(id);
  const ss = (k, v) => {
    try {
      if (v === undefined) return sessionStorage.getItem(k);
      sessionStorage.setItem(k, v);
    } catch {
      return null;
    }
  };
  const ls = (k, v) => {
    try {
      if (v === undefined) return localStorage.getItem(k);
      localStorage.setItem(k, v);
    } catch {
      return null;
    }
  };
  const post = (data) => fetch("/api/labp", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(data) });

  // Where the visitor came from (the ad's utm and click id) – kept for the tab, sent with the order.
  const UTM = ["utm_source", "utm_medium", "utm_campaign", "utm_term", "utm_content", "utm_id", "fbclid"];
  const q = new URLSearchParams(location.search);
  if (UTM.some((k) => q.get(k))) ss("lp_utm", JSON.stringify(Object.fromEntries(UTM.filter((k) => q.get(k)).map((k) => [k, q.get(k).slice(0, 200)]))));
  const utm = () => {
    try {
      return JSON.parse(ss("lp_utm") || "{}");
    } catch {
      return {};
    }
  };

  // One visit per tab (counted only while the test runs).
  if (!cfg.closed && !ss(`lp_v_${cfg.slug}`)) {
    ss(`lp_v_${cfg.slug}`, "1");
    const body = JSON.stringify({ t: "v", s: cfg.slug });
    if (!(navigator.sendBeacon && navigator.sendBeacon("/api/labp", new Blob([body], { type: "text/plain" })))) post({ t: "v", s: cfg.slug }).catch(() => {});
  }

  // ---------- Meta Pixel, with consent ----------
  let pixel = false;
  function loadPixel() {
    if (pixel || !cfg.px) return;
    pixel = true;
    /* eslint-disable */
    !(function (f, b, e, v, n, t, s) {
      if (f.fbq) return;
      n = f.fbq = function () {
        n.callMethod ? n.callMethod.apply(n, arguments) : n.queue.push(arguments);
      };
      if (!f._fbq) f._fbq = n;
      n.push = n;
      n.loaded = !0;
      n.version = "2.0";
      n.queue = [];
      t = b.createElement(e);
      t.async = !0;
      t.src = v;
      s = b.getElementsByTagName(e)[0];
      s.parentNode.insertBefore(t, s);
    })(window, document, "script", "https://connect.facebook.net/en_US/fbevents.js");
    /* eslint-enable */
    window.fbq("init", cfg.px);
    window.fbq("track", "PageView");
    window.fbq("track", "ViewContent", { value: cfg.value, currency: cfg.cur });
  }
  const consent = () => ls("lp_consent") === "y";
  const bar = $("cookie");
  if (consent()) loadPixel();
  else if (ls("lp_consent") !== "n" && bar && cfg.px) bar.hidden = false;
  bar?.addEventListener("click", (e) => {
    const b = e.target.closest("[data-c]");
    if (!b) return;
    ls("lp_consent", b.dataset.c);
    bar.hidden = true;
    if (b.dataset.c === "y") loadPixel();
  });

  // ---------- the sticky button: hidden while the order form is on the screen ----------
  const sticky = $("sticky");
  const order = $("order");
  if (sticky && order && "IntersectionObserver" in window) new IntersectionObserver(([e]) => sticky.classList.toggle("off", e.isIntersecting), { threshold: 0.05 }).observe(order);

  // ---------- the form ----------
  const f = $("f");
  if (!f) return;
  const err = $("ferr");
  let started = false;
  f.addEventListener("focusin", () => {
    if (started) return;
    started = true;
    if (pixel) window.fbq("track", "InitiateCheckout", { value: cfg.value, currency: cfg.cur });
  });
  const cookie = (n) => (document.cookie.match(new RegExp(`(?:^|; )${n}=([^;]*)`)) || [])[1] || "";
  const MSG = { name: ui.err_name, phone: ui.err_phone, email: ui.err_email, city: ui.err_city };
  f.addEventListener("submit", async (e) => {
    e.preventDefault();
    err.textContent = "";
    const v = (n) => (f.elements[n]?.value || "").trim();
    const phone = v("phone");
    let bad = "";
    if (v("name").length < 2) bad = "name";
    else if (phone.replace(/\D+/g, "").length < 7) bad = "phone";
    else if (cfg.digital && !/^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i.test(v("email"))) bad = "email";
    else if (!cfg.digital && v("city").length < 2) bad = "city";
    if (bad) {
      err.textContent = MSG[bad] || "";
      f.elements[bad]?.focus();
      return;
    }
    const btn = f.querySelector("button[type=submit]");
    const label = btn.textContent;
    btn.disabled = true;
    btn.textContent = ui.sending || "…";
    const qty = Number(v("qty")) || 1;
    const agreed = consent();
    try {
      const r = await post({
        t: "o",
        s: cfg.slug,
        name: v("name"),
        phone,
        city: v("city"),
        email: v("email"),
        qty,
        offers: Boolean(f.elements.offers?.checked),
        consent: agreed,
        utm: utm(),
        fbc: agreed ? cookie("_fbc") : "",
        fbp: agreed ? cookie("_fbp") : "",
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok || !d.ok) {
        err.textContent = MSG[d.error] || ui.err_send || "";
        return;
      }
      if (pixel) window.fbq("track", "Purchase", { value: Math.round(cfg.value * qty * 100) / 100, currency: cfg.cur }, { eventID: d.id });
      f.hidden = true;
      $("thanks").hidden = false;
      sticky?.remove();
      $("thanks").scrollIntoView({ behavior: "smooth", block: "center" });
    } catch {
      err.textContent = ui.err_send || "";
    } finally {
      btn.disabled = false;
      btn.textContent = label;
    }
  });
})();
