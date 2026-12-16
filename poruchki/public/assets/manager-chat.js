// Each scope keeps its own thread for the lifetime of this tab.
export function managerChat({user,api,scope,openCall}) {
  if(user.role!=="admin") return;
  const calls=!!openCall;
  const title=calls?"AI ръководител":"Рекламен мениджър";
  const launch=document.createElement("button");
  launch.type="button";
  launch.className="btn sm";
  launch.style.cssText="background:#125b50;color:white;border:0;border-radius:20px;padding:9px 16px;font-weight:650";
  launch.textContent=calls?"Чат с ръководителя":"Чат с рекламния мениджър";
  document.querySelector(".pagehead h1").parentElement.append(launch);
  const dlg=document.createElement("dialog");
  dlg.id="odManager";
  dlg.setAttribute("aria-label",title);
  dlg.innerHTML=`<style>
  #odManager{width:min(510px,96vw);height:min(740px,94dvh);max-width:96vw;max-height:94dvh;margin:auto 2vw auto auto;padding:0;border:0;border-radius:20px;background:#f3f6f7;color:#182d38;box-shadow:0 12px 64px #08161f44;font:15px/1.48 system-ui}
  #odManager::backdrop{background:#10233455}
  #odManager[open]{display:flex;flex-direction:column}
  #odManager section,#odManager form{padding:16px;background:white}
  #odManager section{background:#123d3a;color:white}
  #odManager strong{font-size:18px}
  #odManager small{display:block;font-size:12px;opacity:.85}
  #odManager button{font:inherit;font-size:13px;font-weight:600;cursor:pointer;border:1px solid #b9d4cf;background:white;color:#10554a;padding:8px 12px;border-radius:16px}
  #odManager button:disabled{opacity:.55;cursor:default}
  #odManager section button{float:right;margin-left:6px;background:transparent;color:white;border-color:#ffffff60}
  #odManager .log{overflow:auto;flex:1;padding:16px;overscroll-behavior:contain}
  #odManager .log div{width:fit-content;max-width:95%;white-space:pre-wrap;overflow-wrap:anywhere;margin:8px 0;background:white;border-radius:14px 14px 14px 3px;padding:12px 14px}
  #odManager .log .mine,#odManager form button{background:#126356;color:white;margin-left:auto;border-radius:14px 14px 3px 14px}
  #odManager .log button{margin:3px;text-align:left}
  #odManager textarea{width:100%;box-sizing:border-box;resize:none;font:16px/1.4 system-ui;background:white;color:#182d38;border:1px solid #afc8c4;border-radius:12px;padding:10px}
  #odManager form div{display:flex;gap:8px;align-items:center;margin-top:6px}
  #odManager output{color:#993622;font-size:13px}
  #odManager form button.voice{display:inline-flex;align-items:center;gap:6px;border-radius:20px;flex-shrink:0;background:#e6f4f0;color:#10554a;margin:0}
  #odManager form button.voice[aria-pressed=true]{background:#ae2634;color:white;border-color:#ae2634}
  #odManager form div:has(.voice){margin:4px 0 10px}
  </style>
  <section><button type="button" aria-label="Затвори">✕</button><button type="button">Нов чат</button><strong>${title}</strong><small></small></section>
  <div class="log" role="log" aria-live="polite"></div>
  <form><small class="webHint" hidden>Търсене в интернет само за този въпрос. Не въвеждай имена и данни за клиенти.</small><output></output><textarea rows="2" maxlength="1600" placeholder="Напиши въпрос…" aria-label="Съобщение" required></textarea>
  <div><small>${calls?"Обаждания само след одобрение":"Само за обсъждане · Без автоматични действия"}<br>${calls?"Пазят се последните 30 въпроса и отговори.":"Чатът се пази до презареждане."}</small><button>Изпрати</button></div></form>`;
  document.body.append(dlg);
  const get=s=>dlg.querySelector(s);
  const [close,reset,send]=dlg.querySelectorAll("button");
  const log=get(".log"),input=get("textarea"),error=get("output");
  const voice=calls?attachDictation({dlg,input,send,reset,error}):null;
  const threads=new Map();
  let active,selected=null,toolbar,panel,version=0;
  const action=(parent,text,fn)=>{
    const btn=document.createElement("button");
    btn.type="button";btn.textContent=text;btn.onclick=fn;
    parent.append(btn);
    return btn;
  };
  const request=body=>api("/api/manager-chat",{method:"POST",body:{area:"calls",...body}});
  function hidePanel(){
    voice?.cancel();
    version++;
    panel.hidden=true;panel.replaceChildren();
    log.hidden=get("form").hidden=false;
    get("form").style.display="";
  }
  function showPanel(){
    hidePanel();
    log.hidden=true;get("form").style.display="none";panel.hidden=false;
    action(panel,"← Чат",hidePanel);
    return version;
  }
  function line(text){
    const p=document.createElement("p");p.textContent=text;panel.append(p);return p;
  }
  function choose(row){
    selected=row;
    hidePanel();
    launch.onclick();
  }
  function lookup(term=""){
    const current=showPanel();
    line("Търси в обажданията и поръчките за избрания магазин, без ограничение по дата.");
    const field=document.createElement("input");
    field.placeholder="Име, телефон или #разговор";
    field.setAttribute("aria-label","Търси контакт");
    field.style.cssText="width:100%;box-sizing:border-box;font:16px system-ui;padding:12px;border:1px solid #afc8c4;border-radius:12px;margin-bottom:8px";
    field.value=term;panel.append(field);
    let seq=0;
    const run=async()=>{
      const id=++seq;
      list.textContent="Търся…";
      try{
        const {contacts}=await request({action:"search",term:field.value,shop:scope().params.shop});
        if(current!==version||id!==seq)return;
        list.textContent=contacts.length?"Избери номер за преглед на историята във всички магазини.":"Няма намерен номер. Провери търсенето и магазина.";
        for(const row of contacts){
          const btn=action(list,[row.label||"Без име",row.phone,row.shop,String(row.at).slice(0,10)].filter(Boolean).join(" · "),()=>choose(row));
          btn.style.cssText="width:100%;margin-top:8px;text-align:left;overflow-wrap:anywhere";
        }
      }catch(e){if(id===seq)list.textContent=e.message}
    };
    action(panel,"Търси",run);
    const list=line("");
    field.onkeydown=e=>{if(e.key==="Enter"){e.preventDefault();run()}};
    field.focus();if(term)run();
  }
  const states={held:"Извън опашката",clear:"Проверен номер",unverified:"Непроверен",waiting:"В опашката",calling:"Набиране",done:"Разговор",no_answer:"Без отговор",skipped:"Пропуснат",failed:"Неуспешен",error:"Грешка",excluded:"Изключен",missing:"Няма запис",changed:"Променен",stopped:"Спрян",ready:"Подготвен"};
  const jobTitle=t=>t.from+" – "+t.to+" · "+t.rows.length+" от "+t.count;
  async function jobs(id){
    const current=showPanel();
    const status=line("Зареждам задачите…");
    try{
      const data=await request({action:"jobs"});
      if(current!==version)return;
      const task=data.jobs.find(t=>t.id===id);
      if(task)return viewJob(task);
      status.textContent="Обратна връзка за гела · България";
      line("Можеш да ми кажеш „Подбери 10 клиенти с доставен гел от август“ или да зададеш периода тук.");
      const form=document.createElement("div");
      form.style.cssText="display:flex;flex-wrap:wrap;gap:8px;margin-bottom:12px";
      const field=(title,type,value)=>{
        const label=document.createElement("label"),el=document.createElement("input");
        label.textContent=title;el.type=type;el.value=value;
        el.style.cssText="display:block;width:135px;padding:8px;border:1px solid #abc;border-radius:8px;background:white;color:#123d3a";
        label.append(el);form.append(label);return el;
      };
      const p=scope().params,from=field("От","date",p.from),to=field("До","date",p.to),count=field("Брой до 20","number","10");
      count.min=1;count.max=20;
      panel.append(form);
      const prepare=action(panel,"Подбери клиенти",async()=>{
        prepare.disabled=true;status.textContent="Проверявам поръчки и предишни обаждания…";
        try{
          const r=await request({action:"prepare",from:from.value,to:to.value,shop:p.shop,count:Number(count.value)});
          if(current===version)viewJob(r.task);
        }catch(e){status.textContent=e.message;prepare.disabled=false}
      });
      line("Последни задачи");
      for(const t of data.jobs)action(panel,jobTitle(t)+(t.sent?" · Към агента":" · Подбор"),()=>viewJob(t)).style.display="block";
    }catch(e){status.textContent=e.message}
  }
  function viewJob(t){
    const current=showPanel();
    action(panel,"Всички задачи",()=>jobs());
    line("Обратна връзка · "+jobTitle(t)).style.fontWeight="700";
    line("Поръчки "+t.examined+" · Доставени "+t.delivered+" · След филтрите "+t.eligible);
    const offer=document.createElement("select");
    offer.setAttribute("aria-label","Оферта за доволни клиенти");
    offer.add(new Option("Две оферти · 15,90 € и 19,90 €","standard"));
    offer.add(new Option("Само 3 гела за 15,90 €","gel3"));
    offer.value=t.offer||"standard";
    offer.disabled=!!t.sent;
    offer.style.cssText="max-width:100%;padding:8px;font-size:15px";
    panel.append(offer);
    const description=line("");
    offer.onchange=()=>{description.textContent="Само при доволен клиент и съгласие да чуе цената. "+(offer.value==="gel3"?"Само 3 гела за 15,90 €, без допълнения.":"3 гела за 15,90 € или 3 гела и 12 лепенки за 19,90 €. ")+" Доставка до офис 4,90 €, до адрес 5,90 €. При общ старт до два опита, 10–19 ч."};
    offer.onchange();
    const status=line(!t.rows.length?"Няма подходящи клиенти.":!t.sent?(t.verified?"Подготвен списък. Няма започнати обаждания.":"Липсва проверка от телефонния агент. Направи нов подбор."):"Последно известни резултати. "+(t.enabled?"Опашката е включена.":"Опашката не е активна."));
    if(t.pilot)line("Само първият номер · без автоматично повторно набиране. Останалите са извън опашката.");
    if(t.manualReady)line("Единичен режим · обща пауза "+(t.paused?"да":"не")+" · пауза на опашката "+(t.feedbackPaused?"да":"не")+" · работно време "+(t.hours?"да":"не"));
    if(t.pilotReady&&!t.sent)line("Агентът поддържа единично обаждане.");
    if(t.singleReady&&!t.sent)line("Агентът поддържа и офертата само за 3 гела.");
    const controls=document.createElement("div");panel.append(controls);
    const run=async (op,pilot=false)=>{
      if(op==="launch"&&!pilot&&!confirm("Потвърждавам, че имаме съгласие за контакт. "+description.textContent+" Да започнат реални обаждания до "+t.rows.length+" клиенти?"))return;
      offer.disabled=true;
      controls.querySelectorAll("button").forEach(b=>b.disabled=true);
      status.textContent="Проверявам при агента…";
      try{
        const r=await request({action:op,batch:t.id,pilot,offer:pilot?"gel3":offer.value,approved:op==="launch"});
        if(current===version){if(!r.task.sent)r.task.offer=offer.value;viewJob(r.task)}
      }catch(e){offer.disabled=!!t.sent;status.textContent=e.message;controls.querySelectorAll("button").forEach(b=>b.disabled=false)}
    };
    if(t.rows.length){
      if(!t.sent&&t.verified){
        action(controls,"Само първия · 3 гела за 15,90 €",()=>{
          controls.replaceChildren();
          const msg=document.createElement("p");
          msg.textContent="Едно реално обаждане извън автоматичната опашка, без промяна на паузите, до №"+t.rows[0].label+" без повторен опит. Само при доволен клиент и съгласие да чуе офертата. Проверка на точния адрес или офис и крайната сума. Останалите номера няма да бъдат набирани.";
          controls.append(msg);
          offer.value="gel3";offer.onchange();offer.disabled=true;
          action(controls,"Потвърждавам съгласието за контакт и стартирам само първия",()=>run("launch",true));
          action(controls,"Отказ",()=>viewJob(t));
        });
      }
      if(!t.sent&&t.verified)action(controls,"Одобри и започни обажданията",()=>run("launch"));
      action(controls,"Обнови статуса",()=>run("status"));
      if(t.sent)action(controls,"Спри чакащите",()=>run("stop"));
    }
    for(const row of t.rows){
      const label=line("№"+row.label+" · "+row.store+" · •••"+row.last+" · "+(states[row.status]||"За проверка"));
      label.style.cssText="border-top:1px solid #bdd;padding-top:10px;margin-bottom:4px";
      action(panel,"История · "+row.delivered+" получени",()=>choose({ref:row.ref,label:"Поръчка №"+row.label,phone:"•••"+row.last}));
    }
    panel.scrollTop=0;
  }
  async function lessons(){
    const current=showPanel();
    line("Уроци от разговорите · всички магазини");
    const state=line("Зареждам оценките…");
    try{
      const data=await request({action:"lessons"});
      if(current!==version)return;
      if(data.limited){state.textContent="Твърде много разговори за надеждно сравнение.";return}
      state.textContent="Преглед на "+new Date(data.at).toLocaleString("bg-BG")+" · "+data.total+" оценени разговора за 28 дни. Всяка вечер в 20:15 ч. сверявам новите оценки.";
      line("Сравнявам 14 дни преди предложението с до 14 дни след него. Нужни са по 30 оценки за същия агент и задача. Промяната не доказва, че упражнението е приложено.");
      if(!data.entries.length)line("Още няма критичен или повтарящ се пропуск за проследяване.");
      const kinds={confirm:"Потвърждение",feedback:"Обратна връзка",pickup:"Невзета пратка",inbound:"Входящ разговор"};
      for(const x of data.entries){
        const header=line(x.problem+" · "+x.agent+" · "+(kinds[x.task]||x.task));
        header.style.cssText="font-weight:700;border-top:1px solid #bbcfc9;padding-top:12px";
        line(new Date(x.start).toLocaleDateString("bg-BG")+" · "+x.correction);
        line("Преди "+x.occurrences+" от "+x.reviewed+" · След "+x.errors+" от "+x.after+" · "+x.status+(x.delta==null?"":" ("+x.delta+" пр. п.)"));
        if(x.example)action(panel,"Разговор #"+x.example,()=>{dlg.close();openCall(x.example)});
      }
    }catch(e){state.textContent=e.message}
  }
  async function notes(personal){
    const current=showPanel(),contact=personal?selected.ref:"";
    line(personal?"Бележка за този телефон · всички магазини":"Общи правила за кол центъра · всички магазини");
    line("Добави решение или извод от ChatGPT или Claude. Пази се за следващите разговори. Не въвеждай пароли и лични данни.");
    const status=line("Зареждам…");
    try{
      const data=await request({action:"read",contact});
      if(current!==version)return;
      const field=document.createElement("textarea");
      field.rows=8;field.maxLength=4000;field.value=data.text;
      field.setAttribute("aria-label","Бележка");
      panel.append(field);
      status.textContent=data.updated?"Последна промяна · "+new Date(data.updated).toLocaleString("bg-BG"):"Няма записана бележка.";
      const save=action(panel,"Запази в паметта",async()=>{
        save.disabled=field.disabled=true;
        try{
          const saved=await request({action:"save",contact,text:field.value,revision:data.revision});
          data.revision=saved.revision;status.textContent="Запазено. Ще се използва от следващия въпрос.";
        }catch(e){status.textContent=e.message}
        finally{save.disabled=field.disabled=false}
      });
    }catch(e){status.textContent=e.message}
  }
  if(calls){
    toolbar=document.createElement("div");
    toolbar.style.cssText="padding:8px;display:flex;flex-wrap:wrap;gap:4px";
    panel=document.createElement("div");
    panel.style.cssText="overflow:auto;padding:16px;flex:1";
    panel.hidden=true;
    log.before(toolbar,panel);
  }
  const bubble=(s,mine=false)=>{
    const el=document.createElement("div");
    el.textContent=s;
    if(mine) el.className="mine";
    log.append(el);
  };
  function choice(label,fn){
    const btn=document.createElement("button");
    btn.type="button";
    btn.textContent=label;
    btn.onclick=fn;
    log.append(btn);
  }
  function webMode(t,on){
    t.web=on;
    const btn=toolbar.querySelector("[data-web]");
    btn.setAttribute("aria-pressed",String(on));
    btn.textContent=on?"✓ Интернет":"Интернет";
    btn.style.background=on?"#126356":"white";
    btn.style.color=on?"white":"#10554a";
    get(".webHint").hidden=!on;
  }
  function draw(){
    const t=active;
    get("section small").textContent=t.label;
    if(calls){
      toolbar.replaceChildren();
      action(toolbar,"Задачи",()=>jobs());
      action(toolbar,"Контакти",()=>lookup());
      action(toolbar,"Памет",()=>notes(false));
      action(toolbar,"Уроци",lessons);
      const web=action(toolbar,"Интернет",()=>{webMode(t,!t.web);input.focus()});
      web.dataset.web="1";web.disabled=!!t.pending||!!t.loading;
      webMode(t,!!t.web);
      if(selected){
        action(toolbar,"Бележка за клиента",()=>notes(true));
        action(toolbar,"Всички",()=>choose(null));
      }
    }
    log.replaceChildren();
    error.textContent=t.error||"";
    if(t.loading)bubble('Зареждам историята…');
    if(!t.loading&&!t.items.length && !t.pending){
      bubble(selected?"Ще проверя до 20 разговора и 12 поръчки за този номер от всички магазини, включително извън избрания период.":calls?"Мога да подбера клиенти за обратна връзка, да прегледам стари разговори и да проверя кои поръчки чакат потвърждение.":"Мога да сравня кампаниите и да предложа бюджет и следващ тест.");
      const prompts=selected?["Какво сме обсъждали и какво сме обещали?","Има ли отказ от контакт или уговорено обаждане?","Какво се случи с последните поръчки?"]:calls?["Подбери 10 клиенти за обратна връзка за гела от предишния месец","На кого да се обадим първо и защо?","Кои случаи изискват човек?","Какво научи от оценките за последните 28 дни?"]:
        ["Къде губим пари?","Как да разпределим бюджета?","Какво да тестваме през следващите 72 часа?"];
      for(const q of prompts) choice(q,()=>{voice?.cancel();input.value=q;input.focus()});
    }
    for(const item of t.items){
      if(calls&&item.at){
        const date=document.createElement("small");
        date.textContent=new Date(item.at).toLocaleString("bg-BG",{dateStyle:"short",timeStyle:"short"})+(selected?"":" · "+item.from+" – "+item.to);
        log.append(date);
      }
      bubble(item.q,true);
      bubble(item.answer);
      if(calls&&item.task)choice("Виж задачата · "+jobTitle(item.task),()=>jobs(item.task.id));
      for(const src of item.sources||[]){
        if(!/^https:\/\//i.test(src.url))continue;
        const link=document.createElement("a");
        link.href=src.url;link.target="_blank";link.rel="noopener noreferrer";
        link.textContent="↗ "+src.title;
        link.style.cssText="display:block;color:#10554a;overflow-wrap:anywhere;margin:6px";
        log.append(link);
      }
      for(const id of item.cases||[]) if(calls){
        choice("Прегледай разговор #"+id,()=>{dlg.close();openCall(Number(id))});
        if(!selected)choice("Контакт #"+id,()=>lookup("#"+id));
      }
    }
    if(t.pending){bubble(t.pending,true);bubble(t.web?"Търся в интернет…":"Преглеждам отчета…")}
    input.disabled=reset.disabled=send.disabled=!!t.pending || !!t.loading || !t.valid;
    voice?.sync();
    log.scrollTop=log.scrollHeight;
  }
  async function restore(t,action="thread"){
    if(t.pending||t.loading)return;
    t.loading=true;
    draw();
    try{
      const data=await request({...t.params,action,version:t.version});
      t.items=data.items;t.version=data.version;t.valid=true;t.error="";
      if(action==="clear"){t.draft="";if(active===t)input.value=""}
    }catch(e){t.error=e.message;t.valid=false}
    finally{t.loading=false;if(active===t){draw();if(dlg.open)input.focus()}}
  }
  launch.onclick=()=>{
    if(active && !active.pending) active.draft=input.value;
    let {label,params,valid=true}=scope();
    if(calls)hidePanel();
    if(selected){
      params={...params,contact:selected.ref};
      label=(selected.label||"Контакт")+" · "+selected.phone;
    }
    const key=JSON.stringify(params);
    if(!threads.has(key)) threads.set(key,{label,params,valid,items:[],error:valid?"":"Първо избери рекламен профил."});
    active=threads.get(key);
    input.value=active.draft||"";
    if(!dlg.open)dlg.showModal();
    if(calls)restore(active);
    draw();
    input.focus();
  };
  close.onclick=()=>dlg.close();
  reset.onclick=()=>{
    if(calls){
      if(!active.items.length||confirm("Да изтрия историята на този чат? Записаните бележки остават."))restore(active,"clear");
      return;
    }
    active.items=[];active.error=input.value=active.draft="";draw();input.focus()};
  input.onkeydown=e=>{
    if(e.key==="Enter"&&!e.shiftKey&&!e.isComposing){e.preventDefault();get("form").requestSubmit()}
  };
  get("form").onsubmit=async e=>{
    e.preventDefault();
    const t=active,q=input.value.trim();
    if(input.readOnly||!q||t.pending||t.loading||!t.valid)return;
    t.pending=q;
    input.value=t.error=t.draft="";
    draw();
    try{
      if(calls){
        const latest=await request({...t.params,action:"thread"});
        if(latest.version!==t.version){t.items=latest.items;t.version=latest.version}
      }
      const history=t.items.slice(-6).flatMap(x=>[x.q,x.answer]);
      while(history.length && JSON.stringify(history).length>30000) history.splice(0,2);
      const result=await api("/api/manager-chat",{method:"POST",body:{...t.params,web:!!t.web,version:t.version,messages:[...history,q]}});
      if(!result?.answer)throw new Error("Няма отговор. Опитай пак.");
      if(calls){t.version=result.version;t.web=false}
      t.items.push({q,...result,at:new Date().toISOString()});
      if(t.items.length>30)t.items.shift();
      if(!calls)t.label=t.label.split(" · ")[0]+" · "+result.from+" – "+result.to;
    } catch(err){t.error=err.message;t.draft=q}
    finally{
      t.pending="";
      if(active===t){input.value=t.draft;draw();if(dlg.open)input.focus()}
    }
  };
}

// Dictate into the draft. Only the normal form submission sends text to OrderDesk.
function attachDictation({dlg,input,send,reset,error}) {
  const Speech=window.SpeechRecognition||window.webkitSpeechRecognition;
  const row=document.createElement("div");
  const button=document.createElement("button");
  const status=document.createElement("small");
  button.type="button";
  button.className="voice";
  button.innerHTML='<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><rect x="9" y="2" width="6" height="13" rx="3"/><path d="M5 10v2a7 7 0 0 0 14 0v-2M12 19v3M9 22h6"/></svg><span>Микрофон</span>';
  const label=button.querySelector("span");
  status.setAttribute("role","status");
  const hint="Диктувай на български. Провери текста преди изпращане.";
  status.textContent=Speech?hint:"За диктовка използвай Chrome или микрофона на клавиатурата.";
  row.append(button,status);
  input.after(row);
  let current=null,timer;
  const sync=()=>{button.disabled=!Speech||input.disabled};
  function finish(rec,message,abort=false){
    if(rec!==current)return;
    current=null;
    clearTimeout(timer);
    if(abort)try{rec.abort()}catch{}
    input.readOnly=false;
    send.disabled=reset.disabled=input.disabled;
    label.textContent="Микрофон";
    button.setAttribute("aria-pressed","false");
    status.textContent=message;
    sync();
  }
  function cancel(){
    if(current)finish(current,hint,true);
  }
  dlg.addEventListener("close",cancel);
  dlg.addEventListener("cancel",cancel);
  window.addEventListener("pagehide",cancel);
  document.addEventListener("visibilitychange",()=>{if(document.hidden)cancel()});
  button.onclick=()=>{
    if(current){
      const rec=current;
      status.textContent="Завършвам диктовката…";
      button.disabled=true;
      clearTimeout(timer);
      timer=setTimeout(()=>finish(rec,"Провери разпознатия текст.",true),3000);
      try{rec.stop()}catch{cancel()}
      return;
    }
    if(!Speech||input.disabled||!dlg.open)return;
    const before=input.value;
    if(before.length>=input.maxLength){status.textContent="Няма място за още текст.";return}
    error.textContent="";
    let rec;
    try{rec=new Speech()}catch{status.textContent="Диктовката не е достъпна в този браузър.";return}
    current=rec;
    rec.lang="bg-BG";
    rec.continuous=true;
    rec.interimResults=true;
    input.readOnly=true;
    reset.disabled=send.disabled=true;
    label.textContent="Спри";
    button.setAttribute("aria-pressed","true");
    status.textContent="Разреши достъпа до микрофона, ако браузърът попита.";
    rec.onstart=()=>{if(current===rec)status.textContent="Слушам… Натисни „Спри“, когато приключиш."};
    rec.onresult=e=>{
      if(current!==rec||!dlg.open)return;
      const phrase=Array.from(e.results,r=>r[0].transcript.trim()).filter(Boolean).join(" ");
      if(!phrase)return;
      const draft=before+(before&&!/\s$/.test(before)?" ":"")+phrase;
      input.value=draft.slice(0,input.maxLength);
      input.scrollTop=input.scrollHeight;
      if(draft.length>=input.maxLength)finish(rec,"Достигна лимита за съобщение. Провери края на текста.",true);
    };
    rec.onend=()=>finish(rec,input.value===before?"Не чух реч. Опитай пак.":"Провери текста и натисни „Изпрати“.");
    rec.onerror=e=>finish(rec,({
      "not-allowed":"Разреши микрофона за този сайт от настройките до адреса.",
      "service-not-allowed":"Браузърът не разрешава гласово разпознаване.",
      "no-speech":"Не чух реч. Опитай пак.",
      "audio-capture":"Провери дали има включен микрофон.",
      "network":"Няма връзка с услугата за диктовка. Опитай пак.",
      "language-not-supported":"Браузърът не поддържа диктовка на български."
    })[e.error]||"Диктовката прекъсна. Провери текста.");
    timer=setTimeout(()=>finish(rec,"Диктовката спря след 90 секунди. Можеш да продължиш.",true),90000);
    try{rec.start()}catch{finish(rec,"Не успях да включа микрофона.",true)}
  };
  sync();
  return {sync,cancel};
}
