import {freight,estimate} from "./freight-store.mts";
import {profitSettings} from "./profit.mts";
import { notBlocked } from "./blocked.mts";
import {q,tx,getSetting} from "./db.mts";
import {companyId,cKey} from "./tenant.mts";
import {sofiaDay} from "./dates.mts";
import {bad} from "./http.mts";
import {accSettings,shopAcc,splitOrder} from "./sales.mts";
import {outdated} from "./reliable-read.mts";
import {getRates} from "./fx.mts";
import {allowed,aggregate,validDay,validEdit} from "./profit-model.mts";

async function stores(){
  const [set,rows]=await Promise.all([accSettings(),q("SELECT id,label,domain,currency,region,synced_at,last_error,active FROM shops WHERE active AND company_id=$1 ORDER BY position,id",[companyId()])]);
  const all=rows.map(s=>({id:s.id,label:s.label,domain:s.domain,country:shopAcc(set,s).country,at:s.synced_at,stale:outdated(s)})).filter(allowed);
  return {set,rows,all};
}
export async function board(url:URL,ads:boolean){
  const from=url.searchParams.get("from")||"",to=url.searchParams.get("to")||"",shop=url.searchParams.get("shop")||"";
  if(!validDay(from)||!validDay(to)||from>to||to>sofiaDay(new Date())||Date.parse(to)-Date.parse(from)>92*86400000)throw bad("dates","Избери до 93 дни, най-късно до днес.");
  const {set,rows,all}=await stores();
  const selected=all.filter(s=>!shop||s.id===shop);
  if(shop&&!selected.length)throw bad("shop","Провери магазина.");
  const args=[companyId(),from,to];
  if(ads){
    const [accounts,config,fx]=await Promise.all([q(`SELECT a.id,a.name,a.currency,a.synced_at,a.last_error,count(distinct st.day)::int AS days,sum(st.spend)::float AS amount
      FROM meta_accounts a LEFT JOIN meta_stats st ON st.company_id=a.company_id AND st.account_id=a.id AND st.day BETWEEN $2::date AND $3::date
      WHERE a.company_id=$1 GROUP BY a.id,a.name,a.currency,a.synced_at,a.last_error`,args),getSetting(cKey("ads")),getRates()]);
    const days=1+(Date.parse(to)-Date.parse(from))/86400000;
    const sources=accounts.flatMap(a=>{
      const target=config?.accounts?.[a.id]?.shop;
      if(target && rows.some(r=>r.id===target) && !all.some(r=>r.id===target))return [];
      const mapped=all.some(r=>r.id===target);
      if(shop&&mapped&&target!==shop)return [];
      const rate=a.currency==="EUR"?1:Number(fx.rates[a.currency]);
      return [{label:a.name,at:a.synced_at,stale:outdated(a),days:a.days,mapped,amount:rate>0&&a.amount!=null?a.amount/rate:null}];
    });
    const ready=sources.length>0&&sources.every(a=>a.mapped&&!a.stale&&a.days===days&&a.amount!=null);
    return {sources,days,amount:ready?sources.reduce((v,a)=>v+Number(a.amount),0):null};
  }
  const ids=selected.map(s=>s.id);
  const [orders,links,history,ledger,pricing,conf]=await Promise.all([
    q(`SELECT o.id,o.shop,o.order_no,to_char(o.sent_at AT TIME ZONE 'Europe/Sofia','YYYY-MM-DD') AS sent,o.day::text AS day,o.stage,o.ordered_at,o.delivered_at,o.country,o.items,o.shipping,o.discount,o.total,o.total_eur,o.fx,o.currency,o.payment_method,o.paid,o.courier,o.delivery,o.shipping_name,o.courier_cost::float AS cost
    FROM orders o JOIN shops s ON s.id=o.shop WHERE s.company_id=$1 AND s.active AND o.day BETWEEN $2::date AND $3::date AND o.shop=ANY($4::text[]) AND o.stage NOT IN ('abandoned','duplicate') AND ${notBlocked()}`,[...args,ids]),
    q(`SELECT lower(btrim(l.product)) AS p,CASE WHEN bool_and(coalesce(i.unit_cost,0)>0) THEN sum(l.units*i.unit_cost)::float END AS cost FROM stock_links l JOIN stock_items i ON i.id=l.item_id WHERE i.company_id=$1 GROUP BY 1`,[companyId()]),
    q(`SELECT o.shop,count(*) FILTER(WHERE o.stage='delivered')::int AS taken,count(*) FILTER(WHERE o.stage='returned')::int AS back,count(*)::int AS n,count(*) FILTER(WHERE o.courier_cost>0)::int AS samples,avg(o.courier_cost) FILTER(WHERE o.courier_cost>0)::float AS fee FROM orders o JOIN shops s ON s.id=o.shop WHERE s.company_id=$1 AND o.day >= $2::date - 90 AND o.day < $2::date - 12 AND o.stage IN ('delivered','returned') GROUP BY 1`,[companyId(),from]),
    getSetting<any[]>(cKey("profit-adjust")),profitSettings(),freight()
  ]);
  const sales=orders.map(o=>{
    const sale=splitOrder(o,set,rows.find(s=>s.id===o.shop));
    const vat=!set.vatFrom||o.day.slice(0,7)>=set.vatFrom;
    return {...sale,contract:estimate(conf,o,sale),net:vat?sale.net:sale.gross,vatMissing:vat&&sale.vatMissing,day:o.day,stage:o.stage,cost:o.cost,pricing:pricing.countries[all.find(s=>s.id===o.shop)?.country||""]||null,
      invalid:(!o.items?.length||o.total_eur==null||(o.currency!=="EUR"&&!(Number(o.fx)>0)))};
  });
  const edits=(ledger||[]).filter(e=>ids.includes(e.shop)&&e.day>=from&&e.day<=to).reverse();
  return {all,freight:sales.map(s=>s.contract).filter(Boolean),...aggregate(selected,sales,new Map(links.map(l=>[l.p,l.cost])),history,edits)};
}
export async function adjust(d:any,who:string){
  if(!validEdit(d,sofiaDay(new Date()))||!(await stores()).all.some(s=>s.id===d.shop))throw bad("edit","Провери датата, магазина, сумата и основанието.");
  const key=cKey("profit-adjust");
  return tx(async run=>{
    await run("SELECT pg_advisory_xact_lock(hashtext($1))",[key]);
    const [row]=await run("SELECT value FROM settings WHERE key=$1 FOR UPDATE",[key]);
    const list=row?.value||[];
    const entry={id:d.id,day:d.day,shop:d.shop,amount:d.amount,reason:d.reason.trim()};
    const old=list.find((e:any)=>e.id===d.id);
    if(old && Object.entries(entry).some(([k,v])=>old[k]!==v))throw bad("edit","Вече има запис с този номер. Презареди.");
    if(!old){
      list.push({...entry,who,at:new Date().toISOString()});
      await run("INSERT INTO settings (key,value,updated_at) VALUES ($1,$2,now()) ON CONFLICT (key) DO UPDATE SET value=excluded.value,updated_at=now()",[key,JSON.stringify(list)]);
    }
    return {ok:true};
  });
}
