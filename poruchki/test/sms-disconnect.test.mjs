import test from "node:test";
import assert from "node:assert/strict";
import {NetlifyDB} from "@netlify/database-dev";
import {closeDatabase,getSetting,setSetting} from "../netlify/lib/db.mts";
import {withCompany} from "../netlify/lib/tenant.mts";
import {saveSmsSettings,smsSettings,setSmsFetch,sendSms} from "../netlify/lib/sms.mts";

test("SMS disconnect blocks the environment fallback and all outbound SMS without affecting other integrations",async()=>{
  const db=new NetlifyDB({logger:()=>{}});
  process.env.NETLIFY_DB_URL=await db.start();
  process.env.SECRET_KEY="a local test key which is long enough for encryption";
  process.env.SMSAPI_TOKEN="fallback-test";
  globalThis.Netlify={env:{get:k=>process.env[k]}};
  let calls=0;
  setSmsFetch(async()=>{calls++;throw Error("unexpected request")});
  try{
    await db.applyMigrations("netlify/database/migrations");
    await withCompany(2,()=>saveSmsSettings({token:"other-account"}));
    await withCompany(1,async()=>{
      assert.equal((await smsSettings()).source,"env");
      await setSetting("bigarena@1",{unchanged:true});
      await setSetting("recovery_live@1",{shops:["sk"]});
      const before=await saveSmsSettings({token:"app-test",sender:"Demo",templates:{office:"Keep this"},office:{on:true},shippedAuto:{on:true},reorder:{on:true,rules:[{match:"box",days:30}]}});
      assert.equal(before.source,"app");
      for(const b of [{removeToken:true},{removeToken:true},{sender:"Demo"}]){
        const s=await saveSmsSettings(b);
        assert.equal(s.disconnected,true);
        assert.equal(s.source,null);
        assert.equal(s.token,"");
        assert.ok(!s.office.on&&!s.shippedAuto.on&&!s.reorder.on);
        assert.equal(s.templates.office.text,"Keep this");
        assert.equal((await getSetting("sms@1")).sealed,undefined);
        await assert.rejects(()=>sendSms("359888123456","test"),/не е свързан/);
      }
      assert.equal(calls,0);
      await assert.rejects(()=>saveSmsSettings({office:{on:true}}),/изключен/);
      assert.deepEqual(await getSetting("bigarena@1"),{unchanged:true});
      assert.deepEqual(await getSetting("recovery_live@1"),{shops:["sk"]});
      assert.equal((await withCompany(2,()=>smsSettings())).token,"other-account");
      const reconnected=await saveSmsSettings({token:"new-token"});
      assert.equal(reconnected.token,"new-token");
      assert.equal(reconnected.disconnected,false);
      assert.equal(reconnected.shippedAuto.on,false);
    });
  }finally{setSmsFetch(null);await closeDatabase();await db.stop()}
});
