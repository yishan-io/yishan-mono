package store

import (
	"context"
	"testing"
)

func TestTasks_FindByRefMatchesKeyIDOrUniquePrefix(t *testing.T) {
	ctx := context.Background()
	store, _ := openTestTasks(t)
	task := createTestLocalTask(t, store, "one")
	key := "YISHA-7"
	if _, err := store.database.ExecContext(ctx, `UPDATE local_tasks SET task_key = ? WHERE id = ?`,
		key, task.ID); err != nil {
		t.Fatal(err)
	}
	for _, ref := range []string{"yisha-7", task.ID, task.ID[:8]} {
		found, ok, err := store.FindByRef(ctx, ref)
		if err != nil || !ok || found.ID != task.ID {
			t.Errorf("FindByRef(%q) = %v, %v, %v", ref, found.ID, ok, err)
		}
	}
	for _, ref := range []string{"YISHA-8", task.ID[:7], "%"} {
		if _, ok, err := store.FindByRef(ctx, ref); ok || err != nil {
			t.Errorf("FindByRef(%q) found a task (err %v)", ref, err)
		}
	}
}
