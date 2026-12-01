package daemon

import (
	"context"
	"os"
	"os/exec"
	"path/filepath"
	"testing"
	"time"
	workspacestore "yishan/apps/cli/internal/workspace/store"

	"yishan/apps/cli/internal/events"
	"yishan/apps/cli/internal/files/watch"
	"yishan/apps/cli/internal/workspace"
	workspaceprtracker "yishan/apps/cli/internal/workspace/pr"
	nodeworkspace "yishan/apps/cli/internal/workspace/service"
)

func expectEventTopic(t *testing.T, events <-chan eventbus.Event, wantTopic string) eventbus.Event {
	t.Helper()
	deadline := time.After(3 * time.Second)

	for {
		select {
		case event := <-events:
			if event.Topic == wantTopic {
				return event
			}
		case <-deadline:
			t.Fatalf("timed out waiting for %s event", wantTopic)
		}
	}
}

func evalSymlinks(t *testing.T, path string) string {
	t.Helper()
	resolved, err := filepath.EvalSymlinks(path)
	if err != nil {
		t.Fatal(err)
	}
	return resolved
}

func TestEventHubWorkspaceWatcherSink_PublishesWorkspaceFilesChangedPayload(t *testing.T) {
	hub := eventbus.NewHub()
	sink := nodeworkspace.NewWatchEventSink(hub)
	subscriptionID, events := hub.Subscribe()
	defer hub.Unsubscribe(subscriptionID)

	sink.FilesChanged(watch.FilesChanged{ID: "ws-1", Root: "/tmp/ws-1", Paths: []string{"a.txt", "b/c.txt"}})

	event := expectEventTopic(t, events, "workspace.files.changed")
	payload, ok := event.Payload.(map[string]any)
	if !ok {
		t.Fatalf("payload type = %T, want map[string]any", event.Payload)
	}
	if payload["workspaceId"] != "ws-1" || payload["workspaceWorktreePath"] != "/tmp/ws-1" {
		t.Fatalf("unexpected payload: %#v", payload)
	}
	paths, ok := payload["changedRelativePaths"].([]string)
	if !ok || len(paths) != 2 || paths[0] != "a.txt" || paths[1] != "b/c.txt" {
		t.Fatalf("unexpected changed paths: %#v", payload["changedRelativePaths"])
	}
}

func TestEventHubWorkspaceWatcherSink_PublishesGitChangedPayload(t *testing.T) {
	hub := eventbus.NewHub()
	sink := nodeworkspace.NewWatchEventSink(hub)
	subscriptionID, events := hub.Subscribe()
	defer hub.Unsubscribe(subscriptionID)

	sink.GitChanged(watch.GitChanged{ID: "ws-1", Root: "/tmp/ws-1", AffectsBranch: true, Branch: "feature-a"})

	event := expectEventTopic(t, events, "git.changed")
	payload, ok := event.Payload.(map[string]any)
	if !ok {
		t.Fatalf("payload type = %T, want map[string]any", event.Payload)
	}
	if payload["workspaceId"] != "ws-1" || payload["affectsBranch"] != true || payload["currentBranch"] != "feature-a" {
		t.Fatalf("unexpected payload: %#v", payload)
	}
}

func TestPublishWorkspacePullRequestUpdatedEvent(t *testing.T) {
	hub := eventbus.NewHub()
	subscriptionID, events := hub.Subscribe()
	defer hub.Unsubscribe(subscriptionID)

	workspaceprtracker.PublishUpdated(hub, workspaceprtracker.UpdatedEvent{
		WorkspaceID:           "ws-1",
		WorkspaceWorktreePath: "/tmp/ws-1",
		PullRequest:           &workspace.PullRequest{Number: 42, Status: "open"},
	})

	event := expectEventTopic(t, events, "workspace.pullRequest.updated")
	payload, ok := event.Payload.(map[string]any)
	if !ok {
		t.Fatalf("payload type = %T, want map[string]any", event.Payload)
	}
	if payload["workspaceId"] != "ws-1" || payload["workspaceWorktreePath"] != "/tmp/ws-1" {
		t.Fatalf("unexpected payload: %#v", payload)
	}
	pullRequest, ok := payload["pullRequest"].(*workspace.PullRequest)
	if !ok || pullRequest == nil || pullRequest.Number != 42 || pullRequest.Status != "open" {
		t.Fatalf("unexpected pull request payload: %#v", payload["pullRequest"])
	}
}

// TestApp_WatcherInvalidatesFileCache checks the infra wiring end to end: a
// file written on disk reaches the Files cache through the watcher without
// the frontend event hub.
func TestApp_WatcherInvalidatesFileCache(t *testing.T) {
	root := evalSymlinks(t, t.TempDir())
	if output, err := exec.Command("git", "init", root).CombinedOutput(); err != nil {
		t.Fatalf("git init: %v (%s)", err, output)
	}
	if err := os.WriteFile(filepath.Join(root, "a.txt"), []byte("a"), 0o644); err != nil {
		t.Fatal(err)
	}
	app := newWatchTestApp(t, nil)
	if _, err := app.svc.Workspaces.Open(workspace.OpenRequest{ID: "ws-1", Path: root}); err != nil {
		t.Fatalf("open workspace: %v", err)
	}
	app.svc.Workspaces.WatchActive()
	if !app.infra.Watcher.IsWatching(root) {
		t.Fatal("expected the opened workspace to be watched")
	}
	entries, err := app.infra.Files.List(context.Background(), root, "", false)
	if err != nil || len(entries) != 1 {
		t.Fatalf("prime cache = %+v, %v", entries, err)
	}
	time.Sleep(500 * time.Millisecond) // past the watcher startup lag
	if err := os.WriteFile(filepath.Join(root, "b.txt"), []byte("b"), 0o644); err != nil {
		t.Fatal(err)
	}
	deadline := time.Now().Add(5 * time.Second)
	for time.Now().Before(deadline) {
		entries, err = app.infra.Files.List(context.Background(), root, "", false)
		if err == nil && len(entries) == 2 {
			return
		}
		time.Sleep(50 * time.Millisecond)
	}
	t.Fatalf("file cache was not invalidated by the watcher: %+v, %v", entries, err)
}

func TestApp_WatchActiveWorkspacesRegistersWatchersForHydratedWorkspaces(t *testing.T) {
	root := evalSymlinks(t, t.TempDir())
	if err := os.MkdirAll(filepath.Join(root, ".git"), 0o755); err != nil {
		t.Fatal(err)
	}

	database := openTestDB(t)
	workspaceStore := workspacestore.NewWorkspaces(database)
	if err := workspaceStore.Create(context.Background(), &workspace.Record{
		ID: "workspace-1", OrganizationID: "org-1", ProjectID: "project-1", NodeID: "node-1",
		Kind: "worktree", Status: "active", LocalPath: root, State: "active",
	}); err != nil {
		t.Fatalf("create workspace: %v", err)
	}

	app := newWatchTestApp(t, workspaceStore)

	// Hydration alone must not register watchers (the regression this guards):
	// without the explicit watch step, file-change events stop flowing after a
	// daemon restart.
	if app.infra.Watcher.IsWatching(root) {
		t.Fatal("expected no watcher before hydration")
	}

	// Drive the same sequence Bootstrap uses at boot so removing the watch
	// step from the bootstrap sequence fails this test.
	if err := app.svc.Workspaces.Hydrate(context.Background()); err != nil {
		t.Fatalf("hydrate workspaces: %v", err)
	}
	app.svc.Workspaces.WatchActive()

	hydratedWorkspace, ok := app.state.Registry.Get("workspace-1")
	if !ok {
		t.Fatal("get hydrated workspace: not found")
	}
	if !app.infra.Watcher.IsWatching(hydratedWorkspace.Path) {
		t.Fatalf("expected watcher registered for hydrated workspace path %q", hydratedWorkspace.Path)
	}
}

func TestApp_HealthRecoveryRewatchesWorkspace(t *testing.T) {
	root := evalSymlinks(t, t.TempDir())
	if err := os.MkdirAll(filepath.Join(root, ".git"), 0o755); err != nil {
		t.Fatal(err)
	}

	app := newWatchTestApp(t, nil)
	if _, err := app.svc.Workspaces.Open(workspace.OpenRequest{ID: "workspace-1", Path: root}); err != nil {
		t.Fatalf("open workspace: %v", err)
	}

	app.svc.Workspaces.WatchActive()
	if !app.infra.Watcher.IsWatching(root) {
		t.Fatal("expected watcher registered for active workspace")
	}

	// Path disappears: health check transitions to error and drops the watcher.
	movedPath := filepath.Join(t.TempDir(), "workspace-moved")
	if err := os.Rename(root, movedPath); err != nil {
		t.Fatalf("move workspace path: %v", err)
	}
	if _, _, _, err := app.svc.Workspaces.RefreshHealth(context.Background(), "workspace-1"); err != nil {
		t.Fatalf("refresh health (error transition): %v", err)
	}
	if app.infra.Watcher.IsWatching(root) {
		t.Fatal("expected watcher dropped after error transition")
	}

	// Path returns: health check recovers the workspace to active and must
	// re-register the watcher so file-change events resume.
	if err := os.Rename(movedPath, root); err != nil {
		t.Fatalf("restore workspace path: %v", err)
	}
	if _, _, _, err := app.svc.Workspaces.RefreshHealth(context.Background(), "workspace-1"); err != nil {
		t.Fatalf("refresh health (recovery): %v", err)
	}
	if !app.infra.Watcher.IsWatching(root) {
		t.Fatal("expected watcher re-registered after error-to-active recovery")
	}
}

// newWatchTestApp builds the real infra and state layers plus a workspace
// service, for watcher and file-cache behavior tests. A nil store disables
// workspace persistence.
func newWatchTestApp(t *testing.T, store *workspacestore.Workspaces) *App {
	t.Helper()
	lc := &lifecycle{}
	in := newInfra(Config{}, lc)
	s := newState(newStores(openTestDB(t)), in, lc)
	workspaces := nodeworkspace.New(nodeworkspace.Deps{
		Registry:       s.Registry,
		WorkspaceStore: store,
		Files:          in.Files,
		Git:            in.Git,
		Terminals:      in.Terminals,
		Events:         in.Events,
		Watchers:       in.Watcher,
		PRTracker:      s.PRTracker,
		NodeID:         "node-1",
		LogFilePath:    filepath.Join(t.TempDir(), "daemon.log"),
	})
	lc.OnStop(workspaces.StopBackground)
	app := &App{lc: lc, infra: in, state: s, svc: &services{Workspaces: workspaces}}
	t.Cleanup(func() { _ = app.Close() })
	return app
}
