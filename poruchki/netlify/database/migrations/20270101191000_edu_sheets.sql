-- Private packing data. Neither the order nor the shipping label contains a password.
CREATE TABLE edu_sheets (
  order_id BIGINT PRIMARY KEY REFERENCES orders(id) ON DELETE CASCADE,
  tracking_no TEXT NOT NULL,
  member_id BIGINT,
  attempted BOOLEAN NOT NULL DEFAULT false,
  needs_review BOOLEAN NOT NULL DEFAULT false,
  checked_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  opened_at TIMESTAMPTZ,
  printed_at TIMESTAMPTZ,
  password_sealed TEXT,
  expires_at TIMESTAMPTZ,
  CHECK (password_sealed IS NULL OR (member_id IS NOT NULL AND expires_at IS NOT NULL AND printed_at IS NULL))
);
