// Points the live edubel.bg pages at the current blocks: writes landing/edubel-bg/version.txt, which
// landing/edubel-bg/load.js reads (through raw.githubusercontent.com, cached for 5 minutes) to pick the
// commit it loads the blocks from via jsDelivr. That commit is the small one on the branch edubel-cdn
// (scripts/cdn-publish.mjs), not HEAD: jsDelivr refuses, now and then, files of a commit of the whole
// repository, which is over its 50 MB limit. Run it after the rebuilt blocks are committed, then commit
// and push version.txt – the live site follows within about 5 minutes.
import { execSync } from "node:child_process";
import fs from "node:fs";
import { publish } from "./cdn-publish.mjs";

const git = (cmd) => execSync(`git ${cmd}`, { encoding: "utf8" }).trim();
const dirty = git("status --porcelain -- landing/edubel-bg");
if (dirty) {
  console.error(`Commit the blocks first:\n${dirty}`);
  process.exit(1);
}
const sha = publish();
fs.writeFileSync("landing/edubel-bg/version.txt", `${sha}\n`);
console.log(`landing/edubel-bg/version.txt → ${sha} (edubel-cdn)`);
