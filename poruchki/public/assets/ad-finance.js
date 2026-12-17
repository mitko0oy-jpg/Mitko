import {esc,eur,num} from "./app.js";

const money=n=>n==null?"—":eur(n,true);
const amount=n=>`<strong class="${n==null?"":n>=0?"ok":"err"}">${money(n)}</strong>`;
const mix=x=>`${num(x.taken)} / ${num(x.returned)} / ${num(x.open)}`;
const table=(heads,rows)=>`<div class="scroll"><table class="tbl"><thead><tr>${heads.map(h=>`<th>${h}</th>`).join("")}</tr></thead><tbody>${rows.join("")}</tbody></table></div>`;
export function financePanel(r,admin=false){
  const f=r.finance;
  if(!f)return '<div class="note">Финансов директор · Липсват данни за този профил. Провери връзката с магазина и разходите в <a href="#pechalba">Печалба</a>.</div>';
  const coverage=`${num(f.orders)} с точен ID на рекламата · ${num(r.totals.orders)} свързани общо в OrderDesk`;
  return `<section class="card stack">
    <div class="row spread"><h2>Финансов директор</h2>${admin?'<a href="/schetovodstvo/#director">Финанси на фирмата ›</a>':""}<a href="#pechalba">Разходи и себестойност ›</a></div>
    <div class="small muted">${coverage} · ${num(f.estimated)} с прогнозна доставка</div>
    ${f.partial?'<div class="note">Проследяването е непълно. Прогнозата за профила е скрита, защото са свързани само част от поръчките или има непотвърдени реклами. Разход за периода <b>'+money(f.spend)+'</b>.</div>':""}
    ${f.unknown?`<div class="note">Непълни данни за стойността, разходите или продукта при ${num(f.unknown)} поръчки. Провери ${f.missing.map(esc).join(", ")}.</div>`:""}
    ${!f.orders&&!f.partial?'<div class="note">Няма поръчки с еднозначен рекламен ID за периода. Провери проследяването преди решение за бюджета.</div>':""}
    ${f.partial||f.forecast==null?"":`<div class="row spread">
      <div>Приключили преди реклама<br><b>${money(f.closed)}</b></div>
      <div>Очаквано от отворени<br><b>${money(f.pending)}</b></div>
      <div>Рекламен разход<br><b>${money(f.spend)}</b></div>
      <div>Прогноза след реклама<br>${amount(f.forecast)}</div>
      ${f.open?`<div>При 10 п.п. по-нисък дял взети<br>${amount(f.stress)}</div>`:""}
    </div>`}
    <div class="muted small">В прогнозата приспадаме рекламата и променливите разходи. За отделна реклама показваме прогноза само при надеждна връзка с поръчките и известни разходи. Фиксираните разходи не са приспаднати.</div>
    <details><summary style="cursor:pointer">Банери и видеа · ${num(f.details.length)} · препоръки без автоматични действия</summary>
      ${table(["Реклама","Взети / върнати / отворени","Разход","Цена на поръчка","Цел","Праг на нула","След реклама¹","Следваща стъпка"],f.details.map(x=>`<tr><td>${esc(x.name)}<br><small>${x.video?"Видео":"Реклама"} · ${esc(x.id)}</small></td><td>${mix(x)}</td><td>${money(x.spend)}</td><td>${money(x.cpa)}</td><td>${money(x.target)}</td><td>${money(x.be)}</td><td>${amount(x.forecast)}</td><td>${esc(x.reason)}</td></tr>`))}
      <p class="small muted">¹ Прогноза в евро. Тире означава липса на надеждни данни. За отворените поръчки използваме дела получени пратки за рекламата с корекция според профила. Целта запазва ${num(r.profit.keep)}% от очаквания марж.</p>
    </details>
    ${f.groups.length?`<details><summary style="cursor:pointer">Допустима цена за поръчка по държава и оферта · ${num(f.groups.length)}</summary>
      ${table(["Пазар и магазин","Водещ продукт","Взети / върнати / отворени","Цел","Праг на нула"],f.groups.map(x=>`<tr><td>${esc(x.country)} · ${esc(x.shop)}</td><td>${esc(x.product)}</td><td>${mix(x)}</td><td>${money(x.target)}</td><td>${money(x.be)}</td></tr>`))}
      <p class="small muted">Всяка поръчка участва веднъж с цялата си стойност при водещия продукт. Праговете са ориентировъчни, особено под 20 приключили поръчки.</p>
    </details>`:""}
  </section>`;
}
