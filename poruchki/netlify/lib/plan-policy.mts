// Monthly prices in EUR. Keeping missing records separate protects existing installations.
export const tiers = [
  {level:1, name:"Старт", price:19, shops:3, features:"Поръчки, товарителници, печат на етикети и склад"},
  {level:2, name:"Растеж", price:39, shops:5, features:"Табло, незавършени колички, напомняния и клиенти"},
  {level:3, name:"Бизнес", price:79, shops:10, features:"Печалба, счетоводство, фактури и проформи"},
  {level:4, name:"Макс", price:149, shops:null, features:"Реклами, AI асистент, кол център, чат и анализ на посещенията"},
];
// Kept as a zero-cost entry for previously opened clients. No paid add-ons.
export const packages = [{extra:0,price:0}];
export type Selection = {level:number;extra:0;tester?:true};
// A complimentary Max assignment is private to the platform owner. It is
// never a fifth public tier and cannot be submitted as a customer request.
export function validSelection(x:any, allowTest=false): x is Selection {
  return !!x && tiers.some(t=>t.level===x.level) && x.extra===0 &&
    (x.tester===undefined || (allowTest && x.tester===true && x.level===4));
}
export function describePlan(record:any) {
  if(record?.tester===true && validSelection(record,true)) {
    return {level:4,name:"Макс · тестов достъп",legacy:false,extra:0,limit:null,price:0,tester:true};
  }
  const legacy=record==null;
  const previousMax=record?.level===4&&[10,20,30,"custom"].includes(record.extra);
  const tier=tiers[legacy||previousMax ? 3 : validSelection(record)?record.level-1:0];
  return {level:tier.level,name:legacy?"Пълен достъп":tier.name,legacy,extra:0,
    limit:tier.shops,price:legacy?null:tier.price};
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
  if(["leads","sms","klienti","recovery","confirm-link"].includes(section)) return 2;
  if(["acc","invoices"].includes(section)) return 3;
  return 4;
}
