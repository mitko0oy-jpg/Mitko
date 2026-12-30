-- Блокирани клиенти (30.12.2026): 'blocked' – refused and archived by OrderDesk because the customer is on the company's
-- list (settings blocked@<company>), left out of every number; 'released' – a person took the refusal back, so it is not
-- refused again. NULL – every other order.
ALTER TABLE orders ADD COLUMN IF NOT EXISTS block_state TEXT;
