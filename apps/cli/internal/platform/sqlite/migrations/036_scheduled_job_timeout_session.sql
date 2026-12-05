-- A scheduled job sets how long its runs may take, and a run of the Yishan
-- agent records the session it ran in, so the run's conversation can be opened.
ALTER TABLE scheduled_jobs ADD COLUMN timeout_seconds INTEGER NOT NULL DEFAULT 300;
ALTER TABLE scheduled_job_runs ADD COLUMN session_id TEXT;
