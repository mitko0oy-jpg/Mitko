// The authenticated desk selects a fixed service template for a single order.
// No bulk recipients, arbitrary sender, PII in Blobs, provider text in errors or retries.
import {timingSafeEqual} from "node:crypto";
import {buildQuery, sign} from "./zadarma.mjs";

const headers = {"cache-control":"no-store"};
const reply = (data,status=200) => Response.json(data,{headers,status});
const fail = (error,status=400) => reply({ok:false,error},status);
const validCurrency = c => typeof c==="string" && /^[A-Z]{3}$/.test(c);
const decimal = x => (typeof x==="number" || (typeof x==="string" && /^-?\d+(?:\.\d+)?$/.test(x))) && Number.isFinite(Number(x));
const validText = s => typeof s==="string" && s.length<=280 && s.trim().length>0 &&
  !/[\p{C}\p{Zl}\p{Zp}\/\\@]|(?:https?|tel|sms|mailto):|(?:[\p{L}\p{N}-][.。｡．][\p{L}]{2,})|(?:\d+\.){3}\d+/iu.test(s.normalize("NFKC"));

// Keep the national mobile ranges in sync with OrderDesk sms-markets.mts.
const phones = [
  /^359(?:8[789]\d{7}|98\d{7}|99[69]\d{6}|43[0789]\d{5})$/, // BG
  /^4219(?:0[1-8]\d{6}|09[1-9]\d{5}|1[0124-9]\d{6}|4[0345789]\d{6}|5\d{7})$/, // SK
  /^386(?:(?:[37][01]|4[013]|51|6[489])\d{6}|65(?:[178]\d|5[56]|6[01])\d{4})$/, // SI
  /^36(?:[257]0|3[01])\d{7}$/, // HU
  /^420(?:60[1-8]\d{6}|70[2-5]\d{6}|7060\d{5}|719\d{6}|7[2379]\d{7})$/, // CZ
  /^3859(?:8\d{6}|0[1-9]\d{6}|[12589]\d{7}|7[0679]\d{6}|75(?:[01]\d|44|55|77|9[5679])\d{4})$/, // HR
  /^407(?:020\d{5}|0[013-9]\d{6}|1[0-3]\d{6}|[2-7]\d{7}|8[03-8]\d{6}|9[0-39]\d{6})$/, // RO
  /^30(?:68[5789]\d{7}|69\d{8}|94\d{8})$/, // GR
];
const validNumber = number => typeof number==="string" && phones.some(mobile=>mobile.test(number));
const testText = "OrderDesk: Пробно съобщение. Връзката за SMS работи.";

function ownerNumber(raw) {
  const clean=String(raw||"").replace(/[\s().-]/g,"");
  const number=clean.startsWith("+") || clean.startsWith("00") ? clean.replace(/^(\+|00)/,"") :
    clean.startsWith("359") ? clean : "359"+clean.replace(/^0/,"");
  return phones[0].test(number) ? number : "";
}

function provider({key,secret}, fetchImpl) {
  return async (path,params={},post=false)=>{
    const query=buildQuery(params);
    const auth={Authorization:key+":"+sign(path,query,secret)};
    const request=post
      ? {method:"POST",headers:{...auth,"Content-Type":"application/x-www-form-urlencoded"},body:query}
      : {method:"GET",headers:auth};
    const url="https://api.zadarma.com"+path+(post||!query?"":"?"+query);
    const res=await fetchImpl(url,{...request,redirect:"error",signal:AbortSignal.timeout(post?8000:4000)});
    if(res.status>=500 || res.status===408) throw Error("unavailable");
    const result=await res.json();
    if(!result || typeof result!=="object" || (!res.ok && result.status!=="error")) throw Error("unavailable");
    return result;
  };
}

async function account(api,last4) {
  const [funds,templates]=await Promise.all([
    api("/v1/info/balance/"),
    api("/v1/sms/templates/",{limit:1000}).catch(()=>null)
  ]);
  if(funds.status!=="success" || !validCurrency(funds.currency) || !decimal(funds.balance))return fail("unavailable",503);
  const templateCount=templates?.status!=="error" && Array.isArray(templates?.list) &&
    templates.list.every(c=>Array.isArray(c?.templates)) ? templates.list.reduce((sum,c)=>sum+c.templates.length,0) : null;
  return reply({ok:true,currency:funds.currency,balance:Number(funds.balance),templateCount,last4});
}

function reason(message) {
  if(/template|шаблон/i.test(message))return "template";
  if(/sender|callerid|отправител/i.test(message))return "sender";
  if(/balance|funds|credit|баланс/i.test(message))return "funds";
  return "rejected";
}

// The account also serves the live telephone agent. Keep SMS below its API quota.
async function reserve(store) {
  const key="desk/sms-limit";
  for(let i=0;i<5;i++){
    const cur=await store.getWithMetadata(key,{type:"json"});
    const minute=Math.floor(Date.now()/60000);
    const count=cur?.data?.minute===minute ? cur.data.count+1 : 1;
    if(count>20)return false;
    if((await store.setJSON(key,{minute,count},cur?{onlyIfMatch:cur.etag}:{onlyIfNew:true})).modified)return true;
  }
  return false;
}

function receipt(result,number) {
  const {status,messages,cost,currency,sms_detalization:detail,denied_numbers:denied}=result;
  if(status==="error")return fail(reason(result.message),422);
  if(Array.isArray(denied) && denied.length)return fail(reason(denied[0]?.message),422);
  if(status!=="success" || (denied!=null && !Array.isArray(denied)) || !decimal(messages) ||
    !Number.isInteger(Number(messages)) || Number(messages)<1 || !decimal(cost) || Number(cost)<0 ||
    !validCurrency(currency))return fail("unknown",502);
  if(detail!=null && (!Array.isArray(detail) || !detail.length ||
    detail.some(d=>String(d?.number).replace(/^\+/,"")!==number)))return fail("unknown",502);
  return reply({ok:true,status:"accepted",cost:Number(cost),currency});
}

export async function deskSmsRequest(req,{env,zadarmaConfig,openStore,fetchImpl=fetch}) {
  const key=Buffer.from(env("PLATFORM_TOKEN")||"");
  const auth=/^Bearer ([^\s]+)$/i.exec(req.headers.get("authorization")||"");
  const token=Buffer.from(auth?.[1]||"");
  if(req.method!=="POST"||key.length<32||key.length!==token.length||!timingSafeEqual(key,token))
    return new Response(null,{status:404,headers});
  let claimed=false;
  try {
    if(!/^application\/json(?:;|$)/i.test(req.headers.get("content-type")||"") ||
      Number(req.headers.get("content-length"))>4096)return fail("input");
    const raw=await req.text();
    if(raw.length>4096)return fail("input");
    let body;
    try{body=JSON.parse(raw)}catch{return fail("input")}
    const {op,requestId}=body||{};
    const fields={
      status:["op"], check:["op","number"], send:["op","number","text","requestId"],
      ownerCheck:["op"], ownerTest:["op","requestId"]
    };
    if(typeof op!=="string" || !Object.hasOwn(fields,op) || Object.keys(body).some(k=>!fields[op].includes(k)))
      return fail("input");
    const owner=ownerNumber(env("TEST_PHONE"));
    const number=op==="ownerCheck" || op==="ownerTest" ? owner : body.number;
    const text=op==="ownerTest" ? testText : body.text;
    const sending=op==="send" || op==="ownerTest";
    if((op!=="status" && !validNumber(number)) ||
      (sending && (!validText(text) || typeof requestId!=="string" || !/^[a-f0-9]{64}$/.test(requestId))))return fail("input");
    const config=zadarmaConfig();
    if(!config?.key||!config.secret)return fail("unavailable",503);
    const api=provider(config,fetchImpl);
    if(op==="status")return await account(api,owner.slice(-4));
    const store=sending?openStore():null;
    const claim="desk/sms/"+requestId;
    if(store && await store.get(claim))return fail("duplicate",409);
    if(store && !(await reserve(store)))return fail("busy",429);
    const check=await api("/v1/sms/senderid/",{phones:number});
    if(check.status==="error" || !Array.isArray(check.senders))
      return reason(check.message)==="sender" ? fail("sender",422) : fail("unavailable",503);
    const available=check.senders.some(s=>typeof s==="string" && s.trim());
    if(!sending)return reply({ok:true,available});
    if(!available)return fail("sender",422);
    // Keep the lock even after a timeout. The provider might have accepted the SMS.
    if(!(await store.setJSON(claim,{at:Date.now()},{onlyIfNew:true})).modified)return fail("duplicate",409);
    claimed=true;
    return receipt(await api("/v1/sms/send/",{number,message:text},true),number);
  } catch {
    return claimed ? fail("unknown",502) : fail("unavailable",503);
  }
}
