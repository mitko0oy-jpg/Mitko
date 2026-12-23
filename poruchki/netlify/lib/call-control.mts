import {agentReady} from "./calls.mts";
import {bad,env,forbidden,HttpError} from "./http.mts";

const singleActions=new Set(["singlePreview","singleConfirm","bookpeekPreview","bookpeekConfirm","bookpeekStop"]);
const operations=new Set(["status","change","inbox","inboxRead","inboxCopy","learning","learningChange","voicePreview","voiceDial",...singleActions]);
export async function callControl(user:{role:string},input:any,send=fetch){
  if(user.role!=="admin" || !agentReady())throw forbidden("Управлението е само за собственик на фирма със свързан агент.");
  if(!input||!operations.has(input.action))throw bad("action","Невалидно действие.");
  const url=(env("AGENT_URL")||"https://mitko-obazhdania.netlify.app").replace(/\/$/,"");
  const res=await send(url+"/api/desk-control",{
    method:"POST",redirect:"error",headers:{authorization:"Bearer "+env("AGENT_TOKEN"),"content-type":"application/json"},
    body:JSON.stringify(input),signal:AbortSignal.timeout(singleActions.has(input.action)?45000:24000)
  }).catch(()=>null);
  const data=await res?.json().catch(()=>null);
  if(!res?.ok || !data?.result || typeof data.result!=="object"){
    if(res && [409,400].includes(res.status) && typeof data?.message==="string")throw new HttpError(res.status,"control",data.message.slice(0,240));
    throw new HttpError(503,"control",input.action==="voiceDial"||input.action==="singleConfirm"||input.action==="bookpeekConfirm"?"Няма потвърждение за набиране. Изчакай, без да повтаряш заявката.":"Няма потвърден отговор от агента. Обнови таблото, за да провериш състоянието.");
  }
  return data.result;
}
