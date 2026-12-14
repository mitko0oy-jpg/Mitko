export function validDay(day:string) {
  return /^20\d\d-\d\d-\d\d$/.test(day) && Number.isFinite(Date.parse(day)) && new Date(day).toISOString().slice(0,10)===day;
}
export function allowed(s:any) {
  return s.country!=="PL" && !/(^|[. _-])pl($|[. _-])|полша|poland|polska/i.test([s.id,s.label,s.domain].join(" "));
}
export function validEdit(d:any,today:string) {
  return typeof d?.day==="string" && validDay(d.day) && d.day<=today &&
    typeof d.amount==="number" && Number.isFinite(d.amount) && !!d.amount && Math.abs(d.amount)<=1000000 &&
    Math.abs(d.amount*100-Math.round(d.amount*100))<1e-7 &&
    typeof d.reason==="string" && d.reason.trim().length>=3 && d.reason.length<=180 &&
    typeof d.id==="string" && /^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(d.id);
}
export function aggregate(shops:any[],orders:any[],costs:Map<string,number>,history:any[],edits:any[]){
  const days=new Map<string,number>(), missing=new Set<string>(), issues=new Set<string>();
  const byShop=shops.map(s=>({...s,count:0,gross:0,delivered:0,pending:0,returned:0,canceled:0}));
  const index=new Map(byShop.map(s=>[s.id,s]));
  const hist=new Map(history.map(h=>[h.shop,h]));
  if(!shops.length) issues.add("Няма активен магазин");
  if(shops.some(s=>s.stale))issues.add("Провери връзката с магазините");
  let gross=0,delivered=0,net=0,goods=0,fees=0,expected=0,pending=0,estimatedFees=0;
  let incomplete=false;
  for(const o of orders){
    const s=index.get(o.shop);
    if(!s)continue;
    if(o.stage==="canceled"){s.canceled++;continue;}
    const h=hist.get(o.shop);
    s.count++; s.gross+=o.gross; gross+=o.gross;
    days.set(o.day,(days.get(o.day)||0)+o.gross);
    const done=o.stage==="delivered",cancel=o.stage==="canceled",back=o.stage==="returned";
    s[done?"delivered":cancel?"canceled":back?"returned":"pending"]++;
    const physical=o.lines.some((l:any)=>l.kind==="physical");
    const price=o.pricing;
    if(o.contract){
      const f=o.contract;
      if(f.error||(!f.actual&&f.missingFuel)){
        issues.add((f.error||"Провери горивната добавка")+" · "+s.label);
        incomplete=true;
      }else{
        const returned=back?1:done?0:h?.n?h.back/h.n:0;
        fees+=f.packing+(o.cost??(f.shipping+f.fee*(1-returned)))+f.reverse*returned+(price?.other??0);
        estimatedFees++;
      }
    }else{
    if(price===null&&!cancel)issues.add("Задай разходи по държава · "+s.label);
    if(price&&!cancel)fees+=price.other+(physical?price.fulfil:0);
    let shipping=o.cost;
    if(shipping!=null)fees+=shipping;
    else if(!cancel && physical && price?.ship!=null){shipping=price.ship;fees+=shipping;estimatedFees++;}
    else if(!cancel && (back||o.lines.some((l:any)=>l.kind==="physical"))){
      if(h?.fee>0 && h.samples>=10){shipping=h.fee;fees+=shipping;estimatedFees++;}
      else {issues.add("Липсва цена за доставка · "+s.label);incomplete=true;}
    }
    if(physical&&!cancel&&price)fees+=(price.ret??shipping??0)*(back?1:done?0:h?.n?h.back/h.n:0);
    }
    if(cancel||back)continue;
    if(done){delivered+=o.gross;net+=o.net;}else pending++;
    if(o.vatMissing)issues.add("Провери ДДС · "+s.label);
    if(o.invalid)issues.add("Провери сумата и валутата · "+s.label);
    let cost=0;
    for(const l of o.lines){
      if(l.kind!=="physical")continue;
      const c=costs.get(l.name.trim().toLowerCase());
      if(c==null || !(c>0))missing.add(l.name);
      else cost+=c*l.qty;
    }
    if(done)goods+=cost;
    else if(h?.n>=10)expected+=(o.net-cost)*h.taken/h.n;
    else issues.add("Под 10 приключени поръчки · "+s.label);
  }
  if(missing.size)issues.add("Провери себестойността в склада");
  fees=Math.round((fees+1e-9)*100)/100;
  const extra=edits.reduce((v,e)=>v+e.amount,0);
  return {byShop,days:Array.from(days).sort(),gross,delivered,net,goods,fees:incomplete?null:fees,estimatedFees,pending,extra,
    beforeAds:issues.size?null:net-goods+expected-fees-extra,issues:[...issues],missing:[...missing],edits};
}
