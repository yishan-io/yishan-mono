package store

import (
	"context"
	"fmt"
	"strings"

	"yishan/apps/cli/internal/localtask"
)

// minIDPrefix is the shortest id prefix a task is found by.
const minIDPrefix = 8

// FindByRef finds the task a conversation names: by its key (any case), its
// id, or a prefix of its id that only one task has. False when none matches.
func (store *Tasks) FindByRef(ctx context.Context, ref string) (localtask.Task, bool, error) {
	ref = strings.TrimSpace(ref)
	if ref == "" || strings.ContainsAny(ref, "%_") {
		return localtask.Task{}, false, nil
	}
	query := `SELECT ` + taskSelectColumns("local_tasks") + ` FROM local_tasks
		WHERE task_key = ? COLLATE NOCASE OR id = ?`
	args := []any{ref, ref}
	if len(ref) >= minIDPrefix {
		query += ` OR id LIKE ?`
		args = append(args, strings.ToLower(ref)+"%")
	}
	rows, err := store.database.QueryContext(ctx, query+` LIMIT 2`, args...)
	if err != nil {
		return localtask.Task{}, false, fmt.Errorf("find task by ref: %w", err)
	}
	defer rows.Close()
	tasks, err := scanTasks(rows)
	if err != nil || len(tasks) != 1 {
		return localtask.Task{}, false, err
	}
	return tasks[0], true, nil
}
