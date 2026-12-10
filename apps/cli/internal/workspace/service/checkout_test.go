package service

import (
	"context"
	"os"
	"path/filepath"
	"testing"

	"yishan/apps/cli/internal/git"
	"yishan/apps/cli/internal/project"
	"yishan/apps/cli/internal/workspace"
	workspacestore "yishan/apps/cli/internal/workspace/store"
)

func evalSymlinks(t *testing.T, path string) string {
	t.Helper()
	resolved, err := filepath.EvalSymlinks(path)
	if err != nil {
		t.Fatal(err)
	}
	return resolved
}

func TestInspectCheckout_RejectsPathsThatAreNotDirectories(t *testing.T) {
	s, _ := newCheckoutHandler(t)
	file := filepath.Join(t.TempDir(), "file.txt")
	if err := os.WriteFile(file, []byte("x"), 0o644); err != nil {
		t.Fatal(err)
	}
	for _, path := range []string{"", "   ", filepath.Join(t.TempDir(), "missing"), file} {
		if _, err := s.InspectCheckout(context.Background(), path); err == nil {
			t.Errorf("expected %q to be rejected", path)
		}
	}
}

func TestInspectCheckout_ReportsGitState(t *testing.T) {
	s, _ := newCheckoutHandler(t)
	dir := t.TempDir()
	s.deps.InspectLocalPath = func(context.Context, string) (git.InspectResult, error) {
		return git.InspectResult{
			IsGitRepository: true, RepositoryRoot: dir, RemoteURL: "https://example.com/a/b.git",
		}, nil
	}
	checkout, err := s.InspectCheckout(context.Background(), dir)
	if err != nil {
		t.Fatal(err)
	}
	root := evalSymlinks(t, dir)
	want := project.Checkout{
		Path: root, IsGitRepository: true, RepositoryRoot: root, RemoteURL: "https://example.com/a/b.git",
	}
	if checkout != want {
		t.Fatalf("checkout = %#v, want %#v", checkout, want)
	}
}

func TestCheckPathFree_IgnoresClosedWorkspaces(t *testing.T) {
	s, store := newCheckoutHandler(t)
	path := evalSymlinks(t, t.TempDir())
	if err := store.Create(context.Background(), &workspace.Record{
		ID: "closed", ProjectID: "project-1", NodeID: "node-1",
		Kind: workspace.KindWorktree, Status: workspace.StatusClosed, LocalPath: path,
	}); err != nil {
		t.Fatal(err)
	}
	if err := s.CheckPathFree(context.Background(), path, ""); err != nil {
		t.Fatalf("a closed workspace frees its path: %v", err)
	}
}

func TestOpenPrimary_OpensMovesAndReleases(t *testing.T) {
	s, _ := newCheckoutHandler(t)
	oldPath, newPath := evalSymlinks(t, t.TempDir()), evalSymlinks(t, t.TempDir())
	runGitCmd(t, oldPath, "init")
	runGitCmd(t, newPath, "init")
	record := workspace.Record{
		ID: "primary", ProjectID: "project-1", Kind: workspace.KindPrimary, LocalPath: oldPath,
	}
	s.OpenPrimary(record)
	if !s.deps.Watchers.IsWatching(oldPath) {
		t.Fatal("expected the checkout to be watched")
	}
	if err := s.deps.Registry.SetState("primary", workspace.StateError, workspace.HealthPathMissing); err != nil {
		t.Fatal(err)
	}
	record.LocalPath = newPath
	s.OpenPrimary(record)
	opened, _ := s.deps.Registry.Get("primary")
	if opened.Path != newPath || opened.State != workspace.StateActive || opened.Health != "" ||
		opened.Kind != workspace.KindPrimary || opened.ProjectID != "project-1" {
		t.Fatalf("moved workspace = %#v", opened)
	}
	if s.deps.Watchers.IsWatching(oldPath) || !s.deps.Watchers.IsWatching(newPath) {
		t.Fatal("expected the watcher to follow the checkout")
	}
	s.ReleasePrimary(context.Background(), "primary")
	if _, ok := s.deps.Registry.Get("primary"); ok || s.deps.Watchers.IsWatching(newPath) {
		t.Fatal("expected the released workspace to be closed")
	}
	s.ReleasePrimary(context.Background(), "primary")
}

func TestOpenPrimary_ReopensAFolderUpgradedToGit(t *testing.T) {
	s, _ := newCheckoutHandler(t)
	agentKind, collector := installTokenUsageRecoveryProbe(t, s)
	sourceType := project.SourceFolder
	s.deps.Project = func(_ context.Context, projectID string) (project.Project, bool, error) {
		return project.Project{ID: projectID, SourceType: sourceType}, true, nil
	}
	path := evalSymlinks(t, t.TempDir())
	record := workspace.Record{ID: "notes", ProjectID: "notes", Kind: workspace.KindPrimary, LocalPath: path}
	s.OpenPrimary(record)
	if opened, _ := s.deps.Registry.Get("notes"); !opened.NonGit || !s.deps.Watchers.IsWatching(path) {
		t.Fatalf("expected the folder project's workspace to be watched as non-git, got %#v", opened)
	}
	if collector.recoverySinceByAgent[agentKind] == 0 {
		t.Fatal("expected opening the workspace to ask for a token usage recovery scan")
	}

	runGitCmd(t, path, "init")
	sourceType = project.SourceGitLocal
	s.OpenPrimary(record)

	opened, _ := s.deps.Registry.Get("notes")
	if opened.NonGit || opened.Path != path || !s.deps.Watchers.IsWatching(path) {
		t.Fatalf("expected the upgraded workspace to be watched as git, got %#v", opened)
	}
}

func TestSyncContextLinks_FollowsTheProjectSetting(t *testing.T) {
	t.Setenv("HOME", t.TempDir())
	t.Setenv("YISHAN_HOME", "")
	s := newTestHandler(t)
	dir := t.TempDir()
	repoKey := "acme/repo"
	owner := project.Project{ID: "project-1", SourceType: "git", RepoKey: &repoKey, ContextEnabled: true}
	workspaces := []workspace.Record{{LocalPath: dir}, {LocalPath: ""}}
	link := filepath.Join(dir, workspace.ContextLinkName())
	s.SyncContextLinks(owner, workspaces)
	if _, err := os.Readlink(link); err != nil {
		t.Fatalf("expected a context link: %v", err)
	}
	owner.ContextEnabled = false
	s.SyncContextLinks(owner, workspaces)
	if _, err := os.Lstat(link); !os.IsNotExist(err) {
		t.Fatalf("expected no context link, got %v", err)
	}
}

// newCheckoutHandler builds a Service wired to a migrated database so that
// checkout methods can read and persist rows.
func newCheckoutHandler(t *testing.T) (*Service, *workspacestore.Workspaces) {
	t.Helper()
	s := newTestHandler(t)
	database := openMigratedTestDB(t)
	s.setTestDatabase(database)
	return s, workspacestore.NewWorkspaces(database)
}
