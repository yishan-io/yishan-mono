package localtask_test

import (
	"context"
	"errors"
	"testing"
	localtaskstore "yishan/apps/cli/internal/localtask/store"
	"yishan/apps/cli/internal/workspace"
	workspacestore "yishan/apps/cli/internal/workspace/store"

	"yishan/apps/cli/internal/apperror"
	domain "yishan/apps/cli/internal/localtask"
	"yishan/apps/cli/internal/platform/sqlite"
)

func TestService_CreateDefaultsAndCompletesTask(t *testing.T) {
	deps, _, _ := testServiceDeps(t)

	service := domain.NewService(deps)
	createdValue, err := service.Create(context.Background(), domain.CreateParams{Title: "Ship RPCs"})
	if err != nil {
		t.Fatalf("Create: %v", err)
	}
	created := createdValue
	if created.ID == "" || created.Status != domain.StatusNew || created.Priority != domain.PriorityMedium ||
		created.Tags == nil {
		t.Fatalf("created task = %#v", created)
	}

	completed := domain.StatusDone
	updatedValue, err := service.Update(
		context.Background(),
		domain.UpdateParams{ID: created.ID, Status: &completed},
	)
	if err != nil {
		t.Fatalf("Update: %v", err)
	}
	updated := updatedValue
	if updated.Status != domain.StatusDone || updated.CompletedAt == nil {
		t.Fatalf("updated task = %#v", updated)
	}
}

func TestService_CreatePersistsProjectOrganizationContext(t *testing.T) {
	deps, _, _ := testServiceDeps(t)
	projectID := "project-1"
	organizationID := "org-1"

	service := domain.NewService(deps)
	createdValue, err := service.Create(context.Background(), domain.CreateParams{
		ProjectID: &projectID, OrganizationID: &organizationID, Title: "Scoped task",
	})
	if err != nil {
		t.Fatalf("Create: %v", err)
	}
	created := createdValue
	if created.ProjectID == nil || *created.ProjectID != projectID || created.OrganizationID == nil ||
		*created.OrganizationID != organizationID {
		t.Fatalf("created task = %#v", created)
	}
}

func TestService_CreateNotifiesTaskContextLifecycle(t *testing.T) {
	deps, _, _ := testServiceDeps(t)
	calls := 0
	deps.TaskContextsChanged = func() { calls++ }

	service := domain.NewService(deps)
	if _, err := service.Create(
		context.Background(),
		domain.CreateParams{Title: "Register context"},
	); err != nil {
		t.Fatalf("Create: %v", err)
	}
	if calls != 1 {
		t.Fatalf("task context lifecycle calls = %d, want 1", calls)
	}
}

func TestService_UpdateTitleNotifiesTaskContextLifecycle(t *testing.T) {
	deps, _, repository := testServiceDeps(t)
	task := createServiceTask(t, repository, "Old title")
	var notifiedTaskID string
	var notifiedTitle string
	deps.TaskTitleChanged = func(_ context.Context, taskID string, taskTitle string) {
		notifiedTaskID = taskID
		notifiedTitle = taskTitle
	}

	newTitle := "New title"
	service := domain.NewService(deps)
	if _, err := service.Update(
		context.Background(),
		domain.UpdateParams{ID: task.ID, Title: &newTitle},
	); err != nil {
		t.Fatalf("Update: %v", err)
	}
	if notifiedTaskID != task.ID || notifiedTitle != newTitle {
		t.Fatalf("title notification = (%q, %q), want (%q, %q)", notifiedTaskID, notifiedTitle, task.ID, newTitle)
	}
}

func TestService_CreateRejectsFolderMetadataWithOrganization(t *testing.T) {
	deps, _, _ := testServiceDeps(t)
	projectID := "folder-1"
	projectKind := domain.ProjectKindFolder
	projectName := "Folder"
	organizationID := "org-1"

	service := domain.NewService(deps)
	_, err := service.Create(context.Background(), domain.CreateParams{
		ProjectID: &projectID, ProjectKind: &projectKind, ProjectName: &projectName,
		OrganizationID: &organizationID, Title: "Invalid folder task",
	})
	if !errors.Is(err, domain.ErrInvalidTask) {
		t.Fatalf("Create error = %v, want invalid task", err)
	}
}

func TestService_CreateRejectsInvalidMetadata(t *testing.T) {
	deps, _, _ := testServiceDeps(t)

	service := domain.NewService(deps)
	_, err := service.Create(context.Background(), domain.CreateParams{Title: " ", Priority: "urgent"})
	if !errors.Is(err, domain.ErrInvalidTask) {
		t.Fatalf("Create error = %v, want invalid task", err)
	}
}

func TestService_LinkWorkspaceRequiresPersistedLocalWorkspace(t *testing.T) {
	deps, workspaceStore, repository := testServiceDeps(t)
	created, err := repository.Create(context.Background(), domain.Task{
		Title: "Link me", Status: domain.StatusProgressing, Priority: domain.PriorityMedium,
	})
	if err != nil {
		t.Fatalf("create task: %v", err)
	}

	service := domain.NewService(deps)
	_, err = service.LinkWorkspace(context.Background(), domain.LinkWorkspaceParams{
		TaskID: created.ID, WorkspaceID: "missing",
	})
	var workspaceErr *apperror.Error
	if !errors.As(err, &workspaceErr) || workspaceErr.Code != apperror.NotFound {
		t.Fatalf("LinkWorkspace error = %v, want workspace not found", err)
	}

	createWorkspace(t, workspaceStore, "workspace-1")
	linkedValue, err := service.LinkWorkspace(context.Background(), domain.LinkWorkspaceParams{
		TaskID: created.ID, WorkspaceID: "workspace-1",
	})
	if err != nil {
		t.Fatalf("LinkWorkspace: %v", err)
	}
	linked := linkedValue
	if linked.WorkspaceID != "workspace-1" {
		t.Fatalf("linked workspace = %#v", linked)
	}
}

func testServiceDeps(t *testing.T) (domain.Deps, *workspacestore.Workspaces, *localtaskstore.Tasks) {
	t.Helper()
	database, err := sqlite.Open(t.TempDir())
	if err != nil {
		t.Fatalf("open database: %v", err)
	}
	t.Cleanup(func() { _ = database.Close() })
	if err := sqlite.Migrate(database); err != nil {
		t.Fatalf("migrate database: %v", err)
	}
	workspaceStore := workspacestore.NewWorkspaces(database)
	repository := localtaskstore.NewTasks(database)
	deps := domain.Deps{
		TaskStore:       repository,
		WorkspaceLookup: workspaceStore,
		TaskPrefixes:    testTaskPrefixes{},
	}
	return deps, workspaceStore, repository
}

func createWorkspace(t *testing.T, store *workspacestore.Workspaces, workspaceID string) {
	t.Helper()
	err := store.Create(context.Background(), &workspace.Record{
		ID: workspaceID, Kind: "folder", Status: "active", LocalPath: "/tmp/" + workspaceID, State: "active",
	})
	if err != nil {
		t.Fatalf("create workspace: %v", err)
	}
}

func TestService_ListFiltersByWorkspace(t *testing.T) {
	deps, workspaceStore, repository := testServiceDeps(t)
	createWorkspace(t, workspaceStore, "workspace-1")
	task := createServiceTask(t, repository, "Filtered task")
	if _, err := repository.LinkWorkspace(context.Background(), domain.WorkspaceLink{
		LocalTaskID: task.ID, WorkspaceID: "workspace-1", Status: domain.StatusProgressing,
	}); err != nil {
		t.Fatalf("link workspace: %v", err)
	}
	workspaceID := "workspace-1"
	service := domain.NewService(deps)
	listedValue, err := service.List(context.Background(), domain.ListParams{WorkspaceID: &workspaceID})
	if err != nil {
		t.Fatalf("List: %v", err)
	}
	listed := listedValue
	if len(listed) != 1 || listed[0].ID != task.ID {
		t.Fatalf("listed tasks = %#v", listed)
	}
}

func createServiceTask(t *testing.T, repository domain.TaskStore, title string) domain.Task {
	t.Helper()
	task, err := repository.Create(context.Background(), domain.Task{
		Title: title, Status: domain.StatusProgressing, Priority: domain.PriorityMedium,
	})
	if err != nil {
		t.Fatalf("create task: %v", err)
	}
	return task
}

// testTaskPrefixes gives every project the "PROJ" prefix.
type testTaskPrefixes struct{}

func (testTaskPrefixes) TaskPrefix(context.Context, string) (string, bool, error) {
	return "PROJ", true, nil
}
