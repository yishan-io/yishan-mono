-- Yishan 0.28 has no local organizations or users: projects are the top
-- level. Every row now belongs to the empty organization, so the unique
-- indexes per organization (task prefix, repository) hold for the whole
-- machine. The columns stay; nothing reads them.
UPDATE projects SET organization_id = '', created_by_user_id = NULL;
UPDATE workspaces SET organization_id = '';
UPDATE local_tasks SET organization_id = NULL;
UPDATE scheduled_jobs SET organization_id = '', created_by_user_id = '';
UPDATE scheduled_job_runs SET organization_id = '';
UPDATE token_usage_hourly SET organization_id = '';
UPDATE workspace_pull_requests SET organization_id = '';

-- The Task Hub filter was kept per organization; it now lives in the user
-- scope with the other preferences.
INSERT OR IGNORE INTO preferences (scope, key, value)
SELECT 'user', key, value FROM preferences
WHERE key = 'task.filter' AND scope != 'user'
ORDER BY rowid DESC LIMIT 1;
DELETE FROM preferences WHERE key = 'task.filter' AND scope != 'user';
