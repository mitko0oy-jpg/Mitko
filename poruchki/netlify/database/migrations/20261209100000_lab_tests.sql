-- Лаборатория, стъпка 2: „🚀 Създай“ на идея – продажбената страница (OrderDesk я показва на /p/<адрес>),
-- снимките и банерите (kie.ai) и в Meta: по избор нов пиксел и нова кампания, ад сет с бюджет за целия тест и
-- рекламите – всичко на пауза, докато собственикът не натисне „▶ Пусни теста“.
CREATE TABLE IF NOT EXISTS lab_tests (
  id bigserial PRIMARY KEY,
  company_id integer NOT NULL,
  idea_id bigint NOT NULL,
  country text NOT NULL,
  lang text NOT NULL,
  slug text NOT NULL,                          -- адресът на страницата: /p/<slug>
  -- writing (Claude пише) → pictures (kie.ai рисува, после Meta) → ready (чака „Пусни“) → live → done; failed; deleted
  status text NOT NULL DEFAULT 'writing' CHECK (status IN ('writing', 'pictures', 'ready', 'live', 'done', 'failed', 'deleted')),
  step text NOT NULL DEFAULT '',               -- какво прави в момента (за реда с напредъка)
  opts jsonb NOT NULL DEFAULT '{}'::jsonb,     -- изборът от прозореца: цена, дата, профил, страница, пиксел, кампания, бюджет…
  content jsonb NOT NULL DEFAULT '{}'::jsonb,  -- страницата и рекламите (Claude)
  media jsonb NOT NULL DEFAULT '{}'::jsonb,    -- снимките: hero, extra, banners[]
  meta jsonb NOT NULL DEFAULT '{}'::jsonb,     -- профил, страница, пиксел, кампания, ад сет, реклами (id-та)
  stats jsonb NOT NULL DEFAULT '{}'::jsonb,    -- разход, показвания, кликове (от Meta)
  views integer NOT NULL DEFAULT 0,            -- посещения на страницата, докато тестът върви
  verdict text CHECK (verdict IN ('yes', 'maybe', 'no')),
  verdict_why text,
  error text,
  lock_at timestamptz,                         -- някой работи по теста (фоновата функция)
  by text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  launched_at timestamptz,
  ended_at timestamptz
);
CREATE UNIQUE INDEX IF NOT EXISTS lab_tests_slug ON lab_tests (slug);
CREATE INDEX IF NOT EXISTS lab_tests_idea ON lab_tests (company_id, idea_id, id DESC);
CREATE INDEX IF NOT EXISTS lab_tests_open ON lab_tests (status) WHERE status IN ('pictures', 'live');

-- Предварителните поръчки от страницата на теста (не са истински поръчки – стават такива, ако продуктът излезе).
CREATE TABLE IF NOT EXISTS lab_signups (
  id bigserial PRIMARY KEY,
  company_id integer NOT NULL,
  test_id bigint NOT NULL,
  live boolean NOT NULL DEFAULT true,          -- false = проба, докато тестът не е пуснат
  name text NOT NULL DEFAULT '',
  phone text NOT NULL DEFAULT '',
  email text NOT NULL DEFAULT '',
  city text NOT NULL DEFAULT '',
  qty integer NOT NULL DEFAULT 1,
  offers boolean NOT NULL DEFAULT false,       -- отметка „искам оферти“
  consent boolean NOT NULL DEFAULT false,      -- прие бисквитките на Meta
  utm jsonb,
  vid text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS lab_signups_test ON lab_signups (test_id, created_at);
