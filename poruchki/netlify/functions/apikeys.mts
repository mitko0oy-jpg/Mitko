// Потребители → „API ключове“ (само собственикът): ключове за външни фирми, които четат и коригират поръчките
// на избраните магазини от своята система през /api/v1 (виж lib/apikeys.mts и /api-docs/).
import type { Config } from "@netlify/functions";
import { changeKey, createKey, listKeys, PERM_NAME, PERMS, revokeKey } from "../lib/apikeys.mts";
import { requireUser } from "../lib/auth.mts";
import { body, handle, json, notFound, sub } from "../lib/http.mts";

export default handle(async (req) => {
  const user = await requireUser(req, ["admin"]);
  const [idStr, action] = sub(req, "/api/apikeys");
  if (req.method === "GET" && !idStr) return json({ keys: await listKeys(), perms: PERMS.map((p) => ({ id: p, name: PERM_NAME[p] })) });
  if (req.method !== "POST") throw notFound();
  const b = await body(req);
  if (!idStr) return json(await createKey(b, user.id));
  const id = Number(idStr);
  if (!Number.isSafeInteger(id) || id <= 0) throw notFound();
  if (action === "change") return json(await changeKey(id, b));
  if (action === "revoke") return json(await revokeKey(id));
  throw notFound();
});

export const config: Config = { path: ["/api/apikeys", "/api/apikeys/*"] };
