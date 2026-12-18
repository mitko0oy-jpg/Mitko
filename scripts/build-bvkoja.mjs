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
  swap("if (!root) return;", `if (!root) return;\n  var I18N = ${JSON.stringify(js)};\n  var dayWord = function (d) { for (var i = 0; i < I18N.days.length; i++) if (!I18N.days[i][0] || d <= I18N.days[i][0]) return I18N.days[i][1]; return ''; };`);
  swap("var END = Date.UTC(2026, 11, 31, 21, 59, 59);", "var END = Date.UTC.apply(null, I18N.end);");
  swap("(d > 0 ? d + (d === 1 ? ' ден ' : ' дни ') : '')", "(d > 0 ? d + ' ' + dayWord(d) + ' ' : '')");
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
