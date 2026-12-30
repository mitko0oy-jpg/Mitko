-- „Страници“: продаващи страници, строени в OrderDesk по модела на velik.ai.
-- doc = черновата (това, което се редактира); live = това, което виждат клиентите. Промяна стига до клиентите
-- чак след „Публикувай“. Всяко запазване (човек, AI, асистентът) е версия, към която може да се върнеш.
CREATE TABLE site_pages (
  id           BIGSERIAL PRIMARY KEY,
  company_id   INTEGER NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  shop         TEXT REFERENCES shops(id) ON DELETE SET NULL,
  slug         TEXT NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9][a-z0-9-]{2,59}$'),
  name         TEXT NOT NULL,
  kind         TEXT NOT NULL DEFAULT 'landing',
  doc          JSONB NOT NULL,
  version      INTEGER NOT NULL DEFAULT 1,
  live         JSONB,
  live_version INTEGER,
  published_at TIMESTAMPTZ,
  job_id       BIGINT,
  pending      JSONB,
  chat         JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_by   TEXT NOT NULL DEFAULT '',
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  archived_at  TIMESTAMPTZ
);
CREATE INDEX site_pages_company_idx ON site_pages (company_id, updated_at DESC) WHERE archived_at IS NULL;

CREATE TABLE site_page_versions (
  page_id BIGINT NOT NULL REFERENCES site_pages(id) ON DELETE CASCADE,
  n       INTEGER NOT NULL,
  doc     JSONB NOT NULL,
  note    TEXT NOT NULL DEFAULT '',
  who     TEXT NOT NULL DEFAULT '',
  at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (page_id, n)
);
