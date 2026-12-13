// Support can explain, check and log faults. Changes use the existing, separately authorized setup handlers.
import Anthropic from "@anthropic-ai/sdk";
import type {User} from "./auth.mts";
import {hit,one,q} from "./db.mts";
import {bad,env,forbidden,tooMany} from "./http.mts";
import {companyId,ENV_COMPANY,shopScopeSql} from "./tenant.mts";
import {providers,snapshot} from "./onboarding.mts";
import {completeReply,helpQuestion} from "./onboarding-ai.mts";
import {loadCreds} from "./track.mts";
import {COURIERS} from "./couriers.mts";
import {ba,baToken} from "./bigarena.mts";
import {graph,metaToken} from "./meta.mts";
import {smsSettings,smsProfile} from "./sms.mts";
import {nlCreds,listShipments} from "./nextlevel.mts";
import {cb,cbSite} from "./cb.mts";
import {unseal} from "./secret.mts";
import {domainOf,storeTransport} from "./onboarding-site.mts";
import {pages} from "../../public/assets/guide-pages.js";

const extra:Record<string,string>={
  magazini:"Настройки → Магазини. Провери адреса на магазина и кога за последно са заредени поръчките.",
  kurieri:"Настройки → Куриери. Избери куриер, за да прегледаш връзката и данните за изпращане.",
  nastroiki:"Настройки → Общи настройки. Тук са обновяването на поръчките и проверките за дубликати.",
  potrebiteli:"Настройки → Потребители. Администраторът управлява достъпа на екипа.",
  firmi:"Настройки → Фирми. Собственикът на платформата управлява регистрацията и сигналите за проблеми.",
  menidzhar:"Маркетинг → Рекламен мениджър. Избери рекламен профил и провери периода. В „Настройки“ отвори „Връзка с Meta“ за свързване.",
  reklami:"Маркетинг → Реклами. Виж поръчките по реклама и страница.",
  chat:"Клиенти → Чат. Тук са въпросите от посетителите на сайтовете.",
  fakturi:"Финанси → Фактури. Тук са фактурите и проформите.",
  pechat:"Поръчки → Печат на етикети. Прегледай товарителниците преди печат.",
  nova:"Поръчки → Създай поръчка. Провери получателя, продуктите и сумата, преди да запазиш.",
  laboratoriya:"Маркетинг → Лаборатория. Тук се събират идеи за нови продукти.",
  sms:"Настройки → SMS. Прегледай шаблоните и условията за автоматично изпращане.",
  meta:"Настройки → Връзка с Meta. Провери достъпа до рекламния профил."
};
const screens:Record<string,string>={...Object.fromEntries(pages.map(p=>[p.key,p.path])),
  ...Object.fromEntries(Object.entries(extra).map(([k,v])=>[k,v.split(".")[0]]))};
const issues:Record<string,string>={
  ...Object.fromEntries(providers.map(p=>[p.id,"Непотвърден достъп до "+p.name])),
  repeated:"Повторна грешка при зареждане",server:"Сървърна грешка",script:"Грешка в екрана",sync:"Неуспешен импорт от магазин",
  access:"Няма отговор с поръчки от магазина",config:"Настройката не се зарежда",manual:"Проблем за преглед"
};
const symptoms:Record<string,string>={load:"Зареждане",save:"Запис",missing:"Липсващи данни",wrong:"Неточни данни",button:"Бутон",setup:"Свързване",other:"Друго"};
function symptom(text:string){
  return /бутон|натис|клик/i.test(text)?"button":/запи|запаз/i.test(text)?"save":/липс|няма|виждам|изчез/i.test(text)?"missing":
    /грешн|неточ|разлик|сум/i.test(text)?"wrong":/настро|свър|връз|синхр/i.test(text)?"setup":/зареж|отвар|заби/i.test(text)?"load":"other";
}
// A bounded, deduplicated inbox. No chat text, form contents, URLs, credentials or user identifiers.
async function logIssue(screen:string,kind:string,detail:string,status:number){
  const key=`support:v1:${companyId()}:${screen}:${kind}:${detail}`;
  await q(`INSERT INTO settings (key,value) VALUES ($1,$2::jsonb)
    ON CONFLICT (key) DO UPDATE SET updated_at=clock_timestamp(),
      value=excluded.value || jsonb_build_object('count',coalesce((settings.value->>'count')::int,0)+1)`,
    [key,JSON.stringify({company:companyId(),screen,kind,detail,status,count:1})]);
}
async function inbox(user:User,b:any) {
  if(!user.owner||user.role!=="admin"||user.shops)throw forbidden();
  if(b.action==="resolve"){
    if(typeof b.key!=="string"||!/^support:v1:\d+:[a-z]+:[a-z]+:[a-z]+$/.test(b.key)||!Number.isSafeInteger(b.count))throw bad("report","Невалиден сигнал.");
    const closed=await one(`UPDATE settings SET value=value || '{"resolved":true}'::jsonb
      WHERE key=$1 AND (value->>'count')::int=$2 RETURNING key`,[b.key,b.count]);
    if(!closed)throw bad("report","Сигналът е обновен. Презареди списъка.");
  }
  const rows=await q(`SELECT s.key,s.value,s.updated_at,c.name FROM settings s
    JOIN companies c ON c.id::text=s.value->>'company'
    WHERE s.key LIKE 'support:v1:%' AND s.value->>'resolved' IS NULL ORDER BY s.updated_at DESC LIMIT 100`);
  return {reports:rows.map(({key,value:v,updated_at,name})=>({key,company:name,at:updated_at,count:v.count,
    screen:screens[v.screen],kind:issues[v.kind],detail:symptoms[v.detail],status:v.status}))};
}
const topics:[string,RegExp][]=[
  ["speedy",/спиди|speedy/i],["econt",/еконт|econt/i],["bigarena",/big\s*arena|биг\s*арена/i],["nextlevel",/next\s*level|некст лев/i],
  ["meta",/facebook|фейсбук|meta|мета(?:$|[^а-я])/i],["sms",/sms|смс/i],["gmail",/gmail|джимейл/i],
  ["calls",/кол[ -]?цент|обаждан|телефония|разговор/i],["store",/convert\s*builder|конв[ъе]рт|синхрон|импорт|магазин.{0,14}(?:свър|работ|настро)|(?:свър|настро|добав).{0,22}(?:магазин|сайт)|не (?:идват|влизат|се зареждат) поръч/i],
  ["carts",/количк|незавършен|изоставен/i],["order",/товарителниц|доставка|пратка/i],["orders",/поръч/i],["stock",/склад|налич|сток/i],
  ["clients",/клиент/i],["finance",/печалб|счетовод|разход|ддс/i],["live",/на живо|посетител/i],["journey",/път на|канал/i],
  ["assistant",/настро|интеграц|свърж/i],["dashboard",/табло|оборот/i]
];
const instructions=pages.map(p=>[p.path,p.intro,...p.tips.map(t=>t[0]+". "+t[1])].join(" ")).concat(Object.values(extra));
const statuses:Record<string,string>={missing:"Няма запазена връзка.",configured:"Има запазена връзка. Тя не е тествана сега.",
  error:"Последната проверка е неуспешна.",attention:"Запазеният достъп изисква проверка.",restricted:"Нужен е допълнителен достъп."};
async function reply(question:string,previous:string,screen:string,role:string,context:string) {
  if(!env("ANTHROPIC_API_KEY"))return null;
  try {
    const msg=await new Anthropic({maxRetries:0,timeout:12000}).messages.create({
      model:env("ONBOARDING_MODEL")||env("CHAT_MODEL")||"claude-haiku-5-5",max_tokens:820,
      system:"Ти си поддръжката на OrderDesk. Говори на „ти“ на български с до три кратки, цели изречения, без форматиране. За търсене на поръчка е достатъчен един от посочените критерии. Използвай само описаните функции и точните имена на екраните. При неяснота задай един конкретен въпрос. Не искай лични данни, ключове, пароли или адреси. Не давай URL, код или команди. Нямаш достъп до клиентски данни или инструменти. Не твърди, че си проверил, поправил, променил или изпратил нещо. Проверки и действия се показват отделно. Настройките на връзки са само за администратор. Партньорите виждат само своите поръчки. Само ConvertBuilder има автоматичен импорт. Справочник за OrderDesk: "+instructions.join("\n"),
      messages:[{role:"user",content:JSON.stringify({role,screen,context,previous,question})}]
    });
    const text=msg.content.filter(c=>c.type==="text").map(c=>c.text).join(" ").trim();
    return completeReply(text,msg.stop_reason)?text:null;
  }catch{return null;}
}

// Probe exactly one owned, active site via the same pinned transport as onboarding. Never import or write.
export async function testShop(id:string,transport=storeTransport){
  const row=await one("SELECT id,domain,api_key_sealed FROM shops WHERE id=$1 AND company_id=$2 AND active AND platform='convertbuilder'",[id,companyId()]);
  if(!row)throw bad("shop","Избери активен магазин на тази фирма.");
  const preset=companyId()===ENV_COMPANY?cbSite(id):null;
  try{
    const domain=domainOf(row.domain);
    if(preset&&domainOf(preset.domain)!==domain)return false;
    const key=preset?.key||(row.api_key_sealed?unseal<string>(row.api_key_sealed):"");
    if(!key)return false;
    const result=await cb({id,domain,key,label:"",request:await transport(domain)},"/orders",{query:{limit:1,skip:0},timeoutMs:5500});
    return Array.isArray(result?.items);
  }catch{return false;}
}
// Every check uses an existing tenant-scoped read. Only a boolean leaves this function.
async function checkProvider(id:string,shop?:string){
  const read=async()=>{
    if(id==="econt"||id==="speedy"){
      const login=(await loadCreds())[id];
      if(!login)return false;
      await COURIERS[id].check(login);
    }else if(id==="bigarena"&&shop){
      const token=await baToken(shop);
      if(!token)return false;
      await ba(token,"orders",{per_page:1},5500);
    }else if(id==="meta"){
      const token=await metaToken();
      if(!token)return false;
      return !!(await graph(token,"GET","me",{fields:"id"},5500))?.id;
    }else if(id==="sms"){
      const token=(await smsSettings()).token;
      if(!token)return false;
      await smsProfile(token);
    }else if(id==="nextlevel"){
      const creds=await nlCreds(),day=new Date().toISOString().slice(0,10);
      if(!creds)return false;
      await listShipments(creds,day,day,Date.now());
    }else return false;
    return true;
  };
  let timer:ReturnType<typeof setTimeout>|undefined;
  try {
    return await Promise.race([read().catch(()=>false),new Promise<boolean>(resolve=>{timer=setTimeout(()=>resolve(false),7000);})]);
  } finally {clearTimeout(timer);}
}
function safeQuestion(raw:unknown) {
  const question=helpQuestion(raw);
  if(/(?:парол[а-я]*|токен[а-я]*|ключ[а-я]*|password|token|secret|api.?key)\s*(?:ми\s*)?(?:е\s+|[:=]\s*|\s+)(?=\S*[a-zA-Z0-9])\S{5,}|[A-Za-z0-9_=-]{18,}/i.test(question))
    throw bad("private","Премахни данните за достъп от въпроса.");
  return question;
}

export async function support(user:User,b:any) {
  if(!await hit("support:"+user.company+":"+user.id,40,600))throw tooMany();
  if(b.action==="reports"||b.action==="resolve")return inbox(user,b);
  if(!["ask","report","probe","warehouse"].includes(b.action))throw bad("action","Непозната заявка.");
  const admin=user.role==="admin"&&!user.shops;
  const screen=user.role==="partner"?"poruchki":typeof b.screen==="string"&&Object.hasOwn(screens,b.screen)?b.screen:"tablo";
  if(b.action==="report"){
    const detail=typeof b.detail==="string"&&Object.hasOwn(symptoms,b.detail)?b.detail:"other";
    await logIssue(screen,"manual",detail,0);
    return {logged:true};
  }
  if(b.action!=="ask"&&!admin)throw forbidden();
  const question=b.action==="ask"?safeQuestion(b.question):"Провери връзката с магазина.";
  const previous=b.previous?safeQuestion(b.previous):"";
  const detail=symptom(question);
  const guess=(s:string)=>topics.find(([,r])=>r.test(s))?.[0];
  const subject=b.action==="warehouse"?"bigarena":b.action==="probe"?"store":guess(question)||(!/този екран|тази страница/i.test(question)&&guess(previous))||
    ({magazini:"store",meta:"meta",sms:"sms"} as Record<string,string>)[screen]||"";
  const provider=providers.find(p=>p.id===subject);
  const page=pages.find(p=>p.id===subject)||pages.find(p=>p.key===screen);
  const suspect=b.action!=="ask"||/греш|бъг|проблем|провери(?:те)?(?:$|[\s!.,?])|проверка|не мог|немог|не (?:ми |се |го )?(?:работ|зареж|виж|став|отвар|влиз|идва|показ|запис|запаз|излиз|отговар|синхрон)|липс|заби|изчез|счуп|error|bug|fail|прекъс|блокир/i.test(question);
  const activeStore=subject==="store"||(!provider&&suspect&&["poruchki","magazini","asistent","tablo"].includes(screen));
  const evidence=["repeated","script","server","recovered","network","ok","denied"].includes(b.check)?b.check:"";
  const status=Number.isInteger(b.status)&&b.status>=500&&b.status<=599?b.status:0;
  let issue=["repeated","script","server"].includes(evidence)?evidence:"";
  const checks:string[]=[];
  if(suspect||evidence&&evidence!=="ok"){
    await one("SELECT 1 FROM shops s WHERE s.company_id=$1"+shopScopeSql("s.id")+" LIMIT 1",[companyId()]);
    checks.push("Сесията е активна. Базата отговаря.");
    const messages:Record<string,string>={ok:"Проверената заявка на екрана работи.",recovered:"Заявката вече работи. Обнови екрана, ако данните още липсват.",
      repeated:"Зареждането се провали и при повторен опит.",server:"Има скорошна сървърна грешка. Операцията не е повторена.",
      script:"Браузърът засече грешка на екрана.",network:"Проверката на екрана не завърши. Провери интернет връзката.",
      denied:"Няма достъп до проверената функция."};
    if(evidence)checks.push(messages[evidence]);
  }
  let action:any=null;
  let context=extra[screen]||"";
  if(page)context=[page.path,page.intro,...page.tips.map(t=>t[0]+". "+t[1])].join(" ");
  if(provider)context=provider.help;
  if(provider||activeStore||subject==="assistant"){
    if(!admin)context="Само администраторът на фирмата може да настройва връзки.";
    else{
      const data=await snapshot(user).catch(()=>null);
      if(!data){
        checks.push("Настройките на фирмата не се заредиха.");
        issue||="config";
      }else{
        const list=data.shops.filter(s=>s.active&&(subject==="bigarena"||s.platform==="convertbuilder"));
        const selected=b.shop?list.find(s=>s.id===b.shop):list.length===1?list[0]:null;
        if((b.shop||b.action!=="ask")&&!selected)throw bad("shop","Избери активен магазин от тази фирма.");
        const shops=list.map(s=>({id:s.id,label:s.label,linked:s.bigarena!=="missing"}));
        if(provider){
          const state=provider.id==="bigarena"?selected?.bigarena:data.statuses[provider.id];
          if(suspect&&state&&state!=="missing"&&state!=="restricted"&&provider.kind!=="link"){
            const verified=await checkProvider(provider.id,selected?.id);
            checks.push(provider.name+(verified?" · Услугата потвърди достъпа.":" · Не успях да потвърдя достъпа при проверката."));
            if(!verified)issue||=provider.id;
          }else if(state)checks.push(provider.name+" · "+statuses[state]);
          if(provider.id==="bigarena"&&!shops.length)action={kind:"setup"};
          else if(provider.id==="bigarena"&&suspect&&!selected)action={kind:"choose",warehouse:true,shops};
          else if(provider.kind==="link"||state&&state!=="missing")action=state==="restricted"?null:{kind:"link",href:provider.href,label:provider.name};
          else action={kind:provider.kind,provider:provider.id,label:provider.name,shops:provider.id==="bigarena"?shops:[]};
        }else if(activeStore){
          if(!list.length){
            checks.push("Не открих активен магазин в ConvertBuilder.");
            action={kind:"setup"};
          }else if(!selected){
            action={kind:"choose",shops};
            checks.push("Избери магазин, за да проверя достъпа до поръчките.");
          }else if(!selected.keyed){
            checks.push("Няма запазен ключ за този магазин.");
            action={kind:"link",href:"/magazini/",label:"Магазини"};
          }else if(suspect){
            const online=await testShop(selected.id);
            checks.push(online?"Магазинът отговори на заявката за поръчки.":"Не получих поръчки при проверката на връзката.");
            if(!online)issue||="access";
            if(selected.failed){checks.push("Последният импорт е неуспешен.");issue||="sync";}
            if(!selected.hook)checks.push("Няма потвърдена връзка за незабавни известия.");
            action=online?{kind:"repair",id:selected.id,label:selected.label}:{kind:"link",href:"/magazini/",label:"Магазини"};
          }else action={kind:"choose",shops};
          context="От Настройки → AI асистент за настройка свържи ConvertBuilder. За съществуващ магазин първо провери връзката с него.";
        }else action={kind:"setup"};
      }
    }
  }
  if(issue)await logIssue(screen,issue,detail,status);
  // Diagnostics are reported from measured results, never from generated text.
  const guide=((provider&&provider.id!=="calls")||subject==="store")?"assistant":page?.id||"";
  if(suspect||issue||(evidence&&evidence!=="ok")){
    let answer="Проверката приключи. Ако проблемът продължава, опиши кое действие не се получава.";
    if(evidence==="ok")answer="Екранът отговори при проверката. Ако още има проблем, кажи кой бутон натисна и какво очакваше да се случи.";
    if(provider)answer=admin?provider.help:"Настройките на услугите са достъпни за администратора на фирмата.";
    if(action?.kind==="link")answer="Прегледай настройките в „"+action.label+"“.";
    if(action?.kind==="choose")answer="За кой магазин да проверя връзката?";
    if(action?.kind==="setup")answer="Първо свържи магазина от асистента за настройка.";
    if(action?.kind==="repair")answer="Има достъп до поръчките. Ако липсват данни, можеш да обновиш избрания магазин оттук.";
    if(evidence==="denied")answer="Провери с администратора какви права има профилът ти.";
    if(evidence==="network")answer="Не получих резултат от проверката на екрана. Опитай пак след малко.";
    if(evidence==="recovered")answer="Повторната заявка беше успешна.";
    if(issue)answer=issue==="sync"&&action?.kind==="repair"?"Импортът е прекъснал. Можеш да го повториш за този магазин.":
      ["script","server","repeated","config"].includes(issue)?"Засечена е техническа грешка. Запази въведените данни, преди да опиташ отново.":
      "Достъпът не е потвърден. Провери настройките и правата за свързване.";
    return {answer,ai:false,diagnosis:true,checks,action,logged:!!issue,detail,guide,suspect};
  }
  const ai=await hit("support-ai:"+user.company,100,600)?
    await reply(question,previous,screens[screen],user.role,context):null;
  const fallback=context||"Опиши на кой екран си и какво се случва при натискане на бутона.";
  return {answer:ai||fallback,ai:!!ai,checks,action,logged:false,detail,guide,suspect};
}
