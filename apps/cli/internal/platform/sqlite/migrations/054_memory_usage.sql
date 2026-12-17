-- Memory usage, kept on this device only: what each session start injected
-- (memory_renders) and each memory tool call (memory_tool_uses). Overview
-- reads both. Token counts are estimates.
CREATE TABLE IF NOT EXISTS memory_renders (
	id INTEGER PRIMARY KEY AUTOINCREMENT,
	at INTEGER NOT NULL,
	session_id TEXT NOT NULL,
	agent TEXT NOT NULL,
	project_id TEXT NOT NULL DEFAULT '',
	budget_chars INTEGER NOT NULL,
	total_chars INTEGER NOT NULL,
	total_tokens INTEGER NOT NULL,
	pinned_tokens INTEGER NOT NULL,
	user_tokens INTEGER NOT NULL,
	project_tokens INTEGER NOT NULL,
	entries_full INTEGER NOT NULL,
	entries_listed INTEGER NOT NULL,
	entries_omitted INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_memory_renders_at ON memory_renders(at);

CREATE TABLE IF NOT EXISTS memory_tool_uses (
	id INTEGER PRIMARY KEY AUTOINCREMENT,
	at INTEGER NOT NULL,
	session_id TEXT NOT NULL DEFAULT '',
	agent TEXT NOT NULL,
	project_id TEXT NOT NULL DEFAULT '',
	tool TEXT NOT NULL,
	result_count INTEGER NOT NULL DEFAULT 0,
	failed INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_memory_tool_uses_at ON memory_tool_uses(at);
CREATE INDEX IF NOT EXISTS idx_memory_tool_uses_session ON memory_tool_uses(session_id, at);
