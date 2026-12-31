// Отзивите на клиентите: личен линк към страница без вход (/r/<16 знака>), един отзив на поръчка, списъкът в
// OrderDesk. Отзивът е за публикуване само с отметката за съгласие. Отварянето на линка не променя нищо.
import { randomInt } from "node:crypto";
import { one, q } from "./db.mts";
import { env, HttpError } from "./http.mts";
import { shopLang, type Lang } from "./reminders.mts";
import { shopName } from "./sms.mts";
import { inCompany } from "./tenant.mts";

const CHARS = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
const newToken = () => Array.from({ length: 16 }, () => CHARS[randomInt(CHARS.length)]).join("");
const linkOf = (token: string) => `${env("URL") || "https://mitko-poruchki.netlify.app"}/r/${token}`;
const firstName = (name: unknown) => String(name || "").trim().split(/\s+/)[0] || "";
export const LINK_DAYS = 60;

/** The customer's link for this order: the same one while it is valid. */
export async function reviewLink(orderId: number): Promise<string> {
  const own = await one(`SELECT o.id FROM orders o WHERE o.id = $1 AND ${inCompany("o.shop")}`, [orderId]);
  if (!own) throw new HttpError(404, "not_found", "Няма такава поръчка.");
  const row = await one<{ token: string }>(
    `INSERT INTO order_reviews AS r (order_id, token, expires_at) VALUES ($1, $2, now() + make_interval(days => $3))
     ON CONFLICT (order_id) DO UPDATE SET
       token = CASE WHEN r.expires_at > now() OR r.answered_at IS NOT NULL THEN r.token ELSE excluded.token END,
       expires_at = CASE WHEN r.expires_at > now() OR r.answered_at IS NOT NULL THEN r.expires_at ELSE excluded.expires_at END
     RETURNING token`,
    [orderId, newToken(), LINK_DAYS],
  );
  return linkOf(row!.token);
}

export type PublicReview = { state: "open" | "answered"; lang: Lang; shop: string; name: string; items: string[] };

const FIND = `SELECT r.id, r.answered_at, o.customer_name, o.items, o.shop, s.label AS shop_label, s.domain AS shop_domain, s.currency AS shop_currency
                FROM order_reviews r JOIN orders o ON o.id = r.order_id JOIN shops s ON s.id = o.shop
               WHERE r.token = $1 AND (r.expires_at > now() OR r.answered_at IS NOT NULL)`;
const publicOf = (r: any): PublicReview => ({
  state: r.answered_at ? "answered" : "open",
  lang: shopLang({ id: r.shop, label: r.shop_label, domain: r.shop_domain, currency: r.shop_currency }),
  shop: shopName(r.shop_label, r.shop_domain),
  name: firstName(r.customer_name),
  items: (Array.isArray(r.items) ? r.items : []).slice(0, 12).map((i: any) => String(i?.name || "").trim()).filter(Boolean),
});

/** What the page shows – no contacts, no family name. Null for a wrong or expired link. */
export async function publicReview(token: string): Promise<PublicReview | null> {
  if (!/^[A-Za-z0-9]{16}$/.test(token)) return null;
  const r = await one<any>(FIND, [token]);
  return r ? publicOf(r) : null;
}

/** The customer's answer – kept once. "bad" = no rating from 1 to 5; null = a wrong or expired link. */
export async function answerReview(token: string, a: { rating: unknown; text?: unknown; publish?: unknown }): Promise<{ result: "saved" | "already" | "bad"; review: PublicReview } | null> {
  if (!/^[A-Za-z0-9]{16}$/.test(token)) return null;
  const r = await one<any>(FIND, [token]);
  if (!r) return null;
  const review = publicOf(r);
  if (r.answered_at) return { result: "already", review };
  const rating = Number(a.rating);
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) return { result: "bad", review };
  const text = (typeof a.text === "string" ? a.text : "").replace(/\r\n/g, "\n").trim().slice(0, 1000);
  const saved = await one(
    `UPDATE order_reviews SET rating = $2, text = $3, publish = $4, first_name = $5, answered_at = now() WHERE id = $1 AND answered_at IS NULL RETURNING id`,
    [r.id, rating, text, a.publish === true, review.name],
  );
  return { result: saved ? "saved" : "already", review: { ...review, state: "answered" } };
}

// ---- the list in OrderDesk ----
const LOW = "(r.rating <= 3 AND r.handled_at IS NULL)"; // asks for attention until someone looks at it
const PER = 50;

/** The answered, not hidden reviews of the company, newest first. `only`: "low" – asking for attention, "new" – not looked at. */
export async function listReviews(f: { shop?: string; only?: string; page?: number } = {}) {
  const params: unknown[] = [];
  let scope = `${inCompany("o.shop")} AND r.answered_at IS NOT NULL AND NOT r.hidden`;
  if (f.shop) {
    params.push(f.shop);
    scope += ` AND o.shop = $${params.length}`;
  }
  const where = scope + (f.only === "low" ? ` AND ${LOW}` : f.only === "new" ? " AND r.handled_at IS NULL" : "");
  const FROM = "FROM order_reviews r JOIN orders o ON o.id = r.order_id JOIN shops s ON s.id = o.shop";
  const page = Math.max(1, Math.round(Number(f.page) || 1));
  const rows = await q<any>(
    `SELECT r.id, r.order_id, o.order_no, o.shop, s.label AS shop_label, r.rating, r.text, r.publish, r.first_name, o.items, r.answered_at, r.handled_at, r.handled_by, ${LOW} AS low
       ${FROM} WHERE ${where} ORDER BY r.answered_at DESC, r.id DESC LIMIT ${PER} OFFSET ${(page - 1) * PER}`,
    params,
  );
  const total = await one<any>(`SELECT count(*)::int AS n ${FROM} WHERE ${where}`, params);
  const t = await one<any>(`SELECT count(*)::int AS n, avg(r.rating)::float AS avg, count(*) FILTER (WHERE ${LOW})::int AS low ${FROM} WHERE ${scope}`, params);
  return {
    rows: rows.map((r) => ({ ...r, id: Number(r.id), order_id: Number(r.order_id), items: (Array.isArray(r.items) ? r.items : []).slice(0, 12).map((i: any) => String(i?.name || "").trim()).filter(Boolean) })),
    total: total?.n || 0,
    page,
    per: PER,
    totals: { n: t?.n || 0, avg: t?.avg == null ? null : Math.round(t.avg * 10) / 10, low: t?.low || 0 },
  };
}

async function change(id: number, set: string, params: unknown[]) {
  const done = await one(
    `UPDATE order_reviews r SET ${set} FROM orders o WHERE r.id = $1 AND o.id = r.order_id AND ${inCompany("o.shop")} RETURNING r.id`,
    [id, ...params],
  );
  if (!done) throw new HttpError(404, "not_found", "Няма такъв отзив.");
}
/** „Прегледано“ – who looked at it and when; `on = false` takes it back. */
export const setHandled = (id: number, on: boolean, who: string) =>
  change(id, "handled_at = CASE WHEN $2 THEN now() END, handled_by = CASE WHEN $2 THEN $3 END", [on, String(who || "").slice(0, 80)]);
/** Hidden reviews leave the list (spam, a test); nothing is deleted. */
export const setHidden = (id: number, on: boolean) => change(id, "hidden = $2", [on]);

// The words of the page, in the language of the shop.
type Ui = { title: string; intro: string; rate: string; text: string; consent: string; send: string; needRating: string; thanksTitle: string; thanks: string; already: string; invalidTitle: string; invalid: string; wait: string };
export const REVIEW_UI: Record<Lang, Ui> = {
  bg: { title: "Как Ви се стори поръчката?", intro: "Поръчката Ви от {магазин}:", rate: "Вашата оценка", text: "Какво Ви хареса и какво не? (по желание)", consent: "Съгласен/съгласна съм отзивът ми да бъде публикуван с малкото ми име.", send: "Изпрати отзива", needRating: "Моля, изберете оценка от 1 до 5.", thanksTitle: "Благодарим Ви!", thanks: "Получихме отзива Ви.", already: "Вече получихме отзива Ви за тази поръчка.", invalidTitle: "Линкът не е валиден", invalid: "Изтекъл е или е непълен. Отворете го пак от имейла.", wait: "Опитайте пак след минута." },
  sk: { title: "Ako ste spokojní s objednávkou?", intro: "Vaša objednávka z {магазин}:", rate: "Vaše hodnotenie", text: "Čo sa vám páčilo a čo nie? (nepovinné)", consent: "Súhlasím so zverejnením mojej recenzie s mojím krstným menom.", send: "Odoslať recenziu", needRating: "Vyberte, prosím, hodnotenie od 1 do 5.", thanksTitle: "Ďakujeme!", thanks: "Vašu recenziu sme dostali.", already: "Recenziu k tejto objednávke sme už dostali.", invalidTitle: "Odkaz nie je platný", invalid: "Vypršal alebo je neúplný. Otvorte ho znova z e-mailu.", wait: "Skúste to znova o minútu." },
  sl: { title: "Kako ste zadovoljni z naročilom?", intro: "Vaše naročilo iz {магазин}:", rate: "Vaša ocena", text: "Kaj vam je bilo všeč in kaj ne? (neobvezno)", consent: "Strinjam se, da se moje mnenje objavi z mojim imenom.", send: "Pošlji mnenje", needRating: "Prosimo, izberite oceno od 1 do 5.", thanksTitle: "Hvala!", thanks: "Vaše mnenje smo prejeli.", already: "Mnenje za to naročilo smo že prejeli.", invalidTitle: "Povezava ni veljavna", invalid: "Potekla je ali je nepopolna. Odprite jo znova iz e-pošte.", wait: "Poskusite znova čez minuto." },
  hu: { title: "Mennyire elégedett a rendelésével?", intro: "Rendelése a(z) {магазин} oldalról:", rate: "Az Ön értékelése", text: "Mi tetszett és mi nem? (nem kötelező)", consent: "Hozzájárulok, hogy a véleményem a keresztnevemmel megjelenjen.", send: "Vélemény elküldése", needRating: "Kérjük, válasszon értékelést 1 és 5 között.", thanksTitle: "Köszönjük!", thanks: "Megkaptuk a véleményét.", already: "Ehhez a rendeléshez már megkaptuk a véleményét.", invalidTitle: "A link nem érvényes", invalid: "Lejárt vagy hiányos. Nyissa meg újra az e-mailből.", wait: "Próbálja újra egy perc múlva." },
  cs: { title: "Jak jste spokojeni s objednávkou?", intro: "Vaše objednávka z {магазин}:", rate: "Vaše hodnocení", text: "Co se vám líbilo a co ne? (nepovinné)", consent: "Souhlasím se zveřejněním své recenze s mým křestním jménem.", send: "Odeslat recenzi", needRating: "Vyberte prosím hodnocení od 1 do 5.", thanksTitle: "Děkujeme!", thanks: "Vaši recenzi jsme obdrželi.", already: "Recenzi k této objednávce jsme už obdrželi.", invalidTitle: "Odkaz není platný", invalid: "Vypršel nebo je neúplný. Otevřete jej znovu z e-mailu.", wait: "Zkuste to znovu za minutu." },
  pl: { title: "Jak oceniasz zamówienie?", intro: "Twoje zamówienie z {магазин}:", rate: "Twoja ocena", text: "Co Ci się podobało, a co nie? (opcjonalnie)", consent: "Zgadzam się na publikację mojej opinii z moim imieniem.", send: "Wyślij opinię", needRating: "Wybierz ocenę od 1 do 5.", thanksTitle: "Dziękujemy!", thanks: "Otrzymaliśmy Twoją opinię.", already: "Opinię do tego zamówienia już otrzymaliśmy.", invalidTitle: "Link jest nieprawidłowy", invalid: "Wygasł lub jest niepełny. Otwórz go ponownie z e-maila.", wait: "Spróbuj ponownie za minutę." },
  ro: { title: "Cât de mulțumit(ă) sunteți de comandă?", intro: "Comanda dumneavoastră de la {магазин}:", rate: "Evaluarea dumneavoastră", text: "Ce v-a plăcut și ce nu? (opțional)", consent: "Sunt de acord ca recenzia mea să fie publicată cu prenumele meu.", send: "Trimite recenzia", needRating: "Vă rugăm să alegeți o notă de la 1 la 5.", thanksTitle: "Vă mulțumim!", thanks: "Am primit recenzia dumneavoastră.", already: "Am primit deja recenzia pentru această comandă.", invalidTitle: "Linkul nu este valid", invalid: "A expirat sau este incomplet. Deschideți-l din nou din e-mail.", wait: "Încercați din nou peste un minut." },
  el: { title: "Πόσο ικανοποιημένοι είστε από την παραγγελία;", intro: "Η παραγγελία σας από το {магазин}:", rate: "Η βαθμολογία σας", text: "Τι σας άρεσε και τι όχι; (προαιρετικό)", consent: "Συμφωνώ να δημοσιευτεί η κριτική μου με το μικρό μου όνομα.", send: "Αποστολή κριτικής", needRating: "Επιλέξτε βαθμολογία από 1 έως 5.", thanksTitle: "Σας ευχαριστούμε!", thanks: "Λάβαμε την κριτική σας.", already: "Έχουμε ήδη λάβει την κριτική σας για αυτή την παραγγελία.", invalidTitle: "Ο σύνδεσμος δεν είναι έγκυρος", invalid: "Έχει λήξει ή είναι ελλιπής. Ανοίξτε τον ξανά από το e-mail.", wait: "Δοκιμάστε ξανά σε ένα λεπτό." },
  hr: { title: "Koliko ste zadovoljni narudžbom?", intro: "Vaša narudžba iz {магазин}:", rate: "Vaša ocjena", text: "Što vam se svidjelo, a što ne? (neobavezno)", consent: "Slažem se da se moja recenzija objavi s mojim imenom.", send: "Pošalji recenziju", needRating: "Molimo odaberite ocjenu od 1 do 5.", thanksTitle: "Hvala vam!", thanks: "Primili smo vašu recenziju.", already: "Recenziju za ovu narudžbu već smo primili.", invalidTitle: "Poveznica nije valjana", invalid: "Istekla je ili je nepotpuna. Otvorite je ponovno iz e-pošte.", wait: "Pokušajte ponovno za minutu." },
};
