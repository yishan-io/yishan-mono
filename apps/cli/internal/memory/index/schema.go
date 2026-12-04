package index

import (
	"database/sql"
	"fmt"
)

// schemaVersion is the layout of the index tables. The index is a cache of
// files on disk, so a new version drops the tables and the next reconcile
// fills them again; nothing here is the only copy of anything.
const schemaVersion = 3

var indexTableDrops = []string{
	`DROP TRIGGER IF EXISTS memory_files_ai`,
	`DROP TRIGGER IF EXISTS memory_files_au`,
	`DROP TRIGGER IF EXISTS memory_files_ad`,
	`DROP TABLE IF EXISTS memory_fts`,
	`DROP TABLE IF EXISTS memory_files`,
}

var indexTableCreates = []string{
	`CREATE TABLE memory_files (
		id INTEGER PRIMARY KEY AUTOINCREMENT,
		path TEXT UNIQUE NOT NULL,
		project_path TEXT NOT NULL DEFAULT '',
		project_id TEXT NOT NULL DEFAULT '',
		org_id TEXT NOT NULL DEFAULT '',
		source TEXT NOT NULL,
		scope TEXT NOT NULL DEFAULT '',
		slug TEXT NOT NULL DEFAULT '',
		title TEXT NOT NULL DEFAULT '',
		status TEXT NOT NULL DEFAULT '',
		type TEXT NOT NULL,
		task_id TEXT NOT NULL DEFAULT '',
		task_title TEXT NOT NULL DEFAULT '',
		document_type TEXT NOT NULL DEFAULT '',
		body TEXT NOT NULL,
		fingerprint TEXT NOT NULL,
		indexed_at INTEGER NOT NULL
	)`,
	`CREATE INDEX idx_memory_files_project_id ON memory_files(project_id)`,
	`CREATE INDEX idx_memory_files_scope ON memory_files(source, scope, org_id)`,
	`CREATE VIRTUAL TABLE memory_fts USING fts5(path, title, body, content='memory_files', content_rowid='id')`,
	// FTS5 content tables do not follow their table on their own.
	`CREATE TRIGGER memory_files_ai AFTER INSERT ON memory_files BEGIN
		INSERT INTO memory_fts(rowid, path, title, body) VALUES (new.id, new.path, new.title, new.body);
	END`,
	`CREATE TRIGGER memory_files_au AFTER UPDATE ON memory_files BEGIN
		INSERT INTO memory_fts(memory_fts, rowid, path, title, body)
		VALUES ('delete', old.id, old.path, old.title, old.body);
		INSERT INTO memory_fts(rowid, path, title, body) VALUES (new.id, new.path, new.title, new.body);
	END`,
	`CREATE TRIGGER memory_files_ad AFTER DELETE ON memory_files BEGIN
		INSERT INTO memory_fts(memory_fts, rowid, path, title, body)
		VALUES ('delete', old.id, old.path, old.title, old.body);
	END`,
}

// migrate brings the index tables to schemaVersion, rebuilding them when
// the stored layout is older. Other tables in the database are left alone.
func migrate(conn *sql.DB) error {
	version, err := readSchemaVersion(conn)
	if err != nil {
		return err
	}
	if version == schemaVersion {
		return nil
	}
	tx, err := conn.Begin()
	if err != nil {
		return fmt.Errorf("begin memory index migration: %w", err)
	}
	defer func() { _ = tx.Rollback() }() // a no-op after Commit
	for _, stmt := range append(append([]string{}, indexTableDrops...), indexTableCreates...) {
		if _, err := tx.Exec(stmt); err != nil {
			return fmt.Errorf("rebuild memory index tables: %w", err)
		}
	}
	if _, err := tx.Exec(fmt.Sprintf(`PRAGMA user_version = %d`, schemaVersion)); err != nil {
		return fmt.Errorf("record memory index schema version: %w", err)
	}
	if err := tx.Commit(); err != nil {
		return fmt.Errorf("commit memory index migration: %w", err)
	}
	return nil
}

func readSchemaVersion(conn *sql.DB) (int, error) {
	var version int
	if err := conn.QueryRow(`PRAGMA user_version`).Scan(&version); err != nil {
		return 0, fmt.Errorf("read memory index schema version: %w", err)
	}
	return version, nil
}
