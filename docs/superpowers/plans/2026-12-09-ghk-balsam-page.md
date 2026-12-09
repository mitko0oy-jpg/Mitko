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

---

## Part 2: interactive version (spec section „Втора стъпка“)

Media is already on the branch (commit `64ac30b`, 12 webp files in `landing/zdravets/media/`); pages reference it through
`znG(file)` pinned to that commit.

### Task 5: Data – pictures, six ingredient cards, quiz logic, zones

**Files:** `zdravets/src/assets/landing-data.js`, `test/zdravets-ghk.test.mjs`

**Interfaces – produces:**
- `znG(file: string): string` – jsDelivr URL at the media commit.
- `quizPick(quiz, answers: number[3]): { pack: 'ghk1'|'ghk2'|'ghk3', oily: boolean, title: string, text: string }` –
  `answers = [area 0..2, frequency 0..2, skin 0..2]`; oily skin (`skin === 2`) counts „лице и тяло“ as „ръце, лакти и пети“;
  `area + frequency`: 0–1 → `ghk1`, 2 → `ghk2`, 3–4 → `ghk3`.
- `LANDING.ghk.ings = { mode: 'pick', hint, items: 6 × [name, tag, text, picture] }`
- `LANDING.ghk.quiz = { eyebrow, h2, lead, bg, questions: 3 × { q, options: 3 × [emoji, label] }, results: { ghk1, ghk2, ghk3: { title, text } }, oily: string }`
- `LANDING.ghk.zones = { eyebrow, h2, lead, items: 4 × [picture, title, short, tip], dose: { img, t, s } }`
- `story.tried` items gain a 4th element (picture); `story.steps` items gain a 4th element (picture).

- [ ] Tests first: six showcase cards each with a picture and `mode === 'pick'`; `quizPick` table (all 27 answers give a pack
      that exists in `PACKS.ghk`; the five pinned cases below; oily never recommends for the face); zones has four items with
      pictures and a dose; every `tried` and step has a picture; no banned word (existing test covers the new strings).
      Pinned: `[0,0,0]→ghk1`, `[1,1,0]→ghk2`, `[2,2,0]→ghk3`, `[2,0,2]→ghk1 oily`, `[2,2,2]→ghk3 oily`.
- [ ] Run – fail. Implement. Run – pass. Commit.

### Task 6: Renderers, behaviour and styles

**Files:** `zdravets/src/assets/landing.js`, `zdravets/src/assets/landing.css`, `test/zdravets-ghk.test.mjs`

- Sections: `.bv-pickr` (replaces the showcase when `ings.mode === 'pick'`), `.bv-quiz` (before the first offers),
  `.bv-zones` (after `.bv-fears`); `.bv-tried__item` gets a picture and a stamp that lands when the card scrolls in;
  `.bv-steps3` gets pictures, a sequential „light up“ and, under 860 px, a swipe row with dots.
- Behaviour in `bvEffects(root)`: picker (tabs: click and arrow keys, `aria-selected`, picture cross-fade), quiz (state in
  the DOM, result panel per pack rendered up-front, „Започни отначало“, recommended pack card gets `.bv-pack--reco`),
  zones (`aria-expanded`, one open at a time), steps dots. Tilt list gains the new cards.
- [ ] Test first: built `produkt.html` carries `bv-pickr`, `bv-quiz`, `bv-zones`. Run – fail. Implement. Run – pass. Commit.

### Task 7: Build, render check, preview

- [ ] Build; Playwright at 1280 and 390: no page errors; order `… bv-why → bv-quiz → bv-offers → bv-pickr → bv-fears → bv-zones → bv-vs …`;
      click through: each ingredient button changes the panel title and picture; the quiz with answers `[2,2,0]` shows the
      3-pack result and marks that pack card; a zone tile opens; no horizontal scroll at 390; `/gel-za-stavi` has none of the
      new sections; with reduced motion everything is visible without animation.
- [ ] Commit, push the preview branch (never `version.txt`), refresh the preview tab, show Mitko.

---

## Part 4 – премиум изглед и нова структура (`theme: 'lux'`)

**Spec:** „Четвърта стъпка“ в `docs/superpowers/specs/2026-12-09-ghk-balsam-page-design.md`.

**Constraints:** само балсамът получава `.lx`; общите блокове (productTop, landingOffers, тест, съставки, въпроси) запазват
разметката и `data-` връзките си; текст ≥ 18 px, бутони ≥ 56 px; при „намалено движение“ – без анимации; без емоджита в `.lx`.

**Review focus:** (1) страницата на гела и другите продукти да не получат `.lx` и да изглеждат както преди; (2) бутоните
„Купи сега“, „Добави в количката“ и „Избирам този пакет“ да работят и да се виждат; (3) премахването на емоджита да не
пипа ✓, −, €, цифри и JSON-а с пакетите; (4) 360–390 px без хоризонтален скрол; (5) A−/A+ (`--fs`) да уголемява и новите раздели.

### Task 8: Data – `theme`, `title`, `feel`
**Files:** `zdravets/src/assets/landing-data.js`, `test/zdravets-ghk.test.mjs`
- Produces: `LANDING.ghk.theme === 'lux'`; `LANDING.ghk.title = [h1, sub]`; `LANDING.ghk.feel = { eyebrow, h2, img, specs: 5 × [label, text] }`
  (Текстура, Мирис, След нанасяне, Цвят, Опаковка); `luxStrip(s: string): string` – маха емоджита, пази ✓ ✕ − € © ™.
- [ ] Tests first → fail → implement → pass → commit.

### Task 9: Renderer + styles
**Files:** `zdravets/src/assets/landing.js`, `zdravets/src/assets/landing.css`, `scripts/build-zdravets.mjs` (тегла на Lora), `test/…`
- `productTop` чете `d.title`; `renderLanding`: `root.classList.toggle('lx', lux)`; раздели `lx-trust`, `lx-problem`, `lx-truth`,
  `lx-origin`, `lx-feel`, `lx-ritual`, `lx-expect`, `lx-honest`; редът по спецификацията; `luxClean(root)`; без накланяне и броене в `.lx`.
- [ ] Test first: built `produkt.html` носи класовете и `d.theme === 'lux'`. Fail → implement → pass → commit.

### Task 10: Build, render check, preview
- [ ] Playwright 1280 / 390 / reduced motion: no page errors; order `sp-top > lx-problem > lx-truth > lx-origin > bv-pickr > lx-feel >
      lx-ritual > lx-expect > lx-honest > bv-quiz > bv-offers > bv-faq > bv-final`; no emoji in `#product` text; picker, quiz, zones work;
      buy buttons present; overflowX 0; min tap ≥ 48; gel page has no `.lx`.
- [ ] Commit, push the preview branch (never `version.txt`), refresh the preview tab, phone picture for Mitko.
