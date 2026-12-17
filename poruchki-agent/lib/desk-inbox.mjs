// One bounded, company-local inbox. Never put customer transcripts, command
// strings or provider errors in the list. Full conversations live in /calls.
import { createHash, randomUUID } from "node:crypto";

const key = "desk/v1/inbox";
const maxItems = 50;
const json = {type:"json"};
const idPattern = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const problem = (message,status=400) => Object.assign(new Error(message), {status});
const outcomes = [
  ["не иска обаждания","Отказ от обаждания"],["нежелана реакция","Нужна е проверка от колега"],
  ["оплакване","Оплакване"],["иска друг офис или адрес","Поискано пренасочване"],
  ["ще я вземе друг човек","Ще я вземе друг човек"],["вече я е взел","Клиентът казва, че е получена"],
  ["ще я вземе","Ще я вземе"],["не я иска","Отказ от пратката"],
  ["поръча отново","Повторна поръчка"],["може би иска поръчка","Провери заявката"],
  ["не иска сега","Отказ от офертата"],["недоволен","Недоволен клиент"],
  ["още не го ползва","Още не ползва продукта"],["по-късно","Поискано обаждане по-късно"],
  ["зает","Зает телефон"],["да говори с колега","Иска разговор с колега"],
  ["иска колега","Иска разговор с колега"],["иска човек","Иска разговор с колега"],
  ["иска промяна","Иска промяна"],["грешен номер","Грешен номер"],["вдигна друг","Отговори друг човек"],
  ["невалиден телефон","Невалиден телефон"],["грешка при обаждането","Грешка при обаждането"],
  ["гласова поща","Гласова поща"],["не вдиг","Без отговор"],["няма разговор","Няма проведен разговор"],
  ["потвърдена","Потвърдена поръчка"],["отказана","Отказана поръчка"],
  ["поръчка по телефона","Поръчка по телефона"],["пита за пратка","Въпрос за пратка"],
  ["въпрос","Въпрос от клиент"]
];

// Use a closed vocabulary. A message may contain arbitrary text from a
// transcript or an error returned by a provider, even in its first line.
function summary(message) {
  const clean = message.replace(/<blockquote[\s\S]*?<\/blockquote>/giu,"").replace(/<[^>]*>/gu,"");
  const [head="",second=""] = clean.split(/\r?\n/,2);
  const number = head.match(/(?:Невзета пратка(?: \(тест\))?|Урок от разговор) #(\d{1,7})(?=\s|$)/u)?.[1]
    || second.match(/^Поръчка #(\d{1,7})(?=\s|$)/u)?.[1];
  const order = number ? " № "+number : "";
  if (head.includes("вечерна тренировка"))
    return clean.includes("/priema_") ? "Вечерна тренировка · Нов урок за одобрение" : "Вечерната тренировка приключи. Прегледай отчета.";
  if (head.includes("Разговорите на ")) return "Дневен отчет · Прегледай оценките на AI ръководителя.";
  if (head.includes("Урок от разговор")) return "Урок от разговор"+order+(clean.includes("/da_")?" · Ново предложение за преглед":"");
  if (head.includes("Днес звъня пак")) return "Започват уговорените за днес обаждания.";
  if (head.includes("Обратна връзка – готово")) return "Обратна връзка · Кампанията приключи.";
  if (head.includes("Нова поръчка по телефона")) {
    const ref = head.match(/Т\d{4}-[A-F0-9]{4}$/u)?.[0];
    return "Провери новата телефонна поръчка"+(ref?" "+ref:"")+".";
  }
  if (/^(Еду БЕЛ|Здравец) ·/u.test(head))
    return (head.startsWith("Еду БЕЛ")?"Еду БЕЛ":"Здравец")+" · "+
      (head.includes("отново е проверен")&&!head.includes("не могат")?"Каталогът е проверен.":"Провери цените и каталога.");
  if (head.includes("прекъсна, преди клиентът")) return "Прекъснат разговор · Провери следващия опит.";
  const pickup = head.includes("Невзета пратка");
  const kind = pickup?"Невзета пратка":head.includes("Обратна връзка")?"Обратна връзка":
    second.includes("#входящо")?"Входящо обаждане":number?"Поръчка":"Кол център";
  const label = (pickup ? head.split(" – ").at(-1) : head).toLowerCase();
  const outcome = outcomes.find(([word])=>label.includes(word))?.[1] || "Прегледай събитието в обажданията";
  let alert = "";
  if (/Не успях да го запиша в OrderDesk|OrderDesk не отговори/u.test(clean)) alert = "Провери записа в OrderDesk.";
  else if (clean.includes("Товарителницата не се създаде")) alert = "Провери товарителницата.";
  else if (clean.includes("Провери забраната")) alert = "Провери забраната за обаждания.";
  else if (clean.includes("Не му звъним повече")) alert = "Без повече обаждания.";
  else if (/Провери разговора|Спомена (алергия|нежелана)|Обади се –/u.test(clean)) alert = "Нужна е намеса.";
  else if (clean.includes("Няма насрочено обаждане")) alert = "Провери уговорката.";
  else if (clean.includes("Въведи я в OrderDesk.")) alert = "Провери новата поръчка.";
  return (/ТЕСТ|\(тест\)/u.test(head)?"Тест · ":"")+kind+order+" · "+outcome+(alert?" · "+alert:"");
}

function state(data) {
  if (data && !Array.isArray(data.items)) throw problem("Неуспешно зареждане на известията.",503);
  return {copy:data?.copy===true,items:(data?.items || []).slice(0,maxItems)};
}

async function change(store,apply) {
  for (let attempt=0;attempt<12;attempt++) {
    const entry = await store.getWithMetadata(key,json);
    const box = state(entry?.data);
    const result = apply(box);
    if (result.skip) return result;
    const saved = await store.setJSON(key,box,entry?{onlyIfMatch:entry.etag}:{onlyIfNew:true});
    if (saved.modified) return result;
    await new Promise(resolve=>setTimeout(resolve,Math.floor(Math.random()*(attempt+1)*8)));
  }
  throw problem("Известията се промениха. Обнови списъка.",409);
}

// Preserve the boolean contract of scheduled training and do not retry an
// uncertain Telegram delivery. The optional copy contains only the summary.
export async function deskNotify(store,message,forward,now=new Date()) {
  const raw = String(message??"").trim();
  if (!raw) return false;
  const text = summary(raw);
  const fingerprint = createHash("sha256").update(raw).digest("hex");
  try {
    const result = await change(store,box=>{
      if (box.items.some(item=>item.fingerprint===fingerprint && Math.abs(now-Date.parse(item.at))<60_000))
        return {skip:true};
      box.items.unshift({id:randomUUID(),at:now.toISOString(),text,read:false,fingerprint});
      box.items.length = Math.min(maxItems,box.items.length);
      return {copy:box.copy};
    });
    if (result.copy !== true) return true;
  } catch {
    // Never use Telegram as a fallback. Only a committed inbox update can
    // confirm that this notice is new and the owner explicitly enabled copies.
    console.warn("OrderDesk inbox unavailable");
    return false;
  }
  try {
    await forward(text);
  } catch {
    // The OrderDesk delivery succeeded. Retrying could duplicate the copy.
  }
  return true;
}

export async function deskInbox({store},input) {
  const fields = Object.keys(input||{}).sort().join(",");
  if (input?.action==="inbox" && fields==="action") {
    const {copy,items} = state(await store.get(key,json));
    return {copy,unread:items.filter(i=>!i.read).length,items:items.map(({id,at,text,read})=>({id,at,text,read}))};
  }
  if (input?.action==="inboxRead" && fields==="action,id" && typeof input.id==="string" && idPattern.test(input.id)) {
    await change(store,box=>{
      const item = box.items.find(i=>i.id===input.id);
      if (!item) throw problem("Известието вече не е налично. Обнови списъка.",409);
      if (item.read) return {skip:true};
      item.read = true;
      return {};
    });
    return {changed:true};
  }
  if (input?.action==="inboxCopy" && fields==="action,enabled" && typeof input.enabled==="boolean") {
    await change(store,box=>{
      if (box.copy===input.enabled) return {skip:true};
      box.copy=input.enabled;
      return {};
    });
    return {changed:true};
  }
  throw problem("Невалидна заявка за известия.");
}
