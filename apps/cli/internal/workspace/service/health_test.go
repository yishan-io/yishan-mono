package service

import (
	"context"
	"encoding/json"
	"os"
	"path/filepath"
	"testing"
	"time"
	eventbus "yishan/apps/cli/internal/events"
	"yishan/apps/cli/internal/platform/sqlite"
	"yishan/apps/cli/internal/rpc"
	"yishan/apps/cli/internal/workspace"
	workspacestore "yishan/apps/cli/internal/workspace/store"
)

func TestCheckWorkspaceHealth_MarksMissingPathWorkspaceError(t *testing.T) {
	s := newTestHandler(t)
	workspacePath := t.TempDir()
	if _, err := s.Open(workspace.OpenRequest{
		ID: "ws-1", Path: workspacePath, OrgID: "org-1", ProjectID: "proj-1",
	}); err != nil {
		t.Fatalf("open workspace: %v", err)
	}
	subscriptionID, events := s.deps.Events.Subscribe()
	defer s.deps.Events.Unsubscribe(subscriptionID)

	if err := os.RemoveAll(workspacePath); err != nil {
		t.Fatalf("remove workspace path: %v", err)
	}

	s.CheckHealth(context.Background())

	ws, err := s.GetWorkspace("ws-1")
	if err != nil {
		t.Fatalf("get workspace: %v", err)
	}
	if ws.State != workspace.StateError || ws.Health != workspace.HealthPathMissing {
		t.Fatalf("expected error/path-missing, got state=%q health=%q", ws.State, ws.Health)
	}

	select {
	case event := <-events:
		payload, ok := event.Payload.(map[string]any)
		if !ok || payload["workspaceId"] != "ws-1" || payload["state"] != string(workspace.StateError) {
			t.Fatalf("unexpected state changed event: %#v", event.Payload)
		}
	case <-time.After(time.Second):
		t.Fatal("expected workspace state changed event")
	}
}

func TestCheckWorkspaceHealth_KeepsHealthyWorkspaceActive(t *testing.T) {
	s := newTestHandler(t)
	workspacePath := t.TempDir()
	if _, err := s.Open(workspace.OpenRequest{
		ID: "ws-1", Path: workspacePath, OrgID: "org-1", ProjectID: "proj-1",
	}); err != nil {
		t.Fatalf("open workspace: %v", err)
	}

	s.CheckHealth(context.Background())

	ws, err := s.GetWorkspace("ws-1")
	if err != nil {
		t.Fatalf("get workspace: %v", err)
	}
	if ws.State != workspace.StateActive {
		t.Fatalf("expected healthy workspace to stay active, got %q", ws.State)
	}
}

func TestCheckWorkspaceHealth_PersistsErrorState(t *testing.T) {
	s := newTestHandler(t)
	database, err := sqlite.Open(t.TempDir())
	if err != nil {
		t.Fatalf("open database: %v", err)
	}
	t.Cleanup(func() { _ = database.Close() })
	if err := sqlite.Migrate(database); err != nil {
		t.Fatalf("migrate database: %v", err)
	}
	s.setTestDatabase(database)

	workspacePath := t.TempDir()
	branch := "feature/health"
	workspaceStore := workspacestore.NewWorkspaces(database)
	if err := workspaceStore.Create(context.Background(), &workspace.Record{
		ID: "ws-1", OrganizationID: "org-1", ProjectID: "project-1", NodeID: "node-1",
		Kind: "worktree", Status: "active", Branch: &branch, LocalPath: workspacePath,
	}); err != nil {
		t.Fatalf("create workspace: %v", err)
	}
	if _, err := s.Open(workspace.OpenRequest{
		ID: "ws-1", Path: workspacePath, OrgID: "org-1", ProjectID: "project-1",
	}); err != nil {
		t.Fatalf("open workspace: %v", err)
	}
	if err := os.RemoveAll(workspacePath); err != nil {
		t.Fatalf("remove workspace path: %v", err)
	}

	s.CheckHealth(context.Background())

	ws, ok := s.deps.Registry.Get("ws-1")
	if !ok || ws.State != workspace.StateError || ws.Health != workspace.HealthPathMissing {
		t.Fatalf("expected error/path-missing, got %#v", ws)
	}
}

func TestRefreshHealth_NotWorktree(t *testing.T) {
	database := openMigratedTestDB(t)
	s := newBehaviorHandler(t, nil, "node-1", database)
	subscriptionID, eventCh := s.deps.Events.Subscribe()
	defer s.deps.Events.Unsubscribe(subscriptionID)

	// A path whose .git entry is a regular file is not a worktree: the health
	// check must mark it error/not-worktree (not path-missing).
	path := t.TempDir()
	if err := os.WriteFile(filepath.Join(path, ".git"), []byte("not a git dir"), 0o644); err != nil {
		t.Fatalf("write .git file: %v", err)
	}
	openLocalWorkspace(t, s, "ws-h1", path)
	if err := workspacestore.NewWorkspaces(database).Create(context.Background(), &workspace.Record{
		ID: "ws-h1", OrganizationID: "org-1", ProjectID: "project-1", NodeID: "node-1",
		Kind: workspace.KindWorktree, Status: "active", LocalPath: path,
	}); err != nil {
		t.Fatalf("create persisted workspace: %v", err)
	}

	raw, err := json.Marshal(map[string]any{"workspaceId": "ws-h1"})
	if err != nil {
		t.Fatalf("marshal health params: %v", err)
	}
	result, err := s.callRPCForTest(context.Background(), rpc.MethodWorkspaceHealth, raw)
	if err != nil {
		t.Fatalf("handleWorkspaceHealth: %v", err)
	}
	healthResult, ok := result.(rpc.WorkspaceHealthResult)
	if !ok {
		t.Fatalf("health result = %T, want rpc.WorkspaceHealthResult", result)
	}
	if healthResult.State != string(workspace.StateError) ||
		healthResult.Health != string(workspace.HealthNotWorktree) {
		t.Fatalf("health result = %#v, want state error health not-worktree", healthResult)
	}

	// State change is applied to the instance and published.
	if ws, ok := s.deps.Registry.Get("ws-h1"); !ok || ws.State != workspace.StateError ||
		ws.Health != workspace.HealthNotWorktree {
		t.Fatalf("instance = %#v, want error/not-worktree", ws)
	}
	stateEvents := []eventbus.Event{}
	for _, event := range collectFor(t, eventCh, 200*time.Millisecond) {
		if event.Topic == eventbus.TopicWorkspaceStateChanged {
			stateEvents = append(stateEvents, event)
		}
	}
	if len(stateEvents) != 1 {
		t.Fatalf("expected one workspaceStateChanged event, got %v", eventTopicNames(stateEvents))
	}
	payload := stateEvents[0].Payload.(map[string]any)
	if payload["state"] != string(workspace.StateError) || payload["health"] != string(workspace.HealthNotWorktree) {
		t.Fatalf("workspaceStateChanged payload = %#v", payload)
	}
}

func TestRefreshHealth_FolderWorkspaceSkipsGitCheck(t *testing.T) {
	database := openMigratedTestDB(t)
	s := newBehaviorHandler(t, nil, "node-1", database)

	// A folder workspace is a plain directory (no git) but must stay healthy.
	path := t.TempDir()
	openFolderWorkspace(t, s, "ws-folder", path)
	if err := workspacestore.NewWorkspaces(database).Create(context.Background(), &workspace.Record{
		ID: "ws-folder", OrganizationID: "org-1", ProjectID: "project-1", NodeID: "node-1",
		Kind: workspace.KindFolder, Status: "active", LocalPath: path,
		State: workspace.StateActive,
	}); err != nil {
		t.Fatalf("create persisted workspace: %v", err)
	}

	state, health, healthErr, err := s.RefreshHealth(context.Background(), "ws-folder")
	if err != nil {
		t.Fatalf("refreshWorkspaceHealth: %v", err)
	}
	if state != string(workspace.StateActive) || health != "" || healthErr != "" {
		t.Fatalf("folder health = state %q health %q err %q, want active/''/''", state, health, healthErr)
	}
}

// TestRefreshHealth_DropsAndRestoresWatcher checks that a workspace whose path
// disappears loses its watcher, and gets it back when the path returns.
func TestRefreshHealth_DropsAndRestoresWatcher(t *testing.T) {
	gitRepo := filepath.Join(t.TempDir(), "repo")
	initTestGitRepoWithCommit(t, gitRepo)
	s := newBehaviorHandler(t, nil, "node-1", nil)
	openLocalWorkspace(t, s, "ws-recover", gitRepo)
	s.WatchActive()
	// The watcher keys on the canonical path the registry stores.
	ws, ok := s.deps.Registry.Get("ws-recover")
	if !ok || !s.deps.Watchers.IsWatching(ws.Path) {
		t.Fatal("expected a watcher for the active workspace")
	}

	moved := filepath.Join(t.TempDir(), "moved")
	if err := os.Rename(gitRepo, moved); err != nil {
		t.Fatalf("move workspace path: %v", err)
	}
	if _, _, _, err := s.RefreshHealth(context.Background(), "ws-recover"); err != nil {
		t.Fatalf("refresh health (error transition): %v", err)
	}
	if s.deps.Watchers.IsWatching(ws.Path) {
		t.Fatal("expected the watcher dropped after the path disappeared")
	}

	if err := os.Rename(moved, gitRepo); err != nil {
		t.Fatalf("restore workspace path: %v", err)
	}
	state, health, _, err := s.RefreshHealth(context.Background(), "ws-recover")
	if err != nil {
		t.Fatalf("refresh health (recovery): %v", err)
	}
	if state != string(workspace.StateActive) || health != "" {
		t.Fatalf("recovered health = state %q health %q, want active/''", state, health)
	}
	if !s.deps.Watchers.IsWatching(ws.Path) {
		t.Fatal("expected the watcher registered again after recovery")
	}
}
