// „Страници“: пазене, версии, публикуване, писане на текстовете с AI и асистентът, който променя страницата по
// задача. Моделът е от velik.ai (платформата на академията): карта на продукта с „Доказателства“ → копирайтинг
// рамка и тон → секции в препоръчания ред → редактор с версии → асистент с план, потвърждение за триене и „Върни“.
// Разликата: тук промените отиват в чернова и стигат до клиентите чак след „Публикувай“.
// Какво е секция, как се чисти документът и как става HTML – в page-kit.mts.
import { randomInt } from "node:crypto";
import { one, q, tx, type Q } from "./db.mts";
import { HttpError, bad, env, notFound } from "./http.mts";
import { companyId, inCompany } from "./tenant.mts";
import { ADS_MODEL, toolAnswer } from "./ads-ai.mts";
import { putMedia, mediaUrl } from "./landing.mts";
import { FRAMEWORKS, KIT, PAGE_TYPES, TONES, applyOps, blankSections, cleanDoc, cleanSection, lintDoc, needsConfirm, norm, type Doc, type Section } from "./page-kit.mts";

export const JOB_ACCOUNT = "pages";
const KEEP_VERSIONS = 60;
const DAILY_AI = 80;

// ---- small things ----
const TR: Record<string, string> = { а: "a", б: "b", в: "v", г: "g", д: "d", е: "e", ж: "zh", з: "z", и: "i", й: "y", к: "k", л: "l", м: "m", н: "n", о: "o", п: "p", р: "r", с: "s", т: "t", у: "u", ф: "f", х: "h", ц: "ts", ч: "ch", ш: "sh", щ: "sht", ъ: "a", ь: "y", ю: "yu", я: "ya" };
const CH = "abcdefghijklmnopqrstuvwxyz0123456789";
const rand = (n: number) => Array.from({ length: n }, () => CH[randomInt(CH.length)]).join("");
const slugOf = (name: string) => {
  const base = [...name.toLowerCase()].map((c) => TR[c] ?? c).join("").normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40);
  return `${base || "stranica"}-${rand(4)}`;
};
const short = (t: string, n = 70) => (t.length > n ? `${t.slice(0, n - 1).trimEnd()}…` : t);
const text = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, "").trim().slice(0, max) : "");
export const aiReady = () => !!env("ANTHROPIC_API_KEY");

export const pageShops = () => q<{ id: string; label: string }>(`SELECT id, label FROM shops WHERE ${inCompany("id")} AND active ORDER BY position, label`);

/** The pictures of the shop's products – to pick one for the page. */
export async function shopPictures(shop: string) {
  if (!(await pageShops()).some((s) => s.id === shop)) return [];
  return q<{ title: string; image: string; price: string }>(
    "SELECT DISTINCT ON (image) title, image, price FROM products WHERE shop = $1 AND NOT hidden AND image ~ '^https://' ORDER BY image, title LIMIT 60",
    [shop],
  );
}

/** A picture from the computer (the browser shrinks it to JPEG first). */
export async function uploadPicture(data: unknown) {
  const m = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(typeof data === "string" ? data : "");
  if (!m) throw bad("picture", "Снимката трябва да е JPG, PNG или WebP.");
  const buf = Buffer.from(m[2], "base64");
  if (buf.length < 100 || buf.length > 1_500_000) throw bad("picture", "Снимката е твърде голяма (до 1,5 MB).");
  // The file must be what it says it is (the first bytes), not only named so.
  const head = buf.subarray(0, 12).toString("latin1");
  const real = m[1] === "image/jpeg" ? head.startsWith("\xff\xd8\xff") : m[1] === "image/png" ? head.startsWith("\x89PNG\r\n\x1a\n") : head.startsWith("RIFF") && head.slice(8) === "WEBP";
  if (!real) throw bad("picture", "Файлът не е снимка (JPG, PNG или WebP).");
  return { url: mediaUrl(await putMedia(buf, m[1])) };
}

// ---- reading ----
const brief = (r: any) => ({
  id: Number(r.id), name: r.name, slug: r.slug, shop: r.shop, kind: r.kind, version: r.version, live_version: r.live_version,
  published_at: r.published_at, updated_at: r.updated_at, dirty: r.live_version !== null && r.live_version !== r.version,
});

export async function listPages() {
  const rows = await q<any>(
    "SELECT id, name, slug, shop, kind, version, live_version, published_at, updated_at FROM site_pages WHERE company_id = $1 AND archived_at IS NULL ORDER BY updated_at DESC LIMIT 200",
    [companyId()],
  );
  return rows.map(brief);
}

async function row(id: number, run: Q = q) {
  if (!Number.isSafeInteger(id) || id <= 0) throw notFound();
  const [r] = await run<any>("SELECT * FROM site_pages WHERE id = $1 AND company_id = $2 AND archived_at IS NULL", [id, companyId()]);
  if (!r) throw notFound("Няма такава страница.");
  return r;
}

async function jobOf(r: any) {
  if (!r.job_id) return null;
  const j = await one<any>("SELECT id, kind, status, error, result FROM ads_jobs WHERE id = $1 AND company_id = $2", [r.job_id, companyId()]);
  return j ? { id: Number(j.id), kind: j.kind, state: j.status, error: j.error, result: j.result } : null;
}

export async function getPage(id: number) {
  const r = await row(id);
  const versions = await q<any>("SELECT n, note, who, at FROM site_page_versions WHERE page_id = $1 ORDER BY n DESC LIMIT $2", [id, KEEP_VERSIONS]);
  const doc = cleanDoc(r.doc);
  return { page: { ...brief(r), doc, pending: r.pending, chat: r.chat || [] }, versions, issues: lintDoc(doc), job: await jobOf(r) };
}

/** Only what changes while AI works – the page polls this. */
export async function pageLight(id: number) {
  const r = await row(id);
  return { version: r.version, job: await jobOf(r) };
}

async function saveVersion(run: Q, r: any, doc: Doc, note: string, who: string) {
  const n = Number(r.version) + 1;
  await run("UPDATE site_pages SET doc = $2::jsonb, version = $3, updated_at = now() WHERE id = $1", [r.id, JSON.stringify(doc), n]);
  await run("INSERT INTO site_page_versions (page_id, n, doc, note, who) VALUES ($1, $2, $3::jsonb, $4, $5)", [r.id, n, JSON.stringify(doc), short(note, 160), short(who, 60)]);
  await run("DELETE FROM site_page_versions WHERE page_id = $1 AND n <= $2 AND n IS DISTINCT FROM $3", [r.id, n - KEEP_VERSIONS, r.live_version]);
  return n;
}

// ---- creating and saving ----
export type NewPage = { name?: string; shop?: string; type?: string; sections?: string[]; doc?: any; mode?: "blank" | "ai" | "copy"; framework?: string; tone?: string; extra?: string; copy?: string };

export async function createPage(input: NewPage, who: string) {
  const name = text(input?.name, 100);
  if (name.length < 2) throw bad("name", "Дай име на страницата.");
  const shop = text(input?.shop, 20);
  if (shop && !(await pageShops()).some((s) => s.id === shop)) throw bad("shop", "Няма такъв магазин.");
  const type = PAGE_TYPES[String(input?.type)] ? String(input!.type) : "landing";
  const types = (Array.isArray(input?.sections) && input!.sections.length ? input!.sections : PAGE_TYPES[type].sections).map(String).filter((t) => KIT[t]).slice(0, 30);
  if (!types.length) throw bad("sections", "Избери поне една секция.");
  const doc = cleanDoc({ ...(input?.doc || {}), sections: blankSections(types) });
  if (!doc.product.name) throw bad("product", "Попълни името на продукта.");
  if (!doc.settings.title) doc.settings.title = doc.product.name;
  for (const s of doc.sections) if (s.type === "hero" && !s.image) s.image = doc.product.image;
  const mode = input?.mode === "ai" || input?.mode === "copy" ? input.mode : "blank";
  if (mode !== "blank" && !aiReady()) throw new HttpError(503, "ai_unavailable", "AI не е достъпен в момента.");
  const copy = text(input?.copy, 20000);
  if (mode === "copy" && copy.length < 80) throw bad("copy", "Постави текста на страницата (поне няколко изречения).");
  const id = await tx(async (run) => {
    let slug = slugOf(name);
    for (let i = 0; i < 4 && (await run("SELECT 1 FROM site_pages WHERE slug = $1", [slug])).length; i++) slug = slugOf(name);
    const [r] = await run<any>(
      "INSERT INTO site_pages (company_id, shop, slug, name, kind, doc, created_by) VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7) RETURNING id",
      [companyId(), shop || null, slug, name, type, JSON.stringify(doc), who],
    );
    await run("INSERT INTO site_page_versions (page_id, n, doc, note, who) VALUES ($1, 1, $2::jsonb, 'Нова страница', $3)", [r.id, JSON.stringify(doc), who]);
    return Number(r.id);
  });
  const job = mode === "blank" ? null : await queue(id, "page_make", { mode, framework: FRAMEWORKS[String(input?.framework)] ? input!.framework : "auto", tone: TONES[String(input?.tone)] ? input!.tone : "auto", extra: text(input?.extra, 1500), copy }, who);
  return { id, job };
}

/** The editor's „Запази“. `version` = the one the editor started from: someone else's (or AI's) newer save is not overwritten. */
export async function savePage(id: number, input: any, who: string) {
  return tx(async (run) => {
    const [r] = await run<any>("SELECT * FROM site_pages WHERE id = $1 AND company_id = $2 AND archived_at IS NULL FOR UPDATE", [id, companyId()]);
    if (!r) throw notFound("Няма такава страница.");
    if (Number(input?.version) !== Number(r.version)) throw new HttpError(409, "stale", "Страницата е променена междувременно (от друг човек или от AI). Презареди я и опитай пак.");
    const doc = cleanDoc(input?.doc);
    if (!doc.sections.length) throw bad("empty", "Страницата няма нито една секция.");
    if (JSON.stringify(doc) === JSON.stringify(cleanDoc(r.doc))) return { version: Number(r.version), same: true };
    return { version: await saveVersion(run, r, doc, text(input?.note, 160) || "Запазено", who) };
  });
}

export async function renamePage(id: number, name: unknown) {
  const n = text(name, 100);
  if (n.length < 2) throw bad("name", "Дай име на страницата.");
  await row(id);
  await q("UPDATE site_pages SET name = $2 WHERE id = $1", [id, n]);
}

export async function archivePage(id: number) {
  await row(id);
  await q("UPDATE site_pages SET archived_at = now(), live = NULL, live_version = NULL WHERE id = $1", [id]);
}

export async function restoreVersion(id: number, n: number, who: string) {
  return tx(async (run) => {
    const [r] = await run<any>("SELECT * FROM site_pages WHERE id = $1 AND company_id = $2 AND archived_at IS NULL FOR UPDATE", [id, companyId()]);
    if (!r) throw notFound("Няма такава страница.");
    const [v] = await run<any>("SELECT doc FROM site_page_versions WHERE page_id = $1 AND n = $2", [id, n]);
    if (!v) throw notFound("Няма такава версия.");
    return { version: await saveVersion(run, r, cleanDoc(v.doc), `Върната версия v${n}`, who) };
  });
}

/** What the customers see becomes the draft – only if nothing stops it (no offers, a review that is not real…). */
export async function publishPage(id: number) {
  const r = await row(id);
  const doc = cleanDoc(r.doc);
  const stops = lintDoc(doc).filter((i) => i.level === "stop");
  if (stops.length) throw bad("not_ready", `Страницата още не е готова за пускане: ${stops.slice(0, 3).map((i) => i.text).join(" ")}${stops.length > 3 ? ` (и още ${stops.length - 3})` : ""}`);
  await q("UPDATE site_pages SET live = $2::jsonb, live_version = version, published_at = now() WHERE id = $1", [id, JSON.stringify(doc)]);
  return { live_version: Number(r.version), slug: r.slug };
}

export async function unpublishPage(id: number) {
  await row(id);
  await q("UPDATE site_pages SET live = NULL, live_version = NULL WHERE id = $1", [id]);
}

/** Public: the published page by its address (no sign-in, no company). */
export async function publicPage(slug: string): Promise<Doc | null> {
  if (!/^[a-z0-9][a-z0-9-]{2,59}$/.test(slug)) return null;
  const r = await one<any>("SELECT live FROM site_pages WHERE slug = $1 AND live IS NOT NULL AND archived_at IS NULL", [slug]);
  return r ? cleanDoc(r.live) : null;
}

// ---- AI: the queue ----
async function queue(id: number, kind: "page_make" | "page_assist", params: Record<string, unknown>, by: string) {
  if (!aiReady()) throw new HttpError(503, "ai_unavailable", "AI не е достъпен в момента.");
  const co = companyId();
  const open = await one<any>("SELECT j.id FROM site_pages p JOIN ads_jobs j ON j.id = p.job_id WHERE p.id = $1 AND j.status IN ('waiting', 'running') AND j.created_at > now() - interval '20 minutes'", [id]);
  if (open) throw new HttpError(409, "busy", "AI още работи по тази страница. Изчакай да свърши.");
  const used = await one<any>("SELECT count(*)::int AS n FROM ads_jobs WHERE company_id = $1 AND account_id = $2 AND created_at > now() - interval '24 hours'", [co, JOB_ACCOUNT]);
  if (Number(used?.n) >= DAILY_AI) throw new HttpError(429, "limit", `Днешният лимит за AI в „Страници“ (${DAILY_AI}) е стигнат.`);
  const j = await one<any>("INSERT INTO ads_jobs (company_id, account_id, kind, params, by) VALUES ($1, $2, $3, $4::jsonb, $5) RETURNING id", [co, JOB_ACCOUNT, kind, JSON.stringify({ ...params, page: id }), by]);
  await q("UPDATE site_pages SET job_id = $2 WHERE id = $1", [id, j.id]);
  return Number(j.id);
}

export async function runPageJob(job: any) {
  const p = job.params || {};
  if (job.kind === "page_make") return makePage(Number(p.page), p);
  if (job.kind === "page_assist") return assistPage(Number(p.page), String(p.text || ""), String(job.by || ""));
  throw new Error("непозната задача");
}

// ---- AI: the texts of a new page ----
const HOW: Record<string, string> = {
  auto: "Избери сам най-подходящата рамка за този продукт и аудитория (PAS, BAB, AIDA или FAB) и я кажи в „framework_used“.",
  pas: "PAS – Проблем → Изостряне → Решение: започни от болката с думите на клиента, покажи какво губи, ако нищо не се промени, и чак тогава продукта като изход.",
  bab: "BAB – Преди → След → Мост: как е денят сега, как изглежда след това, и продуктът като моста между двете.",
  aida: "AIDA – Внимание → Интерес → Желание → Действие: силно първо изречение, после защо да чете нататък, какво печели, и ясна стъпка накрая.",
  fab: "FAB – Характеристика → Предимство → Полза: всяка характеристика завършва с това какво значи тя за човека.",
};
const VOICE: Record<string, string> = {
  auto: "Избери тона според аудиторията.",
  calm: "Спокоен и доверителен: кратки, сигурни изречения, без удивителни.",
  energetic: "Енергичен и мотивиращ: активни глаголи, темпо, покана за действие.",
  educational: "Образователен: обяснявай просто как и защо работи.",
  emotional: "Емоционален и съпричастен: покажи, че разбираш как се чувства човекът.",
  luxury: "Луксозен и аспирационен: малко думи, подбрани, без суперлативи на едро.",
  friendly: "Дружелюбен и разговорен: на „ти“, като съвет от близък.",
};
const LANG: Record<string, string> = { bg: "български", sk: "словашки", sl: "словенски", hu: "унгарски", cs: "чешки", pl: "полски", ro: "румънски", el: "гръцки", hr: "хърватски", en: "английски" };
const wordy = (f: any) => f.t !== "image" && f.t !== "link";
const spec = (types: string[]) =>
  [...new Set(types)]
    .map((t) => {
      const k = KIT[t];
      const fields = k.fields.filter(wordy).map((f) => (f.t === "list" ? `${f.k}[до ${f.max}]{${f.of!.filter(wordy).map((x) => x.k).join(", ")}}` : `${f.k}${f.t === "text" ? " (абзац)" : ""}`));
      return `- ${t} – „${k.label}“${k.hint ? ` (${k.hint})` : ""}: ${fields.join("; ")}`;
    })
    .join("\n");
const card = (d: Doc) => ({
  name: d.product.name, description_and_benefits: d.product.desc, ingredients_or_features: d.product.ingredients, audience: d.product.audience,
  guarantee: d.product.guarantee, shipping_and_payment: d.product.shipping,
  proofs: { clients: d.product.proofs.clients, clients_source: d.product.proofs.source, rating: d.product.proofs.rating, ratings_count: d.product.proofs.ratings, results: d.product.proofs.results, real_reviews: d.product.proofs.reviews },
  offers: d.offers.map((o) => ({ id: o.id, name: o.name, price: o.price, old_price: o.old, gift: o.gift, best: o.best })), currency: d.settings.currency,
});
const RULES = `ПРАВИЛА (важат винаги):
- Само факти от картата на продукта. Не измисляй числа, проценти, проучвания, награди, експерти, отзиви, срокове и „последни бройки“.
- Ако за раздел няма данни в картата (резултати, отзиви, гаранция, доставка) – остави списъка или текста му празен; редакторът ще каже на собственика какво липсва.
- Съставки – само тези от картата. Отзиви – само от „real_reviews“, дословно. Числа в „Резултати“ – само от „proofs“.
- Цени, отстъпки и подаръци не се пишат в текста: идват от „Пакети“ и се показват сами.
- Козметика и хранителни добавки не лекуват: без обещания за лечение, болести и диагнози.
- Първият екран (hero) започва с голямо, конкретно обещание в заглавието; бутоните са кратки („Поръчай сега“).`;

export async function makePage(id: number, p: any) {
  const r = await row(id);
  const doc = cleanDoc(r.doc);
  const own = p.mode === "copy";
  const types = doc.sections.map((s) => s.type);
  const system = `Ти си копирайтър на продаващи страници за онлайн магазин с наложен платеж. Пишеш на ${LANG[doc.settings.lang] || "български"}, просто и конкретно, за хора, които четат на телефон.
${
  own
    ? "СОБСТВЕНИКЪТ Е ДАЛ СВОЯ ТЕКСТ. Не измисляй и не преформулирай: разпредели ТОЧНО неговите изречения по секциите, дума по дума. Каквото го няма в текста му – остава празно."
    : `КОПИРАЙТИНГ РАМКА: ${HOW[p.framework] || HOW.auto}\nТОН: ${VOICE[p.tone] || VOICE.auto}`
}
${RULES}

СЕКЦИИТЕ НА СТРАНИЦАТА, в този ред (върни по един обект за всяка, с поле „type“ и полетата ѝ):
${spec(types)}`;
  const user = `КАРТА НА ПРОДУКТА:\n${JSON.stringify(card(doc), null, 1)}${p.extra ? `\n\nДОПЪЛНИТЕЛНИ ИНСТРУКЦИИ ОТ СОБСТВЕНИКА:\n${p.extra}` : ""}${own ? `\n\nТЕКСТЪТ НА СОБСТВЕНИКА (ползвай точно него):\n${p.copy}` : ""}`;
  const out = await toolAnswer(
    {
      model: ADS_MODEL(),
      max_tokens: 9000,
      system,
      messages: [{ role: "user", content: user }],
      tools: [{
        name: "page_copy",
        description: "Текстовете на страницата, по секции.",
        input_schema: {
          type: "object",
          properties: {
            framework_used: { type: "string" },
            title: { type: "string", description: "Заглавие за таба на браузъра и при споделяне, до 70 знака" },
            description: { type: "string", description: "Описание за търсачки и споделяне, до 160 знака" },
            sections: { type: "array", items: { type: "object", properties: { type: { type: "string" } }, required: ["type"] } },
          },
          required: ["sections"],
        },
      }],
    },
    { timeout: 240_000 },
  );
  const given: any[] = Array.isArray(out.sections) ? out.sections.filter((s: any) => s && KIT[String(s.type)]) : [];
  const proofs = doc.product.proofs;
  const proofText = norm([proofs.clients, proofs.rating, proofs.ratings, ...proofs.results].join(" "));
  const copyText = norm(String(p.copy || ""));
  let filled = 0;
  doc.sections = doc.sections.map((old): Section => {
    const i = given.findIndex((g) => g.type === old.type);
    const g = i >= 0 ? given.splice(i, 1)[0] : {};
    const s = cleanSection({ ...g, type: old.type, id: old.id })!;
    const kind = KIT[s.type];
    // What only the owner gives stays: pictures, links, the merchant's data.
    for (const f of kind.fields) if ((f.t === "image" || f.t === "link") && old[f.k]) s[f.k] = old[f.k];
    if (s.type === "footer" && old.company) s.company = old.company;
    if (s.type === "reviews") s.items = proofs.reviews.slice(0, 6).map((v) => ({ text: v.text, name: v.name }));
    if (s.type === "stats") s.items = s.items.filter((it: any) => it.value && proofText.includes(norm(it.value)));
    if (own)
      for (const f of kind.fields) {
        if (!wordy(f) || /^button/.test(f.k)) continue;
        if (f.t === "list" && s.type !== "reviews") s[f.k] = s[f.k].filter((it: any) => f.of!.filter(wordy).every((x) => !it[x.k] || copyText.includes(norm(it[x.k]))));
        else if (f.t !== "list" && s[f.k] && !copyText.includes(norm(s[f.k]))) s[f.k] = "";
      }
    if (kind.fields.some((f) => wordy(f) && (f.t === "list" ? s[f.k].length : s[f.k]))) filled++;
    return s;
  });
  if (!filled) throw new Error("AI не върна текстове за страницата. Опитай пак.");
  if (!own && out.title) doc.settings.title = text(out.title, 120) || doc.settings.title;
  if (!own && out.description && !doc.settings.description) doc.settings.description = text(out.description, 300);
  const clean = cleanDoc(doc);
  const how = own ? "твоят текст, подреден по секции" : `${FRAMEWORKS[p.framework]?.split(" — ")[0] || "рамка по избор на AI"}${out.framework_used && (!p.framework || p.framework === "auto") ? ` (${short(text(out.framework_used, 40), 40)})` : ""}, тон: ${(TONES[p.tone] || TONES.auto).toLowerCase()}`;
  const version = await tx(async (run) => {
    const [cur] = await run<any>("SELECT * FROM site_pages WHERE id = $1 FOR UPDATE", [id]);
    return saveVersion(run, cur, clean, `AI: текстове – ${how}`, "AI");
  });
  return { page: id, version, filled, issues: lintDoc(clean).length };
}

/** New texts for a page that exists (the „✨ Напиши пак“ button). */
export const rewritePage = async (id: number, input: any, who: string) => {
  await row(id);
  const mode = input?.mode === "copy" ? "copy" : "ai";
  const copy = text(input?.copy, 20000);
  if (mode === "copy" && copy.length < 80) throw bad("copy", "Постави текста на страницата (поне няколко изречения).");
  return { job: await queue(id, "page_make", { mode, framework: FRAMEWORKS[String(input?.framework)] ? input.framework : "auto", tone: TONES[String(input?.tone)] ? input.tone : "auto", extra: text(input?.extra, 1500), copy }, who) };
};

// ---- AI: the assistant ----
const sayOp = (doc: Doc, o: any): string => {
  const s = doc.sections.find((x) => x.id === o.section);
  const label = s ? KIT[s.type].label : "?";
  if (o.op === "remove_section") return `Махам секция „${label}“`;
  if (o.op === "remove_item") {
    const f = s && KIT[s.type].fields.find((x) => x.k === o.field);
    const it = s && f ? s[f.k]?.[Number(o.index)] : null;
    const first = it && f ? String(it[f.of![0].k] || Object.values(it).find(Boolean) || "") : "";
    return `Махам от „${label}“: „${short(first, 80)}“`;
  }
  const of = doc.offers.find((x) => x.id === o.offer);
  const what: Record<string, string> = { price: "цена", old: "зачеркната цена", url: "линк към касата" };
  return `Пакет „${of?.name || "?"}“ – ${what[o.field] || o.field}: ${of ? String((of as any)[o.field] ?? "няма") : "?"} → ${String(o.value ?? "няма")}`;
};

export async function askAssistant(id: number, message: unknown, who: string) {
  const t = text(message, 4000);
  if (t.length < 3) throw bad("text", "Напиши какво да променя.");
  await row(id);
  return { job: await queue(id, "page_assist", { text: t }, who) };
}

async function addChat(run: Q, id: number, entries: any[]) {
  const [r] = await run<any>("SELECT chat FROM site_pages WHERE id = $1", [id]);
  const chat = [...(Array.isArray(r?.chat) ? r.chat : []), ...entries].slice(-40);
  await run("UPDATE site_pages SET chat = $2::jsonb WHERE id = $1", [id, JSON.stringify(chat)]);
}

export async function assistPage(id: number, message: string, who: string) {
  const r = await row(id);
  const doc = cleanDoc(r.doc);
  const view = {
    sections: doc.sections.map((s) => ({ ...s, kind: KIT[s.type].label })),
    offers: doc.offers, theme: { palette: doc.theme.palette, font: doc.theme.font }, settings: doc.settings, product: card(doc),
  };
  const before = (Array.isArray(r.chat) ? r.chat : []).slice(-6).map((m: any) => `${m.r === "u" ? "Собственикът" : "Асистентът"}: ${short(String(m.t || ""), 300)}`).join("\n");
  const system = `Ти си асистентът в редактора на продаващи страници на OrderDesk. Собственикът ти дава задача (често списък от няколко неща), ти правиш план по точки и го изпълняваш с малки промени („ops“) върху страницата. Отговаряш на български, кратко и просто – той не е програмист.

КАК СЕ ПРОМЕНЯ СТРАНИЦАТА – само с тези операции:
- {"op":"set","section":"<id>","field":"<поле>","value":"…"} – текст на поле; за ред от списък добави "index" (от 0) и "sub" (полето на реда).
- {"op":"add_item","section":"<id>","field":"<списък>","value":{…},"index":<къде, по избор>}
- {"op":"remove_item","section":"<id>","field":"<списък>","index":<кой>}
- {"op":"add_section","type":"<вид>","after":"<id на секция или null за най-горе>","fields":{…}}
- {"op":"remove_section","section":"<id>"}
- {"op":"move_section","section":"<id>","after":"<id или null>"}
- {"op":"set_offer","offer":"<id>","field":"name|price|old|gift|note|url|best","value":…}
- {"op":"set_theme","field":"palette|font","value":"<ключ>"}
- {"op":"set_setting","field":"title|description|payLine","value":"…"}
Триенето и смяната на цена или линк към касата не стават веднага: системата пита собственика за „да“. Ти ги предложи нормално.

${RULES}
- Променяй само каквото е поискано. Не пренаписвай съседни текстове „за по-добре“.
- Каквото не може да стане с операциите (качване на снимка, пиксел, домейн, каса) – сложи го в „not_done“ с една дума защо и какво да направи той.
- Ако задачата иска измислен отзив, число или обещание за лечение – не го прави и го кажи в „not_done“.

ВИДОВЕ СЕКЦИИ И ПОЛЕТАТА ИМ:
${spec(Object.keys(KIT))}
ПАЛИТРИ: forest, royal, ocean, coral, gold, rose, mint, dark, sky, terra, lavender, midnight. ШРИФТОВЕ: modern, classic, bold, warm.`;
  const user = `СТРАНИЦАТА СЕГА:\n${JSON.stringify(view)}${before ? `\n\nПРЕДИШНИ СЪОБЩЕНИЯ:\n${before}` : ""}\n\nЗАДАЧАТА:\n${message}`;
  const out = await toolAnswer(
    {
      model: ADS_MODEL(),
      max_tokens: 8000,
      system,
      messages: [{ role: "user", content: user }],
      tools: [{
        name: "page_edit",
        description: "Планът, промените по страницата и отговорът към собственика.",
        input_schema: {
          type: "object",
          properties: {
            plan: { type: "array", items: { type: "string" }, description: "Точките от задачата, по една на ред" },
            ops: { type: "array", items: { type: "object", properties: { op: { type: "string" } }, required: ["op"] } },
            reply: { type: "string", description: "Кратък отчет: какво направи" },
            not_done: { type: "array", items: { type: "string" } },
          },
          required: ["plan", "ops", "reply"],
        },
      }],
    },
    { timeout: 240_000 },
  );
  const ops: any[] = (Array.isArray(out.ops) ? out.ops : []).filter((o: any) => o && typeof o === "object").slice(0, 60);
  const safe = ops.filter((o) => !needsConfirm(o));
  // What waits for the owner's „да“ is tied to the thing itself, not to its place: the safe changes may move rows.
  const risky = ops.filter(needsConfirm).map((o) => {
    const s = doc.sections.find((x) => x.id === o.section);
    const item = o.op === "remove_item" && s && Array.isArray(s[o.field]) ? s[o.field][Number(o.index)] : undefined;
    return { ...o, say: sayOp(doc, o), ...(item ? { match: JSON.stringify(item) } : {}) };
  });
  const applied = applyOps(doc, safe);
  const changed = JSON.stringify(applied.doc) !== JSON.stringify(doc);
  const list = (v: unknown, n: number) => (Array.isArray(v) ? v.map((x) => text(x, 300)).filter(Boolean).slice(0, n) : []);
  return tx(async (run) => {
    const [cur] = await run<any>("SELECT * FROM site_pages WHERE id = $1 FOR UPDATE", [id]);
    if (Number(cur.version) !== Number(r.version)) throw new Error("Страницата беше променена, докато асистентът работеше. Дай задачата пак.");
    const version = changed ? await saveVersion(run, cur, applied.doc, `Асистент: ${short(message, 110)}`, "AI асистент") : null;
    const pending = risky.length ? { ops: risky, at: new Date().toISOString(), by: who } : null;
    await run("UPDATE site_pages SET pending = $2::jsonb WHERE id = $1", [id, pending ? JSON.stringify(pending) : null]);
    await addChat(run, id, [
      { r: "u", t: message, at: new Date().toISOString() },
      { r: "a", t: text(out.reply, 1500), plan: list(out.plan, 20), done: applied.done, not_done: list(out.not_done, 10), v: version, from: version ? Number(cur.version) : null, wait: risky.map((o) => o.say), at: new Date().toISOString() },
    ]);
    return { page: id, version, done: applied.done.filter((d) => d.ok).length, waiting: risky.length };
  });
}

/** The owner's answer to „Чака твоето „да““. */
export async function answerPending(id: number, yes: boolean, who: string) {
  return tx(async (run) => {
    const [r] = await run<any>("SELECT * FROM site_pages WHERE id = $1 AND company_id = $2 AND archived_at IS NULL FOR UPDATE", [id, companyId()]);
    if (!r) throw notFound("Няма такава страница.");
    const ops: any[] = Array.isArray(r.pending?.ops) ? r.pending.ops : [];
    if (!ops.length) throw bad("none", "Няма нищо за потвърждаване.");
    await run("UPDATE site_pages SET pending = NULL WHERE id = $1", [id]);
    const now = new Date().toISOString();
    if (!yes) {
      await addChat(run, id, [{ r: "a", t: "Отказано – нищо не е изтрито или сменено.", at: now }]);
      return { version: null };
    }
    const doc = cleanDoc(r.doc);
    const missed: string[] = [];
    // Rows are found again by their content; the later ones first, so the places of the others stay.
    const ready = ops
      .map((o) => {
        if (o.op !== "remove_item" || !o.match) return o;
        const s = doc.sections.find((x) => x.id === o.section);
        const index = s && Array.isArray(s[o.field]) ? s[o.field].findIndex((it: any) => JSON.stringify(it) === o.match) : -1;
        if (index < 0) missed.push(o.say);
        return index < 0 ? null : { ...o, index };
      })
      .filter(Boolean)
      .sort((a: any, b: any) => (a.op === "remove_item" && b.op === "remove_item" && a.section === b.section && a.field === b.field ? b.index - a.index : 0));
    const applied = applyOps(doc, ready);
    const changed = JSON.stringify(applied.doc) !== JSON.stringify(doc);
    const version = changed ? await saveVersion(run, r, applied.doc, `Асистент (с твоето „да“): ${short(ops.map((o) => o.say).join("; "), 100)}`, who) : null;
    await addChat(run, id, [{ r: "a", t: changed ? "Потвърдено – направено." : "Потвърдено, но нямаше какво да се промени.", done: applied.done, not_done: missed.map((m) => `${m} – вече е променено`), v: version, from: version ? Number(r.version) : null, at: now }]);
    return { version };
  });
}
