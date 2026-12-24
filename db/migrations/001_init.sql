CREATE TABLE staff (
  id bigserial PRIMARY KEY,
  email text NOT NULL UNIQUE CHECK (email = lower(email)),
  password_hash text NOT NULL,
  role text NOT NULL CHECK (role IN ('admin', 'staff')),
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Money is stored in millionths of a dollar, so there is no rounding drift.
CREATE TABLE access_codes (
  id bigserial PRIMARY KEY,
  code_hash bytea NOT NULL UNIQUE,
  hint text NOT NULL,                       -- last four characters, to recognise a code in the list
  label text NOT NULL DEFAULT '',
  minutes integer NOT NULL CHECK (minutes BETWEEN 1 AND 527040),
  budget_micros bigint NOT NULL CHECK (budget_micros > 0),
  used_micros bigint NOT NULL DEFAULT 0 CHECK (used_micros >= 0),
  max_devices integer NOT NULL DEFAULT 1 CHECK (max_devices BETWEEN 1 AND 100),
  created_by bigint REFERENCES staff(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  activated_at timestamptz,                 -- the clock starts at first use
  expires_at timestamptz,
  revoked_at timestamptz
);

CREATE TABLE sessions (
  token_hash bytea PRIMARY KEY,
  code_id bigint REFERENCES access_codes(id) ON DELETE CASCADE,
  staff_id bigint REFERENCES staff(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  CHECK ((code_id IS NULL) <> (staff_id IS NULL))
);
CREATE INDEX sessions_code ON sessions(code_id);

CREATE TABLE conversations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code_id bigint NOT NULL REFERENCES access_codes(id) ON DELETE CASCADE,
  title text NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX conversations_code ON conversations(code_id, updated_at DESC);

CREATE TABLE messages (
  id bigserial PRIMARY KEY,
  conversation_id uuid NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN ('user', 'assistant')),
  content text NOT NULL,
  model text,
  status text NOT NULL DEFAULT 'done' CHECK (status IN ('done', 'streaming', 'stopped', 'error')),
  input_tokens integer NOT NULL DEFAULT 0,
  output_tokens integer NOT NULL DEFAULT 0,
  cost_micros bigint NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX messages_conversation ON messages(conversation_id, id);

-- Money set aside while a reply is being written, so parallel messages can't overspend a code.
CREATE TABLE reservations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code_id bigint NOT NULL REFERENCES access_codes(id) ON DELETE CASCADE,
  micros bigint NOT NULL CHECK (micros >= 0),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX reservations_code ON reservations(code_id);

CREATE TABLE settings (key text PRIMARY KEY, value jsonb NOT NULL);
CREATE TABLE attempts (key text NOT NULL, at timestamptz NOT NULL DEFAULT now());
CREATE INDEX attempts_key ON attempts(key, at);
