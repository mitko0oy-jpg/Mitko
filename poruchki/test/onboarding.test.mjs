import test from "node:test";
import assert from "node:assert/strict";
import {createServer} from "node:http";
import {NetlifyDB} from "@netlify/database-dev";
import {closeDatabase,q,one} from "../netlify/lib/db.mts";
import {withCompany} from "../netlify/lib/tenant.mts";
import {createSession} from "../netlify/lib/auth.mts";
import {domainOf,publicIPv4,detectStore} from "../netlify/lib/onboarding-site.mts";
import {connectShop,cleanDraft} from "../netlify/lib/onboarding.mts";
import {completeReply,helpQuestion} from "../netlify/lib/onboarding-ai.mts";
import {testShop} from "../netlify/lib/support.mts";
import handler from "../netlify/functions/onboarding.mts";

test("Setup uses only a public hostname; ignore checkout links, credentials and reserved addresses",()=>{
  assert.equal(domainOf("https://Myshop.bg/products?id=24#x"),"myshop.bg");
  for(const raw of ["::1","localhost","[::1]","xy.local","127.1","0x7f000001","http://u:p@shop.bg","https://ok.bg:123","file:///xx","x.invalid"])
    assert.throws(()=>domainOf(raw),raw);
  for(const ip of ["10.0.0.1","0.1.1.1","127.0.0.2","::1","169.254.169.254","100.65.0.1","172.18.4.3","192.168.10.1","192.0.2.1","224.1.1.1"])assert.equal(publicIPv4(ip),false);
  assert.equal(publicIPv4("8.8.8.8"),true);
});
test("Setup detects platforms, language, market and services without storing site HTML",()=>{
  const hints=detectStore("myshop-ro.convertbuilder.com",'<html lang="en"><title>Atelier | Test</title><p>Спиди</p><script>fbq("init");</script>');
  assert.deepEqual(hints,{read:true,title:"Atelier",market:"RO",domain:"myshop-ro.convertbuilder.com",platform:"convertbuilder",hints:["speedy","meta"]});
  assert.equal(detectStore("sample.com",'<html lang="el"><body>woocommerce</body>').market,"GR");
  assert.equal(detectStore("sample.com","woocommerce").platform,"woocommerce");
  assert.equal(detectStore("sample.myshopify.com","").platform,"shopify");
  assert.equal(detectStore("sample.com","").platform,"");
});
test("No secret fields in onboarding progress, no credentials in help",()=>{
  const draft=cleanDraft({market:"GR",services:["meta","meta","invented"],step:"unknown",password:"PRIVATE",key:"PRIVATE",token:"PRIVATE",shop:"",domain:"shop.gr/?q=PRIVATE"});
  assert.deepEqual(draft.services,["meta"]);assert.equal(draft.step,"site");
  assert.equal(JSON.stringify(draft).includes("PRIVATE"),false);
  for(const msg of ["токен: SECRET","user@shop.bg","Bearer SECRET","https://abc.bg/","парола=123","0900000000"])assert.throws(()=>helpQuestion(msg));
  assert.equal(helpQuestion("Къде е ключът?"),"Къде е ключът?");
});
test("Only full AI answers without internal connection states are shown",()=>{
  assert.equal(completeReply("Провери полето.","end_turn"),true);
  assert.equal(completeReply("Провери полето.","max_tokens"),false);
  assert.equal(completeReply("Въведи адреса в стъп","end_turn"),false);
  assert.equal(completeReply("Статусът е „missing“.","end_turn"),false);
});
test("Guided setup: session roles, tenant-scoped progress and checked store import, no communication",async()=>{
  const db=new NetlifyDB({logger:()=>{}});
  process.env.NETLIFY_DB_URL=await db.start();
  globalThis.Netlify={env:{get:k=>process.env[k]}};
  process.env.SECRET_KEY="onboarding-test-only-0000000000000000000000";
  process.env.SPEEDY_USER="hidden";process.env.SPEEDY_PASS="hidden";
  process.env.AGENT_TOKEN="a".repeat(34);
  delete process.env.ANTHROPIC_API_KEY;
  const url="https://app.example.org/api/onboarding";
  const call=async(cookie,path="",data)=>{
    const res=await handler(new Request(url+path,{method:data?"POST":"GET",headers:{cookie,"content-type":"application/json"},body:data?JSON.stringify(data):undefined}),{});
    return {status:res.status,data:await res.json()};
  };
  const requests=[];
  const stub=createServer(async(req,res)=>{
    let payload="";
    for await(const chunk of req)payload+=chunk;
    requests.push({url:req.url,method:req.method,payload});
    res.setHeader("content-type","application/json");
    if(req.url.startsWith("/v1/messages"))return res.end(JSON.stringify({
      id:"msg_test",role:"assistant",type:"message",content:[{type:"text",text:"Избери своя магазин."}],
      model:"test",stop_reason:"end_turn",usage:{input_tokens:10,output_tokens:5}
    }));
    if(req.headers.authorization!=="Bearer TEST_BA_VALID_12345")res.statusCode=401;
    res.end('{"data":[]}');
  });
  await new Promise(resolve=>stub.listen(0,"127.0.0.1",resolve));
  process.env.BIGARENA_API_URL=process.env.ANTHROPIC_BASE_URL="http://127.0.0.1:"+stub.address().port;
  try{
    await db.applyMigrations("netlify/database/migrations");
    const {id:co}=await one("INSERT INTO companies(name) VALUES ('Second') RETURNING id");
    async function login(company,role,email){
      const u=await one("INSERT INTO users(company_id,role,email,password_hash,shops) VALUES ($1,$2,$3,'-',CASE WHEN $2='partner' THEN ARRAY['demo']::text[] ELSE NULL END) RETURNING id",[company,role,email]);
      return (await createSession(new Request(url),u.id)).split(";")[0];
    }
    const a=await login(1,"admin","a@example.org"),b=await login(co,"admin","b@example.org"),staff=await login(co,"staff","s@example.org");
    assert.equal((await call("")).status,401);
    assert.equal((await call(staff)).status,403);
    assert.equal((await call(staff,"/connect",{provider:"meta"})).status,403);
    assert.deepEqual((await call(b,"/entry")).data,{start:true,resume:false,guide:true});
    assert.equal((await call(staff,"/guide",{})).status,403);
    assert.equal((await call(b,"/guide",{})).status,200);
    assert.deepEqual((await call(b,"/entry")).data,{start:true,resume:false,guide:false});
    assert.equal((await call(a,"/entry")).data.guide,true);
    const support=(cookie,opts={})=>call(cookie,"/support",{screen:"poruchki",action:"ask",question:"Къде да намеря поръчка?",...opts});
    assert.equal((await support("")).status,401);
    const partner=await login(co,"partner","partner@example.org");
    for(const u of [staff,partner,b]){
      assert.equal((await support(u,{action:"reports"})).status,403);
      assert.equal((await support(u,{action:"resolve",key:"platform:registration",count:1})).status,403);
      assert.equal((await support(u,{question:"паролата ми е secrettext"})).status,400);
      assert.equal((await support(u,{previous:"raw@example.org"})).status,400);
      assert.equal((await support(u)).data.guide,"orders");
    }
    for(const u of [staff,partner]){
      assert.equal((await support(u,{action:"probe"})).status,403);
      assert.equal((await support(u,{question:"Свържи Спиди"})).data.action,null);
      assert.equal((await call(u,"/store",{shop:"bg"})).status,403);
    }
    assert.equal((await support(b,{question:"Не мога да настроя Спиди"})).data.action.kind,"login");
    assert.equal((await support(b,{question:"Свържи магазин"})).data.action.kind,"setup");
    const how=await support(b,{question:"Как да проверя поръчка по телефон?"});
    assert.equal(how.data.suspect,false);
    assert.equal(how.data.guide,"orders");
    assert.equal((await support(b,{question:"Свържи Meta"})).data.action.kind,"token");
    assert.equal((await support(b,{action:"execute",provider:"speedy"})).status,400);
    await q("UPDATE users SET is_owner=true WHERE email='a@example.org'");
    const failure={question:"Бутонът блокира PRIVATE",check:"repeated",status:503};
    assert.equal((await support(b,failure)).data.logged,true);
    assert.equal((await support(b,failure)).data.logged,true);
    const reports=(await support(a,{action:"reports"})).data.reports;
    assert.equal(reports.length,1);
    assert.equal(reports[0].company,"Second");
    assert.equal(reports[0].count,2);
    assert.equal(reports[0].status,503);
    assert.doesNotMatch(JSON.stringify(reports),/PRIVATE|example.org/);
    assert.equal((await support(a,{action:"resolve",key:"platform:registration",count:1})).status,400);
    assert.equal((await support(a,{action:"resolve",key:reports[0].key,count:1})).status,400);
    assert.deepEqual((await support(a,{action:"resolve",key:reports[0].key,count:2})).data.reports,[]);
    const before=(await call(b)).data;
    assert.equal(before.statuses.speedy,"missing");
    assert.equal(before.statuses.calls,"restricted");
    assert.equal(before.statuses.gmail,"restricted");
    assert.equal((await call(a)).data.statuses.speedy,"configured");
    const r=await call(b,"/progress",{market:"RO",step:"profile",domain:"shop.ro",key:"SECRET",token:"SECRET"});
    assert.equal(r.status,200);assert.equal(r.data.progress.currency,"RON");
    assert.equal((await call(b,"/entry")).data.resume,true);
    assert.equal((await call(a)).data.progress,null);
    assert.ok(!(await one("SELECT value::text AS v FROM settings WHERE key LIKE 'onboarding:v1%'")).v.includes("SECRET"));
    assert.equal((await call(b,"/help",{step:"store",question:"Къде е ключът?"})).data.ai,false);
    assert.equal((await call(b,"/help",{question:"token: SECRET"})).status,400);
    const log=[];
    const fake=async domain=>async(url,opts)=>{
      assert.equal(domain,"shop.ro");assert.equal(opts.headers.Authorization,"Bearer TEST_ACCESS");
      const path=new URL(url).pathname;
      log.push([opts.method,path]);
      if(path.endsWith("webhooks"))return Response.json({id:"hook-1"});
      if(path.endsWith("products"))return Response.json({items:[{id:12,name:"cup",price:10}]});
      return Response.json({items:[{id:7,total:150,currency:"RON",customerName:"REDACT_ME"}],totalCount:1});
    };
    const draft={domain:"shop.ro",label:"Atelier",platform:"convertbuilder",market:"RO",key:"TEST_ACCESS"};
    const run=fn=>withCompany(Number(co),fn);
    await assert.rejects(run(()=>connectShop(draft,"https://app.example.org",async()=>async()=>Response.json({error:"bad"}))));
    assert.equal((await call(b)).data.shops.length,0);
    const saved=await run(()=>connectShop(draft,"https://app.example.org",fake));
    assert.deepEqual(saved.warnings,[]);
    const cfg=(await call(b)).data;
    assert.equal(cfg.shops[0].orders,1);assert.equal(cfg.shops[0].products,1);assert.ok(cfg.shops[0].hook);
    assert.equal(cfg.shops[0].market,"RO");assert.equal(cfg.shops[0].currency,"RON");
    assert.doesNotMatch(JSON.stringify(cfg),/TEST_ACCESS|REDACT_ME|hook-1|hidden/);
    await run(()=>connectShop({shop:saved.id},"https://app.example.org",fake));
    assert.deepEqual(log.filter(x=>x[0]==="POST"),[["POST","/api/site/webhooks"]]);
    assert.equal((await call(b)).data.shops[0].orders,1);
    assert.equal((await call(a)).data.shops.length,0);
    assert.equal((await call(a,"/store",{shop:saved.id})).status,400);
    assert.equal((await support(a,{action:"probe",shop:saved.id})).status,400);
    assert.equal(await run(()=>testShop(saved.id,fake)),true);
    assert.equal(log.at(-1)[0],"GET");
    await assert.rejects(withCompany(1,()=>testShop(saved.id,fake)));
    assert.equal((await call(a,"/progress",{shop:saved.id})).status,400);
    assert.equal((await call(a,"/connect",{provider:"bigarena",shop:saved.id})).status,400);
    assert.equal((await call(b,"/connect",{provider:"calls"})).status,400);
    const ba=token=>call(b,"/connect",{provider:"bigarena",shop:saved.id,token});
    assert.equal((await ba("TEST_BA_INVALID_12345")).status,400);
    assert.equal((await call(b)).data.shops[0].bigarena,"missing");
    assert.equal((await ba("TEST_BA_VALID_12345")).status,200);
    assert.equal((await ba("TEST_BA_NEW_12345")).status,400);
    const connected=(await call(b)).data;
    assert.equal(connected.shops[0].bigarena,"configured");
    assert.doesNotMatch(JSON.stringify(connected),/TEST_BA_|TEST_ACCESS/);
    assert.deepEqual(requests.map(r=>[r.method,r.url]),Array(2).fill(["GET","/api/v1/orders?per_page=1"]));
    process.env.ANTHROPIC_API_KEY="test-local-only";
    const help=await call(b,"/help",{step:"bigarena",shop:saved.id,market:"RO",token:"PRIVATE",question:"Как да продължа?"});
    assert.deepEqual(help.data,{ai:true,answer:"Избери своя магазин."});
    assert.equal(requests.length,3);
    const content=JSON.parse(JSON.parse(requests[2].payload).messages[0].content);
    assert.equal(content.statuses.bigarena,"запазена връзка");
    assert.equal(content.market,"RO");
    assert.doesNotMatch(requests[2].payload,/PRIVATE|REDACT_ME|shop\.ro|TEST_BA_|TEST_ACCESS|Atelier/);
    const supportAI=await support(b,{question:"Как да свържа BigArena?",shop:saved.id,token:"PRIVATE",password:"PRIVATE"});
    assert.equal(supportAI.data.ai,true);
    assert.equal(supportAI.data.action.kind,"link");
    assert.equal(requests.length,4);
    assert.doesNotMatch(requests[3].payload,/PRIVATE|REDACT_ME|shop\.ro|TEST_BA_|TEST_ACCESS|Atelier|example.org/);
    const checked=await support(b,{action:"warehouse",shop:saved.id});
    assert.equal(checked.status,200);
    assert.equal(checked.data.logged,false);
    assert.ok(checked.data.checks.some(c=>c.includes("потвърди достъпа")));
    assert.equal(requests.length,5);
    assert.equal(requests[4].url,"/api/v1/orders?per_page=1");
    assert.equal(requests[4].method,"GET");
    assert.equal((await support(a,{action:"warehouse",shop:saved.id})).status,400);
    assert.equal((await support(staff,{action:"warehouse",shop:saved.id})).status,403);
    assert.equal(requests.length,5);
    // A real model is configured. A measured result takes precedence over any model reply.
    const check=await support(a,{question:"Провери за проблем",screen:"firmi",check:"ok"});
    assert.equal(check.data.diagnosis,true);
    assert.equal(check.data.logged,false);
    assert.match(check.data.answer,/Екранът отговори/);
    assert.equal(check.data.guide,"");
    const error=await support(a,{question:"Провери за проблем",screen:"firmi",check:"repeated",status:503});
    assert.equal(error.data.logged,true);
    assert.match(error.data.answer,/техническа грешка/);
    assert.equal(requests.length,5);
    assert.equal((await call(b,"/progress",{shop:saved.id,step:"review",finished:true})).status,200);
    assert.deepEqual((await call(b,"/entry")).data,{start:false,resume:false});
    assert.equal((await q("SELECT * FROM settings WHERE key LIKE 'onboarding_lock:%'")).length,0);
  }finally{stub.close();await closeDatabase();await db.stop();}
});
