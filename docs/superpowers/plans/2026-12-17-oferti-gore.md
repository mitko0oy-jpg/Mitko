# Офертите горе като списък, с отметка за книжката – план

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** On the three deck pages (literature, language, math) the parent picks 1 deck / 2 decks / the three in a store-style list in the first screen and in the order block, can tick the book-game for 9,90 €, and the button goes to the order of exactly that.

**Architecture:** A small pure module (`public/assets/offer-rule.js`) holds the rule: the package key of a pick, its sum and the address of its order. A page module (`public/assets/offers.js`) draws the list in every `[data-offers]` box from one shared pick, so the first screen, the order block and the bar at the bottom always say the same. Styles in `public/assets/offers.css`; the page skins only set two colours.

**Tech Stack:** plain ES modules, `node --test`, Playwright (system Chrome) for the pages, `scripts/build-store.mjs` for the blocks.

**Spec:** `docs/superpowers/specs/2026-12-17-oferti-gore-design.md`

## Global Constraints

- Prices only from `store-config.js` / `window.EB_LANDING`: 1 deck 24,90 €, 2 decks 39,90 €, the three 49,80 € per set (1–3 sets), the book `EXTRAS.dos.price` 9,90 € (on its own `EXTRAS.dos.was` 14,90 €).
- Delivery is free from `FREE_SHIP_FROM` (49,80 €) of the whole sum, the book included.
- No book: the pick goes to its own checkout (`CHECKOUT[key]`), else `KASA?p=<key>`; two or three sets `KASA?p=trio&n=<sets>`. With the book always `KASA?…&x=dos`.
- No new products and no change in ConvertBuilder. Home, „Комплект“ and „Всички продукти“ keep „Избери тестетата“ (`bundle.js`).
- Copy: „ти“, typographic quotes „…“ and the dash –; never „теза“.
- Default pick: one deck of the page, no book.

## Review Focus

- The book ticked with two or three sets: the address keeps both (`p=trio&n=2&x=dos`) and the sum adds the book once.
- A pick that comes from another part of the page („Избери 2 тестета“, „Вземи трите“, an `eb-bundle` event with a mix the list cannot show, e.g. two of the same deck) must land on a row of the list, never on an empty or impossible pick.
- The two lists and the bar at the bottom after a change in either list: same row, same second deck, same tick, same sum, same address.
- Leaving the three decks with two sets chosen: back to one package, the sum is not multiplied.
- Without scripts each box still shows a working order link of the page's deck.

### Task 1: the rule (`public/assets/offer-rule.js`)

**Files:** Create `public/assets/offer-rule.js`; Test `test/offers.test.mjs`

**Interfaces (produces):** a pick is `{ n: 1|2|3, second: "lit"|"ezik"|"mat", sets: 1..MAX_SETS, book: boolean }`.
- `PAIRS: { lit: ["ezik","mat"], ezik: ["lit","mat"], mat: ["lit","ezik"] }` – the second-deck choices, the first is the default.
- `cleanPick(deck, pick) → pick` – always a valid pick (`n` 1–3, `second` from `PAIRS[deck]`, `sets` 1 unless `n === 3`, `book` boolean).
- `keyOf(deck, pick) → string` – `"<deck>-1"`, `comboKey` of the two decks (`duo`, `lit-mat`, `ezik-mat`), `"trio"`.
- `sumOf(deck, pick, priceOf, bookPrice = EXTRAS.dos.price) → cents`.
- `linkOf(deck, pick, { checkout, kasa }) → string`.
- `pickFromSet(deck, set, sets = 1) → { n, second, sets }` – a `{lit, ezik, mat}` count from an `eb-bundle` event to a row: three kinds → 3; two decks or kinds → 2 (the other kind, or the default second when it is two of the same); otherwise 1.

- [ ] Tests first (`node --test test/offers.test.mjs`, must fail): keys for the three pages; sums 2490 / 3990 / 4980, 9960 for two sets, +990 with the book (once, also with sets); links – `lit-1` → `/nvo/poruchka-literatura`, `ezik-mat` → `/komplekt/poruchka?p=ezik-mat`, trio → `/karti-po-matematika/poruchka-3-testeta`, two sets → `…?p=trio&n=2`, with the book `…?p=lit-1&x=dos`, `…?p=trio&x=dos`, `…?p=trio&n=2&x=dos`; `cleanPick` on junk (`n: 7`, `second` = the page's own deck, `sets: 9` with `n: 2`); `pickFromSet` for trio, `{lit:1, mat:1}` on the lit page (second `mat`), `{lit:2}` (row 2, default second), `{}` (row 1).
- [ ] Implement, run the tests, commit.

### Task 2: the list (`public/assets/offers.js`, `offers.css`)

**Files:** Create `public/assets/offers.js`, `public/assets/offers.css`, `public/karti-nvo/media/dosieta/knizhka-korica-mini.webp` (the cover at 120 px wide); Modify `public/assets/lp.js` (import), `lp-ezik.css`, `lp-mat.css` (`--of-acc`, `--of-best`).

**Interfaces:** consumes Task 1. On a page: `<div class="of" data-offers [data-offers-first]>` with a plain order link inside; the deck comes from `data-deck` of the page (`ROOT || document.body`). The order button of a `data-offers-first` box carries `data-first` (the bar at the bottom waits for it). Hooks anywhere on the page: `[data-of-names]`, `[data-of-total]` (text), `[data-of-go]` (href). Listens to `eb-bundle` (`detail.set`, `detail.sets`) and maps it with `pickFromSet`.

- [ ] The list: three radio rows (1 deck · the page's deck with „колкото 1 частен урок“; 2 decks −20% with the two second-deck chips shown while the row is picked; the three −33% with the flag „Най-изгодно“, „Безплатна доставка“, the gift and, while picked, „Брой комплекти“ − / +), the tick „Добави книжката „Литературни досиета““ (cover, „черно-бял формат“, ~~14,90 €~~ + 9,90 €), the gifts line as in `bundle.js`, the delivery line, the button „Поръчай – <sum>“ / „плащаш при получаване“.
- [ ] One shared pick per page; every box, hook and the `data-first` button follow it.
- [ ] Commit.

### Task 3: the three pages

**Files:** Modify `public/magazin/{lit-nova,ezik-nova,mat-nova}/index.html`.

- [ ] First screen: the list instead of the price row and „Вземи сега“; the red „Трите тестета с −33%“ link goes. Order block: the list instead of „Избери тестетата“; the line about the book „на следващата стъпка“ goes. „Оферти за НВО“: „Вземи трите“ becomes `href="#poruchka" data-pick-trio`. The bar at the bottom uses the hooks. `offers.css` linked, `bundle.css` unlinked.
- [ ] Playwright, 1280 and 390 px wide, the three pages: default sum 24,90 € and link; row 2 + other chip; row 3 + two sets; the tick; both lists and the bar in step; „Избери 2 тестета“ and „Вземи трите“ land on the right row; screenshots looked at.
- [ ] `npm test`, commit.

### Task 4: build, check, live

- [ ] `node scripts/cdn-publish.mjs` (the new image), `node scripts/build-store.mjs`, commit, push.
- [ ] The built blocks on the live pages before `version.txt` moves (mounted by hand from the pushed commit): the three pages, and one order with the book in the cart checkout – the book is there at 9,90 €, the delivery matches what the list said.
- [ ] `node scripts/live-blocks.mjs`, commit and push `version.txt`; the live pages checked. Notes in `landing/edubel-bg/README.md` and `CLAUDE.md`.
