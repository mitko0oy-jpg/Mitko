// Provider changes and order dispatch use a private DB and a closed fetch stub.
import { before, after, beforeEach, afterEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { NetlifyDB } from '@netlify/database-dev';
import { q, setSetting, closeDatabase } from '../netlify/lib/db.mts';
import { withCompany } from '../netlify/lib/tenant.mts';
import { mobicaAdmin } from '../netlify/lib/mobica.mts';
import { serviceAdmin, serviceSettings, serviceDraft, serviceSend, sendDispatch } from '../netlify/lib/service-sms.mts';

const db = new NetlifyDB({logger:()=>{}});
const originalFetch = globalThis.fetch;
const owner = {id:1,owner:true,role:'admin'};
const login = {username:'store@example.invalid',password:randomBytes(24).toString('hex'),phone:'359888000123'};
const today = new Date('2026-12-17T11:00:00Z');
const config = {enabled:true,shippedBG:true,since:'2026-12-17T09:00:00Z',style:'product'};
const order = {id:1,shop:'bg',shop_label:'BeeVenom BG',shop_region:'bg',order_no:'1500',phone:'0888000001',stage:'new'};
const shipment = {...order,stage:'shipped',courier:'speedy',tracking_no:'700001',tracking_source:'own',
  parcel_status:'in_transit',items:[{name:'BeeVenom Care Gel'}]};
const choice = {provider:'mobica',confirm:true};
const company = f => withCompany(1,f);
const link = () => mobicaAdmin(owner,'mobica-connect',login);
const activate = () => serviceAdmin(owner,'service-provider',choice);
const start = async () => { await link(); await activate(); };
const consent = draft => ({confirm:true,revision:draft.revision});
const records = () => q("SELECT info FROM order_events WHERE kind='sms' ORDER BY id");
const sends = [];
let amount, reply, unexpected, allowAgent, balanceGate;

async function fakeGateway(input,init) {
  const req = new Request(input,init);
  const body = await req.json();
  assert.equal(req.method,'POST');
  if(req.url===process.env.AGENT_URL+'/api/desk-sms'){
    assert.ok(allowAgent,'Unexpected use of Zadarma after switching');
    if(body.op==='status')return Response.json({ok:true,balance:10,currency:'EUR',last4:'0123'});
    if(body.op==='ownerCheck')return Response.json({ok:true,available:true});
    assert.fail('Unexpected agent operation: '+body.op);
  }
  assert.equal(req.headers.get('authorization'),'Basic '+Buffer.from(login.username+':'+login.password).toString('base64'));
  assert.ok(!JSON.stringify(body).includes(login.password));
  if(req.url==='https://gate.mobica.bg/v2/user/account_balance.php'){
    if(balanceGate)await balanceGate();
    return Response.json({username:login.username,amount,currency:'EUR'});
  }
  assert.equal(req.url,'https://gate.mobica.bg/v2/multi/json/sms.php');
  assert.equal(body.sms.length,1);
  sends.push(body.sms[0]);
  if(reply==='timeout')throw new DOMException('timeout','TimeoutError');
  return Response.json({code:reply});
}

before(async()=>{
  process.env.NETLIFY_DB_URL = await db.start();
  assert.equal(new URL(process.env.NETLIFY_DB_URL).hostname,'localhost');
  process.env.AGENT_URL = 'https://agent.invalid';
  process.env.AGENT_TOKEN = randomBytes(40).toString('hex');
  process.env.SECRET_KEY = randomBytes(32).toString('hex');
  globalThis.fetch = async (...args)=>{
    try { return await fakeGateway(...args); }
    catch(e){ if(e.name!=='TimeoutError') unexpected ??= e; throw e; }
  };
  await db.applyMigrations(new URL('../netlify/database/migrations/', import.meta.url).pathname);
  await q("INSERT INTO shops(id,label,domain,region,company_id) VALUES ('bg','BeeVenom BG','example.invalid','bg',1)");
  await q("INSERT INTO users(id,email,password_hash,name,role,company_id,is_owner) VALUES (1,'test@example.invalid','none','Test','admin',1,true)");
  await q(`INSERT INTO orders(id,shop,cb_id,order_no,ordered_at,day,cb_status,customer_name,phone,note,items)
    SELECT n,'bg',n,(1499+n)::text,now(),current_date,'new','Test','0888000001','','[]'::jsonb FROM generate_series(1,2) n`);
});
beforeEach(async()=>{
  await q('TRUNCATE settings, rate_hits, order_events, optouts');
  await setSetting('service_sms@1',config);
  sends.length = 0;
  amount = '0.251';
  reply = '1004';
  unexpected = null;
  allowAgent = true;
  balanceGate = null;
});
afterEach(()=>{ if(unexpected)throw unexpected; });
after(async()=>{ globalThis.fetch=originalFetch; await closeDatabase(); await db.stop(); });

test('switch requires a linked account, owner, correct company and explicit confirmation',()=>company(async()=>{
  await assert.rejects(activate());
  await link();
  await assert.rejects(serviceAdmin({...owner,owner:false},'service-provider',choice),{status:403});
  await assert.rejects(withCompany(2,activate),{status:403});
  await assert.rejects(serviceAdmin(owner,'service-provider',{provider:'mobica'}));
  assert.equal((await serviceDraft(order,today)).provider,'zadarma');
  assert.equal(sends.length,0);
}));

test('selecting Mobica preserves dispatch history and style, invalidates stale drafts and disables Zadarma tests',()=>company(async()=>{
  const old = await serviceDraft(order,today);
  await start();
  allowAgent = false;
  const s = await serviceSettings(owner);
  assert.equal(s.provider,'mobica');
  for(const key of Object.keys(config))assert.equal(s[key],config[key]);
  const status = await serviceAdmin(owner,'service-status',{});
  assert.equal(status.balance,0.251);
  assert.equal(status.last4,'0123');
  await assert.rejects(mobicaAdmin(owner,'mobica-disconnect',{confirm:true}),{code:'in_use'});
  await assert.rejects(serviceSend(owner,order,consent(old),today),{code:'stale'});
  await assert.rejects(serviceAdmin(owner,'service-test',{confirm:true,last4:'0123'}));
  assert.equal(sends.length,0);
}));

test('Mobica takes the destination and text from the order and records a single acceptance',()=>company(async()=>{
  await start();
  allowAgent = false;
  const draft = await serviceDraft(order,today);
  assert.equal(draft.provider,'mobica');
  assert.deepEqual(draft.prices,[0.049]);
  const body = {...consent(draft),text:'override',phone:login.phone,provider:'zadarma'};
  const result = await serviceSend(owner,order,body,today);
  assert.equal(result.status,'accepted');
  await assert.rejects(serviceSend(owner,order,body,today),{code:'duplicate'});
  assert.equal(sends.length,1);
  assert.equal(sends[0].phone,'359888000001');
  assert.equal(sends[0].message,draft.text);
  assert.ok(sends[0].idd);
  const events = await records();
  assert.equal(events.length,1);
  assert.equal(events[0].info.provider,'mobica');
  assert.equal(events[0].info.status,'accepted');
  assert.equal(events[0].info.requestId,draft.requestId);
  assert.equal(events[0].info.reference,sends[0].idd);
  assert.equal(events[0].info.costEur,0.049);
  assert.equal(events[0].info.estimated,true);
}));

test('automatic Mobica dispatch recognises the product and protects a shared waybill against concurrent sends',()=>company(async()=>{
  await start();
  allowAgent = false;
  const run = id=>sendDispatch({...shipment,id},config.since,()=>today);
  // Both workers have read their drafts before either reaches the reservation.
  let release, arrivals = 0;
  const ready = new Promise(resolve=>{ release=resolve; });
  balanceGate = () => { if(++arrivals===2)release(); return ready; };
  const timeout = setTimeout(release,5000);
  const results = await Promise.allSettled([run(1),run(2)]).finally(()=>clearTimeout(timeout));
  balanceGate = null;
  assert.equal(sends.length,1,'only one submission may reach the gateway');
  assert.equal(results.filter(r=>r.status==='fulfilled').length,1);
  // Expire the short reservation. The durable event must cover both order IDs.
  await q('DELETE FROM rate_hits');
  await assert.rejects(run(1),{code:'duplicate'});
  await q('DELETE FROM rate_hits');
  await assert.rejects(run(2),{code:'duplicate'});
  assert.equal(sends.length,1);
  assert.equal(sends[0].message,'Поръчката Ви с гела с пчелна отрова е на път. Спиди №700001.');
  const events = await records();
  assert.equal(events.length,1);
  assert.equal(events[0].info.auto,'shipped');
  assert.equal(events[0].info.provider,'mobica');
}));

test('an uncertain submission never retries through Mobica or Zadarma',()=>company(async()=>{
  await start();
  allowAgent = false;
  reply = 'timeout';
  const body = consent(await serviceDraft(shipment,today));
  await assert.rejects(serviceSend(owner,shipment,body,today),{code:'unknown'});
  await q('DELETE FROM rate_hits');
  await assert.rejects(sendDispatch({...shipment,id:2},config.since,()=>today),{code:'duplicate'});
  await assert.rejects(sendDispatch(shipment,config.since,()=>today),{code:'duplicate'});
  assert.equal(sends.length,1);
  assert.equal((await records())[0].info.status,'unknown');
}));

test('operator refusal for insufficient credit never falls back to another provider',()=>company(async()=>{
  await start();
  allowAgent = false;
  reply = '1117';
  await assert.rejects(sendDispatch(shipment,config.since,()=>today),{code:'funds'});
  assert.equal(sends.length,1);
  assert.ok((await records()).every(row=>row.info.status!=='accepted'));
}));

test('a stale positive balance cannot cause a submission when fresh credit is insufficient',()=>company(async()=>{
  await start();
  allowAgent = false;
  amount = '0.048';
  await assert.rejects(sendDispatch(shipment,config.since,()=>today),{code:'funds'});
  assert.equal(sends.length,0);
}));

test('choosing Mobica while automatic dispatch is disabled never starts dispatch',()=>company(async()=>{
  await setSetting('service_sms@1',{enabled:true,shippedBG:false,style:'brief'});
  await start();
  allowAgent = false;
  assert.equal((await serviceSettings(owner)).shippedBG,false);
  await assert.rejects(sendDispatch(shipment,config.since,()=>today),{code:'off'});
  assert.equal(sends.length,0);
}));

test('disconnecting and re-enabling preserves the selected provider without resuming automation',()=>company(async()=>{
  await start();
  allowAgent = false;
  const enable = enabled => serviceAdmin(owner,'service-enable',{enabled});
  await enable(false);
  assert.equal(await serviceDraft(order,today),null);
  await mobicaAdmin(owner,'mobica-disconnect',{confirm:true});
  await assert.rejects(enable(true));
  await link();
  await enable(true);
  const s = await serviceSettings(owner);
  assert.equal(s.provider,'mobica');
  assert.equal(s.enabled,true);
  assert.equal(s.shippedBG,false);
  assert.equal(s.since,null);
  assert.equal(sends.length,0);
}));

test('a prior Zadarma acceptance is respected after changing providers',()=>company(async()=>{
  const {requestId}=await serviceDraft(shipment,today);
  await q("INSERT INTO order_events(order_id,kind,text,info) VALUES(1,'sms','Sample',$1::jsonb)",
    [JSON.stringify({provider:'zadarma',requestId,status:'accepted',template:'shipped',tracking:shipment.tracking_no})]);
  await start();
  allowAgent = false;
  await assert.rejects(sendDispatch(shipment,config.since,()=>today),{code:'duplicate'});
  assert.equal(sends.length,0);
}));

test('foreign orders, logistics partners, opt-outs and quiet hours stay out of automatic delivery',()=>company(async()=>{
  await start();
  allowAgent = false;
  const abroad = {...order,shop:'ro',shop_label:'BeeVenom RO',shop_region:'abroad',country:'RO',phone:'+40712034567'};
  await assert.rejects(serviceDraft(abroad,today));
  await assert.rejects(sendDispatch({...shipment,tracking_source:'bigarena'},config.since,()=>today));
  await assert.rejects(sendDispatch(shipment,config.since,()=>new Date('2026-12-17T22:00:00Z')),{code:'hours'});
  await q("INSERT INTO optouts(company_id,contact) VALUES(1,'888000001')");
  await assert.rejects(sendDispatch(shipment,config.since,()=>today),{code:'optout'});
  assert.equal(sends.length,0);
}));
