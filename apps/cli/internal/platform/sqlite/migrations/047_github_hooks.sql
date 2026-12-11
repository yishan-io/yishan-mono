-- The GitHub webhooks this daemon installed with the user's gh, one per ticked
-- repository ("owner/name" in lower case). They are apart from event_hooks, the
-- generic webhooks a user manages by hand. The URL and the secret come from the
-- relay. A repository where gh may not add webhooks (state no_admin) has a row
-- without either.
CREATE TABLE github_hooks (
    hook_id TEXT PRIMARY KEY,
    repo TEXT NOT NULL UNIQUE,
    gh_hook_id INTEGER,
    url TEXT NOT NULL,
    secret TEXT NOT NULL,
    state TEXT NOT NULL CHECK (state IN ('installing', 'active', 'failing', 'no_admin')),
    last_error TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

-- The GitHub users whose events may start automations.
CREATE TABLE github_senders (
    login TEXT PRIMARY KEY COLLATE NOCASE
);
