// Monthly prices in EUR. Keeping missing records separate protects existing installations.
export const tiers = [
  {level:1, name:"Старт", price:19, shops:3, features:"Поръчки, товарителници, печат на етикети и склад"},
  {level:2, name:"Растеж", price:39, shops:10, features:"Табло, незавършени колички, напомняния и клиенти"},
  {level:3, name:"Бизнес", price:79, shops:25, features:"Печалба, счетоводство, фактури и проформи"},
  {level:4, name:"Макс", price:149, shops:50, features:"Реклами, AI асистент, кол център, чат и анализ на посещенията"},
];
export const packages = [
  {extra:0, price:0}, {extra:10, price:19}, {extra:20, price:35}, {extra:30, price:49},
  {extra:"custom", price:null}
];
export type Selection = {level:number; extra:number|"custom"};
export function validSelection(x:any): x is Selection {
  return !!x && tiers.some(t=>t.level===x.level) &&
    (x.extra===0 || (x.level===4 && packages.some(p=>p.extra===x.extra)));
}
export function describePlan(record:any) {
  const legacy=record==null;
  const pick:Selection = legacy ? {level:4,extra:"custom"} : validSelection(record) ? record : {level:1,extra:0};
  const tier=tiers[pick.level-1];
  const pack=packages.find(p=>p.extra===pick.extra)!;
  return {level:tier.level, name:legacy?"Пълен достъп":tier.name, legacy, extra:pick.extra,
    limit:pick.extra==="custom"?null:tier.shops+pick.extra,
    price:legacy || pack.price===null?null:tier.price+pack.price};
}
export function fits(limit:number|null, count:number) {
  return Number.isSafeInteger(count) && count>=0 && (limit===null || count<=limit);
}

// Privileges are cumulative and never expand a role (e.g. partner / staff).
export function apiLevel(path:string) {
  const [,prefix,section,action,sub] = path.split("/").filter((p,i)=>i===0||p).map(decodeURIComponent);
  if(prefix!=="api") return 4;
  if(section==="orders") return sub==="ai-call"?4:1;
  if(section==="stats") return action==="alerts"?1:2;
  if(["plans","stock","products","waybills","shops","settings","kasa","bigarena","nextlevel","nekorekten"].includes(section)) return 1;
  if(["leads","sms","klienti","recovery"].includes(section)) return 2;
  if(["acc","invoices"].includes(section)) return 3;
  return 4;
}
