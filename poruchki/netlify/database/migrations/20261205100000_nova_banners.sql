-- Рекламен мениджър → Нова реклама → „✨ Банери с AI“: банерите, поискани на ръка за новата реклама. Правят се като
-- идеите на автопилота (план от това, което е вървяло → kie.ai → проверка от Claude), но не стават чернови сами –
-- отиват в списъка с банери на „Нова реклама“, а `draft_id` се попълва, когато се направи рекламата от тях.
-- Не се броят в дневния лимит на автопилота и не се виждат в таб „Автопилот“, докато не станат реклама.
ALTER TABLE ads_ideas ADD COLUMN IF NOT EXISTS nova boolean NOT NULL DEFAULT false;
CREATE INDEX IF NOT EXISTS ads_ideas_nova ON ads_ideas (company_id, account_id, id) WHERE nova AND draft_id IS NULL;
