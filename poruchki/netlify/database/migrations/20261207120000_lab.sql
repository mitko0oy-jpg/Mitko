-- Лаборатория: идеи за нови продукти и книги – оценка, после тест с малък бюджет, после производство.
-- Стъпка 1: идеите (свои или от Claude по тема, сезон, нашите продажби и рекламите на конкурентите) и оценката им.
CREATE TABLE IF NOT EXISTS lab_ideas (
  id bigserial PRIMARY KEY,
  company_id integer NOT NULL,
  kind text NOT NULL DEFAULT 'book' CHECK (kind IN ('book', 'product', 'digital')),
  country text NOT NULL DEFAULT 'BG',          -- пазарът на теста: BG / SK / SI / HU
  title text NOT NULL,                         -- на езика на пазара
  title_bg text NOT NULL DEFAULT '',           -- преводът за нас
  summary text NOT NULL DEFAULT '',
  audience text NOT NULL DEFAULT '',
  angle text NOT NULL DEFAULT '',              -- куката за рекламата
  format text NOT NULL DEFAULT '',             -- книга: страници, размер, корица; продукт: какво точно
  theme text NOT NULL DEFAULT '',              -- темата, от която е дошла (напр. „книги с рецепти“)
  status text NOT NULL DEFAULT 'idea' CHECK (status IN ('idea', 'testing', 'won', 'lost', 'production', 'launched', 'archived')),
  scores jsonb NOT NULL DEFAULT '{}'::jsonb,   -- {demand, competition, fit, season, risk} 1–10 (марж – смятаме го ние)
  score integer,                               -- 0–100
  econ jsonb NOT NULL DEFAULT '{}'::jsonb,     -- {price, unitCost}: цената и себестойността на брой
  season text NOT NULL DEFAULT '',
  evidence jsonb NOT NULL DEFAULT '[]'::jsonb, -- защо: тренд, конкуренти, нашите продажби
  risks jsonb NOT NULL DEFAULT '[]'::jsonb,
  test_plan text NOT NULL DEFAULT '',          -- как да се тества евтино
  notes text NOT NULL DEFAULT '',
  source text NOT NULL DEFAULT 'ai' CHECK (source IN ('ai', 'user')),
  job_id bigint,
  by text NOT NULL DEFAULT 'auto',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS lab_ideas_company ON lab_ideas (company_id, status, score DESC NULLS LAST);
