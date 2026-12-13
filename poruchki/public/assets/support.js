import {api,esc,ICONS,today} from "./app.js";
import {pages} from "./guide-pages.js";

const post=(path,body)=>api("/api/onboarding/"+path,{method:"POST",body});
const send=body=>post("support",body);
const privateData=/(?:https?:\/\/|www\.|[\w.+-]+@|[A-Za-z0-9_=-]{18,}|\d(?:[\s()-]*\d){7}|(?:api.?key|password|token|парола|ключ|токен)\s*[:=]|bearer\s)/i;
const diagnostic=/греш|бъг|проблем|провери(?:те)?(?:$|[\s!.,?])|проверка|не мог|немог|не |липс|заби|изчез|счуп|error|bug|fail|прекъс|блокир/i;
// Fixed read-only targets. Only the outcome goes to support. No query from the page, order or response body.
async function probe(screen,last){
  const paths={tablo:"stats/summary",poruchki:"orders",poruchka:"orders",pechat:"orders",sklad:"stock",klienti:"klienti?per=1",
    kolcentar:"calls/stats",nezavarsheni:"leads/stream",pat:"pat?from="+today()+"&to="+today(),zhivo:"live",
    schetovodstvo:"acc/months",kurieri:"waybills/settings",chat:"chat/list",fakturi:"invoices/settings",
    reklami:"reklami?from="+today()+"&to="+today(),firmi:"companies",nastroiki:"settings/duplicates",
    menidzhar:"ads",meta:"ads",magazini:"shops",asistent:"onboarding/entry"};
  if(!Object.hasOwn(paths,screen))return last?{check:last.check,status:last.status}:{};
  const read=async()=>{
    try{
      const response=await fetch("/api/"+paths[screen],{cache:"no-store",signal:AbortSignal.timeout(5500)});
      const status=response.status;
      if(response.ok)await response.json();
      return status;
    }catch{return 0;}
  };
  let status=await read();
  if(status>=500){
    await new Promise(resolve=>setTimeout(resolve,300));
    status=await read();
    if(status>=500)return {check:"repeated",status};
    if(status===200)return {check:"recovered"};
  }
  if(last)return {check:last.check,status:last.status};
  if(status===401||status===403)return {check:"denied"};
  return status===200?{check:"ok"}:{check:"network"};
}
const helpLink=(href,text)=>`<a href="${esc(href)}" target="_blank" rel="noopener">${esc(text)} ↗</a>`;
const shops=list=>`<label>Магазин<select name="shop" required><option value="">Избери магазин</option>${list.map(s=>`<option value="${esc(s.id)}">${esc(s.label)}</option>`).join("")}</select></label>`;
function actionForm(a){
  if(!a)return "";
  if(a.kind==="setup")return helpLink("/asistent/","Настрой магазин");
  if(a.kind==="link")return helpLink(a.href,"Отвори „"+a.label+"“");
  if(a.kind==="choose")return `<form>${shops(a.shops)}<button class="sp-action">Провери връзката</button></form>`;
  if(a.kind==="repair")return `<form><b>${esc(a.label)}</b><small>Ще заредя последните поръчки и продуктите от този магазин. Ако липсва връзка за известия, ще заявя нова.</small><button class="sp-action">Обнови и провери отново</button></form>`;
  const fields=a.kind==="token"?'<label>Токен за достъп<input type="password" name="token" autocomplete="off" minlength="8" maxlength="2000" required></label>':
    `<label>${a.kind==="pair"?"App ID":"Потребител"}<input name="login" type="text" autocomplete="off" required maxlength="200"></label>
    <label>${a.kind==="pair"?"App Secret":"Парола за интеграцията"}<input name="password" type="password" autocomplete="new-password" required maxlength="500"></label>`;
  const targets=a.shops.filter(s=>!s.linked);
  if(a.shops.length&&!targets.length)return helpLink("/kurieri/","Прегледай връзките");
  return `<form autocomplete="off"><b>Свързване с ${esc(a.label)}</b><small>Данните от тези полета отиват само към модула за настройка. Няма да се изпращат в чата.</small>
    ${targets.length?shops(targets):""}${fields}
    <button class="sp-action">Провери и свържи ${esc(a.label)}</button></form>`;
}

export function mountSupport(button,screen,user,incident){
  const panel=document.createElement("aside");
  panel.id="odSupport";
  panel.setAttribute("role","dialog");
  panel.setAttribute("aria-label","AI помощ");
  button.setAttribute("aria-controls",panel.id);
  const title=pages.find(p=>p.key===screen)?.path||(screen==="firmi"?"Фирми":"")||document.querySelector('[data-k="'+screen+'"] span')?.textContent?.trim().slice(0,40)||"OrderDesk";
  panel.innerHTML=`<div class="sp-head"><span class="sp-icon">${ICONS.chat}</span><div><strong>AI помощ</strong><small>${esc(title)}</small></div>
    <button type="button" class="sp-clear" title="Изчисти разговора" aria-label="Изчисти разговора">↺</button><button type="button" class="sp-close" aria-label="Затвори помощта">×</button></div>
    <div class="sp-history" role="log" aria-live="polite" aria-label="Разговор"></div>
    <div class="sp-bottom"><form id="sp-ask"><textarea rows="2" maxlength="600" placeholder="Напиши въпрос…" aria-label="Напиши въпрос" required></textarea><button aria-label="Изпрати въпроса">↑</button></form>
    <small>Без пароли, ключове и лични данни в чата. Въпросите се обработват от AI.</small></div>`;
  document.body.append(panel);
  const $=s=>panel.querySelector(s);
  const log=$(".sp-history"),form=$("#sp-ask"),input=$("textarea");
  let previous="",busy=false;
  function show(visible){
    panel.hidden=!visible;
    button.setAttribute("aria-expanded",String(visible));
    if(visible)input.focus({preventScroll:true});
    else{
      panel.querySelectorAll(".sp-history form").forEach(f=>f.reset());
      button.focus();
    }
  }
  button.onclick=()=>show(panel.hidden);
  $(".sp-close").onclick=()=>show(false);
  panel.addEventListener("keydown",e=>{if(e.key==="Escape"){e.stopPropagation();show(false);}});
  const scroll=()=>log.scrollTop=log.scrollHeight;
  function add(html,kind=""){
    const message=document.createElement("div");
    message.className="sp-message "+kind;
    message.innerHTML=html;
    log.append(message);
    scroll();
    return message;
  }
  function welcome(){
    previous="";
    log.replaceChildren();
    add(`<strong>С какво да помогна?</strong><p>Мога да обясня този екран, да проверя проблем${user.role==="admin"?" или да ти помогна да свържеш услуга":""}.</p>
      <div class="sp-quick"><button>Как работи този екран?</button><button>Провери за проблем</button>${user.role==="admin"?"<button>Свържи магазин</button><button>Настрой Спиди</button>":""}</div>`,"sp-welcome");
    log.querySelectorAll(".sp-quick button").forEach(b=>b.onclick=()=>ask(b.textContent,true));
  }
  $(".sp-clear").onclick=welcome;
  function lock(value){
    busy=value;
    panel.querySelectorAll("button:not(.sp-close)").forEach(el=>el.disabled=value);
    input.readOnly=value;
  }
  async function run(label,fn){
    if(busy)return;
    lock(true);
    const loading=add(esc(label),"sp-wait");
    try{await fn();}
    catch(e){add(esc(e.message||"Връзката прекъсна. Опитай отново."),"sp-error");}
    finally{loading.remove();lock(false);scroll();}
  }
  function render(r){
    const checks=r.checks.map(text=>`<li>${esc(text)}</li>`).join("");
    const box=add(`<small>${r.ai?"AI помощ":r.diagnosis?"Резултат от проверката":"Указания от OrderDesk"}</small><p>${esc(r.answer)}</p>
      ${checks?`<ul>${checks}</ul>`:""}${r.logged?'<p class="sp-note">Записах сигнал за преглед от собственика на платформата.</p>':""}
      ${actionForm(r.action)}<div class="sp-links">${helpLink(r.guide?"/start/#"+r.guide:"/start/","Виж инструкциите")}
      ${!r.logged?'<button type="button" class="sp-report">Сигнал за проблем</button>':""}</div>`);
    const report=box.querySelector(".sp-report");
    if(report)report.onclick=()=>run("Записвам сигнала…",async()=>{
      await send({action:"report",screen,detail:r.detail});
      report.replaceWith("Сигналът е записан.");
    });
    const f=box.querySelector("form"),a=r.action;
    if(f)f.onsubmit=e=>{
      e.preventDefault();
      if(busy)return;
      const fields=Object.fromEntries(new FormData(f));
      f.reset();
      run(a.kind==="repair"?"Обновявам избрания магазин…":"Проверявам достъпа…",async()=>{
        if(a.kind==="choose")render(await send({action:a.warehouse?"warehouse":"probe",screen,shop:fields.shop}));
        else if(a.kind==="repair"){
          const result=await post("store",{shop:a.id});
          f.remove();
          add(result.warnings?.length?esc(result.warnings.join(" ")):"Обновяването приключи. Проверявам връзката още веднъж.");
          const verified=await send({action:"probe",screen,shop:a.id});
          verified.action=null;
          render(verified);
        }else{
          await post("connect",{provider:a.provider,...fields});
          f.remove();
          add(`<strong>Връзката с ${esc(a.label)} е готова.</strong><p>Достъпът е проверен и запазен.</p>`);
        }
        f.remove();
      });
    };

  }
  function ask(question,fresh=false){
    if(busy||!question)return;
    if(privateData.test(question)){
      input.value="";
      add("Премахни линковете, данните за достъп и личните данни. Въведи само въпроса.","sp-error");
      return;
    }
    input.value="";
    log.querySelectorAll("form").forEach(f=>f.remove());
    add(esc(question),"sp-mine");
    const last=incident(),check=diagnostic.test(question)||last;
    run(check?"Проверявам екрана и достъпа…":"Преглеждам указанията…",async()=>{
      const evidence=check?await probe(screen,last):{};
      const result=await send({action:"ask",question,screen,previous:fresh?"":previous,...evidence});
      previous=question;
      render(result);
    });
  }
  form.onsubmit=e=>{e.preventDefault();ask(input.value.trim());};
  input.onkeydown=e=>{if(e.key==="Enter"&&!e.shiftKey&&!e.isComposing){e.preventDefault();form.requestSubmit();}};
  welcome();
  show(true);
}
