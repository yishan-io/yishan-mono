package store

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"strings"
	"yishan/apps/cli/internal/workspace"

	"github.com/google/uuid"
)

const workspaceColumns = `id, organization_id, project_id, node_id, kind, status, branch,
	source_branch, local_path, state, health, name, created_at, updated_at`

// WorkspaceStore provides workspace record persistence.
type WorkspaceStore struct {
	database *sql.DB
}

// NewWorkspaceStore creates a workspace store backed by database.
func NewWorkspaceStore(database *sql.DB) *WorkspaceStore {
	return &WorkspaceStore{database: database}
}

// Create inserts workspace and assigns an ID when one is not supplied.
func (store *WorkspaceStore) Create(ctx context.Context, record *workspace.Record) error {
	if record.ID == "" {
		record.ID = uuid.NewString()
	}
	_, err := store.database.ExecContext(ctx, `INSERT INTO workspaces (`+workspaceColumns+`)
		VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'), datetime('now'))`,
		record.ID, record.OrganizationID, record.ProjectID, record.NodeID,
		defaultWorkspaceKind(record.Kind), defaultWorkspaceStatus(record.Status), record.Branch,
		record.SourceBranch, record.LocalPath, defaultWorkspaceState(record.State), record.Health,
		record.Name)
	if err != nil {
		return fmt.Errorf("create workspace: %w", err)
	}
	return nil
}

// CreateFolder inserts a local-only folder workspace with NULL project_id. It
// never exists remotely and is keyed purely by its local path and daemon node.
// A non-empty OrganizationID scopes the folder to that organization.
func (store *WorkspaceStore) CreateFolder(ctx context.Context, input FolderWorkspaceInput) (workspace.Record, error) {
	id := input.ID
	if id == "" {
		id = uuid.NewString()
	}
	var name any
	if trimmedName := strings.TrimSpace(input.Name); trimmedName != "" {
		name = trimmedName
	}
	organizationID := strings.TrimSpace(input.OrganizationID)
	var organizationValue any
	if organizationID != "" {
		organizationValue = organizationID
	}
	_, err := store.database.ExecContext(ctx, `INSERT INTO workspaces
		(id, organization_id, project_id, node_id, kind, status, branch, source_branch, local_path, state, health, `+
		`name, created_at, updated_at)
		VALUES (?, ?, NULL, ?, 'folder', 'active', NULL, NULL, ?, 'active', NULL, ?, datetime('now'), datetime('now'))`,
		id, organizationValue, input.NodeID, input.LocalPath, name)
	if err != nil {
		return workspace.Record{}, fmt.Errorf("create folder workspace: %w", err)
	}
	var createdName *string
	if trimmedName := strings.TrimSpace(input.Name); trimmedName != "" {
		createdName = stringPointer(trimmedName)
	}
	return workspace.Record{
		ID: id, OrganizationID: organizationID, ProjectID: "", NodeID: input.NodeID, Kind: "folder",
		Status: "active", LocalPath: input.LocalPath, State: "active", Name: createdName,
	}, nil
}

// ListFolders returns all local-only folder workspaces in creation order.
func (store *WorkspaceStore) ListFolders(ctx context.Context) ([]workspace.Record, error) {
	return store.list(ctx, `SELECT `+workspaceColumns+` FROM workspaces
		WHERE project_id IS NULL AND kind = 'folder' ORDER BY `+sortOrderClause)
}

// ListFoldersByOrganization returns the folder workspaces scoped to
// organizationID in creation order.
func (store *WorkspaceStore) ListFoldersByOrganization(
	ctx context.Context,
	organizationID string,
) ([]workspace.Record, error) {
	return store.list(ctx, `SELECT `+workspaceColumns+` FROM workspaces
		WHERE project_id IS NULL AND kind = 'folder' AND organization_id = ? ORDER BY `+sortOrderClause, organizationID)
}

// List returns all local workspaces in creation order.
func (store *WorkspaceStore) List(ctx context.Context) ([]workspace.Record, error) {
	return store.list(ctx, `SELECT `+workspaceColumns+` FROM workspaces ORDER BY created_at, id`)
}

// sortOrderClause orders rows by their stored position; rows without one
// follow in creation order.
const sortOrderClause = `sort_order IS NULL, sort_order, created_at, id`

// PrimaryWorkspace returns the live primary workspace of projectID on nodeID.
func (store *WorkspaceStore) PrimaryWorkspace(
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
func (store *WorkspaceStore) ListLiveByProject(ctx context.Context, projectID string) ([]workspace.Record, error) {
	return store.list(
		ctx,
		`SELECT `+workspaceColumns+` FROM workspaces WHERE project_id = ? AND status IN ('active', 'provisioning') `+
			`ORDER BY `+sortOrderClause,
		projectID,
	)
}

// ListByProject returns local workspaces for projectID.
func (store *WorkspaceStore) ListByProject(ctx context.Context, projectID string) ([]workspace.Record, error) {
	return store.list(
		ctx,
		`SELECT `+workspaceColumns+` FROM workspaces WHERE project_id = ? ORDER BY created_at, id`,
		projectID,
	)
}

// ListByOrg returns local workspaces for organizationID.
func (store *WorkspaceStore) ListByOrg(ctx context.Context, organizationID string) ([]workspace.Record, error) {
	return store.list(
		ctx,
		`SELECT `+workspaceColumns+` FROM workspaces WHERE organization_id = ? ORDER BY created_at, id`,
		organizationID,
	)
}

// Get returns a workspace by ID.
func (store *WorkspaceStore) Get(ctx context.Context, workspaceID string) (workspace.Record, error) {
	record, err := scanWorkspace(store.database.QueryRowContext(ctx,
		`SELECT `+workspaceColumns+` FROM workspaces WHERE id = ?`, workspaceID))
	return handleWorkspaceGet(workspaceID, record, err)
}

// GetByPath returns a workspace by its local filesystem path.
func (store *WorkspaceStore) GetByPath(ctx context.Context, localPath string) (workspace.Record, error) {
	record, err := scanWorkspace(store.database.QueryRowContext(ctx,
		`SELECT `+workspaceColumns+` FROM workspaces WHERE local_path = ?`, localPath))
	return handleWorkspaceGet(localPath, record, err)
}

// Update applies supplied mutable fields to a workspace.
func (store *WorkspaceStore) Update(ctx context.Context, workspaceID string, update workspace.RecordUpdate) error {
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
	if errors.Is(err, workspace.ErrWorkspaceNotFound) {
		return workspace.ErrWorkspaceNotFound
	}
	return err
}

// Delete removes a local workspace and its persisted pull requests.
func (store *WorkspaceStore) Delete(ctx context.Context, workspaceID string) error {
	result, err := store.database.ExecContext(ctx, `DELETE FROM workspaces WHERE id = ?`, workspaceID)
	if err != nil {
		return fmt.Errorf("delete workspace %q: %w", workspaceID, err)
	}
	return requireWorkspaceUpdated(workspaceID, result)
}

func (store *WorkspaceStore) list(ctx context.Context, query string, arguments ...any) ([]workspace.Record, error) {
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
	var organizationID, projectID, name sql.NullString
	err := scanner.Scan(&record.ID, &organizationID, &projectID, &record.NodeID,
		&record.Kind, &record.Status, &record.Branch, &record.SourceBranch, &record.LocalPath,
		&record.State, &record.Health, &name, &record.CreatedAt, &record.UpdatedAt)
	if err != nil {
		return workspace.Record{}, err
	}
	record.OrganizationID = organizationID.String
	record.ProjectID = projectID.String
	if name.Valid {
		record.Name = stringPointer(name.String)
	}
	return record, nil
}

func handleWorkspaceGet(identifier string, record workspace.Record, err error) (workspace.Record, error) {
	if errors.Is(err, sql.ErrNoRows) {
		return workspace.Record{}, fmt.Errorf("get workspace %q: %w", identifier, workspace.ErrWorkspaceNotFound)
	}
	if err != nil {
		return workspace.Record{}, fmt.Errorf("get workspace %q: %w", identifier, err)
	}
	return record, nil
}

func buildWorkspaceUpdate(update workspace.RecordUpdate) (string, []any) {
	assignments := make([]string, 0, 5)
	arguments := make([]any, 0, 5)
	if update.Status != nil {
		assignments = append(assignments, "status = ?")
		arguments = append(arguments, *update.Status)
	}
	if update.State != nil {
		assignments = append(assignments, "state = ?")
		arguments = append(arguments, *update.State)
	}
	if update.Health != nil {
		assignments = append(assignments, "health = ?")
		arguments = append(arguments, *update.Health)
	}
	if update.LocalPath != nil {
		assignments = append(assignments, "local_path = ?")
		arguments = append(arguments, *update.LocalPath)
	}
	if update.Branch != nil {
		assignments = append(assignments, "branch = ?")
		arguments = append(arguments, *update.Branch)
	}
	if update.Name != nil {
		assignments = append(assignments, "name = ?")
		arguments = append(arguments, *update.Name)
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
		return fmt.Errorf("workspace %q: %w", workspaceID, workspace.ErrWorkspaceNotFound)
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
func defaultWorkspaceState(state workspace.State) workspace.State {
	if state == "" {
		return "active"
	}
	return state
}

// FolderWorkspaceInput defines a local-only folder workspace that exists solely
// in the daemon DB (project_id NULL). OrganizationID scopes the folder to one
// organization; empty stores NULL (legacy callers), which AdoptUnownedFolders
// later assigns.
type FolderWorkspaceInput struct {
	ID             string
	LocalPath      string
	NodeID         string
	Name           string
	OrganizationID string
}

// stringPointer returns a pointer to value.
func stringPointer(value string) *string {
	return &value
}
