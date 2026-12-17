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

- няма телефон (в чужбина връзката е само по имейл) – лентата горе води към пакетите;
- цени: 1 + 1 за 19,90 €, 2 + 1 + 12 пластира за 27,90 €, 3 + 1 + 12 пластира за 39,90 € с безплатна доставка
  (прагът за безплатна доставка в магазините в чужбина е 39,90 € и не се променя); в Чехия 499 / 699 / 999 Kč,
  в Унгария 7 290 / 9 990 / 14 490 Ft (също на прага за безплатна доставка там);
- няма зачеркнати цени (в чужбина няма цена за една туба, с която да се сравнява);
- доставка, срок и гаранция – както са на сайта на всяка държава;
- без „3 500+ поръчки“ (число на Здравец Натура) и без „Произведено за България“.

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
