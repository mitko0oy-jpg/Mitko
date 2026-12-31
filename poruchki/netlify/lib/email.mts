// E-mail through Brevo (transactional API: https://developers.brevo.com/reference/sendtransacemail).
// The key is typed in Незавършени → Напомняния (kept encrypted) or set as BREVO_API_KEY (company 1).
import { getSetting, setSetting } from "./db.mts";
import { env, HttpError } from "./http.mts";
import { seal, unseal } from "./secret.mts";
import { cKey, companyId, ENV_COMPANY } from "./tenant.mts";
import { cardHtml, cardLabels, type MailCard } from "./mail-card.mts";

type Fetch = typeof fetch;
let fetchImpl: Fetch = (...a) => fetch(...a);
export function setEmailFetch(f: Fetch | null) {
  fetchImpl = f || ((...a) => fetch(...a));
}
const base = () => env("EMAIL_API_URL") || "https://api.brevo.com/v3";
const fail = (m: string) => new HttpError(400, "email", m);
// `contact` – the address customers write to („Имате въпроси? Пишете ни на …“ in every letter to a customer, and its reply-to).
type Stored = { sealed?: string; fromName?: string; fromEmail?: string; contact?: string; at?: string };
export const validEmail = (e: string) => /^[^\s@<>]{1,64}@[^\s@<>]{1,190}\.[a-z]{2,}$/i.test(e);

export async function emailSettings() {
  const s = (await getSetting<Stored>(cKey("email"))) || {};
  const own = companyId() === ENV_COMPANY;
  let key = own ? env("BREVO_API_KEY") || "" : "";
  let source: "app" | "env" | null = key ? "env" : null;
  if (s.sealed) {
    try {
      key = unseal<string>(s.sealed);
      source = "app";
    } catch {
      /* the env key stays */
    }
  }
  const fromEmail = s.fromEmail || (own ? env("EMAIL_FROM") : "") || "";
  const fromName = s.fromName || (own ? env("EMAIL_FROM_NAME") : "") || "";
  const contact = s.contact || (own ? env("EMAIL_CONTACT") : "") || "";
  return { key, source, fromEmail, fromName, contact: validEmail(contact) ? contact : "", configured: Boolean(key && fromEmail) };
}

async function call(key: string, path: string, init: RequestInit = {}) {
  const res = await fetchImpl(base() + path, {
    ...init,
    headers: { "api-key": key, Accept: "application/json", ...(init.body ? { "Content-Type": "application/json" } : {}), ...(init.headers || {}) },
    signal: AbortSignal.timeout(15000),
  });
  const data: any = await res.json().catch(() => null);
  // `upstream` – the mail service's own status: 400 = it refused this letter (a bad address); anything else is an
  // outage, a limit or the key – the caller may try the same letter again later.
  if (!res.ok) throw Object.assign(fail(`Имейл: ${res.status === 401 ? "ключът не е приет" : data?.message || `грешка ${res.status}`}`), { upstream: res.status });
  return data;
}

export async function saveEmailSettings(input: any) {
  const cur = (await getSetting<Stored>(cKey("email"))) || {};
  const next: Stored = { ...cur, at: new Date().toISOString() };
  if (typeof input?.key === "string" && input.key.trim()) {
    await call(input.key.trim(), "/account"); // a key that works
    next.sealed = seal(input.key.trim());
  }
  if (input?.removeKey === true) delete next.sealed;
  if (typeof input?.fromEmail === "string") {
    const e = input.fromEmail.trim().toLowerCase();
    if (e && !validEmail(e)) throw fail("Провери имейла на подателя.");
    next.fromEmail = e;
  }
  if (typeof input?.fromName === "string") next.fromName = input.fromName.trim().slice(0, 60);
  if (typeof input?.contact === "string") {
    const c = input.contact.trim().toLowerCase();
    if (c && !validEmail(c)) throw fail("Провери имейла за въпроси от клиентите.");
    next.contact = c;
  }
  await setSetting(cKey("email"), next);
  const s = await emailSettings();
  return { source: s.source, fromEmail: s.fromEmail, fromName: s.fromName, contact: s.contact, configured: s.configured };
}

const html = (text: string) =>
  `<div style="font-family:Arial,sans-serif;font-size:15px;line-height:1.5;color:#1f2933">${text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/(https?:\/\/[^\s<]+)/g, '<a href="$1">$1</a>')
    .replace(/\n/g, "<br>")}</div>`;

export type Attachment = { name: string; content: string }; // content in base64

// `pixel` – the address of a 1×1 picture added to the HTML of the letter (cart reminders: was the letter opened).
// `card` – a letter to a customer: it is shown as the shop's card (`mail-card.mts`), carries „Имате въпроси? Пишете ни на …“
// and answers go to that address. Letters without it (invoices, the accountant) stay as they were.
export async function sendEmail(m: { to: string; name?: string; subject: string; text: string; footer?: string; html?: string; cc?: string[]; attachments?: Attachment[]; pixel?: string; fromName?: string; card?: MailCard; replyTo?: string }) {
  const cfg = await emailSettings();
  if (!cfg.configured) throw fail("Имейлът не е свързан. Добави ключ от Brevo и подател в Незавършени → Напомняния.");
  if (!validEmail(m.to)) throw fail("Невалиден имейл.");
  const contact = m.card ? cfg.contact : "";
  const body = contact ? `${m.text}\n\n${cardLabels(m.card!.lang).questions} ${contact}` : m.text;
  const text = m.footer ? `${body}\n\n—\n${m.footer}` : body;
  const pixel = m.pixel && /^https?:\/\/[A-Za-z0-9.:\/_-]+$/.test(m.pixel) ? m.pixel : "";
  const replyTo = m.replyTo && validEmail(m.replyTo) ? m.replyTo : contact;
  const d = await call(cfg.key, "/smtp/email", {
    method: "POST",
    body: JSON.stringify({
      // `fromName` – the name the customer sees for this letter (the shop), instead of the firm's.
      sender: { email: cfg.fromEmail, ...(m.fromName || cfg.fromName ? { name: (m.fromName || cfg.fromName).slice(0, 70) } : {}) },
      to: [{ email: m.to, ...(m.name ? { name: m.name } : {}) }],
      ...(m.cc && m.cc.filter((e) => validEmail(e) && e !== m.to).length ? { cc: [...new Set(m.cc.filter((e) => validEmail(e) && e !== m.to))].map((email) => ({ email })) } : {}),
      subject: m.subject.slice(0, 200),
      textContent: text,
      ...(replyTo ? { replyTo: { email: replyTo } } : {}),
      htmlContent:
        !m.html && m.card
          ? cardHtml(m.text, m.card, { footer: m.footer, contact, pixel })
          : (m.html || html(text)) + (pixel ? `<img src="${pixel}" width="1" height="1" alt="" style="border:0;width:1px;height:1px">` : ""),
      ...(m.attachments && m.attachments.length ? { attachment: m.attachments } : {}),
    }),
  });
  return { id: String(d?.messageId || "") };
}
