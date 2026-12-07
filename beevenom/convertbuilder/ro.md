# BeeVenom гел – Румъния: какво се настройва в ConvertBuilder

Сайт: **beevenom-ro.convertbuilder.com**. Работи се само в този сайт – другите сайтове не се пипат. Текстовете в таблиците се копират точно както са (на езика на държавата). Главната страница, карето над формата и благодарността идват готови от Netlify – в ConvertBuilder за тях стои само по един ред код.

## 1. Настройки на сайта и магазина

| Какво | Стойност |
|---|---|
| Език на сайта | румънски (Română) |
| Държава (по подразбиране във формата за поръчка) | Румъния (România) – да не е „САЩ“ |
| Валута | RON (вече е така) |
| Пиксел на Meta | 1697322998733534 (вече е така) |
| Имейл на магазина (поръчки и писма до клиентите) | majstervcelar@gmail.com |
| Доставка – един начин | „Livrare prin curier la adresă“ – 22,90 lei; безплатна при поръчка от 199,90 lei |
| Плащане – само | „Plata ramburs“ (наложен платеж), без такса; другите начини изключени |
| Текст на бутона на формата | „Comandă cu obligație de plată“ |

## 2. Продукти в магазина

Снимките са с надписи на езика на държавата: всяка връзка от колона „Снимка“ се отваря в браузъра, снимката се запазва и се качва към продукта (и към добавката в раздел 4). Упътването може да е без снимка или със същата като в BeeVenom CZ.

| Име (точно така) | Цена | Зачеркната цена | Снимка |
|---|---|---|---|
| Venin de albine – 1 tub | 89,90 lei | 99,90 lei | [produkt.jpg](https://cdn.jsdelivr.net/gh/mitko0oy-jpg/Mitko@73d886ee681ce3aee75ddd7245f353a092fe6e7c/landing/beevenom-ro/media/produkt.jpg) |
| Venin de albine 1+1 | 99,90 lei | 179,80 lei | [pack-11.jpg](https://cdn.jsdelivr.net/gh/mitko0oy-jpg/Mitko@73d886ee681ce3aee75ddd7245f353a092fe6e7c/landing/beevenom-ro/media/pack-11.jpg) |
| Venin de albine 2+1 | 119,90 lei | 269,70 lei | [pack-2.jpg](https://content.app-sources.com/s/1411503195754595/uploads/store/pack-2-mxda3l9ie37z.jpg) |
| Venin de albine 3+2 | 149,90 lei | 449,50 lei | [pack-3.jpg](https://content.app-sources.com/s/1411503195754595/uploads/store/pack-3-mxda3tvfpuzi.jpg) |
| Cadou: 12 plasturi pentru articulații | 0 | 49,90 lei | [podarak-12-ro.jpg](https://content.app-sources.com/s/1411503195754595/uploads/store/podarak-12-ro-mxd4fcqtte8f.jpg) |
| Instrucțiuni de utilizare | 0 | – | – |
| Plasturi din plante pentru articulații (12 buc.) | 24,90 lei | 64,90 lei | [naplasti-kolena-ro.jpg](https://cdn.jsdelivr.net/gh/mitko0oy-jpg/Mitko@73d886ee681ce3aee75ddd7245f353a092fe6e7c/landing/beevenom-ro/media/addons/naplasti-kolena-ro.jpg) |
| Plasturi tibetani (8 buc.) | 18,90 lei | 39,90 lei | [naplast-tibet-ro.jpg](https://cdn.jsdelivr.net/gh/mitko0oy-jpg/Mitko@73d886ee681ce3aee75ddd7245f353a092fe6e7c/landing/beevenom-ro/media/addons/naplast-tibet-ro.jpg) |
| Plasturi cu venin de albine și plante (8 buc.) | 18,90 lei | 39,90 lei | [naplast-vcelijed-ro.jpg](https://cdn.jsdelivr.net/gh/mitko0oy-jpg/Mitko@73d886ee681ce3aee75ddd7245f353a092fe6e7c/landing/beevenom-ro/media/addons/naplast-vcelijed-ro.jpg) |
| Spray cu venin de albine (100 ml) | 64,90 lei | 124,90 lei | [sprej-ro.jpg](https://cdn.jsdelivr.net/gh/mitko0oy-jpg/Mitko@73d886ee681ce3aee75ddd7245f353a092fe6e7c/landing/beevenom-ro/media/addons/sprej-ro.jpg) |

## 3. Страниците

Старите страници в сайта (словашкото копие, „Landing-page“ и др.) се изтриват или скриват. Ако ConvertBuilder позволява, страниците за поръчка се копират от BeeVenom CZ (там формата и 4-те добавки вече са подредени) и после се сменят продуктите и текстовете. След поръчката: ъпсел със спрея (раздел 4а), после благодарността.

| Адрес | Какво има на страницата | След поръчката |
|---|---|---|
| `/` (началната) | само елемент „Код“: `<script src="https://beevenom-strani.netlify.app/gel-ro.js"></script>` | – |
| `/checkout-sk1` | 1) най-горе елемент „Код“: `<script src="https://beevenom-strani.netlify.app/poruchka-ro.js"></script>`; 2) формата за поръчка с „Venin de albine – 1 tub“ + „Instrucțiuni de utilizare“; 3) 4-те добавки от раздел 4 | `/multumim` |
| `/checkout-sk11` | 1) най-горе елемент „Код“: `<script src="https://beevenom-strani.netlify.app/poruchka-ro.js"></script>`; 2) формата за поръчка с „Venin de albine 1+1“ + „Instrucțiuni de utilizare“; 3) 4-те добавки от раздел 4 | `/multumim-11` |
| `/checkout-sk2` | 1) най-горе елемент „Код“: `<script src="https://beevenom-strani.netlify.app/poruchka-ro.js"></script>`; 2) формата за поръчка с „Venin de albine 2+1“ + „Cadou: 12 plasturi pentru articulații“ + „Instrucțiuni de utilizare“; 3) 4-те добавки от раздел 4 | `/multumim-2` |
| `/checkout-sk3` | 1) най-горе елемент „Код“: `<script src="https://beevenom-strani.netlify.app/poruchka-ro.js"></script>`; 2) формата за поръчка с „Venin de albine 3+2“ + „Cadou: 12 plasturi pentru articulații“ + „Instrucțiuni de utilizare“; 3) 4-те добавки от раздел 4 | `/multumim-3` |
| `/multumim`, `/multumim-11`, `/multumim-2`, `/multumim-3` | само елемент „Код“: `<script src="https://beevenom-strani.netlify.app/blagodarim-ro.js"></script>` | – |

Заглавия на страниците (SEO): началната – „Venin de albine pentru articulații – gel BeeVenom“ (описание: „Gel cu venin de albine, turmeric, ceai verde și vitamina D3. Plata ramburs, 30 de zile de probă.“); страниците за поръчка – „Comandă – gel BeeVenom“; благодарността – „Vă mulțumim pentru comandă – BeeVenom“.

## 4. Добавките във формата за поръчка (order bumps)

На четирите страници за поръчка, в този ред. **Текстовете се копират точно** – скриптът над формата разпознава по тях коя добавка да отметне, когато клиентът я е избрал на главната страница.

### 1. Билкови пластири – продукт „Plasturi din plante pentru articulații (12 buc.)“, 24,90 lei

| Поле | Текст |
|---|---|
| Етикет | Preț special: 64,90 lei → 24,90 lei |
| Заглавие | Adăugați și plasturi din plante pentru articulații — doar aici la 24,90 lei |
| Ред под заглавието | Pachet de plasturi din plante (12 buc.) — 24,90 lei în loc de 64,90 lei |
| Описание | Plasturi din plante pentru genunchi, spate, umeri și alte zone solicitate. Se lipesc direct pe locul dureros și creează treptat o senzație plăcută de căldură, care ajută zona să se relaxeze. Sunt subțiri, discreți și îi puteți purta sub haine până la 8 ore. |
| Бутон | Adaugă la comandă |
| Снимка | [naplasti-kolena-ro.jpg](https://cdn.jsdelivr.net/gh/mitko0oy-jpg/Mitko@73d886ee681ce3aee75ddd7245f353a092fe6e7c/landing/beevenom-ro/media/addons/naplasti-kolena-ro.jpg) |

### 2. Тибетски пластири – продукт „Plasturi tibetani (8 buc.)“, 18,90 lei

| Поле | Текст |
|---|---|
| Етикет | Preț special: 39,90 lei → 18,90 lei |
| Заглавие | Adăugați plasturi tibetani cu 6 tipuri de veninuri de origine animală |
| Ред под заглавието | Plasturi tibetani – 8 buc. pentru articulații și mușchi solicitați |
| Описание | Formulă mai puternică pentru articulații și mușchi solicitați. Combinația de 6 tipuri de veninuri de origine animală țintește zonele cu durere, rigiditate și tensiune — genunchi, spate, umeri și alte zone solicitate. Acționează până la 8 ore, se aplică ușor și sunt potriviți pentru utilizarea zilnică. |
| Бутон | Adaugă la comandă |
| Снимка | [naplast-tibet-ro.jpg](https://cdn.jsdelivr.net/gh/mitko0oy-jpg/Mitko@73d886ee681ce3aee75ddd7245f353a092fe6e7c/landing/beevenom-ro/media/addons/naplast-tibet-ro.jpg) |

### 3. Пластири с пчелна отрова – продукт „Plasturi cu venin de albine și plante (8 buc.)“, 18,90 lei

| Поле | Текст |
|---|---|
| Етикет | Preț special: 39,90 lei → 18,90 lei |
| Заглавие | Adăugați un pachet de plasturi cu venin de albine și plante doar la 18,90 lei |
| Ред под заглавието | Plasture cu venin de albine pentru articulații, mușchi și tendoane |
| Описание | Pentru o acțiune locală rapidă în caz de durere, rigiditate și tensiune în articulații și mușchi. |
| Бутон | Adaugă la comandă |
| Снимка | [naplast-vcelijed-ro.jpg](https://cdn.jsdelivr.net/gh/mitko0oy-jpg/Mitko@73d886ee681ce3aee75ddd7245f353a092fe6e7c/landing/beevenom-ro/media/addons/naplast-vcelijed-ro.jpg) |

### 4. Спрей – продукт „Spray cu venin de albine (100 ml)“, 64,90 lei

| Поле | Текст |
|---|---|
| Етикет | Preț special: 124,90 lei → 64,90 lei |
| Заглавие | Adăugați și spray-ul cu venin de albine (100 ml) — doar aici la 64,90 lei |
| Ред под заглавието | Spray cu venin de albine 100 ml — răcorește în câteva secunde, fără frecare |
| Описание | Gelul acționează în profunzime cu o senzație de căldură, iar spray-ul răcorește imediat. Mentol, arnică și MSM – îl puteți pulveriza și pe spate sau pe zona lombară, fără mâini unsuroase. |
| Бутон | Adaugă la comandă |
| Снимка | [sprej-ro.jpg](https://cdn.jsdelivr.net/gh/mitko0oy-jpg/Mitko@73d886ee681ce3aee75ddd7245f353a092fe6e7c/landing/beevenom-ro/media/addons/sprej-ro.jpg) |

## 4а. Ъпсел след поръчката – спреят (вместо хиалуроновия крем)

Ъпселът предлага продукта „Spray cu venin de albine (100 ml)“ на цената на добавката: 64,90 lei, зачеркната 124,90 lei (продуктът вече е в магазина с тези цени). Хиалуроновият крем („Cremă hialuronică pentru articulații 50 g“) се маха от ъпсела. Добавките от раздел 4 не се пипат.

| Поле | Текст |
|---|---|
| Етикет | Preț special: 124,90 lei → 64,90 lei |
| Заглавие | Adăugați și spray-ul cu venin de albine (100 ml) — doar aici la 64,90 lei |
| Ред под заглавието | Spray cu venin de albine 100 ml — răcorește în câteva secunde, fără frecare |
| Описание | Gelul acționează în profunzime cu o senzație de căldură, iar spray-ul răcorește imediat. Mentol, arnică și MSM – îl puteți pulveriza și pe spate sau pe zona lombară, fără mâini unsuroase. |
| Бутон „да“ | Da, adaugă la comandă |
| Връзка „не“ | Nu, mulțumesc |
| Снимка | [sprej-ro-mxcei8nmsk0m.jpg](https://content.app-sources.com/s/1411503195754595/uploads/store/sprej-ro-mxcei8nmsk0m.jpg) |

## 5. Правни страници

Условията, поверителността и връщането: текстовете от BeeVenom CZ, преведени на румънски; данните на фирмата остават същите, имейлът е majstervcelar@gmail.com. Преводът е добре да се прегледа от човек, който знае езика.

## 6. Проверка (без да се изпраща поръчка)

1. https://beevenom-ro.convertbuilder.com/ – главната страница е на езика на държавата, цените са в RON.
2. Пакет „2 + 1“ с отметнати билкови пластири → бутона за поръчка → отваря се `/checkout-sk2?add=herbal`: най-горе е карето със срока за доставка и упътването, билковите пластири са отметнати сами, в количката са „Venin de albine 2+1“ (119,90 lei), „Cadou: 12 plasturi pentru articulații“ (0), „Instrucțiuni de utilizare“ (0) и „Plasturi din plante pentru articulații (12 buc.)“ (24,90 lei), доставка 22,90 lei, общо 167,70 lei.
3. Във формата държавата е Румъния, бутонът е „Comandă cu obligație de plată“, плащането – само „Plata ramburs“.
4. `/multumim` показва благодарността на езика на държавата.
5. Пробна поръчка – само ако Митко каже (после се отказва в BigArena/OrderDesk).
