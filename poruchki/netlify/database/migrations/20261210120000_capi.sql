-- Сигнал към Meta (етап 2 от плана за рекламите): OrderDesk праща сам в Meta (Conversions API) потвърдените,
-- доставените и върнатите поръчки, за да учи рекламата от хората, които взимат пратката, а не от натиснатото „Поръчай“.
-- leads.mk: ключовете на клика от формата за поръчка – бисквитките на пиксела (_fbp, _fbc) и IP/браузърът
-- (без „без проследяване“). orders.mk: копие при свързването с поръчката. orders.capi: какво е пратено и кога.
ALTER TABLE leads ADD COLUMN IF NOT EXISTS mk JSONB;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS mk JSONB;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS capi JSONB;
