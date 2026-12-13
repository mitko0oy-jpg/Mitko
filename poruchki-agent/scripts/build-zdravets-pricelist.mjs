#!/usr/bin/env node
// The incoming line's catalogue = the zdravets.eu site's own data (zdravets/src/assets/data.js),
// so Стела says the same products, prices and offers as the site.
//
//   node scripts/build-zdravets-pricelist.mjs <path/to/data.js>
//   node scripts/build-zdravets-pricelist.mjs --git origin/claude/cheren-petak-bf5
//
// Writes agent/pricelist-zdravets.json. Re-run whenever prices or offers on the site change
// (e.g. after Black Friday), then deploy.
import { readFile, writeFile } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import vm from "node:vm";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const OUT = join(root, "agent/pricelist-zdravets.json");

/** Evaluate data.js (plain `const NAME = …` declarations) and return its upper-case constants. */
export function readSiteData(src) {
  const ctx = { window: {}, document: { currentScript: null }, location: { pathname: "/", search: "" }, console, Date, URLSearchParams, encodeURIComponent };
  vm.createContext(ctx);
  const names = [...src.matchAll(/^(?:const|let|var)\s+([A-Z_][A-Z0-9_]*)\s*=/gm)].map((m) => m[1]);
  vm.runInContext(`${src}\n;globalThis.__out = {${names.map((n) => `${n}: typeof ${n} !== 'undefined' ? ${n} : null`).join(",")}};`, ctx, { timeout: 2000 });
  return JSON.parse(JSON.stringify(ctx.__out, (k, v) => (typeof v === "function" ? undefined : v)));
}

import {buildPriceList} from "../lib/site-price.mjs";
export {buildPriceList};
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const gi = args.indexOf("--git");
  let src;
  let source;
  if (gi >= 0) {
    const ref = args[gi + 1];
    src = execFileSync("git", ["show", `${ref}:zdravets/src/assets/data.js`], { cwd: join(root, ".."), encoding: "utf8" });
    const sha = execFileSync("git", ["rev-parse", "--short", ref], { cwd: join(root, ".."), encoding: "utf8" }).trim();
    source = `${ref} @ ${sha}`;
  } else if (args[0]) {
    src = await readFile(args[0], "utf8");
    source = args[1] || "проверен каталог";
  } else {
    console.error("usage: node scripts/build-zdravets-pricelist.mjs <data.js> | --git <ref>");
    process.exit(1);
  }
  const pl = buildPriceList(readSiteData(src), source);
  await writeFile(OUT, `${JSON.stringify(pl, null, 2)}\n`);
  console.log(`wrote ${OUT}: ${pl.products.length} products, ${pl.sets.length} sets, Black Friday ${pl.rules.bf ? `until ${pl.rules.bf.end}` : "off"}`);
}

