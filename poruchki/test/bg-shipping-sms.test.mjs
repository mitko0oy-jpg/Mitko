// End-to-end dispatch selection with a private temporary database and a fake SMS gateway.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { NetlifyDB } from '@netlify/database-dev';
import { q, one, getSetting, setSetting, closeDatabase } from '../netlify/lib/db.mts';
import { withCompany } from '../netlify/lib/tenant.mts';
import { serviceAdmin, serviceSettings, serviceDraft, serviceSend, dispatchNotice } from '../netlify/lib/service-sms.mts';
import { runBgDispatch } from '../netlify/lib/bg-dispatch.mts';
import { speedyState, econtState } from '../netlify/lib/couriers.mts';

const db = new NetlifyDB({logger:()=>{}});
const owner = {id:1,owner:true,role:'admin'};
const token = randomBytes(40).toString('hex');
const original = globalThis.fetch;
const requests = [];
const daytime = new Date();
daytime.setUTCHours(11,0,0,0); // 13 or 14 in Sofia
const iso = minutes => new Date(+daytime + minutes * 60000).toISOString();
const run = (now=daytime) => runBgDispatch(Math.max(+now,Date.now()) + 120000, () => new Date(now));
const phone = n => '0888' + String(n).padStart(6,'0');
const sent = () => requests.filter(r => r.op==='send');

before(async()=>{
  process.env.NETLIFY_DB_URL = await db.start();
  await db.applyMigrations(new URL('../netlify/database/migrations/', import.meta.url).pathname);
  process.env.AGENT_TOKEN = token;
  process.env.AGENT_URL = 'https://disabled.invalid';
  globalThis.fetch = async (url, options) => {
    assert.equal(url, process.env.AGENT_URL+'/api/desk-sms');
    assert.equal(options.headers.authorization,'Bearer '+token);
    const b = JSON.parse(options.body);
    requests.push(b);
    if(b.op==='status')return Response.json({ok:true,balance:10,currency:'EUR',templateCount:4,last4:'0123'});
    if(['check','ownerCheck'].includes(b.op))return Response.json({ok:true,available:true});
    assert.equal(b.op,'send');
    return Response.json({ok:true,status:'accepted',cost:0.15,currency:'EUR'});
  };
  await q("INSERT INTO users(id,email,password_hash,name,role,company_id,is_owner) VALUES (1,'test@example.invalid','none','Test','admin',1,true)");
  await q("INSERT INTO shops(id,label,domain,region,company_id) VALUES ('bg','BeeVenom BG','beevenombg.eu','bg',1),('ro','BeeVenom RO','example.ro','abroad',1)");
});

after(async()=>{
  globalThis.fetch = original;
  await closeDatabase();
  await db.stop();
});

async function fixtures(){
  const samples = [
    {courier:'speedy'},                                    // 1 eligible
    {courier:'econt',phone:'+359888000002'},                // 2 eligible
    {shop:'ro',country:'RO'},                              // 3 foreign shop, Bulgarian number
    {phone:'0888'},                                        // 4 malformed
    {},                                                    // 5 already sent manually
    {},                                                    // 6 already sent automatically
    {},                                                    // 7 opted out
    {dispatchAt:iso(-180)},                                // 8 first scan before activation, recent update
    {address:'RO'},                                        // 9 foreign delivery address
    {trackingSource:'bigarena'},                           // 10 fulfilment provider
    {parcel:'prepared'},                                   // 11 waybill only
    {parcel:'at_office'},                                  // 12 already waiting for collection
    {parcel:'delivered'},                                  // 13 arrived
    {phone:'+40712034567'},                                // 14 foreign phone
    {country:'GR'},                                        // 15 foreign customer country
    {source:'middleware'},                                 // 16 historical import
    {trackingSource:'nextlevel'},                          // 17 other fulfilment provider
    {shop:'ro',country:'RO',phone:'+40712034567'},          // 18 valid overseas order
    {parcel:'returned'},                                   // 19 returned
    {parcel:'refused'},                                    // 20 refused
    {shop:'ro',country:'BG'},                              // 21 contradictory shop and shipping countries
    {dispatchAt:null},                                     // 22 no confirmed handover scan
    {dispatchAt:iso(30)},                                  // 23 future scan
    {trackingSource:'own'},                                // 24 pending transfer
    {trackingSource:'own'},                                // 25 cancellation
    {trackingSource:'own'},                                // 26 tracking error
    {trackingSource:'own'},                                // 27 unresolved duplicate
    {trackingSource:'own'},                                // 28 old tracking data
  ];
  const rows = samples.map((s,i)=>{
    const id=i+1;
    const dispatchAt=s.dispatchAt===undefined ? iso(-30) : s.dispatchAt;
    return {
      id,shop:s.shop || 'bg',courier:s.courier || 'speedy',phone:s.phone || phone(id),
      country:s.country || 'BG',delivery:{country:s.address || s.country || 'BG',type:'office'},
      source:s.source || 'shop', tracking_source:s.trackingSource || 'own',parcel_status:s.parcel || 'in_transit',
      parcel_events:[{at:dispatchAt,text:'ok',dispatchAt}],sent_at:iso(-90)
    };
  });
  await q(`INSERT INTO orders(id,shop,cb_id,order_no,ordered_at,day,cb_status,customer_name,phone,country,delivery,
    source,courier,tracking_no,tracking_source,parcel_status,parcel_events,sent_at,parcel_at,tracked_at)
    SELECT id,shop,id,id::text,$2::timestamptz,$2::timestamptz::date,'pending','Sample',phone,country,delivery,
      source,courier,'70000'||id,tracking_source,parcel_status,parcel_events,sent_at,$3::timestamptz,$4::timestamptz
    FROM jsonb_to_recordset($1::jsonb) AS f(id int,shop text,courier text,phone text,country text,delivery jsonb,
      source text,tracking_source text,parcel_status text,parcel_events jsonb,sent_at timestamptz)`,
    [JSON.stringify(rows),iso(-240),iso(-10),iso(-5)]);
  await q(`UPDATE orders SET waybill='{"transferPending":{"kind":"myspeedy"}}'::jsonb WHERE id=24`);
  await q('UPDATE orders SET items=$1::jsonb WHERE id=1',[JSON.stringify([
    {name:'Подарък: Билкови пластири',total:0},{name:'BeeVenom Care Gel 2+1 броя',qty:1,total:19.90}
  ])]);
  await q('UPDATE orders SET items=$1::jsonb WHERE id=2',[JSON.stringify([
    {name:'Лепенки с берберин за апетит и метаболизъм (30 бр.)',qty:2,total:24.90}
  ])]);
  await q("UPDATE orders SET canceled_at=now() WHERE id=25");
  await q("UPDATE orders SET track_error='Sample' WHERE id=26");
  await q("UPDATE orders SET dup_state='held' WHERE id=27");
  await q("UPDATE orders SET tracked_at=$1 WHERE id=28",[iso(-300)]);
  await q("INSERT INTO optouts(company_id,contact) VALUES(1,$1)",[phone(7).slice(-9)]);
  await q(`INSERT INTO order_events(order_id,kind,text,info)
    SELECT id,'sms','Sample',jsonb_build_object('auto','shipped','tracking',tracking_no,'status','accepted')
    FROM orders WHERE id=6`);
}

test('waybill creation alone does not count as physical handover',()=>{
  const label={operationCode:148,dateTime:iso(-90),description:'Получена информация за пратка'};
  assert.equal(speedyState([label]).events[0]?.dispatchAt,undefined);
  const handed={operationCode:1,dateTime:iso(-30),description:'Приета'};
  assert.equal(speedyState([label,handed]).events[0]?.dispatchAt,iso(-30));
  const pending={shortDeliveryStatusEn:'Awaiting delivery to Econt',trackingEvents:[{time:iso(-60),destinationType:'prepared'}]};
  assert.equal(econtState(pending).events[0]?.dispatchAt,undefined);
  const shipped={shortDeliveryStatusEn:'In transit',sendTime:iso(-30),trackingEvents:[{time:iso(-10),destinationType:'courier'}]};
  assert.equal(econtState(shipped).events[0]?.dispatchAt,iso(-30));
});

test('Zadarma dispatch notices are opt-in, domestic, once per shipment and isolated from BigArena',()=>withCompany(1,async()=>{
  await fixtures();
  await serviceAdmin(owner,'service-enable',{enabled:true});
  assert.equal(await dispatchNotice('beevenombg.eu'),null);
  await run();
  assert.equal(sent().length,0,'manual-only configuration cannot activate automatic sends');
  await assert.rejects(serviceAdmin({...owner,owner:false},'service-shipped',{enabled:true}));
  await serviceAdmin(owner,'service-shipped',{enabled:true});
  const settings = await serviceSettings(owner);
  assert.equal(settings.shippedBG,true);
  assert.ok(Number.isFinite(Date.parse(settings.since)));
  const brief=await serviceAdmin(owner,'service-style',{style:"brief"});
  assert.equal(brief.since,settings.since);
  assert.equal(brief.style,"brief");
  assert.equal(await dispatchNotice('beevenombg.eu'),"tracking");
  const product=await serviceAdmin(owner,'service-style',{style:"product"});
  assert.equal(product.since,settings.since);
  assert.equal(product.style,"product");
  assert.equal(await dispatchNotice('www.beevenombg.eu'),"product");
  for(const domain of ['beevenombg.eu.fake','example.ro','zdravets.eu'])assert.equal(await dispatchNotice(domain),null);
  assert.deepEqual(settings.examples.product,[
    "Поръчката Ви с гела с пчелна отрова е на път. Спиди №12345678901.",
    "Поръчката Ви с бербериновите лепенки е на път. Еконт №12345678901."
  ]);
  const cfg = await getSetting('service_sms@1');
  await setSetting('service_sms@1',{...cfg,shippedBG:true,since:iso(-120)});

  const manual = await one(`SELECT o.*,s.label AS shop_label,s.domain AS shop_domain,s.region AS shop_region,s.active AS shop_active
    FROM orders o JOIN shops s ON s.id=o.shop WHERE o.id=5`);
  const draft = await serviceDraft(manual,daytime);
  const shared = await serviceDraft({...manual,id:995,order_no:'995'},daytime);
  assert.equal(shared.requestId,draft.requestId,'the same courier waybill uses a common idempotency key');
  await serviceSend(owner,manual,{confirm:true,revision:draft.revision},daytime);
  assert.equal(sent().length,1);
  assert.equal(sent()[0].number,'359888000005');
  const night = new Date(iso(540)); // 22 or 23 in Sofia
  assert.equal((await run(night)).skipped,'night');
  assert.equal(sent().length,1,'no sends outside local hours');
  await run();
  assert.equal(sent().length,3,'both new shipments are processed on the first daytime pass');
  await run();
  assert.deepEqual(sent().slice(1).map(x=>x.number).sort(),['359888000001','359888000002']);
  assert.deepEqual(sent().slice(1).map(x=>x.text).sort(),[
    "Поръчката Ви с гела с пчелна отрова е на път. Спиди №700001.",
    "Поръчката Ви с бербериновите лепенки е на път. Еконт №700002."
  ].sort());
  for(const entry of sent().slice(1)){
    assert.match(entry.requestId,/^[a-f0-9]{64}$/);
    assert.match(entry.text,/изпрат|на път/iu);
    assert.ok(entry.text.includes('70000'+entry.number.at(-1)));
    assert.ok(entry.text.length<=70,'automatic Cyrillic text fits a single segment');
  }
  const events=await q(`SELECT order_id,info FROM order_events WHERE kind='sms'
    AND info->>'provider'='zadarma' AND info->>'auto'='shipped' AND info->>'status'='accepted' ORDER BY order_id`);
  assert.deepEqual(events.map(x=>Number(x.order_id)),[1,2]);
  assert.deepEqual(events.map(x=>x.info.requestId).sort(),sent().slice(1).map(x=>x.requestId).sort());

  const automatic = await one(`SELECT o.*,s.label AS shop_label,s.domain AS shop_domain,s.region AS shop_region,s.active AS shop_active
    FROM orders o JOIN shops s ON s.id=o.shop WHERE o.id=1`);
  await assert.rejects(serviceDraft(automatic,daytime),{code:'duplicate'});
  await serviceAdmin(owner,'service-shipped',{enabled:false});
  assert.equal((await serviceSettings(owner)).shippedBG,false);
  assert.equal(await dispatchNotice('beevenombg.eu'),null);
  const inactive=await serviceAdmin(owner,"service-style",{style:"cod",enabled:true});
  assert.equal(inactive.shippedBG,false);
  await q("UPDATE orders SET phone=$1 WHERE id=4",[phone(4)]);
  await run();
  assert.equal(sent().length,3,'turning off dispatch stops new automatic sends');
}));

test('Bulgarian order text fits one part with the right courier and only confirmed COD', async()=>{
  const {bgShippingText}=await import('../netlify/lib/sms-markets.mts');
  const o={shop_label:'BeeVenom BG',order_no:'1234',tracking_no:'12345678901',waybill_no:'12345678901',waybill_cod:24.8,tracking_source:'own',courier:'speedy'};
  assert.equal(bgShippingText(o),'BeeVenom. Поръчка №1234 е на път със Спиди. Пратка №12345678901.');
  assert.match(bgShippingText({...o,courier:'econt'}),/на път с Еконт/);
  assert.match(bgShippingText(o,'cod'),/НП 24,80 €/);
  for(const row of [{paid:true},{waybill_no:'000'},{waybill_cod:0},{currency:'HUF'},{tracking_source:'cb'}]){
    assert.doesNotMatch(bgShippingText({...o,...row},'cod'),/НП|€/);
  }
  for(const shop_label of ['Здравец Натура','EDU BEL','BeeVenom BG'])for(const style of ['standard','brief','cod']){
    const t=bgShippingText({...o,shop_label,order_no:'99887766',tracking_no:'12345678901234'},style);
    assert.ok(t.length<=70&&t.includes('12345678901234')&&t.includes('Спиди'));
  }
});

test('only recognised physical products are named, with intact tracking and no free text',async()=>{
  const {bgShippingText,serviceTexts}=await import('../netlify/lib/sms-markets.mts');
  const base={shop_label:'Здравец Натура',order_no:'1234',tracking_no:'123456789012',courier:'speedy',shipStyle:'product'};
  const gel={name:'Пчелна отрова Пакет 3+2 бр.'};
  const patch={name:'Лепенки с берберин за апетит и метаболизъм (30 бр.)'};
  const text=(...items)=>serviceTexts({...base,items},'BG').shipped;
  for(const name of ['BeeVenom Care Gel 2+1 броя + Подарък 8 бр. билкови пластира','2 гела за стави BeeVenom','Гел с пчелна отрова за стави',gel.name]){
    assert.match(text({name},gel,{name:'Подарък: Лепенки',total:2},{...patch,total:0},{...patch,digital:true}),/с гела с пчелна отрова/);
  }
  assert.match(text({name:'Уелнес пластири 3 кут. (Лепенки с берберин за апетит и метаболизъм × 3)'}),/бербериновите лепенки/);
  assert.match(text({name:'Образователни карти за НВО'},{name:'Карти по литература'},{name:'PDF по математика'}),/образователните карти/);
  assert.match(text({name:'Спрей за стави BeeVenom'}),/със спрея с пчелна отрова/);
  assert.match(text({name:'Пчелна отрова крем'}),/с крема с пчелна отрова/);
  for(const name of ['Лепенки за контрол на апетита (30 бр.)','Комплект лепенки по избор: 3 + 2 подарък',
    'Уелнес пластири 2 кут. (Лепенки с берберин, Лепенки за енергия)','Пластири с пчелна отрова','Гел за разширени вени']){
    assert.doesNotMatch(text({name}),/берберин|гела с пчелна/);
  }
  const fallback=bgShippingText(base);
  for(const items of [[],[gel,patch],[gel,{name:'Непознат артикул'}],[{name:'BeeVenom 3+2'}],[{name:'BeeVenom гел + крем'}],[{name:'Карти по литература',digital:true}]]){
    assert.equal(text(...items),fallback);
  }
  assert.doesNotMatch(text({name:'BeeVenom Care Gel https://example.invalid'}),/http|invalid/);
  for(const item of [gel,patch])for(const len of [6,11,12,15,16,24]){
    const tracking_no='2'.repeat(len);
    const msg=bgShippingText({...base,items:[item],tracking_no},'product');
    assert.ok(msg.length<=70 && msg.includes('Спиди №'+tracking_no));
    assert.match(msg,/пчелна отрова|берберин/);
  }
  assert.equal(serviceTexts({...base,items:[gel]},'SK').shipped,serviceTexts(base,'SK').shipped);
});
