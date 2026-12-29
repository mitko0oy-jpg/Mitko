# Крем за кожа BeeVenom в чужбина (SK, SI, HU, HR, CZ)

Преведената версия на страницата „Кошер“ (zdravets.eu/krem-pchelna-otrova-koja) за сайтовете в чужбина.
Отделна е от всичко работещо: нови страници, свой loader и свой `version.txt` – страниците на гела и на
крема за стави (`landing/bv/`, клон `claude/funny-cannon-3oqu22`) не се пипат.

| Държава | Сайт | Страница | Блок |
|---|---|---|---|
| Словакия | vcelijed.eu | `/krem-na-pokozku` | `koja-sk` |
| Словения | beevenom-sl.convertbuilder.com | `/krema-za-kozo` | `koja-sl` |
| Унгария | beevenom-hu.convertbuilder.com | `/krem-problemas-borre` | `koja-hu` |
| Хърватия | beevenom-hr.convertbuilder.com | `/krema-za-kozu` | `koja-hr` |
| Чехия | beevenom-cz.convertbuilder.com | `/krem-na-pokozku` | `koja-cs` |

В ConvertBuilder страницата съдържа само един елемент „Код“ с един ред:

```
<script src="https://cdn.jsdelivr.net/gh/mitko0oy-jpg/Mitko@<commit>/landing/bvkoja/load.js" data-bvk="koja-sk"></script>
```

## Какво е различно от българската страница

- няма телефон (в чужбина връзката е само по имейл) – лентата горе води към пакетите; няма коледна украса;
- пакети (29.12.2026, като в България): 1, 2, 3 и 4 туби за 15,90 / 19,90 / 27,90 / 35,90 €; в Чехия 399 / 499 / 699 / 899 Kč,
  в Унгария 5 790 / 7 290 / 9 990 / 12 990 Ft; към 3 и 4 туби – 12 пластира за стави;
- 4 туби са БЕЗ безплатна доставка: прагът в магазините в чужбина е 39,90 € / 999 Kč / 14 490 Ft и важи и за гела, затова не се пипа;
- доставка, срок и гаранция – както са на сайта на всяка държава;
- без „3 500+ поръчки“ (число на Здравец Натура) и без „Произведено за България“.

## Поръчката

„Купи“ води към една страница за поръчка на държава с избрания пакет (`url_order` + `?p=1…4`): SK и CZ `/koza-objednavka`,
SI `/koza-narocilo`, HR `/koza-narudzba`, HU `/bor-rendeles`. Във формата на ConvertBuilder са четирите продукта, а клиентът избира един от тях
(настройката „Позволи клиентите сами да изберат продукта“), в реда 1, 2, 3, 4 туби. `landing/bvkoja/kasa.js` само избира пакета от адреса и слага снимките.

| Пакет | Код (SKU) | SK, CZ | HU, SI | HR |
|---|---|---|---|---|
| 1 туба | `bvsc_1` | 28 | 27 | 25 |
| 2 туби | `bvsc_1-2` | 29 | 28 | 26 |
| 3 туби + 12 пластира | `bvsc_1-3-jmp_1` | 30 | 29 | 27 |
| 4 туби + 12 пластира | `bvsc_1-4-jmp_1` | 31 | 30 | 28 |

## Как се променя

- подредбата: `bvkoja/template.html` – прави се от българската страница с `python3 bvkoja/tools/make_template.py`
  (само ако българската страница е променена по подредба);
- текстовете: `bvkoja/texts/<език>.json` (`bg.json` е само за справка); `{p21}`, `{ship_addr}` и др. идват от настройките;
- цени, доставка, адреси на поръчката, снимки: `bvkoja/config.json`;
- стилове: `zdravets/src/assets/koja.css` (общи с българската страница) + `bvkoja/base.css` и `bvkoja/extra.css`.

```
node scripts/build-bvkoja.mjs        # bvkoja/ → landing/bvkoja/koja-<език>.html (спира при липсващ текст или кирилица)
git commit … && git push               # блоковете трябва да са в GitHub (клон claude/koja-chuzhbina)
git rev-parse HEAD > landing/bvkoja/version.txt && git commit … && git push   # новата версия излиза до няколко минути
```

Цените в `config.json` трябва да са същите като на продуктите в магазина на сайта.
