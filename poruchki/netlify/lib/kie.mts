// kie.ai – банерите на Автопилота и снимките/клиповете за лендингите (Рекламен мениджър). Един API ключ за много модели за картинки
// (Nano Banana Pro, GPT Image 2, Seedream…). Документация: docs.kie.ai.
//  - POST /api/v1/jobs/createTask {model, input} → data.taskId
//  - GET  /api/v1/jobs/recordInfo?taskId= → data.state (waiting / queuing / generating / success / fail),
//    data.resultJson (текст с JSON: {"resultUrls": [...]}), failMsg, creditsConsumed
//  - GET  /api/v1/chat/credit → data = оставащите кредити
// Грешките идват и с HTTP 200 – решава полето `code` в отговора. Готовите файлове стоят там 14 дни – затова
// банерът веднага се качва в Meta. Ключът е криптиран в settings `kie@<фирма>` (или KIE_API_KEY за фирма 1);
// KIE_API_URL е за тестовете.
import { getSetting, setSetting } from "./db.mts";
import { env, HttpError } from "./http.mts";
import { seal, unseal } from "./secret.mts";
import { cKey, companyId, ENV_COMPANY } from "./tenant.mts";

const BASE = () => (env("KIE_API_URL") || "https://api.kie.ai").replace(/\/$/, "");

export class KieError extends Error {
  code: number;
  constructor(message: string, code = 0) {
    super(message);
    this.code = code;
  }
}

/** The models offered on the page. `refs` = how many reference pictures (the product) it takes; 0 = none. */
export const KIE_MODELS = [
  { id: "gpt-image-2-6/flare", label: "GPT Image 2.6 Flare (OpenAI) – най-точен текст, със снимката на продукта", refs: 8 },
  { id: "nano-banana-pro", label: "Nano Banana Pro (Google) – със снимката на продукта", refs: 8 },
  { id: "google/nano-banana", label: "Nano Banana (Google) – по-евтин, със снимката на продукта", refs: 10 },
  { id: "gpt-image-2-text-to-image", label: "GPT Image 2 (OpenAI) – без снимка на продукта", refs: 0 },
  { id: "seedream/4.5-text-to-image", label: "Seedream 4.5 – без снимка на продукта", refs: 0 },
] as const;
export const DEFAULT_MODEL = "gpt-image-2-6/flare";
export const FORMATS = ["4:5", "1:1", "9:16"] as const;
export const modelOf = (id: string) => KIE_MODELS.find((m) => m.id === id) || KIE_MODELS[0];

/** The task body for a model: what it calls the prompt, the reference pictures, the size and the file type. */
export function taskBody(model: string, prompt: string, refs: string[], format: string, resolution: string) {
  const m = modelOf(model);
  const aspect = (FORMATS as readonly string[]).includes(format) ? format : "4:5";
  const urls = refs.filter((u) => /^https:\/\//.test(u)).slice(0, m.refs);
  // GPT Image 2.6 Flare (from 04.12.2026, Митко's choice): two models on kie.ai – with the reference pictures
  // (`input_urls`, not `image_urls` – those are ignored) and without. 4:5 is there at every size; quality „high“ for
  // the words on the banner (billed by tokens).
  if (m.id === "gpt-image-2-6/flare")
    return {
      model: urls.length ? "gpt-image-2-6/flare-image-to-image" : "gpt-image-2-6/flare-text-to-image",
      input: { prompt, ...(urls.length ? { input_urls: urls } : {}), aspect_ratio: aspect, resolution: resolution === "1K" ? "1K" : "2K", quality: "high", output_format: "jpeg" },
    };
  if (m.id === "nano-banana-pro")
    return { model: m.id, input: { prompt, ...(urls.length ? { image_input: urls } : {}), aspect_ratio: aspect, resolution: resolution === "1K" ? "1K" : "2K", output_format: "jpg" } };
  if (m.id === "google/nano-banana")
    return urls.length
      ? { model: "google/nano-banana-edit", input: { prompt, image_urls: urls, aspect_ratio: aspect, output_format: "jpeg" } }
      : { model: m.id, input: { prompt, aspect_ratio: aspect, output_format: "jpeg" } };
  if (m.id === "gpt-image-2-text-to-image")
    // GPT Image 2 at 2K does not take 4:5 – 1K does.
    return { model: m.id, input: { prompt, aspect_ratio: aspect, resolution: aspect === "4:5" || resolution === "1K" ? "1K" : "2K" } };
  // Seedream 4.5 has no 4:5 – the closest is 3:4.
  return { model: m.id, input: { prompt, aspect_ratio: aspect === "4:5" ? "3:4" : aspect, quality: "basic" } };
}

// ---------- the key ----------

type Conf = { sealed: string; added_at: string; last4: string; last_ok?: string; last_error?: string; credits?: number | null };

export const kieConf = () => getSetting<Conf>(cKey("kie"));

export async function kieKey(): Promise<string | null> {
  const c = await kieConf();
  if (c?.sealed) {
    try {
      return unseal<string>(c.sealed);
    } catch {
      return null;
    }
  }
  return companyId() === ENV_COMPANY ? env("KIE_API_KEY") || null : null;
}

export async function saveKieKey(key: string, credits: number | null) {
  await setSetting(cKey("kie"), { sealed: seal(key), added_at: new Date().toISOString(), last4: key.slice(-4), last_ok: new Date().toISOString(), credits } satisfies Conf);
}
export const forgetKieKey = () => setSetting(cKey("kie"), null);

export async function noteKie(patch: { error?: string | null; credits?: number | null }) {
  const c = await kieConf();
  if (!c) return;
  if (patch.error) c.last_error = patch.error.slice(0, 300);
  else if (patch.error === null) {
    delete c.last_error;
    c.last_ok = new Date().toISOString();
  }
  if (patch.credits !== undefined) c.credits = patch.credits;
  await setSetting(cKey("kie"), c);
}

// ---------- calls ----------

const MESSAGES: Record<number, string> = {
  401: "kie.ai не прие ключа – провери го в kie.ai → API Key.",
  402: "Кредитите в kie.ai свършиха – зареди от kie.ai → Billing.",
  429: "kie.ai: твърде много заявки наведнъж – ще опитам пак.",
  455: "kie.ai е в поддръжка – ще опитам пак по-късно.",
};

async function call<T = any>(key: string, method: "GET" | "POST", path: string, body?: unknown, timeoutMs = 20_000): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${BASE()}${path}`, {
      method,
      headers: { Authorization: `Bearer ${key}`, ...(body ? { "content-type": "application/json" } : {}) },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (e: any) {
    throw new KieError(`kie.ai не отговаря (${e?.name === "TimeoutError" ? "изтече времето" : e?.message || "мрежа"}).`);
  }
  const data: any = await res.json().catch(() => null);
  const code = Number(data?.code ?? res.status);
  if (!res.ok || code !== 200) throw new KieError(MESSAGES[code] || `kie.ai: ${data?.msg || `грешка ${code}`}`, code);
  return data.data as T;
}

/** The credits left (a number). Also the check of a new key. */
export async function kieCredits(key: string): Promise<number> {
  const d = await call<any>(key, "GET", "/api/v1/chat/credit");
  return Number(d) || 0;
}

/** Ask for one picture. Returns the task id (the picture comes in 20 s – 2 min). */
export async function startImage(key: string, a: { model: string; prompt: string; refs: string[]; format: string; resolution: string }) {
  const d = await call<any>(key, "POST", "/api/v1/jobs/createTask", taskBody(a.model, a.prompt, a.refs, a.format, a.resolution));
  const id = String(d?.taskId || "");
  if (!id) throw new KieError("kie.ai не върна номер на задачата.");
  return id;
}

/** Video for the landing pages: Kling 2.6 image-to-video (docs.kie.ai/market/kling/image-to-video) – one picture
 * (the product) moves for 5 s, without sound (63 credits ≈ 0,32 $). */
export const VIDEO_MODEL = "kling-2.6/image-to-video";
export async function startVideo(key: string, a: { prompt: string; image: string; seconds?: 5 | 10 }) {
  if (!/^https:\/\//.test(a.image)) throw new KieError("Клипът има нужда от снимка (https адрес).");
  const d = await call<any>(key, "POST", "/api/v1/jobs/createTask", {
    model: VIDEO_MODEL,
    input: { prompt: a.prompt.slice(0, 2400), image_urls: [a.image], sound: false, duration: String(a.seconds === 10 ? 10 : 5) },
  });
  const id = String(d?.taskId || "");
  if (!id) throw new KieError("kie.ai не върна номер на задачата.");
  return id;
}

export type TaskState = { state: "waiting" | "success" | "fail"; urls: string[]; error: string; credits: number | null };

/** Where a picture is: still waiting, done (its addresses) or failed (why). */
export async function imageTask(key: string, taskId: string): Promise<TaskState> {
  const d = await call<any>(key, "GET", `/api/v1/jobs/recordInfo?taskId=${encodeURIComponent(taskId)}`);
  const state = String(d?.state || "");
  const credits = d?.creditsConsumed != null ? Number(d.creditsConsumed) : null;
  if (state === "success") {
    let res: any = d.response || null;
    if (!res && d.resultJson) {
      try {
        res = typeof d.resultJson === "string" ? JSON.parse(d.resultJson) : d.resultJson;
      } catch {
        res = null;
      }
    }
    const urls = (res?.resultUrls || res?.result_urls || []).map(String).filter((u: string) => /^https?:\/\//.test(u));
    if (!urls.length) return { state: "fail", urls: [], error: "kie.ai завърши без картинка.", credits };
    return { state: "success", urls, error: "", credits };
  }
  if (state === "fail") return { state: "fail", urls: [], error: String(d?.failMsg || "kie.ai не можа да направи картинката."), credits };
  return { state: "waiting", urls: [], error: "", credits };
}

/** The finished picture as bytes (to check it and to send it to Meta). */
export async function download(url: string, maxBytes = 20_000_000) {
  let res: Response;
  try {
    res = await fetch(url, { signal: AbortSignal.timeout(40_000) });
  } catch (e: any) {
    throw new KieError(`Картинката не се изтегли (${e?.message || "мрежа"}).`);
  }
  if (!res.ok) throw new KieError(`Картинката не се изтегли (HTTP ${res.status}).`);
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length < 200) throw new KieError("Картинката е празна.");
  if (buf.length > maxBytes) throw new KieError("Картинката е твърде голяма.");
  return { buf, mime: mimeOf(buf) };
}

/** JPEG / PNG / WebP / MP4 by the first bytes. */
export function mimeOf(b: Buffer) {
  if (b.slice(4, 8).toString() === "ftyp") return "video/mp4";
  if (b[0] === 0xff && b[1] === 0xd8) return "image/jpeg";
  if (b[0] === 0x89 && b[1] === 0x50) return "image/png";
  if (b.slice(0, 4).toString() === "RIFF" && b.slice(8, 12).toString() === "WEBP") return "image/webp";
  return "image/jpeg";
}

export const asHttpKie = (e: unknown) => (e instanceof HttpError ? e : new HttpError(502, "kie", e instanceof Error ? e.message : String(e)));
