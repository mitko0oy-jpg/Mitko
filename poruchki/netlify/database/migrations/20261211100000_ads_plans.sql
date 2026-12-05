-- Рекламен мениджър → Структура (етап 3): планове за нова кампания, нов ад сет в кампания или копие на ад сет с
-- цел „Потвърдена поръчка“. Планът се проверява (нашите правила + Meta „само проверка“), прави се в Meta на пауза и
-- чака одобрение; „Пусни“ включва ад сетовете и кампанията (записва се в ads_actions и може да се върне).
-- status: draft → building → ready → live; или failed / deleted.
CREATE TABLE IF NOT EXISTS ads_plans (
  id bigserial PRIMARY KEY,
  company_id integer NOT NULL,
  account_id text NOT NULL,
  kind text NOT NULL,                        -- campaign / adset / convert
  title text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'draft',
  spec jsonb NOT NULL DEFAULT '{}'::jsonb,   -- what to make (страна, линк, бюджет, ад сетове, реклами)
  checks jsonb,                              -- the last check: [{ok, sev, text}] + Meta's answer
  meta jsonb NOT NULL DEFAULT '{}'::jsonb,   -- what was made in Meta (ids) – the build continues from here
  step text NOT NULL DEFAULT '',
  error text,
  created_by text NOT NULL DEFAULT '',
  approved_by text,
  launched_at timestamptz,
  lock_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ads_plans_account ON ads_plans (company_id, account_id, created_at DESC);
