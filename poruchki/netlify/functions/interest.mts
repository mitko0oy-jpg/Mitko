import type { Config } from "@netlify/functions";
import {getUser,requireUser} from "../lib/auth.mts";
import {hit, q, one} from "../lib/db.mts";
import {bad,body,clientIp,forbidden,getCookie,handle,json,notFound,tooMany} from "../lib/http.mts";
import {digest,parseInterest,planNames,shopBands} from "../lib/early-access.mts";

// Separate from companies, accounts and shopping carts. GET is private to the platform owner.
export default handle(async (req,ctx)=>{
  if(req.method==="GET") {
    if(!getCookie(req,"pr_s")) throw forbidden();
    const user=await requireUser(req,["admin"]);
    if(!user.owner) throw forbidden();
    const page=Number(new URL(req.url).searchParams.get("page") || 1);
    if(!Number.isSafeInteger(page) || page<1 || page>1000000) throw bad("page","Невалидна страница.");
    const size=50;
    const [stats, items, info] = await Promise.all([
      q(`SELECT (value->>'plan')::int AS plan, count(*)::int AS total,
         count(*) FILTER (WHERE updated_at>=NOW()-interval '7 days')::int AS recent
         FROM settings WHERE key LIKE 'platform:interest:v1:%' GROUP BY 1`),
      q(`SELECT updated_at AS created, value->>'name' AS name, value->>'email' AS email,
         (value->>'plan')::int AS plan,(value->>'shops')::int AS shops,value->>'shopCount' AS shop_count,value->>'source' AS source
         FROM settings WHERE key LIKE 'platform:interest:v1:%'
         ORDER BY updated_at DESC,key LIMIT $1 OFFSET $2`,[size,(page-1)*size]),
      one(`SELECT coalesce((SELECT (value->>'n')::bigint FROM settings WHERE key='platform:interest-opens'),0) AS opens,
        (SELECT updated_at FROM settings WHERE key='platform:interest-check') AS checked`),
    ]);
    return json({page,size,stats,items,info,planNames,shopBands});
  }
  if(req.method!=="POST") throw notFound();
  const data=await body(req,3500);
  const ip=digest(clientIp(req,ctx));
  if(data?.kind==="open") {
    // All non-signed-in form openings, not unique visitors.
    if(!getCookie(req,"pr_s") && await hit("interest:open:"+ip,60,600)){
      await q(`INSERT INTO settings (key,value,updated_at)
        VALUES ('platform:interest-opens','{"n":1}'::jsonb,now())
        ON CONFLICT (key) DO UPDATE SET value=jsonb_build_object('n',(settings.value->>'n')::bigint+1),updated_at=now()`);
    }
    return json({ok:true});
  }
  if(!await hit("interest:post:"+ip,20,600)) throw tooMany();
  if(data?.website) throw bad("form","Презареди страницата и опитай отново.");
  const item=parseInterest(data);
  if(item.error) throw bad("data",item.error);
  if(!item.data) throw bad("data","Провери данните си.");
  const check=item.data.email.endsWith(".test");
  if(check && !(getCookie(req,"pr_s") && (await getUser(req))?.owner))
    throw bad("email","Въведи имейл, на който можеш да получиш офертата.");
  if(!await hit("interest:email:"+digest(item.data.email),6,1800)) throw tooMany();
  // Use one write path, with an isolated, contact-free receipt for owner tests.
  // A repeated email cannot change a previous visitor's details.
  await q(`INSERT INTO settings (key,value,updated_at) VALUES ($1,$2::jsonb,now())
      ON CONFLICT (key) DO UPDATE SET updated_at=now() WHERE settings.key='platform:interest-check'`,
    [check ? "platform:interest-check" : item.key, JSON.stringify(check ? {test:true} : item.data)]);
  return json({ok:true});
});
export const config:Config={path:"/api/interest"};
