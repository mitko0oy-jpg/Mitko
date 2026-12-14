import { reserveShop } from "./plans.mts";
// Setup is separate from fulfilment, campaigns and outbound communication.
// Provider IDs are stable. Add a connector here, its status in snapshot and its handler in connectService.
import { randomBytes } from "node:crypto";
import { cb, cbSite, cbSites, createWebhook, PAGE, type Site } from "./cb.mts";
import { hookOrigin } from "./cb-hooks.mts";
import { MARKETS, shopCountry } from "./countries.mts";
import { getSetting, one, q, setSetting, tx } from "./db.mts";
import { bad, env, str } from "./http.mts";
import { cKey, companyId, ENV_COMPANY } from "./tenant.mts";
import { domainOf, storeTransport } from "./onboarding-site.mts";
import { seal, unseal } from "./secret.mts";
import { upsertOrders } from "./orders.mts";
import { getRates } from "./fx.mts";
import { syncProducts } from "./products.mts";
import { saveBaToken } from "./bigarena.mts";
import { saveCreds, courierInfo } from "./track.mts";
import { nlInfo, saveNl } from "./nextlevel.mts";
import { smsSettings, smsProfile, saveSmsSettings } from "./sms.mts";
import { metaConf, whoAmI, saveToken } from "./meta.mts";
import { syncAccounts } from "./ads.mts";
import { agentReady } from "./calls.mts";
import type { User } from "./auth.mts";

export const providers = [
  {id:"speedy",name:"Спиди",kind:"login",group:"Доставка",href:"/kurieri/",help:"Отвори профила на фирмата в Спиди. Използвай данните за достъп до уеб услугите на куриера. При липса на такива поискай API достъп от обслужващия офис."},
  {id:"econt",name:"Еконт",kind:"login",group:"Доставка",href:"/kurieri/",help:"Въведи потребителя и паролата за интеграция с Еконт. Ако нямаш достъп, поискай го от администратора на фирмения профил в Еконт."},
  {id:"bigarena",name:"BigArena",kind:"token",group:"Доставка",href:"/kurieri/",help:"Избери същия магазин в BigArena. Копирай API токена само за него. Ако не го виждаш, поискай го от екипа на BigArena. Ще проверя достъпа до поръчките без заявка за изпращане."},
  {id:"nextlevel",name:"Next Level",kind:"pair",group:"Доставка",href:"/kurieri/",help:"Поискай App ID и App Secret за интеграция от Next Level. Използвай данните на тази фирма. Ще проверя достъпа до пратките."},
  {id:"meta",name:"Meta Ads",kind:"token",group:"Реклама",href:"/menidzhar/#vruzka",help:"В настройките на бизнес портфолиото в Meta отвори „Системни потребители“ (System users). Избери потребител с достъп до рекламния профил и генерирай токен за приложението. За анализ започни с право за четене на реклами. Няма да включвам управление на кампании."},
  {id:"sms",name:"SMSAPI",kind:"token",group:"Комуникация",href:"/nastroiki/#sms",help:"Отвори API настройките в SMSAPI и копирай токена с достъп до профила. Ще проверя само профила. Автоматичните съобщения се управляват отделно."},
  {id:"gmail",name:"Gmail",kind:"link",group:"Комуникация",href:"/nezavarsheni/#recovery",help:"В „Незавършени“ избери секцията за Gmail. Отвори връзката с Google и провери исканите разрешения. Върни се тук след потвърждение."},
  {id:"calls",name:"AI кол център",kind:"link",group:"Комуникация",href:"/kol-centar/#supervisor",help:"Отвори „AI ръководител“ и пробвай текстовия симулатор. Преди първи разговор провери езика, офертите, телефонния номер, съгласията, часовете и бюджета."}
];
const choices=providers.map(a=>a.id);
export const progressKey=(user:User)=>cKey("onboarding:v1:"+user.id);
export const guideKey=(user:User)=>cKey("onboarding:guide:"+user.id);
export async function entry(user:User) {
  const saved=await getSetting<any>(progressKey(user));
  if(saved)return {start:false,resume:!saved.finished};
  const anyShop=(companyId()===ENV_COMPANY && cbSites().length>0) ||
    !!await one("SELECT 1 FROM shops WHERE company_id=$1 LIMIT 1",[companyId()]);
  if(anyShop)return {start:false,resume:false};
  return {start:true,resume:false,guide:!(await getSetting(guideKey(user)))};
}

const currencies=[...new Set(Object.values(MARKETS).map(m=>m.currency).concat(["USD","GBP"]))];
const safeName=(x:any)=>str(x,70).replace(/[\u0000-\u001f]/g," ").trim();
export function cleanDraft(b:any) {
  const services=choices.filter(id=>Array.isArray(b.services)&&b.services.includes(id));
  const market=Object.hasOwn(MARKETS,b.market)&&typeof b.market==="string"?b.market:"";
  return {
    domain:b.domain?domainOf(b.domain):"", label:safeName(b.label), shop:str(b.shop,20),
    platform:["convertbuilder","shopify","woocommerce","other"].includes(b.platform)?b.platform:"",
    market, currency:currencies.includes(b.currency)?b.currency:MARKETS[market]?.currency||"EUR",
    payment:["both","card","cod"].includes(b.payment)?b.payment:"",
    services, skipped:services.filter(id=>Array.isArray(b.skipped)&&b.skipped.includes(id)),
    step:["site","profile","store","choose","review",...choices].includes(b.step)?b.step:"site",
    finished:b.finished===true
  };
}
async function own(id:string){
  const row=await one("SELECT * FROM shops WHERE id=$1 AND company_id=$2",[id,companyId()]);
  if(!row)throw bad("shop","Избери магазин от тази фирма.");
  return row;
}
export async function saveProgress(user:User,raw:any) {
  const d=cleanDraft(raw);
  if(d.shop){
    const row=await own(d.shop);
    d.domain=row.domain; d.label=row.label; d.currency=row.currency; d.platform=row.platform;
  }
  if(d.finished && d.step!=="review")throw bad("step","Прегледай връзките преди приключване.");
  await setSetting(progressKey(user),d);
  return d;
}

export async function snapshot(user:User) {
  const [shops,ba,cr,nl,meta,sms,mail,accounts,progress]=await Promise.all([
    q(`SELECT s.id,s.domain,s.label,s.active,s.currency,s.region,s.platform,
      (s.hook_id IS NOT NULL AND s.hook_id <> 'unknown') AS hook,s.synced_at,s.last_error IS NOT NULL AS failed,
      s.api_key_sealed IS NOT NULL AS keyed,
      (SELECT count(*)::int FROM orders o WHERE o.shop=s.id) AS orders,
      (SELECT count(*)::int FROM products p WHERE p.shop=s.id AND NOT p.hidden) AS products
      FROM shops s WHERE s.company_id=$1 ORDER BY s.position,s.id`,[companyId()]),
    getSetting<any>(cKey("bigarena")),courierInfo(),nlInfo(),metaConf(),smsSettings(),
    user.owner?getSetting(cKey("recovery_gmail")):null,
    q("SELECT id,name FROM meta_accounts WHERE company_id=$1 ORDER BY name",[companyId()]),
    getSetting(progressKey(user))
  ]);
  const state=(cfg:any)=>!cfg.configured?"missing":cfg.ok===false?"error":"configured";
  const statuses:Record<string,string>={
    speedy:state(cr.speedy),econt:state(cr.econt),nextlevel:state(nl),
    meta:meta?.sealed?(meta.last_error?"error":accounts.length?"configured":"attention"):"missing",
    gmail:!user.owner?"restricted":mail?"configured":"missing",
    calls:agentReady()?"configured":"restricted",sms:sms.token?"configured":"missing"
  };
  return {
    shops:shops.map(s=>({...s,market:shopCountry(s)||(s.region==="bg"?"BG":""),
      keyed:s.keyed||!!(companyId()===ENV_COMPANY&&cbSite(s.id)),
      bigarena:ba?.tokens?.[s.id]?.sealed?(ba.ok===false?"attention":"configured"):"missing"})),
    metaCount:meta?.sealed?accounts.length:0, progress, providers, statuses, currencies,
    markets:Object.entries(MARKETS).map(([id,m])=>({id,name:m.name,lang:m.langName,currency:m.currency})),
    ai:!!env("ANTHROPIC_API_KEY")
  };
}

// A second submit must neither replace a working connection nor launch a second registration.
export async function exclusive<T>(scope:string,fn:()=>Promise<T>) {
  const key=cKey("onboarding_lock:"+scope), lease=randomBytes(12).toString("hex");
  const lock=await one(`INSERT INTO settings (key,value) VALUES ($1,$2::jsonb)
    ON CONFLICT (key) DO UPDATE SET value=excluded.value,updated_at=now()
    WHERE settings.updated_at < now() - interval '100 seconds' RETURNING key`,[key,JSON.stringify(lease)]);
  if(!lock)throw bad("busy","Вече проверявам тази връзка. Изчакай и натисни „Обнови“.");
  try{return await fn();}finally{await q("DELETE FROM settings WHERE key=$1 AND value=$2::jsonb",[key,JSON.stringify(lease)]);}
}

export async function connectService(user:User,b:any) {
  const id=str(b.provider,24);
  const p=providers.find(x=>x.id===id);
  if(!p||p.kind==="link")throw bad("provider","Избери поддържана услуга.");
  return exclusive(id,async()=>{
    const s=await snapshot(user);
    const shop=s.shops.find(x=>x.id===b.shop&&x.active);
    if(id==="bigarena"&&!shop)throw bad("shop","Първо свържи активен магазин.");
    const status=id==="bigarena"?shop.bigarena:s.statuses[id];
    if(status!=="missing")throw bad("existing","Вече има запазена връзка. Промените по нея са в настройките на услугата.");
    const token=str(b.token,2001), name=str(b.login,200), pass=str(b.password,500);
    if(p.kind==="token"?(token.length<8||token.length>2000):(!name||!pass))throw bad("credentials","Попълни данните за достъп.");
    try {
      if(id==="speedy"||id==="econt")await saveCreds(id,{user:name,pass});
      else if(id==="bigarena")await saveBaToken(shop.id,token);
      else if(id==="nextlevel")await saveNl(name,pass);
      else if(id==="meta"){
        const me=await whoAmI(token);
        if(!me?.id||!(await syncAccounts(token)))throw bad("accounts","Не открих достъпен рекламен профил. Провери правата на системния потребител в Meta.");
        await saveToken(token,{id:String(me.id),name:String(me.name||"")});
      }else if(id==="sms"){
        await smsProfile(token);
        const old=await smsSettings();
        if(old.office.on||old.shippedAuto.on||old.reorder.on)throw bad("auto","Има работещи автоматизации. Прегледай ги в Настройки → SMS преди свързване.");
        await saveSmsSettings({token});
      }else throw bad("provider","Услугата не е поддържана.");
    }catch(e:any){
      if(["accounts","auto"].includes(e?.code))throw e;
      throw bad("service","Не успях да потвърдя достъпа до "+p.name+". Провери данните и правата или опитай отново след малко.");
    }
    return {ok:true};
  });
}

// Onboarding imports only the selected store. Do not start the general sync job:
// it also runs mail, SMS, ad automation and unrelated company tasks.
export async function connectShop(b:any, origin:string, transport=storeTransport) {
  return exclusive("store",async()=>{
    const existing=b.shop?await own(str(b.shop,20)):null;
    const d=existing?null:cleanDraft(b);
    if(existing && (!existing.active || existing.platform!=="convertbuilder"))throw bad("shop","Избери активен магазин в ConvertBuilder.");
    if(d&&(!d.market||!d.domain||d.label.length<2||d.platform!=="convertbuilder"))throw bad("profile","Провери името, пазара и платформата на магазина.");
    const domain=domainOf(existing?.domain||d?.domain);
    if(!existing && (cbSites().some(s=>s.domain.toLowerCase()===domain)||await one("SELECT 1 FROM shops WHERE lower(domain)=$1",[domain])))
      throw bad("duplicate","Адресът вече е добавен. Обнови списъка и избери свързания магазин.");
    const preset=existing&&companyId()===ENV_COMPANY?cbSite(existing.id):null;
    if(preset&&domainOf(preset.domain)!==domain)throw bad("host","Адресът е променен. Провери връзката от „Магазини“.");
    const key=existing?(preset?.key|| (existing.api_key_sealed?unseal<string>(existing.api_key_sealed):"")):str(b.key,301);
    if(!key||key.length<8||key.length>300)throw bad("key","Провери API ключа на магазина в ConvertBuilder.");
    const request=await transport(domain).catch(()=>{throw bad("host","Не мога да потвърдя публичния адрес. Провери домейна.");});
    const site:Site={domain,key,request,id:existing?.id||"od"+randomBytes(8).toString("hex"),label:existing?.label||d!.label};
    const now=Math.floor(Date.now()/1000);
    const data=await cb(site,"/orders",{query:{limit:PAGE,skip:0,created_at_min:now-259200,created_at_max:now+60}}).catch(()=>null);
    if(!Array.isArray(data?.items))throw bad("access","Не получих списък с поръчки. Провери адреса и ключа в Website Settings → Applications → API Key.");
    if(!existing&&d){
      const label=shopCountry({label:d.label})===d.market?d.label:d.market+" · "+d.label;
      await tx(async t=>{
        await t("SELECT pg_advisory_xact_lock(hashtext($1))",[domain]);
        if((await t("SELECT 1 FROM shops WHERE lower(domain)=$1",[domain])).length)throw bad("duplicate","Магазинът вече е добавен. Обнови списъка.");
        await reserveShop(t,companyId());
        await t(`INSERT INTO shops(id,label,domain,region,currency,position,company_id,api_key_sealed,platform)
          VALUES ($1,$2,$3,$4,$5,(SELECT coalesce(max(position),0)+1 FROM shops WHERE company_id=$6),$6,$7,'convertbuilder')`,
          [site.id,label,domain,d.market==="BG"?"bg":"abroad",d.currency,companyId(),seal(key)]);
      });
    }
    const warnings:string[]=[];
    const sync=async()=>{
      await upsertOrders({id:site.id,currency:existing?.currency||d!.currency},data.items,await getRates());
      if(data.totalCount>data.items.length)warnings.push("Останалите поръчки ще се заредят с периодичната синхронизация.");
      else await q("UPDATE shops SET synced_at=now(),last_error=NULL,error_at=NULL WHERE id=$1 AND company_id=$2",[site.id,companyId()]);
    };
    const register=async()=>{
      if(existing?.hook_id==="unknown")throw new Error();
      if(existing?.hook_id)return;
      if(!hookOrigin(origin))throw new Error();
      const secret=randomBytes(24).toString("hex");
      const hook=await createWebhook(site,origin+"/api/hooks/cb/"+site.id,secret);
      if(hook?.error||hook?.success===false)throw new Error();
      // Some successful CB responses have no ID. Retain the signing secret and avoid a second POST.
      const hookId=hook?.id||hook?.item?.id||"unknown";
      await q("UPDATE shops SET hook_id=$2,hook_secret=$3,hook_at=now() WHERE id=$1 AND company_id=$4 AND hook_id IS NULL",[site.id,String(hookId),secret,companyId()]);
      if(hookId==="unknown")throw new Error();
    };
    await Promise.all([
      sync().catch(()=>warnings.push("Достъпът работи, но импортът на поръчки чака повторна проверка.")),
      register().catch(()=>warnings.push("Няма потвърждение за незабавни известия. Периодичният импорт остава.")),
      syncProducts(site,Date.now()+6500).catch(()=>warnings.push("Каталогът не се зареди. Ще бъде проверен при следваща синхронизация."))
    ]);
    return {id:site.id,warnings};
  });
}
