package store

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"path/filepath"
	"strings"
	"yishan/apps/cli/internal/workspace"

	"github.com/google/uuid"
)

// workspaceColumns are the columns a workspace is read from; the
// organization_id column of older versions is written empty.
const workspaceColumns = `id, project_id, node_id, kind, status, branch,
	source_branch, local_path, name, icon, color, created_at, updated_at`

// Workspaces provides workspace record persistence.
type Workspaces struct {
	database *sql.DB
}

// NewWorkspaces creates a workspace store backed by database.
func NewWorkspaces(database *sql.DB) *Workspaces {
	return &Workspaces{database: database}
}

// Create inserts workspace and assigns an ID when one is not supplied.
func (store *Workspaces) Create(ctx context.Context, record *workspace.Record) error {
	if record.ID == "" {
		record.ID = uuid.NewString()
	}
	_, err := store.database.ExecContext(ctx, `INSERT INTO workspaces (organization_id, `+workspaceColumns+`)
		VALUES ('', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'), datetime('now'))`,
		record.ID, record.ProjectID, record.NodeID,
		defaultWorkspaceKind(record.Kind), defaultWorkspaceStatus(record.Status), record.Branch,
		record.SourceBranch, record.LocalPath, defaultWorkspaceName(record.Name, record.LocalPath),
		record.Icon, record.Color)
	if err != nil {
		return fmt.Errorf("create workspace: %w", err)
	}
	return nil
}

// CreateFolder inserts a local-only folder workspace with NULL project_id. It
// never exists remotely and is keyed purely by its local path and daemon node.
func (store *Workspaces) CreateFolder(ctx context.Context, input FolderInput) (workspace.Record, error) {
	id := input.ID
	if id == "" {
		id = uuid.NewString()
	}
	name := defaultWorkspaceName(input.Name, input.LocalPath)
	_, err := store.database.ExecContext(ctx, `INSERT INTO workspaces
		(id, organization_id, project_id, node_id, kind, status, branch, source_branch, local_path, `+
		`name, created_at, updated_at)
		VALUES (?, '', NULL, ?, 'folder', 'active', NULL, NULL, ?, ?, datetime('now'), datetime('now'))`,
		id, input.NodeID, input.LocalPath, name)
	if err != nil {
		return workspace.Record{}, fmt.Errorf("create folder workspace: %w", err)
	}
	return workspace.Record{
		ID: id, ProjectID: "", NodeID: input.NodeID, Kind: "folder",
		Status: "active", LocalPath: input.LocalPath, Name: name,
	}, nil
}

// ListFolders returns all local-only folder workspaces in creation order.
func (store *Workspaces) ListFolders(ctx context.Context) ([]workspace.Record, error) {
	return store.list(ctx, `SELECT `+workspaceColumns+` FROM workspaces
		WHERE project_id IS NULL AND kind = 'folder' ORDER BY `+sortOrderClause)
}

// List returns all local workspaces in creation order.
func (store *Workspaces) List(ctx context.Context) ([]workspace.Record, error) {
	return store.list(ctx, `SELECT `+workspaceColumns+` FROM workspaces ORDER BY created_at, id`)
}

// sortOrderClause orders rows by their stored position; rows without one
// follow in creation order.
const sortOrderClause = `sort_order IS NULL, sort_order, created_at, id`

// Primary returns the live primary workspace of projectID on nodeID.
func (store *Workspaces) Primary(
	ctx context.Context,
	projectID string,
	nodeID string,
) (workspace.Record, bool, error) {
	record, err := scanWorkspace(store.database.QueryRowContext(ctx, `SELECT `+workspaceColumns+` FROM workspaces
		WHERE project_id = ? AND node_id = ? AND kind = 'primary' AND status IN ('active', 'provisioning')
		ORDER BY created_at, id LIMIT 1`, projectID, nodeID))
	if errors.Is(err, sql.ErrNoRows) {
		return workspace.Record{}, false, nil
	}
	if err != nil {
		return workspace.Record{}, false, fmt.Errorf("get primary workspace: %w", err)
	}
	return record, true, nil
}

// ListLiveByProject returns local workspaces for projectID with live statuses.
func (store *Workspaces) ListLiveByProject(ctx context.Context, projectID string) ([]workspace.Record, error) {
	return store.list(
		ctx,
		`SELECT `+workspaceColumns+` FROM workspaces WHERE project_id = ? AND status IN ('active', 'provisioning') `+
			`ORDER BY `+sortOrderClause,
		projectID,
	)
}

// ListByProject returns local workspaces for projectID.
func (store *Workspaces) ListByProject(ctx context.Context, projectID string) ([]workspace.Record, error) {
	return store.list(
		ctx,
		`SELECT `+workspaceColumns+` FROM workspaces WHERE project_id = ? ORDER BY created_at, id`,
		projectID,
	)
}

// Get returns a workspace by ID.
func (store *Workspaces) Get(ctx context.Context, workspaceID string) (workspace.Record, error) {
	record, err := scanWorkspace(store.database.QueryRowContext(ctx,
		`SELECT `+workspaceColumns+` FROM workspaces WHERE id = ?`, workspaceID))
	return handleWorkspaceGet(workspaceID, record, err)
}

// GetByPath returns a workspace by its local filesystem path.
func (store *Workspaces) GetByPath(ctx context.Context, localPath string) (workspace.Record, error) {
	record, err := scanWorkspace(store.database.QueryRowContext(ctx,
		`SELECT `+workspaceColumns+` FROM workspaces WHERE local_path = ?`, localPath))
	return handleWorkspaceGet(localPath, record, err)
}

// Update applies supplied mutable fields to a workspace.
func (store *Workspaces) Update(ctx context.Context, workspaceID string, update workspace.RecordUpdate) error {
	query, arguments := buildWorkspaceUpdate(update)
	if query == "" {
		return nil
	}
	arguments = append(arguments, workspaceID)
	result, err := store.database.ExecContext(ctx, query, arguments...)
	if err != nil {
		return fmt.Errorf("update workspace %q: %w", workspaceID, err)
	}
	err = requireWorkspaceUpdated(workspaceID, result)
	if errors.Is(err, workspace.ErrNotFound) {
		return workspace.ErrNotFound
	}
	return err
}

// Delete removes a local workspace and its persisted pull requests. A folder's
// scheduled jobs, which carry the folder's id as their project, go with it.
func (store *Workspaces) Delete(ctx context.Context, workspaceID string) error {
	tx, err := store.database.BeginTx(ctx, nil)
	if err != nil {
		return fmt.Errorf("begin workspace delete: %w", err)
	}
	if err := deleteWorkspace(ctx, tx, workspaceID); err != nil {
		_ = tx.Rollback() // preserve the original error
		return err
	}
	if err := tx.Commit(); err != nil {
		return fmt.Errorf("commit workspace delete: %w", err)
	}
	return nil
}

func deleteWorkspace(ctx context.Context, tx *sql.Tx, workspaceID string) error {
	result, err := tx.ExecContext(ctx, `DELETE FROM workspaces WHERE id = ?`, workspaceID)
	if err != nil {
		return fmt.Errorf("delete workspace %q: %w", workspaceID, err)
	}
	if err := requireWorkspaceUpdated(workspaceID, result); err != nil {
		return err
	}
	if _, err := tx.ExecContext(ctx, `DELETE FROM scheduled_jobs WHERE project_id = ?`, workspaceID); err != nil {
		return fmt.Errorf("delete folder scheduled jobs: %w", err)
	}
	return nil
}

func (store *Workspaces) list(ctx context.Context, query string, arguments ...any) ([]workspace.Record, error) {
	rows, err := store.database.QueryContext(ctx, query, arguments...)
	if err != nil {
		return nil, fmt.Errorf("list workspaces: %w", err)
	}
	defer rows.Close()
	return scanWorkspaces(rows)
}

func scanWorkspaces(rows *sql.Rows) ([]workspace.Record, error) {
	workspaces := make([]workspace.Record, 0)
	for rows.Next() {
		record, err := scanWorkspace(rows)
		if err != nil {
			return nil, fmt.Errorf("scan workspace: %w", err)
		}
		workspaces = append(workspaces, record)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate workspaces: %w", err)
	}
	return workspaces, nil
}

func scanWorkspace(scanner interface{ Scan(...any) error }) (workspace.Record, error) {
	var record workspace.Record
	var projectID, name sql.NullString
	err := scanner.Scan(&record.ID, &projectID, &record.NodeID,
		&record.Kind, &record.Status, &record.Branch, &record.SourceBranch, &record.LocalPath,
		&name, &record.Icon, &record.Color, &record.CreatedAt, &record.UpdatedAt)
	if err != nil {
		return workspace.Record{}, err
	}
	record.ProjectID = projectID.String
	record.Name = name.String
	return record, nil
}

func handleWorkspaceGet(identifier string, record workspace.Record, err error) (workspace.Record, error) {
	if errors.Is(err, sql.ErrNoRows) {
		return workspace.Record{}, fmt.Errorf("get workspace %q: %w", identifier, workspace.ErrNotFound)
	}
	if err != nil {
		return workspace.Record{}, fmt.Errorf("get workspace %q: %w", identifier, err)
	}
	return record, nil
}

func buildWorkspaceUpdate(update workspace.RecordUpdate) (string, []any) {
	var status *string
	if update.Status != nil {
		value := string(*update.Status)
		status = &value
	}
	fields := []struct {
		column string
		value  *string
	}{
		{"status", status}, {"local_path", update.LocalPath}, {"branch", update.Branch},
		{"name", update.Name}, {"icon", update.Icon}, {"color", update.Color},
	}
	assignments := make([]string, 0, len(fields))
	arguments := make([]any, 0, len(fields))
	for _, field := range fields {
		if field.value != nil {
			assignments = append(assignments, field.column+" = ?")
			arguments = append(arguments, *field.value)
		}
	}
	if len(assignments) == 0 {
		return "", nil
	}
	return `UPDATE workspaces SET ` + strings.Join(
		assignments,
		", ",
	) + `, updated_at = datetime('now') WHERE id = ?`, arguments
}

func requireWorkspaceUpdated(workspaceID string, result sql.Result) error {
	updated, err := result.RowsAffected()
	if err != nil {
		return fmt.Errorf("read affected workspace rows: %w", err)
	}
	if updated == 0 {
		return fmt.Errorf("workspace %q: %w", workspaceID, workspace.ErrNotFound)
	}
	return nil
}

func defaultWorkspaceKind(kind workspace.Kind) workspace.Kind {
	if kind == "" {
		return "primary"
	}
	return kind
}
func defaultWorkspaceStatus(status workspace.Status) workspace.Status {
	if status == "" {
		return "active"
	}
	return status
}

// FolderInput defines a local-only folder workspace that exists solely
// in the daemon DB (project_id NULL).
type FolderInput struct {
	ID        string
	LocalPath string
	NodeID    string
	Name      string
}

// defaultWorkspaceName names a workspace after its directory when the user did
// not choose a name.
func defaultWorkspaceName(name string, localPath string) string {
	if name == "" && localPath != "" {
		return filepath.Base(localPath)
	}
	return name
}

// stringPointer returns a pointer to value.
func stringPointer(value string) *string {
	return &value
}
