-- OrderDesk → ConvertBuilder (lib/shop-push.mts): our waybill, a status set by hand, „✕ Откажи“ and the courier's
-- news are written back to the shop's order, as Middleware did. cb_push_due = waiting to be sent; cb_push = what was
-- sent last ({want, ok, at, tries, error}), so the same thing is not sent twice and a refusing shop is not asked forever.
ALTER TABLE orders ADD COLUMN IF NOT EXISTS cb_push JSONB;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS cb_push_due TIMESTAMPTZ;
CREATE INDEX IF NOT EXISTS orders_cb_push_due_idx ON orders (cb_push_due) WHERE cb_push_due IS NOT NULL;

-- The gap since Middleware stopped writing to the shops: the orders of the last 30 days are looked at once
-- (only those the shop shows differently are sent). Not the ones with a digital product: „completed“ e-mails it to the
-- customer, and an e-mail weeks after the delivery would only surprise them (new deliveries get it as usual).
UPDATE orders SET cb_push_due = now()
 WHERE cb_id > 0 AND ordered_at > now() - interval '30 days' AND archived_at IS NULL
   AND stage NOT IN ('duplicate', 'abandoned', 'archived')
   AND NOT coalesce(items @> '[{"digital": true}]'::jsonb, false);
