-- Speed (11.12.2026). An unfinished cart is matched to an order by phone OR by e-mail (MATCH in lib/leads.mts). The phone
-- has its index (orders_phone_key_idx), the e-mail had none – and with an OR the database then cannot use the phone index
-- either: for every cart it read every order (≈ 500 carts × 5000 orders, a regular expression on each). That count runs on
-- every page (the bell, twice), in Поръчки and in Незавършени: ~1,3 s each time. With this index both sides of the OR are
-- found directly.
CREATE INDEX IF NOT EXISTS orders_email_key_idx ON orders (lower(email));
