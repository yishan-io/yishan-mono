-- Workspace runtime state and health are derived from the in-memory instance
-- registry (startup hydrate and the periodic health check recompute them), so
-- the persisted copies are unused. No index covers either column.
ALTER TABLE workspaces DROP COLUMN state;
ALTER TABLE workspaces DROP COLUMN health;
