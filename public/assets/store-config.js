// The card store (edubel.bg on ConvertBuilder): pages, checkouts and what the cart shows.
// Prices come from shop-catalog.js (PACKAGES, REGULAR), the same as on edubel.site, except PRICES below.
// Inside a ConvertBuilder block, window.EB_LANDING.store can override any of these settings.
import { TRN } from "./trenazhor-config.js";

// The pages on the live site (the funnel addresses ConvertBuilder gave them).
// Locally (/magazin/…, /dosieta/, …) store.js uses LOCAL instead.
export const LINKS = {
  home: "/",
  lit: "/nvo/karti-po-literatura",
  ezik: "/karti-po-b-lgarski",
  duo: "/komplekt",
  produkti: "/produkti",
  // teachers, schools and читалища: a section of the home page
  shkoli: "/#uchilishta",
  // the separate landings
  dosieta: "/igra-literaturni-dosieta",
  // the printed workbook „10 пробни изпита по БЕЛ“: a page made in ConvertBuilder on its own (not a block of ours)
  izpiti: "/10-probni-izpita",
  app: "/prilozhenie-trenazhor-za-nvo",
  trenazhor: "/prilozhenie-trenazhor-za-nvo/nvo-trenazhor",
  // the math cards (the page of the deck; "matematika" is the older name of the same link)
  mat: "/karti-po-matematika",
  matematika: "/karti-po-matematika",
  // the digital products (PDF files and the trainer), paid by card
  digitalni: "/digitalni-produkti",
  // the literature cards for the matura (ДЗИ, 12th grade): a page of their own, sold on their own
  // (not in the cart and not in the deck prices) – see DZI below
  dzi: "/dzi-literatura",
  // legal pages
  terms: "/obshti-usloviya",
  privacy: "/poveritelnost",
  cookies: "/cookies",
  delivery: "/dostavka-i-vrashtane",
};
export const LOCAL = {
  home: "/magazin/", lit: "/magazin/literatura/", ezik: "/magazin/balgarski-ezik/", duo: "/magazin/komplekt/",
  produkti: "/magazin/produkti/", shkoli: "/magazin/#uchilishta", mat: "/magazin/matematika/", matematika: "/magazin/matematika/",
  dosieta: "/dosieta/", app: "/prilozhenie/", trenazhor: "/trenazhor/", digitalni: "/magazin/digitalni/",
  dzi: "/magazin/dzi-literatura/",
  izpiti: "/10-probni-izpita",
};

// The digital products (the page LINKS.digitalni). Each one has its own checkout in ConvertBuilder,
// paid by card: the PDF comes to the buyer's e-mail as a download link right after the payment, the
// trainer as a personal code. The mock exam also comes printed (probnaPrint), sent by courier. Prices are euro cents and must match the products in ConvertBuilder.
export const DIGITAL = {
  probna: { title: "Пробна матура НВО – PDF", price: 990, checkout: "/digitalni/poruchka-probna-matura" },
  // the same mock exam printed and sent by courier (paid on delivery or by card)
  probnaPrint: { title: "Пробна матура НВО – книжна", price: 1490, checkout: "/digitalni/poruchka-probna-matura-knizhna" },
  karti90: { title: "90 интерактивни карти по литература", price: 790, checkout: "/digitalni/poruchka-90-karti" },
  v200: { title: "200 въпроса по БЕЛ – интерактивно приложение", price: 790, checkout: "/digitalni/poruchka-200-vaprosa" },
  ...Object.fromEntries(Object.entries(TRN.plans).map(([k, p]) => [`trn-${k}`, { title: `НВО тренажор – ${p.title}`, price: p.price, checkout: TRN.checkout[k] }])),
};

// The literature cards for the ДЗИ (the matura in 12th grade): sold on their own, straight to their checkout
// (CHECKOUT.dzi, funnel „Карти за ДЗИ – 12. клас“, product 70 in the store). Not a deck of the cart: no price
// steps, no free delivery of their own (delivery is free from FREE_SHIP_FROM, as for any order).
// The price (euro cents) must match the product in ConvertBuilder.
export const DZI = { title: "Карти по литература за ДЗИ – 12. клас", price: 2490, store: 70 };

// The three decks, in this order in package keys and titles.
export const DECK_KEYS = ["lit", "ezik", "mat"];

// The cart holds up to three decks in any mix. The price goes by the number of decks (euro cents):
// 24,90 € for one, 39,90 € for two, 49,80 € for three (from 8.12.2026: two decks and the third free).
// The first and second step follow the "lit-1" and "duo" prices; LADDER[3] is the price of three.
export const LADDER = [0, 2490, 3990, 4980];

// The package of a cart ({lit, ezik, mat} counts): one key per mix, the first five as before.
// One kind: "lit-1", "mat-2", "ezik-3"; two kinds of one each: "duo" (lit + ezik), "lit-mat", "ezik-mat";
// three decks of two kinds: the double one first ("lit2-mat"); one of each: "trio".
export function comboKey(c) {
  const n = DECK_KEYS.reduce((s, k) => s + (c[k] || 0), 0);
  if (!n) return null;
  const kinds = DECK_KEYS.filter((k) => c[k]).sort((a, b) => c[b] - c[a] || DECK_KEYS.indexOf(a) - DECK_KEYS.indexOf(b));
  if (kinds.length === 1) return `${kinds[0]}-${n}`;
  if (kinds.length === 3) return "trio";
  if (n === 2) return kinds.join("-") === "lit-ezik" ? "duo" : kinds.join("-");
  return `${kinds[0]}2-${kinds[1]}`;
}

// Every package past the old five: its name (as the product in ConvertBuilder).
export const COMBOS = {
  "mat-1": "Карти по математика",
  "mat-2": "Карти по математика × 2",
  "lit-mat": "Литература + Математика",
  "ezik-mat": "Български език + Математика",
  trio: "Литература + Български език + Математика",
  "lit-3": "Карти по литература × 3",
  "ezik-3": "Карти по български език × 3",
  "mat-3": "Карти по математика × 3",
  "lit2-ezik": "2 × Литература + Български език",
  "lit2-mat": "2 × Литература + Математика",
  "ezik2-lit": "2 × Български език + Литература",
  "ezik2-mat": "2 × Български език + Математика",
  "mat2-lit": "2 × Математика + Литература",
  "mat2-ezik": "2 × Математика + Български език",
};

// The checkout page in ConvertBuilder of a package that has its own (with its offers after the order).
export const CHECKOUT = {
  // the ДЗИ cards (12th grade): their own checkout, outside the cart (product 70, DZI.price)
  dzi: "/dzi-literatura/poruchka",
  "lit-1": "/nvo/poruchka-literatura",
  "lit-2": "/nvo/poruchka-literatura-2",
  "ezik-1": "/karti-po-b-lgarski/poruchka-ezik",
  "ezik-2": "/karti-po-b-lgarski/poruchka-ezik-2",
  duo: "/komplekt/poruchka-komplekt",
  "mat-1": "/karti-po-matematika/poruchka-matematika",
  trio: "/karti-po-matematika/poruchka-3-testeta",
};

// Every other package goes to one checkout that sells the cart of the ConvertBuilder store
// ("Чекаут на количка"): KASA?p=<package>. Its block puts the package's product in that cart:
// KASA_STORE holds the product number in the store for each package, KASA_KEY the free answer key
// that goes with the Bulgarian-language cards.
export const KASA = "/komplekt/poruchka";
// The product in the store of each package with a checkout of its own: the cart checkout needs it
// when an extra (below) goes with that package.
export const STORE_ID = { "lit-1": 3, "lit-2": 4, "ezik-1": 5, "ezik-2": 6, duo: 7, "mat-1": 37, trio: 38 };
// Extras that go with the decks (not decks: no price step, no free delivery of their own): the two books.
// From 22.12.2026 „Избери тестетата“ (bundle.js) shows them as a pair of covers under the decks, each at
// 9,90 € only with the cards; with one picked the order goes to the cart checkout
// (KASA?p=<package>&x=<extra>,<extra>), which adds the extra's product (store) after the package.
// "was" is the price of the book on its own page; the same products are the order bumps
// in the card checkouts in ConvertBuilder. From 1.1.2027 the exams are 9,90 € on their own and 7,90 € with the
// cards, while the stock lasts ("left" says so on the cover's tile and in the cart). "with": the decks an extra goes with (the cart in the menu).
// "card": the small cover; "add", "pages", "why" and "short": the words of the pair in the picker.
export const EXTRAS = {
  // the printed workbook for the 7th grade; on its own it is product 71 (9,90 €), with the cards – product 72 (7,90 €)
  izpiti: { title: "Помагало „10 пробни изпита по БЕЛ“", sub: "7. клас · 118 стр., А4 · с ключ и критерии", price: 790, was: 990, left: "До изчерпване на наличностите", img: "pomagala/10-probni-izpita-card.webp", card: "pomagala/10-probni-izpita-card.webp", store: 72, with: ["lit", "ezik", "mat"], isNew: true,
    add: "10 пробни изпита по БЕЛ", pages: "118 страници · А4", why: "Виж къде детето губи точки – преди НВО.", short: "10 пробни изпита" },
  dos: { title: "Книгата-игра „Литературни досиета“", sub: "68 стр. · цветна корица, черно-бели страници · спирала", price: 990, was: 1490, img: "dosieta/knizhka-korica.webp", card: "dosieta/knizhka-korica-card.webp", store: 60, with: ["lit", "ezik", "mat"],
    add: "Литературни досиета", pages: "68 страници · спирала", why: "Детето преговаря 22-те творби, докато играе на детектив.", short: "Литературни досиета" },
};
export const KASA_STORE = {
  "lit-mat": 48, "ezik-mat": 49, "mat-2": 54,
  "lit-3": 56, "ezik-3": 57, "mat-3": 55,
  "lit2-ezik": 58, "lit2-mat": 52, "ezik2-lit": 59, "ezik2-mat": 53, "mat2-lit": 50, "mat2-ezik": 51,
};
export const KASA_KEY = 25;
// the free PDF with the solutions to the math cards (product 65), with every package that has math cards
export const KASA_MATH_KEY = 65;

// The package prices on edubel.bg that differ from shop-catalog.js (euro cents); edubel.site keeps its own.
// From 3.12.2026: one deck 24,90 €, two decks 39,90 €. Must match the products in ConvertBuilder.
export const PRICES = { "lit-1": 2490, "ezik-1": 2490, "lit-2": 3990, "ezik-2": 3990, duo: 3990 };
// The regular price of one deck, struck through next to the prices (REGULAR of shop-catalog.js on
// edubel.site). 0 = none: edubel.bg shows no struck-through regular price, as its ConvertBuilder
// checkout. A package of several decks is still compared with buying them one by one (2 × 24,90 €).
export const REGULAR = 0;

// Delivery (euro cents), as in the ConvertBuilder checkout: from this price to an office.
export const DELIVERY_FROM = 490;
// Delivery is free from this order total (euro cents), as the shipping methods of the ConvertBuilder
// store: from 8.12.2026 free from 49,80 € (the price of the three decks, which so ship free); before that
// from 50 €. Change it together with the store. 0 = by the number of decks below.
export const FREE_SHIP_FROM = 4980;
// From how many decks the delivery is free when FREE_SHIP_FROM is 0:
// 2 → "при 2 и 3 тестета", 3 → "при 3 тестета". Change it together with the store's shipping settings.
export const FREE_SHIP_DECKS = 2;
// A planned change of the above: from this moment the site says FREE_SHIP_LATER.decks by itself
// (texts, cart, package flags). The store's shipping threshold in ConvertBuilder is changed by hand.
// null = no planned change. 23.11.2026: free delivery with 2 decks is back (store threshold 44 €).
export const FREE_SHIP_LATER = null;

export const CONTACT = {
  phone: "0893 42 52 92",
  tel: "+359893425292",
  email: "edubel@mail.bg",
  viber: "https://invite.viber.com/?g2=AQAHAw6O7C9zc1dx8TZ9cIE8Z6G8lUWFiYkgY2OK8dH77VvsL%2B13ZY66S7ACf7Pz",
};
export const COMPANY = "ДД Димитров 26 ЕООД · ЕИК 208651506";

// The decks: what the cart, the product cards and the menu show. "plain": sold at one price, with no
// regular price struck through.
export const DECKS = {
  lit: { title: "Карти по литература", short: "Литература", sub: "40 карти · 22 творби за НВО", img: "kutiya-literatura.webp" },
  ezik: { title: "Карти по български език", short: "Български език", sub: "40 карти · 20 правила + 20 теста", img: "kutiya-ezik.webp" },
  mat: { title: "Карти по математика", short: "Математика", sub: "50 карти · 5.–7. клас", img: "kutiya-matematika.webp", plain: true, isNew: true },
};

// The most decks in one package (the price steps above and the packages in the store).
export const MAX_DECKS = 3;
// The most decks in one order. Past three only with all three kinds (the trio): every other deck is
// EXTRA_DECK.price more (for a classmate or a friend). The cart checkout puts the trio in the order and
// then each extra deck as its own product in the store (EXTRA_DECK.store, "Допълнително тесте: …", 14,90 €).
export const CART_MAX = 10;
export const EXTRA_DECK = { price: 1490, store: { lit: 62, ezik: 63, mat: 64 } };
// The one gift with the cards (Митко, 22.12.2026): „интерактивно приложение с 600 въпроса и задачи“ (an interactive
// PDF; the pages call it an app – Митко, 23.12 – and say once that it opens as a PDF) with the three kinds (trio).
// Its own product in the store costs 0 €; the same PDF is sold alone for 9,90 € (product 67) – never list 67 here.
// The trio's own checkout lists the gift by itself; the cart checkout (trio + books or extra decks) adds it from here.
// It ends on Sunday, 27.12.2026 (Митко, 23.12): the pages say it with a countdown (until.js, promo-bar.js) and stop by
// themselves; the trio's own checkout lists the gift in ConvertBuilder – there it is taken out by hand.
// The two older gifts are gone: „100 въпроса и задачи“ (69) and „Пробен изпит по БЕЛ – ноември“ (44).
export const TRIO_GIFT = { until: "2026-12-27T23:59:59+02:00", store: [73] };
export const ORDER_GIFT = [];
