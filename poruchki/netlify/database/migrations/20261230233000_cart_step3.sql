-- Количките: трето (последно) напомняне (auto3) и „отворен ли е имейлът“ – ключ на картинка 1×1 в писмото.
-- Пази се само кога е отворено за първи път – без адрес, устройство или местоположение.
ALTER TABLE lead_messages DROP CONSTRAINT IF EXISTS lead_messages_step_check;
ALTER TABLE lead_messages ADD CONSTRAINT lead_messages_step_check CHECK (step IN ('manual', 'auto1', 'auto2', 'auto3'));
ALTER TABLE lead_messages ADD COLUMN open_key text;
ALTER TABLE lead_messages ADD COLUMN opened_at timestamptz;
CREATE UNIQUE INDEX lead_messages_open_key_idx ON lead_messages (open_key) WHERE open_key IS NOT NULL;
