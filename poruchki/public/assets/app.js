// Shared helpers for every page.

export const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

// Only retry reads that cannot trigger a sync, a charge or an outgoing communication.
const safeRead = /^\/api\/(?:orders(?:\/\d+)?|klienti|leads|stock|stats\/summary|live|pat|calls\/stats|acc\/(?:months|profit|profit-meta|report)|shops|onboarding\/entry)(?:\?|$)/;
let incident;
const rememberFailure = (check, status=0) => { incident={check,status,at:Date.now()}; };
export async function api(path, { method = "GET", body } = {}) {
  const load = () => fetch(path, {
    method,
    credentials: "same-origin",
    headers: body !== undefined ? { "content-type": "application/json" } : {},
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  let res = await load();
  if (method === "GET" && safeRead.test(path) && [502,503,504].includes(res.status)) {
    await new Promise(resolve=>setTimeout(resolve,350));
    res = await load();
  }
  if(res.status >= 500 && !path.startsWith("/api/onboarding/support"))rememberFailure("server",res.status);
  let data = null;
  try {
    data = await res.json();
  } catch {
    data = null;
  }
  if (res.status === 401 && !path.startsWith("/api/auth/")) {
    location.href = "/vhod/?next=" + encodeURIComponent(location.pathname + location.search);
    throw new Error("Влез в профила си.");
  }
  if (!res.ok) throw new Error((data && data.message) || "Нещо се обърка. Опитай пак.");
  return data;
}

const money0 = new Intl.NumberFormat("bg-BG", { style: "currency", currency: "EUR", maximumFractionDigits: 0 });
const money2 = new Intl.NumberFormat("bg-BG", { style: "currency", currency: "EUR", minimumFractionDigits: 2, maximumFractionDigits: 2 });
/** 1 234 € for big sums, 23,40 € for small ones. */
export const eur = (n, exact = false) => (exact || Math.abs(n) < 1000 ? money2 : money0).format(Number(n) || 0);
export const eur0 = (n) => money0.format(Number(n) || 0);
export const money = (n, cur) => {
  if (!cur || cur === "EUR") return money2.format(Number(n) || 0);
  return new Intl.NumberFormat("bg-BG", { style: "currency", currency: cur, maximumFractionDigits: cur === "HUF" ? 0 : 2 }).format(Number(n) || 0);
};

// The new countries (Чехия, Полша, Румъния – CZK, PLN, RON): OrderDesk shows their orders in euro, by the rate of the
// order's day (Митко, 04.12.2026). The customer still pays in the shop's currency – the courier, the SMS and the chat
// keep it. Hungary (HUF) stays as it was.
export const EURO_SHOWN = new Set(["CZK", "PLN", "RON"]);
/** Units of the order's currency for 1 € (its `fx`, else total / total_eur); null when not known. */
function fxOf(o) {
  const f = Number(o?.fx);
  if (f > 0) return f;
  const t = Number(o?.total);
  const e = Number(o?.total_eur);
  return t > 0 && e > 0 ? t / e : null;
}
/** Shown in euro instead of the order's own currency? */
export const inEuro = (o) => EURO_SHOWN.has(o?.currency) && fxOf(o) !== null;
/** An amount of an order as OrderDesk shows it: in euro for the new countries, otherwise in the order's currency. */
export function orderMoney(o, n) {
  return inEuro(o) ? money2.format((Number(n) || 0) / fxOf(o)) : money(n, o?.currency || "EUR");
}
export const num = (n) => new Intl.NumberFormat("bg-BG").format(Number(n) || 0);

// Sets „по избор“ (e.g. „Комплект 3 кутии лепенки по избор“ on zdravets.eu): the set line carries the
// price and every chosen box follows it as a 0 € line „… (в комплект)“ – the Black Friday gift box too.
// inSet(line) tells such a box; setBoxes(lines) gives, per index of a set line, how many boxes it holds.
export const inSet = (l) => /\(в комплект/i.test(String(l?.name || ""));
export function setBoxes(lines) {
  const out = {};
  let head = -1;
  (lines || []).forEach((l, i) => {
    if (inSet(l)) {
      if (head >= 0) out[head] = (out[head] || 0) + (Number(l.qty) || 0);
    } else head = /^комплект/i.test(String(l?.name || "").trim()) ? i : -1;
  });
  return out;
}
export const boxesText = (n) => `общо ${n} ${n === 1 ? "кутия" : "кутии"} в комплекта`;
export const pct = (x) => (x == null ? "–" : `${String(x).replace(".", ",")}%`);

export const STAGES = {
  abandoned: { label: "Изоставени", hint: "написаха данните си във формата, но не поръчаха" },
  new: { label: "Нови", hint: "още не са изпратени" },
  duplicate: { label: "Дублирани", hint: "същият клиент поръча пак скоро – задържани за преглед" },
  prepared: { label: "Изготвени", hint: "товарителница, куриерът още не я е взел" },
  shipped: { label: "Изпратени", hint: "на път към клиента" },
  at_office: { label: "В офис", hint: "чакат клиента в офис или автомат" },
  delivered: { label: "Взети", hint: "клиентът е платил" },
  returned: { label: "Върнати", hint: "непотърсени и отказани" },
  canceled: { label: "Отказани", hint: "преди изпращане" },
  archived: { label: "Архивирани", hint: "без друга информация" },
};
export const ONE = { abandoned: "Изоставена", new: "Нова", duplicate: "Дублирана", prepared: "Изготвена", shipped: "Изпратена", at_office: "В офис", delivered: "Взета", returned: "Върната", canceled: "Отказана", archived: "Архивирана" };
export const STAGE_ORDER = ["abandoned", "new", "duplicate", "prepared", "shipped", "at_office", "delivered", "returned", "canceled", "archived"];
export const COURIER = { speedy: "Спиди", econt: "Еконт", gls: "GLS", boxnow: "BOX NOW", sameday: "Sameday" };
// Courier marks (drawn here): Speedy – a red parcel cube, Econt – a blue E.
export const CMARK = {
  speedy: `<svg class="clogo" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.5l8.5 4.8L12 12 3.5 7.3z" fill="#f04a3e"/><path d="M3.5 7.3L12 12v9.5l-8.5-4.8z" fill="#d42a20"/><path d="M20.5 7.3L12 12v9.5l8.5-4.8z" fill="#a8180f"/><path d="M7.6 4.9l8.6 4.8" stroke="#fff" stroke-width="1.3" opacity=".85"/></svg>`,
  econt: `<svg class="clogo" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="11" fill="#1f3c88"/><path d="M8 6.5h8.2v2.6H11v1.7h4.4v2.5H11v1.8h5.3v2.6H8z" fill="#fff"/></svg>`,
};

// ---- dates (Sofia) ----
const dayFmt = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Sofia", year: "numeric", month: "2-digit", day: "2-digit" });
export const today = () => dayFmt.format(new Date());
/** Which day the parcel has been waiting at the office/automat (the arrival day is day 1), 0 when it is not waiting. */
export function officeDay(o) {
  if (o?.parcel_status !== "at_office" || !o.office_since) return 0;
  const from = Date.parse(dayFmt.format(new Date(o.office_since)) + "T12:00:00Z");
  const to = Date.parse(today() + "T12:00:00Z");
  return Math.max(1, Math.round((to - from) / 86400000) + 1);
}
/** "Ден 6 в офиса" – amber from the 5th day, red from the 7th (the couriers send it back after about a week). */
export function officeBadge(o) {
  const d = officeDay(o);
  if (!d) return "";
  const cls = d >= 7 ? "late" : d >= 5 ? "soon" : "";
  const tip = `В офиса от ${dt.format(new Date(o.office_since))}${d >= 5 ? " – куриерът връща пратката след около 7 дни" : ""}`;
  return `<span class="oday ${cls}" title="${esc(tip)}">${d >= 7 ? `Ден ${d} · връща се` : `Ден ${d} в офиса`}</span>`;
}
export function addDays(day, n) {
  const d = new Date(day + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
export function periods() {
  const t = today();
  const dow = (new Date(t + "T12:00:00Z").getUTCDay() + 6) % 7;
  const week = addDays(t, -dow);
  const month = t.slice(0, 8) + "01";
  const lmEnd = addDays(month, -1);
  return {
    today: { label: "Днес", from: t, to: t },
    yesterday: { label: "Вчера", from: addDays(t, -1), to: addDays(t, -1) },
    week: { label: "Тази седмица", from: week, to: t },
    lastWeek: { label: "Миналата седмица", from: addDays(week, -7), to: addDays(week, -1) },
    month: { label: "Този месец", from: month, to: t },
    lastMonth: { label: "Миналия месец", from: lmEnd.slice(0, 8) + "01", to: lmEnd },
    d30: { label: "30 дни", from: addDays(t, -29), to: t },
  };
}
const shortDate = new Intl.DateTimeFormat("bg-BG", { day: "numeric", month: "short", timeZone: "UTC" });
const weekday = new Intl.DateTimeFormat("bg-BG", { weekday: "short", timeZone: "UTC" });
export const dayLabel = (day) => shortDate.format(new Date(day + "T12:00:00Z"));
export const dayLong = (day) => `${weekday.format(new Date(day + "T12:00:00Z"))}, ${dayLabel(day)}`;
export const rangeLabel = (from, to) => (from === to ? dayLong(from) : `${dayLabel(from)} – ${dayLabel(to)}`);
const dt = new Intl.DateTimeFormat("bg-BG", { timeZone: "Europe/Sofia", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
export const when = (iso) => (iso ? dt.format(new Date(iso)) : "–");
export function ago(iso) {
  if (!iso) return "никога";
  const m = Math.round((Date.now() - Date.parse(iso)) / 60000);
  if (m < 1) return "току-що";
  if (m < 60) return `преди ${m} мин`;
  const h = Math.round(m / 60);
  if (h < 24) return `преди ${h} ч`;
  return when(iso);
}

// ---- top bar ----
const THEMES = [
  ["auto", "Тема: като на устройството", `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="12" cy="12" r="8"/><path d="M12 4a8 8 0 0 1 0 16z" fill="currentColor"/></svg>`],
  ["light", "Тема: светла", `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>`],
  ["dark", "Тема: тъмна", `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/></svg>`],
];

function savedTheme() {
  try {
    const t = localStorage.getItem("theme");
    return t === "light" || t === "dark" ? t : "auto";
  } catch {
    return "auto";
  }
}

/** Light → dark → like the device: one button, remembered on this device. */
function themeButton(btn) {
  const draw = () => {
    const [, label, icon] = THEMES.find(([k]) => k === savedTheme());
    btn.innerHTML = icon;
    btn.title = `${label} (смени)`;
    btn.setAttribute("aria-label", `${label}. Смени темата`);
  };
  btn.onclick = () => {
    const i = THEMES.findIndex(([k]) => k === savedTheme());
    const next = THEMES[(i + 1) % THEMES.length][0];
    try {
      if (next === "auto") localStorage.removeItem("theme");
      else localStorage.setItem("theme", next);
    } catch {
      /* private mode: only for this page */
    }
    if (next === "auto") document.documentElement.removeAttribute("data-theme");
    else document.documentElement.setAttribute("data-theme", next);
    window.odThemeColor?.();
    draw();
  };
  draw();
}

const I = (d, extra = "") => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" ${extra}>${d}</svg>`;
export const ICONS = {
  guide: I('<path d="M12 6C9 4 5 4 2 5v14c3-1 7-1 10 1 3-2 7-2 10-1V5c-3-1-7-1-10 1zm0 0v14"/>'),
  home: I('<path d="M3 11l9-7 9 7"/><path d="M5 10v10h14V10"/>'),
  cart: I('<circle cx="9" cy="20" r="1.5"/><circle cx="18" cy="20" r="1.5"/><path d="M2 3h3l2.5 12h11.5l2-8H6.2"/>'),
  live: I('<circle cx="12" cy="12" r="2.5"/><path d="M7.8 7.8a6 6 0 0 0 0 8.4M16.2 7.8a6 6 0 0 1 0 8.4M4.9 4.9a10 10 0 0 0 0 14.2M19.1 4.9a10 10 0 0 1 0 14.2"/>'),
  hourglass: I('<path d="M6 3h12M6 21h12M7 3c0 5 10 5 10 9s-10 4-10 9M17 3c0 5-10 5-10 9s10 4 10 9"/>'),
  print: I('<path d="M6 9V3h12v6M6 18H4a1 1 0 0 1-1-1v-6a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v6a1 1 0 0 1-1 1h-2M7 14h10v7H7z"/>'),
  ledger: I('<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 7h8M8 11h8M8 15h3M14 15h2"/>'),
  receipt: I('<path d="M6 3h12v18l-3-2-3 2-3-2-3 2z"/><path d="M9 8h6M9 12h6M9 16h3"/>'),
  box: I('<path d="M21 8l-9-5-9 5v8l9 5 9-5z"/><path d="M3 8l9 5 9-5M12 13v8"/>'),
  store: I('<path d="M3 9l1.5-5h15L21 9M3 9h18M3 9v1a3 3 0 0 0 6 0 3 3 0 0 0 6 0 3 3 0 0 0 6 0V9M5 13v8h14v-8"/>'),
  truck: I('<path d="M2 6h11v10H2zM13 10h4l4 4v2h-8"/><circle cx="6" cy="18" r="2"/><circle cx="17" cy="18" r="2"/>'),
  chat: I('<path d="M21 12a8 8 0 0 1-11.6 7.1L4 20.5l1.4-4.7A8 8 0 1 1 21 12z"/>'),
  bubble: I('<path d="M4 5h16v11H9l-5 4z"/><path d="M8 9.5h8M8 12.5h5"/>'),
  phone: I('<path d="M5 3.5h3.2l1.6 4.3-2.2 1.4a11.5 11.5 0 0 0 5.2 5.2l1.4-2.2 4.3 1.6v3.2a1.8 1.8 0 0 1-2 1.8A16.5 16.5 0 0 1 3.2 5.5 1.8 1.8 0 0 1 5 3.5z"/><path d="M15 3.5a5.5 5.5 0 0 1 5.5 5.5M15 7a2 2 0 0 1 2 2"/>'),
  chart: I('<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>'),
  target: I('<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.5"/><path d="M12 3v3M21 12h-3"/>'),
  route: I('<circle cx="6" cy="19" r="2"/><circle cx="18" cy="5" r="2"/><path d="M8 19h8.5a3.5 3.5 0 0 0 0-7h-9a3.5 3.5 0 0 1 0-7H16"/>'),
  users: I('<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0M16 4.5a3.5 3.5 0 0 1 0 7M18 14a6 6 0 0 1 3.5 6"/>'),
  gear: I('<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>'),
  bell: I('<path d="M6 8a6 6 0 1 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10.3 21a1.9 1.9 0 0 0 3.4 0"/>'),
  plus: I('<circle cx="12" cy="12" r="9"/><path d="M12 8v8M8 12h8"/>'),
  megaphone: I('<path d="M3 10v4a1 1 0 0 0 1 1h3l6 4V5L7 9H4a1 1 0 0 0-1 1z"/><path d="M17 8.5a5 5 0 0 1 0 7M7 15l1.5 5h2.5l-1-5"/>'),
  wallet: I('<path d="M4 7.5A2.5 2.5 0 0 1 6.5 5H18v3"/><rect x="3" y="7.5" width="18" height="12" rx="2.5"/><path d="M16 13.5h2"/>'),
  building: I('<rect x="5" y="3" width="14" height="18" rx="1.5"/><path d="M9 7h2M13 7h2M9 11h2M13 11h2M9 15h2M13 15h2M10.5 21v-3h3v3"/>'),
  chevron: I('<path d="M6.5 9.5l5.5 5.5 5.5-5.5"/>', 'class="chev"'),
  flask: I('<path d="M9 3h6M10 3v6l-5.6 9.4A1.7 1.7 0 0 0 5.9 21h12.2a1.7 1.7 0 0 0 1.5-2.6L14 9V3"/><path d="M7.2 15h9.6"/>'),
  more: I('<rect x="4" y="4" width="6.5" height="6.5" rx="1.6"/><rect x="13.5" y="4" width="6.5" height="6.5" rx="1.6"/><rect x="4" y="13.5" width="6.5" height="6.5" rx="1.6"/><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.6"/>'),
  logo: `<svg viewBox="0 0 64 64" aria-hidden="true"><defs><linearGradient id="odg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#34244e"/><stop offset="1" stop-color="#8d65cd"/></linearGradient></defs><rect width="64" height="64" rx="16" fill="url(#odg)"/><path d="M15 23.5l16-8 16 8v18.5l-16 8-16-8z" fill="none" stroke="#fff" stroke-width="3.8" stroke-linejoin="round"/><path d="M15 23.5l16 8 16-8M31 31.5v18.5" fill="none" stroke="#fff" stroke-width="3.8" stroke-linejoin="round" opacity=".6"/><circle cx="46" cy="45" r="10" fill="#fff"/><path d="M41.5 45.2l3.2 3.2 6-6.6" fill="none" stroke="#6d28d9" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
};

const ROLE = { admin: "Собственик", staff: "Служител", partner: "Външна фирма" };
const initials = (n) =>
  String(n || "?")
    .split(/[\s@.]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0].toUpperCase())
    .join("");

/** One small menu open at a time; closes on a click outside or Esc. */
function popup(btn, menu) {
  const close = () => {
    menu.hidden = true;
    btn.setAttribute("aria-expanded", "false");
  };
  btn.onclick = (e) => {
    e.stopPropagation();
    const open = menu.hidden;
    document.querySelectorAll(".pop").forEach((m) => (m.hidden = true));
    menu.hidden = !open;
    btn.setAttribute("aria-expanded", String(open));
    if (open) btn.dispatchEvent(new CustomEvent("popopen"));
  };
  document.addEventListener("click", (e) => !menu.contains(e.target) && close());
  document.addEventListener("keydown", (e) => e.key === "Escape" && close());
}

/**
 * The menu, grouped by job (like Shopify and other admin panels): the daily pages first, one click away;
 * the rest in small menus under their group; the settings apart at the right end.
 * A group label opens its main page (the first line of its menu); pointing at it with the mouse – or the first
 * tap on a touch screen – opens the menu. `c` = which number from the bell goes next to the line.
 * `phone` – where the page goes in the phone's „Още“ sheet when it is not a group of its own.
 */
const minLevel = key => {
  if (["poruchki","nova","pechat","sklad","guide","planove","magazini","kurieri","potrebiteli"].includes(key)) return 1;
  if (["tablo","nezavarsheni","klienti","sms","nastroiki"].includes(key)) return 2;
  if (["pechalba","schetovodstvo","fakturi"].includes(key)) return 3;
  return 4;
};
function menuGroups(u) {
  // Външна фирма (e.g. a call centre that confirms orders): only the orders of its shops.
  const guide = { k: "guide", t: "Инструкции за работа", h: "/start/", ic: ICONS.guide, phone: "Помощ" };
  if (u.role === "partner") return [{ k: "poruchki", t: "Поръчки", h: "/poruchki/", ic: ICONS.cart },guide];
  return [
    { k: "tablo", t: "Табло", h: "/", ic: ICONS.home },
    {
      t: "Поръчки",
      ic: ICONS.cart,
      c: "orders",
      items: [
        ["/poruchki/", "Всички поръчки", "poruchki", ICONS.cart, "Списък, статуси, товарителници", "orders"],
        [NEW_ORDER, "Създай поръчка", "nova", ICONS.plus, "По телефона или за стар клиент"],
        ["/nevzeti/", "Невзети пратки", "nevzeti", ICONS.box, "Ден 5, откази и пренасочване"],
        ["/nezavarsheni/", "Незавършени", "nezavarsheni", ICONS.hourglass, "Колички без завършена поръчка", "leads"],
        ["/pechat/", "Печат на етикети", "pechat", ICONS.print, "Товарителници за печат", "toPrint"],
      ],
    },
    {
      t: "Клиенти",
      ic: ICONS.users,
      c: "clients",
      items: [
        ["/klienti/", "Всички клиенти", "klienti", ICONS.users, "История, риск, VIP"],
        ["/kol-centar/", "Кол център", "kolcentar", ICONS.phone, "Обаждания, SMS, ъпсел, повторни поръчки", "calls"],
        ["/chat/", "Чат", "chat", ICONS.bubble, "Въпроси от сайтовете", "chats"],
        ["/otzivi/", "Отзиви", "otzivi", ICONS.chat, "Какво казват клиентите след покупка"],
      ],
    },
    { k: "sklad", t: "Склад", h: "/sklad/", ic: ICONS.box, phone: "Поръчки" },
    {
      t: "Маркетинг",
      ic: ICONS.megaphone,
      items: [
        ["/menidzhar/", "Рекламен мениджър", "menidzhar", ICONS.target, "Meta реклами: бюджети, решения, автоматика"],
        u.owner === true && u.role === "admin" && u.shops == null && ["/studio/", "Видео студио", "studio", ICONS.megaphone, "Сценарии, монтаж и поръчки по видео"],
        ["/zhivo/", "На живо", "zhivo", ICONS.live, "Кой е в сайтовете сега"],
        ["/reklami/", "Реклами", "reklami", ICONS.chart, "Поръчки по реклама и страница"],
        ["/pat/", "Път на клиента", "pat", ICONS.route, "Откъде идват поръчките"],
        ["/laboratoriya/", "Лаборатория", "laboratoriya", ICONS.flask, "Идеи за нови книги и продукти"],
        ["/stranici/", "Страници", "stranici", ICONS.guide, "Продаващи страници с AI и асистент"],
      ],
    },
    {
      t: "Финанси",
      ic: ICONS.wallet,
      items: [
        u.role === "admin" && ["/pechalba/", "Табло Печалба", "pechalba", ICONS.wallet, "Резултат, прогноза и източници"],
        u.role === "admin" && ["/logistika/", "Логистика и договори", "logistika", ICONS.ledger, "Тарифи по складове и държави"],
        ["/fakturi/", "Фактури", "fakturi", ICONS.receipt, "Фактури и проформи"],
        // The books are for the owner of the company only.
        u.role === "admin" && ["/schetovodstvo/", "Счетоводство", "schetovodstvo", ICONS.ledger, "Печалба, ДДС, НАП, банка"],
      ],
    },
    guide,
    {
      t: "Настройки",
      ic: ICONS.gear,
      end: true,
      items: [
        ["/nastroiki/", "Общи настройки", "nastroiki", ICONS.gear, "Обновяване, дублирани, nekorekten, Claude"],
        u.role === "admin" && ["/asistent/", "AI асистент за настройка", "asistent", ICONS.chat, "Свържи магазин и услуги стъпка по стъпка"],
        ["/magazini/", "Магазини", "magazini", ICONS.store, "Свързаните магазини и касата"],
        ["/kurieri/", "Куриери", "kurieri", ICONS.truck, "Спиди, Еконт, изпращане"],
        ["/nastroiki/#sms", "SMS", "sms", ICONS.chat, "Шаблони и автоматични SMS"],
        u.role === "admin" && ["/menidzhar/#vruzka", "Връзка с Meta", "meta", ICONS.target, "Токен и рекламни профили"],
        ["/potrebiteli/", "Потребители", "potrebiteli", ICONS.users, "Хора и права"],
        // Only the platform owner manages companies.
        u.role === "admin" && ["/planove/", "Абонамент", "planove", ICONS.wallet, "Нива, цени и активни магазини"],
        u.owner && ["/firmi/", "Фирми", "firmi", ICONS.building, "Профилите на фирмите"],
      ],
    },
  ].filter(g=>g.items || minLevel(g.k)<=u.plan.level).map((g) => {
    if (!g.items) return g;
    const items = g.items.filter(item=>item && minLevel(item[2])<=u.plan.level);
    if(u.plan.level<4) for(const item of items) if(item[2]==="nastroiki") item[4]="Обновяване, дублирани и SMS";
    if (!items.length) return null;
    // A group with one page left (e.g. Финанси for a worker) is just that page.
    if (items.length === 1) {
      const [h, t, k, ic] = items[0];
      return { k, t, h, ic, phone: g.t };
    }
    return { ...g, items, h: items[0][0] };
  }).filter(Boolean);
}

/** On the settings page the SMS line means the #sms part; any other part is „Общи настройки“. */
const hereOf = (active) => (active === "nastroiki" && location.hash === "#sms" ? "sms" : active === "menidzhar" && location.hash === "#vruzka" ? "meta" : active);
const keysOf = (g) => (g.items ? g.items.map(([, , k]) => k) : [g.k]);
const countTag = (c) => (c ? `<b class="ncount" data-count="${c}" hidden></b>` : "");

export async function shell(active) {
  const me = await api("/api/auth/me");
  if (!me.user) {
    location.href = "/vhod/?next=" + encodeURIComponent(location.pathname + location.search);
    throw new Error("login");
  }
  const here = hereOf(active);
  const u = me.user;
  // A partner works only in the orders list and one order (poruchka.js calls shell("poruchki") too).
  if (u.role === "partner") {
    if (active !== "poruchki") {
      location.replace("/poruchki/");
      throw new Error("partner");
    }
    document.body.classList.add("partner");
  }
  const level=u.plan?.level ?? 1;
  if (minLevel(here)>level) {
    location.replace(active==="tablo" || u.role!=="admin" ? "/poruchki/" : "/planove/");
    throw new Error("plan");
  }
  document.body.classList.add("od-work","level-"+level);
  if (!document.querySelector('link[href="/assets/overview.css"]')) {
    const css=document.createElement("link");
    css.rel="stylesheet"; css.href="/assets/overview.css";document.head.append(css);
  }
  const groups = menuGroups({...u,plan:u.plan || {level}});
  const top = document.createElement("header");
  top.className = "top";
  top.innerHTML = `<div class="bar">
      <a class="brand" href="${level>1?"/":"/poruchki/"}" aria-label="OrderDesk – начало">${ICONS.logo}<span>Order<span class="b2">Desk</span></span></a>
      <div class="tools">
        <button type="button" class="topbtn" id="supportBtn" aria-label="AI помощ" aria-expanded="false" title="AI помощ">${ICONS.chat}<span>AI помощ</span></button>
        <div class="popwrap"><button class="topbtn" id="bellBtn" type="button" aria-label="Известия" aria-expanded="false">${ICONS.bell}<span class="dot" id="bellN" hidden></span></button>
          <div class="pop" id="bellMenu" hidden></div></div>
        <button class="topbtn" id="themeBtn" type="button"></button>
        <div class="popwrap"><button class="userchip" id="userBtn" type="button" aria-expanded="false" aria-label="Профил">
            <span class="avatar">${esc(initials(u.name || u.email))}</span>
            <span class="uname"><b>${esc(u.name || u.email)}</b><small>${esc(u.company || ROLE[u.role] || "")}</small></span></button>
          <div class="pop" id="userMenu" hidden>
            <div class="muted small">${esc(u.email)}<br>${esc(ROLE[u.role] || "")}${u.company ? ` · ${esc(u.company)}` : ""}</div>
            ${u.role === "admin" ? `<a href="/planove/">Абонамент · ${esc(u.plan?.name)}</a>` : ""}
            ${u.role === "partner" ? "" : `<a href="${level>1?"/nastroiki/":"/magazini/"}">Настройки</a>`}
            <a href="/start/">Инструкции за работа</a>
            ${u.role === "admin" && level===4 ? '<a href="/asistent/">AI асистент за настройка</a>' : ""}
            <button type="button" id="logout">Изход</button>
          </div></div>
      </div>
    </div>
    <nav class="nav" aria-label="Меню">${groups
      .map((g, i) => {
        const on = keysOf(g).includes(here);
        const cls = [on && "on", g.items && "grp", g.end && "end"].filter(Boolean).join(" ");
        return `<a href="${g.h}" class="${cls}" data-k="${g.k || `g${i}`}"${g.items ? ` data-g="${i}" aria-haspopup="true" aria-expanded="false"` : ""}${on ? ' aria-current="page"' : ""}>${g.ic}<span>${esc(g.t)}</span>${countTag(g.c)}${g.items ? ICONS.chevron : ""}</a>`;
      })
      .join("")}</nav>`;
  document.body.prepend(top);
  const supportBtn=top.querySelector("#supportBtn");
  supportBtn.hidden=level<4;
  const style=document.createElement("link");
  style.rel="stylesheet";
  style.href="/assets/support.css";
  document.head.append(style);
  addEventListener("error",event=>{if(event.error)rememberFailure("script");});
  addEventListener("unhandledrejection",()=>{if(!incident)rememberFailure("script");});
  supportBtn.onclick=async()=>{
    supportBtn.disabled=true;
    try {
      const {mountSupport}=await import("./support.js");
      mountSupport(supportBtn,location.pathname==="/poruchka/"?"poruchka":hereOf(active),u,()=>
        incident && Date.now()-incident.at<300000 ? incident : null);
    } catch {location.assign("/start/");}
    finally {supportBtn.disabled=false;}
  };
  groups.forEach((g, i) => g.items && navMenu(top.querySelector(`.nav a[data-g="${i}"]`), g.items, here));
  phoneMenu(groups, here);
  themeButton(top.querySelector("#themeBtn"));
  popup(top.querySelector("#userBtn"), top.querySelector("#userMenu"));
  popup(top.querySelector("#bellBtn"), top.querySelector("#bellMenu"));
  top.querySelector("#logout").onclick = async () => {
    await api("/api/auth/logout", { method: "POST", body: {} });
    location.href = "/vhod/";
  };
  // On the settings page the SMS line jumps to its part: mark the right line again.
  if (active === "nastroiki")
    addEventListener("hashchange", () => {
      const k = hereOf(active);
      document.querySelectorAll(".navpop a[data-k], .sheet-item[data-k]").forEach((a) => a.classList.toggle("on", a.dataset.k === k));
    });
  // The bell counts things across every shop and links to pages a partner cannot open.
  if (u.role === "partner") top.querySelector("#bellBtn").closest(".popwrap").hidden = true;
  else bell(top);
  if (level===4 && u.role === "admin" && active === "tablo" && !location.search && !location.hash) {
    api("/api/onboarding/entry").then((entry) => {
      if (location.search || location.hash) return;
      if (entry?.start) return location.replace(entry.guide ? "/start/" : "/asistent/");
      if (entry?.resume) {
        const link = document.createElement("a");
        link.className = "btn";
        link.href = "/asistent/";
        link.textContent = "Продължи настройката с AI асистента →";
        document.querySelector("main#app")?.prepend(link);
      }
    }).catch(() => {}); // Dashboard stays usable while the setup service is unavailable.
  }
  return u;
}

/** „Създай поръчка“: the orders page opens the new-order form (on that page the + button does it at once). */
const NEW_ORDER = "/poruchki/?nova=1";
function newOrderClick(e) {
  const btn = document.getElementById("newOrder");
  if (!btn) return;
  e.preventDefault();
  document.querySelectorAll(".navpop").forEach((m) => (m.hidden = true));
  btn.click();
}

/**
 * The small menu of a group. It lives in <body> with position: fixed, because the bar scrolls sideways
 * (overflow-x) and would cut it. Mouse: pointing opens it, the label itself still opens the main page.
 * Touch / pen: the first tap opens it, the next tap on the label goes on. Keys: ↓ opens it, ↑ ↓ move, Esc closes.
 */
let lastPointer = "mouse";
addEventListener("pointerdown", (e) => (lastPointer = e.pointerType || "mouse"), { capture: true, passive: true });
function navMenu(a, items, here) {
  if (!a) return;
  const m = document.createElement("div");
  m.className = "pop navpop";
  m.hidden = true;
  m.setAttribute("role", "menu");
  m.innerHTML = items
    .map(
      ([h, t, k, ic, d, c]) =>
        `<a href="${h}" role="menuitem" data-k="${k}"${k === here ? ' class="on" aria-current="page"' : ""}><span class="ni-ic">${ic}</span><span class="ni-tx"><b>${esc(t)}</b>${d ? `<small>${esc(d)}</small>` : ""}</span>${countTag(c)}</a>`,
    )
    .join("");
  document.body.append(m);
  m.querySelectorAll(`a[href="${NEW_ORDER}"]`).forEach((x) => x.addEventListener("click", newOrderClick));
  let timer;
  const show = () => {
    clearTimeout(timer);
    document.querySelectorAll(".pop").forEach((x) => x !== m && (x.hidden = true));
    document.querySelectorAll('.nav a[aria-expanded="true"]').forEach((x) => x !== a && x.setAttribute("aria-expanded", "false"));
    m.hidden = false;
    a.setAttribute("aria-expanded", "true");
    a.classList.add("open");
    const r = a.getBoundingClientRect();
    const w = m.offsetWidth;
    // Never past the right edge of the window (Настройки is at the end).
    m.style.left = `${Math.max(8, Math.min(r.left, innerWidth - w - 8))}px`;
    m.style.top = `${r.bottom + 4}px`;
  };
  const close = () => {
    clearTimeout(timer);
    m.hidden = true;
    a.setAttribute("aria-expanded", "false");
    a.classList.remove("open");
  };
  const hide = (wait = 180) => {
    clearTimeout(timer);
    timer = setTimeout(() => !m.contains(document.activeElement) && close(), wait);
  };
  // Only a real mouse opens it by pointing (a tap also sends pointer events, with pointerType "touch").
  a.addEventListener("pointerenter", (e) => e.pointerType === "mouse" && show());
  a.addEventListener("pointerleave", (e) => e.pointerType === "mouse" && hide());
  m.addEventListener("pointerenter", () => clearTimeout(timer));
  m.addEventListener("pointerleave", (e) => e.pointerType === "mouse" && hide());
  a.addEventListener("click", (e) => {
    // A tap on a touch screen opens the menu first; with the menu open, the next tap goes to the page.
    // Enter from the keyboard (detail 0) and the mouse go straight to the page.
    if (e.detail !== 0 && lastPointer !== "mouse" && m.hidden) {
      e.preventDefault();
      show();
    }
  });
  const items$ = () => [...m.querySelectorAll("a")];
  a.addEventListener("keydown", (e) => {
    if (e.key !== "ArrowDown") return;
    e.preventDefault();
    show();
    items$()[0]?.focus();
  });
  m.addEventListener("keydown", (e) => {
    const list = items$();
    const i = list.indexOf(document.activeElement);
    if (e.key === "Escape") {
      close();
      a.focus();
    } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      list[(i + (e.key === "ArrowDown" ? 1 : -1) + list.length) % list.length]?.focus();
    }
  });
  m.addEventListener("focusout", () => hide(0));
  document.addEventListener("click", (e) => !m.hidden && !m.contains(e.target) && !a.contains(e.target) && close());
  document.addEventListener("keydown", (e) => e.key === "Escape" && !m.hidden && close());
  addEventListener("scroll", close, { passive: true });
  addEventListener("resize", close, { passive: true });
  a.closest(".nav")?.addEventListener("scroll", close, { passive: true });
}

/** True for a person from an outside company (role partner): only the orders of its shops, few actions. */
export const isPartner = (u) => u?.role === "partner";

/** On a phone: the main pages in a bar at the bottom (like an app), the rest under „Още“ – by the same groups. */
const PHONE_MAIN = ["tablo", "poruchki", "nezavarsheni", "sklad"];
const PHONE_SHORT = { nezavarsheni: "Колички", poruchki: "Поръчки", zhivo: "На живо" };
const PHONE_TAG = { poruchki: "orders", nezavarsheni: "leads" };
function phoneMenu(groups, here) {
  const all = groups.flatMap((g) => (g.items ? g.items : [[g.h, g.t, g.k, g.ic]]));
  const main = PHONE_MAIN.map((k) => all.find(([, , x]) => x === k)).filter(Boolean);
  // The sheet: one part per group; a page on its own goes into the part named in `phone`.
  const parts = [];
  const part = (t) => parts.find((p) => p.t === t) || (parts.push({ t, items: [] }), parts.at(-1));
  for (const g of groups) {
    if (g.items) part(g.t).items.push(...g.items.filter(([, , k]) => !PHONE_MAIN.includes(k)));
    else if (!PHONE_MAIN.includes(g.k)) part(g.phone || g.t).items.push([g.h, g.t, g.k, g.ic]);
  }
  const shown = parts.filter((p) => p.items.length);
  shown.sort((a,b) => Number(b.t === "Помощ") - Number(a.t === "Помощ"));
  const cur = shown.some((p) => p.items.some(([, , k]) => k === here));
  const bar = document.createElement("nav");
  bar.className = "tabbar";
  bar.setAttribute("aria-label", "Меню");
  bar.innerHTML =
    main
      .map(
        ([h, t, k, ic]) =>
          `<a href="${h}" class="tab${k === here ? " on" : ""}" data-k="${k}" title="${t}"${k === here ? ' aria-current="page"' : ""}>${ic}<span>${PHONE_SHORT[k] || t}</span><b class="tdot"${PHONE_TAG[k] ? ` data-count="${PHONE_TAG[k]}"` : ""} hidden></b></a>`,
      )
      .join("") +
    `<button type="button" class="tab${cur ? " on" : ""}" id="moreBtn" aria-expanded="false" aria-controls="moreSheet">${ICONS.more}<span>Още</span><b class="tdot" data-count="clients" hidden></b></button>`;
  const sheet = document.createElement("div");
  sheet.className = "sheet";
  sheet.id = "moreSheet";
  sheet.hidden = true;
  sheet.innerHTML = `<div class="sheet-back"></div><div class="sheet-card" role="dialog" aria-label="Още"><div class="sheet-grip"></div>
    ${shown
      .map(
        (p) => `<div class="sheet-part"><div class="sheet-h">${esc(p.t)}</div><div class="sheet-grid">${p.items
          .map(([h, t, k, ic, , c]) => `<a href="${h}" class="sheet-item${k === here ? " on" : ""}" data-k="${k}">${ic}<span>${esc(t)}</span>${c ? `<b class="tdot" data-count="${c}" hidden></b>` : ""}</a>`)
          .join("")}</div></div>`,
      )
      .join("")}</div>`;
  document.body.append(bar, sheet);
  labelTables();
  const btn = bar.querySelector("#moreBtn");
  // Nothing more to show (a partner has only the orders).
  if (!shown.length) btn.hidden = true;
  const show = (open) => {
    sheet.hidden = !open;
    btn.setAttribute("aria-expanded", String(open));
  };
  btn.onclick = () => show(sheet.hidden);
  sheet.querySelector(".sheet-back").onclick = () => show(false);
  sheet.querySelectorAll("a").forEach((a) => a.addEventListener("click", () => show(false)));
  sheet.querySelector(`a[href="${NEW_ORDER}"]`)?.addEventListener("click", newOrderClick);
  document.addEventListener("keydown", (e) => e.key === "Escape" && show(false));
}

/** Phone: the simple tables (people, shops, couriers) become cards, so each cell gets its column title (data-label). */
function labelTables() {
  const label = (t) => {
    const heads = [...t.querySelectorAll("thead th")].map((th) => th.textContent.trim());
    t.querySelectorAll("tbody tr").forEach((tr) =>
      [...tr.children].forEach((td, i) => {
        if (heads[i] && td.dataset.label !== heads[i]) td.dataset.label = heads[i];
      }),
    );
  };
  const all = () => document.querySelectorAll("table.shopsTbl").forEach(label);
  all();
  new MutationObserver(all).observe(document.body, { childList: true, subtree: true });
}

/** What is waiting: unconfirmed orders, AI calls that need a person, unfinished orders, labels to print. */
async function bell(top) {
  let a;
  try {
    a = await api("/api/stats/alerts");
  } catch {
    return;
  }
  // The bell counts only what came today (Sofia) – it starts from zero every day. What waits from earlier days is
  // still in the list, as „+N от предишни дни“, but not in the number.
  const queue = document.getElementById("queue");
  if (queue) {
    const links = [
      ["unconfirmed","За потвърждение","/poruchki/?tab=active&stage=new&confirmed=waiting"],
      ["toShip","Без товарителница","/poruchki/?tab=active&stage=new&confirmed=shipping&nowaybill=1"],
      ["toPrint","За печат","/pechat/"],
      ["soon","Риск от връщане","/poruchki/?tab=&soon=1"]
    ];
    queue.innerHTML = '<strong>Всички магазини</strong>' + links.map(([k,label,href]) =>
      `<a href="${href}"><b>${num(a[k] || 0)}</b> ${label} <span>↗</span></a>`).join("");
    queue.hidden = false;
  }
  const d = a.day || {};
  const lines = [
    ["ai", "AI агентът иска човек", "/poruchki/?tab=active&confirmed=no"],
    ["unconfirmed", "непотвърдени нови поръчки", "/poruchki/?tab=active&stage=new&confirmed=waiting"],
    ["toShip", "потвърдени без товарителница", "/poruchki/?tab=active&stage=new&confirmed=shipping&nowaybill=1"],
    ["duplicates", "дублирани поръчки чакат преглед", "/poruchki/?tab=&stage=duplicate"],
    ["chats", "разговора в чата чакат човек", "/chat/"],
    ["calls", "обаждания искат внимание", "/kol-centar/#namesa"],
    ["soon", "пратки стигнаха 5-и ден в офиса – скоро се връщат", "/poruchki/?tab=&soon=1"],
    ["toPrint", "етикета чакат печат", "/pechat/"],
    ["leads", "незавършени поръчки", "/nezavarsheni/"],
  ];
  const n = ["ai", "unconfirmed", "toPrint", "leads", "soon", "duplicates", "chats", "calls"].reduce((s, k) => s + (d[k] || 0), 0);
  const dot = top.querySelector("#bellN");
  dot.hidden = !n;
  dot.textContent = n > 99 ? "99+" : String(n);
  dot.title = `${n} днес`;
  // The same numbers in the menu (group, its line) and on the phone's bottom bar: [data-count="<what>"].
  // „Поръчки“ (the group, „Всички поръчки“ and the phone tab) shows today's orders – not something waiting, so it is blue.
  const counts = { orders: a.today || 0, leads: a.leads || 0, toPrint: a.toPrint || 0, chats: a.chats || 0, calls: a.calls || 0, clients: (a.chats || 0) + (a.calls || 0) };
  document.querySelectorAll("[data-count]").forEach((d) => {
    const v = counts[d.dataset.count] || 0;
    d.hidden = !v;
    d.textContent = v > 99 ? "99+" : String(v || "");
    if (d.dataset.count === "orders") {
      d.classList.add("info");
      d.title = `${v} поръчки днес`;
    }
  });
  const todayRows = lines.filter(([k]) => d[k]);
  const olderRows = lines.filter(([k]) => (a[k] || 0) > (d[k] || 0));
  top.querySelector("#bellMenu").innerHTML =
    `<div class="muted small bellhead">Днес</div>` +
    (todayRows.map(([k, t, h]) => `<a href="${h}"><b>${num(d[k])}</b> ${t}</a>`).join("") || `<div class="muted small">Днес още няма нищо ново.</div>`) +
    (olderRows.length
      ? `<div class="muted small bellhead">Чакат от предишни дни</div>` +
        olderRows.map(([k, t, h]) => `<a href="${h}" class="old"><b>${num(a[k] - (d[k] || 0))}</b> ${t}</a>`).join("")
      : "");
}

export const qs = () => new URLSearchParams(location.search);
export function setQs(params) {
  const u = new URL(location.href);
  for (const [k, v] of Object.entries(params)) v === "" || v == null ? u.searchParams.delete(k) : u.searchParams.set(k, v);
  history.replaceState(null, "", u);
}

/**
 * „Час на доставка“ for an address: before 10, 11 or 12 o'clock on a working day – Econt's „Приоритетен час“
 * (~3,94 €; without it Econt brings the parcel by 13:00). Speedy has only a fixed hour (~13,51 €), so not here.
 * Used in „Клиент и доставка“ (order-form.js) and in the waybill window (waybill.js).
 */
export function beforeField(value, courier) {
  return `<label>Час на доставка<select name="before">
      ${[["", "Без значение (Еконт носи до 13:00)"], ["10:00", "До 10:00 в работен ден"], ["11:00", "До 11:00 в работен ден"], ["12:00", "До 12:00 в работен ден"]]
        .map(([v, t]) => `<option value="${v}" ${v === (value || "") ? "selected" : ""}>${t}</option>`)
        .join("")}</select></label>
    ${value ? `<div class="small ${courier === "econt" ? "muted" : "warn"}">${courier === "econt" ? "Еконт – приоритетен час, около 3,94 € към цената на пратката." : "Доставка до час правим само с Еконт – избери Еконт."}</div>` : ""}`;
}
