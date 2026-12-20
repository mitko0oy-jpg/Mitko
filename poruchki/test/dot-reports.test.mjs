import test from "node:test";
import assert from "node:assert/strict";
import { buildDotTools } from "../netlify/lib/dot-reports.mts";

const tools = deps => Object.fromEntries(buildDotTools(deps).map(t => [t.name,t]));
const secret = "PRIVATE@invalid.test";
const fixture = {name:secret, phone:secret, note:secret, error:secret, token:secret};
const clean = result => assert.ok(!JSON.stringify(result).includes(secret));

test("Only three read-only reports, strict arguments and no privileged fields", async () => {
  const all = tools({});
  assert.deepEqual(Object.keys(all), ["dot_sales","dot_ads","dot_stock"]);
  for (const t of Object.values(all)) {
    assert.deepEqual(t.annotations, {readOnlyHint:true,destructiveHint:false,openWorldHint:false});
    assert.equal(t.inputSchema.additionalProperties, false);
    for(const bad of [{company:2}, {customer:2}, {includePII:true}, ["x"], JSON.parse('{"__proto__":{}}')])
      await assert.rejects(t.run(bad), /Провери/);
  }
  for(const a of [{from:"2026-02-29"}, {from:"2026-11-30",to:"2026-11-01"},
      {from:"2025-01-01",to:"2026-09-10"}, {shop:"a/b"}, {region:"sk"}, {shop:null}])
    await assert.rejects(all.dot_sales.run(a), /Провери/);
  await assert.rejects(all.dot_ads.run({region:"SK"}), /Провери/);
  await assert.rejects(all.dot_stock.run({skipSeed:false}), /Провери/);
});

test("sales projects only allowed values, distinguishes event dates, missing and zero", async () => {
  let arg;
  const {dot_sales} = tools({ dashboard: async x => {
    arg = x;
    return {
      ...fixture, orders:5, sum:85, products:[fixture],
      shops:[{id:"sk_1",label:"BeeVenom SK",orders:5,...fixture}],
      stages:{delivered:{n:2,sum:40,...fixture},private:fixture},
      happened:{got:{n:8,sum:100,...fixture}},
      costs:{adsScoped:true,ads:null, sms:{cost:0,...fixture},courier:{sum:Infinity,missing:1}},
      profit:{likely:28,rateGuess:false,...fixture},
      sources:{last:"2026-12-19T13:00:00+02:00",orders:[fixture],meta:[]}
    };
  }});
  const result = await dot_sales.run({from:"2026-12-19",region:"SK"});
  assert.deepEqual(arg,{from:"2026-12-19",to:"2026-12-19",region:"SK",shop:""});
  clean(result);
  assert.equal(result.orders,5);
  assert.equal(result.shops[0].label,"BeeVenom SK");
  assert.equal(result.stages.delivered.n,2);
  assert.equal(result.happened.got.n,8);
  assert.equal(result.costs.ads,null);
  assert.equal(result.costs.sms.cost,0);
  assert.equal(result.costs.courier.sum,null);
  assert.equal(result.projectedProfit.rateGuess,false);
  assert.deepEqual(result.freshness,{latestShopSync:"2026-12-19T11:00:00.000Z",shopWarnings:1,metaWarnings:null});
});

test("ads keeps numeric Meta identifiers as strings, suppresses UTM text and pages", async () => {
  let arg;
  const id = "120012345678901234";
  const {dot_ads} = tools({report: async (...x) => {
    arg = x;
    return {pages:[fixture],ads:[{...fixture,channel:"meta",campaign:secret,ad:secret,ad_id:id,taken:10,orders:2},
      {ad_id:"0888123456",adset:secret,channel:secret}],coverage:{pct:null,...fixture}};
  }});
  const d = await dot_ads.run({to:"2026-12-18",shop:"bee-sk"});
  assert.deepEqual(arg,["2026-12-18","2026-12-18","bee-sk"]);
  clean(d);
  assert.equal(d.ads[0].ad_id,id);
  assert.equal(d.ads[0].orders,2);
  assert.equal(d.ads[1].ad_id,null);
  assert.equal(d.ads[1].channel,null);
  assert.equal(d.coverage.pct,null);
});

test("warehouse never seeds, ignores archived rows, links and notes", async () => {
  let arg;
  const {dot_stock} = tools({overview: async opt => {
    arg = opt;
    return {items:[{...fixture,name:"Тест",qty:0,days:null,archived:false,links:[fixture]}, {...fixture,archived:true}],
      total:{items:1,...fixture},unlinked:[fixture]};
  }});
  const d = await dot_stock.run({});
  assert.deepEqual(arg,{skipSeed:true});
  clean(d);
  assert.equal(d.items.length,1);
  assert.equal(d.items[0].qty,0);
  assert.equal(d.unlinkedCount,1);
});

test("provider failures are not returned verbatim through MCP", async () => {
  const fail = async () => { throw new Error(secret); };
  for (const t of Object.values(tools({dashboard:fail,report:fail,overview:fail}))) {
    await assert.rejects(t.run({}), err => !err.message.includes(secret) && /OrderDesk/.test(err.message));
  }
});
