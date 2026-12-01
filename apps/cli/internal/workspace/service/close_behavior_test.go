package service

import (
	"context"
	"database/sql"
	"encoding/json"
	"reflect"
	"testing"
	"time"
	domainlocaltask "yishan/apps/cli/internal/localtask"
	localtaskstore "yishan/apps/cli/internal/localtask/store"
	"yishan/apps/cli/internal/platform/sqlite"
	"yishan/apps/cli/internal/rpc"
	"yishan/apps/cli/internal/workspace"
	"yishan/apps/cli/internal/workspace/application"
)

// ============================= close =============================

func TestCloseLocalNode_RecordSequence(t *testing.T) {
	var recorder apiCallRecorder
	apiServer := newWorkspaceAPIStub(t, &recorder)
	database := openMigratedTestDB(t)
	s := newBehaviorHandler(t, apiConfiguredRuntime(apiServer), "node-1", database)
	subscriptionID, eventCh := s.deps.Events.Subscribe()
	defer s.deps.Events.Unsubscribe(subscriptionID)

	path := t.TempDir() // plain dir: no git teardown needed, close succeeds fast
	openLocalWorkspace(t, s, "ws-close-1", path)
	store := sqlite.NewWorkspaceStore(database)
	if err := store.Create(context.Background(), &sqlite.Workspace{
		ID: "ws-close-1", OrganizationID: "org-1", ProjectID: "project-1", NodeID: "node-1",
		Kind: string(workspace.KindWorktree), Status: "active", LocalPath: path,
		State: string(workspace.StateActive),
	}); err != nil {
		t.Fatalf("create persisted workspace: %v", err)
	}

	raw, err := json.Marshal(map[string]any{
		"workspaceId": "ws-close-1", "organizationId": "org-1", "projectId": "project-1", "removeBranch": true,
	})
	if err != nil {
		t.Fatalf("marshal close params: %v", err)
	}

	result, err := s.callRPCForTest(context.Background(), rpc.MethodWorkspaceClose, raw)
	if err != nil {
		t.Fatalf("handleWorkspaceClose: %v", err)
	}
	closeResult, ok := result.(rpc.WorkspaceCloseResult)
	if !ok || closeResult.WorkspaceID != "ws-close-1" {
		t.Fatalf("close result = %#v, want workspaceId ws-close-1", result)
	}
	if closeResult.Workspace.Status != "closed" {
		t.Fatalf("close result workspace entry = %#v, want status closed", closeResult.Workspace)
	}

	// Workspace records are local only: api-service is never told.
	if statuses := recorder.closeStatuses(); len(statuses) != 0 {
		t.Fatalf("expected no api-service close, got %v", statuses)
	}

	// Local record: SQLite row flipped to closed; runtime record removed.
	row, err := store.Get(context.Background(), "ws-close-1")
	if err != nil {
		t.Fatalf("get persisted workspace: %v", err)
	}
	if row.Status != "closed" {
		t.Fatalf("persisted status = %q, want closed", row.Status)
	}
	if _, ok := s.deps.Registry.Get("ws-close-1"); ok {
		t.Fatal("expected workspace removed from manager after close")
	}

	// Close publishes no frontend lifecycle events.
	if extra := lifecycleTopicNames(collectFor(t, eventCh, 500*time.Millisecond)); len(extra) != 0 {
		t.Fatalf("expected no lifecycle events on close, got %v", extra)
	}
}

func TestSuccessfulClose_UnlinksLocalTaskWorkspace(t *testing.T) {
	testCases := []struct {
		name  string
		close func(*Service, string) error
	}{
		{name: "local", close: closeLocalTaskWorkspace},
	}
	for _, testCase := range testCases {
		t.Run(testCase.name, func(t *testing.T) {
			assertSuccessfulCloseUnlinksLocalTaskWorkspace(t, testCase.close)
		})
	}
}

func closeLocalTaskWorkspace(s *Service, workspaceID string) error {
	_, err := s.app.CloseLocal(context.Background(), workspace.CloseCommand{WorkspaceID: workspaceID})
	return err
}

func assertSuccessfulCloseUnlinksLocalTaskWorkspace(t *testing.T, closeWorkspace func(*Service, string) error) {
	t.Helper()
	database := openMigratedTestDB(t)
	workspaceID := "ws-task-close"
	taskRepository := localtaskstore.NewLocalTaskStore(database)
	createLinkedCloseTask(t, taskRepository, database, workspaceID)
	s := newBehaviorHandler(t, nil, "node-1", database)
	localTaskSvc := domainlocaltask.NewService(domainlocaltask.Deps{Repository: taskRepository})
	s.deps.UnlinkLocalTaskWorkspace = localTaskSvc.UnlinkWorkspaceAssociations
	openLocalWorkspace(t, s, workspaceID, t.TempDir())

	if err := closeWorkspace(s, workspaceID); err != nil {
		t.Fatalf("close workspace: %v", err)
	}
	task, err := taskRepository.Get(context.Background(), "task-1")
	if err != nil {
		t.Fatalf("get Local Task: %v", err)
	}
	if task.HasActiveWorkspace {
		t.Fatal("successful close retained an active Local Task workspace association")
	}
}

func createLinkedCloseTask(
	t *testing.T,
	taskRepository *localtaskstore.LocalTaskStore,
	database *sql.DB,
	workspaceID string,
) {
	t.Helper()
	if _, err := taskRepository.Create(
		context.Background(),
		domainlocaltask.Task{
			ID:       "task-1",
			Title:    "Task",
			Status:   domainlocaltask.StatusNew,
			Priority: domainlocaltask.PriorityMedium,
		},
	); err != nil {
		t.Fatalf("create Local Task: %v", err)
	}
	workspaceStore := sqlite.NewWorkspaceStore(database)
	workspaceRow := &sqlite.Workspace{
		ID:     workspaceID,
		NodeID: "node-1",
		Kind:   string(workspace.KindWorktree),
		Status: "active",
		State:  string(workspace.StateActive),
	}
	if err := workspaceStore.Create(context.Background(), workspaceRow); err != nil {
		t.Fatalf("create local workspace: %v", err)
	}
	link := domainlocaltask.WorkspaceLink{
		LocalTaskID: "task-1",
		WorkspaceID: workspaceID,
		Status:      domainlocaltask.StatusProgressing,
	}
	if _, err := taskRepository.LinkWorkspace(context.Background(), link); err != nil {
		t.Fatalf("link Local Task workspace: %v", err)
	}
}

func TestCloseLocalNode_UsesAgentCleanupLifecycle(t *testing.T) {
	database := openMigratedTestDB(t)
	s := newBehaviorHandler(t, nil, "node-1", database)
	path := t.TempDir()
	openLocalWorkspace(t, s, "ws-agent-close", path)

	var calls []string
	s.SetAgentCleanupLifecycle(func(context.Context, string) (application.AgentCleanup, error) {
		calls = append(calls, "begin")
		return testAgentCleanup{
			abort:  func() { calls = append(calls, "abort") },
			commit: func() { calls = append(calls, "commit") },
		}, nil
	})
	if _, err := s.app.CloseLocal(
		context.Background(),
		workspace.CloseCommand{WorkspaceID: "ws-agent-close"},
	); err != nil {
		t.Fatalf("close local: %v", err)
	}
	if want := []string{"begin", "commit"}; !reflect.DeepEqual(calls, want) {
		t.Fatalf("agent cleanup lifecycle = %v, want %v", calls, want)
	}
}

type testAgentCleanup struct{ abort, commit func() }

func (c testAgentCleanup) Abort()  { c.abort() }
func (c testAgentCleanup) Commit() { c.commit() }
