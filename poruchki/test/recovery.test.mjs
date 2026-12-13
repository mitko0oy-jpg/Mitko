// An isolated database, a fake Gmail conversation and a local warehouse.
import test from "node:test";
import handleRecovery from "../netlify/functions/recovery.mts";
import {createHash} from "node:crypto";
import assert from "node:assert/strict";
import {NetlifyDB} from "@netlify/database-dev";
import {createServer} from "node:http";
import {readReply,copy,letter,startGoogle,finishGoogle,gmailConfig,verifyGmail,unlink} from "../netlify/lib/recovery-mail.mts";
import {monthPreview,processMonth,gmailContacted,savePlan,activate,runRecovery,recoveryDesk,approve,warehouseOrder} from "../netlify/lib/recovery.mts";
import {q,setSetting,closeDatabase} from "../netlify/lib/db.mts";
import {syncAbandoned} from "../netlify/lib/abandoned.mts";
import {withCompany} from "../netlify/lib/tenant.mts";
import {cleanLead,saveLead} from "../netlify/lib/leads.mts";
import {setCbFetch} from "../netlify/lib/cb.mts";
import {seal} from "../netlify/lib/secret.mts";
const customer="shopper@example.test",mail="sender@example.test",r={message_id:"out",thread_id:"conv",email:customer,mailbox:mail};
const original={id:"out",internalDate:100,labelIds:["SENT"],payload:{headers:[{name:"Message-ID",value:"<out@example.test>"}]}};
const answer=(text,from=customer)=>({threadId:"conv",id:"answer",internalDate:101,payload:{headers:[{name:"From",value:from},{name:"In-Reply-To",value:"<out@example.test>"}],mimeType:"text/plain",body:{data:Buffer.from(text).toString("base64url")}}});
const thread=(...m)=>({id:"conv",messages:[original,...m]});
test("confirmation in nine languages only invites review. No quoted, ambiguous, foreign or automatic replies",()=>{
  assert.equal(Object.keys(copy).length,9);
  for(const [lang,v] of Object.entries(copy)){
    const read=(...m)=>readReply(thread(...m),r,lang).state;
    assert.equal(read(),"waiting");
    assert.equal(read(answer(v[4].toLowerCase()+"!")),"approval");
    assert.equal(read(answer(v[5])),"declined");
    assert.equal(read(answer(v[4]+" but change address")),"review");
    assert.equal(read(answer(v[4],"agent@example.test")),"review");
    assert.equal(read(answer("> "+v[4])),"review");
    assert.equal(read(answer(v[4]),answer(v[5])),"review");
    const auto=answer(v[4]);auto.payload.headers.push({name:"Auto-Submitted",value:"auto-replied"});
    assert.equal(read(auto),"review");
    const wrong=answer(v[4]);wrong.payload.headers[1].value="wrong";assert.equal(read(wrong),"review");
    const preview=letter({items:[{name:"Box",qty:2}],city:"City",address:"Test street 999",currency:"EUR",total:30,domain:"example.test",lang});
    assert.ok(preview.text.includes(v[4])&&!preview.text.includes("999")&&!preview.text.includes("https://"));
  }
});
test("Gmail duplicate checks reject incomplete responses and test alias recipients without fetching bodies",async()=>{
  let path="";
  assert.equal(await gmailContacted({api:async(_a,p)=>{path=p;return {messages:[{id:"sent"}]}}},"a","F.oo+shop@gmail.com"),true);
  const params=new URL("https://example.test/"+path).searchParams;
  assert.equal(params.get("labelIds"),"SENT");
  assert.match(params.get("q"),/bcc:"foo@gmail.com"/);
  assert.match(params.get("q"),/to:"f\.oo\+shop@gmail.com"/);
  assert.equal(params.get("includeSpamTrash"),"true");
  await assert.rejects(()=>gmailContacted({api:async()=>({})},"a","ok@example.org"),/проверка/);
  await assert.rejects(()=>gmailContacted({api:async()=>({resultSizeEstimate:0})},"a","bad\nfrom:a@example.org"),/имейла/);
});
test("warehouse accepts only the confirmed amount, items, postal code and country",()=>{
  const order={reference:"ODR-1-3",cc:"SK",items:[{qty:3}],postal:"110 00",phone:"+421900000000",currency:"EUR",total:16.80};
  const b={postal:"11000",items:[{sku:"DEMO",quantity:20}],total:3};
  const x=warehouseOrder(order,b);
  assert.equal(x.payment_amount,"16.80");assert.equal(x.products[0].quantity,3);
  assert.throws(()=>warehouseOrder(order,{...b,postal:"12000"}));
  assert.throws(()=>warehouseOrder(order,{...b,items:[]}));
});
test("Gmail to human approval to warehouse, explicit one-shot confirmation and tenant isolation",async()=>{
  const db=new NetlifyDB({logger:()=>{}});
  process.env.NETLIFY_DB_URL=await db.start();
  process.env.SECRET_KEY="a local test key which is long enough for encryption";
  globalThis.Netlify={env:{get:k=>process.env[k]}};
  let posts=0,sendCount=0,reply=false;
  const server=createServer((req,res)=>{res.setHeader("Content-Type","application/json");res.end('{"data":[]}')});
  await new Promise(done=>server.listen(0,"127.0.0.1",done));
  process.env.BIGARENA_API_URL="http://127.0.0.1:"+server.address().port;
  try{
    await db.applyMigrations("netlify/database/migrations");
    await withCompany(1,async()=>{
      await q("INSERT INTO shops(id,label,domain,region,company_id,synced_at) VALUES('sk','Example SK','example.test','abroad',1,now())");
      await q("INSERT INTO users(email,password_hash,role,is_owner,company_id) VALUES('owner@example.test','test','admin',true,1)");
      const route=async(token,action="",value=null)=>{
        const headers={"content-type":"application/json",cookie:token?"pr_s="+token:""};
        return handleRecovery(new Request("https://example.test/api/recovery"+action,{method:value?"POST":"GET",headers,body:value?JSON.stringify(value):undefined}),{});
      };
      assert.equal((await route(null)).status,401);
      await q("INSERT INTO users(email,password_hash,role,is_owner,company_id) VALUES('staff@example.test','test','staff',false,1)");
      for(const [id,token] of [[1,"owner-session"],[2,"staff-session"]])
        await q("INSERT INTO sessions(token_hash,user_id,expires_at) VALUES($1,$2,now()+interval '1 hour')",[createHash("sha256").update(token).digest("hex"),id]);
      assert.equal((await route("staff-session","/approve",{confirm:true})).status,403);
      for(const path of ["/renew","/verify"]){
        assert.equal((await route("staff-session",path,{})).status,403);
        assert.equal((await route("owner-session",path,{})).status,400);
      }
      assert.equal((await route("owner-session","/plan",{mail,shops:["sk"]})).status,200);
      const preview=await (await route("owner-session")).json();
      assert.equal(preview.plan.mail,mail);assert.equal(preview.mail,"");assert.equal(preview.settings.shops.length,0);
      assert.equal((await route("owner-session","/on",{mail,shops:["sk"],accept:true})).status,400);
      await setSetting("bigarena@1",{tokens:{sk:{sealed:seal("test-warehouse")}}});
      const g={token:async()=>({scope:"https://www.googleapis.com/auth/gmail.send https://www.googleapis.com/auth/gmail.readonly",refresh_token:"rt",access_token:"test"}),access:async()=>"test",api:async(_a,p,b)=>{
        if(p==="profile")return {emailAddress:mail};
        if(p==="messages/send"){sendCount++;assert.match(Buffer.from(b.raw,"base64url").toString(),/shopper@example\.test/);return {id:"out",threadId:"conv"}}
        assert.equal(p,"threads/conv?format=full");return reply?thread(answer("Áno")):thread();
      }};
      const state=new URL((await startGoogle({mail,client:"test.apps.googleusercontent.com",secret:"placeholder"},1,"me")).url).searchParams;
      state.set("code","auth");
      await assert.rejects(()=>finishGoogle(state,1,"other",g));
      await finishGoogle(state,1,"me",g);
      await assert.rejects(()=>finishGoogle(state,1,"me",g));
      assert.equal((await gmailConfig()).mail,mail);
      const calls=[];
      assert.deepEqual(await verifyGmail({...g,access:async cfg=>{assert.equal(cfg.refresh,"rt");calls.push("refresh");return "t"},
        api:async(token,path,body)=>{assert.equal(token,"t");assert.equal(body,undefined);calls.push(path);return {emailAddress:mail}}}),{mail});
      assert.deepEqual(calls,["refresh","profile"]);
      await assert.rejects(()=>verifyGmail({...g,api:async()=>({emailAddress:customer})}),/поднови/);
      await assert.rejects(()=>verifyGmail({...g,access:async()=>{throw Error("token expired")}}),/поднови/);
      await assert.rejects(()=>withCompany(2,()=>verifyGmail(g)),/свържи/);
      const renewal=await (await route("owner-session","/renew",{mail:customer,client:"other.apps.googleusercontent.com"})).json();
      const renewURL=new URL(renewal.url);
      assert.equal(renewURL.origin,"https://accounts.google.com");
      assert.equal(renewURL.searchParams.get("login_hint"),mail);
      assert.equal(renewURL.searchParams.get("client_id"),"test.apps.googleusercontent.com");
      assert.ok(!JSON.stringify(renewal).includes("placeholder"));
      renewURL.searchParams.set("code","auth");
      await assert.rejects(()=>finishGoogle(renewURL.searchParams,1,"other",g));
      await finishGoogle(renewURL.searchParams,1,"owner-session",g);
      assert.equal(sendCount,0);
      await savePlan({shops:["sk"],mail});
      const draft=await recoveryDesk();
      assert.equal(draft.plan.mail,mail);assert.equal(draft.settings.shops.length,0);
      assert.equal(sendCount,0);
      await assert.rejects(()=>activate({shops:["sk"],mail,accept:false}));
      await activate({shops:["sk"],mail,accept:true});
      await setSetting("recovery_live@1",{shops:["sk"],since:new Date(Date.now()-86400e3).toISOString()});
      const lead=cleanLead({sid:"abcdefgh1234",name:"Test Shopper",phone:"+421900000000",city:"City",address:"Test road 21",postal:"11000",email:customer,cart:["Box · 1 · 20.00 €"],total:"24.00 €"});
      await saveLead("sk",lead);
      await q("UPDATE leads SET last_at=now()-interval '30 min',first_at=now()-interval '40 min'");
      await syncAbandoned();
      const run=()=>runRecovery(Date.now()+30000,g,new Date("2026-01-02T10:00:00Z"));
      await runRecovery(Date.now()+30000,g,new Date("2026-01-02T10:00:00Z"),true);
      await runRecovery(Date.now()+30000,g,new Date("2026-01-02T00:00:00Z"));
      assert.equal(sendCount,0);
      await run();await run();assert.equal(sendCount,1);
      const waiting=(await recoveryDesk()).rows[0];assert.equal(waiting?.state,"waiting");
      const user={id:1,name:"Owner"},verify=async()=>{};
      await assert.rejects(()=>approve({id:waiting.id,confirm:true},user,g,verify));
      reply=true;await run();
      const a=(await recoveryDesk()).rows[0];assert.equal(a.state,"approval");assert.equal(posts,0);
      assert.equal((await withCompany(2,()=>recoveryDesk())).rows.length,0);
      const b={id:a.id,postal:a.postal,items:[{sku:"DEMO"}],reply:a.reply,snapshot:a.snapshot,confirm:true};
      const submit=async(url,input)=>{assert.match(url,/127\.0\.0\.1/);posts++;return Response.json({data:{order:{id:1234,api_order_id:JSON.parse(input.body).api_order_id}}},{status:201})};
      await assert.rejects(()=>approve({...b,confirm:false},user,g,verify,submit));
      await assert.rejects(()=>approve(b,user,g,async()=>{throw Error("customer ordered")},submit));
      assert.equal(posts,0);
      process.env.CB_SITES=JSON.stringify([{id:"sk",label:"SK",domain:"example.test",key:"example"}]);
      setCbFetch(async()=>Response.json({items:[{id:13,customerEmail:customer,created:Date.now()/1000}]}));
      await assert.rejects(()=>approve(b,user,g,undefined,submit),/вече има поръчка/);
      setCbFetch(async()=>Response.json({error:"incomplete"}));
      await assert.rejects(()=>approve(b,user,g,undefined,submit),/ясен списък/);
      assert.equal(posts,0);
      setCbFetch(async()=>Response.json({items:[],totalCount:0}));
      await approve(b,user,g,undefined,submit);
      assert.equal((await recoveryDesk()).rows[0].state,"sent");
      assert.equal((await q("SELECT stage FROM orders"))[0].stage,"new");
      await assert.rejects(()=>approve(b,user,g,verify,submit));assert.equal(posts,1);
      const second="other@example.test";
      const another=cleanLead({...lead,sid:"zzzzzzzz1234",email:second,phone:"+421910000002"});
      await saveLead("sk",another);
      await q("UPDATE leads SET last_at=now()-interval '30 min',first_at=now()-interval '40 min' WHERE email=$1",[second]);
      await syncAbandoned();
      const g2={...g};
      g2.api=async(_a,p)=>p==="messages/send"?{id:"out",threadId:"conv"}:thread(answer("Áno",second));
      const tick=()=>runRecovery(Date.now()+30000,g2,new Date("2026-01-02T10:00:00Z"));
      await tick();await tick();
      const x=(await recoveryDesk()).rows.find(x=>x.state==="approval");
      assert.ok(x);
      const later={...b,id:x.id,snapshot:x.snapshot,reply:x.reply};
      await q("UPDATE leads SET address='Another street 143' WHERE id=$1",[x.id]);
      await assert.rejects(()=>approve(later,user,g2,verify,submit));
      await q("UPDATE leads SET address='Test road 21' WHERE id=$1",[x.id]);
      await assert.rejects(()=>approve(later,user,g2,verify,async()=>{posts++;throw Error("timeout")}),/сигурно потвърждение/);
      assert.equal((await recoveryDesk()).rows.find(row=>row.id===x.id).state,"uncertain");
      await assert.rejects(()=>approve(later,user,g2,verify,submit));assert.equal(posts,2);
      setCbFetch(null);
      const before=(await recoveryDesk()).settings;
      const renewLive=await (await route("owner-session","/renew",{})).json();
      const liveParams=new URL(renewLive.url).searchParams;
      liveParams.set("code","auth");
      await finishGoogle(liveParams,1,"owner-session",g);
      assert.deepEqual((await recoveryDesk()).settings,before);
      // One-off monthly mail is separate from ongoing shop selection.
      await q("UPDATE shops SET synced_at=now() WHERE id='sk'");
      for(const [sid,email,phone] of [
        ["mfirst1234","checkout@shop.org","+421933100103"],
        ["msecond1234","checkout@shop.org","+421933100103"],
        ["mthird1234","other-cart@shop.org","+421933100103"],
        ["mprior1234","prior@shop.org","+421933100104"],
        ["moptout1234","leave@shop.org","+421933100105"],
        ["mcontrol1234","changes@shop.org","+421933100106"],
        ["mpast1234","earlier@shop.org","+421933100107"],
        ["mhist1234","already@shop.org","+421933100108"],
        ["mphone1234","another@shop.org","+421933100108"],
      ]){
        await saveLead("sk",cleanLead({...lead,sid,email,phone,name:"Dana Local"}));
      }
      await q("UPDATE leads SET first_at=now()-interval '45 min',last_at=now()-interval '30 min' WHERE email LIKE '%@shop.org'");
      await syncAbandoned();
      await q("UPDATE leads SET first_at=date_trunc('month',now())-interval '2 days' WHERE email='earlier@shop.org'");
      await q("INSERT INTO lead_messages(lead_id,channel,step,text,ok) SELECT id,'email','manual','prior',true FROM leads WHERE email='already@shop.org'");
      await q("INSERT INTO optouts(company_id,contact) VALUES(1,'leave@shop.org')");
      let posted=0;
      const gm={access:async()=>"access",api:async(_a,p,body)=>{
        if(p.startsWith("messages?")){
          assert.equal(body,undefined);
          return decodeURIComponent(p).includes("prior@shop.org")?{resultSizeEstimate:1}:{resultSizeEstimate:0};
        }
        assert.equal(p,"messages/send");
        assert.match(Buffer.from(body.raw,"base64url").toString(),/To: (checkout|other-cart)@shop.org/);
        posted++;return {id:"new",threadId:"new-thread"};
      }};
      const selection={shops:["sk"]};
      await assert.rejects(()=>monthPreview({shops:["bad"]},"s"));
      assert.equal((await route("staff-session","/month-preview",selection)).status,403);
      const review=await monthPreview(selection,"s");
      assert.ok(!JSON.stringify(review).includes("@shop.org"));
      assert.equal(review.tickets.length,3,JSON.stringify(review.reasons));
      const b0={tickets:review.tickets};
      await assert.rejects(()=>processMonth(b0,"another",false,gm));
      await assert.rejects(()=>processMonth({tickets:review.tickets.slice(0,1),confirm:true},"s",true,gm));
      const screens=await processMonth(b0,"s",false,gm);
      const tickets=screens.results.map(x=>x.ticket).filter(Boolean);
      assert.equal(tickets.length,2);
      assert.equal(posted,0);
      await assert.rejects(()=>processMonth({tickets},"s",true,gm));
      await q("UPDATE leads SET address='Changed 10' WHERE email='changes@shop.org'");
      const monthly={tickets,confirm:true};
      const batch=await processMonth(monthly,"s",true,gm);
      assert.equal(batch.results.filter(x=>x.outcome==="sent").length,1,JSON.stringify(batch.results.map(x=>x.reason||x.outcome)));
      await processMonth(monthly,"s",true,gm);
      assert.equal(posted,1);
      assert.equal(posts,2);
      assert.equal((await recoveryDesk()).settings.shops.length,1);
      await unlink();
      await assert.rejects(()=>verifyGmail(g),/свържи/);
      assert.equal((await recoveryDesk()).settings.shops.length,0);
    });
  }finally{server.close();await closeDatabase();await db.stop()}
});
