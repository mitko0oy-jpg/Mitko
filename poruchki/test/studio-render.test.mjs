import test from 'node:test';
import assert from 'node:assert/strict';
import {renderReel} from '../public/assets/studio-render.js';

const quiz={brand:"EDU BEL",scenes:[
  {text:"В кое изречение липсва запетая?",seconds:2,visual:"карти"},
  {text:"А или Б?",seconds:2,visual:"отворена книга"},
  {text:"Провери отговора на гърба.",seconds:2,visual:"обърната карта"}
]};
const local=new Blob(["local video"],{type:"video/mp4"});
test("Renderer rejects unsupported input without opening a file or starting a recorder",async()=>{
  for(const s of [null, {}, {text:"",seconds:1},{text:"а",seconds:0},{text:"б",seconds:Infinity},{text:"в",seconds:NaN}]){
    await assert.rejects(renderReel({scenes:[s]}),/текст|секунд/);
  }
  await assert.rejects(renderReel({scenes:[]}),/сцени/);
  await assert.rejects(renderReel({scenes:[{text:"а".repeat(281),seconds:10}]}),/280/);
  await assert.rejects(renderReel({scenes:quiz.scenes.map(s=>({...s,seconds:41}))}),/120/);
  await assert.rejects(renderReel(quiz),/Браузърът/);
  await assert.rejects(renderReel({...quiz,signal:AbortSignal.abort()}),{name:"AbortError"});
});

// The test encoder only exercises the lifecycle. Browser codec availability is runtime-specific.
function browser(t,{supported="video/webm;codecs=vp8",failPlay=false,failRecord=false}={}){
  const events={text:[],progress:[],tracksStopped:0,drawn:0,stops:0,revoked:[],listeners:new Set(),seeks:[]};
  const globals={};
  function substitute(k,v){
    globals[k]=Object.getOwnPropertyDescriptor(globalThis,k);
    Object.defineProperty(globalThis,k,{configurable:true,value:v});
  }
  t.after(()=>{for(const [k,d] of Object.entries(globals))if(d)Object.defineProperty(globalThis,k,d);else delete globalThis[k]});
  let now=0;
  substitute("performance",{now:()=>now});
  substitute("requestAnimationFrame",fn=>setImmediate(()=>{now+=250;fn(now)}));
  substitute("cancelAnimationFrame",clearImmediate);
  const gradient={addColorStop(){}};
  const ctx=new Proxy({
    fillText(str,x,y){events.text.push({str,x,y})},
    measureText(s){return {width:[...s].length*parseInt(this.font.split(" ")[1])*.58}},
    createLinearGradient:()=>gradient,createRadialGradient:()=>gradient,
    drawImage(){events.drawn++}
  },{get(o,k){return o[k]||(()=>{})}});
  const tracks=[{kind:"video",stop(){events.tracksStopped++}}];
  events.canvas={getContext:()=>ctx,captureStream(fps){
    events.size=[this.width,this.height,fps];return {getTracks:()=>tracks};
  }};
  events.video={videoWidth:1080,videoHeight:1920,duration:12,
    play(){if(failPlay)return Promise.reject(Error("format"));queueMicrotask(()=>this.onplaying?.());return Promise.resolve()},
    pause(){events.paused=true},load(){},removeAttribute(key){delete this[key]},
    set currentTime(t){events.seeks.push(t)}
  };
  substitute("document",{
    createElement(tag){return events[tag]},
    addEventListener(name,fn){events.listeners.add(fn)},
    removeEventListener(name,fn){events.listeners.delete(fn)}
  });
  substitute("URL",{createObjectURL:()=>"blob:local",revokeObjectURL:url=>events.revoked.push(url)});
  substitute("MediaRecorder",class{
    static isTypeSupported(mime){return mime===supported}
    constructor(stream,{mimeType}){this.mimeType=mimeType;events.tracks=stream.getTracks().map(t=>t.kind)}
    start(){this.state="recording";if(failRecord)queueMicrotask(()=>this.onerror?.())}
    stop(){
      this.state="inactive";events.stops++;
      queueMicrotask(()=>{
        this.ondataavailable?.({data:new Blob(["frame"],{type:this.mimeType})});
        this.onstop?.();
      });
    }
  });
  return events;
}
function cleaned(e){
  assert.equal(e.listeners.size,0);
  assert.equal(e.canvas.width,0);
  assert.equal(e.canvas.height,0);
}
test("Silent 9:16 WebM draws each Cyrillic caption, with progress and no file access",async t=>{
  const e=browser(t);
  const blob=await renderReel({...quiz,onProgress:p=>e.progress.push(p)});
  assert.equal(blob.type,"video/webm");
  assert.ok(blob.size);
  assert.deepEqual(e.size,[720,1280,30]);
  assert.deepEqual(e.tracks,["video"]);
  assert.deepEqual(e.revoked,[]);
  assert.equal(e.drawn,0);
  assert.equal(e.progress[0],0);
  assert.equal(e.progress.at(-1),1);
  assert.deepEqual(e.progress,[...e.progress].sort((a,b)=>a-b));
  assert.equal(e.tracksStopped,1);
  const all=e.text.map(x=>x.str).join(" ");
  for(const word of ["изречение","или","отговора"])assert.ok(all.includes(word));
  assert.ok(e.text.filter(({str})=>str!=="?").every(({x,y})=>x>=68&&x<=616&&y>=150&&y<990));
  cleaned(e);
});
test("Local source is cropped, cut, muted and released after MP4 export",async t=>{
  const e=browser(t,{supported:"video/mp4"});
  const out=await renderReel({...quiz,videoFile:local});
  assert.equal(out.type,"video/mp4");
  assert.ok(e.drawn>0);
  assert.deepEqual(e.seeks,[4,8]);
  assert.equal(e.video.muted,true);
  assert.equal(e.video.playsInline,true);
  assert.equal(e.paused,true);
  assert.deepEqual(e.revoked,["blob:local"]);
  assert.deepEqual(e.tracks,["video"]);
  assert.equal(e.tracksStopped,1);
  cleaned(e);
});
test("Aborting mid-export stops local playback, animation and recording",async t=>{
  const e=browser(t),ctrl=new AbortController();
  await assert.rejects(renderReel({...quiz,videoFile:local,signal:ctrl.signal,
    onProgress:p=>{if(p>=.25)ctrl.abort()}}),{name:"AbortError"});
  assert.equal(e.stops,1);
  assert.equal(e.tracksStopped,1);
  assert.deepEqual(e.revoked,["blob:local"]);
  assert.equal(e.paused,true);
  cleaned(e);
});
test("Switching tabs cannot return a frozen reel",async t=>{
  const e=browser(t);
  await assert.rejects(renderReel({...quiz,onProgress:()=>{
    document.hidden=true;for(const listener of e.listeners)listener();
  }}),/екрана/);
  assert.equal(e.stops,1);
  cleaned(e);
});
test("Unplayable, invalid and remote sources never start the encoder",async t=>{
  const e=browser(t,{failPlay:true});
  for(const videoFile of ["https://example.test/video.mp4",new Blob([]),local]){
    await assert.rejects(renderReel({...quiz,videoFile}),/локален/);
  }
  assert.deepEqual(e.revoked,["blob:local"]);
  assert.equal(e.tracksStopped,0);
  cleaned(e);
});
test("Unavailable encoder and encoder errors fail cleanly",async t=>{
  for(const opts of [{supported:"none"},{failRecord:true}]){
    await t.test(JSON.stringify(opts),async st=>{
      const e=browser(st,opts);
      await assert.rejects(renderReel(quiz),/Chrome/);
      assert.equal(e.tracksStopped,1);
      cleaned(e);
    });
  }
});
test("All themes handle 280 characters and unbroken Cyrillic words",async t=>{
  const e=browser(t);
  for(const brand of ["EDU BEL","OrderDesk","BookPeek","Здравец"]){
    await renderReel({brand,scenes:[{text:"Щ".repeat(280),seconds:4,visual:""}]});
  }
  assert.equal(e.tracksStopped,4);
  assert.ok(e.text.filter(({str})=>str!=="?").every(({x,y})=>x>=68&&x<=616&&y>=150&&y<990));
  cleaned(e);
});
test("Bulgarian teaching cues draw a replacement, grammar example and highlighted endings",async t=>{
  const e=browser(t);
  await renderReel({brand:"EDU BEL",scenes:[
    {text:"Вълка гони ловецът.",seconds:2,visual:"Посочи „Вълка“ и го замени с „него“."},
    {text:"Значи ловецът гони вълка.",seconds:2,visual:"Подчертай „ловецът“. Той е подлогът."},
    {text:"Вълкът гони ловеца.",seconds:2,visual:"Оцвети променените окончания."},
    {text:"„Учителят“ или „учителя“?",seconds:2,visual:"Покажи двете форми една до друга."},
    {text:"Вчера видях ___ пред училището.",seconds:4,visual:"Дай време за избор."},
  ]});
  const visible=new Set(e.text.map(item=>item.str));
  for(const word of ["Вълка","него","ловецът","Вълкът","ловеца","Учителят","учителя","3","2","1"])
    assert.ok(visible.has(word),word);
  cleaned(e);
});
