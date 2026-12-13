// The evidence links reuse the existing call dialog. No dialing or order writes.
export function supervisorView(d, {esc, num, eur, when, rangeLabel, pctTxt, personaName, kinds}) {
  const count = v => num(v || 0);
  const c = d.confirmation;
  const prev = d.previous;
  const open = (r,label) => `<button type="button" class="btn sv-go" data-evidence="${Number(r.id)}">${esc(label)} <span aria-hidden="true">↗</span></button>`;
  const who = r => esc([personaName(r.persona),kinds[r.kind] || "Друго"].join(" · "));
  const ratio = (x,y) => y ? count(x) + " от " + count(y) : "–";
  const first = d.queue[0];
  const top = d.problems[0];
  if (!d.calls) return `<section class="card kc-empty"><b>Няма реални обаждания за избрания период и магазин.</b>Смени периода или магазина. Тестовете са изключени.</section>`;
  const card = (name,n,note) => `<div><div class="small">${esc(name)}</div><strong>${esc(String(n))}</strong><div class="small muted">${esc(note)}</div></div>`;
  const task = r => `<article class="sv-row">
    <div><div class="sv-by">${who(r)} · ${esc(when(r.at))}</div>
    <b>${esc(r.reason)}</b><p>${esc(r.action)}</p></div>${open(r,"Прегледай")}</article>`;
  const problem = (p,i) => {
    const old = prev.problems.find(x=>x.code===p.code)?.n || 0;
    return `<details class="sv-item" ${i ? "" : "open"}><summary>${esc(p.title)}
      <span class="kc-chip ${p.open ? "warn" : "mute"}">${ratio(p.n,d.reviewed)}</span></summary>
      <div class="sv-by">Предишен период · ${prev.reviewed ? ratio(old,prev.reviewed) : "няма оценки"} · За преглед сега · ${count(p.open)}</div>
      ${p.examples.map(x=>`<div class="sv-example">
        <div class="sv-by">${who(x)} · ${esc(when(x.at))}</div>
        ${x.quote ? `<q>${esc(x.quote)}</q>` : ""}
        <p>${esc(x.fix || "Провери смисъла в записа.")}</p>${open(x,"Виж разговора")}
      </div>`).join("")}</details>`;
  };
  const brief = first ? first.action : !d.reviewed ? "Следващата AI оценка ще се появи след обработка на разговор със стенограма." :
    top ? top.examples[0].fix || top.title : "В оценените разговори няма отбелязани грешки.";
  const title = first ? first.reason : top ? `Следи за „${top.title.toLowerCase()}“` : "Няма отворени сигнали";
  return `<div class="sv-wrap stack">
    <section class="card sv-head"><div class="sv-row">
      <div><div class="sv-flag">AI ръководител · ${esc(rangeLabel(d.from,d.to))}</div>
      <h2>${esc(title)}</h2><p>${esc(brief)}</p>
      ${first ? `<div class="sv-by">${who(first)} · ${esc(when(first.at))}</div>` : ""}</div>
      ${first ? open(first,"Отвори първия случай") : ""}
    </div>
    <div class="sv-numbers">
      ${card("За проверка",count(d.open),"неприключени сигнали")}
      ${card("Оценени от AI",ratio(d.reviewed,d.talked),d.talked ? "от проведените разговори" : "няма разговори")}
      ${card("С пропуск",pctTxt(d.issueRate),d.reviewed ? ratio(d.flagged,d.reviewed)+" оценени" : "няма оценки")}
      ${card("Без бъдещи обаждания",count(d.blocked),"отбелязани откази в разговори")}
    </div></section>
    <div class="kc-grid">
      <div class="stack">
        <section class="card"><h2>За лично решение · ${count(d.open)}</h2>
          ${d.open ? `<p class="sv-by">Първо са оплакванията и сигналите за здраве или за лични данни. Отвори разговора и след проверка го отбележи с „Готово“.</p>
            ${d.queue.slice(0,4).map(task).join("")}
            ${d.queue.length>4 ? `<details class="sv-item"><summary>Още ${count(d.queue.length-4)} за преглед</summary>${d.queue.slice(4).map(task).join("")}</details>` : ""}
            ${d.open>d.queue.length ? '<p>Показани са първите 100. Стесни периода за останалите.</p>' : ""}` : '<p class="muted">Всички сигнали за този период са прегледани или няма сигнали.</p>'}
        </section>
        <section class="card"><h2>От потвърждение до доставка</h2>
          <div class="sv-steps">${[["Поръчки за потвърждение",c.orders],["С разговор",c.talked],["Потвърдени от AI",c.confirmed],["Доставени",c.delivered],["Доставени и отбелязани като платени",c.paid]].map(([label,n])=>`<div><div class="row spread"><span>${label}</span><b>${count(n)}</b></div><progress max="${Math.max(c.orders,1)}" value="${n}" aria-label="${label}"></progress></div>`).join("")}</div>
          <p>Стойност на доставените <b>${eur(c.deliveredEur,true)}</b> · с отбелязано плащане <b>${eur(c.paidEur,true)}</b></p>
          <p class="sv-by">Върнати ${count(c.returned)} · отказани или архивирани ${count(c.canceled)} · без краен статус ${count(c.unresolved)}</p>
          <p class="sv-by">Една поръчка се брои веднъж според текущия ѝ статус. Липсваща отметка за плащане не доказва неплащане. ${c.unlinked ? `Изключени са ${count(c.unlinked)} обаждания без валидна връзка с поръчка.` : ""}</p>
        </section>
      </div>
      <section class="card">
        <h2>Какво да подобрим</h2>
        <p class="sv-by">Една и съща грешка се брои веднъж на разговор. AI предлага корекция, която можеш да свериш със записа.</p>
        <div class="sv-note">${esc(rangeLabel(prev.from,prev.to))} · ${prev.reviewed ? `с пропуски ${ratio(prev.flagged,prev.reviewed)} (${pctTxt(prev.issueRate)})` : "няма оценени разговори"}
        ${Math.min(prev.reviewed,d.reviewed)<30 ? "<br>Под 30 оценки в поне един период. Рано е за извод за промяна." : "<br>Сравнявай при близък брой оценки и сходни разговори."}</div>
        ${d.problems.length ? d.problems.map(problem).join("") : `<p class="muted">${d.reviewed ? "Няма регистрирани пропуски." : "Все още няма оценки."}</p>`}
        <p class="sv-by">Уроците за потвърждение и обратна връзка се одобряват в Telegram. Този преглед не променя сценария, не набира номера и не изпраща поръчки.</p>
      </section>
    </div>
    <section class="card"><h2>По агент и задача</h2>
      <div class="scroll"><table class="tbl"><thead><tr><th>Агент</th><th>Задача</th><th class="r">Опити</th><th class="r">Разговори</th><th class="r">С пропуск / оценени</th><th class="r">За проверка</th></tr></thead><tbody>
      ${d.groups.map(g=>`<tr><td>${esc(personaName(g.persona))}</td><td>${esc(kinds[g.kind] || "Друго")}</td><td class="r">${count(g.calls)}</td><td class="r">${count(g.talked)}</td><td class="r">${ratio(g.flagged,g.reviewed)}</td><td class="r">${count(g.open)}</td></tr>`).join("")}
      </tbody></table></div>
      <p>Повторни поръчки със сума · ${ratio(d.repeat,d.feedback)} разговора за обратна връзка. Входящи продажби · ${count(d.inbound)}. Разговори за невзети пратки с последваща доставка · ${ratio(d.pickupDone,d.pickup)}.</p>
      ${d.groups.some(g=>g.strengths.length) ? `<h2>Добри примери</h2>${d.groups.flatMap(g=>g.strengths).slice(0,4).map(x=>`<div class="sv-row"><div><b>${who(x)}</b><p>${esc(x.good)}</p></div>${open(x,"Чуй примера")}</div>`).join("")}` : ""}
    </section>
  </div>`;
}
