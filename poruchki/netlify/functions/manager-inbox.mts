import type { Config } from "@netlify/functions";
import { requireUser } from "../lib/auth.mts";
import { bad, handle, HttpError, json } from "../lib/http.mts";
import { managerInbox } from "../lib/manager-inbox.mts";

export default handle(async req => {
  await requireUser(req, ["admin", "staff"]);
  if (req.method !== "GET") throw new HttpError(405, "method", "Неподдържана заявка.");
  const params = new URL(req.url).searchParams;
  const account = params.get("account") || "";
  if (!/^act_\d{3,30}$/.test(account) || params.getAll("account").length !== 1)
    throw bad("account", "Избери рекламен профил.");
  return json(await managerInbox(account, params.get("refresh") === "1"));
});

export const config: Config = { path: "/api/manager-inbox" };
