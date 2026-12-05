package store

import (
	"context"
	"database/sql"
	"errors"
	"fmt"

	"github.com/google/uuid"
	modernsqlite "modernc.org/sqlite"
	sqlite3 "modernc.org/sqlite/lib"

	"yishan/apps/cli/internal/localtask"
)

// taskColumns are the columns a task is read from; the organization_id column
// of older versions stays NULL.
const taskColumns = `id, task_key, project_id, project_kind, project_name, title, description, ` +
	`status, priority, created_at, updated_at, completed_at`

func taskSelectColumns(table string) string {
	return table + `.id, ` + table + `.task_key, ` + table + `.project_id, ` + table + `.project_kind, ` +
		table + `.project_name, ` + table + `.title, ` + table +
		`.description, ` + table + `.status, ` + table + `.priority, ` + table + `.created_at, ` +
		table + `.updated_at, ` +
		table + `.completed_at, EXISTS (SELECT 1 FROM local_task_workspace_links WHERE local_task_id = ` + table +
		`.id AND unlinked_at IS NULL)`
}

const linkColumns = `id, local_task_id, workspace_id, status, linked_at, unlinked_at`

// Tasks persists Local Task metadata and local workspace links.
type Tasks struct {
	database *sql.DB
}

// NewTasks creates a Local Task store backed by database.
func NewTasks(database *sql.DB) *Tasks {
	return &Tasks{database: database}
}

// Create persists a Local Task and assigns an ID when omitted.
func (store *Tasks) Create(ctx context.Context, task localtask.Task) (localtask.Task, error) {
	if task.ID == "" {
		task.ID = uuid.NewString()
	}
	if task.Status == "" {
		task.Status = localtask.StatusNew
	}
	if err := localtask.ValidateTask(task); err != nil {
		return localtask.Task{}, err
	}
	return store.insertTask(ctx, task)
}

func (store *Tasks) insertTask(ctx context.Context, task localtask.Task) (localtask.Task, error) {
	if task.Tags != nil {
		normalizedTags, err := localtask.NormalizeTags(task.Tags)
		if err != nil {
			return localtask.Task{}, err
		}
		task.Tags = normalizedTags
	}
	transaction, err := store.database.BeginTx(ctx, nil)
	if err != nil {
		return localtask.Task{}, fmt.Errorf("begin create local task: %w", err)
	}
	if _, err := transaction.ExecContext(
		ctx,
		`INSERT INTO local_tasks (`+taskColumns+`)
		VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, COALESCE(NULLIF(?, ''), datetime('now')), datetime('now'),
		CASE WHEN ? = 'done' THEN COALESCE(NULLIF(?, ''), datetime('now')) ELSE NULL END)`,
		task.ID,
		task.TaskKey,
		task.ProjectID,
		task.ProjectKind,
		task.ProjectName,
		task.Title,
		task.Description,
		task.Status,
		task.Priority,
		task.CreatedAt,
		task.Status,
		task.CompletedAt,
	); err != nil {
		_ = transaction.Rollback() // best-effort cleanup; the operation error is authoritative
		if isIDConflict(err) {
			return localtask.Task{}, localtask.ErrTaskAlreadyExists
		}
		return localtask.Task{}, fmt.Errorf("create local task: %w", err)
	}
	if task.TagRefs != nil {
		if err := insertTaskTagRefs(ctx, transaction, task.ID, task.TagRefs); err != nil {
			_ = transaction.Rollback() // best-effort cleanup; the operation error is authoritative
			return localtask.Task{}, err
		}
	} else if err := insertTaskTags(ctx, transaction, task.ID, task.Tags); err != nil {
		_ = transaction.Rollback() // best-effort cleanup; the operation error is authoritative
		return localtask.Task{}, err
	}
	created, err := getTask(ctx, transaction, task.ID)
	if err != nil {
		_ = transaction.Rollback() // best-effort cleanup; the operation error is authoritative
		return localtask.Task{}, err
	}
	if err := transaction.Commit(); err != nil {
		return localtask.Task{}, fmt.Errorf("commit create local task: %w", err)
	}
	return created, nil
}

// Get loads one Local Task by ID.
func (store *Tasks) Get(ctx context.Context, taskID string) (localtask.Task, error) {
	return getTask(ctx, store.database, taskID)
}

// List loads Local Tasks matching filter in most-recently-updated order.
func (store *Tasks) List(ctx context.Context, filter localtask.TaskFilter) ([]localtask.Task, error) {
	query, arguments := buildListQuery(filter)
	rows, err := store.database.QueryContext(ctx, query, arguments...)
	if err != nil {
		return nil, fmt.Errorf("list local tasks: %w", err)
	}
	tasks, err := scanTasks(rows)
	if err != nil {
		_ = rows.Close() // best-effort cleanup; the scan error is authoritative
		return nil, err
	}
	if err := rows.Close(); err != nil {
		return nil, fmt.Errorf("close local task rows: %w", err)
	}
	return store.hydrateTasks(ctx, tasks)
}

// Update applies supplied Local Task metadata and lifecycle updates.
func (store *Tasks) Update(
	ctx context.Context,
	taskID string,
	update localtask.TaskUpdate,
) (localtask.Task, error) {
	if err := localtask.ValidateTaskUpdate(update); err != nil {
		return localtask.Task{}, err
	}
	query, arguments := buildUpdate(update)
	if query == "" && update.Tags == nil && update.TagRefs == nil {
		return store.Get(ctx, taskID)
	}
	transaction, err := store.database.BeginTx(ctx, nil)
	if err != nil {
		return localtask.Task{}, fmt.Errorf("begin update local task: %w", err)
	}
	if query != "" {
		arguments = append(arguments, taskID)
		if err := updateTask(ctx, transaction, query, arguments...); err != nil {
			_ = transaction.Rollback() // best-effort cleanup; the operation error is authoritative
			return localtask.Task{}, err
		}
	} else if err := updateTask(ctx, transaction, `UPDATE local_tasks SET updated_at = datetime('now') WHERE id `+
		`= ?`, taskID); err != nil {
		_ = transaction.Rollback() // best-effort cleanup; the operation error is authoritative
		return localtask.Task{}, err
	}
	if update.TagRefs != nil {
		if err := replaceTaskTagRefs(ctx, transaction, taskID, *update.TagRefs); err != nil {
			_ = transaction.Rollback() // best-effort cleanup; the operation error is authoritative
			return localtask.Task{}, err
		}
	} else if update.Tags != nil {
		tags, err := localtask.NormalizeTags(*update.Tags)
		if err != nil {
			_ = transaction.Rollback() // best-effort cleanup; the operation error is authoritative
			return localtask.Task{}, err
		}
		if err := replaceTaskTags(ctx, transaction, taskID, tags); err != nil {
			_ = transaction.Rollback() // best-effort cleanup; the operation error is authoritative
			return localtask.Task{}, err
		}
	}
	updated, err := getTask(ctx, transaction, taskID)
	if err != nil {
		_ = transaction.Rollback() // best-effort cleanup; the operation error is authoritative
		return localtask.Task{}, err
	}
	if err := transaction.Commit(); err != nil {
		return localtask.Task{}, fmt.Errorf("commit update local task: %w", err)
	}
	return updated, nil
}

func updateTask(ctx context.Context, queryer queryer, query string, arguments ...any) error {
	result, err := queryer.ExecContext(ctx, query, arguments...)
	if err != nil {
		return fmt.Errorf("update local task: %w", err)
	}
	return requireTaskUpdated(result)
}

// Search searches Local Task titles and descriptions with SQLite FTS5.
func (store *Tasks) Search(
	ctx context.Context,
	query string,
	filter localtask.TaskFilter,
) ([]localtask.SearchResult, error) {
	if query == "" {
		return nil, nil
	}
	searchQuery, arguments := buildSearchQuery(query, filter)
	rows, err := store.database.QueryContext(ctx, searchQuery, arguments...)
	if err != nil {
		return nil, fmt.Errorf("search local tasks: %w", err)
	}
	results, err := scanSearchResults(rows)
	if err != nil {
		_ = rows.Close() // best-effort cleanup; the scan error is authoritative
		return nil, err
	}
	if err := rows.Close(); err != nil {
		return nil, fmt.Errorf("close local task search rows: %w", err)
	}
	if err := hydrateSearchTags(ctx, store.database, results); err != nil {
		return nil, err
	}
	return results, nil
}

func (store *Tasks) hydrateTasks(ctx context.Context, tasks []localtask.Task) ([]localtask.Task, error) {
	taskPointers := make([]*localtask.Task, len(tasks))
	for index := range tasks {
		taskPointers[index] = &tasks[index]
	}
	if err := hydrateTaskTags(ctx, store.database, taskPointers); err != nil {
		return nil, err
	}
	return tasks, nil
}

func hydrateSearchTags(
	ctx context.Context,
	queryer queryer,
	results []localtask.SearchResult,
) error {
	taskPointers := make([]*localtask.Task, len(results))
	for index := range results {
		taskPointers[index] = &results[index].Task
	}
	return hydrateTaskTags(ctx, queryer, taskPointers)
}

func isIDConflict(err error) bool {
	var sqliteErr *modernsqlite.Error
	return errors.As(err, &sqliteErr) && sqliteErr.Code() == sqlite3.SQLITE_CONSTRAINT_PRIMARYKEY
}
