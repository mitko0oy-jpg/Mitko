# Повече от един комплект от трите – план

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** A customer can order 1–3 sets of the three decks; every whole set costs the trio price.

**Architecture:** One small pure module (`public/assets/sets.js`) holds the rule: whole sets, extra decks, price, the cart checkout's query and how the checkout reads it. The cart (`store.js`), the picker (`bundle.js`) and the cart checkout (`store-kasa.js`) all use it, so the price shown and the order placed cannot drift apart.

**Tech Stack:** plain ES modules, `node --test`, Playwright for the pages.

**Spec:** `docs/superpowers/specs/2026-12-11-poveche-komplekti-design.md`

## Global Constraints

- Whole set = trio price (`LADDER[3]`, 49,80 €); deck past the whole sets = `EXTRA_DECK.price` (14,90 €); order ≤ `CART_MAX` (10) decks.
- Up to three decks nothing changes. No new ConvertBuilder products. Gifts and keys once per order.
- Copy: „ти“ on the new pages; the cart keeps its „вие“.

## Review Focus

- An old or hand-typed address `?p=trio&d=lit,ezik,mat` must order two sets (99,60 €), not a set and three extras (94,50 €).
- `n` in the address that is not a number, zero, negative or too big → 1…3 sets, never more than 10 decks.
- In the picker, deselecting a deck while two sets are chosen must drop back to one set of what is left.
- Sets/extras only with the trio: `?p=lit-mat&n=2` stays one package.
- The bottom bar and the last button of the home page must follow the picker's address and price with two sets.

### Task 1: the rule (`public/assets/sets.js`)

**Files:** Create `public/assets/sets.js`; Test `test/sets.test.mjs`

**Interfaces — Produces:**
`decksIn(c) → number`, `setsOf(c) → number`, `extrasOf(c) → {lit, ezik, mat}`, `MAX_SETS` (3),
`setsPrice(c, trio, extra?) → cents`, `setsQuery(c) → "p=trio[&n=N][&d=k,k]"`,
`orderOf(q /* has .get(name) */) → { pkg, sets, more: {lit, ezik, mat} }`.

- [ ] tests with literal prices (4980, 9960, 14940, 6470, 7960, 9450, 16430), queries and the Review Focus addresses; run, see them fail (no module)
- [ ] implement; run, see them pass
- [ ] commit

### Task 2: the cart checkout (`store-kasa.js`)

- [ ] `fill` takes `orderOf(new URLSearchParams(location.search))`: `addProduct(STORE.trio, sets)`, then the extras; gifts once
- [ ] commit

### Task 3: the cart (`store.js`)

- [ ] page check first (Playwright, fails): trio added twice → total 99,60 €, order link `p=trio&n=2`; 2+2+1 → 79,60 €, `p=trio&d=lit,ezik`
- [ ] `moreOf`, `decksPrice`, `checkoutOf` use `sets.js`; the "more decks" block: a button for a whole set and real prices on the deck buttons; the hint under the sets of a product page
- [ ] check passes; commit

### Task 4: the picker (`bundle.js`, `bundle.css`, `lp-home.js`)

- [ ] page check first (fails): with the three kinds a "Брой комплекти" row shows; + → 99,60 €, „вместо 149,40 €“, link `…?p=trio&n=2`; third + → 149,40 €, + disabled; deselecting a deck → one set of the two left (39,90 €)
- [ ] implement; the home page's bar and last button name „2 комплекта от трите“
- [ ] check passes at 360 and 1440; commit

### Task 5: live

- [ ] build, deploy, check the picker on the live pages and the cart checkout's lines and total for `?p=trio&n=2` (no order placed)
