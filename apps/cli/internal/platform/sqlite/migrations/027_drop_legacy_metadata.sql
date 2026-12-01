-- One-time cleanup of _metadata rows nothing reads any more. This replaces the
-- per-boot sweep that used to delete the first group on every open.

-- Completion markers of the retired remote-to-local migration schemes, and the
-- version-suffixed token-usage cost backfill and JSON import markers.
DELETE FROM _metadata WHERE key IN (
    'migration_remote_to_local_completed',
    'migration_api_completed',
    'migration_usage_api_completed',
    'migration_projects_api_export_v1_completed',
    'migration_project_config_backfill_v1_completed',
    'migration_usage_api_export_v1_completed',
    'token_usage_cost_backfill_v1_started_at',
    'token_usage_cost_backfill_v1_completed_at',
    'token_usage_cost_backfill_v2_started_at',
    'token_usage_cost_backfill_v2_completed_at',
    'token_usage_cost_backfill_v3_started_at',
    'token_usage_cost_backfill_v3_completed_at',
    'token_usage_cost_backfill_v4_started_at',
    'token_usage_cost_backfill_v4_completed_at',
    'token_usage_json_import_complete',
    'token_usage_json_backup_pending'
);

-- Per-organization markers of the removed api-service project and scheduled
-- job import.
DELETE FROM _metadata WHERE substr(key, 1, length('project_import_v1:')) = 'project_import_v1:';
DELETE FROM _metadata WHERE substr(key, 1, length('scheduled_job_import_v1:')) = 'scheduled_job_import_v1:';

-- Preference rows that 023 copied into the preferences table and kept for
-- rolling back to older binaries.
DELETE FROM _metadata WHERE substr(key, 1, length('project_list_preferences:')) = 'project_list_preferences:';
DELETE FROM _metadata WHERE substr(key, 1, length('project_filter_preferences:')) = 'project_filter_preferences:';
DELETE FROM _metadata WHERE substr(key, 1, length('task_hub_filter_preferences:')) = 'task_hub_filter_preferences:';
