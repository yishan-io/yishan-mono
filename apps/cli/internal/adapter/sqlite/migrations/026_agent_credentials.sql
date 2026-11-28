-- Provider credentials of the Yishan agent. credential_json is the agent SDK's
-- own encoding of one credential, stored verbatim so fields the SDK keeps
-- private (exact expiry, key order) survive a round trip.
CREATE TABLE agent_credentials (
    provider_id TEXT PRIMARY KEY,
    credential_json TEXT NOT NULL,
    updated_at INTEGER NOT NULL
);

-- One row per completed one-time import, so a credential the user deleted
-- afterwards is not imported again on the next start.
CREATE TABLE agent_credential_imports (
    source TEXT PRIMARY KEY,
    imported_at INTEGER NOT NULL
);
