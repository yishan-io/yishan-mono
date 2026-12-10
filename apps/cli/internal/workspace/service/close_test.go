package service

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"net/http/httptest"
	"reflect"
	"strings"
	"sync"
	"testing"
	"time"
	"yishan/apps/cli/internal/account"
	domainlocaltask "yishan/apps/cli/internal/localtask"
	localtaskstore "yishan/apps/cli/internal/localtask/store"
	"yishan/apps/cli/internal/platform/config"
	"yishan/apps/cli/internal/platform/sqlite"
	"yishan/apps/cli/internal/project"
	"yishan/apps/cli/internal/rpc"
	"yishan/apps/cli/internal/workspace"
	workspacestore "yishan/apps/cli/internal/workspace/store"
)

// TestCloseWorkspaceLocally_MakesNoRemoteCallsOnTeardownFailure verifies that
// a close, even a failing one, never writes a workspace record to api-service:
// workspace records are local only.
func TestCloseWorkspaceLocally_MakesNoRemoteCallsOnTeardownFailure(t *testing.T) {
	var callsMu sync.Mutex
	var calls []string
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		body, _ := io.ReadAll(r.Body)
		callsMu.Lock()
		calls = append(calls, r.Method+" "+r.URL.Path+" "+string(body))
		callsMu.Unlock()
		_, _ = w.Write(
			[]byte(
				`{"workspace":{"id":"ws-1","projectId":"project-1","userId":"user-1","nodeId":"node-1","kind":"worktree","status":"closing","branch":"feature-a","sourceBranch":"main","localPath":"/tmp/ws","createdAt":"2026-01-01T00:00:00.000Z","updatedAt":"2026-01-01T00:00:00.000Z"}}`,
			),
		)
	}))
	defer server.Close()

	runtime := account.New(&config.Config{API: config.APIConfig{BaseURL: server.URL, Token: "test-token"}})
	handler := newTestService(t, runtime, "node-1")

	database, err := sqlite.Open(t.TempDir())
	if err != nil {
		t.Fatalf("open database: %v", err)
	}
	t.Cleanup(func() { _ = database.Close() })
	if err := sqlite.Migrate(database); err != nil {
		t.Fatalf("migrate database: %v", err)
	}
	// The local row exists (so the failure revert can resolve the worktree
	// path), but the workspace is NOT registered in the manager, so the local
	// teardown (manager.CloseWorkspace) fails.
	if err := workspacestore.NewWorkspaces(database).Create(context.Background(), &workspace.Record{
		ID: "ws-1", ProjectID: "project-1", NodeID: "node-1",
		Kind: workspace.KindWorktree, Status: "active", LocalPath: "/tmp/ws",
	}); err != nil {
		t.Fatalf("create workspace: %v", err)
	}
	handler.setTestDatabase(database)

	if err := closeAndCleanUp(handler, workspace.CloseCommand{
		WorkspaceID: "ws-1",
	}); err == nil {
		t.Fatalf("expected close failure (workspace not registered in manager)")
	}

	server.Close() // waits for in-flight handlers before calls is read
	callsMu.Lock()
	defer callsMu.Unlock()
	if len(calls) != 0 {
		t.Fatalf("workspace records are local; expected no api-service calls, got %v", calls)
	}
}

func TestWorkspaceClose_LocalNode_TakesLocalClosePath(t *testing.T) {
	s := newCloseRoutingTestHandler(t, "node-1")
	params, err := json.Marshal(workspace.CloseCommand{
		WorkspaceID: "ws-1",
	})
	if err != nil {
		t.Fatalf("marshal: %v", err)
	}
	_, err = s.callRPCForTest(context.Background(), rpc.MethodWorkspaceClose, params)
	// The workspace row is persisted but not registered in the local manager,
	// so the local close path fails with the manager's not-found error rather
	// than a relay-routing error, and the persisted row stays untouched.
	if err == nil || !strings.Contains(err.Error(), "workspace not found") ||
		strings.Contains(err.Error(), "relay not connected") {
		t.Fatalf("expected local close failure (workspace not found), got err=%v", err)
	}
	row, getErr := workspacestore.NewWorkspaces(s.testDatabase()).Get(context.Background(), "ws-1")
	if getErr != nil {
		t.Fatalf("get persisted workspace: %v", getErr)
	}
	if row.Status != "active" {
		t.Fatalf("persisted status = %q, want active after failed local close", row.Status)
	}
}

func TestCloseLocalNode_RemovesWorkspaceAndPublishesSnapshot(t *testing.T) {
	var recorder apiCallRecorder
	apiServer := newWorkspaceAPIStub(t, &recorder)
	database := openMigratedTestDB(t)
	s := newBehaviorHandler(t, apiConfiguredRuntime(apiServer), "node-1", database)
	subscriptionID, eventCh := s.deps.Events.Subscribe()
	defer s.deps.Events.Unsubscribe(subscriptionID)

	path := t.TempDir() // plain dir: no git teardown needed, close succeeds fast
	openLocalWorkspace(t, s, "ws-close-1", path)
	store := workspacestore.NewWorkspaces(database)
	if err := store.Create(context.Background(), &workspace.Record{
		ID: "ws-close-1", ProjectID: "project-1", NodeID: "node-1",
		Kind: workspace.KindWorktree, Status: "active", LocalPath: path,
		State: workspace.StateActive,
	}); err != nil {
		t.Fatalf("create persisted workspace: %v", err)
	}

	raw, err := json.Marshal(map[string]any{
		"workspaceId": "ws-close-1", "removeBranch": true,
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
	waitForCleanup(t, s)

	// Workspace records are local only: api-service is never told.
	if statuses := recorder.closeStatuses(); len(statuses) != 0 {
		t.Fatalf("expected no api-service close, got %v", statuses)
	}

	if _, ok := s.deps.Registry.Get("ws-close-1"); ok {
		t.Fatal("expected workspace removed from manager after close")
	}

	// Close tells the desktop once, so a close by an agent or the CLI leaves its lists too.
	assertTopicSequence(t, collectFor(t, eventCh, 500*time.Millisecond), []string{"workspace.snapshot.changed"})
}

func waitForCleanup(t *testing.T, s *Service) {
	t.Helper()
	deadline := time.Now().Add(5 * time.Second)
	for {
		items, err := s.deps.CleanupStore.List()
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

func TestAcceptClose_HidesWorkspaceAndUnlinksBeforeCleanup(t *testing.T) {
	database := openMigratedTestDB(t)
	taskRepository := localtaskstore.NewTasks(database)
	createLinkedCloseTask(t, taskRepository, database, "ws-accept")
	s := newBehaviorHandler(t, nil, "node-1", database)
	localTaskSvc := domainlocaltask.NewService(domainlocaltask.Deps{TaskStore: taskRepository})
	s.deps.UnlinkLocalTaskWorkspace = localTaskSvc.UnlinkWorkspaceAssociations
	path := t.TempDir()
	openLocalWorkspace(t, s, "ws-accept", path)

	if _, err := s.acceptClose(context.Background(), workspace.CloseCommand{WorkspaceID: "ws-accept"}); err != nil {
		t.Fatalf("accept close: %v", err)
	}

	row, err := s.deps.WorkspaceStore.Get(context.Background(), "ws-accept")
	if err != nil || row.Status != workspace.StatusClosed {
		t.Fatalf("workspace status = %q, %v, want closed", row.Status, err)
	}
	task, err := taskRepository.Get(context.Background(), "task-1")
	if err != nil || task.HasActiveWorkspace {
		t.Fatalf("Local Task still has its workspace: %t, %v", task.HasActiveWorkspace, err)
	}
	if items, err := s.deps.CleanupStore.List(); err != nil || len(items) != 1 {
		t.Fatalf("queued cleanups = %+v, %v, want one", items, err)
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
	return closeAndCleanUp(s, workspace.CloseCommand{WorkspaceID: workspaceID})
}

func assertSuccessfulCloseUnlinksLocalTaskWorkspace(t *testing.T, closeWorkspace func(*Service, string) error) {
	t.Helper()
	database := openMigratedTestDB(t)
	workspaceID := "ws-task-close"
	taskRepository := localtaskstore.NewTasks(database)
	createLinkedCloseTask(t, taskRepository, database, workspaceID)
	s := newBehaviorHandler(t, nil, "node-1", database)
	localTaskSvc := domainlocaltask.NewService(domainlocaltask.Deps{TaskStore: taskRepository})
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
	taskRepository *localtaskstore.Tasks,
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
	workspaceStore := workspacestore.NewWorkspaces(database)
	workspaceRow := &workspace.Record{
		ID:     workspaceID,
		NodeID: "node-1",
		Kind:   workspace.KindWorktree,
		Status: "active",
		State:  workspace.StateActive,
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
	s.SetAgentCleanupLifecycle(func(context.Context, string) (AgentCleanup, error) {
		calls = append(calls, "begin")
		return testAgentCleanup{
			abort:  func() { calls = append(calls, "abort") },
			commit: func() { calls = append(calls, "commit") },
		}, nil
	})
	if err := closeAndCleanUp(s, workspace.CloseCommand{WorkspaceID: "ws-agent-close"}); err != nil {
		t.Fatalf("close local: %v", err)
	}
	if want := []string{"begin", "commit"}; !reflect.DeepEqual(calls, want) {
		t.Fatalf("agent cleanup lifecycle = %v, want %v", calls, want)
	}
}

func TestAcceptClose_QueuesTheProjectsPostScript(t *testing.T) {
	s := newBehaviorHandler(t, nil, "node-1", openMigratedTestDB(t))
	s.deps.Project = func(_ context.Context, projectID string) (project.Project, bool, error) {
		return project.Project{ID: projectID, PostScript: " make clean "}, projectID == "project-1", nil
	}
	for projectID, want := range map[string]string{"project-1": "make clean", "deleted-project": "", "": ""} {
		id := "ws-" + projectID
		s.deps.Registry.Open(workspace.Workspace{
			ID: id, Path: t.TempDir(), ProjectID: projectID, State: workspace.StateActive,
		})
		item, err := s.acceptClose(context.Background(), workspace.CloseCommand{WorkspaceID: id})
		if err != nil {
			t.Fatal(err)
		}
		if item.PostHook != want {
			t.Errorf("post hook of %q = %q, want %q", projectID, item.PostHook, want)
		}
	}
}

func TestAcceptClose_ChangesNothingWhenTheProjectCannotBeRead(t *testing.T) {
	s := newBehaviorHandler(t, nil, "node-1", openMigratedTestDB(t))
	s.deps.Project = func(context.Context, string) (project.Project, bool, error) {
		return project.Project{}, false, errors.New("database is locked")
	}
	s.deps.Registry.Open(workspace.Workspace{ID: "ws", Path: t.TempDir(), ProjectID: "project-1"})
	if _, err := s.acceptClose(context.Background(), workspace.CloseCommand{WorkspaceID: "ws"}); err == nil {
		t.Fatal("expected the close to be refused")
	}
	if items, err := s.deps.CleanupStore.List(); err != nil || len(items) != 0 {
		t.Fatalf("queued cleanups = %+v, %v, want none", items, err)
	}
}

func TestAcceptClose_RemovesTheRecordedBranch(t *testing.T) {
	s := newBehaviorHandler(t, nil, "node-1", openMigratedTestDB(t))
	path := t.TempDir()
	branch := "feature"
	openLocalWorkspace(t, s, "ws", path)
	if err := s.deps.WorkspaceStore.Create(context.Background(), &workspace.Record{
		ID: "ws", ProjectID: "project-1", NodeID: "node-1", Kind: workspace.KindWorktree,
		Status: workspace.StatusActive, Branch: &branch, LocalPath: path,
	}); err != nil {
		t.Fatal(err)
	}
	item, err := s.acceptClose(context.Background(), workspace.CloseCommand{WorkspaceID: "ws", RemoveBranch: true})
	if err != nil {
		t.Fatal(err)
	}
	if item.Branch != "feature" || !item.RemoveBranch {
		t.Fatalf("cleanup = %+v, want branch feature removed", item)
	}
}

func TestAcceptClose_RefusesTheProjectsOwnCheckout(t *testing.T) {
	s := newBehaviorHandler(t, nil, "node-1", openMigratedTestDB(t))
	path := t.TempDir()
	openLocalWorkspace(t, s, "main", path)
	if err := s.deps.WorkspaceStore.Create(context.Background(), &workspace.Record{
		ID: "main", ProjectID: "project-1", NodeID: "node-1", Kind: workspace.KindPrimary,
		Status: workspace.StatusActive, LocalPath: path,
	}); err != nil {
		t.Fatal(err)
	}
	_, err := s.acceptClose(context.Background(), workspace.CloseCommand{WorkspaceID: "main", ForceWorktree: true})
	if got := rpc.MapError(err); got == nil || got.Code != rpc.CodeInvalidParams {
		t.Fatalf("closing the primary workspace: error = %#v, want invalid params", got)
	}
	if items, err := s.deps.CleanupStore.List(); err != nil || len(items) != 0 {
		t.Fatalf("queued cleanups = %+v, %v, want none", items, err)
	}
}
