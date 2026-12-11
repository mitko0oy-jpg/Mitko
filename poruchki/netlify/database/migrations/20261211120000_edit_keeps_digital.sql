-- Corrected orders („Редактирай“, the phone agent, the API) lost the „digital“ mark of their PDFs: the correction was saved
-- with name, quantity and price only (fixed in lib/edit.mts keepDigital on 11.12.2026). Then the PDFs counted as things to
-- pack and were written on the waybill as gifts. Put the mark back from the shop's own lines (cb_items): by SKU when the
-- shop's order has a line with that SKU, else by name.
UPDATE orders o SET items = sub.items
  FROM (
    SELECT o2.id,
           jsonb_agg(CASE WHEN NOT coalesce((a.i->>'digital')::boolean, false) AND (
                            CASE WHEN coalesce(a.i->>'sku', '') <> ''
                                      AND EXISTS (SELECT 1 FROM jsonb_array_elements(o2.cb_items) k(ki) WHERE lower(btrim(k.ki->>'sku')) = lower(btrim(a.i->>'sku')))
                                 THEN EXISTS (SELECT 1 FROM jsonb_array_elements(o2.cb_items) c(ci)
                                               WHERE coalesce((c.ci->>'digital')::boolean, false) AND lower(btrim(c.ci->>'sku')) = lower(btrim(a.i->>'sku')))
                                 ELSE EXISTS (SELECT 1 FROM jsonb_array_elements(o2.cb_items) c(ci)
                                               WHERE coalesce((c.ci->>'digital')::boolean, false)
                                                 AND lower(btrim(regexp_replace(c.ci->>'name', '\s+', ' ', 'g'))) = lower(btrim(regexp_replace(a.i->>'name', '\s+', ' ', 'g'))))
                            END)
                          THEN a.i || '{"digital": true}'::jsonb ELSE a.i END ORDER BY a.n) AS items
      FROM orders o2
      CROSS JOIN LATERAL jsonb_array_elements(o2.items) WITH ORDINALITY a(i, n)
     WHERE o2.edit IS NOT NULL AND jsonb_typeof(o2.items) = 'array' AND jsonb_typeof(o2.cb_items) = 'array'
       AND o2.cb_items @> '[{"digital": true}]'::jsonb
     GROUP BY o2.id
  ) sub
 WHERE sub.id = o.id AND o.items IS DISTINCT FROM sub.items;
