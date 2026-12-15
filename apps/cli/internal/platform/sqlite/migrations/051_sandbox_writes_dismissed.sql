-- A blocked folder the user answered in its chat no longer shows there.
ALTER TABLE sandbox_writes ADD COLUMN dismissed INTEGER NOT NULL DEFAULT 0 CHECK (dismissed IN (0, 1));
