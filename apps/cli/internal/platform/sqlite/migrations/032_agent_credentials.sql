-- Provider credentials of the Yishan agent. credential_json is the agent SDK's
-- own encoding of one credential, stored verbatim so fields the SDK keeps
-- private (exact expiry, key order) survive a round trip.
-- IF NOT EXISTS: databases that ran the ys branch's earlier migration already
-- have the table, and may still have its credential import table.
CREATE TABLE IF NOT EXISTS agent_credentials (
    provider_id TEXT PRIMARY KEY,
    credential_json TEXT NOT NULL,
    updated_at INTEGER NOT NULL
);
DROP TABLE IF EXISTS agent_credential_imports;
