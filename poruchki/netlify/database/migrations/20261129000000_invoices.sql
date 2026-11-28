-- Фактури към клиентите (и кредитни известия), издадени от OrderDesk.
-- Номерът е пореден в една поредица за фирмата (фактури и известия заедно, 10 цифри при показване).
-- Издаден документ не се трие и не се променя: грешка се поправя с кредитно известие.
CREATE TABLE invoices (
  id          BIGSERIAL PRIMARY KEY,
  company_id  integer NOT NULL REFERENCES companies (id),
  number      BIGINT NOT NULL CHECK (number > 0 AND number < 10000000000),
  kind        TEXT NOT NULL DEFAULT 'invoice' CHECK (kind IN ('invoice', 'credit')),
  order_id    BIGINT REFERENCES orders (id) ON DELETE SET NULL,
  ref_id      BIGINT REFERENCES invoices (id),              -- кредитното известие: към коя фактура
  issue_date  DATE NOT NULL,                                 -- дата на издаване
  tax_date    DATE NOT NULL,                                 -- дата на данъчното събитие
  place       TEXT NOT NULL DEFAULT '',
  seller      JSONB NOT NULL,                                -- данните на доставчика към момента на издаване
  buyer       JSONB NOT NULL,                                -- {type: company|person, name, eik, vatNo, mol, address, city, country, email}
  lines       JSONB NOT NULL,                                -- [{name, qty, unit, price, net, rate}] – цена и стойност без ДДС
  rates       JSONB NOT NULL,                                -- [{rate, base, vat}] – по ставки
  net         NUMERIC(12, 2) NOT NULL,                       -- данъчна основа общо
  vat         NUMERIC(12, 2) NOT NULL,
  total       NUMERIC(12, 2) NOT NULL,                       -- за плащане
  currency    TEXT NOT NULL DEFAULT 'EUR',
  payment     TEXT NOT NULL DEFAULT '',                      -- начин на плащане (с думи)
  vat_note    TEXT NOT NULL DEFAULT '',                      -- основание при 0% ДДС
  reason      TEXT NOT NULL DEFAULT '',                      -- кредитно известие: защо
  note        TEXT NOT NULL DEFAULT '',
  compiler    TEXT NOT NULL DEFAULT '',                      -- съставил
  emailed_at  TIMESTAMPTZ,
  emailed_to  TEXT,
  created_by  BIGINT,
  who         TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (company_id, number)
);
CREATE INDEX invoices_order_idx ON invoices (order_id);
CREATE INDEX invoices_day_idx ON invoices (company_id, issue_date DESC, number DESC);
CREATE UNIQUE INDEX invoices_one_credit_idx ON invoices (ref_id) WHERE kind = 'credit';
