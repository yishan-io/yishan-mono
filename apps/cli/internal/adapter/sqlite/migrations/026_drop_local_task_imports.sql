-- The legacy file-based task importer (yishan task import-legacy) is removed;
-- its per-project completion markers are no longer read or written.
DROP TABLE IF EXISTS local_task_imports;
