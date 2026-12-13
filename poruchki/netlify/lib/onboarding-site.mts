// Public homepage only. Pin the verified address for the whole TLS request.
// No cookies, credentials, query strings, third-party redirects or model instructions.
import { lookup } from "node:dns/promises";
import { get } from "node:https";
import { isIPv4 } from "node:net";
import { LANG_COUNTRY, MARKETS, shopCountry } from "./countries.mts";
import { bad } from "./http.mts";

export function domainOf(input: unknown) {
  const invalid = () => bad("domain", "Въведи адреса на магазина, например shop.bg, без потребител, парола или порт.");
  if (typeof input !== "string" || input.length > 500 || /[\\@\s]/.test(input.trim())) throw invalid();
  const raw = input.trim().replace(/^https?:\/\//i, "");
  if (raw.split(/[/?#]/)[0].includes(":")) throw invalid();
  let host: string;
  try { host = new URL("https://" + raw).hostname; } catch { throw invalid(); }
  if (host.length > 253 || !/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(host)
    || /(?:^|\.)(?:local|localhost|internal|lan|home|invalid|test|arpa|onion|example)$/.test(host)) throw invalid();
  return host;
}

export function publicIPv4(ip: string) {
  if (!isIPv4(ip)) return false;
  const [a,b,c] = ip.split(".").map(Number);
  return a > 0 && a < 224 && a !== 10 && a !== 127 &&
    !(a === 100 && b >= 64 && b < 128) && !(a === 169 && b === 254) &&
    !(a === 172 && b >= 16 && b <= 31) && !(a === 192 && (b === 168 || b === 0 || (b === 88 && c === 99))) &&
    !(a === 198 && (b === 18 || b === 19 || (b === 51 && c === 100))) && !(a === 203 && b === 0 && c === 113);
}

export async function resolveStore(domain: string) {
  const addresses = await lookup(domainOf(domain), {family:4, all:true});
  if (!addresses.length || !addresses.every(x => publicIPv4(x.address))) throw bad("host","Нужен е публичен адрес на магазина.");
  return addresses[0].address;
}

async function home(domain: string, redirect = true): Promise<string> {
  const address = await resolveStore(domain);
  const page = await new Promise<{html:string, location?:string}>((resolve,reject) => {
    const req = get({ hostname:domain, path:"/", family:4, agent:false, servername:domain,
      lookup:(_name, _opts, done) => done(null,address,4),
      signal:AbortSignal.timeout(4200), headers:{Accept:"text/html", "User-Agent":"OrderDesk/Setup"} },res=>{
      const end=(html:string,location?:string)=>{resolve({html,location});res.destroy();};
      if (res.statusCode && [301,302,307,308].includes(res.statusCode)) return end("",res.headers.location);
      if (res.statusCode!==200 || !/text\/html/i.test(res.headers["content-type"]||"")) return end("");
      const chunks:Buffer[]=[]; let bytes=0;
      res.on("data",(b:Buffer)=>{
        chunks.push(b); bytes+=b.length;
        if(bytes>=250000)end(Buffer.concat(chunks).subarray(0,250000).toString());
      });
      res.on("error",reject);
      res.on("end",()=>resolve({html:Buffer.concat(chunks).toString()}));
    });
    req.on("error",reject);
  });
  if (redirect && page.location) {
    const target=new URL(page.location,"https://"+domain);
    if(target.protocol==="https:" && !target.port && !target.username && !target.password &&
       target.hostname!==domain && target.hostname.replace(/^www\./,"")===domain.replace(/^www\./,""))
      return home(domainOf(target.hostname),false);
  }
  return page.html;
}

export function detectStore(domain:string,html:string) {
  const title=(html.match(/<title[^>]*>([^<]{1,250})<\/title>/i)?.[1]||"").replace(/\s+/g," ").replace(/&amp;/g,"&").trim().split(/\s[|–—]\s/)[0].slice(0,60);
  const lang=html.match(/<html\b[^>]*\blang=["']([a-z]{2})\b/i)?.[1]?.toLowerCase()||"";
  const market=shopCountry({domain}) || (Object.hasOwn(MARKETS,LANG_COUNTRY[lang]) ? LANG_COUNTRY[lang] : "");
  const platform=/(^|\.)convertbuilder\.com$/.test(domain)||/app-sources\.com|convertbuilder\.com|simvoly\.com/i.test(html)?"convertbuilder":
    /\.myshopify\.com$/.test(domain)||/cdn\.shopify\.com|Shopify\.shop/i.test(html)?"shopify":
    /woocommerce|wc-cart-fragments|wc-block-/i.test(html)?"woocommerce":"";
  const plain=html.replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi," ").replace(/<[^>]*>/g," ");
  const hints=[/спиди|\bspeedy\b/i.test(plain)?"speedy":"",/еконт|\becont\b/i.test(plain)?"econt":"",
    /bigarena/i.test(plain)?"bigarena":"",/connect\.facebook\.net|fbq\s*\(/i.test(html)?"meta":""].filter(Boolean);
  return {domain,title,market,platform,hints,read:!!html};
}

export async function inspectStore(raw:unknown) {
  const domain=domainOf(raw);
  const html=await home(domain).catch(()=>"");
  return detectStore(domain,html);
}

// New connections may only use this store's validated HTTPS host and known API routes.
export async function storeTransport(domain:string):Promise<typeof fetch> {
  const {request}=await import("node:https");
  const ip=await resolveStore(domain);
  return async (url,options={})=>{
    const u=new URL(String(url));
    if(u.origin!=="https://"+domain || !/^\/api\/site\/(orders|products|webhooks)$/.test(u.pathname)) throw bad("host","Невалиден адрес на магазина.");
    return new Promise<Response>((resolve,reject)=>{
      const req=request(u,{method:options.method,agent:false,family:4,servername:domain,
        headers:Object.fromEntries(new Headers(options.headers)),lookup:(_name,_opts,done)=>done(null,ip,4),
        signal:AbortSignal.timeout(8000)},res=>{
        let bytes=0;
        const chunks:Buffer[]=[];
        const fail=()=>{reject(new Error("store response"));res.destroy();};
        if(!res.statusCode || res.statusCode<200 || res.statusCode>=300)return fail();
        res.on("data",(b:Buffer)=>{bytes+=b.length;if(bytes>4000000)fail();else chunks.push(b);});
        res.on("error",reject);
        res.on("end",()=>resolve(new Response(Buffer.concat(chunks))));
      });
      req.on("error",reject);
      req.end(typeof options.body==="string"?options.body:undefined);
    });
  };
}
