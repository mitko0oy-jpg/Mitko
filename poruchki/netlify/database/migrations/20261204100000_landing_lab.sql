-- Рекламен мениджър → Лендинги: OrderDesk подобрява страниците, на които водят рекламите.
-- c.js (вече е на всички страници на магазините) чете страницата (`outline`), а после показва промените –
-- спечелилите (`base`) на всички, а тестваната (`lp_tests`) на част от хората (A/B). Снимките и клиповете от kie.ai
-- се пазят тук (`media`), защото kie.ai ги държи само 14 дни.

CREATE TABLE IF NOT EXISTS lp_pages (
  id bigserial PRIMARY KEY,
  company_id bigint NOT NULL,
  shop text NOT NULL,
  path text NOT NULL,
  url text NOT NULL DEFAULT '',
  outline jsonb,
  outline_at timestamptz,
  want_snap_at timestamptz,
  pending jsonb,
  base jsonb NOT NULL DEFAULT '[]'::jsonb,
  paused boolean NOT NULL DEFAULT false,
  misses jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (shop, path)
);
CREATE INDEX IF NOT EXISTS lp_pages_company ON lp_pages (company_id);

CREATE TABLE IF NOT EXISTS lp_tests (
  id bigserial PRIMARY KEY,
  company_id bigint NOT NULL,
  page_id bigint NOT NULL REFERENCES lp_pages (id) ON DELETE CASCADE,
  account_id text NOT NULL DEFAULT '',
  -- making (снимките и клиповете се правят) / review (чака одобрение) / live (A/B) / won / lost / flat / stopped / rejected / failed
  status text NOT NULL DEFAULT 'making',
  title text NOT NULL DEFAULT '',
  hypothesis text NOT NULL DEFAULT '',
  analysis text NOT NULL DEFAULT '',
  risks jsonb NOT NULL DEFAULT '[]'::jsonb,
  changes jsonb NOT NULL DEFAULT '[]'::jsonb,
  split int NOT NULL DEFAULT 50,
  token text NOT NULL,
  by text NOT NULL DEFAULT '',
  result jsonb,
  error text,
  lease timestamptz,
  started_at timestamptz,
  ended_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS lp_tests_page ON lp_tests (page_id, created_at DESC);
CREATE INDEX IF NOT EXISTS lp_tests_status ON lp_tests (company_id, status);
-- One test at a time on a page.
CREATE UNIQUE INDEX IF NOT EXISTS lp_tests_one_live ON lp_tests (page_id) WHERE status = 'live';

-- People per test, variant (A = без промяната, B = с нея) and day: from `visits.lpx`.
CREATE TABLE IF NOT EXISTS lp_days (
  test_id bigint NOT NULL REFERENCES lp_tests (id) ON DELETE CASCADE,
  variant text NOT NULL,
  day date NOT NULL,
  people int NOT NULL DEFAULT 0,
  form int NOT NULL DEFAULT 0,
  ordered int NOT NULL DEFAULT 0,
  PRIMARY KEY (test_id, variant, day)
);

CREATE TABLE IF NOT EXISTS media (
  key text PRIMARY KEY,
  company_id bigint NOT NULL,
  mime text NOT NULL,
  size int NOT NULL,
  data bytea NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Which test and variant the visitor saw ("12B").
ALTER TABLE visits ADD COLUMN IF NOT EXISTS lpx text;
