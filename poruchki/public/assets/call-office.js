import {api,esc} from "./app.js";
import {mountCallJobs} from "./call-jobs.js";
import {mountLearning} from "./call-learning.js";
import {mountDemo} from "./call-demo.js";

const sections={rabota:"Управление",kampanii:"Обратна връзка",opashka:"Чакащи обаждания",uroci:"Обучение",proba:"Тестови разговори",izvestia:"Известия",nastroyki:"Настройки на линията"};
export const officeTabs=Object.keys(sections);
const request=body=>api("/api/calls/control",{method:"POST",body});
const date=(v,time=false)=>v?new Date(v).toLocaleString("bg-BG",{timeZone:"Europe/Sofia",...(!time?{day:"2-digit",month:"2-digit"}:{}),hour:"2-digit",minute:"2-digit"}):"Без час";
const link=(href,text,extra="")=>`<a class="btn ${extra}" href="${href}">${esc(text)}</a>`;
const num=n=>n==null?"—":String(n);
const labels={confirm:"Потвърждение",pickup:"Невзета пратка",feedback:"Обратна връзка",due:"Днес или по-рано",scheduled:"Уговорено",paused:"На пауза",blocked:"Блокирано",calling:"В разговор или набира",waiting:"Чака",ready:"Подготвено",off:"Изключени",live:"Към клиенти",test:"Към тестов номер"};
const day=d=>d===5?"само на ден 5":`от ден ${esc(d)} до ден ${Number(d)+2}`;
const option=(v,label,selected,disabled=false)=>`<option value="${esc(v)}" ${selected?"selected":""} ${disabled?"disabled":""}>${esc(label)}</option>`;
const button=(id,label,p=false)=>`<button type="button" class="btn ${p?"primary":""}" data-cmd="${id}">${label}</button>`;
const err=e=>`<div role="alert" class="co-error">${esc(e.message||"Неуспешна връзка.")}</div>`;
const row=(title,body,actions)=>`<div class="co-split"><div><strong>${esc(title)}</strong><div class="co-muted">${esc(body)}</div></div><div class="co-actions">${actions}</div></div>`;
function tile(title,count,text,href,action,urgent=false){
  return `<a class="co-tile${urgent?" co-attn":""}" href="${href}"><span>${title}</span><b>${num(count)}</b><small>${esc(text)}</small><strong>${action} <span aria-hidden="true">→</span></strong></a>`;
}
function state(s){
  if(s.paused)return "Пауза за клиенти";
  if(s.scheduledDay)return "Само обратна връзка · "+esc(s.scheduledDay.split("-").reverse().join("."));
  if(!s.ready||!s.linked)return "Провери връзката";
  if(!s.open)return "Извън работно време";
  if([s.orders,s.pickup,s.feedback].some(v=>v.calling))return "Има текущо обаждане";
  return "Работно време";
}
function status(s){
  return `<section class="co-head">
    <div><div class="co-kicker"><span class="co-ind ${s.paused||!s.open||!s.ready||!s.linked?"idle":""}"></span>${state(s)} · ${esc(s.hours.replace("-","–"))} ч.</div>
    <h2>Работа за днес</h2><div class="co-muted">Всички магазини на линията · обновено в ${date(s.asOf,true)} ч.</div></div>
    <div class="co-actions">${button("refresh","Обнови")}${button(s.paused?"resume":"pause",s.paused?"Възобнови за клиенти":"Пауза за клиенти")}</div>
    </section>
    ${s.scheduledDay?dayNote(s):""}
    ${s.orderPaused?'<div class="co-note">Netlify спира потвържденията по телефон. От „Тествай“ можеш да пуснеш учебен разговор само към записания тестов номер.</div>':""}
    ${s.partial?'<div class="co-note">Част от списъка не се зареди. Неизвестните стойности са отбелязани с тире.</div>':""}`;
}
function home(s,inbox,attention){
  const confirm=s.scheduledDay?"На пауза":s.orderPaused?"Спрени от Netlify":s.paused?"На пауза":labels[s.mode];
  const pp=s.pickup,fb=s.feedback;
  const blocked=s.promises.filter(p=>p.status==="blocked").length;
  return status(s)+`<div class="co-tiles">
    ${tile("Нужна намеса",attention,"Неприключени сигнали за 30 дни","#namesa","Прегледай",attention>0)}
    ${tile("Потвърждения",s.orders.waiting,"Чакат на линията · "+confirm,"/poruchki/?tab=active&stage=new&confirmed=waiting","Към поръчките")}
    ${tile("Невзети пратки",pp.waiting,"В опашката · "+(!pp.on?"изключени":s.paused||s.scheduledDay?"на пауза":day(pp.day)),"/nevzeti/","Виж пратките")}
    ${tile("Обратна връзка",s.scheduledDay?s.scheduledCount:fb.waiting,s.scheduledDay?"Избрани за кампанията":fb.paused||s.paused?"На пауза":fb.on?"Чакат обаждане":"Няма активна кампания","#kampanii","Подбери клиенти")}
  </div>
  <div class="co-cols"><section class="co-panel"><h3>Бързи действия</h3>
    ${row("Чакащи обаждания",`Уговорени · ${s.promises.length-blocked}${s.more?"+":""}${blocked?" · Блокирани · "+blocked:""}`,link("#opashka","Опашка"))}
    ${row("Невзети пратки",pp.on?(s.paused||s.scheduledDay?"На пауза · ":"Елена звъни ")+day(pp.day):"Избери от кой ден да звъни Елена",link("#nastroyki","Настрой"))}
    ${row("Пробен разговор",s.testLast4?"Само към •••• "+s.testLast4:"Няма тестов номер",link("#proba","Тествай"))}
    ${row("Гласове и режими","Пауза, автоматични обаждания и избор на глас",link("#nastroyki","Настройки"))}
    </section>
    <section class="co-panel"><div class="co-row"><h3>Известия ${inbox?.unread?`<span class="co-count">${inbox.unread}</span>`:""}</h3>${link("#izvestia","Виж всички")}</div>
    ${inbox?inbox.items.slice(0,3).map(i=>`<div class="co-msg"><small>${date(i.at)}</small><div>${esc(i.text)}</div></div>`).join("")||'<p class="co-muted">Тук ще получаваш резултатите от разговорите и сигналите за проверка.</p>':'<p class="co-error">Известията не са заредени.</p>'}
    ${row("Обучение","Одобри или отхвърли предложенията на агента",link("#uroci","Уроци"))}
    </section></div>
    <div class="co-actions">${link("/poruchki/?nova=1","Създай поръчка")}${link("#obazhdaniya","Записи и разговори")}${link("#supervisor","AI ръководител")}</div>`;
}
function dayNote(s){
  return `<div class="co-note">BeeVenom BG · ${esc(s.scheduledDay.split("-").reverse().join("."))} · 10:00–19:00 · до ${Number(s.scheduledCount)} клиенти. Другите изходящи обаждания са спрени. ${link("#kampanii","Виж списъка и резултатите")}</div>`;
}
function settings(s){
  if(s.scheduledDay)return dayNote(s)+button("pause","Спри кампанията и върни паузата");
  const pp=s.pickup,fb=s.feedback;
  return `<section class="co-panel"><h3>Изходящи обаждания</h3>
    ${row("Пауза за клиенти",s.paused?"Спрени са новите обаждания към клиенти.":"Спира новите обаждания към клиенти. Текущият разговор продължава.",button(s.paused?"resume":"pause",s.paused?"Възобнови за клиенти":"Пауза за клиенти"))}
    ${row("Потвърждения на нови поръчки",s.orderPaused?"Спрени от Netlify. Запазен режим · "+labels[s.mode]:"Ръчните заявки от поръчка са към клиента и при изключен автоматичен режим.",
      `<select aria-label="Режим на потвърждение" data-orders>${["off","test","live"].map(v=>option(v,labels[v],s.mode===v,v!=="off"&&(s.paused||s.orderPaused||!s.ready||(v==="test"&&!s.testLast4)))).join("")}</select>`+button("orders","Запази"))}
    ${row("Глас за потвърждения","При избор на Александра тя поема половината нови потвърждения.",
      `<select aria-label="Глас за поръчки" data-voice>${option("off","Само Елена",s.voice==="off")}${s.voices.map(v=>option(v.id,"Елена + "+v.label,s.voice===v.id)).join("")}</select>`+button("voice","Запази"))}
    ${row("Невзети пратки",pp.on?(s.paused?"На пауза · ":"Включени · ")+day(pp.day)+". Елена прави до два опита.":"Изключени. Денят на пристигане се брои за първи.",
      `<select data-day aria-label="Ден в офис">${[5,6,7].map(d=>option(d,d===5?"Само ден 5":d===6?"Дни 6–8":"Дни 7–9",d===(pp.on?pp.day:5))).join("")}</select>`+
      (s.paused&&pp.on?button("pickupDay","Запази деня"):s.paused||!s.ready?"":button("pickup",pp.on?"Промени":"Включи"))+(pp.on?button("stopPickup","Спри"):""))}
    ${row("Обратна връзка и уговорени разговори",fb.paused?"Спрени. При пускане остават същите списъци.":(s.paused?"Обща пауза. ":"")+"Чакащи · "+num(fb.waiting)+". Подготвените списъци се одобряват отделно.",link("#kampanii","Списъци")+(fb.paused?(s.paused?"":button("startFb","Възобнови")):button("stopFb","Спри")))}
    </section><div class="co-note">${s.orderPaused?"Потвържденията по телефон остават спрени от Netlify. ":""}По време на пауза линията приема входящи разговори. Можеш ръчно да пуснеш учебен разговор с примерни данни само към записания тестов номер. Телефонните услуги се предоставят от Zadarma и ElevenLabs.</div>`;
}
function singleOrder(s) {
  if(s.singleRelease!==true||s.paused!==true||s.orderPaused!==true)return null;
  const n=String(s.singleOrderNo||"1826");
  if(!/^\d{1,7}$/.test(n))return null;
  return s.queues.find(p=>p.kind==="confirm"&&p.order===n&&p.state==="waiting"&&p.manual===true&&p.attempts===0);
}
function queue(s,singlePosted) {
  const selected=singlePosted?null:singleOrder(s);
  const bp=s.bookpeek;
  const bookpeek=bp? `<section class="co-panel"><h3>BookPeek · уведомяване за изпращане на 23.12</h3><p class="co-muted">Само предварително разрешените поръчки (${Number(bp.count)}). Запазени опити: ${Number(bp.attempted)}. Другите обаждания остават на пауза.</p>${bp.approved?(bp.stopped?"Спряно.":button("bookpeekStop","Спри оставащите уведомления")):button("bookpeekPreview","Преглед на уведомленията")}</section>`:"";
  return bookpeek+`<section class="co-panel"><h3>Уговорени разговори</h3>${s.promises.map(p=>row("Поръчка № "+(p.label||"—"),date(p.when),esc(labels[p.status]))).join("")||'<p class="co-muted">Няма уговорени разговори.</p>'}</section>
  <section class="co-panel"><div class="co-row"><h3>Опашка</h3>${button("refresh","Обнови")}</div>
    ${s.queues.map(p=>row(labels[p.kind]+" · № "+(p.order||"—"),date(p.at)+" · опити "+p.attempts+(p.manual?" · ръчно заявено":""),esc(labels[p.state])+(p===selected?button("singlePreview","Преглед на обаждането за №"+selected.order):""))).join("")||'<p class="co-muted">Няма чакащи обаждания.</p>'}
    ${s.more?'<p class="co-muted">Във всеки списък се показват до 50 записа.</p>':""}
    ${s.partial?'<p class="co-error">Не успях да заредя всички записи.</p>':""}</section>`;
}
function notifications(box){
  return `<section class="co-panel">${row("Известия в OrderDesk","Показват се последните 50 известия. Копие в Telegram · "+(box.copy?"включено":"изключено"),button("copy",box.copy?"Спри копието":"Включи копие"))}
   ${box.items.map(i=>row(i.text,date(i.at),i.read?"Прочетено":`<button class="btn sm" data-read="${esc(i.id)}">Маркирай като прочетено</button>`)).join("")||'<p class="co-muted">Няма нови известия.</p>'}</section>`;
}
function ask(text,confirmLabel="Потвърди"){
  return new Promise(resolve=>{
    const dlg=document.createElement("dialog");
    dlg.className="modal co-dialog";
    dlg.innerHTML=`<div class="mh"><h2>Потвърждение</h2></div><div class="mb">${esc(text)}</div><form class="mf" method="dialog"><button class="btn" value="no" autofocus>Отказ</button><button class="btn primary" value="yes">${esc(confirmLabel)}</button></form>`;
    dlg.onclose=()=>{dlg.remove();resolve(dlg.returnValue==="yes")};
    document.body.append(dlg);dlg.showModal();
  });
}

function pickupDemo(panel){
  panel.innerHTML=`<section class="co-panel"><div class="co-row"><h3>Невзета пратка · Елена</h3>
   <select aria-label="Ден на престой">${[5,6,7].map(d=>option(d,"Ден "+d,d===5)).join("")}</select></div>
   <p class="co-muted">Учебна поръчка на EDU BEL в офис на Спиди. Един тест на ден, само към твоя тестов номер. Паузата за клиенти остава без промяна.</p>
   <div data-sample aria-live="polite"></div></section>`;
  const select=panel.querySelector("select"),info=panel.querySelector("[data-sample]");
  const send=body=>api("/api/pickup-watch",{method:"POST",body});
  let id=0;
  async function preview(){
    const seq=++id,day=Number(select.value);
    info.textContent="Проверявам сценария…";
    try{
      const data=await send({action:"demoPreview",day,confirm:false});
      if(seq!==id||!panel.isConnected)return;
      info.innerHTML=`<p>„${esc(data.first)}“</p><p class="co-muted">${data.followUp === "cards" ? "Ако клиентът ще вземе картите" : "След потвърждение от получателя"}</p><p>„${esc(data.reminder)}“</p>`;
      if(!data.canDial||!data.permit||!/^\d{4}$/.test(data.phoneLast4)){
        const note=document.createElement("div");note.className="co-note";note.textContent=data.reason||"Линията не е готова.";info.append(note);return;
      }
      const dial=document.createElement("button");dial.className="btn primary";dial.textContent="Позвъни ми на •••• "+data.phoneLast4;info.append(dial);
      dial.onclick=async()=>{
        if(id!==seq||dial.disabled)return;
        select.disabled=dial.disabled=true;
        try{
          const r=await send({action:"demoDial",day,confirm:true,permit:data.permit,expires:data.expires});
          if(!r?.started)throw Error("Няма потвърждение от оператора.");
          info.textContent="Заявен е един тест към •••• "+data.phoneLast4+".";
        }catch(e){info.textContent=e.message+" Няма автоматично повторение."}
      };
    }catch(e){if(id===seq)info.innerHTML=err(e)}
  }
  select.onchange=preview;preview();
}
function command(s,k,panel){
  const c=(control,value,text)=>({control,value,text});
  const v=code=>panel.querySelector("[data-"+code+"]").value;
  switch(k){
    case "pause":return c("pause",true,s.scheduledDay?"Спри оставащите набирания от кампанията. Линията ще остане на пауза и след утрешния ден.":"Спри новите обаждания към клиенти. Текущият разговор ще завърши. Учебните тестове към твоя номер остават достъпни.");
    case "resume":{
      const details=[
        s.orderPaused?"Потвържденията остават спрени от Netlify.":"Потвърждения · "+labels[s.mode]+". Ръчни заявки · "+num(s.orders.manual)+".",
        s.pickup.on?"Невзети пратки "+day(s.pickup.day)+" · "+num(s.pickup.waiting)+" чакат.":"Невзетите пратки са изключени.",
        s.feedback.paused?"Обратната връзка остава на пауза.":"Обратна връзка · "+num(s.feedback.waiting)+" чакат. Уговорени · "+s.promises.filter(p=>p.status!=="blocked").length+".",
        s.partial||s.more?"Списъкът е непълен.":""
      ];
      return c("pause",false,"След възобновяване може да има реални обаждания още при следващата проверка. "+details.join(" "));
    }
    case "orders":return c("orders",v("orders"),({off:"Спри автоматичните обаждания за нови поръчки. Ръчните заявки остават отделни.",test:"При всяка нова поръчка ще има обаждане на •••• "+s.testLast4+" с данните на поръчката.",live:"Включи реални автоматични обаждания към клиентите за новите поръчки."})[v("orders")]);
    case "voice":return c("voice",v("voice"),"Промени гласа за бъдещите потвърждения. Промяната не стартира обаждане.");
    case "pickupDay":return c("pickupDay",Number(v("day")),"Запази графика за невзети пратки "+day(Number(v("day")))+". Общата пауза остава включена. Няма да има обаждане.");
    case "pickup":return c("pickup",Number(v("day")),"Елена ще звъни на реални получатели на невзети пратки "+(v("day")==="5"?"само на петия ден":"в дните от "+v("day")+" до "+(Number(v("day"))+2))+" между 10 и 19 ч. Може да има втори опит при липса на отговор.");
    case "stopPickup":return c("pickup",false,"Спри обажданията за невзети пратки.");
    case "startFb":return c("feedback",true,"Възобнови вече одобрените обаждания за обратна връзка и уговорените разговори. Потвърди, че клиентите са дали съгласие. Новите списъци остават за преглед.");
    case "stopFb":return c("feedback",false,"Спри следващите обаждания за обратна връзка, включително уговорените.");
  }
}

export function officeController(el,{go,attention,refreshAttention}){
  let generation=0,timer,sending=false,singlePosted=false;
  const hide=()=>{clearTimeout(timer);generation++;el.hidden=true;el.replaceChildren()};
  async function show(tab,message="",background=false){
    clearTimeout(timer);
    const rev=++generation;
    el.hidden=false;
    const valid=()=>rev===generation&&el.isConnected;
    const refresh=()=>{if(valid()&&["rabota","opashka","izvestia"].includes(tab))return show(tab,"",true)};
    const loadAgain=()=>{if(valid()&&!sending&&!document.hidden&&!document.querySelector("dialog[open]")&&!el.contains(document.activeElement))return refresh(); if(valid())timer=setTimeout(loadAgain,12000)};
    if(!background){
      el.innerHTML=`${tab!=="rabota"?`<div class="co-crumb"><button class="btn sm" data-back>← Управление</button><h2>${sections[tab]}</h2></div>`:""}<div class="co-flash" role="status"></div><div class="co-body stack" aria-live="off"><div class="co-muted">Зареждам…</div></div>`;
      const back=el.querySelector("[data-back]");if(back)back.onclick=()=>go("rabota");
    }
    const root=el.querySelector(".co-body"),flash=el.querySelector(".co-flash");
    if(!root)return;
    flash.textContent=message;
    try{
      if(tab==="kampanii"){
        root.innerHTML=`<div class="co-actions">${link("#nastroyki","Настройки и пауза")}${link("#opashka","Уговорени обаждания")}</div><div data-jobs></div>`;
        return await mountCallJobs(root.querySelector("[data-jobs]"),{api,esc,refresh});
      }
      if(tab==="uroci"){
        root.innerHTML=`<div class="co-actions">${link("#supervisor","AI ръководител и симулатор")}</div><div data-learn></div>`;
        return await mountLearning(root.querySelector("[data-learn]"),{request,esc,refresh});
      }
      if(tab==="proba"){
        root.innerHTML='<div data-pickup></div><div data-demo></div>';
        pickupDemo(root.querySelector("[data-pickup]"));mountDemo(root.querySelector("[data-demo]"),{request,esc,refresh});return;
      }
      const [s,box]=await Promise.all([
        tab==="izvestia"?null:request({action:"status"}),
        tab==="izvestia"?request({action:"inbox"}):tab==="rabota"?request({action:"inbox"}).catch(()=>null):null,
        background&&tab==="rabota"?refreshAttention():null
      ]);
      if(!valid())return;
      root.innerHTML=tab==="izvestia"?notifications(box):tab==="opashka"?queue(s,singlePosted):tab==="nastroyki"?settings(s):home(s,box,attention());
      root.onclick=async event=>{
        const target=event.target.closest("[data-cmd],[data-read]");
        if(!target||!valid()||sending)return;
        const k=target.dataset.cmd;
        if(k==="refresh")return show(tab);
        if(k==="bookpeekPreview"||k==="bookpeekStop"){
          if(tab!=="opashka"||!s.bookpeek||target.disabled)return;
          target.disabled=true;sending=true;
          try{
            const revision=s.revision;
            if(k==="bookpeekStop"){
              if(!await ask("Спиране на оставащите телефонни уведомления на BookPeek. Текущият разговор може да продължи.","Спри уведомленията")||!valid())return;
              const result=await request({action:"bookpeekStop",revision,confirmed:true});
              if(result?.changed!==true)throw Error("Няма потвърдено спиране. Обнови таблото.");
              if(valid())await show(tab,"Оставащите уведомления са спрени.");
            }else{
              const preview=await request({action:"bookpeekPreview",revision});
              if(!valid())return;
              if(!preview?.eligible||typeof preview.summary!=="string"||!/^[a-f0-9]{64}$/.test(preview.permit||""))throw Error("Невалиден преглед. Не е започнато.");
              if(!await ask(preview.summary,"Потвърждавам наличност и изпращане днес; разрешавам един опит")||!valid())return;
              flash.textContent="Записвам разрешението. Не повтаряй заявката.";
              const result=await request({action:"bookpeekConfirm",revision,permit:preview.permit,confirmed:true,dispatchConfirmed:true});
              if(result?.approved!==true)throw Error("Няма потвърдено разрешение. Обнови таблото, без да повтаряш заявката.");
              if(valid())await show(tab,"Разрешени са "+result.eligible+" уведомления на BookPeek. Един опит на поръчка; другите магазини остават спрени.");
            }
          }catch(e){if(valid()){flash.innerHTML=err(e);flash.scrollIntoView({block:"nearest"})}}
          finally{sending=false;if(valid())target.disabled=false}
          return;
        }
        if(k==="singlePreview"){
          if(tab!=="opashka"||singlePosted||target.disabled||!singleOrder(s))return;
          target.disabled=true;sending=true;
          const revision=s.revision, order=singleOrder(s).order;
          try{
            const preview=await request({action:"singlePreview",revision});
            if(!valid())return;
            if(typeof preview?.summary!=="string"||!preview.summary.trim()||
               typeof preview.permit!=="string"||!/^[a-f0-9]{64}$/.test(preview.permit))
              throw Error("Невалиден преглед. Обаждането не е заявено.");
            if(!await ask(preview.summary,"Позвъни само веднъж за №"+order)||!valid())return;
            singlePosted=true;
            flash.textContent="Заявявам едно обаждане към клиента за №"+order+"…";
            const result=await request({action:"singleConfirm",revision,permit:preview.permit,confirmed:true});
            if(result?.started!==true)throw Error("Няма потвърждение от оператора.");
            if(valid())await show(tab,"Започна набиране за №"+order+". Другите обаждания остават на пауза.");
          }catch(e){
            if(valid()){
              flash.innerHTML=err(e)+(singlePosted?" Провери статуса на №"+order+". Няма автоматично повторение.":"");
              flash.scrollIntoView({block:"nearest"});
            }
          }finally{
            sending=false;
            if(valid()&&!singlePosted)target.disabled=false;
          }
          return;
        }
        let b;
        if(target.dataset.read)b={action:"inboxRead",id:target.dataset.read};
        else if(k==="copy"){
          if(!await ask(box.copy?"Известията остават само в OrderDesk.":"Изпращай копие на кратките известия в свързания Telegram чат."))return;
          b={action:"inboxCopy",enabled:!box.copy};
        }else{
          const pick=command(s,k,root);
          if(!pick||!await ask(pick.text))return;
          b={action:"change",control:pick.control,value:pick.value,revision:s.revision,confirmed:true};
        }
        if(!valid()||sending)return;
        target.disabled=true;sending=true;
        try{
          const result=await request(b);
          if(!result?.changed)throw Error("Няма потвърждение. Обнови таблото.");
          if(valid())await show(tab,b.action==="inboxRead"?"":"Промяната е запазена.");
        }catch(e){
          if(valid()){flash.innerHTML=err(e)+button("refresh","Обнови");flash.querySelector("button").onclick=()=>show(tab);flash.scrollIntoView({block:"nearest"})}
        }finally{sending=false}
      };
      if(tab==="rabota"||tab==="opashka") timer=setTimeout(loadAgain,60000);
    }catch(e){
      if(!valid())return;
      root.innerHTML=`<div class="co-panel">${err(e)}<div class="co-actions">${button("refresh","Обнови")}${link("#obazhdaniya","Разговори")}${link("#izvestia","Известия")}${link("/nevzeti/","Невзети пратки")}</div></div>`;
      root.onclick=null;root.querySelector("[data-cmd]").onclick=()=>show(tab);
    }
  }
  return {show,hide};
}
