import {sofiaDay} from "./dates.mts";
import {getSetting,tx} from "./db.mts";
import {companyId,cKey} from "./tenant.mts";
import {bad} from "./http.mts";
import {validDay} from "./profit-model.mts";
import {validBook,quote,lookup,cancelSchedule} from "./freight.mts";
const empty=()=>({books:[],rules:[],months:[],overrides:[],revision:0});
export async function freight(){
  return (await getSetting(cKey("freight-v1")))||empty();
}
export async function saveFreight(d:any,who:string){
  if(d.action==="preview"){const conf=await freight();return quote(conf.books.find((v:any)=>v.name===d.book),d);}
  const key=cKey("freight-v1"),audit={who,at:new Date().toISOString()};
  const invalid=()=>bad("freight","Провери договора, датата и параметрите.");
  return tx(async run=>{
    await run("SELECT pg_advisory_xact_lock(hashtext($1))",[key]);
    const [row]=await run("SELECT value FROM settings WHERE key=$1 FOR UPDATE",[key]);
    const conf=row?.value||empty();
    if(d.revision!==conf.revision)throw bad("version","Има нови данни. Презареди преди запис.");
    if(d.action==="books"){
      if(!Array.isArray(d.books)||!d.books.length)throw invalid();
      for(const b of d.books){
        if(!validBook(b)||conf.books.some((v:any)=>v.name===b.name))throw invalid();
        conf.books.push({...b,...audit});
      }
    }else{
      const b=conf.books.find((v:any)=>v.name===d.book);
      if(!b)throw invalid();
      const book=b.name;
      if(d.action==="cancel"){
        if(!cancelSchedule(conf,book,d.from,d.countries,sofiaDay(new Date()),audit))throw invalid();
      }else if(d.action==="rule"){
        if(typeof d.from!=="string"||!validDay(d.from)||d.from<b.start||!Array.isArray(d.countries)||!d.countries.length)throw invalid();
        for(const country of d.countries){
          if(!Object.hasOwn(b.routes,country)||conf.rules.some((r:any)=>r.country===country&&r.from===d.from))throw invalid();
          conf.rules.push({book,country,from:d.from,...audit});
        }
      }else if(d.action==="month"){
        if(!validDay(d.month+"-01")||!Number.isInteger(d.volume)||d.volume<1||d.volume>999999||!(d.fuel==null||Number.isFinite(d.fuel)&&d.fuel>=0&&d.fuel<=100))throw invalid();
        conf.months.push({book,month:d.month,volume:d.volume,fuel:d.fuel,...audit});
      }else if(d.action==="override"){
        const [o]=await run("SELECT o.id FROM orders o JOIN shops s ON s.id=o.shop WHERE s.company_id=$1 AND o.id=$2",[companyId(),d.id]);
        if(!o||!Number.isFinite(d.kg)||d.kg<=0||d.kg>30||!Number.isInteger(d.qty)||d.qty<1||d.qty>10||typeof d.point!=="boolean")throw invalid();
        conf.overrides.push({id:String(o.id),book,kg:d.kg,qty:d.qty,point:d.point,card:d.card===true,sms:d.sms===true,...audit});
      }else throw invalid();
    }
    conf.revision++;
    await run("INSERT INTO settings (key,value,updated_at) VALUES ($1,$2,now()) ON CONFLICT (key) DO UPDATE SET value=excluded.value,updated_at=now()",[key,JSON.stringify(conf)]);
    return conf;
  });
}
export function estimate(conf:any,o:any,sale:any){
  const date=o.sent||o.day,country=sale.country;
  const override=conf.overrides.findLast((x:any)=>x.id===String(o.id));
  const b=override?conf.books.find((v:any)=>v.name===override.book):lookup(conf,country,date);
  if(!b||o.stage==="canceled"||!sale.lines.some((l:any)=>l.kind==="physical"))return null;
  const month=conf.months.findLast((x:any)=>x.book===b.name&&x.month===date.slice(0,7));
  const info={id:String(o.id),number:o.order_no,day:date,country,book:b.name,origin:b.origin,manual:!!override};
  if(date<b.start)return {...info,error:"Преди началото на договора"};
  const qty=override?.qty??sale.lines.filter((l:any)=>l.kind==="physical").reduce((n:number,l:any)=>n+l.qty,0);
  const point=override?.point??["office","automat","locker"].includes(o.delivery?.type);
  const result=quote(b,{country,kg:override?.kg??1,qty,point,amount:sale.gross,volume:month?.volume??1,fuel:month?.fuel,cod:sale.payKind.startsWith("cod"),card:override?.card,sms:override?.sms});
  return {...info,...result,qty,point,kg:override?.kg??1,defaultWeight:!override,defaultVolume:!month,orderDate:!o.sent,actual:o.cost!=null};
}
