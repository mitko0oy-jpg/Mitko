// The landing of the book-game „Литературни досиета“ (edubel.bg/literaturni-dosieta): packages,
// bindings and the ConvertBuilder checkout page of each choice. Prices are euro cents.
// Inside a ConvertBuilder block, window.EB_LANDING.dos can override any of these settings.
export const DOS = {
  // the price struck through next to the book alone (0 = none). From 3.12.2026 the book is the
  // black-and-white edition (colour cover) for 14,90 €, with no struck-through price.
  regular: 0,
  packages: {
    "dos-1": { title: "Книгата", note: "24 досиета · 68 страници · цветна корица", price: 1490 },
    // the literature cards (24,90 €) with the book as the extra of the cart checkout (9,90 €),
    // compared with buying the two apart (24,90 € + 14,90 €)
    "dos-lit": { title: "Книгата + Карти по литература", note: "същите 22 творби в 40 карти", price: 3480, was: 3980 },
  },
  // the print version (the staple binding is no longer sold)
  bindings: {
    spirala: { title: "Със спирала", note: "отваря се докрай и стои отворена" },
  },
  // the checkout page in ConvertBuilder for each package and binding: the black-and-white book alone
  // (14,90 €), and with the cards the cart checkout that adds the book (product 60) after the deck
  checkout: {
    "dos-1:spirala": "/igra-literaturni-dosieta/poruchka-dosieta-karti-spirala",
    "dos-lit:spirala": "/komplekt/poruchka?p=lit-1&x=dos",
  },
  // delivery with the book alone, from this price to an office
  delivery: 490,
  store: "/",
};
