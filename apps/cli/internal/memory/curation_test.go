package memory

import (
	"context"
	"errors"
	"os"
	"path/filepath"
	"testing"
	"time"

	"yishan/apps/cli/internal/memory/index"
)

func TestCurationScopesListUserProjectAndOrg(t *testing.T) {
	f := newServiceFixture(t)
	withWorkspaceSources(f)
	scopes := f.svc.CurationScopes(context.Background())
	if len(scopes) != 3 || scopes[0].Target.Scope != ScopeUser || scopes[1].Target.ProjectID != "p1" ||
		scopes[1].ContextRoot != f.contextRoot || scopes[2].Target.OrgID != "o1" || scopes[2].ContextRoot != "" {
		t.Fatalf("scopes = %+v", scopes)
	}
}

func TestTheBackgroundWorkLeavesAForeignContextRootAlone(t *testing.T) {
	f := newServiceFixture(t)
	withWorkspaceSources(f)
	f.svc.ownsRoot = func(string) bool { return false }
	ctx := context.Background()

	if scopes := f.svc.CurationScopes(ctx); len(scopes) != 1 || scopes[0].Target.Scope != ScopeUser {
		t.Fatalf("scopes = %+v, want the user scope only", scopes)
	}
	for _, actor := range []string{ActorExtraction, ActorCuration} {
		req := saveRequest(projectTarget, "Squash merge on main")
		req.Origin = Origin{Actor: actor, BatchID: NewBatchID()}
		if _, err := f.svc.Save(ctx, req); !errors.Is(err, ErrForeignContext) {
			t.Fatalf("%s save = %v, want ErrForeignContext", actor, err)
		}
	}
	if _, err := os.Stat(filepath.Join(f.contextRoot, "memory")); !os.IsNotExist(err) {
		t.Fatalf("the background work wrote into a foreign context root: %v", err)
	}
	// The user and the agents still write there.
	if _, err := f.svc.Save(ctx, saveRequest(projectTarget, "Merge commits on main")); err != nil {
		t.Fatal(err)
	}
}

func TestLatestChangeIgnoresTheCurationAndUndo(t *testing.T) {
	f := newServiceFixture(t)
	ctx := context.Background()
	dir := filepath.Join(f.contextRoot, "memory")
	if id, err := f.svc.LatestChange(ctx, dir); err != nil || id != 0 {
		t.Fatalf("empty scope: %d, %v", id, err)
	}
	if _, err := f.svc.Save(ctx, saveRequest(projectTarget, "Merge commits on main")); err != nil {
		t.Fatal(err)
	}
	userChange, _ := f.svc.LatestChange(ctx, dir)
	curation := Origin{Actor: ActorCuration, BatchID: NewBatchID()}
	req := saveRequest(projectTarget, "Squash merge on main")
	req.Origin = curation
	if _, err := f.svc.Save(ctx, req); err != nil {
		t.Fatal(err)
	}
	if _, err := f.svc.Undo(ctx, curation.BatchID); err != nil {
		t.Fatal(err)
	}
	if id, err := f.svc.LatestChange(ctx, dir); err != nil || id != userChange || id == 0 {
		t.Fatalf("latest = %d, want %d (%v)", id, userChange, err)
	}
}

func TestPruneHistoryDropsOldChanges(t *testing.T) {
	f := newServiceFixture(t)
	ctx := context.Background()
	if _, err := f.svc.Save(ctx, saveRequest(projectTarget, "Merge commits on main")); err != nil {
		t.Fatal(err)
	}
	if n, err := f.svc.PruneHistory(ctx, f.today.Add(-time.Hour)); err != nil || n != 0 {
		t.Fatalf("pruned a recent change: %d, %v", n, err)
	}
	if n, err := f.svc.PruneHistory(ctx, f.today.Add(time.Hour)); err != nil || n != 1 {
		t.Fatalf("pruned %d, %v", n, err)
	}
}

func TestArchivesAndTaskOutcomes(t *testing.T) {
	f := newServiceFixture(t)
	archive := filepath.Join(f.contextRoot, "archive")
	if err := os.MkdirAll(archive, 0o755); err != nil {
		t.Fatal(err)
	}
	for _, name := range []string{"b.md", "a.md", "notes.txt"} {
		if err := os.WriteFile(filepath.Join(archive, name), []byte("- fact"), 0o600); err != nil {
			t.Fatal(err)
		}
	}
	pending := f.svc.PendingArchives(f.contextRoot)
	if len(pending) != 2 || filepath.Base(pending[0]) != "a.md" {
		t.Fatalf("pending = %v", pending)
	}
	if err := f.svc.MarkArchiveDistilled(pending[0]); err != nil {
		t.Fatal(err)
	}
	if pending := f.svc.PendingArchives(f.contextRoot); len(pending) != 1 {
		t.Fatalf("after distilling a.md: %v", pending)
	}

	done, open := t.TempDir(), t.TempDir()
	if err := os.WriteFile(filepath.Join(done, "outcome.md"), []byte("Shipped."), 0o600); err != nil {
		t.Fatal(err)
	}
	f.svc.sources = func(context.Context) ([]index.WorkspaceRef, []index.TaskContextRef, error) {
		return nil, []index.TaskContextRef{
			{Directory: done, TaskID: "t1", TaskTitle: "Ship", ProjectID: "p1"},
			{Directory: open, TaskID: "t2"},
		}, nil
	}
	outcomes := f.svc.TaskOutcomes(context.Background())
	if len(outcomes) != 1 || outcomes[0].TaskID != "t1" || outcomes[0].Text != "Shipped." {
		t.Fatalf("outcomes = %+v", outcomes)
	}
}

func withWorkspaceSources(f *serviceFixture) {
	f.svc.sources = func(context.Context) ([]index.WorkspaceRef, []index.TaskContextRef, error) {
		return []index.WorkspaceRef{{WorktreePath: f.worktree, ProjectID: "p1"}}, nil, nil
	}
}
