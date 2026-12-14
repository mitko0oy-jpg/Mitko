import {esc} from "./app.js";

export function catalog(data,{allowTest=false}={}) {
  const testLabel="Макс · тестов достъп · без лимит · 0 €/мес.";
  const options = data.tiers.map(t=>({level:t.level,extra:0,limit:t.shops,
    label:t.name+" · "+(t.shops==null?"без лимит":t.shops+" магазина")+" · "+t.price+" €/мес."}));
  if(allowTest) options.push({level:4,extra:0,limit:null,tester:true,label:testLabel});
  function name(plan) {
    if(plan.tester) return testLabel;
    return plan.legacy ? "Пълен достъп" : options.find(o=>o.level===plan.level)?.label || "—";
  }
  function choices(plan,legacy=false) {
    return (legacy?'<option value="" selected disabled>Пълен достъп</option>':"")+
      options.map((o,i)=>`<option value="${i}"${!legacy && plan?.level===o.level && !!o.tester===!!plan?.tester?" selected":""}>${esc(o.label)}</option>`).join("");
  }
  function cards(current) {
    if(current?.tester) return `<section class="card stack">
      <h2>Безплатен тест на „Макс“</h2>
      <p>Имаш достъп до всички функции за търговци и неограничен брой магазини. Абонаментът е 0 € и не преминава автоматично към платен план.</p>
      <small>Рекламата, доставките и външните услуги като SMS, телефония и AI се плащат отделно на доставчиците.</small>
    </section>`;
    return `<div class="od-plans">${data.tiers.map(t=>`<div class="${!current?.legacy && current?.level===t.level?"current":""}">
      <b>${t.level} · ${esc(t.name)}</b><strong>${t.price} € <small>/ месец</small></strong>
      <b>${t.shops==null?"Без лимит на магазините":"До "+t.shops+" магазина"}</b><small>${t.level>1?"Всичко от „"+esc(data.tiers[t.level-2].name)+"“ плюс ":""}${esc(t.level>1?t.features[0].toLowerCase()+t.features.slice(1):t.features)}.</small>
    </div>`).join("")}</div>
    <p class="muted small">Броим само активните магазини. При спиране на магазин историята му се запазва. В „Макс“ свързваш неограничен брой магазини за 149 € на месец.</p>`;
  }
  function pick(value) {
    const o=value!=="" && options[Number(value)];
    if(!o) throw new Error("Избери план.");
    return {level:o.level,extra:o.extra,...(o.tester ? {tester:true} : {})};
  }
  return {name,choices,cards,pick};
}
