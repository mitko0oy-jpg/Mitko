-- New BeeVenom markets (04.12.2026): Czechia, Poland, Romania, Greece, Croatia – all abroad (BigArena).
-- A shop added from Магазини before OrderDesk knew these countries got the form's defaults (България, EUR).

-- Abroad: no Bulgarian phone check, not in the Bulgarian totals, no nekorekten.
UPDATE shops SET region = 'abroad'
 WHERE region = 'bg'
   AND lower(domain) IN ('beevenom-cz.convertbuilder.com', 'beevenom-pl.convertbuilder.com', 'beevenom-ro.convertbuilder.com',
                         'beevenom-gr.convertbuilder.com', 'beevenom-hr.convertbuilder.com');

-- Czechia sells in crowns. Only while nothing says the shop is in euro: no order with a euro-sized total
-- (the gel is 17,90 €; in crowns every order is in the hundreds).
WITH cz AS (
  SELECT s.id FROM shops s
   WHERE lower(s.domain) = 'beevenom-cz.convertbuilder.com' AND s.currency = 'EUR'
     AND NOT EXISTS (SELECT 1 FROM orders o WHERE o.shop = s.id AND o.total > 0 AND o.total < 150)
)
UPDATE shops SET currency = 'CZK' WHERE id IN (SELECT id FROM cz);

-- Their orders so far: the same amounts, now in crowns and in euro by the rate.
UPDATE orders o
   SET currency = 'CZK',
       fx = r.r,
       total_eur = round(o.total / r.r, 2)
  FROM shops s, (SELECT coalesce((SELECT (value->'rates'->>'CZK')::numeric FROM settings WHERE key = 'fx'), 25)::numeric AS r) r
 WHERE s.id = o.shop AND s.currency = 'CZK' AND o.currency = 'EUR'
   AND lower(s.domain) = 'beevenom-cz.convertbuilder.com';
