package service

import (
	"context"
	"encoding/json"
	"os"
	"path/filepath"
	"testing"

	"yishan/apps/cli/internal/git"
	"yishan/apps/cli/internal/project"
	"yishan/apps/cli/internal/rpc"
	"yishan/apps/cli/internal/workspace"
)

func evalSymlinks(t *testing.T, path string) string {
	t.Helper()
	resolved, err := filepath.EvalSymlinks(path)
	if err != nil {
		t.Fatal(err)
	}
	return resolved
}

func importFolder(t *testing.T, s *Service, organizationID string, name string, path string) workspace.Record {
	t.Helper()
	checkout, err := s.InspectCheckout(context.Background(), path)
	if err != nil {
		t.Fatalf("inspect: %v", err)
	}
	folder, err := s.CreateFolder(context.Background(), organizationID, name, checkout.Path)
	if err != nil {
		t.Fatalf("create folder: %v", err)
	}
	return folder
}

func TestInspectCheckout_RejectsPathsThatAreNotDirectories(t *testing.T) {
	s, _ := newFolderHandler(t)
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
	s, _ := newFolderHandler(t)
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

func TestCreateFolder_StoresAndOpensTheFolder(t *testing.T) {
	s, store := newFolderHandler(t)
	agentKind, collector := installTokenUsageRecoveryProbe(t, s)
	dir := t.TempDir()
	folder := importFolder(t, s, "org-a", "Marketing Site", dir)
	stored, err := store.Get(context.Background(), folder.ID)
	if err != nil {
		t.Fatal(err)
	}
	if stored.Kind != workspace.KindFolder || stored.LocalPath != evalSymlinks(t, dir) ||
		stored.Name != "Marketing Site" || stored.OrganizationID != "org-a" {
		t.Fatalf("stored folder = %#v", stored)
	}
	opened, ok := s.deps.Registry.Get(folder.ID)
	if !ok || opened.Kind != workspace.KindFolder || opened.OrgID != "org-a" {
		t.Fatalf("open folder = %#v, %v", opened, ok)
	}
	if folder.State != workspace.StateActive || collector.recoverySinceByAgent[agentKind] == 0 {
		t.Fatalf("expected an active folder and a recovery scan, got %#v", folder)
	}
	if s.deps.Watchers.IsWatching(opened.Path) {
		t.Fatal("a folder is not watched")
	}
}

func TestCreateFolder_NamesTheFolderAfterItsDirectory(t *testing.T) {
	s, _ := newFolderHandler(t)
	if folder := importFolder(t, s, "", "", t.TempDir()); folder.Name != filepath.Base(folder.LocalPath) {
		t.Fatalf("name = %q", folder.Name)
	}
}

func TestCreateFolder_RejectsAUsedPath(t *testing.T) {
	s, _ := newFolderHandler(t)
	folder := importFolder(t, s, "", "", t.TempDir())
	if _, err := s.CreateFolder(context.Background(), "", "", folder.LocalPath); err == nil {
		t.Fatal("expected a duplicate path to be rejected")
	}
	if err := s.CheckPathFree(context.Background(), folder.LocalPath, folder.ID); err != nil {
		t.Fatalf("the owner keeps its own path: %v", err)
	}
}

func TestCheckPathFree_IgnoresClosedWorkspaces(t *testing.T) {
	s, store := newFolderHandler(t)
	path := evalSymlinks(t, t.TempDir())
	if err := store.Create(context.Background(), &workspace.Record{
		ID: "closed", OrganizationID: "org-1", ProjectID: "project-1", NodeID: "node-1",
		Kind: workspace.KindWorktree, Status: workspace.StatusClosed, LocalPath: path,
	}); err != nil {
		t.Fatal(err)
	}
	if err := s.CheckPathFree(context.Background(), path, ""); err != nil {
		t.Fatalf("a closed workspace frees its path: %v", err)
	}
}

func TestOpenPrimary_OpensMovesAndReleases(t *testing.T) {
	s, _ := newFolderHandler(t)
	oldPath, newPath := evalSymlinks(t, t.TempDir()), evalSymlinks(t, t.TempDir())
	runGitCmd(t, oldPath, "init")
	runGitCmd(t, newPath, "init")
	record := workspace.Record{
		ID: "primary", OrganizationID: "org-1", ProjectID: "project-1", Kind: workspace.KindPrimary, LocalPath: oldPath,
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
	s.ReleasePrimary("primary")
	if _, ok := s.deps.Registry.Get("primary"); ok || s.deps.Watchers.IsWatching(newPath) {
		t.Fatal("expected the released workspace to be closed")
	}
	s.ReleasePrimary("primary")
}

func TestSyncContextLinks_FollowsTheProjectSetting(t *testing.T) {
	t.Setenv("HOME", t.TempDir())
	s := newTestHandler(t)
	dir := t.TempDir()
	repoKey := "acme/repo"
	owner := project.Project{ID: "project-1", SourceType: "git", RepoKey: &repoKey, ContextEnabled: true}
	workspaces := []workspace.Record{{LocalPath: dir}, {LocalPath: ""}}
	link := filepath.Join(dir, workspace.ContextLinkName)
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

// TestWorkspaceCloseProject verifies that the handler stops terminals for each
// listed workspace ID and returns the stopped list.
func TestWorkspaceCloseProject(t *testing.T) {
	s := newTestHandler(t)

	params, err := json.Marshal(rpc.WorkspaceCloseProjectParams{
		WorkspaceIDs: []string{"ws-a", "ws-b", ""},
	})
	if err != nil {
		t.Fatalf("marshal: %v", err)
	}

	raw, err := s.callRPCForTest(context.Background(), rpc.MethodWorkspaceCloseProject, params)
	if err != nil {
		t.Fatalf("handleWorkspaceCloseProject: %v", err)
	}

	result := raw.(rpc.WorkspaceCloseProjectResult)
	// Empty string entry must be filtered out.
	if len(result.Stopped) != 2 {
		t.Errorf("expected 2 stopped entries (empty string filtered), got %v", result.Stopped)
	}
	if result.Stopped[0] != "ws-a" || result.Stopped[1] != "ws-b" {
		t.Errorf("unexpected stopped order: %v", result.Stopped)
	}
}
