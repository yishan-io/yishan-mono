package localtask_test

import (
	"context"
	"errors"
	"testing"

	"yishan/apps/cli/internal/apperror"
	eventbus "yishan/apps/cli/internal/events"
	domain "yishan/apps/cli/internal/localtask"
)

func TestService_GetReturnsTaskAndNotFound(t *testing.T) {
	deps, _, repository := testServiceDeps(t)
	task := createServiceTask(t, repository, "Get task")
	service := domain.NewService(deps)
	gotValue, err := service.Get(context.Background(), domain.LocalTaskIDParams{ID: "  " + task.ID + "  "})
	if err != nil || gotValue.ID != task.ID {
		t.Fatalf("Get = %#v, %v", gotValue, err)
	}
	_, err = service.Get(context.Background(), domain.LocalTaskIDParams{ID: "missing"})
	if !errors.Is(err, domain.ErrTaskNotFound) {
		t.Fatalf("Get missing error = %v", err)
	}
}

func TestService_ListFiltersAndRejectsInvalidStatus(t *testing.T) {
	deps, _, repository := testServiceDeps(t)
	createServiceTask(t, repository, "List task")
	status := domain.StatusProgressing
	service := domain.NewService(deps)
	listedValue, err := service.List(context.Background(), domain.LocalTaskListParams{Status: []domain.Status{status}})
	if err != nil || len(listedValue) != 1 {
		t.Fatalf("List = %#v, %v", listedValue, err)
	}
	invalid := domain.Status("unknown")
	_, err = service.List(context.Background(), domain.LocalTaskListParams{Status: []domain.Status{invalid}})
	if !errors.Is(err, domain.ErrInvalidTask) {
		t.Fatalf("List invalid status error = %v", err)
	}
	for _, statuses := range [][]domain.Status{{}, {"new", "progressing", "done", "cancelled", "blocked"}} {
		if _, err := service.List(context.Background(), domain.LocalTaskListParams{Status: statuses}); !errors.Is(
			err, domain.ErrInvalidTask,
		) {
			t.Fatalf("List %d statuses error = %v, want invalid", len(statuses), err)
		}
	}
	repeated := []domain.Status{status, status, status, status, status}
	if listed, err := service.List(context.Background(), domain.LocalTaskListParams{Status: repeated}); err != nil ||
		len(listed) != 1 {
		t.Fatalf("List repeated status = %#v, %v; want duplicates collapsed", listed, err)
	}
}

func TestService_UpdateReturnsNotFoundAndRejectsInvalidUpdate(t *testing.T) {
	deps, _, _ := testServiceDeps(t)
	title := "Updated"
	service := domain.NewService(deps)
	_, err := service.Update(context.Background(), domain.LocalTaskUpdateParams{ID: "missing", Title: &title})
	if !errors.Is(err, domain.ErrTaskNotFound) {
		t.Fatalf("Update missing error = %v", err)
	}
	emptyTitle := "  "
	_, err = service.Update(context.Background(), domain.LocalTaskUpdateParams{ID: "task", Title: &emptyTitle})
	if !errors.Is(err, domain.ErrInvalidTask) {
		t.Fatalf("Update invalid error = %v", err)
	}
}

func TestService_SearchReturnsMatchesAndRejectsBlankQuery(t *testing.T) {
	deps, _, repository := testServiceDeps(t)
	task := createServiceTask(t, repository, "Searchable task")
	service := domain.NewService(deps)
	resultsValue, err := service.Search(context.Background(), domain.LocalTaskSearchParams{Query: "Searchable"})
	if err != nil || len(resultsValue) != 1 {
		t.Fatalf("Search = %#v, %v", resultsValue, err)
	}
	if resultsValue[0].ID != task.ID {
		t.Fatalf("Search result = %#v", resultsValue)
	}
	_, err = service.Search(context.Background(), domain.LocalTaskSearchParams{Query: "  "})
	if !errors.Is(err, domain.ErrInvalidTask) {
		t.Fatalf("Search blank error = %v", err)
	}
}

func TestService_LinkWorkspaceRejectsMissingTask(t *testing.T) {
	deps, workspaceStore, _ := testServiceDeps(t)
	createWorkspace(t, workspaceStore, "workspace-1")
	service := domain.NewService(deps)
	_, err := service.LinkWorkspace(context.Background(), domain.LocalTaskLinkWorkspaceParams{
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
	linkedValue, err := service.LinkWorkspace(context.Background(), domain.LocalTaskLinkWorkspaceParams{
		TaskID: task.ID, WorkspaceID: "workspace-1",
	})
	if err != nil {
		t.Fatalf("LinkWorkspace: %v", err)
	}
	assertLocalTaskChangedEvent(t, events)

	linkID := linkedValue.ID
	if _, err := service.UpdateWorkspaceLinkStatus(context.Background(), domain.LocalTaskUpdateLinkStatusParams{
		LinkID: linkID, Status: domain.StatusCancelled,
	}); err != nil {
		t.Fatalf("UpdateWorkspaceLinkStatus: %v", err)
	}
	assertLocalTaskChangedEvent(t, events)

	if _, err := service.UnlinkWorkspace(
		context.Background(),
		domain.LocalTaskLinkIDParams{LinkID: linkID},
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
	linkedValue, err := service.LinkWorkspace(context.Background(), domain.LocalTaskLinkWorkspaceParams{
		TaskID: task.ID, WorkspaceID: "workspace-1",
	})
	if err != nil {
		t.Fatalf("LinkWorkspace: %v", err)
	}
	linkID := linkedValue.ID
	if _, err := service.UnlinkWorkspace(
		context.Background(),
		domain.LocalTaskLinkIDParams{LinkID: linkID},
	); err != nil {
		t.Fatalf("UnlinkWorkspace: %v", err)
	}
	history, err := repository.ListTaskLinks(context.Background(), task.ID)
	if err != nil || len(history) != 1 || history[0].Status != domain.StatusCancelled || history[0].UnlinkedAt == nil {
		t.Fatalf("unlinked history = %#v, %v", history, err)
	}
	_, err = service.UnlinkWorkspace(context.Background(), domain.LocalTaskLinkIDParams{LinkID: "missing"})
	if !errors.Is(err, domain.ErrLinkNotFound) {
		t.Fatalf("UnlinkWorkspace missing error = %v", err)
	}
}

func TestService_UpdateWorkspaceLinkStatusValidatesAndPreservesHistory(t *testing.T) {
	deps, workspaceStore, repository := testServiceDeps(t)
	createWorkspace(t, workspaceStore, "workspace-1")
	task := createServiceTask(t, repository, "Link lifecycle")
	service := domain.NewService(deps)
	linkedValue, err := service.LinkWorkspace(context.Background(), domain.LocalTaskLinkWorkspaceParams{
		TaskID: task.ID, WorkspaceID: "workspace-1",
	})
	if err != nil {
		t.Fatal(err)
	}
	linkID := linkedValue.ID
	pausedValue, err := service.UpdateWorkspaceLinkStatus(context.Background(), domain.LocalTaskUpdateLinkStatusParams{
		LinkID: linkID, Status: domain.StatusCancelled,
	})
	if err != nil || pausedValue.Status != domain.StatusCancelled {
		t.Fatalf("UpdateWorkspaceLinkStatus = %#v, %v", pausedValue, err)
	}
	_, err = service.UpdateWorkspaceLinkStatus(context.Background(), domain.LocalTaskUpdateLinkStatusParams{
		LinkID: linkID, Status: domain.Status("invalid"),
	})
	if !errors.Is(err, domain.ErrInvalidLink) {
		t.Fatalf("invalid status error = %v", err)
	}
	_, err = service.UpdateWorkspaceLinkStatus(context.Background(), domain.LocalTaskUpdateLinkStatusParams{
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
		domain.LocalTaskWorkspaceIDParams{WorkspaceID: "workspace-1"},
	)
	if err != nil || len(linksValue) != 1 {
		t.Fatalf("ListWorkspaceLinks = %#v, %v", linksValue, err)
	}
	_, err = service.ListWorkspaceLinks(context.Background(), domain.LocalTaskWorkspaceIDParams{WorkspaceID: "missing"})
	assertWorkspaceNotFound(t, err)
}

func TestService_ListTaskLinksReturnsHistoryAndTaskNotFound(t *testing.T) {
	deps, workspaceStore, repository := testServiceDeps(t)
	createWorkspace(t, workspaceStore, "workspace-1")
	task := createServiceTask(t, repository, "Task history")
	service := domain.NewService(deps)
	linkServiceTask(t, service, task.ID, "workspace-1")
	linksValue, err := service.ListTaskLinks(context.Background(), domain.LocalTaskIDParams{ID: task.ID})
	if err != nil || len(linksValue) != 1 {
		t.Fatalf("ListTaskLinks = %#v, %v", linksValue, err)
	}
	_, err = service.ListTaskLinks(context.Background(), domain.LocalTaskIDParams{ID: "missing"})
	if !errors.Is(err, domain.ErrTaskNotFound) {
		t.Fatalf("ListTaskLinks missing error = %v", err)
	}
}

func linkServiceTask(t *testing.T, service *domain.Service, taskID string, workspaceID string) {
	t.Helper()
	_, err := service.LinkWorkspace(context.Background(), domain.LocalTaskLinkWorkspaceParams{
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

func TestService_MutatesStableTagIDsAndReportsMerges(t *testing.T) {
	deps, _, _ := testServiceDeps(t)
	service := domain.NewService(deps)
	firstValue, err := service.CreateTag(context.Background(), domain.LocalTaskCreateTagParams{Name: "First"})
	if err != nil {
		t.Fatalf("CreateTag first: %v", err)
	}
	first := firstValue
	secondValue, err := service.CreateTag(context.Background(), domain.LocalTaskCreateTagParams{Name: "Second"})
	if err != nil {
		t.Fatalf("CreateTag second: %v", err)
	}
	second := secondValue

	renamedValue, err := service.RenameTag(
		context.Background(),
		domain.LocalTaskRenameTagParams{ID: second.ID, Name: "First"},
	)
	if err != nil {
		t.Fatalf("RenameTag merge: %v", err)
	}
	renamed := renamedValue
	if renamed.Tag.ID != first.ID || renamed.RemovedTagID == nil || *renamed.RemovedTagID != second.ID {
		t.Fatalf("RenameTag response = %#v", renamed)
	}

	deletedValue, err := service.DeleteTag(context.Background(), domain.LocalTaskDeleteTagParams{ID: first.ID})
	if err != nil {
		t.Fatalf("DeleteTag: %v", err)
	}
	if deleted := deletedValue; deleted.DeletedTagID != first.ID {
		t.Fatalf("DeleteTag response = %#v", deleted)
	}
	if _, err := service.DeleteTag(
		context.Background(),
		domain.LocalTaskDeleteTagParams{ID: second.ID},
	); !errors.Is(
		err,
		domain.ErrTagNotFound,
	) {
		t.Fatalf("DeleteTag stale ID error = %v, want tag not found", err)
	}
	if _, err := service.RenameTag(
		context.Background(),
		domain.LocalTaskRenameTagParams{ID: second.ID, Name: "Renamed"},
	); !errors.Is(
		err,
		domain.ErrTagNotFound,
	) {
		t.Fatalf("RenameTag stale ID error = %v, want tag not found", err)
	}
	blue := "#3B82F6"
	if _, err := service.UpdateTagColor(
		context.Background(),
		domain.LocalTaskUpdateTagColorParams{ID: second.ID, Color: &blue},
	); !errors.Is(
		err,
		domain.ErrTagNotFound,
	) {
		t.Fatalf("UpdateTagColor stale ID error = %v, want tag not found", err)
	}
}

func TestService_TagMutationsRejectInvalidParameters(t *testing.T) {
	deps, _, _ := testServiceDeps(t)
	service := domain.NewService(deps)
	if _, err := service.CreateTag(
		context.Background(),
		domain.LocalTaskCreateTagParams{Name: " "},
	); !errors.Is(
		err,
		domain.ErrInvalidTask,
	) {
		t.Fatalf("CreateTag invalid name error = %v, want invalid task", err)
	}
	for _, id := range []string{"", " tag-1 ", "\t"} {
		if _, err := service.RenameTag(
			context.Background(),
			domain.LocalTaskRenameTagParams{ID: id, Name: "Name"},
		); !errors.Is(
			err,
			domain.ErrInvalidTag,
		) {
			t.Fatalf("RenameTag invalid ID %q error = %v, want invalid tag", id, err)
		}
		if _, err := service.DeleteTag(
			context.Background(),
			domain.LocalTaskDeleteTagParams{ID: id},
		); !errors.Is(
			err,
			domain.ErrInvalidTag,
		) {
			t.Fatalf("DeleteTag invalid ID %q error = %v, want invalid tag", id, err)
		}
		blue := "#3B82F6"
		if _, err := service.UpdateTagColor(
			context.Background(),
			domain.LocalTaskUpdateTagColorParams{ID: id, Color: &blue},
		); !errors.Is(
			err,
			domain.ErrInvalidTag,
		) {
			t.Fatalf("UpdateTagColor invalid ID %q error = %v, want invalid tag", id, err)
		}
	}
}

func TestService_UpdateTagColorRejectsMixedSelectors(t *testing.T) {
	deps, _, _ := testServiceDeps(t)
	blue := "#3B82F6"

	service := domain.NewService(deps)
	_, err := service.UpdateTagColor(context.Background(), domain.LocalTaskUpdateTagColorParams{
		ID: "tag-1", Tag: "stale", Color: &blue,
	})
	if !errors.Is(err, domain.ErrInvalidTag) {
		t.Fatalf("UpdateTagColor error = %v, want invalid tag", err)
	}
}
