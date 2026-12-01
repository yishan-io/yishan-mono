-- Token usage is no longer uploaded to the cloud, so the dirty/sync tracking is
-- unused. The index must go before the column it covers.
DROP INDEX IF EXISTS idx_token_usage_hourly_dirty_bucket;
ALTER TABLE token_usage_hourly DROP COLUMN is_dirty;
ALTER TABLE token_usage_hourly DROP COLUMN last_synced_at;
DELETE FROM _metadata WHERE key = 'token_usage_last_successful_sync_at';
