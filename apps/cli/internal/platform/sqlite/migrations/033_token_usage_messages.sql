-- One row per assistant message whose token usage an agent reported directly
-- (the built-in agent), so recording a message twice counts it once. Its
-- tokens are added to token_usage_hourly in the same transaction.
CREATE TABLE token_usage_messages (
    session_id TEXT NOT NULL,
    entry_id TEXT NOT NULL,
    bucket_start_hour_utc INTEGER NOT NULL,
    PRIMARY KEY (session_id, entry_id)
);

CREATE INDEX idx_token_usage_messages_bucket ON token_usage_messages(bucket_start_hour_utc);
