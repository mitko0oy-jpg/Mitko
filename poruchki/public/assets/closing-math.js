// Outgoing movements are already signed in cashMonth.
export const netCash=c=>Math.round((c.in+c.out)*100)/100;
export function invoiceHints(item,bank){
  const parts=s=>String(s||"").toLowerCase().match(/[\p{L}\d]+/gu)||[];
  const filename=parts(item.name),sender=parts(item.from);
  const hits=[];
  for(const b of bank){
    const number=parts(b.entry_doc).join("");
    const exact=number.length>=5&&filename.join("").includes(number);
    const vendor=parts(b.party).filter(x=>x.length>=4&&!["еоод","оод","ltd","limited","payment","плащане","europe","ireland","card","company"].includes(x));
    if(exact||vendor.some(x=>sender.includes(x)||filename.includes(x)))hits.push({b,exact});
  }
  return hits.sort((a,b)=>Number(b.exact)-Number(a.exact));
}
