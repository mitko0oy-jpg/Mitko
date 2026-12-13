// The model supplies issue, evidence and correction. Numbers and priority are
// computed here, without sending contact or order records to another model.
export const criticalIssues = ["privacy","unconfirmed","unwanted_callback","health_claim","wrong_fact","pushy"];
export const issueNames: Record<string,string> = {
  privacy: "Данни пред друг човек", unconfirmed: "Съмнение за поръчка без съгласие",
  unwanted_callback: "Обаждане без уговорка", health_claim: "Здравно обещание", wrong_fact: "Грешен факт",
  pushy: "Натиск за покупка", missed_step: "Пропусната стъпка", misunderstood: "Неразбран клиент",
  repetition: "Повторения", robotic: "Неестествена реч", too_long: "Дълги реплики", english: "Чужди думи", other: "Друго",
};
const pct = (n:number, all:number) => all ? Math.round(n * 1000 / all) / 10 : null;
const safeIssues = (r:any):any[] => r.talked && Array.isArray(r.review?.issues) ? r.review.issues : [];
const keyOf = (k:string) => Object.hasOwn(issueNames,k) ? k : "other";
const risk = (k:string) => {
  const pos = criticalIssues.indexOf(k);
  return pos < 0 ? 10 : pos;
};
const cash = (n:number) => Math.round(n * 100) / 100;
export function callSupervisor(rows:any[]) {
  const distinct = new Set<string>();
  const linked = new Set<string>(), confirmed = new Map<string,any>(), conversations = new Set<string>();
  const groups = new Map<string,any>(), problems = new Map<string,any>();
  const queue:any[] = [];
  let talked = 0, reviewed = 0, flagged = 0, unlinked = 0, blocked = 0;
  let feedback = 0, repeat = 0, inbound = 0, pickup = 0, pickupDone = 0;
  for (const r of rows) {
    if (r.kind === "test" || distinct.has(String(r.id))) continue;
    distinct.add(String(r.id));
    const key = JSON.stringify([r.kind,r.persona]);
    if (!groups.has(key)) groups.set(key, { persona:r.persona, kind:r.kind, calls:0, talked:0, reviewed:0, flagged:0, open:0, strengths:[] });
    const g = groups.get(key);
    g.calls++;
    const f = r.flags || {};
    const optOut = f.do_not_call || r.outcome === "do_not_call";
    if (optOut) blocked++;
    const example = { id:Number(r.id), at:r.started_at, persona:r.persona, kind:r.kind };
    const seen = new Set<string>();
    if (r.talked) {
      talked++; g.talked++;
      if (r.kind === "feedback") { feedback++; if (r.outcome === "reorder" && Number(r.sale_eur) > 0) repeat++; }
      if (r.kind === "inbound" && Number(r.sale_eur) > 0) inbound++;
      if (r.kind === "pickup") { pickup++; if (r.stage === "delivered") pickupDone++; }
      if (r.review) {
        reviewed++; g.reviewed++;
        for (const i of safeIssues(r)) {
          const code = keyOf(i.kind);
          if (seen.has(code)) continue;
          seen.add(code);
          if (!problems.has(code)) problems.set(code, { code, title:issueNames[code], n:0, open:0, examples:[] });
          const p = problems.get(code);
          p.n++;
          if (r.attention) p.open++;
          if (p.examples.length < 3) p.examples.push({ ...example, fix:i.fix, quote:i.quote });
        }
        if (seen.size) { flagged++; g.flagged++; }
        else if (!r.attention && !g.strengths.length && r.review.good?.[0])
          g.strengths.push({ ...example, good:r.review.good[0] });
      }
    }
    // Never use the original order of a feedback call as proof of a NEW sale.
    if (r.kind === "confirm") {
      if (r.order_id && r.stage && r.stage !== "duplicate") {
        const id = String(r.order_id);
        linked.add(id);
        if (r.talked) {
          conversations.add(id);
          if (r.outcome === "confirmed") confirmed.set(id,r);
        }
      } else unlinked++;
    }
    if (r.attention) {
      g.open++;
      const urgent = f.side_effect || f.complaint || f.health || ["side_effect","complaint"].includes(r.outcome);
      const human = f.needs_human || ["needs_human","unclear_order"].includes(r.outcome);
      const first = [...seen].sort((a,b)=>risk(a)-risk(b))[0];
      const fix = safeIssues(r).find(i=>keyOf(i.kind) === first)?.fix;
      const rank = urgent ? 0 : ["privacy","unconfirmed","unwanted_callback"].includes(first) ? 1 :
        human ? 2 : criticalIssues.includes(first) ? 3 : 4;
      queue.push({ ...example, rank, optOut:!!optOut, reason:r.reason || issueNames[first] || "Провери разговора",
        action: optOut ? "Без повторно набиране. Провери отказа и обработката му." :
          urgent ? "Прегледай лично случая и сигнала. Не предлагай нова покупка." :
          first === "unconfirmed" ? "Свери последната сума, адреса и изричното съгласие преди обработка." :
          human ? "Провери какво е поискал клиентът и какво остава за човек." :
          fix || "Свери оценката със стенограмата и записа." });
    }
  }
  const done = [...confirmed.values()].filter(r=>r.stage==="delivered");
  const paid = done.filter(r=>r.paid === true);
  const returned = [...confirmed.values()].filter(r=>r.stage==="returned").length;
  const canceled = [...confirmed.values()].filter(r=>["canceled","cancelled","archived"].includes(r.stage)).length;
  const top = [...problems.values()].sort((a,b)=>Number(criticalIssues.includes(b.code))-Number(criticalIssues.includes(a.code)) || b.n-a.n || risk(a.code)-risk(b.code));
  queue.sort((a,b)=>a.rank-b.rank || Date.parse(b.at)-Date.parse(a.at));
  return {
    calls:distinct.size, talked, reviewed, flagged, blocked, open:queue.length, coverage:pct(reviewed,talked),
    issueRate:pct(flagged,reviewed), queue:queue.slice(0,100), problems:top,
    groups:[...groups.values()].sort((a,b)=>b.open-a.open || b.talked-a.talked),
    confirmation:{orders:linked.size, talked:conversations.size, confirmed:confirmed.size, unlinked,
      delivered:done.length, paid:paid.length, deliveredEur:cash(done.reduce((n,r)=>n+Number(r.total_eur || 0),0)),
      paidEur:cash(paid.reduce((n,r)=>n+Number(r.total_eur || 0),0)), returned, canceled,
      unresolved:confirmed.size-done.length-returned-canceled, takeRate:pct(done.length,done.length+returned)},
    feedback, repeat, inbound, pickup, pickupDone,
  };
}
