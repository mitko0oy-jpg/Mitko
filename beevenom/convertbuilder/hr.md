# BeeVenom гел – Хърватия: какво се настройва в ConvertBuilder

Сайт: **beevenom-hr.convertbuilder.com**. Работи се само в този сайт – другите сайтове не се пипат. Текстовете в таблиците се копират точно както са (на езика на държавата). Главната страница, карето над формата и благодарността идват готови от Netlify – в ConvertBuilder за тях стои само по един ред код.

## 1. Настройки на сайта и магазина

| Какво | Стойност |
|---|---|
| Език на сайта | хърватски (Hrvatski) |
| Държава (по подразбиране във формата за поръчка) | Хърватия (Hrvatska) – да не е „САЩ“ |
| Валута | EUR (вече е така) |
| Пиксел на Meta | 1404705338406959 (вече е така) |
| Имейл на магазина (поръчки и писма до клиентите) | majstervcelar@gmail.com |
| Доставка – един начин | „Dostava na adresu“ – 4,50 €; безплатна при поръчка от 39,90 € |
| Плащане – само | „Plaćanje pouzećem“ (наложен платеж), без такса; другите начини изключени |
| Текст на бутона на формата | „Naruči uz obvezu plaćanja“ |

## 2. Продукти в магазина

Снимките са с надписи на езика на държавата: всяка връзка от колона „Снимка“ се отваря в браузъра, снимката се запазва и се качва към продукта (и към добавката в раздел 4). Упътването може да е без снимка или със същата като в BeeVenom CZ.

| Име (точно така) | Цена | Зачеркната цена | Снимка |
|---|---|---|---|
| Pčelinji otrov – 1 tuba | 17,90 € | 19,90 € | [produkt.jpg](https://cdn.jsdelivr.net/gh/mitko0oy-jpg/Mitko@73d886ee681ce3aee75ddd7245f353a092fe6e7c/landing/beevenom-hr/media/produkt.jpg) |
| Pčelinji otrov 1+1 | 19,90 € | 35,80 € | [pack-11.jpg](https://cdn.jsdelivr.net/gh/mitko0oy-jpg/Mitko@73d886ee681ce3aee75ddd7245f353a092fe6e7c/landing/beevenom-hr/media/pack-11.jpg) |
| Pčelinji otrov 2+1 | 23,90 € | 53,70 € | [pack-2.jpg](https://content.app-sources.com/s/083212864872159871/uploads/store/pack-2-mxda4k7x0cpr.jpg) |
| Pčelinji otrov 3+2 | 29,90 € | 89,50 € | [pack-3.jpg](https://content.app-sources.com/s/083212864872159871/uploads/store/pack-3-mxda4srqfu3s.jpg) |
| Poklon: 12 flastera za zglobove | 0 | 9,90 € | [podarak-12-hr.jpg](https://content.app-sources.com/s/083212864872159871/uploads/store/podarak-12-hr-mxd4gu3cpzqn.jpg) |
| Upute za upotrebu | 0 | – | – |
| Biljni flasteri za zglobove (12 kom) | 4,90 € | 12,90 € | [naplasti-kolena-hr.jpg](https://cdn.jsdelivr.net/gh/mitko0oy-jpg/Mitko@73d886ee681ce3aee75ddd7245f353a092fe6e7c/landing/beevenom-hr/media/addons/naplasti-kolena-hr.jpg) |
| Tibetski flasteri (8 kom) | 3,90 € | 7,90 € | [naplast-tibet-hr.jpg](https://cdn.jsdelivr.net/gh/mitko0oy-jpg/Mitko@73d886ee681ce3aee75ddd7245f353a092fe6e7c/landing/beevenom-hr/media/addons/naplast-tibet-hr.jpg) |
| Flasteri s pčelinjim otrovom i biljem (8 kom) | 3,90 € | 7,90 € | [naplast-vcelijed-hr.jpg](https://cdn.jsdelivr.net/gh/mitko0oy-jpg/Mitko@73d886ee681ce3aee75ddd7245f353a092fe6e7c/landing/beevenom-hr/media/addons/naplast-vcelijed-hr.jpg) |
| Sprej s pčelinjim otrovom (100 ml) | 12,90 € | 24,90 € | [sprej-hr.jpg](https://cdn.jsdelivr.net/gh/mitko0oy-jpg/Mitko@73d886ee681ce3aee75ddd7245f353a092fe6e7c/landing/beevenom-hr/media/addons/sprej-hr.jpg) |

## 3. Страниците

Старите страници в сайта (словашкото копие, „Landing-page“ и др.) се изтриват или скриват. Ако ConvertBuilder позволява, страниците за поръчка се копират от BeeVenom CZ (там формата и 4-те добавки вече са подредени) и после се сменят продуктите и текстовете. След поръчката: ъпсел със спрея (раздел 4а), после благодарността.

| Адрес | Какво има на страницата | След поръчката |
|---|---|---|
| `/` (началната) | само елемент „Код“: `<script src="https://beevenom-strani.netlify.app/gel-hr.js"></script>` | – |
| `/checkout-sk1` | 1) най-горе елемент „Код“: `<script src="https://beevenom-strani.netlify.app/poruchka-hr.js"></script>`; 2) формата за поръчка с „Pčelinji otrov – 1 tuba“ + „Upute za upotrebu“; 3) 4-те добавки от раздел 4 | `/hvala` |
| `/checkout-sk11` | 1) най-горе елемент „Код“: `<script src="https://beevenom-strani.netlify.app/poruchka-hr.js"></script>`; 2) формата за поръчка с „Pčelinji otrov 1+1“ + „Upute za upotrebu“; 3) 4-те добавки от раздел 4 | `/hvala-11` |
| `/checkout-sk2` | 1) най-горе елемент „Код“: `<script src="https://beevenom-strani.netlify.app/poruchka-hr.js"></script>`; 2) формата за поръчка с „Pčelinji otrov 2+1“ + „Poklon: 12 flastera za zglobove“ + „Upute za upotrebu“; 3) 4-те добавки от раздел 4 | `/hvala-2` |
| `/checkout-sk3` | 1) най-горе елемент „Код“: `<script src="https://beevenom-strani.netlify.app/poruchka-hr.js"></script>`; 2) формата за поръчка с „Pčelinji otrov 3+2“ + „Poklon: 12 flastera za zglobove“ + „Upute za upotrebu“; 3) 4-те добавки от раздел 4 | `/hvala-3` |
| `/hvala`, `/hvala-11`, `/hvala-2`, `/hvala-3` | само елемент „Код“: `<script src="https://beevenom-strani.netlify.app/blagodarim-hr.js"></script>` | – |

Заглавия на страниците (SEO): началната – „Pčelinji otrov za zglobove – BeeVenom gel“ (описание: „Gel s pčelinjim otrovom, kurkumom, zelenim čajem i vitaminom D3. Plaćanje pouzećem, 30 dana za isprobavanje.“); страниците за поръчка – „Narudžba – BeeVenom gel“; благодарността – „Hvala na narudžbi – BeeVenom“.

## 4. Добавките във формата за поръчка (order bumps)

На четирите страници за поръчка, в този ред. **Текстовете се копират точно** – скриптът над формата разпознава по тях коя добавка да отметне, когато клиентът я е избрал на главната страница.

### 1. Билкови пластири – продукт „Biljni flasteri za zglobove (12 kom)“, 4,90 €

| Поле | Текст |
|---|---|
| Етикет | Posebna cijena: 12,90 € → 4,90 € |
| Заглавие | Dodajte i biljne flastere za zglobove — samo ovdje za 4,90 € |
| Ред под заглавието | Pakiranje biljnih flastera (12 kom) — 4,90 € umjesto 12,90 € |
| Описание | Biljni flasteri za koljena, leđa, ramena i druga opterećena mjesta. Lijepe se izravno na bolno mjesto i postupno stvaraju ugodan osjećaj topline koji pomaže da se mjesto opusti. Tanki su, diskretni i možete ih nositi ispod odjeće do 8 sati. |
| Бутон | Dodaj narudžbi |
| Снимка | [naplasti-kolena-hr.jpg](https://cdn.jsdelivr.net/gh/mitko0oy-jpg/Mitko@73d886ee681ce3aee75ddd7245f353a092fe6e7c/landing/beevenom-hr/media/addons/naplasti-kolena-hr.jpg) |

### 2. Тибетски пластири – продукт „Tibetski flasteri (8 kom)“, 3,90 €

| Поле | Текст |
|---|---|
| Етикет | Posebna cijena: 7,90 € → 3,90 € |
| Заглавие | Dodajte tibetske flastere sa 6 vrsta životinjskih otrova |
| Ред под заглавието | Tibetski flasteri – 8 kom za opterećene zglobove i mišiće |
| Описание | Jača formula za opterećene zglobove i mišiće. Kombinacija 6 vrsta životinjskih otrova usmjerena je na mjesta s bolom, ukočenošću i napetošću — koljena, leđa, ramena i druga opterećena mjesta. Djeluju do 8 sati, lako se nanose i prikladni su za svakodnevnu upotrebu. |
| Бутон | Dodaj narudžbi |
| Снимка | [naplast-tibet-hr.jpg](https://cdn.jsdelivr.net/gh/mitko0oy-jpg/Mitko@73d886ee681ce3aee75ddd7245f353a092fe6e7c/landing/beevenom-hr/media/addons/naplast-tibet-hr.jpg) |

### 3. Пластири с пчелна отрова – продукт „Flasteri s pčelinjim otrovom i biljem (8 kom)“, 3,90 €

| Поле | Текст |
|---|---|
| Етикет | Posebna cijena: 7,90 € → 3,90 € |
| Заглавие | Dodajte pakiranje flastera s pčelinjim otrovom i biljem za samo 3,90 € |
| Ред под заглавието | Flaster s pčelinjim otrovom za zglobove, mišiće i tetive |
| Описание | Za brzo lokalno djelovanje kod bolova, ukočenosti i napetosti u zglobovima i mišićima. |
| Бутон | Dodaj narudžbi |
| Снимка | [naplast-vcelijed-hr.jpg](https://cdn.jsdelivr.net/gh/mitko0oy-jpg/Mitko@73d886ee681ce3aee75ddd7245f353a092fe6e7c/landing/beevenom-hr/media/addons/naplast-vcelijed-hr.jpg) |

### 4. Спрей – продукт „Sprej s pčelinjim otrovom (100 ml)“, 12,90 €

| Поле | Текст |
|---|---|
| Етикет | Posebna cijena: 24,90 € → 12,90 € |
| Заглавие | Dodajte i sprej s pčelinjim otrovom (100 ml) — samo ovdje za 12,90 € |
| Ред под заглавието | Sprej s pčelinjim otrovom 100 ml — hladi za nekoliko sekundi, bez utrljavanja |
| Описание | Gel djeluje u dubinu s osjećajem topline, a sprej odmah hladi. Mentol, arnika i MSM – možete ga poprskati i na leđa ili križa, bez masnih ruku. |
| Бутон | Dodaj narudžbi |
| Снимка | [sprej-hr.jpg](https://cdn.jsdelivr.net/gh/mitko0oy-jpg/Mitko@73d886ee681ce3aee75ddd7245f353a092fe6e7c/landing/beevenom-hr/media/addons/sprej-hr.jpg) |

## 4а. Ъпсел след поръчката – спреят (вместо хиалуроновия крем)

Ъпселът предлага продукта „Sprej s pčelinjim otrovom (100 ml)“ на цената на добавката: 12,90 €, зачеркната 24,90 € (продуктът вече е в магазина с тези цени). Хиалуроновият крем („Hijaluronska krema za zglobove 50 g“) се маха от ъпсела. Добавките от раздел 4 не се пипат.

| Поле | Текст |
|---|---|
| Етикет | Posebna cijena: 24,90 € → 12,90 € |
| Заглавие | Dodajte i sprej s pčelinjim otrovom (100 ml) — samo ovdje za 12,90 € |
| Ред под заглавието | Sprej s pčelinjim otrovom 100 ml — hladi za nekoliko sekundi, bez utrljavanja |
| Описание | Gel djeluje u dubinu s osjećajem topline, a sprej odmah hladi. Mentol, arnika i MSM – možete ga poprskati i na leđa ili križa, bez masnih ruku. |
| Бутон „да“ | Da, dodaj narudžbi |
| Връзка „не“ | Ne, hvala |
| Снимка | [sprej-hr-mxayf101q7k3.jpg](https://content.app-sources.com/s/083212864872159871/uploads/store/sprej-hr-mxayf101q7k3.jpg) |

## 5. Правни страници

Условията, поверителността и връщането: текстовете от BeeVenom CZ, преведени на хърватски; данните на фирмата остават същите, имейлът е majstervcelar@gmail.com. Преводът е добре да се прегледа от човек, който знае езика.

## 6. Проверка (без да се изпраща поръчка)

1. https://beevenom-hr.convertbuilder.com/ – главната страница е на езика на държавата, цените са в EUR.
2. Пакет „2 + 1“ с отметнати билкови пластири → бутона за поръчка → отваря се `/checkout-sk2?add=herbal`: най-горе е карето със срока за доставка и упътването, билковите пластири са отметнати сами, в количката са „Pčelinji otrov 2+1“ (23,90 €), „Poklon: 12 flastera za zglobove“ (0), „Upute za upotrebu“ (0) и „Biljni flasteri za zglobove (12 kom)“ (4,90 €), доставка 4,50 €, общо 33,30 €.
3. Във формата държавата е Хърватия, бутонът е „Naruči uz obvezu plaćanja“, плащането – само „Plaćanje pouzećem“.
4. `/hvala` показва благодарността на езика на държавата.
5. Пробна поръчка – само ако Митко каже (после се отказва в BigArena/OrderDesk).
