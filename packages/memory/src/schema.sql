-- Buddy Agent — D1 schema
-- Apply with: cd packages/worker && bunx wrangler d1 execute botforge-db --file=../memory/src/schema.sql --remote

CREATE TABLE IF NOT EXISTS users (
  id            TEXT PRIMARY KEY,          -- "telegram:123456"
  platform      TEXT NOT NULL,
  display_name  TEXT,
  preferences   TEXT NOT NULL DEFAULT '{}',
  created_at    INTEGER NOT NULL,
  updated_at    INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS conversations (
  id                  TEXT PRIMARY KEY,
  user_id             TEXT NOT NULL REFERENCES users(id),
  platform            TEXT NOT NULL,
  platform_thread_id  TEXT,
  started_at          INTEGER NOT NULL,
  last_active         INTEGER NOT NULL,
  summary             TEXT,
  metadata            TEXT NOT NULL DEFAULT '{}'
);

CREATE TABLE IF NOT EXISTS messages (
  id               TEXT PRIMARY KEY,
  conversation_id  TEXT NOT NULL REFERENCES conversations(id),
  role             TEXT NOT NULL,  -- "user" | "assistant" | "system"
  content          TEXT NOT NULL,
  provider_used    TEXT,
  model_used       TEXT,
  tokens_input     INTEGER,
  tokens_output    INTEGER,
  cost_usd         REAL,
  created_at       INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS user_facts (
  id          TEXT PRIMARY KEY,
  user_id     TEXT NOT NULL REFERENCES users(id),
  category    TEXT NOT NULL,  -- "device", "preference", "person", "project", "misc"
  key         TEXT NOT NULL,
  value       TEXT NOT NULL,
  confidence  REAL DEFAULT 1.0,
  source_msg  TEXT,
  created_at  INTEGER NOT NULL,
  updated_at  INTEGER NOT NULL,
  UNIQUE(user_id, key)
);

CREATE TABLE IF NOT EXISTS provider_preferences (
  user_id    TEXT NOT NULL REFERENCES users(id),
  task_type  TEXT NOT NULL,
  provider   TEXT NOT NULL,
  enabled    INTEGER NOT NULL DEFAULT 1,
  priority   INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, task_type, provider)
);

CREATE TABLE IF NOT EXISTS reminders (
  id          TEXT PRIMARY KEY,
  user_id     TEXT NOT NULL REFERENCES users(id),
  content     TEXT NOT NULL,
  trigger_at  INTEGER NOT NULL,
  recurring   TEXT,
  platform    TEXT NOT NULL,
  chat_id     TEXT NOT NULL,
  delivered   INTEGER NOT NULL DEFAULT 0,
  created_at  INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS usage_stats (
  id            TEXT PRIMARY KEY,
  user_id       TEXT NOT NULL,
  provider      TEXT NOT NULL,
  model         TEXT NOT NULL,
  task_type     TEXT NOT NULL,
  tokens_in     INTEGER NOT NULL DEFAULT 0,
  tokens_out    INTEGER NOT NULL DEFAULT 0,
  cost_usd      REAL NOT NULL DEFAULT 0,
  date_bucket   TEXT NOT NULL,  -- "2025-04-08"
  request_count INTEGER NOT NULL DEFAULT 1
);

CREATE INDEX IF NOT EXISTS idx_messages_conversation ON messages(conversation_id);
CREATE INDEX IF NOT EXISTS idx_conversations_user    ON conversations(user_id);
CREATE INDEX IF NOT EXISTS idx_reminders_trigger     ON reminders(trigger_at) WHERE delivered = 0;
CREATE INDEX IF NOT EXISTS idx_usage_stats_user_date ON usage_stats(user_id, date_bucket);

CREATE TABLE IF NOT EXISTS push_tokens (
  user_id     TEXT PRIMARY KEY REFERENCES users(id),
  token       TEXT NOT NULL,
  platform    TEXT NOT NULL DEFAULT 'expo',
  updated_at  INTEGER NOT NULL
);
