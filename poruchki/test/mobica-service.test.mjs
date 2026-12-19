// Provider changes and order dispatch use a private DB and a closed fetch stub.
import { before, after, beforeEach, afterEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { NetlifyDB } from '@netlify/database-dev';
import { q, setSetting, closeDatabase } from '../netlify/lib/db.mts';
import { withCompany, enterShops } from '../netlify/lib/tenant.mts';
import { mobicaAdmin } from '../netlify/lib/mobica.mts';
import { serviceAdmin, serviceSettings, serviceDraft, serviceSend, sendDispatch, dispatchNotice } from '../netlify/lib/service-sms.mts';
import parcel from '../netlify/functions/parcel-link.mts';
import { parcelLink } from '../netlify/lib/parcel-link.mts';

const db = new NetlifyDB({logger:()=>{}});
const originalFetch = globalThis.fetch;
const owner = {id:1,owner:true,role:'admin'};
const login = {username:'store@example.invalid',password:randomBytes(24).toString('hex'),phone:'359888000123'};
const today = new Date('2026-12-17T11:00:00Z');
const config = {enabled:true,shippedBG:true,since:'2026-12-17T09:00:00Z',style:'product'};
const order = {id:1,shop:'bg',shop_label:'BeeVenom BG',shop_region:'bg',order_no:'1500',phone:'0888000001',stage:'new'};
const shipment = {...order,stage:'shipped',courier:'speedy',tracking_no:'700001',tracking_source:'own',
  parcel_status:'in_transit',items:[{name:'BeeVenom Care Gel'}]};
// The store reads the private reference from its fragment. Old /t/ links
// must still work when recipients open messages from before the rollout.
const legacy = url => url.replace(/^https:\/\/[a-z.]+\/#t/,'https://desk.invalid/t/');
const resolveLink = (url,origin=new URL(url).origin) => parcel(new Request(legacy(url)+'?store=1',{headers:{origin}}),{});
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
  if(req.url==='https://gate.mobica.bg/v2/multi/json/dlr_reference_id.php'){
    const ref=sends.at(-1).idd;
    assert.deepEqual(body.dlr,[{reference_id:ref}]);
    return Response.json({[ref]:[{channel:'sms',id:ref,msisdn:login.phone,code:'1000'}]});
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
  await q("UPDATE shops SET domain='zdravets.eu' WHERE id='bg'");
  await q('TRUNCATE settings, rate_hits, order_events, optouts, parcel_sms_links');
  await q("UPDATE orders SET courier='speedy', tracking_no='700001', parcel_status='in_transit', cb_status='shipped'");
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
  assert.match(sends[0].message,/^Гелът с пчелна отрова пътува → https:\/\/zdravets\.eu\/#t[a-zA-Z0-9]{12}$/);
  assert.ok(sends[0].message.length<=67);
  const smsURL=sends[0].message.split(' ').pop();
  const response=await resolveLink(smsURL);
  assert.equal(response.status,200);
  assert.equal(response.headers.get("access-control-allow-origin"),"https://zdravets.eu");
  assert.deepEqual(await response.json(),{url:"https://www.speedy.bg/bg/track-shipment?shipmentNumber=700001"});
  assert.equal((await resolveLink(smsURL,"https://edubel.bg")).status,404);
  assert.equal((await resolveLink(smsURL,"https://zdravets.eu.invalid")).status,403);
  const redirect=await parcel(new Request(legacy(smsURL)),{});
  assert.equal(redirect.status,302);
  assert.equal(redirect.headers.get('location'),'https://www.speedy.bg/bg/track-shipment?shipmentNumber=700001');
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

test('Mobica previews and thank-you note describe one short link, without allocating example tickets',()=>company(async()=>{
  await start();
  await q("UPDATE shops SET domain='zdravets.eu' WHERE id='bg'");
  const settings=await serviceSettings(owner);
  assert.equal(await dispatchNotice('www.zdravets.eu'),'link');
  assert.equal(await dispatchNotice('zdravets.eu.example.invalid'),null);
  for(const sample of Object.values(settings.examples).flat()){
    assert.match(sample,/ https:\/\/(?:edubel\.bg|beevenombg\.eu|zdravets\.eu)\/#tExample12345$/);
    assert.ok(sample.length<=67);
    assert.doesNotMatch(sample,/12345678901|mitko|netlify/);
  }
  assert.equal((await q('SELECT * FROM parcel_sms_links')).length,0);
  assert.equal(sends.length,0);
}));

test('Econt preview, manual send and automatic follow-up share one short link and one charge',()=>company(async()=>{
  await start();
  const o={...shipment,courier:'econt',tracking_no:'7000012345678',tracking_url:'https://example.invalid/',
    items:[{name:'Лепенки с берберин'}]};
  await q("UPDATE orders SET courier='econt',tracking_no=$1 WHERE id=1",[o.tracking_no]);
  const [a,b]=await Promise.all([serviceDraft(o,today),serviceDraft(o,today)]);
  assert.equal(a.trackingLink,b.trackingLink);
  assert.equal(a.text,'Бербериновите лепенки пътуват → '+a.trackingLink);
  assert.equal(a.text.length,66);
  assert.deepEqual(await (await resolveLink(a.trackingLink)).json(),{url:'https://www.econt.com/services/track-shipment/'+o.tracking_no});
  assert.equal(a.parts,1);
  assert.equal(a.revision,b.revision);
  assert.equal(sends.length,0);
  for(const method of ['GET','HEAD']){
    const r=await parcel(new Request(legacy(a.trackingLink)+'?url=https://example.invalid/',{method}),{ip:'127.0.0.1'});
    assert.equal(r.status,302);
    assert.equal(r.headers.get('location'),'https://www.econt.com/services/track-shipment/'+o.tracking_no);
    assert.match(r.headers.get('cache-control'),/no-store/);
    assert.equal(r.headers.get('referrer-policy'),'no-referrer');
    assert.equal(await r.text(),'');
  }
  await serviceSend(owner,o,{...consent(a),trackingLink:'https://example.invalid/'},today);
  assert.equal(sends[0].message,a.text);
  await assert.rejects(sendDispatch(o,config.since,()=>today),{code:'duplicate'});
  assert.equal(sends.length,1);
  assert.equal((await records())[0].info.costEur,0.049);
  await q("UPDATE orders SET parcel_status='at_office' WHERE id=1");
  assert.equal((await parcel(new Request(legacy(a.trackingLink)),{})).status,302);
}));

test('links expire, never point to a replacement, and reject foreign or arbitrary destinations',()=>company(async()=>{
  await start();
  const a=await serviceDraft(shipment,today);
  const open=(url,method='GET')=>parcel(new Request(legacy(url),{method}),{ip:'127.0.0.1'});
  await assert.rejects(withCompany(2,()=>parcelLink(shipment)),{status:403});
  await assert.rejects(company(async()=>{enterShops(['other']);return parcelLink(shipment);}),{code:'stage'});
  for(const url of [a.trackingLink+'/more',a.trackingLink.slice(0,-1),a.trackingLink+'b',
    a.trackingLink.replace(/.{12}$/,'Example12345'),a.trackingLink.replace(/.{12}$/,'no%20spaces')]){
    const r=await open(url);
    assert.equal(r.status,404);
    assert.equal(r.headers.get('location'),null);
    assert.ok(!(await r.text()).includes(shipment.tracking_no));
  }
  assert.equal((await open(a.trackingLink,'POST')).status,405);
  await q("UPDATE parcel_sms_links SET expires_at=now()-interval '1 second'");
  assert.equal((await open(a.trackingLink)).status,404);
  await assert.rejects(serviceSend(owner,shipment,consent(a),today),{code:'stale'});
  const b=await serviceDraft(shipment,today);
  assert.notEqual(a.trackingLink,b.trackingLink);
  await q("UPDATE orders SET tracking_no='900002' WHERE id=1");
  assert.equal((await open(b.trackingLink)).status,404);
  await assert.rejects(serviceDraft(shipment,today),{code:'stage'});
  const c=await serviceDraft({...shipment,tracking_no:'900002'},today);
  assert.notEqual(b.trackingLink,c.trackingLink);
  assert.equal((await open(b.trackingLink)).status,404);
  assert.equal((await open(c.trackingLink)).status,302);
  await q("UPDATE orders SET cb_status='canceled' WHERE id=1");
  assert.equal((await open(c.trackingLink)).status,404);
  assert.equal(sends.length,0);
}));

test('shipment changed during balance check blocks submission and cannot retarget the original URL',()=>company(async()=>{
  await start();
  const draft=await serviceDraft(shipment,today);
  balanceGate=()=>q("UPDATE orders SET courier='econt' WHERE id=1");
  await assert.rejects(sendDispatch(shipment,config.since,()=>today),{code:'stage'});
  assert.equal((await parcel(new Request(legacy(draft.trackingLink)),{})).status,404);
  assert.equal(sends.length,0);
  assert.equal((await records()).length,0);
}));

test('the three-deck order with free PDFs resolves to an EDU BEL link in one part',()=>company(async()=>{
  await start();
  await q("UPDATE shops SET domain='edubel.bg' WHERE id='bg'");
  const edu={...shipment,shop_domain:'edubel.bg',shop_label:'EduBel (edubel.bg)',items:[
    {name:'Литература + Български език + Математика',qty:1,total:49.80},
    {name:'Решения на задачите по математика (PDF)',qty:1,total:0},
    {name:'Подарък: 100 въпроса и задачи – интерактивен PDF',qty:1,total:0}
  ]};
  const draft=await serviceDraft(edu,today);
  assert.ok(draft.trackingLink.startsWith("https://edubel.bg/#t"));
  assert.equal(draft.text,"Картите пътуват. Проследете ги → "+draft.trackingLink);
  assert.equal(draft.text.length,65);
  assert.equal(draft.parts,1);
  assert.deepEqual(await (await resolveLink(draft.trackingLink)).json(),{url:"https://www.speedy.bg/bg/track-shipment?shipmentNumber=700001"});
  await sendDispatch(edu,config.since,()=>today);
  assert.equal(sends[0].message,draft.text);
  await assert.rejects(sendDispatch(edu,config.since,()=>today),{code:'duplicate'});
  assert.equal(sends.length,1);
}));

test('a shop without a verified redirect sends one intact courier reference and no internal address',()=>company(async()=>{
  await start();
  await q("UPDATE shops SET domain='bookpeek.eu' WHERE id='bg'");
  const o={...shipment,shop_label:'BookPeek BG',items:[{name:'„Седем дни“'}]};
  const draft=await serviceDraft(o,today);
  assert.equal(draft.trackingLink,null);
  assert.equal(draft.text,'Романът пътува към вас. Спиди №700001.');
  await sendDispatch(o,config.since,()=>today);
  assert.equal(sends[0].message,draft.text);
  assert.equal(sends.length,1);
}));

test('if the store changes while reserving a message, the mismatched domain cannot be sent',()=>company(async()=>{
  await start();
  balanceGate=()=>q("UPDATE shops SET domain='edubel.bg' WHERE id='bg'");
  await assert.rejects(sendDispatch(shipment,config.since,()=>today),{code:'template_size'});
  assert.equal(sends.length,0);
}));

async function cardParcel() {
  await start();
  allowAgent=false;
  await q("UPDATE shops SET domain='edubel.bg' WHERE id='bg'");
  const items=[{name:'Литература + Български език + Математика',qty:1,total:49.80}];
  await q("UPDATE orders SET courier='econt',items=$1::jsonb WHERE id=1",[JSON.stringify(items)]);
  const url=await parcelLink({...shipment,courier:'econt'});
  await q("INSERT INTO order_events(order_id,kind,text,info) VALUES(1,'sms','Sample',$1::jsonb)",
    [JSON.stringify({provider:'mobica',status:'accepted',template:'shipped',tracking:shipment.tracking_no})]);
  await q("UPDATE orders SET parcel_status='at_office' WHERE id=1");
  return url;
}
const previewCards=()=>mobicaAdmin(owner,'mobica-card-preview',{orderNo:order.order_no});
const sendCards=body=>mobicaAdmin(owner,'mobica-card-test',{...body,confirm:true});

test('one owner-only card test uses the saved destination and an existing EDU BEL link without touching customer records',()=>company(async()=>{
  const url=await cardParcel();
  const links=()=>q('SELECT * FROM parcel_sms_links');
  const events=()=>q('SELECT * FROM order_events');
  const beforeLinks=await links(), beforeEvents=await events();
  const draft=await previewCards();
  assert.equal(draft.message,'Картите пътуват. Проследете ги → '+url);
  assert.equal(draft.message.length,65);
  assert.equal(draft.orderNo,order.order_no);
  assert.equal(draft.last4,login.phone.slice(-4));
  assert.deepEqual(await (await resolveLink(url)).json(),{url:'https://www.econt.com/services/track-shipment/'+shipment.tracking_no});
  await assert.rejects(mobicaAdmin({...owner,owner:false},'mobica-card-test',{...draft,confirm:true}),{status:403});
  await assert.rejects(withCompany(2,previewCards),{status:403});
  await assert.rejects(mobicaAdmin(owner,'mobica-card-test',draft));
  await assert.rejects(sendCards({...draft,last4:'0000'}));
  await assert.rejects(sendCards({...draft,message:'changed'}));
  assert.equal(sends.length,0);
  const result=await sendCards({...draft,phone:order.phone,text:'override'});
  assert.equal(result.status,'accepted');
  await assert.rejects(sendCards(draft),{code:'mobica_duplicate'});
  const checked=await mobicaAdmin(owner,'mobica-card-check',{});
  assert.equal(checked.status,'delivered');
  assert.equal(checked.code,'1000');
  assert.equal(sends.length,1);
  assert.equal(sends[0].phone,login.phone);
  assert.equal(sends[0].message,draft.message);
  assert.deepEqual(await links(),beforeLinks);
  assert.deepEqual(await events(),beforeEvents);
}));

test('a replaced waybill or expired link invalidates the owner card preview',()=>company(async()=>{
  await cardParcel();
  const draft=await previewCards();
  await q("UPDATE orders SET tracking_no='900002' WHERE id=1");
  await assert.rejects(sendCards(draft));
  await q('UPDATE orders SET tracking_no=$1 WHERE id=1',[shipment.tracking_no]);
  await q("UPDATE parcel_sms_links SET expires_at=now()-interval '1 second'");
  await assert.rejects(sendCards(draft));
  await assert.rejects(previewCards());
  assert.equal(sends.length,0);
}));

test('an uncertain owner card send cannot be retried',()=>company(async()=>{
  await cardParcel();
  const draft=await previewCards();
  reply='timeout';
  const result=await sendCards(draft);
  assert.equal(result.status,'unknown');
  await assert.rejects(sendCards(draft),{code:'mobica_duplicate'});
  assert.equal(sends.length,1);
  assert.equal(sends[0].phone,login.phone);
}));
