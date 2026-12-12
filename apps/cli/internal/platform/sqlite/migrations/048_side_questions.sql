-- Side questions about an agent chat, kept apart from its transcript. The
-- workspace is not a foreign key: an open workspace may have no row.
CREATE TABLE side_questions (
    id TEXT PRIMARY KEY,
    session_id TEXT NOT NULL,
    workspace_id TEXT NOT NULL,
    quote_text TEXT,
    quote_message_id TEXT,
    created_at INTEGER NOT NULL
);

CREATE INDEX idx_side_questions_session ON side_questions(session_id, created_at);
CREATE INDEX idx_side_questions_workspace ON side_questions(workspace_id);

-- The question and each follow-up, in the order they were asked.
CREATE TABLE side_question_exchanges (
    id TEXT PRIMARY KEY,
    side_question_id TEXT NOT NULL REFERENCES side_questions(id) ON DELETE CASCADE,
    question TEXT NOT NULL,
    answer TEXT NOT NULL DEFAULT '',
    state TEXT NOT NULL CHECK (state IN ('running', 'done', 'failed', 'cancelled')),
    failure TEXT NOT NULL DEFAULT '',
    error_message TEXT NOT NULL DEFAULT '',
    asked_at INTEGER NOT NULL,
    finished_at INTEGER NOT NULL DEFAULT 0
);

CREATE INDEX idx_side_question_exchanges_item ON side_question_exchanges(side_question_id);
