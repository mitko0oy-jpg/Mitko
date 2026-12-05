-- Външна фирма (role 'partner'): a person from another company (e.g. a call centre testing order-confirmation
-- calls) who sees only the orders of the chosen shops and may only confirm, cancel and write notes.
-- users.shops = the shops such a person sees; NULL = every shop of the company (owners and staff).
ALTER TABLE users DROP CONSTRAINT IF EXISTS users_role_check;
ALTER TABLE users ADD CONSTRAINT users_role_check CHECK (role IN ('admin', 'staff', 'partner'));
ALTER TABLE users ADD COLUMN shops text[];
-- A partner always has a list (never "all shops"); the others never have one.
ALTER TABLE users ADD CONSTRAINT users_partner_shops CHECK ((role = 'partner') = (shops IS NOT NULL AND cardinality(shops) > 0));
