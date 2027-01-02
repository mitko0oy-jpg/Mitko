// Local, silent 9:16 export. Only the canvas video track goes to MediaRecorder.
const W=720,H=1280,FPS=30;
const unsupported="Браузърът не поддържа този видеозапис. Опитай с актуален Chrome или Safari извън приложението.";
const unreadable="Клипът не се отваря. Избери локален MP4 (H.264) или WebM.";
const interrupted="Записът е прекъснат. Остави този раздел отворен на екрана до края.";
const clamp=x=>Math.min(1,Math.max(0,x));
const rise=t=>1-(1-clamp(t))**3;
const font=size=>'bold '+size+'px Arial, "DejaVu Sans", sans-serif';
const themes={
  "EDU BEL":["#152442","#39418e","#89f0d7","#ffb976"],
  "BookPeek":["#0b172a","#1f465a","#ffcd8b","#9ed5eb"],
  "Здравец":["#062d32","#19544b","#e1f3a5","#f3bd6a"],
  "OrderDesk":["#101c31","#1e4673","#77e3ff","#adbbff"]
};
function timeline(scenes){
  if(!Array.isArray(scenes)||!scenes.length||scenes.length>30)throw Error("Избери от 1 до 30 сцени.");
  let end=0;
  return Array.from(scenes,(s,i)=>{
    const text=typeof s?.text==="string"?s.text.trim().replace(/\s+/gu," "):"";
    if(!text||[...text].length>280)throw Error("Сцена "+(i+1)+" трябва да има текст до 280 знака.");
    const start=end;
    if(!Number.isFinite(s.seconds)||s.seconds<1)throw Error("Всяка сцена трябва да трае поне секунда.");
    end+=s.seconds;
    if(end>120.000001)throw Error("Съкрати видеото до 120 секунди.");
    return {start,end,text,visual:String(s.visual||"")};
  });
}

// Precompute captions once, including words wider than one line.
function typeset(c,text,footage){
  const maxWidth=548,maxHeight=footage?360:380;
  const sentences=text.split(/(?<=[.!?])\s+/u);
  const words=sentences.map(s=>s.replace(/(^| )([ВвСсИиКкУу]|[Пп]ред|[Нн]а) /g,"$1$2\u00a0").split(" "));
  fit:for(let size=footage?53:76;size>=20;size-=2){
    c.font=font(size);
    const step=Math.round(size*1.14);
    const lines=[];
    let accentAt=0;
    for(const sentence of (size>34?words:[words.flat()])){
      let line="";
      accentAt=lines.length;
      for(const word of sentence){
        const joined=line?line+" "+word:word;
        if(c.measureText(joined).width<=maxWidth){line=joined;continue}
        if(line)lines.push(line);
        line="";
        if(c.measureText(word).width<=maxWidth){line=word;continue}
        if(size>24&&word.length<=25)continue fit;
        for(const ch of word){
          if(c.measureText(line+ch).width>maxWidth){lines.push(line);line=""}
          line+=ch;
        }
      }
      if(line)lines.push(line);
    }
    if(step*lines.length<=maxHeight)return {lines,size,step,accentAt:accentAt||lines.length-1};
  }
  throw Error("Текстът не се побира в кадъра. Раздели го на две сцени.");
}

function block(c,x,y,w,h,r,color){
  c.fillStyle=color;
  if(!c.roundRect){c.fillRect(x,y,w,h);return}
  c.beginPath();c.roundRect(x,y,w,h,r);c.fill();
}
function oval(c,x,y,rx,ry,color,angle=0){
  c.fillStyle=color;c.beginPath();c.ellipse(x,y,rx,ry,angle,0,Math.PI*2);c.fill();
}
function shape(c,color,...points){
  c.fillStyle=color;c.beginPath();c.moveTo(...points[0]);
  for(const p of points.slice(1))c.lineTo(...p);
  c.closePath();c.fill();
}
function backdrop(c,[bg,light,accent],time){
  const glow=c.createRadialGradient(320+135*Math.sin(time*.54),370,22,360,450,765);
  glow.addColorStop(0,light);glow.addColorStop(1,bg);
  c.fillStyle=glow;c.fillRect(0,0,W,H);
  c.save();
  c.translate(342,390);
  c.strokeStyle=accent;c.lineWidth=1.6;
  for(let j=0;j<3;j++){
    c.rotate(.52+Math.sin(time*.28+j)*.31);
    c.globalAlpha=.13-j*.025;
    c.beginPath();c.ellipse(0,0,560+j*39,172+j*36,0,0,Math.PI*2);c.stroke();
  }
  c.restore();
  for(let i=0;i<18;i++){
    const x=(i*173+time*(4+i%3))%W, y=225+i*21+Math.sin(time*.8+i)*20;
    oval(c,x,y,i%3+1,i%3+1,"#ffffff66");
  }
}
function flipBook(c,ink,accent,t){
  c.save();c.rotate(-.07);
  block(c,-163,-80,326,189,12,ink);
  for(const side of [-1,1]){
    c.save();c.scale(side,1);
    shape(c,"#ced5e6",[0,-66],[151,-89],[151,87],[0,102]);
    shape(c,"#fff9ec",[0,-66],[145,-99],[145,74],[0,98]);
    c.transform(1,-.17,0,1,0,0);
    for(let i=0;i<7;i++)block(c,19,-37+14*i,i===6?57:102,4,2,"#485a7570");
    c.restore();
  }
  const flip=Math.cos(t*2.7),lift=Math.abs(Math.sin(t*2.7));
  shape(c,flip<0?"#fce5be":"#ffefcd",[0,-66],[142*flip,-99-lift*42],[142*flip,74-lift*48],[0,98]);
  shape(c,accent,[88,-88],[112,-93],[112,-8],[100,-18],[88,-6]);
  c.restore();
}
function cards(c,ink,accent,warm,t,question){
  for(const side of [-1,1,0]){
    c.save();c.rotate(side*(.24+.055*Math.sin(t))-.055);
    c.translate(49*side,side?15:-8);
    block(c,-88,-114,176,228,17,"#09173540");
    block(c,-88,-119,176,228,17,side<0?warm:side?accent:"#fffaf0");
    if(!side){
      block(c,-67,-97,47,7,4,ink);block(c,-67,81,134,6,3,"#c9cbda");
      oval(c,0,-6,57,57,accent);
      c.fillStyle=ink;c.font=font(94);
      if(question)c.fillText(question,0,0);
      else {
        c.strokeStyle=ink;c.lineWidth=13;c.lineCap="round";c.lineJoin="round";
        c.beginPath();c.moveTo(-26,-6);c.lineTo(-7,13);c.lineTo(27,-24);c.stroke();
      }
    }
    c.restore();
  }
}
// Highlight what is actually written on the cards, without guessing an answer.
function quizCards(c,shot,theme,local){
  const [ink,,accent,warm]=theme;
  const swap=shot.visual.match(/посочи „([^“]{1,10})“ и го замени с „([^“]{1,10})“/i);
  const endings=/оцвети променените окончания/i.test(shot.visual)&&
    shot.text.match(/([\p{L}]{1,8}ът) гони ([\p{L}]{1,8}а)/iu);
  if(swap||endings){
    const terms=swap||endings;
    const p=rise((local-.25)/.8);
    for(const side of [-1,1]){
      const word=terms[side<0?1:2];
      c.save();c.translate(side*163,side<0?0:15*(1-p));
      if(side>0)c.globalAlpha=.35+.65*p;
      block(c,-118,-72,236,158,17,side<0?warm:accent);
      block(c,-118,-81,236,158,17,"#fffaf0");
      c.font=font(43);
      const width=c.measureText(word).width;
      if(endings&&width<=212){
        const len=c.measureText(word.slice(side<0?-2:-1)).width;
        block(c,width/2-len-4,-28,len+9,55*p,6,side<0?warm:accent);
      }
      c.fillStyle=ink;c.fillText(word,0,0,212);c.restore();
    }
    block(c,-30,-4,52,8,4,accent);
    shape(c,accent,[15,-17],[34,0],[15,17]);
    return true;
  }
  const pair=[...shot.text.matchAll(/„([^“]{1,11})“/g)];
  if(pair.length===2){
    for(let i=0;i<2;i++){
      const side=i?1:-1;
      c.save();c.translate(side*(138-12*(1-rise(local/.35))),-6);
      c.rotate(side*.075);
      block(c,-125,-74,250,169,16,i?accent:warm);
      block(c,-125,-85,250,169,16,"#fffaf0");
      c.font=font(36);c.fillStyle=ink;c.fillText(pair[i][1],0,-6,226);
      block(c,-48,42,96,7,3,i?accent:warm);
      c.restore();
    }
    return true;
  }
  const cue=shot.visual.match(/(?:подчертай|огради)\s+„-?([^“]{1,15})“/i);
  const word=cue&&shot.text.match(/[\p{L}]+/gu)?.find(w=>w.toLowerCase().endsWith(cue[1].toLowerCase()));
  if(!word||word.length>10)return false;
  block(c,-219,-95,438,200,16,accent);
  block(c,-219,-105,438,198,16,"#fffaf0");
  c.font=font(58);c.fillStyle=ink;
  const width=c.measureText(word).width;
  if(width>390){ c.font=font(38);c.fillText(word,0,0,390);return true }
  const mark=c.measureText(cue[1]).width;
  const x=width/2-mark,progress=rise(local/.75);
  if(/^огради/i.test(cue[0])){
    c.beginPath();c.strokeStyle=warm;c.lineWidth=7;
    c.ellipse(x+mark/2,0,mark/2+7,49,-.08,-Math.PI,2*Math.PI*progress-Math.PI);c.stroke();
  }else block(c,x,37,mark*progress,8,4,warm);
  c.fillStyle=ink;c.fillText(word,0,0);
  return true;
}
function motif(c,brand,s,theme,time,local,index){
  const [ink,,accent,warm]=theme;
  c.save();c.translate(342,392+6*Math.sin(time*1.85));
  const scale=(.9+.1*rise(local/.35))*(s.layout.step*s.layout.lines.length>315?.90:1);
  c.scale(scale,scale);
  if(brand==="Здравец"){
    for(let i=0;i<9;i++){
      const a=i*2*Math.PI/9+time*.1;
      oval(c,79*Math.cos(a),79*Math.sin(a),56,22,accent,a+.12*Math.sin(time));
    }
    oval(c,0,0,47,47,warm);
  }else if(brand==="OrderDesk"){
    c.rotate(.04*Math.sin(time*1.5));
    shape(c,accent,[-135,-65],[0,-124],[135,-65],[0,-5]);
    shape(c,"#f7faff",[-135,-65],[0,-5],[0,134],[-135,67]);
    shape(c,warm,[0,-5],[135,-65],[135,67],[0,134]);
    shape(c,ink,[-82,-88],[-56,-100],[79,-40],[79,7],[53,20],[53,-28]);
    c.rotate(.43);block(c,-98,21,65,21,3,ink);
  }else if(brand==="BookPeek"||/книг|разтвор|страниц|book/i.test(s.visual)){
    flipBook(c,ink,warm,time);
  }else if(!quizCards(c,s,theme,local)){
    const pick=s.text.includes("___")?String(Math.max(1,Math.ceil(3*(1-local/(s.end-s.start))))):"";
    cards(c,ink,accent,warm,time,pick||(s.text.includes("?")||/въпрос|тест/i.test(s.visual)?"?":""));
  }
  c.restore();
}

function paint(c,shots,brand,video,at,index){
  const s=shots[index],local=at-s.start,t=local/(s.end-s.start);
  const theme=Object.hasOwn(themes,brand)?themes[brand]:themes["EDU BEL"],[, ,accent]=theme;
  c.textAlign="center";c.textBaseline="middle";
  if(video){
    const w=video.videoWidth,h=video.videoHeight;
    if(!w||!h)throw Error(unreadable);
    if(w/h>.94){ // Preserve wide footage instead of cutting away most of it.
      backdrop(c,theme,at);
      const height=W*h/w;
      c.drawImage(video,0,470-height/2,W,height);
    }else{
      const k=Math.max(W/w,H/h)*(1+.06*(index%2?1-t:t));
      c.drawImage(video,(W-w*k)/2,(H-h*k)/2,w*k,h*k);
    }
    const shade=c.createLinearGradient(0,0,0,H);
    shade.addColorStop(0,"#000b");shade.addColorStop(.4,"#0000");shade.addColorStop(1,"#000a");
    c.fillStyle=shade;c.fillRect(0,0,W,H);
  }else{
    backdrop(c,theme,at);
    motif(c,brand,s,theme,at,local,index);
  }
  c.textAlign="left";c.fillStyle="#ffffff";c.font=font(27);
  c.fillText(brand,68,170,445);
  c.textAlign="right";c.font=font(22);c.fillStyle=accent;
  c.fillText((index+1)+" / "+shots.length,616,170);
  const {lines,size,step,accentAt}=s.layout;
  const height=lines.length*step;
  const top=video?947-height:745-height/2;
  if(video)block(c,44,top-18,596,height+36,23,"#091424e8");
  else block(c,68,top-27,86*rise(local/.35)+12,7,4,accent);
  c.font=font(size);c.textAlign=video?"center":"left";
  lines.forEach((line,i)=>{
    const p=rise((local-i*.12/lines.length)/.27);
    c.globalAlpha=.6+.4*p;
    c.fillStyle=i>=accentAt?accent:"#ffffff";
    c.fillText(line,video?342:68,top+step*(i+.54)+12*(1-p));
  });
  c.globalAlpha=1;
  const unit=(548+7)/shots.length;
  for(let i=0;i<shots.length;i++){
    const x=68+i*unit,progress=i<index?1:i===index?clamp(t):0;
    block(c,x,995,unit-7,5,3,"#ffffff40");
    if(progress>0)block(c,x,995,(unit-7)*progress,5,3,accent);
  }
}

function recorderFor(stream){
  const formats=["video/mp4;codecs=avc1.42E01F","video/webm;codecs=vp8","video/webm","video/mp4"];
  for(const mimeType of formats){
    if(MediaRecorder.isTypeSupported&&!MediaRecorder.isTypeSupported(mimeType))continue;
    try{return new MediaRecorder(stream,{mimeType,videoBitsPerSecond:4_000_000})}
    catch{/* Some mobile browsers claim support for unavailable encoders. */}
  }
  throw Error(unsupported);
}

// Real-time recording avoids worker downloads and keeps footage on the device.
// Longer footage is sampled across its duration, shorter clips loop silently.
export async function renderReel({scenes,brand,videoFile,onProgress,signal}={}){
  const shots=timeline(scenes),duration=shots.at(-1).end;
  const title=String(brand||"").trim().slice(0,48);
  const aborted=()=>new DOMException("Записът е прекратен.","AbortError");
  if(signal?.aborted)throw aborted();
  if(typeof document==="undefined"||typeof MediaRecorder!=="function")throw Error(unsupported);
  if(document.hidden)throw Error(interrupted);
  if(videoFile&&(!(videoFile instanceof Blob)||!videoFile.size||
    !/^video\/(mp4|quicktime|webm|x-m4v)$/i.test(videoFile.type)))throw Error(unreadable);
  const canvas=document.createElement("canvas");
  canvas.width=W;canvas.height=H;
  const c=canvas.getContext("2d",{alpha:false});
  if(!c||!canvas.captureStream)throw Error(unsupported);
  for(const shot of shots)shot.layout=typeset(c,shot.text,Boolean(videoFile));
  const video=videoFile?document.createElement("video"):null;
  let url,stream,rec,frame,watch,timer,onCancel,onHidden;
  try{
    return await new Promise((resolve,reject)=>{
      onCancel=()=>reject(aborted());
      onHidden=()=>{if(document.hidden)reject(Error(interrupted))};
      document.addEventListener("visibilitychange",onHidden);
      signal?.addEventListener("abort",onCancel,{once:true});
      const start=()=>{
        clearTimeout(timer);
        if(signal?.aborted)return onCancel();
        if(video&&(!video.videoWidth||!(video.duration>0))){
          reject(Error(unreadable));return;
        }
        try{
          const chunks=[];
          let index=0,done=false,last=-1,previous=-100;
          paint(c,shots,title,video,0,0);
          stream=canvas.captureStream(FPS);
          rec=recorderFor(stream);
          rec.ondataavailable=e=>{if(e.data?.size)chunks.push(e.data)};
          rec.onerror=()=>reject(Error(unsupported));
          rec.onstop=()=>{
            if(!done||!chunks.length)return reject(Error(interrupted));
            const type=(chunks[0].type||rec.mimeType).split(";")[0];
            resolve(new Blob(chunks,{type}));
          };
          rec.start();
          const begin=performance.now();
          watch=setTimeout(()=>reject(Error(interrupted)),duration*1000+12000);
          const tick=()=>{
            try{
              const now=performance.now()-begin;
              if(now-previous>1000/FPS-2||now>=duration*1000){
                const at=Math.min(duration,now/1000);
                previous=now;
                if(at>=shots[index].end&&index+1<shots.length){
                  while(at>=shots[index].end&&index+1<shots.length)index++;
                  if(video&&Number.isFinite(video.duration)&&video.duration>duration+.1){
                    video.currentTime=shots[index].start*(video.duration/duration);
                  }
                }
                paint(c,shots,title,video,at,index);
                const percent=Math.min(99,Math.floor(at/duration*100));
                if(percent!==last){last=percent;onProgress?.(percent/100)}
                if(at>=duration){done=true;rec.stop();return}
              }
              frame=requestAnimationFrame(tick);
            }catch{reject(Error(interrupted))}
          };
          tick();
        }catch(e){reject(Error(e.message===unreadable?unreadable:unsupported))}
      };
      if(!video){start();return}
      timer=setTimeout(()=>reject(Error(unreadable)),15000);
      video.muted=true;video.playsInline=true;video.loop=true;
      video.onerror=()=>reject(Error(unreadable));
      video.onplaying=()=>{video.onplaying=null;start()};
      url=URL.createObjectURL(videoFile);
      video.src=url;
      video.play().catch(()=>reject(Error(unreadable)));
    }).then(blob=>{onProgress?.(1);return blob});
  }finally{
    clearTimeout(watch);clearTimeout(timer);
    if(frame!=null)cancelAnimationFrame(frame);
    document.removeEventListener("visibilitychange",onHidden);
    signal?.removeEventListener("abort",onCancel);
    if(rec){
      rec.onstop=rec.ondataavailable=rec.onerror=null;
      if(rec.state==="recording")rec.stop();
    }
    stream?.getTracks().forEach(track=>track.stop());
    if(video){video.onplaying=video.onerror=null;video.pause();video.removeAttribute("src");video.load()}
    if(url)URL.revokeObjectURL(url);
    canvas.width=canvas.height=0;
  }
}

// A static, instantly editable preview, with the exact same layout as the export.
export function previewScene(canvas, scenes, brand, index) {
  const shots=timeline(scenes), s=shots[index];
  canvas.width=W;canvas.height=H;
  const c=canvas.getContext("2d",{alpha:false});
  s.layout=typeset(c,s.text,false);
  paint(c,shots,brand,null,s.start+(s.end-s.start)/2,index);
}
