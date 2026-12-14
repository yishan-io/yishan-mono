-- Domains that chats and runs reached or were refused while their network was
-- recorded or limited. A dismissed one no longer shows in its chat.
CREATE TABLE sandbox_domains (
    session_id TEXT NOT NULL,
    domain TEXT NOT NULL,
    blocked INTEGER NOT NULL CHECK (blocked IN (0, 1)),
    dismissed INTEGER NOT NULL DEFAULT 0 CHECK (dismissed IN (0, 1)),
    owner_kind TEXT NOT NULL CHECK (owner_kind IN ('chat', 'run')),
    workspace_id TEXT NOT NULL,
    project_id TEXT NOT NULL,
    title TEXT NOT NULL,
    count INTEGER NOT NULL,
    last_at INTEGER NOT NULL,
    PRIMARY KEY (session_id, domain, blocked)
);

CREATE INDEX sandbox_domains_last_at ON sandbox_domains (last_at);
