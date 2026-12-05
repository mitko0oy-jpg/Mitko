// Лаборатория: /api/lab – идеите за нови продукти и книги, оценката им, новите идеи от Claude и тестовете
// („🚀 Създай“: продажбената страница + рекламите, на пауза до „▶ Пусни теста“).
// Четенето – собственик и служител; промените и заявките към Claude – само собственикът на фирмата.
import type { Config } from "@netlify/functions";
import { requireUser } from "../lib/auth.mts";
import { body, handle, HttpError, json, notFound, sub } from "../lib/http.mts";
import { startJob } from "../lib/jobs.mts";
import { runAdsJob } from "../lib/ads-auto.mts";
import { sofiaDay } from "../lib/ads.mts";
import { addLabIdea, deleteLabIdea, editLabIdea, enqueueLab, genParams, labOverview, labJob, saveLabSettings } from "../lib/lab.mts";
import { checkTest, createTest, deleteTest, launchTest, metaChoices, retryTest, stopTest, testDetail, testsSummary } from "../lib/lab-test.mts";

/** The slow work (Claude thinks for a minute or two, kie.ai draws): the background function; without one (the local
 * server, the tests) – right here, for a while. */
async function kick(ctx: any) {
  if (await startJob("ads", ctx?.site?.url)) return { background: true };
  return { inline: await runAdsJob(Date.now() + 25_000, 300) };
}

const idOf = (v: unknown) => {
  const n = Number(v);
  if (!Number.isSafeInteger(n) || n <= 0) throw notFound();
  return n;
};

export default handle(async (req, ctx) => {
  const u = await requireUser(req);
  const [what, idPart, verb] = sub(req, "/api/lab");
  if (req.method === "GET") {
    if (!what) {
      const [ov, tests] = await Promise.all([labOverview(sofiaDay()), testsSummary()]);
      return json({ ...ov, tests });
    }
    if (what === "job") return json({ job: await labJob() });
    if (what === "tests" && idPart) return json(await testDetail(idOf(idPart)));
    if (what === "meta") {
      if (u.role !== "admin") throw new HttpError(403, "forbidden", "Само собственикът на фирмата.");
      const sp = new URL(req.url).searchParams;
      return json(await metaChoices(String(sp.get("account") || ""), Number(sp.get("idea")) || 0));
    }
    throw notFound();
  }
  if (req.method !== "POST") throw notFound();
  if (u.role !== "admin") throw new HttpError(403, "forbidden", "Само собственикът на фирмата може да променя Лабораторията.");
  const b = await body(req);
  const by = `user:${u.id}`;
  switch (what) {
    case "generate": {
      const job = await enqueueLab(genParams(b), by);
      return json({ job, run: await kick(ctx) });
    }
    case "settings":
      return json({ settings: await saveLabSettings(b) });
    case "kick":
      return json({ run: await kick(ctx) });
    case "ideas": {
      if (!idPart) return json({ idea: await addLabIdea(b, by) });
      const id = idOf(idPart);
      if (verb === "delete") return json(await deleteLabIdea(id));
      // „🚀 Създай“: the page and the ads for this idea – in the background.
      if (verb === "create") {
        const test = await createTest(id, b, by);
        return json({ test, run: await kick(ctx) });
      }
      if (verb) throw notFound();
      return json({ idea: await editLabIdea(id, b) });
    }
    case "tests": {
      const id = idOf(idPart);
      if (verb === "launch") return json({ test: await launchTest(id, by) });
      if (verb === "stop") return json({ test: await stopTest(id, by) });
      if (verb === "check") return json({ test: await checkTest(id) });
      if (verb === "delete") return json(await deleteTest(id));
      if (verb === "retry") {
        const test = await retryTest(id, by);
        return json({ test, run: await kick(ctx) });
      }
      throw notFound();
    }
  }
  throw notFound();
});

export const config: Config = { path: ["/api/lab", "/api/lab/*"] };
