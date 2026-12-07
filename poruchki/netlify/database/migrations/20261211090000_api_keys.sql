-- API ключове за външни фирми (напр. кол център, който потвърждава поръчки от своята система):
-- четат и коригират поръчките само на избраните магазини през /api/v1. Самият ключ се показва веднъж;
-- тук се пази само SHA-256 от него и последните 4 знака (за да се познае в списъка).
CREATE TABLE api_keys (
  id           BIGSERIAL PRIMARY KEY,
  company_id   INTEGER NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  name         TEXT NOT NULL,
  key_hash     TEXT NOT NULL UNIQUE,
  last4        TEXT NOT NULL,
  -- the shops it sees: always at least one (never "all")
  shops        TEXT[] NOT NULL CHECK (cardinality(shops) > 0),
  -- what it may change besides reading: confirm (потвърди / откажи / бележка), contact (клиент и доставка), items (продукти)
  perms        TEXT[] NOT NULL DEFAULT '{}' CHECK (perms <@ ARRAY['confirm', 'contact', 'items']::text[]),
  created_by   BIGINT REFERENCES users(id) ON DELETE SET NULL,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_used_at TIMESTAMPTZ,
  uses         BIGINT NOT NULL DEFAULT 0,
  revoked_at   TIMESTAMPTZ
);
CREATE INDEX api_keys_company_idx ON api_keys (company_id);
