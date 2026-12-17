// Isolated WASM worker. MP4 bytes and JPEGs only in memory. No remote URLs.
const { parentPort, workerData } = require("node:worker_threads");
const { readFileSync } = require("node:fs");
const path = require("node:path");
globalThis.self = { location: { href: "file:///ffmpeg-core.js" } };
const dir = path.join(__dirname, "../../node_modules/@ffmpeg/core/dist/umd");
async function sample(size) {
  const ff = await require(path.join(dir, "ffmpeg-core.js"))({
    wasmBinary: readFileSync(path.join(dir, "ffmpeg-core.wasm")),
  });
  const count=workerData.count===3?3:5;
  ff.setTimeout(Math.min(workerData.timeout,12000));
  ff.FS.writeFile("clip.mp4", workerData.bytes);
  // One sample per second. Landing clips use five, ad openings use three.
  const exit = ff.exec("-v", "error", "-protocol_whitelist", "file", "-f", "mov", "-i", "clip.mp4",
    "-an", "-sn", "-vf", "fps=1,scale=" + size + ":" + size + ":force_original_aspect_ratio=decrease",
    "-frames:v", String(count), "-q:v", "3", "frame%d.jpg");
  if (exit) throw new Error("decode");
  return [1,2,3,4,5].slice(0,count).map(i => ff.FS.readFile("frame" + i + ".jpg"));
}
// FFmpeg WASM can trap scaling particular input sizes. Retry only a WASM
// trap with a fresh instance, still under the caller's single worker timer.
sample(432).catch(error => {
  if (error instanceof WebAssembly.RuntimeError) return sample(448);
  throw error;
}).then(frames => parentPort.postMessage(frames), () => parentPort.postMessage(null));
