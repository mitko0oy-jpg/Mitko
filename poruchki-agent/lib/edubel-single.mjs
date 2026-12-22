import {ALEKSANDRA_VOICES} from "./persona.mjs";
const voice=ALEKSANDRA_VOICES.find(v=>v.key==="alexandra");
// One verified, owner-selected order; no arbitrary script, order or destination from dashboard.
export function eduSingleConfirmation(pending){
  const v=pending?.variables;
  if(pending?.script!=="edubel-confirm"||pending.agentId||v?.test!=="no"||v.private_voice_test||v.campaign||
    !/^\d{1,7}$/.test(v.order_number||"")||!/^\d{1,8}$/.test(v.edu_id||"")||!/^order\/[a-z0-9][a-z0-9_.:-]{0,100}\/\d{1,7}$/i.test(v.order_key||"")||v.order_key.split("/").at(-1)!==v.order_number||!/^\d{1,5}\.\d{2}$/.test(v.edu_total||"")||!/^\d{1,5}\.\d{2}$/.test(v.edu_shipping||"")||!v.edu_items||!v.edu_delivery||v.persona!=="aleksandra"||v.voice_id!==voice.id||
    !/^(?:госпожа|господин) [А-Я][а-я]{1,39}(?:-[А-Я][а-я]{1,39})?$/u.test(v.customer_name||""))return null;
  const first=`Здравейте, обажда се Александра, дигиталният асистент на Еду БЕЛ. С ${v.customer_name} ли разговарям?`;
  const sayTotal=v.edu_total.replace(".",",");
  const bundle=v.edu_items.split("; ").at(0)==="Литература + Български език + Математика";
  const items=bundle?"образователни карти по български език, литература и математика":v.edu_items;
  const price=v.order_number==="317"?"четиресет и девет евро и осемдесет цента":sayTotal+" евро";
  const delivery=v.order_number==="317"?"до офис на Спиди, София, Люлин осем":v.edu_delivery;
  const digital=v.edu_digital==="yes"?"Ако и двата отговора са ясни, уточни че включените дигитални материали ще бъдат получени на електронната поща. Назови само записаните материали при въпрос.":"Не споменавай дигитални материали, ако не са включени.";
  const prompt=`Ти си Александра, дигиталният асистент на Еду БЕЛ. Говори на български, на „Вие“, естествено. Вече се представи. Изчакай ясно потвърждение, че говориш с ${v.customer_name}. При друг човек, неяснота или гласова поща не казвай подробности и приключи. Не повтаряй поздрав и не оставяй съобщение.
След потвърждение на самоличността кажи „Обаждам се във връзка с поръчката Ви за ${items}. Общата сума е ${price}, ${v.edu_shipping==="0.00"?"с безплатна доставка":"с включена доставка"}; плащате при получаване. Потвърждавате ли поръчката?“ Изчакай ясно да. След това кажи „Благодаря Ви. Доставката е ${delivery}. Правилно ли е?“ Изчакай изрично потвърждение на офиса. Ако отговорът е неясен, уточни веднъж, без натиск. При отказ или промяна запиши точно и остави на оператор; не обещавай изпращане и не редактирай.
${digital} Не обещавай точен час за имейла и не предлагай добавки. Не искай лични данни за дете, пароли или платежни данни. Не използвай инструменти за поръчки.
Само след ясните потвърждения на поръчката и офиса завърши веднъж, дословно: „Благодаря Ви за поръчката! Днес ще я изпратим. Очаквайте я в следващите един-два дни. Хубав и успешен ден Ви желая и весело посрещане на коледните и новогодишните празници!“ Изчакай края на последната дума преди да приключиш. Не повтаряй пожеланието. Ако клиентът откаже, благодари и приключи без да настояваш. Не уговаряй или обещавай повторно обаждане.`;
  return {orderKey:v.order_key,response:{type:"conversation_initiation_client_data",dynamic_variables:{order_key:v.order_key,order_number:v.order_number,customer_name:v.customer_name,test:"no",persona:"aleksandra",voice_id:voice.id,upsell_kind:"none",edu_id:v.edu_id,edu_items:v.edu_items,edu_total:v.edu_total,edu_shipping:v.edu_shipping,edu_delivery:v.edu_delivery,edu_digital:v.edu_digital},conversation_config_override:{agent:{first_message:first,language:"bg",prompt:{prompt}},tts:{voice_id:voice.id}}}};
}
