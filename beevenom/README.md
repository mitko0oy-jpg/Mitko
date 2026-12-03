# BeeVenom (SK, SI, HU) – страниците като код

Направено като сайта за картите (edubel.bg) и Здравец Натура: в ConvertBuilder всяка страница съдържа
само един елемент „Код“ с един ред, а самата страница идва от тази папка през jsDelivr.

```
<script src="https://cdn.jsdelivr.net/gh/mitko0oy-jpg/Mitko@<commit>/landing/bv/load.js" data-bv="krem-sk"></script>
```

Всеки продукт е **отделна лендинг страница** със свой линк за рекламите. От една страница не се стига
до друг продукт: няма меню, каталог или линкове към другите продукти.

## Страниците

| Продукт | Държава | Страница в ConvertBuilder | `data-bv` |
|---|---|---|---|
| Крем за стави | SK | vcelijed.eu/krem-na-klby (funnel `2`) | `krem-sk` |
| Крем за стави | SI | beevenom-sl.convertbuilder.com/krema-za-sklepe (funnel `beevenom-sk`) | `krem-sl` |
| Крем за стави | HU | beevenom-hu.convertbuilder.com/izuleti-krem (funnel `beevenom-hu`) | `krem-hu` |
| Гел за стави | SK | vcelijed.eu/ (началната страница) | `gel-sk` |
| Гел за стави | SI | beevenom-sl.convertbuilder.com/ (началната страница) | `gel-sl` |
| Гел за стави | HU | beevenom-hu.convertbuilder.com/ (началната страница) | `gel-hu` |

**Кремът** е сменен на трите сайта (3 декември 2026): в krem-na-klby, krema-za-sklepe и izuleti-krem стои
само редът с `load.js`. Старият код (цялата страница, вмъкната на ръка) е запазен в страница `krem-staro`
във всяка фуния – ако нещо се обърка, оттам се връща.

**Гелът** е готов като код, но в ConvertBuilder още стои старият: в SK – елемент „Код“, в SI и HU –
„Code Pro“ (отделни HTML, CSS и JS; CSS-ът – забраната за маркиране и копиране – е в началото на блоковете
`gel-sl` и `gel-hu`, а JS частта е празна). При смяната в SI и HU се заменя само „Code Pro“; лентата
най-горе в HU („AJÁNDÉK…“) е отделен елемент „Код“ и си остава.

## Поръчките

Остават в ConvertBuilder: бутоните водят към страниците за поръчка на същия сайт (формата, ъпселите и
благодарностите са там) – кремът към `/krem-checkout1`, `/krem-checkout11`, `/krem-checkout2` и
`/krem-checkout3`; гелът в SK към `/checkout-sk1`, `-sk11`, `-sk2`, `-sk3`, в SI към `/checkout-sk1` (така
се казва и там), `/checkout-sl11`, `/checkout-sl2`, `/checkout-sl-3`, в HU към `/checkout1`, `11`, `2`, `3`.
Затова поръчките влизат в BigArena и в OrderDesk както преди. Цената в текстовете трябва да е същата като в магазина.

## Как се променя

Всеки продукт има един шаблон за трите езика и един файл с текстовете:

- `beevenom/src/<продукт>/template.html` – видът, подредбата и кодът (общи за трите държави);
  `{{t001}}` е текст от `texts.json`, `{{lang}}` е кодът на езика (`sk`, `sl`, `hu`).
- `beevenom/src/<продукт>/texts.json` – всеки текст на трите езика един до друг:
  `"t010": {"sk": "…", "sl": "…", "hu": "…"}`.

```
node scripts/build-beevenom.mjs     # beevenom/src → landing/bv/<продукт>-<език>.html
git commit … && git push              # блоковете трябва да са в GitHub
node scripts/live-beevenom.mjs      # записва commit-а в landing/bv/version.txt
git commit … && git push              # страниците се сменят до 5 минути, без ConvertBuilder
```

`load.js` чете `version.txt` от клона `claude/funny-cannon-3oqu22`
(`raw.githubusercontent.com`, кешира се около 5 минути). Ако не успее, зарежда commit-а от адреса на самия
`load.js`. Репото е публично: тук няма тайни и себестойности.

## Нов продукт от съществуваща страница

Ако страницата в ConvertBuilder е цял HTML документ в елемент „Код“ или „Code Pro“ (като крема и гела),
шаблонът се прави сам от живите страници на трите езика:

```
python3 beevenom/tools/extract.py <продукт> sk=<адрес> sl=<адрес> hu=<адрес>
```

Скриптът взима най-големия такъв елемент на страницата и CSS-а на „Code Pro“ (от `<head>`), сравнява
езиците ред по ред (и когато имат различен брой редове) и спира, ако сглобените от шаблона страници не са
същите като живите.

## Проверка преди смяна

Новата страница се пробва първо на копие на страницата в ConvertBuilder (тестов адрес), после се
сменя истинската – само с одобрение от Митко.
