# BeeVenom гел – Полша: какво се настройва в ConvertBuilder

Сайт: **beevenom-pl.convertbuilder.com**. Работи се само в този сайт – другите сайтове не се пипат. Текстовете в таблиците се копират точно както са (на езика на държавата). Главната страница, карето над формата и благодарността идват готови от Netlify – в ConvertBuilder за тях стои само по един ред код.

## 1. Настройки на сайта и магазина

| Какво | Стойност |
|---|---|
| Език на сайта | полски (Polski) |
| Държава (по подразбиране във формата за поръчка) | Полша (Polska) – да не е „САЩ“ |
| Валута | PLN (вече е така) |
| Пиксел на Meta | 30288764767392314 (вече е така) |
| Имейл на магазина (поръчки и писма до клиентите) | majstervcelar@gmail.com |
| Доставка – един начин | „Dostawa kurierem pod adres“ – 19,90 zł; безплатна при поръчка от 169,90 zł |
| Плащане – само | „Płatność za pobraniem“ (наложен платеж), без такса; другите начини изключени |
| Текст на бутона на формата | „Zamawiam z obowiązkiem zapłaty“ |

## 2. Продукти в магазина

Снимките са с надписи на езика на държавата: всяка връзка от колона „Снимка“ се отваря в браузъра, снимката се запазва и се качва към продукта (и към добавката в раздел 4). Упътването може да е без снимка или със същата като в BeeVenom CZ.

| Име (точно така) | Цена | Зачеркната цена | Снимка |
|---|---|---|---|
| Jad pszczeli – 1 tubka | 79,90 zł | 89,90 zł | [produkt.jpg](https://cdn.jsdelivr.net/gh/mitko0oy-jpg/Mitko@73d886ee681ce3aee75ddd7245f353a092fe6e7c/landing/beevenom-pl/media/produkt.jpg) |
| Jad pszczeli 1+1 | 89,90 zł | 159,80 zł | [pack-11.jpg](https://cdn.jsdelivr.net/gh/mitko0oy-jpg/Mitko@73d886ee681ce3aee75ddd7245f353a092fe6e7c/landing/beevenom-pl/media/pack-11.jpg) |
| Jad pszczeli 2+1 | 107,90 zł | 239,70 zł | [pack-2.jpg](https://content.app-sources.com/s/9527837145054595/uploads/store/pack-2-mxda2wirz8o4.jpg) |
| Jad pszczeli 3+2 | 129,90 zł | 399,50 zł | [pack-3.jpg](https://content.app-sources.com/s/9527837145054595/uploads/store/pack-3-mxda33bmjhqh.jpg) |
| Prezent: 12 plastrów na stawy | 0 | 42,90 zł | [podarak-12-pl.jpg](https://content.app-sources.com/s/9527837145054595/uploads/store/podarak-12-pl-mxd4e9j5k627.jpg) |
| Instrukcja stosowania | 0 | – | – |
| Ziołowe plastry na stawy (12 szt.) | 20,90 zł | 54,90 zł | [naplasti-kolena-pl.jpg](https://cdn.jsdelivr.net/gh/mitko0oy-jpg/Mitko@73d886ee681ce3aee75ddd7245f353a092fe6e7c/landing/beevenom-pl/media/addons/naplasti-kolena-pl.jpg) |
| Plastry tybetańskie (8 szt.) | 16,90 zł | 34,90 zł | [naplast-tibet-pl.jpg](https://cdn.jsdelivr.net/gh/mitko0oy-jpg/Mitko@73d886ee681ce3aee75ddd7245f353a092fe6e7c/landing/beevenom-pl/media/addons/naplast-tibet-pl.jpg) |
| Plastry z jadem pszczelim i ziołami (8 szt.) | 16,90 zł | 34,90 zł | [naplast-vcelijed-pl.jpg](https://cdn.jsdelivr.net/gh/mitko0oy-jpg/Mitko@73d886ee681ce3aee75ddd7245f353a092fe6e7c/landing/beevenom-pl/media/addons/naplast-vcelijed-pl.jpg) |
| Spray z jadem pszczelim (100 ml) | 54,90 zł | 104,90 zł | [sprej-pl.jpg](https://cdn.jsdelivr.net/gh/mitko0oy-jpg/Mitko@73d886ee681ce3aee75ddd7245f353a092fe6e7c/landing/beevenom-pl/media/addons/sprej-pl.jpg) |

## 3. Страниците

Старите страници в сайта (словашкото копие, „Landing-page“ и др.) се изтриват или скриват. Ако ConvertBuilder позволява, страниците за поръчка се копират от BeeVenom CZ (там формата и 4-те добавки вече са подредени) и после се сменят продуктите и текстовете. След поръчката: ъпсел със спрея (раздел 4а), после благодарността.

| Адрес | Какво има на страницата | След поръчката |
|---|---|---|
| `/` (началната) | само елемент „Код“: `<script src="https://beevenom-strani.netlify.app/gel-pl.js"></script>` | – |
| `/checkout-sk1` | 1) най-горе елемент „Код“: `<script src="https://beevenom-strani.netlify.app/poruchka-pl.js"></script>`; 2) формата за поръчка с „Jad pszczeli – 1 tubka“ + „Instrukcja stosowania“; 3) 4-те добавки от раздел 4 | `/dziekujemy` |
| `/checkout-sk11` | 1) най-горе елемент „Код“: `<script src="https://beevenom-strani.netlify.app/poruchka-pl.js"></script>`; 2) формата за поръчка с „Jad pszczeli 1+1“ + „Instrukcja stosowania“; 3) 4-те добавки от раздел 4 | `/dziekujemy-11` |
| `/checkout-sk2` | 1) най-горе елемент „Код“: `<script src="https://beevenom-strani.netlify.app/poruchka-pl.js"></script>`; 2) формата за поръчка с „Jad pszczeli 2+1“ + „Prezent: 12 plastrów na stawy“ + „Instrukcja stosowania“; 3) 4-те добавки от раздел 4 | `/dziekujemy-2` |
| `/checkout-sk3` | 1) най-горе елемент „Код“: `<script src="https://beevenom-strani.netlify.app/poruchka-pl.js"></script>`; 2) формата за поръчка с „Jad pszczeli 3+2“ + „Prezent: 12 plastrów na stawy“ + „Instrukcja stosowania“; 3) 4-те добавки от раздел 4 | `/dziekujemy-3` |
| `/dziekujemy`, `/dziekujemy-11`, `/dziekujemy-2`, `/dziekujemy-3` | само елемент „Код“: `<script src="https://beevenom-strani.netlify.app/blagodarim-pl.js"></script>` | – |

Заглавия на страниците (SEO): началната – „Jad pszczeli na stawy – żel BeeVenom“ (описание: „Żel z jadem pszczelim, kurkumą, zieloną herbatą i witaminą D3. Płatność za pobraniem, 30 dni na wypróbowanie.“); страниците за поръчка – „Zamówienie – żel BeeVenom“; благодарността – „Dziękujemy za zamówienie – BeeVenom“.

## 4. Добавките във формата за поръчка (order bumps)

На четирите страници за поръчка, в този ред. **Текстовете се копират точно** – скриптът над формата разпознава по тях коя добавка да отметне, когато клиентът я е избрал на главната страница.

### 1. Билкови пластири – продукт „Ziołowe plastry na stawy (12 szt.)“, 20,90 zł

| Поле | Текст |
|---|---|
| Етикет | Cena specjalna: 54,90 zł → 20,90 zł |
| Заглавие | Dodaj też ziołowe plastry na stawy — tylko tutaj za 20,90 zł |
| Ред под заглавието | Opakowanie ziołowych plastrów (12 szt.) — 20,90 zł zamiast 54,90 zł |
| Описание | Ziołowe plastry na kolana, plecy, ramiona i inne przeciążone miejsca. Przyklejasz je bezpośrednio na bolące miejsce, a one stopniowo dają przyjemne uczucie ciepła, które pomaga je rozluźnić. Są cienkie, dyskretne i możesz je nosić pod ubraniem do 8 godzin. |
| Бутон | Dodaj do zamówienia |
| Снимка | [naplasti-kolena-pl.jpg](https://cdn.jsdelivr.net/gh/mitko0oy-jpg/Mitko@73d886ee681ce3aee75ddd7245f353a092fe6e7c/landing/beevenom-pl/media/addons/naplasti-kolena-pl.jpg) |

### 2. Тибетски пластири – продукт „Plastry tybetańskie (8 szt.)“, 16,90 zł

| Поле | Текст |
|---|---|
| Етикет | Cena specjalna: 34,90 zł → 16,90 zł |
| Заглавие | Dodaj plastry tybetańskie z 6 rodzajami jadów zwierzęcych |
| Ред под заглавието | Plastry tybetańskie – 8 szt. na przeciążone stawy i mięśnie |
| Описание | Mocniejsza formuła na przeciążone stawy i mięśnie. Połączenie 6 rodzajów jadów zwierzęcych działa na miejsca z bólem, sztywnością i napięciem — kolana, plecy, ramiona i inne przeciążone miejsca. Działają do 8 godzin, łatwo się je stosuje i nadają się do codziennego użytku. |
| Бутон | Dodaj do zamówienia |
| Снимка | [naplast-tibet-pl.jpg](https://cdn.jsdelivr.net/gh/mitko0oy-jpg/Mitko@73d886ee681ce3aee75ddd7245f353a092fe6e7c/landing/beevenom-pl/media/addons/naplast-tibet-pl.jpg) |

### 3. Пластири с пчелна отрова – продукт „Plastry z jadem pszczelim i ziołami (8 szt.)“, 16,90 zł

| Поле | Текст |
|---|---|
| Етикет | Cena specjalna: 34,90 zł → 16,90 zł |
| Заглавие | Dodaj opakowanie plastrów z jadem pszczelim i ziołami tylko za 16,90 zł |
| Ред под заглавието | Plaster z jadem pszczelim na stawy, mięśnie i ścięgna |
| Описание | Do szybkiego miejscowego działania przy bólu, sztywności i napięciu stawów i mięśni. |
| Бутон | Dodaj do zamówienia |
| Снимка | [naplast-vcelijed-pl.jpg](https://cdn.jsdelivr.net/gh/mitko0oy-jpg/Mitko@73d886ee681ce3aee75ddd7245f353a092fe6e7c/landing/beevenom-pl/media/addons/naplast-vcelijed-pl.jpg) |

### 4. Спрей – продукт „Spray z jadem pszczelim (100 ml)“, 54,90 zł

| Поле | Текст |
|---|---|
| Етикет | Cena specjalna: 104,90 zł → 54,90 zł |
| Заглавие | Dodaj też spray z jadem pszczelim (100 ml) — tylko tutaj za 54,90 zł |
| Ред под заглавието | Spray z jadem pszczelim 100 ml — chłodzi w kilka sekund, bez wcierania |
| Описание | Żel działa w głąb z uczuciem ciepła, a spray od razu chłodzi. Mentol, arnika i MSM – możesz go psiknąć nawet na plecy czy krzyż, bez tłustych rąk. |
| Бутон | Dodaj do zamówienia |
| Снимка | [sprej-pl.jpg](https://cdn.jsdelivr.net/gh/mitko0oy-jpg/Mitko@73d886ee681ce3aee75ddd7245f353a092fe6e7c/landing/beevenom-pl/media/addons/sprej-pl.jpg) |

## 4а. Ъпсел след поръчката – спреят (вместо хиалуроновия крем)

Ъпселът предлага продукта „Spray z jadem pszczelim (100 ml)“ на цената на добавката: 54,90 zł, зачеркната 104,90 zł (продуктът вече е в магазина с тези цени). Хиалуроновият крем („Krem hialuronowy na stawy 50 g“) се маха от ъпсела. Добавките от раздел 4 не се пипат.

| Поле | Текст |
|---|---|
| Етикет | Cena specjalna: 104,90 zł → 54,90 zł |
| Заглавие | Dodaj też spray z jadem pszczelim (100 ml) — tylko tutaj za 54,90 zł |
| Ред под заглавието | Spray z jadem pszczelim 100 ml — chłodzi w kilka sekund, bez wcierania |
| Описание | Żel działa w głąb z uczuciem ciepła, a spray od razu chłodzi. Mentol, arnika i MSM – możesz go psiknąć nawet na plecy czy krzyż, bez tłustych rąk. |
| Бутон „да“ | Tak, dodaj do zamówienia |
| Връзка „не“ | Nie, dziękuję |
| Снимка | [sprej-pl-mxcecd1lgl51.jpg](https://content.app-sources.com/s/9527837145054595/uploads/store/sprej-pl-mxcecd1lgl51.jpg) |

## 5. Правни страници

Условията, поверителността и връщането: текстовете от BeeVenom CZ, преведени на полски; данните на фирмата остават същите, имейлът е majstervcelar@gmail.com. Преводът е добре да се прегледа от човек, който знае езика.

## 6. Проверка (без да се изпраща поръчка)

1. https://beevenom-pl.convertbuilder.com/ – главната страница е на езика на държавата, цените са в PLN.
2. Пакет „2 + 1“ с отметнати билкови пластири → бутона за поръчка → отваря се `/checkout-sk2?add=herbal`: най-горе е карето със срока за доставка и упътването, билковите пластири са отметнати сами, в количката са „Jad pszczeli 2+1“ (107,90 zł), „Prezent: 12 plastrów na stawy“ (0), „Instrukcja stosowania“ (0) и „Ziołowe plastry na stawy (12 szt.)“ (20,90 zł), доставка 19,90 zł, общо 148,70 zł.
3. Във формата държавата е Полша, бутонът е „Zamawiam z obowiązkiem zapłaty“, плащането – само „Płatność za pobraniem“.
4. `/dziekujemy` показва благодарността на езика на държавата.
5. Пробна поръчка – само ако Митко каже (после се отказва в BigArena/OrderDesk).
