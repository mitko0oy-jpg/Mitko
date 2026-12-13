// Лаборатория: продажбената страница на теста като HTML (functions/labp.mts я дава на /p/<адрес>).
// Само текст от базата, екраниран – никакъв HTML от Claude. Без външни шрифтове и библиотеки; Meta Pixel се зарежда
// от /assets/lab-page.js само след „Приемам“ в карето за бисквитките.
import { UI_BG, dateText, money } from "./lab-test.mts";

const esc = (s: unknown) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
/** Text with line breaks (the sample, the privacy notice): paragraphs and <br>, everything escaped. */
const para = (s: unknown) =>
  String(s ?? "")
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p) => `<p>${esc(p).replace(/\n/g, "<br>")}</p>`)
    .join("");

export type PageIn = {
  test: any; // the lab_tests row (content, media, opts, meta, status, country, lang, slug)
  kind: string;
  seller: { name: string; eik: string; address: string; email: string; phone: string };
  publisher: string;
  origin: string; // https://домейн – for the share picture
};

export function renderLabPage(a: PageIn) {
  const t = a.test;
  const c = t.content || {};
  const p = c.page || {};
  // Keep the old rendering for existing tests, including their checkout terms.
  const structured = c.structure === 1;
  const step = (n:number) => structured ? ` data-step="${n}"` : "";
  const section = (n:number,b:any) => structured ?
    `<section class="band"${step(n)}><div class="wrap" style="max-width:760px"><h2>${esc(b.title)}</h2>${para(b.text)}</div></section>` : "";
  const ui: Record<string, string> = { ...UI_BG, ...(c.ui || {}) };
  const lang = t.lang || "bg";
  const o = t.opts || {};
  const digital = a.kind === "digital";
  const closed = t.status === "done";
  const price = money(Number(o.price || 0), o.currency || "EUR", lang);
  const date = dateText(o.date, lang);
  const release = ui.release.includes("{date}") ? ui.release.replace("{date}", date) : `${ui.release} ${date}`;
  const pay = digital ? ui.pay_digital : ui.pay_cod;
  const hero = t.media?.hero?.key ? `/m/${t.media.hero.key}` : "";
  const extra = t.media?.extra?.state === "ok" && t.media.extra.key ? `/m/${t.media.extra.key}` : "";
  const cta = p.cta || ui.order_title;
  const s = a.seller;
  const sellerLine = [s.name, s.eik ? `ЕИК/ID ${s.eik}` : "", s.address, s.email, s.phone].filter(Boolean).map(esc).join(" · ");
  const cfg = {
    slug: t.slug,
    px: t.meta?.pixel_id || "",
    cur: o.currency || "EUR",
    value: Number(o.price || 0),
    digital,
    closed,
    ui: {
      sending: ui.sending,
      err_name: ui.err_name,
      err_phone: ui.err_phone,
      err_email: ui.err_email,
      err_city: ui.err_city,
      err_send: ui.err_send,
    },
  };
  const qty = digital
    ? ""
    : `<label class="f qty">${esc(ui.qty)}<select name="qty">${[1, 2, 3, 4, 5].map((n) => `<option>${n}</option>`).join("")}</select></label>`;
  const form = closed
    ? `<p class="closed">${esc(ui.closed)}</p>`
    : `<form id="f" novalidate>
        <label class="f">${esc(ui.name)}<input name="name" autocomplete="name" required maxlength="80"></label>
        <label class="f">${esc(ui.phone)}<input name="phone" type="tel" inputmode="tel" autocomplete="tel" required maxlength="30"></label>
        ${digital ? `<label class="f">${esc(ui.email)}<input name="email" type="email" inputmode="email" autocomplete="email" required maxlength="120"></label>` : `<div class="row2"><label class="f">${esc(ui.city)}<input name="city" autocomplete="address-level2" required maxlength="80"></label>${qty}</div>`}
        <label class="chk"><input type="checkbox" name="offers"> <span>${esc(ui.offers)}</span></label>
        <button type="submit" class="btn big">${esc(cta)}</button>
        <p class="fine">${esc(ui.agree)}</p>
        <p class="err" id="ferr" role="alert"></p>
      </form>
      <div class="thanks" id="thanks" hidden><div class="tick" aria-hidden="true">✓</div><h3>${esc(ui.thanks_title)}</h3><p>${esc(digital ? ui.thanks_digital : ui.thanks_text)}</p><p class="muted">${esc(release)}</p></div>`;
  return `<!doctype html>
<html lang="${esc(lang)}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${esc(p.title || "")}</title>
<meta name="description" content="${esc(p.description || p.subtitle || "")}">
<meta name="robots" content="noindex, nofollow">
<meta property="og:type" content="website">
<meta property="og:title" content="${esc(p.title || "")}">
<meta property="og:description" content="${esc(p.description || p.subtitle || "")}">
${hero ? `<meta property="og:image" content="${esc(a.origin + hero)}">` : ""}
<meta name="theme-color" content="#faf7f2">
<style>
:root{--bg:#faf7f2;--ink:#1f1d1a;--mut:#6b645b;--line:#e8e0d3;--card:#fff;--acc:#b4532a;--acc2:#8f3f1e;--soft:#f3ece1;--ok:#2f7d4f}
*{box-sizing:border-box}
html{scroll-behavior:smooth}
body{margin:0;background:var(--bg);color:var(--ink);font:17px/1.55 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,"Helvetica Neue",Arial,sans-serif;-webkit-text-size-adjust:100%}
h1,h2,h3{font-family:ui-serif,Georgia,"Times New Roman",serif;line-height:1.15;margin:0 0 .5em;letter-spacing:-.01em}
h1{font-size:clamp(30px,6.5vw,48px)}
h2{font-size:clamp(24px,4.8vw,34px)}
h3{font-size:20px}
p{margin:0 0 .8em}
img{max-width:100%;height:auto;display:block}
.wrap{max-width:1040px;margin:0 auto;padding:0 20px}
.top{display:flex;justify-content:space-between;align-items:center;gap:12px;padding:14px 20px;max-width:1040px;margin:0 auto}
.brand{font-family:ui-serif,Georgia,serif;font-weight:700;font-size:18px}
.badge{font-size:13px;font-weight:600;color:var(--acc2);background:#fbe9dd;border:1px solid #f1cdb6;border-radius:999px;padding:4px 10px;white-space:nowrap}
.hero{display:grid;gap:18px;grid-template-areas:"t" "i" "p";padding:4px 20px 36px;max-width:1040px;margin:0 auto}
.hero-t{grid-area:t}.hero-img{grid-area:i;position:relative;width:100%;max-width:330px;margin:0 auto}.hero-p{grid-area:p}
@media(min-width:860px){.hero{grid-template-columns:1fr 1.05fr;grid-template-areas:"i t" "i p";column-gap:48px;row-gap:0;align-content:start;padding-top:24px}.hero-img{max-width:none;align-self:start}.hero-t{align-self:end}}
@media(max-width:520px){.brand{font-size:16px}.top{padding:12px 16px}}
.hero-img img{border-radius:18px;box-shadow:0 18px 40px rgba(60,40,20,.18);width:100%}
.kicker{display:inline-block;font-size:13px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:var(--acc)}
.sub{font-size:19px;color:#3d3832}
.pricebox{background:var(--card);border:1px solid var(--line);border-radius:16px;padding:18px 18px 20px;margin-top:4px}
.price{display:flex;align-items:baseline;gap:10px;margin-bottom:10px}
.price .lbl{color:var(--mut);font-size:15px}
.price b{font-size:32px;font-family:ui-serif,Georgia,serif}
.terms{list-style:none;padding:0;margin:0 0 16px;display:grid;gap:6px;font-size:15.5px}
.terms li{display:flex;gap:8px}
.btn{display:inline-flex;justify-content:center;align-items:center;gap:8px;width:100%;border:0;border-radius:12px;background:var(--acc);color:#fff;font-family:inherit;font-size:18px;font-weight:700;line-height:1.2;padding:16px 20px;text-decoration:none;cursor:pointer;box-shadow:0 6px 16px rgba(180,83,42,.28);transition:background .15s}
.btn:hover{background:var(--acc2)}
.btn[disabled]{opacity:.7;cursor:wait}
section.band{padding:44px 0;border-top:1px solid var(--line)}
section.band.soft{background:var(--soft)}
.grid{display:grid;gap:14px}
@media(min-width:700px){.grid{grid-template-columns:repeat(2,1fr)}}
@media(min-width:980px){.grid.g3{grid-template-columns:repeat(3,1fr)}}
.card{background:var(--card);border:1px solid var(--line);border-radius:14px;padding:18px}
.card h3{font-size:19px;margin-bottom:.35em}
.card p{margin:0;color:#3d3832;font-size:16px}
.checks{list-style:none;padding:0;margin:0;display:grid;gap:10px}
.checks li{display:flex;gap:10px;align-items:flex-start}
.checks li:before{content:"✓";flex:none;width:24px;height:24px;border-radius:50%;background:#e3f1e8;color:var(--ok);font-weight:700;display:grid;place-items:center;font-size:14px;margin-top:2px}
.two{display:grid;gap:28px;align-items:center}
@media(min-width:860px){.two{grid-template-columns:1fr 1fr;gap:48px}}
.two img{border-radius:16px}
ol.inside{margin:0;padding-left:1.3em;display:grid;gap:8px}
.paper{background:#fffdf8;border:1px solid var(--line);border-radius:14px;padding:22px 22px 10px;box-shadow:0 1px 0 rgba(0,0,0,.03);font-family:ui-serif,Georgia,serif;font-size:17.5px}
.order{max-width:620px;margin:0 auto}
.offer{background:var(--card);border:1px solid var(--line);border-radius:16px;padding:18px;margin-bottom:18px}
.offer ul{margin:0 0 12px;padding-left:1.2em}
form{display:grid;gap:14px;background:var(--card);border:1px solid var(--line);border-radius:16px;padding:20px}
.f{display:grid;gap:6px;font-weight:600;font-size:15px}
.f input,.f select{font:inherit;font-weight:400;font-size:17px;padding:13px 14px;border:1.5px solid #d9cfbf;border-radius:10px;background:#fff;color:var(--ink);width:100%}
.f input:focus,.f select:focus{outline:2px solid var(--acc);outline-offset:1px;border-color:var(--acc)}
.row2{display:grid;grid-template-columns:1fr 96px;gap:12px}
.chk{display:flex;gap:10px;align-items:flex-start;font-size:14.5px;color:#3d3832}
.chk input{width:20px;height:20px;margin:1px 0 0;flex:none;accent-color:var(--acc)}
.fine{font-size:13px;color:var(--mut);margin:0}
.err{color:#b42318;font-weight:600;margin:0;min-height:1em}
.closed{background:var(--card);border:1px solid var(--line);border-radius:14px;padding:18px;text-align:center;font-weight:600}
.thanks{background:var(--card);border:1px solid #bfe0cb;border-radius:16px;padding:26px;text-align:center}
.thanks .tick{width:54px;height:54px;border-radius:50%;background:var(--ok);color:#fff;font-size:30px;display:grid;place-items:center;margin:0 auto 12px}
.muted{color:var(--mut)}
details.q{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:0 16px;margin-bottom:10px}
details.q summary{cursor:pointer;font-weight:700;padding:15px 0;list-style:none;display:flex;justify-content:space-between;gap:12px}
details.q summary:after{content:"+";font-size:22px;line-height:1;color:var(--acc)}
details.q[open] summary:after{content:"−"}
details.q div{padding-bottom:6px;color:#3d3832}
footer{border-top:1px solid var(--line);padding:28px 20px 110px;max-width:1040px;margin:0 auto;font-size:14px;color:var(--mut)}
footer details summary{cursor:pointer;font-weight:600;color:var(--ink)}
footer .priv{font-size:14px;margin-top:10px}
.sticky{position:fixed;width:auto;left:12px;right:12px;bottom:calc(12px + env(safe-area-inset-bottom));z-index:20;transition:transform .2s,opacity .2s}
.sticky.off{transform:translateY(140%);opacity:0;pointer-events:none}
@media(min-width:860px){.sticky{display:none}}
.cookie{position:fixed;left:12px;right:12px;bottom:12px;z-index:30;background:#1f1d1a;color:#fff;border-radius:14px;padding:14px 16px;display:flex;flex-wrap:wrap;gap:10px;align-items:center;justify-content:space-between;box-shadow:0 10px 30px rgba(0,0,0,.25);max-width:620px;margin:0 auto;font-size:14.5px}
.cookie p{margin:0;flex:1 1 260px}
.cookie button{font-family:inherit;font-size:15px;font-weight:600;line-height:1;border-radius:10px;padding:11px 16px;cursor:pointer;border:1px solid #fff3;background:transparent;color:#fff}
.cookie button[data-c=y]{background:#fff;color:#1f1d1a;border-color:#fff}
</style>
</head>
<body>
<header class="top"><span class="brand">${esc(a.publisher || s.name)}</span><span class="badge">${esc(ui.preorder)}</span></header>
<main>
<section class="hero"${step(1)}>
  <div class="hero-t">
    <span class="kicker">${esc(ui.preorder)}</span>
    <h1>${esc(p.title)}</h1>
    <p class="sub">${esc(p.subtitle)}</p>
  </div>
  ${hero ? `<div class="hero-img"><img src="${esc(hero)}" alt="${esc(p.hero_alt || p.title)}" width="1024" height="1280" fetchpriority="high"></div>` : ""}
  <div class="hero-p">
    <div class="pricebox">
      <div class="price"><span class="lbl">${esc(ui.price)}</span><b>${esc(price)}</b></div>
      <ul class="terms"><li>📅 <span>${esc(release)}</span></li><li>💳 <span>${esc(pay)}</span></li><li>🛡️ <span>${esc(ui.not_released)}</span></li></ul>
      <a class="btn big" href="#order">${esc(cta)}</a>
    </div>
  </div>
</section>
${
  (p.benefits || []).length
    ? `<section class="band"${step(2)}><div class="wrap"><div class="grid g3">${p.benefits.map((b: any) => `<div class="card"><h3>${esc(b.title)}</h3><p>${esc(b.text)}</p></div>`).join("")}</div></div></section>`
    : ""
}
${section(3,p.trust)}
${
  (p.audience || []).length
    ? `<section class="band soft"${step(4)}><div class="wrap two">${extra ? `<img src="${esc(extra)}" alt="${esc(p.extra_alt || "")}" width="1024" height="1280" loading="lazy">` : ""}<div><h2>${esc(p.audience_title)}</h2><ul class="checks">${p.audience.map((x: string) => `<li>${esc(x)}</li>`).join("")}</ul></div></div></section>`
    : ""
}
${section(5,p.obstacle)}
${(p.inside || []).length ? `<section class="band"${step(6)}><div class="wrap" style="max-width:760px"><h2>${esc(p.inside_title)}</h2><ol class="inside">${p.inside.map((x: string) => `<li>${esc(x)}</li>`).join("")}</ol></div></section>` : ""}
${section(7,p.outcome)}
${p.sample ? `<section class="band soft"><div class="wrap" style="max-width:760px"><h2>${esc(p.sample_title)}</h2><div class="paper">${para(p.sample)}</div></div></section>` : ""}
${section(8,p.delay)}
<section class="band" id="order"${step(9)}><div class="wrap order">
  <h2>${esc(ui.order_title)}</h2>
  <div class="offer">
    ${p.offer_title ? `<h3>${esc(p.offer_title)}</h3>` : ""}
    ${(p.offer || []).length ? `<ul>${p.offer.map((x: string) => `<li>${esc(x)}</li>`).join("")}</ul>` : ""}
    ${structured ? `<p>${esc(p.value)}</p><p>${esc(p.how)}</p><p>${esc(p.now)}</p>` : ""}
    <div class="price"><span class="lbl">${esc(ui.price)}</span><b>${esc(price)}</b></div>
    <ul class="terms" style="margin:0"><li>📅 <span>${esc(release)}</span></li><li>💳 <span>${esc(pay)}</span></li><li>🛡️ <span>${esc(ui.not_released)}</span></li></ul>
  </div>
  ${form}
</div></section>
${
  (p.faq || []).length
    ? `<section class="band soft"${step(10)}><div class="wrap" style="max-width:760px"><h2>${esc(ui.faq_title)}</h2>${p.faq.map((f: any) => `<details class="q"><summary>${esc(f.q)}</summary><div>${para(f.a)}</div></details>`).join("")}</div></section>`
    : ""
}
</main>
<footer>
  <p>${esc(ui.ai_note)}</p>
  <p>${esc(ui.seller)}: ${sellerLine}</p>
  ${c.privacy ? `<details><summary>${esc(ui.privacy)}</summary><div class="priv">${para(c.privacy)}</div></details>` : ""}
</footer>
${closed ? "" : `<a class="btn sticky" id="sticky" href="#order">${esc(cta)} · ${esc(price)}</a>`}
<div class="cookie" id="cookie" hidden><p>${esc(ui.cookie_text)}</p><div style="display:flex;gap:8px"><button type="button" data-c="n">${esc(ui.cookie_no)}</button><button type="button" data-c="y">${esc(ui.cookie_yes)}</button></div></div>
<script type="application/json" id="cfg">${JSON.stringify(cfg).replace(/</g, "\\u003c")}</script>
<script src="/assets/lab-page.js" defer></script>
</body>
</html>`;
}
