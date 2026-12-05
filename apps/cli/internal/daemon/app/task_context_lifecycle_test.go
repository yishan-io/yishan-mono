package app

import (
	"context"
	"database/sql"
	"os"
	"path/filepath"
	"testing"
	"time"

	"yishan/apps/cli/internal/localtask"
	localtaskstore "yishan/apps/cli/internal/localtask/store"
	"yishan/apps/cli/internal/memory"
	"yishan/apps/cli/internal/memory/index"
	"yishan/apps/cli/internal/workspace"
	workspacestore "yishan/apps/cli/internal/workspace/store"
)

func TestBootstrap_RegistersPersistedProjectTaskContextWithoutAWorkspace(t *testing.T) {
	database := openTestDB(t)
	task := seedProjectTask(t, database, "startup-task")
	dataDir := t.TempDir()
	planPath := writeTaskPlan(t, taskContextPath(t, dataDir, task))
	app := bootstrapTaskContextApp(t, database, dataDir)

	assertIncrementalTaskContextAttribution(t, app.svc.Memory, planPath, "startup-task")
}

func TestLocalTaskCreate_RegistersNewTaskContext(t *testing.T) {
	database := openTestDB(t)
	dataDir := t.TempDir()
	app := bootstrapTaskContextApp(t, database, dataDir)

	created, err := app.svc.LocalTasks.Create(context.Background(), localtask.CreateParams{
		Title: "Created task",
	})
	if err != nil {
		t.Fatalf("create Local Task: %v", err)
	}
	planPath := writeTaskPlan(t, taskContextPath(t, dataDir, created))
	assertIncrementalTaskContextAttribution(t, app.svc.Memory, planPath, created.ID)
}

func TestLocalTaskWriteDocument_IndexesTheDocument(t *testing.T) {
	database := openTestDB(t)
	app := bootstrapTaskContextApp(t, database, t.TempDir())
	created, err := app.svc.LocalTasks.Create(context.Background(), localtask.CreateParams{Title: "Written task"})
	if err != nil {
		t.Fatalf("create Local Task: %v", err)
	}

	if _, err := app.svc.LocalTasks.WriteDocument(context.Background(), localtask.WriteDocumentParams{
		ID: created.ID, Document: "plan", Content: "lifecycle registration phrase",
	}); err != nil {
		t.Fatalf("write document: %v", err)
	}
	assertTaskContextResultCount(t, app.svc.Memory, 1)
}

func TestLocalTaskUpdate_RefreshesIndexedAndIncrementalTaskTitles(t *testing.T) {
	database := openTestDB(t)
	dataDir := t.TempDir()
	app := bootstrapTaskContextApp(t, database, dataDir)

	created, err := app.svc.LocalTasks.Create(context.Background(), localtask.CreateParams{Title: "Old title"})
	if err != nil {
		t.Fatalf("create Local Task: %v", err)
	}
	planPath := writeTaskPlan(t, taskContextPath(t, dataDir, created))
	if err := app.svc.Memory.OnFileChanged(planPath, "", ""); err != nil {
		t.Fatalf("index existing Task Context: %v", err)
	}

	newTitle := "New title"
	if _, err := app.svc.LocalTasks.Update(
		context.Background(),
		localtask.UpdateParams{ID: created.ID, Title: &newTitle},
	); err != nil {
		t.Fatalf("update Local Task: %v", err)
	}
	assertTaskContextSearchTitle(t, app.svc.Memory, "lifecycle registration phrase", newTitle)

	if err := os.WriteFile(planPath, []byte("incremental renamed title phrase"), 0o644); err != nil {
		t.Fatal(err)
	}
	if err := app.svc.Memory.OnFileChanged(planPath, "", ""); err != nil {
		t.Fatalf("incremental Task Context update: %v", err)
	}
	assertTaskContextSearchTitle(t, app.svc.Memory, "incremental renamed", newTitle)
}

func assertTaskContextResultCount(t *testing.T, service *memory.Service, expected int) {
	t.Helper()
	results, err := service.Search(context.Background(), lifecycleSearch)
	if err != nil || len(results) != expected {
		t.Fatalf("Task Context search results = %#v, %v, want %d", results, err, expected)
	}
}

func assertTaskContextSearchTitle(t *testing.T, service *memory.Service, query string, wantTitle string) {
	t.Helper()
	results, err := service.Search(context.Background(), memory.SearchRequest{Query: query, Limit: 10})
	if err != nil {
		t.Fatalf("search: %v", err)
	}
	if len(results) != 1 || results[0].TaskTitle != wantTitle {
		t.Fatalf("search results = %#v, want Task title %q", results, wantTitle)
	}
}

func bootstrapTaskContextApp(t *testing.T, database *sql.DB, dataDir string) *App {
	t.Helper()
	app, err := Bootstrap(Config{
		NodeID: "node-1", Database: database, CacheDir: t.TempDir(), DataDir: dataDir,
		TokenUsage: newRecordingTokenUsage(database),
	})
	if err != nil {
		t.Fatalf("Bootstrap: %v", err)
	}
	t.Cleanup(func() { _ = app.Close() })
	return app
}

func taskContextPath(t *testing.T, dataDir string, task localtask.Task) string {
	t.Helper()
	path, err := localtask.ContextPath(dataDir, task)
	if err != nil {
		t.Fatal(err)
	}
	return path
}

func writeTaskPlan(t *testing.T, taskRoot string) string {
	t.Helper()
	if err := os.MkdirAll(taskRoot, 0o755); err != nil {
		t.Fatal(err)
	}
	planPath := filepath.Join(taskRoot, "plan.md")
	if err := os.WriteFile(planPath, []byte("lifecycle registration phrase"), 0o644); err != nil {
		t.Fatal(err)
	}
	return planPath
}

func seedProjectTask(t *testing.T, database *sql.DB, taskID string) localtask.Task {
	t.Helper()
	projectID := "project-1"
	task, err := localtaskstore.NewTasks(database).Create(context.Background(), localtask.Task{
		ID:        taskID,
		ProjectID: &projectID,
		Title:     "Project task",
		Status:    localtask.StatusNew,
		Priority:  localtask.PriorityMedium,
	})
	if err != nil {
		t.Fatalf("seed Local Task: %v", err)
	}
	return task
}

func assertIncrementalTaskContextAttribution(
	t *testing.T,
	service *memory.Service,
	planPath string,
	taskID string,
) {
	t.Helper()
	if err := service.OnFileChanged(planPath, "", ""); err != nil {
		t.Fatalf("incremental index: %v", err)
	}
	results, err := service.Search(context.Background(), lifecycleSearch)
	if err != nil {
		t.Fatalf("search: %v", err)
	}
	if len(results) != 1 || results[0].Source != index.SourceTaskContext || results[0].TaskID != taskID {
		t.Fatalf("incremental result = %#v, want attributed task %q", results, taskID)
	}
}

// lifecycleSearch finds the phrase the lifecycle tests write.
var lifecycleSearch = memory.SearchRequest{Query: "lifecycle registration phrase", Limit: 10}

// closeWorkspaceAndWait closes a workspace and waits for its background cleanup.
func closeWorkspaceAndWait(t *testing.T, app *App, database *sql.DB, workspaceID string) {
	t.Helper()
	if _, err := app.svc.Workspaces.Close(
		context.Background(),
		workspace.CloseCommand{WorkspaceID: workspaceID},
	); err != nil {
		t.Fatalf("close workspace %q: %v", workspaceID, err)
	}
	deadline := time.Now().Add(10 * time.Second)
	for {
		items, err := workspacestore.NewCleanups(database).List()
		if err != nil {
			t.Fatalf("list pending cleanups: %v", err)
		}
		if len(items) == 0 {
			return
		}
		if time.Now().After(deadline) {
			t.Fatalf("workspace cleanup did not finish: %+v", items)
		}
		time.Sleep(10 * time.Millisecond)
	}
}
