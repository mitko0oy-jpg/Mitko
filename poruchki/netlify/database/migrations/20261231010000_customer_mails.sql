-- Имейли до клиента: какво е изпратено („Поръчката е изпратена“ – веднъж на товарителница; поканата за отзив –
-- веднъж на поръчка) и отзивите на клиентите. open_key е ключът на картинката 1×1 в писмото (/e/<ключ>.gif).
CREATE TABLE order_mails (
  id bigserial PRIMARY KEY,
  order_id bigint NOT NULL REFERENCES orders (id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('shipped', 'review')),
  tracking_no text NOT NULL DEFAULT '',
  to_email text NOT NULL DEFAULT '',
  ok boolean NOT NULL DEFAULT true,
  error text,
  open_key text,
  opened_at timestamptz,
  at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (order_id, kind, tracking_no)
);
CREATE UNIQUE INDEX order_mails_open_key_idx ON order_mails (open_key) WHERE open_key IS NOT NULL;
CREATE INDEX order_mails_to_idx ON order_mails (lower(to_email), at) WHERE kind = 'review' AND ok;

-- Един отзив на поръчка. Публичен е само с отметката за съгласие (publish).
CREATE TABLE order_reviews (
  id bigserial PRIMARY KEY,
  order_id bigint NOT NULL UNIQUE REFERENCES orders (id) ON DELETE CASCADE,
  token text NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  rating smallint CHECK (rating BETWEEN 1 AND 5),
  text text NOT NULL DEFAULT '',
  publish boolean NOT NULL DEFAULT false,
  first_name text NOT NULL DEFAULT '',
  answered_at timestamptz,
  handled_at timestamptz,
  handled_by text,
  hidden boolean NOT NULL DEFAULT false
);
