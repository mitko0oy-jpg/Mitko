// Builds the BeeVenom (SK, SI, HU) blocks in landing/bv/ from beevenom/src/.
// Each product has one template (beevenom/src/<product>/template.html) and one texts file
// (texts.json: {"t001": {"sk": "…", "sl": "…", "hu": "…"}}); {{lang}} is the language code.
// The result is one block per product and language, landing/bv/<product>-<lang>.html, which
// landing/bv/load.js puts into the page in ConvertBuilder (data-bv="<product>-<lang>").
// Usage: node scripts/build-beevenom.mjs
import { readdir, readFile, writeFile, mkdir } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SRC = path.join(root, "beevenom/src");
const OUT = path.join(root, "landing/bv");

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

async function main() {
  await mkdir(OUT, { recursive: true });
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
      console.log(`landing/bv/${product}-${lang}.html  ${(Buffer.byteLength(html) / 1024).toFixed(0)} KB`);
    }
  }
}

main().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
