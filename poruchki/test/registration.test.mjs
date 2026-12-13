import test from "node:test";
import assert from "node:assert/strict";
import { NetlifyDB } from "@netlify/database-dev";
import { closeDatabase, one, q } from "../netlify/lib/db.mts";
import auth from "../netlify/functions/auth.mts";
import companies from "../netlify/functions/companies.mts";
import onboarding from "../netlify/functions/onboarding.mts";

test("Free registration with a new company and an authenticated first admin", async t => {
  const db = new NetlifyDB({logger:()=>{}});
  process.env.NETLIFY_DB_URL = await db.start();
  globalThis.Netlify = {env:{get:k=>process.env[k]}};
  process.env.SETUP_CODE = "setup-for-reg-tests";
  process.env.SECRET_KEY = "local-only-registration-test-credentials";
  const signup = {name:"Иван Иванов",company:"Първи магазин",email:"USER@EXAMPLE.ORG ",password:"test6!",terms:true};
  const call = async (path, body, cookie="", ip="client") => {
    const handler = path.startsWith("companies") ? companies : path.startsWith("onboarding") ? onboarding : auth;
    const req = new Request("https://store.example.org/api/"+path,{
      method:body===undefined?"GET":"POST",
      headers:{cookie,"content-type":"application/json"},
      body:body===undefined?undefined:JSON.stringify(body)
    });
    const res = await handler(req,{ip});
    const header = res.headers.get("set-cookie");
    return {status:res.status,data:await res.json(),header,cookie:header?.split(";")[0]||""};
  };
  const submit = (data,cookie,ip)=>call("auth/register",data,cookie,ip);
  try {
    await db.applyMigrations("netlify/database/migrations");
    await t.test("Public registration cannot initialize the platform",async()=>{
      assert.equal((await call("auth/me")).data.registrationOpen,false);
      assert.equal((await submit(signup)).status,403);
      assert.equal(await one("SELECT 1 FROM users"),null);
    });
    const owner = await call("auth/setup",{code:process.env.SETUP_CODE,name:"Owner",email:"owner@example.org",password:"owner-test-only"});
    assert.equal(owner.status,200);
    await q("INSERT INTO shops(id,label,domain,region,currency,position,company_id) VALUES('private','Main','private.example.org','bg','EUR',1,1)");
    await t.test("Invalid fields and signed-in sessions never create additional companies",async()=>{
      assert.equal((await call("auth/me")).data.registrationOpen,true);
      assert.equal((await submit(signup,owner.cookie)).status,403);
      for(const field of [{name:""},{company:" "},{email:"xx"},{email:"x@aa..com"},{password:"short"},{terms:false},{company:"<script>"}]){
        const r = await submit({...signup,...field},"","invalid");
        assert.equal(r.status,400);
        assert.equal(r.header,null);
      }
      assert.equal((await q("SELECT id FROM companies")).length,1);
    });
    let admin, company;
    await t.test("Six-character password and concurrent submissions create a single independent company, user and session",async()=>{
      const payload = {...signup,company_id:1,owner:true,is_owner:true,role:"partner",shops:["private"]};
      const pair = await Promise.all([submit(payload),submit(payload)]);
      assert.deepEqual(pair.map(r=>r.status).sort(),[201,400]);
      assert.equal(pair.find(r=>r.status===400).header,null);
      admin = pair.find(r=>r.status===201);
      for (const attr of ["HttpOnly","SameSite=Lax","Secure"]) assert.ok(admin.header.split("; ").includes(attr));
      assert.deepEqual(admin.data,{ok:true});
      const me = (await call("auth/me",undefined,admin.cookie)).data.user;
      assert.deepEqual(me,{name:signup.name,email:"user@example.org",role:"admin",company:signup.company,owner:false});
      const row = await one("SELECT * FROM users WHERE email='user@example.org'");
      assert.ok(row.company_id>1);
      company = row.company_id;
      assert.match(row.password_hash,/^scrypt\$/);
      assert.equal((await q("SELECT * FROM companies")).length,2);
      assert.equal((await q("SELECT * FROM sessions WHERE user_id=$1",[row.id])).length,1);
      const mark = await one("SELECT value FROM settings WHERE key=$1",["signup@"+company]);
      assert.ok(mark.value.acceptedAt);
      assert.ok(!JSON.stringify(mark).includes(signup.password));
      assert.equal((await call("onboarding/entry",undefined,admin.cookie)).data.start,true);
      assert.deepEqual((await call("onboarding",undefined,admin.cookie)).data.shops,[]);
      assert.equal((await call("companies",undefined,admin.cookie)).status,403);
      assert.equal((await call("companies/registration",{open:false},admin.cookie)).status,403);
      const list = (await call("companies",undefined,owner.cookie)).data.companies;
      assert.equal(list.find(x=>x.id===company).self_registered,true);
    });
    await t.test("Owner can pause and reopen without invalidating existing logins",async()=>{
      assert.equal((await call("companies/registration",{open:"false"},owner.cookie)).status,400);
      assert.equal((await call("companies/registration",{open:false},owner.cookie)).data.registrationOpen,false);
      assert.equal((await call("auth/me")).data.registrationOpen,false);
      const second = {...signup,email:"second@example.org"};
      assert.equal((await submit(second)).status,403);
      assert.equal((await call("auth/logout",{},admin.cookie)).status,200);
      assert.equal((await call("auth/login",{email:signup.email,password:signup.password})).status,200);
      assert.equal((await call("companies/registration",{open:true},owner.cookie)).data.registrationOpen,true);
      assert.equal((await submit(second)).status,201);
      assert.equal((await q("SELECT id FROM companies WHERE name=$1",[signup.company])).length,2);
    });
    await t.test("Repeated invalid requests are throttled per address",async()=>{
      for(let i=0;i<18;i++)assert.equal((await submit({},"","throttled")).status,400);
      assert.equal((await submit({},"","throttled")).status,429);
      assert.equal((await submit({},"","other")).status,400);
    });
  } finally {await closeDatabase();await db.stop();}
});
