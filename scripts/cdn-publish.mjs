// jsDelivr serves a file of this repository only while the whole repository at that commit is under
// 50 MB ("Package size exceeded the configured limit of 50 MB", status 403, now and then). This repository
// is bigger (the Здравец videos and pages, 30+ MB), so on 8.12.2026 the live edubel.bg pages fell back to
// an old version for about one visit in three. The fix: the edubel.bg blocks and the media they use go
// to jsDelivr from a small commit of their own – only the paths below – on the branch edubel-cdn.
// This script makes that commit from the current HEAD (or reuses the last one, if nothing changed),
// pushes it and prints its sha. build-store.mjs takes the media from it; live-blocks.mjs points
// version.txt at it.
// Usage: node scripts/cdn-publish.mjs
import { execSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const CDN_BRANCH = "edubel-cdn";
// what jsDelivr must serve: the blocks, the media and fonts they load, the logo
export const CDN_PATHS = ["landing/edubel-bg", "public/karti-nvo/media", "public/fonts", "public/assets/logo.png"];
const LIMIT = 45 * 1024 * 1024; // jsDelivr's limit is 50 MB; keep some room

const git = (cmd, env) => execSync(`git ${cmd}`, { cwd: root, env: { ...process.env, ...env }, maxBuffer: 64 * 1024 * 1024 }).toString().trim();

// the last commit on edubel-cdn (fetched), or "" if the branch does not exist yet
export function cdnTip() {
  try {
    git(`fetch -q --depth=1 origin ${CDN_BRANCH}`);
    return git("rev-parse FETCH_HEAD");
  } catch {
    return "";
  }
}

export function publish() {
  const dir = mkdtempSync(path.join(os.tmpdir(), "eb-cdn-"));
  const env = { GIT_INDEX_FILE: path.join(dir, "index") };
  try {
    git("read-tree --empty", env);
    const list = git(`ls-tree -r --full-tree HEAD -- ${CDN_PATHS.join(" ")}`);
    execSync("git update-index --index-info", { cwd: root, env: { ...process.env, ...env }, input: `${list}\n` });
    const tree = git("write-tree", env);
    const parent = cdnTip();
    if (parent && git(`rev-parse ${parent}^{tree}`) === tree) return parent;
    const head = git("rev-parse --short HEAD");
    const commit = git(`commit-tree ${tree}${parent ? ` -p ${parent}` : ""} -m "edubel.bg за jsDelivr: блоковете и медията от ${head}"`);
    const size = Number(execSync(`git archive ${commit} | wc -c`, { cwd: root, shell: "/bin/bash" }).toString().trim());
    if (size > LIMIT) throw new Error(`The commit for jsDelivr is ${(size / 1048576).toFixed(1)} MB – over the 45 MB we allow.`);
    git(`-c push.negotiate=true push -q origin ${commit}:refs/heads/${CDN_BRANCH}`);
    return commit;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const sha = publish();
  console.log(`${CDN_BRANCH} → ${sha}`);
}
