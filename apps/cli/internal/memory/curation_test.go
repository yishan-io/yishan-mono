package memory

import (
	"context"
	"os"
	"path/filepath"
	"testing"
	"time"

	"yishan/apps/cli/internal/memory/index"
)

func TestCurationScopesListUserAndProjects(t *testing.T) {
	f := newServiceFixture(t)
	withWorkspaceSources(f)
	if _, err := f.svc.Save(context.Background(), saveRequest(Target{Scope: ScopeProject, ProjectID: "bare"},
		"Release from tags")); err != nil {
		t.Fatal(err)
	}
	scopes := f.svc.CurationScopes(context.Background())
	if len(scopes) != 3 || scopes[0].Target.Scope != ScopeUser {
		t.Fatalf("scopes = %+v", scopes)
	}
	byProject := map[string]CurationScope{}
	for _, scope := range scopes[1:] {
		byProject[scope.Target.ProjectID] = scope
	}
	if p1 := byProject["p1"]; p1.Dir != f.projectDir || p1.ContextRoot != f.contextRoot {
		t.Fatalf("p1 scope = %+v", p1)
	}
	if bare := byProject["bare"]; bare.Dir != filepath.Join(f.home, "projects", "bare") || bare.ContextRoot != "" {
		t.Fatalf("bare scope = %+v", bare)
	}
}

func TestCurationLeavesTheArchivesOfAForeignContextRootAlone(t *testing.T) {
	f := newServiceFixture(t)
	withWorkspaceSources(f)
	f.svc.ownsRoot = func(string) bool { return false }
	ctx := context.Background()

	req := saveRequest(projectTarget, "Squash merge on main")
	req.Origin = Origin{Actor: ActorCuration, BatchID: NewBatchID()}
	if _, err := f.svc.Save(ctx, req); err != nil {
		t.Fatalf("curation save into the data directory: %v", err)
	}
	scopes := f.svc.CurationScopes(ctx)
	if len(scopes) != 2 || scopes[1].Target.ProjectID != "p1" || scopes[1].ContextRoot != "" {
		t.Fatalf("scopes = %+v, want p1 without its foreign context root", scopes)
	}
	if _, err := os.Stat(filepath.Join(f.contextRoot, "memory")); !os.IsNotExist(err) {
		t.Fatalf("an entry was written into the context root: %v", err)
	}
}

func TestLatestChangeIgnoresTheCurationAndUndo(t *testing.T) {
	f := newServiceFixture(t)
	ctx := context.Background()
	dir := f.projectDir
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
