// Builds netlify/lib/master-catalog.mts – the list of OrderDesk's API for the master MCP tool `api_endpoints`:
// for every function in netlify/functions its paths, what it does (its first comment) and the routes the pages call.
// Run after adding or changing a function:  node scripts/master-catalog.mjs   (the test checks every function is listed)
import { readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const fnDir = path.join(root, "netlify/functions");

// Functions without a comment at the top.
const MANUAL = {
  auth: "Вход, изход, първи вход и кой е влязъл (GET /api/auth/me).",
  orders: "Поръчките: списък с филтри (GET /api/orders), една поръчка (GET /api/orders/:id), действия по поръчка (POST /api/orders/:id/<действие>: confirm, unconfirm, note, edit, contact, stage, cancel-order, uncancel-order, archive, not-duplicate, ai-call, sms …), нова поръчка, Excel, запазени филтри, търсене на клиент, внос от Middleware.",
  products: "Продуктите на магазините (за корекция и нова поръчка).",
  invoices: "Фактури, кредитни известия и проформи: списък, чернова от поръчка, издаване, PDF, изпращане по имейл, анулиране, настройки, Excel.",
  acc: "Счетоводство (само собственикът): печалба, продажби, разходи, банка, НАП файлове и писмото до счетоводителката, настройки, импорт.",
  stats: "Таблото: обобщение, табло по период, звънчето (alerts).",
  settings: "Общи настройки: обновяване и история на поръчките, webhooks, дублирани поръчки, SMS (токен, подател, шаблони, автоматични), товарителници (подател), автоматизация.",
  shops: "Магазините в ConvertBuilder: списък, нов, промяна (име, пазар, валута), спиране, теглене на поръчките.",
  waybills: "Товарителници Спиди и Еконт: цена, създаване, масово, етикети (PDF), анулиране, пренасочване, куриерите (достъп, изпращане), профили на подателя.",
  stock: "Склад: продукти, доставни цени, броене, доставки, брак, връзки с продуктите от поръчките, Excel.",
  sms: "SMS към клиент по поръчка и пробен SMS (SMSAPI).",
};

const files = (await readdir(fnDir)).filter((f) => f.endsWith(".mts")).sort();
const fns = [];
for (const f of files) {
  const name = f.replace(/\.mts$/, "");
  const src = await readFile(path.join(fnDir, f), "utf8");
  const cfg = /config\s*:\s*Config\s*=\s*\{([\s\S]*?)\};/.exec(src)?.[1] || "";
  const paths = [...(/path\s*:\s*(\[[^\]]*\]|"[^"]*")/.exec(cfg)?.[1] || "").matchAll(/"([^"]+)"/g)].map((m) => m[1]);
  const schedule = /schedule\s*:\s*"([^"]+)"/.exec(cfg)?.[1] || "";
  const lead = [];
  for (const line of src.split("\n")) {
    if (/^\s*\/\//.test(line)) lead.push(line.replace(/^\s*\/\/\s?/, "").trim());
    else if (line.trim() === "" && !lead.length) continue;
    else break;
  }
  fns.push({ name, paths, schedule, about: (MANUAL[name] || lead.join(" ")).replace(/\s+/g, " ").slice(0, 900), routes: new Set() });
}

// The routes the pages call: "/api/..." in public/**/*.js and *.html (template parts become :x).
async function walk(dir) {
  const out = [];
  for (const e of await readdir(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...(await walk(p)));
    else if (/\.(js|html)$/.test(e.name)) out.push(p);
  }
  return out;
}
const under = (p, pattern) => (pattern.endsWith("/*") ? p.startsWith(pattern.slice(0, -1)) || p === pattern.slice(0, -2) : p === pattern);
for (const file of await walk(path.join(root, "public"))) {
  const src = await readFile(file, "utf8");
  for (const m of src.matchAll(/["'`](\/api\/[A-Za-z0-9_\-/.${}():+?=&]*)/g)) {
    let r = m[1].replace(/\$\{[^}]*\}/g, ":x").replace(/\?.*$/, "").replace(/\/+$/, "");
    r = r.replace(/[^A-Za-z0-9_\-/:.]/g, "");
    if (r.length < 6) continue;
    const fn = fns.find((f) => f.paths.some((p) => under(r, p)));
    if (fn) fn.routes.add(r);
  }
}

const catalog = fns.map((f) => ({ fn: f.name, paths: f.paths, ...(f.schedule ? { schedule: f.schedule } : {}), about: f.about, routes: [...f.routes].sort().slice(0, 60) }));
const out = `// Генерирано от scripts/master-catalog.mjs – не пипай на ръка. Списъкът с API-то за инструмента api_endpoints на мастър достъпа.
export const CATALOG: { fn: string; paths: string[]; schedule?: string; about: string; routes: string[] }[] = ${JSON.stringify(catalog, null, 1)};
`;
await writeFile(path.join(root, "netlify/lib/master-catalog.mts"), out);
console.log(`${catalog.length} functions, ${catalog.reduce((n, c) => n + c.routes.length, 0)} routes`);
