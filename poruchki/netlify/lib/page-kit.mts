// „Страници“ – конструктор на продаващи страници по модела на velik.ai (платформата на академията):
// картата на продукта, библиотеката от секции, проверката на документа, HTML-ът на страницата и проверката
// преди пускане. Едно описание (KIT) движи редактора, AI-то и проверките – нов вид секция се добавя само тук.
// Всичко, което идва от човек или от AI, минава през cleanDoc(); HTML-ът се пише само оттук и всеки текст е екраниран.
import { randomInt } from "node:crypto";

export type Field = { k: string; label: string; t: "line" | "text" | "image" | "link" | "list"; of?: Field[]; max?: number; item?: string };
export type Kind = { label: string; group: string; icon: string; fields: Field[]; hint?: string };

const line = (k: string, label: string): Field => ({ k, label, t: "line" });
const text = (k: string, label: string): Field => ({ k, label, t: "text" });
const image = (k: string, label = "Снимка"): Field => ({ k, label, t: "image" });
const list = (k: string, label: string, item: string, of: Field[], max = 8): Field => ({ k, label, t: "list", of, max, item });
const TITLE = line("title", "Заглавие");

/** Библиотеката от секции – имената и групите са като във velik.ai. */
export const KIT: Record<string, Kind> = {
  hero: { label: "Hero (стандартен)", group: "Hero", icon: "🚀", hint: "Първият екран: голямо обещание, за кого е, бутон и снимка.",
    fields: [line("eyebrow", "Ред над заглавието"), line("title", "Заглавие H1"), text("text", "Параграф"), list("bullets", "Кратки ползи", "полза", [line("text", "Полза")], 5), line("button", "Бутон"), line("note", "Ред под бутона"), image("image")] },
  problem: { label: "Проблем", group: "Продукт", icon: "😤", fields: [TITLE, list("items", "Болки", "болка", [line("text", "Болка")], 6)] },
  how: { label: "Как работи", group: "Продукт", icon: "⚙️", fields: [TITLE, text("text", "Параграф"), image("image")] },
  ingredients: { label: "Съставки", group: "Продукт", icon: "🧪", hint: "Само съставки от картата на продукта.",
    fields: [TITLE, list("items", "Съставки", "съставка", [line("name", "Съставка"), line("text", "Какво прави")], 8)] },
  benefits: { label: "Ползи", group: "Продукт", icon: "✅", fields: [TITLE, list("items", "Ползи", "полза", [line("title", "Полза"), line("text", "Описание")], 8)] },
  steps: { label: "Стъпки за употреба", group: "Продукт", icon: "📝", fields: [TITLE, list("items", "Стъпки", "стъпка", [line("text", "Стъпка")], 6), image("image")] },
  before_after: { label: "Преди / След", group: "Продукт", icon: "🔄", fields: [TITLE, list("before", "Преди", "ред", [line("text", "Преди")], 5), list("after", "След", "ред", [line("text", "След")], 5)] },
  timeline: { label: "Резултати във времето", group: "Продукт", icon: "📅", fields: [TITLE, list("items", "Етапи", "етап", [line("when", "Кога"), line("text", "Какво се усеща")], 5)] },
  stats: { label: "Резултати / Stats", group: "Продукт", icon: "📊", hint: "Само реални числа от „Доказателства“.",
    fields: [TITLE, list("items", "Числа", "число", [line("value", "Число"), line("label", "Какво е")], 4)] },
  reviews: { label: "Отзиви (карти)", group: "Social proof", icon: "⭐", hint: "Само истински отзиви, дословно – от „Доказателства“ на продукта.",
    fields: [TITLE, list("items", "Отзиви", "отзив", [text("text", "Отзив"), line("name", "Име (по избор)")], 9)] },
  offers: { label: "Пакети (1x/2x/3x)", group: "Оферта", icon: "💰", hint: "Цените, подаръците и линковете идват от „Пакети“ на продукта.", fields: [TITLE, text("text", "Параграф")] },
  bonus: { label: "Бонус стак", group: "Оферта", icon: "🎁", fields: [TITLE, list("items", "Бонуси", "бонус", [line("title", "Бонус"), line("text", "Описание"), line("value", "Стойност")], 6)] },
  compare: { label: "Сравнение", group: "Оферта", icon: "⚖️", fields: [TITLE, line("ours", "Нашата колона"), line("theirs", "Другата колона"), list("rows", "Редове", "ред", [line("label", "Какво"), line("ours", "При нас"), line("theirs", "При другите")], 8)] },
  guarantee: { label: "Гаранция", group: "Доверие", icon: "🛡️", fields: [TITLE, text("text", "Параграф")] },
  shipping: { label: "Доставка и плащане", group: "Доверие", icon: "🚚", fields: [TITLE, list("items", "Карти", "карта", [line("title", "Заглавие"), line("text", "Описание")], 4)] },
  about: { label: "За автора / бранда", group: "Доверие", icon: "👤", fields: [TITLE, text("text", "Параграф"), image("image")] },
  faq: { label: "ЧЗВ", group: "Доверие", icon: "❓", fields: [TITLE, list("items", "Въпроси", "въпрос", [line("q", "Въпрос"), text("a", "Отговор")], 10)] },
  gallery: { label: "Галерия", group: "Медия", icon: "🖼️", fields: [TITLE, list("items", "Снимки", "снимка", [image("image"), line("alt", "Описание на снимката")], 8)] },
  cta: { label: "Финален CTA", group: "Финал", icon: "🎯", fields: [TITLE, text("text", "Параграф"), line("button", "Бутон"), line("note", "Ред под бутона")] },
  footer: { label: "Footer", group: "Финал", icon: "📄", hint: "Данните на търговеца се изискват на страница, която приема поръчки.",
    fields: [text("text", "Текст"), text("company", "Търговец (фирма, ЕИК, адрес, контакт)"), list("links", "Линкове", "линк", [line("label", "Текст"), { k: "url", label: "Адрес", t: "link" }], 5)] },
  sticky: { label: "Mobile CTA лента", group: "Финал", icon: "📲", fields: [line("text", "Текст"), line("button", "Бутон")] },
  text: { label: "Текст / Текст + снимка", group: "Основни", icon: "📝", fields: [TITLE, text("text", "Параграф"), image("image"), line("button", "Бутон (по избор)"), { k: "link", label: "Линк на бутона", t: "link" }] },
};
export const GROUPS = ["Hero", "Продукт", "Social proof", "Оферта", "Доверие", "Медия", "Финал", "Основни"];

/** Палитрите – същите имена като във velik.ai. */
export const PALETTES: Record<string, { name: string; main: string; accent: string; bg: string; text: string }> = {
  forest: { name: "Горска зелена", main: "#1f4d3a", accent: "#d97706", bg: "#f5f8f3", text: "#18261f" },
  royal: { name: "Кралско лилаво", main: "#5b21b6", accent: "#f59e0b", bg: "#f8f6fd", text: "#1e1633" },
  ocean: { name: "Океанско синьо", main: "#1d4ed8", accent: "#f97316", bg: "#f4f8ff", text: "#10203f" },
  coral: { name: "Топъл корал", main: "#b3261e", accent: "#f97316", bg: "#fff7f4", text: "#3b1212" },
  gold: { name: "Злато и шоколад", main: "#7a3b12", accent: "#f59e0b", bg: "#fff9ec", text: "#3a1f0b" },
  rose: { name: "Розово злато", main: "#9d174d", accent: "#e11d48", bg: "#fff5f8", text: "#3d1023" },
  mint: { name: "Ментово свежа", main: "#047857", accent: "#0284c7", bg: "#f2fbf7", text: "#0b2a20" },
  dark: { name: "Тъмен лукс", main: "#111827", accent: "#c8a04a", bg: "#f7f6f2", text: "#111827" },
  sky: { name: "Небесно чиста", main: "#0369a1", accent: "#16a34a", bg: "#f3faff", text: "#0c2a3d" },
  terra: { name: "Теракота", main: "#9a3412", accent: "#ca8a04", bg: "#fdf7f2", text: "#3a1a0c" },
  lavender: { name: "Лавандула", main: "#6d28d9", accent: "#db2777", bg: "#faf7ff", text: "#2a1650" },
  midnight: { name: "Полунощно синьо", main: "#1e3a8a", accent: "#0891b2", bg: "#f4f6fc", text: "#0f1b3d" },
};
const SANS = 'system-ui,-apple-system,"Segoe UI",Roboto,"Helvetica Neue",Arial,sans-serif';
export const FONTS: Record<string, { name: string; head: string; body: string; weight: number }> = {
  modern: { name: "Модерна", head: SANS, body: SANS, weight: 800 },
  classic: { name: "Класика", head: 'Georgia,"Times New Roman",serif', body: SANS, weight: 700 },
  bold: { name: "Смела", head: '"Arial Black","Segoe UI Black",Impact,' + SANS, body: SANS, weight: 900 },
  warm: { name: "Топла", head: '"Trebuchet MS","Segoe UI",' + SANS, body: 'Verdana,"Segoe UI",' + SANS, weight: 700 },
};
/** Копирайтинг рамките и тоновете от „Мой копирайтинг“. */
export const FRAMEWORKS: Record<string, string> = {
  auto: "Автоматично (AI решава)",
  pas: "PAS — Проблем / Изостряне / Решение",
  bab: "BAB — Преди / След / Мост",
  aida: "AIDA — Внимание / Интерес / Желание / Действие",
  fab: "FAB — Характеристика / Предимство / Полза",
};
export const TONES: Record<string, string> = {
  auto: "Автоматично (AI решава)",
  calm: "Спокоен и доверителен",
  energetic: "Енергичен и мотивиращ",
  educational: "Образователен",
  emotional: "Емоционален и съпричастен",
  luxury: "Луксозен и аспирационен",
  friendly: "Дружелюбен и разговорен",
};
/** Структурата, която се предлага за всеки тип страница (лендингът – точно редът от „Предложи секции“). */
export const PAGE_TYPES: Record<string, { name: string; about: string; sections: string[] }> = {
  landing: { name: "Лендинг", about: "Класически", sections: ["hero", "problem", "how", "ingredients", "benefits", "stats", "reviews", "steps", "offers", "guarantee", "shipping", "faq", "cta", "footer", "sticky"] },
  product: { name: "Продуктов", about: "Галерия + детайли", sections: ["hero", "gallery", "benefits", "ingredients", "steps", "reviews", "offers", "guarantee", "shipping", "faq", "footer", "sticky"] },
  advertorial: { name: "Адверториал", about: "История / Статия", sections: ["hero", "text", "problem", "how", "before_after", "reviews", "offers", "guarantee", "faq", "cta", "footer"] },
};

export type Offer = { id: string; name: string; price: number; old: number | null; gift: string; note: string; url: string; image: string; best: boolean };
export type Section = { id: string; type: string; [k: string]: any };
export type Doc = {
  theme: { palette: string; font: string; colors: { main: string; accent: string; bg: string; text: string } | null };
  product: {
    name: string; desc: string; ingredients: string; audience: string; guarantee: string; shipping: string; image: string;
    proofs: { clients: string; source: string; rating: string; ratings: string; results: string[]; reviews: { text: string; name: string }[] };
  };
  offers: Offer[];
  settings: { title: string; description: string; payLine: string; lang: string; currency: string };
  sections: Section[];
};

// ---- cleaning ----
const CHARS = "abcdefghijklmnopqrstuvwxyz0123456789";
export const newId = (p = "s") => p + Array.from({ length: 7 }, () => CHARS[randomInt(CHARS.length)]).join("");
const str = (v: unknown, max: number, multi = false) => {
  if (typeof v !== "string" && typeof v !== "number") return "";
  let s = String(v).replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, "");
  s = multi ? s.replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n") : s.replace(/\s+/g, " ");
  return s.trim().slice(0, max);
};
/** A picture: only https (or our own /m/…). */
export const safeImage = (v: unknown) => {
  const s = str(v, 600);
  return /^https:\/\/[^\s"'<>\\]+$/.test(s) || /^\/m\/[a-f0-9]{20}\.(jpg|png|webp)$/.test(s) ? s : "";
};
/** A link: https, a path on the same site, or a place on the page. */
export const safeLink = (v: unknown) => {
  const s = str(v, 600);
  return /^https:\/\/[^\s"'<>\\]+$/.test(s) || /^\/[^\s"'<>\\/][^\s"'<>\\]*$/.test(s) || /^#[a-z0-9-]{1,40}$/i.test(s) || s === "/" ? s : "";
};
const HEX = /^#[0-9a-f]{6}$/i;
const money = (v: unknown) => {
  const n = Math.round(Number(String(v ?? "").replace(",", ".")) * 100) / 100;
  return Number.isFinite(n) && n > 0 && n < 100000 ? n : 0;
};
const LIMIT: Record<string, number> = { line: 220, text: 1600 };

function cleanFields(fields: Field[], src: any): Record<string, any> {
  const out: Record<string, any> = {};
  for (const f of fields) {
    const v = src?.[f.k];
    if (f.t === "list") {
      out[f.k] = (Array.isArray(v) ? v : [])
        .slice(0, f.max || 8)
        // AI often returns a list of plain strings for a one-field item.
        .map((it: any) => cleanFields(f.of!, typeof it === "string" ? { [f.of![0].k]: it } : it));
    } else if (f.t === "image") out[f.k] = safeImage(v);
    else if (f.t === "link") out[f.k] = safeLink(v);
    else out[f.k] = str(v, LIMIT[f.t], f.t === "text");
  }
  return out;
}

export function cleanSection(src: any): Section | null {
  const kind = KIT[String(src?.type)];
  if (!kind) return null;
  const id = typeof src?.id === "string" && /^s[a-z0-9]{5,12}$/.test(src.id) ? src.id : newId();
  return { id, type: String(src.type), ...cleanFields(kind.fields, src) };
}

export function cleanOffer(src: any): Offer {
  const price = money(src?.price);
  const old = money(src?.old);
  return {
    id: typeof src?.id === "string" && /^o[a-z0-9]{5,12}$/.test(src.id) ? src.id : newId("o"),
    name: str(src?.name, 80), price, old: old || null, gift: str(src?.gift, 160), note: str(src?.note, 120),
    url: safeLink(src?.url), image: safeImage(src?.image), best: src?.best === true,
  };
}

export function cleanDoc(src: any): Doc {
  const p = src?.product || {};
  const pr = p.proofs || {};
  const c = src?.theme?.colors;
  const seen = new Set<string>();
  const sections = (Array.isArray(src?.sections) ? src.sections : [])
    .slice(0, 40)
    .map(cleanSection)
    .filter((s: Section | null): s is Section => !!s)
    .map((s: Section) => (seen.has(s.id) ? { ...s, id: newId() } : (seen.add(s.id), s)));
  const offers = (Array.isArray(src?.offers) ? src.offers : []).slice(0, 6).map(cleanOffer);
  const ids = new Set<string>();
  for (const o of offers) {
    if (ids.has(o.id)) o.id = newId("o");
    ids.add(o.id);
  }
  return {
    theme: {
      palette: PALETTES[src?.theme?.palette] ? src.theme.palette : "gold",
      font: FONTS[src?.theme?.font] ? src.theme.font : "modern",
      colors: c && [c.main, c.accent, c.bg, c.text].every((x) => HEX.test(String(x))) ? { main: c.main, accent: c.accent, bg: c.bg, text: c.text } : null,
    },
    product: {
      name: str(p.name, 120), desc: str(p.desc, 3000, true), ingredients: str(p.ingredients, 1500, true), audience: str(p.audience, 800, true),
      guarantee: str(p.guarantee, 600, true), shipping: str(p.shipping, 600, true), image: safeImage(p.image),
      proofs: {
        clients: str(pr.clients, 60), source: str(pr.source, 160), rating: str(pr.rating, 10), ratings: str(pr.ratings, 20),
        results: (Array.isArray(pr.results) ? pr.results : []).slice(0, 8).map((x: unknown) => str(x, 200)).filter(Boolean),
        reviews: (Array.isArray(pr.reviews) ? pr.reviews : []).slice(0, 20).map((r: any) => ({ text: str(r?.text, 1200, true), name: str(r?.name, 80) })).filter((r: any) => r.text),
      },
    },
    offers,
    settings: {
      title: str(src?.settings?.title, 120), description: str(src?.settings?.description, 300),
      payLine: str(src?.settings?.payLine, 160), lang: /^[a-z]{2}$/.test(String(src?.settings?.lang)) ? src.settings.lang : "bg",
      currency: ["EUR", "HUF", "CZK", "PLN", "RON"].includes(src?.settings?.currency) ? src.settings.currency : "EUR",
    },
    sections,
  };
}

/** A new page: the chosen structure with empty sections (the owner or AI fills them). */
export const blankSections = (types: string[]): Section[] => types.filter((t) => KIT[t]).map((t) => cleanSection({ type: t })!);

// ---- changes by the assistant (and nothing else): small, named operations on the document ----
export type Op =
  | { op: "set"; section: string; field: string; value: unknown; index?: number; sub?: string }
  | { op: "add_item"; section: string; field: string; value: unknown; index?: number }
  | { op: "remove_item"; section: string; field: string; index: number }
  | { op: "add_section"; type: string; after?: string | null; fields?: Record<string, unknown> }
  | { op: "remove_section"; section: string }
  | { op: "move_section"; section: string; after: string | null }
  | { op: "set_offer"; offer: string; field: string; value: unknown }
  | { op: "set_theme"; field: "palette" | "font"; value: string }
  | { op: "set_setting"; field: "title" | "description" | "payLine"; value: string };
/** Needs the owner's „да“: something is deleted, or a price / checkout link changes. */
export const needsConfirm = (o: any) => o?.op === "remove_section" || o?.op === "remove_item" || (o?.op === "set_offer" && ["price", "old", "url"].includes(o.field));

/** Applies the operations to a copy. Returns the new document and, per operation, what happened (ok / why not). */
export function applyOps(doc: Doc, ops: any[]): { doc: Doc; done: { ok: boolean; text: string }[] } {
  const d: Doc = cleanDoc(JSON.parse(JSON.stringify(doc)));
  const done: { ok: boolean; text: string }[] = [];
  const no = (t: string) => done.push({ ok: false, text: t });
  const yes = (t: string) => done.push({ ok: true, text: t });
  const name = (s: Section) => KIT[s.type].label;
  for (const o of (Array.isArray(ops) ? ops : []).slice(0, 60)) {
    const s = d.sections.find((x) => x.id === o?.section);
    const kind = s ? KIT[s.type] : null;
    const f = kind?.fields.find((x) => x.k === o?.field);
    if (o?.op === "set") {
      if (!s || !f) { no("Няма такова поле."); continue; }
      if (f.t === "list") {
        const item = s[f.k][Number(o.index)];
        const sf = f.of!.find((x) => x.k === (o.sub || f.of![0].k));
        if (!item || !sf) { no(`„${name(s)}“: няма такъв ред.`); continue; }
        item[sf.k] = o.value;
      } else s[f.k] = o.value;
      yes(`„${name(s)}“: ${f.label.toLowerCase()}`);
    } else if (o?.op === "add_item") {
      if (!s || !f || f.t !== "list") { no("Няма такъв списък."); continue; }
      if (s[f.k].length >= (f.max || 8)) { no(`„${name(s)}“: списъкът е пълен.`); continue; }
      const at = Number.isInteger(o.index) ? Math.max(0, Math.min(s[f.k].length, o.index)) : s[f.k].length;
      s[f.k].splice(at, 0, typeof o.value === "string" ? { [f.of![0].k]: o.value } : o.value || {});
      yes(`„${name(s)}“: нов ред (${f.item})`);
    } else if (o?.op === "remove_item") {
      if (!s || !f || f.t !== "list" || !s[f.k][Number(o.index)]) { no("Няма такъв ред."); continue; }
      s[f.k].splice(Number(o.index), 1);
      yes(`„${name(s)}“: махнат ред (${f.item})`);
    } else if (o?.op === "add_section") {
      const fresh = cleanSection({ ...(o.fields || {}), type: o.type, id: undefined });
      if (!fresh) { no("Няма такъв вид секция."); continue; }
      if (d.sections.length >= 40) { no("Страницата е пълна."); continue; }
      const i = o.after ? d.sections.findIndex((x) => x.id === o.after) : -1;
      d.sections.splice(o.after === null ? 0 : i >= 0 ? i + 1 : d.sections.length, 0, fresh);
      yes(`Нова секция „${name(fresh)}“`);
    } else if (o?.op === "remove_section") {
      if (!s) { no("Няма такава секция."); continue; }
      d.sections = d.sections.filter((x) => x !== s);
      yes(`Махната секция „${name(s)}“`);
    } else if (o?.op === "move_section") {
      if (!s) { no("Няма такава секция."); continue; }
      d.sections = d.sections.filter((x) => x !== s);
      const i = o.after ? d.sections.findIndex((x) => x.id === o.after) : -1;
      d.sections.splice(i + 1, 0, s);
      yes(`Преместена секция „${name(s)}“`);
    } else if (o?.op === "set_offer") {
      const of = d.offers.find((x) => x.id === o.offer);
      if (!of || !["name", "price", "old", "gift", "note", "url", "best", "image"].includes(o.field)) { no("Няма такъв пакет."); continue; }
      (of as any)[o.field] = o.value;
      yes(`Пакет „${of.name}“: ${o.field}`);
    } else if (o?.op === "set_theme") {
      if (o.field === "palette" && PALETTES[o.value]) d.theme = { ...d.theme, palette: o.value, colors: null };
      else if (o.field === "font" && FONTS[o.value]) d.theme.font = o.value;
      else { no("Няма такава палитра или шрифт."); continue; }
      yes(o.field === "palette" ? `Палитра „${PALETTES[o.value].name}“` : `Шрифт „${FONTS[o.value].name}“`);
    } else if (o?.op === "set_setting") {
      if (!["title", "description", "payLine"].includes(o.field)) { no("Няма такава настройка."); continue; }
      (d.settings as any)[o.field] = o.value;
      yes(`Настройка: ${o.field}`);
    } else no("Непозната промяна.");
  }
  return { doc: cleanDoc(d), done };
}

// ---- the check before publishing ----
/** A section with nothing in it is not shown to customers (the packages show when there is at least one). */
export const hasContent = (s: Section, doc: Doc) =>
  s.type === "offers" || s.type === "sticky" ? doc.offers.length > 0 : KIT[s.type].fields.some((f) => (f.t === "list" ? s[f.k].length > 0 : !!s[f.k]));

export type Issue = { level: "stop" | "warn"; section: string | null; text: string };
// A denial („не лекува“, „не е лекарство“) is a disclaimer, not a claim – it is not flagged.
const CLAIMS = /(?<!(?:^|[^\p{L}])не\s)(излекува\p{L}*|лекува\p{L}*|изцел\p{L}*|лечени\p{L}*|противовъзпал\p{L}*|възпалени\p{L}*|артрит\p{L}*|артроз\p{L}*|ишиас\p{L}*|дископат\p{L}*|диагноз\p{L}*|без болка|спри болката|премахва болк\p{L}*|облекчава болк\p{L}*|гарантиран\p{L}* резултат\p{L}*)/iu;
const URGENCY = /(остават само|последни бройки|само днес|до полунощ|изтича след)/iu;
const UNFINISHED = /(\[[^\]]{0,40}\]|ХХ+|XXX+|lorem ipsum|\.\.\.\s*$)/i;
export const norm = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
const texts = (s: Section): string[] =>
  KIT[s.type].fields.flatMap((f) => (f.t === "list" ? s[f.k].flatMap((it: any) => f.of!.filter((x) => x.t !== "image" && x.t !== "link").map((x) => String(it[x.k] || ""))) : f.t === "image" || f.t === "link" ? [] : [String(s[f.k] || "")]));

export function lintDoc(doc: Doc): Issue[] {
  const out: Issue[] = [];
  const add = (level: Issue["level"], section: string | null, t: string) => out.push({ level, section, text: t });
  const hero = doc.sections.find((s) => s.type === "hero");
  if (!hero || !hero.title) add("stop", hero?.id || null, "Първият екран няма заглавие с обещание.");
  else if (!hero.image) add("warn", hero.id, "Първият екран няма снимка на продукта.");
  if (!doc.sections.some((s) => s.type === "offers")) add("stop", null, "Няма секция „Пакети“ – клиентът няма откъде да поръча.");
  if (!doc.offers.length) add("stop", null, "Няма нито един пакет с цена и линк към касата.");
  for (const o of doc.offers) {
    const n = o.name || "без име";
    if (!o.name) add("stop", null, "Има пакет без име.");
    if (!o.price) add("stop", null, `Пакет „${n}“ няма цена.`);
    if (!o.url) add("stop", null, `Пакет „${n}“ няма линк към касата.`);
    else if (o.url.startsWith("/") || o.url.startsWith("#")) add("warn", null, `Пакет „${n}“: линк без домейн работи само когато страницата е вградена в магазина.`);
    if (o.old && o.old <= o.price) add("stop", null, `Пакет „${n}“: зачеркнатата цена не е по-висока от новата.`);
    else if (o.old) add("warn", null, `Пакет „${n}“: зачеркната цена се показва само ако продуктът наистина е продаван на нея през последните 30 дни.`);
  }
  const real = new Set(doc.product.proofs.reviews.map((r) => norm(r.text)));
  const proofText = norm([doc.product.proofs.clients, doc.product.proofs.rating, doc.product.proofs.ratings, ...doc.product.proofs.results].join(" "));
  for (const s of doc.sections) {
    const label = KIT[s.type].label;
    const all = texts(s);
    if (s.type === "reviews") {
      if (s.items.some((r: any) => !r.text)) add("stop", s.id, "В „Отзиви“ има празен отзив. Попълни го с истински или го махни.");
      else if (s.items.some((r: any) => !real.has(norm(r.text)))) add("stop", s.id, "В „Отзиви“ има отзив, който го няма в „Доказателства“ на продукта. Добави го там (само ако е истински) или го махни.");
      else if (!s.items.length) add("warn", s.id, "„Отзиви“ е празна и няма да се покаже. Добави истински отзиви в „Доказателства“ и натисни „Вземи отзивите“.");
    } else if (s.type === "stats") {
      if (s.items.some((r: any) => !r.value || !r.label)) add("stop", s.id, "В „Резултати“ има празно число. Попълни го или го махни.");
      else if (s.items.some((r: any) => !proofText.includes(norm(r.value)))) add("warn", s.id, "В „Резултати“ има число, което го няма в „Доказателства“ на продукта. Пиши само числа, които можеш да докажеш.");
      else if (!s.items.length) add("warn", s.id, "„Резултати“ е празна и няма да се покаже. Числата идват от „Доказателства“.");
    } else if (!hasContent(s, doc)) add("warn", s.id, `Секция „${label}“ е празна – няма да се покаже.`);
    if (s.type === "footer" && !s.company) add("warn", s.id, "Няма данни за търговеца (фирма, ЕИК, адрес, контакт). Изискват се на страница, която приема поръчки.");
    const joined = all.join(" · ");
    const claim = CLAIMS.exec(joined);
    if (claim) add("warn", s.id, `„${label}“: здравно твърдение „${claim[1]}“. За козметика Meta и КЗП го следят – прецени дали да остане.`);
    const hurry = URGENCY.exec(joined);
    if (hurry) add("warn", s.id, `„${label}“: „${hurry[1]}“ се пише само ако е вярно.`);
    if (all.some((t) => UNFINISHED.test(t))) add("warn", s.id, `„${label}“: има недовършен текст.`);
  }
  if (!doc.settings.title) add("warn", null, "Няма заглавие за таба и за споделяне (Настройки на страницата).");
  return out;
}

// ---- HTML ----
const esc = (t: unknown) => String(t ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const paras = (t: string) => t.split(/\n{2,}/).filter(Boolean).map((p) => `<p>${esc(p).replace(/\n/g, "<br>")}</p>`).join("");
const lum = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const on = (hex: string) => (lum(hex) > 0.45 ? "#111111" : "#ffffff");
const SYMBOL: Record<string, string> = { EUR: "€", HUF: "Ft", CZK: "Kč", PLN: "zł", RON: "lei" };
export const priceText = (n: number, currency: string) => `${n.toFixed(2).replace(".", ",").replace(/,00$/, currency === "EUR" ? ",00" : "")} ${SYMBOL[currency] || "€"}`;

export function pageCss(doc: Doc): string {
  const c = doc.theme.colors || PALETTES[doc.theme.palette];
  const f = FONTS[doc.theme.font];
  return `.odp{--m:${c.main};--a:${c.accent};--bg:${c.bg};--t:${c.text};--om:${on(c.main)};--oa:${on(c.accent)};background:var(--bg);color:var(--t);font:18px/1.6 ${f.body};-webkit-text-size-adjust:100%;overflow-wrap:anywhere}
.odp *,.odp *::before,.odp *::after{box-sizing:border-box}.odp img{max-width:100%;height:auto;display:block;border-radius:16px}
.odp h1,.odp h2,.odp h3{font-family:${f.head};font-weight:${f.weight};line-height:1.15;margin:0 0 14px;color:var(--m);text-wrap:balance}
.odp h1{font-size:clamp(32px,5.2vw,54px)}.odp h2{font-size:clamp(26px,3.6vw,38px);text-align:center;margin-bottom:26px}.odp h3{font-size:20px}
.odp p{margin:0 0 14px}.odp ul,.odp ol{margin:0;padding:0;list-style:none}
.odp-w{max-width:1080px;margin:0 auto;padding:0 20px}.odp-s{padding:56px 0}.odp-s:nth-of-type(even){background:rgb(255 255 255 / .62)}
.odp-btn{display:inline-block;background:var(--a);color:var(--oa);font-weight:800;font-size:20px;line-height:1.2;padding:18px 34px;border-radius:999px;text-decoration:none;text-align:center;box-shadow:0 8px 22px rgb(0 0 0 / .16);min-height:56px}
.odp-btn:hover{filter:brightness(1.06)}.odp-btn:focus-visible,.odp a:focus-visible,.odp summary:focus-visible{outline:3px solid var(--m);outline-offset:3px}
.odp-note{font-size:15px;opacity:.8;margin-top:10px}.odp-eye{display:inline-block;background:var(--m);color:var(--om);font-weight:700;font-size:15px;padding:6px 14px;border-radius:999px;margin-bottom:16px}
.odp-hero .odp-w{display:grid;gap:28px;align-items:center}.odp-hero p{font-size:20px}.odp-ticks li{position:relative;padding:4px 0 4px 32px;font-weight:600}
.odp-ticks li::before{content:"✓";position:absolute;left:0;top:4px;width:22px;height:22px;border-radius:50%;background:var(--m);color:var(--om);font-size:14px;line-height:22px;text-align:center}
.odp-hero .odp-ticks{margin:0 0 22px}.odp-grid{display:grid;gap:16px}.odp-card{background:#fff;border:1px solid rgb(0 0 0 / .08);border-radius:18px;padding:22px;color:#1b1b1b}
.odp-card h3{margin-bottom:6px}.odp-card p:last-child{margin:0}.odp-center{text-align:center}.odp-lead{max-width:760px;margin:0 auto 22px;text-align:center}
.odp-two{display:grid;gap:26px;align-items:center}.odp-steps li{counter-increment:st;display:flex;gap:14px;align-items:flex-start;padding:10px 0;font-weight:600}
.odp-steps{counter-reset:st}.odp-steps li::before{content:counter(st);flex:none;width:38px;height:38px;border-radius:50%;background:var(--a);color:var(--oa);font-weight:800;display:grid;place-items:center}
.odp-stat b{display:block;font-family:${f.head};font-size:40px;line-height:1.1;color:var(--m)}.odp-quote{font-size:17px}.odp-quote footer{margin-top:10px;font-weight:700;font-size:15px}
.odp-quote::before{content:"“";display:block;font-family:Georgia,serif;font-size:52px;line-height:.7;height:22px;color:var(--a)}.odp-g1{max-width:420px;margin-left:auto;margin-right:auto}
.odp-offer{position:relative;display:flex;flex-direction:column;gap:8px;text-align:center}.odp-offer.best{border:3px solid var(--a);box-shadow:0 12px 30px rgb(0 0 0 / .12)}
.odp-badge{position:absolute;top:-14px;left:50%;transform:translateX(-50%);background:var(--a);color:var(--oa);font-weight:800;font-size:14px;padding:4px 14px;border-radius:999px;white-space:nowrap}
.odp-offer img{max-height:190px;margin:0 auto;object-fit:contain}.odp-price{font-family:${f.head};font-size:36px;font-weight:800;color:var(--m);line-height:1.1}
.odp-old{text-decoration:line-through;opacity:.6;font-size:18px}.odp-save{font-weight:700;color:#b42323}.odp-gift{font-weight:600}.odp-offer .odp-btn{margin-top:auto;font-size:18px;padding:16px 20px}
.odp-table{width:100%;border-collapse:collapse;background:#fff;border-radius:16px;overflow:hidden;color:#1b1b1b}.odp-table th,.odp-table td{padding:14px;border-bottom:1px solid rgb(0 0 0 / .08);text-align:left;font-size:16px}
.odp-table th{background:var(--m);color:var(--om)}.odp-guar{max-width:760px;margin:0 auto;text-align:center;border:2px dashed var(--m);border-radius:20px;padding:28px;background:#fff;color:#1b1b1b}
.odp-faq details{background:#fff;border:1px solid rgb(0 0 0 / .08);border-radius:14px;margin-bottom:10px;color:#1b1b1b}.odp-faq summary{cursor:pointer;padding:18px 20px;font-weight:700;list-style:none;display:flex;justify-content:space-between;gap:12px}
.odp-faq summary::after{content:"+";font-size:24px;line-height:1}.odp-faq details[open] summary::after{content:"−"}.odp-faq details>div{padding:0 20px 16px}.odp-faq summary::-webkit-details-marker{display:none}
.odp-cta{background:var(--m)!important;color:var(--om);text-align:center}.odp-cta h2{color:var(--om)}.odp-foot{background:#151515!important;color:#d6d6d6;font-size:14px;text-align:center;padding:28px 0 96px}
.odp-foot a{color:#fff;margin:0 8px}.odp-sticky{position:fixed;left:0;right:0;bottom:0;z-index:50;background:#fff;border-top:1px solid rgb(0 0 0 / .12);padding:10px 14px;display:flex;gap:12px;align-items:center;justify-content:space-between;color:#1b1b1b;font-weight:700;font-size:15px}
.odp-sticky .odp-btn{font-size:16px;padding:12px 18px;min-height:48px;box-shadow:none;white-space:nowrap}
.odp-empty{border:2px dashed rgb(0 0 0 / .22);border-radius:14px;padding:16px;margin:10px 16px;text-align:center;font-size:15px;opacity:.75;cursor:pointer}
@media(min-width:760px){.odp-hero .odp-w,.odp-two{grid-template-columns:1.1fr .9fr}.odp-g2{grid-template-columns:repeat(2,1fr)}.odp-g3{grid-template-columns:repeat(3,1fr)}.odp-g4{grid-template-columns:repeat(4,1fr)}.odp-sticky{display:none}.odp-foot{padding-bottom:28px}.odp-s{padding:72px 0}}
@media(prefers-reduced-motion:no-preference){.odp{scroll-behavior:smooth}}`;
}

export type RenderOpts = { query?: URLSearchParams; anchor?: string; base?: string; draft?: boolean };
const TRACK = /^(utm_[a-z]{2,12}|fbclid|gclid|ttclid)$/;

/** The checkout link of a package, with the visitor's ad labels carried over (utm_*, fbclid…). */
export function offerLink(url: string, query?: URLSearchParams) {
  if (!url || !query || !/^https:/.test(url)) return url || "#";
  try {
    const u = new URL(url);
    for (const [k, v] of query) if (TRACK.test(k) && v.length <= 300 && !u.searchParams.has(k)) u.searchParams.set(k, v);
    return u.href;
  } catch {
    return url;
  }
}

export function pageBody(doc: Doc, opts: RenderOpts = {}): string {
  const cur = doc.settings.currency;
  const A = opts.anchor || "oferti";
  const btn = (label: string, href = `#${A}`) => (label ? `<a class="odp-btn" href="${esc(href)}">${esc(label)}</a>` : "");
  const pay = doc.settings.payLine;
  const img = (src: string, alt: string) => (src ? `<img src="${esc(src.startsWith("/m/") ? (opts.base || "") + src : src)}" alt="${esc(alt)}" loading="lazy">` : "");
  const h2 = (t: string) => (t ? `<h2>${esc(t)}</h2>` : "");
  const cols = (n: number) => `odp-grid odp-g${Math.max(1, Math.min(4, n))}`;
  const wrap = (s: Section, cls: string, inner: string, tag = "section") => `<${tag} class="odp-s ${cls}" data-s="${s.id}" data-t="${s.type}"><div class="odp-w">${inner}</div></${tag}>`;
  const R: Record<string, (s: Section) => string> = {
    hero: (s) => wrap(s, "odp-hero", `<div>${s.eyebrow ? `<span class="odp-eye">${esc(s.eyebrow)}</span>` : ""}<h1>${esc(s.title)}</h1>${paras(s.text)}${
      s.bullets.length ? `<ul class="odp-ticks">${s.bullets.map((b: any) => `<li>${esc(b.text)}</li>`).join("")}</ul>` : ""
    }${btn(s.button)}${s.note || pay ? `<div class="odp-note">${esc(s.note || pay)}</div>` : ""}</div>${s.image ? `<div>${img(s.image, doc.product.name)}</div>` : ""}`, "header"),
    problem: (s) => wrap(s, "", `${h2(s.title)}<ul class="${cols(s.items.length)}">${s.items.map((i: any) => `<li class="odp-card odp-center"><b>${esc(i.text)}</b></li>`).join("")}</ul>`),
    how: (s) => wrap(s, "", `${h2(s.title)}<div class="${s.image ? "odp-two" : "odp-lead"}">${s.image ? `<div>${img(s.image, s.title)}</div>` : ""}<div>${paras(s.text)}</div></div>`),
    ingredients: (s) => wrap(s, "", `${h2(s.title)}<ul class="${cols(s.items.length)}">${s.items.map((i: any) => `<li class="odp-card"><h3>${esc(i.name)}</h3><p>${esc(i.text)}</p></li>`).join("")}</ul>`),
    benefits: (s) => wrap(s, "", `${h2(s.title)}<ul class="${cols(s.items.length)}">${s.items.map((i: any) => `<li class="odp-card"><h3>${esc(i.title)}</h3><p>${esc(i.text)}</p></li>`).join("")}</ul>`),
    steps: (s) => wrap(s, "", `${h2(s.title)}<div class="${s.image ? "odp-two" : "odp-lead"}" style="text-align:left"><ol class="odp-steps">${s.items.map((i: any) => `<li><span>${esc(i.text)}</span></li>`).join("")}</ol>${s.image ? `<div>${img(s.image, s.title)}</div>` : ""}</div>`),
    before_after: (s) => wrap(s, "", `${h2(s.title)}<div class="odp-grid odp-g2"><div class="odp-card"><h3>Преди</h3><ul>${s.before.map((i: any) => `<li>✗ ${esc(i.text)}</li>`).join("")}</ul></div><div class="odp-card"><h3>След</h3><ul class="odp-ticks">${s.after.map((i: any) => `<li>${esc(i.text)}</li>`).join("")}</ul></div></div>`),
    timeline: (s) => wrap(s, "", `${h2(s.title)}<ul class="${cols(s.items.length)}">${s.items.map((i: any) => `<li class="odp-card"><h3>${esc(i.when)}</h3><p>${esc(i.text)}</p></li>`).join("")}</ul>`),
    stats: (s) => wrap(s, "", `${h2(s.title)}<ul class="${cols(s.items.length)}">${s.items.map((i: any) => `<li class="odp-card odp-center odp-stat"><b>${esc(i.value)}</b>${esc(i.label)}</li>`).join("")}</ul>`),
    reviews: (s) => wrap(s, "", `${h2(s.title)}<div class="${cols(Math.min(3, s.items.length))}">${s.items.map((i: any) => `<blockquote class="odp-card odp-quote" style="margin:0">${paras(i.text)}${i.name ? `<footer>${esc(i.name)}</footer>` : ""}</blockquote>`).join("")}</div>`),
    offers: (s) => `<section class="odp-s" id="${A}" data-s="${s.id}" data-t="offers"><div class="odp-w">${h2(s.title)}${s.text ? `<div class="odp-lead">${paras(s.text)}</div>` : ""}<div class="${cols(Math.min(3, doc.offers.length))}" style="align-items:stretch">${doc.offers
      .map((o) => `<div class="odp-card odp-offer${o.best ? " best" : ""}">${o.best ? `<span class="odp-badge">Най-избиран</span>` : ""}<h3>${esc(o.name)}</h3>${img(o.image || doc.product.image, o.name)}${
        o.old && o.old > o.price ? `<div class="odp-old">${priceText(o.old, cur)}</div>` : ""
      }<div class="odp-price">${priceText(o.price, cur)}</div>${o.old && o.old > o.price ? `<div class="odp-save">Пестиш ${priceText(Math.round((o.old - o.price) * 100) / 100, cur)}</div>` : ""}${
        o.gift ? `<div class="odp-gift">🎁 ${esc(o.gift)}</div>` : ""
      }<a class="odp-btn" href="${esc(offerLink(o.url, opts.query))}">Поръчай ${esc(o.name)}</a>${o.note || pay ? `<div class="odp-note">${esc(o.note || pay)}</div>` : ""}</div>`)
      .join("")}</div></div></section>`,
    bonus: (s) => wrap(s, "", `${h2(s.title)}<ul class="${cols(s.items.length)}">${s.items.map((i: any) => `<li class="odp-card"><h3>🎁 ${esc(i.title)}</h3><p>${esc(i.text)}</p>${i.value ? `<p><b>${esc(i.value)}</b></p>` : ""}</li>`).join("")}</ul>`),
    compare: (s) => wrap(s, "", `${h2(s.title)}<table class="odp-table"><thead><tr><th></th><th>${esc(s.ours)}</th><th>${esc(s.theirs)}</th></tr></thead><tbody>${s.rows.map((r: any) => `<tr><td><b>${esc(r.label)}</b></td><td>✓ ${esc(r.ours)}</td><td>${esc(r.theirs)}</td></tr>`).join("")}</tbody></table>`),
    guarantee: (s) => wrap(s, "", `<div class="odp-guar"><h2>🛡️ ${esc(s.title)}</h2>${paras(s.text)}</div>`),
    shipping: (s) => wrap(s, "", `${h2(s.title)}<ul class="${cols(s.items.length)}">${s.items.map((i: any) => `<li class="odp-card odp-center"><h3>${esc(i.title)}</h3><p>${esc(i.text)}</p></li>`).join("")}</ul>`),
    about: (s) => wrap(s, "", `${h2(s.title)}<div class="${s.image ? "odp-two" : "odp-lead"}">${s.image ? `<div>${img(s.image, s.title)}</div>` : ""}<div>${paras(s.text)}</div></div>`),
    faq: (s) => wrap(s, "odp-faq", `${h2(s.title)}<div style="max-width:780px;margin:0 auto">${s.items.map((i: any) => `<details><summary>${esc(i.q)}</summary><div>${paras(i.a)}</div></details>`).join("")}</div>`),
    gallery: (s) => wrap(s, "", `${h2(s.title)}<div class="${cols(Math.min(4, s.items.length))}">${s.items.map((i: any) => img(i.image, i.alt)).join("")}</div>`),
    cta: (s) => wrap(s, "odp-cta", `${h2(s.title)}<div class="odp-lead">${paras(s.text)}</div>${btn(s.button)}${s.note || pay ? `<div class="odp-note">${esc(s.note || pay)}</div>` : ""}`),
    text: (s) => wrap(s, "", `${h2(s.title)}<div class="${s.image ? "odp-two" : "odp-lead"}">${s.image ? `<div>${img(s.image, s.title)}</div>` : ""}<div>${paras(s.text)}${s.button ? btn(s.button, s.link || `#${A}`) : ""}</div></div>`),
    footer: (s) => `<footer class="odp-s odp-foot" data-s="${s.id}" data-t="footer"><div class="odp-w">${paras(s.text)}${s.company ? `<p>${esc(s.company).replace(/\n/g, "<br>")}</p>` : ""}${
      s.links.length ? `<p>${s.links.filter((l: any) => l.label && l.url).map((l: any) => `<a href="${esc(l.url)}">${esc(l.label)}</a>`).join("")}</p>` : ""
    }</div></footer>`,
    sticky: (s) => `<div class="odp-sticky" data-s="${s.id}" data-t="sticky"><span>${esc(s.text)}</span>${btn(s.button || "Поръчай")}</div>`,
  };
  const empty = (s: Section) => (opts.draft ? `<div class="odp-empty" data-s="${s.id}" data-t="${s.type}">${esc(KIT[s.type].label)} – празна секция (клиентите не я виждат)</div>` : "");
  return `<div class="odp" lang="${esc(doc.settings.lang)}">${doc.sections.map((s) => (hasContent(s, doc) ? R[s.type](s) : empty(s))).join("")}</div>`;
}

/** The whole page as its own document (the address /s/<slug> and the preview in the editor). */
export function pageHtml(doc: Doc, opts: RenderOpts & { noindex?: boolean; banner?: string } = {}): string {
  const title = doc.settings.title || doc.product.name || "Страница";
  return `<!doctype html><html lang="${esc(doc.settings.lang)}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(title)}</title>${
    doc.settings.description ? `<meta name="description" content="${esc(doc.settings.description)}">` : ""
  }<meta property="og:title" content="${esc(title)}">${doc.product.image ? `<meta property="og:image" content="${esc(doc.product.image)}">` : ""}${
    opts.noindex ? `<meta name="robots" content="noindex, nofollow">` : ""
  }<style>html,body{margin:0}${pageCss(doc)}${opts.banner ? ".odp-draft{background:#111;color:#fff;font:600 14px/1.4 system-ui,sans-serif;text-align:center;padding:8px 12px}" : ""}</style></head><body>${
    opts.banner ? `<div class="odp-draft">${esc(opts.banner)}</div>` : ""
  }${pageBody(doc, opts)}</body></html>`;
}

/** One line for the shop's page (ConvertBuilder): the script puts the page in place of itself and carries the
 * visitor's ad labels (utm_*, fbclid…) over to the checkout links. `base` = the address of OrderDesk (for /m/ pictures). */
export function pageEmbed(doc: Doc, base = ""): string {
  const css = JSON.stringify(pageCss(doc)).replace(/</g, "\\u003c");
  const body = JSON.stringify(pageBody(doc, { anchor: "od-oferti", base })).replace(/</g, "\\u003c");
  return `(function(){var s=document.currentScript,d=document.createElement("div"),c=document.createElement("style");c.textContent=${css};d.innerHTML=${body};if(s&&s.parentNode){s.parentNode.insertBefore(c,s);s.parentNode.insertBefore(d,s)}else{document.head.appendChild(c);document.body.appendChild(d)}try{var q=new URLSearchParams(location.search),a=d.querySelectorAll('a.odp-btn[href^="https:"]');for(var i=0;i<a.length;i++){var u=new URL(a[i].href);q.forEach(function(v,k){if(/^(utm_[a-z]{2,12}|fbclid|gclid|ttclid)$/.test(k)&&v.length<=300&&!u.searchParams.has(k))u.searchParams.set(k,v)});a[i].href=u.href}}catch(e){}})();`;
}

/** What the editor needs to draw its forms and menus. */
export const kitForEditor = () => ({
  kinds: Object.fromEntries(Object.entries(KIT).map(([k, v]) => [k, v])),
  groups: GROUPS,
  palettes: PALETTES,
  fonts: Object.fromEntries(Object.entries(FONTS).map(([k, v]) => [k, v.name])),
  frameworks: FRAMEWORKS,
  tones: TONES,
  types: PAGE_TYPES,
});
