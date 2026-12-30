import { notBlocked } from "./blocked.mts";
import {q,getSetting} from "./db.mts";
import {companyId,cKey} from "./tenant.mts";
import {accSettings,companyShops,countryCode,shopAcc,splitOrder} from "./sales.mts";
import {getRates} from "./fx.mts";
import {profitSettings} from "./profit.mts";
import {resolveScope,scopeParts,type Filter} from "./stats.mts";
import {aggregateTime,deliveredTime,timings,taggedCountry} from "./transit.mts";
import {outdated} from "./reliable-read.mts";

const bucket=(code:string)=>({
  code,orders:0,turnover:0,canceled:0,returned:0,open:0,received:0,net:0,cod:0,codCount:0,bank:null as number|null,
  shipping:0,handling:0,other:0,goods:0,adjust:0,ads:null as number|null,estimate:0,sent:0,
  elapsed:[] as number[],samples:[] as ReturnType<typeof timings>[],issues:new Set<string>()
});
const round=(v:number)=>Math.round(v*100)/100;
export async function marketReport(f:Filter,finance:boolean,bank:boolean,abroad:boolean){
  const co=companyId(),data=abroad&&finance;
  // International reporting is by destination. Do not lose foreign shipments from a domestic shop.
  const scope=await resolveScope(abroad?{shop:f.shop,courier:f.courier}:f);
  const params:unknown[]=[f.from,f.to];
  const parts=scopeParts(scope,params);
  const sent="(o.sent_at AT TIME ZONE 'Europe/Sofia')::date";
  const delivered="coalesce(o.delivered_at,CASE WHEN o.parcel_status='delivered' THEN o.parcel_at END)";
  const day="("+delivered+" AT TIME ZONE 'Europe/Sofia')::date";
  const period=(col:string)=>col+" BETWEEN $1::date AND $2::date";
  const [set,shops,orders]=await Promise.all([accSettings(),companyShops(),q(
    `SELECT o.id,o.shop,o.order_no,o.day::text AS day,o.stage,o.ordered_at,o.sent_at,o.office_since,
       ${delivered} AS delivered_at,${sent}::text AS sent_day,${day}::text AS delivered_day,
       o.delivery->>'type' AS delivery_type,o.parcel_events,o.country,
       o.items,o.shipping,o.discount,o.total,o.total_eur::float AS total_eur,o.fx,o.currency,
       o.payment_method,o.paid,o.courier,o.delivery,o.shipping_name,o.courier_cost::float AS cost
       FROM orders o JOIN shops s ON s.id=o.shop WHERE ${parts.join(" AND ")}
       AND o.stage NOT IN ('abandoned','duplicate') AND ${notBlocked()}
       AND ((o.stage='delivered' AND ${period(day)}) OR ${abroad?period("o.day")+" OR ":""}${period(sent)})`,params)]);
  const shopMap=new Map(shops.filter(s=>s.active).map(s=>[s.id,s]));
  const byCountry=new Map<string,ReturnType<typeof bucket>>();
  function pick(code:string) {
    if(!byCountry.has(code))byCountry.set(code,bucket(code));
    return byCountry.get(code)!;
  }
  const inPeriod=(d:string)=>d>=f.from&&d<=f.to;
  const allowed=(code:string)=>!abroad||(code!=="BG"&&(!/^[A-Z]{2}$/.test(f.region||"")||f.region===code));
  const [prices,stock]=await Promise.all([data?profitSettings():null,!data?[]:q(
    `SELECT lower(btrim(l.product)) AS p,CASE WHEN bool_and(coalesce(i.unit_cost,0)>0) THEN sum(l.units*i.unit_cost)::float END AS cost
       FROM stock_links l JOIN stock_items i ON i.id=l.item_id WHERE i.company_id=$1 GROUP BY 1`,[co])]);
  const unit=new Map<string,number|null>(stock.map(l=>[l.p,l.cost]));
  const markets=new Map<string,Set<string>>();
  for(const o of orders){
    const store=shopMap.get(o.shop);
    if(!store)continue;
    const code=countryCode(o.country)||shopAcc(set,store).country||"?";
    if(o.stage!=="canceled"&&inPeriod(o.day)){
      if(!markets.has(o.shop))markets.set(o.shop,new Set());
      markets.get(o.shop)!.add(code);
    }
    if(!allowed(code))continue;
    const sent=["shipped","at_office","delivered","returned"].includes(o.stage);
    const shipped=sent&&inPeriod(o.sent_day),made=inPeriod(o.day),taken=o.stage==="delivered";
    const collected=taken&&inPeriod(o.delivered_day);
    if(!shipped&&!collected&&!(abroad&&made))continue;
    const r=pick(code);
    if(collected){
      const end=deliveredTime(o);
      const age=(end-new Date(o.ordered_at).valueOf())/3600000;
      if(age>0&&Number.isFinite(age)&&end<=Date.now())r.elapsed.push(age);
    }
    if(shipped){r.sent++;r.samples.push(timings(o));}
    if(!abroad)continue;
    if(o.stage==="canceled"){if(made)r.canceled++;continue;}
    const sale=splitOrder(o,set,store);
    if(collected&&sale.payKind.startsWith("cod_")){r.cod+=sale.gross;r.codCount++;}
    if(!made)continue;
    r.orders++;
    r.turnover+=Number(o.total_eur??sale.gross);
    const returned=o.stage==="returned";
    if(returned)r.returned++;
    if(!taken&&!returned)r.open++;
    if(taken)r.received++;
    if(!data)continue;
    if(!o.items?.length||o.total_eur==null||(o.currency!=="EUR"&&!(Number(o.fx)>0)))r.issues.add("Провери продуктите и валутата");
    const physical=sale.lines.filter(l=>l.kind==="physical");
    if(taken){
      const vat=!set.vatFrom||o.day.slice(0,7)>=set.vatFrom;
      if(vat&&sale.vatMissing)r.issues.add("Липсва ставка за ДДС");
      r.net+=vat?sale.net:sale.gross;
      for(const line of physical){
        const price=unit.get(line.name.trim().toLowerCase());
        if(price==null)r.issues.add("Липсва себестойност");
        else r.goods+=price*line.qty;
      }
    }
    const cfg=prices?.countries[code];
    if(!cfg)r.issues.add("Липсват настройки за разходи");
    r.other+=cfg?.other||0;
    if(sent){
      const fee=o.cost??(physical.length?cfg?.ship:0);
      if(fee==null)r.issues.add("Липсва цена за доставка");
      if(o.cost==null&&fee!=null&&physical.length)r.estimate++;
      r.shipping+=fee||0;
      if(physical.length){
        r.handling+=cfg?.fulfil||0;
        if(returned)r.shipping+=cfg?.ret??fee??0;
      }
    }
  }
  let bankOther=0,adsOther=0,bankNoRate=0,adsNoRate=0;
  const bankVisible=data&&bank&&!f.courier&&!f.shop;
  if(data){
    const args=[co,f.from,f.to];
    const [accounts,config,fx,ledger,paid]=await Promise.all([
      f.courier?[]:q(`WITH grouped AS (SELECT st.account_id,coalesce(m.info->>'link','') AS link,sum(st.spend)::float AS amount
       FROM meta_stats st LEFT JOIN meta_objects m ON m.company_id=st.company_id AND m.account_id=st.account_id AND m.id=st.ad_id
       WHERE st.company_id=$1 AND st.day BETWEEN $2::date AND $3::date GROUP BY 1,2),
       coverage AS (SELECT account_id,count(distinct day)::int AS days FROM meta_stats WHERE company_id=$1 AND day BETWEEN $2::date AND $3::date GROUP BY 1)
       SELECT a.id,a.currency,a.synced_at,a.last_error,g.amount,g.link,c.days FROM grouped g JOIN coverage c ON g.account_id=c.account_id
       JOIN meta_accounts a ON a.id=g.account_id AND a.company_id=$1`,args),
      getSetting(cKey("ads")),getRates(),getSetting<any[]>(cKey("profit-adjust")),
      bankVisible?q(`SELECT note,amount::float AS amount,currency FROM acc_bank WHERE company_id=$1 AND day BETWEEN $2::date AND $3::date
         AND category='cod_abroad' AND amount>0`,args):[]]);
    const days=1+(Date.parse(f.to)-Date.parse(f.from))/86400000;
    const shopMarket=(id:string)=>{
      const s=shopMap.get(id);
      if(!s)return "";
      const configured=shopAcc(set,s).country;
      const used=markets.get(id);
      return used&&(!used.has(configured)||used.size!==1)?"":configured;
    };
    const host=(v:string)=>{
      if(!v)return "";
      try{return new URL(/^https?:\/\//i.test(v)?v:"https://"+v).hostname.toLowerCase().replace(/^www\./,"");}
      catch{return "";}
    };
    for(const a of accounts){
      const website=host(a.link);
      const direct=website?shops.filter(s=>s.active&&host(s.domain)===website):[];
      const fallback=config?.accounts?.[a.id]?.shop;
      const id=direct.length===1?direct[0].id:direct.length>1?"":fallback;
      if(f.shop&&f.shop!==id)continue;
      const code=shopMarket(id);
      const rate=a.currency==="EUR"?1:Number(fx.rates[a.currency]);
      if(!(rate>0)||a.amount==null){adsNoRate++;continue;}
      if(!code){adsOther+=a.amount/rate;continue;}
      if(!allowed(code))continue;
      const r=pick(code);
      r.ads=(r.ads??0)+a.amount/rate;
      if(a.days<days||outdated(a))r.issues.add("Непълни или стари данни от Meta");
    }
    if(!f.courier)for(const e of ledger||[]){
      if(!inPeriod(e.day)||f.shop&&e.shop!==f.shop)continue;
      const code=shopMarket(e.shop);
      if(code&&allowed(code))pick(code).adjust+=Number(e.amount);
    }
    for(const b of paid){
      if(b.currency!=="EUR"){bankNoRate++;continue;}
      const code=taggedCountry(b.note);
      if(!code||code==="BG"){bankOther+=b.amount;continue;}
      if(allowed(code)){const r=pick(code);r.bank=(r.bank??0)+b.amount;}
    }
  }
  const rows=[...byCountry.values()].map(({samples,issues,elapsed,...r})=>{
    const time={full:{n:elapsed.length,hours:elapsed.length?elapsed.reduce((a,b)=>a+b,0)/elapsed.length:null},dispatch:aggregateTime(samples,"dispatch"),office:aggregateTime(samples,"office"),delivery:aggregateTime(samples,"delivery")};
    const base={code:r.code,sent:r.sent,time};
    if(!abroad)return base;
    const sales={...base,orders:r.orders,turnover:round(r.turnover),received:r.received,open:r.open,canceled:r.canceled,returned:r.returned,cod:round(r.cod),codCount:r.codCount};
    if(!finance)return sales;
    if(r.ads==null)issues.add(f.courier?"Рекламата не се разпределя по куриер":"Няма разпределена реклама");
    if(adsOther||adsNoRate)issues.add("Има неразпределена реклама за фирмата");
    const cost=r.goods+r.handling+r.shipping+r.other+r.adjust+(r.ads||0);
    return {...sales,bank:r.bank==null?null:round(r.bank),cost:round(cost),profit:round(r.net-cost),issues:[...issues],
      detail:{goods:round(r.goods),handling:round(r.handling),shipping:round(r.shipping),other:round(r.other),estimate:r.estimate,
        net:round(r.net),adjust:round(r.adjust),ads:r.ads==null?null:round(r.ads)}};
  });
  return {rows,finance:data,bankVisible,adsOther:round(adsOther),bankOther:round(bankOther),bankNoRate,adsNoRate};
}
