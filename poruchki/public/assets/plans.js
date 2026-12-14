import {esc} from "./app.js";

export function catalog(data) {
  const options = data.tiers.map(t=>({level:t.level,extra:0,limit:t.shops,
    label:t.name+" · "+(t.shops==null?"без лимит":t.shops+" магазина")+" · "+t.price+" €/мес."}));
  function name(plan) {
    return plan.legacy ? "Пълен достъп" : options.find(o=>o.level===plan.level)?.label || "—";
  }
  function choices(plan,legacy=false) {
    return (legacy?'<option value="" selected disabled>Пълен достъп</option>':"")+
      options.map((o,i)=>`<option value="${i}"${!legacy && plan?.level===o.level?" selected":""}>${esc(o.label)}</option>`).join("");
  }
  function cards(current) {
    return `<div class="od-plans">${data.tiers.map(t=>`<div class="${!current?.legacy && current?.level===t.level?"current":""}">
      <b>${t.level} · ${esc(t.name)}</b><strong>${t.price} € <small>/ месец</small></strong>
      <b>${t.shops==null?"Без лимит на магазините":"До "+t.shops+" магазина"}</b><small>${t.level>1?"Всичко от „"+esc(data.tiers[t.level-2].name)+"“ плюс ":""}${esc(t.level>1?t.features[0].toLowerCase()+t.features.slice(1):t.features)}.</small>
    </div>`).join("")}</div>
    <p class="muted small">Броим само активните магазини. При спиране на магазин историята му се запазва. В „Макс“ свързваш неограничен брой магазини за 149 € на месец.</p>`;
  }
  function pick(value) {
    const o=value!=="" && options[Number(value)];
    if(!o) throw new Error("Избери план.");
    return {level:o.level,extra:o.extra};
  }
  return {name,choices,cards,pick};
}
