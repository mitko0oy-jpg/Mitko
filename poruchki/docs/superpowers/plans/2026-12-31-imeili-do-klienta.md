# Имейли до клиента и отзиви – Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** OrderDesk sends the customer a „Поръчката е изпратена“ e-mail when the courier takes the parcel and, N days after delivery, an invitation to leave a review on a public page; reviews are listed in OrderDesk.

**Architecture:** A company-level module modelled on „Потвърждение с линк“ (`lib/confirm-link.mts`): settings in `settings` (`customer_mails@<company>`), a periodic runner called from `runSync`, a log table of what was sent (with the open-tracking key that `/e/<key>.gif` already serves), and a script-free public page for the review. Execution: native (this session), test-first.

**Tech Stack:** Netlify Functions (TypeScript `.mts`, no build step), Postgres migrations, Brevo through `lib/email.mts`, static HTML + JS modules in `public/`, `node --test` with `@netlify/database-dev`.

**Spec:** `docs/superpowers/specs/2026-12-31-imeili-do-klienta-design.md`

## Global Constraints

- Everything is off by default and is switched on per shop; saving `on` needs a connected e-mail (`emailSettings().configured`).
- Never a burst: „изпратена“ only for parcels with `sent_at >= shipped.onAt`; the invitation only for orders delivered (`DELIVERED_AT`) `>= review.onAt`.
- Both letters go only outside quiet hours (`quietNow()`, `REMINDER_HOURS`, 9–21 Sofia).
- Never to: `source = 'middleware'`, blocked (`notBlocked()`), an address ending in `@no.email`, an invalid address.
- The invitation never goes to a refused/returned order (`stage = 'delivered'` only), an opted-out address (`optedOut`), or an address that got an invitation in the last 60 days (any order of the company).
- A review is public only with the consent tick (`publish`); the page changes nothing on GET; one review per order; the link lives 60 days.
- Public repo: no secrets or real customer data in git; tests use `example.test` addresses and fake Brevo (`setEmailFetch`).
- Texts for customers: plain, no health claims, no invented numbers; 9 languages (bg, sk, sl, hu, cs, pl, ro, el, hr); Hungarian greets without the name.
- Deploy only after Митко says so (15 Netlify credits); work on branch `claude/imeili-klient`, commits carry `[skip netlify]`.

## Review Focus

1. A parcel whose tracking number changes (new waybill) – the customer gets a second „изпратена“ for the new number, not none and not two for the same.
2. Brevo refuses one address – that order is marked failed once and is not retried on every run; the others still go.
3. The customer opens the review link twice / posts twice / posts without a rating – nothing is overwritten, a clear page each time.
4. A review text with HTML – shown escaped in OrderDesk and on the thanks page.
5. Another company's order, review or settings never leak (every query through `inCompany`).

## File Structure

- Create `netlify/database/migrations/20261231010000_customer_mails.sql` – `order_mails`, `order_reviews`.
- Create `netlify/lib/customer-mails.mts` – settings, ready texts, letters, `runCustomerMails`, `mailStats`.
- Create `netlify/lib/reviews.mts` – review link, public read, answer, list, handled/hidden.
- Create `netlify/functions/review-page.mts` (`/r/*`), `netlify/functions/customer-mails.mts` (`/api/customer-mails`), `netlify/functions/reviews.mts` (`/api/reviews*`).
- Create `public/otzivi/index.html`, `public/assets/otzivi.js`.
- Modify `netlify/lib/email.mts` (`fromName`), `netlify/lib/reminders.mts` (`markOpened` also marks `order_mails`), `netlify/lib/sync.mts` (call the runner), `public/assets/app.js` (menu), `public/nastroiki/index.html` + `public/assets/nastroiki.js` (card `#imeili`), `public/assets/app.css`, `CLAUDE.md`, `netlify/lib/master-catalog.mts` (generated).
- Tests: `test/customer-mails.test.mjs`, `test/reviews.test.mjs`; browser check outside git (`/tmp/pw/imeili.mjs`).

---

### Task 1: Settings and the „изпратена“ letter

**Files:** migration, `lib/customer-mails.mts`, `lib/email.mts`, `test/customer-mails.test.mjs`

**Interfaces – Produces:**
- Table `order_mails (id, order_id → orders ON DELETE CASCADE, kind 'shipped'|'review', tracking_no text NOT NULL DEFAULT '', to_email, ok, error, open_key, opened_at, at)`, `UNIQUE (order_id, kind, tracking_no)`.
- `type MailSettings = { shipped: {on, onAt, shops: string[]}, review: {on, onAt, shops: string[], days: number}, usage: Record<shop, string>, texts: Partial<Record<Lang, Partial<MailTexts>>> }`; `type MailTexts = { shippedSubject, shippedText, reviewSubject, reviewText }`.
- `MAIL_TEXTS: Record<Lang, MailTexts>`; `mailTexts(cfg, lang): MailTexts` (saved override, else ready text).
- `mailSettings(): Promise<MailSettings>`; `saveMailSettings(input): Promise<MailSettings>`; `mailShops(): Promise<{id, label, lang}[]>` (active shops of the company).
- `shippedLetter(o, cfg): {subject, text, lang}` – placeholders `{име} {магазин} {продукти} {плащане} {куриер} {товарителница} {проследяване}`.
- `runCustomerMails(deadline): Promise<{skipped?: string, shipped: number, review: number, failed: number}>`.
- `sendEmail({..., fromName?})` – the sender's shown name for this letter.

- [ ] Tests first (`test/customer-mails.test.mjs`, scaffold as `test/cart-step3.test.mjs`): off by default → nothing sent; `saveMailSettings({shipped:{on:true, shops:["sk"]}})` without connected e-mail rejects `/имейл/`, with a shop of another company or an unknown one drops it and rejects `/магазин/`; switched on: an order taken by the courier after `onAt` (`stage 'shipped'`, `parcel_status 'in_transit'`) gets exactly one letter – to its address, sender name = the shop's name, text with the product lines, the tracking number and link (`tracking_url`, else `trackingUrl(courier, no)`), „при получаване“ sum for unpaid and no sum for a paid one; second run sends nothing; a new tracking number → one more; not sent: parcel sent before `onAt`, `@no.email`, `source 'middleware'`, blocked, shop not chosen, other company; Brevo refusing one address → `failed: 1`, row `ok=false`, not retried; night (`REMINDER_HOURS=0-0`) → `skipped: "night"`; language: a Slovak shop gets the Slovak ready text, a saved override wins; every language's ready texts carry `{проследяване}` / `{отзив}`.
- [ ] Run, see them fail (module missing).
- [ ] Implement; run until green; commit.

### Task 2: The review – link, public page, answer

**Files:** migration (same file), `lib/reviews.mts`, `functions/review-page.mts`, `test/reviews.test.mjs`

**Interfaces – Produces:**
- Table `order_reviews (id, order_id UNIQUE → orders ON DELETE CASCADE, token UNIQUE, created_at, expires_at, rating smallint 1..5 NULL, text, publish boolean, first_name, answered_at, handled_at, handled_by, hidden boolean)`.
- `reviewLink(orderId): Promise<string>` (`<URL>/r/<16 chars>`, same link while valid, 60 days).
- `publicReview(token): Promise<{state: "open"|"answered", lang, shop, name, items: string[]} | null>`.
- `answerReview(token, {rating, text, publish}): Promise<"saved"|"already"|"bad"|null>`.
- `REVIEW_UI: Record<Lang, {...}>` – the page's words.

- [ ] Tests first: link is stable and 16 chars; GET page 200 with CSP `default-src 'none'`, the first name and product names escaped, no phone/e-mail/family name, and GET changes nothing; unknown/short/expired token → 404; POST without rating → 400 and nothing saved; POST `rating=5&text=<b>…&publish=on` → saved once (rating, text ≤ 1000 chars, publish true, first_name); a second POST changes nothing and shows „already“; `publish` absent → false; the page of a Slovak shop is in Slovak; 61st request a minute from one IP → 429.
- [ ] Run red → implement → green → commit.

### Task 3: The invitation letter

**Files:** `lib/customer-mails.mts`, `lib/reminders.mts`, `functions/email-open.mts` (unchanged path), tests in `test/customer-mails.test.mjs`

**Interfaces – Consumes:** `reviewLink`, `optedOut`, `unsubLink`, `UNSUB_LINE`, `shopLang` (reminders.mts), `DELIVERED_AT` (sales.mts). **Produces:** `reviewLetter(o, cfg, link): {subject, text, lang}` with `{име} {магазин} {продукти} {указания} {отзив}`; `markOpened(key)` also sets `order_mails.opened_at`.

- [ ] Tests first: delivered `days` ago (and after `onAt`) → one invitation with the link `/r/<token>`, the shop's usage text when set (the line disappears when not), the unsubscribe line; not sent: delivered less than `days` ago, more than `days + 14` ago, before `onAt`, returned/refused, opted out, blocked, middleware, same address invited within 60 days (another order), already answered a review for this order; the letter's picture → `opened_at` set once (through `functions/email-open.mts`).
- [ ] Red → implement → green → commit.

### Task 4: Numbers, API, the list, the sync

**Files:** `lib/customer-mails.mts` (`mailStats`), `lib/reviews.mts` (`listReviews`, `setHandled`, `setHidden`, `reviewTotals`), `functions/customer-mails.mts`, `functions/reviews.mts`, `lib/sync.mts`, `lib/master-catalog.mts`, tests.

**Interfaces – Produces:**
- `mailStats(days = 30): {days, shipped: {sent, tracked, opened, failed}, review: {sent, tracked, opened, failed, answered, avg}}`.
- `listReviews({shop?, only?: "low"|"new", page?}): {rows: [{id, order_id, order_no, shop, shop_label, rating, text, publish, first_name, items, answered_at, handled_at, handled_by, low}], total, totals: {n, avg, low}}` – answered and not hidden; `low` = rating ≤ 3 and not handled.
- `setHandled(id, on, who)`, `setHidden(id, on)` – both check the company.
- `GET /api/customer-mails` → `{settings, shops, email: {configured}, stats, texts: MAIL_TEXTS}`; `POST` (admin) saves. `GET /api/reviews`, `POST /api/reviews/:id/handled {on}`, `POST /api/reviews/:id/hide {on}` (admin).
- `runSync` calls `runCustomerMails` right after `runConfirmLinks` with the same time guard.

- [ ] Tests first (library level): the numbers from a hand-made fixture (sent/tracked/opened/failed, answered counted for invitations of the period, avg to one decimal); list: only answered, hidden excluded, low first when `only=low`, another company's review absent and `setHandled` on it rejects; handled keeps who and when.
- [ ] Red → implement → green; `node scripts/master-catalog.mjs`; commit.

### Task 5: Screens

**Files:** `public/nastroiki/index.html`, `public/assets/nastroiki.js`, `public/otzivi/index.html`, `public/assets/otzivi.js`, `public/assets/app.js`, `public/assets/app.css`; check `/tmp/pw/imeili.mjs` (Playwright, dev server, fake data through the database).

- [ ] Browser check first: Настройки has card „Имейли до клиента“ (`#imeili`): two switches with per-shop ticks, days, usage text per shop, texts by language, the numbers line for each letter; saving without e-mail shows the reason; menu Клиенти → „Отзиви“ opens `/otzivi/` with tiles (брой, средна оценка, искат внимание), cards with stars, text (escaped), product, shop, „може да се публикува“, buttons „Прегледано“ and „Копирай“, filter „Искат внимание“.
- [ ] Red → implement → green; screenshots; commit.

### Task 6: Notes, whole suite, hand-over

- [ ] Section „Имейли до клиента и отзиви“ in `CLAUDE.md`; update the „Следва“ line.
- [ ] Whole suite in three batches (as on 31.12: `api.test.mjs` alone, then two halves); compare failures with the live code's ten known ones.
- [ ] Commit; report to Митко; ask before deploying.
