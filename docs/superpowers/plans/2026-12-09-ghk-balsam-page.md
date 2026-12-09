# Страницата на балсама (ghk) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Rebuild the long product page of the balm (`/ghk-balsam`, product id `ghk`) on zdravets.eu with new copy and two new data-driven blocks, on a preview branch, without touching the live site.

**Architecture:** Everything is data in `zdravets/src/assets/`: product facts in `data.js`, long-page copy in `landing-data.js` (`LANDING.ghk` via `DETAILS.ghk`). `landing.js` already renders `sits`, `formula`, `bens`, `ings`, `vs`, `how`, `tl`, `faq`; it gets two new optional blocks, `story` and `fears`, that render nothing for products without data. `node scripts/build-zdravets.mjs` turns the sources into `landing/zdravets/*.html`.

**Tech Stack:** Plain browser JS (global consts, no modules), CSS, Node 22 `node:test` + `node:vm` for data tests, Playwright 1.63 (already on the machine) for the render check.

**Spec:** `docs/superpowers/specs/2026-12-09-ghk-balsam-page-design.md`

## Global Constraints

- Branch `claude/ghk-balsam-page`, cut from `claude/nice-fermi-jth8hl`. Never write `landing/zdravets/version.txt` and never push to `claude/nice-fermi-jth8hl` in this plan – going live needs Mitko's „да“.
- Prices, packs and store ids of the balm stay: `PACKS.ghk` = 19.90 (store 10), 29.90 (store 57), 39.90 (store 58); `GIFT_HALF.ghk` unchanged; product `name` and `shortName` unchanged.
- Label facts only: 60 г; six ingredients – телешка лой, мед от манука, масло от жожоба, витамин Е, меден пептид GHK-Cu, метиленово синьо; за лице и тяло; почти без мирис; попива без син цвят.
- Banned in every `ghk` string: екзем, акне, дерматит, псориаз, лекува, изцел, противовъзпал, шок, „количествата са ограничени“, ферма, българск (origin claims), напукан (the label excludes damaged skin).
- No reviews block, no invented numbers, no new paid images.
- Bulgarian typography: „…“ and –. Second person singular, short sentences, simple words (older buyers).
- Public repo: no cost prices.

## Review Focus

1. Other products: a product without `story` / `fears` renders exactly as before – no empty sections (checked in Task 4 on `/gel-za-stavi`).
2. Narrow phone (360 px): the new blocks and the longer bullets cause no horizontal scroll (Task 4).
3. Ingredient showcase: one card without a picture silently drops the whole showcase to the plain list – every card must resolve a picture (Task 3 test + Task 4 DOM check).
4. „Мед от манука“ must not be matched as „Меден пептид“ or vice versa by the ingredient regexes (Task 3 test).
5. The balm's packs, gift line and prices are still what the store charges (Task 1 test).

---

### Task 1: Product facts in `data.js`

**Files:**
- Modify: `zdravets/src/assets/data.js` (the `id: 'ghk'` product)
- Create: `test/zdravets-ghk.test.mjs`

**Interfaces:**
- Produces: `loadZdravets()` in the test file – evaluates `data.js` + `landing-data.js` in a `node:vm` context and returns `{ PRODUCTS, PACKS, GIFT_HALF, CONFIG, LANDING, ingCard, ingInfo }`. Later tasks add tests to the same file.

- [ ] **Step 1: Write the failing tests** – `ghk has the six label ingredients in label order`, `ghk size is 60 г`, `ghk has 4–5 bullets`, `ghk packs, store ids and gift are unchanged`, `no banned word in any ghk string` (walks every string of the product and of `LANDING.ghk` against the banned list above).
- [ ] **Step 2: Run** `node --test test/zdravets-ghk.test.mjs` – expect the ingredients, size and bullets tests to FAIL (4 ingredients, size „Балсам“).
- [ ] **Step 3: Update the product**: `size: '60 г'`, `use`, `short`, `bullets`, `ingredients` (6 pairs `[name, one line]`), `usage` (label: warm between fingers, clean dry skin, face and body).
- [ ] **Step 4: Run the tests** – expect PASS.
- [ ] **Step 5: Commit** `zdravets.eu: балсамът – фактите от етикета (60 г, 6 съставки)`.

### Task 2: Two new optional blocks in the renderer

**Files:**
- Modify: `zdravets/src/assets/landing.js` (`renderLanding`: two section builders + assembly line)
- Modify: `zdravets/src/assets/landing.css` (styles `.bv-story`, `.bv-fears`)

**Interfaces:**
- Consumes: `d.story` and `d.fears` from `LANDING[p.id]`.
- Produces (data shapes Task 3 fills):
  - `story: { eyebrow, h2: [text, accent, text?], lead, tried: [[icon, title, why]], reveal: { h3, p }, tale: { eyebrow, h2, p: [..] }, steps: [[n-title, ingredients, text]], cta }` → `<section class="bv-story">` placed right after „Познато ли ти е?“.
  - `fears: { eyebrow, h2, lead, items: [[icon, question, answer]], notFor: { h3, items: [..] }, caution }` → `<section class="bv-fears">` placed right after the ingredients.
  - Both return `''` when the key is missing.

- [ ] **Step 1: Write the failing test** `built produkt block carries the story and fears renderers` – after `node scripts/build-zdravets.mjs`, `landing/zdravets/produkt.html` contains `bv-story` and `bv-fears`.
- [ ] **Step 2: Run** – FAIL.
- [ ] **Step 3: Implement** the two builders with the page's existing helpers (`esc`, `hTxt`, `arr`, `toOffers`, `.bv-wrap`, `.bv-center`, `.bv-eyebrow`, `.bv-lead`, `.bv-btn`, `.bv-rv`) and insert them in the assembly: `sitsHtml + storyHtml + eta …` and `ingsHtml + … + fearsHtml + usesHtml …`. Styles use the theme variables already on `#product` so the blocks take the product's colour.
- [ ] **Step 4: Build and run the tests** – PASS.
- [ ] **Step 5: Commit** `zdravets.eu: два нови блока за продуктовите страници – история и „А не е ли…“`.

### Task 3: The balm's copy in `landing-data.js`

**Files:**
- Modify: `zdravets/src/assets/landing-data.js` (`LANDING.ghk` line, `DETAILS.ghk`, `ING_CARD`, `ING_INFO`)

**Interfaces:**
- Consumes: the shapes from Task 2 and the existing shapes of `sits`, `formula`, `bens`, `ings`, `vs`, `how`, `tl`, `faq` (see `DETAILS.skin` for a full example).

- [ ] **Step 1: Write the failing tests** – `LANDING.ghk has every section of the design` (keys `h1`, `sits`, `story`, `formula`, `bens`, `ings`, `fears`, `vs`, `how`, `tl`, `faq`); `tagline is the hook question` (`h1` joined === „Мажеш крем, а след час кожата пак се стяга?“); `formula stats are 6 · 60 г · 30 · 0 €`; `every showcase card resolves a picture` (for each `ings.items` name: explicit media or `ingInfo(name).img` or `ingCard(name)[2]`); `Мед от манука and Меден пептид resolve different pictures`; `story has 3 steps and fears answers smell, greasiness and colour`.
- [ ] **Step 2: Run** – FAIL.
- [ ] **Step 3: Write the copy** for all sections per the spec's „Страницата отгоре надолу“; showcase of five cards (жожоба and витамин Е share one card and the existing oils picture); widen the honey regex to match „Мед от манука“ without matching „Меден“.
- [ ] **Step 4: Run the tests** (including the banned-words test from Task 1) – PASS.
- [ ] **Step 5: Commit** `zdravets.eu: нова страница на балсама – история, формула в 3 стъпки, страхове, сравнение`.

### Task 4: Build, render check, preview branch

**Files:**
- Modify: `landing/zdravets/*.html` (build output), `landing/zdravets/README.md` (one paragraph on `story` / `fears`)

- [ ] **Step 1: Build** `node scripts/build-zdravets.mjs`; run `node --test test/zdravets-ghk.test.mjs` – PASS.
- [ ] **Step 2: Render check with Playwright** (throwaway script outside the repo): the `produkt` block for `/ghk-balsam` at 1280 px and 360 px – no console errors; section order `sp-top → bv-situ → bv-story → bv-eta → bv-formula → bv-why → bv-offers → bv-ingx-sec → bv-fears → bv-vs → bv-how → bv-timeline → bv-offers → bv-faq → bv-final`; five `.bv-ingx__card`; `document.documentElement.scrollWidth <= innerWidth` at 360 px. Same block for `/gel-za-stavi`: no `.bv-story`, no `.bv-fears`.
- [ ] **Step 3: Read the page once top to bottom** in the screenshots: every number against the spec's facts, no leftover „4 съставки“.
- [ ] **Step 4: Commit the build and push** `git -c push.negotiate=true push -u origin claude/ghk-balsam-page`. `version.txt` stays as it is.
- [ ] **Step 5: Show Mitko** desktop and phone screenshots and wait for his „да“ before any live step.
