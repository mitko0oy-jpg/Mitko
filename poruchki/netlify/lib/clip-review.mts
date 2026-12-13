import { Worker } from "node:worker_threads";
import { resolve } from "node:path";
import { existsSync } from "node:fs";

export async function videoFrames(buf: Buffer): Promise<Buffer[]> {
  if (buf.length > 30_000_000 || buf.toString("ascii", 4, 8) !== "ftyp") return [];
  const file = ["netlify/lib/clip-frames.cjs", "poruchki/netlify/lib/clip-frames.cjs"].map(f => resolve(f)).find(f => existsSync(f));
  if (!file) return [];
  return new Promise(resolve => {
    const w = new Worker(file, { workerData: new Uint8Array(buf), resourceLimits: { maxOldGenerationSizeMb: 128 } });
    const timer = setTimeout(() => finish([]), 16000);
    function finish(frames: Buffer[]) {
      clearTimeout(timer);
      resolve(frames);
      void w.terminate();
    }
    w.once("message", data => finish(Array.isArray(data) && data.length === 5 ? data.map(f => Buffer.from(f)) : []));
    w.once("error", () => finish([]));
    w.once("exit", () => { clearTimeout(timer); resolve([]); });
  });
}
