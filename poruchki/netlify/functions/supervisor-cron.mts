import type {Config} from "@netlify/functions";
import {withCompany,ENV_COMPANY} from "../lib/tenant.mts";
import {journal} from "../lib/supervisor-learning.mts";

export default async function evening(){
  const hour=new Intl.DateTimeFormat("en-GB",{timeZone:"Europe/Sofia",hour:"2-digit",hourCycle:"h23"}).format(new Date());
  if(hour!=="20")return;
  const report=await withCompany(ENV_COMPANY,()=>journal(true));
  console.log("Supervisor coaching",report.day,report.entries?.length,!!report.limited);
}
export const config:Config={schedule:"15 17,18 * * *"};
