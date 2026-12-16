const packSize = (k, bundles) => {
  const b = k.bundle ? bundles.find((x) => x.id === k.bundle) : null;
  if (b) return b.items.reduce((s, [, n]) => s + n, 0);
  const m = /^(\d+)/.exec(k.label || "");
  return m ? Number(m[1]) : 1;
};

/** The phone price list from the site's data. */
export function buildPriceList(d, source = "") {
  const C = d.CONFIG;
  const bundles = d.BUNDLES || [];
  const del = Object.fromEntries((C.shipping || []).map((s) => [s.id, s]));
  const products = d.PRODUCTS.map((p) => {
    const packs = (d.PACKS?.[p.packs] || []).map((k) => {
      const b = k.bundle ? bundles.find((x) => x.id === k.bundle) : null;
      // the gift patches come from the pack's bundle (gel) or from the pack itself (`gift: N` in PACKS, e.g. 2 and 3 sprays)
      const giftPacks = (b?.gift || []).reduce((s, [, n]) => s + n, 0) || (Number.isSafeInteger(k.gift) && k.gift > 0 ? k.gift : 0);
      return {
        n: packSize(k, bundles),
        price: k.price,
        store: k.store,
        ...(k.prev ? { prev: k.prev } : {}),
        ...(k.featured ? { featured: true } : {}),
        ...(giftPacks > 0 ? { giftPacks } : {}),
      };
    });
    return {
      id: p.id,
      cat: p.cat,
      name: p.name,
      say: p.shortName || p.name,
      size: p.size || "",
      price: p.price,
      store: p.store,
      packs: packs.length ? packs : [{ n: 1, price: p.price, store: p.store }],
      half: Boolean(d.HALF?.[p.id]),
      halfStore: d.HALF?.[p.id] || null,
      short: p.short || "",
      bullets: p.bullets || [],
      ingredients: (p.ingredients || []).map(([a, b]) => `${a} – ${b}`),
      usage: p.usage || "",
      page: d.PRODUCT_PAGES?.[p.id] ? `zdravets.eu/${d.PRODUCT_PAGES[p.id]}` : "",
    };
  });
  const giftProduct = products.find((p) => p.id === "plastiri");
  // Sets of different products (e.g. "Грижа за тялото"); one-product packs are already in the products.
  // Products sold only inside a set (BUNDLE_ONLY, e.g. the bee-venom joint cream in "Гел + крем") are described with the set.
  const only = d.BUNDLE_ONLY || [];
  const priceOf = (id) => (d.PRODUCTS.find((p) => p.id === id) || only.find((p) => p.id === id))?.price || 0;
  const sets = bundles
    .filter((b) => new Set(b.items.map(([id]) => id)).size > 1)
    .map((b) => {
      const giftPacks = (b.gift || []).reduce((s, [, n]) => s + n, 0);
      return {
        id: b.id,
        name: b.title,
        line: b.line || "",
        price: b.price,
        store: b.store,
        items: b.items,
        units: b.items.reduce((s, [, n]) => s + n, 0),
        // the Black Friday gift comes with the set itself (also with 2 products, e.g. "Спрей + гел")
        ...(giftPacks ? { giftPacks } : {}),
        // Black Friday only: gone from the catalogue after the end date
        ...(b.bfOnly ? { bfOnly: true } : {}),
        ...(b.page ? { page: `zdravets.eu/${b.page}` } : {}),
        // "поотделно": the products at their regular prices + the gift patches
        separate: Math.round((b.items.reduce((s, [id, n]) => s + priceOf(id) * n, 0) + giftPacks * (giftProduct?.price || 0)) * 100) / 100,
        about: b.items
          .map(([id]) => only.find((p) => p.id === id))
          .filter(Boolean)
          .map((p) => ({ id: p.id, name: p.name, size: p.size || "", price: p.price, short: p.short || "", ingredients: (p.ingredients || []).map(([a, c]) => `${a} – ${c}`), usage: p.usage || "" })),
      };
    });
  const wellness = products.filter((p) => p.cat === "wellness").map((p) => p.id);
  return {
    kind: "zdravets",
    note: `Генерирано от data.js на zdravets.eu${source ? ` (${source})` : ""} със scripts/build-zdravets-pricelist.mjs – не се пипа на ръка.`,
    currency: "EUR",
    shop: { brand: C.brand, site: "zdravets.eu", phone: C.phone, hours: C.hours, email: C.email, guaranteeDays: C.guaranteeDays || 30 },
    delivery: {
      econt_office: { label: "до офис на Еконт", price: del["econt-office"]?.price ?? 4.9, office: true },
      speedy_office: { label: "до офис на Спиди", price: del["speedy-office"]?.price ?? 4.9, office: true },
      speedy_address: { label: "до адрес с куриер", price: del.address?.price ?? 5.9, office: false },
    },
    rules: {
      promo: Boolean(C.promo?.active),
      giftStore: C.giftStoreId,
      freeOfficeFrom: C.freeOfficeShippingFrom || 0,
      halfFrom: C.halfFrom || 0,
      // Phone only (Mitko, 22.11): a customer who has ordered before gets 30% off the products when ordering by phone.
      phoneRepeatDiscount: 0.3,
      bf: C.bf?.active
        ? {
            label: C.bf.label || "Черен петък",
            end: C.bf.end,
            giftFrom: C.giftFrom || 3,
            gift: "12 лепенки за стави и мускули",
            giftValue: giftProduct?.price || 0,
            giftStore: C.giftStoreId || null,
            // His choice (22.11): 3 wellness boxes → a 4th box of the customer's choice instead of the joint patches.
            wellnessGift: "една кутия уелнес лепенки по избор",
          }
        : null,
    },
    categories: (d.CATEGORIES || []).map((c) => ({ id: c.id, name: c.name })),
    products,
    sets,
    wellness: { ids: wellness, combos: (d.PATCH_COMBOS || []).map((c) => ({ n: c.n + (c.gift||0), paid:c.n, gift:c.gift||0, price: c.price, store: c.store })) },
    addons: (d.BUMPS || []).map((b) => ({ id: `addon_${b.id}`, of: b.id, name: b.title, price: b.price, store: b.store })),
  };
}
