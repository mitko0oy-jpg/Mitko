// Блокирани клиенти: GET /api/blocked (the list; ?order=<id> – what can be blocked from that order), POST /api/blocked
// {items: [{kind: email|phone|name, value}]} or {order, kinds: [...]}, POST /api/blocked/remove {kind, value}.
import type { Config } from "@netlify/functions";
import { requireUser } from "../lib/auth.mts";
import { addBlocks, applyBlocked, blockList, matches, norm, removeBlock, type BlockKind } from "../lib/blocked.mts";
import { one } from "../lib/db.mts";
import { bad, body, handle, json, notFound, str, sub } from "../lib/http.mts";
import { companyId, ownOrder } from "../lib/tenant.mts";

async function person(id: number) {
  if (!Number.isSafeInteger(id) || id <= 0) throw notFound();
  await ownOrder(one, id);
  const o = await one<any>("SELECT id, customer_name AS name, phone, email FROM orders WHERE id = $1", [id]);
  return { id: Number(o.id), name: String(o.name || ""), phone: String(o.phone || ""), email: norm("email", o.email) ? String(o.email) : "" };
}

export default handle(async (req) => {
  const user = await requireUser(req);
  const [what] = sub(req, "/api/blocked");
  const company = companyId();
  if (req.method === "GET" && !what) {
    const id = new URL(req.url).searchParams.get("order");
    const list = await blockList(company);
    if (!id) return json({ list });
    const order = await person(Number(id));
    return json({ order, matched: matches(list, order), can: { phone: !!norm("phone", order.phone), email: !!order.email, name: !!norm("name", order.name) } });
  }
  if (req.method !== "POST") throw notFound();
  const b = await body(req);
  if (what === "remove") return json({ list: await removeBlock(company, str(b.kind, 10), str(b.value, 200)) });
  if (what) throw notFound();
  let items = b.items;
  let order = 0;
  if (b.order !== undefined) {
    const p = await person(Number(b.order));
    order = p.id;
    items = (Array.isArray(b.kinds) ? b.kinds : []).map((kind: BlockKind) => ({ kind, value: (p as any)[kind] }));
    if (!items.length) throw bad("block", "Избери по какво да блокирам клиента.");
  }
  const list = await addBlocks(company, items, user.name || user.email);
  return json({ list, ...(await applyBlocked(company, { earlier: true, order: order || undefined, userId: user.id })) });
});

export const config: Config = { path: ["/api/blocked", "/api/blocked/*"] };
