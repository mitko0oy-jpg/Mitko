import {api,shell,esc,eur,today} from "./app.js";
import {renderReel,previewScene} from "./studio-render.js";
const root=document.querySelector("#studio");
const $=id=>document.getElementById("vs-"+id);
const list=sel=>[...root.querySelectorAll(sel)];
const post=body=>api("/api/studio",{method:"POST",body});
const date=s=>new Date(s).toLocaleDateString("bg-BG",{timeZone:"Europe/Sofia",day:"2-digit",month:"2-digit",year:"numeric"});
const cash=x=>x==null?"—":eur(x,true);
const adKey=a=>a?.creativeId?[a.accountId,a.adId,a.creativeId].join(":"):"";
const tabs=["Сценарий","Идеи","Текстове","Календар","Резултати"];
const btn=(id,label,cls="")=>'<button type="button" class="btn '+cls+'" id="vs-'+id+'">'+label+'</button>';
const opt=(value,name)=>'<option value="'+esc(value)+'">'+esc(name)+'</option>';
const field=(id,label,n,rows=0)=>'<label>'+label+(rows?'<textarea rows="'+rows+'"' :'<input type="text"')+' id="vs-'+id+'" maxlength="'+n+'">'+(rows?'</textarea>':'')+'</label>';
let state,brief,plan,version,feed,tab=0,scene=0,mediaUrl,abort,loading=false,dirty=false;
let toast;
function status(text="",error=false){
  clearTimeout(toast);
  if(text&&text!=="Обработвам…")toast=setTimeout(()=>status(),error?11500:6000);
  $("status").textContent=text;
  $("status").classList.toggle("vs-error",error);
}
async function run(fn){
  if(loading||abort)return;
  loading=true;
  root.querySelector("#vs-body").inert=true;
  status("Обработвам…");
  try{await fn();if($("status").textContent==="Обработвам…")status()}
  catch(e){status(e.message||"Възникна грешка.",true)}
  finally{loading=false;$("body").inert=false}
}
function revoke(){
  if(mediaUrl)URL.revokeObjectURL(mediaUrl);
  mediaUrl=null;
  $("watch").pause();$("watch").removeAttribute("src");$("watch").hidden=true;
  $("canvas").hidden=false;$("download").hidden=true;$("download").removeAttribute("href");
}
function edit(){
  dirty=true;version=null;$("versions").value="";$("binding").replaceChildren();
  $("stamp").textContent="Незаписана чернова";status();revoke();
}
function paint(){
  try{
    previewScene($("canvas"),plan.scenes,state.brands[brief.brand].name,scene);
    $("canvas").setAttribute("aria-label",plan.scenes[scene].text);
    $("duration").textContent=plan.scenes.reduce((n,s)=>n+s.seconds,0)+" сек · 9∶16";
    list("[data-shot]").forEach((el,i)=>el.classList.toggle("vs-on",i===scene));
    let time=0;
    list("[data-clock]").forEach((el,i)=>{const a=time;time+=plan.scenes[i].seconds;el.textContent=a+"–"+time+" сек"});
  }catch(e){$("canvas").width=720;status(e.message,true)}
}
function switchTab(i){
  tab=i;list("[data-tab]").forEach((el,j)=>el.setAttribute("aria-pressed",String(i===j)));
  list("[data-pane]").forEach((el,j)=>el.hidden=j!==i);
  if(i===4)results();
}
function layout(){
  root.innerHTML=`
    <div id="vs-status" role="status" aria-live="polite"></div>
    <div id="vs-body">
      <div class="vs-head"><div><div class="vs-over">МАРКЕТИНГ &nbsp; / &nbsp; ЛИЧЕН ПИЛОТ</div><h1>Видео студио</h1></div>
        <div class="vs-actions"><select aria-label="Записани версии" id="vs-versions"></select>${btn("save","Запази версия","primary")}</div>
      </div>
      <div class="vs-grid">
        <aside>
          <div class="vs-row"><b id="vs-stamp"></b><span id="vs-duration"></span></div>
          <canvas width="720" height="1280" role="img" id="vs-canvas"></canvas>
          <video id="vs-watch" controls playsinline hidden></video>
          <div class="vs-shots">${[1,2,3,4,5].map(i=>'<button data-shot="'+i+'" aria-label="Кадър '+i+'">'+i+'</button>').join("")}</div>
          <label class="vs-upload">Собствен клип по избор<input type="file" id="vs-file" accept="video/mp4,video/webm,video/quicktime,video/x-m4v"></label>
          <p>Монтаж без звук. Клипът остава на устройството. Дълъг запис се съкращава, кратък се повтаря.</p>
          ${btn("render","▶ &nbsp; Създай видео","primary")}
          <a class="btn" id="vs-download" hidden>Изтегли видеото</a>
        </aside>
        <div class="vs-right">
          <div class="vs-panel">
            <div class="vs-flex"><label>Марка<select id="vs-brand">${Object.entries(state.brands).map(([k,b])=>opt(k,b.name)).join("")}</select></label>
              <label>Пазар<select id="vs-market">${Object.entries(state.languages).map(([k,v])=>opt(k,k+" · "+v)).join("")}</select></label></div>
            <details id="vs-details"><summary id="vs-summary">Тема и продукт</summary>
              ${field("product","Продукт",90)}${field("topic","Тема или въпрос",110)}${field("cta","Завършек на български",130)}
              <div class="vs-flex">${field("link","Страница за поръчка (по избор)",500)}<label>Начална дата<input type="date" id="vs-start" required></label></div>
              <p>Стандартният вариант използва готови примери по марка. За друга тема редактирай кадрите или задай задача на Claude. Въведи само публични текстове.</p>
            </details>
            <div class="vs-actions">${btn("build","По шаблон")}${btn("wolf","Кой кого гони?")}${btn("claude","Нов вариант с Claude")}</div>
            <p id="vs-pending" hidden>Променено задание. Създай нов вариант, за да го приложиш.</p>
          </div>
          <nav aria-label="Раздели на студиото">${tabs.map((t,i)=>'<button data-tab="'+i+'">'+t+'</button>').join("")}</nav>
          <section data-pane class="vs-panel">
            <div class="vs-row"><h2>Пет кадъра</h2>${btn("script","Изтегли текста","sm")}</div>
            <p id="vs-locale"></p><div id="vs-scenes"></div>
          </section>
          <section data-pane class="vs-panel" hidden>
            <h2>Откъде идва идеята?</h2>
            <p>Сравни до 6 публични примера. Въведи текста или кратък преразказ. Линкът служи за справка.</p>
            <div id="vs-discover" class="vs-actions"></div>
            <div id="vs-news"></div>
            <div id="vs-refs"></div>
            <div class="vs-actions">${btn("add","＋ Добави пример")}${btn("own","Моите видео реклами")}${btn("compare","Сравни примерите","primary")}</div>
            <div id="vs-ownlist"></div><div id="vs-analysis"></div>
          </section>
          <section data-pane class="vs-panel" hidden><h2>Текстове за преглед</h2><p>Тук няма изпращане на съобщения или публикуване.</p>
            ${field("caption","Описание на видеото",1500,5)}${field("profile","Представяне на профила",480,3)}
            ${field("reply","Отговор на запитване",800,3)}${field("guide","Мининаръчник",1400,6)}${btn("pdf","Печат или PDF на наръчника")}
          </section>
          <section data-pane class="vs-panel" hidden><div class="vs-row"><h2>12 идеи за 4 седмици</h2>${btn("ics","Изтегли .ics","sm")}</div><p>Това е план по български дати. Няма автоматични публикации.</p><div id="vs-calendar"></div></section>
          <section data-pane class="vs-panel" hidden><div class="vs-row"><h2>Резултати</h2>${btn("report","Обнови отчета","sm")}</div><div id="vs-binding"></div><div id="vs-reportbox"></div></section>
        </div>
      </div>
    </div>
    <div id="vs-record" hidden>Остави прозореца отворен. <progress id="vs-progress" max="1"></progress> ${btn("cancel","Прекъсни")}</div>
    <div id="vs-print"></div>`;
  list("[data-tab]").forEach((el,i)=>el.onclick=()=>switchTab(i));
  list("[data-shot]").forEach((el,i)=>el.onclick=()=>{scene=i;$("watch").pause();$("watch").hidden=true;$("canvas").hidden=false;paint()});
  $("file").onchange=()=>{revoke();paint()};
  $("render").onclick=record;
  $("cancel").onclick=()=>abort?.abort();
  $("save").onclick=()=>run(save);
  $("build").onclick=()=>run(()=>generate(false));
  $("wolf").onclick=()=>run(()=>generate(true));
  $("claude").onclick=()=>run(()=>generate(false,true));
  $("claude").disabled=!state.model;
  if(!state.model)$("claude").title="Claude не е настроен";
  $("script").onclick=script;
  $("ics").onclick=calendar;
  $("pdf").onclick=()=>{$("print").textContent=plan.guide;window.print()};
  $("own").onclick=()=>run(ownVideos);
  $("compare").onclick=()=>run(async()=>{
    const r=await post({action:"plan",brief:current()});
    analysis(r.plan);
    status("Сравнението е готово. Избери нов вариант, за да използваш примерите.");
  });
  $("report").onclick=()=>run(async()=>{feed=await api("/api/studio?view=results");results()});
  $("add").onclick=()=>addRef({});
  $("versions").onchange=()=>{
    const v=state.versions.find(v=>v.id===$("versions").value);
    if(!v||((dirty||pending())&&!confirm("Да заменя текущата чернова със записаната версия?"))){$("versions").value=version?.id||"";return}
    loadVersion(v);
  };
  $("brand").onchange=()=>{
    const b=state.brands[$("brand").value];
    for(const k of ["product","topic","link","cta"])$(k).value=b[k];
    $("refs").replaceChildren();$("analysis").replaceChildren();$("news").replaceChildren();$("ownlist").replaceChildren();discover();changed();
  };
  $("market").onchange=()=>{if($("market").value!=="BG")$("link").value="";changed()};
  for(const k of ["product","topic","link","cta","start"])$(k).oninput=changed;
  for(const k of ["caption","guide","reply","profile"])$(k).oninput=()=>{plan[k]=$(k).value;edit()};
  addEventListener("beforeunload",e=>{if(abort||dirty||pending()){e.preventDefault();e.returnValue=""}});
  addEventListener("pagehide",()=>{abort?.abort();revoke()});
}
function current(){
  const b={};
  for(const k of ["brand","product","cta","market","start","topic","link"])b[k]=$(k).value.trim();
  b.refs=list("[data-ref]").map(el=>{
    const ref={};
    for(const x of el.querySelectorAll("[name]"))ref[x.name]=x.type==="number"?(x.value===""?null:Number(x.value)):x.value.trim();
    return ref;
  }).filter(r=>r.title||r.url||r.transcript);
  return b;
}
function pending(){return !$("pending").hidden}
function changed(){
  $("pending").hidden=false;
  $("summary").textContent=$("product").value+" · "+$("topic").value;
  $("wolf").hidden=$("brand").value!=="edubel"||$("market").value!=="BG";
  $("save").disabled=$("render").disabled=true;
  $("stamp").textContent="Предишен вариант";
  $("binding").replaceChildren();revoke();
}
function versions(){
  $("versions").innerHTML=opt("","Мои версии ("+state.versions.length+")")+state.versions.map(v=>opt(v.id,state.brands[v.brief.brand].name+" · "+v.brief.market+" · "+v.plan.scenes[0].text.slice(0,30)+" · "+v.id.slice(-5))).join("");
  $("versions").value=version?.id||"";
}
function loadVersion(v,saved=true){
  revoke();version=saved?v:null;brief=structuredClone(v.brief);plan=structuredClone(v.plan);scene=0;dirty=false;
  for(const k of ["brand","product","cta","market","start","topic","link"])$(k).value=brief[k];
  $("file").value="";$("refs").replaceChildren();$("ownlist").replaceChildren();$("news").replaceChildren();
  brief.refs.forEach(r=>addRef(r,false));discover();changed();
  $("pending").hidden=true;$("save").disabled=$("render").disabled=false;
  $("stamp").textContent=version?"Версия · "+v.id.slice(-5):"Чернова";
  $("locale").textContent=plan.localization;
  $("scenes").innerHTML=plan.scenes.map((s,i)=>`<div class="vs-scene"><div><b>0${i+1}</b><small data-clock></small></div>
    <div><textarea aria-label="Кадър ${i+1}" maxlength="180" rows="2">${esc(s.text)}</textarea>
    <details><summary>Указания за снимане</summary><textarea aria-label="Указания ${i+1}" rows="3" maxlength="450">${esc(s.visual)}</textarea></details></div>
    <label>Сек.<input type="number" min="1" max="15" value="${s.seconds}" aria-label="Секунди ${i+1}"></label></div>`).join("");
  list(".vs-scene").forEach((el,i)=>{
    const [text,visual,seconds]=el.querySelectorAll("textarea,input");
    el.onfocusin=()=>{scene=i;paint()};
    el.oninput=()=>{Object.assign(plan.scenes[i],{text:text.value,visual:visual.value,seconds:Number(seconds.value)});scene=i;edit();paint()};
  });
  $("calendar").innerHTML=plan.calendar.map((c,i)=>`<label class="vs-day"><time>${date(c.date)}</time><textarea aria-label="Тема ${i+1}" maxlength="250" rows="2">${esc(c.title)}</textarea></label>`).join("");
  list(".vs-day textarea").forEach((el,i)=>el.oninput=()=>{plan.calendar[i].title=el.value;edit()});
  for(const k of ["caption","profile","reply","guide"])$(k).value=plan[k];
  versions();analysis(plan);paint();switchTab(0);status();
}
async function generate(wolf=false,ai=false,initial=false){
  if(dirty&&!confirm("Да заменя редакциите с нов вариант?"))return;
  const b=current();
  if(wolf){b.product=state.brands.edubel.product;b.topic="Кой кого гони? Пълен и кратък член"}
  if(ai&&!confirm("Една платена заявка до Claude ("+state.model+"), до 2600 токена отговор. Цената е според плана в Netlify. Ще изпратя марка, език, продукт, тема, завършек и до 800 знака от първия пример. Не включвай лични данни. Продължавам ли?"))return;
  const r=await post({action:ai?"claude":"plan",brief:b,wolf,consent:ai?state.model:null});
  loadVersion({brief:b,plan:r.plan},false);
  dirty=!initial;
  if(!initial)status(ai?"Чернова от Claude. Прегледай преди запис.":"Сценарият е готов за редакция.");
}
async function save(){
  if(pending())throw Error("Приложи заданието преди запис.");
  if(version&&!dirty){status("Версията вече е записана.");return}
  Object.assign(state,await post({action:"save",revision:state.revision,brief,plan}));
  version=state.versions[0];dirty=false;versions();$("stamp").textContent="Версия · "+version.id.slice(-5);
  if(tab===4)results();
  status("Записах текста и плана. Видеото се изтегля отделно.");
}
function discover(){
  const term=state.brands[$("brand").value].search;
  const search=(base,q,title)=>'<a class="btn sm" rel="noopener noreferrer" target="_blank" href="'+base+encodeURIComponent(q)+'">'+title+' ↗</a>';
  $("discover").innerHTML=search("https://www.tiktok.com/search?q=",term,"TikTok")+search("https://www.google.com/search?q=","site:instagram.com/reel/ "+term,"Instagram")+search("https://news.google.com/search?q=",term,"Новини")+btn("headlines","Заглавия от България","sm");
  $("headlines").onclick=()=>run(async()=>{
    const r=await post({action:"news",brand:$("brand").value});
    $("news").innerHTML=r.list.length?r.list.map(item=>'<p>'+date(item.when)+' · <a target="_blank" rel="noopener noreferrer" href="'+esc(item.url)+'">'+esc(item.title)+'</a></p>').join(""):"Няма намерени заглавия за 30 дни.";
  });
}
function addRef(r,update=true){
  if(list("[data-ref]").length>=6){status("Можеш да сравниш до шест примера.",true);return}
  const el=document.createElement("div");el.dataset.ref="";
  el.innerHTML=`<div class="vs-row"><b>Пример</b><button type="button" class="btn sm">Премахни</button></div>
    <div class="vs-flex"><label>Заглавие<input name="title" maxlength="110"></label><label>Линк<input name="url" type="url" maxlength="500"></label></div>
    <div class="vs-flex"><label>Гледания<input name="views" type="number" min="0"></label><label>Дни от публикуване<input name="days" type="number" min="1"></label></div>
    <label>Текст или бележки<textarea name="transcript" rows="3" maxlength="1500"></textarea></label>`;
  for(const x of el.querySelectorAll("[name]"))x.value=r[x.name]??"";
  el.querySelector("button").onclick=()=>{el.remove();changed()};
  el.oninput=changed;$("refs").append(el);
  if(update){el.querySelector("input").focus();if(r.title)changed()}
}
function analysis(p){
  $("analysis").innerHTML='<p>'+esc(p.analysis)+'</p><ol>'+p.ranked.map(r=>'<li>'+esc(r.title)+' · '+(r.perDay==null?"без данни":r.perDay+" гледания/ден")+'</li>').join("")+'</ol><p>'+esc(p.news)+'</p>';
}
async function ownVideos(){
  feed=await api("/api/studio?view=results");
  const ads=feed.ads.filter(a=>a.video).sort((a,b)=>(b.real??-1)-(a.real??-1));
  $("ownlist").innerHTML=ads.length?'<p>Активни видео реклами по пряко свързани поръчки от '+date(feed.from)+' до '+date(feed.to)+'. Използваш само рекламния текст.</p><select aria-label="Видео реклама" id="vs-which">'+ads.map((a,i)=>opt(i,a.account+" · "+a.name+" · "+(a.real??"—")+" пор.")).join("")+'</select>'+btn("use","Добави текста","sm"):"Няма разпознати видео реклами.";
  if($("use"))$("use").onclick=()=>{const a=ads[Number($("which").value)];addRef({title:a.name.slice(0,110),transcript:a.promo})};
}
function results(){
  const b=$("binding"),box=$("reportbox");
  b.innerHTML=!version||pending()?"<p>Запази версия, за да свържеш конкретна реклама или да получиш отделни линкове за публикации.</p>":
    '<p>Версия '+esc(version.id)+' · '+date(version.when)+'</p>';
  if(version&&!pending()&&version.brief.link){
    b.innerHTML+='<details><summary>Линкове за органични публикации</summary><p>Само за сайтове с проследяване от OrderDesk. Не ги използвай в платени реклами.</p>'+
      Object.entries(version.organic).map(([k,url])=>'<label>'+esc(k)+'<input readonly value="'+esc(url)+'"></label>').join("")+
      btn("organic","Виж свързаните поръчки","sm")+'<p id="vs-organiclist"></p></details>';
    b.querySelectorAll("input").forEach(el=>el.onclick=()=>el.select());
    $("organic").onclick=()=>run(async()=>{
      const data=await api("/api/studio?view=organic&id="+version.id);
      $("organiclist").textContent=data.rows.length?"От записа на "+date(data.from)+" · "+data.rows.map(x=>x.channel+" — "+x.real+" поръчки, "+x.delivered+" взети, "+x.returned+" върнати").join(" / "):"Няма проследени поръчки с тези линкове. Провери дали сайтът запазва параметрите.";
    });
  }
  if(!feed){box.innerHTML="<p>Обнови отчета за последните 7 завършени дни. Използвам данните в OrderDesk, без да променям нищо в Meta.</p>";return}
  const selected=version&&!pending()?version.ad:null;
  box.innerHTML='<p>'+date(feed.from)+' – '+date(feed.to)+' · София · по дата на поръчката. '+(feed.stale?"Част от данните са остарели или непълни. ":"")+(feed.asOf?"Обновено на "+new Date(feed.asOf).toLocaleString("bg-BG",{timeZone:"Europe/Sofia"}):"")+'</p>';
  if(!feed.ads.length){box.innerHTML+="<p>Няма активни реклами с данни.</p>";return}
  const pos=selected?feed.ads.findIndex(a=>adKey(a)===selected):0;
  if(pos===-1)box.innerHTML+='<p class="vs-error">Записаната визия липсва или е сменена. Резултатът ѝ не може да се потвърди.</p>';
  box.innerHTML+='<label>Активна реклама<select id="vs-ad">'+(pos===-1?opt("","Избери реклама"):"")+feed.ads.map((a,i)=>opt(i,a.account+" · "+a.name+" · "+a.adId)).join("")+'</select></label><div id="vs-numbers"></div><div class="vs-actions">'+btn("bind","Свържи с версията","primary")+btn("unbind","Откачи рекламата")+'</div><p>Показвам данните на цялата реклама за периода, включително преди свързването. Избери само ако тази версия е използвана в рекламата. Тире означава липса на надеждна стойност.</p>';
  const ad=$("ad");ad.value=pos===-1?"":String(pos);
  $("unbind").hidden=!selected;
  ad.onchange=()=>{
    const a=feed.ads[ad.value];
    $("bind").hidden=!version||pending()||!adKey(a)||adKey(a)===selected;
    $("numbers").innerHTML=a?'<p>'+esc(a.name)+' · '+esc(a.creativeId?"Визия "+a.creativeId:"Непотвърдена визия")+(selected&&adKey(a)===selected?" · Свързана":"")+'</p><dl>'+
      [["Реклама",cash(a.spend)],["Meta",a.meta],["Поръчки",a.real],["Получени",a.delivered],["Върнати",a.returned],["Чакащи",a.pending],["След разходите и рекламата",cash(a.contribution)]].map(([k,v])=>'<div><dt>'+k+'</dt><dd>'+esc(v??"—")+'</dd></div>').join("")+'</dl><p>'+esc(a.note)+'</p>':"";
  };
  ad.onchange();
  const link=key=>run(async()=>{
    if(key!==null&&!confirm("Потвърждаваш ли, че избраната реклама използва точно тази версия? Това променя само отчета в студиото."))return;
    const id=version.id;
    Object.assign(state,await post({action:"bind",revision:state.revision,key,id}));
    version=state.versions.find(v=>v.id===id);results();status("Записах промяната само в студиото.");
  });
  $("bind").onclick=()=>link(adKey(feed.ads[ad.value]));
  $("unbind").onclick=()=>link(null);
}
function download(name,content,type){
  const u=URL.createObjectURL(new Blob([content],{type})),a=document.createElement("a");
  a.href=u;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(u),30000);
}
const name=()=>"OD-"+brief.brand+"-"+brief.market+"-"+(version?.id||"draft");
function script(){
  download(name()+".txt",[brief.product,brief.topic,plan.localization,...plan.scenes.map((s,i)=>(i+1)+". "+s.seconds+" сек\n"+s.text+"\n"+s.visual),plan.caption,plan.guide,plan.profile,plan.reply,...plan.calendar.map(c=>c.date+"  "+c.title)].join("\n\n"),"text/plain;charset=utf-8");
}
function calendar(){
  const stamp=new Date().toISOString().replaceAll("-","").replaceAll(":","").slice(0,15)+"Z";
  const safe=s=>s.replaceAll("\\","\\\\").replaceAll(",","\\,").replaceAll(";","\\;").replace(/[\r\n]+/g,"\\n");
  const uid=version?.id||crypto.randomUUID();
  const lines=["BEGIN:VCALENDAR","VERSION:2.0","PRODID:-//OrderDesk//Studio//BG",...plan.calendar.flatMap((c,i)=>[
    "BEGIN:VEVENT","UID:"+uid+"-"+i+"@orderdesk","DTSTAMP:"+stamp,"DTSTART;VALUE=DATE:"+c.date.replaceAll("-",""),"SUMMARY:"+safe(state.brands[brief.brand].name+" · "+c.title),"TRANSP:TRANSPARENT","END:VEVENT"]),"END:VCALENDAR",""];
  const enc=new TextEncoder();
  const fold=s=>{let line="",len=0;for(const c of s){const bytes=enc.encode(c).length;if(len+bytes>74){line+="\r\n ";len=1}line+=c;len+=bytes}return line};
  download(name()+".ics",lines.map(fold).join("\r\n"),"text/calendar;charset=utf-8");
}
async function record(){
  if(loading||abort||pending())return;
  revoke();abort=new AbortController();$("body").inert=true;$("record").hidden=false;$("progress").value=0;
  try{
    const blob=await renderReel({scenes:plan.scenes,brand:state.brands[brief.brand].name,videoFile:$("file").files[0],signal:abort.signal,onProgress:p=>$("progress").value=p});
    mediaUrl=URL.createObjectURL(blob);
    $("watch").src=mediaUrl;$("watch").hidden=false;$("canvas").hidden=true;
    $("download").href=mediaUrl;$("download").download=name()+(blob.type.includes("mp4")?".mp4":".webm");$("download").hidden=false;
    status("Видеото е готово. Изтегли го преди да затвориш или редактираш.");
    $("download").focus();
  }catch(e){status(e.message,true)}
  finally{abort=null;$("record").hidden=true;$("body").inert=false}
}
async function start(){
  await shell("studio");
  state=await api("/api/studio");
  layout();root.removeAttribute("aria-busy");
  const b={...state.brands.edubel,brand:"edubel",market:"BG",refs:[],start:today()};
  if(state.versions.length)loadVersion(state.versions[0]);
  else{
    b.topic="Кой кого гони? Пълен и кратък член";
    const r=await post({action:"plan",brief:b,wolf:true});
    loadVersion({brief:b,plan:r.plan},false);
  }
}
start().catch(e=>{root.removeAttribute("aria-busy");root.textContent=e.message||"Не успях да отворя студиото."});
