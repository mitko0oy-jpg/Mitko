import Anthropic from "@anthropic-ai/sdk";
import {bad,env,str} from "./http.mts";
import {providers} from "./onboarding.mts";

export function helpQuestion(raw:unknown) {
  const text=str(raw,600);
  if(!text)throw bad("question","Напиши въпрос за настройката.");
  if(/(?:https?:\/\/|www\.|[\w.+-]+@|[\w-]{25,}|\d(?:[\s()-]*\d){7}|(?:api.?key|password|token|парола|ключ|токен)\s*[:=]|bearer\s)/i.test(text))
    throw bad("private","Премахни линковете, ключовете и личните данни от въпроса. Данни за достъп се въвеждат само в защитените полета.");
  return text;
}

const fallback:Record<string,string>={
  site:"Въведи адреса, който виждат клиентите. Ако магазинът е добавен, избери го от списъка.",
  profile:"Избери държавата на купувачите и валутата на цените в магазина. Плащането е това на купувачите, а не абонаментът за OrderDesk.",
  store:"В редактора на ConvertBuilder отвори Website Settings → Applications → API Key. В OrderDesk въведи адреса и потвърди пазара. В стъпката „Свържи ConvertBuilder“ постави ключа само в полето „API ключ на магазина“.",
  choose:"Избери само услугите, които ползваш. BigArena изисква свързан магазин. Можеш да продължиш и без допълнителни услуги.",
  review:"Виж кои услуги чакат достъп. Отвори желаната стъпка от списъка. Приключването не активира реклама, SMS или разговори."
};
const meanings:Record<string,string>={
  configured:"запазена връзка",missing:"няма запазен достъп",restricted:"нужен е допълнителен достъп",
  attention:"изисква проверка",error:"последната проверка е неуспешна"
};
export function completeReply(answer:string,stop:string|null){
  return stop==="end_turn"&&answer.length<=1200&&/[.!?…][»”’"')*]*$/.test(answer)
    && !/https?:\/\/|www\.|[\w-]{30,}|\b(missing|configured|restricted|attention|error)\b/i.test(answer);
}
export async function answerSetup(text:string,step:string,market:string,statuses:Record<string,string>,payment:string){
  const help:Record<string,string>={...fallback,...Object.fromEntries(providers.map(p=>[p.id,p.help]))};
  const subject=[["meta",/facebook|meta|реклам/i],["speedy",/спиди|speedy/i],["econt",/еконт|econt/i],["bigarena",/bigarena|бигарена/i],["nextlevel",/next level/i],["sms",/sms|смс/i],["gmail",/gmail|поща/i],["calls",/обаждан|кол център/i],["store",/convertbuilder|ключ/i]].find(([,re])=>(re as RegExp).test(text))?.[0] as string;
  const topic=subject||(Object.hasOwn(help,step)?step:"site");
  const rule=()=>({answer:statuses[topic]==="restricted"?"Тази услуга изисква допълнителен достъп за фирмата. Можеш да я оставиш за по-късно.":help[topic],ai:false});
  if(!env("ANTHROPIC_API_KEY"))return rule();
  try{
    // Only the explicit question and curated status codes; no form values, orders, URLs or keys.
    const facts=Object.fromEntries(Object.entries(statuses).map(([id,value])=>
      [id,step==="site"&&(id==="store"||id==="bigarena")?"предстои избор на магазин":meanings[value]]));
    const msg=await new Anthropic({maxRetries:0,timeout:17000}).messages.create({
      model:env("ONBOARDING_MODEL")||env("CHAT_MODEL")||"claude-haiku-5-5",max_tokens:1280,
      system:"Помагаш при първоначална настройка на OrderDesk. Отговори на български с две или три кратки, цели изречения. Дай конкретни действия с точните имена на полетата. Не изреждай статуси или кодове. Запазените връзки не са тествани сега. Не искай ключове, пароли или лични данни, не давай URL, не обещавай действия. Не изпълняваш операции. Само ConvertBuilder има автоматичен импорт. Не измисляй бутони. Указания за отделните стъпки "+JSON.stringify(help),
      messages:[{role:"user",content:JSON.stringify({step,market,payment,statuses:facts,question:text})}]
    });
    const answer=msg.content.filter(c=>c.type==="text").map(c=>c.text).join(" ").trim();
    if(completeReply(answer,msg.stop_reason))return {answer,ai:true};
  }catch{ /* Always leave an actionable next step if the model is unavailable. */ }
  return rule();
}
