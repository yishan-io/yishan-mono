package store

import (
	"context"
	"database/sql"
	"errors"
	"testing"

	"yishan/apps/cli/internal/platform/sqlite"
	"yishan/apps/cli/internal/workspace"
)

func openCleanupStoreTestDB(t *testing.T) *sql.DB {
	t.Helper()
	database, err := sqlite.Open(t.TempDir())
	if err != nil {
		t.Fatalf("open database: %v", err)
	}
	t.Cleanup(func() { _ = database.Close() })
	if err := sqlite.Migrate(database); err != nil {
		t.Fatalf("migrate database: %v", err)
	}
	return database
}

func TestCleanups_AddListRemove(t *testing.T) {
	database := openCleanupStoreTestDB(t)
	store := NewCleanups(database)

	item := PendingCleanup{
		WorkspaceID:   "workspace-1",
		Path:          "/tmp/ws-1",
		Branch:        "feat/x",
		RemoveBranch:  true,
		ForceWorktree: true,
		PostHook:      "hook",
	}
	if err := store.Add(item); err != nil {
		t.Fatalf("add: %v", err)
	}

	items, err := store.List()
	if err != nil {
		t.Fatalf("list: %v", err)
	}
	if len(items) != 1 {
		t.Fatalf("expected 1 item, got %d", len(items))
	}
	got := items[0]
	if got.WorkspaceID != item.WorkspaceID || got.Path != item.Path || got.Branch != item.Branch {
		t.Fatalf("unexpected item: %+v", got)
	}
	if !got.RemoveBranch || !got.ForceWorktree || got.PostHook != "hook" {
		t.Fatalf("expected booleans/hook preserved, got %+v", got)
	}
	if got.CreatedAt == "" || got.UpdatedAt == "" {
		t.Fatalf("expected timestamps set, got %+v", got)
	}

	if err := store.Remove(item.WorkspaceID); err != nil {
		t.Fatalf("remove: %v", err)
	}
	items, err = store.List()
	if err != nil {
		t.Fatalf("list after remove: %v", err)
	}
	if len(items) != 0 {
		t.Fatalf("expected 0 items after remove, got %d", len(items))
	}
}

func TestCleanups_AddPreservesRetryHistory(t *testing.T) {
	database := openCleanupStoreTestDB(t)
	store := NewCleanups(database)

	if err := store.Add(PendingCleanup{WorkspaceID: "workspace-1", Path: "/tmp/ws-1"}); err != nil {
		t.Fatalf("first add: %v", err)
	}
	if err := store.MarkFailure("workspace-1", errors.New("boom")); err != nil {
		t.Fatalf("mark failure: %v", err)
	}

	// Re-adding the same workspace must preserve attempts and last_error.
	if err := store.Add(
		PendingCleanup{WorkspaceID: "workspace-1", Path: "/tmp/ws-1", Branch: "feat/y"},
	); err != nil {
		t.Fatalf("second add: %v", err)
	}
	items, err := store.List()
	if err != nil {
		t.Fatalf("list: %v", err)
	}
	if len(items) != 1 {
		t.Fatalf("expected 1 item, got %d", len(items))
	}
	if items[0].Attempts != 1 || items[0].LastError != "boom" {
		t.Fatalf("expected retry history preserved, got %+v", items[0])
	}
	if items[0].Branch != "feat/y" {
		t.Fatalf("expected updated branch, got %q", items[0].Branch)
	}
}

func TestCleanups_MarkFailureIncrementsAttempts(t *testing.T) {
	database := openCleanupStoreTestDB(t)
	store := NewCleanups(database)

	if err := store.Add(PendingCleanup{WorkspaceID: "workspace-1", Path: "/tmp/ws-1"}); err != nil {
		t.Fatalf("add: %v", err)
	}
	if err := store.MarkFailure("workspace-1", errors.New("first")); err != nil {
		t.Fatalf("first failure: %v", err)
	}
	if err := store.MarkFailure("workspace-1", errors.New("second")); err != nil {
		t.Fatalf("second failure: %v", err)
	}
	items, err := store.List()
	if err != nil {
		t.Fatalf("list: %v", err)
	}
	if items[0].Attempts != 2 || items[0].LastError != "second" {
		t.Fatalf("expected attempts=2 lastError=second, got %+v", items[0])
	}
}

func TestCleanups_ClaimAgentSummaryIsAtomicAndPersistent(t *testing.T) {
	profileDir := t.TempDir()
	database, err := sqlite.Open(profileDir)
	if err != nil {
		t.Fatalf("open database: %v", err)
	}
	if err := sqlite.Migrate(database); err != nil {
		t.Fatalf("migrate database: %v", err)
	}
	store := NewCleanups(database)
	if err := store.Add(PendingCleanup{WorkspaceID: "workspace-1", Path: "/tmp/ws-1"}); err != nil {
		t.Fatalf("add: %v", err)
	}

	secondStore := NewCleanups(database)
	claims := make(chan bool, 2)
	errs := make(chan error, 2)
	for _, concurrentStore := range []*Cleanups{store, secondStore} {
		go func(candidate *Cleanups) {
			claimed, claimErr := candidate.ClaimAgentSummary("workspace-1")
			claims <- claimed
			errs <- claimErr
		}(concurrentStore)
	}
	claimedCount := 0
	for range 2 {
		if claimErr := <-errs; claimErr != nil {
			t.Fatalf("claim agent summary: %v", claimErr)
		}
		if <-claims {
			claimedCount++
		}
	}
	if claimedCount != 1 {
		t.Fatalf("summary claims = %d, want exactly one", claimedCount)
	}
	if err := database.Close(); err != nil {
		t.Fatalf("close database: %v", err)
	}

	reloadedDatabase, err := sqlite.Open(profileDir)
	if err != nil {
		t.Fatalf("reopen database: %v", err)
	}
	defer reloadedDatabase.Close()
	reloadedStore := NewCleanups(reloadedDatabase)
	items, err := reloadedStore.List()
	if err != nil {
		t.Fatalf("list reloaded store: %v", err)
	}
	if len(items) != 1 || !items[0].AgentSummaryDone {
		t.Fatalf("reloaded cleanup = %+v, want persisted summary marker", items)
	}
	claimed, err := reloadedStore.ClaimAgentSummary("workspace-1")
	if err != nil {
		t.Fatalf("claim persisted marker: %v", err)
	}
	if claimed {
		t.Fatal("reloaded cleanup claimed summary twice")
	}
}

func TestCleanups_CloseMovesWorkspaceAndQueueTogether(t *testing.T) {
	ctx := context.Background()
	database := openCleanupStoreTestDB(t)
	cleanups, workspaces := NewCleanups(database), NewWorkspaces(database)
	if err := workspaces.Create(ctx, &workspace.Record{
		ID: "ws", NodeID: "node-1", Kind: workspace.KindWorktree, Status: workspace.StatusActive, LocalPath: "/tmp/ws",
	}); err != nil {
		t.Fatalf("create workspace: %v", err)
	}

	if err := cleanups.AcceptClose(
		ctx,
		PendingCleanup{WorkspaceID: "ws", Path: "/tmp/ws", PostHook: "hook"},
	); err != nil {
		t.Fatalf("accept close: %v", err)
	}
	assertCloseState(t, cleanups, workspaces, workspace.StatusClosing, 1)

	if err := cleanups.ClearPostHook(ctx, "ws"); err != nil {
		t.Fatalf("clear post hook: %v", err)
	}
	if items, err := cleanups.List(); err != nil || items[0].PostHook != "" {
		t.Fatalf("post hook still queued: %+v, %v", items, err)
	}

	if err := cleanups.FinishClose(ctx, "ws"); err != nil {
		t.Fatalf("finish close: %v", err)
	}
	assertCloseState(t, cleanups, workspaces, workspace.StatusClosed, 0)
}

func TestCleanups_FailedAcceptLeavesNothingQueued(t *testing.T) {
	ctx := context.Background()
	database := openCleanupStoreTestDB(t)
	cleanups := NewCleanups(database)
	if _, err := database.Exec(`CREATE TRIGGER block_closing BEFORE UPDATE ON workspaces
		BEGIN SELECT RAISE(ABORT, 'blocked'); END`); err != nil {
		t.Fatalf("create trigger: %v", err)
	}
	workspaces := NewWorkspaces(database)
	if err := workspaces.Create(ctx, &workspace.Record{
		ID: "ws", NodeID: "node-1", Kind: workspace.KindWorktree, Status: workspace.StatusActive, LocalPath: "/tmp/ws",
	}); err != nil {
		t.Fatalf("create workspace: %v", err)
	}

	if err := cleanups.AcceptClose(ctx, PendingCleanup{WorkspaceID: "ws", Path: "/tmp/ws"}); err == nil {
		t.Fatal("accept close succeeded")
	}
	assertCloseState(t, cleanups, workspaces, workspace.StatusActive, 0)
}

func assertCloseState(
	t *testing.T, cleanups *Cleanups, workspaces *Workspaces, status workspace.Status, queued int,
) {
	t.Helper()
	row, err := workspaces.Get(context.Background(), "ws")
	if err != nil || row.Status != status {
		t.Fatalf("workspace status = %q, %v, want %q", row.Status, err, status)
	}
	items, err := cleanups.List()
	if err != nil || len(items) != queued {
		t.Fatalf("queued cleanups = %+v, %v, want %d", items, err, queued)
	}
}
