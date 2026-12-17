import { reviewTime } from "./ad-diagnostics.mts";
import { inHours, type Goals } from "./ads-engine.mts";
import { addDays, sofiaDay } from "./dates.mts";

type ReviewDay = { day:string; first:string|null; last:string|null; count:number; due:boolean };

// Project eligibility from the last eligible instant, never from a calendar-day
// multiple. Each actual synchronization can shift the following review later.
export function strategyDates(goals:Goals, review:{next:string; due:boolean}|null, now=Date.now()): ReviewDay[] {
  const validNow = Number.isFinite(now) && Number.isFinite(new Date(now).getTime());
  const today = sofiaDay(validNow ? now : Date.now());
  const days = Array.from({length:30}, (_,i):ReviewDay => ({
    day:addDays(today,i), first:null, last:null, count:0, due:false,
  }));
  if (!validNow || !goals || !review || typeof review.due !== "boolean" ||
      typeof review.next !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})$/.test(review.next)) return days;
  const next = Date.parse(review.next);
  const {checkEveryHours, hoursFrom, hoursTo} = goals;
  if (![next, checkEveryHours, hoursFrom, hoursTo].every(Number.isFinite) ||
      checkEveryHours < 1 || checkEveryHours > 168 || hoursFrom < 0 || hoursFrom > 23 ||
      hoursTo > 24 || Math.ceil(hoursFrom) >= hoursTo) return days;

  const byDay = new Map(days.map(d => [d.day, d]));
  let slot = reviewTime(undefined, goals, Math.max(now,next)).next;
  for (;;) {
    const instant = new Date(slot);
    const row = byDay.get(sofiaDay(instant));
    if (!row) break;
    if (!inHours(goals, instant)) {
      // Sofia skips 03:00 in spring. A window restricted to that hour can
      // disappear for a full day, beyond reviewTime's 26-hour search.
      slot = reviewTime(undefined, goals, instant.getTime()).next;
      continue;
    }
    row.first ??= slot;
    row.last = slot;
    row.count++;
    if (review.due && instant.getTime() === now) row.due = true;
    slot = reviewTime(slot, goals, instant.getTime()).next;
  }
  return days;
}
