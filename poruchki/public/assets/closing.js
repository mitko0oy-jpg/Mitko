import {netCash,invoiceHints} from "./closing-math.js";
import {api,esc,eur} from "./app.js";
const path="/api/acc/closing/";
const get=(m,a)=>api(path+a+"?month="+m);
const post=(month,a,d={})=>api(path+a,{method:"POST",body:{...d,month}});
const link=(t,label)=>`<a href="#${t}" data-go="${t}">${label} ›</a>`;
const money=x=>eur(x,true);
const date=d=>d.split("-").reverse().join(".");
const tile=(name,val,sub)=>`<div class="tile"><div class="lbl">${name}</div><div class="big">${val}</div><div class="sub">${sub}</div></div>`;
const external=(url,label)=>`<a target="_blank" rel="noopener noreferrer" href="${esc(url)}">${esc(label)} ↗</a>`;
const states={open:"За проверка",prepared:"Подготвено",submitted:"Подадено по мои данни",na:"Не се прилага"};
export async function director(view,m,active){
  const r=await get(m,"director");
  if(!active())return;
  const [prev,x]=r.months,c=r.cash,flow=netCash(c),bank=c.in||c.out,partial=m===r.today.slice(0,7);
  const rec=[];
  const add=(t,title,detail)=>rec.push(`<div><b>${title}</b><div>${detail} ${link(t,"Преглед")}</div></div>`);
  if(x.cogsMissing)add("prodazhbi","Печалбата може да е завишена",x.cogsMissing+" реда без себестойност. Провери връзките със склада.");
  if(r.vatMissing.length)add("nastroiki","Провери ставките по магазини",esc(r.vatMissing.join(", ")));
  if(!bank)add("paket","Липсват движения по банка","Качи извлечението, за да сравниш плащанията и фактурите.");
  if(c.unsorted)add("banka","Разпредели движенията без категория",c.unsorted+" реда. Отдели преводите между сметки от продажбите.");
  if(bank&&flow<0)add("banka","Изходящите плащания надвишават постъпленията с "+money(-flow),"Провери покупките на стока, тегленията и преводите преди увеличаване на рекламата.");
  for(const z of c.cod)if(bank&&z.expected.sum>z.received+0.01)add("banka",esc(z.label)+" • разлика "+money(z.expected.sum-z.received),"Свери датите на преводите и удържаните такси. Разликата не доказва неплащане.");
  if(x.vatActual==null)add("nastroiki","Потвърди ДДС със счетоводителя","Сумата от модела не е платежно нареждане.");
  if(x.courierAuto&&!x.courierInvoices)add("razhodi","Логистиката е прогнозна","Свери "+money(x.courierAuto)+" по товарителниците с фактурите на куриерите.");
  const comparable=!partial&&x.source===prev.source&&prev.revenueNet>0&&x.revenueNet>0&&!x.cogsMissing&&!prev.cogsMissing&&!r.vatMissing.length;
  if(comparable&&x.profit<prev.profit){
    const changes=[["нетни продажби",prev.revenueNet-x.revenueNet],["стока",x.cogs-prev.cogs],["куриери",x.courier-prev.courier],["Meta",x.adsMeta-prev.adsMeta],["други разходи",x.expensesTotal-prev.expensesTotal-x.adsMeta+prev.adsMeta],["възстановявания",x.refunds-prev.refunds],["други приходи",prev.otherIncome-x.otherIncome]].sort((a,b)=>b[1]-a[1]);
    add("otchet","Спад на резултата с "+money(prev.profit-x.profit),"Най-голям отрицателен принос спрямо "+prev.month+" има перото „"+changes[0][0]+"“ ("+money(changes[0][1])+").");
  }
  view.innerHTML=`<section class="card stack"><div class="row spread"><h2>Финансов директор · ${m}</h2>${link("paket","Месечен пакет")}</div>
    <div class="tiles acctiles">${tile("Резултат по отчета",money(x.profit),partial?"Непълен месец":x.source==="bank"?"По банкови постъпления":"По налични записи")}
    ${tile("Паричен поток",bank?money(flow):"—","По внесеното извлечение")}
    ${tile("Meta",money(x.adsMeta),x.revenueNet>0?(100*x.adsMeta/x.revenueNet).toFixed(1)+"% от нетните продажби":"Няма база за дял")}
    ${tile("Въведено ДДС",x.vatActual==null?"—":money(x.vatActual),"От счетоводителя")}</div>
    ${rec.join("")||"Няма отклонения по тези проверки. Свери пълнотата на разходите."}
    <div class="row"><a href="/menidzhar/">Рекламен мениджър ›</a>${link("limiti","Вътрешни лимити")}${link("otchet","Подробен отчет")}</div></section>
  <section class="card stack"><h2>Календар за избрания период</h2>
  <div class="small muted">Базови срокове за проверка. Потвърди режима, почивните дни, осигуряването и задълженията при склад в чужбина със счетоводител. Подписването става в портала. Статусите се записват ръчно.</div>
  ${r.tasks.map((t,i)=>{
    const state=t.state?.state||"open",done=["submitted","na"].includes(state);
    return `<details ${!done&&t.date<=r.today?"open":""}><summary><strong class="${done?"ok":t.date<=r.today?"err":""}">${date(t.date)} ${!done&&t.date===r.today?"· ДНЕС":""}</strong> · ${esc(t.office)} · ${esc(t.title)} · ${t.period} — ${states[state]}</summary>
    <p>${esc(t.info)} ${external(t.url,t.office)}</p>
    <form class="row" data-task="${i}"><select aria-label="Статус" name="state">${Object.entries(states).map(([v,label])=>`<option value="${v}" ${v===state?"selected":""}>${label}</option>`).join("")}</select><input name="note" maxlength="160" placeholder="Входящ номер или причина" value="${esc(t.state?.note)}"><button class="btn sm">Запази</button></form></details>`;
  }).join("")}</section>
  <section class="card stack"><div class="row spread"><h2>Възможности за бизнеса</h2><button class="btn sm" id="programs">Потърси в ИСУН</button></div>
  <div id="hits">Дигитализация, износ, енергийна ефективност и МСП. Провери КИД, минимална история, собствено участие и срок. ${external("https://eumis2020.government.bg/bg/s/Procedure/Active","Отворени процедури")}</div></section>`;
  for(const form of view.querySelectorAll("[data-task]"))form.onsubmit=async e=>{
    e.preventDefault();
    try{await post(m,"status",{id:r.tasks[form.dataset.task].id,...Object.fromEntries(new FormData(form))});if(active())await director(view,m,active)}catch(err){alert(err.message)}
  };
  const hits=view.querySelector("#hits");
  view.querySelector("#programs").onclick=async()=>{
    hits.textContent="Проверявам ИСУН…";
    try{
      const data=await get(m,"programs");
      hits.innerHTML=(data.total?"Съвпадения по заглавие • "+data.hits.length+" от "+data.total+". Допустимостта не е потвърдена.":"Не успях да прочета списъка. Провери в портала.")+" "+external(data.url,"ИСУН")+data.hits.map(t=>`<p>${esc(t)}</p>`).join("");
    }catch(e){hits.textContent=e.message}
  };
}


function statement(text,m){
  const [header,...lines]=text.replace(/^\uFEFF/,"").trim().split(/\r?\n/);
  const sep=header.includes(";")?";":header.includes("\t")?"\t":",";
  const parse=line=>{
    let s="",quote=false;const fields=[];
    for(let i=0;i<line.length;i++){
      if(line[i]==='"'){
        if(quote&&line[i+1]==='"'){s+='"';i++}else quote=!quote;
      }else if(!quote&&line[i]===sep){fields.push(s.trim());s=""}else s+=line[i];
    }
    if(quote)throw Error("Незатворени кавички в CSV.");
    return [...fields,s.trim()];
  };
  const names=parse(header.toLowerCase()),cols=["дата|date|day","сума|amount","валута|currency","контрагент|party","основание|description","референция|ref|reference","сметка|account"].map(a=>names.findIndex(n=>a.split("|").includes(n)));
  if(cols.includes(-1)||!lines.length)throw Error("Използвай колоните от показания образец.");
  return lines.map((l,i)=>{
    const row=parse(l),[dt,v,currency,party,description,ref,account]=cols.map(n=>row[n]);
    const day=dt?.replace(/^(\d\d)\.(\d\d)\.(\d{4})$/,"$3-$2-$1");
    if(row.length!==names.length||!day?.startsWith(m+"-")||!ref||!account||currency!=="EUR"||!/^[-+]?\d+([.,]\d{1,2})?$/.test(v))throw Error("Провери ред "+(i+2)+" и избрания месец.");
    return {day,amount:Number(v.replace(",",".")),currency,party,description,ref,account};
  });
}
function readPdf(file){
  return new Promise((resolve,reject)=>{
    const f=new FileReader();f.onload=()=>resolve(f.result.split(",")[1]);f.onerror=()=>reject(Error("Неуспешен прочит."));f.readAsDataURL(file);
  });
}
export async function packet(view,m,active){
  const r=await get(m,"review");if(!active())return;
  const e=r.education,missing=r.bank.filter(b=>b.missing);
  const payment=b=>esc([b.day,b.party||b.description,b.amount,b.currency].join(" · "));
  view.innerHTML=`<section class="card stack"><div class="row spread"><h2>Месечен пакет · ${m}</h2>${link("director","Финансов директор")}</div>
  <div class="tiles acctiles">${tile("EduBel · 9%",money(e.gross),"Основа "+money(e.net)+" · ДДС "+money(e.vat))}${tile("Приложени PDF",r.docs.length,"Одиторски XML · "+r.xml.length)}${tile("Без PDF за проверка",r.lines?missing.length:"—",r.lines+" банкови движения")}</div>
  <p class="small muted">EduBel включва доставените продукти със зададени 9% след отстъпки, без доставка и преди възстановяванията. Виж разбивката в Excel.</p></section>
  <section class="card stack"><div class="row spread"><h2>1. Банково извлечение</h2>${link("banka","Банка")}</div>
  ${!r.lines?`<label>Внеси CSV в EUR и потърси в Gmail за ${m}<input id="statement" type="file" accept=".csv,.tsv"></label><div class="small muted">UTF-8 · Отрицателна сума за разход. Уникална референция за всяко движение.<br>Дата;Сума;Валута;Контрагент;Основание;Референция;Сметка<br>${m}-01;-12,50;EUR;Доставчик;Абонамент;TR001;Банка</div>`:"Внесено извлечение · "+r.lines+" движения."}
  <details><summary>Плащания за проверка (${missing.length})</summary><div class="scroll"><table class="tbl"><thead><tr><th>Дата</th><th>Контрагент и основание</th><th>Сума</th><th>Документ</th></tr></thead><tbody>
  ${missing.map(b=>`<tr><td>${date(b.day)}</td><td>${esc(b.party)}<br>${esc(b.description)}</td><td>${esc(b.amount)} ${esc(b.currency)}</td><td>${esc(b.entry_doc||b.status)} ${b.suggestions.length?"· вероятен PDF ↓":""}</td></tr>`).join("")}</tbody></table></div></details>
  <div class="muted small">Липсваща връзка с PDF не доказва липсваща фактура. В Excel са отделени и движенията за друг вид документ.</div></section>
  <section class="card stack"><h2>2. Събери фактурите</h2><div class="row"><button id="mailSearch" class="btn sm">Потърси PDF в Gmail</button><label>Добави от платформа или компютър<input id="pdfs" type="file" accept=".pdf" multiple></label></div>
  <div class="small muted">До 3,2 MB на PDF. Само входящи прикачени PDF около месеца (7 дни преди и 10 след). Провери издателя, датата, сумата и номера преди добавяне. Не отваряй непознати прикачени файлове.</div>
  <div id="found" class="stack"></div><div class="small muted">В пакета влизат всички добавени PDF, включително несвързаните. Предложенията по име и подател са ориентир. Можеш да свържеш няколко плащания с един документ и обратно.</div>
  ${r.docs.map((d,i)=>`<details><summary>${i+1}. ${esc(d.name)} · ${d.ids.length?"Свързани плащания "+d.ids.length:"Без връзка"}</summary>
  <div class="row"><a href="${path}pdf?month=${m}&id=${d.id}">Свали PDF</a><button class="btn sm" data-remove="${i}">Премахни</button></div>
  <form data-link="${i}" class="stack"><div style="max-height:240px;overflow:auto">${[...r.bank].sort((a,b)=>Number(b.suggestions.includes(d.id))-Number(a.suggestions.includes(d.id))).map(b=>`<label class="row"><input type="checkbox" name="ids" value="${b.id}" ${d.ids.includes(b.id)?"checked":""}>${b.suggestions.includes(d.id)?"Вероятно · ":""}${payment(b)}</label>`).join("")}</div><button class="btn sm">Запази връзките</button></form></details>`).join("")}</section>
  <section class="card stack"><div class="row spread"><h2>3. Провери и изпрати</h2>${link("nap","Одиторски файлове")}</div>
  <div>Получател · <b>${esc(r.to)||"Добави счетоводител в Настройки"}</b></div>
  <div>Excel · ${r.docs.length} PDF · ${r.xml.map(esc).join(", ")||"Без XML"}</div>
  ${r.warnings.length?`<div class="note">${r.warnings.map(esc).join("<br>")}</div>`:""}
  <div class="small muted">Съществуващото автоматично писмо за продажбите е отделно и не включва тези PDF. Тук не се подава към институция.</div>
  ${r.last?`<div>Последен пакет, приет за изпращане · ${esc(r.last.at)} · ${esc(r.last.to)}</div>`:""}
  <div class="row"><a class="btn sm" href="${path}excel?month=${m}">Свали Excel</a><button id="sendPack" class="btn primary" ${!r.to||r.sent||r.blocked.length?"disabled":""}>${r.sent?r.sent.state==="accepted"?"Прието за изпращане":"Провери в Brevo":"Изпрати пакета"}</button></div></section>`;
  const el=id=>view.querySelector("#"+id);
  let busy=false;
  async function run(fn){
    if(busy)return;busy=true;
    const buttons=[...view.querySelectorAll("button:not(:disabled)")];buttons.forEach(b=>b.disabled=true);
    try{if(await fn()&&active())await packet(view,m,active)}
    catch(e){alert(e.message)}
    finally{busy=false;buttons.forEach(b=>b.disabled=false)}
  }
  if(el("statement"))el("statement").onchange=event=>run(async()=>{
    const rows=statement(await event.target.files[0].text(),m);
    const sum=sign=>money(rows.filter(x=>sign*x.amount>0).reduce((a,b)=>a+b.amount,0));
    if(!confirm(`Запис в Банка за ${m} • ${rows.length} реда, входящи ${sum(1)}, изходящи ${sum(-1)}. Продължавам ли?`))return;
    await post(m,"statement",{rows});
    if(active()){
      await packet(view,m,active);
      if(active())el("mailSearch")?.click();
    }
    return false;
  });
  el("pdfs").onchange=event=>run(async()=>{
    const files=[...event.target.files];
    if(files.some(x=>x.size>3200000))throw Error("Избери PDF до 3,2 MB.");
    let n=0;
    for(const f of files)if((await post(m,"upload",{name:f.name,content:await readPdf(f)})).added)n++;
    alert("Добавени • "+n+" от "+files.length+". Дубликатите се пропускат.");return true;
  });
  const found=el("found"),search=el("mailSearch");let page="",choices=[];
  search.onclick=()=>run(async()=>{
    search.textContent="Проверявам Gmail…";
    let x;
    try{x=await post(m,"gmail",{page})}finally{search.textContent=page?"Следващи писма":"Потърси PDF в Gmail"}
    for(const item of x.items)item.hints=invoiceHints(item,missing);
    choices.push(...x.items);
    const rank=x=>x.hints[0]?.exact?2:x.hints.length?1:0;
    choices.sort((a,b)=>rank(b)-rank(a));
    page=x.next;search.hidden=!page;search.textContent="Следващи писма";
    found.innerHTML=`<p>${esc(x.mail)} · ${choices.length} PDF · ${choices.filter(item=>item.hints.length).length} с възможна връзка · ${page?"Има още писма":"Край на резултатите"}</p>${choices.map((item,i)=>`<label class="row"><input type="checkbox" value="${i}" ${item.checked?"checked":""}>${esc(item.day)} · ${esc(item.name)} · ${esc(item.from)} ${item.hints.length?`<small class="muted">По ${item.hints[0].exact?"номер":"име"} · ${item.hints.length} възможни плащания · ${payment(item.hints[0].b)}</small>`:""}</label>`).join("")}<button class="btn sm">Добави избраните PDF</button>`;
    found.onchange=e=>choices[e.target.value].checked=e.target.checked;
    found.querySelector("button").onclick=()=>run(async()=>{
      const selected=choices.filter(x=>x.checked);if(!selected.length)return;
      let n=0;for(const x of selected)if((await post(m,"gmail",{pick:x.pick})).added)n++;
      alert("Добавени • "+n+" от "+selected.length);return true;
    });
  });
  for(const btn of view.querySelectorAll("[data-remove]"))btn.onclick=()=>run(async()=>{
    const d=r.docs[btn.dataset.remove];if(!confirm("Изтриване от OrderDesk на "+d.name+"?"))return;
    await post(m,"remove",{id:d.id});return true;
  });
  for(const f of view.querySelectorAll("[data-link]"))f.onsubmit=event=>{
    event.preventDefault();run(async()=>{await post(m,"link",{id:r.docs[f.dataset.link].id,ids:new FormData(f).getAll("ids").map(Number)});return true});
  };
  el("sendPack").onclick=()=>run(async()=>{
    if(!confirm([m+" • "+r.to,"Excel + "+r.docs.length+" PDF + "+r.xml.length+" XML",...r.warnings,"Проверих приложенията и потвърждавам изпращането до този получател."].join("\n")))return;
    await post(m,"send",{to:r.to,version:r.version,confirm:true});return true;
  });
}
