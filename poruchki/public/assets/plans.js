import {esc} from "./app.js";

export function catalog(data) {
  const options = data.tiers.flatMap(t => data.packages.filter(p=>t.level===4 || !p.extra).map(p=>{
    const limit = p.extra==="custom" ? null : t.shops+p.extra;
    const cost = p.price==null ? "по оферта" : (t.price+p.price)+" €/мес.";
    return {level:t.level,extra:p.extra,limit,label:t.name+" · "+(limit===null?"без лимит":limit+" магазина")+" · "+cost};
  }));
  function name(plan) {
    return plan.legacy ? "Пълен достъп" : options.find(o=>o.level===plan.level && o.extra===plan.extra)?.label || "—";
  }
  function choices(plan,legacy=false) {
    return (legacy?'<option value="" selected disabled>Пълен достъп</option>':"")+
      options.map((o,i)=>`<option value="${i}"${!legacy && plan?.level===o.level && plan?.extra===o.extra?" selected":""}>${esc(o.label)}</option>`).join("");
  }
  function cards(current) {
    return `<div class="od-plans">${data.tiers.map(t=>`<div class="${!current?.legacy && current?.level===t.level?"current":""}">
      <b>${t.level} · ${esc(t.name)}</b><strong>${t.price} € <small>/ месец</small></strong>
      <b>До ${t.shops} магазина</b><small>${t.level>1?"Всичко от „"+esc(data.tiers[t.level-2].name)+"“ плюс ":""}${esc(t.level>1?t.features[0].toLowerCase()+t.features.slice(1):t.features)}.</small>
    </div>`).join("")}</div>
    <div class="card"><h2>Над 50 активни магазина</h2>
      <p>Към „Макс“ избери един пакет. Ако ти трябва повече капацитет, можеш да го смениш.</p>
      <div class="row">${data.packages.filter(p=>p.extra).map(p=>`<span class="pill">${p.extra==="custom"?"Без лимит":("+"+p.extra+" · до "+(50+p.extra))} · ${p.price==null?"по оферта":"+"+p.price+" €/мес."}</span>`).join("")}</div>
      <p class="muted small">Броим само активните магазини. При спиране на магазин историята му се запазва. За достъп без лимит договаряме условията според обема на поръчките.</p>
    </div>`;
  }
  function pick(value) {
    const o=value!=="" && options[Number(value)];
    if(!o) throw new Error("Избери план.");
    return {level:o.level,extra:o.extra};
  }
  return {name,choices,cards,pick};
}
