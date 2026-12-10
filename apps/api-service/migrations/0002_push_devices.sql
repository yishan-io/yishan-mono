-- Phones that get push notifications: one row per Expo push token. A token belongs to the user
-- who registered it last, so a phone that signs in as someone else stops getting the old pushes.
-- `language` is the phone's app language ('en' or 'zh'); the server writes the text in it.

CREATE TABLE push_devices (
  token TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  platform TEXT NOT NULL CHECK (platform IN ('ios', 'android')),
  language TEXT NOT NULL CHECK (language IN ('en', 'zh')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX push_devices_user ON push_devices (user_id);
