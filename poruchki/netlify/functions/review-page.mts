// Страницата за отзив зад линка от имейла: /r/<16 знака>. Без вход, без скриптове, без проследяване.
// GET само показва (пощите и антивирусите отварят линковете сами); отзивът е POST от бутона – веднъж на поръчка.
import type { Config } from "@netlify/functions";
import { createHash } from "node:crypto";
import { hit } from "../lib/db.mts";
import { clientIp } from "../lib/http.mts";
import { answerReview, publicReview, REVIEW_UI, type PublicReview } from "../lib/reviews.mts";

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
main{background:#fff;border-radius:18px;padding:26px 22px;width:100%;max-width:480px;box-shadow:0 2px 12px rgb(0 0 0/.07)}h1{font-size:25px;line-height:1.25;margin:0 0 10px}p{margin:0 0 12px}
ul{margin:0 0 18px;padding:0 0 0 20px}li{margin:2px 0}.m{color:#4b5563;font-size:16px}.err{color:#b91c1c;font-weight:600}
fieldset{border:0;margin:0 0 18px;padding:0}legend{font-weight:700;padding:0;margin-bottom:6px}
.r{display:flex;gap:12px;align-items:center;min-height:48px;border-bottom:1px solid #e5e7eb;cursor:pointer}.r span{color:#d97706;letter-spacing:2px;font-size:22px}.r b{font-weight:600;min-width:14px}
input[type=radio],input[type=checkbox]{width:22px;height:22px;flex:none}label.t{display:block;font-weight:700;margin-bottom:6px}
textarea{width:100%;min-height:120px;font:inherit;border:1px solid #d1d5db;border-radius:12px;padding:10px 12px;margin-bottom:16px}
.c{display:flex;gap:12px;align-items:flex-start;margin-bottom:20px;font-size:16px}.c input{margin-top:2px}
button{display:block;width:100%;min-height:56px;border-radius:14px;border:0;font-family:inherit;font-weight:600;font-size:19px;line-height:1.2;padding:16px;background:#15803d;color:#fff;cursor:pointer}
button:focus-visible,input:focus-visible,textarea:focus-visible{outline:3px solid #2563eb;outline-offset:2px}`;
const page = (lang: string, title: string, inner: string, status = 200, head = false) =>
  new Response(head ? null : `<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(title)}</title><style>${CSS}</style></head><body><main>${inner}</main></body></html>`, { status, headers });

function form(p: PublicReview, token: string, error: string, status: number, head: boolean) {
  const ui = REVIEW_UI[p.lang];
  const stars = [5, 4, 3, 2, 1].map((n) => `<label class="r"><input type="radio" name="rating" value="${n}" required><b>${n}</b><span aria-hidden="true">${"★".repeat(n)}${"☆".repeat(5 - n)}</span></label>`).join("");
  return page(
    p.lang,
    ui.title,
    `<h1>${esc(ui.title)}</h1>${p.name ? `<p>${esc(p.name)},</p>` : ""}<p class="m">${esc(ui.intro.replace("{магазин}", p.shop))}</p>
    <ul>${p.items.map((i) => `<li>${esc(i)}</li>`).join("")}</ul>${error ? `<p class="err" role="alert">${esc(error)}</p>` : ""}
    <form method="post" action="/r/${token}"><fieldset><legend>${esc(ui.rate)}</legend>${stars}</fieldset>
    <label class="t" for="t">${esc(ui.text)}</label><textarea id="t" name="text" maxlength="1000"></textarea>
    <label class="c"><input type="checkbox" name="publish"><span>${esc(ui.consent)}</span></label>
    <button>${esc(ui.send)}</button></form>`,
    status,
    head,
  );
}
const done = (p: PublicReview, already: boolean, head: boolean) => {
  const ui = REVIEW_UI[p.lang];
  return page(p.lang, ui.thanksTitle, `<h1>${esc(ui.thanksTitle)}</h1><p>${esc(already ? ui.already : ui.thanks)}</p>`, 200, head);
};

export default async (req: Request, ctx: any) => {
  const head = req.method === "HEAD";
  const bg = REVIEW_UI.bg;
  const token = /^\/r\/([A-Za-z0-9]{16})\/?$/.exec(new URL(req.url).pathname)?.[1] || "";
  const missing = () => page("bg", bg.invalidTitle, `<h1>${esc(bg.invalidTitle)}</h1><p>${esc(bg.invalid)}</p>`, 404, head);
  if (!["GET", "HEAD", "POST"].includes(req.method)) return page("bg", bg.invalidTitle, `<h1>${esc(bg.invalidTitle)}</h1>`, 405);
  if (!token) return missing();
  try {
    const key = createHash("sha256").update(clientIp(req, ctx)).digest("hex").slice(0, 24);
    if (!(await hit(`review-page:${key}`, 60, 60))) return page("bg", bg.wait, `<h1>${esc(bg.wait)}</h1>`, 429, head);
    if (req.method === "POST") {
      const f = new URLSearchParams((await req.text()).slice(0, 12000));
      const a = await answerReview(token, { rating: f.get("rating"), text: f.get("text") || "", publish: f.get("publish") === "on" });
      if (!a) return missing();
      if (a.result === "bad") return form(a.review, token, REVIEW_UI[a.review.lang].needRating, 400, false);
      return done(a.review, a.result === "already", false);
    }
    const p = await publicReview(token);
    if (!p) return missing();
    return p.state === "answered" ? done(p, true, head) : form(p, token, "", 200, head);
  } catch (e: any) {
    console.error("review page", e?.message || e);
    return page("bg", bg.wait, `<h1>${esc(bg.wait)}</h1>`, 503, head);
  }
};

export const config: Config = { path: "/r/*" };
