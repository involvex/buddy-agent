-- 0002: Platform identity linking for cross-platform memory sharing
-- Allows the same user to link their Discord/Slack/WhatsApp identity
-- to their primary Telegram identity so all platforms share one memory pool.

CREATE TABLE IF NOT EXISTS platform_identities (
  platform      TEXT    NOT NULL,   -- "discord", "slack", "whatsapp", "telegram"
  user_id       TEXT    NOT NULL,   -- platform-specific user ID (raw, no prefix)
  canonical_id  TEXT    NOT NULL,   -- full canonical key e.g. "telegram:123456789"
  linked_at     INTEGER NOT NULL DEFAULT (unixepoch()),
  PRIMARY KEY (platform, user_id)
);

CREATE INDEX IF NOT EXISTS idx_platform_identities_canonical
  ON platform_identities (canonical_id);
