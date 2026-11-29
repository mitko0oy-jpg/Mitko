-- Кол център (/kol-centar/): every call of the AI agents – outgoing (потвърждение, обратна връзка,
-- невзета пратка) and incoming (Стела). The agent (mitko-obazhdania) sends each call here right after it
-- ends (POST /api/agent/calls) and its coach's review a few minutes later. The recording stays in
-- ElevenLabs and is played through the agent. Transcripts and summaries are cleared after 90 days.
CREATE TABLE calls (
  id            BIGSERIAL PRIMARY KEY,
  company_id    BIGINT NOT NULL,
  ext_id        TEXT NOT NULL,                       -- ElevenLabs conversation id, or "na:…" for a call nobody answered
  kind          TEXT NOT NULL,                       -- confirm / inbound / feedback / pickup / test / other
  direction     TEXT NOT NULL DEFAULT 'out' CHECK (direction IN ('in', 'out')),
  persona       TEXT NOT NULL DEFAULT '',            -- elena / aleksandra / nikolay / stela
  shop          TEXT,
  order_id      BIGINT REFERENCES orders (id) ON DELETE SET NULL,
  order_no      TEXT NOT NULL DEFAULT '',
  phone         TEXT NOT NULL DEFAULT '',
  phone_key     TEXT NOT NULL DEFAULT '',            -- the last 9 digits
  name          TEXT NOT NULL DEFAULT '',
  started_at    TIMESTAMPTZ NOT NULL,
  duration_secs INT,
  answered      BOOLEAN NOT NULL DEFAULT true,       -- the line was picked up
  talked        BOOLEAN NOT NULL DEFAULT false,      -- the customer said something
  attempt       INT,
  manual        BOOLEAN NOT NULL DEFAULT false,      -- „📞 Обади се“ from OrderDesk
  outcome       TEXT NOT NULL DEFAULT '',
  summary       TEXT NOT NULL DEFAULT '',
  transcript    JSONB,                               -- [{r: "a" | "c", t: text, s: seconds into the call}]
  fields        JSONB NOT NULL DEFAULT '{}'::jsonb,  -- what the agent collected in the call
  upsell        TEXT NOT NULL DEFAULT '',            -- one_box / two_boxes / declined / none / …
  upsell_eur    NUMERIC(10, 2) NOT NULL DEFAULT 0,
  sale_eur      NUMERIC(10, 2) NOT NULL DEFAULT 0,   -- an order taken in the call (repeat order, phone order)
  sale          JSONB,
  flags         JSONB NOT NULL DEFAULT '{}'::jsonb,  -- needs_human, side_effect, complaint, failed_checks: […]
  review        JSONB,                               -- the agent's coach: natural / clear / correct 1–5, issues, good
  cost          NUMERIC(12, 4),                      -- ElevenLabs credits of the call
  has_audio     BOOLEAN NOT NULL DEFAULT false,
  agent_id      TEXT NOT NULL DEFAULT '',
  handled_at    TIMESTAMPTZ,                         -- „Нужна намеса“: someone dealt with it
  handled_by    TEXT,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (company_id, ext_id)
);
CREATE INDEX calls_company_time_idx ON calls (company_id, started_at DESC);
CREATE INDEX calls_phone_idx ON calls (company_id, phone_key);
CREATE INDEX calls_order_idx ON calls (order_id);
