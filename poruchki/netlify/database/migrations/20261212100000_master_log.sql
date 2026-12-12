-- Мастър достъп (ChatGPT / Claude с пълни права): какво е направил AI-ят през мастър линка – само пътят и
-- отговорът (без данните). Показва се в Настройки → „Мастър достъп“ → „Последни действия“; пази се 90 дни.
CREATE TABLE master_log (
  id         BIGSERIAL PRIMARY KEY,
  company_id INTEGER NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  tool       TEXT NOT NULL,
  method     TEXT NOT NULL DEFAULT '',
  path       TEXT NOT NULL DEFAULT '',
  status     INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX master_log_company_at_idx ON master_log (company_id, at DESC);
