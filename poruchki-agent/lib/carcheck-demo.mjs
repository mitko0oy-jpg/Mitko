// Fixed owner rehearsal. No customer lookup, custom content or dial target.
import { ALEKSANDRA_VOICES } from "./persona.mjs";

const voice = ALEKSANDRA_VOICES.find(v => v.key === "alexandra");
const first = "Здравейте, обажда се Александра, дигиталният асистент на Кар Чек. С господин Димитров ли разговарям?";
const line = "Обаждам се за поръчката Ви на книгата „Как да си купиш кола“ с приложението. С доставката сумата е четиринайсет евро и осемдесет цента. Избрали сте офис на Еконт „Пловдив Търговска зона“. Потвърждавате ли поръчката?";
const prompt = `Ти си Александра, дигиталният асистент на Кар Чек. Говори на български, на „Вие“, спокойно и естествено. Направи кратка пауза след заглавието и след сумата.
Вече се представи. Изчакай отговор дали говориш с господин Димитров. При „Ало?“ повтори само въпроса за името. Ако е друг човек или моментът е неудобен, извини се и приключи без подробности.
Само след като човекът потвърди самоличността си, кажи точно следното и изчакай:
${line}
Първото „да“ е за името. Изчакай отделно потвърждение след сумата и офиса. При ясно потвърждение кажи „Благодаря Ви! Хубав ден!“ и приключи. При отказ благодари и приключи без да убеждаваш. При неясен отговор попитай веднъж „Да изпратим ли книгата до този офис?“
Само ако те попитат за цената, книгата с приложението струва девет евро и деветдесет цента, доставката е четири евро и деветдесет цента. Плаща се при получаване. Не обещавай срок и не предлагай други продукти.
Това е учебен разговор без реална поръчка. При въпрос за теста бъди откровена. При поискана промяна кажи, че в пробния разговор не се правят промени. Не използвай инструменти за търсене, създаване или промяна на поръчки, не събирай лични данни, не прехвърляй разговора и не уговаряй обаждания.`;

export function carCheckSample() {
  return {
    script: "carcheck-demo", first,
    description: "CarCheck · „Как да си купиш кола“ с приложение. Еконт „Пловдив Търговска зона“. Общо 14,80 € с доставка.",
    variables: {
      order_key: "test", order_number: "примерна поръчка", test: "yes",
      private_voice_test: "yes", persona: "aleksandra", voice_id: voice.id,
    },
  };
}

// Keep this private script independent of customer catalogues and sales rules.
export function carCheckRehearsal(pending) {
  const v = pending.variables;
  if (pending.agentId || v?.order_key !== "test" || v.test !== "yes" ||
      v.private_voice_test !== "yes" || v.campaign || v.persona !== "aleksandra" ||
      v.voice_id !== voice.id) return null;
  return {
    orderKey: "test",
    response: {
      type: "conversation_initiation_client_data",
      dynamic_variables: carCheckSample().variables,
      conversation_config_override: {
        agent: { first_message: first, language: "bg", prompt: { prompt } },
        tts: { voice_id: voice.id },
      },
    },
  };
}
