import { q, tx, type Q } from "./db.mts";
import { bad, notFound } from "./http.mts";
import { describePlan, validSelection, fits, type Selection } from "./plan-policy.mts";

export function selection(value:unknown, allowTest=false):Selection {
  if(!validSelection(value,allowTest)) throw bad("plan","Избери валиден абонаментен план.");
  return {level:value.level,extra:value.extra,...(value.tester ? {tester:true as const} : {})};
}
export async function planFor(id:number, run:Q=q) {
  const [row] = await run("SELECT value FROM settings WHERE key=$1",["tier@"+id]);
  return describePlan(row?.value);
}
export async function lockCapacity(run:Q,id:number) {
  // All changes to capacity and active shops take the same company lock. Read again after the lock.
  const [company]=await run("SELECT id FROM companies WHERE id=$1 FOR UPDATE",[id]);
  if(!company) throw notFound();
}
export async function activeCount(run:Q,id:number,except="") {
  const [row]=await run("SELECT count(*)::int AS n FROM shops WHERE company_id=$1 AND active AND id<>$2",[id,except]);
  return Number(row.n);
}
export async function reserveShop(run:Q,id:number,shop="") {
  await lockCapacity(run,id);
  const plan=await planFor(id,run);
  if(plan.limit===null) return;
  if(!fits(plan.limit,1+await activeCount(run,id,shop)))
    throw bad("shops_limit",`План „${plan.name}“ позволява до ${plan.limit} активни магазина. Спри друг магазин или избери по-висок план.`);
}
export async function savePlan(run:Q,id:number,value:unknown,actor:number,allowTest=false) {
  const pick=selection(value,allowTest && id!==1);
  await lockCapacity(run,id);
  const limit=describePlan(pick).limit;
  const count=await activeCount(run,id);
  if(!fits(limit,count)) throw bad("shops_limit",`Фирмата има ${count} активни магазина. Първо намали броя им до ${limit}.`);
  await run(`INSERT INTO settings(key,value) VALUES($1,$2::jsonb)
    ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=now()`,
    ["tier@"+id,JSON.stringify({...pick,actor,at:new Date().toISOString()})]);
  await run("DELETE FROM settings WHERE key=$1",["tier_request@"+id]);
}
export async function requestPlan(id:number,value:unknown,by:number) {
  return tx(async run=>{
    await lockCapacity(run,id);
    if(value===null) {
      await run("DELETE FROM settings WHERE key=$1",["tier_request@"+id]);
      return;
    }
    const pick=selection(value);
    const current=await planFor(id,run);
    if(current.legacy || (pick.level===current.level && pick.extra===current.extra))
      throw bad("same_plan","Този достъп вече е активен.");
    if(!fits(describePlan(pick).limit,await activeCount(run,id))) throw bad("shops_limit","Избраният план е за по-малко магазини от активните в момента.");
    await run(`INSERT INTO settings(key,value) VALUES($1,$2::jsonb)
      ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=now()`,
      ["tier_request@"+id,JSON.stringify({...pick,by,at:new Date().toISOString()})]);
  });
}
