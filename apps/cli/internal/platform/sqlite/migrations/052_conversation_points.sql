-- The points of an agent chat and where each one stands, kept apart from its
-- transcript. The workspace is not a foreign key: an open workspace may have
-- no row.
CREATE TABLE conversation_points (
    id TEXT PRIMARY KEY,
    session_id TEXT NOT NULL,
    workspace_id TEXT NOT NULL,
    title TEXT NOT NULL,
    state TEXT NOT NULL CHECK (state IN ('waiting', 'open', 'not_discussed', 'parked', 'settled')),
    summary TEXT NOT NULL DEFAULT '',
    ref TEXT NOT NULL DEFAULT '',
    message_id TEXT NOT NULL,
    quote TEXT NOT NULL,
    dismissed_at INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
);

CREATE INDEX idx_conversation_points_session ON conversation_points(session_id, created_at);
CREATE INDEX idx_conversation_points_workspace ON conversation_points(workspace_id);

-- Which chats have points, how to read them, and the last message read.
CREATE TABLE conversation_point_chats (
    session_id TEXT PRIMARY KEY,
    workspace_id TEXT NOT NULL,
    agent TEXT NOT NULL CHECK (agent IN ('ys', 'claude')),
    transcript_path TEXT NOT NULL DEFAULT '',
    mark TEXT NOT NULL DEFAULT '',
    read_at INTEGER NOT NULL DEFAULT 0
);

CREATE INDEX idx_conversation_point_chats_workspace ON conversation_point_chats(workspace_id);
