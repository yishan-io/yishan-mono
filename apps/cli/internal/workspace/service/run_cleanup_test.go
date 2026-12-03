package service

import (
	"context"
	"errors"
	"os"
	"path/filepath"
	"sync/atomic"
	"testing"
	eventbus "yishan/apps/cli/internal/events"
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
		Status:    workspace.StatusClosing,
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

func TestCleanUp_FinishesOnceAfterFailure(t *testing.T) {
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
			if _, found := svc.deps.Registry.Get(request.WorkspaceID); found {
				t.Error("failed cleanup reopened the workspace")
			}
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
	svc.runCleanup(ctx, failed)
	if aborts != 1 || commits != 0 || refreshes != 1 || usage.lists.Load() != 1 || usage.clears != 0 {
		t.Fatalf(
			"unexpected failed retry side effects: abort %d commit %d refresh %d usage %+v",
			aborts,
			commits,
			refreshes,
			usage,
		)
	}
	assertRetryPending(t, svc)
	if _, err := svc.cleanUp(ctx, request); err != nil {
		t.Fatal(err)
	}
	if aborts != 1 || commits != 1 || refreshes != 2 || usage.lists.Load() != 1 || usage.clears != 1 {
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

func TestSummarizeClosingAgents_OnlyClaimantRunsSideEffect(t *testing.T) {
	svc, _, request := newRetryFixture(t, t.TempDir())
	usage := &retryAgentUsage{}
	svc.deps.Usage = usage
	errs := make(chan error, 2)
	for range 2 {
		go func() {
			errs <- svc.summarizeClosingAgents(context.Background(), request)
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

func TestCleanUp_PersistedWorkspaceWithoutHydratedRuntime(t *testing.T) {
	database := openMigratedTestDB(t)
	svc := newBehaviorHandler(t, nil, "node-1", database)
	store := workspacestore.NewWorkspaces(database)
	workspaceID := "persisted-only"
	path := t.TempDir()
	if err := store.Create(context.Background(), &workspace.Record{
		ID: workspaceID, Kind: workspace.KindWorktree, Status: "active",
		LocalPath: path,
	}); err != nil {
		t.Fatalf("create persisted workspace: %v", err)
	}

	// Startup retries can run before this persisted workspace is hydrated.
	svc.deps.Registry = nil
	if _, err := svc.cleanUp(context.Background(), workspacestore.PendingCleanup{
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

func TestCleanUp_StopFailureKeepsWorktreeAndDoesNotReopen(t *testing.T) {
	path := createRetryWorktree(t)
	svc, store, request := newRetryFixture(t, path)
	stopErr := errors.New("stop failed")
	aborts := 0
	svc.SetAgentCleanupLifecycle(func(context.Context, string) (AgentCleanup, error) {
		return testAgentCleanup{
			abort: func() { aborts++ }, commit: func() { t.Error("must not commit when stop fails") },
		}, stopErr
	})
	svc.runCleanup(context.Background(), request)

	if _, err := os.Stat(path); err != nil || aborts != 1 {
		t.Fatalf("stop failure did not keep the worktree: stat %v, aborts %d", err, aborts)
	}
	row, err := store.Get(context.Background(), request.WorkspaceID)
	if err != nil || row.Status != workspace.StatusClosing {
		t.Fatalf("workspace status = %q, %v, want closing", row.Status, err)
	}
	if _, found := svc.deps.Registry.Get(request.WorkspaceID); found {
		t.Fatal("failed cleanup reopened the workspace")
	}
}

func TestCleanUp_RunsPostHookOnce(t *testing.T) {
	path := createRetryWorktree(t)
	svc, _, request := newRetryFixture(t, path)
	log := filepath.Join(t.TempDir(), "hook.log")
	request.PostHook = "echo ran >> '" + log + "' && touch untracked && exit 1"
	if err := svc.deps.CleanupStore.Add(request); err != nil {
		t.Fatal(err)
	}
	// The untracked file makes git refuse an unforced removal, so both fail.
	svc.runCleanup(context.Background(), request)
	svc.retryPendingCleanups(context.Background())

	items, err := svc.deps.CleanupStore.List()
	if err != nil || len(items) != 1 || items[0].Attempts != 2 {
		t.Fatalf("pending cleanups = %+v, %v, want one after two attempts", items, err)
	}
	if output, err := os.ReadFile(log); err != nil || string(output) != "ran\n" {
		t.Fatalf("post hook output = %q, %v, want one run", output, err)
	}
}

func TestCleanUp_KeepsWorkspaceThatReusedThePath(t *testing.T) {
	path := createRetryWorktree(t)
	svc, _, request := newRetryFixture(t, path)
	svc.deps.Registry.Remove(request.WorkspaceID)
	if _, err := svc.Open(workspace.OpenRequest{ID: "new", Path: path}); err != nil {
		t.Fatal(err)
	}
	svc.runCleanup(context.Background(), request)

	if _, err := os.Stat(path); err != nil {
		t.Fatalf("cleanup removed the new workspace: %v", err)
	}
	if items, err := svc.deps.CleanupStore.List(); err != nil || len(items) != 0 {
		t.Fatalf("cleanup still queued: %+v, %v", items, err)
	}
}

func TestRunCleanup_SkipsWorkspaceAlreadyInCleanup(t *testing.T) {
	svc, _, request := newRetryFixture(t, t.TempDir())
	if !svc.claimCleanup(request.WorkspaceID) {
		t.Fatal("first claim failed")
	}
	svc.SetAgentCleanupLifecycle(func(context.Context, string) (AgentCleanup, error) {
		t.Error("second cleanup ran")
		return nil, nil
	})
	svc.runCleanup(context.Background(), request)
}

func TestRunCleanup_ReportsOnlyTheFirstFailure(t *testing.T) {
	path := createRetryWorktree(t)
	if err := os.WriteFile(filepath.Join(path, "untracked"), nil, 0o600); err != nil {
		t.Fatal(err) // git refuses to remove the worktree without force
	}
	svc, _, request := newRetryFixture(t, path)
	svc.deps.Events = eventbus.NewHub()
	subscriptionID, events := svc.deps.Events.Subscribe()
	defer svc.deps.Events.Unsubscribe(subscriptionID)

	svc.runCleanup(context.Background(), request)
	svc.retryPendingCleanups(context.Background())

	event := <-events
	failed, ok := event.Payload.(workspace.CleanupFailedEvent)
	if !ok || event.Topic != eventbus.TopicWorkspaceCleanupFailed || !failed.WillRetry ||
		failed.WorkspaceName != filepath.Base(path) || failed.Message == "" {
		t.Fatalf("event = %+v, want the cleanup failure", event)
	}
	select {
	case extra := <-events:
		t.Fatalf("retry published %+v", extra)
	default:
	}
}
