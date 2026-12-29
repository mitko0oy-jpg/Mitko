// Кремът за кожа BeeVenom в чужбина (SK, SI, HU, HR, CZ): прави самостоятелните блокове landing/bvkoja/koja-<език>.html
// от bvkoja/template.html (подредбата – излиза от българската страница „Кошер“ с bvkoja/tools/make_template.py),
// bvkoja/texts/<език>.json (текстовете) и bvkoja/config.json (цени, доставка, адреси на поръчката, снимки).
// Стиловете и скриптът са тези на българската страница (zdravets/src/assets/koja.css и koja.js) – без менюто,
// количката и телефона на zdravets.eu. Нищо тук не пипа страниците на гела и на крема за стави.
// Употреба: node scripts/build-bvkoja.mjs
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SRC = path.join(root, "bvkoja");
const OUT = path.join(root, "landing/bvkoja");
const SCOPE = "#bvk";
const FONTS = "https://fonts.googleapis.com/css2?family=Fira+Sans:wght@400;600;700;800&family=Fira+Sans+Condensed:wght@700;800&family=Fira+Sans+Extra+Condensed:wght@700;800&display=swap";

/* ---------- стилове: всеки селектор е вътре в блока (както в build-zdravets.mjs) ---------- */
function splitTop(list) {
  const parts = [];
  let depth = 0, cur = "";
  for (const ch of list) {
    if (ch === "(" || ch === "[") depth++;
    if (ch === ")" || ch === "]") depth--;
    if (ch === "," && depth === 0) (parts.push(cur), (cur = ""));
    else cur += ch;
  }
  return [...parts, cur].map((s) => s.trim()).filter(Boolean);
}
const scopeSelector = (sel) => (sel === "*" ? `${SCOPE},${SCOPE} *` : `${SCOPE} ${sel}`);
function matching(css, open) {
  let depth = 0;
  for (let i = open; i < css.length; i++) {
    if (css[i] === "{") depth++;
    else if (css[i] === "}" && --depth === 0) return i;
  }
  throw new Error("Unbalanced CSS");
}
function scopeBlock(css) {
  let out = "", i = 0;
  while (i < css.length) {
    const open = css.indexOf("{", i);
    if (open < 0) break;
    const prelude = css.slice(i, open).trim();
    const close = matching(css, open);
    const inner = css.slice(open + 1, close);
    if (/^@(media|supports|container)/.test(prelude)) out += `${prelude}{${scopeBlock(inner)}}`;
    else if (prelude.startsWith("@")) out += `${prelude}{${inner}}`;
    else out += `${splitTop(prelude).map(scopeSelector).join(",")}{${inner}}`;
    i = close + 1;
  }
  return out;
}
const noComments = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "");
async function styles() {
  // основата (от style.css на сайта) → стиловете на българската страница → разликите за чужбина
  const css = noComments(await readFile(path.join(SRC, "base.css"), "utf8")) + "\n" +
    noComments(await readFile(path.join(root, "zdravets/src/assets/koja.css"), "utf8")) + "\n" +
    noComments(await readFile(path.join(SRC, "extra.css"), "utf8"));
  const reset =
    `.page-layout:has(#bvk){overflow:clip;display:flow-root}.grid-row:has(#bvk){padding-left:0!important;padding-right:0!important}` +
    `:is(.grid-content,.grid-column,.widget-row,.widget,.code-widget-content):has(#bvk){display:block!important;float:none!important;clear:both;width:100%!important;max-width:none!important;margin-left:0!important;margin-right:0!important;padding-left:0!important;padding-right:0!important}` +
    `html{scroll-behavior:smooth}` +
    `${SCOPE}{position:relative;isolation:isolate;width:100%;--fs:19px;font-size:var(--fs);line-height:1.6;text-align:left;-webkit-font-smoothing:antialiased;font-feature-settings:"locl" 0}` +
    `${SCOPE} b,${SCOPE} strong{font-weight:800}${SCOPE} ul{list-style:none;padding:0;margin:0}${SCOPE} button{font-family:inherit}${SCOPE} a{text-decoration-thickness:1px}`;
  return (reset + scopeBlock(css)).replace(/\s*\n\s*/g, "").replace(/\s{2,}/g, " ");
}

/* ---------- скриптът на българската страница с думите на езика ---------- */
async function script(js) {
  let src = await readFile(path.join(root, "zdravets/src/assets/koja.js"), "utf8");
  const swap = (from, to) => {
    if (src.split(from).length !== 2) throw new Error(`koja.js е променен – не намирам точно веднъж: ${from}`);
    src = src.replace(from, to);
  };
  swap("if (!root) return;", `if (!root) return;\n  var I18N = ${JSON.stringify(js)};`);
  swap("on ? 'Пусни движението' : 'Спри движението'", "on ? I18N.play : I18N.still");
  // коментарите на български не отиват в чуждите страници (в koja.js няма „//“ в текст)
  return noComments(src).replace(/^\s*\/\/.*$/gm, "").replace(/\n{2,}/g, "\n");
}

const CYR = /[\u0400-\u04FF]/;
const attr = (s) => s.replace(/&(?!nbsp;|amp;|quot;)/g, "&amp;").replace(/"/g, "&quot;");

await mkdir(OUT, { recursive: true });
const cfg = JSON.parse(await readFile(path.join(SRC, "config.json"), "utf8"));
const template = await readFile(path.join(SRC, "template.html"), "utf8");
const css = await styles();
const list = [];
for (const [lang, page] of Object.entries(cfg.pages)) {
  const texts = JSON.parse(await readFile(path.join(SRC, "texts", `${lang}.json`), "utf8"));
  const vals = { ...cfg.common, ...page.values };
  const val = (k) => { if (!(k in vals)) throw new Error(`${lang}: няма настройка „${k}“`); return vals[k]; };
  const text = (k) => { if (!(k in texts)) throw new Error(`${lang}: няма текст „${k}“`); return texts[k].replace(/\{([a-z0-9_]+)\}/g, (m, c) => val(c)); };
  const used = new Set();
  let body = template
    .replace(/\{\{cfg:([a-z0-9_]+)\}\}/g, (m, k) => attr(val(k)))
    .replace(/="\{\{([a-z0-9_]+)\}\}"/g, (m, k) => (used.add(k), `="${attr(text(k))}"`))
    .replace(/\{\{([a-z0-9_]+)\}\}/g, (m, k) => (used.add(k), text(k)));
  const unused = Object.keys(texts).filter((k) => !used.has(k));
  if (unused.length) throw new Error(`${lang}: текстове без място в шаблона: ${unused.join(", ")}`);
  const js = await script(page.js);
  if (/\{\{|\{[a-z0-9_]+\}/.test(body)) throw new Error(`${lang}: останал е непопълнен ключ`);
  for (const [name, part] of [["страницата", body], ["скрипта", js]]) {
    const m = CYR.exec(part);
    if (m) throw new Error(`${lang}: кирилица в ${name}: …${part.slice(Math.max(0, m.index - 40), m.index + 40)}…`);
  }
  const out = `<!-- BeeVenom · крем за кожа · ${lang} · ${page.site}${page.page} · целият код е един блок в ConvertBuilder.
     Направен от scripts/build-bvkoja.mjs – промените се правят в bvkoja/ и после се генерира наново. -->
<style>${css}</style>
<link rel="stylesheet" href="${FONTS}">
<div id="bvk" lang="${lang}" data-page="koja"${page.promise_scale ? ` style="--kj-ps:${page.promise_scale}"` : ""}>
${body.trim()}
</div>
<script>${js}</script>
`;
  await writeFile(path.join(OUT, `koja-${lang}.html`), out);
  list.push({ lang, site: page.site, page: page.page, title: page.title, desc: page.desc || "", block: `koja-${lang}` });
  console.log(`landing/bvkoja/koja-${lang}.html  ${(Buffer.byteLength(out) / 1024).toFixed(0)} KB`);
}
await writeFile(path.join(OUT, "pages.json"), JSON.stringify(list, null, 2) + "\n");

/* ---------- страницата „благодаря“ на крема: един блок без скрипт, копира се в елемента „Код“ на стъпката ---------- */
const thanks = JSON.parse(await readFile(path.join(SRC, "texts/blagodaria.json"), "utf8"));
const TY_CSS = `
#bvkt{--ink:#24150A;font-family:'Fira Sans',system-ui,-apple-system,'Segoe UI',Roboto,Arial,sans-serif;color:var(--ink);background:#FFF4DC;margin:0 calc(50% - 50vw);padding:28px 16px 40px;font-size:17px;line-height:1.5;text-align:left}
#bvkt *{box-sizing:border-box}
#bvkt .c{max-width:760px;margin:0 auto;background:#fff;border-radius:26px;padding:34px 30px;box-shadow:0 24px 50px -28px rgba(60,30,0,.45)}
#bvkt .ok{width:72px;height:72px;margin:0 auto 14px;border-radius:50%;background:#1F7A3E;color:#fff;display:grid;place-items:center;font-size:36px;font-weight:800}
#bvkt h1{margin:0;text-align:center;font-size:34px;line-height:1.15;font-weight:800;color:var(--ink)}
#bvkt h1 em{font-style:normal;color:#B25203}
#bvkt .s{margin:10px 0 22px;text-align:center;color:#5B4632}
#bvkt ol,#bvkt ul{list-style:none;margin:0;padding:0}
#bvkt .t{display:grid;grid-template-columns:repeat(4,1fr);gap:10px}
#bvkt .t li{background:#FFF8EA;border:1px solid #F0DDB5;border-radius:16px;padding:14px 8px;text-align:center}
#bvkt .t li:first-child{background:#EAF6EE;border-color:#BFE3CB}
#bvkt .t i{display:block;font-style:normal;font-size:24px;line-height:1.2}
#bvkt .t b{display:block;font-size:15px;line-height:1.25;margin-top:6px}
#bvkt .t span{display:block;font-size:13px;line-height:1.3;color:#6B5540}
#bvkt .u{margin-top:22px;display:grid;grid-template-columns:200px 1fr;gap:22px;align-items:center;background:#FFF8EA;border:1px solid #F0DDB5;border-radius:20px;padding:20px}
#bvkt .u img{width:100%;height:auto;border-radius:14px;display:block}
#bvkt h2{margin:0 0 12px;font-size:21px;line-height:1.25;font-weight:800;color:var(--ink)}
#bvkt .u ol{display:grid;gap:10px;counter-reset:n}
#bvkt .u ol li{counter-increment:n;position:relative;padding-left:36px}
#bvkt .u ol li::before{content:counter(n);position:absolute;left:0;top:1px;width:25px;height:25px;border-radius:50%;background:var(--ink);color:#fff;font-size:14px;font-weight:800;display:grid;place-items:center}
#bvkt .n{margin:18px 0 0;font-size:14.5px;color:#5B4632}
#bvkt .m{margin:22px 0 0;text-align:center}
#bvkt a{color:#B25203;font-weight:700}
#bvkt .f{margin:18px 0 0;text-align:center;font-size:13.5px;color:#6B5540}
@media(max-width:640px){#bvkt .c{padding:26px 16px;border-radius:22px}#bvkt h1{font-size:28px}#bvkt .t{grid-template-columns:1fr 1fr}#bvkt .u{grid-template-columns:1fr;padding:16px}#bvkt .u img{max-width:220px;margin:0 auto}}
.page-layout:has(#bvkt){overflow:clip}`.trim().replace(/\n/g, "");
for (const [lang, t] of Object.entries(thanks)) {
  if (!cfg.pages[lang]) throw new Error(`blagodaria.json: непознат език ${lang}`);
  const icons = ["✅", "📦", "🚚", "💶"];
  const out = `<link rel="stylesheet" href="${FONTS}">
<style>${TY_CSS}</style>
<div id="bvkt" lang="${lang}"><div class="c">
<div class="ok" aria-hidden="true">✓</div>
<h1>${t.h1}</h1>
<p class="s">${t.sub}</p>
<ul class="t">${t.tl.map(([b, s], i) => `<li><i aria-hidden="true">${icons[i]}</i><b>${b}</b><span>${s}</span></li>`).join("")}</ul>
<div class="u"><img src="${cfg.common.img_p1.replace("-1.webp", "-1-s.webp")}" alt="BeeVenom" width="240" height="240">
<div><h2>${t.h2}</h2><ol>${t.li.map((x) => `<li>${x}</li>`).join("")}</ol></div></div>
<p class="n">${t.note}</p>
<p class="m">${t.mail} <a href="mailto:${cfg.common.email}">${cfg.common.email}</a></p>
</div><p class="f">${t.foot}</p></div>
`;
  if (CYR.test(out)) throw new Error(`${lang}: кирилица в „благодаря“`);
  await writeFile(path.join(OUT, `blagodaria-${lang}.html`), out);
}
console.log("landing/bvkoja/blagodaria-<език>.html  5 страници");
