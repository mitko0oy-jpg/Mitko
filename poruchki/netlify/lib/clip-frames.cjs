// Isolated WASM worker. MP4 bytes and JPEGs only in memory. No remote URLs.
const { parentPort, workerData } = require("node:worker_threads");
const { readFileSync } = require("node:fs");
const path = require("node:path");
globalThis.self = { location: { href: "file:///ffmpeg-core.js" } };
const dir = path.join(__dirname, "../../node_modules/@ffmpeg/core/dist/umd");
async function sample() {
  const ff = await require(path.join(dir, "ffmpeg-core.js"))({
    wasmBinary: readFileSync(path.join(dir, "ffmpeg-core.wasm")),
  });
  ff.setTimeout(12000);
  ff.FS.writeFile("clip.mp4", workerData);
  // OrderDesk's generated clips run for five seconds and have no audio.
  const exit = ff.exec("-v", "error", "-protocol_whitelist", "file", "-f", "mov", "-i", "clip.mp4",
    "-an", "-sn", "-vf", "fps=1,scale=432:432:force_original_aspect_ratio=decrease",
    "-frames:v", "5", "-q:v", "3", "frame%d.jpg");
  if (exit) throw new Error("decode");
  return [1,2,3,4,5].map(i => ff.FS.readFile("frame" + i + ".jpg"));
}
sample().then(frames => parentPort.postMessage(frames), () => parentPort.postMessage(null));
