(async()=>{
  "use strict";
  if(window!==window.top||location.origin!=="https://myspeedy.speedy.bg"||chrome.extension?.inIncognitoContext)return;
  const path=location.pathname.replace(/\/$/,""),isList=path==="/shipment/to-report";
  if(!isList&&path!=="/consignments/forward")return;
  if(document.querySelector('input[type=password]:not([hidden])')?.getClientRects().length)return;
  const form=globalThis.odSpeedyForm;
  const send=async message=>{
    try{return await chrome.runtime.sendMessage(message)}
    catch{return {ok:false,message:"Обнови „Невзети пратки“ и избери „Продължи в MySpeedy“."}}
  };
  const headingNo=()=>{
    const heads=[...document.querySelectorAll("form.form-new-cons h3")].filter(el=>el.getClientRects().length);
    if(heads.length!==1)return "";
    return heads[0].innerText.trim().match(/^Преизпращане\s+на\s+пратка\s+(?:№\s*)?(\d{6,20})$/iu)?.[1]||"";
  };
  const number=headingNo();
  if(!isList&&!number)return;
  const info=await send(isList?{type:"report"}:{type:"bind",number});
  if(!info?.ok)return;
  const trackingNo=isList?info.trackingNo:number;
  const el=(tag,txt="",cls="")=>{
    const e=document.createElement(tag);e.className=cls;e.textContent=txt;return e;
  };
  const button=(txt,fn,cls="")=>{
    const b=el("button",txt,cls);b.type="button";
    b.addEventListener("click",ev=>{if(ev.isTrusted)fn()});
    return b;
  };
  const host=el("aside");
  host.setAttribute("aria-label","OrderDesk за Спиди");
  const root=host.attachShadow({mode:"closed"});
  const css=el("style",`
    :host{all:initial;position:fixed;z-index:2147483645;bottom:18px;right:18px;max-width:calc(100vw - 36px);color-scheme:light}
    *{box-sizing:border-box;font:inherit}
    section{font:14px/1.45 system-ui,-apple-system,sans-serif;color:#14243a;background:white;border:1px solid #dfe6ef;border-radius:20px;box-shadow:0 12px 50px #12284f29,0 1px 5px #12284f12;width:min(352px,calc(100vw - 36px));padding:17px;max-height:calc(100vh - 40px);overflow:auto;overflow-wrap:anywhere}
    header,footer{display:flex;align-items:center;justify-content:space-between;gap:12px}
    strong{font-weight:680;letter-spacing:-.3px}header strong{display:flex;align-items:center;gap:9px}
    header strong::before{content:'';display:block;width:11px;height:11px;background:#1564e0;border-radius:50%;box-shadow:0 0 0 4px #e6f0ff;margin-left:4px}
    h2{font-size:18px;line-height:1.3;letter-spacing:-.45px;font-weight:650;margin:15px 0 6px}
    p{margin:8px 0;color:#455669} .note{font-size:13px;color:#854c0d;margin:9px 0}
    button{color:#145ac7;background:none;border:0;border-radius:10px;font-weight:610;cursor:pointer;padding:7px 5px}
    button:hover{background:#edf4ff}button:focus-visible{outline:2px solid #155fd4;outline-offset:2px}
    button:disabled{opacity:.55;cursor:progress} .go{padding:10px 12px;color:white;background:#1564de;width:100%;margin-top:7px}.go:hover{background:#1152b4}
    .detail{display:block;width:100%;text-align:left;color:#14243a;font-size:14px;border:1px solid #e6edf7;margin:5px 0;padding:7px 9px;white-space:normal;overflow-wrap:anywhere;user-select:text}
    small{display:block;color:#67768a;font-size:12px;font-weight:450}.mini{width:auto;padding:8px 14px}footer{margin-top:8px;font-size:13px}
    [hidden]{display:none!important}
  `);
  const box=el("section"),head=el("header"),body=el("div"),status=el("p","","note"),detail=el("div"),foot=el("footer");
  const toggle=button("Скрий",()=>{
    body.hidden=!body.hidden;box.classList.toggle("mini",body.hidden);toggle.textContent=body.hidden?"Отвори":"Скрий";
    if(body.hidden)detail.replaceChildren();
  });
  head.append(el("strong","OrderDesk"),toggle);
  body.append(el("h2","Пратка № "+trackingNo));
  status.setAttribute("role","status");
  const back=button("Към OrderDesk",async()=>{
    if(!(await send({type:"back"}))?.ok)status.textContent="Отвори отново „Невзети пратки“ от иконата на разширението.";
  });
  foot.append(back,button("Затвори",clear));
  box.append(head,body);root.append(css,box);document.body.append(host);
  let observer,marked,initial,expire;
  function unmark(){
    if(marked && marked.style.outline.includes("rgb(21, 100, 222)"))marked.style.outline=initial;
    marked=null;
  }
  function clear(){observer?.disconnect();unmark();clearTimeout(expire);detail.replaceChildren();host.remove()}
  expire=setTimeout(clear,Math.max(0,info.end-Date.now()));
  window.addEventListener("pagehide",clear,{once:true});
  if(isList){
    const confirmNumber=b=>{
      const row=b?.closest("tr");
      return b?.title==="Преизпращане" && row?.cells[0]?.innerText.trim()===trackingNo &&
        /^Номер на тов/i.test(row.closest("table")?.querySelector("thead th")?.textContent.trim()||"");
    };
    const hint=el("p","Потърси номера и избери „Преизпращане“ в неговия ред. „Пренасочване“ запазва стария получател.");
    const start=button("Въведи номера",prepare,"go");
    body.append(hint,start,status,foot);
    function prepare(){
      const result=form.search({trackingNo});
      if(!result.ok){status.textContent=result.message;return}
      // Only a new report opened by the extension. The report defaults to today,
      // which otherwise hides older shipments. Never send or edit any shipment.
      const date=new Intl.DateTimeFormat("bg-BG",{timeZone:"Europe/Sofia",day:"2-digit",month:"2-digit",year:"numeric"});
      const parts=Object.fromEntries(date.formatToParts(Date.now()-29*86400000).map(p=>[p.type,p.value]));
      const begin=parts.day+"."+parts.month+"."+parts.year+" 00:00";
      for(const id of ["period-from","event-period-from"]){
        const field=document.getElementById(id);
        if(field?.type==="text" && !field.disabled && !field.readOnly && field.getClientRects().length && /^\d{2}\.\d{2}\.\d{4} 00:00$/.test(field.value)){
          field.value=begin;field.dispatchEvent(new Event("input",{bubbles:true}));field.dispatchEvent(new Event("change",{bubbles:true}));
        }
      }
      start.hidden=true;
      status.textContent="Натисни „Търси“. Ако няма резултат, провери периода и статуса.";
    }
    const match=()=>{
      const buttons=[...document.querySelectorAll('tbody button[title="Преизпращане"]')].filter(b=>b.getClientRects().length&&!b.disabled&&confirmNumber(b));
      if(marked && (buttons.length!==1||!buttons.includes(marked))){
        unmark();hint.textContent="Провери резултата за точния номер и дали има бутон „Преизпращане“.";
        status.textContent="Ако бутонът липсва, не подавай втора пратка.";
      }
      if(buttons.length===1 && !marked){
        marked=buttons[0];initial=marked.style.outline;marked.style.outline="3px solid #1564de";
        hint.textContent="Намерих пратката. Натисни очертания бутон „Преизпращане“ на нейния ред.";
        status.textContent="Името и телефонът се попълват в следващия раздел.";
      }
    };
    document.addEventListener("click",event=>{
      const b=event.target.closest?.('button[title="Преизпращане"]');
      if(!event.isTrusted||!b||!host.isConnected||!confirmNumber(b))return;
      void send({type:"arm",number:trackingNo});
    },true);
    if(form.inspect({trackingNo}).canSearch)prepare();
    match();observer=new MutationObserver(match);observer.observe(document.body,{childList:true,subtree:true});
  }else{
    const instructions=el("p","Ще сверя пратката отново с OrderDesk и ще попълня само празните полета. Избери точния офис или адрес от списъка на Спиди.");
    const reminder=el("p","Избери „Изчисли“. Преди „Приключи“ провери сумата, таксата и платеца. Липсваща цена не означава 0 €.");
    // Do not treat the default amount on the address-only redirect screen, a COD,
    // a stale quote, or an unspecified amount as the forwarding fee.
    const quote=el("small","Цена · провери в MySpeedy");
    const calc=document.querySelector("form.form-new-cons button.btn-calculate");
    let calculating=false, previousQuote="";
    const resetQuote=()=>{calculating=false;quote.textContent="Цена · провери в MySpeedy"};
    const readPrice=()=>{
      const lines=document.body.innerText.split(/\n/).map(s=>s.trim().replace(/\s+/gu," "));
      const sums=lines.map(s=>s.match(/^(?:цена (?:за|на) преизпращане(?:то)?|обща цена с ДДС|крайна цена с ДДС) *:? *(\d{1,5}[.,]\d{2}) *(?:€|EUR)$/iu)?.[1]).filter(Boolean);
      return sums.length===1?sums[0].replace(".",","):"";
    };
    const showPrice=()=>{
      if(!calculating||number!==headingNo())return;
      const price=readPrice();
      quote.textContent=price && price!==previousQuote?"Показана цена · "+price+" €":"Цена · провери в MySpeedy";
    };
    if(calc){
      calc.addEventListener("click",event=>{
        if(!event.isTrusted||!host.isConnected)return;
        previousQuote=readPrice();
        calculating=true;
        quote.textContent="Изчаквам изчислението…";
      },true);
      calc.form?.addEventListener("input",resetQuote,true);
      calc.form?.addEventListener("change",resetQuote,true);
      observer=new MutationObserver(showPrice);observer.observe(document.body,{childList:true,characterData:true,subtree:true});
    }
    const fill=button("Провери и попълни",async()=>{
      if(fill.disabled||number!==headingNo()||!document.hasFocus())return;
      fill.disabled=true;
      detail.replaceChildren();
      status.textContent="Проверявам пратката и резервацията…";
      try{
        const res=await send({type:"draft",number});
        if(!res?.ok||!res.job)throw new Error(res?.message||"Провери резервацията в OrderDesk.");
        if(!host.isConnected||body.hidden||number!==headingNo()||number!==res.job.trackingNo||
            Date.now()>=info.end||!document.hasFocus())throw new Error("Провери отново номера и отворения раздел.");
        const job=res.job;
        const before=form.inspect(job);
        if(!before.ready&&!before.problems?.length){status.textContent=before.reason;return}
        const result=form.fill(job);
        const snapshot=form.inspect(job);
        status.textContent=result.message;
        if(!result.ok&&(!snapshot.problems?.length||before.ready))return;
        instructions.textContent="Свери с новата поръчка. Натисни стойност за копиране.";
        const destination=job.type==="address"?job.address:[job.type==="automat"?"Автомат":"Офис","№",job.officeId,job.officeName].filter(Boolean).join(" ");
        for(const [label,value] of [["Получател",job.name],["Телефон",job.phone],["Доставка",job.city+" · "+destination],["Наложен платеж",job.cod.toFixed(2)+" €"]]){
          const b=button("",async()=>{
            try{await navigator.clipboard.writeText(value);b.firstChild.textContent="Копирано · "+label}
            catch{b.firstChild.textContent="Маркирай и копирай · "+label}
          },"detail");
          b.append(el("small",label),el("span",value));detail.append(b);
        }
        if(snapshot.payer)detail.append(el("small","Платец в MySpeedy · "+snapshot.payer));
        fill.textContent="Провери и допълни";
      }catch(e){status.textContent=e.message}
      finally{fill.disabled=false}
    },"go");
    body.append(instructions,detail,fill,status,quote,reminder,foot);
  }
})();
