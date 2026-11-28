-- Provider credentials of the Yishan agent. credential_json is the agent SDK's
-- own encoding of one credential, stored verbatim so fields the SDK keeps
-- private (exact expiry, key order) survive a round trip.
CREATE TABLE agent_credentials (
    provider_id TEXT PRIMARY KEY,
    credential_json TEXT NOT NULL,
    updated_at INTEGER NOT NULL
);
