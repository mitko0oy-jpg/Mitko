-- One attempt per abandoned cart. Do not copy the mailbox or contact data.
ALTER TABLE leads ADD COLUMN IF NOT EXISTS postal text NOT NULL DEFAULT '';
CREATE TABLE IF NOT EXISTS email_recovery (
  lead_id bigint PRIMARY KEY REFERENCES leads(id) ON DELETE CASCADE,
  company_id bigint NOT NULL,
  state text NOT NULL,
  snapshot text NOT NULL,
  reference text NOT NULL UNIQUE,
  mailbox text NOT NULL,
  thread_id text,
  message_id text,
  answered_id text,
  reason text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  checked_at timestamptz,
  approved_by bigint,
  warehouse_id text
);
CREATE INDEX IF NOT EXISTS email_recovery_queue_idx ON email_recovery(company_id,state,checked_at);
