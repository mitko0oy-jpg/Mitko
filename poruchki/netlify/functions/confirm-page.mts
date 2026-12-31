// The page behind the customer's link: /o/<16 characters>. No login, no scripts, no analytics.
// GET only shows – mail programs and antivirus open links by themselves; the answer is a POST from the button.
import type { Config } from "@netlify/functions";
import { createHash } from "node:crypto";
import { answerLink, CLIENT_REASONS, markOpened, publicOrder, type PublicOrder } from "../lib/confirm-link.mts";
import { hit } from "../lib/db.mts";
import { clientIp } from "../lib/http.mts";

const esc = (t: unknown) => String(t ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const headers = {
  "content-type": "text/html; charset=utf-8",
  "cache-control": "private, no-store, max-age=0",
  "referrer-policy": "no-referrer",
  "x-robots-tag": "noindex, nofollow, noarchive",
  "x-content-type-options": "nosniff",
  "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
};
const CSS = `*{box-sizing:border-box}body{margin:0;background:#f4f6f9;color:#111827;font:18px/1.5 system-ui,-apple-system,"Segoe UI",sans-serif;min-height:100vh;display:grid;place-items:center;padding:16px}
main{background:#fff;border-radius:18px;padding:26px 22px;width:100%;max-width:460px;box-shadow:0 2px 12px rgb(0 0 0/.07)}h1{font-size:25px;line-height:1.25;margin:0 0 10px}p{margin:0 0 14px}
ul{list-style:none;margin:0 0 6px;padding:0;border-top:1px solid #e5e7eb}li{display:flex;justify-content:space-between;gap:14px;padding:10px 0;border-bottom:1px solid #e5e7eb}li span:last-child{white-space:nowrap}
.sum{display:flex;justify-content:space-between;font-size:21px;font-weight:700;margin:12px 0 20px}.m{color:#4b5563;font-size:16px}
button,.b{display:block;width:100%;min-height:56px;border-radius:14px;border:0;font-family:inherit;font-weight:600;font-size:19px;line-height:1.2;padding:16px;text-align:center;text-decoration:none;cursor:pointer}
.y{background:#15803d;color:#fff}.n{background:#fff;color:#b91c1c;border:2px solid #fecaca;margin-top:12px}.back{background:#fff;color:#111827;border:2px solid #d1d5db;margin-top:12px}
button:focus-visible,.b:focus-visible,input:focus-visible{outline:3px solid #2563eb;outline-offset:2px}label{display:flex;gap:12px;align-items:center;min-height:48px;border-bottom:1px solid #e5e7eb}input{width:22px;height:22px;flex:none}fieldset{border:0;margin:0 0 20px;padding:0}`;
const page = (title: string, inner: string, status = 200, head = false) =>
  new Response(head ? null : `<!doctype html><html lang="bg"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(title)}</title><style>${CSS}</style></head><body><main>${inner}</main></body></html>`, { status, headers });

const summary = (p: PublicOrder) =>
  `<ul>${p.items.map((i) => `<li><span>${esc(i.name)}</span><span>${i.qty} бр.</span></li>`).join("")}</ul><div class="sum"><span>За плащане</span><span>${esc(p.total)}</span></div>`;
const hello = (p: PublicOrder) => (p.name ? `Здравейте, ${esc(p.name)}!` : "Здравейте!");

function show(p: PublicOrder, token: string, refuse: boolean, head: boolean) {
  const about = `Поръчка № ${esc(p.no)} от ${esc(p.shop)}`;
  if (p.state === "confirmed") return page("Поръчката е потвърдена", `<h1>Поръчката е потвърдена</h1><p>${about}. Благодарим Ви! Ще я подготвим за изпращане.</p>${summary(p)}`, 200, head);
  if (p.state === "canceled") return page("Поръчката е отказана", `<h1>Поръчката е отказана</h1><p>${about} няма да бъде изпратена. Ако е станала грешка, отговорете на имейла от нас.</p>`, 200, head);
  if (p.state === "sent") return page("Поръчката вече е обработена", `<h1>Поръчката вече е обработена</h1><p>${about} е приета или изпратена. Не е нужно да правите нищо.</p>`, 200, head);
  if (p.state !== "open") return page("Поръчката се преглежда", `<h1>Поръчката се преглежда</h1><p>${about} се преглежда от екипа на магазина. Ще се свържем с Вас.</p>`, 200, head);
  if (refuse)
    return page(
      "Отказ на поръчката",
      `<h1>Да откажем ли поръчката?</h1><p>${about}. Ако искате, кажете ни защо:</p>
      <form method="post" action="/o/${token}"><input type="hidden" name="answer" value="no"><fieldset>${CLIENT_REASONS.map((r) => `<label><input type="radio" name="reason" value="${esc(r)}">${esc(r)}</label>`).join("")}</fieldset>
      <button class="n">Да, откажи поръчката</button></form><a class="b back" href="/o/${token}">Назад</a>`,
      200,
      head,
    );
  return page(
    "Потвърдете поръчката си",
    `<h1>${hello(p)}</h1><p>${about}. Плащате при получаване.</p>${summary(p)}
    <form method="post" action="/o/${token}"><input type="hidden" name="answer" value="yes"><button class="y">Потвърждавам поръчката</button></form>
    <a class="b n" href="/o/${token}?otkaz=1">Отказвам я</a>`,
    200,
    head,
  );
}

export default async (req: Request, ctx: any) => {
  const head = req.method === "HEAD";
  const url = new URL(req.url);
  const token = /^\/o\/([A-Za-z0-9]{16})\/?$/.exec(url.pathname)?.[1] || "";
  const missing = () => page("Линкът не е валиден", `<h1>Линкът не е валиден</h1><p>Изтекъл е или е непълен. Отворете го пак от последния имейл или пишете на магазина.</p>`, 404, head);
  if (!["GET", "HEAD", "POST"].includes(req.method)) return page("Грешка", "<h1>Неподдържана заявка</h1>", 405);
  if (!token) return missing();
  try {
    const key = createHash("sha256").update(clientIp(req, ctx)).digest("hex").slice(0, 24);
    if (!(await hit(`confirm-page:${key}`, 60, 60))) return page("Опитайте след малко", "<h1>Опитайте пак след минута</h1>", 429, head);
    if (req.method === "POST") {
      const text = await req.text();
      const form = new URLSearchParams(text.slice(0, 2000));
      const answer = form.get("answer");
      if (answer !== "yes" && answer !== "no") return page("Грешка", "<h1>Опитайте пак от линка</h1>", 400);
      const p = await answerLink(token, answer, form.get("reason") || "");
      return p ? show(p, token, false, false) : missing();
    }
    const p = await publicOrder(token);
    if (!p) return missing();
    if (!head) await markOpened(token);
    return show(p, token, url.searchParams.get("otkaz") === "1", head);
  } catch (e: any) {
    console.error("confirm page", e?.message || e);
    return page("Опитайте след малко", "<h1>Нещо се обърка</h1><p>Опитайте пак след малко.</p>", 503, head);
  }
};

export const config: Config = { path: "/o/*" };
