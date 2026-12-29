// Само данни от действително издадени документи. nap_docs съдържа броячи на стари
// експорти и не е регистър на издадените документи. Не го четем и не го променяме.
import { q, tx } from "./db.mts";
import { isDay, sofiaDay } from "./dates.mts";
import { bad } from "./http.mts";
import { cKey } from "./tenant.mts";
import { deliveredBetween, monthRange, type SaleOrder } from "./sales.mts";

type Issued = {
  number: string; date: string; transaction: string; provider: string; pos: string;
};
type RecordData = Issued & {
  orderId: number; shop: string; orderNo: string; gross: number; paym: number; revision: number;
};

const prefix = () => cKey("nap-issued") + ":";
export const cardCode = (paym: number) => paym === 2 || paym === 4;
const field = (v: unknown) => typeof v === "string" ? v.trim() : "";

export function readIssued(input: any, paym: number): Issued {
  const number = field(input?.number), date = field(input?.date);
  const transaction = field(input?.transaction);
  const provider = paym === 4 ? field(input?.provider) : "";
  const pos = field(input?.pos);
  if (!/^[0-9]{10}$/.test(number) || number === "0000000000")
    throw bad("doc_n", "Препиши точно десетте цифри от издадения документ, включително началните нули.");
  if (!isDay(date) || new Date(date).toISOString().slice(0, 10) !== date || date > sofiaDay(Date.now()))
    throw bad("doc_date", "Провери датата на издадения документ.");
  if (!transaction) throw bad("trans_n", "Липсва референтният номер на плащането.");
  if (paym === 2 && !pos) throw bad("pos_n", "Липсва номерът на виртуалния ПОС.");
  if (paym === 4 && (!/[0-9]/.test(provider) || !/[a-zа-я]/i.test(provider)))
    throw bad("proc_id", "Попълни наименование и идентификатор на доставчика на платежни услуги.");
  for (const v of [transaction, provider, pos]) {
    if (v.length > 200 || /[\u0000-\u001f]/.test(v)) throw bad("payment", "Невалидни данни за плащането.");
  }
  return { number, date, transaction, provider, pos };
}

export async function confirmedCards(orders: SaleOrder[], code: (o: SaleOrder) => number) {
  const cards = orders.filter((o) => cardCode(code(o)));
  if (!cards.length) return [];
  const start = prefix();
  const saved = await q<{key: string; value: RecordData}>(
    "SELECT key, value FROM settings WHERE key = ANY($1::text[])", [cards.map(o => start + o.id)]);
  const byKey = new Map(saved.map(r => [r.key, r.value]));
  return cards.map(o => {
    const row = byKey.get(start + o.id);
    const paym = code(o);
    const match = row && row.orderId === o.id && row.shop === o.shop && row.orderNo === o.order_no && row.paym === paym && row.gross === o.gross;
    return { id: o.id, orderNo: o.order_no, gross: o.gross, paym, revision: row?.revision || 0,
      issued: match ? readIssued(row, paym) : null };
  });
}

// Admin-only. Recording a reference never issues, sends or renumbers a document.
export async function saveIssuedCard(month: string, input: any, who: string) {
  const shop = field(input?.shop);
  if (!shop || !Number.isSafeInteger(input?.id) || input.confirmed !== true)
    throw bad("document", "Потвърди, че данните са от издаден документ.");
  const [from, to] = monthRange(month);
  const { orders, set } = await deliveredBetween(from, to, { shop });
  const order = orders.find(o => o.id === input.id && o.shop === shop && o.order_no === input.orderNo);
  if (!order || !set.shops[shop]?.nap) throw bad("order", "Поръчката липсва в този отчет.");
  const paym = Number(set.paym[order.payKind]);
  if (!cardCode(paym) || paym !== input.paym) throw bad("payment", "Провери начина на плащане.");
  if (input.gross !== order.gross) throw bad("conflict", "Сумата е променена. Обнови отчета.");
  const issued = readIssued(input, paym);
  if (issued.date < order.ordered) throw bad("doc_date", "Документът е с дата преди поръчката.");
  const start = prefix(), key = start + order.id;
  await tx(async t => {
    await t("SELECT pg_advisory_xact_lock(hashtext($1))", [start]);
    const rows = await t<{key: string; value: RecordData}>(
      "SELECT key, value FROM settings WHERE key = $1 OR (starts_with(key, $2) AND value->>'number' = $3)",
      [key, start, issued.number]);
    if (rows.some(r => r.key !== key)) throw bad("doc_n", "Този номер вече е записан за друга поръчка на фирмата.");
    const revision = rows[0]?.value.revision || 0;
    if (input.revision !== revision) throw bad("conflict", "Данните са променени. Обнови отчета.");
    const entry = { ...issued, orderId: order.id, shop, orderNo: order.order_no, gross: order.gross, paym, revision: revision + 1,
      recordedBy: who, recordedAt: new Date().toISOString() };
    await t("INSERT INTO settings (key, value, updated_at) VALUES ($1, $2, now()) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()",
      [key, JSON.stringify(entry)]);
  });
  return { ok: true };
}
