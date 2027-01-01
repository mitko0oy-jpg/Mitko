# Еду БЕЛ – платформа по български език и литература (5.–7. клас)

Основен контекст за Claude Code. Собственикът (Митко) не е програмист: обяснявай просто и на български и не го ангажирай с технически стъпки, които можеш да направиш сам.

## Важно: публично хранилище

Това хранилище е **публично**. Тук има само код.
- **Платеното съдържание** (карти, задачи, пробни изпити, PDF) **никога** не влиза в git. То живее в базата данни и се зарежда през `scripts/admin.mjs import`.
- Без тайни в кода. `ADMIN_TOKEN` е само в настройките на Netlify (`manage-env-vars`).
- `.gitignore` пази `private/`, `content/`, `*.pdf`, `*.docx`.

## Архитектура (всичко е в Netlify)

| Част | Къде |
|---|---|
| Страници (статичен HTML + JS модули, без build стъпка) | `public/` |
| API (Netlify Functions, TypeScript) | `netlify/functions/*.mts` |
| Обща сървърна логика | `netlify/lib/` (db, auth, access, ai, codes, http) |
| База данни (Netlify Database = Postgres) | миграции в `netlify/database/migrations/` |
| AI | Claude през Netlify AI Gateway (без отделен ключ); модели в `netlify/lib/ai.mts` |

- Netlify проект: `edubel-app` (site id `55509ac3-c1b8-48a7-b0f6-6bc120e685c9`), отбор `mitko0oy`.
- Деплой: MCP `deploy-site` дава команда `npx -y @netlify/mcp@latest --site-id … --proxy-path …`, която се пуска от корена. Всеки деплой е production и струва 15 кредита (безплатният план има 300 на месец), затова тествай локално и деплойвай рядко.
- Env променливи в Netlify: `ADMIN_TOKEN` (таен), `TEST_MODE=1` (показва и непрегледаното съдържание с банер). По желание: `AI_MODEL_FAST`, `AI_MODEL_STRONG`, `AI_FREE_TOTAL`, `AI_PAID_DAILY`, `AI_GLOBAL_DAILY`.

## Модел на данните

- `users` – родител / проверител (reviewer) / admin, с имейл и парола (scrypt).
- `children` – създава ги родителят: потребителско име + парола, клас. Без имейл на детето (под 14 г. е нужно съгласие на родител).
- `sessions` – бисквитка `eb_s`, в базата се пази само SHA-256. Родител може да „влезе като детето“ (сесия с user_id и child_id).
- `modules` + `items` – съдържанието. Видове модули: cards, diagnostic, t25, chars, pesho, exam, lesson, reading. `items.status`: draft / review / approved / hidden. Децата виждат само approved (в TEST_MODE и review).
- Пробната матура (`exam`) е по един елемент на част; ключът (`key`, `editing`) не се праща на браузъра, а се връща с резултата след „Предай“ (`POST /api/learn/exam`). Резултатът се пази в `progress.answer` като JSON.
- `units` – структурата на курса по програмата на МОН: клас → раздел (литература / език) → група → творба или тема. Ресурсите се свързват по заглавие (карти → `ws`, задача 25 → `w`, герои и Пешо → `work`). Източник: `curriculum/build-units.py` → `curriculum/units.json` (само заглавия, може да е в git); зарежда се с `admin.mjs import curriculum/units.json`. Страници: `/programa/` (публична карта), `/tema/?u=…` (стъпките на темата; за посетител – само структурата), `/urok/?u=…` (кратък урок), `/chetene/?u=…` (текст, аудио, думи). Стъпките винаги са в реда „Прочети и чуй“ → „Кратък урок“ → „Карти“ → „Задача 25“ → „Интервю с героя“ → „Научи Пешо“ (`STEP_ORDER` в `app.js`). Ненаписаните урок и текст показват празен шаблон (на децата – само в TEST_MODE).
- `progress` – отговорите + Leitner кутия за преговор (интервали 0, 1, 3, 7, 16, 35 дни).
- `entitlements` – платен достъп на родителя (`bel-all` или `bel7` и т.н.), важи за всичките му деца.
- `access_codes` – кодове (кутия, наложен платеж, тестери); вид `reviewer` прави профила проверител.
- `unlock_requests` – детето е стигнало края на безплатното; родителят го вижда с оферта.

## Магазин за картите (`/karti-nvo/`)

- Страници: `/karti-nvo/` (двете тестета), `/karti-nvo/literatura/`, `/karti-nvo/balgarski-ezik/`. Началната с двете тестета е светла и топла „витрина“: WebGL фон в хартиени тонове (`canvas[data-aurora]`), двете кутии в 3D, стена с истински карти (`[data-wall]`) и „Кое тесте?“ (`[data-chooser]`). Общ дизайн и ефекти: `public/assets/shop.css` и `shop.js` (без външни библиотеки заради CSP). Палитра по `<body data-deck="lit|ezik|hub">`.
- Цените и пакетите са **само** в `public/assets/shop-catalog.js` (евроценти). Редовната цена на тесте (`REGULAR`, 39,90 € – както в поръчката на ConvertBuilder) се показва зачеркната; в блоковете за ConvertBuilder е настройка `redovna` (0 я изключва). Цената на ъпсела (`UPSELL`) също е там, но не е в `PACKAGES`: продава се само през ъпсел бутона на ConvertBuilder, който нашите бутони натискат (`data-upsell`). API-то за поръчки внася същия файл и смята сумата само на сървъра; тестът проверява, че цените в HTML съвпадат с каталога.
- Поръчка: наложен платеж, Еконт/Спиди офис или адрес → `POST /api/orders` → таблица `orders`. Администраторите ги виждат на `/poruchki/` (линк и от `/pregled/`); от командния ред: `admin.mjs orders`. Роля admin: `admin.mjs role <имейл> admin`.
- Медия (снимки и кратки видеа, генерирани с Higgsfield, и мостри на картите) е в `public/karti-nvo/media/`. Мострите са малко на брой – пълните тестета не влизат в git.
- Митко пуска лендингите в **ConvertBuilder** (edubel.site: `/karti` – двете тестета, `/literatura`, `/karti-balgarski-ezik`; офертите за езика: `/checkout-bg` – 1 тесте, `/checkout-bg2` – 2 тестета, `/checkout-bel` – литература + език; за литературата: `/karti-literatura`, `/karti-literatura2`, `/karti-balgarski-literatura`; за двете тестета: `/karti-bel` – по настройката `order` на блока; след поръчка на картите по език – ъпсел стъпка с `/karti-nvo/oferta-literatura/` ; благодарността е обща за всяка поръчка – `/karti-nvo/blagodarim/`), без нашия сървър и без регистрация; поръчките минават през формата на ConvertBuilder. `node scripts/build-landing.mjs` прави от `public/karti-nvo/` самостоятелни блокове в `landing/` (стилове само за блока, `window.EB_LANDING` с настройки, медия от jsDelivr на фиксиран commit). След промяна в страниците – commit на медията, после build. Упътване: `landing/README.md`.

## Новият сайт edubel.bg (ConvertBuilder)

- Отделен сайт от edubel.site (старият остава с данните и статистиката си). Страници: магазин в стил онлайн магазин `public/magazin/` (начало, `literatura/`, `balgarski-ezik/`, `komplekt/`), отделни лендинги `public/dosieta/` („Литературни досиета“ – книга-игра), `public/trenazhor/` (НВО тренажорът на `app.edubel.site/t/`, планове 1/6/12 месеца – `trenazhor-config.js`, вид като тренажора: Unbounded, лилаво, Ерчо) и `public/prilozhenie/` (приложението).
- Магазинът: `store.js` (меню с количка, количка до 10 тестета в каквато и да е комбинация – литература, език, математика; цена по броя 24,90 / 39,90 / 49,80 € (`LADDER`), над три – правилото в `sets.js`: цял комплект от трите вида 49,80 €, всяко друго тесте 14,90 €, безплатна доставка над 50 € (`FREE_SHIP_FROM`, като методите за доставка в магазина на ConvertBuilder) → поръчката на този комплект, а за смесените – поръчката с количката `/komplekt/poruchka?p=…` (`KASA_STORE`, блок `poruchka`), страница на продукт с галерия и избор на комплект, долен край) + `shop.js` за ефектите; стилове `store.css`. Адресите, поръчките (checkout) и доставката – само в `public/assets/store-config.js`; цените – в `shop-catalog.js`. Досиетата: `dosieta-config.js` (комплекти, подвързия спирала/телче → своя поръчка), `dosieta.css/js`. Приложението: `prilozhenie.css/js` (адресът на приложението е в настройките на блока).
- Плановете на НВО тренажора (`/trenazhor/` и `/digitalni/`): `trn-pay.js` пита `https://app.edubel.site/api/pay/plans` и щом приложението приема истински плащания с карта (Stripe с жив ключ: `payments` и не `test`), бутоните водят към `app.edubel.site/dostap/?plan=full-1m|full-6m|full-12m` (кодът излиза веднага и е в разписката от Stripe), а се показва ред `[data-trn-cod]` с поръчките в ConvertBuilder за наложен платеж. Дотогава, с тестов ключ или ако приложението не отговори за 3 сек. – бутоните са към ConvertBuilder, както преди. Пакетите в приложението (`appPlans` в `trenazhor-config.js`) трябва да са със същите цени; `appPay: ""` спира превключването.
- Страниците на трите тестета (`public/magazin/lit-nova`, `ezik-nova`, `mat-nova`; `lp.css`, `lp.js`): първият екран е изчистен (цена + „Вземи сега“ към „Избери тестетата“ в края). Списъкът с оферти от 17.12.2026 (`offers.js`, `offers.css`, `offer-rule.js`, `test/offers.test.mjs`: 1 тесте / 2 тестета / трите + отметка за книжката) е направен, но не е на страниците – Митко го иска в поръчката, след преглед. Датата на очакваната доставка не се пише на страниците; редът за „Благодарим“ е във `landing/edubel-bg/blagodarim.html`, но живите „Благодарим“ на картите държат вмъкнато копие в ConvertBuilder и още не го показват. „Собствен Head код“ на сайта в ConvertBuilder има таван 20 000 знака и е почти пълен – виж бележката в `landing/edubel-bg/README.md`, преди да добавяш код там.
- `node scripts/build-store.mjs` прави блоковете в `landing/edubel-bg/` (медията първо в GitHub). Ъпселите и „Благодарим“ са копия на тези за edubel.site с адрес edubel.bg. Упътване: `landing/edubel-bg/README.md`; заданието за Claude в Chrome (той работи в ConvertBuilder вместо Митко): `landing/edubel-bg/ZADANIE-CHROME.md`.
- Двете книжки към картите (22.12.2026): „10 пробни изпита по БЕЛ“ (118 стр., А4) и „Литературни досиета“ са двойка с корици под тестетата в „Избери тестетата“ (`bundle.js`, `EXTRAS` в `store-config.js`) – само с картите: изпитите 7,90 € (продукт 72), досиетата 9,90 € (продукт 60); сами: изпитите 9,90 € (продукт 71; PDF – продукт 74, също 9,90 €), досиетата 14,90 €. Цените на изпитите са от 1.1.2027, „до изчерпване на наличностите“ (`left` в `EXTRAS`); с 2 тестета + изпитите сборът е 47,80 € и не стига до безплатната доставка (49,80 €). С книжка поръчката минава през `/komplekt/poruchka?p=…&x=izpiti,dos`. Страницата `/10-probni-izpita` е направена отделно в ConvertBuilder (не е наш блок) и е в менюто.
- Подарък с трите тестета (от 23.12.2026): само „600 въпроса и задачи“ (продукт 73, 0 €; сам е продукт 67 за 9,90 €), до 27.12 – лента с таймер и срок от `TRIO_GIFT.until` в `store-config.js` (`until.js`, `promo-bar.js`). Старите подаръци (69 и 44) не се дават.
- Мострите от досиетата (корица и 6 страници) са в `public/karti-nvo/media/dosieta/`; PDF файловете на книгата не влизат в git.
- Живите адреси са по фунии на ConvertBuilder (`/nvo/karti-po-literatura`, `/karti-po-b-lgarski`, `/igra-literaturni-dosieta`, `/prilozhenie-trenazhor-za-nvo/nvo-trenazhor`, поръчките `/nvo/poruchka-…` и т.н.) – те са стойностите по подразбиране в `store-config.js`, `dosieta-config.js`, `trenazhor-config.js`.
- Едно меню за целия сайт (`store.js`, и на досиетата, тренажора и приложението): логото води към началото, телефонът е винаги видим, „За училища“ води към раздела на началната страница. За страници, направени отделно (Черен петък, правните), има блокове само с менюто (`menu.html`, `<main data-shell="header">`) и само с долната част (`dolu.html`, `data-shell="footer"`). Страница „Всички продукти“: `public/magazin/produkti/`. Купувачите са и баби, дядовци и учителки: едър текст, силен контраст, без подскачащи ефекти (края на `store.css`). Отзивите са само истински, казани по телефона, анонимни (раздел „Мнения, споделени по телефона“) – без измислени имена и звезди. На живо всяка страница в ConvertBuilder е един ред: `<script src="…/landing/edubel-bg/load.js" data-edubel="<блок>">`; блокът идва от jsDelivr за commit-а във `landing/edubel-bg/version.txt`. Нова версия: build → commit и push → `node scripts/live-blocks.mjs` → commit и push на `version.txt` (излиза до 5 минути, без ConvertBuilder). Заданието за Chrome с точните редове: `landing/edubel-bg/ZADANIE-CHROME.md`.

## Безплатно и платено

- Всеки модул има `free_count` или `free_ratio` (по подразбиране 30%). Сървърът връща само отключените елементи; заключените не стигат до браузъра.
- Когато детето реши безплатната част → екран „Покажи на родител“ → молба в родителския профил. **Никога не подканваме детето да купува** (забранено в ЕС); офертата е за родителя.
- AI: без достъп – 20 съобщения общо на дете; с достъп – 60 на ден; общ дневен таван.

## Работа със съдържанието

1. Източник: JSON от материалите на Еду БЕЛ (не са в git). `node scripts/build-content.mjs <data-dir> <out.json> [extra.json]` прави модулите; `extra.json` са допълнителни модули (напр. езиковите упражнения за 5.–7. клас), също извън git.
2. `EDUBEL_URL=https://edubel-app.netlify.app ADMIN_TOKEN=… node scripts/admin.mjs import out.json` – повторният импорт не пипа одобреното, ако съдържанието е същото; променените елементи се връщат за преглед.
3. Учителят-проверител одобрява или коментира на `/pregled/`.
4. `node scripts/admin.mjs comments` показва отворените коментари; поправката е с `node scripts/admin.mjs item <id> '{"data":{…},"resolution":"…"}'` и елементът пак отива за одобрение.
5. Правилата за съдържанието и AI безопасността: `docs/CONTENT_RULES.md`, `docs/AI_SAFETY.md`.
6. Кратък урок = модул `lesson` (напр. `bel7-uroci`), по един елемент на тема: `{"unit": "<slug>", "section": "literature|language", "sections": {…}}`. Разделите и подсказките са в `public/assets/lesson-view.js` (`LESSON_TEMPLATES`): литература – short, author, plot[], characters[{name,text}], ideas[], craft[], quotes[{q,why}], traps[], check[{q,a}]; език – short, steps[], examples[{ok,bad,why}], traps[], check[{q,a}]. Липсващ раздел се показва като празен шаблон.
7. Четене = модул `reading`: `{"unit": "<slug>", "text": "…", "glossary": [{"w","m"}], "audio": "<url>", "audioBy": "…", "source": "…"}` – само за автори, починали преди повече от 70 години. За аудио от друг домейн трябва `media-src` в CSP (`netlify.toml`).

## Здравец Натура (zdravets.eu) – друг бизнес на Митко в същото репо

- Новият сайт на козметиката „Здравец Натура“ е в ConvertBuilder (сайтът zdravets.eu) по същия начин като edubel.bg: всяка страница има един ред `<script src="…/landing/zdravets/load.js" data-zn="<блок>">`, блоковете идват от jsDelivr за commit-а в `landing/zdravets/version.txt`.
- Източник: `zdravets/src/` (страници, `assets/data.js` с цените и номерата на продуктите в магазина, `app.js`, `style.css`, `checkout.css`). Build: `node scripts/build-zdravets.mjs`; нова версия: commit и push → `node scripts/live-zdravets.mjs` → commit и push на `version.txt`. Упътване и списък на страниците: `landing/zdravets/README.md`.
- Сайтът е в стил Shopify (`shop.js`, `shop.css` на всяка страница): меню с всички продукти, търсене, количка отстрани, горе на продукта снимки + избор + бутони; комплекти от уелнес пластири по избор (продукти 41/42 + скрити 0 € видове 33–40, `PATCH_COMBOS` в `data.js`).
- Страницата на всеки продукт е дълга продажбена страница в стила на beeevenom.eu: `landing.js` + `landing-data.js` + `landing.css` в `zdravets/src/assets/` (само за страници с `landing: yes`).
- Количката и поръчката са на магазина в ConvertBuilder (`WebPlatform.Store`), за да влизат поръчките в ConvertBuilder и OrderDesk. Поръчката е във фунията `/kasa` (формата → ъпсел → даунсел → „Благодарим“); бъмп офертите са отметки над бутона (`BUMPS`); над 34,90 € всеки следващ продукт е на половин цена (`halfFrom`, `HALF` → скритите продукти 64–74, сменят се сами в количката), ъпселът и даунселът – `UPSELL` в `data.js` и елементът „Ъпсел / Даунсел“ на ConvertBuilder под нашия блок. Цените в `data.js` трябва да съвпадат с продуктите в магазина. Без себестойности в репото (публично е).

## Тестове

```
node scripts/dev-server.mjs 8899        # локален сървър + Postgres в паметта
ADMIN_TOKEN=local-admin-token-local-admin-token-0000 EDUBEL_URL=http://localhost:8899 node scripts/admin.mjs import <content.json>
EDUBEL_URL=http://localhost:8899 npm test
```

## Бранд

Цветове и шрифтове – `public/assets/app.css` (Literata + Golos Text, хостнати при нас). Тон: топъл, ясен; типографски кавички „…“ и тире –. Не използвай думата „теза“ за задача 25 (официално: „задача с разширен свободен отговор“).

## Следващи стъпки

- Плащане с карта (Stripe) и имейли (Brevo) – изискват акаунти на Митко.
- Свой домейн `app.edubel.site` – един DNS запис в SuperHosting.bg.
- Още пробни матури, литература за 5. и 6. клас, после математика.
- Преди официалния старт: `TEST_MODE` махнат, юрист за условията, базата в ЕС регион.
