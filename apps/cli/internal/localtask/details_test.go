package localtask_test

import (
	"context"
	"encoding/json"
	"strings"
	"testing"

	domain "yishan/apps/cli/internal/localtask"
	"yishan/apps/cli/internal/platform/sqlite"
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
	if err := workspaceStore.Create(context.Background(), &sqlite.Workspace{
		ID: "workspace-1", OrganizationID: "org-1", ProjectID: "project-1", Kind: "worktree",
		Name: testStringPointer("Feature branch"), Status: "active", LocalPath: t.TempDir(), State: "active",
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
	value, err := service.GetDetails(context.Background(), domain.LocalTaskIDParams{ID: task.ID})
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
	if err := workspaceStore.Create(context.Background(), &sqlite.Workspace{
		ID: "workspace-1", OrganizationID: "org-1", ProjectID: "project-1", Kind: "folder",
		Status: "active", LocalPath: t.TempDir(), State: "active",
	}); err != nil {
		t.Fatalf("create workspace: %v", err)
	}
	resolver := &detailProjectResolver{project: domain.ProjectDisplay{ID: "project-1", Name: "Example"}, isFound: true}
	deps.ProjectResolver = resolver
	task := createProjectServiceTask(t, repository, "project-1")

	service := domain.NewService(deps)
	value, err := service.GetDetails(context.Background(), domain.LocalTaskIDParams{ID: task.ID})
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
	for _, localWorkspace := range []*sqlite.Workspace{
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
	value, err := service.GetDetails(context.Background(), domain.LocalTaskIDParams{ID: task.ID})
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
	deps.WorkspaceStore = emptyDetailWorkspaceStore{}
	resolver := &detailProjectResolver{isFound: true}
	deps.ProjectResolver = resolver
	task := createServiceTask(t, repository, "Historical details")
	if _, err := repository.LinkWorkspace(context.Background(), domain.WorkspaceLink{
		LocalTaskID: task.ID, WorkspaceID: "deleted-workspace", Status: domain.StatusDone,
	}); err != nil {
		t.Fatalf("link workspace: %v", err)
	}

	service := domain.NewService(deps)
	value, err := service.GetDetails(context.Background(), domain.LocalTaskIDParams{ID: task.ID})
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

func testStringPointer(value string) *string { return &value }

type emptyDetailWorkspaceStore struct{}

func (emptyDetailWorkspaceStore) List(context.Context) ([]workspace.StoredWorkspace, error) {
	return []workspace.StoredWorkspace{}, nil
}
func (emptyDetailWorkspaceStore) Update(context.Context, string, workspace.StoredWorkspaceUpdate) error {
	return nil
}
func (emptyDetailWorkspaceStore) ListPRsByWorkspace(context.Context, string) ([]workspace.StoredPullRequest, error) {
	return nil, nil
}
func (emptyDetailWorkspaceStore) UpsertPR(context.Context, *workspace.StoredPullRequest) error {
	return nil
}
func (emptyDetailWorkspaceStore) ResolvePR(context.Context, string, string) error { return nil }

func TestService_GetDetailsExcludesUnlinkedWorkspaceAndProjectDisplay(t *testing.T) {
	deps, workspaceStore, repository := testServiceDeps(t)
	if err := workspaceStore.Create(context.Background(), &sqlite.Workspace{
		ID: "workspace-1", OrganizationID: "org-1", ProjectID: "project-1", Kind: "worktree",
		Name: testStringPointer("Feature branch"), Status: "active", LocalPath: t.TempDir(), State: "active",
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
	value, err := service.GetDetails(context.Background(), domain.LocalTaskIDParams{ID: task.ID})
	if err != nil {
		t.Fatalf("GetDetails: %v", err)
	}
	details := value
	if len(details.Workspaces) != 0 || details.Project != nil || resolver.calls != 0 {
		t.Fatalf("details = %#v, resolver calls = %d", details, resolver.calls)
	}
}
