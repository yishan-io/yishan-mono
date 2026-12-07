-- A workspace tracks a set of pull requests, possibly in several GitHub
-- repositories, and records who asked to track each one.
--
-- * name_with_owner ("owner/name") joins the unique key: pull request numbers
--   repeat across repositories. SQLite cannot change a UNIQUE constraint, so
--   the table is rebuilt (the migration runner turns FK checks off around it).
--   Existing rows take it from their URL (https://<host>/<owner>/<name>/pull/<n>).
-- * source: branch (the workspace's current branch), agent or user.
-- * origin_tab_id / origin_session_id: the terminal tab or Yishan agent session
--   that registered the pull request, so feedback can be sent back to it.
-- * untracked_at: the user stopped tracking it; the row stays as history.
-- * organization_id, written empty since 035, is dropped.

CREATE TABLE workspace_pull_requests_new (
    id TEXT PRIMARY KEY,
    workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    name_with_owner TEXT NOT NULL DEFAULT '',
    pr_id TEXT NOT NULL,
    title TEXT,
    url TEXT,
    branch TEXT,
    base_branch TEXT,
    state TEXT NOT NULL,
    metadata TEXT,
    source TEXT NOT NULL DEFAULT 'branch',
    origin_tab_id TEXT,
    origin_session_id TEXT,
    detected_at TEXT NOT NULL,
    resolved_at TEXT,
    untracked_at TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    UNIQUE(workspace_id, name_with_owner, pr_id)
);

INSERT INTO workspace_pull_requests_new (
    id, workspace_id, name_with_owner, pr_id, title, url, branch, base_branch,
    state, metadata, detected_at, resolved_at, created_at, updated_at
)
SELECT
    id, workspace_id,
    CASE
        WHEN instr(path_after_host, '/pull/') > 0
            AND instr(substr(path_after_host, 1, instr(path_after_host, '/pull/') - 1), '/') > 0
        THEN substr(path_after_host, 1, instr(path_after_host, '/pull/') - 1)
        ELSE ''
    END,
    pr_id, title, url, branch, base_branch,
    state, metadata, detected_at, resolved_at, created_at, updated_at
FROM (
    SELECT *,
        CASE
            WHEN url LIKE 'https://%'
            THEN substr(url, 9 + instr(substr(url, 9), '/'))
            ELSE ''
        END AS path_after_host
    FROM workspace_pull_requests
);

DROP TABLE workspace_pull_requests;

ALTER TABLE workspace_pull_requests_new RENAME TO workspace_pull_requests;

CREATE INDEX idx_workspace_prs_workspace ON workspace_pull_requests(workspace_id);
