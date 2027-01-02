// Owner Studio. Pure and deterministic: no network requests, no platform access.
// The material supplied by the owner is data, never executable instructions.
// All strings are plain text. Clients must use textContent, never innerHTML.
const LANGUAGE = {BG:"български", SK:"словашки", SI:"словенски", HR:"хърватски", HU:"унгарски", CZ:"чешки"};
const DAY = 86400000;

const copy = {
  edubel: {
    product: "Карти по БЕЛ за 7. клас",
    topic: "Пълен или кратък член?",
    frames: {
      BG: ["„Учителят“ или „учителя“?", "Вчера видях ___ пред училището.", "Видях учителя. Него видях.", "Учителят влезе. Кой влезе? Той.", "Виж картите на EDU BEL."],
      SK: ["Po bulharsky „учителят“ alebo „учителя“?", "Вчера видях ___ пред училището.", "Vidím jeho. Preto píšeme „учителя“.", "Kto vošiel? On. Учителят влезе.", "Pozri si kartičky EDU BEL."],
      SI: ["Kako zapišemo po bolgarsko? „Учителят“ ali „учителя“?", "Вчера видях ___ пред училището.", "Vidim njega. Zato napišemo „учителя“.", "Kdo je vstopil? On. Учителят влезе.", "Oglej si kartice EDU BEL."],
      HR: ["Kako se piše na bugarskom? „Учителят“ ili „учителя“?", "Вчера видях ___ пред училището.", "Vidim njega. Zato pišemo „учителя“.", "Tko je ušao? On. Учителят влезе.", "Pogledaj kartice EDU BEL."],
      HU: ["Bolgárul „учителят“ vagy „учителя“?", "Вчера видях ___ пред училището.", "Őt láttam. A helyes alak „учителя“.", "Ki jött be? Ő. Учителят влезе.", "Nézd meg az EDU BEL kártyáit!"],
      CZ: ["Bulharsky „учителят“, nebo „учителя“?", "Вчера видях ___ пред училището.", "Vidím jeho. Proto píšeme „учителя“.", "Kdo vešel? On. Учителят влезе.", "Prohlédni si kartičky EDU BEL."],
    },
    visuals: [
      "Покажи двете форми една до друга. Закрий отговора на картата.",
      "Остави празно място в изречението и дай време за избор.",
      "Подчертай „учителя“ и свържи думата с „него“.",
      "Покажи второто изречение и огради „-ят“.",
      "Обърни картата и покажи кутията на бюрото.",
    ],
    guide: ["Попълни липсващата дума наум.", "Пробвай с „той“ или „него“. В тези примери „той“ води до „учителят“, а „него“ до „учителя“.", "Провери се с „Посрещнах учителя“ и „Учителят пристигна“."],
    profile: "EDU BEL • Подготовка по БЕЛ с карти. Реши кратка задача и веднага виж защо отговорът е верен.",
    reply: "Здравей! За кой клас търсиш материали и кое е по-трудно в момента, граматиката или литературата?",
    ideas: [
      "Можеш ли да замениш думата с „той“?",
      "Две изречения, една дума и различни окончания",
      "Къде се пише запетая в „Когато влязох той четеше“?",
      "Как да си направиш тест с три карти за пет минути",
      "Какво обърква Лазо в „Косачи“?",
      "Познай героя по едно негово решение",
      "Как се подкрепя теза с пример от текста?",
      "Коя от две тези отговаря точно на въпроса?",
      "Как да преговориш само сгрешените задачи",
      "Поправи грешката в „Поканих директорът“",
      "Една минута за последна проверка на отговорите",
    ],
  },
  bookpeek: {
    product: "Селото, в което никой не умира",
    topic: "Какво издава първата страница?",
    frames: {
      BG: ["Избираш книга по корицата?", "Закрий заглавието за миг.", "Прочети първия абзац.", "Кой въпрос те кара да обърнеш страницата?", "Виж романа в BookPeek."],
      SK: ["Vyberáš si knihu podľa obálky?", "Na chvíľu zakry názov.", "Prečítaj si prvý odsek.", "Ktorá otázka ťa núti čítať ďalej?", "Pozri si román na BookPeek."],
      SI: ["Izbiraš knjigo po naslovnici?", "Za hip prekrij naslov.", "Preberi prvi odstavek.", "Zaradi katerega vprašanja želiš brati naprej?", "Oglej si roman na BookPeek."],
      HR: ["Biraš knjigu po naslovnici?", "Na trenutak prekrij naslov.", "Pročitaj prvi odlomak.", "Zbog kojeg pitanja želiš nastaviti čitati?", "Pogledaj roman na BookPeeku."],
      HU: ["A borító alapján választasz könyvet?", "Takard le egy pillanatra a címet!", "Olvasd el az első bekezdést!", "Melyik kérdés miatt lapoznál tovább?", "Nézd meg a regényt a BookPeek oldalán!"],
      CZ: ["Vybíráš si knihu podle obálky?", "Na chvíli zakryj název.", "Přečti si první odstavec.", "Která otázka tě nutí číst dál?", "Prohlédni si román na BookPeek."],
    },
    visuals: [
      "Приближи камерата до детайл от корицата, без заглавието.",
      "Закрий заглавието с книгоразделител.",
      "Отвори одобрения откъс на първата страница и задръж кадъра.",
      "Спри преди отговора. Покажи ръката, която обръща страницата.",
      "Отдръпни книгоразделителя и покажи цялата корица.",
    ],
    guide: ["Огледай корицата, без да четеш заглавието.", "Прочети първия абзац и запиши какво остана неясно.", "В края на главата сравни догадката си с това, което вече знаеш."],
    profile: "BookPeek • Романи, които можеш да започнеш още тук. Виж корицата и прочети откъс.",
    reply: "Здравей! Искаш ли да прочетеш началото, преди да избереш книга? Кажи ми кое заглавие те заинтригува.",
    ideas: [
      "Каква история очакваш само по заглавието?",
      "Първата страница, прочетена на глас",
      "Един предмет от началото и две догадки",
      "Кой детайл на корицата видя последен?",
      "Как би озаглавил първата глава?",
      "Откъсът с тишина и с околен шум",
      "Кой въпрос остава след първата глава?",
      "Как книгата изглежда на дневна светлина",
      "Историята зад избора на корица",
      "Как изглеждат страниците отблизо",
      "На кого би подарил този роман?",
    ],
  },
  zdravec: {
    product: "Здравец",
    topic: "Какво пише на опаковката?",
    frames: {
      BG: ["Какво проверяваш преди поръчка?", "Виж количеството в една опаковка.", "Прочети съставките на етикета.", "Провери и указанията за употреба.", "Виж подробностите за продукта."],
      SK: ["Čo si overíš pred objednávkou?", "Pozri sa na množstvo v jednom balení.", "Prečítaj si zloženie na etikete.", "Skontroluj aj návod na použitie.", "Pozri si podrobnosti o produkte."],
      SI: ["Kaj preveriš pred naročilom?", "Poglej količino v enem pakiranju.", "Preberi sestavine na etiketi.", "Preveri še navodila za uporabo.", "Oglej si podrobnosti o izdelku."],
      HR: ["Što provjeravaš prije narudžbe?", "Pogledaj količinu u jednom pakiranju.", "Pročitaj sastav na etiketi.", "Provjeri i upute za upotrebu.", "Pogledaj pojedinosti o proizvodu."],
      HU: ["Mit ellenőrzöl rendelés előtt?", "Nézd meg, mennyi van egy csomagban!", "Olvasd el az összetevőket a címkén!", "Ellenőrizd a használati útmutatót is!", "Nézd meg a termék részleteit!"],
      CZ: ["Co si ověříš před objednávkou?", "Podívej se na množství v jednom balení.", "Přečti si složení na etiketě.", "Zkontroluj také návod k použití.", "Podívej se na podrobnosti o produktu."],
    },
    visuals: [
      "Постави истинската опаковка на светъл фон.",
      "Приближи означението за количество. Остави мерната единица в кадър.",
      "Завърти опаковката към състава. Не закривай редове с пръст.",
      "Покажи четливо указанията и предупрежденията на етикета.",
      "Сравни опаковката с избрания продукт на страницата.",
    ],
    guide: ["Сравни точното име на продукта с това на етикета.", "Разграничи количеството в една опаковка от броя опаковки в комплекта.", "Прочети състава, указанията за употреба и предупрежденията."],
    profile: "Здравец • Виж продуктите отблизо. Показваме опаковката, състава и какво съдържа всеки комплект.",
    reply: "Здравей! За кой продукт питаш? Мога да ти покажа етикета и какво съдържа комплектът.",
    ideas: [
      "Какво пристига в кутията?",
      "Размерът на опаковката до обикновена линийка",
      "Къде е посочено точното количество?",
      "Как се чете списъкът на съставките?",
      "Една опаковка и комплект в един кадър",
      "Къде ще намериш предупрежденията на етикета?",
      "Провери варианта преди поръчка",
      "Къде е маркирана партидата?",
      "Как да сравниш количеството в две опаковки",
      "Покажи указанията за съхранение отблизо",
      "Кои три неща да провериш при получаване?",
    ],
  },
  orderdesk: {
    product: "OrderDesk",
    topic: "Коя пратка да провериш първо?",
    frames: {
      BG: ["Две пратки още чакат в офис.", "Едната се връща утре.", "Другата има още три дни.", "Провери първо тази с по-близък срок.", "Виж как работи OrderDesk."],
      SK: ["Na výdajnom mieste čakajú dva balíky.", "Jeden sa zajtra vráti odosielateľovi.", "Na druhý zostávajú tri dni.", "Najprv skontroluj ten s kratšou lehotou.", "Pozri sa, ako funguje OrderDesk."],
      SI: ["Na prevzemnem mestu čakata dva paketa.", "Enega bodo jutri vrnili pošiljatelju.", "Za drugega so na voljo še trije dnevi.", "Najprej preveri paket s krajšim rokom.", "Poglej, kako deluje OrderDesk."],
      HR: ["Dva paketa čekaju na mjestu preuzimanja.", "Jedan se sutra vraća pošiljatelju.", "Za drugi preostaju još tri dana.", "Prvo provjeri paket s kraćim rokom.", "Pogledaj kako radi OrderDesk."],
      HU: ["Két csomag vár az átvételi ponton.", "Az egyiket holnap visszaküldik.", "A másik átvételére még három nap van.", "Előbb a rövidebb határidejűt ellenőrizd!", "Nézd meg, hogyan működik az OrderDesk!"],
      CZ: ["Na výdejním místě čekají dva balíky.", "Jeden se zítra vrátí odesílateli.", "Na druhý zbývají ještě tři dny.", "Nejprve zkontroluj ten s kratší lhůtou.", "Podívej se, jak funguje OrderDesk."],
    },
    visuals: [
      "Използвай само измислени редове А и Б с видим надпис „Пример“.",
      "Маркирай срока за пратка А.",
      "Постави двата срока един до друг.",
      "Огради пратка А, без да изпращаш напомняне.",
      "Покажи името OrderDesk върху демонстрационния екран.",
    ],
    guide: ["Отвори списъка с пратките, които чакат в офис.", "Свери срока за връщане с проследяването на куриера.", "Провери най-близкия срок и дали вече има контакт с клиента."],
    profile: "OrderDesk • От поръчката до получаването. Практични примери за хора, които управляват онлайн магазини.",
    reply: "Здравей! Кое искаш да видиш първо в демото, движението на пратките или отчета за продажбите?",
    ideas: [
      "Къде да видиш колко пратки чакат в офис?",
      "Защо създадена поръчка и получена пратка са различни числа",
      "Как да сравниш два магазина за един период",
      "Какво правиш, ако срокът за връщане липсва?",
      "Проверка за повторно обаждане преди контакт",
      "Един рекламен номер и две различни бройки поръчки",
      "Как изглежда ден с върнати пратки",
      "Защо пратката на път още няма краен резултат",
      "Кога за последно е обновена справката?",
      "Как проверяваш оставащите бройки преди реклама?",
      "Три неща за проверка в края на деня",
    ],
  },
};

// Distinct lessons and shop examples need distinct answers, not a reskinned
// grammar prompt. Match only known topics. Free text never becomes a fact source.
const lessons = [
  {
    brand:"edubel", match:/запета|пунктуац/iu,
    lines:["Къде липсва запетая?", "Когато влязох той четеше.", "Намери двата глагола. Влязох. Четеше.", "Когато влязох, той четеше."],
    visuals:["Покажи празен ред върху лист.", "Изпиши задачата и изчакай ученикът да посочи мястото.", "Подчертай двата глагола с различни цветове.", "Огради запетаята между двете прости изречения."],
    guide:["Открий сказуемите „влязох“ и „четеше“.", "Първата част отговаря на въпроса „Кога четеше той?“.", "Отдели я със запетая. Когато влязох, той четеше."],
  },
  {
    brand:"edubel", match:/математи|процент|15\s*%/iu,
    lines:["Колко са 15% от 80?", "Избираш 12 или 16?", "10% от 80 са 8. Половината от 8 е 4.", "15% са 10% плюс 5%. Получаваш 8 + 4 = 12."],
    visuals:["Изпиши задачата на бял лист.", "Покажи два отговора един до друг.", "Огради половината от осем точки.", "Събери двете групи и огради 12."],
    guide:["Раздели 80 на 10. Това са 10%.", "Раздели получените 8 на две. Така намираш 5%.", "Събери 8 и 4. Отговорът е 12."],
    ideas:["Колко са 20% от 45?", "Една четвърт като процент", "Как намираш 1% от число?", "Открий числото, ако 10% от него са 8", "Как се пресмята намаление с 15%?", "Два начина да намериш половината", "Провери задачата с обратното действие", "Как намираш 75% с три четвърти?", "Преобразувай 0,15 в проценти", "Какво объркваме при увеличение с 10%?", "Измисли своя задача за проценти"],
    profile:"EDU BEL • Подготовка по математика с карти. Реши задачата и сравни стъпките.",
    reply:"Здравей! За кой клас търсиш задачи по математика?",
  },
  {
    brand:"edubel", match:/косачи|лазо/iu,
    lines:["Кой разказва приказката в „Косачи“?", "Лазо или Благолажът?", "Разказва я Благолажът.", "А какво кара Лазо да се върне у дома?"],
    visuals:["Покажи заглавието и името на Елин Пелин.", "Остави време за избор между имената.", "Огради името на разказвача на приказката.", "Отвори финала и покани ученика да обоснове отговора си."],
    guide:["Запиши кой разказва приказката и кой я слуша.", "Открий как Лазо реагира в началото.", "Сравни тази реакция с решението му накрая. Посочи конкретен момент в подкрепа."],
  },
  {
    brand:"orderdesk", match:/реклам|поръчк.*meta|продажб.*meta/iu,
    lines:["Meta отчита три покупки. В магазина виждаш две.", "Първо сравни датите и часовата зона.", "После провери номера на рекламата.", "Кои поръчки са получени и кои още пътуват?"],
    visuals:["Покажи два измислени отчета с надпис „Пример“.", "Задай еднакъв период в двата отчета.", "Маркирай еднакъв примерен номер.", "Покажи само обобщени статуси на тестови поръчки."],
    guide:["Сравни един и същ период и часови зони.", "Използвай точния номер на рекламата. Остави несвързаните поръчки отделно.", "Отдели получените от пътуващите, върнатите и отменените поръчки."],
  },
];

function plain(s, limit) {
  if (typeof s !== "string") return "";
  return Array.from(s.slice(0, limit * 3).normalize("NFC")
    .replace(/[\p{Cc}\p{Cf}<>]/gu, " ").replace(/\s+/gu, " ").trim())
    .slice(0, limit).join("").trim();
}

// Offer HTTPS links for manual review only. Drop fragments and tracking
// parameters. Never pass it to fetch, the video renderer or an external model.
function sourceUrl(raw) {
  if (typeof raw !== "string" || !/^https:\/\//i.test(raw) || raw.length > 2048 || /[\p{Cc}\p{Cf}<>"\\]/u.test(raw)) return "";
  try {
    const u = new URL(raw);
    if (u.protocol !== "https:" || u.username || u.password || u.port ||
        !/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(u.hostname) ||
        /\.(?:local|localhost|internal|test|invalid|lan|home)$/i.test(u.hostname)) return "";
    const video = /(^|\.)youtube\.com$/.test(u.hostname) && u.pathname === "/watch" ? u.searchParams.get("v") : "";
    const fb = /(^|\.)facebook\.com$/.test(u.hostname) && /^\/watch\/?$/.test(u.pathname) ? u.searchParams.get("v") : "";
    u.hash = u.search = "";
    if (video && /^[\w-]{11}$/.test(video)) u.searchParams.set("v", video);
    if (fb && /^\d{1,32}$/.test(fb)) u.searchParams.set("v", fb);
    return u.href;
  } catch {
    return "";
  }
}

function review(refs) {
  const sources = [];
  const seen = new Set();
  for (const r of Array.isArray(refs) ? refs.slice(0, 25) : []) {
    if (!r || typeof r !== "object") continue;
    const url = sourceUrl(r.url);
    const title = plain(r.title, 120);
    const transcript = plain(r.transcript, 8000);
    if ((!url && !title && !transcript) || (url && seen.has(url))) continue;
    if (url) seen.add(url);
    const score = Number.isSafeInteger(r.views) && r.views >= 0 &&
      Number.isFinite(r.days) && r.days > 0 && r.days <= 1e5 && Number.isFinite(100 * r.views / r.days)
      ? r.views / r.days : null;
    sources.push({title:title || (url ? new URL(url).hostname : "Пример " + (sources.length + 1)), url, score, transcript});
  }
  sources.sort((a,b) => (b.score ?? -1) - (a.score ?? -1));
  const ranked = sources.map(({title,url,score}) => ({
    title, url, perDay: score === null ? null : Math.round(score * 100) / 100,
  }));
  const withData = ranked.filter(r => r.perDay !== null).length;
  const ix = sources.findIndex(s=>/[\p{L}\p{N}]/u.test(s.transcript));
  const news = sources.length
    ? "Можем да изчислим гледанията на ден за " + withData + " от " + sources.length +
      ". Провери първо „" + ranked[0].title + "“ и датата на оригиналната публикация. Няма автоматична проверка на новини или тенденции."
    : "Няма добавени източници. Въведи пример с текст, гледания и възраст в дни. Новините и тенденциите не се следят автоматично.";
  if (ix < 0) return {ranked, news, analysis:"Липсва текст за анализ. Използван е примерен сценарий за марката. Видеата от линковете не са преглеждани.", beat:4, idea:""};
  // Count words, not speech speed. Never insert an external transcript into copy.
  const text = sources[ix].transcript;
  const sentences = text.match(/[^.!?…]+[.!?…]*/gu)?.map(s=>s.trim()).filter(s=>/[\p{L}\p{N}]/u.test(s)) ?? [];
  const words = s => s.match(/[\p{L}\p{N}]+/gu)?.length ?? 0;
  const first = sentences[0] ?? text;
  const hook = first.includes("?") ? "въпрос" : /\d/u.test(first) ? "число" : "твърдение";
  const length = Math.round(words(text) / Math.max(1, sentences.length));
  const beat = length <= 7 ? 3 : length <= 13 ? 4 : 5;
  const idea = hook === "въпрос" ? "Започни с въпрос и остави пауза за отговор"
    : hook === "число" ? "Покажи две възможности и обясни разликата" : "Започни с конкретен случай и покажи решението";
  const analysis = "Пример №" + (ix+1) + " започва с " + hook + ". В едно изречение има средно " + length +
    (length === 1 ? " дума. " : " думи. ") + idea + ". Дай на зрителя поне " + beat +
    " секунди за всеки кадър. Оценката е по текста. Нямаме данни за темпото на говора или за продажбите от тези клипове.";
  return {ranked,news,analysis,beat,idea};
}

function calendarDays(start) {
  if (typeof start !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(start)) throw new RangeError("Избери начална дата.");
  const ms = Date.parse(start + "T12:00:00Z");
  if (!Number.isFinite(ms) || new Date(ms).toISOString().slice(0,10) !== start || start > "9999-12-06")
    throw new RangeError("Избери валидна начална дата.");
  // Sofia calendar dates, never add elapsed hours to a local timestamp during DST.
  return Array.from({length:12}, (_,i) =>
    new Date(ms + (7*Math.floor(i/3) + [0,2,4][i%3]) * DAY).toISOString().slice(0,10));
}

export function makePlan({brand,product,market,topic,refs,start,cta}) {
  if (typeof brand !== "string" || !Object.hasOwn(copy, brand)) throw new RangeError("Избери марка.");
  if (typeof market !== "string" || !Object.hasOwn(LANGUAGE, market)) throw new RangeError("Избери пазар.");
  const p = copy[brand], bg = market === "BG";
  const name = plain(product,90) || p.product;
  const subject = plain(topic,110) || p.topic;
  const action = plain(cta,131);
  if (action.length > 130) throw new RangeError("Съкрати призива до 130 знака.");
  const {ranked, analysis, news, beat, idea} = review(refs);
  const dates = calendarDays(start);
  const lesson = bg ? lessons.find(row => row.brand === brand && row.match.test(subject)) : undefined;
  const lines = [...p.frames[market]];
  // Custom instructions stay in the owner's Bulgarian editorial plan. Do not mix
  // untranslated copy into an export for another market.
  if (bg) {
    if (action) lines[4] = action;
    if (lesson) lines.splice(0,4,...lesson.lines);
    else if (subject !== p.topic && subject.length <= 78 && brand !== "edubel") lines[0] = subject;
    if (brand === "bookpeek" && /селото,? в което никой не умира/iu.test(name)) {
      lines[0] = "В това село от 47 години никой не умира.";
      lines[1] = "Тогава кого погребват всяка есен?";
      lines[2] = "Прочети началото.";
      lines[3] = "Кой детайл ще запомниш?";
    }
  }
  const scenes = lines.map((text,i) => ({
    text, seconds: Math.min(6, Math.max(i === 1 ? 4 : beat, Math.ceil(text.length/13))),
    visual: (lesson?.visuals[i] ?? p.visuals[i]) + (i===0 ? " Тема за преглед „" + subject + "“." : i===4 ? " Продукт „" + name + "“." : ""),
  }));
  const ideas = [subject, ...(lesson?.ideas ?? p.ideas)];
  if (idea) ideas[6] = idea + " за „" + name + "“";
  const calendar = dates.map((date,i)=>({date,title:ideas[i]}));
  const localization = bg
    ? "Българска чернова. Преди публикуване провери дали примерът отговаря на темата, продукта и призива за действие."
    : "Език на кадрите и описанието — " + LANGUAGE[market] + ". Нужен е преглед от носител на езика. " +
      (brand === "edubel" ? "Задачата е за изучаващи български език. " : "") +
      "Въведените от теб текстове не са преведени. Планът за снимане, календарът, наръчникът, профилът и отговорът остават на български. Провери офертата за този пазар.";
  const caption = bg
    ? [name, lines[0], lines[1], lines[4]].join("\n")
    : [lines[0], lines[1], lines[4]].join("\n");
  return {
    ranked, analysis, scenes, calendar, news, localization, caption,
    guide:["Кратък наръчник • " + name, ...(lesson?.guide ?? p.guide).map((step,i) => (i+1) + ". " + step)].join("\n"),
    profile:lesson?.profile ?? p.profile, reply:lesson?.reply ?? p.reply,
  };
}
