import {api,esc,when} from "./app.js";

const status={
  sending:"Проверка на изпращането",waiting:"Чака отговор",approval:"Чака одобрение",review:"За преглед в Gmail",
  declined:"Клиентът отказа",closed:"Приключена",dispatch:"Провери в склада",uncertain:"Провери в склада",sent:"Приета от BigArena"
};
export function initRecovery(owner,reload){
  if(!owner)return;
  const panel=document.getElementById("recovery"),toggle=document.getElementById("rcToggle");
  toggle.hidden=false;
  const post=(path,b={})=>api("/api/recovery/"+path,{method:"POST",body:b});
  let waiting=false;
  const el=id=>panel.querySelector("#"+id);
  function showError(text){
    const err=el("rcError");
    if(err){err.textContent=text;err.scrollIntoView({block:"nearest"})}
    else panel.textContent=text;
  }
  async function load(message=""){
    panel.hidden=false;
    const d=await api("/api/recovery");
    const connected=!!d.mail,live=!!d.settings.shops.length;
    const selected=live?d.settings.shops:d.plan?.shops;
    const count=k=>d.rows.filter(x=>x.state===k).length;
    const card=x=>{
      const approval=x.state==="approval";
      const sent=x.state==="sent";
      const canClose=["waiting","review","approval"].includes(x.state);
      const review=x.thread&&/^[a-z0-9_-]+$/i.test(x.thread)?`<a class="btn sm" href="https://mail.google.com/mail/?authuser=${encodeURIComponent(d.mail)}#all/${encodeURIComponent(x.thread)}" target="_blank" rel="noopener noreferrer">Разговор в Gmail</a>`:"";
      return `<details class="rc-record" data-ref="${esc(x.reference)}"><summary>
        <span>${esc(x.label)} · ${esc(x.reference)} · ${esc(when(x.created_at))}</span>
        <b class="${sent?"ok":approval?"rc-blue":""}">${esc(status[x.state]||x.state)}</b></summary>
        <div class="stack">
        ${x.reason?`<p>${esc(x.reason)}</p>`:""}
        ${approval?`<p>${esc(x.name)} · ${esc(x.phone)}<br>${esc(x.address)}, ${esc(x.city)} · ${esc(x.cc)}</p>
          <div class="rc-fields"><label>Пощенски код<input data-zip value="${esc(x.postal||"")}" ${x.postal?"readonly":""} inputmode="numeric" maxlength="12"></label>
          ${x.items.map(i=>`<label>${esc(i.qty)} × ${esc(i.name)} · код в BigArena<input data-sku value="${esc(i.sku)}" placeholder="SKU" maxlength="100"></label>`).join("")}</div>
          <p>Наложен платеж с доставка · <b>${esc(x.total)} ${esc(x.currency)}</b></p>
          ${!x.ba?'<div class="note">За този магазин липсва връзка с BigArena. <a href="/kurieri/">Куриери</a></div>':""}
          <label class="rc-check"><input type="checkbox" data-verified> Проверих отговора в Gmail, сумата, адреса за доставка до врата и складовите кодове, включително подаръците и комплектите.</label>`:""}
        <div class="row wrap">${review}
          <a class="btn sm" href="/poruchka/?id=${encodeURIComponent(x.oid)}">В OrderDesk</a>
          ${sent?`<b>BigArena № ${esc(x.warehouse_id)}</b>`:""}
          ${canClose?'<button class="btn sm" type="button" data-rc="dismiss">Затвори без изпращане</button>':""}
          ${approval&&x.ba&&connected?'<button type="button" class="btn primary" data-rc="approve">Одобри и изпрати в BigArena</button>':""}
        </div></div></details>`;
    };
    const linked=d.shops.filter(s=>s.ba&&s.email&&s.supported);
    const monthPanel=connected&&live&&linked.length?`<details class="rc-config" id="rcMonth">
      <summary>Еднократна проверка от началото на месеца</summary>
      <div class="stack">
       <div class="small">Само незавършени поръчки от 1-во число по софийско време. Проверката пропуска повторения по имейл и телефон, отписани клиенти и адреси с предишно писмо в Gmail. Изборът тук не променя автоматичните писма.</div>
       <div class="rc-shops">${linked.map(s=>`<label class="rc-check"><input type="checkbox" data-month-shop value="${esc(s.id)}"><span>${esc(s.label)}</span></label>`).join("")}</div>
       <button type="button" class="btn" data-rc="monthPreview">Провери за повторения без изпращане</button>
       <div id="rcMonthResults" aria-live="polite"></div>
       <button type="button" class="btn primary" data-rc="monthSend" hidden>Изпрати проверените писма</button>
      </div></details>`:"";
    panel.innerHTML=`<div class="row spread"><h2>Потвърждение през Gmail</h2><span class="pill ${live?"delivered":""}">${live?"Включено · с одобрение":"Автоматичните писма са изключени"}</span></div>
      <div class="small">${connected?esc(d.mail)+" · ":""}Клиентът отговаря на писмото. Само собственикът изпраща потвърдените поръчки към BigArena. Те се записват в OrderDesk, без да се създават в ConvertBuilder.</div>
      ${message?`<div class="note" role="status">${esc(message)}</div>`:""}
      <div id="rcError" class="err" role="alert"></div>
      <div class="rc-summary">${[["waiting","Чакат клиент"],["approval","За одобрение"],["review","За преглед"],["sent","Приети от склада"]].map(([k,t])=>`<div>${t}<b>${count(k)}</b></div>`).join("")}</div>
      <div class="row wrap"><button type="button" class="btn sm" data-rc="refresh">Обнови</button>
       ${connected?'<button type="button" class="btn sm" data-rc="verify">Провери връзката с Gmail</button><button type="button" class="btn sm" data-rc="check">Провери отговорите</button>':""}
       ${live?'<button type="button" class="btn sm" data-rc="off">Спри новите писма</button>':""}
       ${d.check?`<span class="small muted">${d.check.ok?"Последна проверка":"Провери достъпа до Gmail"} · ${esc(when(d.check.at))}</span>`:""}</div>
      ${monthPanel}
      ${d.rows.length?`<div>${d.rows.map(card).join("")}<small class="muted">Последни 30 дни · до 120 разговора с приоритет за одобренията.</small></div>`:""}
      <details class="rc-config" ${!connected||!live?"open":""}><summary>Поща и магазини</summary><div class="stack">
       <label class="rc-mail">Подател<input type="email" autocomplete="off" id="rcMail" ${connected?"readonly":""} value="${esc(d.mail||d.plan?.mail||"")}" placeholder="Имейл в Gmail"></label>
       <div class="rc-shops">${d.shops.map(s=>`<label class="rc-check"><input type="checkbox" value="${esc(s.id)}" data-rc-shop ${!s.supported||!s.email?"disabled":""} ${s.supported&&s.email&&(selected?selected.includes(s.id):s.suggested)?"checked":""}>
         <span><b>${esc(s.label)}</b><small>${!s.supported?"Провери държавата":!s.email?"Забранени имейли":esc(s.cc)+" · "+(s.ba?"BigArena е свързана":"Липсва връзка с BigArena")}</small></span></label>`).join("")}</div>
       <div class="small muted">Без връзка със склада можеш да получиш отговор, но изпращането към BigArena е блокирано. За офис, автомат и различен адрес прегледай разговора ръчно.</div>
       <button class="btn" type="button" data-rc="plan">Запази избора без включване</button>
       ${!connected?`<details class="rc-config"><summary>Свържи Gmail с OrderDesk</summary><div class="stack">
         <p>В <a href="https://console.cloud.google.com/apis/credentials" target="_blank" rel="noopener noreferrer">Google Cloud</a> активирай Gmail API и създай OAuth клиент за уеб приложение. Добави следния адрес за пренасочване.</p>
         <code>${esc(d.redirect)}</code>
         <div class="rc-fields"><label>Client ID<input id="rcClient" autocomplete="off"></label>
         <label>Client secret<input id="rcSecret" type="password" autocomplete="new-password"></label></div>
         <p class="small">Въведи данните само тук. Google ще поиска достъп за изпращане и четене на пощата. OrderDesk проверява отговорите в започнатите от него разговори. При еднократно изпращане проверява и дали вече има писмо до получателя в „Изпратени“. <a href="/privacy/" target="_blank" rel="noopener">Поверителност</a> Избери същия имейл в Google. Свързването не включва изпращането.</p>
         <button class="btn primary" type="button" data-rc="connect">Продължи към Google</button>
       </div></details>`:`<div class="row wrap"><button type="button" class="btn sm" data-rc="renew">Поднови достъпа през Google</button>
       <button type="button" class="btn sm" data-rc="unlink">Изключи връзката с Gmail</button></div>
       <div class="small muted">Достъпът, издаден в тестов режим, е за 7 дни. Подновяването за същия акаунт запазва настройките на магазините.</div>`}
       <div class="small">За нови колички след включването · най-рано 20 минути след последната промяна, при синхронизация на 30 минути между 9 и 21 ч. Едно писмо за 72 часа на имейл. При неясен отговор проверяваш лично.</div>
       ${connected?`<label class="rc-check"><input type="checkbox" id="rcAccept">Избраните магазини предлагат наложен платеж до адрес и имам основание да изпращам тези писма. Проверих сумите и доставката.</label>
       <button class="btn primary" type="button" data-rc="on">${live?"Приложи за нови колички":"Включи автоматичните писма"}</button>`:""}
      </div></details>`;
    const monthButton=panel.querySelector('[data-rc="monthSend"]');
    const monthBoxes=Array.from(panel.querySelectorAll("[data-month-shop]"));
    const results=el("rcMonthResults");
    let ready=[];
    for(const c of monthBoxes)c.onchange=()=>{ready=[];results.textContent="";monthButton.hidden=true};
    async function monthly(action){
      const ids=monthBoxes.filter(c=>c.checked).map(c=>c.value);
      if(!ids.length)throw Error("Избери магазини за проверка.");
      const note=t=>{const p=document.createElement("div");p.className="small";p.textContent=t;results.appendChild(p);return p};
      if(action==="monthPreview"){
        results.textContent="";ready=[];monthButton.hidden=true;
        const progress=note("Проверявам поръчките в OrderDesk…");
        const r=await post("month-preview",{shops:ids});
        const found=r.counts.reduce((n,s)=>n+s.open,0);
        const reasons=new Map(Object.entries(r.reasons)),accepted=[];
        for(let i=0;i<r.tickets.length;i+=6){
          progress.textContent="Проверка в Gmail · "+i+" от "+r.tickets.length;
          const part=await post("month-check",{tickets:r.tickets.slice(i,i+6)});
          for(const row of part.results){
            if(row.ticket)accepted.push(row);
            else reasons.set(row.reason,(reasons.get(row.reason)||0)+1);
          }
        }
        progress.textContent="От "+r.month.split("-").reverse().join(".")+" · общо "+found+" · за изпращане "+accepted.length+" · пропуснати "+(found-accepted.length);
        for(const s of r.counts)note(s.label+" · "+accepted.filter(x=>x.shop===s.shop).length+" от "+s.open);
        for(const [key,count] of reasons)note(key+" · "+count);
        ready=accepted;
        monthButton.hidden=!ready.length;
        monthButton.textContent="Изпрати проверените писма ("+ready.length+")";
        return;
      }
      if(!ready.length)throw Error("Направи нова проверка.");
      const labels=linked.filter(s=>ids.includes(s.id)).map(s=>s.label).join(", ");
      if(!confirm("Изпращане на до "+ready.length+" писма от "+d.mail+" за "+labels+"? Само за проверените колички. Всяка поръчка към BigArena изисква отделно одобрение."))return;
      const queue=ready;ready=[];monthButton.hidden=true;
      const progress=note("Проверявам още веднъж преди изпращане…");
      let sent=0,skipped=0,review=0;
      const delivered=new Map();
      try{
        for(let i=0;i<queue.length;i+=2){
          const page=queue.slice(i,i+2);
          const part=await post("month-send",{tickets:page.map(x=>x.ticket),confirm:true});
          for(const x of part.results){
            if(x.outcome==="sent"){sent++;delivered.set(x.shop,(delivered.get(x.shop)||0)+1)}
            else if(x.outcome==="review")review++;
            else skipped++;
          }
          progress.textContent="Изпратени през Gmail · "+sent+" от "+queue.length+" · пропуснати при повторната проверка "+skipped+" · за преглед "+review;
          if(review||part.results.length!==page.length){note("Спряно. Провери в Gmail преди следващо действие.");return}
        }
        for(const [id,n] of delivered)note("Изпратени · "+linked.find(s=>s.id===id).label+" · "+n);
        note("Проверената група е обработена. Обнови, за да видиш разговорите.");
      }catch(e){note("Провери „Изпратени“ в Gmail и обнови разговорите преди нова проверка.");throw e}
    }
    panel.onclick=async e=>{
      const btn=e.target.closest("[data-rc]");
      if(!btn||waiting)return;
      const a=btn.dataset.rc,box=btn.closest("[data-ref]");
      const row=box&&d.rows.find(x=>x.reference===box.dataset.ref);
      const mail=el("rcMail").value.trim().toLowerCase();
      const shops=[...panel.querySelectorAll("[data-rc-shop]:checked")].map(x=>x.value);
      let submitted=false;waiting=true;btn.disabled=true;el("rcError").textContent="";
      try{
        let message="";
        if(a==="monthPreview"||a==="monthSend"){
          monthBoxes.forEach(c=>c.disabled=true);
          try{await monthly(a)}finally{monthBoxes.forEach(c=>c.disabled=false)}
          return;
        }
        if(a==="verify"){
          panel.querySelector("[role=status]")?.remove();
          const result=await post("verify");
          if(!result.mail||result.mail!==d.mail)throw Error("Пощата е променена. Обнови настройките.");
          const status=el("rcError");
          const note=document.createElement("div");
          note.className="note";note.setAttribute("role","status");
          note.textContent="Връзката с "+result.mail+" работи. Проверката не изпраща писма.";
          status.before(note);return;
        }else if(a==="renew"){
          if(live&&!confirm("Подновяване за същата поща без промяна на избраните магазини?"))return;
          const result=await post("renew");
          location.assign(result.url);return;
        }else if(a==="plan"||a==="connect"){
          await post("plan",{mail,shops});
          if(a==="connect"){
            const result=await post("connect",{mail,client:el("rcClient").value,secret:el("rcSecret").value});
            el("rcSecret").value="";
            location.assign(result.url);return;
          }
          message="Изборът е записан. Режимът на изпращане не е променен.";
        }else if(a==="on"){
          if(!el("rcAccept").checked)throw Error("Потвърди условията за магазините.");
          if(!confirm("Писма от "+mail+" ще се изпращат на реални клиенти за нови изоставени колички. Включване?"))return;
          await post("on",{mail,shops,accept:true});
        }else if(a==="approve"){
          if(!box.querySelector("[data-verified]").checked)throw Error("Потвърди проверката на поръчката.");
          const postal=box.querySelector("[data-zip]").value,items=[...box.querySelectorAll("[data-sku]")].map(i=>({sku:i.value.trim()}));
          if(!postal.trim()||items.some(x=>!x.sku))throw Error("Попълни пощенски код и складов код за всеки продукт.");
          if(!confirm("Реална доставка чрез BigArena за "+row.total+" "+row.currency+" до "+row.city+" · "+row.reference+". Изпращане?"))return;
          submitted=true;const result=await post("approve",{id:row.id,reply:row.reply,snapshot:row.snapshot,postal,items,confirm:true});
          message="Приета от BigArena · "+result.warehouse;await reload();
        }else if(a==="dismiss"){
          if(!confirm("Да затворя потвърждението без изпращане?"))return;
          await post("dismiss",{id:row.id});
        }else if(a!=="refresh"){
          if(a==="unlink"&&!confirm("Спира изпращането и изтрива записания достъп на OrderDesk до Gmail. Да продължа ли?"))return;
          await post(a);
        }
        await load(message);
      }catch(err){
        if(submitted)await load().catch(()=>{});
        showError(err.message);
      }finally{waiting=false;btn.disabled=false}
    };
  }
  const open=async()=>{
    if(waiting)return;
    const state=new URLSearchParams(location.search).get("gmail");
    try{await load(state==="ok"?"Пощата е свързана. Провери статуса и избраните магазини.":state==="failed"?"Google не потвърди връзката. Провери адреса на пощата, правата и настройките.":"")}
    catch(e){showError(e.message)}
    if(state)history.replaceState(null,"",location.pathname+"#recovery");
  };
  toggle.onclick=()=>{
    if(!panel.hidden){panel.hidden=true;history.replaceState(null,"",location.pathname+location.search);return;}
    history.replaceState(null,"",location.pathname+location.search+"#recovery");open();
  };
  if(location.hash==="#recovery")open();
}
