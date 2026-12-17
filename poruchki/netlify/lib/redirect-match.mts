// Compare every position in a closed parcel, including free gifts.
export const clean = (x:unknown)=>String(x??"").normalize("NFC").trim().replace(/\s+/g," ").toLowerCase();
export const phoneKey = (x:unknown)=>String(x??"").replace(/\D/g,"").replace(/^(?:00359|359|0)(?=\d{9}$)/,"");
export const nonCash=(o:any)=>o.paid || /card|stripe|карт|paypal|mypos|borica|epay|bank|банк|превод|transfer|iban/.test(clean(o.payment_method));
function basket(items:any[], distinguishGifts=false) {
  const keys=new Map<string,number>(), names=new Set<string>(), lines:string[]=[];
  let valid=Array.isArray(items)&&items.length>0;
  for(const item of Array.isArray(items)?items:[]){
    const name=clean(item?.name), qty=Number(item?.qty), sku=clean(item?.sku);
    if(!name||!Number.isSafeInteger(qty)||qty<1||item?.digital)valid=false;
    const key=JSON.stringify([name,sku,item?.variant??"",item?.options??"",distinguishGifts && Number(item?.total)===0]);
    keys.set(key,(keys.get(key)||0)+qty);
    if(name && Number(item?.total??1)>0)names.add(name);
    if(sku && Number(item?.total??1)>0)names.add("#"+sku);
    lines.push(`${qty} × ${item?.name||"?"}${sku?" · "+sku:""}${Number(item?.total)===0?" (подарък)":""}`);
  }
  return {keys,names,lines,valid};
}
export const pickupBasket = (items:any[]) => basket(items,true);
export function recipientMatch(source:any, target:any, courier:"econt"|"speedy"="econt", distinguishGifts=false) {
  if(!target||target.id==source.id||target.stage!=="new"||target.archived_at||target.canceled_at||target.cb_shipped||target.tracking_no||
    target.parcel_status||target.waybill?.pending||target.waybill?.transferPending||target.region!=="bg"||target.shipVia!==courier||
    !phoneKey(target.phone)||phoneKey(target.phone)===phoneKey(source.phone)||
    (clean(source.email)&&clean(source.email)===clean(target.email)))return null;
  const a=basket(source.items,distinguishGifts), b=basket(target.items,distinguishGifts);
  if(![...a.names].some(k=>b.names.has(k)))return null;
  const exact=a.valid&&b.valid&&a.keys.size===b.keys.size&&[...a.keys].every(([k,n])=>n===b.keys.get(k));
  const reasons:string[]=[];
  const cod=Number(source.waybill?.cod??source.total);
  if(!exact)reasons.push("Разлика в съдържанието или количеството");
  if(nonCash(source)||nonCash(target))reasons.push("Предплатена поръчка или друг начин на плащане");
  if(source.currency!=="EUR"||target.currency!==source.currency||!(cod>0)||Math.round(cod*100)!==Math.round(Number(target.total)*100))reasons.push("Различен наложен платеж или валута");
  if(!target.confirmed_at)reasons.push("Очаква потвърждение");
  const d=target.delivery||{}, office=d.type==="office"||d.type==="automat";
  const address=[target.address,target.address2].filter(Boolean).join(", ");
  if(!clean(target.customer_name)||phoneKey(target.phone).length!==9 ||
     (office?!/^\d{1,12}$/.test(String(d.officeId||"")):d.type!=="address"||!clean(target.city)||!clean(address)))reasons.push("Провери получателя и мястото за доставка");
  if(target.call?.state==="calling"||target.call?.state==="requested")reasons.push("Изчаква се обаждане");
  return {id:Number(target.id),number:target.order_no,name:target.customer_name,shop:target.shop_label,city:target.city,
    destination:office?[d.type==="automat"?"Автомат":"Офис",d.officeId,d.officeName].filter(Boolean).join(" "):[target.zip,target.city,address].filter(Boolean).join(", "),
    total:Number(target.total),currency:target.currency,lines:b.lines,exact,reasons,eligible:!reasons.length,confirmed:!!target.confirmed_at};
}
export function suggestRecipients(source:any,rows:any[]){
  const all=rows.map(t=>recipientMatch(source,t)).filter((m):m is NonNullable<typeof m>=>!!m)
    .sort((a,b)=>Number(b.eligible)-Number(a.eligible)||Number(b.exact)-Number(a.exact)||Number(b.confirmed)-Number(a.confirmed)||a.reasons.length-b.reasons.length);
  return {lines:basket(source.items).lines,cod:Number(source.waybill?.cod??source.total),currency:source.currency,
    eligible:all.filter(m=>m.eligible).length,total:all.length,matches:all};
}
