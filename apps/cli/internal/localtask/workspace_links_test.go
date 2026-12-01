package localtask_test

import (
	"context"
	"errors"
	"reflect"
	"testing"

	"yishan/apps/cli/internal/apperror"
	eventbus "yishan/apps/cli/internal/events"
	domain "yishan/apps/cli/internal/localtask"
	"yishan/apps/cli/internal/workspace"
)

func TestService_LinkWorkspaceValidatesScope(t *testing.T) {
	for _, source := range []string{"persisted", "registry"} {
		for _, test := range []struct {
			name                           string
			project, organization          *string
			workspaceProject, workspaceOrg string
			shouldReject                   bool
		}{
			{name: "global", workspaceProject: "other", workspaceOrg: "other"},
			{name: "global empty pointers", project: linkScopePointer(""), organization: linkScopePointer("")},
			{name: "matching project", project: linkScopePointer("p"), workspaceProject: "p"},
			{name: "different project", project: linkScopePointer("p"), workspaceProject: "other", shouldReject: true},
			{name: "missing project", project: linkScopePointer("p"), shouldReject: true},
			{name: "matching organization", organization: linkScopePointer("o"), workspaceOrg: "o"},
			{
				name:         "different organization",
				organization: linkScopePointer("o"),
				workspaceOrg: "other",
				shouldReject: true,
			},
			{name: "missing organization", organization: linkScopePointer("o"), shouldReject: true},
			{
				name:             "matching both",
				project:          linkScopePointer("p"),
				organization:     linkScopePointer("o"),
				workspaceProject: "p",
				workspaceOrg:     "o",
			},
			{
				name:             "project matches org differs",
				project:          linkScopePointer("p"),
				organization:     linkScopePointer("o"),
				workspaceProject: "p",
				workspaceOrg:     "other",
				shouldReject:     true,
			},
		} {
			t.Run(source+"/"+test.name, func(t *testing.T) {
				runWorkspaceScopeCase(
					t,
					source,
					test.project,
					test.organization,
					test.workspaceProject,
					test.workspaceOrg,
					test.shouldReject,
				)
			})
		}
	}
}

func runWorkspaceScopeCase(
	t *testing.T,
	source string,
	project, organization *string,
	workspaceProject, workspaceOrg string,
	shouldReject bool,
) {
	t.Helper()
	deps, store, repository := testServiceDeps(t)
	err := store.Create(
		context.Background(),
		&workspace.Record{
			ID:             "w",
			Kind:           "folder",
			LocalPath:      "/tmp/w",
			Status:         "active",
			State:          "active",
			ProjectID:      workspaceProject,
			OrganizationID: workspaceOrg,
		},
	)
	if err != nil {
		t.Fatal(err)
	}
	if source == "registry" {
		deps.Registry = contextTestRegistry{
			workspaces: []workspace.Workspace{{ID: "w", ProjectID: workspaceProject, OrgID: workspaceOrg}},
		}
		deps.WorkspaceLookup = nil
	}
	task, err := repository.Create(
		context.Background(),
		domain.Task{Title: "Scoped", Priority: domain.PriorityMedium, ProjectID: project, OrganizationID: organization},
	)
	if err != nil {
		t.Fatal(err)
	}
	service := domain.NewService(deps)
	assertWorkspaceLinkScope(t, service, repository, task, shouldReject)
}

func assertWorkspaceLinkScope(
	t *testing.T,
	service *domain.Service,
	repository domain.TaskStore,
	task domain.Task,
	shouldReject bool,
) {
	t.Helper()
	_, err := service.LinkWorkspace(
		context.Background(),
		domain.LinkWorkspaceParams{TaskID: task.ID, WorkspaceID: "w"},
	)
	if shouldReject {
		if !errors.Is(err, domain.ErrInvalidLink) {
			t.Fatalf("link error = %v, want invalid link", err)
		}
	} else if err != nil {
		t.Fatal(err)
	}
	links, err := repository.ListTaskLinks(context.Background(), task.ID)
	expectedLinks := 1
	if shouldReject {
		expectedLinks = 0
	}
	if err != nil || len(links) != expectedLinks {
		t.Fatalf("links = %#v, %v", links, err)
	}
	loaded, err := repository.Get(context.Background(), task.ID)
	// HasActiveWorkspace is derived; linking must not mutate task metadata.
	loaded.HasActiveWorkspace = task.HasActiveWorkspace
	if err != nil || !reflect.DeepEqual(loaded, task) {
		t.Fatalf("task changed: %#v, %v", loaded, err)
	}
}

func linkScopePointer(value string) *string { return &value }

func TestService_LinkWorkspaceRejectsMissingTask(t *testing.T) {
	deps, workspaceStore, _ := testServiceDeps(t)
	createWorkspace(t, workspaceStore, "workspace-1")
	service := domain.NewService(deps)
	_, err := service.LinkWorkspace(context.Background(), domain.LinkWorkspaceParams{
		TaskID: "missing", WorkspaceID: "workspace-1",
	})
	if !errors.Is(err, domain.ErrTaskNotFound) {
		t.Fatalf("LinkWorkspace missing task error = %v", err)
	}
}

func TestService_WorkspaceLinkMutationsPublishTaskChanged(t *testing.T) {
	deps, workspaceStore, repository := testServiceDeps(t)
	deps.Events = eventbus.NewHub()
	subscriptionID, events := deps.Events.Subscribe()
	defer deps.Events.Unsubscribe(subscriptionID)

	createWorkspace(t, workspaceStore, "workspace-1")
	task := createServiceTask(t, repository, "Link events")
	service := domain.NewService(deps)
	linkedValue, err := service.LinkWorkspace(context.Background(), domain.LinkWorkspaceParams{
		TaskID: task.ID, WorkspaceID: "workspace-1",
	})
	if err != nil {
		t.Fatalf("LinkWorkspace: %v", err)
	}
	assertLocalTaskChangedEvent(t, events)

	linkID := linkedValue.ID
	if _, err := service.UpdateWorkspaceLinkStatus(context.Background(), domain.UpdateLinkStatusParams{
		LinkID: linkID, Status: domain.StatusCancelled,
	}); err != nil {
		t.Fatalf("UpdateWorkspaceLinkStatus: %v", err)
	}
	assertLocalTaskChangedEvent(t, events)

	if _, err := service.UnlinkWorkspace(
		context.Background(),
		domain.LinkIDParams{LinkID: linkID},
	); err != nil {
		t.Fatalf("UnlinkWorkspace: %v", err)
	}
	assertLocalTaskChangedEvent(t, events)
}

func assertLocalTaskChangedEvent(t *testing.T, events <-chan eventbus.Event) {
	t.Helper()
	select {
	case event := <-events:
		if event.Topic != eventbus.TopicLocalTaskChanged {
			t.Fatalf("event topic = %q, want localTaskChanged", event.Topic)
		}
	default:
		t.Fatal("localTaskChanged event was not published")
	}
}

func TestService_UnlinkWorkspacePreservesHistoryAndReturnsNotFound(t *testing.T) {
	deps, workspaceStore, repository := testServiceDeps(t)
	createWorkspace(t, workspaceStore, "workspace-1")
	task := createServiceTask(t, repository, "Unlink task")
	service := domain.NewService(deps)
	linkedValue, err := service.LinkWorkspace(context.Background(), domain.LinkWorkspaceParams{
		TaskID: task.ID, WorkspaceID: "workspace-1",
	})
	if err != nil {
		t.Fatalf("LinkWorkspace: %v", err)
	}
	linkID := linkedValue.ID
	if _, err := service.UnlinkWorkspace(
		context.Background(),
		domain.LinkIDParams{LinkID: linkID},
	); err != nil {
		t.Fatalf("UnlinkWorkspace: %v", err)
	}
	history, err := repository.ListTaskLinks(context.Background(), task.ID)
	if err != nil || len(history) != 1 || history[0].Status != domain.StatusCancelled || history[0].UnlinkedAt == nil {
		t.Fatalf("unlinked history = %#v, %v", history, err)
	}
	_, err = service.UnlinkWorkspace(context.Background(), domain.LinkIDParams{LinkID: "missing"})
	if !errors.Is(err, domain.ErrLinkNotFound) {
		t.Fatalf("UnlinkWorkspace missing error = %v", err)
	}
}

func TestService_UpdateWorkspaceLinkStatusValidatesAndPreservesHistory(t *testing.T) {
	deps, workspaceStore, repository := testServiceDeps(t)
	createWorkspace(t, workspaceStore, "workspace-1")
	task := createServiceTask(t, repository, "Link lifecycle")
	service := domain.NewService(deps)
	linkedValue, err := service.LinkWorkspace(context.Background(), domain.LinkWorkspaceParams{
		TaskID: task.ID, WorkspaceID: "workspace-1",
	})
	if err != nil {
		t.Fatal(err)
	}
	linkID := linkedValue.ID
	pausedValue, err := service.UpdateWorkspaceLinkStatus(context.Background(), domain.UpdateLinkStatusParams{
		LinkID: linkID, Status: domain.StatusCancelled,
	})
	if err != nil || pausedValue.Status != domain.StatusCancelled {
		t.Fatalf("UpdateWorkspaceLinkStatus = %#v, %v", pausedValue, err)
	}
	_, err = service.UpdateWorkspaceLinkStatus(context.Background(), domain.UpdateLinkStatusParams{
		LinkID: linkID, Status: domain.Status("invalid"),
	})
	if !errors.Is(err, domain.ErrInvalidLink) {
		t.Fatalf("invalid status error = %v", err)
	}
	_, err = service.UpdateWorkspaceLinkStatus(context.Background(), domain.UpdateLinkStatusParams{
		LinkID: "missing", Status: domain.StatusDone,
	})
	if !errors.Is(err, domain.ErrLinkNotFound) {
		t.Fatalf("missing link error = %v", err)
	}
}

func TestService_ListWorkspaceLinksReturnsHistoryAndNotFound(t *testing.T) {
	deps, workspaceStore, repository := testServiceDeps(t)
	createWorkspace(t, workspaceStore, "workspace-1")
	task := createServiceTask(t, repository, "Workspace history")
	service := domain.NewService(deps)
	linkServiceTask(t, service, task.ID, "workspace-1")
	linksValue, err := service.ListWorkspaceLinks(
		context.Background(),
		domain.WorkspaceIDParams{WorkspaceID: "workspace-1"},
	)
	if err != nil || len(linksValue) != 1 {
		t.Fatalf("ListWorkspaceLinks = %#v, %v", linksValue, err)
	}
	_, err = service.ListWorkspaceLinks(context.Background(), domain.WorkspaceIDParams{WorkspaceID: "missing"})
	assertWorkspaceNotFound(t, err)
}

func TestService_ListTaskLinksReturnsHistoryAndTaskNotFound(t *testing.T) {
	deps, workspaceStore, repository := testServiceDeps(t)
	createWorkspace(t, workspaceStore, "workspace-1")
	task := createServiceTask(t, repository, "Task history")
	service := domain.NewService(deps)
	linkServiceTask(t, service, task.ID, "workspace-1")
	linksValue, err := service.ListTaskLinks(context.Background(), domain.IDParams{ID: task.ID})
	if err != nil || len(linksValue) != 1 {
		t.Fatalf("ListTaskLinks = %#v, %v", linksValue, err)
	}
	_, err = service.ListTaskLinks(context.Background(), domain.IDParams{ID: "missing"})
	if !errors.Is(err, domain.ErrTaskNotFound) {
		t.Fatalf("ListTaskLinks missing error = %v", err)
	}
}

func linkServiceTask(t *testing.T, service *domain.Service, taskID string, workspaceID string) {
	t.Helper()
	_, err := service.LinkWorkspace(context.Background(), domain.LinkWorkspaceParams{
		TaskID: taskID, WorkspaceID: workspaceID,
	})
	if err != nil {
		t.Fatalf("LinkWorkspace: %v", err)
	}
}

func assertWorkspaceNotFound(t *testing.T, err error) {
	t.Helper()
	var workspaceErr *apperror.Error
	if !errors.As(err, &workspaceErr) || workspaceErr.Code != apperror.NotFound {
		t.Fatalf("error = %v, want workspace not found", err)
	}
}
