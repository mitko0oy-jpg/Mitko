// Блокирани клиенти: a list per company (settings blocked@<company>) of e-mails, phones and names. The shop's new
// orders and the unfinished carts of someone on it are refused („Отказана“, in the shop too) and archived by themselves:
// no call, SMS, e-mail or waybill, not in the numbers. First case: Meta's own robot, which fills in the shops' checkout
// every day with a made-up customer and changing phones – that is why a name can be blocked too.
// The site itself is never closed to anyone: a robot that checks the ads must still be able to open the page.
import { getSetting, one, q, setSetting } from "./db.mts";
import { addEvent } from "./edit.mts";
import { HttpError } from "./http.mts";
import { cancelOrder } from "./manage.mts";
import { withCompany } from "./tenant.mts";

export type BlockKind = "email" | "phone" | "name";
export type Block = { kind: BlockKind; value: string; at: string; by: string };
type Person = { name?: string | null; phone?: string | null; email?: string | null };

export const KIND_BG: Record<BlockKind, string> = { email: "имейл", phone: "телефон", name: "име" };
const MAX = 500;
const key = (company: number) => `blocked@${company}`;

/** SQL: orders that count – not the ones refused because of the list. */
export const notBlocked = (col = "o.block_state") => `${col} IS DISTINCT FROM 'blocked'`;

/** The value as it is compared: small letters, the last 9 digits of a phone. "" = nothing to compare by. */
export function norm(kind: BlockKind, v: unknown): string {
  const t = String(v ?? "").replace(/\s+/g, " ").trim().toLowerCase();
  if (kind === "phone") {
    const d = t.replace(/\D/g, "");
    return d.length >= 9 && d.length <= 15 ? d.slice(-9) : "";
  }
  // ConvertBuilder writes "<number>@no.email" when the customer gave no e-mail.
  if (kind === "email") return /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(t) && !/@(no\.email|noemail\.)/.test(t) ? t.slice(0, 200) : "";
  // One word („Иван“) would stop too many people.
  return t.split(" ").length >= 2 && t.length >= 5 ? t.slice(0, 120) : "";
}

export const blockList = async (company: number): Promise<Block[]> => (await getSetting<Block[]>(key(company))) || [];

/** What of the list this person is on. */
export function matches(list: Block[], p: Person): Block[] {
  if (!list.length) return [];
  const own: Record<BlockKind, string> = { email: norm("email", p.email), phone: norm("phone", p.phone), name: norm("name", p.name) };
  return list.filter((b) => own[b.kind] && own[b.kind] === b.value);
}

const why = (b: Block[]) => b.map((x) => `${KIND_BG[x.kind]} ${x.kind === "phone" ? `…${x.value}` : x.value}`).join(", ");

export async function addBlocks(company: number, items: any[], by: string): Promise<Block[]> {
  const list = await blockList(company);
  if (!Array.isArray(items) || !items.length) throw new HttpError(400, "block", "Избери по какво да блокирам клиента.");
  for (const it of items.slice(0, 20)) {
    const kind = it?.kind as BlockKind;
    if (!(kind in KIND_BG)) throw new HttpError(400, "block", "Може да се блокира имейл, телефон или име.");
    const value = norm(kind, it.value);
    if (!value) {
      const say = { email: "Провери имейла.", phone: "Провери телефона – поне 9 цифри.", name: "Напиши името и фамилията – само едно име би спряло и други хора." };
      throw new HttpError(400, "block", say[kind]);
    }
    if (!list.some((b) => b.kind === kind && b.value === value)) list.unshift({ kind, value, at: new Date().toISOString(), by });
  }
  if (list.length > MAX) throw new HttpError(400, "block", `Списъкът е пълен (${MAX}). Махни някой стар запис.`);
  await setSetting(key(company), list);
  return list;
}

export async function removeBlock(company: number, kind: string, value: string): Promise<Block[]> {
  const list = (await blockList(company)).filter((b) => !(b.kind === kind && b.value === value));
  await setSetting(key(company), list);
  return list;
}

// Not sent, not paid and nobody has confirmed it: what may be refused without asking.
const OPEN = `o.stage IN ('new', 'duplicate', 'abandoned') AND o.archived_at IS NULL AND o.confirmed_at IS NULL AND NOT o.paid`;
const UNSENT = `o.tracking_no IS NULL AND NOT o.cb_shipped AND o.parcel_status IS NULL`;

/** Refuses one order and puts it in the archive. False when it was sent (or taken by someone) meanwhile. */
async function refuse(id: number, by: Block[], userId: number | null): Promise<boolean> {
  const took = await one("UPDATE orders SET block_state = 'blocked' WHERE id = $1 AND block_state IS DISTINCT FROM 'blocked' RETURNING id", [id]);
  if (!took) return false;
  try {
    await cancelOrder(id, `Блокиран клиент (${why(by)})`, userId, { who: userId ? null : "OrderDesk" });
  } catch (e) {
    await q("UPDATE orders SET block_state = NULL WHERE id = $1", [id]);
    if (e instanceof HttpError) return false;
    throw e;
  }
  await q("UPDATE orders SET archived_at = coalesce(archived_at, now()) WHERE id = $1", [id]);
  return true;
}

/**
 * Goes through the shop's orders and carts that are still open and refuses those of the blocked customers.
 *  shop    – only this shop (a new order just came in); otherwise every shop of the company
 *  earlier – right after someone is added: their already refused orders (90 days) leave the list and the numbers too
 *  order   – the order the button was pressed on: refused even if it was made by hand or confirmed
 */
export async function applyBlocked(company: number, opts: { shop?: string; earlier?: boolean; order?: number; userId?: number | null } = {}): Promise<{ refused: number; hidden: number }> {
  const out = { refused: 0, hidden: 0 };
  const list = await blockList(company);
  if (!list.length) return out;
  const inShop = opts.shop ? "AND o.shop = $2" : "";
  const rows = await q<any>(
    `SELECT o.id, o.customer_name AS name, o.phone, o.email, o.stage
       FROM orders o JOIN shops s ON s.id = o.shop
      WHERE s.company_id = $1 ${inShop} AND o.block_state IS NULL AND ${UNSENT} AND (
            (o.source IN ('shop', 'abandoned') AND ${OPEN} AND o.ordered_at > now() - interval '30 days')
            ${opts.earlier ? "OR (o.stage = 'canceled' AND o.ordered_at > now() - interval '90 days')" : ""}
            ${opts.order ? `OR (o.id = ${Number(opts.order)} AND o.stage IN ('new', 'duplicate', 'abandoned'))` : ""})
      ORDER BY o.id`,
    opts.shop ? [company, opts.shop] : [company],
  );
  await withCompany(company, async () => {
    for (const o of rows) {
      const hit = matches(list, o);
      if (!hit.length) continue;
      if (o.stage === "canceled") {
        await q("UPDATE orders SET block_state = 'blocked', archived_at = coalesce(archived_at, now()) WHERE id = $1", [o.id]);
        await addEvent(Number(o.id), "archive", `Блокиран клиент (${why(hit)}) – поръчката е в архива и не се брои`, {}, opts.userId ?? null, opts.userId ? null : "OrderDesk");
      } else if (await refuse(Number(o.id), hit, opts.userId ?? null)) out.refused++;
    }
  });
  if (!opts.shop) {
    const carts = await q<any>(
      `SELECT l.id, l.name, l.phone, l.email FROM leads l JOIN shops s ON s.id = l.shop
        WHERE s.company_id = $1 AND l.status = 'open' AND l.order_id IS NULL AND l.last_at > now() - interval '30 days'`,
      [company],
    );
    const ids = carts.filter((l) => matches(list, l).length).map((l) => l.id);
    if (ids.length) out.hidden = (await q("UPDATE leads SET status = 'dismissed' WHERE id = ANY($1) AND status = 'open' RETURNING id", [ids])).length;
  }
  return out;
}

/** A cart just saved (saveLead): hidden at once when its customer is on the list – no reminder ever goes out. */
export async function hideBlockedCart(shop: string, cart: { id: number } & Person) {
  const r = await one<{ list: Block[] | null }>("SELECT x.value AS list FROM shops s JOIN settings x ON x.key = 'blocked@' || s.company_id WHERE s.id = $1", [shop]);
  if (r?.list?.length && matches(r.list, cart).length) await q("UPDATE leads SET status = 'dismissed' WHERE id = $1 AND status = 'open'", [cart.id]);
}
