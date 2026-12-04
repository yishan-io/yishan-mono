-- Workspace close no longer summarizes the agents used in the workspace, so the
-- claim marker added in 009 is unused.
ALTER TABLE pending_workspace_cleanups DROP COLUMN agent_summary_done;
