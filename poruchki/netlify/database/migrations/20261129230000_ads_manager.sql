-- Рекламен мениджър: Meta рекламите на фирмата в OrderDesk – структурата (кампании › ад сетове › реклами),
-- разходът по дни, действията (ръчни, предложени, автоматични) с връщане, чернови на нови реклами и AI анализите.
-- Токенът за Meta (System User) е криптиран в settings `meta@<фирма>`, целите и режимът – в `ads@<фирма>`.

-- The ad accounts the token can see.
CREATE TABLE IF NOT EXISTS meta_accounts (
  company_id integer NOT NULL,
  id text NOT NULL,                -- act_123…
  name text NOT NULL DEFAULT '',
  currency text NOT NULL DEFAULT 'EUR',
  timezone text NOT NULL DEFAULT '',
  status integer,                  -- Meta account_status (1 = active)
  synced_at timestamptz,
  full_at timestamptz,             -- the last 35-day re-read of the stats
  last_error text,
  PRIMARY KEY (company_id, id)
);

-- Campaigns, ad sets and ads. Budgets in the account's currency (major units, e.g. 5.00).
CREATE TABLE IF NOT EXISTS meta_objects (
  company_id integer NOT NULL,
  id text NOT NULL,
  level text NOT NULL,             -- campaign / adset / ad
  account_id text NOT NULL,
  campaign_id text,
  adset_id text,
  name text NOT NULL DEFAULT '',
  status text,                     -- what we set: ACTIVE / PAUSED / ARCHIVED
  effective_status text,           -- what Meta says it really is (CAMPAIGN_PAUSED, WITH_ISSUES…)
  daily_budget numeric,
  lifetime_budget numeric,
  info jsonb NOT NULL DEFAULT '{}'::jsonb, -- link, thumb, texts, page, learning, freq7/ctr7…
  created_time timestamptz,
  seen_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (company_id, id)
);
CREATE INDEX IF NOT EXISTS meta_objects_account ON meta_objects (company_id, account_id, level);

-- Meta's numbers per ad and day (the account's day). spend in the account's currency.
CREATE TABLE IF NOT EXISTS meta_stats (
  company_id integer NOT NULL,
  ad_id text NOT NULL,
  day date NOT NULL,
  account_id text NOT NULL,
  adset_id text,
  campaign_id text,
  spend numeric NOT NULL DEFAULT 0,
  impressions integer NOT NULL DEFAULT 0,
  reach integer NOT NULL DEFAULT 0,
  clicks integer NOT NULL DEFAULT 0,   -- link clicks
  purchases numeric NOT NULL DEFAULT 0,
  purchase_value numeric NOT NULL DEFAULT 0,
  lpv numeric NOT NULL DEFAULT 0,      -- landing page views
  atc numeric NOT NULL DEFAULT 0,
  checkouts numeric NOT NULL DEFAULT 0,
  PRIMARY KEY (company_id, ad_id, day)
);
CREATE INDEX IF NOT EXISTS meta_stats_account_day ON meta_stats (company_id, account_id, day);

-- Every change: done by a person, proposed (semi-automatic), done by the automatic mode, undone.
CREATE TABLE IF NOT EXISTS ads_actions (
  id bigserial PRIMARY KEY,
  company_id integer NOT NULL,
  account_id text NOT NULL,
  object_id text NOT NULL,
  level text NOT NULL,
  object_name text NOT NULL DEFAULT '',
  kind text NOT NULL,              -- pause / activate / budget / launch_draft / copy
  before jsonb,
  after jsonb,
  reason text NOT NULL DEFAULT '',
  verdict text,
  status text NOT NULL,            -- proposed / done / failed / rejected / expired / undone
  by text NOT NULL,                -- auto / user:<id> / approved:<id>
  key text,                        -- the same proposal is not made twice while it is open
  error text,
  undo_of bigint,
  created_at timestamptz NOT NULL DEFAULT now(),
  decided_at timestamptz
);
CREATE INDEX IF NOT EXISTS ads_actions_company ON ads_actions (company_id, created_at DESC);
CREATE INDEX IF NOT EXISTS ads_actions_open ON ads_actions (company_id, account_id) WHERE status = 'proposed';

-- New ads made in OrderDesk: picture uploaded to Meta, texts (written by hand or by Claude), then launched.
-- status: draft / ready (the automatic mode may launch it when its ad set needs a new creative) / launched / failed.
CREATE TABLE IF NOT EXISTS ads_drafts (
  id bigserial PRIMARY KEY,
  company_id integer NOT NULL,
  account_id text NOT NULL,
  adset_id text,
  name text NOT NULL DEFAULT '',
  image_hash text,
  image_url text,
  link text NOT NULL DEFAULT '',
  page_id text,
  texts jsonb NOT NULL DEFAULT '{}'::jsonb, -- {primary, headline, description}
  cta text NOT NULL DEFAULT 'ORDER_NOW',
  status text NOT NULL DEFAULT 'draft',
  ad_id text,
  error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  launched_at timestamptz
);
CREATE INDEX IF NOT EXISTS ads_drafts_company ON ads_drafts (company_id, account_id, status);

-- Claude's analyses and plans.
CREATE TABLE IF NOT EXISTS ads_notes (
  id bigserial PRIMARY KEY,
  company_id integer NOT NULL,
  account_id text,
  kind text NOT NULL DEFAULT 'analysis',
  text text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ads_notes_company ON ads_notes (company_id, created_at DESC);
