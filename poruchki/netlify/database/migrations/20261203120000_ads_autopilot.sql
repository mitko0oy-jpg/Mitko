-- Рекламен мениджър → Автопилот: идеи за нови реклами (ъгъл, защо, текстове, подсказка за картинката), банерите от
-- kie.ai (задачата, картинката, проверката от Claude, снимката в Meta, черновата), ъгълът на всяка реклама,
-- рекламите на конкуренцията от библиотеката на Meta и фоновите задачи (планът). Ключът за kie.ai е криптиран в
-- settings `kie@<фирма>`, настройките на автопилота – в `ads_auto@<фирма>`.

-- One idea for a new ad, from a plan (Claude) or by hand, and its banner.
-- status: idea → generating → finishing → ready (banner in Meta + draft) → launched; or rejected / failed.
CREATE TABLE IF NOT EXISTS ads_ideas (
  id bigserial PRIMARY KEY,
  company_id integer NOT NULL,
  account_id text NOT NULL,
  adset_id text,
  plan_id bigint,                          -- ads_notes id of the plan it came from
  kind text NOT NULL DEFAULT 'new',        -- iterate (a variant of what works) / new (a new angle) / gap (what the competitors miss)
  angle text NOT NULL DEFAULT '',
  why text NOT NULL DEFAULT '',            -- the data behind it
  test text NOT NULL DEFAULT '',           -- what the ad tests
  texts jsonb NOT NULL DEFAULT '{}'::jsonb, -- {hook, primary, headline, description}
  overlay text NOT NULL DEFAULT '',        -- the words on the picture
  visual text NOT NULL DEFAULT '',         -- the scene, in Bulgarian, for the owner
  prompt text NOT NULL DEFAULT '',         -- for the image model (English)
  refs jsonb NOT NULL DEFAULT '[]'::jsonb, -- reference pictures [{k: ad|product, id, url, what}]
  format text NOT NULL DEFAULT '4:5',
  model text,
  priority integer NOT NULL DEFAULT 3,
  status text NOT NULL DEFAULT 'idea',
  task_id text,
  tries integer NOT NULL DEFAULT 0,
  started_at timestamptz,                  -- the last banner asked from kie.ai
  image_url text,                          -- kie.ai's file (kept there 14 days)
  image_hash text,                         -- the picture in the ad account
  meta_url text,                           -- Meta's lasting address of the picture
  qa jsonb,                                -- Claude's check of the picture
  draft_id bigint,
  ad_id text,
  by text NOT NULL DEFAULT 'auto',
  error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ads_ideas_account ON ads_ideas (company_id, account_id, created_at DESC);
CREATE INDEX IF NOT EXISTS ads_ideas_busy ON ads_ideas (company_id, status) WHERE status IN ('generating', 'finishing');

-- The angle of each ad: ours from the idea, the older ones as Claude classified them in a plan, or set by hand.
CREATE TABLE IF NOT EXISTS ads_angles (
  company_id integer NOT NULL,
  ad_id text NOT NULL,
  account_id text NOT NULL,
  angle text NOT NULL,
  source text NOT NULL DEFAULT 'ai',       -- ai / idea / user
  at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (company_id, ad_id)
);

-- The competitors' running ads from the Meta Ad Library (found by keyword or by their page).
CREATE TABLE IF NOT EXISTS ads_market (
  company_id integer NOT NULL,
  id text NOT NULL,                        -- the library's ad id
  account_id text NOT NULL,                -- the profile whose market it is
  page_id text,
  page_name text NOT NULL DEFAULT '',
  found_by text NOT NULL DEFAULT '',
  country text NOT NULL DEFAULT '',
  bodies jsonb NOT NULL DEFAULT '[]'::jsonb,
  titles jsonb NOT NULL DEFAULT '[]'::jsonb,
  descriptions jsonb NOT NULL DEFAULT '[]'::jsonb,
  captions jsonb NOT NULL DEFAULT '[]'::jsonb,
  snapshot_url text,
  platforms jsonb NOT NULL DEFAULT '[]'::jsonb,
  reach bigint,
  started_at timestamptz,
  stopped_at timestamptz,
  first_seen timestamptz NOT NULL DEFAULT now(),
  seen_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (company_id, id)
);
CREATE INDEX IF NOT EXISTS ads_market_account ON ads_market (company_id, account_id, seen_at DESC);

-- Long work in the background function (a plan takes a minute or two): waiting → running → done / failed.
CREATE TABLE IF NOT EXISTS ads_jobs (
  id bigserial PRIMARY KEY,
  company_id integer NOT NULL,
  account_id text NOT NULL,
  kind text NOT NULL,                      -- plan
  params jsonb NOT NULL DEFAULT '{}'::jsonb,
  status text NOT NULL DEFAULT 'waiting',
  result jsonb,
  error text,
  by text NOT NULL DEFAULT 'auto',
  created_at timestamptz NOT NULL DEFAULT now(),
  started_at timestamptz,
  finished_at timestamptz
);
CREATE INDEX IF NOT EXISTS ads_jobs_open ON ads_jobs (status, id) WHERE status IN ('waiting', 'running');
CREATE INDEX IF NOT EXISTS ads_jobs_account ON ads_jobs (company_id, account_id, id DESC);
