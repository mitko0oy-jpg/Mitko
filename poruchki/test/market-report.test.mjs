import test from 'node:test';
import assert from 'node:assert/strict';
import {countryEvidence, compareMarkets, marketPeriods} from '../netlify/lib/market-budgets.mts';
const now=Date.parse('2026-12-17T09:00:00Z');
const iso=new Date(now).toISOString();
function sample(code='SK',cap=50) {
  const ad={id:'301',on:true,ageH:170,entry:{tag:'od_ad'}};
  const set={id:'101',name:'Group '+code,on:true,campaign_id:'100',budget:20,geo:[code],geoMixed:false,ads:[ad]};
  const campaign={id:'100',on:true,budget:null,adsets:[set]};
  const goals={minBudget:5,maxBudget:80,scaleStep:20,cutStep:25,targetCpa:8,dailyCap:cap,allowBudgetUp:true,allowBudgetDown:true,profitKeep:20,learningHours:48};
  const rep={totalBudget:20, tree:[campaign],goals,finance:{partial:false}};
  const acc={id:code==='SK'?'act_111':'act_222',managed:true,currency:'EUR',name:code,synced_at:iso,full_at:iso,timezone:'Europe/Sofia'};
  const stats=[{ad_id:'301',adset_id:'101',campaign_id:'100',spend:code==='SK'?240:80,meta:20,recent:25}];
  const orders=Array.from({length:20},()=>({country:code,destination:code,stage:'delivered',src:{channel:'meta',ad_id:'301'},day:'2026-12-04',
    net:code==='SK'?12:20,cogs:3,courier:2,other:0,fulfil:1,ret:2,product:'Kit',physical:true,missing:[]}));
  return {ad,set,campaign,rep,goals,acc,stats,orders,read:(valid=true)=>countryEvidence(rep,acc,stats,orders,new Set(['301']),1,valid,now)};
}
test('uses complete days in Sofia with a seven day settlement window',()=>{
  assert.deepEqual(marketPeriods(Date.parse('2026-12-16T22:01:00Z')),{from:'2026-11-19',to:'2026-12-09',recentFrom:'2026-12-14',recentTo:'2026-12-16'});
  const s=sample();
  s.orders.push({...s.orders[0],day:'2026-12-10'},{...s.orders[0],day:'2026-11-18'});
  const result=compareMarkets([s.read()]);
  assert.equal(result.rows[0].orders,20);
  assert.equal(result.rows[0].margin,-120);
  assert.equal(result.rows[0].cpa,12);
  assert.equal(result.accounts[0].recentSpend,25);
});
test('each peer cap is binding even if the combined room is higher',()=>{
  const results=compareMarkets([sample().read(),sample('HU',22).read()]);
  assert.deepEqual(results.issues,[]);
  assert.equal(results.transfer,2);
  assert.deepEqual(results.rows.map(x=>x.proposed),[18,22]);
  assert.equal(results.current,results.proposed);
  assert.equal(compareMarkets([sample().read(),sample('HU',20).read()]).transfer,0);
  assert.equal(compareMarkets([sample('SK',19).read(),sample('HU',100).read()]).transfer,0);
});
test('shared campaign with two markets is counted once and kept out of recommendations',()=>{
  const s=sample();
  s.campaign.budget=20;
  s.set.budget=null;
  s.campaign.adsets.push({...s.set,id:'102',geo:['HU'],ads:[]});
  const result=s.read();
  assert.equal(result.account.fixed,20);
  assert.equal(result.account.boxes.length,1);
  assert.equal(result.account.active,20);
  assert.equal(result.account.boxes[0].recentSpend,25);
  assert.equal(result.rows.length,0);
});
test('holds uncertain markets, protected ads, changed targeting, mismatched deliveries and missing costs',()=>{
  for (const edit of [s=>{s.ad.entry.hold=true},s=>{s.set.geo=[];s.set.geoMixed=true},s=>{s.orders[0].destination='BG'},s=>{delete s.orders[0].destination},
    s=>{s.set.geoChanged='2026-11-25'},s=>{s.orders[0].courierGuess=true},s=>{s.ad.ageH=3},s=>{s.stats[0].recent=0},
    s=>{s.rep.finance.partial=true},s=>{s.stats[0].meta=21},s=>{s.acc.full_at=null},s=>{s.goals.allowBudgetDown=false}]) {
    const s=sample(); edit(s);
    const results=compareMarkets([s.read(),sample('HU').read()]);
    assert.equal(results.transfer,0,edit.toString());
  }
});
test('no estimated spend or contribution if exchange rate is missing',()=>{
  const r=compareMarkets([sample().read(false)]);
  assert.equal(r.accounts[0].recentSpend,null);
  assert.equal(r.rows[0].spend,null);
  assert.equal(r.rows[0].margin,null);
  assert.equal(r.rows[0].cpa,null);
});

test('quick sync alone cannot confirm three full days or past performance',()=>{
  const s=sample();
  s.acc.full_at=null;
  const r=compareMarkets([s.read()]);
  assert.equal(r.accounts[0].recentSpend,null);
  assert.equal(r.accounts[0].boxes[0].recentSpend,null);
  assert.equal(r.rows[0].spend,null);
  assert.equal(r.rows[0].margin,null);
  assert.equal(r.transfer,0);
});
