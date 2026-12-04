package localtask_test

import (
	"context"
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"strings"
	"testing"

	domain "yishan/apps/cli/internal/localtask"
	"yishan/apps/cli/internal/workspace"
)

type detailProjectResolver struct {
	project domain.ProjectDisplay
	isFound bool
	calls   int
}

func (resolver *detailProjectResolver) ResolveTaskProject(
	_ context.Context,
	organizationID string,
	projectID string,
) (domain.ProjectDisplay, bool, error) {
	resolver.calls++
	if organizationID != "org-1" || projectID != "project-1" {
		return domain.ProjectDisplay{}, false, nil
	}
	return resolver.project, resolver.isFound, nil
}

func (resolver *detailProjectResolver) ResolveTaskProjects(
	context.Context,
	map[string][]string,
) (map[string]domain.ProjectDisplay, error) {
	return map[string]domain.ProjectDisplay{}, nil
}

func TestService_GetDetailsReturnsResolvedDisplays(t *testing.T) {
	deps, workspaceStore, repository := testServiceDeps(t)
	if err := workspaceStore.Create(context.Background(), &workspace.Record{
		ID: "workspace-1", OrganizationID: "org-1", ProjectID: "project-1", Kind: "worktree",
		Name: "Feature branch", Status: "active", LocalPath: t.TempDir(), State: "active",
	}); err != nil {
		t.Fatalf("create workspace: %v", err)
	}
	resolver := &detailProjectResolver{project: domain.ProjectDisplay{
		ID: "project-1", Name: "Example", Icon: "code", Color: "#123456",
	}, isFound: true}
	deps.ProjectResolver = resolver
	task := createServiceTask(t, repository, "Task details")
	if _, err := repository.LinkWorkspace(context.Background(), domain.WorkspaceLink{
		LocalTaskID: task.ID, WorkspaceID: "workspace-1", Status: domain.StatusProgressing,
	}); err != nil {
		t.Fatalf("link workspace: %v", err)
	}

	service := domain.NewService(deps)
	value, err := service.GetDetails(context.Background(), domain.IDParams{ID: task.ID})
	if err != nil {
		t.Fatalf("GetDetails: %v", err)
	}
	details := value
	if details.Task.ID != task.ID || len(details.Workspaces) != 1 || details.Workspaces[0] != (domain.WorkspaceDisplay{
		ID:        "workspace-1",
		ProjectID: "project-1",
		Name:      "Feature branch",
		Kind:      domain.WorkspaceDisplayKindManaged,
		Status:    domain.WorkspaceDisplayStatusActive,
	}) || details.Project == nil || *details.Project != resolver.project || resolver.calls != 1 {
		t.Fatalf("details = %#v, resolver calls = %d", details, resolver.calls)
	}
}

func TestService_GetDetailsResolvesUnlinkedProjectScopedTask(t *testing.T) {
	deps, workspaceStore, repository := testServiceDeps(t)
	if err := workspaceStore.Create(context.Background(), &workspace.Record{
		ID: "workspace-1", OrganizationID: "org-1", ProjectID: "project-1", Kind: "folder",
		Status: "active", LocalPath: t.TempDir(), State: "active",
	}); err != nil {
		t.Fatalf("create workspace: %v", err)
	}
	resolver := &detailProjectResolver{project: domain.ProjectDisplay{ID: "project-1", Name: "Example"}, isFound: true}
	deps.ProjectResolver = resolver
	task := createProjectServiceTask(t, repository, "project-1")

	service := domain.NewService(deps)
	value, err := service.GetDetails(context.Background(), domain.IDParams{ID: task.ID})
	if err != nil {
		t.Fatalf("GetDetails: %v", err)
	}
	details := value
	if details.Project == nil || *details.Project != resolver.project || resolver.calls != 1 {
		t.Fatalf("details = %#v, resolver calls = %d", details, resolver.calls)
	}
}

func TestService_GetDetailsPrefersTaskProjectOverLinkedWorkspaceProject(t *testing.T) {
	deps, workspaceStore, repository := testServiceDeps(t)
	for _, localWorkspace := range []*workspace.Record{
		{
			ID:             "task-project-workspace",
			OrganizationID: "org-1",
			ProjectID:      "project-1",
			Kind:           "folder",
			Status:         "active",
			LocalPath:      t.TempDir(),
			State:          "active",
		},
		{
			ID:             "linked-workspace",
			OrganizationID: "org-2",
			ProjectID:      "project-2",
			Kind:           "folder",
			Status:         "active",
			LocalPath:      t.TempDir(),
			State:          "active",
		},
	} {
		if err := workspaceStore.Create(context.Background(), localWorkspace); err != nil {
			t.Fatalf("create workspace: %v", err)
		}
	}
	resolver := &detailProjectResolver{
		project: domain.ProjectDisplay{ID: "project-1", Name: "Task project"},
		isFound: true,
	}
	deps.ProjectResolver = resolver
	task := createProjectServiceTask(t, repository, "project-1")
	if _, err := repository.LinkWorkspace(context.Background(), domain.WorkspaceLink{
		LocalTaskID: task.ID, WorkspaceID: "linked-workspace", Status: domain.StatusProgressing,
	}); err != nil {
		t.Fatalf("link workspace: %v", err)
	}

	service := domain.NewService(deps)
	value, err := service.GetDetails(context.Background(), domain.IDParams{ID: task.ID})
	if err != nil {
		t.Fatalf("GetDetails: %v", err)
	}
	details := value
	if details.Project == nil || *details.Project != resolver.project || resolver.calls != 1 {
		t.Fatalf("details = %#v, resolver calls = %d", details, resolver.calls)
	}
}

func TestService_GetDetailsOmitsUnresolvedHistoricalData(t *testing.T) {
	deps, workspaceStore, repository := testServiceDeps(t)
	createWorkspace(t, workspaceStore, "deleted-workspace")
	deps.WorkspaceLookup = emptyDetailWorkspaceLookup{}
	resolver := &detailProjectResolver{isFound: true}
	deps.ProjectResolver = resolver
	task := createServiceTask(t, repository, "Historical details")
	if _, err := repository.LinkWorkspace(context.Background(), domain.WorkspaceLink{
		LocalTaskID: task.ID, WorkspaceID: "deleted-workspace", Status: domain.StatusDone,
	}); err != nil {
		t.Fatalf("link workspace: %v", err)
	}

	service := domain.NewService(deps)
	value, err := service.GetDetails(context.Background(), domain.IDParams{ID: task.ID})
	if err != nil {
		t.Fatalf("GetDetails: %v", err)
	}
	encoded, err := json.Marshal(value)
	if err != nil {
		t.Fatalf("marshal details: %v", err)
	}
	if strings.Contains(string(encoded), "deleted-workspace") ||
		!strings.Contains(string(encoded), `"workspaces":[]`) ||
		!strings.Contains(string(encoded), `"project":null`) ||
		resolver.calls != 0 {
		t.Fatalf("details JSON = %s, resolver calls = %d", encoded, resolver.calls)
	}
}

type emptyDetailWorkspaceLookup struct{}

func (emptyDetailWorkspaceLookup) List(context.Context) ([]workspace.Record, error) {
	return []workspace.Record{}, nil
}
func TestService_GetDetailsExcludesUnlinkedWorkspaceAndProjectDisplay(t *testing.T) {
	deps, workspaceStore, repository := testServiceDeps(t)
	if err := workspaceStore.Create(context.Background(), &workspace.Record{
		ID: "workspace-1", OrganizationID: "org-1", ProjectID: "project-1", Kind: "worktree",
		Name: "Feature branch", Status: "active", LocalPath: t.TempDir(), State: "active",
	}); err != nil {
		t.Fatalf("create workspace: %v", err)
	}
	resolver := &detailProjectResolver{project: domain.ProjectDisplay{ID: "project-1", Name: "Example"}, isFound: true}
	deps.ProjectResolver = resolver
	task := createServiceTask(t, repository, "Unlinked details")
	link, err := repository.LinkWorkspace(context.Background(), domain.WorkspaceLink{
		LocalTaskID: task.ID, WorkspaceID: "workspace-1", Status: domain.StatusProgressing,
	})
	if err != nil {
		t.Fatalf("link workspace: %v", err)
	}
	if err := repository.UnlinkWorkspace(context.Background(), link.ID); err != nil {
		t.Fatalf("unlink workspace: %v", err)
	}

	service := domain.NewService(deps)
	value, err := service.GetDetails(context.Background(), domain.IDParams{ID: task.ID})
	if err != nil {
		t.Fatalf("GetDetails: %v", err)
	}
	details := value
	if len(details.Workspaces) != 0 || details.Project != nil || resolver.calls != 0 {
		t.Fatalf("details = %#v, resolver calls = %d", details, resolver.calls)
	}
}

type contextTestRegistry struct{ workspaces []workspace.Workspace }

func (registry contextTestRegistry) Get(workspaceID string) (workspace.Workspace, bool) {
	for _, localWorkspace := range registry.workspaces {
		if localWorkspace.ID == workspaceID {
			return localWorkspace, true
		}
	}
	return workspace.Workspace{}, false
}

func (registry contextTestRegistry) List() []workspace.Workspace { return registry.workspaces }

func TestService_GetContextDetailsReturnsGlobalV1DocumentPaths(t *testing.T) {
	t.Setenv("HOME", t.TempDir()) // the global context path is under the home directory
	t.Setenv("YISHAN_HOME", "")
	deps, _, repository := testServiceDeps(t)
	task := createServiceTask(t, repository, "Global context")
	service := domain.NewService(deps)
	contextValue, err := service.GetContextDetails(context.Background(), domain.IDParams{ID: task.ID})
	if err != nil {
		t.Fatal(err)
	}
	details := contextValue
	wantDirectory, err := domain.ResolveDefaultGlobalContextPath(task.ID)
	if err != nil {
		t.Fatal(err)
	}
	assertContextDetails(t, details, wantDirectory, nil)
}

func TestService_GetContextDetailsResolvesMatchingOpenProjectWorkspace(t *testing.T) {
	deps, _, repository := testServiceDeps(t)
	projectID := "project-1"
	task := createProjectServiceTask(t, repository, projectID)
	worktreePath := t.TempDir()
	contextRoot := filepath.Join(t.TempDir(), "canonical-context")
	if err := os.MkdirAll(contextRoot, 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.Symlink(contextRoot, filepath.Join(worktreePath, ".my-context")); err != nil {
		t.Fatal(err)
	}
	deps.Registry = contextTestRegistry{workspaces: []workspace.Workspace{
		{ID: "other", ProjectID: "project-2", Path: t.TempDir()},
		{ID: "matching", ProjectID: projectID, Path: worktreePath},
	}}
	service := domain.NewService(deps)
	contextValue, err := service.GetContextDetails(context.Background(), domain.IDParams{ID: task.ID})
	if err != nil {
		t.Fatal(err)
	}
	canonicalRoot, err := filepath.EvalSymlinks(contextRoot)
	if err != nil {
		t.Fatal(err)
	}
	assertContextDetails(
		t,
		contextValue,
		filepath.Join(canonicalRoot, "task-context", task.ID),
		nil,
	)
}

func TestService_GetContextDetailsRejectsUnresolvableProjectContext(t *testing.T) {
	deps, _, repository := testServiceDeps(t)
	projectID := "project-1"
	task := createProjectServiceTask(t, repository, projectID)
	deps.Registry = contextTestRegistry{workspaces: []workspace.Workspace{{
		ID: "matching", ProjectID: projectID, Path: t.TempDir(),
	}}}
	service := domain.NewService(deps)
	_, err := service.GetContextDetails(context.Background(), domain.IDParams{ID: task.ID})
	if !errors.Is(err, domain.ErrContextUnavailable) {
		t.Fatalf("GetContextDetails error = %v", err)
	}
}

func createProjectServiceTask(t *testing.T, repository domain.TaskStore, projectID string) domain.Task {
	t.Helper()
	task, err := repository.Create(context.Background(), domain.Task{
		ProjectID: &projectID,
		Title:     "Project context",
		Status:    domain.StatusProgressing,
		Priority:  domain.PriorityMedium,
	})
	if err != nil {
		t.Fatal(err)
	}
	return task
}

func TestService_GetContextDetailsListsOnlyExistingDocuments(t *testing.T) {
	t.Setenv("HOME", t.TempDir()) // the global context path is under the home directory
	t.Setenv("YISHAN_HOME", "")
	deps, _, repository := testServiceDeps(t)
	task := createServiceTask(t, repository, "Existing context")
	directory, err := domain.ResolveDefaultGlobalContextPath(task.ID)
	if err != nil {
		t.Fatal(err)
	}
	if err := os.MkdirAll(directory, 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(directory, "plan.md"), []byte("plan"), 0o644); err != nil {
		t.Fatal(err)
	}
	if err := os.Mkdir(filepath.Join(directory, "notes.md"), 0o755); err != nil {
		t.Fatal(err)
	}

	service := domain.NewService(deps)
	contextValue, err := service.GetContextDetails(context.Background(), domain.IDParams{ID: task.ID})
	if err != nil {
		t.Fatal(err)
	}
	assertContextDetails(t, contextValue, directory, []string{"plan.md"})
}

func assertContextDetails(t *testing.T, details domain.ContextDetails, directory string, wantFiles []string) {
	t.Helper()
	if details.Directory != directory {
		t.Fatalf("context directory = %q, want %q", details.Directory, directory)
	}
	if len(details.Files) != len(wantFiles) {
		t.Fatalf("context files = %#v, want %#v", details.Files, wantFiles)
	}
	for index, wantName := range wantFiles {
		file := details.Files[index]
		if file.Name != wantName || file.Path != filepath.Join(directory, wantName) {
			t.Fatalf("context file = %#v, want name %q under %q", file, wantName, directory)
		}
	}
}

func TestService_GetContextDetailsResolvesFolderTaskByWorkspaceID(t *testing.T) {
	deps, _, repository := testServiceDeps(t)
	folderID, folderKind, folderName := "folder-workspace-1", domain.ProjectKindFolder, "Folder context"
	task, err := repository.Create(context.Background(), domain.Task{
		ProjectID:   &folderID,
		ProjectKind: &folderKind,
		ProjectName: &folderName,
		Title:       "Folder context",
		Status:      domain.StatusProgressing,
		Priority:    domain.PriorityMedium,
	})
	if err != nil {
		t.Fatal(err)
	}
	worktreePath, contextRoot := createContextWorkspace(t)
	deps.Registry = contextTestRegistry{workspaces: []workspace.Workspace{{
		ID: folderID, ProjectID: "local-folder", Path: worktreePath,
	}}}

	service := domain.NewService(deps)
	contextValue, err := service.GetContextDetails(context.Background(), domain.IDParams{ID: task.ID})
	if err != nil {
		t.Fatal(err)
	}
	canonicalRoot, err := filepath.EvalSymlinks(contextRoot)
	if err != nil {
		t.Fatal(err)
	}
	assertContextDetails(
		t,
		contextValue,
		filepath.Join(canonicalRoot, "task-context", task.ID),
		nil,
	)
}

func createContextWorkspace(t *testing.T) (string, string) {
	t.Helper()
	worktreePath := t.TempDir()
	contextRoot := filepath.Join(t.TempDir(), "canonical-context")
	if err := os.MkdirAll(contextRoot, 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.Symlink(contextRoot, filepath.Join(worktreePath, ".my-context")); err != nil {
		t.Fatal(err)
	}
	return worktreePath, contextRoot
}
