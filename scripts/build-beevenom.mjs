// Builds the BeeVenom (SK, SI, HU) blocks in landing/bv/ from beevenom/src/.
// Each product has one template (beevenom/src/<product>/template.html) and one texts file
// (texts.json: {"t001": {"sk": "…", "sl": "…", "hu": "…"}}); {{lang}} is the language code.
// The result is one block per product and language, landing/bv/<product>-<lang>.html, which
// landing/bv/load.js puts into the page in ConvertBuilder (data-bv="<product>-<lang>").
// The same block also goes into beevenom/site/<product>-<lang>.js, a script that puts it into the page by
// itself (one request, from Netlify): <script src="https://beevenom-strani.netlify.app/gel-pl.js"></script>.
// Usage: node scripts/build-beevenom.mjs
import { readdir, readFile, writeFile, mkdir } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SRC = path.join(root, "beevenom/src");
const OUT = path.join(root, "landing/bv");
const SITE = path.join(root, "beevenom/site");

// The page in ConvertBuilder is a whole HTML document. In the block only what belongs in the page
// stays: the font links, the styles, the markup and the scripts. Title, description and the
// sharing picture are the page's own (SEO settings in ConvertBuilder).
function toBlock(doc) {
  return doc
    .replace(/<!DOCTYPE[^>]*>/i, "")
    .replace(/<\/?(html|head|body)\b[^>]*>/gi, "")
    .replace(/<title>[\s\S]*?<\/title>\n?/i, "")
    .replace(/<meta\b[^>]*>\n?/gi, "")
    .replace(/^\s*\n/, "");
}

export function render(template, texts, lang) {
  const missing = new Set();
  const out = template.replaceAll("{{lang}}", lang).replace(/\{\{(t\d{3,})\}\}/g, (m, k) => {
    const v = texts[k]?.[lang];
    if (v == null) missing.add(k);
    return v ?? "";
  });
  const left = out.match(/\{\{[^}]*\}\}/g);
  if (missing.size || left) throw new Error(`${lang}: missing ${[...missing, ...(left || [])].join(", ")}`);
  return out;
}

// The block as a script: the markup goes right before the <script> line in the page, then each script of
// the block is swapped, in order, for a fresh copy so that it runs (scripts put in through innerHTML never
// run) – the same as mount() in landing/bv/load.js, without the extra requests for the version and the block.
function toScript(block, name) {
  return `/* BeeVenom · ${name}. Направен от scripts/build-beevenom.mjs – не се пипа на ръка. */
(function () {
  "use strict";
  var me = document.currentScript;
  if (!me || !me.parentNode || me.hasAttribute("data-bv-on")) return;
  me.setAttribute("data-bv-on", "");
  var box = document.createElement("div");
  box.innerHTML = ${JSON.stringify(block)};
  var scripts = Array.prototype.slice.call(box.querySelectorAll("script"));
  while (box.firstChild) me.parentNode.insertBefore(box.firstChild, me);
  scripts.forEach(function (old) {
    var s = document.createElement("script");
    for (var i = 0; i < old.attributes.length; i++) s.setAttribute(old.attributes[i].name, old.attributes[i].value);
    s.text = old.text;
    old.parentNode.replaceChild(s, old);
  });
})();
`;
}

async function main() {
  await mkdir(OUT, { recursive: true });
  await mkdir(SITE, { recursive: true });
  for (const product of (await readdir(SRC)).sort()) {
    const dir = path.join(SRC, product);
    if (!existsSync(path.join(dir, "template.html"))) continue;
    const template = await readFile(path.join(dir, "template.html"), "utf8");
    const texts = JSON.parse(await readFile(path.join(dir, "texts.json"), "utf8"));
    const langs = Object.keys(Object.values(texts)[0] || {});
    for (const lang of langs) {
      const html = toBlock(render(template, texts, lang));
      const head = `<!-- BeeVenom · ${product} · ${lang}. Направен от scripts/build-beevenom.mjs – промените се правят в beevenom/src/${product}/ и после се генерира наново. -->\n`;
      const file = path.join(OUT, `${product}-${lang}.html`);
      await writeFile(file, head + html);
      await writeFile(path.join(SITE, `${product}-${lang}.js`), toScript(html, `${product} · ${lang}`));
      console.log(`landing/bv/${product}-${lang}.html  ${(Buffer.byteLength(html) / 1024).toFixed(0)} KB`);
    }
  }
}

main().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
