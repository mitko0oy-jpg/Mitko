import {api,esc,eur,num,COURIER} from "./app.js";

const path="/api/pickup-priorities";
const interval=5*60*1000;
const stages={ready:"Преди старта",shadow:"Скрито сравнение",stopped:"Спряно",complete:"Сравнението приключи"};
const date=value=>/^\d{4}-\d{2}-\d{2}$/.test(value) ? value.split("-").reverse().join(".") : "—";
const time=new Intl.DateTimeFormat("bg-BG",{timeZone:"Europe/Sofia",day:"2-digit",month:"2-digit",hour:"2-digit",minute:"2-digit"});
const count=n=>Number.isSafeInteger(n)&&n>=0 ? num(n) : "—";

function setup(options,key){
  const list=options.slice().sort((a,b)=>b.waiting-a.waiting||b.volume-a.volume);
  if(!list.length)return '<p>Няма подходящи пратки за последните 30 дни. Включват се само пратки с наложен платеж до офис на Еконт или Спиди в България.</p>';
  return `<p>Кои три пратки да провериш първо? В продължение на 14 дни агентът ще сравнява подредбата си с тази във „Връщат се скоро“ за едни и същи допустими пратки. Дотогава ще виждаш само общи данни.</p>
    <div class="pp-choose">
      <label>Магазин и водещ продукт · България
        <select autocomplete="off" aria-describedby="pp-help">
          <option value="">Избери магазин и продукт</option>
          ${list.map(item=>`<option value="${esc(item.key)}" ${item.key===key?"selected":""}>${count(item.waiting)} / ${count(item.volume)} · ${esc(item.shop)} — ${esc(item.product)}</option>`).join("")}
        </select>
      </label>
      <button type="button" class="btn primary" data-start disabled>Започни 14 дни</button>
    </div>
    <p id="pp-help">Първото число показва колко пратки чакат от 5 до 7 дни. Второто е общият брой изпратени до офис с наложен платеж през последните 30 дни. Отчитат се само успешните ти ръчни проверки през този екран след включване на пратката.</p>`;
}

function summary(d){
  return `<dl class="pp-metrics">
    <div><dt>Дни с данни</dt><dd>${count(d.days)} <span>от 14</span></dd></div>
    <div><dt>Различен ред</dt><dd>${count(d.changed)} <span>${d.changed===1?"ден":"дни"}</span></dd></div>
    <div><dt>Различни товарителници</dt><dd>${count(d.bills)}</dd></div>
  </dl>
  <p>Поне четири подходящи пратки · ${count(d.four)} дни. Различна тройка · ${count(d.different)} дни.</p>
  ${d.missing?.length?`<p>Пропуснати дни · ${d.missing.map(date).join(", ")}</p>`:""}
  <details class="pp-results">
    <summary>Какво показват дневните сравнения</summary>
    <p>Поне две подходящи пратки · ${count(d.comparable)} дни. Еднакъв престой на третата и четвъртата · ${count(d.tied)} дни.</p>
    <p>Отделни престои · ${count(d.cases)}. Последно сравнение · ${d.last?esc(time.format(new Date(d.last))):"—"}.</p>
    <p>Проверени лично през този екран след включване · ${count(d.checked)}. От тях още същия ден · ${count(d.sameDay)}.</p>
    ${d.outcomes?`<p>От ${count(d.outcomes.total)} поръчки · получени ${count(d.outcomes.delivered)}, върнати ${count(d.outcomes.returned)}, отказани ${count(d.outcomes.refused)}, без потвърден краен статус ${count(d.outcomes.unresolved)}.</p>`:""}
    <p>Сравняваме веднъж дневно. Отчитаме престоя от 5-ия до 7-ия ден. При еднакъв ден използваме разликата при получаване и връщане, когато разходите са известни. Точният срок се проверява при куриера.</p>
    <p>Самото сравнение не доказва допълнителни продажби или печалба.</p>
  </details>`;
}

function today(c,now,expanded){
  return `<div class="pp-today">
    <span><b>Днес</b> · За сравнение ${count(c.eligible)} от ${count(c.total)} пратки</span>
    <span>От тях без надеждна оценка на разходите · ${count(c.unknownCosts)}</span>
    <span>Към ${esc(time.format(new Date(now)))}</span>
  </div>
  ${c.reasons?.length?`<details class="pp-reasons" ${expanded?"open":""}>
    <summary>Защо отпадат останалите пратки</summary>
    <ul>${c.reasons.map(r=>`<li><span>${esc(r.label)}</span><b>${count(r.count)}</b></li>`).join("")}</ul>
  </details>`:""}`;
}

function review(top){
  const rows=(top||[]).filter(r=>Number.isSafeInteger(r.id)&&r.id>0);
  if(!rows.length)return "<p>Към момента няма пратки за проверка на срока.</p>";
  return `<h3>Провери първо срока на тези пратки</h3>
    <p>Сумата показва прогнозната разлика между печалбата при получаване и при връщане. Потвърди точния срок при куриера.</p>
    <ol>${rows.map(r=>`<li>
      <strong>Ден ${count(r.day)} · ${esc(COURIER[r.courier]||r.courier)}</strong>
      <span>${Number.isFinite(r.delta)?`Прогнозна разлика ${eur(r.delta,true)}`:"Без надеждна оценка"}</span>
      <a href="/poruchka/?id=${r.id}" target="_blank" rel="noopener noreferrer">Провери срока ↗</a>
    </li>`).join("")}</ol>`;
}

function content(d,selected,expanded){
  if(!Object.hasOwn(stages,d.stage))throw new Error("Неизвестен статус");
  const heading=`<div class="pp-header"><h2 id="pp-title">Агент 1 · Невзети пратки</h2>
    <span>Само за мен</span><strong>${stages[d.stage]}</strong></div>`;
  if(d.stage==="ready")return heading+setup(d.options,selected);
  const scope=`<div class="pp-scope"><b>${esc(d.scope?.shop)} · ${esc(d.scope?.product)}</b>
    <span>България · ${date(d.start)} – ${date(d.end)} вкл.</span></div>`;
  if(d.stage==="stopped")return heading+scope+"<p>Сравнението е спряно. Не се записват нови данни.</p>";
  const results=summary(d)+(d.current?today(d.current,d.now,expanded):"");
  if(d.stage==="shadow")return heading+scope+results+
    `<div class="pp-actions"><p>До края на теста предложенията са скрити. Списъкът по-долу запазва обичайния си ред.</p>
      <button type="button" class="btn" data-stop>Спри сравнението</button></div>`;
  return heading+scope+results+(d.current?review(d.current.top):"");
}

export function mountPriorities(){
  const guide=document.querySelector(".pw-guide");
  if(!guide)return null;
  const css=document.createElement("link");
  css.rel="stylesheet";
  css.href="/assets/pickup-priorities.css";
  document.head.append(css);
  const panel=document.createElement("section");
  panel.className="pw-priority";
  panel.setAttribute("aria-labelledby","pp-title");
  let version=0,lastRead=null,busy=false,writing=false;
  function clear(){
    version++;
    busy=writing=false;
    panel.inert=false;
    panel.removeAttribute("aria-busy");
    panel.replaceChildren();
    panel.remove();
  }
  function draw(data){
    const select=panel.querySelector("select");
    const showResults=!!panel.querySelector(".pp-results[open]");
    const markup=content(data,select?.value,!!panel.querySelector(".pp-reasons[open]"));
    panel.innerHTML=markup+`<p class="pp-note">Агентът не звъни, не изпраща съобщения и не променя пратки.</p>`;
    if(showResults&&panel.querySelector(".pp-results"))panel.querySelector(".pp-results").open=true;
    if(!panel.isConnected)guide.before(panel);
    const choice=panel.querySelector("select");
    const start=panel.querySelector("[data-start]");
    if(choice&&start){
      const valid=()=>!!choice.value&&data.options.some(item=>item.key===choice.value);
      choice.onchange=()=>{start.disabled=!valid()};
      choice.onchange();
      start.onclick=()=>{if(valid())request({action:"start",key:choice.value})};
    }
    const stop=panel.querySelector("[data-stop]");
    if(stop)stop.onclick=()=>{
      if(!writing&&window.confirm("Да спра ли сравнението? След спиране няма да можеш да го започнеш отново."))request({action:"stop"});
    };
  }
  async function request(body){
    // A user action supersedes a refresh but never another pending write.
    if(writing||(busy&&!body))return;
    const seq=++version;
    busy=true;
    writing=!!body;
    lastRead=Date.now();
    panel.setAttribute("aria-busy","true");
    if(body)panel.inert=true;
    try{
      const data=await api(path,body?{method:"POST",body}:{});
      if(seq===version)draw(data);
    }catch{
      if(seq!==version)return;
      // api() does not expose HTTP status. Never retain a previous user's data after failure.
      clear();
      if(body){
        panel.innerHTML='<p id="pp-title" role="alert">Промяната не е потвърдена. Обнови списъка, за да провериш статуса.</p>';
        guide.before(panel);
      }
    }finally{
      if(seq===version){
        busy=writing=false;
        panel.inert=false;
        panel.removeAttribute("aria-busy");
      }
    }
  }
  // No extra timer. Follow the main page's visibility, dialog and refresh rules.
  function refresh(manual=false){
    if(!manual&&lastRead!==null&&Date.now()-lastRead<interval)return;
    return request();
  }
  window.addEventListener("pagehide",clear);
  window.addEventListener("pageshow",e=>{if(e.persisted)refresh()});
  return {clear,refresh};
}
