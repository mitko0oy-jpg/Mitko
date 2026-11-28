-- Проформа фактури: покана за плащане (обикновено по банков път), НЕ са данъчен документ.
-- Имат своя поредица номера – не взимат номер от фактурите и кредитните известия.
-- Проформата може да се анулира; след плащането от нея се издава фактура (една на проформа).
ALTER TABLE invoices DROP CONSTRAINT IF EXISTS invoices_kind_check;
ALTER TABLE invoices ADD CONSTRAINT invoices_kind_check CHECK (kind IN ('invoice', 'credit', 'proforma'));

-- Номерът е уникален в своята поредица: фактури + известия заедно, проформите отделно.
ALTER TABLE invoices DROP CONSTRAINT IF EXISTS invoices_company_id_number_key;
CREATE UNIQUE INDEX invoices_number_idx ON invoices (company_id, number) WHERE kind <> 'proforma';
CREATE UNIQUE INDEX invoices_proforma_number_idx ON invoices (company_id, number) WHERE kind = 'proforma';

ALTER TABLE invoices ADD COLUMN due_date DATE;                                 -- проформа: платима до
ALTER TABLE invoices ADD COLUMN voided_at TIMESTAMPTZ;                         -- проформа: анулирана
ALTER TABLE invoices ADD COLUMN void_reason TEXT NOT NULL DEFAULT '';
ALTER TABLE invoices ADD COLUMN proforma_id BIGINT REFERENCES invoices (id);   -- фактурата: издадена от тази проформа
CREATE UNIQUE INDEX invoices_one_from_proforma_idx ON invoices (proforma_id) WHERE kind = 'invoice';
