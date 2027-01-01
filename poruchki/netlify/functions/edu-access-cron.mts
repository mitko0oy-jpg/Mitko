import type { Config, Context } from "@netlify/functions";
import { clearOldSheets } from "../lib/edu-sheets.mts";
import { eduTick } from "../lib/edu-access.mts";
import { startJob } from "../lib/jobs.mts";
import { ENV_COMPANY, withCompany } from "../lib/tenant.mts";

// Only queue work for an active physical pack with a waybill. Never run on previews.
export default async (_req:Request, context:Context) => {
  if (context.deploy.context !== "production" || !context.deploy.published) return;
  await withCompany(ENV_COMPANY,async()=>{
    await clearOldSheets().catch(()=>console.error("Неуспешно почистване на листовете за достъп."));
    if (await eduTick() && !await startJob("edu-access",context.site.url))
      throw Error("Неуспешен старт на проверката за 27-те теми.");
  });
};
export const config:Config={schedule:"*/5 * * * *"};
