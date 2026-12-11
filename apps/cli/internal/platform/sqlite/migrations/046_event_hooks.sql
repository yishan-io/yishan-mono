-- The webhooks of this daemon. The relay keeps no hooks: it derives a hook's
-- secret from the user, the node and the hook id, and the daemon keeps its own
-- copy to verify each forwarded request. Deleting the row revokes the webhook.
CREATE TABLE event_hooks (
    hook_id TEXT PRIMARY KEY,
    label TEXT NOT NULL,
    url TEXT NOT NULL,
    secret TEXT NOT NULL,
    created_at TEXT NOT NULL
);
