package service

import (
	"context"
	"errors"
	"os"
	"path/filepath"
	"strings"
	"sync/atomic"
	"testing"
	"yishan/apps/cli/internal/files/watch"
	"yishan/apps/cli/internal/git"
	"yishan/apps/cli/internal/memory"
	"yishan/apps/cli/internal/workspace"
	"yishan/apps/cli/internal/workspace/instance"
	workspacestore "yishan/apps/cli/internal/workspace/store"
)

func newRetryFixture(
	t *testing.T,
	path string,
) (*Service, *workspacestore.Workspaces, workspacestore.PendingCleanup) {
	t.Helper()
	db := openMigratedTestDB(t)
	store := workspacestore.NewWorkspaces(db)
	ctx := context.Background()
	request := workspacestore.PendingCleanup{WorkspaceID: "ws", Path: path}
	if err := store.Create(ctx, &workspace.Record{
		ID:        request.WorkspaceID,
		LocalPath: path,
		Kind:      workspace.KindWorktree,
		Status:    workspace.StatusActive,
		State:     workspace.StateActive,
	}); err != nil {
		t.Fatal(err)
	}
	registry := instance.NewRegistry()
	registry.Open(workspace.Workspace{
		ID: request.WorkspaceID, Path: path, State: workspace.StateActive, Kind: workspace.KindWorktree,
	})
	watchers := watch.New(watch.Config{Git: git.NewClient(), LinkName: workspace.ContextLinkName})
	t.Cleanup(watchers.Close)
	svc := New(
		Deps{WorkspaceStore: workspacestore.NewWorkspaces(db), CleanupStore: workspacestore.NewCleanups(db),
			Registry: registry, Watchers: watchers, Memory: &memory.Service{}, Usage: &retryAgentUsage{},
		},
	)
	if err := svc.deps.CleanupStore.Add(request); err != nil {
		t.Fatal(err)
	}
	return svc, store, request
}

type retryAgentUsage struct {
	lists  atomic.Int32
	clears int
}

func (u *retryAgentUsage) List(string) []string { u.lists.Add(1); return []string{"pi"} }
func (u *retryAgentUsage) Clear(string)         { u.clears++ }

func TestRetryClose_FinalizesOnceAfterFailure(t *testing.T) {
	root, path := t.TempDir(), filepath.Join(t.TempDir(), "worktree")
	initTestGitRepoWithCommit(t, root)
	runGitCmd(t, root, "worktree", "add", "-b", "retry-test", path)
	svc, store, request := newRetryFixture(t, path)
	usage := &retryAgentUsage{}
	svc.deps.Usage = usage
	var aborts, commits, refreshes int
	svc.deps.WorkspaceAvailabilityChanged = func() { refreshes++ }
	svc.SetAgentCleanupLifecycle(func(context.Context, string) (AgentCleanup, error) {
		return testAgentCleanup{abort: func() {
			aborts++
			assertRetryRuntime(t, svc, request, workspace.StateActive, true)
		}, commit: func() {
			commits++
			if _, found := svc.deps.Registry.Get(request.WorkspaceID); found {
				t.Error("runtime still registered at agent commit")
			}
			if _, err := os.Stat(path); !os.IsNotExist(err) {
				t.Errorf("worktree not removed before agent commit: %v", err)
			}
		}}, nil
	})
	failed := request
	failed.Path += "\x00" // Stat must fail before teardown, leaving the real worktree intact.
	ctx := context.Background()
	if err := svc.RetryClose(ctx, failed); err == nil {
		t.Fatal("retry with invalid path succeeded")
	}
	if aborts != 1 || commits != 0 || refreshes != 0 || usage.lists.Load() != 1 || usage.clears != 0 {
		t.Fatalf(
			"unexpected failed retry side effects: abort %d commit %d refresh %d usage %+v",
			aborts,
			commits,
			refreshes,
			usage,
		)
	}
	assertRetryPending(t, svc)
	if err := svc.RetryClose(ctx, request); err != nil {
		t.Fatal(err)
	}
	if aborts != 1 || commits != 1 || refreshes != 1 || usage.lists.Load() != 1 || usage.clears != 1 {
		t.Fatalf(
			"unexpected successful retry side effects: abort %d commit %d refresh %d usage %+v",
			aborts,
			commits,
			refreshes,
			usage,
		)
	}
	row, err := store.Get(ctx, request.WorkspaceID)
	if err != nil || row.Status != workspace.StatusClosed {
		t.Fatalf("workspace not marked closed: %q, %v", row.Status, err)
	}
	if pending, err := svc.deps.CleanupStore.List(); err != nil || len(pending) != 0 {
		t.Fatalf("cleanup still pending: %+v, %v", pending, err)
	}
}

func assertRetryPending(t *testing.T, svc *Service) {
	t.Helper()
	pending, err := svc.deps.CleanupStore.List()
	if err != nil || len(pending) != 1 || !pending[0].AgentSummaryDone || pending[0].Attempts != 1 {
		t.Fatalf("failed retry must persist the summary claim and retry attempt: %+v, %v", pending, err)
	}
}

func assertRetryRuntime(
	t *testing.T,
	svc *Service,
	request workspacestore.PendingCleanup,
	state workspace.State,
	watching bool,
) {
	t.Helper()
	ws, found := svc.deps.Registry.Get(request.WorkspaceID)
	if !found || ws.State != state || svc.deps.Watchers.IsWatching(request.Path) != watching {
		t.Fatalf("runtime state = %s, found = %t, want %s and watching = %t", ws.State, found, state, watching)
	}
}

func TestRetryClose_RestoreFailureKeepsAgentCleanupBlocked(t *testing.T) {
	svc, _, request := newRetryFixture(t, t.TempDir()) // No .git, so watcher restoration fails.
	svc.SetAgentCleanupLifecycle(func(context.Context, string) (AgentCleanup, error) {
		return testAgentCleanup{abort: func() { t.Error("must not abort if restoration fails") },
			commit: func() { t.Error("must not commit on failure") }}, nil
	})
	failed := request
	failed.Path += "\x00"
	if err := svc.RetryClose(context.Background(), failed); err == nil ||
		!strings.Contains(err.Error(), "restore retry workspace watchers") {
		t.Fatalf("expected watcher restore failure, got %v", err)
	}
	assertRetryRuntime(t, svc, request, workspace.StateClosing, false)
}

func TestSummarizeCloseAgents_OnlyClaimantRunsSideEffect(t *testing.T) {
	svc, _, request := newRetryFixture(t, t.TempDir())
	usage := &retryAgentUsage{}
	svc.deps.Usage = usage
	errs := make(chan error, 2)
	for range 2 {
		go func() {
			errs <- svc.summarizeCloseAgents(workspace.CloseCommand{WorkspaceID: request.WorkspaceID}, false)
		}()
	}
	for range 2 {
		if err := <-errs; err != nil {
			t.Fatal(err)
		}
	}
	if calls := usage.lists.Load(); calls != 1 {
		t.Fatalf("summary paths called %d times, want one claimant", calls)
	}
}

func TestRetryClose_StopFailureRetainsWorktreeAndReopensAdmissionAfterRestore(t *testing.T) {
	path := t.TempDir()
	initTestGitRepoWithCommit(t, path)
	svc, _, request := newRetryFixture(t, path)
	stopErr := errors.New("stop failed")
	aborts := 0
	svc.SetAgentCleanupLifecycle(func(context.Context, string) (AgentCleanup, error) {
		assertRetryRuntime(t, svc, request, workspace.StateClosing, false)
		return testAgentCleanup{abort: func() {
			aborts++
			assertRetryRuntime(t, svc, request, workspace.StateActive, true)
		}, commit: func() { t.Error("must not commit when stop fails") }}, stopErr
	})
	if err := svc.RetryClose(context.Background(), request); !errors.Is(err, stopErr) {
		t.Fatalf("retry error = %v, want %v", err, stopErr)
	}
	if _, err := os.Stat(path); err != nil || aborts != 1 {
		t.Fatalf("stop failure did not retain worktree or reopen admission: stat %v, aborts %d", err, aborts)
	}
}

func TestRetryClose_PersistedWorkspaceWithoutHydratedRuntime(t *testing.T) {
	database := openMigratedTestDB(t)
	svc := newBehaviorHandler(t, nil, "node-1", database)
	store := workspacestore.NewWorkspaces(database)
	workspaceID := "persisted-only"
	path := t.TempDir()
	if err := store.Create(context.Background(), &workspace.Record{
		ID: workspaceID, Kind: workspace.KindWorktree, Status: "active",
		LocalPath: path, State: workspace.StateActive,
	}); err != nil {
		t.Fatalf("create persisted workspace: %v", err)
	}

	// Startup retries can run before this persisted workspace is hydrated.
	svc.deps.Registry = nil
	if err := svc.RetryClose(context.Background(), workspacestore.PendingCleanup{
		WorkspaceID: workspaceID,
		Path:        path,
	}); err != nil {
		t.Fatalf("retry persisted cleanup without runtime: %v", err)
	}

	persisted, err := store.Get(context.Background(), workspaceID)
	if err != nil {
		t.Fatalf("get closed workspace: %v", err)
	}
	if persisted.Status != workspace.StatusClosed {
		t.Fatalf("persisted status = %q, want %q", persisted.Status, workspace.StatusClosed)
	}
}
