-- EU reach is cumulative. Only an observed value, never a back-filled zero.
CREATE TABLE IF NOT EXISTS ads_market_days (
  company_id integer NOT NULL,
  account_id text NOT NULL,
  country text NOT NULL,
  ad_id text NOT NULL,
  day date NOT NULL,
  seen_at timestamptz NOT NULL DEFAULT now(),
  reach bigint,
  headline text NOT NULL DEFAULT '',
  body text NOT NULL DEFAULT '',
  platforms text NOT NULL DEFAULT '',
  PRIMARY KEY (company_id, account_id, country, ad_id, day)
);
CREATE INDEX IF NOT EXISTS ads_market_days_window ON ads_market_days(company_id, account_id, day);
