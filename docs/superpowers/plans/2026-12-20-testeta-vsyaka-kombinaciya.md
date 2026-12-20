# Повече от 3 тестета във всяка комбинация – план

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A parent can order any mix of up to ten decks from „Избери тестетата“ and the cart; no existing price changes.

**Architecture:** The rule stays in one pure module (`public/assets/sets.js`): price past three decks, the cart checkout's address, and what the checkout orders from an address. The picker (`bundle.js`), the menu cart (`store.js`) and the cart checkout (`store-kasa.js`) go by it. The checkout rebuilds the cart from the address and derives the order again, so a hand-typed address is priced by the same rule.

**Tech Stack:** plain ES modules, `node --test`, Playwright (python, system Chrome) for the pages, `node scripts/build-store.mjs` for the ConvertBuilder blocks.

**Spec:** `docs/superpowers/specs/2026-12-20-testeta-vsyaka-kombinaciya-design.md`

## Global Constraints

- `n ≤ 3`: 24,90 / 39,90 / 49,80 € – unchanged, same checkouts as today.
- `n > 3`: `max(1, s) × 4980 + (n − 3 × max(1, s)) × 1490` cents (`s` = whole sets of the three kinds); order ≤ `CART_MAX` (10) decks.
- No new ConvertBuilder products and no price changes there. Gifts and keys once per order.
- Copy: „ти“ on the new pages and in the picker; the menu cart keeps its „вие“. Quotes „…“, dash –.
- Nothing goes live in this plan: no `live-blocks.mjs`, no `version.txt` change. Митко sees screenshots first.

## Review Focus

- A hand-typed `?p=lit2-mat&d=ezik,ezik,mat` (2+2+2) must order two whole sets (99,60 €), not a package and three extras (94,50 €).
- `?p=lit-mat&d=lit` (three decks in all) must order the package „2 × Литература + Математика“ (49,80 €), not a two-deck package plus an extra.
- An address past ten decks (`d=` with twenty kinds) is cut to ten; unknown kinds and `__proto__` are ignored.
- In the picker a tap on the box of a deck that is already picked must not remove it (only − does).
- The bottom bar and the last button of the home page must show the picker's price and address for a four-deck mix.

---

### Task 1: the rule (`public/assets/sets.js`)

**Files:** Modify `public/assets/sets.js`; Test `test/sets.test.mjs`

**Interfaces — Produces** (cart `c` = `{lit, ezik, mat}` counts):
- `baseOf(c) → string | null` – the package the order starts from: `comboKey(c)` up to three decks; past three `"trio"` with all three kinds, `"<k>-3"` with one kind, `"<a>2-<b>"` with two (`a` = the kind with more decks, a tie → `DECK_KEYS` order).
- `setsPrice(c, trio, extra = EXTRA_DECK.price) → cents` – the formula above (for `n > 3`).
- `setsQuery(c) → string` – `"p=trio[&n=N][&d=k,…]"` with all three kinds (as before), else `"p=<baseOf(c)>[&d=k,…]"` with `d` = the decks past the base, in `DECK_KEYS` order.
- `orderOf(q) → { pkg, sets, more }` – cart = decks of `p` (× `n`, 1…`MAX_SETS`, only for the trio) + `d` while there is room (`CART_MAX`); then `pkg = baseOf(cart)`, `sets = pkg === "trio" ? setsOf(cart) : 1`, `more` = the decks past them. A `p` that is not a deck package → `{ pkg: p, sets: 1, more: zeros }`.
- unchanged: `decksIn`, `setsOf`, `extrasOf`, `MAX_SETS`, `kasaLink`.

- [ ] add tests (literal values): `setsPrice` 2+0+2 → 6470, 4+0+0 → 6470, 3+0+3 → 9450, 0+0+10 → 15410, and the old ones (6470, 7960, 9960, 9450, 14940, 16430); `baseOf` 2+0+2 → `lit2-mat`, 1+0+3 → `mat2-lit`, 0+4+0 → `ezik-3`, 2+1+1 → `trio`, 1+1+0 → `duo`; `setsQuery` 2+0+2 → `p=lit2-mat&d=mat`, 0+5+0 → `p=ezik-3&d=ezik,ezik`, 3+3+2 → `p=trio&n=2&d=lit,ezik`; `orderOf` for the three Review Focus addresses, `p=lit2-mat&d=mat` → `{pkg:"lit2-mat", sets:1, more:{lit:0,ezik:0,mat:1}}`, `p=probna` → `{pkg:"probna", sets:1, more: zeros}`; round trip `orderOf(setsQuery(c))` re-prices to `setsPrice(c)` for every cart of 4…10 decks. Replace the old test „sets and extra decks go only with the three kinds“ with the second Review Focus line. Run: `node --test test/sets.test.mjs` → the new ones fail.
- [ ] implement; run → all pass
- [ ] commit

### Task 2: the picker (`public/assets/bundle.js`, `bundle.css`, `lp-home.js`)

**Files:** Modify `public/assets/bundle.js`, `public/assets/bundle.css`, `public/assets/lp-home.js`

**Interfaces — Consumes:** `baseOf`, `setsPrice`, `setsQuery`, `setsOf`, `decksIn` (Task 1); `CART_MAX`, `EXTRA_DECK` (`store-config.js`).
**Produces:** the same events as before – `eb-bundle-change` `{ key, count, price, sets, book, total }` (`key` = `baseOf(c)`; exactly `k ≥ 2` whole sets and nothing else → `count` = one set, `sets = k`, as before; any other pick → `count` = the pick, `sets = 1`) and `eb-bundle` in/out `{ set, sets, book }` (`sets > 1` on the way in multiplies `set`).

- [ ] markup: each `.bx-deck[data-k]` is a row – `button.bx-pick` (box image, `<b>` name, `<small>` „40 карти“), then `.bx-qty` (`[data-d="-1"]`, `<output>`, `[data-d="1"]`) shown when picked, or `button.bx-add[data-d="1"]` „Добави“ when not. No `.bx-sets` block. `.bx-tiers` gets a fourth `<li data-n="4">`: „всяко следващо“ / `+ 14,90 €` (from `EXTRA_DECK.price`).
- [ ] behaviour: `.bx-pick` adds the first deck and never removes; `+` works while `decksIn(c) < CART_MAX`, past it the warn note „В една поръчка влизат до 10 тестета. За повече се обади на …“ with the shake; price `n ≤ 3` as today, else `setsPrice(c, price("trio", 3))`; tier `4` is `.on` when `n > 3`; tip for `n > 3`: with `setsOf(c) ≥ 2` – „N цели комплекта от трите вида по 49,80 €[, още M × 14,90 €].“, else „Трите тестета са 49,80 €, всяко следващо – 14,90 €.“; with all three kinds and `n > 3` the gift line also names „100 въпроса и задачи“; link `n ≤ 3` as today, else `` `${kasa}?${setsQuery(c)}` `` (+ `&x=dos` with the book).
- [ ] styles: rows with a 44 px touch target for − / + / „Добави“, the name on one line, four tier cells that fit 320 px; drop the `.bx-sets*` rules and the tile-only container queries.
- [ ] `lp-home.js` `follow`: in the bottom bar a pick of more than three decks that is not whole sets is named `` `${n} тестета` ``.
- [ ] commit (checked in Task 4)

### Task 3: the menu cart and the copy (`store.js`, pages, docs)

**Files:** Modify `public/assets/store.js`, `public/magazin/nachalo-nova/index.html`, `public/magazin/index.html`, `landing/edubel-bg/README.md`, `CLAUDE.md`

**Interfaces — Consumes:** `baseOf`, `setsPrice`, `setsQuery`, `setsOf` (Task 1).

- [ ] `fits(c)` = `count(c) ≤ CART_MAX`; `pkgOf(c)` = `baseOf(c)`; − is never disabled for „only with the three kinds“; the notice for a cart that would pass ten decks stays, the „само към комплекта с трите вида“ one goes.
- [ ] the block under the lines for `n ≥ 3` and `n < CART_MAX` (any mix): „Още тестета · за второ дете, съученик или приятел“, with all three kinds the button „+ Добави комплект · <delta>“, then „Всяко тесте над трите – 14,90 € вместо 24,90 €:“ and one button per kind `+ <име> · <decksPrice(plus) − decksPrice>`; the line that explains the deck which completes a whole set stays.
- [ ] copy: the note under the packages („Нужни са ви повече тестета? Добавете ги в количката: всяко тесте над трите е 14,90 €, а втори комплект от трите вида – 49,80 €.“) shows on every product page with packages; FAQ „Мога ли да поръчам повече от три тестета?“ on both home pages: „Да – до 10 тестета в една поръчка, в каквато и да е комбинация. … всяко тесте над трите е 14,90 €, а всеки цял комплект от трите вида – 49,80 €. За клас, училище или читалище …“.
- [ ] README and CLAUDE.md: the paragraph about more than three decks says the new rule.
- [ ] commit

### Task 4: build and check

- [ ] `node --test test/sets.test.mjs test/offers.test.mjs test/promo.test.mjs` → pass
- [ ] `node scripts/build-store.mjs` → blocks in `landing/edubel-bg/` rebuilt
- [ ] Playwright, 390 × 844 and 1280 × 800, pages `/magazin/nachalo-nova/`, `/magazin/lit-nova/`, `/magazin/produkti/`: for the picks 1+0+0, 1+1+0, 1+1+1, 2+0+2, 2+1+1, 2+2+2, 3+0+3, 0+0+10 the shown price and the button address equal `24,90 → own checkout`, `39,90`, `49,80 → the trio's checkout`, `64,70 → ?p=lit2-mat&d=mat`, `64,70 → ?p=trio&d=lit`, `99,60 → ?p=trio&n=2`, `94,50 → ?p=lit-3&d=mat,mat,mat`… (from `setsQuery`), `154,10`; a tap on a picked box keeps it; the eleventh deck shows the note; the home page's bottom bar follows. Screenshots of the picker for Митко.
- [ ] commit the blocks; push the work branch only (not live)
