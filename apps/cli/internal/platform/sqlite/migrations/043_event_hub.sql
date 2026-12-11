-- Scheduled jobs move onto the local event hub: a job becomes a rule whose
-- trigger is the schedule, each run keeps its id and gets the event that
-- started it, and the schedule's next occurrence becomes a source cursor.
-- The scheduledJob.* RPC keeps its wire shape on top of these tables.
CREATE TABLE hub_rules (
    id TEXT PRIMARY KEY,
    project_id TEXT NOT NULL,
    node_id TEXT NOT NULL,
    name TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'paused', 'disabled')),
    trigger_source TEXT NOT NULL,
    trigger_type TEXT NOT NULL,
    trigger_config TEXT NOT NULL DEFAULT '{}',
    filters TEXT NOT NULL DEFAULT '{}',
    action_kind TEXT NOT NULL,
    action_config TEXT NOT NULL DEFAULT '{}',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE INDEX idx_hub_rules_project ON hub_rules(project_id);
CREATE INDEX idx_hub_rules_trigger ON hub_rules(trigger_source, trigger_type, status);

-- rule_id is set when the event is addressed to one rule (a schedule tick, a
-- manual run); otherwise every active rule of the source and type matches.
CREATE TABLE hub_events (
    id TEXT PRIMARY KEY,
    source TEXT NOT NULL,
    type TEXT NOT NULL,
    subject TEXT NOT NULL,
    rule_id TEXT,
    dedupe_key TEXT NOT NULL UNIQUE,
    payload TEXT NOT NULL DEFAULT '{}',
    occurred_at TEXT NOT NULL,
    received_at TEXT NOT NULL
);

CREATE INDEX idx_hub_events_received ON hub_events(received_at);

CREATE TABLE hub_runs (
    id TEXT PRIMARY KEY,
    rule_id TEXT NOT NULL REFERENCES hub_rules(id) ON DELETE CASCADE,
    event_id TEXT NOT NULL REFERENCES hub_events(id),
    project_id TEXT NOT NULL,
    node_id TEXT NOT NULL,
    subject TEXT NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('pending', 'running', 'succeeded', 'failed', 'skipped', 'skipped_offline')),
    skip_reason TEXT,
    started_at TEXT,
    finished_at TEXT,
    response_body TEXT,
    error_code TEXT,
    error_message TEXT,
    error_details TEXT,
    session_id TEXT,
    agent_kind TEXT,
    created_at TEXT NOT NULL,
    UNIQUE (rule_id, event_id)
);

CREATE INDEX idx_hub_runs_rule ON hub_runs(rule_id, status, subject);
CREATE INDEX idx_hub_runs_event ON hub_runs(event_id);
CREATE INDEX idx_hub_runs_status ON hub_runs(node_id, status);

CREATE TABLE hub_cursors (
    source TEXT NOT NULL,
    key TEXT NOT NULL,
    value TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    PRIMARY KEY (source, key)
);

INSERT INTO hub_rules (id, project_id, node_id, name, status, trigger_source, trigger_type, trigger_config,
    action_kind, action_config, created_at, updated_at)
SELECT id, project_id, node_id, name, status, 'schedule', 'schedule.due',
    json_object('cron', cron_expression, 'timezone', timezone, 'catchUp', 'none'),
    'agent_run',
    json_object('agentKind', agent_kind, 'prompt', prompt, 'model', model, 'command', command,
        'timeoutSeconds', timeout_seconds),
    created_at, updated_at
FROM scheduled_jobs;

INSERT INTO hub_cursors (source, key, value, updated_at)
SELECT 'schedule', id, next_run_at, updated_at FROM scheduled_jobs;

INSERT INTO hub_events (id, source, type, subject, rule_id, dedupe_key, occurred_at, received_at)
SELECT 'migrated-' || id, trigger, CASE trigger WHEN 'schedule' THEN 'schedule.due' ELSE 'manual.run' END,
    job_id, job_id, 'migrated:' || id, scheduled_for, created_at
FROM scheduled_job_runs;

INSERT INTO hub_runs (id, rule_id, event_id, project_id, node_id, subject, status, started_at, finished_at,
    response_body, error_code, error_message, error_details, session_id, agent_kind, created_at)
SELECT id, job_id, 'migrated-' || id, project_id, node_id, job_id, status, started_at, finished_at,
    response_body, error_code, error_message, error_details, session_id, agent_kind, created_at
FROM scheduled_job_runs;

DROP TABLE scheduled_job_runs;
DROP TABLE scheduled_jobs;
