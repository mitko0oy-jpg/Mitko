-- One expiring capability for the current waybill only. No customer fields or destinations.
CREATE TABLE parcel_sms_links (
  order_id BIGINT PRIMARY KEY REFERENCES orders(id) ON DELETE CASCADE,
  token TEXT NOT NULL UNIQUE CHECK (token ~ '^[A-Za-z0-9]{12}$'),
  courier TEXT NOT NULL CHECK (courier IN ('speedy','econt')),
  waybill TEXT NOT NULL CHECK (waybill ~ '^[0-9]{6,24}$'),
  expires_at TIMESTAMPTZ NOT NULL DEFAULT (now() + interval '30 days')
);
