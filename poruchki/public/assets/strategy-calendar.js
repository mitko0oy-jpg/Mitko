import {esc,dayLong,dayLabel,num,eur} from "./app.js";

const time=new Intl.DateTimeFormat("bg-BG",{hour:"2-digit",minute:"2-digit",timeZone:"Europe/Sofia",hourCycle:"h23"});
const dayTitle=new Intl.DateTimeFormat("bg-BG",{weekday:"long",day:"numeric",month:"long",year:"numeric",timeZone:"UTC"});
const clock=iso=>Number.isFinite(Date.parse(iso))?time.format(new Date(iso)):"";
const stamp=d=>new Date(d+"T12:00:00Z");
const topics=[
  ["Данни и поръчки","Свери покупките в Meta с точно свързаните поръчки. Отвори най-скъпата страница без номера.","audit"],
  ["Страница и форма","Провери какво става след клика. Сравни достигнатите форми със записаните контакти и виж дали номерът се запазва.","audit"],
  ["Резервен вариант","При сигнал за умора подготви един вариант с различна снимка или начало на видеото. Запази офертата и аудиторията.","strategy"],
  ["Резултат от теста","При два сравними периода от по три пълни дни свери дела на кликовете и цената за покупка в Meta. При малка извадка изчакай.","strategy"],
  ["Доставка и марж","Свери взетите, върнатите и чакащите пратки. Провери себестойността и действителната доставка.","audit"],
  ["Бюджет и цели","Провери цената на точно свързаната поръчка и резултата при повече връщания. Свери дневните бюджети с тавана.","strategy"],
  ["Седмична равносметка","Запиши коя промяна е измерена, коя още няма достатъчно данни и какво ще оставиш за сравнение.","book"]
];
const focusGroups=[["tracking"],["landing","conversion"],["fatigue"],["traffic","watch","conversion"],["returns"],[],[]];
const priorities=focusGroups.flat();
const links={audit:"Виж диагностиката",strategy:"Виж стратегията",book:"Виж AI паметта"};
function valid(ov){
  return ov?.reviewDates?.length===30&&ov.reviewDates.every(d=>/^\d{4}-\d{2}-\d{2}$/.test(d?.day)&&Number.isFinite(stamp(d.day).getTime()));
}
function eventLabel(slot){
  if(!slot.count)return "Без планиран преглед";
  if(slot.due&&slot.count===1)return "При следващата успешна синхронизация";
  return slot.count===1?"Преглед най-рано в "+clock(slot.first)+" ч":
    num(slot.count)+" възможни прегледа · "+clock(slot.first)+" – "+clock(slot.last)+" ч";
}

// The plan reflects today's evidence. Nothing in it schedules ad writes or assumes a future outcome.
export function calendarTask(ov,i){
  const plan=ov.reviewPlan, day=ov.reviewDates[i];
  const base=(title,text,link="strategy",subject="",measure="")=>({title,text,link,subject,measure});
  if(ov.controls?.stale || !plan || !ov.controls?.ready)
    return base("Провери източниците","Изчакай актуални данни от Meta и магазина преди да оценяваш рекламите.","audit");
  if(!plan.items?.length)
    return base("Провери профила","Няма активни реклами за анализ. Свери избрания профил и последното обновяване.","audit");
  const pending=plan.items.filter(a=>priorities.includes(a.code));
  const reviewIndex=ov.reviewDates.slice(0,i).filter(d=>d.count>0).length;
  // Rotate through the highest-priority unresolved ads on review days.
  const key=i%7, picks=pending.filter(a=>focusGroups[key].includes(a.code));
  const pick=i===0?pending[0]:day.count&&pending.length?pending[reviewIndex%pending.length]:
    picks.length?picks[Math.floor(i/7)%picks.length]:null;
  if(i===29)return base("Равносметка за 30 дни","Сравни разхода, точно свързаните поръчки и доставките с предишните 30 дни. Отдели незавършените пратки и запиши следващия тест.","strategy");
  if(pick){
    const type=focusGroups.findIndex(list=>list.includes(pick.code));
    const metric=pick.test?.variable ? "Променлива за теста · "+pick.test.variable :
      [Number.isFinite(pick.spend)?eur(pick.spend,true)+" разход":"",Number.isFinite(pick.exact)?num(pick.exact)+" точни поръчки":""].filter(Boolean).join(" · ");
    return base(topics[type][0],pick.action,topics[type][2],pick.name,metric);
  }
  if(key===5||day.count){
    const b=plan.budget;
    if(b?.reason)return base("Бюджет и цели",b.reason,"strategy","",
      Number.isFinite(b.daily)&&Number.isFinite(b.cap)?eur(b.daily,true)+" дневен бюджет · "+eur(b.cap,true)+" таван":"");
  }
  if(key===2 && !picks.length)return base("Преглед на визиите","При липса на сигнал за умора запази текущите визии. Свери последните тестове с паметта на профила.","book");
  return base(...topics[key]);
}
function selectedDay(ov,i){
  const task=calendarTask(ov,i), slot=ov.reviewDates[i];
  return `<div class="sc-kicker">${esc(dayTitle.format(stamp(slot.day)))}</div>
    <div class="sc-time">${slot.count?esc(eventLabel(slot)):ov.controls?.review?"Ден за наблюдение":"Ръчен преглед"}</div>
    <h3>${esc(task.title)}</h3>
    ${task.subject?`<strong>${esc(task.subject)}</strong>`:""}
    ${task.measure?`<div class="pd-detail">${esc(task.measure)}</div>`:""}
    <p>${esc(task.text)}</p>`;
}
export function calendarPanel(ov){
  if(!valid(ov))return '<section class="card sc-card"><h2>Календарът не се зареди</h2><p>Обнови данните на профила.</p></section>';
  const dates=ov.reviewDates, first=dates[0].day, last=dates[29].day;
  const offset=(stamp(first).getUTCDay()+6)%7;
  const next=dates.findIndex(d=>d.count>0), reviews=dates.filter(d=>d.count>0).length;
  const task=calendarTask(ov,0);
  return `<section class="card sc-card">
    <div class="pd-heading"><h2>План за 30 дни</h2><span>${esc(dayLabel(first))} ${first.slice(0,4)} – ${esc(dayLabel(last))} ${last.slice(0,4)} · София</span></div>
    <div class="sc-head">
      <span>${next>=0?num(reviews)+" дни с възможен преглед":ov.controls?.review?"Няма предстоящ преглед за периода":"Периодичният преглед е изключен"}</span>
      <div><button class="btn sm" type="button" data-sc-go="0">Днес</button>
      ${next>=0?`<button class="btn sm" type="button" data-sc-go="${next}">Следващ преглед · ${esc(dayLabel(dates[next].day))}</button>`:""}</div>
    </div>
    <div class="sc-layout">
      <div><div class="sc-grid" role="group" aria-label="Избери ден за преглед">
        ${["Пн","Вт","Ср","Чт","Пт","Сб","Нд"].map(x=>`<span aria-hidden="true">${x}</span>`).join("")}
        ${dates.map((d,i)=>`<button type="button" data-sc-day="${i}" aria-pressed="${i===0}" aria-label="${esc(dayLong(d.day)+" · "+eventLabel(d))}" class="${d.count?"sc-review":""}"${i===0?' style="grid-column:'+(offset+1)+'"':""}>
          <b>${Number(d.day.slice(-2))}</b><small>${i===0?"Днес":d.day.endsWith("-01")?esc(dayLabel(d.day).replace(/^1\s*/,"")):d.count?clock(d.first):""}</small>
        </button>`).join("")}
      </div><div class="sc-key"><span></span>Възможен преглед след синхронизация</div></div>
      <div class="sc-detail"><div id="sc-choice" aria-live="polite">${selectedDay(ov,0)}</div>
        <button type="button" id="sc-link" class="pd-link" data-panel="${task.link}">${links[task.link]} →</button></div>
    </div>
    <p class="pd-detail">Дните и задачите се обновяват с данните на профила. Часовете са ориентировъчни. Сумите по реклами са за последните 14 дни. Изборът на дата не променя реклами или бюджети.</p>
  </section>`;
}
export function bindCalendar(ov,root){
  const panel=root.querySelector("#pd-calendar");
  if(!panel||!valid(ov))return;
  const buttons=[...panel.querySelectorAll("[data-sc-day]")];
  const details=panel.querySelector("#sc-choice"),link=panel.querySelector("#sc-link");
  function choose(i,focus){
    if(!buttons[i])return;
    buttons.forEach((b,j)=>b.setAttribute("aria-pressed",String(j===i)));
    details.innerHTML=selectedDay(ov,i);
    link.dataset.panel=calendarTask(ov,i).link;
    link.textContent=links[link.dataset.panel]+" →";
    if(focus)buttons[i].focus({preventScroll:true});
  }
  buttons.forEach((b,i)=>{
    b.onclick=()=>choose(i,false);
    b.onkeydown=e=>{
      const delta={ArrowLeft:-1,ArrowRight:1,ArrowUp:-7,ArrowDown:7}[e.key];
      if(!delta)return;
      e.preventDefault();choose(i+delta,true);
    };
  });
  for(const b of panel.querySelectorAll("[data-sc-go]"))b.onclick=()=>choose(Number(b.dataset.scGo),true);
}
