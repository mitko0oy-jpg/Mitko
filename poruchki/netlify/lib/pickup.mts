// „Невзета пратка“ for the phone agent (like RevOrder's call reason „Невзета пратка в офис/локер“): the parcels that
// still wait at the courier's office after the SMS reminders, for Елена to call, and what the customer said.
// Each stay at the office is called once (orders.office_since, in info.pickup of the call's history line).
import { q } from "./db.mts";
import { addEvent } from "./edit.mts";
import { AI } from "./agent.mts";
import { addNote } from "./manage.mts";
import { COURIERS, isCourier } from "./couriers.mts";
import { loadCreds } from "./track.mts";
import { companyId, inCompany } from "./tenant.mts";
import { screenForDial } from "./phone-check.mts";

export const pickupOfficeDaySql = `((now() AT TIME ZONE 'Europe/Sofia')::date - (o.office_since AT TIME ZONE 'Europe/Sofia')::date + 1)`;
const SINCE = `floor(extract(epoch FROM o.office_since))::bigint`;
const PHONE = `right(regexp_replace(o.phone, '[^0-9]', '', 'g'), 9)`;

// Shared with the parcel dashboard. A street delivery may now be waiting at a
// depot. The courier status, rather than the address on the original order,
// decides whether it is at the office. No contact data from unrelated shops.
export function pickupEligibilitySql() {
  return `coalesce((
    ${inCompany("o.shop")} AND s.company_id=${companyId()} AND s.active AND s.region='bg'
    AND upper(trim(o.country)) IN ('','BG','BGR','BULGARIA','БЪЛГАРИЯ')
    AND upper(trim(coalesce(o.delivery->>'country',''))) IN ('','BG','BGR','BULGARIA','БЪЛГАРИЯ')
    AND o.stage='at_office' AND o.parcel_status='at_office' AND o.office_since IS NOT NULL
    AND o.office_since <= now() AND o.courier IN ('speedy','econt')
    AND nullif(trim(o.tracking_no),'') IS NOT NULL
    AND o.tracked_at BETWEEN now()-interval '3 hours' AND now() AND nullif(trim(o.track_error),'') IS NULL
    AND o.archived_at IS NULL AND o.canceled_at IS NULL AND o.delivered_at IS NULL AND NOT o.parcel_final
    AND o.dup_state IS DISTINCT FROM 'held' AND o.cb_status NOT IN ('canceled','abandoned','archived')
    AND coalesce(o.mw_status,'') NOT IN ('returned','cancelled')
    AND o.waybill->>'transferPending' IS NULL AND o.waybill->>'pending' IS NULL
    AND coalesce(o.call->>'state','') NOT IN ('calling','requested')
    AND regexp_replace(o.phone, '[[:space:]().-]', '', 'g') ~ '^((0|00359|[+]?359)[2-9][0-9]{7,8}|(8[789]|9[89])[0-9]{7})$'
    AND NOT EXISTS (
      SELECT 1 FROM order_events e WHERE e.order_id=o.id AND e.kind='call' AND e.info->>'pickup'=${SINCE}::text
      AND (e.info->>'done'='true' OR coalesce(e.info->>'outcome','') NOT IN ('busy','no_conversation','no_answer','voicemail')
           OR e.info->>'attempt' IS DISTINCT FROM '1' OR e.at > now()-interval '90 minutes'))
    AND NOT EXISTS (
      SELECT 1 FROM calls c WHERE c.company_id=s.company_id AND c.kind<>'test' AND
        ((c.phone_key=${PHONE} AND (c.flags->>'do_not_call'='true' OR c.outcome='do_not_call'))
         OR (c.kind='pickup' AND c.order_id=o.id AND c.started_at>=o.office_since
             AND (c.talked OR c.outcome IN ('already_picked','refuse','do_not_call','will_pickup','redirect','someone_else','wrong_person','wrong_number','needs_human','unknown')))))
    AND NOT EXISTS (
      SELECT 1 FROM order_events e JOIN orders prev ON prev.id=e.order_id
      WHERE e.kind='call' AND e.info->>'outcome'='do_not_call' AND ${inCompany("prev.shop")}
        AND right(regexp_replace(prev.phone,'[^0-9]','','g'),9)=${PHONE})
  ),false)`;
}

const dayEnd = (day: number) => day === 5 ? day : day + 2;
const fields = `o.id, o.shop, o.country, s.region AS shop_region, o.order_no, s.label AS shop_label, o.customer_name, o.phone, o.courier, o.tracking_no, o.total, o.currency,
    o.delivery, o.parcel_text, o.items, ${pickupOfficeDaySql} AS office_day, ${SINCE} AS since`;
function parcel(o: any) {
  return {
    id: Number(o.id),
    orderNo: o.order_no,
    shop: o.shop_label,
    name: o.customer_name,
    phone: o.phone,
    courier: o.courier,
    trackingNo: o.tracking_no,
    office: String(o.delivery?.officeName || o.parcel_text || "").slice(0, 160),
    total: Number(o.total),
    currency: o.currency || "EUR",
    officeDay: Number(o.office_day),
    since: String(o.since),
    canRedirect: o.courier === "econt",
    items: (Array.isArray(o.items) ? o.items : []).filter((i: any) => i && !i.digital).map((i: any) => ({ name: i.name, qty: i.qty || 1 })),
  };
}

/** Day five is a single Sofia calendar day. Other custom windows retain their original two-day grace period. */
export async function pickupToCall(day = 6, limit = 30) {
  const d = Math.min(Math.max(Math.trunc(day) || 6, 2), 9);
  const rows = await q<any>(
    `SELECT ${fields} FROM orders o JOIN shops s ON s.id=o.shop
     WHERE o.parcel_status='at_office' AND ${pickupOfficeDaySql} BETWEEN $1 AND $2 AND ${pickupEligibilitySql()}
     ORDER BY o.office_since,o.id LIMIT $3`,
    [d,dayEnd(d),Math.min(Math.max(Math.trunc(limit) || 30,1),100)],
  );
  // Start any owner-enabled checks before queueing. Pending rows can be picked up on the next poll.
  const checks = await screenForDial(rows, true);
  return rows.flatMap((o,i) => checks[i].hold ? [] : [{ ...parcel(o), phoneStatus:checks[i].status }]);
}

// Preflight for one queued attempt. Never use a cached positive
// result after a failed courier read. Recheck the local state after the I/O.
export async function pickupEligible(id: number, since: string, day: number, attempt: number) {
  const deny = { eligible:false };
  if (!/^\d{6,12}$/.test(since) || !Number.isInteger(day) || day<2 || day>9 || ![1,2].includes(attempt)) return deny;
  const read = async () => {
    const [row] = await q<any>(
      `SELECT ${fields} FROM orders o JOIN shops s ON s.id=o.shop
       WHERE o.id=$1 AND ${SINCE}::text=$2 AND ${pickupOfficeDaySql} BETWEEN $3 AND $4
       AND ${pickupEligibilitySql()}
       AND (SELECT count(*) FROM order_events e WHERE e.order_id=o.id AND e.kind='call' AND e.info->>'pickup'=$2)=$5`,
      [id,since,day,dayEnd(day),attempt-1],
    );
    return row;
  };
  const initial = await read();
  if (!initial || !isCourier(initial.courier)) return deny;
  const queued = parcel(initial);
  const courier = queued.courier;
  try {
    const credentials = (await loadCreds())[courier];
    if (!credentials) return { ...deny, retry:true };
    const state = (await COURIERS[courier].track(credentials,[queued.trackingNo])).get(queued.trackingNo);
    if (!state || "error" in state) return { ...deny, retry:true };
    if (state.status!=="at_office" || state.final || state.deliveredAt || !state.officeAt ||
        Math.floor(Date.parse(state.officeAt)/1000)!==Number(since)) return deny;
  } catch { return { ...deny, retry:true }; }
  const latest = await read();
  if (!latest || latest.phone!==queued.phone || latest.tracking_no!==queued.trackingNo || latest.courier!==courier) return deny;
  const [check] = await screenForDial([latest]);
  if (check.hold) return { ...deny, phoneStatus:check.status, retry:["pending","absent","unavailable","unknown"].includes(check.status) };
  return { eligible:true, order:{ ...parcel(latest), phoneStatus:check.status } };
}

const OUTCOMES: Record<string, string> = {
  will_pickup: "ще я вземе",
  already_picked: "казва, че вече я е взел",
  redirect: "иска друг офис или адрес",
  someone_else: "ще я вземе друг човек",
  refuse: "не я иска",
  busy: "зает, да звъннем по-късно",
  wrong_person: "вдигна друг човек",
  wrong_number: "грешен номер",
  do_not_call: "не иска обаждания",
  needs_human: "иска да говори с колега",
  voicemail: "гласова поща",
  no_answer: "не вдигна",
  no_conversation: "няма разговор",
  unknown: "говорихме, но резултатът не е ясен – виж разговора",
};
// What a person must do next: written as the order's note („Провери: …“).
const ACT = new Set(["redirect", "refuse", "needs_human", "wrong_number", "already_picked", "unknown"]);

/** One pickup call: written in the order's history (and as a note when someone must act). */
export async function pickupResult(id: number, b: any) {
  const outcome = OUTCOMES[String(b?.outcome)] ? String(b.outcome) : "no_conversation";
  const s = (v: unknown, n = 300) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, n) : "");
  const since = /^\d{6,12}$/.test(String(b?.since || "")) ? String(b.since) : "";
  const when = s(b?.when, 120);
  const place = s(b?.new_place, 200);
  const reason = s(b?.reason, 200);
  const summary = s(b?.summary, 500);
  const attempt = Math.max(1, Math.trunc(Number(b?.attempt)) || 1);
  // Done = we talked (whatever came out of it) or gave up after the last try: not called again for this stay.
  const talked = !["no_answer", "no_conversation", "voicemail", "busy"].includes(outcome);
  const done = talked || b?.final === true;
  const text = [
    `Обаждане за невзета пратка (опит ${attempt}): ${OUTCOMES[outcome]}`,
    when ? `кога: „${when}“` : "",
    place ? `къде: „${place}“` : "",
    reason ? `защо: „${reason}“` : "",
    summary ? `— ${summary}` : "",
  ]
    .filter(Boolean)
    .join("; ");
  await addEvent(id, "call", text, { pickup: since, outcome, done, attempt, ...(b?.trackingNo ? { trackingNo:s(b.trackingNo,50) } : {}) }, null, AI);
  if (ACT.has(outcome)) {
    const what =
      outcome === "redirect"
        ? `пренасочи пратката${place ? ` към „${place}“` : ""} (за Еконт: „Пренасочи“ в поръчката)`
        : outcome === "refuse"
          ? `клиентът не иска пратката${reason ? ` („${reason}“)` : ""}`
          : outcome === "already_picked"
            ? "клиентът казва, че вече я е взел – виж статуса при куриера"
            : outcome === "wrong_number"
              ? "грешен номер – провери телефона"
              : outcome === "unknown"
                ? "говорихме, но резултатът не е ясен – виж разговора в Telegram"
                : "клиентът иска да говори с колега";
    await addNote(id, `Провери (невзета пратка): ${what}.`, null, AI);
  }
  return { ok: true, outcome, done };
}
