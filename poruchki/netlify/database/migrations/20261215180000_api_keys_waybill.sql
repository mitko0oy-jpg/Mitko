-- Ново право за API ключ (15.12.2026): waybill – при потвърждение с { "waybill": true } OrderDesk прави и товарителницата
-- (за Google таблицата на кол центъра на Здравец Натура). Старите три права остават същите.
ALTER TABLE api_keys DROP CONSTRAINT IF EXISTS api_keys_perms_check;
ALTER TABLE api_keys ADD CONSTRAINT api_keys_perms_check CHECK (perms <@ ARRAY['confirm', 'contact', 'items', 'waybill']::text[]);
