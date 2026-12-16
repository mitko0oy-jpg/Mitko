// Shipment cohorts use the recorded dispatch time. Never use order creation as delivery.
const time = (v:unknown) => !v ? NaN : v instanceof Date ? v.getTime() : Date.parse(String(v));
const ready = /готов[ао]? за (?:само|самостоятелно )?получаване|подготвен[ао]? за самопо(?:лучаване|лучение)|пристигна(?:л[ао]?)? (?:е )?в (?:офис|автомат) (?:на |за )?получател|очаква получаване от (?:офис|автомат)|in delivery office|ready for (?:collection|pick.?up)|prepared for self.collect|awaiting.pickup|pripraven. (?:na|k) (?:vyzdvihnut|prevz)|do odbioru|gata de ridicare|átvehető|na voljo za prevzem/i;
export function arrival(o:any) {
  const events=Array.isArray(o.parcel_events)?o.parcel_events:[];
  const stamps=[time(o.office_since)];
  for(const e of events) if(e?.officeArrival===true || ready.test(String(e?.text||""))) stamps.push(time(e?.at));
  return Math.min(...stamps.filter(Number.isFinite));
}
// When the customer got it: the courier's „delivered“ event, when the events carry one (BigArena's are read from the
// courier – the order's delivered_at of an already reported month is kept for the accounts), else delivered_at.
export function deliveredTime(o:any) {
  const events=Array.isArray(o.parcel_events)?o.parcel_events:[];
  for(let i=events.length-1;i>=0;i--) if(events[i]?.delivered===true&&Number.isFinite(time(events[i]?.at))) return time(events[i].at);
  return time(o.delivered_at);
}
export function timings(o:any,now=Date.now()) {
  const start=time(o.sent_at);
  const end=o.stage==="delivered"?deliveredTime(o):NaN;
  const office=arrival(o),ordered=time(o.ordered_at);
  const duration=(a:number,b:number)=>Number.isFinite(a)&&Number.isFinite(b)&&b>a&&b<=now?(b-a)/3600000:null;
  const ok=Number.isFinite(start)&&start<=now&&!(ordered>start);
  return {
    dispatch:ok?duration(ordered,start):null,
    office:ok && !(office>end) && o.delivery_type!=="address" ? duration(start,office):null,
    delivery:ok?duration(start,end):null
  };
}
export function aggregateTime(samples:ReturnType<typeof timings>[],key:"office"|"delivery"|"dispatch"){
  const valid=samples.map(s=>s[key]).filter((n):n is number=>n!==null);
  return {n:valid.length,hours:valid.length?valid.reduce((a,b)=>a+b,0)/valid.length:null};
}
export function taggedCountry(note:unknown) {
  // Explicit tags on imported COD transfers, never guessed from counterparty names or sums.
  const codes=[...String(note||"").toUpperCase().matchAll(/(?:^|\s)(?:#([A-Z]{2})|\[([A-Z]{2})\])(?=\s|$|[.,])/g)].map(m=>m[1]||m[2]);
  return new Set(codes).size===1?codes[0]:"";
}
