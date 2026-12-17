// One order and one office stay. Only the agent can resolve its preconfigured
// test destination. Never accept a client phone or free-form lines from the UI.
import { createHmac, timingSafeEqual } from "node:crypto";
import { agentReady } from "./calls.mts";
import { currentRows, phase } from "./pickup-watch.mts";
import { bad, env, forbidden, HttpError } from "./http.mts";

const unavailable = () => new HttpError(409,"pilot","Провери отново статуса при куриера. Тестът изисква активна пратка на ден 5, 6 или 7 без приключен разговор.");
function signature(data:object) {
  return createHmac("sha256", env("AGENT_TOKEN")!).update("test-only/"+JSON.stringify(data)).digest("hex");
}
export async function pilot(input:any, admin:{role:string,id:number}, send=fetch, getRows=currentRows) {
  if(admin.role!=="admin" || !agentReady())throw forbidden("Нужни са администратор и свързан телефонен агент.");
  const demo=input.action==="demoPreview"||input.action==="demoDial";
  const dial=input.action==="testDial"||input.action==="demoDial";
  let order;
  if(demo) {
    if(input.confirm!==dial || ![5,6,7].includes(input.day) ||
        Object.keys(input).some(k=>!["action","day","confirm","expires","permit"].includes(k)))
      throw bad("test","Избери ден от 5 до 7.");
    order={day:input.day};
  }else{
    if(![true,false].includes(input.confirm) || input.confirm!==dial ||
        !["testPreview","testDial"].includes(input.action) || !Number.isSafeInteger(input.id) || input.id<1 ||
        Object.keys(input).some(k=>!["action","id","stay","trackingNo","confirm","expires","permit"].includes(k)))
      throw bad("test","Избери една поръчка за тест.");
    const [row]=await getRows(input.id);
    if(!row || row.since!==input.stay || row.tracking_no!==input.trackingNo || !row.callable ||
        row.manual_only || row.locker || row.pending || row.busy || row.done || row.track_error ||
        !["speedy","econt"].includes(row.courier))throw unavailable();
    const day=phase(row).day;
    if(![5,6,7].includes(day))throw unavailable();
    order={id:input.id,day,since:row.since,trackingNo:row.tracking_no,attempt:row.called_at?2:1};
  }
  const expires=dial?input.expires:Date.now()+240000;
  if(!Number.isSafeInteger(expires)||expires<=Date.now()||expires>Date.now()+240000)
    throw bad("expired","Отвори прегледа отново.");
  const permit=signature({order,expires,user:admin.id});
  if(dial && (typeof input.permit!=="string"||!/^[a-f0-9]{64}$/.test(input.permit)||
      !timingSafeEqual(Buffer.from(input.permit),Buffer.from(permit))))throw forbidden("Прегледай репликите отново.");
  const base=(env("AGENT_URL")||"https://mitko-obazhdania.netlify.app").replace(/\/$/,"");
  const res=await send(base+"/api/pickup-test",{
    method:"POST",redirect:"error",headers:{authorization:"Bearer "+env("AGENT_TOKEN"),"content-type":"application/json"},
    body:JSON.stringify({action:demo?input.action:dial?"dial":"preview",...order}),signal:AbortSignal.timeout(24500)
  }).catch(()=>null);
  const data=await res?.json().catch(()=>null);
  const reason=typeof data?.reason==="string" ? data.reason.slice(0,250) : "";
  const problem=()=>new HttpError(409,"test",dial?"Няма потвърждение за набиране. Изчакай обаждане на тестовия номер. Няма повторно набиране.":"Няма връзка с тестовия режим на Елена. Обнови след малко.");
  if(!res?.ok || data?.ok!==true){
    if(res&&res.status>=400&&res.status<500&&reason)throw bad("pilot",reason);
    throw problem();
  }
  if(dial){
    if(data.started!==true)throw problem();
    return {started:true};
  }
  if(![data.first,data.reminder].every(x=>typeof x==="string"&&x.trim()&&x.length<=600))throw problem();
  const phoneLast4=typeof data.phoneLast4==="string"&&/^\d{4}$/.test(data.phoneLast4)?data.phoneLast4:null;
  const canDial=data.canDial===true&&!!phoneLast4;
  return {first:data.first,reminder:data.reminder,...(data.followUp==="cards"?{followUp:"cards"}:{}),phoneLast4,canDial,reason,...(canDial?{permit,expires}:{})};
}
