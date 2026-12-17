// Запазване на поръчки за MySpeedy, проверка и свързване на потвърдената товарителница.
import type { Config } from "@netlify/functions";
import { requireUser } from "../lib/auth.mts";
import { body, handle, HttpError, json } from "../lib/http.mts";
import { listHolds, transfer } from "../lib/speedy-transfer.mts";

export default handle(async req => {
  const user = await requireUser(req, ["admin", "staff"]);
  if (req.method === "GET") return json(await listHolds());
  if (req.method !== "POST") throw new HttpError(405, "method", "Неподдържана заявка.");
  if (req.headers.get("sec-fetch-site") === "cross-site") throw new HttpError(403, "origin", "Влез през OrderDesk.");
  return json(await transfer(await body(req, 2048), user.id));
});
export const config:Config = {path:"/api/speedy-transfer"};
