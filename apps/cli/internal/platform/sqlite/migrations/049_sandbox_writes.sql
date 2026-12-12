-- Writes outside the allowed folders that the agent sandbox recorded or
-- blocked, grouped by chat or run, folder and program.
CREATE TABLE sandbox_writes (
    session_id TEXT NOT NULL,
    folder TEXT NOT NULL,
    program TEXT NOT NULL,
    blocked INTEGER NOT NULL CHECK (blocked IN (0, 1)),
    owner_kind TEXT NOT NULL CHECK (owner_kind IN ('chat', 'run')),
    workspace_id TEXT NOT NULL,
    project_id TEXT NOT NULL,
    title TEXT NOT NULL,
    path TEXT NOT NULL,
    count INTEGER NOT NULL,
    last_at INTEGER NOT NULL,
    PRIMARY KEY (session_id, folder, program, blocked)
);

CREATE INDEX sandbox_writes_last_at ON sandbox_writes (last_at);
