-- A run records the agent it ran, so its session opens the right way after
-- the job changes agent. Runs from before have none; the desktop falls back
-- to the job's agent for them.
ALTER TABLE scheduled_job_runs ADD COLUMN agent_kind TEXT;
