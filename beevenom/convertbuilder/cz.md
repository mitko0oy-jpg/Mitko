# BeeVenom гел – Чехия: поправки в ConvertBuilder

Сайт: **beevenom-cz.convertbuilder.com**. Само този сайт.

1. **Държавата по подразбиране** във формата за поръчка – Чехия (сега на някои страници излиза „Spojené státy“ и +1).
2. **Имейл на магазина** – majstervcelar@gmail.com (сега е zdravecnatura@gmail.com).
3. **Страниците за поръчка** `/checkout-sk1`, `/checkout-sk11`, `/checkout-sk2`, `/checkout-sk3`: двата елемента „Код“ над
   формата (упътването „Máte problém s dokončením objednávky?“ и скритият скрипт за добавките) се изтриват и на тяхно
   място отива един елемент „Код“: `<script src="https://beevenom-strani.netlify.app/poruchka-cs.js"></script>`. Текстът на бутона на формата:
   „Objednat s povinností platby“ (така го изисква правилото на ЕС за бутона за поръчка). Добавките не се пипат.
4. **Благодарностите** `/dakujeme`, `/dakujeme-copy`, `/dakujeme-sk11`, `/dakujeme-copy-copy`: словашките картинки се махат
   и остава само елемент „Код“: `<script src="https://beevenom-strani.netlify.app/blagodarim-cs.js"></script>`. В общия код на сайта се махат двата
   скрипта, които почват с `if (!/dakujeme/i.test(location.pathname))` (смяна на картинката и бележката за забавяне) –
   новият блок ги замества.
5. **Ъпсел и даунсел** (`/upsell`, `/downsell`, `/upsell2`, `/downsell2`, `/upsell3`, `/downsell3`) са на словашки и с цени в
   евро. Засега се изваждат от фунията: след `/checkout-sk1` → `/dakujeme`, след `/checkout-sk2` → `/dakujeme-copy`,
   след `/checkout-sk3` → `/dakujeme-copy-copy` (страниците остават, само не се показват).
6. **Заглавие (SEO) на началната страница**: „Včelí jed na klouby – gel BeeVenom“ (сега е словашкото „Včelí jed na kĺby | Ako
   pôsobí a prečo sa používa“).

Проверка: `/checkout-sk2?add=herbal` – карето е на чешки, имейлът е majstervcelar@gmail.com, билковите пластири са отметнати сами,
държавата е Чехия; `/dakujeme` – благодарността на чешки.
