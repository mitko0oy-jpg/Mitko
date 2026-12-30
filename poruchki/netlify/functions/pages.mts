// „Страници“ – конструкторът на продаващи страници за екипа: списъкът, новата страница (празна или с текстове от
// AI), редакторът (запази, преглед, версии, публикувай), снимките и асистентът.
import type { Config } from "@netlify/functions";
import { requireUser } from "../lib/auth.mts";
import { runAdsJob } from "../lib/ads-auto.mts";
import { bad, body, env, handle, json, notFound, sub } from "../lib/http.mts";
import { startJob } from "../lib/jobs.mts";
import { cleanDoc, kitForEditor, lintDoc, pageHtml } from "../lib/page-kit.mts";
import { aiReady, answerPending, archivePage, askAssistant, createPage, getPage, listPages, pageLight, pageShops, publishPage, renamePage, restoreVersion, rewritePage, savePage, shopPictures, unpublishPage, uploadPicture } from "../lib/pages.mts";

const site = () => (env("URL") || "https://mitko-poruchki.netlify.app").replace(/\/$/, "");
/** The slow work (Claude) goes to the background function; without one (the local server, the tests) – right here. */
async function kick(ctx: any) {
  if (await startJob("ads", ctx?.site?.url)) return { background: true };
  return { inline: await runAdsJob(Date.now() + 25_000, 300) };
}

export default handle(async (req, ctx) => {
  const u = await requireUser(req);
  const who = u.name || u.email || `user:${u.id}`;
  const [a, b] = sub(req, "/api/pages");
  const sp = new URL(req.url).searchParams;
  const id = Number(a);
  const isId = /^\d{1,12}$/.test(a || "");

  if (req.method === "GET") {
    if (!a) return json({ pages: await listPages(), shops: await pageShops(), kit: kitForEditor(), ai: aiReady(), site: site(), admin: u.role === "admin" });
    if (a === "pictures") return json({ pictures: await shopPictures(String(sp.get("shop") || "")) });
    if (isId && !b) return json({ ...(await getPage(id)), site: site() });
    if (isId && b === "light") return json(await pageLight(id));
    throw notFound();
  }
  if (req.method !== "POST") throw notFound();
  const input = await body<any>(req, a === "upload" ? 2_200_000 : 400_000);

  // The draft as the customers would see it – nothing is saved.
  if (a === "preview") {
    const doc = cleanDoc(input?.doc);
    return json({ html: pageHtml(doc, { noindex: true, draft: true }), issues: lintDoc(doc) });
  }
  if (a === "upload") return json(await uploadPicture(input?.data));
  if (!a) {
    const r = await createPage(input, who);
    return json({ ...r, run: r.job ? await kick(ctx) : null });
  }
  if (!isId) throw notFound();
  switch (b) {
    case "save":
      return json(await savePage(id, input, who));
    case "rename":
      await renamePage(id, input?.name);
      return json({ ok: true });
    case "restore":
      return json(await restoreVersion(id, Number(input?.n), who));
    case "write": {
      const r = await rewritePage(id, input, who);
      return json({ ...r, run: await kick(ctx) });
    }
    case "assist": {
      const r = await askAssistant(id, input?.text, who);
      return json({ ...r, run: await kick(ctx) });
    }
    case "confirm":
      return json(await answerPending(id, input?.yes === true, who));
    case "kick":
      return json(await kick(ctx));
  }
  // What the customers see and removing a page – the owner only.
  if (u.role !== "admin") throw bad("admin", "Само собственикът може да пуска и да маха страници.");
  if (b === "publish") return json(await publishPage(id));
  if (b === "unpublish") {
    await unpublishPage(id);
    return json({ ok: true });
  }
  if (b === "archive") {
    await archivePage(id);
    return json({ ok: true });
  }
  throw notFound();
});

export const config: Config = { path: ["/api/pages", "/api/pages/*"] };
