// What is left until a moment, for the countdown of a dated offer (promo-bar.js).
// No page here: test/promo.test.mjs runs it in node.

// {days, hours, minutes, seconds} from "now" (ms) until "until" (a date string with its time zone);
// null at that moment, after it, and for a date that cannot be read.
export function timeLeft(until, now) {
  const left = Math.floor((Date.parse(until) - now) / 1000);
  if (!(left > 0)) return null;
  return { days: Math.floor(left / 86400), hours: Math.floor((left % 86400) / 3600), minutes: Math.floor((left % 3600) / 60), seconds: left % 60 };
}

// The four cells of the countdown: always two digits (nothing jumps as they tick) and the word under each.
const two = (n) => String(n).padStart(2, "0");
export const cells = (t) => [
  [two(t.days), t.days === 1 ? "ден" : "дни"],
  [two(t.hours), t.hours === 1 ? "час" : "часа"],
  [two(t.minutes), "мин"],
  [two(t.seconds), "сек"],
];

// The last day of an offer, said for the parents: „неделя, 27.12“ (by the clock in Bulgaria).
export function dayOf(until) {
  const d = new Date(until);
  const part = (o) => new Intl.DateTimeFormat("bg-BG", { timeZone: "Europe/Sofia", ...o }).formatToParts(d);
  const get = (type) => part({ day: "2-digit", month: "2-digit" }).find((p) => p.type === type).value;
  return `${part({ weekday: "long" }).find((p) => p.type === "weekday").value}, ${get("day")}.${get("month")}`;
}
