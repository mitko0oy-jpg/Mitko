// Entirely offline: an isolated in-memory PostgreSQL database and a closed fetch stub.
import { before, after, beforeEach, afterEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { NetlifyDB } from '@netlify/database-dev';
import { q, closeDatabase } from '../netlify/lib/db.mts';
import { withCompany } from '../netlify/lib/tenant.mts';
import { unseal } from '../netlify/lib/secret.mts';
import { mobicaAdmin } from '../netlify/lib/mobica.mts';

const db = new NetlifyDB({logger:()=>{}});
const owner = {id:1,owner:true,role:'admin'};
const staff = {id:2,owner:false,role:'staff'};
const username = 'orderdesk@example.invalid';
const password = randomBytes(24).toString('hex');
const phone = '359888000123';
const login = {username,password,phone};
const token = randomBytes(32).toString('hex');
const localAgent = 'https://agent.invalid';
const gateway = 'https://gate.mobica.bg/v2/';
const originalFetch = globalThis.fetch;
const basic = 'Basic '+Buffer.from(username+':'+password).toString('base64');
const run = (action,body={},user=owner,company=1) =>
  withCompany(company,()=>mobicaAdmin(user,'mobica-'+action,body));
const connect = () => run('connect',{...login});
const confirm = state => ({id:state.id,last4:'0123',confirm:true});
const settings = () => q('SELECT key,value FROM settings');
const calls = [];
const sends = () => calls.filter(c=>c.url===gateway+'multi/json/sms.php');
let fault, last4, delivery, amount, invalidRequest;

function masked(data) {
  const serialized = JSON.stringify(data);
  for (const secret of [password,phone,basic,token]) assert.ok(!serialized.includes(secret),'private data exposed');
}
async function gatewayMock(input,init) {
  const req = new Request(input,init);
  const body = await req.json();
  calls.push({url:req.url,body});
  assert.equal(req.method,'POST');
  if (req.url===localAgent+'/api/desk-sms') {
    assert.equal(req.headers.get('authorization'),'Bearer '+token);
    assert.ok(!JSON.stringify(body).includes(password));
    if (body.op==='status') return Response.json({ok:true,balance:2,currency:'EUR',last4});
    if (body.op==='ownerCheck') return Response.json({ok:true,available:true});
    assert.fail('Unexpected agent operation: '+body.op);
  }
  assert.equal(req.headers.get('authorization'),basic);
  assert.match(req.headers.get('content-type'),/^application\/json/i);
  assert.ok(!JSON.stringify(body).includes(password),'password in request body');
  switch (req.url) {
    case gateway+'user/account_balance.php':
      return Response.json({username,amount,currency:'EUR'});
    case gateway+'multi/json/sms.php':
      assert.equal(body.sms.length,1);
      assert.equal(body.sms[0].phone,phone);
      if (fault==='timeout') throw new DOMException('timeout','TimeoutError');
      return Response.json({code:'1004',description:'Message accepted'});
    case gateway+'multi/json/dlr_reference_id.php': {
      const id = sends()[0].body.sms[0].idd;
      assert.deepEqual(body.dlr,[{reference_id:id}]);
      const row = {channel:'sms',msisdn:Number(phone),id,code:delivery,
        description:delivery===1000?'Delivered':'Undelivered',udh:'',reply:[],
        date_submit:'2026-12-17 20:01:00',date_report:'2026-12-17 20:01:03'};
      return Response.json({[id]:[row]});
    }
    default: assert.fail('Unexpected network request');
  }
}
before(async()=>{
  process.env.NETLIFY_DB_URL = await db.start();
  assert.equal(new URL(process.env.NETLIFY_DB_URL).hostname,'localhost');
  process.env.AGENT_URL = localAgent;
  process.env.AGENT_TOKEN = token;
  process.env.SECRET_KEY = randomBytes(32).toString('hex');
  globalThis.fetch = async (...args)=>{
    try { return await gatewayMock(...args); }
    catch (e) {
      // The service may catch a failed fetch. Surface stub failures after the test as well.
      if (e.name!=='TimeoutError') invalidRequest ??= e;
      throw e;
    }
  };
  await db.applyMigrations(new URL('../netlify/database/migrations/', import.meta.url).pathname);
});
beforeEach(async()=>{
  await q('TRUNCATE settings, rate_hits');
  calls.length = 0;
  invalidRequest = fault = null;
  last4 = '0123';
  amount = '1.00';
  delivery = 1000;
});
afterEach(()=>{ if (invalidRequest) throw invalidRequest; });
after(async()=>{
  globalThis.fetch = originalFetch;
  await closeDatabase();
  await db.stop();
});

test('only the owner of the configured company may administer Mobica',async()=>{
  for (const [user,company] of [[staff,1],[{...owner,owner:false},1],[owner,2]]) {
    for (const action of ['status','connect','check','test','disconnect']) {
      await assert.rejects(run(action,{...login,confirm:true,last4:'0123'},user,company),{status:403});
    }
  }
  assert.deepEqual(await settings(),[]);
  assert.equal(calls.length,0);
});

test('linking checks the trusted number and balance, encrypts credentials and exposes only masked state',async()=>{
  assert.equal((await run('status')).configured,false);
  const state = await connect();
  assert.equal(state.configured,true);
  assert.ok(state.id);
  assert.equal(state.last4,'0123');
  assert.equal(Number(state.balance),1);
  assert.equal(state.currency,'EUR');
  assert.equal(state.receipt,null);
  assert.match(state.text,/[а-я]/i);
  assert.ok(state.text.length<=67,'one conservative Unicode segment');
  masked(state);
  assert.ok(calls.some(c=>c.body.op==='status'));
  assert.ok(calls.some(c=>c.url===gateway+'user/account_balance.php'));
  const count = calls.length;
  const local = await run('status');
  masked(local);
  assert.equal(local.id,state.id);
  assert.equal(calls.length,count);
  assert.equal(sends().length,0);
  const stored = await settings();
  masked(stored);
  const ciphertexts = JSON.stringify(stored).match(/v1\.[\w-]+\.[\w-]+\.[\w-]+/g) || [];
  const decrypted = ciphertexts.map(s=>JSON.stringify(unseal(s)));
  assert.ok(decrypted.some(v=>v.includes(password)),'credentials protected by authenticated encryption');
  assert.ok(decrypted.some(v=>v.includes(phone)),'recipient protected by authenticated encryption');
});

test('owner number mismatch prevents connecting',async()=>{
  last4 = '9999';
  await assert.rejects(connect());
  assert.equal((await run('status')).configured,false);
  assert.equal(sends().length,0);
});

test('invalid confirmation, stale configuration and changed last digits never send',async()=>{
  const state = await connect();
  for (const bad of [{confirm:false},{id:'stale'},{last4:'9999'}]) {
    await assert.rejects(run('test',{...confirm(state),...bad}));
  }
  assert.equal(sends().length,0);
  assert.equal((await run('status')).receipt,null);
});

test('a single fixed SMS is accepted once, then DLR confirms delivery without sending again',async()=>{
  const state = await connect();
  const body = {...confirm(state),phone:'359888111999',text:'override',message:'override',from:'override'};
  const result = await run('test',body);
  masked(result);
  assert.equal(sends().length,1);
  const [sms] = sends()[0].body.sms;
  assert.equal(sms.phone,phone);
  assert.equal(sms.message,state.text);
  assert.ok(sms.idd);
  assert.ok(!JSON.stringify(sms).includes('override'));
  assert.equal(result.receipt.status,'accepted');
  assert.equal(result.receipt.reference,sms.idd);
  await run('test',body).catch(e=>assert.ok(e.status>=400));
  assert.equal(sends().length,1);
  amount = '0.951';
  const checked = await run('check');
  masked(checked);
  assert.equal(checked.receipt.status,'delivered');
  assert.equal(checked.receipt.reference,sms.idd);
  assert.equal(Number(checked.balance),0.951);
  assert.equal((await run('status')).receipt.status,'delivered');
  assert.equal(sends().length,1);
});

test('a failed DLR cannot be mistaken for successful delivery',async()=>{
  delivery = 1205;
  const state = await connect();
  await run('test',confirm(state));
  const checked = await run('check');
  assert.equal(checked.receipt.status,'undelivered');
  assert.equal(sends().length,1);
});

test('an ambiguous timeout keeps the original reference and cannot trigger a second SMS',async()=>{
  fault = 'timeout';
  const data = confirm(await connect());
  await run('test',data).catch(e=>assert.ok(e.status>=400));
  const uncertain = await run('status');
  assert.equal(uncertain.receipt.status,'unknown');
  assert.equal(uncertain.receipt.reference,sends()[0].body.sms[0].idd);
  await run('test',data).catch(e=>assert.ok(e.status>=400));
  assert.equal(sends().length,1);
  assert.equal((await run('status')).receipt.reference,uncertain.receipt.reference);
});

test('a confirmed disconnect removes access and invalidates the old send action',async()=>{
  const state = await connect();
  await assert.rejects(run('disconnect',{confirm:false}));
  assert.equal((await run('status')).configured,true);
  await run('disconnect',{confirm:true});
  assert.equal((await run('status')).configured,false);
  await assert.rejects(run('test',confirm(state)));
  assert.equal(sends().length,0);
  masked(await settings());
});

test('two tabs racing to submit one test share the same durable guard',async()=>{
  const data = confirm(await connect());
  const attempts = await Promise.allSettled([run('test',data),run('test',data)]);
  assert.equal(attempts.filter(a=>a.status==='fulfilled').length,1);
  assert.equal(sends().length,1);
  await run('disconnect',{confirm:true});
  const relinked=await connect();
  assert.equal(relinked.receipt.reference,sends()[0].body.sms[0].idd);
  await assert.rejects(run('test',confirm(relinked)),{code:'mobica_duplicate'});
  assert.equal(sends().length,1);
});

test('duplicate connect cannot replace working settings, no balance blocks sending',async()=>{
  const state = await connect();
  await assert.rejects(connect(),{code:'mobica_linked'});
  assert.equal((await run('status')).id,state.id);
  await run('disconnect',{confirm:true});
  amount='0.00';
  await assert.rejects(run('test',confirm(await connect())),{code:'mobica_funds'});
  assert.equal(sends().length,0);
});

test('integrated SMS route requires a personal owner session and keeps tests POST-only',async()=>{
  const {default:handler}=await import('../netlify/functions/sms.mts');
  const {createSession}=await import('../netlify/lib/auth.mts');
  const origin="https://orderdesk.invalid/api/sms/mobica-";
  const cookie=(await createSessionAfterSeed()).split(';')[0];
  async function createSessionAfterSeed(){
    await q("INSERT INTO users(id,email,password_hash,name,role,company_id,is_owner) VALUES (9,'owner@example.invalid','none','Test','admin',1,true)");
    return createSession(new Request(origin+'status'),9);
  }
  const route=async (action,method,params={},session=cookie)=>handler(new Request(origin+action,{
    headers:{cookie:session,"content-type":"application/json"},method,
    body:method==='POST'?JSON.stringify(params):undefined
  }),{});
  assert.equal((await route('status','GET',{},'')).status,401);
  assert.equal((await route('test','GET')).status,404);
  assert.equal((await route('status','GET')).status,200);
  const res=await route('connect','POST',login);
  assert.equal(res.status,200);
  const config=await res.json();
  masked(config);
  assert.equal(config.configured,true);
  assert.equal(sends().length,0);
  assert.equal((await route('test','POST',confirm(config))).status,200);
  assert.equal(sends().length,1);
});
