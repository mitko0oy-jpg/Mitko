// Offline classification and dial screening. There is no live HLR transport.
import { before, after, afterEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { NetlifyDB } from '@netlify/database-dev';
import { closeDatabase } from '../netlify/lib/db.mts';
import { withCompany } from '../netlify/lib/tenant.mts';
import { classifyPhone, decodeHLR, phoneChecks, screenForDial } from '../netlify/lib/phone-check.mts';

const db = new NetlifyDB({logger:()=>{}});
const originalFetch = globalThis.fetch;
let attempts = 0;
const bg = phone => ({phone,region:'bg'});

before(async()=>{
  process.env.NETLIFY_DB_URL = await db.start();
  process.env.SECRET_KEY = randomBytes(32).toString('hex');
  assert.equal(new URL(process.env.NETLIFY_DB_URL).hostname,'localhost');
  globalThis.fetch = async () => {
    attempts++;
    throw new Error('Unconfigured checks must not reach the network');
  };
  await db.applyMigrations(new URL('../netlify/database/migrations/', import.meta.url).pathname);
});
afterEach(()=>assert.equal(attempts,0,'no external or paid request'));
after(async()=>{
  globalThis.fetch = originalFetch;
  await closeDatabase();
  await db.stop();
});

test('a plausible Bulgarian mobile is normalized, never treated as carrier-verified',()=>{
  for(const raw of ['0888000123','0888 000 123','+359 888 000 123','00359888000123','359888000123']){
    const result = classifyPhone(raw);
    assert.equal(result.status,'unchecked');
    assert.equal(result.number,'359888000123');
  }
});

test('missing numbers, malformed numbers and landlines are distinct',()=>{
  for(const raw of ['','   ',null,undefined])assert.equal(classifyPhone(raw).status,'missing');
  for(const raw of ['0888','08880001234567','abc'])assert.equal(classifyPhone(raw).status,'invalid_format');
  assert.equal(classifyPhone('02 123 4567').status,'landline');
  assert.equal(classifyPhone('+40712034567').status,'unknown');
});

test('carrier lookup distinguishes absent subscribers from invalid numbers',()=>{
  assert.equal(decodeHLR('1000',''),'valid');
  for(const reason of ['1','28','43','97'])assert.equal(decodeHLR('1205',reason),'absent');
  for(const reason of ['9',''])assert.equal(decodeHLR('1205',reason),'invalid');
});

test('timeout, unknown responses and service availability errors do not invalidate a number',()=>{
  for(const [status,reason] of [['1204',''],['1204','9'],['1205','999'],['1004',''],['','']])
    assert.equal(decodeHLR(status,reason),'unknown');
  for(const reason of ['55','56'])assert.equal(decodeHLR('1205',reason),'unavailable');
});

test('default dial screening holds only missing and malformed numbers in a mixed mobile batch',()=>withCompany(1,async()=>{
  const rows = [bg('0888000123'),bg(''),bg('0888'),bg('+359888000123')];
  const result = await screenForDial(rows);
  assert.deepEqual(result.map(r=>[r.status,r.hold]),[
    ['unchecked',false],['missing',true],['invalid_format',true],['unchecked',false],
  ]);
  assert.deepEqual(await screenForDial(rows,true),result);
  assert.deepEqual(await screenForDial([]),[]);
}));

test('read-only display checks preserve row order and skip foreign shops',()=>withCompany(1,async()=>{
  const rows = [bg(''),{phone:'+40712034567',region:'abroad'},bg('0888000123'),bg('0888'),
    {...bg('0888000123'),delivery:{country:'RO'}}];
  const result = await phoneChecks(rows,{role:'admin',owner:true,id:1});
  assert.equal(result[1],null);
  assert.equal(result[4],null);
  assert.deepEqual(result.map(r=>r?.status),['missing',undefined,'unchecked','invalid_format',undefined]);
  assert.ok(!result[2].canCheck);
  assert.deepEqual(await phoneChecks([]),[]);
}));

test('other companies cannot trigger a lookup through the owner account',()=>withCompany(2,async()=>{
  const rows = [bg('0888000123')];
  assert.deepEqual(await phoneChecks(rows),[null]);
  assert.deepEqual(await screenForDial(rows,true),[{status:'unchecked',hold:false}]);
}));
