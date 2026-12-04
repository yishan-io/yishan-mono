package localtask_test

import (
	"context"
	"errors"
	"os"
	"path/filepath"
	"testing"

	domain "yishan/apps/cli/internal/localtask"
	"yishan/apps/cli/internal/workspace"
)

func TestService_DocumentsUseResolvedProjectContext(t *testing.T) {
	deps, _, repository := testServiceDeps(t)
	projectID := "project-1"
	task := createProjectServiceTask(t, repository, projectID)
	directory := attachProjectContext(t, &deps, projectID, task.ID)

	service := domain.NewService(deps)
	if _, err := service.WriteDocument(context.Background(), domain.WriteDocumentParams{
		ID: task.ID, Document: "plan", Content: "# Plan\n",
	}); err != nil {
		t.Fatalf("WriteDocument: %v", err)
	}
	if _, err := service.AppendNote(context.Background(), domain.AppendNoteParams{
		ID: task.ID, Content: "first note\n",
	}); err != nil {
		t.Fatalf("AppendNote: %v", err)
	}
	if _, err := service.AppendNote(context.Background(), domain.AppendNoteParams{
		ID: task.ID, Content: "second note\n",
	}); err != nil {
		t.Fatalf("AppendNote second: %v", err)
	}

	assertDocumentContent(t, directory, "plan.md", "# Plan\n")
	assertDocumentContent(t, directory, "notes.md", "first note\nsecond note\n")
	readValue, err := service.ReadDocument(context.Background(), domain.ReadDocumentParams{
		ID: task.ID, Document: "notes",
	})
	if err != nil {
		t.Fatalf("ReadDocument: %v", err)
	}
	result := readValue
	if result.Content != "first note\nsecond note\n" || result.Document != "notes" || result.ID != task.ID {
		t.Fatalf("ReadDocument result = %#v", result)
	}
}

func TestService_ReadDocumentReportsMissingDocumentAndUnknownName(t *testing.T) {
	deps, _, repository := testServiceDeps(t)
	task := createServiceTask(t, repository, "Global documents")
	isolateDocumentTestHome(t)
	service := domain.NewService(deps)
	_, err := service.ReadDocument(context.Background(), domain.ReadDocumentParams{
		ID: task.ID, Document: "plan",
	})
	if !errors.Is(err, domain.ErrDocumentNotFound) {
		t.Fatalf("ReadDocument missing error = %v", err)
	}
	_, err = service.ReadDocument(context.Background(), domain.ReadDocumentParams{
		ID: task.ID, Document: "brief",
	})
	if !errors.Is(err, domain.ErrInvalidDocument) {
		t.Fatalf("ReadDocument unknown document error = %v", err)
	}
}

func TestService_WriteDocumentRejectsBlankContentAndUnknownTask(t *testing.T) {
	deps, _, repository := testServiceDeps(t)
	task := createServiceTask(t, repository, "Documents")
	isolateDocumentTestHome(t)
	service := domain.NewService(deps)
	_, err := service.WriteDocument(context.Background(), domain.WriteDocumentParams{
		ID: task.ID, Document: "notes", Content: "  ",
	})
	if !errors.Is(err, domain.ErrInvalidTask) {
		t.Fatalf("WriteDocument blank content error = %v", err)
	}
	_, err = service.ReadDocument(
		context.Background(),
		domain.ReadDocumentParams{ID: "missing", Document: "notes"},
	)
	if !errors.Is(err, domain.ErrTaskNotFound) {
		t.Fatalf("ReadDocument missing task error = %v", err)
	}
}

func TestService_FinishWritesOutcomeThenMarksDone(t *testing.T) {
	deps, _, repository := testServiceDeps(t)
	task := createServiceTask(t, repository, "Finish task")
	home := t.TempDir()
	t.Setenv("HOME", home)
	t.Setenv("YISHAN_HOME", "")
	var finished []string
	deps.TaskFinished = func(_ context.Context, finishedTask domain.Task, outcome string) {
		finished = append(finished, finishedTask.ID+": "+outcome)
	}
	service := domain.NewService(deps)
	finishValue, err := service.Finish(
		context.Background(),
		domain.FinishParams{ID: task.ID, Outcome: "Done."},
	)
	if err != nil {
		t.Fatalf("Finish: %v", err)
	}
	if finishValue.Status != domain.StatusDone {
		t.Fatalf("Finish result = %#v", finishValue)
	}
	contextDirectory, err := domain.ResolveDefaultGlobalContextPath(task.ID)
	if err != nil {
		t.Fatal(err)
	}
	assertDocumentContent(t, contextDirectory, "outcome.md", "Done.")
	repeatValue, err := service.Finish(
		context.Background(),
		domain.FinishParams{ID: task.ID, Outcome: "Done."},
	)
	if err != nil || repeatValue.Status != domain.StatusDone {
		t.Fatalf("repeat Finish = %#v, %v", repeatValue, err)
	}
	if len(finished) != 2 || finished[0] != task.ID+": Done." {
		t.Fatalf("TaskFinished calls = %v", finished)
	}
}

func TestService_FinishReportsPartialSuccessWhenStatusUpdateFails(t *testing.T) {
	_, _, repository := testServiceDeps(t)
	task := createServiceTask(t, repository, "Partial finish")
	service := domain.NewService(domain.Deps{TaskStore: failingUpdateTaskStore{TaskStore: repository}})
	home := t.TempDir()
	t.Setenv("HOME", home)
	t.Setenv("YISHAN_HOME", "")
	_, err := service.Finish(context.Background(), domain.FinishParams{ID: task.ID, Outcome: "Archived."})
	var partial *domain.FinishPartialError
	if !errors.As(err, &partial) {
		t.Fatalf("Finish error = %v, want partial success", err)
	}
	contextDirectory, resolveErr := domain.ResolveDefaultGlobalContextPath(task.ID)
	if resolveErr != nil {
		t.Fatal(resolveErr)
	}
	assertDocumentContent(t, contextDirectory, "outcome.md", "Archived.")
	reloaded, getErr := repository.Get(context.Background(), task.ID)
	if getErr != nil || reloaded.Status == domain.StatusDone {
		t.Fatalf("task status after partial finish = %v, %v", reloaded.Status, getErr)
	}

	retryService := domain.NewService(domain.Deps{TaskStore: repository})
	retryValue, retryErr := retryService.Finish(context.Background(), domain.FinishParams{
		ID: task.ID, Outcome: "Archived.",
	})
	if retryErr != nil || retryValue.Status != domain.StatusDone {
		t.Fatalf("retry Finish = %#v, %v", retryValue, retryErr)
	}
	assertDocumentContent(t, contextDirectory, "outcome.md", "Archived.")
}

func TestService_DocumentsRejectUnresolvableProjectContext(t *testing.T) {
	deps, _, repository := testServiceDeps(t)
	projectID := "project-1"
	task := createProjectServiceTask(t, repository, projectID)
	deps.Registry = contextTestRegistry{workspaces: []workspace.Workspace{{
		ID: "matching", ProjectID: projectID, Path: t.TempDir(),
	}}}
	service := domain.NewService(deps)
	_, err := service.WriteDocument(context.Background(), domain.WriteDocumentParams{
		ID: task.ID, Document: "notes", Content: "note",
	})
	if !errors.Is(err, domain.ErrContextUnavailable) {
		t.Fatalf("WriteDocument error = %v", err)
	}
}

func isolateDocumentTestHome(t *testing.T) string {
	t.Helper()
	homeDirectory := t.TempDir()
	t.Setenv("HOME", homeDirectory)
	t.Setenv("YISHAN_HOME", "")
	t.Setenv("USERPROFILE", homeDirectory)
	return homeDirectory
}

// failingUpdateTaskStore fails task metadata updates to exercise finish's
// partial-success path while keeping real reads and document writes.
type failingUpdateTaskStore struct {
	domain.TaskStore
}

func (repository failingUpdateTaskStore) Update(context.Context, string, domain.TaskUpdate) (domain.Task, error) {
	return domain.Task{}, errors.New("database unavailable")
}

func attachProjectContext(t *testing.T, deps *domain.Deps, projectID string, taskID string) string {
	t.Helper()
	worktreePath := t.TempDir()
	contextRoot := filepath.Join(t.TempDir(), "canonical-context")
	if err := os.MkdirAll(contextRoot, 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.Symlink(contextRoot, filepath.Join(worktreePath, ".my-context")); err != nil {
		t.Fatal(err)
	}
	deps.Registry = contextTestRegistry{workspaces: []workspace.Workspace{{
		ID: "matching", ProjectID: projectID, Path: worktreePath,
	}}}
	canonicalRoot, err := filepath.EvalSymlinks(contextRoot)
	if err != nil {
		t.Fatal(err)
	}
	return filepath.Join(canonicalRoot, "task-context", taskID)
}

func assertDocumentContent(t *testing.T, directory string, basename string, expected string) {
	t.Helper()
	content, err := os.ReadFile(filepath.Join(directory, basename))
	if err != nil {
		t.Fatalf("read %s: %v", basename, err)
	}
	if string(content) != expected {
		t.Fatalf("%s content = %q, want %q", basename, content, expected)
	}
}
