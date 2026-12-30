// Публично: картинка 1×1 в имейлите за незавършени поръчки (/e/<ключ>.gif). Когато пощата на клиента я зареди,
// се записва само кога писмото е отворено за първи път – без адрес, устройство и бисквитки. Отговорът е един
// и същ за всеки ключ, за да не казва дали такъв има.
import type { Config } from "@netlify/functions";
import { markOpened } from "../lib/reminders.mts";

const GIF = Uint8Array.from(atob("R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7"), (c) => c.charCodeAt(0));

export default async (req: Request) => {
  if (req.method !== "GET" && req.method !== "HEAD") return new Response(null, { status: 405 });
  const key = /^\/e\/([A-Za-z0-9_-]{16})\.gif$/.exec(new URL(req.url).pathname)?.[1];
  // A HEAD is a mail scanner checking the link, not a person reading.
  if (key && req.method === "GET") await markOpened(key).catch(() => {});
  return new Response(req.method === "HEAD" ? null : GIF, {
    headers: { "content-type": "image/gif", "cache-control": "no-store, max-age=0", "x-content-type-options": "nosniff", "x-robots-tag": "noindex" },
  });
};

export const config: Config = { path: "/e/*" };
