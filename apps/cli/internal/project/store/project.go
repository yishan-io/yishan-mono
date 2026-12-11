package store

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"yishan/apps/cli/internal/localtask"
	domain "yishan/apps/cli/internal/project"
)

// projectColumns are the columns a project is read from. The organization_id
// and created_by_user_id columns of older versions are written empty.
const projectColumns = `id, name, source_type, repo_provider, repo_url, repo_key,
	icon, color, setup_script, post_script, commands, context_enabled, task_prefix, hidden,
	created_at, updated_at`

// sortOrderClause orders rows by their stored position; rows without one
// follow in creation order.
const sortOrderClause = `sort_order IS NULL, sort_order, created_at, id`

// Projects persists daemon-owned projects and their host-local primary
// workspace rows.
type Projects struct {
	database *sql.DB
}

// NewProjects creates a project store backed by database.
func NewProjects(database *sql.DB) *Projects {
	return &Projects{database: database}
}

// Create inserts project and, when primary is non-nil, its primary workspace
// row in one transaction. Uniqueness violations return domain.ErrProjectConflict.
func (store *Projects) Create(
	ctx context.Context,
	project domain.Project,
	primary *domain.PrimaryWorkspaceInput,
) error {
	return store.withTx(ctx, func(tx *sql.Tx) error {
		if err := insertProject(ctx, tx, project, false); err != nil {
			return err
		}
		if primary == nil {
			return nil
		}
		return upsertPrimaryWorkspace(ctx, tx, project, *primary)
	})
}

// Get returns a project by ID.
func (store *Projects) Get(ctx context.Context, projectID string) (domain.Project, error) {
	project, err := scanProject(store.database.QueryRowContext(ctx,
		`SELECT `+projectColumns+` FROM projects WHERE id = ?`, projectID))
	if errors.Is(err, sql.ErrNoRows) {
		return domain.Project{}, fmt.Errorf("get project %q: %w", projectID, domain.ErrNotFound)
	}
	if err != nil {
		return domain.Project{}, fmt.Errorf("get project %q: %w", projectID, err)
	}
	return project, nil
}

// List returns the projects in their stored order; projects without a
// position follow in creation order.
func (store *Projects) List(ctx context.Context) ([]domain.Project, error) {
	return store.list(ctx, `SELECT `+projectColumns+` FROM projects ORDER BY `+sortOrderClause)
}

// Reorder stores projectIDs as the project order. Projects that are not
// listed lose their position and sort last.
func (store *Projects) Reorder(ctx context.Context, projectIDs []string) error {
	return store.withTx(ctx, func(tx *sql.Tx) error {
		if _, err := tx.ExecContext(ctx, `UPDATE projects SET sort_order = NULL`); err != nil {
			return fmt.Errorf("clear project order: %w", err)
		}
		for position, projectID := range projectIDs {
			if _, err := tx.ExecContext(ctx, `UPDATE projects SET sort_order = ? WHERE id = ?`,
				position, projectID); err != nil {
				return fmt.Errorf("set project order: %w", err)
			}
		}
		return nil
	})
}

// ReorderWorkspaces stores workspaceIDs, in order, as the position of each
// workspace within its project.
func (store *Projects) ReorderWorkspaces(ctx context.Context, workspaceIDs []string) error {
	return store.withTx(ctx, func(tx *sql.Tx) error {
		for position, workspaceID := range workspaceIDs {
			if _, err := tx.ExecContext(
				ctx,
				`UPDATE workspaces SET sort_order = ? WHERE id = ?`,
				position,
				workspaceID,
			); err != nil {
				return fmt.Errorf("set workspace order: %w", err)
			}
		}
		return nil
	})
}

// Update applies update to a project.
func (store *Projects) Update(
	ctx context.Context,
	projectID string,
	update domain.Update,
) (domain.Project, error) {
	assignments, arguments, err := projectUpdateAssignments(update)
	if err != nil {
		return domain.Project{}, err
	}
	assignments = append(assignments, "updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')")
	arguments = append(arguments, projectID)
	result, err := store.database.ExecContext(ctx, `UPDATE projects SET `+strings.Join(assignments, ", ")+
		` WHERE id = ?`, arguments...)
	if err != nil {
		return domain.Project{}, wrapProjectWriteError("update project", err)
	}
	if err := requireAffected(result, projectID); err != nil {
		return domain.Project{}, err
	}
	return store.Get(ctx, projectID)
}

// Delete removes a project with its primary workspace rows, task-key counter
// and scheduled jobs. Worktree rows are left to their own lifecycle.
func (store *Projects) Delete(ctx context.Context, projectID string) error {
	return store.withTx(ctx, func(tx *sql.Tx) error {
		result, err := tx.ExecContext(ctx, `DELETE FROM projects WHERE id = ?`, projectID)
		if err != nil {
			return fmt.Errorf("delete project: %w", err)
		}
		if err := requireAffected(result, projectID); err != nil {
			return err
		}
		if _, err := tx.ExecContext(
			ctx,
			`DELETE FROM workspaces WHERE project_id = ? AND kind = 'primary'`,
			projectID,
		); err != nil {
			return fmt.Errorf("delete primary workspaces: %w", err)
		}
		if _, err := tx.ExecContext(
			ctx,
			`DELETE FROM task_key_counters WHERE scope = ?`,
			localtask.ProjectKeyScope(projectID),
		); err != nil {
			return fmt.Errorf("delete task key counter: %w", err)
		}
		if _, err := tx.ExecContext(ctx, `DELETE FROM hub_cursors WHERE key IN (
			SELECT id FROM hub_rules WHERE project_id = ?)`, projectID); err != nil {
			return fmt.Errorf("delete project rule cursors: %w", err)
		}
		if _, err := tx.ExecContext(ctx, `DELETE FROM hub_rules WHERE project_id = ?`, projectID); err != nil {
			return fmt.Errorf("delete project rules: %w", err)
		}
		// The rules' runs went with them; drop the events addressed to them.
		if _, err := tx.ExecContext(ctx, `DELETE FROM hub_events WHERE rule_id IS NOT NULL
			AND rule_id NOT IN (SELECT id FROM hub_rules)
			AND NOT EXISTS (SELECT 1 FROM hub_runs WHERE event_id = hub_events.id)`); err != nil {
			return fmt.Errorf("delete project rule events: %w", err)
		}
		return nil
	})
}

// SetPrimaryWorkspace creates or moves the project's primary workspace row.
func (store *Projects) SetPrimaryWorkspace(
	ctx context.Context,
	project domain.Project,
	primary domain.PrimaryWorkspaceInput,
) error {
	return store.withTx(ctx, func(tx *sql.Tx) error {
		return upsertPrimaryWorkspace(ctx, tx, project, primary)
	})
}

func (store *Projects) list(ctx context.Context, query string, arguments ...any) ([]domain.Project, error) {
	rows, err := store.database.QueryContext(ctx, query, arguments...)
	if err != nil {
		return nil, fmt.Errorf("list projects: %w", err)
	}
	defer rows.Close()
	projects := make([]domain.Project, 0)
	for rows.Next() {
		project, err := scanProject(rows)
		if err != nil {
			return nil, fmt.Errorf("scan project: %w", err)
		}
		projects = append(projects, project)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate projects: %w", err)
	}
	return projects, nil
}

func (store *Projects) withTx(ctx context.Context, apply func(tx *sql.Tx) error) error {
	tx, err := store.database.BeginTx(ctx, nil)
	if err != nil {
		return fmt.Errorf("begin project transaction: %w", err)
	}
	if err := apply(tx); err != nil {
		_ = tx.Rollback() // preserve the original error
		return err
	}
	if err := tx.Commit(); err != nil {
		return fmt.Errorf("commit project transaction: %w", err)
	}
	return nil
}

func insertProject(ctx context.Context, tx *sql.Tx, project domain.Project, ignoreExisting bool) error {
	commands, err := encodeProjectCommands(project.Commands)
	if err != nil {
		return err
	}
	verb := "INSERT"
	if ignoreExisting {
		verb = "INSERT OR IGNORE"
	}
	_, err = tx.ExecContext(ctx, verb+` INTO projects (organization_id, `+projectColumns+`)
		VALUES ('', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?,
			COALESCE(NULLIF(?, ''), strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
			COALESCE(NULLIF(?, ''), strftime('%Y-%m-%dT%H:%M:%fZ', 'now')))`,
		project.ID, project.Name, project.SourceType,
		project.RepoProvider, project.RepoURL, project.RepoKey, defaultString(project.Icon, "folder"),
		defaultString(project.Color, "#1E66F5"), project.SetupScript, project.PostScript, commands,
		project.ContextEnabled, project.TaskPrefix, project.Hidden, project.CreatedAt,
		project.UpdatedAt)
	return wrapProjectWriteError("insert project", err)
}

func upsertPrimaryWorkspace(
	ctx context.Context,
	tx *sql.Tx,
	project domain.Project,
	primary domain.PrimaryWorkspaceInput,
) error {
	result, err := tx.ExecContext(ctx, `UPDATE workspaces SET local_path = ?,
		updated_at = datetime('now') WHERE project_id = ? AND node_id = ? AND kind = 'primary'
		AND status IN ('active', 'provisioning')`, primary.LocalPath, project.ID, primary.NodeID)
	if err != nil {
		return fmt.Errorf("move primary workspace: %w", err)
	}
	if affected, err := result.RowsAffected(); err == nil && affected > 0 {
		return nil
	}
	return insertPrimaryWorkspaceIfMissing(ctx, tx, project, primary)
}

func insertPrimaryWorkspaceIfMissing(
	ctx context.Context,
	tx *sql.Tx,
	project domain.Project,
	primary domain.PrimaryWorkspaceInput,
) error {
	_, err := tx.ExecContext(ctx, `INSERT OR IGNORE INTO workspaces
		(id, organization_id, project_id, node_id, kind, status, branch, source_branch, local_path, `+
		`name, created_at, updated_at)
		VALUES (?, '', ?, ?, 'primary', 'active', NULL, NULL, ?, 'main', datetime('now'), `+
		`datetime('now'))`,
		primary.ID, project.ID, primary.NodeID, primary.LocalPath)
	if err != nil {
		return fmt.Errorf("insert primary workspace: %w", err)
	}
	return nil
}

func projectUpdateAssignments(update domain.Update) ([]string, []any, error) {
	assignments := make([]string, 0, 12)
	arguments := make([]any, 0, 12)
	add := func(column string, value any) {
		assignments = append(assignments, column+" = ?")
		arguments = append(arguments, value)
	}
	for _, field := range []struct {
		column string
		value  *string
	}{
		{"name", update.Name}, {"icon", update.Icon}, {"color", update.Color},
		{"setup_script", update.SetupScript}, {"post_script", update.PostScript},
		{"task_prefix", update.TaskPrefix}, {"source_type", update.SourceType},
		{"repo_provider", update.RepoProvider}, {"repo_url", update.RepoURL}, {"repo_key", update.RepoKey},
	} {
		if field.value != nil {
			add(field.column, *field.value)
		}
	}
	if update.ContextEnabled != nil {
		add("context_enabled", *update.ContextEnabled)
	}
	if update.Hidden != nil {
		add("hidden", *update.Hidden)
	}
	if update.Commands != nil {
		commands, err := encodeProjectCommands(*update.Commands)
		if err != nil {
			return nil, nil, err
		}
		add("commands", commands)
	}
	return assignments, arguments, nil
}

func scanProject(scanner interface{ Scan(...any) error }) (domain.Project, error) {
	var project domain.Project
	var commands string
	err := scanner.Scan(&project.ID, &project.Name, &project.SourceType,
		&project.RepoProvider, &project.RepoURL, &project.RepoKey, &project.Icon, &project.Color,
		&project.SetupScript, &project.PostScript, &commands, &project.ContextEnabled, &project.TaskPrefix,
		&project.Hidden, &project.CreatedAt, &project.UpdatedAt)
	if err != nil {
		return domain.Project{}, err
	}
	project.Commands = []domain.Command{}
	if commands != "" {
		if err := json.Unmarshal([]byte(commands), &project.Commands); err != nil {
			return domain.Project{}, fmt.Errorf("decode project commands: %w", err)
		}
	}
	return project, nil
}

func encodeProjectCommands(commands []domain.Command) (string, error) {
	if commands == nil {
		commands = []domain.Command{}
	}
	encoded, err := json.Marshal(commands)
	if err != nil {
		return "", fmt.Errorf("encode project commands: %w", err)
	}
	return string(encoded), nil
}

func wrapProjectWriteError(operation string, err error) error {
	if err == nil {
		return nil
	}
	if strings.Contains(err.Error(), "UNIQUE constraint failed: projects.") {
		return fmt.Errorf("%s: %w", operation, domain.ErrConflict)
	}
	return fmt.Errorf("%s: %w", operation, err)
}

func requireAffected(result sql.Result, projectID string) error {
	affected, err := result.RowsAffected()
	if err != nil {
		return fmt.Errorf("read affected project rows: %w", err)
	}
	if affected == 0 {
		return fmt.Errorf("project %q: %w", projectID, domain.ErrNotFound)
	}
	return nil
}

func defaultString(value string, fallback string) string {
	if value == "" {
		return fallback
	}
	return value
}
