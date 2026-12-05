-- Push tokens for Expo / Android proactive notifications

CREATE TABLE IF NOT EXISTS push_tokens (
  user_id     TEXT PRIMARY KEY REFERENCES users(id),
  token       TEXT NOT NULL,
  platform    TEXT NOT NULL DEFAULT 'expo',
  updated_at  INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_push_tokens_updated ON push_tokens(updated_at);
