-- „Потвърждение с линк“: one personal link per order. The customer confirms or refuses the order alone.
-- sent_at – the e-mail with the link went out; reminded_at – the reminder on the day before the automatic refusal.
CREATE TABLE order_confirm_links (
  order_id    BIGINT PRIMARY KEY REFERENCES orders(id) ON DELETE CASCADE,
  token       TEXT NOT NULL UNIQUE CHECK (token ~ '^[A-Za-z0-9]{16}$'),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at  TIMESTAMPTZ NOT NULL DEFAULT (now() + interval '14 days'),
  sent_at     TIMESTAMPTZ,
  reminded_at TIMESTAMPTZ,
  error       TEXT,
  opened_at   TIMESTAMPTZ,
  answer      TEXT CHECK (answer IN ('yes', 'no')),
  answered_at TIMESTAMPTZ
);
CREATE INDEX order_confirm_links_waiting_idx ON order_confirm_links (sent_at) WHERE answer IS NULL;
