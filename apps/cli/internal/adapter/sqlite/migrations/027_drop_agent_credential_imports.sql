-- The agent now imports credentials only while it has none, so it no longer
-- records imports. Databases that ran 026 before that change still have the
-- table.
DROP TABLE IF EXISTS agent_credential_imports;
