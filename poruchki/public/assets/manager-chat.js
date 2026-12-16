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
  </style>
  <section><button type="button" aria-label="Затвори">✕</button><button type="button">Нов чат</button><strong>${title}</strong><small></small></section>
  <div class="log" role="log" aria-live="polite"></div>
  <form><output></output><textarea rows="2" maxlength="1600" placeholder="Напиши въпрос…" aria-label="Съобщение" required></textarea>
  <div><small>Само за обсъждане · Без автоматични действия<br>Историята се пази в този раздел.</small><button>Изпрати</button></div></form>`;
  document.body.append(dlg);
  const get=s=>dlg.querySelector(s);
  const [close,reset,send]=dlg.querySelectorAll("button");
  const log=get(".log"),input=get("textarea"),error=get("output");
  const threads=new Map();
  let active;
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
  function draw(){
    const t=active;
    get("section small").textContent=t.label;
    log.replaceChildren();
    error.textContent=t.error||"";
    if(!t.items.length && !t.pending){
      bubble(calls?"Мога да подредя случаите за проверка и да предложа какво да каже агентът.":"Мога да сравня кампаниите и да предложа бюджет и следващ тест.");
      const prompts=calls?["На кого да се обадим първо и защо?","Кои случаи изискват човек?","Какво да упражним с агентите днес?"]:
        ["Къде губим пари?","Как да разпределим бюджета?","Какво да тестваме през следващите 72 часа?"];
      for(const q of prompts) choice(q,()=>{input.value=q;input.focus()});
    }
    for(const item of t.items){
      bubble(item.q,true);
      bubble(item.answer);
      for(const id of item.cases||[]) if(calls) choice("Прегледай разговор #"+id,()=>{dlg.close();openCall(Number(id))});
    }
    if(t.pending){bubble(t.pending,true);bubble("Преглеждам отчета…")}
    input.disabled=reset.disabled=send.disabled=!!t.pending || !t.valid;
    log.scrollTop=log.scrollHeight;
  }
  launch.onclick=()=>{
    if(active && !active.pending) active.draft=input.value;
    const {label,params,valid=true}=scope();
    const key=JSON.stringify(params);
    if(!threads.has(key)) threads.set(key,{label,params,valid,items:[],error:valid?"":"Първо избери рекламен профил."});
    active=threads.get(key);
    input.value=active.draft||"";
    dlg.showModal();
    draw();
    input.focus();
  };
  close.onclick=()=>dlg.close();
  reset.onclick=()=>{active.items=[];active.error=input.value=active.draft="";draw();input.focus()};
  input.onkeydown=e=>{
    if(e.key==="Enter"&&!e.shiftKey&&!e.isComposing){e.preventDefault();get("form").requestSubmit()}
  };
  get("form").onsubmit=async e=>{
    e.preventDefault();
    const t=active,q=input.value.trim();
    if(!q||t.pending||!t.valid)return;
    t.pending=q;
    input.value=t.error=t.draft="";
    draw();
    try{
      const history=t.items.slice(-6).flatMap(x=>[x.q,x.answer]);
      while(history.length && JSON.stringify(history).length>30000) history.splice(0,2);
      const result=await api("/api/manager-chat",{method:"POST",body:{...t.params,messages:[...history,q]}});
      if(!result?.answer)throw new Error("Няма отговор. Опитай пак.");
      t.items.push({q,...result});
      if(t.items.length>30)t.items.shift();
      if(!calls)t.label=t.label.split(" · ")[0]+" · "+result.from+" – "+result.to;
    } catch(err){t.error=err.message;t.draft=q}
    finally{
      t.pending="";
      if(active===t){input.value=t.draft;draw();if(dlg.open)input.focus()}
    }
  };
}
