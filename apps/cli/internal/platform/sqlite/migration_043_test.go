package sqlite

import (
	"database/sql"
	"testing"
)

func TestMigrate_043MovesScheduledJobsOntoTheEventHub(t *testing.T) {
	database, err := Open(t.TempDir())
	if err != nil {
		t.Fatalf("open database: %v", err)
	}
	t.Cleanup(func() { _ = database.Close() })
	applyMigrationsBefore(t, database, "043")
	seedPre043ScheduledJobs(t, database)

	if err := Migrate(database); err != nil {
		t.Fatalf("migrate: %v", err)
	}

	assertRow(t, database, `SELECT name || '|' || status || '|' || trigger_source || '|' || action_kind || '|' ||
		json_extract(trigger_config, '$.cron') || '|' || json_extract(trigger_config, '$.timezone') || '|' ||
		json_extract(trigger_config, '$.catchUp') || '|' || json_extract(action_config, '$.agentKind') || '|' ||
		json_extract(action_config, '$.command') || '|' || json_extract(action_config, '$.timeoutSeconds') || '|' ||
		json_type(action_config, '$.model') FROM hub_rules WHERE id = 'job'`,
		"Nightly|paused|schedule|agent_run|0 9 * * *|Pacific/Auckland|none|claude|make|900|null")
	assertRow(t, database, `SELECT value FROM hub_cursors WHERE source = 'schedule' AND key = 'job'`,
		"2026-12-12T20:00:00.000Z")
	assertRow(t, database, `SELECT group_concat(r.id || ':' || e.source || ':' || e.occurred_at || ':' || r.status,
		' ') FROM (SELECT * FROM hub_runs ORDER BY id) r JOIN hub_events e ON e.id = r.event_id`,
		"run-m:manual:2026-12-10T08:00:00.000Z:failed run-s:schedule:2026-12-11T20:00:00.000Z:succeeded")
	assertRow(t, database, `SELECT session_id || '|' || agent_kind || '|' || response_body FROM hub_runs
		WHERE id = 'run-s'`, "sess|claude|ok")
	assertRow(t, database, `SELECT COUNT(*) FROM sqlite_master WHERE name IN ('scheduled_jobs', 'scheduled_job_runs')`,
		"0")
}

func seedPre043ScheduledJobs(t *testing.T, database *sql.DB) {
	t.Helper()
	for _, statement := range []string{
		`INSERT INTO scheduled_jobs (id, organization_id, project_id, node_id, name, agent_kind, prompt, model,
			command, cron_expression, timezone, status, next_run_at, last_scheduled_for, created_at, updated_at,
			timeout_seconds) VALUES ('job', '', 'p1', 'node-1', 'Nightly', 'claude', 'check', NULL, 'make',
			'0 9 * * *', 'Pacific/Auckland', 'paused', '2026-12-12T20:00:00.000Z', '2026-12-11T20:00:00.000Z',
			'2026-12-01T00:00:00.000Z', '2026-12-02T00:00:00.000Z', 900)`,
		`INSERT INTO scheduled_job_runs (id, job_id, organization_id, project_id, node_id, scheduled_for, trigger,
			started_at, finished_at, status, response_body, error_code, error_message, session_id, agent_kind,
			created_at) VALUES
			('run-s', 'job', '', 'p1', 'node-1', '2026-12-11T20:00:00.000Z', 'schedule', '2026-12-11T20:00:01.000Z',
			 '2026-12-11T20:01:00.000Z', 'succeeded', 'ok', NULL, NULL, 'sess', 'claude', '2026-12-11T20:00:00.500Z'),
			('run-m', 'job', '', 'p1', 'node-1', '2026-12-10T08:00:00.000Z', 'manual', NULL,
			 '2026-12-10T08:00:05.000Z', 'failed', NULL, 'AGENT_TIMEOUT', 'slow', NULL, NULL,
			 '2026-12-10T08:00:00.000Z')`,
	} {
		if _, err := database.Exec(statement); err != nil {
			t.Fatalf("seed: %v", err)
		}
	}
}

func assertRow(t *testing.T, database *sql.DB, query string, want string) {
	t.Helper()
	var got string
	if err := database.QueryRow(query).Scan(&got); err != nil || got != want {
		t.Fatalf("%s\n= %q, %v; want %q", query, got, err, want)
	}
}
