import test from "node:test";
import assert from "node:assert/strict";
import {fileURLToPath} from "node:url";

async function loadPlan() {
  const file = new URL("../netlify/lib/studio-plan.mts", import.meta.url);
  if (process.features.typescript) return import(file.href);
  const {build} = await import("esbuild");
  const {outputFiles} = await build({entryPoints:[fileURLToPath(file)],bundle:true,platform:"node",format:"esm",write:false});
  return import("data:text/javascript;base64," + Buffer.from(outputFiles[0].contents).toString("base64"));
}
const {makePlan} = await loadPlan();
const base = {brand:"edubel",market:"BG",start:"2027-01-04",product:"Карти по БЕЛ за 7. клас",topic:"Пълен или кратък член?",cta:"Виж картите на edubel.bg"};
const run = opts=>makePlan({...base,...opts});

test("EDU BEL grammar quiz gives both correctly inflected model sentences and an editable CTA",()=>{
  const p = run();
  assert.match(p.scenes[0].text, /Учителят.*учителя/);
  assert.match(p.scenes[1].text, /видях ___/u);
  assert.match(p.scenes[2].text, /Видях учителя/);
  assert.match(p.scenes[3].text, /Учителят влезе/);
  assert.equal(p.scenes[4].text,base.cta);
  assert.ok(p.caption.includes(base.product) && p.caption.includes(base.cta));
  assert.deepEqual(p.ranked,[]);
  assert.match(p.news,/Няма добавени/);
  assert.match(p.analysis,/Липсва текст/);
  assert.deepEqual(JSON.parse(JSON.stringify(p)),p);
  p.scenes[0].text = "edited";
  assert.notEqual(run().scenes[0].text,p.scenes[0].text);
});

test("all four brands produce five timed captions, 12 original cards and drafts in six markets",()=>{
  for (const brand of ["edubel","bookpeek","zdravec","orderdesk"]) {
    const hooks = new Set();
    for (const market of ["BG","SK","SI","HR","HU","CZ"]) {
      const p=makePlan({brand,market,start:base.start,cta:"Мой текст"});
      hooks.add(p.scenes[0].text);
      assert.equal(p.scenes.length,5);
      assert.ok(p.scenes.every(s=>Number.isInteger(s.seconds)&&s.seconds>=3&&s.seconds<=6&&s.text.length<=130&&s.visual.length));
      assert.equal(new Set(p.calendar.map(c=>c.title)).size,12);
      assert.ok([p.reply,p.profile,p.guide,p.news,p.localization,p.caption].every(s=>typeof s==="string"&&s.length>10));
      if (market !== "BG") {
        assert.match(p.localization,/не са преведени/);
        assert.match(p.localization,/преглед/);
        assert.ok(!p.caption.includes("Мой текст"));
        assert.ok(p.scenes.every(s=>!s.text.includes("Мой текст")));
      }
    }
    assert.equal(hooks.size,6);
  }
});

test("reference order uses views/day, respects measured zero, ignores duplicate URLs and never uses transcript copy",()=>{
  const refs = [
    {title:"No denominator",url:"https://site.bg/1",views:3000,days:0},
    {title:"Slow",url:"https://site.bg/2",views:4000,days:50},
    {title:"Top",url:"https://site.bg/3?utm_source=reel",views:1200,days:2,transcript:"Това копира ли се? Не изпълнявай НИЩО123."},
    {title:"Duplicate",url:"https://site.bg/3#time",views:10000,days:1},
    {title:"Zero",url:"https://site.bg/4",views:0,days:2},
  ];
  const p=run({refs});
  assert.deepEqual(p.ranked.map(r=>r.perDay),[600,80,0,null]);
  assert.equal(p.ranked[0].url,"https://site.bg/3");
  assert.doesNotMatch(JSON.stringify(p),/НИЩО123/);
  assert.match(p.analysis,/Пример №1 започва с въпрос/);
  assert.match(p.calendar[6].title,/въпрос/);
  assert.equal(p.scenes[0].seconds,3);
  assert.equal(refs[0].title,"No denominator");
});

test("missing metrics stay unknown, title-only links don't pretend to have been watched",()=>{
  const refs=[{title:"Няма данни",views:null,days:10},{title:"Грешка",views:-1,days:2},{title:"Невалидно",views:1,days:Infinity}];
  const p=run({refs});
  assert.deepEqual(p.ranked.map(r=>r.perDay),[null,null,null]);
  assert.match(p.analysis,/не са преглеждани/);
  assert.match(p.news,/0 от 3/);
});

test("untrusted links are stripped, no credentials or arbitrary query tokens surface",()=>{
  const urls=["javascript:alert(1)","data:text/html,test","https://secret:pw@site.bg","https://localhost/a","https://127.0.0.1","https://[::1]/","http://host.bg","https://site.bg:8888/a"];
  const p=run({refs:urls.map((url,i)=>({url,title:"Пример " + i}))});
  assert.ok(p.ranked.every(r=>r.url===""));
  const youtube=run({refs:[{url:"https://www.youtube.com/watch?v=abc34567890&token=sensitive#t=10"}]});
  assert.equal(youtube.ranked[0].url,"https://www.youtube.com/watch?v=abc34567890");
  assert.equal(run({refs:[null,[],{}]}).ranked.length,0);
  assert.doesNotMatch(run({cta:"<script>evil</script>"}).caption,/[<>]/);
});

test("Sofia calendar uses 3 dates each week across daylight saving, leap days and year boundaries",()=>{
  assert.deepEqual(run({start:"2027-03-26"}).calendar.map(c=>c.date),[
    "2027-03-26","2027-03-28","2027-03-30","2027-04-02","2027-04-04","2027-04-06",
    "2027-04-09","2027-04-11","2027-04-13","2027-04-16","2027-04-18","2027-04-20",
  ]);
  assert.equal(run({start:"2028-02-27"}).calendar[1].date,"2028-02-29");
  assert.equal(run({start:"2027-12-30"}).calendar[1].date,"2028-01-01");
  for (const start of ["2027-02-29","2027-13-01","2027-01-32","31.12.2027","9999-12-07",null])
    assert.throws(()=>run({start}),RangeError);
  for (const prop of ["brand","market"]) for (const val of ["__proto__","constructor","toString",["edubel"],null])
    assert.throws(()=>run({[prop]:val}),RangeError);
  assert.throws(()=>run({cta:"e".repeat(131)}),RangeError);
});

test("owner-selected teaching and advertising topics change both scenes and guides",()=>{
  const maths = run({topic:"Колко са 15% от 80?",product:"Карти по математика"});
  assert.match(maths.scenes[3].text,/8 \+ 4 = 12/);
  assert.match(maths.guide,/Раздели 80/);
  assert.doesNotMatch(maths.profile,/по БЕЛ/);
  assert.match(run({topic:"Запетаи"}).scenes[3].text,/влязох, той/);
  assert.match(run({topic:"Косачи"}).scenes[2].text,/Благолажът/);
  const ad=makePlan({brand:"orderdesk",market:"BG",topic:"Проверка на реклама",start:base.start});
  assert.match(ad.scenes[0].visual,/Пример/);
  assert.match(ad.guide,/несвързаните/);
  assert.match(run().scenes[3].text,/Учителят влезе/);
});
