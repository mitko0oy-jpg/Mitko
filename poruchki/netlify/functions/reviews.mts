// Отзивите на клиентите за екипа: списъкът (по магазин, „искат внимание“, непрегледани), „Прегледано“ и скриване.
import type { Config } from "@netlify/functions";
import { requireUser } from "../lib/auth.mts";
import { bad, body, handle, json, notFound, str, sub } from "../lib/http.mts";
import { listReviews, setHandled, setHidden } from "../lib/reviews.mts";

export default handle(async (req) => {
  const user = await requireUser(req);
  const [idText, action] = sub(req, "/api/reviews");
  if (req.method === "GET" && !idText) {
    const u = new URL(req.url).searchParams;
    return json(await listReviews({ shop: str(u.get("shop"), 40), only: str(u.get("only"), 10), page: Number(u.get("page")) || 1 }));
  }
  const id = Number(idText);
  if (req.method !== "POST" || !Number.isSafeInteger(id) || id <= 0) throw notFound();
  const on = (await body(req))?.on !== false;
  if (action === "handled") await setHandled(id, on, user.name || user.email);
  else if (action === "hide") {
    if (user.role !== "admin") throw bad("admin", "Само собственикът може да скрива отзиви.");
    await setHidden(id, on);
  } else throw notFound();
  return json({ ok: true });
});

export const config: Config = { path: ["/api/reviews", "/api/reviews/*"] };
