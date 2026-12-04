package index

import (
	"database/sql"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"sync"

	_ "modernc.org/sqlite"
)

// ErrSchemaMigrationRequired indicates that a writable open must upgrade the memory index.
var ErrSchemaMigrationRequired = errors.New(
	"memory index schema is outdated; run 'yishan memory reconcile' to upgrade it",
)

// fileType classifies an indexed file: a document by its location inside the
// context dir, an entry by its entry type, a task document as task_context.
type fileType string

const (
	FileTypeDoc          fileType = "doc"
	FileTypeArchitecture fileType = "architecture"
	FileTypeArchive      fileType = "archive"
	FileTypeTask         fileType = "task"
	FileTypeTaskContext  fileType = "task_context"
	FileTypeFuture       fileType = "future"
)

// memoryFile is one indexed file row in the memory database.
type memoryFile struct {
	ID   int64
	Path string
	// ProjectPath is the directory the file was found under: the canonical
	// context directory, a task context directory or a memory directory.
	ProjectPath string
	ProjectID   string
	OrgID       string
	Source      string
	// Scope, Slug, Title and Status describe memory entries only.
	Scope        string
	Slug         string
	Title        string
	Status       string
	Type         fileType
	TaskID       string
	TaskTitle    string
	DocumentType string
	Body         string
	Fingerprint  string
	IndexedAt    int64
}

const memoryFileColumns = `path, project_path, project_id, org_id, source, scope, slug, title, status, type, ` +
	`task_id, task_title, document_type, body, fingerprint, indexed_at`

type DB struct {
	mu   sync.RWMutex
	conn *sql.DB
	path string
}

func Open(dbPath string) (*DB, error) {
	if err := os.MkdirAll(filepath.Dir(dbPath), 0o755); err != nil {
		return nil, fmt.Errorf("create memory db directory: %w", err)
	}
	conn, err := sql.Open("sqlite", dbPath)
	if err != nil {
		return nil, fmt.Errorf("open memory database: %w", err)
	}
	conn.SetMaxOpenConns(1)
	if err := migrate(conn); err != nil {
		_ = conn.Close() // the migration error is the one to report
		return nil, fmt.Errorf("migrate memory database: %w", err)
	}
	return &DB{conn: conn, path: dbPath}, nil
}

func OpenReadOnly(dbPath string) (*DB, error) {
	conn, err := sql.Open("sqlite", "file:"+dbPath+"?mode=ro")
	if err != nil {
		return nil, fmt.Errorf("open read-only memory database: %w", err)
	}
	conn.SetMaxOpenConns(1)
	version, err := readSchemaVersion(conn)
	if err == nil && version != schemaVersion {
		err = ErrSchemaMigrationRequired
	}
	if err != nil {
		_ = conn.Close() // the schema error is the one to report
		return nil, err
	}
	return &DB{conn: conn, path: dbPath}, nil
}

func (db *DB) Close() error {
	db.mu.Lock()
	defer db.mu.Unlock()
	return db.conn.Close()
}

func (db *DB) Path() string {
	return db.path
}

// Conn returns the database connection, so other memory tables can share
// the file. Callers must not touch the index tables.
func (db *DB) Conn() *sql.DB {
	return db.conn
}

func (db *DB) UpsertFile(file memoryFile) error {
	if file.Source == "" {
		file.Source = SourceDoc
	}
	db.mu.Lock()
	defer db.mu.Unlock()
	_, err := db.conn.Exec(
		`INSERT OR REPLACE INTO memory_files (`+memoryFileColumns+`)
		 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
		file.Path, file.ProjectPath, file.ProjectID, file.OrgID, file.Source, file.Scope, file.Slug,
		file.Title, file.Status, string(file.Type), file.TaskID, file.TaskTitle, file.DocumentType,
		file.Body, file.Fingerprint, file.IndexedAt,
	)
	return err
}

// UpdateTaskContextTitle updates metadata only for indexed rows owned by one Local Task.
func (db *DB) UpdateTaskContextTitle(taskID string, taskTitle string) error {
	db.mu.Lock()
	defer db.mu.Unlock()
	_, err := db.conn.Exec(
		`UPDATE memory_files SET task_title = ? WHERE source = ? AND task_id = ?`,
		taskTitle, SourceTaskContext, taskID,
	)
	return err
}

// DeleteTaskContextsNotIn removes indexed Local Task documents outside authoritative registrations.
func (db *DB) DeleteTaskContextsNotIn(paths []string) error {
	db.mu.Lock()
	defer db.mu.Unlock()
	if len(paths) == 0 {
		_, err := db.conn.Exec(`DELETE FROM memory_files WHERE source = ?`, SourceTaskContext)
		return err
	}
	placeholders := strings.TrimSuffix(strings.Repeat("?,", len(paths)), ",")
	arguments := make([]any, 0, len(paths)+1)
	arguments = append(arguments, SourceTaskContext)
	for _, path := range paths {
		arguments = append(arguments, path)
	}
	_, err := db.conn.Exec(`DELETE FROM memory_files WHERE source = ? AND path NOT IN (`+placeholders+`)`, arguments...)
	return err
}

func (db *DB) DeleteByPath(path string) error {
	db.mu.Lock()
	defer db.mu.Unlock()
	_, err := db.conn.Exec(`DELETE FROM memory_files WHERE path = ?`, path)
	return err
}

func (db *DB) GetByPath(path string) (memoryFile, bool, error) {
	db.mu.RLock()
	defer db.mu.RUnlock()
	var file memoryFile
	var typeStr string
	err := db.conn.QueryRow(`SELECT id, `+memoryFileColumns+` FROM memory_files WHERE path = ?`, path).Scan(
		&file.ID, &file.Path, &file.ProjectPath, &file.ProjectID, &file.OrgID, &file.Source, &file.Scope,
		&file.Slug, &file.Title, &file.Status, &typeStr, &file.TaskID, &file.TaskTitle, &file.DocumentType,
		&file.Body, &file.Fingerprint, &file.IndexedAt,
	)
	if errors.Is(err, sql.ErrNoRows) {
		return memoryFile{}, false, nil
	}
	if err != nil {
		return memoryFile{}, false, err
	}
	file.Type = fileType(typeStr)
	return file, true, nil
}

func (db *DB) AllPaths() ([]string, error) {
	db.mu.RLock()
	defer db.mu.RUnlock()
	rows, err := db.conn.Query(`SELECT path FROM memory_files`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var paths []string
	for rows.Next() {
		var p string
		if err := rows.Scan(&p); err != nil {
			return nil, err
		}
		paths = append(paths, p)
	}
	return paths, rows.Err()
}
